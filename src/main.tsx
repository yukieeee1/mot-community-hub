import {createRoot} from 'react-dom/client'
import {Suspense, lazy, useEffect, useLayoutEffect, useState, type ReactNode} from 'react'
import {ChevronDown, ShieldCheck} from 'lucide-react'
import '@fontsource-variable/nunito'
import '@fontsource-variable/baloo-2'
import './style.css'
import {Flag, LanguageDialog, Welcome} from './Language'
import {messages,names,type Lang} from './locales'
import {Locale, Spinner, routes} from './common'

const Community = lazy(()=>import('./Community'))
const Admin = lazy(()=>import('./Admin'))
const storageKey = 'mot.language'
function preference(): Lang | null {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored && Object.hasOwn(names,stored)) return stored as Lang
  } catch { /* Language remains in memory for browsers without storage. */ }
  return null
}
const currentRoute = () => location.hash.slice(2) || 'home'

function Frame({lang,change,page,children}: {lang:Lang;change:()=>void;page:string;children:ReactNode}) {
  const t = messages[lang]
  return <div className="shell">
    <header className="site-head">
      <div className="container row spread">
        <a className="brand row" href="#/" aria-label={t.home}><img src="./mot.svg" alt="MOT"/><span>Community Hub</span></a>
        {page !== 'admin' && <nav>{routes.map(({id})=><a key={id} href={'#/'+id} aria-current={page===id?'page':undefined}>{t[id]}</a>)}</nav>}
        <button className="pick-language row" onClick={change} aria-label={t.language}><Flag lang={lang}/><bdi>{names[lang]}</bdi><ChevronDown size={15}/></button>
      </div>
    </header>
    <main className="container content" key={page}>{children}</main>
    <footer className="container row spread">
      <span dir="ltr">MOT Community Hub ♡ X Clash</span>
      {page==='admin'? <a href="#/">{t.home}</a>:<a className="row" href="#/admin"><ShieldCheck size={15}/> {t.admin}</a>}
    </footer>
  </div>
}

function App() {
  const [lang,setLang] = useState<Lang|null>(preference)
  const [switching,show] = useState(false)
  const [page,setPage] = useState(currentRoute)
  useEffect(()=>{
    function navigate() { setPage(currentRoute()); show(false); window.scrollTo(0,0) }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  useLayoutEffect(()=>{
    document.documentElement.lang=lang || 'en'
    document.documentElement.dir=lang==='ar'?'rtl':'ltr'
  },[lang])
  function pick(code:Lang) {
    if (!lang) window.scrollTo(0,0)
    setLang(code)
    show(false)
    try { localStorage.setItem(storageKey,code) } catch { /* See preference(). */ }
  }
  if (!lang) return <Welcome pick={pick}/>
  const t=messages[lang]
  return <Locale.Provider value={{t,lang}}>
    <Frame page={page} lang={lang} change={()=>show(true)}>
      <Suspense fallback={<Spinner/>}>{page==='admin'? <Admin t={t} lang={lang}/>:<Community page={page}/>}</Suspense>
    </Frame>
    {switching && <LanguageDialog lang={lang} pick={pick} close={()=>show(false)}/>}
  </Locale.Provider>
}

createRoot(document.getElementById('root')!).render(<App/>)
