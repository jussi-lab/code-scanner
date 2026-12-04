import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import pg from 'pg'

const url = new URL(process.env.SCANNER_TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/scanner_test')
if (url.pathname !== '/scanner_test' || !['localhost', '127.0.0.1'].includes(url.hostname)) {
  throw new Error('Use an empty local PostgreSQL database called scanner_test.')
}

const owner = randomUUID()
const stranger = randomUUID()
const captured = '2026-07-16T10:00:33.000Z'
const client = () => new pg.Client({ connectionString: url.href })
const bootstrap = `
  create role anon;
  create role authenticated;
  create schema auth;
  create schema realtime;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  create function realtime.topic() returns text language sql stable as
    'select current_setting(''realtime.topic'', true)';
  grant usage on schema auth, realtime to anon, authenticated;
  create table realtime.messages (payload jsonb, event text, topic text, private boolean, extension text);
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to authenticated;
  create function realtime.send(jsonb,text,text,boolean) returns void language sql
    as 'insert into realtime.messages values ($1,$2,$3,$4,''broadcast'')';
`

async function asUser(connection, id) {
  await connection.query('set role authenticated')
  await connection.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
}

function write(connection, op, action, id, list, code, expected = null) {
  return connection.query('select public.scanner_code($1,$2,$3,$4,$5,$6,$7) as result', [
    op, action, id, list, code, captured, expected,
  ])
}

test('migration on PostgreSQL: ownership, private notifications, durable retries, revisions and concurrent writes', async () => {
  const admin = client()
  const a = client()
  const b = client()
  const c = client()
  const all = [admin, a, b, c]
  await Promise.all(all.map(connection => connection.connect()))
  try {
    await admin.query(bootstrap)
    await admin.query(await readFile(new URL('../supabase/migrations/202612040001_initial.sql', import.meta.url), 'utf8'))
    await admin.query('insert into auth.users values ($1),($2)', [owner, stranger])
    await Promise.all([asUser(a, owner), asUser(b, owner), asUser(c, stranger)])

    const { rows: [{ id: list }] } = await a.query("insert into lists(name,code_type,scan_method) values ('Device labels','mac','qr') returning id")
    const { rows: [{ id: another }] } = await a.query("insert into lists(name,code_type,scan_method) values ('Existing OCR list','mac','ocr') returning id")
    await b.query('reset role')
    await b.query('set role anon')
    for (const table of ['lists', 'codes', 'user_settings', 'code_operations']) {
      await assert.rejects(b.query('select * from ' + table), { code: '42501' })
    }
    await assert.rejects(b.query('select public.scanner_snapshot()'), { code: '42501' })
    await asUser(b, owner)

    const { rows: [{ scanner_snapshot: foreign }] } = await c.query('select public.scanner_snapshot()')
    assert.deepEqual(foreign, { lists: [], codes: [], settings: null })
    await assert.rejects(write(c, randomUUID(), 'add', randomUUID(), list, '001122334455'), /LIST_MISSING/)
    assert.equal((await c.query('update lists set name=$2 where id=$1', [list, 'Foreign edit'])).rowCount, 0)
    assert.equal((await c.query('delete from lists where id = $1', [list])).rowCount, 0)
    await assert.rejects(c.query("select scanner_copy($1,'Foreign copy',true)", [list]), /LIST_MISSING/)
    await assert.rejects(c.query('insert into user_settings(user_id) values ($1)', [owner]), { code: '42501' })

    const ids = [randomUUID(), randomUUID()]
    const operations = [randomUUID(), randomUUID()]
    await a.query('begin')
    await b.query('begin')
    const winner = await write(a, operations[0], 'add', ids[0], list, '7cd9.f40a.4656')
    assert.equal(winner.rows[0].result, 'ok')
    const loser = assert.rejects(write(b, operations[1], 'add', ids[1], list, '7C-D9-F4-0A-46-56'), /DUPLICATE/)
    await a.query('commit')
    await loser
    await b.query('rollback')
    await write(a, operations[0], 'add', ids[0], list, '7cd9.f40a.4656')
    await write(a, randomUUID(), 'add', randomUUID(), another, '7CD9F40A4656')
    const { rows: [legacy] } = await a.query(
      'select l.scan_method, c.code from lists l join codes c on c.list_id = l.id where l.id = $1', [another])
    assert.deepEqual(legacy, { scan_method: 'ocr', code: '7C:D9:F4:0A:46:56' })
    const { rows: [original] } = await a.query('select * from codes where list_id = $1', [list])
    assert.equal(original.code, '7C:D9:F4:0A:46:56')
    assert.equal(original.scanned_at.toISOString(), captured)
    assert.equal((await a.query('select revision from lists where id=$1', [list])).rows[0].revision, '1')
    assert.equal((await c.query('select * from codes where list_id=$1', [list])).rowCount, 0)
    await assert.rejects(c.query('insert into codes(id,list_id,code,scanned_at) values($1,$2,$3,$4)',
      [randomUUID(), list, '001122334455', captured]), { code: '42501' })
    assert.equal((await c.query('update codes set code=$1 where id=$2', ['bad', ids[0]])).rowCount, 0)
    assert.equal((await c.query('delete from codes where id=$1', [ids[0]])).rowCount, 0)

    await a.query("select set_config('realtime.topic', $1, false)", ['code-scanner:' + owner])
    await c.query("select set_config('realtime.topic', $1, false)", ['code-scanner:' + owner])
    const messages = await a.query('select payload, topic, private from realtime.messages')
    assert.ok(messages.rowCount >= 4)
    assert.ok(messages.rows.every(message => message.private && Object.keys(message.payload).length === 0))
    assert.equal((await c.query('select * from realtime.messages')).rowCount, 0)
    await assert.rejects(c.query("insert into realtime.messages(extension) values ('presence')"), { code: '42501' })
    await assert.rejects(a.query("insert into realtime.messages(extension) values ('broadcast')"), { code: '42501' })
    await a.query("insert into realtime.messages(extension) values ('presence')")
    await a.query("select set_config('realtime.topic', $1, false)", ['code-scanner:' + stranger])
    await assert.rejects(a.query("insert into realtime.messages(extension) values ('presence')"), { code: '42501' })

    await a.query("insert into user_settings(language, theme) values ('en','dark')")
    assert.equal((await a.query('select language from user_settings')).rows[0].language, 'en')
    assert.equal((await c.query('select * from user_settings')).rowCount, 0)
    await c.query("insert into user_settings(language, theme) values ('fi','light')")
    assert.equal((await c.query("update user_settings set theme='dark' where user_id=$1", [owner])).rowCount, 0)
    assert.equal((await c.query('delete from user_settings where user_id=$1', [owner])).rowCount, 0)
    const { rows: [{ id: otherList }] } = await c.query(
      "insert into lists(name,code_type,scan_method) values ('Second account','mac','qr') returning id")
    // An operation UUID and a canonical code can coincide on different accounts.
    await write(c, operations[0], 'add', randomUUID(), otherList, original.code)
    const { rows: [{ scanner_snapshot: own }] } = await c.query('select public.scanner_snapshot()')
    assert.deepEqual(own.lists.map(row => row.id), [otherList])
    assert.deepEqual(own.codes.map(row => [row.list_id, row.code]), [[otherList, original.code]])
    assert.equal(own.settings.theme, 'light')
    const { rows: [{ scanner_snapshot: first }] } = await a.query('select public.scanner_snapshot()')
    assert.ok(first.lists.every(row => row.user_id === owner))
    assert.ok(first.codes.every(row => row.list_id !== otherList))
    assert.equal(first.settings.theme, 'dark')
    assert.equal((await c.query('select count(*)::int from code_operations')).rows[0].count, 1)
    await c.query("select set_config('realtime.topic', $1, false)", ['code-scanner:' + stranger])
    await c.query("insert into realtime.messages(extension) values ('presence')")
    await assert.rejects(a.query("insert into realtime.messages(extension) values ('presence')"), { code: '42501' })

    const { rows: [{ scanner_copy: copy }] } = await a.query("select scanner_copy($1,'Copy',true)", [list])
    const { rows: [{ scanner_copy: blank }] } = await a.query("select scanner_copy($1,'Empty copy',false)", [list])
    assert.equal((await a.query('select scanned_at from codes where list_id = $1', [copy])).rows[0].scanned_at.toISOString(), captured)
    assert.equal((await a.query('select * from codes where list_id = $1', [blank])).rowCount, 0)

    // Read the full timestamp as text to preserve PostgreSQL microseconds.
    const expected = (await a.query('select updated_at::text from codes where id = $1', [ids[0]])).rows[0].updated_at
    const edit = randomUUID()
    await write(b, edit, 'edit', ids[0], list, '001122334455', expected)
    await write(b, edit, 'edit', ids[0], list, '001122334455', expected)
    await assert.rejects(write(a, randomUUID(), 'delete', ids[0], list, original.code, expected), /CODE_CHANGED/)
    const { rows: [changed] } = await a.query('select scanned_at, updated_at::text from codes where id = $1', [ids[0]])
    assert.equal(changed.scanned_at.toISOString(), captured)
    assert.equal((await a.query('select code from codes where list_id = $1', [copy])).rows[0].code, original.code)

    await a.query("update lists set last_exported_revision=1,last_exported_at=now(),last_export_kind='download' where id=$1", [list])
    const { rows: [revision] } = await a.query('select revision, last_exported_revision, last_export_kind from lists where id=$1', [list])
    assert.deepEqual(revision, { revision: '2', last_exported_revision: '1', last_export_kind: 'download' })
    await assert.rejects(a.query('update lists set last_exported_revision=100 where id=$1', [list]), /INVALID_EXPORT_REVISION/)
    await a.query('update lists set archived_at=now() where id=$1', [list])
    const delayed = [randomUUID(), randomUUID()]
    await write(b, delayed[0], 'add', delayed[1], list, '0A1122334455')
    await write(b, delayed[0], 'add', delayed[1], list, '0A1122334455')
    await write(a, randomUUID(), 'delete', ids[0], list, original.code, changed.updated_at)
    const { rows: [archived] } = await a.query('select archived_at, revision from lists where id=$1', [list])
    assert.ok(archived.archived_at)
    assert.equal(archived.revision, '5')
    const { rows: [delivered] } = await a.query('select * from codes where list_id=$1', [list])
    assert.equal(delivered.code, '0A:11:22:33:44:55')
    assert.equal(delivered.scanned_at.toISOString(), captured)
    await a.query('update lists set archived_at=null where id=$1', [list])
    await a.query('delete from lists where id=$1', [list])
    await assert.rejects(write(b, randomUUID(), 'add', randomUUID(), list, '001122334455'), /LIST_MISSING/)
    assert.equal((await a.query('select * from lists where id=$1', [list])).rowCount, 0)

    const { rows: [{ id: general }] } = await a.query("insert into lists(name,code_type,scan_method) values ('General','general','qr') returning id")
    const long = Array.from({ length: 100 }, () => randomUUID()).join('')
    await write(a, randomUUID(), 'add', randomUUID(), general, long)
    await assert.rejects(write(b, randomUUID(), 'add', randomUUID(), general, long), /DUPLICATE/)
    await write(b, randomUUID(), 'add', randomUUID(), general, ' ' + long)
    assert.equal((await a.query('select * from codes where list_id=$1', [general])).rowCount, 2)
  } finally {
    await Promise.all(all.map(connection => connection.end()))
  }
})
