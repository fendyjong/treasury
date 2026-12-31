import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { assetsOf, saveAsset } from '@/modules/assets/assets'
import { makeAsset, pass } from '@/modules/assets/test-support'
import { getTranslations } from 'next-intl/server'
import { refresh } from 'next/cache'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { assetChoice, cancelEntry, entryOf, saveEntry, type EntryFields } from './entries'
import { openBooks } from './ledger'
import { accountId, enterWith, fieldsWith, openBooksOfKeeper, type Lines } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  vi.mocked(refresh).mockClear()
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const refused = (error: string) => ({ ok: false, error })
const denied = refused('denied')
const fresh = { name: 'Mobil Contoh', year: '2022', quantity: '1,5', country: 'au', documentNumber: ' B-1 ' }
const purchase = (named: Lines[number][2], account = '1500'): Lines => [
  [account, 5, named],
  ['1000', -5],
]
const save = async (lines: Lines, more: Partial<EntryFields> = {}) =>
  saveEntry(await fieldsWith(taxpayer, '2026-03-01', lines, more))
const names = async () => (await assetsOf(taxpayer)).map(({ record }) => record?.name)
/** The asset of each line of the current version, as it is stored. */
const kept = async (entry: string) =>
  (
    await db
      .selectFrom('books_lines')
      .innerJoin('books_entry_versions as v', 'v.id', 'version_id')
      .innerJoin('books_entries as e', (join) =>
        join.onRef('e.id', '=', 'v.entry_id').onRef('e.current_version', '=', 'v.version')
      )
      .select('asset_id')
      .where('e.id', '=', entry)
      .orderBy('position')
      .execute()
  ).map(({ asset_id }) => asset_id)
const BOOKKEEPER = [
  'books.entry.view',
  'books.entry.create',
  'books.entry.edit',
  'books.account.view',
  'books.account.post',
]
const give = (...given: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, given)

test('a new asset is made with the entry, as its version 1, by the rules of its fields', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(fresh))
  const [id, none] = await kept(entry)
  expect(none).toBeNull()
  const made = (await assetsOf(taxpayer)).find((one) => one.id === id)!
  expect(made.record).toMatchObject({
    name: 'Mobil Contoh',
    year: '2022',
    quantity: '1.5',
    country: 'AU',
    documentNumber: 'B-1',
  })
  const versions = await db
    .selectFrom('asset_versions')
    .select(['version', 'saved_by'])
    .where('asset_id', '=', id)
    .execute()
  expect(versions).toEqual([{ version: 1, saved_by: keeper }])
})

test('the same new asset on two lines is made once, and another one beside it', async () => {
  const lines: Lines = [
    ['1500', 5, fresh],
    ['5000', 1, { ...fresh, country: 'AU', notes: ' ' }],
    ['1600', 2, { ...fresh, year: '2023' }],
    ['1000', -8],
  ]
  const [one, same, another] = await kept(await enterWith(taxpayer, '2026-03-01', lines))
  expect(same).toBe(one)
  expect(another).not.toBe(one)
  expect(await names()).toHaveLength(3)
})

test('an entry that is refused makes no asset', async () => {
  expect(await save([['1500', 5, fresh], ['1000', -4]])).toEqual(refused('entry.unbalanced')) // prettier-ignore
  // What is wrong with the entry itself is said before what is wrong with an asset.
  expect(await save([['1500', 5, { ...fresh, name: ' ' }], ['1000', -4]])).toEqual(refused('entry.unbalanced')) // prettier-ignore
  expect(await names()).toEqual(['Tanah Contoh'])
})

test.each([
  { ...fresh, name: ' ' },
  { ...fresh, year: '' },
  { ...fresh, year: '2999' },
  { ...fresh, quantity: '1.500' },
  { ...fresh, notes: 5 },
])('a new asset with a field that breaks its rule is refused: %j', async (wrong) => {
  expect(await save(purchase(wrong))).toEqual(refused('entry.assetInvalid'))
  expect(await names()).toEqual(['Tanah Contoh'])
})

test('only a line on an expense account, or on an asset account that is not cash, takes an asset', async () => {
  for (const code of ['1200', '1500', '5100']) expect(await save(purchase(asset, code))).toMatchObject({ ok: true })
  for (const code of ['1100', '2000', '3000', '4000'])
    for (const named of [asset, fresh]) expect(await save(purchase(named, code))).toEqual(refused('entry.assetInvalid'))
})

test('an asset of another taxpayer, an id that is none and one that matches nothing are denied', async () => {
  const theirs = await makeAsset(await addTaxpayerOf(keeper, household, 'Warung Contoh'), keeper)
  for (const id of [theirs, 'x', '{', randomUUID()]) expect(await save(purchase(id))).toEqual(denied)
})

test('cancelling and restoring keep the asset', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  expect(await cancelEntry(taxpayer, entry, 1)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
  const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version: 2 })
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
})

test('a user who may not view assets keeps those of the lines, wherever the lines go, and is told nothing', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  await give(...BOOKKEEPER)
  await signInAs(other)
  const seen = JSON.stringify(await entryOf(taxpayer, entry))
  for (const sign of ['"asset', asset]) expect(seen).not.toContain(sign)

  const fields = await fieldsWith(taxpayer, '2026-03-01', [['5000', 1], ['1500', 5], ['1000', -6]], { entry, version: 1 }) // prettier-ignore
  fields.lines = fields.lines.map((line, index) => ({ ...line, asset: undefined, position: [null, 0, 1][index] }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, asset, null])

  // To a cash account, which can have none.
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  fields.lines[1].account = await accountId(taxpayer, '1100')
  expect(await saveEntry({ ...fields, version: 2 })).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, null, null])
})

