import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { ledgerOf, storedAccount } from './accounts'
import { cancelEntry, entryOf, postableAccounts, saveEntry, workOut, type EntryFields } from './entries'
import { foreignBalances, heldOn } from './purchases'
import {
  accountId,
  addForeignCash,
  buy,
  enterForeign,
  foreignFields,
  moved,
  openBooksOfKeeper,
  out,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  await addForeignCash(taxpayer, keeper)
})

const ok = (entry: string) => ({ ok: true, entry })
const refused = (error: string, values?: object) => ({ ok: false, error, ...(values && { values }) })
const used = (number: number) => refused('entry.foreignUsed', { number: String(number) })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
type Lines = Parameters<typeof foreignFields>[2]
const enter = (date: string, lines: Lines) => enterForeign(taxpayer, date, lines)
const save = async (date: string, lines: Lines, more: Partial<EntryFields> = {}) =>
  saveEntry(await foreignFields(taxpayer, date, lines, more))
const change = (entry: string, date: string, lines: Lines, version = 1) => save(date, lines, { entry, version })
const held = async (code: string, to?: string) =>
  (await heldOn((await storedAccount(taxpayer, await accountId(taxpayer, code)))!, to))!.map(
    ({ day, amount, rate, value }) => [day, amount, rate, value]
  )
/** The id of another taxpayer. */
const somebody = () => addTaxpayerOf(keeper, household)
const count = async () => (await db.selectFrom('books_entry_versions').select('id').execute()).length

const first: Lines = [buy('1010', '100', '14000'), ['1000', -1400000]]
const second: Lines = [buy('1010', '100', '16000'), ['1000', -1600000]]
/** 100 at 14,000 and 100 at 16,000, of which 150 are sold for 2,400,000: a gain of 200,000. */
async function sale() {
  return [
    await enter('2026-01-05', first),
    await enter('2026-02-10', second),
    await enter('2026-03-01', [out('1010', '150', '2200000'), ['1100', 2400000], ['4000', -200000]]),
  ]
}

test('a sale is stored with its value, and what stays keeps its day and rate', async () => {
  const [bought, , sold] = await sale()
  expect(await held('1010')).toEqual([['2026-02-10', '50.00', '16000', '800000.00']])
  expect(await held('1010', '2026-02-28')).toEqual([
    ['2026-01-05', '100.00', '14000', '1400000.00'],
    ['2026-02-10', '100.00', '16000', '1600000.00'],
  ])
  expect(await held('1010', '2026-01-04')).toEqual([])
  const foreign = { currency: 'USD', rate: null, day: null }
  const lines = async (entry: string) => (await entryOf(taxpayer, entry))!.current.lines.map((line) => line.foreign)
  expect(await lines(sold)).toEqual([{ ...foreign, amount: '150.00' }, null, null])
  expect(await lines(bought)).toEqual([{ ...foreign, amount: '100.00', rate: '14000', day: '2026-01-05' }, null])

  const account = (await storedAccount(taxpayer, await accountId(taxpayer, '1010')))!
  const { lines: ledger } = await ledgerOf(account, {}, 1)
  expect(ledger.map(({ foreign, balance }) => [foreign, balance])).toEqual([
    ['100.00', '1400000.00'],
    ['100.00', '3000000.00'],
    ['-150.00', '800000.00'],
  ])
  expect(await heldOn((await storedAccount(taxpayer, await accountId(taxpayer, '1000')))!)).toBeNull()
})

test('a line of foreign money that is not whole is refused, and nothing is stored', async () => {
  const [line, cash] = (await foreignFields(taxpayer, '2026-01-05', first)).lines
  const saved = async (foreign: unknown, more = {}) => {
    const lines = [{ ...line, ...more, foreign: foreign as never }, cash]
    return saveEntry({ taxpayer, date: '2026-01-05', description: 'Contoh', lines })
  }
  const good = { what: 'bought', amount: '100', rate: '14000', day: '' }
  for (const foreign of [
    undefined,
    null,
    'x',
    [],
    {},
    { ...good, what: 'sold' },
    { ...good, amount: '' },
    { ...good, amount: 100 },
    { ...good, amount: '1.001' },
    { ...good, rate: '' },
    { ...good, rate: null },
    { ...good, rate: '0' },
    { ...good, rate: '1.12345678901234567' },
    { ...good, day: '2026-01-06' },
    { ...good, day: '2026-02-30' },
    { ...good, amount: '0.01', rate: '0.1' },
    { what: 'out', amount: '0' },
  ])
    expect(await saved(foreign)).toEqual(refused('entry.foreignInvalid'))
  // On an account in the currency of the books.
  expect(await saved(good, { account: cash.account })).toEqual(refused('entry.foreignInvalid'))
  expect(await count()).toBe(0)
  expect(await saved({ ...good, day: '2025-12-31' })).toMatchObject({ ok: true })
  expect(await held('1010')).toEqual([['2025-12-31', '100.00', '14000', '1400000.00']])
})

