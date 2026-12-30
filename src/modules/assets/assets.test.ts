import { db } from '@/db/client'
import {
  addGrant,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  signInAs,
} from '@/modules/access/test-support'
import { openBooksOfKeeper } from '@/modules/books/test-support'
import { today } from '@/modules/books/today'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  assetOf,
  assetsOf,
  checkChain,
  labelOf,
  numberFormat,
  ownerOf,
  ownersToView,
  readRecord,
  saveAsset,
  textFields,
} from './assets'
import { makeAsset, tamper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const denied = { ok: false, error: 'denied' }
const base = { name: 'Tanah Contoh', year: '2020' }
const day = today('Asia/Jakarta')
const nextYear = String(Number(day.slice(0, 4)) + 1)
const tomorrow = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

const save = (basedOn: number, more: Record<string, unknown> = {}) => saveAsset(asset, basedOn, { ...base, ...more })
const rows = () =>
  db.selectFrom('asset_versions').selectAll().where('asset_id', '=', asset).orderBy('version').execute()
const current = async () =>
  (await db.selectFrom('assets').select('current_version').where('id', '=', asset).executeTakeFirstOrThrow())
    .current_version
/** Three versions with the notes a, b and c. */
async function saveThree() {
  asset = await makeAsset(taxpayer, keeper, { notes: 'a' })
  expect(await save(1, { notes: 'b' })).toEqual({ ok: true })
  expect(await save(2, { notes: 'c' })).toEqual({ ok: true })
}

test.each<[string, string, string | undefined]>([
  ['name', 'x'.repeat(200), 'x'.repeat(200)],
  ['name', 'x'.repeat(201), undefined],
  ['name', '  ', undefined],
  ['year', '1900', '1900'],
  ['year', '1899', undefined],
  ['year', day.slice(0, 4), day.slice(0, 4)],
  ['year', nextYear, undefined],
  ['year', '20', undefined],
  ['group', ' Tanah ', 'Tanah'],
  ['group', 'x'.repeat(101), undefined],
  ['status', 'x'.repeat(101), undefined],
  ['documentType', 'x'.repeat(201), undefined],
  ['documentNumber', 'x'.repeat(201), undefined],
  ['documentPlace', 'x'.repeat(201), undefined],
  ['quantity', '2', '2'],
  ['quantity', '10,00', '10'],
  ['quantity', '100.50', '100.5'],
  ['quantity', '1,5', '1.5'],
  ['quantity', '1.500', undefined],
  ['quantity', '0', undefined],
  ['quantity', '-1', undefined],
  ['unit', 'x'.repeat(51), undefined],
  ['country', 'id', 'ID'],
  ['country', 'IDN', undefined],
  ['country', 'I1', undefined],
  ['place', '-6.1234567 , 106.8', '-6.1234567,106.8'],
  ['place', '90,-180', '90,-180'],
  ['place', '90.1,0', undefined],
  ['place', '0,180.1', undefined],
  ['place', '+6,106', undefined],
  ['place', '1e1,106', undefined],
  ['place', '6.12345678,106', undefined],
  ['place', '6', undefined],
  ['checkedOn', day, day],
  ['checkedOn', tomorrow, undefined],
  ['checkedOn', '2025-02-30', undefined],
  ['checkedBy', 'x'.repeat(101), undefined],
  ['taxNumber', 'x'.repeat(101), undefined],
  ['taxName', 'x'.repeat(201), undefined],
  ['taxAddress', 'x'.repeat(501), undefined],
  ['notes', 'x'.repeat(5000), 'x'.repeat(5000)],
  ['notes', 'x'.repeat(5001), undefined],
])('the field %s takes %j as %j', (field, typed, kept) => {
  const read = readRecord({ ...base, [field]: typed }, day)
  expect(read).toEqual(
    kept === undefined
      ? { ok: false, field }
      : { ok: true, record: expect.objectContaining({ ...base, [field]: kept }) as object }
  )
})

test('assessed values are amounts by year; an empty one takes its year out', () => {
  const read = (assessed: unknown) => readRecord({ ...base, assessed }, day)
  expect(read({ 2024: '1500000,5', 2023: ' ' })).toMatchObject({
    ok: true,
    record: { assessed: { 2024: '1500000.50' } },
  })
  const wrong = [{ 1899: '1' }, { [nextYear]: '1' }, { 2024: '1.500' }, { 2024: 'x' }, { 2024: 5 }, { x: '1' }, [], 'x']
  for (const assessed of wrong) expect(read(assessed)).toEqual({ ok: false, field: 'assessed' })
})

test('a refusal names the first field in order, and fields without a rule are left out', () => {
  expect(readRecord({ name: '', year: 'x' })).toEqual({ ok: false, field: 'name' })
  expect(readRecord({ ...base, notes: {}, unit: 5 })).toEqual({ ok: false, field: 'unit' })
  const read = readRecord({ ...base, later: 'x', broken: 1 })
  expect(read.ok && Object.keys(read.record)).toEqual([...textFields, 'assessed'])
})

test('what is stored is read without the check against today', () => {
  const later = { ...base, year: nextYear, checkedOn: tomorrow, assessed: { [nextYear]: '1.00' } }
  expect(readRecord(later)).toMatchObject({ ok: true })
})

test('a save stores the next version, whole, with who saved it', async () => {
  await signInAs(keeper)
  expect(await save(1, { quantity: '1,5', unit: ' ha ' })).toEqual({ ok: true })
  const stored = await rows()
  expect(stored.map(({ version }) => version)).toEqual([1, 2])
  expect(JSON.parse(stored[1].data)).toEqual({
    ...Object.fromEntries(textFields.map((field) => [field, null])),
    ...base,
    quantity: '1.5',
    unit: 'ha',
    assessed: {},
  })
  expect(stored[1]).toMatchObject({ saved_by: keeper, previous: stored[0].fingerprint })
  expect(await current()).toBe(2)
  expect(await checkChain(asset)).toBeNull()
})

test('a save without a change stores nothing, also when a number is typed in another way', async () => {
  await save(1, { quantity: '1.5', assessed: { 2024: '7' } })
  expect(await save(2, { quantity: '1,5', assessed: { 2024: '7,00', 2023: '' } })).toEqual({ ok: true })
  expect(await rows()).toHaveLength(2)
})

test('a stale save and one with a wrong field store nothing', async () => {
  await save(1, { notes: 'b' })
  expect(await save(1, { notes: 'c' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(await save(Number.NaN, { notes: 'c' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(await save(2, { quantity: '1.500' })).toEqual({ ok: false, error: 'asset.invalid', field: 'quantity' })
  expect(await rows()).toHaveLength(2)
})

test('two saves at once: the second is stale', async () => {
  // Holds both up, or the first is stored before the second begins.
  const saving = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('assets').select('id').where('id', '=', asset).forUpdate().execute()
    const both = Promise.allSettled([save(1, { notes: 'b' }), save(1, { notes: 'c' })])
    await connectionsWait(2)
    // In an object, or the transaction would wait for the answers that wait for the transaction.
    return { both }
  })
  const answers = (await saving.both).map((one) => (one.status === 'fulfilled' ? one.value : one.reason))
  expect(answers).toContainEqual({ ok: true })
  expect(answers).toContainEqual({ ok: false, error: 'asset.stale' })
  expect(await checkChain(asset)).toBeNull()
})

test('only the right to change assets of its own taxpayer saves one', async () => {
  await signInAs(other)
  await addTaxpayerOf(other, household)
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.edit'])
  expect(await save(1, { notes: 'b' })).toEqual({ ok: true })
  for (const id of ['x', randomUUID()]) expect(await saveAsset(id, 1, base)).toEqual(denied)
})

test('the database refuses to change or delete a version, and to delete an asset that has one', async () => {
  await expect(sql`update asset_versions set data = '{}'`.execute(db)).rejects.toThrow('is never changed or deleted')
  await expect(sql`delete from asset_versions`.execute(db)).rejects.toThrow('is never changed or deleted')
  await expect(sql`delete from assets`.execute(db)).rejects.toThrow('violates foreign key constraint')
})

test('three versions fit', async () => {
  await saveThree()
  expect(await checkChain(asset)).toBeNull()
})

const of = (version: number) => sql`asset_id = ${asset} and version = ${version}`
const setCurrent = (version: number) => sql`update assets set current_version = ${version} where id = ${asset}`
/** Each way to touch the history from outside, with the first version that no longer fits. */
const faults: [string, () => ReturnType<typeof sql>[], number][] = [
  ['a changed record', () => [sql`update asset_versions set data = replace(data, '"b"', '"x"') where ${of(2)}`], 2],
  ['another user', () => [sql`update asset_versions set saved_by = ${other} where ${of(2)}`], 2],
  ['another time', () => [sql`update asset_versions set saved_at = saved_at + interval '1 ms' where ${of(1)}`], 1],
  ['a middle version gone', () => [sql`delete from asset_versions where ${of(2)}`], 2],
  ['the first version gone', () => [sql`delete from asset_versions where ${of(1)}`], 1],
  ['the last version gone', () => [sql`delete from asset_versions where ${of(3)}`], 3],
  [
    'the last one gone and the number set back',
    () => [sql`delete from asset_versions where ${of(3)}`, setCurrent(2)],
    3,
  ],
  ['the number set back alone', () => [setCurrent(2)], 3],
  [
    'the last one changed with a fingerprint made without the key',
    () => [sql`update asset_versions set data = replace(data, '"c"', '"x"'), fingerprint = sha256('x') where ${of(3)}`],
    3,
  ],
  ['another seal', () => [sql`update assets set seal = sha256('x') where id = ${asset}`], 4],
  ['another taxpayer', () => [sql`update assets set taxpayer_id = ${taxpayerOfOther} where id = ${asset}`], 4],
]
let taxpayerOfOther: string

test.each(faults)('%s is found', async (_, statements, fault) => {
  taxpayerOfOther = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await saveThree()
  await tamper(...statements())
  expect(await checkChain(asset)).toBe(fault)
})

test.each(faults)('after %s a save is stored and does not cover it up', async (_, statements, fault) => {
  taxpayerOfOther = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await saveThree()
  await tamper(...statements())
  expect(await save(await current(), { notes: 'd' })).toEqual({ ok: true })
  const stored = await rows()
  expect(JSON.parse(stored.at(-1)!.data)).toMatchObject({ notes: 'd', broken: fault })
  expect(await current()).toBe(stored.at(-1)!.version)
  expect(await checkChain(asset)).toBe(fault)
  // Nor does the one after it.
  expect(await save(await current(), { notes: 'e' })).toEqual({ ok: true })
  expect(await checkChain(asset)).toBe(fault)
  const own = await db.selectFrom('assets').select('taxpayer_id').where('id', '=', asset).executeTakeFirstOrThrow()
  expect(await assetOf(own.taxpayer_id, asset)).toMatchObject({ broken: fault, record: { notes: 'e' } })
})

test('a fault already noted is not a change', async () => {
  await saveThree()
  await tamper(sql`delete from asset_versions where ${of(3)}`)
  await save(3, { notes: 'd' })
  const before = (await rows()).length
  expect(await save(await current(), { notes: 'd' })).toEqual({ ok: true })
  expect(await rows()).toHaveLength(before)
})

test('with another SECRET_KEY every history shows as changed, until the old key is back', async () => {
  const key = process.env.SECRET_KEY!
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await checkChain(asset)).toBe(1)
  vi.stubEnv('SECRET_KEY', key)
  expect(await checkChain(asset)).toBeNull()
})

test.each([
  ['no JSON', 'x'],
  ['an empty object', '{}'],
  ['an object as its notes', JSON.stringify({ ...base, notes: {} })],
  ['a word as an assessed value', JSON.stringify({ ...base, assessed: { 2024: 'x' } })],
  ['a word as the fault', JSON.stringify({ ...base, broken: 'x' })],
])('when the current version holds %s, the one before it is shown', async (_, data) => {
  await saveThree()
  await tamper(sql`update asset_versions set data = ${data} where ${of(3)}`)
  const found = (await assetOf(taxpayer, asset))!
  expect(found).toMatchObject({ version: 3, broken: 3, record: { notes: 'b' } })
  expect(found.versions.map(({ version, record }) => [version, record?.notes])).toEqual([
    [3, undefined],
    [2, 'b'],
    [1, 'a'],
  ])
  expect((await assetsOf(taxpayer)).find(({ id }) => id === asset)?.record?.notes).toBe('b')
})

test('a stored record may lack a field and have one more', async () => {
  await tamper(sql`update asset_versions set data = ${JSON.stringify({ ...base, later: 'x' })} where ${of(1)}`)
  expect((await assetOf(taxpayer, asset))!.record).toMatchObject({ ...base, notes: null, assessed: {} })
})

test('an asset without a version that can be read is shown last, by its id, and cannot be changed', async () => {
  const good = await makeAsset(taxpayer, keeper, { name: 'Zebra' })
  await tamper(sql`update asset_versions set data = 'x' where ${of(1)}`)
  expect(await assetsOf(taxpayer)).toEqual([
    { id: good, record: expect.objectContaining({ name: 'Zebra' }) as object },
    { id: asset, record: null },
  ])
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await tamper(sql`delete from asset_versions where ${of(1)}`)
  expect(await assetOf(taxpayer, asset)).toMatchObject({ record: null, versions: [], broken: 1 })
  expect(await save(1, { notes: 'b' })).toEqual(denied)
})

test('assets come by name and then by year, each named with its year and its document number', async () => {
  await makeAsset(taxpayer, keeper, { name: 'Tanah Contoh', year: '2010', documentNumber: 'A-1' })
  await makeAsset(taxpayer, keeper, { name: 'Mobil', year: '2022' })
  const t = (_: 'unreadable', { id }: { id: string }) => `unreadable ${id}`
  expect((await assetsOf(taxpayer)).map((one) => labelOf(one, t))).toEqual([
    'Mobil (2022)',
    'Tanah Contoh (2010, A-1)',
    'Tanah Contoh (2020)',
  ])
  expect(labelOf({ id: 'the-id', record: null }, t)).toBe('unreadable the-id')
})

test('nobody sees assets without the right, and an asset only under its own taxpayer', async () => {
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await assetOf(taxpayer, asset)).not.toBeNull()
  for (const [of, id] of [
    [second, asset],
    [taxpayer, randomUUID()],
    [taxpayer, 'x'],
    ['x', asset],
    [taxpayer.toUpperCase(), asset],
  ])
    expect(await assetOf(of, id)).toBeNull()
  await signInAs(other)
  expect(await assetOf(taxpayer, asset)).toBeNull()
  expect(await assetsOf(taxpayer)).toEqual([])
  expect(await ownerOf(taxpayer)).toBeNull()
})

test('the taxpayers whose assets a user may view are found by keeper, and by grant in another household', async () => {
  const names = async () => (await ownersToView()).map(({ name }) => name)
  await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await names()).toEqual(['Toko Contoh', 'Warung Contoh'])
  const away = await addUser(await addHousehold())
  await signInAs(away)
  expect(await names()).toEqual([])
  await addGrant({ to_user_id: away, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.view'])
  expect(await names()).toEqual([])
  await addGrant({ to_user_id: away, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await ownersToView()).toEqual([
    {
      id: taxpayer,
      name: 'Toko Contoh',
      household: 'Rumah Contoh',
      country: 'ID',
      currency: 'IDR',
      zone: 'Asia/Jakarta',
    },
  ])
})

test('a stored number is written as it can be typed', () => {
  expect(numberFormat('id')('1500000.50')).toBe('1500000,50')
  expect(numberFormat('en')('1500000.50')).toBe('1500000.50')
  expect(numberFormat('zh')('1.5')).toBe('1.5')
  expect(numberFormat('id')('')).toBe('')
})
