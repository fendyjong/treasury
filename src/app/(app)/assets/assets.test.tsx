import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addGrant, addHousehold, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
import { saveAsset } from '@/modules/assets/assets'
import { makeAsset, pass, tamper } from '@/modules/assets/test-support'
import { putFileRow, setUpAssistant } from '@/modules/assistant/test-support'
import { openBooks } from '@/modules/books/ledger'
import { addPrivateCash, enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes, randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AssetPage from '../books/[taxpayer]/assets/[asset]/page'
import AssetListPage from '../books/[taxpayer]/assets/page'
import EntryPage from '../books/[taxpayer]/entries/[entry]/page'
import NewEntryPage from '../books/[taxpayer]/entries/new/page'
import TaxpayerBooksPage from '../books/[taxpayer]/page'
import AssetsPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

const DENIED = 'You do not have access.'
const NO_AMOUNTS = 'You do not have access to the amounts.'
const HIDDEN = '1 entry is not shown'

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper, { quantity: '1.5', unit: 'ha', country: 'ID' })
})
afterEach(() => {
  vi.unstubAllEnvs()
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
const assets = () => render(AssetsPage())
const list = (address = {}, of = taxpayer) =>
  render(AssetListPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const page = (id = asset, of = taxpayer) => render(AssetPage({ params: Promise.resolve({ taxpayer: of, asset: id }) }))
const entryPage = (entry: string) => render(EntryPage({ params: Promise.resolve({ taxpayer, entry }) }))
const books = () =>
  render(TaxpayerBooksPage({ params: Promise.resolve({ taxpayer }), searchParams: Promise.resolve({}) }))

const give = (...actions: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, actions)
const bought = (date = '2022-05-01', amount = 100) =>
  enterWith(taxpayer, date, [
    ['1500', amount, asset],
    ['1000', -amount],
  ])
const paid = () =>
  enterWith(taxpayer, '2023-05-01', [['5100', 7, asset], ['1000', -7]], { description: 'Pajak Contoh' }) // prettier-ignore
/** The page below its boxes, so that they cannot stand in for the table. */
const belowBoxes = (html: string) => html.slice(html.indexOf('</dl>'))
const count = (html: string, text: string) => html.split(text).length - 1
/** The text of each box above the list. The page has no other `<dl>`. */
const boxesOf = (html: string) =>
  (html.match(/<dl.*?<\/dl>/)?.[0].match(/<dt.*?(?=<dt|<\/dl>)/g) ?? []).map((box) =>
    [...box.matchAll(/>([^<]+)</g)]
      .map(([, text]) => text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  )

test('the first page links to the list of each taxpayer whose assets the user may view', async () => {
  expect(await assets()).toContain(`href="/books/${taxpayer}/assets">Toko Contoh</a> · Rumah Contoh`)
  expect(await books()).toContain(`href="/books/${taxpayer}/assets"`)
  await signInAs(other)
  expect(await assets()).toContain('There are no books to show yet.')
  await give('books.entry.view')
  expect(await books()).not.toContain('/assets"')
})

test('the list of a year has the asset with what describes it, its amounts and the total', async () => {
  await bought()
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', quantity: '1.5', unit: 'ha', country: 'ID', assessed: { 2022: '90' } }) // prettier-ignore
  const html = await list({ year: '2022' })
  for (const text of [
    'Tanah Contoh</a>',
    '1.5 ha',
    'Indonesia',
    'IDR 100.00',
    'IDR 90.00',
    'IDR 105.00',
    'Not given to an asset: 1600 Investments',
    'Each asset is described as it is today, and one that went into other books as it was then.',
  ])
    // prettier-ignore
    expect(belowBoxes(html)).toContain(text)
  expect(html).not.toContain('Other assets')
  expect(await list({ year: '2023' })).not.toContain('IDR 90.00')

  await bought('2024-05-01', -100)
  const sold = await list({ year: '2024' })
  expect(sold).toContain('Sold in 2024')
  expect(sold).toMatch(/Sold in 2024<\/span> IDR 0\.00/)
  const after = await list({ year: '2025' })
  expect(after).not.toContain('Sold in')
  expect(after).toMatch(/Other assets.*Tanah Contoh \(2020\)<\/a>/)
})

test('a taxpayer without an asset sees so, one without open books that they are not open', async () => {
  const empty = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await list({}, empty)).toContain('The books are not open yet.')
  expect(await page(asset, empty)).toContain('The books are not open yet.')
  await openBooks(empty, 'IDR')
  expect(await list({}, empty)).toContain('No assets yet.')
})

test('of the household, whoever only reads sees an asset without a form, and whoever manages has the forms', async () => {
  await bought()
  await signInAs(await addUser(household, { role: 'reader' }))
  expect(await assets()).toContain('Toko Contoh')
  expect(await list({ year: '2022' })).toContain('IDR 100.00')
  const seen = await page()
  expect(seen).toContain('Tanah Contoh')
  for (const absent of ['<form', '<button', 'type="file"']) expect(seen).not.toContain(absent)
  await signInAs(await addUser(household, { role: 'manager' }))
  const managed = await page()
  for (const text of ['<form', 'type="file"']) expect(managed).toContain(text)
})

test('an asset under another taxpayer, one the user may not view, and an id that is none are denied', async () => {
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(second, 'IDR')
  expect(await page()).not.toContain(DENIED)
  expect(await page(asset, second)).toContain(DENIED)
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain(DENIED)
  await signInAs(other)
  expect(await page()).toContain(DENIED)
  expect(await list()).toContain(DENIED)
})

test('the page of an asset has its cost, its payments, its history and a form', async () => {
  await bought()
  const payment = await paid()
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', country: 'ID', assessed: { 2022: '90' } })
  const html = await page()
  for (const text of [
    'IDR 100.00',
    'IDR 7.00',
    `/entries/${payment}">Pajak Contoh</a>`,
    'This history is intact.',
    'Version 2, Budi Contoh, ',
    '1.5 → –',
    '– → IDR 90.00',
    'Add a photo or a file',
  ])
    // prettier-ignore
    expect(html).toContain(text)
  expect(html).toMatch(/<form[^>]*aria-label="Assets"/)
  await bought('2024-05-01', -100)
  expect(await page()).toContain('Sold in 2024')
})

test('the files of an asset and of its payments link to a question about them once one can be asked', async () => {
  await bought()
  const files = [await putFileRow('assets.asset', asset, keeper), await putFileRow('books.entry', await paid(), keeper)]
  expect(await page()).not.toContain('/assistant')
  await setUpAssistant(household, keeper)
  const html = await page()
  for (const file of files) expect(html).toContain(`href="/assistant?file=${file}"`)
})

test('what a user sees goes by their rights to reports and to entries', async () => {
  await bought()
  await paid()
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore

  await signInAs(other)
  await give('assets.asset.view', 'books.account.view')
  let html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 0])
  expect(html).not.toContain('<form')
  expect(html).not.toContain('<button')
  expect(html).not.toContain('IDR')
  let table = await list({ year: '2024' })
  expect(table).toMatch(/Other assets.*Tanah Contoh \(2020\)/)
  expect([count(table, NO_AMOUNTS), count(table, HIDDEN)]).toEqual([1, 0])
  expect(table).not.toContain('IDR')

  await give('books.report.view')
  html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 1])
  expect(html.indexOf(HIDDEN)).toBeLessThan(html.indexOf(NO_AMOUNTS))
  expect(html).toContain('IDR 100.00')
  expect(html).not.toContain('Pajak Contoh')
  table = await list({ year: '2024' })
  expect(count(table, HIDDEN)).toBe(1)
  // The sale is on somebody's private account: it is counted, and not told.
  expect(table).not.toContain('Sold in')

  await give('books.entry.view')
  html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([0, 1])
  expect(html).toContain('Pajak Contoh')
})

