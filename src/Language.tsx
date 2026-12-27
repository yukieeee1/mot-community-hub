import { useEffect, useRef } from 'react'
import { Check, ChevronRight, Heart, X } from 'lucide-react'
import { messages, names, type Lang } from './locales'
import './language.css'

const countries: Record<Lang,string> = {
  en:'us', 'zh-CN':'cn', 'zh-TW':'tw', ja:'jp', ko:'kr', ru:'ru', id:'id', ms:'my', th:'th',
  es:'es', pt:'br', vi:'vn', ar:'sa', fr:'fr', de:'de', tr:'tr', fil:'ph',
}
const flags = import.meta.glob('../node_modules/flag-icons/flags/4x3/{us,cn,tw,jp,kr,ru,id,my,th,es,br,vn,sa,fr,de,tr,ph}.svg',
  {eager: true, query: '?url', import: 'default'}) as Record<string,string>
export function Flag({lang}:{lang:Lang}) {
  return <img width="32" height="24" alt="" className="flag" src={flags['../node_modules/flag-icons/flags/4x3/'+countries[lang]+'.svg']} />
}
export const languages = Object.keys(names) as Lang[]
type OnPick = {pick: (lang:Lang)=>void}

function Options({pick,selected}: OnPick & {selected?:Lang}) {
  return <div className="languages">
    {languages.map(code => <button type="button" key={code} onClick={()=>pick(code)} className={code===selected?'is-selected':''}>
      <Flag lang={code}/><bdi lang={code}>{names[code]}</bdi>
      {code===selected?<Check size={19} />:<ChevronRight className="direction" size={18} strokeWidth={2.3}/>}
    </button>)}
  </div>
}
export function LanguageDialog({pick,lang,close}: OnPick & {lang: Lang; close:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el = dialog.current!
    el.showModal()
    return ()=> el.close()
  },[])
  return <dialog className="lang-dialog" ref={dialog} onCancel={close} aria-labelledby="choose-lang"
    onClick={e=>{ if(e.target===dialog.current) close() }}>
    <div>
      <div className="row spread"><h2 id="choose-lang">{messages[lang].choose}</h2>
        <button type="button" className="round-icon" aria-label={messages[lang].close} onClick={close}><X size={20}/></button>
      </div>
      <Options pick={pick} selected={lang}/>
    </div>
  </dialog>
}

export function Sky() {
  return <div className="sky" aria-hidden="true">
    <div className="clouds"/><div className="clouds front"/>
    <div className="decor left"><i/><i/><i/><i/><i/><i/><i/></div>
    <div className="decor right"><i/><i/><i/><i/><i/><i/><i/></div>
  </div>
}

export function Welcome({pick}:OnPick) {
  return <main className="splash" lang="en" dir="ltr">
    <Sky/>
    <div className="welcome">
      <div className="brand-sticker"><img alt="MOT" src="./mot.svg"/></div>
      <h1>Welcome to MOT <Heart aria-label="♡" className="welcome-heart"/></h1>
      <p>Choose your preferred language</p>
      <div className="lang-box">
        <div className="bunny-side" aria-hidden="true"><img src="./bunny.svg" alt=""/></div>
        <div className="mail-side" aria-hidden="true">
          <img src="./mail.svg" alt=""/>
          <svg viewBox="0 0 220 146" fill="none"><path d="M10 22C86 17 119 118 169 75C204 45 166 26 145 67S95 103 70 118" stroke="#f39ab7" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 9"/></svg>
        </div>
        <Options pick={pick}/>
      </div>
      <div className="signature" aria-hidden="true"><span/>MOT Community Hub<span/></div>
    </div>
  </main>
}
