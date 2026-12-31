import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { revalidatePath } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  addUser,
  answerRequest,
  changeServerAdmin,
  deleteHousehold,
  handTaxpayerOver,
  joinHousehold,
  makeCode,
  saveSuccessor,
  setRoleAction,
  startOwnHousehold,
  switchUser,
  withdrawRequest,
} from './people-actions'
import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.mocked(revalidatePath).mockClear()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi' })
  siti = await addAbleUser(household, { username: 'siti' })
  await signInAs(budi)
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const newest = async () =>
  (await db.selectFrom('access_requests').select('id').orderBy('created_at', 'desc').executeTakeFirstOrThrow()).id

test('a form with nothing in it is refused by every action, and no page is made anew', async () => {
  const empty = new FormData()
  expect(await addUser(null, empty)).toEqual(refused('taxpayers.nameLength'))
  expect(await switchUser(null, empty)).toEqual(refused('denied'))
  expect(await saveSuccessor(null, empty)).toEqual(refused('users.notFound'))
  for (const action of [startOwnHousehold, joinHousehold, handTaxpayerOver])
    expect(await action(null, empty)).toEqual(refused('move.confirmNeeded'))
  const rest = [deleteHousehold, answerRequest, withdrawRequest, makeCode, setRoleAction, changeServerAdmin]
  for (const action of rest) expect(await action(null, empty)).toEqual(refused('denied'))
  expect(revalidatePath).not.toHaveBeenCalled()
})

test('each action does its step and makes the pages and the bars anew', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const confirm = 'on'
  expect(await saveSuccessor(null, formOf({ username: 'siti' }))).toEqual({ ok: true })
  await addAbleUser(household, { username: 'joko', role: 'manager' })
  expect(await switchUser(null, formOf({ username: 'joko', to: 'off' }))).toEqual({ ok: true, done: true })
  expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: true })
  const { id: user } = await db.selectFrom('users').select('id').where('username', '=', 'ari').executeTakeFirstOrThrow()
  expect(await makeCode(null, formOf({ user }))).toEqual({
    ok: true,
    code: expect.stringMatching(/^\w{4}-\w{4}-\w{4}$/),
  })
  expect(await handTaxpayerOver(null, formOf({ taxpayer: shop, username: 'siti', confirm }))).toEqual({
    ok: true,
    done: true,
  })
  const empty = await addHousehold(household)
  expect(await deleteHousehold(null, formOf({ household: empty }))).toEqual({ ok: true, done: false })
  await signInAs(siti)
  expect(await answerRequest(null, formOf({ request: await newest(), answer: 'approve' }))).toEqual({ ok: true })
  await signInAs(budi)
  await addAbleUser(await addHousehold(), { username: 'jauh' })
  expect(await joinHousehold(null, formOf({ username: 'jauh', confirm }))).toEqual({ ok: true, done: false })
  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
  expect(await startOwnHousehold(null, formOf({ name: 'Rumah Baru', country: 'ID', confirm }))).toEqual({ ok: true })

  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(10).fill(['/', 'layout']))
})

test('a hand-over with the box for an own record makes it one', async () => {
  const self = await addTaxpayerOf(budi, household)
  await handTaxpayerOver(null, formOf({ taxpayer: self, username: 'siti', confirm: 'on', own: 'on' }))
  const taxpayer = await db.selectFrom('taxpayers').select(['keeper_user_id', 'is_self']).executeTakeFirstOrThrow()
  expect(taxpayer).toEqual({ keeper_user_id: siti, is_self: true })
})

/** Budi asks to delete an empty household, and Siti is asked. */
const askSiti = async () => deleteHousehold(null, formOf({ household: await addHousehold(household) }))

test('an answer to a request that is closed already is refused, and the pages are made anew without it', async () => {
  await askSiti()
  const request = await newest()
  await signInAs(siti)
  await answerRequest(null, formOf({ request, answer: 'refuse' }))
  vi.mocked(revalidatePath).mockClear()
  expect(await answerRequest(null, formOf({ request, answer: 'approve' }))).toEqual(refused('requests.closed'))
  expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/', 'layout']])
})

test('sets a role and makes the pages anew, and a refusal is an answer', async () => {
  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', siti).execute()
  expect(await setRoleAction(null, formOf({ user: budi, role: 'manager' }))).toEqual(refused('role.lastAdmin'))
  expect(revalidatePath).not.toHaveBeenCalled()
  expect(await setRoleAction(null, formOf({ user: siti, role: 'manager' }))).toEqual({ ok: true })
  expect(revalidatePath).toHaveBeenCalledTimes(1)
  const { role } = await db.selectFrom('users').select('role').where('id', '=', siti).executeTakeFirstOrThrow()
  expect(role).toBe('manager')
})

test('an answer that is neither yes nor no is refused, and the request stays unanswered', async () => {
  await askSiti()
  const request = await newest()
  await signInAs(siti)
  expect(await answerRequest(null, formOf({ request, answer: 'maybe' }))).toEqual(refused('denied'))
  const asked = await db.selectFrom('access_request_people').select('answer').execute()
  expect(asked).toEqual([{ answer: null }])
})

test('the step that took the admin role away is none of this page any more', async () => {
  expect(await switchUser(null, formOf({ username: 'siti', to: 'take' }))).toEqual(refused('denied'))
  expect(await db.selectFrom('access_requests').select('id').execute()).toEqual([])
})

test('a vote about a server admin is proposed by the form, and another word than the two is refused', async () => {
  await addAbleUser(await addHousehold())
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'both' }))).toEqual(refused('denied'))
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'take' }))).toEqual(refused('server.notOne'))
  expect(revalidatePath).not.toHaveBeenCalled()
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'name' }))).toEqual({ ok: true, done: false })
  expect(revalidatePath).toHaveBeenCalledTimes(1)
  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
  await signInAs(siti)
  expect(await changeServerAdmin(null, formOf({ username: 'budi', to: 'name' }))).toEqual(refused('denied'))
})
