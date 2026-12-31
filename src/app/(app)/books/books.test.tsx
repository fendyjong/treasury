import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addAbleUser, addGrant, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { makeAsset } from '@/modules/assets/test-support'
import { append, type Message } from '@/modules/assistant/conversations'
import type { Proposal } from '@/modules/assistant/proposals'
import { putFileRow, setUpAssistant } from '@/modules/assistant/test-support'
import { removeAccount, setPrivate } from '@/modules/books/accounts'
import { cancelEntry, saveEntry } from '@/modules/books/entries'
import { openBooks } from '@/modules/books/ledger'
import {
  accountId,
  addForeignCash,
  addPrivateCash,
  buy,
  closeIntoOther,
  enter,
  enterForeign,
  enterWith,
  fieldsOf,
  openBooksOfKeeper,
  out,
  type Lines,
} from '@/modules/books/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes, randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AccountPage from './[taxpayer]/accounts/[account]/page'
import AccountsPage from './[taxpayer]/accounts/page'
import EntryPage from './[taxpayer]/entries/[entry]/page'
import NewEntryPage from './[taxpayer]/entries/new/page'
import TaxpayerBooksPage from './[taxpayer]/page'
import ReportPage from './[taxpayer]/reports/[report]/page'
import HouseholdBooksPage from './household/page'
import BooksPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', async () => ({
  ...(await import('@/modules/access/test-support')),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

const DENIED = 'You do not have access.'
const CLOSED = 'The books are not open yet.'

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

/** The page as text: some of its components are async, which `renderToStaticMarkup` cannot wait for. */
async function render(page: Promise<ReactNode>) {
  const content = await page
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
}

type Address = Record<string, string>
const list = () => render(BooksPage())
const books = (of = taxpayer, address: Address = {}) =>
  render(TaxpayerBooksPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const newEntry = (of = taxpayer, address?: Address) =>
  render(NewEntryPage({ params: Promise.resolve({ taxpayer: of }), searchParams: address && Promise.resolve(address) }))
const entryPage = (entry: string, of = taxpayer) =>
  render(EntryPage({ params: Promise.resolve({ taxpayer: of, entry }) }))
const accounts = (of = taxpayer) => render(AccountsPage({ params: Promise.resolve({ taxpayer: of }) }))
const account = (id: string, address: Address = {}, of = taxpayer) =>
  render(
    AccountPage({ params: Promise.resolve({ taxpayer: of, account: id }), searchParams: Promise.resolve(address) })
  )
const report = (name: string, address: Address = {}, of = taxpayer) =>
  render(
    ReportPage({ params: Promise.resolve({ taxpayer: of, report: name }), searchParams: Promise.resolve(address) })
  )
const combined = (address: Address = {}) => render(HouseholdBooksPage({ searchParams: Promise.resolve(address) }))

const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
const sale = (date = '2026-03-01', amount = 5) =>
  enter(taxpayer, date, [
    ['1000', amount],
    ['4000', -amount],
  ])
/** The text of each header cell, empty for a cell without one. */
const headersOf = (html: string) =>
  [...html.matchAll(/<th(?=[ >]).*?<\/th>/g)].map(([cell]) => cell.match(/>([^<>]+)</)?.[1] ?? '')
const contains = (html: string, texts: string[]) => {
  for (const text of texts) expect(html).toContain(text)
}
/** The text of each box above a list. The page has no other `<dl>`. */
const boxesOf = (html: string) =>
  (html.match(/<dl.*?<\/dl>/)?.[0].match(/<dt.*?(?=<dt|<\/dl>)/g) ?? []).map((box) =>
    [...box.matchAll(/>([^<]+)</g)]
      .map(([, text]) => text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
/** The page below its boxes, so that they cannot stand in for the table. */
const belowBoxes = (html: string) => html.slice(html.indexOf('</dl>'))
const YEAR = { from: '2026-01-01', to: '2026-12-31', asOf: '2026-12-31' }
/**
 * Two years: income 200 and 250, expenses 50 and 60, a loan of 100 of which 40 are paid back in two parts. So cash
 * ends at 200 - 50 + 100 = 250 and at 250 + 250 - 60 - 40 = 400.
 */
async function twoYears() {
  const move = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await move('2025-03-01', '1000', '4000', 200)
  await move('2025-04-01', '5000', '1000', 50)
  await move('2025-05-01', '1000', '2500', 100)
  await move('2026-03-01', '1000', '4000', 250)
  await move('2026-04-01', '5000', '1000', 60)
  await move('2026-05-01', '2500', '1000', 30)
  await move('2026-06-01', '2500', '1000', 10)
}

test('the list has each taxpayer with household and currency, or says that there are none', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  contains(await list(), [
    `href="/books/${taxpayer}">Toko Contoh</a> · Rumah Contoh · IDR`,
    `href="/books/${closed}">Warung Contoh</a> · Rumah Contoh · ${CLOSED}`,
    'href="/books/household"',
  ])
  await signInAs(other)
  expect(await list()).toContain('There are no books to show yet.')
  expect(await combined()).toContain('There are no books to show yet.')
})

test('books that are not open offer the form to whoever may open them, with the currency of the country', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const html = await books(closed)
  expect(html).toMatch(/<input[^>]* name="currency"[^>]* value="IDR"/)
  const others = () => [
    newEntry(closed),
    entryPage(randomUUID(), closed),
    accounts(closed),
    account(randomUUID(), {}, closed),
    report('cash-flow', {}, closed),
  ]
  for (const page of await Promise.all(others())) expect(page).toContain(CLOSED)

  await signInAs(other)
  for (const page of await Promise.all([books(closed), ...others()])) expect(page).toContain(DENIED)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: closed }, ['access.taxpayer.view'])
  const seen = await books(closed)
  expect(seen).toContain(CLOSED)
  expect(seen).not.toContain('name="currency"')
})

