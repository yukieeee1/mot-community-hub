import en from './en.ts'
import zhCN from './zh-CN.ts'
import zhTW from './zh-TW.ts'
import ja from './ja.ts'
import ko from './ko.ts'
import ru from './ru.ts'
import id from './id.ts'
import ms from './ms.ts'
import th from './th.ts'
import es from './es.ts'
import pt from './pt.ts'
import vi from './vi.ts'
import ar from './ar.ts'
import fr from './fr.ts'
import de from './de.ts'
import tr from './tr.ts'
import fil from './fil.ts'

export const messages = {
  en, 'zh-CN': zhCN, 'zh-TW': zhTW, ja, ko, ru, id, ms, th, es, pt, vi, ar, fr, de, tr, fil,
} satisfies Record<string, typeof en>
export type Lang = keyof typeof messages
export type Copy = typeof messages.en

export const names: Record<Lang, string> = {
  en: 'English',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  ru: 'Русский',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  th: 'ภาษาไทย',
  es: 'Español',
  pt: 'Português',
  vi: 'Tiếng Việt',
  ar: 'العربية',
  fr: 'Français',
  de: 'Deutsch',
  tr: 'Türkçe',
  fil: 'Filipino',
}