test('a value that is not worked out, or not any more, is refused', async () => {
  await enter('2026-01-05', first)
  const spent = (credit: string): Lines => [out('1010', '50', credit), ['5000', 700000]]
  expect(await save('2026-03-01', spent(''))).toEqual(refused('entry.foreignValue'))
  expect(await save('2026-03-01', [out('1010', '50', '700001'), ['5000', 700001]])).toEqual(
    refused('entry.foreignValue')
  )
  const { debit: _, ...purchase } = buy('1010', '1', '14000')
  expect(await save('2026-03-01', [{ ...purchase, debit: '14001' }, ['1000', -14001]])).toEqual(
    refused('entry.foreignValue')
  )
  expect(await save('2026-03-01', [{ ...purchase, credit: '14000' }, ['1000', 14000]])).toEqual(
    refused('entry.foreignValue')
  )
  const both: Lines = [{ ...purchase, debit: '14000', credit: '1' }, ['1000', -13999]]
  expect(await save('2026-03-01', both)).toEqual(refused('entry.foreignValue'))
  expect(await count()).toBe(1)
  expect(await save('2026-03-01', spent('700000'))).toMatchObject({ ok: true })
})

test('more than there is on that day does not go out, and no more is moved in than goes out', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020' })
  await enter('2026-01-05', first)
  const short = refused('entry.foreignShort')
  expect(await save('2026-03-01', [out('1010', '100.01', '1400000'), ['5000', 1400000]])).toEqual(short)
  expect(await save('2026-01-04', [out('1010', '1', '14000'), ['5000', 14000]])).toEqual(short)
  expect(await save('2026-03-01', [out('1010', '1', '14000'), moved('1020', '2', '14000')])).toEqual(short)
  expect(await save('2026-03-01', [out('1010', '1', '14000'), moved('1020', '1', '14000')])).toMatchObject({ ok: true })
  expect(await held('1020')).toEqual([['2026-01-05', '1.00', '14000', '14000.00']])
})

test('two currencies in one entry are counted apart', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020', currency: 'AUD' })
  await enter('2026-01-05', [...first, buy('1020', '10', '9000'), ['1000', -90000]])
  expect(await save('2026-03-01', [out('1010', '10', '140000'), moved('1020', '10', '140000')])).toEqual(
    refused('entry.foreignShort')
  )
  await enter('2026-03-01', [out('1010', '10', '140000'), out('1020', '10', '90000'), ['5000', 230000]])
  expect([await held('1010'), await held('1020')]).toEqual([[['2026-01-05', '90.00', '14000', '1260000.00']], []])
})

test('a purchase that a later entry used is not changed or cancelled, and the entry is named', async () => {
  const [bought, unused, sold] = await sale()
  expect(await cancelEntry(taxpayer, bought, 1)).toEqual(used(3))
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14100'), ['1000', -1410000]])).toEqual(used(3))
  expect(await change(bought, '2026-01-06', first)).toEqual(used(3))
  expect(await change(bought, '2026-03-02', first)).toEqual(used(3))
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14000', '2026-01-04'), ['1000', -1400000]])).toEqual(
    used(3)
  )
  expect(await cancelEntry(taxpayer, unused, 1)).toEqual(used(3))
  // An earlier purchase that is entered late takes the place of the one that was used.
  expect(await save('2026-02-20', [buy('1010', '1', '13000', '2026-01-01'), ['1000', -13000]])).toEqual(used(3))
  expect(await count()).toBe(3)

  // What touches no value goes through, and so does a purchase that nothing used.
  expect(await save('2026-01-05', [...first.slice(0, 1), ['1100', -1400000]], { entry: bought, version: 1 })).toEqual(
    ok(bought)
  )
  expect(await save('2026-03-02', [buy('1010', '1', '13000', '2026-01-01'), ['1000', -13000]])).toMatchObject({
    ok: true,
  })
  expect(await cancelEntry(taxpayer, sold, 1)).toEqual(ok(sold))
  expect(await cancelEntry(taxpayer, bought, 2)).toEqual(ok(bought))
})

test('a used purchase is not exchanged for another of the same rate', async () => {
  const bought = await enter('2026-01-05', first)
  await enter('2026-01-06', first)
  await enter('2026-02-01', [out('1010', '100', '1400000'), ['5000', 1400000]])
  expect(await cancelEntry(taxpayer, bought, 1)).toEqual(used(3))
})

