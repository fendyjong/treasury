import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { beforeEach, expect, test } from 'vitest'

beforeEach(resetDatabase)

const household = (name: string, parent_id: string | null = null) =>
  db.insertInto('households').values({ name, country: 'ID', parent_id }).returning('id').executeTakeFirstOrThrow()

const user = (username: string, household_id: string, more: { password_hash?: null; switched_off_at?: Date } = {}) =>
  db
    .insertInto('users')
    .values({ username, display_name: username, household_id, password_hash: 'set', ...more })
    .returning('id')
    .executeTakeFirstOrThrow()

test('access_approvers gives the users of the related households who can sign in', async () => {
  const a = await household('A')
  const b = await household('B', a.id)
  const c = await household('C', a.id)
  const d = await household('D', b.id)
  const unrelated = await household('Another tree')
  for (const [name, { id }] of Object.entries({ a, b, c, d, other: unrelated })) await user(`user-${name}`, id)
  await user('switched-off', a.id, { switched_off_at: new Date() })
  await user('never-set-up', a.id, { password_hash: null })

  const approvers = async (username: string) => {
    const { rows } = await sql<{ username: string }>`
      select username from users where id in (
        select access_approvers(id) from users where username = ${username}
      ) order by username`.execute(db)
    return rows.map((row) => row.username)
  }
  expect(await approvers('user-a')).toEqual(['user-b', 'user-c'])
  expect(await approvers('user-b')).toEqual(['user-a', 'user-c', 'user-d'])
  expect(await approvers('user-c')).toEqual(['user-a', 'user-b'])
  expect(await approvers('user-d')).toEqual(['user-b'])
  expect(await approvers('user-other')).toEqual([])
  expect(await approvers('never-set-up')).toEqual(['user-a', 'user-b', 'user-c'])
})

test('access_household_approvers gives the same people for a household, its own users included', async () => {
  const a = await household('A')
  const b = await household('B', a.id)
  const c = await household('C', a.id)
  const d = await household('D', b.id)
  const alone = await household('Another tree')
  const empty = await household('Empty', b.id)
  for (const [name, { id }] of Object.entries({ a, b, c, d, other: alone })) await user(`user-${name}`, id)
  await user('switched-off', a.id, { switched_off_at: new Date() })
  await user('never-set-up', a.id, { password_hash: null })

  const approvers = async ({ id }: { id: string }) => {
    const { rows } = await sql<{ username: string }>`
      select username from users where id in (select access_household_approvers(${id})) order by username`.execute(db)
    return rows.map((row) => row.username)
  }
  expect(await approvers(a)).toEqual(['user-a', 'user-b', 'user-c'])
  expect(await approvers(b)).toEqual(['user-a', 'user-b', 'user-c', 'user-d'])
  expect(await approvers(d)).toEqual(['user-b', 'user-d'])
  expect(await approvers(empty)).toEqual(['user-b', 'user-d'])
  expect(await approvers(alone)).toEqual(['user-other'])
})

test('nobody succeeds themself, and a request is closed with its outcome and answered with its time', async () => {
  const { id: household_id } = await household('A')
  const { id: user_id } = await user('budi', household_id)
  await expect(db.updateTable('users').set({ successor_user_id: user_id }).execute()).rejects.toThrow(
    '"users_not_their_own_successor"'
  )
  const add = (more: object) =>
    db
      .insertInto('access_requests')
      .values({ kind: 'test', ...more })
      .returning('id')
      .execute()
  await expect(add({ outcome: 'done' })).rejects.toThrow('"access_requests_outcome_when_closed"')
  await expect(add({ closed_at: new Date() })).rejects.toThrow('"access_requests_outcome_when_closed"')
  await expect(add({ closed_at: new Date(), outcome: 'open' })).rejects.toThrow('"access_requests_outcome_check"')

  // Once at a time, and again when the first is closed. Without `once` there is no limit.
  await add({ once: 'x', closed_at: new Date(), outcome: 'lapsed' })
  const [{ id: request_id }] = await add({ once: 'x' })
  await expect(add({ once: 'x' })).rejects.toThrow('"access_requests_once"')
  await add({})
  await add({})

  const ask = (more: object) =>
    db
      .insertInto('access_request_people')
      .values({ request_id, user_id, ...more })
      .execute()
  await expect(ask({ answer: 'approve' })).rejects.toThrow('"access_request_people_answered"')
  await expect(ask({ answer: 'yes', answered_at: new Date() })).rejects.toThrow('"access_request_people_answer_check"')
})

test('a user keeps one record of their own person, and a business is nobody', async () => {
  const { id: household_id } = await household('A')
  const { id: keeper_user_id } = await user('budi', household_id)
  const add = (kind: string, is_self: boolean) =>
    db.insertInto('taxpayers').values({ household_id, keeper_user_id, name: 'Contoh', kind, is_self }).execute()

  await add('person', true)
  await add('person', false)
  await expect(add('person', true)).rejects.toThrow('taxpayers_one_self_per_keeper')
  await expect(add('business', true)).rejects.toThrow('"taxpayers_check"')
})

test.each(['Ab.c', 'ab', 'a'.repeat(33), 'a b c', 'abc\n'])('the user name %j is refused', async (username) => {
  const { id } = await household('A')
  await expect(user(username, id)).rejects.toThrow('users_username_check')
})

