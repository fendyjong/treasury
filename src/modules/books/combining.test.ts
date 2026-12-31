import { db } from '@/db/client'
import {
  addAbleUser,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  signInAs,
} from '@/modules/access/test-support'
import { makeAsset } from '@/modules/assets/test-support'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { storedAccount } from './accounts'
import {
  agreeToCombining,
  combinable,
  combiningOf,
  combiningOn,
  combiningsWaiting,
  endCombining,
  proposeCombining,
  toPick,
} from './combining'
import { openBooks } from './ledger'
import { heldOn } from './purchases'
import {
  accountId,
  addForeignCash,
  buy,
  carry,
  enter,
  enterForeign,
  openBooksOfKeeper,
  openSecond,
  out,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
/** The keeper of the books that close, the keeper of those that go on, and an admin who keeps neither. */
let budi: string
let citra: string
let ani: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper: budi, taxpayer: old } = await openBooksOfKeeper())
  ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  citra = await addAbleUser(household, { display_name: 'Citra Contoh', role: 'manager' })
  await db.updateTable('users').set({ role: 'manager', password_hash: 'set' }).where('id', '=', budi).execute()
  // Cash 7,765,543.42, equity 7,654,321.09 and a result of 111,222.33.
  await move(old, '2025-01-01', '1000', '3000', 7654321.09)
  await move(old, '2025-02-01', '1000', '4000', 111222.33)
  await signInAs(citra)
  next = await openSecond(citra, household)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const refused = (error: string) => ({ ok: false, error })
const denied = refused('denied')
const move = (of: string, date: string, debit: string, credit: string, amount: number) =>
  enter(of, date, [
    [debit, amount],
    [credit, -amount],
  ])
/** The figures above as they could stand in an answer. */
const FIGURES = /7654321|7765543|111222/

/** Each account of the old books to the one with its code. */
async function sameCodes(from = old, to = next) {
  const { rows } = await sql<{ from: string; to: string }>`
    select one.id as from, other.id as to from books_accounts one join books_accounts other using (code)
    where one.taxpayer_id = ${from} and other.taxpayer_id = ${to}`.execute(db)
  return new Map(rows.map(({ from, to }) => [from, to]))
}
/** Proposes as the signed-in user. */
const propose = async (more: Partial<Parameters<typeof proposeCombining>[0]> = {}) =>
  proposeCombining({
    from: old,
    to: next,
    year: '2025',
    accounts: await sameCodes(),
    result: await accountId(next, '3000'),
    ...more,
  })
/** Everything a proposal or a closing could write. */
async function everything() {
  const tables = ['books_combinings', 'books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines', 'assets', 'asset_versions', 'access_events'] // prettier-ignore
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
const combinings = () =>
  db
    .selectFrom('books_combinings')
    .select(['id', 'proposed_by', 'agreed_by', 'ended_as', 'ended_by', 'accounts', 'result_account_id', 'held'])
    .select(sql<string>`day::text`.as('day'))
    .orderBy('created_at')
    .execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id as actor', 'detail']).orderBy('id').execute()

test('books to combine: open ones of other persons in the household and the currency, for the keeper alone', async () => {
  const business = await addTaxpayerOf(budi, household, 'Usaha Contoh')
  await openBooks(business, 'IDR')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', business).execute()
  await openBooks(await addTaxpayerOf(budi, household, 'Dolar Contoh'), 'AUD')
  await addTaxpayerOf(budi, household, 'Belum Contoh')
  const gone = await openSecond(budi, household, 'Tutup Contoh')
  expect(await carry(gone, old, budi)).toEqual({ ok: true })
  expect(await combinable(next)).toEqual([{ id: old, name: 'Toko Contoh' }])
  for (const none of [old, business, gone, 'x', randomUUID()]) expect(await combinable(none)).toEqual([])

  // Neither an admin nor a reader keeps these books, and nobody of another household does.
  const reader = await addAbleUser(household, { role: 'reader' })
  for (const user of [ani, budi, reader]) {
    await signInAs(user)
    expect(await combinable(next)).toEqual([])
    expect(await toPick(next, old, '2025')).toEqual(denied)
    expect(await propose()).toEqual(denied)
  }
  // The keeper of a business is offered nothing for it either.
  await signInAs(budi)
  expect(await combinable(business)).toEqual([])
})

test('a keeper outside the household is offered nothing they may not read, and nobody signed in is sent away', async () => {
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  const far = await addUser(household_id)
  await db.updateTable('taxpayers').set({ keeper_user_id: far }).where('id', '=', next).execute()
  await signInAs(far)
  expect(await combinable(next)).toEqual([])
  expect(await propose()).toEqual(denied)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', far).execute()
  await expect(propose()).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const step of [() => combinable(next), () => toPick(next, old, '2025'), () => propose()])
    await expect(step()).rejects.toThrow('redirect to /sign-in')
  expect(await combinings()).toEqual([])
})

