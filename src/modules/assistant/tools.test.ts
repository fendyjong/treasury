import { db } from '@/db/client'
import { addGrant, addHousehold, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
import { makeAsset, tamper } from '@/modules/assets/test-support'
import { saveEntry } from '@/modules/books/entries'
import { openBooks } from '@/modules/books/ledger'
import {
  accountId,
  addForeignCash,
  addPrivateCash,
  buy,
  enter,
  enterForeign,
  enterWith,
  fieldsOf,
  openBooksOfKeeper,
  out,
} from '@/modules/books/test-support'
import { dayFromNow, putDocument } from '@/modules/documents/test-support'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { callTool, toolList } from './tools'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

const NOTHING = { sent: { error: 'nothing to see' } }
const WRONG = { sent: { error: 'wrong input' } }

let household: string
let keeper: string
/** Has a private cash account, 1900, in the keeper's books. */
let owner: string
let other: string
let taxpayer: string
/** The books of another household. */
let theirs: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  await addPrivateCash(taxpayer, owner)
  const elsewhere = await addHousehold()
  const stranger = await addUser(elsewhere)
  theirs = await addTaxpayerOf(stranger, elsewhere, 'Toko Jauh')
  await signInAs(stranger)
  await openBooks(theirs, 'IDR')
  await enter(theirs, '2026-03-01', [['1000', 9], ['4000', -9]]) // prettier-ignore
  await signInAs(keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const call = (name: string, input: object = {}) => callTool(name, JSON.stringify(input))
const sentBy = async (name: string, input: object = {}) => (await call(name, input)).sent
const give = (user: string, actions: string[], account?: string) =>
  addGrant(
    {
      to_user_id: user,
      given_by: keeper,
      taxpayer_id: taxpayer,
      ...(account && { record_kind: 'books.account', record_id: account }),
    },
    actions
  )

/** An entry of the keeper, and one that touches the owner's private account. */
async function twoEntries() {
  await give(owner, ['books.account.view', 'books.account.post', 'books.entry.create', 'books.entry.view'])
  const open = await enter(taxpayer, '2026-03-01', [['1000', 100], ['4000', -100]], { description: 'Penjualan' }) // prettier-ignore
  await signInAs(owner)
  const fields = await fieldsOf(taxpayer, '2026-03-02', [['1900', 7], ['4000', -7]]) // prettier-ignore
  const saved = await saveEntry({ ...fields, description: 'Rahasia Siti' })
  if (!saved.ok) throw new Error(saved.error)
  await signInAs(keeper)
  return { open, closed: saved.entry }
}

test('the model is told of eight tools that read and two that propose, each with its input and no more', () => {
  expect(
    toolList.map(({ type, function: { name, description, parameters } }) => {
      expect([type, parameters.type, parameters.additionalProperties]).toEqual(['function', 'object', false])
      expect(description).toMatch(/^[A-Z][^.]*\.$/)
      return [name, Object.keys(parameters.properties), parameters.required]
    })
  ).toEqual([
    ['list_taxpayers', [], []],
    ['list_accounts', ['taxpayer'], ['taxpayer']],
    ['journal', ['taxpayer', 'from', 'to', 'page'], ['taxpayer']],
    ['entry', ['taxpayer', 'entry'], ['taxpayer', 'entry']],
    ['ledger', ['taxpayer', 'account', 'from', 'to', 'page'], ['taxpayer', 'account']],
    ['report', ['taxpayer', 'report', 'asOf', 'from', 'to'], ['taxpayer', 'report']],
    ['asset_list', ['taxpayer', 'year'], ['taxpayer', 'year']],
    ['list_documents', [], []],
    // They fill a form in and store nothing. A tool that stores something has no place here.
    ['propose_entry', ['taxpayer', 'lines', 'date', 'description'], ['taxpayer', 'lines']],
    [
      'propose_document',
      ['kind', 'taxpayer', 'household', 'name', 'number', 'issued_on', 'expires_on', 'notes', 'old'],
      ['kind'],
    ],
  ])
  const { properties } = toolList.find((tool) => tool.function.name === 'propose_document')!.function.parameters
  expect(properties).toMatchObject({
    kind: { description: 'What the document is.', enum: expect.arrayContaining(['passport']) },
    number: { description: 'The number on the document, at most 100 characters.' },
  })
})

test('an unknown tool and an input that breaks a rule are wrong input, and nothing is read', async () => {
  for (const name of ['drop_table', 'toString', '', undefined]) expect(await callTool(name, '{}')).toEqual(WRONG)
  for (const written of ['{', '[]', 'null', '"x"', undefined, {}])
    expect(await callTool('list_taxpayers', written)).toEqual(WRONG)
  const wrong: [string, object][] = [
    ['list_taxpayers', { taxpayer }],
    ['list_accounts', {}],
    ['list_accounts', { taxpayer: 'x' }],
    ['list_accounts', { taxpayer: null }],
    ['list_accounts', { taxpayer, private: true }],
    ['journal', { taxpayer, from: '2026-02-30' }],
    ['journal', { taxpayer, to: '' }],
    ['journal', { taxpayer, from: '2026-03-02', to: '2026-03-01' }],
    ...[0, 1.5, 1_000_000, '1'].map((page): [string, object] => ['journal', { taxpayer, page }]),
    ['entry', { taxpayer }],
    ['ledger', { taxpayer, account: '1000' }],
    ['report', { taxpayer, report: 'toString' }],
    ['report', { taxpayer, report: 'balance-sheet', asOf: 'today' }],
    ['asset_list', { taxpayer }],
    ['asset_list', { taxpayer, year: 2025 }],
    // One day alone, and a year that the list does not have: the page would take another period.
    ...['balance-sheet', 'profit-loss', 'cash-flow'].flatMap((report): [string, object][] => [
      ['report', { taxpayer, report, from: '2025-01-01' }],
      ['report', { taxpayer, report, to: '2025-06-30' }],
    ]),
    // A day that the report does not use.
    ['report', { taxpayer, report: 'balance-sheet', from: '2025-01-01', to: '2025-06-30' }],
    ['report', { taxpayer, report: 'balance-sheet', asOf: '2025-06-30', from: '2025-01-01', to: '2025-06-30' }],
    ...['profit-loss', 'cash-flow'].flatMap((report): [string, object][] => [
      ['report', { taxpayer, report, asOf: '2025-06-30' }],
      ['report', { taxpayer, report, asOf: '2025-06-30', from: '2025-01-01', to: '2025-06-30' }],
    ]),
    ['asset_list', { taxpayer, year: '1899' }],
  ]
  for (const [name, input] of wrong) expect([name, input, await call(name, input)]).toEqual([name, input, WRONG])
  // Some models write nothing for a tool without input.
  expect(await callTool('list_taxpayers', '')).toMatchObject({ read: { tool: 'list_taxpayers', input: {} } })
})

test('list_taxpayers names the books that the user may open, and not their keeper', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await call('list_taxpayers')).toEqual({
    sent: {
      taxpayers: [
        { id: taxpayer, name: 'Toko Contoh', household: 'Rumah Contoh', currency: 'IDR' },
        { id: closed, name: 'Warung Contoh', household: 'Rumah Contoh', currency: null },
      ],
    },
    read: { tool: 'list_taxpayers', input: {} },
  })
  await signInAs(other)
  expect(await sentBy('list_taxpayers')).toEqual({ taxpayers: [] })
})