test('the currency can be corrected until there is an entry', async () => {
  expect(await books()).toContain('name="currency"')
  await sale()
  expect(await books()).not.toContain('name="currency"')
})

test('a taxpayer, entry, account or report the user may not see, and an id that is none, are denied', async () => {
  const entry = await sale()
  const cash = await accountId(taxpayer, '1000')
  for (const id of ['x', randomUUID()])
    for (const page of [books(id), newEntry(id), accounts(id), report('cash-flow', {}, id), entryPage(id), account(id)])
      expect(await page).toContain(DENIED)
  await signInAs(other)
  const all = () => [books(), newEntry(), accounts(), entryPage(entry), account(cash), report('balance-sheet')]
  for (const page of await Promise.all(all())) {
    expect(page).toContain(DENIED)
    expect(page).not.toContain('Contoh')
  }
  // The books alone open, and nothing in them.
  await give(other, ['access.taxpayer.view'])
  const [own, ...rest] = await Promise.all(all())
  expect(own).toContain('Toko Contoh')
  expect(own).not.toMatch(/href="\/books\//)
  expect(own).not.toContain('No entries yet.')
  for (const page of rest) expect(page).toContain(DENIED)
  await expect(report('trial-balance')).rejects.toThrow('not found')
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  const id = randomUUID()
  for (const page of [
    () => list(),
    () => books(),
    () => newEntry(),
    () => entryPage(id),
    () => accounts(),
    () => account(id),
    () => report('x'),
    () => combined(),
  ])
    await expect(page()).rejects.toThrow('redirect to /sign-in')
})

test('the journal lists entries, marks a cancelled one, counts what is hidden and links to the pages', async () => {
  const entry = await sale()
  await cancelEntry(taxpayer, await sale('2026-03-02', 7), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-03', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)

  const html = await books()
  contains(html, [
    '1 entry is not shown because of an account you may not see.',
    `href="/books/${taxpayer}/entries/new"`,
    `href="/books/${taxpayer}/accounts"`,
    `href="/books/${taxpayer}/reports/balance-sheet"`,
    `href="/books/${taxpayer}/reports/profit-loss"`,
    `href="/books/${taxpayer}/reports/cash-flow"`,
  ])
  contains(belowBoxes(html), [`href="/books/${taxpayer}/entries/${entry}">1</a>`, 'IDR 5.00'])
  expect(html.match(/>Cancelled</g)).toHaveLength(1)
  expect(html).not.toContain('IDR 9.00')
  const narrowed = await books(taxpayer, { from: '2026-03-02', to: '2026-03-02' })
  expect(belowBoxes(narrowed)).toContain('IDR 7.00')
  expect(narrowed).not.toContain('IDR 5.00')
  expect(narrowed).not.toContain('not shown')
})

test('pages of the journal keep their dates', async () => {
  for (let one = 0; one < 51; one++) await sale()
  const first = await books(taxpayer, { from: '2026-01-01' })
  expect(first).toContain('href="?from=2026-01-01&amp;page=2">Next</a>')
  expect(first).not.toContain('>Previous</a>')
  const second = await books(taxpayer, { from: '2026-01-01', page: '2' })
  expect(second).toContain('href="?from=2026-01-01&amp;page=1">Previous</a>')
  expect(second).not.toContain('>Next</a>')
})

test('the journal and the page of an account say that there is no entry only where none is hidden', async () => {
  const EMPTY = 'No entries yet.'
  const income = await accountId(taxpayer, '4000')
  for (const html of [await books(), await books(taxpayer, { page: '2' }), await account(income)]) {
    expect(html).toContain(EMPTY)
    expect(html).not.toContain('not shown')
  }

  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)
  for (const html of [await books(), await account(income)]) {
    expect(html).toContain('1 entry is not shown')
    expect(html).not.toContain(EMPTY)
    expect(html).not.toContain('<table')
  }
  // Before its day nothing is hidden, and a cash account hides nothing.
  const before = { to: '2026-02-28' }
  const cash = await accountId(taxpayer, '1000')
  for (const html of [await books(taxpayer, before), await account(income, before), await account(cash)]) {
    expect(html).toContain(EMPTY)
    expect(html).not.toContain('not shown')
  }
})

test('the form of a new entry offers the accounts to post to that are not archived', async () => {
  await sale()
  await removeAccount(taxpayer, await accountId(taxpayer, '4000'))
  await addPrivateCash(taxpayer, owner)
  const html = await newEntry()
  expect(html).toMatch(/<input[^>]* type="date"[^>]* name="date"[^>]* value="\d{4}-\d{2}-\d{2}"/)
  expect(html.match(/<select/g)).toHaveLength(2)
  expect(html).toContain('>1000 Cash</option>')
  for (const text of ['4000 Income', 'Kas Siti']) expect(html).not.toContain(text)
})

test('the lines of the form are one table, with a row for each and one for the totals', async () => {
  const html = await newEntry()
  const form = html.match(/<form.*?<\/form>/)![0]
  expect(form.match(/<table/g)).toHaveLength(1)
  expect(headersOf(form)).toEqual(['Account', 'Memo', 'Debit', 'Credit', 'Remove line'])
  const rows = form.match(/<tr.*?<\/tr>/g)!
  expect(rows).toHaveLength(4)
  expect(rows.filter((row) => row.includes('name="account"'))).toHaveLength(2)
  expect(rows[3]).toMatch(/>Total<.*IDR 0\.00.*IDR 0\.00/)
  expect(form).not.toContain('placeholder=')
})

test('the page of an entry shows its versions, and the form with the current one', async () => {
  const entry = await sale()
  await cancelEntry(taxpayer, entry, 1)
  const cancelled = await entryPage(entry)
  contains(cancelled, ['Version 2, Budi Contoh', 'Version 1, Budi Contoh', 'Restore and save', '1000 Cash'])
  expect(cancelled).not.toContain('Cancel entry')
  expect(cancelled.indexOf('Version 2')).toBeLessThan(cancelled.indexOf('Version 1'))
  expect(cancelled).toContain('name="version" value="2"')

  const second = await entryPage(await sale('2026-03-01', 1500000))
  contains(second, ['>Save<', 'Cancel entry', 'value="1500000.00"', 'IDR 1,500,000.00'])
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  const seen = await entryPage(entry)
  expect(seen).toContain('Version 1, Budi Contoh')
  expect(seen).not.toContain('<form')
})

test('of the household, whoever only reads sees the books without a form, and whoever manages has the forms', async () => {
  const entry = await sale()
  const cash = await accountId(taxpayer, '1000')
  const secret = await addPrivateCash(taxpayer, owner)
  const pages = async () => Promise.all([books(), accounts(), entryPage(entry), account(cash), newEntry()])
  await signInAs(await addUser(household, { role: 'reader' }))
  expect(await list()).toContain('Toko Contoh')
  const [journal, all, one, its, added] = await pages()
  expect(journal).toContain('IDR 5.00')
  expect(journal).not.toContain('/entries/new')
  for (const page of [all, one, its]) expect(page).toContain('Cash')
  expect(all).not.toContain('Kas Siti')
  for (const page of [all, one]) expect(page).not.toContain('<form')
  // The one that chooses the dates.
  expect(its.match(/<form/g)).toHaveLength(1)
  expect(added).toContain(DENIED)
  expect(await account(secret)).toContain(DENIED)

  await signInAs(await addUser(household, { role: 'manager' }))
  const [journalToo, allToo, oneToo, , addedToo] = await pages()
  expect(journalToo).toContain('/entries/new')
  expect(allToo).toContain('aria-label="Add account"')
  contains(oneToo, ['>Save<', 'Cancel entry'])
  expect(addedToo).toContain('<form')
  expect(await account(secret)).toContain(DENIED)
})

test('the list of accounts has a form for whoever may add one', async () => {
  await db.updateTable('books_accounts').set({ currency: 'USD' }).where('code', '=', '1100').execute()
  expect(await accounts()).toContain('Assets · Cash or bank · USD')
  contains(await accounts(), ['>Cash</a>', 'Assets · Cash or bank', 'aria-label="Add account"'])
  await give(other, ['books.account.view'], await accountId(taxpayer, '1100'))
  await signInAs(other)
  const html = await accounts()
  expect(html).toContain('>Bank</a>')
  expect(html).not.toContain('>Cash</a>')
  expect(html).not.toContain('<form')
})

test('an admin finds the accounts of a switched-off owner under the list, without an amount', async () => {
  const TITLE = 'Accounts without an active owner'
  expect(await accounts()).not.toContain(TITLE)

  const gone = await addUser(household, { display_name: 'Joko Contoh', role: 'manager' })
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh', role: 'manager' })
  const hidden = await addPrivateCash(taxpayer, gone)
  await signInAs(gone)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 7531],
    ['4000', -7531],
  ])
  await signInAs(keeper)
  expect(await accounts()).not.toContain(TITLE)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', gone).execute()

  const page = await accounts()
  const block = page.slice(page.indexOf(TITLE))
  contains(block, [
    'Everybody in the household is told.',
    '1900 Kas Siti',
    'Owner: Joko Contoh',
    'aria-label="1900 Kas Siti"',
    `value="${hidden}"`,
    `<option value="${ani}">Ani Contoh</option>`,
    '>Give<',
  ])
  expect(block).toMatch(/<select[^>]* name="to"[^>]*>\s*<option value=""( selected="")?><\/option>/)
  expect(block).toMatch(/<select[^>]* required=""/)
  expect(page).not.toMatch(/7[.,]531|>7531/)
  expect(page).not.toContain(`/accounts/${hidden}`)

  await signInAs(ani)
  expect(await accounts()).not.toContain(TITLE)
  await give(other, ['books.account.view', 'books.account.create'])
  await signInAs(other)
  expect(await accounts()).not.toContain(TITLE)
})

