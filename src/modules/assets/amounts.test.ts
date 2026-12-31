import { addGrant, signInAs } from '@/modules/access/test-support'
import { cancelEntry, saveEntry } from '@/modules/books/entries'
import {
  accountId,
  addPrivateCash,
  enter,
  enterWith,
  fieldsWith,
  openBooksOfKeeper,
  type Lines,
} from '@/modules/books/test-support'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { assetLines, hiddenAmong, paymentsAmong, standingAt, unnamedAt, type AssetLine } from './amounts'
import { makeAsset } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

describe('what the lines of an asset say', () => {
  let number = 0
  /** Each step is an entry: its day and the amounts of its lines on the asset's cost. */
  const at = (day: string, ...steps: [string, ...number[]][]) =>
    standingAt(
      steps.flatMap(([date, ...amounts]) => {
        number += 1
        const line = {
          asset: 'a',
          account: 'b',
          entry: `${number}`,
          number,
          date,
          description: '',
          memo: null,
          type: 'asset' as const,
        }
        return amounts.map((amount): AssetLine => ({ ...line, amount: amount.toFixed(2) }))
      }),
      day
    )
  const owned = (cost: string) => ({ is: 'owned', cost })
  const sold = (year: string, cost: string) => ({ is: 'sold', year, cost })
  const LATER = '2030-12-31'

  test.each<[string, object, [string, ...number[]][]]>([
    ['nothing', { is: 'none' }, []],
    ['bought', owned('100.00'), [['2020-01-01', 100]]],
    ['bought in two entries', owned('150.00'), [['2020-01-01', 100], ['2021-01-01', 50]]], // prettier-ignore
    ['sold whole', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -100]]], // prettier-ignore
    ['sold in part', owned('60.00'), [['2020-01-01', 100], ['2022-05-01', -40]]], // prettier-ignore
    ['sold in two steps in one year', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -40], ['2022-06-01', -60]]], // prettier-ignore
    ['sold in two steps in two years', sold('2023', '60.00'), [['2020-01-01', 100], ['2022-05-01', -40], ['2023-06-01', -60]]], // prettier-ignore
    ['bought and sold in two steps in one year', sold('2022', '100.00'), [['2022-01-01', 100], ['2022-05-01', -40], ['2022-06-01', -60]]], // prettier-ignore
    ['moved in the year of its sale', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', 100, -100], ['2022-06-01', -100]]], // prettier-ignore
    ['moved after the sale', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -100], ['2024-06-01', 100, -100]]], // prettier-ignore
    ['only moved', { is: 'none' }, [['2020-01-01', 100, -100]]],
    ['bought and sold on one day', sold('2022', '100.00'), [['2022-05-01', 100], ['2022-05-01', -100]]], // prettier-ignore
    ['the same with the sale typed first', sold('2022', '100.00'), [['2022-05-01', -100], ['2022-05-01', 100]]], // prettier-ignore
    ['sold and bought back', owned('70.00'), [['2020-01-01', 100], ['2022-05-01', -100], ['2023-01-01', 70]]], // prettier-ignore
    ['more taken off than it cost', owned('-50.00'), [['2020-01-01', 100], ['2022-05-01', -150]]], // prettier-ignore
    ['and put right a year later', sold('2023', '0.00'), [['2020-01-01', 100], ['2022-05-01', -150], ['2023-01-01', 50]]], // prettier-ignore
    ['typed in another order than dated', sold('2022', '100.00'), [['2022-05-01', -100], ['2020-01-01', 100]]], // prettier-ignore
  ])('%s', (_, expected, steps) => {
    expect(at(LATER, ...steps)).toEqual(expected)
  })

  test('only what is dated up to the day counts', () => {
    const steps: [string, number][] = [
      ['2020-12-31', 100],
      ['2022-01-01', -100],
    ]
    expect(at('2020-12-30', ...steps)).toEqual({ is: 'none' })
    expect(at('2020-12-31', ...steps)).toEqual(owned('100.00'))
    expect(at('2021-12-31', ...steps)).toEqual(owned('100.00'))
    expect(at('2022-01-01', ...steps)).toEqual(sold('2022', '100.00'))
  })
})

