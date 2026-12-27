import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const root='/mot-community-hub/'
const server=await preview({base:root,preview:{port:4174,host:'127.0.0.1',strictPort:true}})
let browser
try{
  await mkdir('test-results',{recursive:true})
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
  const page=await browser.newPage({reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('http://127.0.0.1:4174'+root)
  await page.locator('.welcome').waitFor()
  assert.equal(await page.locator('.languages button').count(),17)
  async function capture(name,width,height){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(160)
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
    assert.deepEqual(await page.evaluate(()=>[...document.images].filter(x=>!x.naturalWidth).map(x=>x.src)),[])
    await page.screenshot({path:'test-results/'+name+width+'.png',fullPage:true})
  }
  for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[320,700]]) await capture('welcome',width,height)
  await page.getByText('English',{exact:true}).click()
  await page.locator('.hero').waitFor()
  await capture('home',1440,900)
  await capture('home',390,844)
  await page.locator('.shortcut.mailbox').click()
  await page.locator('textarea').waitFor()
  await capture('mail',390,844)
  await page.locator('textarea').fill('Test')
  await page.locator('.pick-language').click()
  await page.getByText('العربية',{exact:true}).click()
  await page.waitForFunction(()=>document.documentElement.dir==='rtl')
  assert.equal(await page.locator('textarea').inputValue(),'Test')
  await capture('arabic',390,844)
  await page.reload()
  await page.waitForFunction(()=>document.documentElement.dir==='rtl')
  await page.locator('textarea').waitFor()
  assert.deepEqual(errors,[])
  console.log('✓ Production subpath, 5 breakpoints, flags, navigation, language persistence, RTL, form preservation')
}finally{
  await browser?.close()
  await server.close()
}
