import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../supabase/functions/mot-translate/handler.ts'

const base = { source:'zh-CN',target:'zh-TW',title:'投票',body:'',options:['是','否'],force:false }
async function run({role='R4', user={id:'one'}, auth=true, body=base, configured=true,
  state='claimed', upstream=200, invalid=false, region=' Global ', authStatus=200}={}) {
  const calls=[]
  const fake = async (url,init) => {
    const path = new URL(url).pathname.split('/').pop()
    const payload = init.body && JSON.parse(init.body)
    calls.push({url,path,headers:init.headers,payload})
    const json = value => Response.json(value)
    if (path==='user') return Response.json(user,{status:authStatus})
    if (path==='admin_me') return json({id:'one',role})
    if (path==='mot_claim_translation') return json({status:state,ticket:'test',translation:{title:'hit'}})
    if (path==='mot_finish_translation') return json(true)
    if (path==='translate') return Response.json(invalid ? [] :
      payload.map(({Text}) => ({translations:[{text:'T'+Text}]})),{status:upstream})
    throw Error('Unexpected endpoint')
  }
  const request = new Request('https://test.invalid/',{method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json',...(auth && {Authorization:'Bearer fixture'})}})
  const result = await handle(request,k => k==='SUPABASE_URL' ? 'https://test.invalid' :
    !configured && k.startsWith('AZURE_') ? undefined : k==='AZURE_TRANSLATOR_REGION' ? region : k, fake)
  const data = await result.json()
  assert.doesNotMatch(JSON.stringify(data), /AZURE_|SERVICE_ROLE|fixture/)
  return {data,status:result.status,calls}
}

test('deny unauthenticated, non-admin, anonymous and mismatched identity before reserving',async()=>{
  for (const opts of [{auth:false},{role:'member'},{user:{id:'one',is_anonymous:true}},{user:{id:'two'}}]) {
    const result = await run(opts)
    assert.equal(result.data.code,'denied')
    assert.ok(result.calls.every(c=>['user','admin_me'].includes(c.path)))
  }
})
test('strict input projection and disabled service never call Azure',async()=>{
  for (const patch of [{notes:'secret'},{target:'xx'},{target:'zh-CN'},{options:['A']},{body:12}]) {
    assert.equal((await run({body:{...base,...patch}})).data.code,'invalid')
  }
  assert.equal((await run({configured:false})).data.code,'unconfigured')
  for (const state of ['quota','busy','cached']) {
    const r = await run({state})
    assert.equal(r.data.code,state==='cached'?'ok':state)
    assert.equal(r.calls.at(-1).path,'mot_claim_translation')
  }
})
test('R4 polls preserve indexes, isolate credentials and reserve before sending',async()=>{
  const {calls,data} = await run()
  assert.deepEqual(calls.map(c=>c.path),['user','admin_me','mot_claim_translation','translate','mot_finish_translation'])
  assert.equal(calls[2].payload.p_units,4)
  assert.match(calls[3].url,/from=zh-Hans&to=zh-Hant/)
  assert.deepEqual(calls[3].payload,[{Text:'投票'},{Text:'是'},{Text:'否'}])
  assert.equal(calls[3].headers.Authorization,undefined)
  assert.ok(calls.filter(c=>c.path!=='translate').every(c=>!JSON.stringify(c).includes('AZURE_')))
  assert.deepEqual(data.translation,{title:'T投票',body:'',options:['T是','T否']})
})
test('R5 announcements, provider rate limit and incomplete responses',async()=>{
  const {data} = await run({role:'R5',body:{...base,options:undefined,body:'正文',target:'fil'}})
  assert.deepEqual(data.translation,{title:'T投票',body:'T正文'})
  for (const opts of [{upstream:429},{upstream:500},{invalid:true}]) {
    const r = await run(opts)
    assert.equal(r.data.code,opts.upstream===429?'limited':'failed')
    assert.equal(r.calls.at(-1).payload.p_result,null)
    assert.equal(r.calls.filter(c=>c.path==='translate').length,1)
  }
})

test('JWT failures stop before Azure, while Azure rejects never become browser 401s',async()=>{
  const expired = await run({authStatus:401})
  assert.equal(expired.status,401)
  assert.equal(expired.data.code,'session')
  assert.equal(expired.calls.length,1)
  const provider = await run({upstream:401})
  assert.equal(provider.status,502)
  assert.equal(provider.data.code,'azure_auth')
  assert.equal(provider.calls.at(-1).payload.p_result,null)
})
test('Global omits the region header, regional subscriptions retain it',async()=>{
  for (const region of ['GLOBAL',' Global ', 'southeastasia']) {
    const {calls,status} = await run({region})
    assert.equal(status,200)
    const {headers} = calls.find(c=>c.path==='translate')
    assert.equal(headers['Ocp-Apim-Subscription-Key'],'AZURE_TRANSLATOR_KEY')
    assert.equal(headers['Ocp-Apim-Subscription-Region'],region==='southeastasia'?region:undefined)
    for (const c of calls.slice(0,2)) assert.equal(c.headers.authorization,'Bearer fixture')
  }
})