test.each([
  ['households_country_check', sql`insert into households (name, country) values ('Contoh', 'Id')`],
  [
    'users_locale_check',
    sql`insert into users (household_id, username, display_name, locale)
      values (gen_random_uuid(), 'budi', 'Budi Contoh', 'fr')`,
  ],
  [
    'taxpayers_kind_check',
    sql`insert into taxpayers (household_id, keeper_user_id, name, kind)
      values (gen_random_uuid(), gen_random_uuid(), 'Contoh', 'trust')`,
  ],
  ['access_actions_name_check', sql`insert into access_actions (name) values ('books.close')`],
  ['access_actions_scope_check', sql`insert into access_actions (name, scope) values ('books.entry.view', 'user')`],
])('%s refuses another value', async (constraint, insert) => {
  await expect(insert.execute(db)).rejects.toThrow(`"${constraint}"`)
})

test('nothing with records is deleted, and only sessions and attempts go with a user', async () => {
  const { id: household_id } = await household('A')
  const { id: user_id } = await user('budi', household_id)
  await db
    .insertInto('sessions')
    .values({ token_hash: Buffer.from('x'), user_id })
    .execute()
  await db.insertInto('sign_in_attempts').values({ user_id, address: 'unknown', attempts: 1 }).execute()
  const taxpayer = { household_id, keeper_user_id: user_id, name: 'Contoh', kind: 'person' }
  await db.insertInto('taxpayers').values(taxpayer).execute()

  await expect(db.deleteFrom('households').execute()).rejects.toThrow('foreign key')
  await expect(db.deleteFrom('users').execute()).rejects.toThrow('foreign key')
  await db.deleteFrom('taxpayers').execute()
  await db.deleteFrom('users').execute()
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
})

test('a grant is for another user, and names a record whole or not at all', async () => {
  const { id: household_id } = await household('A')
  const { id: given_by } = await user('budi', household_id)
  const { id: to_user_id } = await user('siti', household_id)
  const taxpayer = { household_id, keeper_user_id: given_by, name: 'Contoh', kind: 'person' }
  const { id: taxpayer_id } = await db
    .insertInto('taxpayers')
    .values(taxpayer)
    .returning('id')
    .executeTakeFirstOrThrow()
  const grant = { to_user_id, given_by, taxpayer_id }
  const add = (more: object) =>
    db
      .insertInto('access_grants')
      .values({ ...grant, ...more })
      .execute()

  await add({})
  await add({ record_kind: 'books.account', record_id: taxpayer_id, record_label: 'Kas Contoh' })
  await expect(add({ to_user_id: given_by })).rejects.toThrow('"access_grants_not_to_oneself"')
  for (const part of [{ record_id: taxpayer_id }, { record_kind: 'books.account', record_label: 'Kas Contoh' }])
    await expect(add(part)).rejects.toThrow('"access_grants_record_whole"')
})

test('a grant is under a taxpayer or a household, and under a household for one record only', async () => {
  const { id: household_id } = await household('A')
  const { id: given_by } = await user('budi', household_id)
  const { id: to_user_id } = await user('siti', (await household('B')).id)
  const { id: taxpayer_id } = await db
    .insertInto('taxpayers')
    .values({ household_id, keeper_user_id: given_by, name: 'Contoh', kind: 'person' })
    .returning('id')
    .executeTakeFirstOrThrow()
  const record = { record_kind: 'documents.household', record_id: taxpayer_id, record_label: 'Paspor' }
  const add = (more: object) =>
    db
      .insertInto('access_grants')
      .values({ to_user_id, given_by, ...more })
      .execute()

  await add({ household_id, ...record })
  await expect(add({ household_id })).rejects.toThrow('"access_grants_household_record"')
  for (const sides of [{}, { taxpayer_id, household_id }])
    await expect(add({ ...record, ...sides })).rejects.toThrow('"access_grants_one_side"')

  // The grant keeps the household, also after it was taken back.
  await db.updateTable('access_grants').set({ taken_back_at: new Date() }).execute()
  await db.deleteFrom('taxpayers').execute()
  await db
    .updateTable('users')
    .set({ household_id: (await household('C')).id })
    .execute()
  await expect(db.deleteFrom('households').where('id', '=', household_id).execute()).rejects.toThrow('foreign key')
})

test('a grant that was taken back still keeps its holder, giver and taxpayer, and its actions go with it', async () => {
  const { id: household_id } = await household('A')
  const { id: keeper_user_id } = await user('budi', household_id)
  const { id: given_by } = await user('siti', household_id)
  const { id: to_user_id } = await user('wati', household_id)
  const { id: taxpayer_id } = await db
    .insertInto('taxpayers')
    .values({ household_id, keeper_user_id, name: 'Contoh', kind: 'person' })
    .returning('id')
    .executeTakeFirstOrThrow()
  const { id: grant_id } = await db
    .insertInto('access_grants')
    .values({ to_user_id, given_by, taxpayer_id, taken_back_at: new Date() })
    .returning('id')
    .executeTakeFirstOrThrow()
  await db.insertInto('access_grant_actions').values({ grant_id, action: 'access.taxpayer.view' }).execute()

  for (const id of [given_by, to_user_id])
    await expect(db.deleteFrom('users').where('id', '=', id).execute()).rejects.toThrow('foreign key')
  await expect(db.deleteFrom('taxpayers').execute()).rejects.toThrow('foreign key')
  await db.deleteFrom('access_grants').execute()
  expect(await db.selectFrom('access_grant_actions').selectAll().execute()).toEqual([])
})

test('the reset keeps the declared actions', async () => {
  // Other parts declare their own beside these.
  const own = db.selectFrom('access_actions').selectAll().where('name', 'like', 'access.%').orderBy('name')
  expect(await own.execute()).toEqual([
    { name: 'access.household.view', scope: 'household' },
    { name: 'access.taxpayer.create', scope: 'household' },
    { name: 'access.taxpayer.edit', scope: 'taxpayer' },
    { name: 'access.taxpayer.view', scope: 'taxpayer' },
    { name: 'access.user.role', scope: 'household' },
    { name: 'access.user.view', scope: 'household' },
  ])
})