test('the page to pick on gets each account once and what can take it over, and no amount', async () => {
  const asset = await makeAsset(old, budi)
  const [fixed, cash] = [await accountId(old, '1500'), await accountId(old, '1000')]
  // Two lines on one account: one names an asset.
  await signInAs(budi)
  await move(old, '2025-03-01', '1500', '1000', 5)
  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: old, number: 90, current_version: 1, created_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const version = await trx
      .insertInto('books_entry_versions')
      .values({ entry_id: id, version: 1, entry_date: '2025-03-02', description: 'Contoh', saved_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const line = { version_id: version.id, memo: null }
    await trx
      .insertInto('books_lines')
      .values([
        { ...line, position: 1, account_id: fixed, debit: '7.00', credit: '0.00', asset_id: asset },
        { ...line, position: 2, account_id: cash, debit: '0.00', credit: '7.00' },
      ])
      .execute()
  })
  await db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('id', '=', await accountId(next, '1600'))
    .execute()

  await signInAs(citra)
  const picks = await toPick(next, old, '2025')
  if (!picks.ok) throw new Error(picks.error)
  const codes = (some: { code: string }[] | null) => some?.map(({ code }) => code)
  expect(picks.accounts.map(({ code, options }) => [code, codes(options)])).toEqual([
    ['1000', ['1000', '1100']],
    ['1500', ['1200', '1500']],
    ['3000', ['3000']],
  ])
  expect(codes(picks.equity)).toEqual(['3000'])
  const { options, ...first } = picks.accounts[0]
  const shown = { type: 'asset', is_cash: true, flow: 'operating', tax_line: null, currency: null }
  expect(first).toEqual({ id: cash, code: '1000', name: 'Cash', ...shown })
  expect(options[0]).toEqual({ id: await accountId(next, '1000'), code: '1000', name: 'Cash', ...shown })
  expect(JSON.stringify(picks)).not.toMatch(FIGURES)
})

test('without a result there is nothing to pick for it, and a refusal of the closing is the answer', async () => {
  await signInAs(budi)
  await move(old, '2025-04-01', '4000', '3000', 111222.33)
  await signInAs(citra)
  expect(await toPick(next, old, '2025')).toMatchObject({ ok: true, equity: null })
  // An account that is picked all the same is not kept.
  expect(await propose()).toMatchObject({ ok: true })
  expect(await combinings()).toMatchObject([{ result_account_id: null }])
  expect(await toPick(next, old, '2024')).toEqual(refused('closing.later'))
  for (const year of ['2999', '', 'x', '2025-12-31'])
    expect(await toPick(next, old, year)).toEqual(refused('closing.day'))
})

test('a proposal is stored with the picks that are needed, and the books stay as they were', async () => {
  await makeAsset(old, budi)
  const books = async () => JSON.parse(await everything()).slice(1, -1)
  const before = await books()
  const answer = await propose({ accounts: new Map([...(await sameCodes()), ['x', 'y']]) })
  if (!answer.ok) throw new Error(answer.error)
  expect(await books()).toEqual(before)
  const [cash, equity] = [await accountId(old, '1000'), await accountId(old, '3000')]
  const [{ held, ...stored }, ...others] = await combinings()
  expect(others).toEqual([])
  expect(stored).toEqual({
    id: answer.id,
    day: '2025-12-31',
    proposed_by: citra,
    agreed_by: [],
    ended_as: null,
    ended_by: null,
    accounts: { [cash]: await accountId(next, '1000'), [equity]: await accountId(next, '3000') },
    result_account_id: await accountId(next, '3000'),
  })
  expect(JSON.parse(held)).toEqual({
    lines: [
      { account: cash, asset: null, amount: '7765543.42' },
      { account: equity, asset: null, amount: '-7654321.09' },
    ].sort((one, other) => (one.account < other.account ? -1 : 1)),
    result: '111222.33',
    assets: [expect.any(String)],
  })
  expect(await events()).toEqual([
    {
      kind: 'combining_proposed',
      actor: citra,
      detail: { from: old, to: next, day: '2025-12-31', combining: answer.id },
    },
  ])
})

