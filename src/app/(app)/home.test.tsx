import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addGrant, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { cancelEntry } from '@/modules/books/entries'
import { openBooks } from '@/modules/books/ledger'
import {
  accountId,
  addForeignCash,
  addPrivateCash,
  buy,
  carry,
  closeIntoOther,
  enter,
  enterForeign,
  openBooksOfKeeper,
  openSecond,
} from '@/modules/books/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import HomePage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

let household: string
let elsewhere: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  // Already 15 March in Jakarta, and still 14 March in UTC.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-14T18:00:00Z') })
  ;({ household, elsewhere, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.useRealTimers()
})

async function home(address: Record<string, string | string[]> = {}) {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {await HomePage({ searchParams: Promise.resolve(address) })}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
}

const give = (to_user_id: string, actions: string[], of = taxpayer) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: of }, actions)
const move = (date: string, debit: string, credit: string, amount: number) =>
  enter(taxpayer, date, [
    [debit, amount],
    [credit, -amount],
  ])
/** The text of a block, by its heading; undefined when the page does not have it. */
const block = (html: string, title: string) =>
  html
    .match(new RegExp(`<section aria-label="${title}".*?</section>`, 's'))?.[0]
    .split(/<[^>]*>/)
    .join(' ')
    .replace(/\s+/g, ' ')
const select = (html: string, name: string) => html.match(new RegExp(`<select[^>]*name="${name}".*?</select>`))?.[0]
const optionsOf = (html: string, name: string) =>
  [...(select(html, name) ?? '').matchAll(/<option[^>]*>([^<]*)</g)].map(([, text]) => text)
const chosen = (html: string, name: string) => select(html, name)?.match(/<option[^>]*selected=""[^>]*>([^<]*)</)?.[1]
const BLOCKS = [
  'Income by month',
  'Expenses by month',
  'Cash and bank balances',
  'Expenses by account',
  'Quick links',
  'Latest entries',
]
const blocksOf = (html: string) => BLOCKS.filter((title) => block(html, title) !== undefined)

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  await expect(home()).rejects.toThrow('redirect to /sign-in')
})

test('without books there is the name of the app and a sentence', async () => {
  await signInAs(other)
  const html = await home()
  expect(html).toContain('>Treasury</h1>')
  expect(html).toContain('There are no books you can open yet.')
  expect(html).not.toContain('<form')
})

test('the boxes, the charts, the balances and the ring show the year up to today beside last year', async () => {
  await move('2025-01-10', '1000', '4000', 100)
  await move('2025-02-01', '5000', '1000', 40)
  await move('2025-06-01', '1000', '4000', 500)
  await move('2026-01-05', '1000', '4000', 150)
  await move('2026-02-11', '5000', '1000', 30)
  await move('2026-03-15', '5100', '1100', 10)
  await move('2026-03-16', '1000', '4000', 999)
  const html = await home()
  expect(html).toContain('>Home</h1>')
  expect(html).toContain('Jan 1, 2026 to Mar 15, 2026, compared with Jan 1, 2025 to Mar 15, 2025.')
  const boxes = html
    .match(/<dl.*?<\/dl>/)![0]
    .split(/<[^>]*>/)
    .join(' ')
    .replace(/\s+/g, ' ')
  // Cash: 100 - 40 = 60 a year ago, then + 500 + 150 - 30 - 10 = 670, which is 610 / 60 = 1016.7% more.
  expect(boxes).toBe(
    ' Cash and bank IDR 670.00 Last year IDR 60.00 · +1,016.7% better' +
      ' Income IDR 150.00 Last year IDR 100.00 · +50.0% better' +
      ' Expenses IDR 40.00 Last year IDR 40.00 · 0.0%' +
      ' Result IDR 110.00 Last year IDR 60.00 · +83.3% better '
  )
  expect(blocksOf(html)).toEqual(BLOCKS)
  const income = block(html, 'Income by month')!
  expect(income).toContain('Month 2026 2025 Jan IDR 150.00 IDR 100.00 Feb IDR 0.00 IDR 0.00 Mar IDR 0.00 IDR 0.00')
  // A month ahead has last year's figure alone, and the 500 of June is the largest amount of both charts.
  expect(income).toContain('Apr IDR 0.00 May IDR 0.00 Jun IDR 500.00 Jul IDR 0.00')
  expect(html.match(/height:100%/g)).toHaveLength(1)
  expect(html).toContain('height:30%')
  expect(html).toContain('height:8%')
  expect(block(html, 'Cash and bank balances')).toContain(
    'Account Now Last year 1000 Cash IDR 680.00 IDR 60.00 1100 Bank -IDR 10.00 IDR 0.00 Total IDR 670.00 IDR 60.00'
  )
  expect(html).toContain(`href="/books/${taxpayer}/accounts/${await accountId(taxpayer, '1000')}"`)
  expect(block(html, 'Expenses by account')).toContain(
    'IDR 40.00 Total Expenses 75% (last year 100%) Taxes 25% (last year 0%)'
  )
})

