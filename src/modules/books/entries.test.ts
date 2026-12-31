import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { removeAccount } from './accounts'
import { bookedAlready, cancelEntry, entryOf, journalOf, journalTotals, saveEntry, type EntryFields } from './entries'
import { entryFiles } from './files-owner'
import { openBooks } from './ledger'
import { sumOf } from './money'
import { accountId, addPrivateCash, closeIntoOther, enter, fieldsOf, openBooksOfKeeper } from './test-support'
import { hiddenCount } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

const refused = (error: string) => ({ ok: false, error })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
type Lines = [string, number][]
const sale = (amount = 5): Lines => [
  ['1000', amount],
  ['4000', -amount],
]
const save = async (more: Partial<EntryFields> = {}, lines = sale()) =>
  saveEntry(await fieldsOf(taxpayer, '2026-03-01', lines, more))
const versions = () =>
  db
    .selectFrom('books_entry_versions as v')
    .innerJoin('books_entries as e', 'e.id', 'entry_id')
    .select(['number', 'version', 'current_version as current', 'description', 'cancelled', 'saved_by'])
    .select(sql<string>`(select sum(debit) from books_lines where version_id = v.id)`.as('total'))
    .orderBy('number')
    .orderBy('version')
    .execute()

test('a new entry gets the next number, its texts trimmed and an empty memo as none', async () => {
  const fields = await fieldsOf(taxpayer, '2026-03-01', sale(), { description: ' Penjualan ' })
  fields.lines[0] = { ...fields.lines[0], debit: ' 1500000,5 ', memo: ' tunai ' }
  fields.lines[1] = { ...fields.lines[1], credit: '1500000.50', memo: '   ' }
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  await save()

  expect(await versions()).toEqual([
    {
      number: 1,
      version: 1,
      current: 1,
      description: 'Penjualan',
      cancelled: false,
      saved_by: keeper,
      total: '1500000.50',
    },
    { number: 2, version: 1, current: 1, description: 'Contoh', cancelled: false, saved_by: keeper, total: '5.00' },
  ])
  const lines = await db
    .selectFrom('books_lines')
    .select(['position', 'debit', 'credit', 'memo'])
    .where('debit', '<>', '5')
    .where('credit', '<>', '5')
    .orderBy('position')
    .execute()
  expect(lines).toEqual([
    { position: 0, debit: '1500000.50', credit: '0.00', memo: 'tunai' },
    { position: 1, debit: '0.00', credit: '1500000.50', memo: null },
  ])
})

test('a NUL character is taken out of a description and a memo', async () => {
  const fields = await fieldsOf(taxpayer, '2026-03-01', sale(), { description: '\0 Con\0toh \0' })
  fields.lines[0].memo = '\0 tu\0nai'
  fields.lines[1].memo = '\0'
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await versions()).toMatchObject([{ description: 'Contoh' }])
  const memos = await db.selectFrom('books_lines').select('memo').orderBy('position').execute()
  expect(memos).toEqual([{ memo: 'tunai' }, { memo: null }])
})

test('each taxpayer has numbers of their own', async () => {
  await save()
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  await enter(second, '2026-03-01', sale())
  expect((await versions()).map(({ number }) => number)).toEqual([1, 1])
})

test('every rule of the form is refused with its own text, and nothing is stored', async () => {
  const good = await fieldsOf(taxpayer, '2026-03-01', sale())
  const [debit, credit] = good.lines
  const refusal = async (more: Partial<EntryFields>) => {
    const answer = await saveEntry({ ...good, ...more })
    return answer.ok ? 'saved' : answer.error
  }
  for (const date of ['', '2026-02-30', '1 March']) expect(await refusal({ date })).toBe('entry.dateInvalid')
  for (const description of ['', '   ', 'x'.repeat(501)])
    expect(await refusal({ description })).toBe('entry.descriptionLength')
  expect(await refusal({ lines: [debit] })).toBe('entry.lineCount')
  expect(await refusal({ lines: Array(101).fill(debit) })).toBe('entry.lineCount')
  for (const wrong of [{ account: '' }, { debit: '' }, { credit: '5' }])
    expect(await refusal({ lines: [{ ...debit, ...wrong }, credit] })).toBe('entry.lineInvalid')
  for (const wrong of ['0', '-5', '1.500.000', '1,500.00', '5.001', 'lima', '10000000000000'])
    expect(await refusal({ lines: [{ ...debit, debit: wrong }, credit] })).toBe('entry.amountInvalid')
  expect(await refusal({ lines: [{ ...debit, debit: '5.01' }, credit] })).toBe('entry.unbalanced')
  expect(await refusal({ lines: [{ ...debit, memo: 'x'.repeat(201) }, credit] })).toBe('entry.memoLength')
  expect(await versions()).toEqual([])
})