test('an account page has the forms its user may use, and links to entries they may open', async () => {
  const cash = await accountId(taxpayer, '1000')
  const entry = await sale()
  const own = await account(cash)
  contains(own, [`/entries/${entry}">1</a>`, 'aria-label="Private"', '>Remove<', 'Give access'])
  expect(belowBoxes(own)).toContain('IDR 5.00')
  expect(own).toContain('aria-label="1000 Cash"')
  expect(own).not.toContain('name="flow"')
  const income = await account(await accountId(taxpayer, '4000'))
  expect(income).toContain('name="flow"')
  expect(income).not.toContain('aria-label="Private"')

  await give(other, ['books.account.view'], cash)
  expect(await account(cash)).toMatch(/<button[^>]* aria-label="Take back: Wati Contoh"/)
  await signInAs(other)
  const seen = await account(cash)
  expect(belowBoxes(seen)).toContain('IDR 5.00')
  for (const text of [`/entries/${entry}`, 'aria-label="Private"', '>Remove<', 'Give access', 'name="code"'])
    expect(seen).not.toContain(text)
  expect(await account(await accountId(taxpayer, '4000'))).toContain(DENIED)
  // Seeing every account on an entry is not yet seeing entries.
  await give(other, ['books.account.view'])
  expect(await account(cash)).not.toContain(`/entries/${entry}`)
})

