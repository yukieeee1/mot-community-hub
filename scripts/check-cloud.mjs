// Read-only, called by the Pages release job. Never log headers, responses or member content.
import assert from 'node:assert/strict'

const url = process.env.VITE_SUPABASE_URL
const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
assert.ok(url && apikey, 'Missing public configuration')
assert.equal(new URL(url).protocol, 'https:')

async function request(path, method = 'POST') {
  return fetch(new URL(path, url), {
    method, redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { apikey, 'Content-Type': 'application/json', 'User-Agent': 'MOT-Pages-Release-Check/1.0' },
    body: method === 'POST' ? '{}' : undefined,
  })
}

for (const rpc of ['list_polls', 'list_notices']) {
  const response = await request('/rest/v1/rpc/' + rpc)
  assert.equal(response.status, 200, rpc + ' is not ready. Check Supabase and migrations.')
  assert.ok(Array.isArray(await response.json()), rpc + ' must return a list.')
  console.log(rpc + ' available')
}
const inbox = await request('/rest/v1/rpc/admin_mail')
assert.ok([401, 403, 404].includes(inbox.status), 'Check anonymous access to the inbox')
console.log('Private inbox access denied to visitors')

const auth = await request('/auth/v1/settings', 'GET')
if (auth.ok) {
  const settings = await auth.json()
  const anonymousEnabled = settings.external?.anonymous_users ?? settings.external?.anonymous
  if (anonymousEnabled === true && settings.disable_signup !== true) {
    console.log('Anonymous sign-in enabled')
  } else {
    console.warn('::warning::Check Allow anonymous sign-ins and new user registration in Supabase Authentication.')
  }
  if (settings.external?.email === false) console.warn('::warning::Enable Email login for admins in Supabase Authentication.')
} else {
  console.warn('::warning::Check sign-in options manually in Supabase Authentication.')
}

const translator = await request('/functions/v1/mot-translate?check=pages-anonymous-denial')
assert.equal(translator.status, 401, 'Translator must reject requests without a login')
assert.equal((await translator.json()).code, 'denied')
console.log('Translation endpoint active and anonymous request denied')