test('with entries and without reports the payments stand there and the cost does not', async () => {
  await bought()
  await paid()
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore
  await give('assets.asset.view', 'books.account.view', 'books.entry.view')
  await signInAs(other)
  const html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 1])
  expect(html).toContain('IDR 7.00')
  expect(html).not.toContain('IDR 100.00')
})

test('the map link is a plain link with the stored place, for whoever may view; without a place there is none', async () => {
  expect(await page()).not.toContain('google')
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', place: '-6.1 , 106.8' })
  const link =
    '<a href="https://www.google.com/maps/search/?api=1&amp;query=-6.1,106.8" target="_blank" rel="noopener noreferrer"'
  expect(count(await page(), link)).toBe(1)
  await give('assets.asset.view')
  await signInAs(other)
  expect(count(await page(), link)).toBe(1)
})

test.each([
  ['gone', sql`delete from asset_versions where version = 2`],
  ['no JSON', sql`update asset_versions set data = 'x' where version = 2`],
  ['an empty object', sql`update asset_versions set data = '{}' where version = 2`],
])('when the current version is %s, page, history and list are shown', async (_, statement) => {
  await bought()
  await saveAsset(asset, 1, { name: 'Tanah Lain', year: '2020' })
  await tamper(statement)
  const html = await page()
  expect(html).toContain('This history was changed outside the app, from version 2 on.')
  expect(html).toContain('Version 1, Budi Contoh, ')
  expect(html).toContain('Tanah Contoh</h1>')
  expect(await list({ year: '2022' })).toContain('Tanah Contoh</a>')
})

