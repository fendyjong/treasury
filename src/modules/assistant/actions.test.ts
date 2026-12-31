import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { makeAsset, pass } from '@/modules/assets/test-support'
import { enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { addFile, fileInfo, filesOf, openFile } from '@/modules/files/files'
import { refresh } from 'next/cache'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ReadableStream } from 'node:stream/web'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { askAction } from './actions'
import { conversationsOf } from './conversations'
import { ask } from './openrouter'
import { setUpAssistant } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
vi.mock('./openrouter', () => ({ ask: vi.fn() }))
vi.mock('@/modules/files/files', { spy: true })

const MB = 1024 * 1024
const PDF = '%PDF-1.7 contoh'
const denied = { ok: false, error: 'denied' }

let keeper: string
let other: string
let elsewhere: string
let household: string
let taxpayer: string
let folder: string
/** The id of a file of an entry that `other` may not see. */
let kept: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-files-test-'))
  vi.stubEnv('FILES_DIR', folder)
  const made = await openBooksOfKeeper()
  ;({ keeper, other, elsewhere, household, taxpayer } = made)
  await setUpAssistant(made.household, keeper)
  await setUpAssistant(elsewhere, keeper)
  const entry = await enter(made.taxpayer, '2026-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  expect(await addFile('books.entry', entry, new File([PDF], 'nota.pdf'))).toEqual({ ok: true })
  kept = (await filesOf('books.entry', entry))[0].id
  vi.mocked(refresh).mockClear()
  vi.mocked(ask)
    .mockReset()
    .mockResolvedValue({ ok: { choices: [{ message: { content: 'Ya.' } }] } })
})
afterEach(async () => {
  vi.mocked(openFile).mockReset()
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

function asked(fields: Record<string, string | File>) {
  const form = new FormData()
  form.set('question', 'Catat nota ini.')
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return askAction(null, form)
}
/** What a file field that was left empty holds. */
const none = () => new File([], '')
const fileSent = () => vi.mocked(ask).mock.lastCall![3]!.file

/** Asks without a file, and gives the conversation. */
async function started() {
  await expect(asked({})).rejects.toThrow('redirect to /assistant/')
  vi.mocked(ask).mockClear()
  return (await conversationsOf())[0].id
}

test('a fresh file goes with its question, with the type of its bytes and a name for showing', async () => {
  const conversation = await started()
  const file = new File([PDF], 'C:\\nota\\bank.png', { type: 'image/png' })
  expect(await asked({ conversation, file })).toEqual({ ok: true })
  expect(fileSent()).toEqual({ name: 'bank.png', type: 'application/pdf', bytes: Buffer.from(PDF) })
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('a file field that was left empty is no file, also beside a kept one', async () => {
  const conversation = await started()
  expect(await asked({ conversation, file: none(), kept: '' })).toEqual({ ok: true })
  expect(fileSent()).toBeUndefined()
  await expect(asked({ conversation, file: none(), kept })).rejects.toThrow('redirect')
  expect(fileSent()).toMatchObject({ name: 'nota.pdf' })
})

test('a fresh file of a wrong kind or size is refused, whatever it calls itself, and nothing is sent', async () => {
  const wrong = { ok: false, error: 'wrongType' }
  expect(await asked({ file: new File(['<html>'], 'nota.pdf', { type: 'application/pdf' }) })).toEqual(wrong)
  expect(await asked({ file: new File([], 'nota.pdf') })).toEqual(wrong)
  const sized = (size: number) => new File([PDF, Buffer.alloc(size - PDF.length)], 'nota.pdf')
  expect(await asked({ file: sized(20 * MB + 1) })).toEqual({ ok: false, error: 'tooBig' })
  expect(ask).not.toHaveBeenCalled()
  await expect(asked({ file: sized(20 * MB) })).rejects.toThrow('redirect')
  expect(fileSent()!.bytes).toHaveLength(20 * MB)
})

test('a kept file goes with its question, and the page is left for one without it', async () => {
  await expect(asked({ kept })).rejects.toThrow(/^redirect to \/assistant\/[0-9a-f-]{36}$/)
  expect(fileSent()).toEqual({ name: 'nota.pdf', type: 'application/pdf', bytes: Buffer.from(PDF) })
  const [{ id }] = await conversationsOf()
  await expect(asked({ kept, conversation: id })).rejects.toThrow(new RegExp(`^redirect to /assistant/${id}$`))
  expect(refresh).not.toHaveBeenCalled()
  // A refused question keeps its file.
  expect(await asked({ kept, conversation: id, question: '' })).toEqual({ ok: false, error: 'ask.empty' })
})

test('a kept file that the user may not see, or that is gone, does not leave the server', async () => {
  for (const wrong of [randomUUID(), 'x', '../nota.pdf']) expect(await asked({ kept: wrong })).toEqual(denied)
  await signInAs(other)
  expect(await asked({ kept })).toEqual(denied)
  await signInAs(keeper)
  await rm(folder, { recursive: true })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(await asked({ kept })).toEqual(denied)
  log.mockRestore()
  expect(ask).not.toHaveBeenCalled()
})

test('a file of an asset goes along when it passes into other books: who may see only the old ones sends it no more', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  expect(await addFile('assets.asset', asset, new File([PDF], 'sertifikat.pdf'))).toEqual({ ok: true })
  const [{ id }] = await filesOf('assets.asset', asset)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  await signInAs(other)
  await expect(asked({ kept: id })).rejects.toThrow('redirect to /assistant/')
  expect(fileSent()).toMatchObject({ name: 'sertifikat.pdf' })

  vi.mocked(ask).mockClear()
  await pass(asset, taxpayer, await addTaxpayerOf(keeper, household, 'Warung Contoh'), '2026-01-01', keeper)
  expect(await asked({ kept: id })).toEqual(denied)
  expect(await fileInfo(id)).toBeNull()
  expect(ask).not.toHaveBeenCalled()
})

test('whoever is signed out is sent to the page to sign in, with a file as without one', async () => {
  newBrowser()
  const each: Record<string, string | File>[] = [{}, { kept }, { file: new File(['<html>'], 'nota.pdf') }]
  for (const fields of each) await expect(asked(fields)).rejects.toThrow('redirect to /sign-in')
  expect(ask).not.toHaveBeenCalled()
})

test('a kept file is read no further than the largest size', async () => {
  let read = 0
  async function* endless() {
    for (;;) {
      read += MB
      yield new Uint8Array(MB)
    }
  }
  const content = ReadableStream.from(endless())
  vi.mocked(openFile).mockResolvedValue({ name: 'nota.pdf', type: 'application/pdf', content })
  expect(await asked({ kept })).toEqual({ ok: false, error: 'tooBig' })
  expect(read).toBeLessThanOrEqual(22 * MB)
  expect(ask).not.toHaveBeenCalled()
})

test('two files, and a file that is none, are refused', async () => {
  expect(await asked({ kept, file: new File([PDF], 'nota.pdf') })).toEqual(denied)
  expect(await asked({ file: 'nota.pdf' })).toEqual(denied)
  expect(ask).not.toHaveBeenCalled()
})