test('an archived account can be used again, and the hidden count of a ledger goes back to the beginning', async () => {
  const income = await accountId(taxpayer, '4000')
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)
  await sale()
  const html = await account(income, { from: '2026-01-01' })
  contains(html, ['1 entry is not shown', '>Remove<'])
  await removeAccount(taxpayer, income)
  const archived = await account(income)
  contains(archived, ['>Archived<', '>Use again<'])
  expect(archived).not.toContain('>Remove<')
})

test('somebody with one private account sees it and its ledger, and no journal and no reports', async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await give(other, ['books.account.view'], cash, owner)
  await signInAs(other)
  expect(await list()).toContain('Toko Contoh')
  expect(belowBoxes(await account(cash))).toContain('IDR 9.00')
  const own = await books()
  expect(own).toContain(`href="/books/${taxpayer}/accounts"`)
  for (const text of ['/entries', '/reports', 'IDR 9.00']) expect(own).not.toContain(text)
  expect(await report('balance-sheet')).toContain(DENIED)
})

test('each report shows its figures, its dates and what is hidden', async () => {
  await sale('2025-03-01', 3)
  await sale()
  const dates = { from: '2026-01-01', to: '2026-12-31', asOf: '2026-12-31' }
  const sheet = await report('balance-sheet', dates)
  contains(sheet, ['Balance sheet: Toko Contoh', 'name="asOf"'])
  contains(belowBoxes(sheet), ['1000 Cash', 'IDR 8.00', 'Result so far'])
  expect(sheet).not.toContain('name="from"')
  const result = await report('profit-loss', dates)
  contains(result, ['name="from"', 'value="2026-12-31"'])
  contains(belowBoxes(result), ['4000 Income', 'IDR 5.00', '>Result<'])
  expect(result).not.toContain('IDR 8.00')
  const flow = belowBoxes(await report('cash-flow', dates))
  contains(flow, ['Cash at the start', 'IDR 3.00', 'Net change', 'IDR 5.00', 'Cash at the end', 'IDR 8.00'])

  const cash = await accountId(taxpayer, '1000')
  await give(other, ['books.report.view'])
  await signInAs(other)
  await give(other, ['books.account.view'], cash)
  contains(await report('cash-flow', dates), ['2 entries are not shown'])
  contains(await report('profit-loss', dates), ['1 entry is not shown'])
})

