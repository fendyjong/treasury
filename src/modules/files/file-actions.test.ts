import { AccessDenied } from '@/modules/access/check'
import { revalidatePath } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import { deleteFile, uploadFile } from './file-actions'
import { addFile, removeFile } from './files'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('./files', () => ({ addFile: vi.fn(), removeFile: vi.fn() }))

const denied = { ok: false, error: 'denied' }

function formOf(fields: Record<string, string | File>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(addFile).mockResolvedValue({ ok: true })
  vi.mocked(removeFile).mockResolvedValue({ ok: true })
})

const refreshed = () => expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout')

test('uploads the one file of the form to the record it names', async () => {
  const file = new File(['invented'], 'a.pdf')
  expect(await uploadFile(null, formOf({ kind: 'test.record', record: 'the-record', file }))).toEqual({ ok: true })
  expect(addFile).toHaveBeenCalledExactlyOnceWith('test.record', 'the-record', expect.any(File))
  refreshed()
})

test.each<Record<string, string>>([{}, { file: 'a text' }])(
  'refuses the form %j, which has no file',
  async (fields) => {
    expect(await uploadFile(null, formOf({ kind: 'test.record', record: 'the-record', ...fields }))).toEqual(denied)
    expect(addFile).not.toHaveBeenCalled()
    refreshed()
  }
)

test('removes the file the form names', async () => {
  expect(await deleteFile(null, formOf({ id: 'the-file' }))).toEqual({ ok: true })
  expect(removeFile).toHaveBeenCalledExactlyOnceWith('the-file')
  refreshed()
})

test('a form without its fields asks with empty texts', async () => {
  await uploadFile(null, formOf({ file: new File([], 'a') }))
  expect(addFile).toHaveBeenCalledWith('', '', expect.any(File))
  await deleteFile(null, new FormData())
  expect(removeFile).toHaveBeenCalledWith('')
})

test.each([
  ['an answer', () => vi.mocked(removeFile).mockResolvedValue({ ok: false, error: 'denied' })],
  ['an error', () => vi.mocked(removeFile).mockRejectedValue(new AccessDenied('no'))],
])('a refusal that comes as %s refreshes the page too', async (_, refuse) => {
  refuse()
  expect(await deleteFile(null, formOf({ id: 'the-file' }))).toEqual(denied)
  refreshed()
})

test('any other error passes through', async () => {
  vi.mocked(removeFile).mockRejectedValue(new Error('the database is away'))
  await expect(deleteFile(null, formOf({ id: 'the-file' }))).rejects.toThrow('the database is away')
})