test('list_accounts leaves out a private account of somebody else, and says nothing of owners', async () => {
  const kas = { code: '1000', type: 'asset', isCash: true, archived: false, currency: null }
  const { sent, read } = await call('list_accounts', { taxpayer })
  const { accounts } = sent as { accounts: { code: string }[] }
  expect(accounts[0]).toEqual({ ...kas, id: await accountId(taxpayer, '1000'), name: expect.any(String) })
  expect(accounts.map(({ code }) => code)).not.toContain('1900')
  expect(read).toEqual({ tool: 'list_accounts', input: { taxpayer } })

  await signInAs(owner)
  const own = { ...kas, code: '1900', id: await accountId(taxpayer, '1900'), name: 'Kas Siti' }
  expect(await sentBy('list_accounts', { taxpayer })).toEqual({ accounts: [own] })

  await db.updateTable('books_accounts').set({ archived_at: new Date() }).where('id', '=', own.id).execute()
  expect(await sentBy('list_accounts', { taxpayer })).toEqual({ accounts: [{ ...own, archived: true }] })
})

test('without an account to see there is nothing, unless the user may add one', async () => {
  await give(other, ['books.report.view'])
  await signInAs(other)
  expect(await call('list_accounts', { taxpayer })).toEqual(NOTHING)
  await give(other, ['books.account.create'])
  expect(await sentBy('list_accounts', { taxpayer })).toEqual({ accounts: [] })
})

