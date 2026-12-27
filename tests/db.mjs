import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { withDatabase, asUser } from './db-server.mjs'

const [r5, r4, alice, bob, charlie, pending] = Array.from({ length: 6 }, () => randomUUID())
const iso = offset => new Date(Date.now() + offset).toISOString()
const ballot = {
  title: 'Which weekend?', body: 'Select one', lang: 'en', options: ['First', 'Second', 'Third'],
  translations: { 'zh-CN': { title: '哪个周末？', body: '请选择', options: ['一', '二', '三'] } },
  starts_at: iso(-3600000), ends_at: iso(3600000), anonymous: true, strict: false, max_choices: 1,
  allow_change: false, results: 'closed', visibility: 'listed',
}

await withDatabase(async pool => {
  const call = async (uid, expression, ...args) => {
    const [row] = await asUser(pool, uid, 'select public.' + expression + ' as value', args)
    return row.value
  }
  const save = (changes = {}, id = null) => call(r4, 'save_poll($1,$2)', id, { ...ballot, ...changes })
  const manage = (id, action, end = null) => call(r4, 'manage_poll($1,$2,$3)', id, action, end)
  const get = (id, uid = null) => call(uid, 'get_poll($1)', id)
  const adminPoll = id => call(r4, 'admin_poll($1)', id)
  const publish = async (changes = {}) => {
    const id = await save(changes)
    await manage(id, 'publish')
    return adminPoll(id)
  }
  const cast = (uid, id, choices, code = '', name = '') =>
    call(uid, 'cast_vote($1,$2,$3,$4)', id, choices, code, name)
  const codes = (id, n) => call(r4, 'generate_codes($1,$2)', id, n)
  const counts = p => p.options.map(o => o.votes)
  const optionIds = p => p.options.map(o => o.id)
  const expect = (promise, message) => assert.rejects(promise, { message })
  const snapshot = async (...args) => (await pool.query(...args)).rows

  await pool.query(`
    insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
      ($1, 'r5@example.test', now(), false), ($2, 'r4@example.test', now(), false),
      ($3, null, null, true), ($4, null, null, true), ($5, null, null, true),
      ($6, 'pending@example.test', null, false)`, [r5, r4, alice, bob, charlie, pending])
  await pool.query("insert into mot_private.admins values ($1, 'R5')", [r5])
  const hash = 'a'.repeat(64)
  for (const uid of [null, alice, r5]) {
    await assert.rejects(call(uid, 'mot_claim_translation($1,1,false)', hash), { code: '42501' })
    await assert.rejects(call(uid, 'mot_finish_translation($1,$2,null)', hash, randomUUID()), { code: '42501' })
  }
  const claim = async (key, force = false) => (await snapshot(
    'select public.mot_claim_translation($1,20,$2) as entry', [key, force]))[0].entry
  const both = await Promise.all([claim(hash), claim(hash)])
  assert.deepEqual(both.map(r => r.status).sort(), ['busy', 'claimed'])
  const reservation = both.find(r => r.ticket)
  const finish = async id => (await snapshot('select public.mot_finish_translation($1,$2,$3) as ok',
    [hash, id, { title: 'test' }]))[0].ok
  assert.equal(await finish(randomUUID()), false)
  assert.equal(await finish(reservation.ticket), true)
  assert.equal((await claim(hash)).translation.title, 'test')
  assert.equal((await claim(hash,true)).status, 'claimed')
  assert.equal((await snapshot('select units from mot_private.translator_usage'))[0].units, 40)
  await pool.query('update mot_private.translator_usage set units = 1899980')
  const last = await Promise.all(['b','c'].map(c => claim(c.repeat(64),true)))
  assert.deepEqual(last.map(r => r.status).sort(), ['claimed','quota'])
  console.log('✓ Private translation cache, concurrent reservations and rolling free budget')

  // The hosted PostgreSQL 17 PL/pgSQL parser rejects p.strict. The newer
  // embedded parser permits it, so verify the installed definitions as well.
  const accessors = await snapshot(`
    select prosrc from pg_proc where oid in (
      'mot_private.read_poll(mot_private.polls,boolean,boolean)'::regprocedure,
      'public.cast_vote(uuid,uuid[],text,text)'::regprocedure,
      'public.generate_codes(uuid,integer)'::regprocedure
    )`)
  assert.equal(accessors.length, 3)
  for (const {prosrc} of accessors) {
    assert.doesNotMatch(prosrc, /\bp\.strict\b/i)
    assert.match(prosrc, /p\."strict"/)
  }
  const tables = await snapshot(`
    select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'mot_private' and c.relkind = 'r'`)
  assert.ok(tables.length >= 9)
  for (const table of tables) {
    assert.equal(table.relrowsecurity, true)
    for (const uid of [null, alice, r5]) {
      await assert.rejects(asUser(pool, uid, 'select * from mot_private.' + table.relname), { code: '42501' })
    }
  }
  for (const rpc of ['admin_me()', 'admin_team()', 'admin_polls()', 'admin_mail()', 'admin_logs()']) {
    await assert.rejects(call(null, rpc), { code: '42501' })
    await expect(call(alice, rpc), 'FORBIDDEN')
  }
  await assert.rejects(call(null, 'send_mail($1)', {}), { code: '42501' })
  await expect(call(alice, 'save_poll($1,$2)', null, ballot), 'FORBIDDEN')
  await expect(call(alice, 'set_admin($1,true)', 'r4@example.test'), 'FORBIDDEN')
  await expect(call(r5, 'set_admin($1,true)', 'pending@example.test'), 'NOT_FOUND')
  await expect(call(r5, 'set_admin($1,false)', 'r5@example.test'), 'FORBIDDEN')
  await call(r5, 'set_admin($1,true)', 'R4@example.test')
  await expect(call(r4, 'admin_team()'), 'FORBIDDEN')
  await expect(call(r4, 'set_admin($1,false)', 'r5@example.test'), 'FORBIDDEN')
  assert.equal((await call(r5, 'admin_team()')).length, 2)
  assert.equal((await call(r4, 'admin_me()')).role, 'R4')
  console.log('✓ RLS, default grants, unauthenticated access, member and R4/R5 isolation')

  assert.deepEqual(await call(null, 'list_polls()'), [])
  for (const invalid of [
    { title: ' ' }, { options: ['a'] }, { options: ['a', ' a '] }, { options: ['a', null] },
    { translations: { xx: ballot.translations['zh-CN'] } }, { max_choices: 4 },
    { starts_at: 'not a date' }, { ends_at: 'infinity' }, { anonymous: null }, { strict: 'yes' },
    { translations: { fr: { title: 'A', body: 'B', options: ['One', 'Two'] } } },
  ]) await expect(save(invalid), 'INVALID_INPUT')
  const draft = await save()
  assert.equal((await adminPoll(draft)).status, 'draft')
  await expect(get(draft), 'NOT_FOUND')
  await expect(call(alice, 'manage_poll($1,$2)', draft, 'publish'), 'FORBIDDEN')
  await save({ title: 'Updated' }, draft)
  await call(r4, 'manage_poll($1,$2)', draft, 'publish')
  const first = await get(draft)
  assert.equal(first.title, 'Updated')
  assert.deepEqual(first.translations, ballot.translations)
  assert.equal(first.status, 'active')
  const [a, b] = optionIds(first)
  const link = await publish({ visibility: 'link', starts_at: iso(100000) })
  const internal = await publish({ visibility: 'admins' })
  assert.equal((await get(link.id)).status, 'upcoming')
  await expect(cast(alice, link.id, [link.options[0].id]), 'POLL_CLOSED')
  await expect(get(internal.id, alice), 'NOT_FOUND')
  await expect(cast(alice, internal.id, [internal.options[0].id]), 'NOT_FOUND')
  await cast(r4, internal.id, [internal.options[0].id])
  assert.equal((await get(internal.id, r4)).participants, 1)
  assert.deepEqual((await call(null, 'list_polls()')).map(p => p.id), [draft])
  console.log('✓ Poll validation, translations, draft edits, publish, scheduling, visibility')

  for (const invalid of [[], [a,b], [null], [link.options[0].id]]) {
    await expect(cast(alice, draft, invalid), 'INVALID_INPUT')
  }
  await cast(alice, draft, [a], '', 'ignore in anonymous mode')
  await expect(cast(alice, draft, [b]), 'DUPLICATE_VOTE')
  await expect(save({anonymous: false}, draft), 'POLL_LOCKED')
  const publicView = await get(draft)
  assert.equal(publicView.participants, 1)
  assert.deepEqual(counts(publicView), [null, null, null])
  assert.deepEqual(publicView.my_choices, [])
  assert.deepEqual((await get(draft, alice)).my_choices, [a])
  const privileged = await adminPoll(draft)
  assert.equal('ballots' in privileged, false)
  assert.deepEqual(counts(privileged), [1,0,0])
  assert.equal(JSON.stringify(privileged).includes('ignore in anonymous mode'), false)
  assert.equal((await snapshot('select nickname from mot_private.votes where poll_id=$1',[draft]))[0].nickname, null)

  await manage(draft, 'extend', iso(7200000))
  await expect(manage(draft, 'extend', iso(5000000)), 'INVALID_INPUT')
  await manage(draft, 'close')
  await expect(manage(draft, 'extend', iso(9000000)), 'POLL_CLOSED')
  await expect(cast(bob, draft, [b]), 'POLL_CLOSED')
  assert.deepEqual(counts(await get(draft)), [1,0,0])
  const timed = await publish()
  // Move the database clock boundary independently of the browser's clock.
  await pool.query("update mot_private.polls set ends_at = now() - interval '1 second' where id=$1", [timed.id])
  assert.equal((await get(timed.id)).status, 'closed')
  await expect(cast(charlie, timed.id, [timed.options[0].id]), 'POLL_CLOSED')
  console.log('✓ Anonymous projection, duplicate prevention, deadline, early closure, delayed results')

  const named = await publish({ anonymous: false, allow_change: true, max_choices: 2, results: 'live' })
  const [n1, n2, n3] = optionIds(named)
  await expect(cast(alice, named.id, [n1]), 'INVALID_INPUT')
  await expect(cast(alice, named.id, [n1, n1], '', 'Alice'), 'INVALID_INPUT')
  await cast(alice, named.id, [n1, n2], '', 'Alice')
  assert.deepEqual(counts(await get(named.id)), [1,1,0])
  await cast(alice, named.id, [n3], '', 'Alice')
  assert.deepEqual(counts(await get(named.id)), [0,0,1])
  assert.equal((await get(named.id)).participants, 1)
  assert.equal('ballots' in (await get(named.id, bob)), false)
  assert.deepEqual((await adminPoll(named.id)).ballots, [{ nickname: 'Alice', choices: [n3] }])
  console.log('✓ Named ballots, multiple choice, atomic vote changes, live totals')

  const secured = await publish({ strict: true, allow_change: true, results: 'private' })
  const second = await publish({ strict: true })
  const [s1, s2] = optionIds(secured)
  await expect(codes(secured.id, 501), 'INVALID_INPUT')
  await expect(call(alice, 'generate_codes($1,1)', secured.id), 'FORBIDDEN')
  const [one, two] = await codes(secured.id, 2)
  await expect(cast(alice, second.id, [second.options[0].id], one), 'INVALID_CODE')
  await expect(cast(alice, secured.id, [s1], ''), 'INVALID_CODE')
  const competitors = [alice, bob, charlie]
  const race = await Promise.allSettled(competitors.map(uid => cast(uid, secured.id, [s1], one)))
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  assert.deepEqual(race.filter(r => r.status === 'rejected').map(r => r.reason.message), ['INVALID_CODE', 'INVALID_CODE'])
  const winner = competitors[race.findIndex(r => r.status === 'fulfilled')]
  await expect(cast(winner, secured.id, [s2], two), 'INVALID_CODE')
  await cast(winner, secured.id, [s2])
  const loser = competitors.find(uid => uid !== winner)
  await cast(loser, secured.id, [s1], two.toLowerCase())
  await manage(secured.id, 'close')
  assert.deepEqual(counts(await adminPoll(secured.id)), [1,1,0])
  assert.deepEqual(counts(await get(secured.id)), [null,null,null])
  // Even a privileged SQL write cannot consume an existing code twice.
  await assert.rejects(pool.query(`
    insert into mot_private.votes(poll_id,voter_key,code_hash)
    select poll_id, uuid_send(gen_random_uuid()), code_hash from mot_private.votes where poll_id=$1 limit 1`,
    [secured.id]), {code:'23505'})
  await manage(secured.id, 'delete')
  await expect(get(secured.id), 'NOT_FOUND')
  for (const table of ['poll_options', 'votes', 'vote_codes', 'vote_choices', 'translations']) {
    assert.deepEqual(await snapshot('select * from mot_private.' + table + ' where poll_id=$1', [secured.id]), [])
  }
  console.log('✓ Concurrent single-use codes, poll binding, strict changes, private results, deletion')

  const mail = { category: 'events', urgency: '', nickname: '', title: '', body: 'Change the timing?' }
  const send = changes => call(alice, 'send_mail($1)', { ...mail, ...changes })
  await expect(send({ body: '\n\t ' }), 'INVALID_INPUT')
  await expect(send({ category: 'admin' }), 'INVALID_INPUT')
  await send({ status: 'resolved', notes: 'Injected notes', user_id: alice })
  const [received] = await call(r4, 'admin_mail()')
  assert.deepEqual(Object.keys(received).sort(),
    ['body','category','created_at','id','nickname','notes','status','title','urgency'])
  assert.equal(received.status, 'unread')
  assert.equal(received.notes, '')
  await send({ title: 'Another' })
  await send({ body: 'Third' })
  await expect(send({ body: 'Fourth' }), 'RATE_LIMIT')
  await expect(call(bob, 'update_mail($1,$2,$3)', received.id, 'archived', 'x'), 'FORBIDDEN')
  await call(r4, 'update_mail($1,$2,$3)', received.id, 'review', 'Sensitive note')
  assert.equal((await call(r4, 'admin_mail()')).find(m => m.id === received.id).notes, 'Sensitive note')
  const announcement = {
    lang: 'en', title: 'Events', body: 'New times', translations: { fr: { title: 'Horaires', body: 'Mise à jour' } },
  }
  const announcementId = await call(r4, 'save_notice($1,$2)', null, announcement)
  const [notice] = await call(null, 'list_notices()')
  assert.deepEqual(notice.translations, announcement.translations)
  assert.doesNotMatch(JSON.stringify(notice), /Sensitive|timing/)
  await call(r4, 'save_notice($1,$2)', announcementId, { ...announcement, translations: {}, title: 'Revised' })
  assert.deepEqual((await call(null, 'list_notices()'))[0].translations, {})
  await call(r4, 'delete_notice($1)', announcementId)
  assert.deepEqual(await call(null, 'list_notices()'), [])
  console.log('✓ Anonymous mail, tamper protection, throttling, internal notes and separate public announcements')

  await call(r5, 'set_admin($1,false)', 'r4@example.test')
  await expect(call(r4, 'admin_mail()'), 'FORBIDDEN')
  await expect(call(r4, 'admin_me()'), 'FORBIDDEN')
  const logs = await call(r5, 'admin_logs()')
  assert.equal(logs[0].action, 'revoke_admin')
  assert.ok(logs.find(log => log.action === 'generate_codes'))
  for (const secret of [one, two, 'Sensitive note', 'Alice', mail.body]) {
    assert.ok(!JSON.stringify(logs).includes(secret))
  }
  console.log('✓ Immediate revocation and content-free audit log')
})
