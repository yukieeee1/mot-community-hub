import {useEffect,useState, type FormEvent} from 'react'
import {BarChart3, Check, Clock3, Heart, Link, LockKeyhole, RotateCw, UsersRound} from 'lucide-react'
import {adminClient, adminRpc, rpc} from './api'
import {Back, Failure, localize, Spinner, TranslationNote, useFormat, useLocale, useQuery} from './common'
import type {Poll} from './types'

async function readPoll(id:string) {
  try {
    return await rpc('get_poll',{p_id:id})
  } catch(e) {
    // Only a signed-in administrator may open a poll restricted to the team.
    if ((e as Error).message==='NOT_FOUND' && (await adminClient?.auth.getSession())?.data.session) {
      return adminRpc('get_poll',{p_id:id})
    }
    throw e
  }
}

function Countdown({until,refresh}:{until:string;refresh:()=>void}) {
  const {t,lang}=useLocale()
  const [now,tick]=useState(Date.now)
  const end=Date.parse(until)
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),1000)
    // RPC is authoritative. If the device clock is off, regular polling rechecks the status.
    const delay=end-Date.now()
    const timeout=delay>=0&&delay<2147483000?setTimeout(refresh,delay+100):undefined
    return ()=>{clearInterval(timer);clearTimeout(timeout)}
  },[until,end,refresh])
  const seconds=Math.max(0,Math.ceil((end-now)/1000))
  const days=Math.floor(seconds/86400)
  const format = new Intl.NumberFormat(lang,{minimumIntegerDigits:2,useGrouping:false})
  const units = [Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60]
  return <span className="timer row"><Clock3 size={17}/><span>{t.remaining}</span>
    {days>0&&new Intl.NumberFormat(lang,{style:'unit',unit:'day',unitDisplay:'short'}).format(days)}
    <bdi dir="ltr">{units.map(x=>format.format(x)).join(':')}</bdi>
  </span>
}

function Share() {
  const {t}=useLocale()
  const [copied,setCopied]=useState(false)
  const [manual,setManual]=useState(false)
  async function copy(){
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true);setTimeout(()=>setCopied(false),3000)
    }catch{setManual(true)}
  }
  return manual?<input dir="ltr" aria-label={t.share} className="manual-link" readOnly onFocus={e=>e.target.select()} value={location.href}/>:
    <button className="row text-action" onClick={copy}>{copied?<><Check size={17}/>{t.copied}</>:<><Link size={17}/>{t.share}</>}</button>
}

