import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { can, requireUser } from './check'
import { writeEvent } from './events'
import {
  giveAccess,
  grantsOf,
  grantsToMe,
  mayGive,
  offeredActions,
  removeRecordGrants,
  takeBack,
  type RecordRef,
} from './grants'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('./events', { spy: true })

const VIEW = 'access.taxpayer.view'
const EDIT = 'access.taxpayer.edit'
const invented = ['test.account.create', 'test.account.post', 'test.account.view', 'test.accounts.view']

// The reset keeps the declared actions, so the invented ones are taken out again for the next file.
beforeAll(() =>
  db
    .insertInto('access_actions')
    .values([...invented.map((name) => ({ name })), { name: 'test.account.close', scope: 'household' }])
    .execute()
)
afterAll(async () => {
  await resetDatabase()
  await db.deleteFrom('access_actions').where('name', 'like', 'test.%').execute()
})

let household: string
let users: Record<'keeper' | 'admin' | 'owner' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  users = {
    // The keeper only reads by their role, so what they may give comes from keeping.
    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh', role: 'reader' }),
    admin: await addUser(household, { username: 'rini', display_name: 'Rini Contoh', role: 'admin' }),
    owner: await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' }),
    member: await addUser(household, { username: 'wati', display_name: 'Wati Contoh', role: 'manager' }),
    stranger: await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' }),
  }
  taxpayer = await addTaxpayerOf(users.keeper, household, 'Toko Contoh')
})

const as = (who: keyof typeof users) => signInAs(users[who])
/** An account of the owner. */
const account = (more: Partial<RecordRef> = {}): RecordRef => ({
  kind: 'test.account',
  id: randomUUID(),
  label: 'Kas Contoh',
  owner: users.owner,
  ...more,
})
const utcDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const refused = (error: string) => ({ ok: false, error })
const done = { ok: true }

const events = () =>
  db
    .selectFrom('access_events')
    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .orderBy('id')
    .execute()
const stored = () =>
  db
    .selectFrom('access_grants')
    .select(['id', 'taken_back_at', sql<string | null>`ends_on::text`.as('ends_on')])
    .orderBy('created_at')
    .execute()
const actionsOf = async (grant: string) => {
  const rows = await db.selectFrom('access_grant_actions').select('action').where('grant_id', '=', grant).execute()
  return rows.map(({ action }) => action).sort()
}

test('who may give: the keeper and an admin, for a private record its owner alone, for a personal document the keeper', async () => {
  const answers = async (record?: RecordRef) => {
    const may = []
    for (const who of ['keeper', 'admin', 'owner', 'member', 'stranger'] as const) {
      await as(who)
      if (await mayGive(taxpayer, record)) may.push(who)
    }
    return may
  }
  expect(await answers()).toEqual(['keeper', 'admin'])
  expect(await answers(account())).toEqual(['keeper', 'admin'])
  expect(await answers(account({ kind: 'documents.personal', owner: undefined }))).toEqual(['keeper'])
  expect(await answers(account({ private: true }))).toEqual(['owner'])
  // Without an owner nobody keeps it private.
  expect(await answers(account({ private: true, owner: undefined }))).toEqual(['keeper', 'admin'])
})

test('nobody may give access to what is no taxpayer', async () => {
  await as('admin')
  expect(await mayGive(taxpayer.toUpperCase())).toBe(true)
  await as('keeper')
  expect(await mayGive(taxpayer.toUpperCase())).toBe(true)
  for (const id of ['', 'x', `${taxpayer}x`, randomUUID()]) {
    expect(await mayGive(id)).toBe(false)
    expect(await grantsOf(id)).toEqual([])
    expect(await giveAccess({ toUsername: 'joko', taxpayer: id, actions: [VIEW] })).toEqual(refused('denied'))
  }
})

test('offers the taxpayer actions, and for a record those of its kind that need no new record, of either scope', async () => {
  await as('member')
  // Other parts declare their own beside these.
  const offered = (await offeredActions(taxpayer)).filter((name) => /^(access|test)\./.test(name))
  expect(offered).toEqual([EDIT, VIEW, ...invented])
  expect(await offeredActions(taxpayer, account())).toEqual([
    'test.account.close',
    'test.account.post',
    'test.account.view',
  ])
})

