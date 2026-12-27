// Disposable real PostgreSQL. No network listener, project keys, or writes to a remote database.
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const migrations = new URL('../supabase/migrations/', import.meta.url)

// Minimal auth boundary supplied by Supabase on the hosted service. Tests set
// the same transaction-local subject as PostgREST, without emulating GoTrue.
const authSetup = `
  create role anon nologin;
  create role service_role nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text unique,
    is_anonymous boolean not null default false,
    email_confirmed_at timestamptz,
    deleted_at timestamptz,
    banned_until timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  grant usage on schema auth to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`

export async function withDatabase(run) {
  const root = await mkdtemp(join(tmpdir(), 'mot-pg-'))
  const password = randomUUID()
  let output = ''
  const db = new EmbeddedPostgres({
    databaseDir: join(root, 'cluster'),
    password,
    authMethod: 'scram-sha-256',
    initdbFlags: ['--no-sync', '--encoding=UTF8'],
    postgresFlags: ['-F', '-c', 'listen_addresses=', '-k', root],
    onLog(message) { output = (output + message).slice(-1600) },
  })
  const pool = new pg.Pool({ host: root, port: 5432, user: 'postgres', database: 'postgres', password })
  // pg-pool signals end as soon as clients leave its internal list. Wait
  // for actual socket shutdown too, before stopping the postmaster.
  const sockets = []
  pool.on('connect', client => sockets.push(new Promise(resolve => client.once('end', resolve))))
  let started = false
  try {
    await db.initialise()
    await db.start().catch(() => { throw new Error(output) })
    started = true
    await pool.query(authSetup)
    for (const name of (await readdir(migrations)).filter(x => x.endsWith('.sql')).sort()) {
      const sql = await readFile(new URL(name, migrations), 'utf8')
      await pool.query(sql)
    }
    return await run(pool)
  } finally {
    await pool.end()
    await Promise.all(sockets)
    if (started) await db.stop()
    await rm(root, { recursive: true, force: true })
  }
}

// Each request gets its own connection and transaction. Real PostgreSQL roles
// exercise the grants and RLS on the same schema used in production.
export async function asUser(pool, uid, sql, args = []) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query(uid ? 'set local role authenticated' : 'set local role anon')
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [uid || ''])
    const { rows } = await client.query(sql, args)
    await client.query('commit')
    return rows
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}
