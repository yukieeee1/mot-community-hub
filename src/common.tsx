import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react'
import {ArrowLeft, ChartNoAxesColumn, Heart, LoaderCircle, Mail, Megaphone, RotateCw, Vote} from 'lucide-react'
import { messages,names,type Lang,type Copy } from './locales'
import type {Poll,Notice} from './types'
import {errorText} from './api'

export const routes=[
  {id:'polls',Icon:Vote}, {id:'results',Icon:ChartNoAxesColumn},
  {id:'mailbox',Icon:Mail}, {id:'announcements',Icon:Megaphone},
] as const
export const Locale=createContext<{lang:Lang;t:Copy}>({lang:'en',t:messages.en})
export const useLocale=()=>useContext(Locale)

export function useQuery<T>(load:()=>Promise<T>,interval=0) {
  const loader=useRef(load)
  loader.current=load
  const revision=useRef(0)
  const [data,setData]=useState<T>()
  const [error,setError]=useState<unknown>()
  const [pending,setPending]=useState(false)
  const refresh=useCallback(async()=>{
    const request=++revision.current
    setPending(true)
    try {
      const response=await loader.current()
      if (request===revision.current) { setData(response); setError(undefined) }
    } catch(e) {
      if (request===revision.current) {
        if (['FORBIDDEN','NOT_FOUND'].includes((e as Error).message)) setData(undefined)
        setError(e)
      }
    } finally { if(request===revision.current) setPending(false) }
  },[])
  useEffect(()=>{
    void refresh()
    const timer=interval?setInterval(()=>{if(!document.hidden) void refresh()},interval):undefined
    return ()=>{ revision.current++; clearInterval(timer) }
  },[refresh,interval])
  return {data,error,pending,refresh}
}
export function Spinner() {
  const {t}=useLocale()
  return <p role="status" className="center muted"><LoaderCircle className="spin" size={23}/> {t.loading}</p>
}
export function Failure({error,retry}:{error:unknown;retry?:()=>void}){
  const {t}=useLocale()
  return <div className="failure row spread" role="alert">
    <span>{errorText(error,t)}</span>
    {retry && <button type="button" className="text-action row" onClick={retry}><RotateCw size={16}/>{t.retry}</button>}
  </div>
}
export function Back({href='#/',label}:{href?:string;label?:string}){
  const {t}=useLocale()
  return <a className="row text-action back" href={href}><ArrowLeft className="direction" size={18}/>{label||t.home}</a>
}

export function Heading({children}:{children:string}) {
  return <h1>{children.replace('♡','')} {children.includes('♡')&&<Heart className="welcome-heart" aria-label="♡"/>}</h1>
}
export function localize(item:Poll|Notice,lang:Lang) {
  const language = item.lang===lang||item.translations[lang]?lang:item.translations.en?'en':item.lang
  const translated = item.translations[language]
  return {language,title:translated?.title??item.title,body:translated?.body??item.body,options:translated?.options}
}
export function TranslationNote({language}:{language:Lang}){
  const {lang,t}=useLocale()
  return language!==lang?<small className="translation">{t.fallback} <bdi>{names[language]}</bdi></small>:null
}
export function useFormat() {
  const {lang}=useLocale()
  const format = new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short'})
  return (date:string)=> format.format(new Date(date))
}
