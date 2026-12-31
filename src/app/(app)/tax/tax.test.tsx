import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addGrant, addHousehold, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import {
  accountId,
  addForeignCash,
  addPrivateCash,
  buy,
  enter,
  enterForeign,
  moved,
  openBooksOfKeeper,
  out,
} from '@/modules/books/test-support'
import { today } from '@/modules/books/today'
import { addAccountOf, archive, choose } from '@/modules/tax/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import readExcelFile from 'read-excel-file/node'
import { beforeEach, expect, test, vi } from 'vitest'
import writeExcelFile from 'write-excel-file/node'
import TaxpayerTaxPage from './[taxpayer]/page'
import TaxPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// The real button holds the file where a text of the page does not show it.
vi.mock('@/modules/tax/components/download-button', () => ({
  DownloadButton: ({ name, file }: { name: string; file: string }) => <a download={name} href={file} />,
}))
vi.mock('write-excel-file/node', async (original) => {
  const real = await original<typeof import('write-excel-file/node')>()
  return { ...real, default: vi.fn(real.default) }
})

const DENIED = 'You do not have access.'
const YEAR = today('Asia/Jakarta').slice(0, 4)

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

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
/** The text between the tags. */
const textOf = (html: string) => [...html.matchAll(/>([^<]+)/g)].map(([, text]) => text).join('')
const list = () => render(TaxPage())
const page = (of = taxpayer, address: Record<string, string | string[]> = {}) =>
  render(TaxpayerTaxPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const give = (to_user_id: string, ...actions: string[]) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)

/** The spreadsheet on a page: its name, and all that is in it as one text. */
async function fileOn(html: string) {
  const [, name, file] = /<a download="([^"]*)" href="([^"]*)"/.exec(html)!
  return { name, content: JSON.stringify(await readExcelFile(Buffer.from(file, 'base64'))) }
}
/** The accounts of the form in their order, each with its texts and the line chosen, and `null` for one shown as text. */
const accountsOn = (html: string) =>
  [...html.slice(html.indexOf('aria-label="Accounts and tax lines"')).matchAll(/<li.*?<\/li>/g)].map(([item]) => {
    const text = textOf(/<p[^>]*>.*?<\/p>/.exec(item)![0])
    const chosen = /<option[^>]*selected=""[^>]*>([^<]*)/.exec(item)
    return [text, chosen && chosen[1]]
  })

test('the list has each person whose reports and assets the user may both see', async () => {
  const business = await addTaxpayerOf(keeper, household, 'Usaha Contoh')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', business).execute()
  const html = await list()
  expect(html).toContain(`href="/tax/${taxpayer}">Toko Contoh</a> · Rumah Contoh`)
  expect(html).not.toContain('Usaha Contoh')

  await signInAs(other)
  const none = 'There is no taxpayer whose reports you may see.'
  expect(await list()).toContain(none)
  await give(other, 'books.report.view')
  expect(await list()).toContain(none)
  await db.deleteFrom('access_grant_actions').execute()
  // The second one opens the books and shows no report.
  await give(other, 'assets.asset.view', 'books.entry.view')
  expect(await list()).toContain(none)
  await give(other, 'books.report.view')
  expect(await list()).toContain(`href="/tax/${taxpayer}"`)
})

test('without both rights, and for an id that is none, the page is denied and holds no name', async () => {
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain(DENIED)
  await signInAs(other)
  for (const action of [undefined, 'assets.asset.view']) {
    if (action) await give(other, action)
    const html = await page()
    expect(html).toContain(DENIED)
    expect(html).not.toContain('Contoh')
  }
  await db.deleteFrom('access_grant_actions').execute()
  await give(other, 'books.report.view')
  expect(await page()).toContain(DENIED)
  expect(vi.mocked(writeExcelFile)).not.toHaveBeenCalled()
})

test('a business, a country without lines and books that are not open say why there is nothing', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await page(closed)).toContain('The books are not open yet.')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', closed).execute()
  expect(await page(closed)).toContain('Tax reports for a business are not available yet.')
  const abroad = await addHousehold()
  await db.updateTable('households').set({ country: 'AU' }).where('id', '=', abroad).execute()
  expect(await page(await addTaxpayerOf(keeper, abroad))).toContain(
    'Tax reports for this country are not available yet.'
  )
})