test('what the closing would refuse is refused at the proposal, and nothing is stored', async () => {
  const refuses = async (error: string, more: Parameters<typeof propose>[0] = {}) => {
    await signInAs(citra)
    const before = await everything()
    expect(await propose(more)).toEqual(refused(error))
    expect(await everything()).toBe(before)
  }
  const cash = await accountId(old, '1000')
  const picks = await sameCodes()
  await refuses('closing.picked', { accounts: new Map([...picks].filter(([from]) => from !== cash)) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, 'x']]) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, await accountId(next, '1500')]]) })
  await refuses('closing.picked', { result: null })
  await refuses('closing.day', { year: '2999' })
  await refuses('closing.later', { year: '2024' })
  await db.updateTable('books_accounts').set({ private: true }).where('id', '=', cash).execute()
  await refuses('closing.private')
})

test('a trial that fails half-way changes nothing, and the log says why', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    expect(await propose()).toEqual(refused('combine.failed'))
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(logged.mock.calls.flat().join(' ')).toContain('never_closed')
})

test('a new proposal for the same old books takes the place of the open one', async () => {
  expect(await propose()).toMatchObject({ ok: true })
  expect(await propose()).toMatchObject({ ok: true })
  expect((await combinings()).map(({ ended_as, ended_by }) => [ended_as, ended_by])).toEqual([
    ['replaced', citra],
    [null, null],
  ])
})

test('two proposals at one moment leave one open', async () => {
  const both = await Promise.all([propose(), propose()])
  expect(both).toMatchObject([{ ok: true }, { ok: true }])
  expect((await combinings()).filter(({ ended_as }) => ended_as === null)).toHaveLength(1)
})

test('a household that changes while the proposal waits for the books is seen under the lock', async () => {
  const accounts = await sameCodes()
  const result = await accountId(next, '3000')
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  let waiting: ReturnType<typeof propose> | undefined
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
    waiting = propose({ accounts, result })
    await connectionsWait(1)
    await trx.updateTable('taxpayers').set({ household_id }).where('id', '=', old).execute()
  })
  expect(await waiting).toEqual(denied)
  expect(await combinings()).toEqual([])
})

/** Signs somebody in and answers for them. */
const as = async <T>(user: string, step: () => Promise<T>) => {
  await signInAs(user)
  return step()
}
const ok = { ok: true }
/** A proposal of the keeper of the books that go on. */
async function proposed() {
  const answer = await as(citra, propose)
  if (!answer.ok) throw new Error(answer.error)
  return answer.id
}
const agreeAs = (user: string, id: string) => as(user, () => agreeToCombining(id))
const lookAs = (user: string, id: string) => as(user, () => combiningOf(id))
const setUser = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
const keep = (taxpayer: string, keeper_user_id: string) =>
  db.updateTable('taxpayers').set({ keeper_user_id }).where('id', '=', taxpayer).execute()
const closedInto = async (taxpayer = old) =>
  (
    await db
      .selectFrom('books_ledgers')
      .select('carried_into')
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
  ).carried_into
const carriedEntries = () =>
  db.selectFrom('books_entries').select(['taxpayer_id', 'created_by']).where('carried', '=', true).execute()
const stateOf = async (id: string) => {
  const { ended_as, ended_by, agreed_by } = (await combinings()).find((one) => one.id === id)!
  return { ended_as, ended_by, agreed_by }
}

test('three people: the closing keeper agrees first, and with the last agreement the books close', async () => {
  const id = await proposed()
  const before = await everything()
  for (const user of [citra, ani]) expect(await agreeAs(user, id)).toEqual(refused('combine.first'))
  expect(await everything()).toBe(before)

  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  // Once more changes nothing.
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await stateOf(id)).toEqual({ ended_as: null, ended_by: null, agreed_by: [budi, citra] })
  expect(await closedInto()).toBeNull()

  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await stateOf(id)).toEqual({ ended_as: 'done', ended_by: ani, agreed_by: [budi, citra, ani] })
  expect(await closedInto()).toBe(next)
  expect(await carriedEntries()).toEqual(expect.arrayContaining([old, next].map((taxpayer_id) => ({ taxpayer_id, created_by: ani })))) // prettier-ignore
  const detail = { from: old, to: next, day: '2025-12-31', combining: id }
  expect((await events()).slice(-5)).toEqual([
    { kind: 'combining_proposed', actor: citra, detail },
    { kind: 'combining_agreed', actor: budi, detail },
    { kind: 'combining_agreed', actor: citra, detail },
    { kind: 'combining_agreed', actor: ani, detail },
    { kind: 'books_combined', actor: ani, detail },
  ])
  expect(await agreeAs(ani, id)).toEqual(refused('combine.over'))
  expect(await as(ani, () => endCombining(id))).toEqual(refused('combine.over'))
})