test('of several later entries the last that is touched is named, and never one that is not', async () => {
  const bought = await enter('2026-01-05', first)
  await enter('2026-01-06', second)
  await enter('2026-02-01', [out('1010', '50', '700000'), ['5000', 700000]])
  // 50 at 14,000 and 10 at 16,000.
  const middle = await enter('2026-02-02', [out('1010', '60', '860000'), ['5000', 860000]])
  await enter('2026-02-03', [out('1010', '50', '800000'), ['5000', 800000]])
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14100'), ['1000', -1410000]])).toEqual(used(4))
  expect(await cancelEntry(taxpayer, middle, 1)).toEqual(used(5))
})

test('the values of other entries are compared and not their parts alone', async () => {
  const bought = await enter('2026-01-05', [buy('1010', '100', '14123.4567'), ['1000', -1412345.67]])
  await enter('2026-02-01', [out('1010', '33.33', '470734.81'), ['5000', 470734.81]])
  // From 100.08 the same 33.33 at the same rate would be worth 470,734.82.
  const more: Lines = [buy('1010', '100.08', '14123.4567'), ['1000', -1413475.55]]
  expect(await change(bought, '2026-01-05', more)).toEqual(used(2))
})

test('a cancelled entry comes back under its own number, unless its money went elsewhere', async () => {
  const [, , sold] = await sale()
  const lines: Lines = [out('1010', '150', '2200000'), ['1100', 2400000], ['4000', -200000]]
  await cancelEntry(taxpayer, sold, 1)
  const later = await enter('2026-04-01', lines)
  expect(await change(sold, '2026-03-01', lines, 2)).toEqual(used(4))
  // On the same day it stands before entry 4, because its number is lower.
  expect(await change(sold, '2026-04-01', lines, 2)).toEqual(used(4))
  expect(await change(sold, '2026-05-01', lines, 2)).toEqual(refused('entry.foreignShort'))
  await cancelEntry(taxpayer, later, 1)
  expect(await change(sold, '2026-03-01', lines, 2)).toEqual(ok(sold))
  // On the day of entry 4 it stands before it, because its number is lower.
  expect(await change(sold, '2026-04-01', lines, 3)).toEqual(ok(sold))
  expect(await change(later, '2026-04-01', lines, 2)).toEqual(refused('entry.foreignShort'))
})

test('an entry that is short because an earlier one is names that one', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020' })
  await enter('2026-01-05', [buy('1010', '50', '14000'), ['1000', -700000]])
  const there: Lines = [out('1010', '50', '700000'), moved('1020', '50', '700000')]
  const move = await enter('2026-02-01', there)
  await enter('2026-03-01', [out('1020', '50', '700000'), moved('1010', '50', '700000')])
  await enter('2026-04-01', [out('1010', '50', '700000'), ['5000', 700000]])
  // Entry 3 finds nothing on 1020 any more, and entry 4 leaves nothing on 1010.
  expect(await change(move, '2026-05-01', there)).toEqual(used(3))
})

test('every version keeps the amount, the rate and the day', async () => {
  const bought = await enter('2026-01-05', [buy('1010', '100', '14000,50', '2026-01-02'), ['1000', -1400050]])
  await cancelEntry(taxpayer, bought, 1)
  await change(bought, '2026-01-05', [buy('1010', '100', '14000.5', '2026-01-02'), ['1000', -1400050]], 2)
  const stored = await db
    .selectFrom('books_lines')
    .select(['foreign_amount', sql<string>`trim_scale(rate)::text`.as('rate'), sql<string>`bought_on::text`.as('day')])
    .where('foreign_amount', 'is not', null)
    .execute()
  expect(stored).toEqual(Array(3).fill({ foreign_amount: '100.00', rate: '14000.5', day: '2026-01-02' }))
})

test('whoever may post to the account and not view it does not have it', async () => {
  await enter('2026-01-05', first)
  const usd = await accountId(taxpayer, '1010')
  await give(other, ['books.entry.create', 'books.entry.view', 'books.account.post'])
  await signInAs(other)
  const codes = (await postableAccounts(taxpayer)).map(({ code }) => code)
  expect(codes).toContain('1000')
  expect(codes).not.toContain('1010')
  const spent: Lines = [out('1010', '50', '700000'), ['5000', 700000]]
  expect(await save('2026-03-01', spent)).toEqual(refused('denied'))
  expect(await workOut(await foreignFields(taxpayer, '2026-03-01', spent))).toEqual(refused('denied'))
  await give(other, ['books.account.view'], usd)
  expect(await save('2026-03-01', spent)).toMatchObject({ ok: true })
})

/** A private account of the owner in USD, `1900`, whose owner may post to the account of the keeper too. */
async function withPrivate() {
  const id = await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  await give(owner, [
    'books.entry.create',
    'books.entry.view',
    'books.entry.edit',
    'books.account.post',
    'books.account.view',
  ])
  return id
}