test('journal gives the entries the user may see and counts the others', async () => {
  const { open, closed } = await twoEntries()
  const sale = { number: 1, date: '2026-03-01', description: 'Penjualan', cancelled: false, total: '100.00' }
  expect(await call('journal', { taxpayer, from: '2026-01-01' })).toEqual({
    sent: { entries: [{ id: open, ...sale }], more: false, hidden: 1 },
    read: { tool: 'journal', input: { taxpayer, from: '2026-01-01' } },
  })
  // An empty period, and a page after the last one, with what is hidden there.
  expect(await sentBy('journal', { taxpayer, from: '2026-03-02' })).toEqual({ entries: [], more: false, hidden: 1 })
  expect(await sentBy('journal', { taxpayer, to: '2026-02-28' })).toEqual({ entries: [], more: false, hidden: 0 })
  expect(await sentBy('journal', { taxpayer, page: 2 })).toEqual({ entries: [], more: false, hidden: 1 })

  await signInAs(owner)
  const { entries, hidden } = (await sentBy('journal', { taxpayer })) as { entries: { id: string }[]; hidden: number }
  expect([entries.map(({ id }) => id), hidden]).toEqual([[closed, open], 0])
})

test('journal says when there is another page', async () => {
  const fields = await fieldsOf(taxpayer, '2026-03-01', [['1000', 1], ['4000', -1]]) // prettier-ignore
  for (let count = 0; count < 51; count += 1) await saveEntry(fields)
  const first = (await sentBy('journal', { taxpayer })) as { entries: object[]; more: boolean }
  expect([first.entries.length, first.more]).toEqual([50, true])
  const second = (await sentBy('journal', { taxpayer, page: 2 })) as typeof first
  expect([second.entries.length, second.more]).toEqual([1, false])
})

test('entry gives the lines as they stand, and nothing of an entry with an account the user may not see', async () => {
  const { open, closed } = await twoEntries()
  const fields = await fieldsOf(taxpayer, '2026-03-05', [['1000', 120], ['4000', -120]]) // prettier-ignore
  const lines = [{ ...fields.lines[0], memo: 'tunai' }, fields.lines[1]]
  await saveEntry({ ...fields, lines, entry: open, version: 1, description: 'Penjualan, diperbaiki' })
  const line = { code: expect.any(String), name: expect.any(String), memo: null, foreign: null }
  expect(await call('entry', { taxpayer, entry: open })).toEqual({
    sent: {
      number: 1,
      date: '2026-03-05',
      description: 'Penjualan, diperbaiki',
      cancelled: false,
      lines: [
        { ...line, code: '1000', debit: '120.00', credit: '0.00', memo: 'tunai' },
        { ...line, code: '4000', debit: '0.00', credit: '120.00' },
      ],
    },
    read: { tool: 'entry', input: { taxpayer, entry: open } },
  })
  expect(await call('entry', { taxpayer, entry: closed })).toEqual(NOTHING)
  expect(await call('entry', { taxpayer, entry: randomUUID() })).toEqual(NOTHING)
})

