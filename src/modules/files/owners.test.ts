import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, connectionsWait, signInAs } from '@/modules/access/test-support'
import { passAsset } from '@/modules/assets/assets'
import { makeAsset } from '@/modules/assets/test-support'
import { cancelEntry } from '@/modules/books/entries'
import { addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addFile, filesOf, removeFile } from './files'
import { owners } from './owners'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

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

const give = (...actions: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, actions)
/** Whether the signed-in user sees the files of a record, and whether they add and remove them. */
const may = async (kind: string, id: string) => [await owners[kind].mayView(id), await owners[kind].mayChange(id)]
const NOTHING = [false, false]

test('the files of an asset go by the rights on the assets of its own taxpayer', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  expect(await may('assets.asset', asset)).toEqual([true, true])
  await signInAs(other)
  await addTaxpayerOf(other, household)
  expect(await may('assets.asset', asset)).toEqual(NOTHING)
  await give('assets.asset.view')
  expect(await may('assets.asset', asset)).toEqual([true, false])
  await give('assets.asset.edit')
  expect(await may('assets.asset', asset)).toEqual([true, true])
  for (const id of ['x', randomUUID()]) expect(await may('assets.asset', id)).toEqual(NOTHING)
})

test('the files of an entry go to whoever sees it, and are changed by whoever could change or cancel it', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  expect(await may('books.entry', entry)).toEqual([true, true])
  await signInAs(other)
  expect(await may('books.entry', entry)).toEqual(NOTHING)
  await give('books.entry.view')
  expect(await may('books.entry', entry)).toEqual(NOTHING)
  await give('books.account.view')
  expect(await may('books.entry', entry)).toEqual([true, false])
  await give('books.entry.delete')
  expect(await may('books.entry', entry)).toEqual([true, false])
  await give('books.account.post')
  expect(await may('books.entry', entry)).toEqual([true, true])
  for (const id of ['x', randomUUID()]) expect(await may('books.entry', id)).toEqual(NOTHING)
})

test('a cancelled entry keeps its files, and one on a private account hides them', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await cancelEntry(taxpayer, entry, 1)
  expect(await may('books.entry', entry)).toEqual([true, true])

  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.post',
  ])
  await signInAs(owner)
  const hidden = await enter(taxpayer, '2026-03-01', [['1900', 5], ['4000', -5]]) // prettier-ignore
  await signInAs(keeper)
  expect(await may('books.entry', hidden)).toEqual(NOTHING)
})

test('a file that is added or removed while its asset passes is refused, also to who may change both books', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'treasury-owners-test-'))
  vi.stubEnv('FILES_DIR', folder)
  try {
    const to = await addTaxpayerOf(owner, household, 'Warung Contoh')
    const asset = await makeAsset(taxpayer, keeper)
    const pdf = (name: string) => new File(['%PDF-1.7 invented'], name)
    expect(await addFile('assets.asset', asset, pdf('lama.pdf'))).toEqual({ ok: true })
    const [{ id }] = await filesOf('assets.asset', asset)
    const stored = async () => ({
      rows: await db.selectFrom('files').selectAll().execute(),
      events: await db.selectFrom('access_events').selectAll().orderBy('id').execute(),
      disk: await readdir(folder, { recursive: true, withFileTypes: true }).then((all) =>
        all.filter((one) => one.isFile()).map(({ name }) => name)
      ),
    })

    for (const taxpayer_id of [taxpayer, to])
      await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id }, ['assets.asset.view', 'assets.asset.edit'])
    await signInAs(other)
    const before = await stored()
    const requests = [() => addFile('assets.asset', asset, pdf('baru.pdf')), () => removeFile(id)]
    const passing = await db.transaction().execute(async (trx) => {
      await passAsset(trx, asset, { from: taxpayer, to, on: '2026-01-01', by: keeper })
      const late = Promise.all(requests.map((request) => request()))
      await connectionsWait(2)
      // In an object, or the transaction would wait for the answers that wait for the transaction.
      return { late }
    })
    const denied = { ok: false, error: 'denied' }
    expect(await passing.late).toEqual([denied, denied])
    expect(await stored()).toEqual(before)

    expect(await Promise.all(requests.map((request) => request()))).toEqual([{ ok: true }, { ok: true }])
    expect((await filesOf('assets.asset', asset)).map(({ name }) => name)).toEqual(['baru.pdf'])
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