test('gives access: the grant, its actions and the event', async () => {
  await as('keeper')
  expect(await giveAccess({ toUsername: ' JOKO ', taxpayer, actions: [VIEW, EDIT, VIEW], endsOn: '' })).toEqual(done)

  const [grant] = await stored()
  expect(grant).toMatchObject({ taken_back_at: null, ends_on: null })
  expect(await actionsOf(grant.id)).toEqual([EDIT, VIEW])
  const nothing = { record_kind: null, record_id: null, ends_on: null }
  expect(await events()).toEqual([
    {
      kind: 'grant_given',
      actor: users.keeper,
      subject: users.stranger,
      detail: { grant: grant.id, taxpayer, actions: [VIEW, EDIT], ...nothing },
    },
  ])
  await as('stranger')
  expect(await can(EDIT, { taxpayer })).toBe(true)
})

test('the event holds the ids as they are stored', async () => {
  await as('keeper')
  await giveAccess({ toUsername: 'joko', taxpayer: taxpayer.toUpperCase(), actions: [VIEW] })
  expect((await events())[0].detail).toMatchObject({ taxpayer })
})

test('gives access to one record until a day', async () => {
  await as('owner')
  const record = account({ private: true })
  const endsOn = utcDay(0)
  const given = { toUsername: 'wati', taxpayer, record, actions: ['test.account.post'], endsOn }
  expect(await giveAccess(given)).toEqual(done)
  expect((await events())[0].detail).toMatchObject({
    record_kind: 'test.account',
    record_id: record.id,
    ends_on: endsOn,
  })
  expect(await grantsOf(taxpayer, record)).toMatchObject([
    { record: { kind: 'test.account', id: record.id, label: 'Kas Contoh' }, endsOn, actions: ['test.account.post'] },
  ])
})

test('the same access given twice is one grant, and is gone when it is taken back', async () => {
  await as('keeper')
  const record = account()
  const given = { toUsername: 'joko', taxpayer, record, actions: ['test.account.view', 'test.account.post'] }
  for (const endsOn of [undefined, utcDay(3)]) {
    expect(await giveAccess({ ...given, endsOn })).toEqual(done)
    // Neither the order of the actions nor a new name of the record makes it another access.
    const again = { ...given, endsOn, actions: given.actions.toReversed(), record: { ...record, label: 'Kas Baru' } }
    expect(await giveAccess(again)).toEqual(done)
  }
  const grants = await stored()
  expect(grants.map(({ ends_on }) => ends_on)).toEqual([null, utcDay(3)])
  expect((await events()).map(({ kind }) => kind)).toEqual(['grant_given', 'grant_given'])

  for (const { id } of grants) expect(await takeBack(id, record)).toEqual(done)
  await as('stranger')
  expect(await can('test.account.view', { taxpayer, id: record.id })).toBe(false)
})

test('the same access to the whole taxpayer given twice is one grant', async () => {
  await as('keeper')
  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
  expect(await giveAccess(given)).toEqual(done)
  expect(await giveAccess(given)).toEqual(done)
  expect(await stored()).toHaveLength(1)
  expect(await events()).toHaveLength(1)
})

test('the same access from a second giver is a grant of its own', async () => {
  const record = account()
  const given = { toUsername: 'joko', taxpayer, actions: ['test.account.view'] }
  await as('keeper')
  expect(await giveAccess({ ...given, record })).toEqual(done)
  await as('owner')
  expect(await giveAccess({ ...given, record: { ...record, private: true } })).toEqual(done)
  expect(await stored()).toHaveLength(2)
  // The keeper's grant alone would not open what is private.
  await as('stranger')
  expect(await can('test.account.view', { taxpayer, id: record.id, owner: users.owner, private: true })).toBe(true)
})

test('an access given again after it was taken back is a new grant', async () => {
  await as('keeper')
  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
  await giveAccess(given)
  await takeBack((await stored())[0].id)
  expect(await giveAccess(given)).toEqual(done)
  expect((await stored()).map(({ taken_back_at }) => taken_back_at === null)).toEqual([false, true])
  await as('stranger')
  expect(await can(VIEW, { taxpayer })).toBe(true)
})