test('the combined view has a column for each taxpayer and the report that was chosen', async () => {
  await sale()
  const html = await combined({ asOf: '2026-12-31' })
  contains(html, ['>Toko Contoh</th>', '>Total</th>', '>Assets</td>', '>Result so far</td>', 'IDR 5.00', 'name="asOf"'])
  const flow = await combined({ report: 'cash-flow', from: '2026-01-01', to: '2026-12-31' })
  contains(flow, ['>Operating</td>', '>Cash at the end</td>', 'name="from"'])
  expect(flow).toMatch(/<option value="cash-flow" selected="">/)
  expect(await combined({ report: 'x', asOf: '2026-12-31' })).toBe(html)
})

test('what touches a private account is counted, named hidden, and linked for nobody else', async () => {
  const cash = await accountId(taxpayer, '1000')
  await addPrivateCash(taxpayer, owner)
  await give(owner, [
    'books.account.post',
    'books.account.view',
    'books.entry.create',
    'books.entry.edit',
    'books.entry.view',
  ])
  await signInAs(owner)
  const transfer = await enter(taxpayer, '2026-03-01', [
    ['1000', 7],
    ['1900', -7],
  ])
  const moved = await enter(taxpayer, '2026-03-02', [
    ['1900', 5],
    ['4000', -5],
  ])
  const lines: [string, number][] = [
    ['1000', 5],
    ['4000', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-02', lines, { entry: moved, version: 1 }))
  await signInAs(keeper)

  expect(await combined({ asOf: '2026-12-31' })).toContain('1 entry is not shown')
  const page = await entryPage(moved)
  expect(page).toContain('This version touches an account you may not see.')
  expect(page).not.toContain('Kas Siti')
  const ledger = await account(cash)
  expect(belowBoxes(ledger)).toContain('IDR 7.00')
  expect(ledger).toContain(`/entries/${moved}`)
  expect(ledger).not.toContain(`/entries/${transfer}`)
})

test('the page of an entry links the asset of a line and has the files, and tells nobody else', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  const lines: Lines = [
    ['1500', 5, asset],
    ['1000', -5],
  ]
  const entry = await enterWith(taxpayer, '2026-03-01', lines)
  const html = await entryPage(entry)
  expect(headersOf(html.match(/<table.*?<\/table>/)![0])).toEqual(['Account', 'Memo', 'Debit', 'Credit', 'Asset'])
  // In the current version and in the timeline.
  expect(html.split(`href="/books/${taxpayer}/assets/${asset}">Tanah Contoh (2020)</a>`)).toHaveLength(3)
  expect(html).toContain(`<input type="hidden" name="asset" value="${asset}"/>`)
  expect(html).toContain('Add a photo or a file')

  expect(await newEntry()).toContain('name="asset"')

  // Who may only see the entry gets its files without the way to add one.
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  expect(await entryPage(entry)).not.toContain('Add a photo or a file')

  await give(other, ['books.entry.create', 'books.entry.edit', 'books.account.post'])
  const theirs = await entryPage(entry)
  expect(theirs).toContain('name="position"')
  for (const sign of [asset, 'Tanah Contoh', 'name="asset"', '>Asset<']) expect(theirs).not.toContain(sign)
  expect(await newEntry()).not.toContain('name="asset"')
})

test('a file of an entry links to a question about it once the household of the user can ask', async () => {
  const entry = await sale()
  const link = `href="/assistant?file=${await putFileRow('books.entry', entry, keeper)}"`
  expect(await entryPage(entry)).not.toContain('/assistant')
  await setUpAssistant(household, keeper, null)
  expect(await entryPage(entry)).not.toContain('/assistant')
  await db.updateTable('assistant_settings').set({ model: 'contoh/jambu' }).execute()
  expect(await entryPage(entry)).toContain(link)

  // Whoever is of another household asks with the key of their own.
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  const theirs = await entryPage(entry)
  expect(theirs).toContain('nota.pdf')
  expect(theirs).not.toContain('/assistant')
  await signInAs(keeper)
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await entryPage(entry)).not.toContain('/assistant')
})