function Ballot({poll,refresh,onSuccess}:{poll:Poll;refresh:()=>Promise<void>;onSuccess:()=>void}) {
  const {t,lang}=useLocale()
  const text=localize(poll,lang)
  const [choices,select]=useState(poll.my_choices)
  const [code,enter]=useState('')
  const [name,setName]=useState(poll.my_name||'')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<unknown>()
  const voted=poll.my_choices.length>0
  const [changing,setChanging]=useState(false)
  const editable=poll.status==='active' && (!voted || (poll.allow_change && changing))
  const multiple=poll.max_choices>1
  function toggle(option:string) {
    if(!multiple) select([option])
    else if(choices.includes(option)) select(choices.filter(x=>x!==option))
    else if(choices.length<poll.max_choices) select([...choices,option])
  }
  async function submit(e:FormEvent){
    e.preventDefault()
    if(!editable||busy) return
    if((!poll.anonymous&&!name.trim())||(!voted&&poll.strict&&!code.trim())||!choices.length){
      setError(new Error('INVALID_INPUT'));return
    }
    setBusy(true);setError(undefined)
    try{
      const vote=poll.visibility==='admins'?adminRpc:rpc
      await vote('cast_vote',{p_id:poll.id,p_choices:choices,p_code:code.trim(),p_name:name.trim()})
      enter('');setChanging(false)
      onSuccess()
      await refresh()
    }catch(e){
      setError(e)
      if(['DUPLICATE_VOTE','INVALID_INPUT','POLL_CLOSED','NOT_FOUND'].includes((e as Error).message)) void refresh()
    }finally{setBusy(false)}
  }
  return <form className="panel stack member-form" onSubmit={submit} noValidate>
    <fieldset disabled={busy}>
      <legend>{voted&&!changing?t.voted:multiple?t.pickMany.replace('{n}',String(poll.max_choices)):t.pickOne}</legend>
      {poll.options.map((option,i)=>{
        const checked=(editable?choices:poll.my_choices).includes(option.id)
        return <label key={option.id} className={'choice'+(checked?' chosen':'')+(editable?'':' readonly')}>
          <input type={multiple?'checkbox':'radio'} name="choice" checked={checked}
            disabled={!editable||(!checked&&choices.length>=poll.max_choices&&multiple)} onChange={()=>toggle(option.id)}/>
          <span dir="auto" lang={text.language}>{text.options?.[i]??option.label}</span>
          {checked&&<Check size={18}/>}
        </label>
      })}
    </fieldset>
    {voted&&!changing&&poll.allow_change&&poll.status==='active'&&
      <button type="button" className="btn secondary" onClick={()=>{select(poll.my_choices);setChanging(true)}}>{t.change}</button>}
    {editable&&<>
      {!poll.anonymous&&<label>{t.nickname} *
        <input maxLength={64} dir="auto" required value={name} onChange={e=>setName(e.target.value)}/>
      </label>}
      {poll.strict&&!voted&&<label>{t.code} *
        <input type="text" maxLength={64} autoComplete="off" dir="ltr" required value={code} onChange={e=>enter(e.target.value)}/>
      </label>}
      <div className="privacy">
        <p>{poll.anonymous?t.votePrivacy:t.namedHint} {!poll.allow_change&&t.finalVote}</p>
        <p>{poll.strict?t.strictHint:t.standardHint}</p>
      </div>
      {!!error&&<Failure error={error}/>}
      <div className="row actions">
        {changing&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setChanging(false);setError(undefined)}}>{t.cancel}</button>}
        <button type="submit" className="btn" disabled={busy||!choices.length}><Heart size={18}/>{busy?t.sending:t.vote}</button>
      </div>
    </>}
  </form>
}
function Results({poll}:{poll:Poll}) {
  const {t,lang}=useLocale()
  const content=localize(poll,lang)
  const percent=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1})
  if(poll.options[0]?.votes==null) return <p className="panel muted row"><LockKeyhole size={18}/>{poll.results==='private'?t.hidden:t.afterClose}</p>
  return <section className="panel stack">
    <h2 className="row"><BarChart3 size={24}/>{poll.status==='closed'?t.results:t.live}</h2>
    {poll.options.map(({id,label,votes},i)=>{
      const ratio=poll.participants?(votes||0)/poll.participants:0
      const value=percent.format(ratio)
      const name=content.options?.[i]??label
      return <div className="result" key={id}>
        <div className="row spread"><bdi lang={content.language}>{name}</bdi><span>{t.votes} · {votes} <strong>{value}</strong></span></div>
        <div className="bar" role="meter" aria-label={name} aria-valuenow={ratio*100} aria-valuetext={value} aria-valuemin={0} aria-valuemax={100}>
          <div style={{width:ratio*100+'%'}}/>
        </div>
      </div>
    })}
    {poll.max_choices>1&&<small className="muted">{t.resultsHint}</small>}
  </section>
}
export default function PollPage({id}:{id:string}) {
  const {lang,t}=useLocale()
  const date=useFormat()
  const {data:poll,error,pending,refresh}=useQuery(()=>readPoll(id),20000)
  const [success,setSuccess]=useState(false)
  const text=poll&&localize(poll,lang)
  return <div className="reading stack">
    <div className="row spread group-title">
      <Back href={poll?.visibility==='admins'?'#/admin':'#/'} label={poll?.visibility==='admins'?t.admin:t.home}/>
      <div className="row">
        {poll&&<Share/>}
        <button type="button" className="round-icon" aria-label={t.refresh} disabled={pending} onClick={refresh}>
          <RotateCw className={pending?'spin':''} size={17}/>
        </button>
      </div>
    </div>
    {!!error&&<Failure error={error} retry={refresh}/>}
    {success&&<div role="status" className="thanks row"><Heart size={20} fill="currentColor"/>{t.success}</div>}
    {poll&&text?<><section className="panel stack poll-info">
      <div className="tags row">
        <span className={'tag '+poll.status}>{t[poll.status]}</span>
        <span className="tag">{poll.anonymous?t.anonymous:t.named}</span>
        <span className="tag">{poll.strict?t.strict:t.standard}</span>
      </div>
      <div><h1 lang={text.language} dir="auto">{text.title}</h1><TranslationNote language={text.language}/></div>
      {text.body&&<p className="prose" dir="auto" lang={text.language}>{text.body}</p>}
      <div className="row spread meta">
        <span><UsersRound size={18}/>{t.participants} · {poll.participants}</span>
        {poll.status!=='closed'&&<Countdown refresh={refresh} until={poll.status==='active'?poll.ends_at:poll.starts_at}/>}
      </div>
      <div className="row spread dates"><span>{t.starts} · {date(poll.starts_at)}</span><span>{t.ends} · {date(poll.ends_at)}</span></div>
    </section>
    {(poll.status!=='closed'||poll.my_choices.length>0)&&<Ballot key={poll.options[0]?.id} poll={poll} refresh={refresh} onSuccess={()=>{setSuccess(true);window.scrollTo(0,0)}}/>}
    <Results poll={poll}/></>:!error?<Spinner/>:null}
  </div>
}