test('an access that differs in one point is a grant of its own', async () => {
  await as('keeper')
  // An action of a record, which may also be given for the whole taxpayer.
  const [view, post] = ['test.account.view', 'test.account.post']
  const other = await addTaxpayerOf(users.keeper, household)
  const record = account()
  const given = { toUsername: 'joko', taxpayer, record, actions: [view, post], endsOn: utcDay(3) }
  const differing: Partial<Parameters<typeof giveAccess>[0]>[] = [
    {},
    { endsOn: utcDay(4) },
    { endsOn: undefined },
    { actions: [view] },
    { actions: [view, post, 'test.account.close'] },
    { actions: [view, 'test.account.close'] },
    { record: undefined },
    { record: account() },
    { toUsername: 'wati' },
    { taxpayer: other },
  ]
  for (const [index, difference] of differing.entries()) {
    expect(await giveAccess({ ...given, ...difference })).toEqual(done)
    expect(await stored(), JSON.stringify(difference)).toHaveLength(index + 1)
  }
  expect(await events()).toHaveLength(differing.length)
})

test('two equal grants given at once may both be stored, and nothing is left when each is taken back', async () => {
  await as('keeper')
  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
  expect(await Promise.all([giveAccess(given), giveAccess(given)])).toEqual([done, done])
  const grants = await stored()
  expect([1, 2]).toContain(grants.length)
  expect(await events()).toHaveLength(grants.length)

  for (const { id } of grants) expect(await takeBack(id)).toEqual(done)
  expect(await grantsOf(taxpayer)).toEqual([])
  await as('stranger')
  expect(await can(VIEW, { taxpayer })).toBe(false)
})

test('each refusal says why and stores nothing', async () => {
  await addUser(household, { username: 'mati', switched_off_at: new Date() })
  const give = (more: Partial<Parameters<typeof giveAccess>[0]>) =>
    giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW], ...more })

  // Whoever may not give learns nothing about user names either.
  for (const who of ['owner', 'member', 'stranger'] as const) {
    await as(who)
    expect(await give({ toUsername: 'nobody' })).toEqual(refused('denied'))
  }
  await as('keeper')
  expect(await give({ record: account({ private: true }), actions: ['test.account.view'] })).toEqual(refused('denied'))
  for (const toUsername of ['', 'nobody', 'x y', 'mati'])
    expect(await give({ toUsername })).toEqual(refused('grants.userNotFound'))
  expect(await give({ toUsername: 'budi' })).toEqual(refused('grants.self'))
  expect(await give({ actions: [] })).toEqual(refused('grants.noActions'))
  for (const action of ['access.taxpayer.create', 'test.account.close', 'test.account.burn', ''])
    expect(await give({ actions: [VIEW, action] })).toEqual(refused('denied'))
  for (const action of ['test.account.create', 'test.accounts.view', VIEW])
    expect(await give({ record: account(), actions: [action] })).toEqual(refused('denied'))
  for (const endsOn of [utcDay(-1), '2999-02-30', '2999-13-01', '2999-1-1', 'tomorrow', `${utcDay(1)}T00:00`])
    expect(await give({ endsOn })).toEqual(refused('grants.endInPast'))

  expect(await stored()).toEqual([])
  expect(await events()).toEqual([])
})

test('the keeper takes back a grant on the whole taxpayer, once', async () => {
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, ends_on: utcDay(-3) }, [VIEW])
  for (const who of ['owner', 'member', 'stranger'] as const) {
    await as(who)
    expect(await takeBack(id)).toEqual(refused('denied'))
  }
  await as('keeper')
  for (const unknown of ['', 'x', randomUUID()]) expect(await takeBack(unknown)).toEqual(refused('denied'))
  // It is no grant on a record.
  expect(await takeBack(id, account())).toEqual(refused('denied'))
  expect(await events()).toEqual([])

  expect(await takeBack(id)).toEqual(done)
  const first = await stored()
  expect(first[0].taken_back_at).toBeInstanceOf(Date)
  const nothing = { record_kind: null, record_id: null }
  expect(await events()).toEqual([
    {
      kind: 'grant_taken_back',
      actor: users.keeper,
      subject: users.stranger,
      detail: { grant: id, taxpayer, actions: [VIEW], ends_on: utcDay(-3), ...nothing },
    },
  ])

  expect(await takeBack(id)).toEqual(done)
  expect(await stored()).toEqual(first)
  expect(await events()).toHaveLength(1)
})

test('two that take a grant back at once write one event', async () => {
  const id = await addGrant({ to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }, [VIEW])
  await as('keeper')
  expect(await Promise.all([takeBack(id), takeBack(id), takeBack(id)])).toEqual([done, done, done])
  expect(await events()).toHaveLength(1)
})