test('an asset that cannot be read is named by its id everywhere, and offered only where a line names it', async () => {
  const entry = await bought()
  await tamper(sql`update asset_versions set data = 'x'`)
  const text = `The record of this asset cannot be read: ${asset}`
  const html = await page()
  expect(html).toContain(text)
  expect(html).not.toMatch(/<form[^>]*aria-label="Assets"/)
  expect(await list({ year: '2022' })).toContain(text)
  const its = await entryPage(entry)
  expect(its).toContain(`>${text}</a>`)
  expect(its).toMatch(new RegExp(`<option value="${asset}"[^>]*>${text}`))
  expect(await render(NewEntryPage({ params: Promise.resolve({ taxpayer }) }))).not.toContain(text)
})

test('the list has boxes with the number of assets and their cost, beside those of the year before', async () => {
  await bought()
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await bought('2023-05-01', 60)
  // Nothing was owned in 2021. What no asset was named for counts in the cost, not in the number.
  expect(boxesOf(await list({ year: '2022' }))).toEqual([
    'Assets 1 Last year 0',
    'At cost IDR 105.00 Last year IDR 0.00',
  ])
  // 165 after 105: 60 / 105.
  const html = await list({ year: '2023' })
  expect(boxesOf(html)).toEqual(['Assets 1 Last year 1 · 0.0%', 'At cost IDR 165.00 Last year IDR 105.00 · +57.1%'])
  expect(html.match(/<dl.*?<\/dl>/)![0]).not.toMatch(/emerald|rose/)
  expect(html.indexOf('</form>')).toBeLessThan(html.indexOf('<dl'))
  expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf('<table'))
  // The first year an address may ask for still has one before it.
  expect(boxesOf(await list({ year: '1900' }))).toEqual(['Assets 0 Last year 0', 'At cost IDR 0.00 Last year IDR 0.00'])
  // Sold in 2024: it is still a row of that year's list, with its cost, and gone a year later. 160 / 165 went.
  await bought('2024-05-01', -160)
  expect(boxesOf(await list({ year: '2024' }))).toEqual([
    'Assets 1 Last year 1 · 0.0%',
    'At cost IDR 165.00 Last year IDR 165.00 · 0.0%',
  ])
  expect(boxesOf(await list({ year: '2025' }))).toEqual([
    'Assets 0 Last year 1 · -100.0%',
    'At cost IDR 5.00 Last year IDR 165.00 · -97.0%',
  ])
})