test('ledger of a cash account shows every line, and the entry only to who may open it', async () => {
  const { open } = await twoEntries()
  // Cash of the keeper on an entry with the owner's private account.
  await signInAs(owner)
  const move = await fieldsOf(taxpayer, '2026-03-03', [['1000', 5], ['1900', -5]]) // prettier-ignore
  expect(await saveEntry(move)).toMatchObject({ ok: true })
  await signInAs(keeper)
  const account = await accountId(taxpayer, '1000')
  const line = { memo: null, credit: '0.00', foreign: null }
  const lines = [
    { ...line, number: 1, date: '2026-03-01', description: 'Penjualan', debit: '100.00', balance: '100.00' },
    { ...line, number: 3, date: '2026-03-03', description: 'Contoh', debit: '5.00', balance: '105.00' },
  ]
  expect(await call('ledger', { taxpayer, account })).toEqual({
    sent: { lines: [{ entry: open, ...lines[0] }, lines[1]], more: false, hidden: 0 },
    read: { tool: 'ledger', input: { taxpayer, account } },
  })
  expect(await sentBy('ledger', { taxpayer, account, from: '2026-03-02' })).toEqual({
    lines: [lines[1]],
    more: false,
    hidden: 0,
  })

  await give(other, ['books.account.view'], account)
  await signInAs(other)
  expect(await sentBy('ledger', { taxpayer, account })).toEqual({ lines, more: false, hidden: 0 })
  expect(await call('journal', { taxpayer })).toEqual(NOTHING)
  expect(await call('entry', { taxpayer, entry: open })).toEqual(NOTHING)
})

test('a ledger without the right to see entries names none, even when every account may be seen', async () => {
  await enter(taxpayer, '2026-03-01', [['1000', 100], ['4000', -100]], { description: 'Penjualan' }) // prettier-ignore
  await give(other, ['books.account.view'])
  await signInAs(other)
  const account = await accountId(taxpayer, '1000')
  const line = { number: 1, date: '2026-03-01', description: 'Penjualan', memo: null, foreign: null }
  expect(await call('ledger', { taxpayer, account })).toEqual({
    sent: { lines: [{ ...line, debit: '100.00', credit: '0.00', balance: '100.00' }], more: false, hidden: 0 },
    read: { tool: 'ledger', input: { taxpayer, account } },
  })
})

test('ledger of any other account leaves out the entries the user may not see, and counts them from the beginning', async () => {
  await twoEntries()
  const account = await accountId(taxpayer, '4000')
  const seen = async (more: object = {}) => {
    const { lines, hidden } = (await sentBy('ledger', { taxpayer, account, ...more })) as {
      lines: { number: number }[]
      hidden: number
    }
    return [lines.map(({ number }) => number), hidden]
  }
  expect(await seen()).toEqual([[1], 1])
  expect(await seen({ from: '2026-03-03' })).toEqual([[], 1])
  expect(await seen({ to: '2026-03-01' })).toEqual([[1], 0])
  expect(await call('ledger', { taxpayer, account: await accountId(taxpayer, '1900') })).toEqual(NOTHING)
  expect(await call('ledger', { taxpayer, account: await accountId(theirs, '1000') })).toEqual(NOTHING)
})

