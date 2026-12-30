import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { addFile } from '@/modules/files/files'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { GET } from './route'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
const answers = vi.hoisted(() => ({ mayView: vi.fn(), mayChange: async () => true }))
vi.mock('@/modules/files/owners', () => ({ owners: { 'test.record': answers } }))

let folder: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-route-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  answers.mayView.mockReset().mockResolvedValue(true)
  await signInAs(await addUser(await addHousehold()))
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

async function stored(name: string, start = '%PDF-1.7') {
  await addFile('test.record', randomUUID(), new File([Buffer.from(start, 'latin1')], name))
  return (await db.selectFrom('files').select('id').executeTakeFirstOrThrow()).id
}
const get = (id: string, query = '') =>
  GET(new Request(`http://treasury.example/direct/files/${id}${query}`), { params: Promise.resolve({ id }) })

test.each([
  ['application/pdf', '%PDF-1.7'],
  ['image/jpeg', '\xff\xd8\xff\xe0'],
])('sends a file of the type %s with its headers', async (type, start) => {
  const answer = await get(await stored('nota', start))
  expect(answer.status).toBe(200)
  expect(Object.fromEntries(answer.headers)).toEqual({
    'content-type': type,
    'x-content-type-options': 'nosniff',
    'content-disposition': "inline; filename*=UTF-8''nota",
    'cache-control': 'private, no-store',
    'content-security-policy': "default-src 'none'; frame-ancestors 'self'",
  })
  expect(Buffer.from(await answer.arrayBuffer()).toString('latin1')).toBe(start)
})

test('an address that ends in ?download saves the file, with any name in a valid header', async () => {
  const id = await stored('placeholder')
  await db.updateTable('files').set({ name: '发票 "satu"\r\n\'(*).pdf' }).execute()
  expect((await get(id, '?download')).headers.get('content-disposition')).toBe(
    "attachment; filename*=UTF-8''%E5%8F%91%E7%A5%A8%20%22satu%22%0D%0A%27%28%2A%29.pdf"
  )
})

test('every refusal is the same empty 404', async () => {
  const id = await stored('nota.pdf')
  const refusals: Response[] = [await get('no-uuid'), await get('constructor'), await get(randomUUID())]
  answers.mayView.mockResolvedValue(false)
  refusals.push(await get(id))
  answers.mayView.mockResolvedValue(true)
  await rm(path.join(folder, id.slice(0, 2), id))
  refusals.push(await get(id))
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id))
  newBrowser()
  refusals.push(await get(id))

  for (const answer of refusals) {
    expect(answer.status).toBe(404)
    expect(Object.fromEntries(answer.headers)).toEqual({})
    expect(await answer.text()).toBe('')
  }
})