test('each report has boxes with its key figures beside those of last year', async () => {
  await twoYears()
  expect(boxesOf(await report('profit-loss', YEAR))).toEqual([
    'Income IDR 250.00 Last year IDR 200.00 · +25.0% better',
    'Expenses IDR 60.00 Last year IDR 50.00 · +20.0% worse',
    // 190 after 150: 40 / 150.
    'Result IDR 190.00 Last year IDR 150.00 · +26.7% better',
  ])
  expect(boxesOf(await report('balance-sheet', YEAR))).toEqual([
    'Owned IDR 400.00 Last year IDR 250.00 · +60.0% better',
    'Owed IDR 60.00 Last year IDR 100.00 · -40.0% better',
    // 340 after 150: 190 / 150.
    'Net worth IDR 340.00 Last year IDR 150.00 · +126.7% better',
  ])
  expect(boxesOf(await report('cash-flow', YEAR))).toEqual([
    'Cash at the start IDR 250.00 Last year IDR 0.00',
    'Net change IDR 150.00 Last year IDR 250.00 · -40.0% worse',
    'Cash at the end IDR 400.00 Last year IDR 250.00 · +60.0% better',
  ])
})

test('the journal and the page of an account have boxes without a colour', async () => {
  await twoYears()
  const cash = await accountId(taxpayer, '1000')
  const journal = await books(taxpayer, YEAR)
  // Four entries, 250 + 60 + 30 + 10, after three, 200 + 50 + 100.
  expect(boxesOf(journal)).toEqual([
    'Entries 4 Last year 3 · +33.3%',
    'Total entered IDR 350.00 Last year IDR 350.00 · 0.0%',
  ])
  const ledger = await account(cash, YEAR)
  expect(boxesOf(ledger)).toEqual([
    'Balance at the start IDR 250.00 Last year IDR 0.00',
    'Added IDR 250.00 Last year IDR 300.00 · -16.7%',
    'Taken off IDR 100.00 Last year IDR 50.00 · +100.0%',
    'Balance at the end IDR 400.00 Last year IDR 250.00 · +60.0%',
  ])
  for (const html of [journal, ledger]) expect(html.match(/<dl.*?<\/dl>/)![0]).not.toMatch(/emerald|rose/)

  // An empty period still has its boxes.
  expect(boxesOf(await account(cash, { from: '2028-01-01', to: '2028-12-31' }))[0]).toBe(
    'Balance at the start IDR 400.00 Last year IDR 400.00 · 0.0%'
  )
  expect(boxesOf(await books(taxpayer, { from: '2028-01-01', to: '2028-12-31' }))).toEqual([
    'Entries 0 Last year 0',
    'Total entered IDR 0.00 Last year IDR 0.00',
  ])
})

test('without a first or a last day the boxes compare with nothing', async () => {
  await twoYears()
  const cash = await accountId(taxpayer, '1000')
  const all = ['Entries 7', 'Total entered IDR 700.00']
  expect(boxesOf(await books())).toEqual(all)
  expect(boxesOf(await books(taxpayer, { from: '2025-01-01' }))).toEqual(all)
  for (const period of [{ to: YEAR.to }, { from: '2025-01-01' }] as Address[])
    expect(boxesOf(await account(cash, period))).toEqual([
      'Balance at the start IDR 0.00',
      'Added IDR 550.00',
      'Taken off IDR 150.00',
      'Balance at the end IDR 400.00',
    ])
  // The year before the year 1 is none.
  expect(boxesOf(await report('profit-loss', { from: '0001-01-01', to: YEAR.to }))[0]).toBe('Income IDR 450.00')
  expect(boxesOf(await report('balance-sheet', { from: '0001-01-01', to: YEAR.to, asOf: YEAR.asOf }))[0]).toBe(
    'Owned IDR 400.00 Last year IDR 250.00 · +60.0% better'
  )
})

test('what last year hides is counted under the boxes, and who is denied gets no box', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  // One on the keeper's cash, and one of this year, which last year's note must not count.
  await enter(taxpayer, '2025-04-01', [
    ['1000', 7],
    ['1900', -7],
  ])
  await enter(taxpayer, '2026-03-01', [
    ['1900', 3],
    ['4000', -3],
  ])
  await signInAs(keeper)
  const income = await accountId(taxpayer, '4000')
  const cash = await accountId(taxpayer, '1000')
  const BEFORE = 'of last year'
  const ONE = '1 entry of last year&#x27;s period is not shown because of an account you may not see.'
  const TWO = '2 entries of last year&#x27;s period are not shown because of an account you may not see.'
  const reportPages = ['profit-loss', 'balance-sheet', 'cash-flow'].map((name) => report(name, YEAR))
  for (const html of await Promise.all([books(taxpayer, YEAR), ...reportPages])) {
    expect(html).toContain(TWO)
    expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf(TWO))
  }
  // Of the two only one is on the income account.
  const its = await account(income, YEAR)
  expect(its).toContain(ONE)
  expect(its.indexOf('</dl>')).toBeLessThan(its.indexOf(ONE))
  // Nothing was asked of last year, and a cash account hides nothing.
  for (const html of [await books(), await account(income), await account(cash, YEAR)])
    expect(html).not.toContain(BEFORE)

  await give(other, ['access.taxpayer.view'])
  await signInAs(other)
  for (const html of [await books(taxpayer, YEAR), await account(cash, YEAR), await report('profit-loss', YEAR)])
    expect(html).not.toContain('<dl')
})