test('report gives the figures with the dates that were used and what is hidden', async () => {
  await twoEntries()
  const cash = { code: '1000', name: expect.any(String), amount: '100.00' }
  const sales = { code: '4000', name: expect.any(String), amount: '100.00' }
  const from = '2026-01-01'
  const to = '2026-12-31'
  expect(await call('report', { taxpayer, report: 'balance-sheet', asOf: to })).toEqual({
    sent: {
      asOf: to,
      sections: [
        { name: 'asset', rows: [cash], total: '100.00' },
        { name: 'liability', rows: [], total: '0.00' },
        { name: 'equity', rows: [], total: '100.00' },
      ],
      resultSoFar: '100.00',
      hidden: 1,
    },
    read: { tool: 'report', input: { taxpayer, report: 'balance-sheet', asOf: to, from: expect.any(String), to: expect.any(String) } }, // prettier-ignore
  })
  expect(await call('report', { taxpayer, report: 'profit-loss', from, to })).toEqual({
    sent: {
      from,
      to,
      sections: [
        { name: 'income', rows: [sales], total: '100.00' },
        { name: 'expense', rows: [], total: '0.00' },
      ],
      result: '100.00',
      hidden: 1,
    },
    read: { tool: 'report', input: { taxpayer, report: 'profit-loss', asOf: expect.any(String), from, to } },
  })
  expect(await sentBy('report', { taxpayer, report: 'cash-flow', from, to })).toEqual({
    from,
    to,
    start: '0.00',
    sections: [
      { name: 'operating', rows: [sales], total: '100.00' },
      { name: 'investing', rows: [], total: '0.00' },
      { name: 'financing', rows: [], total: '0.00' },
    ],
    netChange: '100.00',
    end: '100.00',
    hidden: 1,
  })
})

test('a report without dates takes today or this year, where the household is', async () => {
  // Already 2027 in Jakarta, and still 2026 in UTC.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:00:00Z') })
  try {
    const dates = { asOf: '2027-01-01', from: '2027-01-01', to: '2027-12-31' }
    const { sent, read } = await call('report', { taxpayer, report: 'balance-sheet' })
    expect(sent).toMatchObject({ asOf: dates.asOf })
    expect(read!.input).toEqual({ taxpayer, report: 'balance-sheet', ...dates })
    const { from, to } = dates
    expect(await sentBy('report', { taxpayer, report: 'profit-loss' })).toMatchObject({ from, to })
    expect(await sentBy('asset_list', { taxpayer, year: '2027' })).toMatchObject({ year: '2027' })
    expect(await call('asset_list', { taxpayer, year: '2028' })).toEqual(WRONG)
  } finally {
    vi.useRealTimers()
  }
})

test('asset_list gives a few fields of each asset, and only the names without the right to figures', async () => {
  const more = { group: 'Tanah', documentNumber: 'NOMOR-SURAT', notes: 'CATATAN-ASET', taxNumber: 'NOMOR-PAJAK' }
  const land = await makeAsset(taxpayer, keeper, { name: 'Kebun Contoh', year: '2019', ...more })
  const car = await makeAsset(taxpayer, keeper, { name: 'Mobil Contoh', year: '2021' })
  const broken = await makeAsset(taxpayer, keeper, { name: 'Rusak' })
  await makeAsset(taxpayer, keeper, { name: 'Sepeda Contoh', year: '2024' })
  await tamper(sql`update asset_versions set data = 'x' where asset_id = ${broken}`)
  const buy = (date: string, amount: number, asset?: string) =>
    enterWith(taxpayer, date, [['1500', amount, asset], ['1000', -amount]]) // prettier-ignore
  await buy('2022-05-01', 100, land)
  await buy('2022-05-02', 50, car)
  await buy('2023-05-02', -50, car)
  await buy('2022-05-03', 5, broken)
  await buy('2022-05-04', 3)
  const { sent, read } = await call('asset_list', { taxpayer, year: '2023' })
  expect(sent).toEqual({
    year: '2023',
    rows: [
      { name: 'Kebun Contoh', group: 'Tanah', bought: '2019', cost: '100.00', amount: '100.00', sold: null },
      { name: 'Mobil Contoh', group: null, bought: '2021', cost: '50.00', amount: '0.00', sold: '2023' },
      { name: null, group: null, bought: null, cost: '5.00', amount: '5.00', sold: null },
    ],
    unnamed: [{ code: '1500', name: expect.any(String), amount: '3.00' }],
    total: { cost: '158.00', amount: '108.00' },
    hidden: 0,
    others: ['Sepeda Contoh'],
  })
  expect(read).toEqual({ tool: 'asset_list', input: { taxpayer, year: '2023' } })

  await give(other, ['books.report.view'])
  await signInAs(other)
  expect(await call('asset_list', { taxpayer, year: '2023' })).toEqual(NOTHING)
  await give(owner, ['assets.asset.view'])
  await signInAs(owner)
  expect(await sentBy('asset_list', { taxpayer, year: '2023' })).toEqual({
    year: '2023',
    amounts: null,
    others: ['Kebun Contoh', 'Mobil Contoh', 'Sepeda Contoh', null],
  })
})

