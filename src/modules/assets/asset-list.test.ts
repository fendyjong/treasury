import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { openBooks } from '@/modules/books/ledger'
import { enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { assetList, listYear } from './asset-list'
import { assetOf } from './assets'
import { makeAsset, pass, tamper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const move = (asset: string, date: string, amount: number, of = taxpayer) =>
  enterWith(of, date, [
    ['1500', amount, asset],
    ['1000', -amount],
  ])

test.each([
  ['2020', '2020'],
  ['1900', '1900'],
  ['2026', '2026'],
  ['1899', '2025'],
  ['2027', '2025'],
  ['x', '2025'],
  [undefined, '2025'],
  [['2020'], '2025'],
])('the year %j of an address is %s', (asked, year) => {
  expect(listYear(asked, '2026-05-01')).toBe(year)
})

test('the list before the purchase, of its year, between, of the year of the sale, and after', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await move(asset, '2024-05-01', -100)
  const seen = async (year: string) => {
    const { amounts, others } = await assetList(taxpayer, year)
    return [amounts!.rows.map(({ cost, amount, sold }) => [cost, amount, sold]), others.length]
  }
  expect(await seen('2021')).toEqual([[], 1])
  expect(await seen('2022')).toEqual([[['100.00', '100.00', undefined]], 0])
  expect(await seen('2023')).toEqual([[['100.00', '100.00', undefined]], 0])
  expect(await seen('2024')).toEqual([[['100.00', '0.00', '2024']], 0])
  expect(await seen('2025')).toEqual([[], 1])
})

test('rows come by group, without one later, and what cannot be read last; the total holds what no line gave', async () => {
  const names = ['Zebra', 'Mobil', 'Tanah', 'Rusak']
  const groups = ['B', undefined, 'A', 'A']
  const ids: string[] = []
  for (const [index, name] of names.entries()) {
    const id = await makeAsset(taxpayer, keeper, { name, group: groups[index] })
    ids.push(id)
    await move(id, '2022-05-01', 10)
  }
  await tamper(sql`update asset_versions set data = 'x' where asset_id = ${ids[3]}`)
  await move(ids[1], '2023-05-01', -10)
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore

  const { amounts } = await assetList(taxpayer, '2023')
  expect(amounts!.rows.map(({ id }) => id)).toEqual([ids[2], ids[0], ids[1], ids[3]])
  expect(amounts).toMatchObject({ unnamed: [{ code: '1600', amount: '5.00' }], hidden: 0 })
  expect(amounts!.total).toEqual({ cost: '45.00', amount: '35.00' })
})

test('without the right to reports there are no amounts, only the assets; without the right to assets nothing', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await signInAs(other)
  expect(await assetList(taxpayer, '2022')).toEqual({ amounts: null, others: [], isEmpty: true })
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await assetList(taxpayer, '2022')).toMatchObject({ amounts: null, others: [{ id: asset }] })
  // Reports without the accounts: every entry is hidden, and the asset has no amount.
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  expect(await assetList(taxpayer, '2022')).toMatchObject({ amounts: { rows: [], hidden: 1 }, others: [{ id: asset }] })
})

test('the right to reports without the one to assets shows nothing, not even what no line gave to one', async () => {
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.report.view',
    'books.account.view',
  ])
  await signInAs(other)
  expect(await assetList(taxpayer, '2022')).toEqual({
    amounts: { rows: [], unnamed: [], total: { cost: '0.00', amount: '0.00' }, hidden: 0 },
    others: [],
    isEmpty: true,
  })
})

/** For each year the rows of the list of some books, or `other` for an asset without a row. */
async function listed(of: string, ...years: string[]) {
  const lists = await Promise.all(years.map((year) => assetList(of, year)))
  return lists.map(({ amounts, others }) => [
    ...amounts!.rows.map(({ cost, amount, sold }) => [cost, amount, sold]),
    ...others.map(() => 'other'),
  ])
}