let keeper: string
let owner: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const bought = (date = '2024-01-01', amount = 100, cash = '1000') =>
  enterWith(taxpayer, date, [
    ['1500', amount, asset],
    [cash, -amount],
  ])
const paid = (date: string, amount: number, more = {}, cash = '1000') =>
  enterWith(taxpayer, date, [['5100', amount, asset], [cash, -amount]], more) // prettier-ignore
const linesNow = async () => (await assetLines(taxpayer))!
const standing = async (day = '2030-12-31') => standingAt(await linesNow(), day)

test('cost counts the lines on asset accounts and payments those on expense accounts, newest first', async () => {
  await bought()
  // Neither the order of typing nor the place of the line in its entry decides, but the day and then the number.
  const refund = await paid('2025-03-01', -2)
  const first = await enterWith(taxpayer, '2024-03-01', [['1000', -7], ['5100', 7, asset]], { description: 'Pajak 2024' }) // prettier-ignore
  const second = await paid('2024-03-01', 3)
  await enter(taxpayer, '2025-04-01', [['5100', 9], ['1000', -9]]) // prettier-ignore
  expect(await standing()).toEqual({ is: 'owned', cost: '100.00' })
  expect(paymentsAmong(await linesNow())).toMatchObject([
    { entry: refund, date: '2025-03-01', amount: '-2.00' },
    { entry: second, date: '2024-03-01', amount: '3.00' },
    { entry: first, date: '2024-03-01', amount: '7.00', description: 'Pajak 2024', memo: null },
  ])
})

test('each line says which account it is on', async () => {
  await bought()
  await paid('2024-03-01', 3)
  const [cost, payment] = await linesNow()
  expect([cost.account, payment.account]).toEqual([
    await accountId(taxpayer, '1500'),
    await accountId(taxpayer, '5100'),
  ])
})

test('a cancelled entry does not count until it is restored, and only the current version does', async () => {
  const entry = await bought()
  await cancelEntry(taxpayer, entry, 1)
  expect(await standing()).toEqual({ is: 'none' })
  const lines: Lines = [
    ['1500', 80, asset],
    ['1000', -80],
  ]
  expect(await saveEntry(await fieldsWith(taxpayer, '2024-01-01', lines, { entry, version: 2 }))).toMatchObject({
    ok: true,
  })
  expect(await standing()).toEqual({ is: 'owned', cost: '80.00' })
})

test('a hidden purchase and a hidden sale are left out and counted', async () => {
  await addPrivateCash(taxpayer, owner)
  const all = [
    'assets.asset.view',
    'books.report.view',
    'books.entry.create',
    'books.entry.delete',
    'books.account.post',
    'books.account.view',
  ]
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, all)
  await bought()
  await signInAs(owner)
  await bought('2025-01-01', -100, '1900')
  const second = asset
  asset = await makeAsset(taxpayer, keeper)
  await bought('2025-02-01', 30, '1900')
  const hiddenOne = asset
  await cancelEntry(taxpayer, await bought('2025-03-01', 30, '1900'), 1)
  await paid('2026-01-01', 5, {}, '1900')
  asset = second

  expect(await standing()).toMatchObject({ is: 'owned' })
  const own = async (id: string) =>
    standingAt(
      (await linesNow()).filter((line) => line.asset === id),
      '2030-12-31'
    )
  expect(await own(second)).toEqual({ is: 'sold', year: '2025', cost: '100.00' })
  expect(await hiddenAmong(taxpayer, { asset: second })).toBe(0)
  await signInAs(keeper)
  expect(await own(second)).toEqual({ is: 'owned', cost: '100.00' })
  expect(await own(hiddenOne)).toEqual({ is: 'none' })
  expect(await hiddenAmong(taxpayer, { asset: second })).toBe(1)
  expect(await hiddenAmong(taxpayer, { asset: hiddenOne })).toBe(2)
  expect(await hiddenAmong(taxpayer, { day: '2024-12-31' })).toBe(0)
  expect(await hiddenAmong(taxpayer, { day: '2025-01-31' })).toBe(1)
  expect(await hiddenAmong(taxpayer, { day: '2025-12-31' })).toBe(2)
  expect(await hiddenAmong(taxpayer, { day: '2026-12-31' })).toBe(3)
})

