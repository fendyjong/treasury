import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { text } from 'node:stream/consumers'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { isId, open, put, remove } from './store'

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-store-'))
  vi.stubEnv('FILES_DIR', folder)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

const bytes = Buffer.from('invented')

test('writes a file under its id in small letters, reads it and removes it', async () => {
  const id = 'ABCDEF00-1234-4123-8123-123456789ABC'
  await put(id, bytes)
  expect(await readdir(folder, { recursive: true })).toEqual(['ab', `ab/${id.toLowerCase()}`])
  expect(await readFile(path.join(folder, 'ab', id.toLowerCase()))).toEqual(bytes)
  expect(await text(await open(id))).toBe('invented')

  await remove(id)
  await expect(open(id)).rejects.toMatchObject({ code: 'ENOENT' })
  await remove(id)
})

test('makes the folder itself when it is not there yet', async () => {
  vi.stubEnv('FILES_DIR', path.join(folder, 'new'))
  const id = randomUUID()
  await put(id, bytes)
  expect(await text(await open(id))).toBe('invented')
})

test('a file that cannot be written leaves nothing behind', async () => {
  const id = randomUUID()
  await expect(put(id, {} as Uint8Array)).rejects.toThrow()
  expect(await readdir(path.join(folder, id.slice(0, 2)))).toEqual([])
})

test.each(['', '..', '../../etc/passwd', `${randomUUID()}/..`, `../${randomUUID()}`, `${randomUUID()}\n`])(
  'makes no path from %j, which is no UUID',
  async (id) => {
    // Deep enough that a path which got through would still end inside the test's own folder.
    const root = path.join(folder, 'a/b/c/d')
    await mkdir(root, { recursive: true })
    vi.stubEnv('FILES_DIR', root)
    expect(isId(id)).toBe(false)
    await expect(put(id, bytes)).rejects.toThrow('UUID')
    await expect(open(id)).rejects.toThrow('UUID')
    await expect(remove(id)).rejects.toThrow('UUID')
    expect((await readdir(folder, { recursive: true })).sort()).toEqual(['a', 'a/b', 'a/b/c', 'a/b/c/d'])
  }
)

test.each(['', 'files', './files'])('throws when FILES_DIR is %j', async (setting) => {
  vi.stubEnv('FILES_DIR', setting)
  const id = randomUUID()
  await expect(put(id, bytes)).rejects.toThrow('FILES_DIR is not set')
  await expect(open(id)).rejects.toThrow('FILES_DIR is not set')
  await expect(remove(id)).rejects.toThrow('FILES_DIR is not set')
})
