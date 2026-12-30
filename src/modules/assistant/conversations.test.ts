import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addUser, connectionsWait, newBrowser, signInAs } from '@/modules/access/test-support'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { append, conversationOf, conversationsOf, remove, type Message } from './conversations'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))

const said = (question: string): Message[] => [
  { role: 'user', content: question },
  { role: 'assistant', content: `Jawaban: ${question}`, read: [{ tool: 'list_taxpayers', input: {} }] },
]

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  household = await addHousehold()
  budi = await addUser(household)
  siti = await addUser(household)
  await signInAs(budi)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

/** A new conversation of the signed-in user. */
const start = async (question: string) => (await append(null, question, said(question), 0))!
const messagesOf = async (id: string) => {
  const found = await conversationOf(id)
  return found && 'messages' in found ? found.messages : found
}
const storedRows = () => db.selectFrom('assistant_messages').selectAll().orderBy('position').execute()

test('a conversation keeps what was said in its order, sealed, and is named after its first question', async () => {
  const question = `${'😀'.repeat(59)}abc`
  const id = await start(question)
  expect(await append(id, 'Dan tahun lalu?', said('Dan tahun lalu?'), 2)).toBe(id)
  expect(await conversationOf(id)).toEqual({
    id,
    title: `${'😀'.repeat(59)}a`,
    messages: [...said(question), ...said('Dan tahun lalu?')],
  })
  const rows = await storedRows()
  expect(rows.map(({ position }) => position)).toEqual([0, 1, 2, 3])
  const { title_sealed } = await db
    .selectFrom('assistant_conversations')
    .select('title_sealed')
    .executeTakeFirstOrThrow()
  for (const sealed of [title_sealed, ...rows.map(({ content_sealed }) => content_sealed)])
    for (const text of ['😀', 'tahun', 'Jawaban', 'list_taxpayers']) expect(sealed.includes(text)).toBe(false)
})

test('the list has the conversations of the user alone, newest first', async () => {
  expect(await conversationsOf()).toEqual([])
  const first = await start('Satu')
  const second = await start('Dua')
  await signInAs(siti)
  await start('Milik Siti')
  await signInAs(budi)
  expect(await conversationsOf()).toEqual([
    { id: second, title: 'Dua', at: expect.any(Date) },
    { id: first, title: 'Satu', at: expect.any(Date) },
  ])
})

test('nobody else reads a conversation, adds to it or deletes it, not even in the same household', async () => {
  const id = await start('Rahasia Budi')
  await signInAs(siti)
  expect(await conversationOf(id)).toBeNull()
  expect(await append(id, 'x', said('x'), 2)).toBeNull()
  expect(await remove(id)).toBe(false)
  await signInAs(budi)
  expect(await messagesOf(id)).toEqual(said('Rahasia Budi'))

  for (const wrong of ['x', '', randomUUID()]) {
    expect(await conversationOf(wrong)).toBeNull()
    expect(await remove(wrong)).toBe(false)
  }
  newBrowser()
  for (const act of [conversationsOf, () => conversationOf(id), () => remove(id), () => start('x')])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('deleting takes the messages too and keeps what was spent', async () => {
  const id = await start('Satu')
  const other = await start('Dua')
  await db
    .insertInto('assistant_usage')
    .values({ household_id: household, user_id: budi, model: 'contoh/jambu', cost: '0.1' })
    .execute()
  expect(await remove(id)).toBe(true)
  expect(await remove(id)).toBe(false)
  expect((await storedRows()).map(({ conversation_id }) => conversation_id)).toEqual([other, other])
  expect(await db.selectFrom('assistant_usage').select('cost').execute()).toHaveLength(1)
})

test('nothing is added to a conversation that grew or was deleted meanwhile', async () => {
  const id = await start('Satu')
  expect(await append(id, 'x', said('x'), 0)).toBeNull()
  // Two windows at once: the second waits for the first, and then finds more than it knew.
  const answers = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('assistant_conversations').select('id').where('id', '=', id).forUpdate().execute()
    const both = [append(id, 'a', said('a'), 2), append(id, 'b', said('b'), 2)]
    await connectionsWait(2)
    return both
  })
  expect((await Promise.all(answers)).sort()).toEqual([id, null].sort())
  expect(await storedRows()).toHaveLength(4)
  await remove(id)
  expect(await append(id, 'x', said('x'), 4)).toBeNull()
  expect(await storedRows()).toEqual([])
})

test('what was sealed with another SECRET_KEY cannot be read, and can be deleted', async () => {
  const first = process.env.SECRET_KEY!
  const id = await start('Satu')
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await conversationsOf()).toEqual([{ id, title: null, at: expect.any(Date) }])
  expect(await conversationOf(id)).toEqual({ id, unreadable: true })
  // One message is enough.
  await append(id, 'x', said('x'), 2)
  vi.stubEnv('SECRET_KEY', first)
  expect(await conversationOf(id)).toEqual({ id, unreadable: true })
  expect(await remove(id)).toBe(true)
  expect(await conversationsOf()).toEqual([])
})