test('one person who keeps both books and is an admin agrees once', async () => {
  await setUser(citra, { role: 'admin' })
  await keep(old, citra)
  const id = await proposed()
  expect(await lookAs(citra, id)).toMatchObject({ details: { canAgree: true, result: { amount: '111222.33' } } })
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('one person with two roles agrees once for both', async () => {
  // Both keepers in one, and the admin is somebody else.
  await keep(old, citra)
  let id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  // The keeper of the closing books as an admin: only the other keeper is missing.
  await keep(old, budi)
  await setUser(budi, { role: 'admin' })
  id = await proposed()
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('the keeper of the books that go on as an admin still waits for the other keeper', async () => {
  await setUser(citra, { role: 'admin' })
  const id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin stands in for a closing keeper who is switched off, and goes first', async () => {
  await setUser(budi, { switched_off_at: new Date() })
  const id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect((await lookAs(citra, id))!.details).toMatchObject({ canAgree: false, people: { closing: null } })
  expect(JSON.stringify(await lookAs(citra, id))).not.toMatch(FIGURES)
  expect((await lookAs(ani, id))!.details).toMatchObject({ canAgree: true, result: { amount: '111222.33' } })
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('the agreement of an admin stands in only while the keeper is switched off', async () => {
  await setUser(budi, { switched_off_at: new Date() })
  const id = await proposed()
  expect(await agreeAs(ani, id)).toEqual(ok)
  await setUser(budi, { switched_off_at: null })
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect(JSON.stringify(await lookAs(citra, id))).not.toMatch(FIGURES)
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin agrees for a keeper of the books that go on who was switched off after proposing', async () => {
  const id = await proposed()
  await setUser(citra, { switched_off_at: new Date() })
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an agreement counts only while its giver has the role, and a change can leave the closing to a press', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await setUser(citra, { role: 'admin' })
  await agreeAs(ani, id)
  // Citra is still missing; when Budi keeps those books too, everybody needed has agreed.
  await keep(next, budi)
  expect(await closedInto()).toBeNull()
  expect((await lookAs(ani, id))!.details).toMatchObject({ canAgree: true })
  expect(await as(ani, combiningsWaiting)).toEqual([{ id, from: 'Toko Contoh', to: 'Warung Contoh' }])
  // An admin whose role went counts no more.
  await setUser(ani, { role: 'manager' })
  expect((await lookAs(budi, id))!.details).toMatchObject({ canAgree: false })
  expect(await agreeAs(ani, id)).toEqual(denied)
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  await setUser(ani, { role: 'admin' })
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin who comes after both keepers have agreed confirms in the place of the one who went', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const joko = await addAbleUser(household, { display_name: 'Joko Contoh' })
  await setUser(ani, { role: 'manager' })
  expect(await agreeAs(ani, id)).toEqual(denied)
  expect(await as(joko, combiningsWaiting)).toEqual([{ id, from: 'Toko Contoh', to: 'Warung Contoh' }])
  expect(await agreeAs(joko, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('whoever has no role learns nothing and changes nothing', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  const elsewhere = await addHousehold()
  const nobodies = [
    await addAbleUser(household, { role: 'manager' }),
    await addAbleUser(household, { role: 'reader' }),
    await addAbleUser(elsewhere),
    await addAbleUser(elsewhere, { server_admin: true }),
  ]
  const before = await combinings()
  for (const user of nobodies) {
    await signInAs(user)
    expect(await combiningOf(id)).toBeNull()
    expect(await combiningOn(old)).toBeNull()
    expect(await combiningOn(next)).toBeNull()
    expect(await combiningsWaiting()).toEqual([])
    expect(await agreeToCombining(id)).toEqual(denied)
    expect(await endCombining(id)).toEqual(denied)
  }
  await signInAs(ani)
  for (const none of ['', 'x', id.toUpperCase(), randomUUID()]) {
    expect(await combiningOf(none)).toBeNull()
    expect(await agreeToCombining(none)).toEqual(denied)
    expect(await endCombining(none)).toEqual(denied)
  }
  const steps: ((id: string) => Promise<unknown>)[] = [
    combiningOf,
    agreeToCombining,
    endCombining,
    combiningOn,
    combiningsWaiting,
  ]
  // Switched off with a session left, and signed out.
  await setUser(ani, { switched_off_at: new Date() })
  for (const step of steps) await expect(step(id)).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const step of steps) await expect(step(id)).rejects.toThrow('redirect to /sign-in')
  expect(await combinings()).toEqual(before)
})

test('the amounts are in no answer for the others until the closing keeper has agreed', async () => {
  await makeAsset(old, budi)
  const id = await proposed()
  const cash = { code: '1000', name: 'Cash', type: 'asset', is_cash: true, flow: 'operating', tax_line: null, currency: null } // prettier-ignore
  const equity = { ...cash, code: '3000', name: 'Equity', type: 'equity', is_cash: false, flow: 'financing' }
  const common = {
    id,
    from: 'Toko Contoh',
    to: 'Warung Contoh',
    day: '2025-12-31',
    endedAs: null,
    endedOn: null,
    endedBy: null,
  }
  const details = {
    country: 'ID',
    currency: 'IDR',
    changed: false,
    canAgree: false,
    hasAmounts: false,
    lines: [
      { old: cash, into: cash },
      { old: equity, into: equity },
    ],
    result: { into: equity },
    assets: null,
    people: {
      closing: { name: 'Budi Contoh', agreed: false },
      staying: { name: 'Citra Contoh', agreed: false },
      admins: { names: ['Ani Contoh'], agreed: false },
    },
  }
  for (const user of [citra, ani]) {
    expect(await lookAs(user, id)).toEqual({ ...common, details })
    expect(JSON.stringify([await combiningOn(old), await combiningOn(next), await combiningsWaiting()])).not.toMatch(FIGURES) // prettier-ignore
  }
  const withAmounts = {
    ...details,
    hasAmounts: true,
    lines: [
      { old: cash, into: cash, amount: '7765543.42' },
      { old: equity, into: equity, amount: '7654321.09' },
    ],
    result: { into: equity, amount: '111222.33' },
    assets: 1,
  }
  expect(await lookAs(budi, id)).toEqual({ ...common, details: { ...withAmounts, canAgree: true } })
  await agreeAs(budi, id)
  const people = { ...details.people, closing: { name: 'Budi Contoh', agreed: true } }
  for (const user of [citra, ani])
    expect(await lookAs(user, id)).toEqual({ ...common, details: { ...withAmounts, canAgree: true, people } })
  // They stay after the closing.
  await agreeAs(citra, id)
  await agreeAs(ani, id)
  expect(await lookAs(citra, id)).toMatchObject({ endedAs: 'done', endedBy: 'Ani Contoh', details: { lines: withAmounts.lines, canAgree: false, changed: false } }) // prettier-ignore
})

test('a proposer who has no role any more sees the title, may end it, and gets nothing of the books', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await keep(next, ani)
  const seen = await lookAs(citra, id)
  expect(seen).toMatchObject({ from: 'Toko Contoh', to: 'Warung Contoh', details: null })
  expect(JSON.stringify(seen)).not.toMatch(FIGURES)
  expect(await combiningsWaiting()).toEqual([])
  expect(await agreeToCombining(id)).toEqual(denied)
  expect(await endCombining(id)).toEqual(ok)
  expect(await stateOf(id)).toMatchObject({ ended_as: 'refused', ended_by: citra })
})

test('when one of the two moves to another household only the proposer is left, to end it', async () => {
  const id = await proposed()
  await db
    .updateTable('taxpayers')
    .set({ household_id: await addHousehold() })
    .where('id', '=', old)
    .execute()
  for (const user of [budi, ani]) {
    expect(await lookAs(user, id)).toBeNull()
    expect(await agreeToCombining(id)).toEqual(denied)
    expect(await endCombining(id)).toEqual(denied)
  }
  expect(await lookAs(citra, id)).toMatchObject({ details: null })
  expect(await as(citra, () => endCombining(id))).toEqual(ok)
})

test('a change of what the old books hold ends the agreeing, and one that carries the same does not', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await as(budi, () => move(old, '2025-05-01', '4000', '4100', 5))
  expect((await lookAs(citra, id))!.details!.changed).toBe(false)
  expect(await agreeAs(citra, id)).toEqual(ok)

  await as(budi, () => move(old, '2025-06-01', '1100', '1000', 5))
  expect((await lookAs(ani, id))!.details!.changed).toBe(true)
  expect(await combiningsWaiting()).toEqual([])
  expect(await agreeAs(ani, id)).toEqual(refused('combine.changed'))
  expect(await closedInto()).toBeNull()

  const again = await proposed()
  await as(budi, () => move(old, '2026-01-01', '1000', '4000', 5))
  expect(await agreeAs(budi, again)).toEqual(refused('combine.changed'))
  expect(await stateOf(again)).toMatchObject({ agreed_by: [] })
})

test('a pick that can no longer take its balance shows, and the closing refuses it with the agreement', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const picked = await accountId(next, '1000')
  const setPicked = (values: object) => db.updateTable('books_accounts').set(values).where('id', '=', picked).execute()
  await setPicked({ archived_at: new Date() })
  expect((await lookAs(ani, id))!.details).toMatchObject({ changed: true })
  const before = await everything()
  expect(await agreeAs(ani, id)).toEqual(refused('closing.picked'))
  expect(await everything()).toBe(before)
  await setPicked({ archived_at: null })
  await db.deleteFrom('books_accounts').where('id', '=', picked).execute()
  expect((await lookAs(ani, id))!.details).toMatchObject({ changed: true, lines: [{ into: null }, {}] })
})

test('new books that closed meanwhile take over nothing', async () => {
  const id = await proposed()
  const third = await as(citra, () => openSecond(citra, household, 'Kios Contoh'))
  expect(await carry(next, third, citra, { accounts: new Map(), result: null })).toEqual(ok)
  expect((await lookAs(budi, id))!.details).toMatchObject({ changed: true })
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  expect(await agreeAs(ani, id)).toEqual(refused('closed'))
  expect(await closedInto()).toBeNull()
})

test('a closing that fails half-way leaves both books and the agreements as they were', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    expect(await agreeAs(ani, id)).toEqual(refused('combine.failed'))
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(logged.mock.calls.flat().join(' ')).toContain('never_closed')
  expect(await agreeAs(ani, id)).toEqual(ok)
})

/** Starts the steps one after the other while the books are locked, each as its user, and lets them go together. */
async function atOnce(...steps: [user: string, step: () => Promise<unknown>][]) {
  const answers: Promise<unknown>[] = []
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
    for (const [user, step] of steps) {
      await signInAs(user)
      answers.push(step())
      // It has read who is signed in once it waits for the books.
      await connectionsWait(answers.length)
    }
  })
  return Promise.all(answers)
}

test('the last two agreements at one moment close the books once', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  const agree = () => agreeToCombining(id)
  expect(await atOnce([citra, agree], [ani, agree])).toEqual([ok, ok])
  expect(await stateOf(id)).toMatchObject({ ended_as: 'done', agreed_by: [budi, citra, ani] })
  expect(await carriedEntries()).toHaveLength(2)
  expect((await events()).filter(({ kind }) => kind === 'books_combined')).toHaveLength(1)
})

test('the last agreement pressed twice closes the books once', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const agree = () => agreeToCombining(id)
  expect(await atOnce([ani, agree], [ani, agree])).toEqual([ok, refused('combine.over')])
  expect(await carriedEntries()).toHaveLength(2)
})