test('a rise of the expenses is worse', async () => {
  await move('2025-01-10', '5000', '1000', 40)
  await move('2026-01-10', '5000', '1000', 50)
  // 10 more than 40 is a quarter.
  expect((await home()).split(/<[^>]*>/).join('')).toContain('IDR 50.00Last year IDR 40.00 · +25.0% worse')
})

test('an empty year has figures of zero, no bar and no ring', async () => {
  const html = await home()
  expect(html.match(/<dd[^>]*>IDR 0\.00</g)).toHaveLength(4)
  expect(html).not.toMatch(/height:\d+(\.\d+)?%/)
  expect(block(html, 'Expenses by account')).toContain('There are no expenses in this period yet.')
  expect(block(html, 'Latest entries')).toContain('No entries yet.')
  await db.deleteFrom('books_accounts').where('is_cash', '=', true).execute()
  expect(block(await home(), 'Cash and bank balances')).toContain('There is no cash or bank account yet.')
})

test('the own record comes first, else the first by name, and only an id that is among them changes it', async () => {
  // With one taxpayer there is nothing to pick but the year.
  expect(select(await home(), 'taxpayer')).toBeUndefined()
  const first = await addTaxpayerOf(keeper, household, 'Aneka Contoh')
  await openBooks(first, 'IDR')
  const foreign = await addTaxpayerOf(other, elsewhere, 'Warung Wati')
  expect(optionsOf(await home(), 'taxpayer')).toEqual(['Aneka Contoh', 'Toko Contoh'])
  expect(chosen(await home(), 'taxpayer')).toBe('Aneka Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', 'in', [taxpayer, foreign]).execute()
  for (const wrong of [undefined, 'x', randomUUID(), foreign]) {
    const html = await home(wrong ? { taxpayer: wrong } : {})
    expect(chosen(html, 'taxpayer')).toBe('Toko Contoh')
    expect(html).not.toContain('Warung Wati')
  }
  expect(chosen(await home({ taxpayer: [first, first] }), 'taxpayer')).toBe('Toko Contoh')
  expect(chosen(await home({ taxpayer: first }), 'taxpayer')).toBe('Aneka Contoh')

  // Somebody else's own record is not theirs.
  await give(owner, ['books.report.view'])
  await give(owner, ['books.report.view'], first)
  await signInAs(owner)
  expect(chosen(await home(), 'taxpayer')).toBe('Aneka Contoh')
})

test('the years run from the first entry to this one, and any other address gives this year', async () => {
  expect(optionsOf(await home(), 'year')).toEqual(['2026'])
  await move('2027-01-01', '1000', '4000', 1)
  expect(optionsOf(await home(), 'year')).toEqual(['2026'])
  await move('2024-05-01', '1000', '4000', 8)
  expect(optionsOf(await home(), 'year')).toEqual(['2026', '2025', '2024'])
  for (const year of ['2023', '2027', '24', 'x', '2024.0']) expect(chosen(await home({ year }), 'year')).toBe('2026')
  const html = await home({ year: '2024' })
  expect(chosen(html, 'year')).toBe('2024')
  expect(html).toContain('Jan 1, 2024 to Dec 31, 2024, compared with Jan 1, 2023 to Dec 31, 2023.')
  expect(block(html, 'Income by month')).toContain('May IDR 8.00')
})

test('an entry of the year 1 does not stop the page, which begins at the year 2', async () => {
  await move('0001-05-01', '1000', '4000', 8)
  const years = optionsOf(await home(), 'year')
  expect([years.length, years.at(-1)]).toEqual([2025, '0002'])
  const html = await home({ year: '0002' })
  expect(html).toContain('IDR 8.00')
})

