const languages = new Set([
  'en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'ru', 'id', 'ms', 'th',
  'es', 'pt', 'vi', 'ar', 'fr', 'de', 'tr', 'fil',
])
const azureCode = (lang: string) => lang === 'zh-CN' ? 'zh-Hans' : lang === 'zh-TW' ? 'zh-Hant' : lang

function valid(value: unknown, max: number): value is string {
  return typeof value === 'string' && !!value.trim() && !value.includes('\0') && [...value].length <= max
}

function parse(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !['source','target','title','body','options','force'].includes(k))) return
  const { source, target, title, body, options, force } = input as Record<string, unknown>
  if (typeof source !== 'string' || typeof target !== 'string' ||
      !languages.has(source) || !languages.has(target) || source === target ||
      typeof force !== 'boolean' || !valid(title, 160)) return
  const poll = options !== undefined
  if (poll && (!Array.isArray(options) || options.length < 2 || options.length > 12 ||
      !options.every(o => valid(o, 200)))) return
  if (!(poll && body === '') && !valid(body, 5000)) return
  const parts: string[] = [title, body, ...(Array.isArray(options) ? options : [])]
  return { source, target, parts, force, poll }
}

type Env = (key: string) => string | undefined

// Each invocation translates exactly one target. Never accept an endpoint,
// membership claim, credential, quota amount or unstructured metadata from the UI.
export async function handle(request: Request, env: Env, call: typeof fetch = fetch) {
  const origin = request.headers.get('origin') || ''
  const headers = {
    'Access-Control-Allow-Origin': /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      ? origin : 'https://yukieeee1.github.io',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store', 'Vary': 'Origin',
  }
  const reply = (status: number, code: string, translation?: unknown) =>
    Response.json({ code, translation }, { status, headers })
  // Stages only. Never log headers, credentials, identities, drafts or Azure responses.
  const fail = (status: number, code: string, stage: string, upstream?: number) => {
    console.warn(JSON.stringify({ event: 'mot_translate', stage, status, upstream }))
    return reply(status, code)
  }
  if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 })
  if (request.method !== 'POST') return reply(405, 'invalid')
  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer [^\s]+$/i.test(authorization)) return fail(401, 'denied', 'missing_bearer')

  try {
    const url = env('SUPABASE_URL')!
    const common = { redirect: 'error' as const, method: 'POST' }
    const userHeaders = { apikey: env('SUPABASE_ANON_KEY')!, authorization, 'Content-Type': 'application/json' }
    const auth = await call(url + '/auth/v1/user', {
      headers: userHeaders, signal: AbortSignal.timeout(6000), redirect: 'error',
    })
    if (!auth.ok) {
      if (auth.status >= 500 || auth.status === 429) return fail(503, 'failed', 'auth_service', auth.status)
      return fail(401, 'session', 'auth_user', auth.status)
    }
    const user = await auth.json()
    if (!user.id || user.is_anonymous) return fail(403, 'denied', 'anonymous')
    const me = await call(url + '/rest/v1/rpc/admin_me', {
      ...common, headers: userHeaders, body: '{}', signal: AbortSignal.timeout(6000),
    })
    if (me.status === 401) return fail(401, 'session', 'admin_jwt', me.status)
    if (me.status >= 500 || me.status === 429) return fail(503, 'failed', 'admin_service', me.status)
    const admin = me.ok && await me.json()
    if (admin?.id !== user.id || !['R4','R5'].includes(admin.role)) return fail(403, 'denied', 'admin_role', me.status)

    if (!request.headers.get('content-type')?.startsWith('application/json') ||
        Number(request.headers.get('content-length')) > 100000) return reply(400, 'invalid')
    const data = parse(await request.json().catch(() => null))
    if (!data) return reply(400, 'invalid')
    const key = env('AZURE_TRANSLATOR_KEY')?.trim()
    const region = env('AZURE_TRANSLATOR_REGION')?.trim().toLowerCase()
    if (!key || !region) return fail(503, 'unconfigured', 'configuration')

    const service = env('SUPABASE_SERVICE_ROLE_KEY')!
    async function rpc(name: string, body: object) {
      const response = await call(url + '/rest/v1/rpc/mot_' + name + '_translation', {
        ...common, signal: AbortSignal.timeout(6000),
        headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error('reservation unavailable')
      return await response.json()
    }
    const { source, target, parts, force, poll } = data
    const bytes = new TextEncoder().encode(JSON.stringify([source, target, parts]))
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const p_digest = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('')
    const p_units = parts.reduce((sum, part) => sum + part.length, 0)
    const claim = await rpc('claim', { p_digest, p_units, p_force: force })
    if (claim.status === 'cached') return reply(200, 'ok', claim.translation)
    if (claim.status === 'quota') return reply(429, 'quota')
    if (claim.status !== 'claimed' || !claim.ticket) return reply(409, 'busy')

    let result = null
    try {
      const query = new URLSearchParams({
        'api-version': '3.0', from: azureCode(source), to: azureCode(target), textType: 'plain',
      })
      const texts = parts.filter(Boolean)
      const response = await call('https://api.cognitive.microsofttranslator.com/translate?' + query, {
        ...common, signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': key,
          // Global single-service Translator uses key-only authentication.
          ...(region === 'global' ? {} : { 'Ocp-Apim-Subscription-Region': region }) },
        body: JSON.stringify(texts.map(Text => ({ Text }))),
      })
      // A provider auth failure must never trigger a Supabase session refresh.
      if (response.status === 401) return fail(502, 'azure_auth', 'azure_auth', 401)
      if (response.status === 429 || response.status === 403) return fail(429, 'limited', 'azure_limit', response.status)
      if (!response.ok) return fail(502, 'failed', 'azure_response', response.status)
      const rows = await response.json()
      if (!Array.isArray(rows) || rows.length !== texts.length) return reply(502, 'failed')
      let i = 0
      const [title, body, ...options] = parts.map(part => part ? rows[i++]?.translations?.[0]?.text : '')
      if (!valid(title, 160) || (parts[1] && !valid(body, 5000)) ||
          options.some(o => !valid(o, 200)) ||
          new Set(options.map(o => o.trim().toLowerCase())).size !== options.length) {
        return reply(422, 'manual')
      }
      result = { title, body, ...(poll && { options }) }
    } finally {
      const saved = await rpc('finish', { p_digest, p_ticket: claim.ticket, p_result: result })
      if (saved !== true) throw new Error('expired reservation')
    }
    return reply(200, 'ok', result)
  } catch {
    // Never return upstream messages or log request bodies, tokens or provider keys.
    return fail(502, 'failed', 'transport_or_storage')
  }
}