test('a proposal that is ended or replaced while somebody agrees is over for them', async () => {
  const ended = await proposed()
  await agreeAs(budi, ended)
  await agreeAs(citra, ended)
  expect(await atOnce([citra, () => endCombining(ended)], [ani, () => agreeToCombining(ended)])).toEqual([
    ok,
    refused('combine.over'),
  ])
  const replaced = await proposed()
  await agreeAs(budi, replaced)
  await agreeAs(citra, replaced)
  const picks = { accounts: await sameCodes(), result: await accountId(next, '3000') }
  expect(await atOnce([citra, () => propose(picks)], [ani, () => agreeToCombining(replaced)])).toEqual([
    { ok: true, id: expect.any(String) },
    refused('combine.over'),
  ])
  expect(await closedInto()).toBeNull()
})

test('a role that goes while its owner waits for the books counts no more', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  for (const step of [agreeToCombining, endCombining]) {
    await setUser(ani, { role: 'admin' })
    await signInAs(ani)
    let waiting: Promise<unknown> | undefined
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
      waiting = step(id)
      await connectionsWait(1)
      await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', ani).execute()
    })
    expect(await waiting).toEqual(denied)
  }
  expect(await stateOf(id)).toEqual({ ended_as: null, ended_by: null, agreed_by: [budi, citra] })
  expect(await closedInto()).toBeNull()
})

