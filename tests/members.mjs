import assert from 'node:assert/strict'
import { messages } from '../src/locales/index.ts'

// Return the hosted Auth error for one attempt only. The next attempt reaches
// the normal fixture, as it would after the project owner enables sign-in.
async function disableAnonymousOnce(page, code) {
  await page.route('**/auth/v1/signup*', async route => {
    await route.fulfill({
      status: 422,
      headers: {'access-control-allow-origin':'*', 'access-control-expose-headers':'x-supabase-api-version', 'x-supabase-api-version':'2024-01-01'},
      json: {code, message:'Anonymous sign-ins are disabled'},
    })
  }, {times:1})
}

export async function testMembers({newPage, url, poll, languageKey}) {
  const page=await newPage(390,844)
  // A first-time visitor arriving on a deep link keeps that route when choosing a language.
  await page.goto(url+'#/poll/'+poll.id)
  await page.getByText('简体中文',{exact:true}).click()
  const title=page.locator('.poll-info h1')
  await title.waitFor()
  assert.equal(await title.textContent(),poll.translations['zh-CN'].title)
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),languageKey),'zh-CN')
  await page.reload()
  await title.waitFor()
  await page.locator('.pick-language').click()
  await page.getByText('Français',{exact:true}).click()
  await page.locator('.translation').waitFor()
  assert.equal(await title.textContent(),poll.title)
  await page.locator('.pick-language').click()
  await page.locator('dialog').getByText('English',{exact:true}).click()
  await page.getByText('Results will be available when voting ends.').waitFor()
  assert.equal(await page.locator('.bar').count(),0)
  await page.screenshot({path:'test-results/poll390.png',fullPage:true})
  await page.getByText('Friday',{exact:true}).click()
  const submit = page.getByRole('button',{name:'Submit vote'})
  await disableAnonymousOnce(page,'anonymous_provider_disabled')
  await submit.click()
  await page.getByText(messages.en.anonymousDisabled, {exact:true}).waitFor()
  assert.equal(await page.locator('input[type=radio]:checked').count(),1)
  await submit.click()
  await page.getByText('Thank you! Your voice matters ♡').waitFor()
  await page.getByText('Voted',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Voted',{exact:true}).waitFor()
  assert.equal(await page.locator('input[type=radio]:checked:disabled').count(),1)
  assert.equal(await page.getByRole('button',{name:'Submit vote'}).count(),0)
  await page.locator('.back').click()
  await page.locator('.shortcut.mailbox').waitFor()
  const writer = await newPage()
  await writer.goto(url + '#/mailbox')
  await writer.getByText('简体中文',{exact:true}).click()
  const draft = writer.locator('textarea[name=body]')
  await writer.locator('select[name=category]').selectOption('events')
  await writer.locator('[name=title]').fill('Mailbox test')
  await draft.fill('Hello from the alliance.')
  await disableAnonymousOnce(writer, 'signup_disabled')
  const send = writer.getByRole('button',{name:messages['zh-CN'].send})
  await send.click()
  await writer.getByText(messages['zh-CN'].anonymousDisabled, {exact:true}).waitFor()
  assert.equal(await draft.inputValue(),'Hello from the alliance.')
  await send.click()
  await writer.getByText(messages['zh-CN'].delivered, {exact:true}).waitFor()
  console.log('✓ Disabled sign-in and registration: precise error, retained choices and draft, successful retry')
  console.log('✓ First visit via share link, translated and fallback content, vote, persistent receipt, private mail')
  return page
}