test('list_documents never gives a number or notes', async () => {
  const secret = { number: 'NOMOR-RAHASIA', notes: 'CATATAN-RAHASIA' }
  const expires_on = dayFromNow(10)
  await putDocument({ taxpayer }, keeper, { ...secret, name: 'Paspor lama', issued_on: '2017-01-02', expires_on })
  await putDocument({ household }, keeper, { ...secret, kind: 'insurance', is_old: true })
  await putDocument({ taxpayer: theirs }, keeper, { ...secret, name: 'Paspor orang lain' })
  const passport = {
    kind: 'passport',
    name: 'Paspor lama',
    issuedOn: '2017-01-02',
    expiresOn: expires_on,
    old: false,
    reminder: 'runsOut',
  }
  const insurance = { kind: 'insurance', name: null, issuedOn: null, expiresOn: null, old: true, reminder: null }
  const found = await call('list_documents')
  expect(found).toEqual({
    sent: {
      parts: [
        { name: 'Rumah Contoh', of: 'household', documents: [insurance] },
        { name: 'Toko Contoh', of: 'taxpayer', documents: [passport] },
      ],
    },
    read: { tool: 'list_documents', input: {} },
  })
  expect(JSON.stringify(found)).not.toContain('RAHASIA')
  await signInAs(other)
  expect(await sentBy('list_documents')).toEqual({
    parts: [{ name: 'Rumah Contoh', of: 'household', documents: [] }],
  })
})

test('a user of the household reads what their role shows, and never a private account or, unless an admin, a personal paper', async () => {
  const { open, closed } = await twoEntries()
  await putDocument({ taxpayer }, keeper, { name: 'Paspor contoh' })
  await putDocument({ household }, keeper, { kind: 'insurance', name: 'Polis contoh' })
  const user = await addUser(household)
  await signInAs(user)
  const seen = async () => {
    const { taxpayers } = (await sentBy('list_taxpayers')) as { taxpayers: { id: string }[] }
    const { accounts } = (await sentBy('list_accounts', { taxpayer })) as { accounts: { code: string }[] }
    const { entries, hidden } = (await sentBy('journal', { taxpayer })) as { entries: { id: string }[]; hidden: number }
    expect(await call('entry', { taxpayer, entry: closed })).toEqual(NOTHING)
    expect(await call('ledger', { taxpayer, account: await accountId(taxpayer, '1900') })).toEqual(NOTHING)
    expect(await call('list_accounts', { taxpayer: theirs })).toEqual(NOTHING)
    expect(accounts.map(({ code }) => code)).toContain('1000')
    expect(accounts.map(({ code }) => code)).not.toContain('1900')
    const papers = JSON.stringify(await call('list_documents'))
    return {
      books: taxpayers.map(({ id }) => id),
      entries: [entries.map(({ id }) => id), hidden],
      papers: ['Polis contoh', 'Paspor contoh'].filter((name) => papers.includes(name)),
    }
  }
  const books = { books: [taxpayer], entries: [[open], 1] }
  expect(await seen()).toEqual({ ...books, papers: ['Polis contoh', 'Paspor contoh'] })
  // No longer an admin: gone at the next call.
  for (const role of ['manager', 'reader']) {
    await db.updateTable('users').set({ role }).where('id', '=', user).execute()
    expect([role, await seen()]).toEqual([role, { ...books, papers: ['Polis contoh'] }])
  }
})