test('an entry needs the permission, and accounts of this taxpayer that the user may post to', async () => {
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  const elsewhere = await accountId(second, '1000')
  const theirs = await addPrivateCash(taxpayer, owner)
  const good = await fieldsOf(taxpayer, '2026-03-01', sale())
  for (const account of [elsewhere, theirs, randomUUID(), 'x'])
    expect(await saveEntry({ ...good, lines: [{ ...good.lines[0], account }, good.lines[1]] })).toEqual(
      refused('denied')
    )

  await give(other, ['books.entry.create', 'books.account.view'])
  await signInAs(other)
  expect(await saveEntry(good)).toEqual(refused('denied'))
  await give(other, ['books.account.post'])
  expect(await saveEntry(good)).toMatchObject({ ok: true })
  expect(await versions()).toMatchObject([{ saved_by: other }])
})

test('a change adds a version and leaves the one before it untouched', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  expect(await save({ entry, version: 1, description: 'Diubah' }, sale(7))).toEqual({ ok: true, entry })
  expect(await versions()).toMatchObject([
    { number: 1, version: 1, current: 2, description: 'Contoh', total: '5.00' },
    { number: 1, version: 2, current: 2, description: 'Diubah', total: '7.00' },
  ])
})

test('a change of what somebody else changed is refused, also at once', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  await save({ entry, version: 1 }, sale(7))
  for (const version of [1, 3, NaN, undefined]) expect(await save({ entry, version })).toEqual(refused('entry.stale'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('entry.stale'))

  const both = await Promise.all([save({ entry, version: 2 }), save({ entry, version: 2 })])
  expect(both.map(({ ok }) => ok).sort()).toEqual([false, true])
  expect(both).toContainEqual(refused('entry.stale'))
  expect(await versions()).toHaveLength(3)
})

test('cancels, does nothing the second time, and restores by saving again', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual({ ok: true, entry })
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual({ ok: true, entry })
  expect(await cancelEntry(taxpayer, entry, 2)).toEqual({ ok: true, entry })
  expect(await versions()).toMatchObject([
    { version: 1, current: 2, cancelled: false },
    { version: 2, current: 2, cancelled: true, description: 'Contoh', total: '5.00' },
  ])
  expect(await save({ entry, version: 2 })).toEqual({ ok: true, entry })
  expect((await versions())[2]).toMatchObject({ version: 3, current: 3, cancelled: false })
})

test('nobody takes a line off an account they may not post to', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  // Every other account, but not the bank.
  await give(other, ['books.entry.edit', 'books.entry.delete', 'books.entry.view', 'books.account.view'])
  for (const code of ['4000', '1100']) await give(other, ['books.account.post'], await accountId(taxpayer, code))
  await signInAs(other)
  const moved: Lines = [
    ['1100', 5],
    ['4000', -5],
  ]
  expect(await save({ entry, version: 1 }, moved)).toEqual(refused('denied'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: false, mayCancel: false })
  await give(other, ['books.account.post'], await accountId(taxpayer, '1000'))
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: true, mayCancel: true })
  expect(await save({ entry, version: 1 }, moved)).toEqual({ ok: true, entry })
})