test('books that are not open show the picker of the taxpayer alone', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const html = await home({ taxpayer: closed })
  expect(html).toContain('>Home</h1>')
  expect(html).toContain('The books are not open yet.')
  expect(chosen(html, 'taxpayer')).toBe('Warung Contoh')
  expect(select(html, 'year')).toBeUndefined()
  expect(blocksOf(html)).toEqual([])

  await give(other, ['access.taxpayer.view'], closed)
  await signInAs(other)
  const alone = await home()
  expect(alone).toContain('The books are not open yet.')
  expect(alone).not.toContain('<form')
})

test('a user with the journal and without the reports sees the links and the entries, and no figure', async () => {
  await move('2026-01-05', '1000', '4000', 150)
  await give(other, ['books.entry.view', 'books.account.view', 'books.entry.create'])
  await signInAs(other)
  const html = await home()
  expect(blocksOf(html)).toEqual(['Quick links', 'Latest entries'])
  expect(html).not.toContain('<form')
  expect(html).not.toContain('<dl')
  expect(html).not.toContain('compared with')
  expect(block(html, 'Latest entries')).toContain('IDR 150.00')
})

test('without the reports the latest entries say how many are left out', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('2025-02-20', '1900', '4000', 4)
  await move('2026-02-20', '1900', '4000', 9)
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  const latest = block(await home(), 'Latest entries')
  expect(latest).toContain('2 entries are not shown')
  expect(latest).not.toContain('IDR')
  expect(latest).not.toContain('No entries yet.')
  expect(latest).toContain('See all entries')
  // With the reports the note stands above the charts, and in the block while it has no entry to show.
  await signInAs(keeper)
  const html = await home()
  expect(html.split('2 entries are not shown')).toHaveLength(3)
  expect(block(html, 'Latest entries')).toContain('2 entries are not shown')
  expect(html).not.toContain('No entries yet.')
  await move('2026-01-05', '1000', '4000', 150)
  const shown = await home()
  expect(shown.split('2 entries are not shown')).toHaveLength(2)
  expect(block(shown, 'Latest entries')).not.toContain('not shown')
})

test('hidden entries of days to come are counted in the block, which the note above the charts leaves out', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('2026-04-01', '1900', '4000', 9)
  await signInAs(keeper)
  const html = await home()
  expect(html.split('1 entry is not shown')).toHaveLength(2)
  expect(block(html, 'Latest entries')).toContain('1 entry is not shown')
  expect(html).not.toContain('No entries yet.')
})

test('a user who may open the books and see nothing in them is told so', async () => {
  await give(other, ['access.taxpayer.view'])
  await signInAs(other)
  const html = await home()
  expect(html).toContain('Nothing of these books can be shown to you here.')
  expect(blocksOf(html)).toEqual([])
})

test('each member of the household sees the figures without a private account, and the links of their role', async () => {
  await addPrivateCash(taxpayer, keeper)
  await move('2026-01-05', '1000', '4000', 150)
  await move('2026-02-20', '1900', '4000', 9)
  // The documents of a person are added by the keeper alone.
  const changing = / Quick links Add a journal entry Add an asset $/
  for (const [role, links] of [
    ['reader', undefined],
    ['manager', changing],
    ['admin', changing],
  ] as const) {
    await signInAs(await addUser(household, { role }))
    const html = await home()
    expect(blocksOf(html)).toEqual(BLOCKS.filter((title) => links || title !== 'Quick links'))
    // Income, result and cash are the 150 alone.
    expect(html.match(/<dd[^>]*>IDR 150\.00</g)).toHaveLength(3)
    expect(html).toContain('1 entry is not shown')
    expect(html).not.toContain('IDR 9.00')
    expect(html).not.toContain('Kas Siti')
    if (links) expect(block(html, 'Quick links')).toMatch(links)
  }
  // The keeper owns the account and sees both.
  await signInAs(keeper)
  expect((await home()).match(/<dd[^>]*>IDR 159\.00</g)).toHaveLength(3)
})

test('each quick link needs its rights, and the first is the dark one', async () => {
  const entry = `href="/books/${taxpayer}/entries/new"`
  const document = `href="/documents/new?taxpayer=${taxpayer}"`
  const all = await home()
  expect(all.split(entry)).toHaveLength(3)
  expect(all).toContain(document)
  const links = [...all.matchAll(/<a class="([^"]*)"[^>]*href="[^"]*\/new[^"]*"/g)].map(([, looks]) => looks)
  expect(links.map((looks) => looks.includes('bg-(--btn-border)'))).toEqual([true, false, false])

  await signInAs(other)
  const quick = async () => block(await home(), 'Quick links')
  await give(other, ['access.taxpayer.view', 'assets.asset.view'])
  expect(await quick()).toBeUndefined()
  await give(other, ['assets.asset.create'])
  expect(await quick()).toBeUndefined()
  await give(other, ['documents.personal.create', 'documents.personal.view', 'documents.personal.edit'])
  expect(await quick()).toMatch(/Quick links Add a document $/)
  await give(other, ['books.entry.create'])
  expect(await quick()).toMatch(/Add a journal entry Add an asset Add a document $/)
  await signInAs(owner)
  await give(owner, ['books.entry.create'])
  expect(await quick()).toMatch(/Quick links Add a journal entry $/)
})

