import { addGrant, signInAs } from '@/modules/access/test-support'
import { enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { assetList, listYear } from './asset-list'
import { makeAsset, tamper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ keeper, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const move = (asset: string, date: string, amount: number) =>
  enterWith(taxpayer, date, [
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
  expect(await assetList(taxpayer, '2022')).toEqual({ amounts: null, others: [] })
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
  })
})
