import {
  createContext, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react'
import {
  ArrowLeft, CalendarPlus, ChartColumn, Check, ChevronRight, ClipboardList, Copy as CopyIcon,
  Download, History, Inbox, Languages, LogOut, Megaphone, Pencil, Plus, RefreshCw,
  Search, Send, ShieldCheck, Trash2, Users, X,
} from 'lucide-react'
import { adminClient, adminRpc, errorText } from './api'
import { names, type Lang, type Copy } from './locales'
import { adminCopy } from './locales/admin'
import type {
  Poll, PollInput, Translation, Translations, NoticeInput, Notice, Mail, Manager, Log,
} from './types'
import './admin.css'

type Props = { lang: Lang; t: Copy }
type Labels = ReturnType<typeof adminCopy>
type Localized = Props & { a: Labels; format: (date: string) => string }
const AdminContext = createContext<Localized | null>(null)
const useLabels = () => useContext(AdminContext)!
const languages = Object.keys(names) as Lang[]
const mailStates: Mail['status'][] = ['unread', 'review', 'progress', 'resolved', 'archived']
const pollStates: Poll['status'][] = ['draft', 'upcoming', 'active', 'closed']
const day = 86_400_000

function localTime(timestamp: number) {
  return new Date(timestamp - new Date(timestamp).getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16)
}

function csv(filename: string, rows: (string | number)[][]) {
  const data = rows.map(row => row.map(value => {
    const text = String(value)
    // Quoting alone does not prevent spreadsheet software from evaluating formulas.
    const safe = /^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', data], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function useAction() {
  const { t } = useLabels()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [saved, setSaved] = useState(false)
  async function run(task: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(undefined)
    setSaved(false)
    try {
      await task()
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  const message = error ? <p className="ad-error" role="alert">{errorText(error, t)}</p>
    : busy ? <p role="status">{t.sending}</p> : null
  return { run, busy, message, saved, clear: () => setSaved(false) }
}

function Remote<T>({ load, children }: {
  load: () => Promise<T>
  children: (data: T, reload: () => void) => ReactNode
}) {
  const { t } = useLabels()
  const [version, setVersion] = useState(0)
  const [data, setData] = useState<T>()
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    let current = true
    load().then(value => { if (current) setData(value) })
      .catch(err => { if (current) setError(err) })
    return () => { current = false }
    // The parent keys this component by the resource ID.
  }, [version])
  function reload() {
    setData(undefined)
    setError(undefined)
    setVersion(n => n + 1)
  }
  if (error) return <div className="ad-card ad-stack">
    <p role="alert" className="ad-error">{errorText(error, t)}</p>
    <button type="button" onClick={reload}><RefreshCw/>{t.retry}</button>
  </div>
  if (!data) return <div className="ad-card" role="status">{t.loading}</div>
  return children(data, reload)
}

function SignIn() {
  const { a } = useLabels()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, run, message } = useAction()
  return <form className="ad-card ad-login ad-stack" onSubmit={e => {
    e.preventDefault()
    void run(async () => {
      const { error } = await adminClient!.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
    })
  }}>
    <span className="ad-shield"><ShieldCheck /></span>
    <h1>{a.dashboard}</h1>
    <label>{a.email}<input autoComplete="username" type="email" dir="ltr" required
      value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>{a.password}<input type="password" autoComplete="current-password" required
      value={password} onChange={e => setPassword(e.target.value)} /></label>
    {message}
    <button className="ad-primary" disabled={busy}>{a.signIn}</button>
  </form>
}

export default function Admin({ lang, t }: Props) {
  const [id, setId] = useState<string | null>()
  const labels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
    return { lang, t, a: adminCopy(lang), format: (date: string) => formatter.format(new Date(date)) }
  }, [lang, t])
  useEffect(() => {
    if (!adminClient) return
    const { data } = adminClient.auth.onAuthStateChange((_event, session) => {
      setId(session?.user.id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  return <AdminContext.Provider value={labels}>
    <section className="adm">
      {!adminClient ? <p className="ad-card" role="alert">{t.noConfig}</p> :
        id === undefined ? <p role="status">{t.loading}</p> :
        id ? <Session key={id}/> : <SignIn/>}
    </section>
  </AdminContext.Provider>
}

function Session() {
  const { a } = useLabels()
  const { busy, run, message } = useAction()
  return <div className="ad-stack">
    <div className="ad-row ad-spread">
      <h1><ShieldCheck/>{a.dashboard}</h1>
      <button disabled={busy} onClick={() => void run(async () => {
        const { error } = await adminClient!.auth.signOut({ scope: 'local' })
        if (error) throw error
      })}><LogOut/>{a.signOut}</button>
    </div>
    {message}
    <Remote load={() => adminRpc('admin_me')}>
      {manager => <Dashboard manager={manager}/>}
    </Remote>
  </div>
}

function Dashboard({ manager }: { manager: Manager }) {
  const { t, a } = useLabels()
  const [tab, setTab] = useState('polls')
  const [version, setVersion] = useState(0)
  const sections = [
    { id: 'polls', label: a.polls, icon: ClipboardList, view: <Polls/> },
    { id: 'mail', label: a.inbox, icon: Inbox, view: <Mailbox/> },
    { id: 'notices', label: t.announcements, icon: Megaphone, view: <Notices/> },
    ...(manager.role === 'R5' ? [{ id: 'team', label: a.team, icon: Users, view: <Team/> }] : []),
    { id: 'logs', label: a.history, icon: History, view: <HistoryLog/> },
  ]
  return <>
    <div className="ad-row">
      <span className="ad-pill">{manager.role}</span><bdi>{manager.email}</bdi>
    </div>
    <div className="ad-tabs">
      {sections.map(({ id, icon: Icon, label }) =>
        <button key={id} aria-pressed={id === tab} onClick={() => setTab(id)}>
          <Icon/>{label}
        </button>)}
      <button type="button" className="ad-icon" aria-label={t.refresh} title={t.refresh}
        onClick={() => setVersion(n => n + 1)}><RefreshCw/></button>
    </div>
    <div key={tab + version} className="ad-stack">
      {sections.find(s => s.id === tab)?.view}
    </div>
  </>
}

function Back({ onClick }: { onClick: () => void }) {
  const { t } = useLabels()
  return <button type="button" onClick={onClick}><ArrowLeft className="ad-arrow"/>{t.back}</button>
}

function Empty() {
  const { a } = useLabels()
  return <div className="ad-empty"><Inbox/>{a.empty}</div>
}

function SearchBar({ query, setQuery, children }: {
  query: string; setQuery: (q: string) => void; children?: ReactNode
}) {
  const { a } = useLabels()
  return <div className="ad-row">
    <label className="ad-search">
      <Search/>
      <input aria-label={a.search} type="search" placeholder={a.search}
        value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    {children}
  </div>
}

function includes(query: string, ...parts: string[]) {
  return parts.join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

// Use only the admin session. Retry once and only for pre-translation JWT rejection.
async function requestTranslation(body: Translation & { source: Lang; target: Lang; force: boolean }, signal: AbortSignal) {
  if (!adminClient) return { data: null, code: 'session' }
  const client = adminClient
  const current = await client.auth.getSession()
  const session = current.data.session
  if (!session || session.user.is_anonymous || signal.aborted) return { data: null, code: 'session' }

  async function send(token: string) {
    const { data, error } = await client.functions.invoke<{ translation: Translation }>('mot-translate', {
      headers: { Authorization: 'Bearer ' + token }, body, signal, timeout: 45000,
    })
    if (!error) return { data, code: 'ok' }
    const response = error.context
    if (!(response instanceof Response)) return { data: null, code: 'failed' }
    const detail = await response.json().catch(() => null)
    return { data: null, code: response.status === 401 ? 'session' : detail?.code || 'failed' }
  }

  const first = await send(session.access_token)
  if (first.code !== 'session' || signal.aborted) return first
  const { data } = await client.auth.refreshSession()
  if (!data.session || data.session.user.id !== session.user.id || signal.aborted) return first
  return send(data.session.access_token)
}

function confirmLanguages(item: Pick<Content,'lang'|'translations'>, a: Labels) {
  const absent = languages.filter(l => l !== item.lang && !item.translations[l])
  return !absent.length || window.confirm([
    a.missingLanguages, absent.map(l => names[l]).join(' · '), a.confirm,
  ].join('\n'))
}

// The same editor handles translated announcements and poll text. Option positions
// must stay aligned across every locale when an option is added or removed.
type Content = Translation & { lang: Lang; translations: Translations }
function TextEditor({ value, update, setTranslating, manualOnly }: {
  value: Content; update: (v: Content) => void
  setTranslating: (active: boolean) => void; manualOnly?: boolean
}) {
  const { t, a } = useLabels()
  const { lang, translations, options } = value
  const used = Object.keys(translations) as Lang[]
  const [current, setCurrent] = useState<Lang>()
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [singleTarget, setSingleTarget] = useState<Lang>()
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const targets = languages.filter(l => l !== lang)
  const missing = targets.filter(l => !translations[l])
  const complete = (v: Translation) => !!v.title.trim() &&
    (!!v.body.trim() || (!!options && !value.body.trim())) &&
    (!options || (!!v.options && v.options.every(o => o.trim()) && unique(v.options)))
  const count = used.filter(l => complete(translations[l]!)).length

  async function translate(single?: Lang) {
    if (manualOnly || active.current || !adminClient || !complete(value)) return
    if (single && !window.confirm(names[single] + ' · ' + a.replaceTranslation)) return
    const controller = new AbortController()
    active.current = controller
    setSingleTarget(single)
    setTranslating(true)
    setError('')
    setSuccess(false)
    const next = { ...translations }
    const failed: Lang[] = []
    try {
      for (const target of single ? [single] : missing) {
        if (controller.signal.aborted) return
        setCurrent(target)
        // Explicit projection: never spread a poll, ballot, admin record or mail into a request.
        const { data, code } = await requestTranslation({
          source: lang, target, title: value.title.trim(), body: value.body.trim(),
          options: options?.map(o => o.trim()), force: !!single,
        }, controller.signal)
        if (controller.signal.aborted) return
        if (!data?.translation) {
          if (code === 'manual') {
            failed.push(target)
            continue
          }
          setError((code === 'session' ? a.signIn : code === 'denied' ? t.denied :
            code === 'azure_auth' ? a.azureAuth : code === 'unconfigured' ? a.noTranslator :
            code === 'quota' || code === 'limited' ? a.translationLimit : a.translationError) +
            ' · ' + names[target])
          return
        }
        next[target] = data.translation
        update({ ...value, translations: { ...next } })
      }
      if (failed.length) setError(a.translationError + ' · ' + failed.map(l => names[l]).join(', '))
      else setSuccess(true)
    } catch {
      if (!controller.signal.aborted) setError(a.translationError)
    } finally {
      active.current = null
      setCurrent(undefined)
      setTranslating(false)
    }
  }
  function clearStatus() {
    setSuccess(false)
    setError('')
    setSingleTarget(undefined)
  }
  function resizeOptions(remove?: number) {
    clearStatus()
    const resize = (list: string[]) => remove === undefined
      ? [...list, ''] : list.filter((_, i) => i !== remove)
    const next = { ...translations }
    for (const key of used) {
      const entry = translations[key]!
      next[key] = { ...entry, options: resize(entry.options!) }
    }
    update({ ...value, translations: next, options: resize(options!) })
  }
  function fields(locale: Lang, entry: Translation, original = false) {
    function change(patch: Partial<Translation>) {
      if (original) update({ ...value, ...patch })
      else update({ ...value, translations: { ...translations, [locale]: { ...entry, ...patch } } })
    }
    const dir = locale === 'ar' ? 'rtl' : 'ltr'
    return <>
      <label>{t.title}<input lang={locale} dir={dir} maxLength={160} required
        value={entry.title} onChange={e => change({ title: e.target.value })}/></label>
      <label>{options ? a.background : t.body}
        <textarea lang={locale} dir={dir} maxLength={5000} rows={options ? 3 : 6}
          required={!options || (!original && !!value.body.trim())}
          value={entry.body} onChange={e => change({ body: e.target.value })}/>
      </label>
      {entry.options?.map((option, index, list) =>
        <div className="ad-option" key={index}>
          <label>{a.option} {index + 1}
            <input lang={locale} dir={dir} maxLength={200} required value={option}
              placeholder={original ? undefined : options?.[index]}
              onChange={e => change({
                options: list.map((s, i) => i === index ? e.target.value : s)
              })}/>
          </label>
          {original && list.length > 2 && <button type="button" className="ad-icon"
            aria-label={a.delete + ' ' + a.option + ' ' + (index + 1)}
            onClick={() => resizeOptions(index)}><X/></button>}
        </div>)}
      {entry.options && !unique(entry.options) && <p role="alert" className="ad-error">{a.duplicate}</p>}
    </>
  }
  const status = <>
    <div role="status">{current ? a.translating + ' · ' + names[current] :
      success && a.translationDone}</div>
    {error && <p className="ad-error" role="alert">{error}</p>}
  </>
  return <div className="ad-stack" onChange={clearStatus}>
    <label>{a.original}
      <select value={lang} onChange={e => update({ ...value, lang: e.target.value as Lang })}>
        {languages.map(l => <option key={l} value={l} disabled={used.includes(l)}>{names[l]}</option>)}
      </select>
    </label>
    {fields(lang, value, true)}
    {options && options.length < 12 && <button type="button" onClick={() => resizeOptions()}>
      <Plus/>{a.option}
    </button>}
    {!manualOnly && <section className="ad-auto">
      <div className="ad-row ad-spread">
        <button className="ad-primary" type="button" disabled={!complete(value) || !missing.length}
          onClick={() => void translate()}><Languages/>{a.autoTranslate}</button>
        <strong aria-live="polite">{a.translation} <bdi dir="ltr">{count}/{targets.length}</bdi></strong>
      </div>
      <progress max={targets.length} value={count} aria-label={a.translation}/>
      <small>{a.autoHint}</small>
      {!singleTarget && status}
    </section>}
    {used.map(l => <section className="ad-inset ad-stack" key={l}>
      <div className="ad-row ad-spread">
        <h3><Languages/>{names[l]}</h3>
        {!manualOnly && <button type="button" disabled={!complete(value)}
          onClick={() => void translate(l)}><RefreshCw/>{a.retranslate}</button>}
        <button type="button" onClick={() => {
          const next = { ...translations }
          clearStatus()
          delete next[l]
          update({ ...value, translations: next })
        }}><Trash2/>{a.delete}</button>
      </div>
      {singleTarget === l && status}
      {fields(l, translations[l]!)}
    </section>)}
    {used.length + 1 < languages.length && <label>
      <span className="ad-row"><Languages/>{a.translation}</span>
      <select value="" onChange={e => {
        const locale = e.target.value as Lang
        const blank = { title: '', body: '', ...(options && { options: options.map(() => '') }) }
        update({ ...value, translations: { ...translations, [locale]: blank } })
      }}>
        <option disabled value="">＋ {a.translation}</option>
        {languages.filter(l => l !== lang && !used.includes(l)).map(l =>
          <option key={l} value={l}>{names[l]}</option>)}
      </select>
    </label>}
  </div>
}

function unique(options: string[]) {
  const values = options.map(o => o.trim().toLowerCase()).filter(Boolean)
  return values.length === new Set(values).size
}

function Polls() {
  const { t, a, format } = useLabels()
  const [selected, setSelected] = useState<string>()
  const [editing, setEditing] = useState<Poll | 'new'>()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [version, setVersion] = useState(0)
  if (editing) return <PollEditor poll={editing === 'new' ? undefined : editing}
    cancel={() => setEditing(undefined)}
    done={id => { setEditing(undefined); setSelected(id) }}/>
  if (selected) return <Remote key={selected + version} load={() => adminRpc('admin_poll', { p_id: selected })}>
    {poll => <PollDetails poll={poll} edit={() => setEditing(poll)}
      back={() => setSelected(undefined)} reload={() => setVersion(v => v + 1)}/>}
  </Remote>
  return <>
    <div className="ad-row ad-spread">
      <h2>{a.polls}</h2>
      <button className="ad-primary" onClick={() => setEditing('new')}><Plus/>{a.newPoll}</button>
    </div>
    <SearchBar query={query} setQuery={setQuery}>
      <select aria-label={a.status} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">{a.all}</option>
        {pollStates.map(status => <option key={status} value={status}>{t[status]}</option>)}
      </select>
    </SearchBar>
    <Remote load={() => adminRpc('admin_polls')}>
      {polls => {
        const filtered = polls.filter(p => (!filter || filter === p.status) && includes(query, p.title, p.body))
        return !filtered.length ? <Empty/> : filtered.map(poll => <button
          key={poll.id} className="ad-entry" onClick={() => setSelected(poll.id)}>
          <span className="ad-grow">
            <span className="ad-row">
              <span className={'ad-pill ad-' + poll.status}>{t[poll.status]}</span>
              <strong dir="auto">{poll.title}</strong>
            </span>
            <small>{t.ends} {format(poll.ends_at)} · {t.participants} {poll.participants}</small>
          </span>
          <ChevronRight className="ad-arrow"/>
        </button>)
      }}
    </Remote>
  </>
}

function initialPoll(lang: Lang, poll?: Poll): PollInput {
  const now = Date.now()
  return {
    title: poll?.title ?? '', body: poll?.body ?? '', lang: poll?.lang ?? lang,
    options: poll?.options.map(o => o.label) ?? ['', ''],
    translations: poll?.translations ?? {},
    starts_at: localTime(poll ? Date.parse(poll.starts_at) : now),
    ends_at: localTime(poll ? Date.parse(poll.ends_at) : now + 7 * day),
    strict: poll?.strict ?? false, anonymous: poll?.anonymous ?? true,
    allow_change: poll?.allow_change ?? false, max_choices: poll?.max_choices ?? 1,
    results: poll?.results ?? 'closed', visibility: poll?.visibility ?? 'listed',
  }
}

function PollEditor({ poll, cancel, done }: {
  poll?: Poll; cancel: () => void; done: (id: string) => void
}) {
  const { t, a, lang } = useLabels()
  const [form, setForm] = useState(() => initialPoll(lang, poll))
  const [translating, setTranslating] = useState(false)
  const { busy, run, message } = useAction()
  const draft = !poll || poll.status === 'draft'
  const duplicates = [form, ...Object.values(form.translations)].some(v => !unique(v.options!))
  const timeInvalid = form.ends_at && form.starts_at && form.ends_at <= form.starts_at
  function update(patch: Partial<PollInput>) {
    setForm(prev => ({ ...prev, ...patch }))
  }
  return <form className="ad-card ad-stack" onSubmit={e => {
    e.preventDefault()
    if (translating) return
    if (timeInvalid || duplicates) return
    void run(async () => {
      const id = await adminRpc('save_poll', {
        p_id: poll?.id ?? null,
        p_data: {
          ...form, starts_at: new Date(form.starts_at).toISOString(),
          ends_at: new Date(form.ends_at).toISOString(),
        },
      })
      done(id)
    })
  }}>
    <fieldset className="ad-edit ad-stack" disabled={translating || busy}>
    <div className="ad-row ad-spread"><h2>{poll ? a.edit : a.newPoll}</h2><Back onClick={cancel}/></div>
    <TextEditor setTranslating={setTranslating} value={form} update={v => update({
      ...v, options: v.options!, max_choices: Math.min(form.max_choices, v.options!.length)
    })}/>
    <div className="ad-line"/>
    <div className="ad-grid">
      <label>{t.starts}
        <input required type="datetime-local" value={form.starts_at}
          onChange={e => update({ starts_at: e.target.value })}/>
      </label>
      <label>{t.ends}
        <input required type="datetime-local" value={form.ends_at}
          onChange={e => update({ ends_at: e.target.value })}/>
      </label>
    </div>
    <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
    {timeInvalid && <p role="alert" className="ad-error">{t.invalid}</p>}
    <div className="ad-grid">
      <label>{a.maximum}
        <select value={form.max_choices} onChange={e => update({ max_choices: +e.target.value })}>
          {form.options.map((_, i) => <option key={i} value={i + 1}>
            {i ? t.pickMany.replace('{n}', String(i + 1)) : t.pickOne}
          </option>)}
        </select>
      </label>
      <label>{a.visibility}
        <select value={form.visibility}
          onChange={e => update({ visibility: e.target.value as PollInput['visibility'] })}>
          <option value="listed">{a.listed}</option>
          <option value="link">{a.link}</option>
          <option value="admins">{a.private}</option>
        </select>
      </label>
      <label>{t.results}
        <select value={form.results}
          onChange={e => update({ results: e.target.value as PollInput['results'] })}>
          <option value="live">{a.live}</option>
          <option value="closed">{a.after}</option>
          <option value="private">{a.private}</option>
        </select>
      </label>
      <label>{t.code}
        <select value={String(form.strict)} onChange={e => update({ strict: e.target.value === 'true' })}>
          <option value="false">{t.standard}</option>
          <option value="true">{t.strict}</option>
        </select>
      </label>
    </div>
    <div className="ad-inset ad-stack">
      <label className="ad-check">
        <input type="checkbox" checked={form.anonymous} onChange={e => update({ anonymous: e.target.checked })}/>
        {t.anonymous}
      </label>
      <small>{form.anonymous ? t.votePrivacy : t.namedHint}</small>
      <label className="ad-check">
        <input type="checkbox" checked={form.allow_change}
          onChange={e => update({ allow_change: e.target.checked })}/>
        {a.changes}
      </label>
      <small>{form.strict ? t.strictHint : t.standardHint}</small>
    </div>
    {message}
    <div className="ad-row">
      <button className="ad-primary" disabled={busy || !!timeInvalid || duplicates}>
        <Check/>{draft ? a.saveDraft : a.save}
      </button>
      <button type="button" disabled={busy} onClick={cancel}>{t.cancel}</button>
    </div>
    </fieldset>
  </form>
}

function PollDetails({ poll, edit, back, reload }: {
  poll: Poll; edit: () => void; back: () => void; reload: () => void
}) {
  const { a, t, format } = useLabels()
  const { busy, run, message } = useAction()
  const [extending, setExtending] = useState(false)
  const [end, setEnd] = useState(() => localTime(Date.parse(poll.ends_at) + day))
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const isDraft = poll.status === 'draft'
  const isClosed = poll.status === 'closed'
  const visibility = poll.visibility === 'admins' ? a.private : a[poll.visibility]
  const results = poll.results === 'closed' ? a.after : a[poll.results]
  function manage(action: 'publish' | 'extend' | 'close' | 'delete', label: string) {
    if (action === 'publish' && !confirmLanguages(poll, a)) return
    if (action === 'delete' || action === 'close') {
      if (!window.confirm([label, poll.title, a.confirm].join('\n'))) return
    }
    void run(async () => {
      await adminRpc('manage_poll', {
        p_id: poll.id, p_action: action,
        ...(action === 'extend' && { p_end: new Date(end).toISOString() }),
      })
      if (action === 'delete') back()
      else reload()
    })
  }
  async function share() {
    const url = new URL(location.href)
    url.search = ''
    url.hash = '/poll/' + poll.id
    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {
      setLink(url.href)
    }
  }
  return <>
    <div className="ad-row ad-spread">
      <Back onClick={back}/>
      <button onClick={reload}><RefreshCw/>{t.refresh}</button>
    </div>
    <section className="ad-card ad-stack">
      <div className="ad-row">
        <span className={'ad-pill ad-' + poll.status}>{t[poll.status]}</span>
        <span className="ad-pill">{poll.strict ? t.strict : t.standard}</span>
        <span className="ad-pill">{poll.anonymous ? t.anonymous : t.named}</span>
      </div>
      <h2 dir="auto">{poll.title}</h2>
      {poll.body && <p dir="auto" className="ad-body">{poll.body}</p>}
      <small>{t.starts} {format(poll.starts_at)} · {t.ends} {format(poll.ends_at)}</small>
      <small>{a.visibility} · {visibility} &nbsp; / &nbsp; {t.results} · {results}</small>
      <small>{a.maximum} · {poll.max_choices} &nbsp; / &nbsp; {poll.allow_change ? a.changes : t.finalVote}</small>
      <small>{[poll.lang, ...Object.keys(poll.translations)].map(l => names[l as Lang]).join(' · ')}</small>
      <div className="ad-row">
        {isDraft && <button className="ad-primary" disabled={busy}
          onClick={() => manage('publish', a.publish)}><Send/>{a.publish}</button>}
        {!isClosed && !poll.participants &&
          <button disabled={busy} onClick={edit}><Pencil/>{a.edit}</button>}
        {!isDraft && <button type="button" onClick={() => { location.hash = '/poll/' + poll.id }}>
          {poll.status === 'active' ? t.vote : t.results}<ChevronRight className="ad-arrow"/>
        </button>}
        {!isDraft &&
          <button onClick={share}><CopyIcon/>{copied ? t.copied : t.share}</button>}
        {!isDraft && !isClosed && <>
          <button disabled={busy} onClick={() => setExtending(!extending)}>
            <CalendarPlus/>{a.extend}
          </button>
          <button disabled={busy} onClick={() => manage('close', a.closePoll)}>{a.closePoll}</button>
        </>}
        <button className="ad-danger" disabled={busy} onClick={() => manage('delete', a.delete)}>
          <Trash2/>{a.delete}
        </button>
      </div>
      {link && <input aria-label={t.share} readOnly value={link} onFocus={e => e.target.select()}/>}
      {extending && <form className="ad-row ad-inset" onSubmit={e => {
        e.preventDefault()
        manage('extend', a.extend)
      }}>
        <label className="ad-grow">{t.ends}
          <input required type="datetime-local" value={end}
            min={localTime(Date.parse(poll.ends_at) + 60000)}
            onChange={e => setEnd(e.target.value)}/>
        </label>
        <button className="ad-primary" disabled={busy}>{a.save}</button>
        <button type="button" onClick={() => setExtending(false)}>{t.cancel}</button>
      </form>}
      {message}
    </section>
    {poll.strict && !isClosed && <CodeGenerator poll={poll}/>}
    <Stats poll={poll}/>
  </>
}

function CodeGenerator({ poll }: { poll: Poll }) {
  const { a, t } = useLabels()
  const [count, setCount] = useState('10')
  const [codes, setCodes] = useState<string[]>([])
  const { busy, run, message } = useAction()
  return <form className="ad-stack ad-card" onSubmit={e => {
    e.preventDefault()
    if (codes.length && !window.confirm(a.once + '\n' + a.confirm)) return
    void run(async () => setCodes(await adminRpc('generate_codes', { p_id: poll.id, p_count: +count })))
  }}>
    <h3>{a.codes}</h3>
    <small>{a.once}</small>
    <div className="ad-row">
      <input type="number" aria-label={a.count} className="ad-count"
        min={1} max={500} required value={count} onChange={e => setCount(e.target.value)}/>
      <button disabled={busy}><Plus/>{a.generate}</button>
    </div>
    {message}
    {!!codes.length && <>
      <textarea value={codes.join('\n')} readOnly dir="ltr" aria-label={a.codes} rows={5}
        onFocus={e => e.target.select()}/>
      <button type="button" className="ad-primary" onClick={() =>
        csv('mot-codes-' + poll.id + '-' + Date.now(), [[t.code], ...codes.map(code => [code])])
      }><Download/>{a.download}</button>
    </>}
  </form>
}

function Stats({ poll }: { poll: Poll }) {
  const { a, t, lang } = useLabels()
  const options = poll.options.map(option => ({
    ...option, ratio: poll.participants ? (option.votes ?? 0) / poll.participants : 0,
  }))
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 })
  function exportResults() {
    csv('mot-' + poll.id, [
      [t.title, a.option, t.votes, t.participants, '%'],
      ...options.map(o => [
        poll.title, o.label, o.votes ?? 0, poll.participants, Math.round(o.ratio * 1000) / 10 + '%'
      ]),
    ])
  }
  return <section className="ad-stack ad-card">
    <div className="ad-row ad-spread">
      <h3><ChartColumn/>{t.results}</h3>
      <button onClick={exportResults}><Download/>{a.download}</button>
    </div>
    <strong>{t.participants} · {poll.participants}</strong>
    {options.map(o => <div key={o.id}>
      <div className="ad-row ad-spread">
        <span dir="auto">{o.label}</span>
        <bdi>{o.votes ?? 0} · {percent.format(o.ratio)}</bdi>
      </div>
      <progress aria-label={o.label} value={o.ratio} max={1}/>
    </div>)}
    <small>{t.resultsHint}</small>
    {!poll.anonymous && !!poll.ballots?.length && <details>
      <summary>{t.named}</summary>
      {poll.ballots.map((ballot, index) => <div key={index} className="ad-record">
        <bdi>{ballot.nickname}</bdi>
        <span>{options.filter(o => ballot.choices.includes(o.id)).map(o => o.label).join(' · ')}</span>
      </div>)}
    </details>}
  </section>
}

function Mailbox() {
  const { t, a, format } = useLabels()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<Mail>()
  if (selected) return <MailDetails mail={selected} back={() => setSelected(undefined)}/>
  return <>
    <h2>{a.inbox}</h2>
    <SearchBar query={query} setQuery={setQuery}>
      <select aria-label={a.status} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">{a.all}</option>
        {mailStates.map(status => <option key={status} value={status}>{a[status]}</option>)}
      </select>
    </SearchBar>
    <Remote load={() => adminRpc('admin_mail')}>
      {items => {
        const filtered = items.filter(m => (!filter || m.status === filter) && includes(query, m.title, m.body, t[m.category]))
        return !filtered.length ? <Empty/> : filtered.map(mail => <button key={mail.id}
          className="ad-entry" onClick={() => setSelected(mail)}>
          <span className="ad-grow">
            <span className="ad-row">
              <span className={'ad-pill ad-' + mail.status}>{a[mail.status]}</span>
              {mail.urgency && <span className={'ad-pill ad-' + mail.urgency}>{t[mail.urgency]}</span>}
              <strong dir="auto">{mail.title || t[mail.category]}</strong>
            </span>
            <small>{t[mail.category]} · {format(mail.created_at)}</small>
          </span>
          <ChevronRight className="ad-arrow"/>
        </button>)
      }}
    </Remote>
  </>
}

function MailDetails({ mail, back }: { mail: Mail; back: () => void }) {
  const { t, a, format } = useLabels()
  const [status, setStatus] = useState(mail.status)
  const [notes, setNotes] = useState(mail.notes ?? '')
  const [reply, setReply] = useState(false)
  const [published, setPublished] = useState(false)
  const { run, busy, message, saved, clear } = useAction()
  return <>
    <Back onClick={back}/>
    <section className="ad-card ad-stack">
      <div className="ad-row">
        <span className="ad-pill">{t[mail.category]}</span>
        {mail.urgency && <span className={'ad-pill ad-' + mail.urgency}>{t[mail.urgency]}</span>}
        <small>{format(mail.created_at)}</small>
      </div>
      {mail.title && <h2 dir="auto">{mail.title}</h2>}
      <p className="ad-body" dir="auto">{mail.body}</p>
      <strong><bdi>{mail.nickname || t.anonymous}</bdi></strong>
    </section>
    <form className="ad-card ad-stack" onChange={clear} onSubmit={e => {
      e.preventDefault()
      void run(() => adminRpc('update_mail', {
        p_id: mail.id, p_status: status, p_notes: notes,
      }))
    }}>
      <label>{a.status}
        <select value={status} onChange={e => setStatus(e.target.value as Mail['status'])}>
          {mailStates.map(s => <option value={s} key={s}>{a[s]}</option>)}
        </select>
      </label>
      <label>{a.notes}
        <textarea dir="auto" value={notes} rows={4} maxLength={5000}
          onChange={e => setNotes(e.target.value)}/>
      </label>
      {message}
      <div className="ad-row">
        <button className="ad-primary" disabled={busy}><Check/>{a.save}</button>
        {saved && <span role="status">{a.saved}</span>}
      </div>
    </form>
    {reply ? <NoticeEditor reply cancel={() => setReply(false)}
      done={() => { setReply(false); setPublished(true) }}/> :
      <div className="ad-row">
        <button onClick={() => { setReply(true); setPublished(false) }}><Megaphone/>{a.reply}</button>
        {published && <span role="status">{a.saved}</span>}
      </div>}
  </>
}

function Notices() {
  const { t, a, format } = useLabels()
  const [editing, setEditing] = useState<Notice | 'new'>()
  const [query, setQuery] = useState('')
  const { run, busy, message } = useAction()
  if (editing) return <NoticeEditor notice={editing === 'new' ? undefined : editing}
    cancel={() => setEditing(undefined)} done={() => setEditing(undefined)}/>
  return <>
    <div className="ad-row ad-spread">
      <h2>{t.announcements}</h2>
      <button className="ad-primary" onClick={() => setEditing('new')}><Plus/>{a.newNotice}</button>
    </div>
    <SearchBar query={query} setQuery={setQuery}/>
    {message}
    <Remote load={() => adminRpc('list_notices')}>
      {(items, reload) => {
        const filtered = items.filter(n => includes(query, n.title, n.body))
        return !filtered.length ? <Empty/> : filtered.map(notice => <article key={notice.id} className="ad-card ad-stack">
          <small>{format(notice.created_at)} · {names[notice.lang]}</small>
          <h3 dir="auto">{notice.title}</h3>
          <small>{a.translation} <bdi dir="ltr">{Object.keys(notice.translations).length}/{languages.length - 1}</bdi></small>
          <p className="ad-body" dir="auto">{notice.body}</p>
          <div className="ad-row">
            <button disabled={busy} onClick={() => setEditing(notice)}><Pencil/>{a.edit}</button>
            <button className="ad-danger" disabled={busy} onClick={() => {
              if (!window.confirm([a.delete, notice.title, a.confirm].join('\n'))) return
              void run(async () => {
                await adminRpc('delete_notice', { p_id: notice.id })
                reload()
              })
            }}><Trash2/>{a.delete}</button>
          </div>
        </article>)
      }}
    </Remote>
  </>
}

function NoticeEditor({ notice, reply, done, cancel }: {
  notice?: Notice; reply?: boolean; done: () => void; cancel: () => void
}) {
  const { t, a, lang } = useLabels()
  // The reply editor receives no Mail record. Only manually composed public text is sent.
  const [value, setValue] = useState<NoticeInput>(() => ({
    title: notice?.title ?? '', body: notice?.body ?? '',
    lang: notice?.lang ?? lang, translations: notice?.translations ?? {},
  }))
  const [translating, setTranslating] = useState(false)
  const { busy, run, message } = useAction()
  return <form className="ad-card ad-stack" onSubmit={e => {
    e.preventDefault()
    if (translating) return
    if (!reply && !confirmLanguages(value, a)) return
    if (reply && !window.confirm(a.privacy + '\n' + a.confirm)) return
    void run(async () => {
      await adminRpc('save_notice', { p_id: notice?.id ?? null, p_data: value })
      done()
    })
  }}>
    <fieldset className="ad-edit ad-stack" disabled={translating || busy}>
    <h2>{notice ? a.edit : reply ? a.reply : a.newNotice}</h2>
    {reply && <strong className="ad-inset">{a.privacy}</strong>}
    <TextEditor setTranslating={setTranslating} manualOnly={reply} value={value} update={setValue}/>
    {message}
    <div className="ad-row">
      <button className="ad-primary" disabled={busy}><Send/>{notice ? a.save : a.publish}</button>
      <button type="button" disabled={busy} onClick={cancel}>{t.cancel}</button>
    </div>
    </fieldset>
  </form>
}

function Team() {
  const { a } = useLabels()
  const [email, setEmail] = useState('')
  const { run, message, busy } = useAction()
  function changeRole(address: string, grant: boolean, reload: () => void) {
    if (!window.confirm([grant ? a.grant : a.revoke, address, a.confirm].join('\n'))) return
    void run(async () => {
      await adminRpc('set_admin', { p_email: address, p_grant: grant })
      setEmail('')
      reload()
    })
  }
  return <Remote load={() => adminRpc('admin_team')}>
    {(managers, reload) => <section className="ad-card ad-stack">
      <h2>{a.team}</h2>
      <small>{a.account}</small>
      <form className="ad-row" onSubmit={e => {
        e.preventDefault()
        changeRole(email.trim(), true, reload)
      }}>
        <input aria-label={a.email} placeholder={a.email} dir="ltr" className="ad-grow"
          type="email" required value={email} autoComplete="off" onChange={e => setEmail(e.target.value)}/>
        <button className="ad-primary" disabled={busy}><Plus/>{a.grant}</button>
      </form>
      {message}
      {managers.map(manager => <div className="ad-record" key={manager.id}>
        <span className="ad-pill">{manager.role}</span>
        <bdi className="ad-grow">{manager.email}</bdi>
        {manager.role !== 'R5' && <button className="ad-danger" disabled={busy}
          onClick={() => changeRole(manager.email, false, reload)}>{a.revoke}</button>}
      </div>)}
    </section>}
  </Remote>
}

function HistoryLog() {
  const { a, t, format } = useLabels()
  const [query, setQuery] = useState('')
  const actions: Record<string, string> = {
    create_poll: a.newPoll, edit_poll: a.edit + ' · ' + a.polls,
    publish_poll: a.publish + ' · ' + a.polls, close_poll: a.closePoll,
    extend_poll: a.extend, delete_poll: a.delete + ' · ' + a.polls,
    generate_codes: a.generate + ' · ' + a.codes, update_mail: a.edit + ' · ' + a.inbox,
    create_notice: a.newNotice, edit_notice: a.edit + ' · ' + t.announcements,
    delete_notice: a.delete + ' · ' + t.announcements, grant_admin: a.grant, revoke_admin: a.revoke,
  }
  const action = (item: Log) => actions[item.action] ?? item.action
  return <>
    <h2>{a.history}</h2>
    <SearchBar query={query} setQuery={setQuery}/>
    <Remote load={() => adminRpc('admin_logs')}>
      {items => {
        const filtered = items.filter(i => includes(query, action(i), i.actor, i.target ?? ''))
        return !filtered.length ? <Empty/> : <section className="ad-card">
          {filtered.map(item => <div key={item.id} className="ad-record">
            <span className="ad-pill">{action(item)}</span>
            <div className="ad-grow">
              <bdi>{item.actor}</bdi>
              {item.target && <small dir="ltr">{item.target}</small>}
            </div>
            <small>{format(item.created_at)}</small>
          </div>)}
        </section>
      }}
    </Remote>
  </>
}