test('foreign money arrives with its own days and rates, and no page gets them', async () => {
  await addForeignCash(old, budi)
  await addForeignCash(next, citra)
  await signInAs(budi)
  await enterForeign(old, '2025-01-05', [buy('1010', '100', '14321'), ['3000', -1432100]])
  await enterForeign(old, '2025-02-10', [buy('1010', '100', '16789'), ['3000', -1678900]])
  await enterForeign(old, '2025-03-01', [out('1010', '150', '2271550'), ['5000', 2271550]])
  const heldBy = async (of: string) => heldOn((await storedAccount(of, await accountId(of, '1010')))!)
  const before = await heldBy(old)
  expect(before).toMatchObject([{ day: '2025-02-10', amount: '50.00', rate: '16789', value: '839450.00' }])

  const picks = await as(citra, () => toPick(next, old, '2025'))
  const id = await proposed()
  // An agreement counts for these days and rates too.
  const { held } = await db.selectFrom('books_combinings').select('held').executeTakeFirstOrThrow()
  const [{ day, amount, rate, value }] = before!
  expect(JSON.parse(held)).toMatchObject({
    lines: expect.arrayContaining([expect.objectContaining({ purchases: [{ day, amount, rate, value }] })]),
  })
  for (const user of [citra, ani]) expect(JSON.stringify(await lookAs(user, id))).not.toMatch(/839450|50\.00/)
  await agreeAs(budi, id)
  const seen = await lookAs(citra, id)
  expect(seen!.details!.lines.find(({ old }) => old.code === '1010')).toMatchObject({ amount: '839450.00', foreign: '50.00' }) // prettier-ignore
  const given = JSON.stringify([picks, seen, await combiningOn(old), await combiningsWaiting()])
  expect(given).not.toMatch(/16789|2025-02-10|purchases/)

  await agreeAs(citra, id)
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await heldBy(next)).toEqual(before)
  expect(await heldBy(old)).toEqual([])
})