test('the five newest entries stand there whatever the year, with a mark on a cancelled one', async () => {
  for (const day of [1, 2, 3, 4, 5]) await move(`2026-01-0${day}`, '1000', '4000', day)
  await cancelEntry(taxpayer, await move('2026-01-06', '1000', '4000', 6), 1)
  await move('2024-01-01', '1000', '4000', 70)
  for (const year of ['2026', '2024']) {
    const html = await home({ year })
    const latest = block(html, 'Latest entries')!
    expect(latest).toContain('No. Date Description Total 6 2026-01-06 Contoh Cancelled IDR 6.00 5 2026-01-05')
    expect(latest).toMatch(/2 2026-01-02 Contoh IDR 2\.00 See all entries $/)
    expect(html).toContain(`href="/books/${taxpayer}">See all entries</a>`)
  }
})

test('both notes say how many entries the figures leave out', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('2025-02-20', '1900', '4000', 4)
  await move('2026-02-20', '1900', '4000', 9)
  await move('2026-02-21', '1900', '4000', 9)
  await signInAs(keeper)
  const html = await home()
  const [before, now] = ['1 entry of last year', '3 entries are not shown'].map((text) => html.indexOf(text))
  expect(before).toBeGreaterThan(html.indexOf('</dl>'))
  expect(now).toBeGreaterThan(before)
  expect(html).not.toContain('IDR 9.00')
  expect(html).not.toContain('Kas Siti')
})

test('for somebody whose own books are closed the page starts with the ones they went into', async () => {
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  await openSecond(keeper, household, 'Aneka Contoh')
  await move('2025-01-10', '1000', '3000', 100)
  const into = await closeIntoOther(taxpayer, household, keeper)
  const html = await home()
  expect(chosen(html, 'taxpayer')).toBe('Warung Contoh')
  expect(html).not.toContain('These books closed')
  expect(block(html, 'Quick links')).toContain('Add a journal entry Add an asset')
  // The money stands there once: 100 now, and last year's was in the old books.
  expect(block(html, 'Cash and bank balances')).toContain('1000 Cash IDR 100.00 IDR 0.00')

  const old = await home({ taxpayer })
  expect(chosen(old, 'taxpayer')).toBe('Toko Contoh')
  expect(old).toContain('These books closed on 2025-12-31 and were carried into the books of <a')
  expect(old).toMatch(new RegExp(`href="/books/${into}"[^>]*>Warung Contoh</a>`))
  expect(old).not.toContain('Add a journal entry')
  expect(old).not.toContain('Add an asset')
  expect(old).toContain('Add a document')
  expect(block(old, 'Cash and bank balances')).toContain('1000 Cash IDR 0.00 IDR 100.00')
})

test('it goes on through books that closed too, and stops at the last ones the user may open', async () => {
  vi.setSystemTime(new Date('2027-03-14T18:00:00Z'))
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  const into = await closeIntoOther(taxpayer, household, keeper)
  const last = await openSecond(keeper, household, 'Kios Contoh')
  expect(await carry(into, last, keeper, { day: '2026-12-31' })).toEqual({ ok: true })
  expect(chosen(await home(), 'taxpayer')).toBe('Kios Contoh')

  // The books belong to other people now, and the person keeps only their own.
  const away = await addUser(elsewhere)
  await db.updateTable('taxpayers').set({ keeper_user_id: away }).where('id', '=', taxpayer).execute()
  await signInAs(away)
  const html = await home()
  expect(html).toContain('These books closed on 2025-12-31 and were carried into the books of Warung Contoh.')
  expect(html).not.toContain(into)
})

test('the foreign amount stands under the name of its account', async () => {
  await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  expect(block(await home(), 'Cash and bank balances')).toContain('1010 Kas USD $100.00 IDR 1,400,000.00')
  expect(await home()).toMatch(/<div class="text-xs[^"]*">\$100\.00<\/div>/)
})
