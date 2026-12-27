// Browser integration with the actual app and migrations. The Supabase
// Auth, translation and PostgREST boundary is emulated, entirely inside Playwright.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { chromium } from 'playwright-core'
import { asUser, withDatabase } from './db-server.mjs'
import { testMembers } from './members.mjs'

const endpoint = 'https://mot-test.invalid'
process.env.VITE_SUPABASE_URL = endpoint
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_local_fixture'
const languageKey = 'mot.language'
const email = 'manager@example.test'
const password = randomUUID()
const admin = randomUUID()
const base = '/mot-community-hub/'
const port = 4175
const url = 'http://127.0.0.1:' + port + base
const sessions = new Map()
const translated = []
let rejectedToken, refreshes = 0

function session(id, email) {
  const now = Math.floor(Date.now() / 1000)
  const claims = { sub: id, role: 'authenticated', exp: now + 3600, iat: now }
  // The test-only session identifier has no authority outside this in-memory map.
  const token = ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), randomUUID()].join('.')
  sessions.set(token, id)
  return {
    access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
    refresh_token: randomUUID(), user: { id, email, is_anonymous: !email, role: claims.role },
  }
}

async function handleRequest(pool, route) {
  const req = route.request()
  const path = new URL(req.url()).pathname
  const token = req.headers().authorization?.replace(/^Bearer /, '')
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
  }
  const json = (data, status = 200) => route.fulfill({ headers, status, json: data })
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
  const body = req.postDataJSON() ?? {}
  if (path === '/functions/v1/mot-translate') {
    if (sessions.get(token) !== admin) return json({ code: 'denied' }, 403)
    if (!rejectedToken) rejectedToken = token
    if (rejectedToken === token) return json({code:'session'},401)
    translated.push(body)
    if (body.title === 'Offline') return json({code:'unconfigured'},503)
    return json({code:'ok',translation:{
      title:body.target + (body.force ? ' revised' : ' draft'),body:body.body,
      options:body.options?.map(o => body.target + ' ' + o),
    }})
  }
  if (path === '/auth/v1/token') {
    if (body.refresh_token && rejectedToken) {
      refreshes++
      return json(session(admin, email))
    }
    return body.email === email && body.password === password
      ? json(session(admin, email))
      : json({ code: 'invalid_credentials', message: 'Invalid credentials' }, 400)
  }
  if (path === '/auth/v1/signup') {
    const id = randomUUID()
    await pool.query('insert into auth.users(id,is_anonymous) values ($1,true)', [id])
    return json(session(id))
  }
  if (path === '/auth/v1/logout') {
    sessions.delete(token)
    return route.fulfill({ status: 204, headers })
  }
  const rpc = path.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1]
  const keys = Object.keys(body)
  if (!rpc || keys.some(k => !/^p_[a-z_]+$/.test(k))) return json({ message: 'Bad API path' }, 404)
  const params = keys.map((k, i) => k + ' => $' + (i + 1))
  try {
    const [row] = await asUser(pool, sessions.get(token),
      'select public.' + rpc + '(' + params.join(', ') + ') as result', Object.values(body))
    if (row.result === '') return route.fulfill({ status: 204, headers })
    return json(row.result)
  } catch (error) {
    return json({ code: error.code, message: error.message }, 400)
  }
}

