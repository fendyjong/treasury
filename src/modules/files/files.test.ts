import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { requireUser } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { text } from 'node:stream/consumers'
import type { ReadableStream } from 'node:stream/web'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addFile, fileInfo, filesOf, openFile, removeFile, removeFilesOf } from './files'
import { put, remove } from './store'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('@/modules/access/events', { spy: true })
vi.mock('./store', { spy: true })
const answers = vi.hoisted(() => ({ mayView: vi.fn(), mayChange: vi.fn() }))
vi.mock('./owners', () => ({ owners: { 'test.record': answers, 'test.another': answers } }))

const KIND = 'test.record'
const record = randomUUID()
const pdf = (name = 'nota.pdf', content = '%PDF-1.7 invented') => new File([content], name)
const denied = { ok: false, error: 'denied' }

let folder: string
let user: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-files-test-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  answers.mayView.mockReset().mockResolvedValue(true)
  answers.mayChange.mockReset().mockResolvedValue(true)
  user = await addUser(await addHousehold(), { display_name: 'Budi Contoh' })
  await signInAs(user)
})
afterEach(async () => {
  vi.mocked(writeEvent).mockReset()
  vi.mocked(remove).mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

/** The names on the disk, without the two-letter folders. */
const onDisk = async () => (await readdir(folder, { recursive: true })).filter((name) => name.includes('/'))
const rows = () => db.selectFrom('files').selectAll().execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
async function added(name?: string) {
  expect(await addFile(KIND, record, pdf(name))).toEqual({ ok: true })
  return (await db.selectFrom('files').select('id').orderBy('created_at', 'desc').executeTakeFirstOrThrow()).id
}

test('stores the file, its row and the event', async () => {
  const id = await added()
  const content = Buffer.from('%PDF-1.7 invented')
  expect(await rows()).toEqual([
    {
      id,
      created_at: expect.any(Date),
      record_kind: KIND,
      record_id: record,
      name: 'nota.pdf',
      type: 'application/pdf',
      size: content.length,
      sha256: createHash('sha256').update(content).digest(),
      uploaded_by: user,
    },
  ])
  expect(await onDisk()).toEqual([`${id.slice(0, 2)}/${id}`])
  expect(answers.mayChange).toHaveBeenCalledWith(record)
  expect(await events()).toEqual([
    { kind: 'file_added', actor_user_id: user, detail: { file: id, record_kind: KIND, record_id: record } },
  ])
})

test('takes the type from the content and not from the name or the browser', async () => {
  await addFile(
    KIND,
    record,
    new File(
      ['\x89PNG\r\n\x1a\n'].map((s) => Buffer.from(s, 'latin1')),
      'a.pdf'
    )
  )
  expect((await rows())[0].type).toBe('image/png')
  const text = new File(['only a text'], 'a.pdf', { type: 'application/pdf' })
  expect(await addFile(KIND, record, text)).toEqual({ ok: false, error: 'wrongType' })
})

test.each([
  ['C:\\Users\\budi\\nota.pdf', 'nota.pdf'],
  ['/tmp/a/nota.pdf', 'nota.pdf'],
  [' no\r\nta\u0000\u007f.pdf ', 'nota.pdf'],
  ['发票 "satu".pdf', '发票 "satu".pdf'],
  ['x'.repeat(300), 'x'.repeat(200)],
  ['😀'.repeat(300), '😀'.repeat(200)],
  ['', 'file'],
  ['folder/ \t', 'file'],
])('the name %j is kept as %j', async (given, kept) => {
  await added(given)
  expect((await rows())[0].name).toBe(kept)
})

test('refuses a user who may not change the record, nobody, an unknown kind and what is no UUID', async () => {
  for (const kind of ['test.other', 'constructor', '__proto__', '']) {
    expect(await addFile(kind, record, pdf())).toEqual(denied)
    expect(await filesOf(kind, record)).toEqual([])
  }
  expect(await addFile(KIND, 'no-uuid', pdf())).toEqual(denied)
  expect(await filesOf(KIND, 'no-uuid')).toEqual([])
  expect(answers.mayChange).not.toHaveBeenCalled()
  expect(answers.mayView).not.toHaveBeenCalled()

  answers.mayChange.mockResolvedValue(false)
  expect(await addFile(KIND, record, pdf())).toEqual(denied)
  answers.mayChange.mockResolvedValue(true)
  newBrowser()
  expect(await addFile(KIND, record, pdf())).toEqual(denied)

  expect(await onDisk()).toEqual([])
  expect(await rows()).toEqual([])
})

test('takes a file of exactly 20 MB and refuses a larger one, and an empty one', async () => {
  const sized = (size: number) => {
    const content = Buffer.alloc(size)
    content.write('%PDF-')
    return new File([content], 'a.pdf')
  }
  expect(await addFile(KIND, record, sized(20 * 1024 * 1024))).toEqual({ ok: true })
  expect(await addFile(KIND, record, sized(20 * 1024 * 1024 + 1))).toEqual({ ok: false, error: 'tooBig' })
  expect(await addFile(KIND, record, new File([], 'a.pdf'))).toEqual({ ok: false, error: 'wrongType' })
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('leaves no file when its row cannot be stored', async () => {
  vi.mocked(writeEvent).mockRejectedValueOnce(new Error('the database is away'))
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the database is away')
  expect(put).toHaveBeenCalled()
  expect(await rows()).toEqual([])
  expect(await onDisk()).toEqual([])
})

test('keeps the file when the row was stored after all, and when nobody can tell', async () => {
  const transaction = db.transaction.bind(db)
  // The commit goes through and its answer is lost.
  const spy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => {
    const real = transaction()
    return {
      execute: async (run: Parameters<typeof real.execute>[0]) => {
        await real.execute(run)
        throw new Error('the connection is gone')
      },
    } as unknown as ReturnType<typeof transaction>
  })
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the connection is gone')
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)

  spy.mockImplementationOnce(() => {
    const look = {
      select: () => look,
      where: () => look,
      executeTakeFirst: () => Promise.reject(new Error('no answer')),
    }
    vi.spyOn(db, 'selectFrom').mockReturnValueOnce(look as unknown as ReturnType<typeof db.selectFrom>)
    throw new Error('the connection is gone')
  })
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the connection is gone')
  expect(await onDisk()).toHaveLength(2)
})

test('lists the files of one record, oldest first, with who added them', async () => {
  const first = await added('satu.pdf')
  const second = await added('dua.pdf')
  await addFile(KIND, randomUUID(), pdf('lain.pdf'))
  const row = { type: 'application/pdf', size: 17, addedBy: 'Budi Contoh', addedAt: expect.any(Date) }
  expect(await filesOf(KIND, record)).toEqual([
    { id: first, name: 'satu.pdf', ...row },
    { id: second, name: 'dua.pdf', ...row },
  ])
  expect(answers.mayView).toHaveBeenLastCalledWith(record)

  answers.mayView.mockResolvedValue(false)
  expect(await filesOf(KIND, record)).toEqual([])
  answers.mayView.mockResolvedValue(true)
  newBrowser()
  expect(await filesOf(KIND, record)).toEqual([])
})

test('removes the row and the file, and writes the event', async () => {
  const id = await added()
  expect(await removeFile(id)).toEqual({ ok: true })
  expect(await rows()).toEqual([])
  expect(await onDisk()).toEqual([])
  expect((await events()).at(-1)).toEqual({
    kind: 'file_removed',
    actor_user_id: user,
    detail: { file: id, record_kind: KIND, record_id: record },
  })
  expect(await removeFile(id)).toEqual(denied)
})

test('removes nothing for a user who may not change the record, for nobody, and for what is no UUID', async () => {
  const id = await added()
  expect(await removeFile('no-uuid')).toEqual(denied)
  expect(await removeFile(randomUUID())).toEqual(denied)
  answers.mayChange.mockResolvedValue(false)
  expect(await removeFile(id)).toEqual(denied)
  expect(answers.mayChange).toHaveBeenLastCalledWith(record)
  answers.mayChange.mockResolvedValue(true)
  newBrowser()
  expect(await removeFile(id)).toEqual(denied)
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('of two who remove one file at once, one does and the other is refused', async () => {
  const id = await added()
  // Both wait here until both have found the row, or the second would be refused before it ever tries to delete.
  const bothAsked = Promise.withResolvers<boolean>()
  let asked = 0
  answers.mayChange.mockImplementation(() => {
    if (++asked === 2) bothAsked.resolve(true)
    return bothAsked.promise
  })
  const both = await Promise.all([removeFile(id), removeFile(id)])
  expect(both).toContainEqual({ ok: true })
  expect(both).toContainEqual(denied)
  expect((await events()).filter(({ kind }) => kind === 'file_removed')).toHaveLength(1)
})

test('keeps row and file when the removal cannot be stored', async () => {
  const id = await added()
  vi.mocked(writeEvent).mockRejectedValueOnce(new Error('the database is away'))
  await expect(removeFile(id)).rejects.toThrow('the database is away')
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('a disk that refuses the removal is only logged, with the id', async () => {
  const id = await added()
  vi.mocked(remove).mockRejectedValueOnce(new Error('the disk refuses'))
  expect(await removeFile(id)).toEqual({ ok: true })
  expect(await rows()).toEqual([])
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id), expect.any(Error))
})

test('forgets every file of a record in the transaction it is given, and clears the disk only afterwards', async () => {
  const mine = [await added('satu.pdf'), await added('dua.pdf')]
  const other = randomUUID()
  await addFile(KIND, other, pdf('lain.pdf'))
  // Another part's record may have the same id.
  await addFile('test.another', record, pdf('asing.pdf'))
  const signedIn = await requireUser()
  const before = (await events()).length

  const undone = db.transaction().execute(async (trx) => {
    await removeFilesOf(KIND, record, signedIn, trx)
    throw new Error('undone')
  })
  await expect(undone).rejects.toThrow('undone')
  expect(await rows()).toHaveLength(4)
  expect(await onDisk()).toHaveLength(4)
  expect(await events()).toHaveLength(before)

  const clearDisk = await db.transaction().execute(async (trx) => {
    const spies = (['selectFrom', 'insertInto', 'deleteFrom', 'transaction'] as const).map((start) =>
      vi.spyOn(db, start)
    )
    const clearDisk = await removeFilesOf(KIND, record, signedIn, trx)
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
    return clearDisk
  })
  expect((await rows()).map(({ name }) => name).sort()).toEqual(['asing.pdf', 'lain.pdf'])
  expect(await onDisk()).toHaveLength(4)
  const removed = (await events()).slice(before)
  expect(removed).toHaveLength(2)
  for (const file of mine)
    expect(removed).toContainEqual({
      kind: 'file_removed',
      actor_user_id: user,
      detail: { file, record_kind: KIND, record_id: record },
    })

  // A disk that refuses one file is only logged, and the others still go.
  vi.mocked(remove).mockRejectedValueOnce(new Error('the disk refuses'))
  await clearDisk()
  expect(await onDisk()).toHaveLength(3)
  expect(console.error).toHaveBeenCalledTimes(1)
})

test('opens a file for a user who may see the record, and for nobody else', async () => {
  const id = await added()
  const file = await openFile(id)
  expect(file).toMatchObject({ name: 'nota.pdf', type: 'application/pdf' })
  expect(await text(file!.content as ReadableStream)).toBe('%PDF-1.7 invented')
  expect(await fileInfo(id)).toEqual({ name: 'nota.pdf', type: 'application/pdf' })

  const refusedBoth = async (one: string) => expect([await openFile(one), await fileInfo(one)]).toEqual([null, null])
  await refusedBoth('no-uuid')
  await refusedBoth(randomUUID())
  answers.mayView.mockResolvedValue(false)
  await refusedBoth(id)
  answers.mayView.mockResolvedValue(true)
  newBrowser()
  await refusedBoth(id)
})

test('a row whose file is missing opens as nothing and is logged with its id; a wrong setting is an error', async () => {
  const id = await added()
  await rm(path.join(folder, id.slice(0, 2), id))
  expect(await openFile(id)).toBeNull()
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id))
  vi.stubEnv('FILES_DIR', '')
  await expect(openFile(id)).rejects.toThrow('FILES_DIR is not set')
})
