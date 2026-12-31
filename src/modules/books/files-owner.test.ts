import { db } from '@/db/client'
import { connectionsWait } from '@/modules/access/test-support'
import { addFile, removeFile } from '@/modules/files/files'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { lockBooks } from './ledger'
import { enter, openBooksOfKeeper, openSecond } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const denied = { ok: false, error: 'denied' }
let folder: string
let taxpayer: string
let into: string
let entry: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-entry-files-test-'))
  vi.stubEnv('FILES_DIR', folder)
  const { household, keeper, taxpayer: old } = await openBooksOfKeeper()
  taxpayer = old
  into = await openSecond(keeper, household)
  entry = await enter(taxpayer, '2025-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

/** Closes the books in the table alone. */
const close = (on: Pick<typeof db, 'updateTable'> = db) =>
  on
    .updateTable('books_ledgers')
    .set({ closed_on: '2025-12-31', carried_into: into })
    .where('taxpayer_id', '=', taxpayer)
    .execute()
const receipt = () => new File(['%PDF-1.7 invented'], 'nota.pdf')
const files = async () => (await db.selectFrom('files').select('id').execute()).map(({ id }) => id)

test('a file that is being added while the books close is refused', async () => {
  expect(await addFile('books.entry', entry, receipt())).toEqual({ ok: true })
  const [first] = await files()
  // The right to change the entry has been asked by the time the bytes are read.
  const late = Object.assign(receipt(), {
    arrayBuffer: async () => {
      await close()
      return receipt().arrayBuffer()
    },
  })
  expect(await addFile('books.entry', entry, late)).toEqual(denied)
  expect(await files()).toEqual([first])
})

test('a file that is being removed while the books close stays', async () => {
  expect(await addFile('books.entry', entry, receipt())).toEqual({ ok: true })
  const [file] = await files()
  const { removing } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const removing = removeFile(file)
    await Promise.race([removing, connectionsWait(1)])
    await close(trx)
    return { removing }
  })
  expect(await removing).toEqual(denied)
  expect(await files()).toEqual([file])
})
