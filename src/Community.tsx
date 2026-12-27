import { useState, type FormEvent } from 'react'
import { Bell, CalendarClock, Check, ChevronRight, Clock3, Heart, Inbox, LockKeyhole, Send, UsersRound, Vote } from 'lucide-react'
import { rpc } from './api'
import { Back, Failure, Heading, localize, routes, Spinner, TranslationNote, useFormat, useLocale, useQuery } from './common'
import type { Notice, Poll, MailInput } from './types'
import PollPage from './PollPage'
import './community.css'

function Empty({children}:{children:string}) {
  return <div className="empty"><Inbox size={32} strokeWidth={1.6}/><p>{children}</p></div>
}
function Summary({poll}:{poll:Poll}) {
  const {t,lang}=useLocale()
  const date=useFormat()
  const {language,title}=localize(poll,lang)
  const start=poll.status==='upcoming'
  return <a className="preview-row row" href={'#/poll/'+poll.id}>
    <div>
      <div className="row tags">
        <span className={'tag '+poll.status}>{t[poll.status]}</span>
        {poll.my_choices.length>0&&<span className="tag"><Check size={14}/>{t.voted}</span>}
        {poll.strict&&<span className="tag"><LockKeyhole size={13}/>{t.strict}</span>}
      </div>
      <h3 lang={language} dir="auto">{title}</h3><TranslationNote language={language}/>
      <div className="row meta">
        <span><Clock3 size={15}/>{start?t.starts:t.ends} {date(start?poll.starts_at:poll.ends_at)}</span>
        <span><UsersRound size={16}/>{t.participants} · {poll.participants}</span>
      </div>
    </div>
    <ChevronRight size={19} className="direction"/>
  </a>
}
function Announcement({item,short=false}:{item:Notice;short?:boolean}) {
  const {lang}=useLocale()
  const {language,title,body}=localize(item,lang)
  const date=useFormat()
  const content=<>
    <small className="meta row"><CalendarClock size={15}/>{date(item.created_at)}</small>
    <h3 lang={language} dir="auto">{title}</h3>
    <TranslationNote language={language}/>
    <p className="prose" lang={language} dir="auto">{body}</p>
  </>
  return short?<a className="preview-row brief" href="#/announcements">{content}</a>:<article className="panel">{content}</article>
}

function Home() {
  const {t}=useLocale()
  const {data,error,refresh}=useQuery(async()=>{
    const [polls,notices]=await Promise.all([rpc('list_polls'),rpc('list_notices')])
    return {polls:polls.filter(p=>p.status==='active'),notices}
  },60000)
  return <div className="home stack">
    <section className="hero">
      <div className="hero-copy">
        <Heading>{t.welcome}</Heading><p>{t.motto}</p>
      </div>
      <img className="hero-bunny" src="./bunny.svg" alt=""/>
      <img className="hero-mail" src="./mail.svg" alt=""/>
      <Heart aria-hidden="true" className="floating-heart"/>
    </section>
    <div className="shortcuts">
      {routes.map(({id,Icon})=><a key={id} className={'panel shortcut '+id} href={'#/'+id}>
        <span className="route-icon"><Icon size={26} strokeWidth={2}/></span>
        <span>{t[id]}{id==='polls'&&data&&<b className="count">{data.polls.length}</b>}</span>
        <ChevronRight className="direction" size={18}/>
      </a>)}
    </div>
    {error?<Failure error={error} retry={refresh}/>:!data?<Spinner/>:null}
    {data&&<div className="news">
      <section className="panel">
        <div className="row spread group-title">
          <h2 className="row"><Vote/>{t.polls}</h2>
          <a className="row text-action" href="#/polls">{t.viewAll}<ChevronRight className="direction" size={16}/></a>
        </div>
        {data.polls.length?data.polls.slice(0,3).map(p=><Summary key={p.id} poll={p}/>):<Empty>{t.emptyPolls}</Empty>}
      </section>
      <section className="panel">
        <div className="row spread group-title">
          <h2 className="row"><Bell/>{t.announcements}</h2>
          <a className="row text-action" href="#/announcements">{t.viewAll}<ChevronRight className="direction" size={16}/></a>
        </div>
        {data.notices.length?data.notices.slice(0,3).map(n=><Announcement key={n.id} item={n} short/>):<Empty>{t.emptyNotices}</Empty>}
      </section>
    </div>}
  </div>
}