const NOTICE = 'Filled in by the assistant.'
const FILE_NOTICE = 'The assistant did not keep the file. After saving, add it on the page that opens.'
/** The word of a proposal in a conversation of the signed-in user, for a question with the file or without one. */
async function proposedWith(more: object = {}, file?: string) {
  const line = { debit: '', credit: '', memo: '' }
  const lines = [
    { ...line, account: await accountId(taxpayer, '5000'), debit: '1234.50', memo: 'Polis' },
    { ...line, account: await accountId(taxpayer, '1000'), credit: '1234.50' },
  ]
  const entry = { form: 'entry', taxpayer, date: '2026-02-03', description: 'Asuransi', lines, empty: false }
  const proposals = [{ ...entry, ...more } as Proposal]
  const question: Message = { role: 'user', content: 'Catat', ...(file && { file }) }
  return `${await append(null, 'Catat', [question, { role: 'assistant', content: 'Ya.', read: [], proposals }], 0)}.1.0`
}
/** The account that is chosen on each line. */
const chosen = (html: string) =>
  [...html.matchAll(/<select[^>]* name="account".*?<\/select>/g)].map(
    ([select]) => select.match(/value="([^"]*)" selected=""/)?.[1]
  )

test('a proposal fills in the form of a new entry, which stays one', async () => {
  const html = await newEntry(taxpayer, { proposal: await proposedWith() })
  contains(html, [NOTICE, 'value="2026-02-03"', 'value="Asuransi"', 'value="1234.50"', 'value="Polis"'])
  expect(chosen(html)).toEqual([await accountId(taxpayer, '5000'), await accountId(taxpayer, '1000')])
  expect(html).not.toMatch(/name="(entry|version)"/)
  expect(html).not.toContain(FILE_NOTICE)
  // Without a date the user has to choose one.
  const undated = await newEntry(taxpayer, { proposal: await proposedWith({ date: '' }) })
  expect(undated).toMatch(/type="date"[^>]*required=""[^>]*value=""/)
})

test('a proposal from a file says where to add the file afterwards', async () => {
  const html = await newEntry(taxpayer, { proposal: await proposedWith({}, 'nota.pdf') })
  expect(html.indexOf(FILE_NOTICE)).toBeGreaterThan(html.indexOf(NOTICE))
  expect(html).toContain('value="Asuransi"')
})

test('whoever may only read the books is refused at a proposal of their own', async () => {
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  const html = await newEntry(taxpayer, { proposal: await proposedWith() })
  expect(html).toContain(DENIED)
  expect(html).not.toContain('Asuransi')
})

test('the form of a new entry starts anew with each proposal', async () => {
  const pageAt = async (address: Address) =>
    JSON.stringify(
      await NewEntryPage({ params: Promise.resolve({ taxpayer }), searchParams: Promise.resolve(address) })
    )
  const proposal = await proposedWith()
  expect(await pageAt({ proposal })).toContain(`"key":"${proposal}"`)
  expect(await pageAt({})).toContain('"key":""')
})

test('an account that was archived after the proposal is empty in the form', async () => {
  const proposal = await proposedWith()
  const archived = await accountId(taxpayer, '5000')
  await db.updateTable('books_accounts').set({ archived_at: new Date() }).where('id', '=', archived).execute()
  const html = await newEntry(taxpayer, { proposal })
  expect(chosen(html)).toEqual(['', await accountId(taxpayer, '1000')])
  expect(html).not.toContain(archived)
})

test('an address fills nothing in by itself, for other books or for somebody else', async () => {
  const today = await newEntry()
  const proposal = await proposedWith()
  const more = { date: '2020-01-01', description: 'Asuransi', account: 'x', debit: '1234.50', lines: '[]' }
  const paper = await proposedWith({ form: 'document', kind: 'passport' })
  for (const address of [more, { proposal: 'x' }, { proposal: `${randomUUID()}.0.0` }, { proposal: paper }])
    expect(await newEntry(taxpayer, address)).toBe(today)
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(second, 'IDR')
  expect(await newEntry(second, { proposal })).toBe(await newEntry(second))

  // Somebody else, who may enter the same books.
  await signInAs(await addUser(household))
  const theirs = await newEntry(taxpayer, { proposal })
  expect(theirs).toBe(await newEntry())
  expect(theirs).toContain('name="description"')
  expect(theirs).not.toContain(NOTICE)
  await signInAs(other)
  expect(await newEntry(taxpayer, { proposal })).toContain(DENIED)
})