/** Every tool that takes a taxpayer, with an input that is right for the one given. */
async function callsOn(id: string, entry: string) {
  const account = await accountId(id, '1000')
  const names = ['balance-sheet', 'profit-loss', 'cash-flow']
  return [
    ['list_accounts', {}],
    ['journal', {}],
    ['entry', { entry }],
    ['ledger', { account }],
    ...names.map((report) => ['report', { report }]),
    ['asset_list', { year: '2025' }],
  ].map(([name, more]) => [name, { taxpayer: id, ...(more as object) }] as [string, object])
}

test('the books of another household, an id of nobody and books that are not open are the same: nothing to see', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 1], ['4000', -1]]) // prettier-ignore
  const calls = await callsOn(taxpayer, entry)
  for (const [name, input] of calls) expect([name, (await call(name, input)).read?.tool]).toEqual([name, name])
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  for (const [name, input] of calls)
    for (const id of [theirs, randomUUID(), closed])
      expect([name, await call(name, { ...input, taxpayer: id })]).toEqual([name, NOTHING])
  const { id } = await db.selectFrom('books_entries').select('id').where('taxpayer_id', '=', theirs).executeTakeFirstOrThrow() // prettier-ignore
  expect(await call('entry', { taxpayer, entry: id })).toEqual(NOTHING)
})

test('a right that is taken back is gone at the next call', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 1], ['4000', -1]]) // prettier-ignore
  await putDocument({ taxpayer }, keeper)
  const everything = ['books.account.view', 'books.entry.view', 'books.report.view', 'assets.asset.view']
  const grant = await give(other, [...everything, 'documents.personal.view'])
  await signInAs(other)
  const calls = await callsOn(taxpayer, entry)
  for (const [name, input] of calls) expect([name, (await call(name, input)).read?.tool]).toEqual([name, name])
  expect(JSON.stringify(await call('list_documents'))).toContain('passport')

  await db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', grant).execute()
  for (const [name, input] of calls) expect([name, await call(name, input)]).toEqual([name, NOTHING])
  expect(await sentBy('list_taxpayers')).toEqual({ taxpayers: [] })
  expect(JSON.stringify(await call('list_documents'))).not.toContain('passport')
})

test('the currency of an account and the foreign amounts of its ledger are told, and nothing of a private account', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const secret = await addForeignCash(taxpayer, owner, { code: '1910', name: 'Kas Rahasia', isPrivate: true })
  const bought = await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const sold = await enterForeign(taxpayer, '2026-03-01', [out('1010', '40', '560000'), ['5000', 560000]])
  const { accounts } = (await sentBy('list_accounts', { taxpayer })) as { accounts: { id: string }[] }
  expect(accounts.find(({ id }) => id === usd)).toMatchObject({ code: '1010', currency: 'USD' })
  const ledger = (await sentBy('ledger', { taxpayer, account: usd })) as { lines: object[] }
  expect(ledger.lines).toMatchObject([
    { debit: '1400000.00', foreign: '100.00', balance: '1400000.00' },
    { credit: '560000.00', foreign: '-40.00', balance: '840000.00' },
  ])
  const entry = (await sentBy('entry', { taxpayer, entry: sold })) as { lines: object[] }
  expect(entry.lines).toEqual([
    { code: '1010', name: 'Kas USD', debit: '0.00', credit: '560000.00', foreign: '-40.00', memo: null },
    { code: '5000', name: expect.any(String), debit: '560000.00', credit: '0.00', foreign: null, memo: null },
  ])
  const purchase = (await sentBy('entry', { taxpayer, entry: bought })) as { lines: object[] }
  expect(purchase.lines[0]).toMatchObject({ debit: '1400000.00', foreign: '100.00' })
  expect(JSON.stringify(purchase)).not.toContain('14000"')
  for (const word of [secret, 'Kas Rahasia']) expect(JSON.stringify([accounts, ledger])).not.toContain(word)
})