async function testFlow(pool, browser) {
  await pool.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())', [admin, email])
  await pool.query("insert into mot_private.admins values ($1, 'R5')", [admin])
  const errors = []
  async function newPage(width = 390, height = 844) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(10000)
    page.on('pageerror', e => errors.push(e.message))
    await page.route(endpoint + '/**', route => handleRequest(pool, route))
    return page
  }

  const page = await newPage(1000, 820)
  const panel = page.locator('.adm')
  const button = name => panel.getByRole('button', { name, exact: true })
  const field = name => panel.getByLabel(name, { exact: true })
  page.on('dialog', dialog => dialog.accept())
  await page.addInitScript(key => localStorage.setItem(key, 'en'), languageKey)
  await page.goto(url + '#/admin')
  await field('Email').fill(email)
  await field('Password').fill(password)
  await button('Sign in').click()
  await button('Create poll').click()
  await field('Title').fill('Battle date?')
  await field('Option 1').fill('Friday')
  await field('Option 2').fill('Sunday')
  await panel.locator('select').filter({ has: page.locator('option[value="zh-CN"]') }).last().selectOption('zh-CN')
  await field('Title').last().fill('战斗日？')
  await field('Option 1').last().fill('周五')
  await field('Option 2').last().fill('周日')
  await button('Auto Translate').click()
  await panel.getByText('Translation complete ♡').waitFor()
  assert.equal(refreshes,1)
  assert.equal(translated.length, 15)
  assert.equal(translated.some(t => t.target === 'zh-CN'), false)
  assert.equal(await panel.locator('progress').getAttribute('value'), '16')
  const section = lang => panel.locator('section.ad-inset').filter({
    has: page.locator('input[lang="' + lang + '"]'),
  })
  await section('ja').getByRole('button',{name:'Retranslate'}).click()
  await panel.locator('input[value="ja revised"]').waitFor()
  await section('ja').getByLabel('Title').fill('Edited preview')
  await section('fr').getByRole('button',{name:'Delete'}).click() // Exercise fallback below.
  assert.equal(translated.at(-1).force, true)
  await button('Save draft').click()
  await button('Edit').click()
  await field('Title').first().fill('Battle day?')
  await button('Save draft').click()
  await button('Publish').click()
  await button('End poll').waitFor()
  await page.screenshot({path:'test-results/admin.png',fullPage:true})
  const [{ polls }] = await asUser(pool, null, 'select public.list_polls() as polls')
  const [poll] = polls
  assert.equal(poll.title, 'Battle day?')
  assert.equal(poll.status, 'active')
  assert.equal(poll.translations.ja.title, 'Edited preview')
  assert.deepEqual(poll.translations.ja.options, ['ja Friday','ja Sunday'])
  assert.deepEqual(poll.translations['zh-CN'].options, ['周五', '周日'])
  console.log('✓ Admin session, draft creation, translation, editing and publishing')

  const member = await testMembers({ newPage, url, poll, languageKey })

  await page.reload()
  await panel.getByText(poll.title, { exact: true }).click()
  await panel.getByText('Participants · 1', { exact: true }).waitFor()
  assert.equal(await button('Edit').count(), 0)
  const download = page.waitForEvent('download')
  await button('Download CSV').click()
  const csv = await readFile(await (await download).path(), 'utf8')
  assert.ok(csv.includes('"Battle day?"') && csv.includes('"100%"'))
  await button('End poll').click()
  await panel.getByText('Closed', { exact: true }).waitFor()
  await member.goto(url+'#/poll/'+poll.id)
  await member.getByText('100%',{exact:true}).waitFor()
  assert.equal(await member.locator('.bar').count(),2)
  await button('Inbox').click()
  await panel.getByText('Mailbox test', { exact: true }).click()
  await panel.getByText('Hello from the alliance.', { exact: true }).waitFor()
  await panel.locator('select').selectOption('review')
  await field('Internal notes').fill('Private text')
  await button('Save').click()
  await panel.getByText('Saved', { exact: true }).waitFor()
  await button('Public response').click()
  assert.equal(await button('Auto Translate').count(), 0)
  assert.equal(await field('Message').inputValue(), '')
  await field('Title').fill('Follow-up')
  await field('Message').fill('Thanks for your feedback.')
  await button('Publish').click()
  await button('Public response').waitFor()
  const [{ mail }] = await asUser(pool, admin, 'select public.admin_mail() as mail')
  const [{ notices }] = await asUser(pool, null, 'select public.list_notices() as notices')
  assert.equal(mail[0].status, 'review')
  assert.equal(mail[0].notes, 'Private text')
  assert.equal(notices[0].body, 'Thanks for your feedback.')
  assert.doesNotMatch(JSON.stringify(notices), /Private text|Hello from the alliance/)
  await member.goto(url)
  await member.locator('.news').waitFor()
  await member.getByText('Follow-up', {exact:true}).waitFor()
  await member.screenshot({ path:'test-results/community.png', fullPage:true })
  assert.equal(translated.length,16)
  await page.setViewportSize({width:390,height:844})
  await button('Announcements').click()
  await button('New announcement').click()
  await field('Title').fill('Offline')
  await field('Message').fill('Example announcement')
  await button('Auto Translate').click()
  await panel.getByText(/Azure Translator is not configured/).waitFor()
  assert.equal(await panel.locator('textarea[lang="en"]').inputValue(),'Example announcement')
  assert.ok(await button('Publish').isEnabled())
  await field('Title').fill('News')
  await button('Auto Translate').click()
  await panel.getByText('Translation complete ♡').waitFor()
  assert.equal(translated.length,33)
  assert.ok(translated.every(t => !('notes' in t || 'translations' in t)))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true)
  await button('Publish').click()
  await button('New announcement').waitFor()
  const [{ list }] = await asUser(pool, null, 'select public.list_notices() as list')
  assert.equal(Object.keys(list.find(n => n.title === 'News').translations).length,16)
  await member.reload()
  await member.getByText('News',{exact:true}).waitFor()
  await member.locator('.pick-language').click()
  await member.locator('dialog').getByText('日本語',{exact:true}).click()
  await member.getByText('ja draft',{exact:true}).waitFor()
  await member.reload()
  await member.getByText('ja draft',{exact:true}).waitFor()
  assert.equal(translated.length,33)
  assert.equal(refreshes,1)
  console.log('✓ JWT renewal, saved announcement on language switch and reload, no provider calls')
  console.log('✓ Manual preservation, single retranslation, mobile announcements and missing credentials')
  await button('Sign out').click()
  await button('Sign in').waitFor()
  assert.deepEqual(errors, [])
  console.log('✓ Statistics, CSV, early closure, inbox, internal notes, separate public reply and logout')
}

await withDatabase(async pool => {
  const outDir = await mkdtemp(join(tmpdir(), 'mot-browser-'))
  let browser, server
  try {
    await mkdir('test-results', { recursive: true })
    await build({ logLevel: 'error', build: { outDir, emptyOutDir: false } })
    server = await preview({ base, build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true } })
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' })
    await testFlow(pool, browser)
  } finally {
    await browser?.close()
    await server?.close()
    await rm(outDir, { recursive: true, force: true })
  }
})