test('changing and cancelling need their own permissions', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  await give(other, ['books.entry.create', 'books.entry.view', 'books.account.view', 'books.account.post'])
  await signInAs(other)
  expect(await save({ entry, version: 1 })).toEqual(refused('denied'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
  expect(await versions()).toHaveLength(1)
})

test('an entry of another taxpayer, or one that is hidden, cannot be changed or cancelled', async () => {
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  const elsewhere = await enter(second, '2026-03-01', sale())
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  const hidden = await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  await signInAs(keeper)
  for (const entry of [elsewhere, hidden, randomUUID(), 'x', '']) {
    expect(await save({ entry, version: 1 })).toEqual(refused('denied'))
    expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
    expect(await entryOf(taxpayer, entry)).toBeNull()
  }
})

test('hidden entries are counted, but not for an account the user may not see', async () => {
  const theirs = await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  await signInAs(keeper)
  expect(await hiddenCount({ taxpayer })).toBe(1)
  expect(await hiddenCount({ taxpayer, account: await accountId(taxpayer, '4000') })).toBe(1)
  for (const account of [theirs, 'x', '']) expect(await hiddenCount({ taxpayer, account })).toBe(0)
})

test('an archived account stays on the entry that has it and goes on no other', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  const without = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4100', -5],
  ])
  await removeAccount(taxpayer, await accountId(taxpayer, '4000'))
  expect(await save()).toEqual(refused('account.archived'))
  expect(await save({ entry: without, version: 1 })).toEqual(refused('account.archived'))
  expect(await save({ entry, version: 1 }, sale(6))).toMatchObject({ ok: true })
  expect(await cancelEntry(taxpayer, entry, 2)).toMatchObject({ ok: true })
  expect(await save({ entry, version: 3 })).toMatchObject({ ok: true })
})

test('the journal is newest first, narrowed by dates, 50 to a page, for whoever may see entries', async () => {
  const days = ['2026-03-01', '2026-03-03', '2026-03-02', '2026-03-03']
  for (const date of days) await enter(taxpayer, date, sale())
  const journal = async (period = {}, page = 1) => {
    const { entries, more } = await journalOf(taxpayer, period, page)
    return { numbers: entries.map(({ number }) => number), more }
  }
  expect(await journal()).toEqual({ numbers: [4, 2, 3, 1], more: false })
  expect(await journal({ from: '2026-03-02' })).toEqual({ numbers: [4, 2, 3], more: false })
  expect(await journal({ from: '2026-03-02', to: '2026-03-02' })).toEqual({ numbers: [3], more: false })

  for (let one = 0; one < 47; one++) await enter(taxpayer, '2026-01-01', sale())
  const first = await journal()
  expect([first.numbers.length, first.more]).toEqual([50, true])
  expect(await journal({}, 2)).toEqual({ numbers: [5], more: false })

  await give(other, ['books.report.view', 'books.account.view'])
  await signInAs(other)
  expect(await journal()).toEqual({ numbers: [], more: false })
})

