import {createClient, type SupabaseClient} from '@supabase/supabase-js'
import type { API } from './types'
import type { Copy } from './locales'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
// Each site under an owner.github.io domain shares an origin. Namespace credentials by project and role.
function client(role: 'admin' | 'member') {
  if (!url || !key) return null
  try {
    const storageKey = 'mot-' + new URL(url).hostname + '-' + role
    return createClient(url, key, {
      auth: { storageKey, detectSessionInUrl: false, ...(role === 'admin' && {storage: sessionStorage}) },
    })
  } catch { return null }
}
export const adminClient = client('admin')
const memberClient = client('member')
export const configured = Boolean(memberClient && adminClient)

let creatingSession: Promise<void> | undefined

async function ensureMember(db: SupabaseClient) {
  const current = await db.auth.getSession()
  if (current.error) throw current.error
  if (current.data.session) return
  // Only create anonymous accounts on a write. Keep refresh tokens in the Supabase SDK.
  creatingSession ??= db.auth.signInAnonymously().then(({ error }) => {
    if (error) throw error
  }).finally(() => { creatingSession = undefined })
  return creatingSession
}

function makeRpc(db: SupabaseClient | null) {
  return async function rpc<K extends keyof API>(
    name: K, ...args: API[K][0] extends undefined ? [] : [API[K][0]]
  ): Promise<API[K][1]> {
    if (!db) throw new Error('NO_CONFIG')
    if (db === memberClient && (name === 'cast_vote' || name === 'send_mail')) await ensureMember(db)
    const {data, error} = await db.rpc(name, args[0] ?? {}).abortSignal(AbortSignal.timeout(25000))
    if (error) throw error
    return data
  }
}

export const rpc = makeRpc(memberClient)
export const adminRpc = makeRpc(adminClient)

export function errorText(error: unknown, t: Copy) {
  const e = error as {message?:string;code?:string;status?:number} | null
  const dict: Record<string,keyof Copy> = {
    NO_CONFIG:'noConfig', DUPLICATE_VOTE:'duplicate', INVALID_CODE:'badCode', POLL_CLOSED:'inactive',
    NOT_FOUND:'missing', FORBIDDEN:'denied', RATE_LIMIT:'rate', INVALID_INPUT:'invalid', POLL_LOCKED:'locked',
    anonymous_provider_disabled:'anonymousDisabled', signup_disabled:'anonymousDisabled',
    invalid_credentials:'loginError', email_not_confirmed:'loginError', over_request_rate_limit:'rate'
  }
  const message = e?.message || ''
  return t[e?.status === 429 ? 'rate' : Object.hasOwn(dict,message) ? dict[message] :
    e?.code && Object.hasOwn(dict,e.code) ? dict[e.code] : 'failed']
}