test('giving and taking back are undone when their event cannot be written', async () => {
  const id = await addGrant({ to_user_id: users.member, given_by: users.keeper, taxpayer_id: taxpayer }, [VIEW])
  await as('keeper')
  const before = await stored()
  for (const change of [() => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] }), () => takeBack(id)]) {
    vi.mocked(writeEvent).mockImplementationOnce(async (on) => {
      expect(on.isTransaction).toBe(true)
      throw new Error('no event')
    })
    await expect(change()).rejects.toThrow('no event')
    expect(await stored()).toEqual(before)
  }
})

test('the owner takes back a grant on a private record, and the keeper does not', async () => {
  const record = account({ private: true })
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, record_kind: record.kind, record_id: record.id }, ['test.account.view'])

  await as('keeper')
  expect(await takeBack(id, record)).toEqual(refused('denied'))
  // Without the record nobody can tell who owns it.
  expect(await takeBack(id)).toEqual(refused('denied'))
  await as('owner')
  for (const other of [account({ private: true }), { ...record, kind: 'test.accounts' }])
    expect(await takeBack(id, other)).toEqual(refused('denied'))
  expect(await takeBack(id, record)).toEqual(done)
  expect((await events())[0].detail).toMatchObject({ grant: id, record_kind: record.kind, record_id: record.id })
})

test('lists live grants only, newest first, to whoever may give them and to their holder', async () => {
  const record = account()
  const whole = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const at = (minutes: number) => ({ created_at: new Date(Date.now() - minutes * 60_000) })
  const older = await addGrant({ ...whole, ...at(5) }, [VIEW])
  const newer = await addGrant({ ...whole, ...at(1), ends_on: utcDay(0) }, [VIEW, EDIT])
  await addGrant({ ...whole, taken_back_at: new Date() }, [VIEW])
  await addGrant({ ...whole, ends_on: utcDay(-1) }, [VIEW])
  const onRecord = await addGrant({ ...whole, ...at(3), record_kind: record.kind, record_id: record.id }, [
    'test.account.view',
  ])
  const other = await addTaxpayerOf(users.keeper, household)
  await addGrant({ ...whole, taxpayer_id: other, to_user_id: users.member }, [VIEW])

  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id)
  await as('keeper')
  const rows = await grantsOf(taxpayer)
  expect(ids(rows)).toEqual([newer, older])
  expect(rows[0]).toEqual({
    id: newer,
    holder: { username: 'joko', displayName: 'Joko Contoh' },
    giver: { username: 'budi', displayName: 'Budi Contoh' },
    taxpayer: { id: taxpayer, name: 'Toko Contoh', household: 'Rumah Contoh' },
    household: null,
    record: null,
    actions: [EDIT, VIEW],
    endsOn: utcDay(0),
    givenAt: expect.any(Date),
    mayTakeBack: true,
  })
  expect(ids(await grantsOf(taxpayer, record))).toEqual([onRecord])
  expect(await grantsOf(taxpayer, account())).toEqual([])
  expect(await grantsOf(taxpayer, { ...record, private: true })).toEqual([])
  expect(await grantsToMe()).toEqual([])

  await as('stranger')
  expect(ids(await grantsToMe())).toEqual([newer, onRecord, older])
  expect(await grantsOf(taxpayer)).toEqual([])
  expect(await grantsOf(taxpayer, record)).toEqual([])
})

test('removes the grants of one record in the transaction it is given', async () => {
  const [record, other] = [account(), account()]
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const on = ({ kind, id }: RecordRef) => ({ ...grant, record_kind: kind, record_id: id })
  await addGrant(on(record), ['test.account.view'])
  await addGrant({ ...on(record), taken_back_at: new Date() }, ['test.account.view'])
  const kept = [await addGrant(on(other), ['test.account.view']), await addGrant(grant, [VIEW])].sort()
  await as('keeper')
  const user = await requireUser()
  const remove = ({ kind, id }: RecordRef) => db.transaction().execute((trx) => removeRecordGrants(kind, id, user, trx))

  const undone = db.transaction().execute(async (trx) => {
    await removeRecordGrants(record.kind, record.id, user, trx)
    throw new Error('undone')
  })
  await expect(undone).rejects.toThrow('undone')
  expect(await stored()).toHaveLength(4)
  expect(await events()).toEqual([])

  await remove(record)
  expect((await stored()).map(({ id }) => id).sort()).toEqual(kept)
  await remove(record)
  expect(await events()).toEqual([
    {
      kind: 'grants_removed',
      actor: users.keeper,
      subject: null,
      detail: { record_kind: record.kind, record_id: record.id, count: 2 },
    },
  ])
})