test('what the year before hides is counted under the boxes, and without the amounts there is no box', async () => {
  await bought()
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore
  await signInAs(keeper)
  const BEFORE = '1 entry of last year'
  expect(await list({ year: '2024' })).not.toContain(BEFORE)
  const html = await list({ year: '2025' })
  expect(count(html, BEFORE)).toBe(1)
  expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf(BEFORE))
  expect(html.indexOf(BEFORE)).toBeLessThan(html.indexOf('<table'))

  await give('assets.asset.view', 'books.account.view')
  await signInAs(other)
  const theirs = await list({ year: '2025' })
  expect(theirs).toContain(NO_AMOUNTS)
  for (const sign of ['<dl', BEFORE]) expect(theirs).not.toContain(sign)
})

test('an asset that went into other books is shown there whole, and here as it was, without form and files', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(to, 'IDR')
  await bought()
  const payment = await paid()
  await pass(asset, taxpayer, to, '2024-01-01', keeper)
  const file = { id: randomUUID(), record_kind: 'assets.asset', record_id: asset, name: 'surat-contoh.pdf' }
  const content = { type: 'application/pdf', size: 1, sha256: randomBytes(32), uploaded_by: keeper }
  await db
    .insertInto('files')
    .values({ ...file, ...content })
    .execute()
  await bought('2024-01-01', -100)
  await enterWith(to, '2024-01-01', [['1500', 100, asset], ['1000', -100]]) // prettier-ignore
  await saveAsset(asset, 2, { name: 'Tanah Baru', year: '2020', place: '-6.1,106.8' })

  const TO = 'This asset went into the books of '
  const REST = ' on 2024-01-01. Shown here is its record as these books last had it.'
  const FILES = /type="file"|Add a photo or a file|No files yet|surat-contoh/
  const there = (of: string, name: string) => new RegExp(`<a [^>]*href="/books/${of}/assets/${asset}"[^>]*>${name}</a>`)

  const reader = async (...taxpayers: string[]) => {
    const user = await addUser(await addHousehold())
    for (const taxpayer_id of taxpayers)
      await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id }, ['assets.asset.view', 'assets.asset.edit', 'books.report.view', 'books.entry.view', 'books.account.view']) // prettier-ignore
    await signInAs(user)
  }

  await reader(taxpayer)
  const old = await page()
  expect(old).toContain(`${TO}Warung Contoh${REST}`)
  for (const text of [
    'Tanah Contoh</h1>',
    '1.5',
    'IDR 100.00',
    `/entries/${payment}">Pajak Contoh</a>`,
    'This history is intact.',
  ])
    // prettier-ignore
    expect(old).toContain(text)
  for (const absent of ['Tanah Baru', '<form', 'Sold in', 'Version 2', 'google', `/books/${to}`])
    expect(old).not.toContain(absent)
  expect(old).not.toMatch(FILES)
  expect(await page(asset, to)).toContain(DENIED)
  expect(await list({ year: '2023' })).toContain('Tanah Contoh</a>')
  const later = await list({ year: '2024' })
  for (const absent of ['Tanah', 'Sold in', 'No assets yet.']) expect(later).not.toContain(absent)

  await reader(to)
  const now = await page(asset, to)
  for (const text of ['Tanah Baru</h1>', 'IDR 100.00', 'Version 1, ', 'Version 3, ', '<form', 'google'])
    expect(now).toContain(text)
  for (const text of ['type="file"', 'surat-contoh.pdf']) expect(now).toContain(text)
  expect(now).toContain('Went from the books of Toko Contoh into those of ')
  expect(now).toMatch(there(to, 'Warung Contoh'))
  for (const absent of [TO, 'Pajak Contoh', `/books/${taxpayer}`]) expect(now).not.toContain(absent)
  expect(await page()).toContain(DENIED)

  await reader(taxpayer, to)
  const both = await page()
  expect(both).toMatch(there(to, 'Warung Contoh'))
  expect(both).not.toMatch(FILES)
  expect(await page(asset, to)).toMatch(there(taxpayer, 'Toko Contoh'))

  await reader()
  for (const html of [await page(), await page(asset, to)]) {
    expect(html).toContain(DENIED)
    expect(html).not.toContain('Contoh')
  }
})