test('money from a private account brings its days and rates along, and nothing else', async () => {
  const id = await withPrivate()
  await signInAs(owner)
  await enter('2026-01-05', [buy('1900', '100', '14000', '2025-06-01'), ['3000', -1400000]])
  const move = await enter('2026-02-01', [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  expect(await held('1010')).toEqual([['2025-06-01', '40.00', '14000', '560000.00']])
  const account = (await storedAccount(taxpayer, await accountId(taxpayer, '1010')))!
  const seen = JSON.stringify([
    await heldOn(account),
    await ledgerOf(account, {}, 1),
    await entryOf(taxpayer, move),
    await workOut(await foreignFields(taxpayer, '2026-03-01', [out('1010', '40')])),
  ])
  expect(seen).toContain('2025-06-01')
  for (const secret of [id, 'Kas Siti', '1900']) expect(seen).not.toContain(secret)
  expect(await heldOn((await storedAccount(taxpayer, id))!)).toBeNull()
  // The home page counts visible entries only, as the balance beside it does.
  expect([...(await foreignBalances(taxpayer, '2026-12-31'))]).toEqual([])
  await signInAs(owner)
  const seenByOwner = await foreignBalances(taxpayer, '2026-12-31')
  expect([...seenByOwner.values()].toSorted()).toEqual(['40.00', '60.00'])
})

test('no number is given when what is touched stands on an account the user may not see', async () => {
  await withPrivate()
  const bought = await enter('2026-01-05', first)
  await signInAs(owner)
  await enter('2026-01-06', [buy('1900', '100', '16000', '2026-01-04'), ['3000', -1600000]])
  await enter('2026-01-10', [out('1010', '100', '1400000'), moved('1900', '100', '1400000')])
  // Its line on the account of the keeper does not change, so it gives no number away.
  const spent: Lines = [out('1900', '50', '800000'), ['5000', 800000], buy('1010', '1', '15000'), ['3000', -15000]]
  const last = await enter('2026-02-01', spent)
  await signInAs(keeper)
  // With 3 January the money of the keeper becomes the oldest there, so entry 4 would take it.
  const earlier: Lines = [buy('1010', '100', '14000', '2026-01-03'), ['1000', -1400000]]
  expect(await change(bought, '2026-01-05', earlier)).toEqual(refused('entry.foreignUsedHidden'))
  await signInAs(owner)
  await give(owner, ['books.entry.delete'])
  expect(await cancelEntry(taxpayer, last, 1)).toEqual(ok(last))
  await signInAs(keeper)
  // Now entry 3 is the last one, and its line on the keeper's own account is touched.
  expect(await change(bought, '2026-01-05', earlier)).toEqual(used(3))
})

test('the button gives what saving accepts, and needs no description and no equal sums', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020' })
  await enter('2026-01-05', first)
  await enter('2026-02-10', second)
  const lines: Lines = [['1100', 5], out('1010', '150'), moved('1020', '100'), buy('1010', '1', '15000')]
  const fields = await foreignFields(taxpayer, '2026-03-01', lines, { description: '' })
  // One is bought in the same entry and is the youngest, so nothing of it goes out.
  expect(await workOut(fields)).toEqual({ ok: true, values: [null, '2200000.00', '1400000.00', null] })
  expect(await count()).toBe(2)
  const answer = await save('2026-03-01', [
    out('1010', '150', '2200000'),
    moved('1020', '100', '1400000'),
    ['5000', 800000],
  ])
  if (!answer.ok) throw new Error(answer.error)
  // The entry that is changed does not stand in its own way.
  const again = await foreignFields(taxpayer, '2026-03-01', [out('1010', '200')], { entry: answer.entry, version: 1 })
  expect(await workOut(again)).toEqual({ ok: true, values: ['3000000.00'] })
})

test('the button says why it gives nothing', async () => {
  await enter('2026-01-05', first)
  const work = async (date: string, lines: Lines) => workOut(await foreignFields(taxpayer, date, lines))
  expect(await work('', [out('1010', '5')])).toEqual(refused('entry.dateInvalid'))
  expect(await work('2026-03-01', [out('1010', '')])).toEqual(refused('entry.foreignInvalid'))
  expect(await work('2026-03-01', [out('1010', '101')])).toEqual(refused('entry.foreignShort'))
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '5')])
  await db
    .updateTable('books_ledgers')
    .set({ closed_on: '2025-12-31', carried_into: await somebody() })
    .execute()
  expect(await workOut(fields)).toEqual(refused('closed'))
  await signInAs(other)
  expect(await workOut(fields)).toEqual(refused('denied'))
})