test('removing grants waits for no second connection', async () => {
  const record = account()
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  await addGrant({ ...grant, record_kind: record.kind, record_id: record.id }, ['test.account.view'])
  await as('keeper')
  const user = await requireUser()
  await db.transaction().execute(async (trx) => {
    const others = (['selectFrom', 'insertInto', 'updateTable', 'deleteFrom', 'transaction'] as const).map((start) =>
      vi.spyOn(db, start)
    )
    await removeRecordGrants(record.kind, record.id, user, trx)
    for (const other of others) {
      expect(other).not.toHaveBeenCalled()
      other.mockRestore()
    }
  })
  expect(await stored()).toEqual([])
})

test('nobody signed in is sent to the sign-in page', async () => {
  for (const ask of [
    () => mayGive(taxpayer),
    () => offeredActions(taxpayer),
    () => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] }),
    () => takeBack(randomUUID()),
    () => grantsOf(taxpayer),
    () => grantsToMe(),
  ])
    await expect(ask()).rejects.toThrow('redirect to /sign-in')
})

describe('an admin who is not the keeper', () => {
  const SEE = 'documents.personal.view'
  const personal = () => ({ kind: 'documents.personal', id: randomUUID(), label: 'Paspor' })
  const kept = (actions: string[], more: object = {}) =>
    addGrant({ to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer, ...more }, actions)

  test('gives access to a taxpayer of the household and takes it back', async () => {
    await as('admin')
    expect(await giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] })).toEqual(done)
    const [grant] = await grantsOf(taxpayer)
    expect(grant).toMatchObject({ giver: { username: 'rini' }, actions: [VIEW], mayTakeBack: true })
    expect(await takeBack(grant.id)).toEqual(done)
    // Also what the keeper gave.
    expect(await takeBack(await kept([VIEW]))).toEqual(done)
    expect(await grantsOf(taxpayer)).toEqual([])
  })

  test('is not offered the actions of personal documents and cannot give one', async () => {
    const offered = async () =>
      (await offeredActions(taxpayer)).filter((name) => name.startsWith('documents.personal.'))
    await as('admin')
    expect(await offered()).toEqual([])
    const give = (more: object) => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW, SEE], ...more })
    expect(await give({})).toEqual(refused('denied'))
    expect(await give({ record: personal(), actions: [SEE] })).toEqual(refused('denied'))
    expect(await stored()).toEqual([])
    await as('keeper')
    expect(await offered()).toHaveLength(4)
    expect(await give({})).toEqual(done)
    expect(await give({ record: personal(), actions: [SEE] })).toEqual(done)
  })

  test('sees and cannot take back a grant that opens personal documents', async () => {
    const document = personal()
    const whole = await kept([VIEW, SEE])
    const one = await kept([SEE], { record_kind: document.kind, record_id: document.id })
    await as('admin')
    expect(await grantsOf(taxpayer)).toMatchObject([{ id: whole, mayTakeBack: false }])
    expect(await grantsOf(taxpayer, document)).toEqual([])
    expect(await takeBack(whole)).toEqual(refused('denied'))
    expect(await takeBack(one, document)).toEqual(refused('denied'))
    await as('keeper')
    expect(await grantsOf(taxpayer)).toMatchObject([{ id: whole, mayTakeBack: true }])
    expect(await takeBack(whole)).toEqual(done)
    expect(await takeBack(one, document)).toEqual(done)
  })

  test('has no say over a taxpayer of another household', async () => {
    const elsewhere = await addTaxpayerOf(users.stranger, await addHousehold())
    await as('admin')
    expect(await mayGive(elsewhere)).toBe(false)
    expect(await giveAccess({ toUsername: 'wati', taxpayer: elsewhere, actions: [VIEW] })).toEqual(refused('denied'))
  })
})