test('the totals of the journal are those of all its pages, without what is cancelled or hidden', async () => {
  for (let one = 0; one < 51; one++) await save()
  await enter(taxpayer, '2025-03-01', sale(3))
  await cancelEntry(taxpayer, await enter(taxpayer, '2026-03-02', sale(7)), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-03', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)

  const year = { from: '2026-01-01', to: '2026-12-31' }
  // 51 entries of 5; the one of 7 is cancelled and the one of 9 is on somebody's private account.
  expect(await journalTotals(taxpayer, year)).toEqual({ count: 51, total: '255.00' })
  expect(await journalTotals(taxpayer, {})).toEqual({ count: 52, total: '258.00' })
  expect(await journalTotals(taxpayer, { from: '2024-01-01', to: '2024-12-31' })).toEqual({ count: 0, total: '0.00' })

  const pages = [await journalOf(taxpayer, year, 1), await journalOf(taxpayer, year, 2)]
  expect(pages.map(({ more }) => more)).toEqual([true, false])
  const counted = pages.flatMap(({ entries }) => entries).filter(({ cancelled }) => !cancelled)
  expect([counted.length, sumOf(counted.map(({ total }) => total))]).toEqual([51, '255.00'])

  await signInAs(other)
  expect(await journalTotals(taxpayer, year)).toBeNull()
})

test('what looks booked already is the first visible entry of that day with that amount on that side of the account', async () => {
  const cash = await accountId(taxpayer, '1000')
  const line = { date: '2026-03-01', account: cash, debit: '5.00', credit: '' }
  const look = (more: Partial<typeof line> = {}) => bookedAlready(taxpayer, { ...line, ...more })
  expect(await look()).toBeNull()
  const first = await enter(taxpayer, '2026-03-01', sale())
  await enter(taxpayer, '2026-03-01', sale())
  expect(await look()).toEqual({ id: first, number: 1 })

  const others = [
    { date: '2026-02-28' },
    { date: '2026-03-02' },
    { debit: '5.01' },
    { debit: '4.99' },
    { debit: '', credit: '5.00' },
    { credit: '5.00' },
    { account: await accountId(taxpayer, '4000') },
  ]
  for (const other of others) expect([other, await look(other)]).toEqual([other, null])
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  expect(await bookedAlready(second, line)).toBeNull()

  // A cancelled entry does not count, and neither does a version that was replaced.
  await cancelEntry(taxpayer, first, 1)
  expect(await look()).toMatchObject({ number: 2 })
  const { id, version } = (await entryOf(taxpayer, (await look())!.id))!
  await save({ entry: id, version }, sale(7))
  expect(await look()).toBeNull()
  expect(await look({ debit: '7' })).toMatchObject({ number: 2 })
})

test('what looks booked already is told only to whoever may see that entry', async () => {
  const cash = await accountId(taxpayer, '1000')
  const theirs = await addPrivateCash(taxpayer, owner)
  const look = () => bookedAlready(taxpayer, { date: '2026-03-01', account: cash, debit: '', credit: '5.00' })
  await give(owner, ['books.entry.view', 'books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  const fields = await fieldsOf(taxpayer, '2026-03-01', sale(-5))
  fields.lines[1].account = theirs
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await look()).toMatchObject({ number: 1 })

  // The keeper sees the cash account, and not the entry that touches somebody's private one.
  await signInAs(keeper)
  expect(await look()).toBeNull()
  // Whoever may see the account and no entry.
  await enter(taxpayer, '2026-03-01', sale(-5))
  expect(await look()).toMatchObject({ number: 2 })
  await give(other, ['books.account.view'])
  await signInAs(other)
  expect(await look()).toBeNull()
})

test('closed books take no entry, change none and cancel none, and their entries stay readable', async () => {
  const entry = await enter(taxpayer, '2025-03-01', sale())
  await closeIntoOther(taxpayer, household, keeper)
  const before = await versions()
  const change = () => save({ entry, version: 1 })
  // Dated into the closed year, on its last day and after it.
  const answers = [
    await save({ date: '2025-06-01' }),
    await save({ date: '2025-12-31' }),
    await save(),
    await change(),
    await cancelEntry(taxpayer, entry, 1),
  ]
  expect(answers).toEqual(Array(5).fill(refused('closed')))
  expect(await versions()).toEqual(before)
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: false, mayCancel: false, number: 1 })
  expect([await entryFiles.mayView(entry), await entryFiles.mayChange(entry)]).toEqual([true, false])

  await signInAs(await addUser(household, { role: 'manager' }))
  expect(await change()).toEqual(refused('closed'))
  await signInAs(await addUser(household, { role: 'reader' }))
  expect([await save(), await change(), await cancelEntry(taxpayer, entry, 1)]).toEqual(
    Array(3).fill(refused('denied'))
  )
  expect(await versions()).toEqual(before)
})

test('an entry that a closing made is neither changed nor cancelled in the open books, and the others are', async () => {
  await enter(taxpayer, '2025-03-01', sale())
  const into = await closeIntoOther(taxpayer, household, keeper)
  const { id } = await db
    .selectFrom('books_entries')
    .select('id')
    .where('taxpayer_id', '=', into)
    .where('carried', '=', true)
    .executeTakeFirstOrThrow()
  const change = async (entry: string) =>
    saveEntry(await fieldsOf(into, '2026-01-01', [['1000', 6], ['3000', -6]], { entry, version: 1 })) // prettier-ignore
  expect(await change(id)).toEqual(refused('entry.carried'))
  expect(await cancelEntry(into, id, 1)).toEqual(refused('entry.carried'))
  expect(await entryOf(into, id)).toMatchObject({ mayEdit: false, mayCancel: false, version: 1 })
  expect([await entryFiles.mayView(id), await entryFiles.mayChange(id)]).toEqual([true, false])

  const ordinary = await enter(into, '2026-02-01', [['1000', 1], ['3000', -1]]) // prettier-ignore
  expect(await entryOf(into, ordinary)).toMatchObject({ mayEdit: true, mayCancel: true })
  expect(await change(ordinary)).toMatchObject({ ok: true })
  expect(await cancelEntry(into, ordinary, 2)).toMatchObject({ ok: true })
})