function PollList({history}:{history:boolean}) {
  const {t}=useLocale()
  const {data,error,refresh}=useQuery(()=>rpc('list_polls'),30000)
  const polls=data?.filter(p=>p.status===(history?'closed':'active'))
  if(history) polls?.sort((a,b)=>Date.parse(b.ends_at)-Date.parse(a.ends_at))
  const upcoming=history?[]:data?.filter(p=>p.status==='upcoming').sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))
  return <div className="reading stack">
    <Back/>
    <h1>{history?t.results:t.polls}{polls&&<b className="count">{polls.length}</b>}</h1>
    {error?<Failure error={error} retry={refresh}/>:!data?<Spinner/>:null}
    {polls&&<section className="panel">
      {polls.length?polls.map(p=><Summary key={p.id} poll={p}/>):<Empty>{history?t.emptyResults:t.emptyPolls}</Empty>}
    </section>}
    {!!upcoming?.length&&<><h2>{t.upcoming}</h2><section className="panel">
      {upcoming.map(p=><Summary key={p.id} poll={p}/>)}
    </section></>}
  </div>
}
function Notices(){
  const {t}=useLocale()
  const {data,error,refresh}=useQuery(()=>rpc('list_notices'))
  return <div className="reading stack">
    <Back/><h1>{t.announcements}</h1>
    {error?<Failure error={error} retry={refresh}/>:!data?<Spinner/>:null}
    {data?.map(n=><Announcement item={n} key={n.id}/>)}
    {data?.length===0&&<div className="panel"><Empty>{t.emptyNotices}</Empty></div>}
  </div>
}

const categories:MailInput['category'][]=['leadership','rules','events','conflict','strategy','future','other']
function Mailbox(){
  const {t}=useLocale()
  const [busy,setBusy]=useState(false)
  const [done,setDone]=useState(false)
  const [error,setError]=useState<unknown>()
  const [length,setLength]=useState(0)
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy) return
    const form=new FormData(event.currentTarget)
    const field=(key:string)=>String(form.get(key)??'').trim()
    if(field('website') || !field('body') || !field('category')) return setError(new Error('INVALID_INPUT'))
    const data:MailInput={
      category:field('category') as MailInput['category'], urgency:field('urgency') as MailInput['urgency'],
      title:field('title'),body:field('body'),nickname:field('nickname')
    }
    setBusy(true);setError(undefined)
    try{
      await rpc('send_mail',{p_data:data})
      setDone(true);setLength(0)
      window.scrollTo(0,0)
    } catch(e){ setError(e) } finally{ setBusy(false) }
  }
  return <div className="reading stack">
    <Back/>
    <div className="mail-head row"><div><Heading>{t.mailTitle}</Heading><p>{t.mailIntro}</p></div><img src="./mail.svg" alt=""/></div>
    {done?<section role="status" className="panel success stack">
      <img src="./bunny.svg" alt=""/><h2>{t.delivered}</h2>
      <button className="btn secondary" onClick={()=>setDone(false)}>{t.another}</button>
    </section>:<form autoComplete="off" className="panel stack member-form" onSubmit={send} noValidate>
      <div className="fields">
        <label>{t.category} *
          <select name="category" required defaultValue="">
            <option value="" disabled>—</option>
            {categories.map(k=><option key={k} value={k}>{t[k]}</option>)}
          </select>
        </label>
        <label>{t.urgency} <small>({t.optional})</small>
          <select name="urgency">
            <option value="">—</option>
            <option value="low">{t.low}</option><option value="normal">{t.normal}</option><option value="high">{t.high}</option>
          </select>
        </label>
      </div>
      <label>{t.title} <small>({t.optional})</small><input dir="auto" name="title" maxLength={160}/></label>
      <label>{t.body} *
        <textarea dir="auto" name="body" required rows={6} maxLength={5000} onChange={e=>setLength(e.currentTarget.value.length)}/>
        <small className="counter"><bdi dir="ltr">{length} / 5000</bdi></small>
      </label>
      <label>{t.nickname} <small>({t.optional})</small><input dir="auto" name="nickname" maxLength={64}/></label>
      <input name="website" autoComplete="off" tabIndex={-1} aria-hidden="true" className="trap"/>
      <p className="privacy"><LockKeyhole size={16}/>{t.privacy}</p>
      {!!error&&<Failure error={error}/>}
      <button className="btn" disabled={busy}><Send size={18}/>{busy?t.sending:t.send}</button>
    </form>}
  </div>
}

export default function Community({page}:{page:string}){
  if(page==='home') return <Home/>
  if(page==='polls'||page==='results') return <PollList history={page==='results'}/>
  if(page==='mailbox') return <Mailbox/>
  if(page==='announcements') return <Notices/>
  if(/^poll\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(page)) return <PollPage id={page.slice(5)}/>
  return <div className="reading stack"><Back/><Failure error={new Error('NOT_FOUND')}/></div>
}