describe('a record of a household', () => {
  const VIEW_DOCUMENT = 'documents.household.view'
  const document = () => ({ kind: 'documents.household', id: randomUUID(), label: 'Household register' })
  const of = () => ({ household })

  test('an admin of the household gives access, for one record only', async () => {
    const record = document()
    for (const who of ['keeper', 'member', 'stranger'] as const) {
      await as(who)
      expect(await mayGive(of(), record)).toBe(false)
      expect(await giveAccess({ toUsername: 'siti', taxpayer: of(), record, actions: [VIEW_DOCUMENT] })).toEqual(
        refused('denied')
      )
    }
    await as('admin')
    expect(await mayGive(of(), record)).toBe(true)
    expect(await mayGive({ household: household.toUpperCase() }, record)).toBe(true)
    expect(await mayGive(of())).toBe(false)
    expect(await grantsOf(of())).toEqual([])
    expect(await mayGive({ household: 'x' }, record)).toBe(false)
    expect(await giveAccess({ toUsername: 'joko', taxpayer: of(), actions: [VIEW_DOCUMENT] })).toEqual(
      refused('denied')
    )
    expect(await stored()).toEqual([])
  })

  test('gives access and takes it back, and the events name the household', async () => {
    const record = document()
    await as('admin')
    const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
    expect(await giveAccess(given)).toEqual(done)
    const [grant] = await grantsOf(of(), record)
    expect(grant).toMatchObject({
      holder: { username: 'joko' },
      giver: { username: 'rini' },
      taxpayer: null,
      household: { id: household, name: 'Rumah Contoh' },
      record,
      actions: [VIEW_DOCUMENT],
    })
    expect(await grantsOf(of(), document())).toEqual([])

    await as('stranger')
    expect(await grantsToMe()).toEqual([{ ...grant, mayTakeBack: false }])
    expect(await can(VIEW_DOCUMENT, { household, id: record.id })).toBe(true)
    expect(await takeBack(grant.id, record)).toEqual(refused('denied'))
    expect(await grantsOf(of(), record)).toEqual([])
    await as('member')
    expect(await takeBack(grant.id, record)).toEqual(refused('denied'))
    // Another admin of the household than the one who gave it.
    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', users.owner).execute()
    await as('owner')
    expect(await takeBack(grant.id)).toEqual(refused('denied'))
    expect(await takeBack(grant.id, document())).toEqual(refused('denied'))
    expect(await takeBack(grant.id, record)).toEqual(done)

    const detail = { grant: grant.id, household, record_kind: record.kind, record_id: record.id, ends_on: null }
    expect(await events()).toEqual([
      {
        kind: 'grant_given',
        actor: users.admin,
        subject: users.stranger,
        detail: { ...detail, actions: [VIEW_DOCUMENT] },
      },
      {
        kind: 'grant_taken_back',
        actor: users.owner,
        subject: users.stranger,
        detail: { ...detail, actions: [VIEW_DOCUMENT] },
      },
    ])
  })

  test('the same access given twice is one grant, and one of another household or kind is not the same', async () => {
    const record = document()
    const near = { to_user_id: users.stranger, given_by: users.admin, record_id: record.id }
    await addGrant({ ...near, household_id: await addHousehold(), record_kind: record.kind }, [VIEW_DOCUMENT])
    await addGrant({ ...near, household_id: household, record_kind: 'documents.personal' }, [VIEW_DOCUMENT])

    await as('admin')
    const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
    expect(await giveAccess(given)).toEqual(done)
    expect(await stored()).toHaveLength(3)
    expect(await giveAccess(given)).toEqual(done)
    expect(await stored()).toHaveLength(3)
    expect(await events()).toHaveLength(1)
  })

  test('refuses a user of the same household whose role gives all of it already, and any other action', async () => {
    await as('admin')
    const give = (toUsername: string, ...actions: string[]) =>
      giveAccess({ toUsername, taxpayer: of(), record: document(), actions })
    const EDIT_DOCUMENT = 'documents.household.edit'
    expect(await give('siti', VIEW_DOCUMENT, EDIT_DOCUMENT)).toEqual(refused('grants.hasAlready'))
    // The keeper only reads.
    expect(await give('budi', VIEW_DOCUMENT)).toEqual(refused('grants.hasAlready'))
    expect(await give('rini', VIEW_DOCUMENT)).toEqual(refused('grants.self'))
    for (const action of ['documents.household.create', 'documents.personal.view', 'access.household.view', VIEW])
      expect(await give('joko', action)).toEqual(refused('denied'))
    expect(await stored()).toEqual([])
  })

  test('a user who only reads can be given the right to change one record', async () => {
    const record = document()
    const change = 'documents.household.edit'
    await as('admin')
    const actions = [VIEW_DOCUMENT, change]
    expect(await giveAccess({ toUsername: 'budi', taxpayer: of(), record, actions })).toEqual(done)
    await as('keeper')
    expect(await can(change, { household, id: record.id })).toBe(true)
    expect(await can(change, { household, id: randomUUID() })).toBe(false)
  })
})