test('closed books say into whose they went, and have no form and no link to book', async () => {
  await sale('2025-03-01')
  const bank = await accountId(taxpayer, '1100')
  await setPrivate(taxpayer, bank, true)
  await addPrivateCash(taxpayer, await addUser(household, { switched_off_at: new Date() }))
  const into = await closeIntoOther(taxpayer, household, keeper)
  const line = `These books closed on 2025-12-31 and were carried into the books of <a`
  const cash = await accountId(taxpayer, '1000')
  const pages = {
    books: await books(),
    accounts: await accounts(),
    cash: await account(cash),
    bank: await account(bank),
    newEntry: await newEntry(),
    sheet: await report('balance-sheet', YEAR),
    result: await report('profit-loss', YEAR),
    flow: await report('cash-flow', YEAR),
  }
  for (const page of Object.values(pages)) {
    expect(page).toContain(line)
    expect(page).toMatch(new RegExp(`href="/books/${into}"[^>]*>Warung Contoh</a>`))
  }
  expect(pages.books).not.toContain('/entries/new')
  expect(pages.books).toContain(`href="/books/${taxpayer}/accounts"`)
  expect(pages.newEntry).not.toContain('name="description"')
  expect(pages.accounts).not.toContain('Add account')
  expect(pages.accounts).not.toContain('Accounts without an active owner')
  for (const page of [pages.cash, pages.bank]) {
    for (const gone of ['name="code"', '>Remove<', '>Use again<']) expect(page).not.toContain(gone)
    // Who may use the account is still decided.
    expect(page).toContain('name="toUsername"')
  }
  // The form that opens a private account is left, and only there.
  expect(pages.cash).not.toContain('aria-label="Private"')
  expect(pages.bank).toContain('aria-label="Private"')

  // The books they went into are open and say nothing of it.
  const open = await books(into)
  expect(open).toContain('/entries/new')
  expect(open).not.toContain('These books closed')
})

test('the other name is plain text for whoever may not open those books', async () => {
  await sale('2025-03-01')
  const cash = await accountId(taxpayer, '1000')
  await give(other, ['books.account.view'], cash)
  const into = await closeIntoOther(taxpayer, household, keeper)
  await signInAs(other)
  for (const page of [await books(), await account(cash)]) {
    expect(page).toContain('were carried into the books of Warung Contoh.')
    expect(page).not.toContain(into)
  }
  expect(await books(into)).toContain(DENIED)
})

test('who may create accounts and see none finds no way to the accounts of closed books', async () => {
  await give(other, ['books.account.create'])
  await signInAs(other)
  expect(await books()).toContain(`href="/books/${taxpayer}/accounts"`)
  expect(await accounts()).toContain('Add account')
  await signInAs(keeper)
  await closeIntoOther(taxpayer, household, keeper)
  await signInAs(other)
  expect(await books()).not.toContain(`href="/books/${taxpayer}/accounts"`)
  expect(await accounts()).toContain(DENIED)
})

test('the page of an account in another currency lists its foreign amounts and every purchase still held', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  await enterForeign(taxpayer, '2026-02-10', [buy('1010', '100', '16000.5'), ['1000', -1600050]])
  await enterForeign(taxpayer, '2026-03-01', [out('1010', '150', '2200025'), ['5000', 2200025]])
  const textOf = (html: string) =>
    html
      .split(/<[^>]*>/)
      .join(' ')
      .replace(/\s+/g, ' ')
  const html = await account(usd)
  expect(html).toContain('Assets · Cash or bank · USD')
  const text = textOf(html)
  // 50 at 16,000.5 are 800,025.
  expect(text).toContain('Still held, each purchase at its own rate Bought on USD Rate Value')
  expect(text).toContain(
    '2026-02-10 $50.00 2026-02-10 Rate 16000.5 16000.5 IDR 800,025.00 Total Total $50.00 IDR 800,025.00'
  )
  expect(text.indexOf('Still held')).toBeLessThan(text.indexOf('-$150.00'))
  expect(text).toContain('-$150.00')
  const january = textOf(await account(usd, { to: '2026-01-31' }))
  expect(january).toContain(
    '2026-01-05 $100.00 2026-01-05 Rate 14000 14000 IDR 1,400,000.00 Total Total $100.00 IDR 1,400,000.00'
  )
  const cash = await account(await accountId(taxpayer, '1000'))
  for (const words of ['Still held', '· USD']) expect(cash).not.toContain(words)
  // An amount in dollars; a script of React holds a `$` of its own.
  expect(cash).not.toMatch(/\$\d/)
})