test('each year an asset is listed by the books that held it at the end of the year, and is nowhere sold', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(to, 'IDR')
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await pass(asset, taxpayer, to, '2024-01-01', keeper)
  await move(asset, '2024-01-01', -100)
  await move(asset, '2024-01-01', 100, to)
  const held = [['100.00', '100.00', undefined]]
  const years = ['2021', '2022', '2023', '2024', '2025', '2026']
  expect(await listed(taxpayer, ...years)).toEqual([['other'], held, held, [], [], []])
  expect(await listed(to, ...years)).toEqual([[], [], [], held, held, held])
  // The books had an asset, so they are not said to have none.
  expect(await assetList(taxpayer, '2025')).toMatchObject({ amounts: { total: { cost: '0.00' } }, isEmpty: false })

  // Back in the middle of 2025.
  await pass(asset, to, taxpayer, '2025-07-01', keeper)
  await move(asset, '2025-07-01', -100, to)
  await move(asset, '2025-07-01', 100)
  expect(await listed(taxpayer, ...years)).toEqual([['other'], held, held, [], held, held])
  expect(await listed(to, ...years)).toEqual([[], [], [], held, [], []])
})

test('without the right to amounts the years are kept apart all the same', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const asset = await makeAsset(taxpayer, keeper)
  await pass(asset, taxpayer, to, '2024-01-01', keeper)
  for (const taxpayer_id of [taxpayer, to])
    await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id }, ['assets.asset.view'])
  await signInAs(other)
  const others = async (of: string, year: string) => (await assetList(of, year)).others.length
  expect([await others(taxpayer, '2023'), await others(taxpayer, '2024')]).toEqual([1, 0])
  expect([await others(to, '2023'), await others(to, '2024')]).toEqual([0, 1])
})

test('what a line gives to an asset that other books held stands under its account', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(to, 'IDR')
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await pass(asset, taxpayer, to, '2024-01-01', keeper)
  // Repairs that the new books entered on the asset before it was theirs.
  await move(asset, '2023-06-01', 50, to)
  const seen = async (of: string, year: string) => {
    const { rows, unnamed, total } = (await assetList(of, year)).amounts!
    return [rows.map(({ cost }) => cost), unnamed.map(({ code, amount }) => [code, amount]), total]
  }
  expect(await seen(to, '2023')).toEqual([[], [['1500', '50.00']], { cost: '50.00', amount: '50.00' }])
  expect(await seen(to, '2024')).toEqual([['50.00'], [], { cost: '50.00', amount: '50.00' }])
  // Nobody took the cost off the old books yet.
  expect(await seen(taxpayer, '2023')).toEqual([['100.00'], [], { cost: '100.00', amount: '100.00' }])
  expect(await seen(taxpayer, '2024')).toEqual([[], [['1500', '100.00']], { cost: '100.00', amount: '100.00' }])

  // A receivable is no account that is there for assets, but the cost of one may be on it.
  await enterWith(to, '2023-07-01', [['1200', 7, asset], ['1000', -7]]) // prettier-ignore
  expect(await seen(to, '2023')).toMatchObject([[], [['1200', '7.00'], ['1500', '50.00']], {}]) // prettier-ignore
  expect(await seen(to, '2024')).toMatchObject([['57.00'], [], {}])
})

test('when somebody changes only whose the asset is, no books list it from the pass on, and its cost still stands', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const third = await addTaxpayerOf(keeper, household, 'Kios Contoh')
  await openBooks(to, 'IDR')
  await openBooks(third, 'IDR')
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await pass(asset, taxpayer, to, '2024-01-01', keeper)
  await move(asset, '2024-01-01', -100)
  await move(asset, '2024-01-01', 100, to)
  await tamper(sql`update assets set taxpayer_id = ${third} where id = ${asset}`)
  expect(await listed(taxpayer, '2023', '2024')).toEqual([[['100.00', '100.00', undefined]], []])
  expect(await listed(to, '2023', '2024')).toEqual([[], []])
  expect(await listed(third, '2023', '2024')).toEqual([[], []])
  expect((await assetList(to, '2024')).amounts!.unnamed).toMatchObject([{ code: '1500', amount: '100.00' }])
  expect(await assetOf(third, asset)).toMatchObject({ broken: 3 })
})