test('the line on the page of either books: what is open, or who ended it in the last 30 days', async () => {
  const id = await proposed()
  for (const user of [budi, citra, ani])
    for (const books of [old, next])
      expect(await as(user, () => combiningOn(books))).toMatchObject({ id, endedAs: null })
  expect(await combiningOn('x')).toBeNull()
  expect(await as(ani, () => endCombining(id))).toEqual(ok)
  expect((await events()).at(-1)).toMatchObject({ kind: 'combining_ended', actor: ani, detail: { combining: id } })
  expect(await as(budi, () => combiningOn(next))).toMatchObject({ id, endedAs: 'refused', endedBy: 'Ani Contoh' })
  await sql`update books_combinings set ended_at = ended_at - interval '31 days'`.execute(db)
  expect(await combiningOn(next)).toBeNull()

  await sql`update books_combinings set ended_at = now()`.execute(db)
  const done = await proposed()
  for (const user of [budi, citra, ani]) await agreeAs(user, done)
  // The newest one is done, and the page says so itself.
  expect(await combiningOn(old)).toBeNull()
})

test('the bars: only for whoever can agree now', async () => {
  const id = await proposed()
  const waiting = [{ id, from: 'Toko Contoh', to: 'Warung Contoh' }]
  expect(await as(budi, combiningsWaiting)).toEqual(waiting)
  for (const user of [citra, ani]) expect(await as(user, combiningsWaiting)).toEqual([])
  await agreeAs(budi, id)
  expect(await combiningsWaiting()).toEqual([])
  for (const user of [citra, ani]) expect(await as(user, combiningsWaiting)).toEqual(waiting)
  await as(citra, () => endCombining(id))
  expect(await as(ani, combiningsWaiting)).toEqual([])
})