test('a hidden entry on an account for assets counts for the list, and one that has nothing to do with it does not', async () => {
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.post',
  ])
  await signInAs(owner)
  await enter(taxpayer, '2024-01-01', [['1600', 5], ['1900', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-01-01', [['1200', 5], ['1900', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-01-01', [['5000', 5], ['1900', -5]]) // prettier-ignore
  await signInAs(keeper)
  expect(await hiddenAmong(taxpayer, { day: '2024-12-31' })).toBe(1)
})

test('what no line gave to an asset stands by account, without zero, cash and the other groups', async () => {
  await bought()
  await enter(taxpayer, '2024-02-01', [['1500', 7], ['1000', -7]]) // prettier-ignore
  await enter(taxpayer, '2024-02-01', [['1200', 3], ['1000', -3]]) // prettier-ignore
  await enter(taxpayer, '2025-02-01', [['1600', 9], ['1000', -9]]) // prettier-ignore
  await enter(taxpayer, '2025-03-01', [['1500', -7], ['1000', 7]]) // prettier-ignore
  expect(await unnamedAt(taxpayer, '2023-12-31', [asset])).toEqual([])
  expect(await unnamedAt(taxpayer, '2024-12-31', [asset])).toMatchObject([
    { code: '1500', name: 'Fixed assets', amount: '7.00' },
  ])
  expect(await unnamedAt(taxpayer, '2025-12-31', [asset])).toMatchObject([{ code: '1600', amount: '9.00' }])
})

test('nothing leaves for a user without the rights', async () => {
  await bought()
  await enter(taxpayer, '2024-02-01', [['1500', 7], ['1000', -7]]) // prettier-ignore
  const give = (user: string, action: string) =>
    addGrant({ to_user_id: user, given_by: keeper, taxpayer_id: taxpayer }, [action])
  const day = '2030-12-31'
  await signInAs(other)
  expect(await hiddenAmong(taxpayer, { day })).toBe(0)
  await give(other, 'books.account.view')
  expect(await assetLines(taxpayer)).toBeNull()
  await give(other, 'assets.asset.view')
  expect(await assetLines(taxpayer)).toBeNull()
  await give(other, 'books.entry.view')
  expect(await assetLines(taxpayer)).toHaveLength(1)
  expect(await unnamedAt(taxpayer, day, [asset])).toEqual([])
  await give(other, 'books.report.view')
  expect(await unnamedAt(taxpayer, day, [asset])).toHaveLength(1)

  await signInAs(owner)
  await give(owner, 'books.account.view')
  await give(owner, 'books.report.view')
  expect(await unnamedAt(taxpayer, day, [asset])).toEqual([])
  expect(await assetLines(taxpayer)).toBeNull()
  await give(owner, 'assets.asset.view')
  expect(await assetLines(taxpayer)).toHaveLength(1)
})

test('two lines of one entry on one asset stand in the order of the entry', async () => {
  const lines: Lines = [
    ['5100', 7, asset],
    ['5000', 3, asset],
    ['1000', -10],
  ]
  await enterWith(taxpayer, '2024-01-01', lines)
  expect((await assetLines(taxpayer))!.map(({ amount }) => amount)).toEqual(['7.00', '3.00'])
})