test('a place the version does not have, and one sent twice, are denied, but a stale form is told so', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  const at = async (positions: (number | null)[], version = 1) => {
    const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version })
    return saveEntry({ ...fields, lines: fields.lines.map((line, index) => ({ ...line, position: positions[index] })) })
  }
  for (const wrong of [[2, 1], [-1, 1], [Number.NaN, 1], [0.5, 1], [1, 1]]) expect(await at(wrong)).toEqual(denied) // prettier-ignore
  expect(await at([1, 1], 2)).toEqual(refused('entry.stale'))
  expect(await at([1, 0])).toMatchObject({ ok: true })
  // The line on the fixed assets now claims the place of the cash line, which had no asset.
  expect(await kept(entry)).toEqual([null, null])
})

test('a form opened without the field keeps the assets after the user was given the right', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version: 1 })
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
  // A form with the field that says none takes it away.
  fields.lines[0].asset = null
  expect(await saveEntry({ ...fields, version: 2 })).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, null])
})

test('a form opened with the field keeps the assets after the right was taken back, and makes no new one', async () => {
  const second = await makeAsset(taxpayer, keeper, { name: 'Mobil' })
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  await give(...BOOKKEEPER, 'assets.asset.create')
  await signInAs(other)
  for (const [index, sent] of [second, null, 'x'].entries()) {
    const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(sent), { entry, version: index + 1 })
    fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
    expect(await saveEntry(fields)).toMatchObject({ ok: true })
    expect(await kept(entry)).toEqual([asset, null])
  }
  expect(await save(purchase(fresh))).toEqual(denied)
})

test('whoever may view assets but not make them names one and makes none', async () => {
  await give(...BOOKKEEPER, 'assets.asset.view')
  await signInAs(other)
  expect(await save(purchase(asset))).toMatchObject({ ok: true })
  expect(await save(purchase(fresh))).toEqual(denied)
  expect(await saveAsset(asset, 1, fresh)).toEqual(denied)
})

test('the form is given the assets and the accounts that take one, and nothing without the right to view', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  const choice = async () => assetChoice(taxpayer, await getTranslations('assets'))
  const [fixed, expense, cash, debt] = await Promise.all(
    ['1500', '5000', '1000', '2000'].map((code) => accountId(taxpayer, code))
  )
  const given = (await choice())!
  expect(given).toMatchObject({
    assets: [{ id: asset, label: 'Tanah Contoh (2020)', readable: true }],
    mayCreate: true,
    country: 'ID',
  })
  expect(given.accounts).toEqual(expect.arrayContaining([fixed, expense]))
  for (const none of [cash, debt]) expect(given.accounts).not.toContain(none)
  const lines = (await entryOf(taxpayer, entry))!.versions[0].content!.lines
  expect(lines.map((line) => [line.position, line.asset])).toEqual([[0, asset], [1, null]]) // prettier-ignore

  await give(...BOOKKEEPER)
  await signInAs(other)
  expect(await choice()).toBeUndefined()
  await give('assets.asset.view')
  expect(await choice()).toMatchObject({ mayCreate: false })
})

test('the form of the browser says it with one field for each line', async () => {
  const [fixed, cash] = await Promise.all(['1500', '1000'].map((code) => accountId(taxpayer, code)))
  const send = (more: Record<string, string[]>) => {
    const form = new FormData()
    const fields = { taxpayer: [taxpayer], date: ['2026-03-01'], description: ['Contoh'], account: [fixed, cash] }
    const amounts = { debit: ['5', ''], credit: ['', '5'], memo: ['', ''] }
    for (const [name, values] of Object.entries({ ...fields, ...amounts, ...more }))
      for (const value of values) form.append(name, value)
    return actions.saveEntry(null, form)
  }
  await expect(send({ asset: [JSON.stringify(fresh), ''], position: ['', ''] })).rejects.toThrow('redirect to')
  const { id: entry } = await db.selectFrom('books_entries').select('id').executeTakeFirstOrThrow()
  const [made] = await kept(entry)
  expect(made).not.toBeNull()

  expect(await send({ entry: [entry], version: ['1'], position: ['0', '1'] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([made, null])
  expect(await send({ entry: [entry], version: ['2'], position: ['0', '1'], asset: [asset, ''] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
  expect(await send({ entry: [entry], version: ['3'], position: ['x', '1'] })).toEqual(denied)
  expect(await send({ entry: [entry], version: ['3'], position: ['0', '1'], asset: ['{', ''] })).toEqual(denied)
  expect(await send({ entry: [entry], version: ['3'], position: ['0', '1'], asset: ['', ''] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([null, null])
})

test('a line may name an asset that left the books, and in other books only once it is there', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(to, 'IDR')
  const there = async () => saveEntry(await fieldsWith(to, '2026-01-01', purchase(asset)))
  expect(await there()).toEqual(denied)
  await pass(asset, taxpayer, to, '2026-01-01', keeper)
  // The line that takes its cost off.
  expect(await save([['1000', 5], ['1500', -5, asset]])).toMatchObject({ ok: true }) // prettier-ignore
  expect(await there()).toMatchObject({ ok: true })
})