test('the year of an address is taken from 1900 to the current one, and else the current one', async () => {
  for (const [asked, year] of [
    ['1900', '1900'],
    ['2020', '2020'],
    [YEAR, YEAR],
    [undefined, YEAR],
    ['1899', YEAR],
    [String(Number(YEAR) + 1), YEAR],
    ['x', YEAR],
    [['2020', '2021'], YEAR],
  ] as const) {
    const html = await page(taxpayer, asked === undefined ? {} : { year: asked as string })
    expect(html).toMatch(new RegExp(`<input[^>]* name="year"[^>]* value="${year}"`))
    expect((await fileOn(html)).name).toBe(`${year} Toko Contoh.xlsx`)
  }
})

test('the accounts come by code, the ones without a line first with their amount, and an idle archived one not', async () => {
  await addAccountOf(taxpayer, '4200', 'income', 'Sewa')
  await addAccountOf(taxpayer, '4300', 'income', 'Lama')
  await addAccountOf(taxpayer, '1300', 'asset', 'Titipan')
  await addAccountOf(taxpayer, '1400', 'asset', 'Habis')
  await addAccountOf(taxpayer, '2100', 'liability', 'Cicilan')
  // The line of 5000 does not fit, so the account has none.
  await choose(taxpayer, keeper, { '4000': 'turnover', '5000': 'lineOfAnotherCountry', '5100': 'taxCredit' })
  await enter(taxpayer, '2025-03-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
  await enter(taxpayer, '2025-03-02', [['1000', 5], ['4000', -5]]) // prettier-ignore
  // In 2025 the archived 1300 and 2100 still have a balance, 1400 has none, and 4300 did not move.
  await enter(taxpayer, '2024-03-02', [['1300', 5], ['4300', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-03-03', [['1400', 6], ['2100', -6]]) // prettier-ignore
  await enter(taxpayer, '2024-03-04', [['1000', 6], ['1400', -6]]) // prettier-ignore
  for (const code of ['1300', '1400', '2100', '4200', '4300', '5100']) await archive(taxpayer, code)

  const html = await page(taxpayer, { year: '2025' })
  // 4100, 4200 and 5000
  expect(html).toContain('3 accounts have no tax line yet.')
  expect(html).toContain('These figures come from the books.')
  expect(accountsOn(html)).toEqual([
    ['4100 Other income · Income', 'Not assigned'],
    ['4200 Sewa · Income · IDR 70.00', 'Not assigned'],
    ['5000 Expenses · Expenses', 'Not assigned'],
    ['1000 Cash · Assets', 'In the tax file'],
    ['1100 Bank · Assets', 'In the tax file'],
    ['1200 Receivables · Assets', 'In the tax file'],
    ['1300 Titipan · Assets', 'In the tax file'],
    ['1500 Fixed assets · Assets', 'In the tax file'],
    ['1600 Investments · Assets', 'In the tax file'],
    ['2000 Payables · Liabilities', 'In the tax file'],
    ['2100 Cicilan · Liabilities', 'In the tax file'],
    ['2500 Loans · Liabilities', 'In the tax file'],
    ['4000 Income · Income', 'Business turnover'],
    ['5100 Taxes · Expenses', 'Tax already withheld or paid'],
  ])
  const choices = (label: string) => {
    const select = new RegExp(`<select[^>]*aria-label="${label}"[^>]*>(.*?)</select>`).exec(html)![1]
    return [...select.matchAll(/<option[^>]*>([^<]*)/g)].map(([, text]) => text)
  }
  expect(choices('1000 Cash')).toEqual(['In the tax file', 'Not for tax'])
  expect(choices('1200 Receivables')).toEqual(['In the tax file', 'Tax already withheld or paid', 'Not for tax'])
  expect(html).not.toContain('Not in the tax file')
})

test('the accounts left out are on the page with total, name and day, and in no sheet of the file', async () => {
  await choose(taxpayer, owner, { '1100': 'notForTax', '4000': 'notForTax' })
  await db.updateTable('books_accounts').set({ tax_line_at: new Date('2026-03-01T18:00:00Z') }).where('tax_line', '=', 'notForTax').execute() // prettier-ignore
  await enter(taxpayer, '2025-03-01', [['1100', 1234], ['4000', -1234]]) // prettier-ignore
  await enter(taxpayer, '2025-03-02', [['1000', 5], ['4100', -5]]) // prettier-ignore
  const html = await page(taxpayer, { year: '2025' })
  expect(html).toContain('Not in the tax file')
  const text = textOf(html)
  for (const account of ['1100 Bank', '4000 Income'])
    expect(text).toContain(`${account} · IDR 1,234.00Set by Siti Contoh on 2026-03-02`)
  const { content } = await fileOn(html)
  for (const left of ['1100', 'Bank', '1234', '4000', 'Siti']) expect(content).not.toContain(left)
  expect(content).toContain('1000 Cash')
})

test('a user sees and changes only what they may, and is told what is hidden', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, 'books.entry.create', 'books.account.post')
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [['1900', 7654321], ['4000', -7654321]]) // prettier-ignore
  await signInAs(keeper)
  const seen = await page(taxpayer, { year: '2025' })
  const HIDDEN = '1 entry is not shown because of an account you may not see.'
  expect(seen).toContain(HIDDEN)
  const { content } = await fileOn(seen)
  expect(content).toContain(HIDDEN)
  for (const secret of ['Kas Siti', '1900 ', '7654321', '7,654,321']) {
    expect(seen).not.toContain(secret)
    expect(content).not.toContain(secret)
  }

  await signInAs(other)
  await give(other, 'books.report.view', 'assets.asset.view', 'books.account.view')
  const read = await page()
  // Shown as text, so there is nothing to choose and nothing to save.
  expect(read).toContain('Not assigned')
  expect(read).not.toContain('<select')
  expect(read).not.toContain('>Save<')
  await addGrant(
    {
      to_user_id: other,
      given_by: keeper,
      taxpayer_id: taxpayer,
      record_kind: 'books.account',
      record_id: await accountId(taxpayer, '4000'),
    },
    ['books.account.edit']
  )
  const edit = await page()
  expect(edit.match(/<select/g)).toHaveLength(1)
  expect(edit).toContain('aria-label="4000 Income"')
  expect(edit).toContain('>Save<')
})

test('when the file cannot be made the page says so and shows the rest', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(writeExcelFile).mockImplementationOnce(() => {
    throw new Error('no file')
  })
  const html = await page()
  expect(html).toContain('The file could not be made. Try again.')
  expect(html).not.toContain('<a download')
  expect(html).toContain('Accounts and tax lines')
  expect(log).toHaveBeenCalledOnce()
  log.mockRestore()
})

test('an archived account whose foreign money came from an entry the user may not open is on the page', async () => {
  await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  await addForeignCash(taxpayer, keeper)
  await give(owner, 'books.entry.create', 'books.entry.view', 'books.account.post', 'books.account.view')
  await signInAs(owner)
  await enterForeign(taxpayer, `${YEAR}-01-01`, [buy('1900', '100', '14000'), ['3000', -1400000]])
  await enterForeign(taxpayer, `${YEAR}-01-01`, [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  await archive(taxpayer, '1010')
  const html = await page()
  expect(accountsOn(html).map(([text]) => text)).toContainEqual(expect.stringContaining('1010 Kas USD'))
  expect((await fileOn(html)).content).toContain('1010 Kas USD')

  // Marked as not for tax it leaves the file, and stays on the page because of its line.
  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const marked = await page()
  expect(accountsOn(marked).map(([text]) => text)).toContainEqual(expect.stringContaining('1010 Kas USD'))
  expect((await fileOn(marked)).content).not.toContain('1010 Kas USD')
  expect(textOf(marked)).not.toContain('Kas Siti')
})
