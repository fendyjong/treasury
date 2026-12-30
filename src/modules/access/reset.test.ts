import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { hashPassword } from './password'
import { answerRequest } from './people-actions'
import { resetsToAnswer } from './people-data'
import { openRequests, type Request } from './requests'
import { codeOf, deviceReset } from './reset'
import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
import { currentUser } from './session'
import { hashSetupCode } from './setup-code'
import { switchOff } from './succession'
import {
  addAbleUser,
  addHousehold,
  addUser,
  ageResets,
  connectionsWait,
  cookieOf,
  newBrowser,
  setCookie,
  setHeaders,
  signInAs,
} from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('./password', { spy: true })
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', locale: 'en' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const ok = { ok: true }

type Device = { token: string; code: string }
/** The device goes on as the only thing the browser holds. */
const on = (device?: Device) => {
  newBrowser()
  if (device) setCookie('reset', device.token)
}
const ask = (username = 'budi') => askReset(null, formOf({ username }))
/** Asks in the browser as it is, and gives the device that then holds the request. */
async function askHere(username?: string): Promise<Device> {
  expect(await ask(username)).toBeNull()
  const token = cookieOf('reset')!.value
  return { token, code: codeOf(token) }
}
const askFromNew = (username?: string) => {
  newBrowser()
  return askHere(username)
}
const stateOn = async (device: Device) => {
  on(device)
  return (await deviceReset()).state
}

const as = async <T>(user: string, act: () => Promise<T>) => {
  newBrowser()
  await signInAs(user)
  return act()
}
const approve = (user: string, code: string, subject = budi) =>
  as(user, () => approveReset(null, formOf({ user: subject, code })))
const refuse = (user: string, subject = budi) => as(user, () => refuseReset(null, formOf({ user: subject })))
const stop = (user = budi) => as(user, stopReset)
const isWarned = (user = budi) =>
  as(user, async () => (await openRequests()).some(({ kind, role }) => kind === 'sign_in_reset' && role === 'subject'))
const lines = (user = siti) => as(user, async () => (await resetsToAnswer()).map((line) => line.user))

const password = 'another long example'
const finish = (device: Device | undefined, more: Record<string, string> = {}) => {
  on(device)
  const key = newKey()
  const fields = { password, repeatPassword: password, key: toBase32(key), code: codeAt(key, stepAt()) }
  return finishReset(null, formOf({ ...fields, ...more }))
}
const finished = (device: Device) => expect(finish(device)).rejects.toThrow('redirect to /')

const outcomes = async () =>
  (await db.selectFrom('access_requests').select('outcome').orderBy('created_at').orderBy('id').execute()).map(
    ({ outcome }) => outcome
  )
const events = async (...kinds: string[]) =>
  (
    await db
      .selectFrom('access_events')
      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject'])
      .where('kind', 'in', kinds)
      .orderBy('id')
      .execute()
  ).map(({ kind, actor, subject }) => [kind, actor, subject])
const userRow = (id = budi) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()

test('the code comes from the token, the same each time, and is typed in any case and without the hyphen', async () => {
  const token = randomBytes(32).toString('base64url')
  expect(codeOf(token)).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
  expect(codeOf(token)).toBe(codeOf(token))
  // SHA-256 of `code:example` begins with 40 bits that are written here by hand.
  expect(codeOf('example')).toBe('TBG8-VWGN')

  const device = await askFromNew()
  const { code_hash } = await db.selectFrom('access_resets').select('code_hash').executeTakeFirstOrThrow()
  expect(code_hash).toEqual(hashSetupCode(device.code))
  expect(await approve(siti, ` ${device.code.toLowerCase().replace('-', '')} `)).toEqual(ok)
})

test('asking stores the hash of the token, names the user, and gives this device a cookie for the sign-in pages', async () => {
  setHeaders({ 'x-forwarded-proto': 'https' })
  const device = await askHere(' Budi ')
  expect(cookieOf('reset')?.options).toEqual({
    httpOnly: true,
    sameSite: 'lax',
    path: '/sign-in',
    maxAge: 60 * 24 * 60 * 60,
    secure: true,
  })
  const [reset] = await db.selectFrom('access_resets').selectAll().execute()
  expect(reset.token_hash.toString('hex')).not.toContain(device.token)
  expect(reset).toMatchObject({ usable_from: null, ended_at: null })
  const [request] = await db.selectFrom('access_requests').selectAll().execute()
  expect(request).toMatchObject({
    id: reset.request_id,
    kind: 'sign_in_reset',
    proposer_user_id: null,
    subject_user_id: budi,
    once: null,
    detail: { person: 'Budi Contoh', username: 'budi' },
  })
  expect(await events('reset_asked')).toEqual([['reset_asked', null, budi]])
  expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
})

test('a name that cannot be reset gets a code that leads nowhere, and nothing is stored', async () => {
  await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
  await addUser(household, { username: 'baru', added_by: budi })
  for (const name of ['nobody', 'no user\0', 'pergi', 'baru']) {
    const device = await askFromNew(name)
    expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
    expect(await finish(device)).toEqual(refused('ended'))
  }
  expect(await db.selectFrom('access_requests').selectAll().execute()).toEqual([])
  expect(await events('reset_asked')).toEqual([])
})

test('a user whom nobody can approve is told so', async () => {
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  expect(await ask()).toEqual({ ...refused('reset.nobody'), username: 'budi' })
  expect(cookieOf('reset')).toBeUndefined()
  expect(await db.selectFrom('access_requests').selectAll().execute()).toEqual([])
})

test("somebody whose sign-in the administrator's command cleared asks and gets back in", async () => {
  await db.updateTable('users').set({ password_hash: null, totp_secret: null }).where('id', '=', budi).execute()
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(7)
  await finished(device)
  expect(await currentUser()).toMatchObject({ id: budi })
})

test('only the device that holds a request withdraws it by asking again', async () => {
  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  const first = await askHere()
  setCookie('reset', '')
  await askHere()
  expect(await outcomes()).toEqual([null, null])

  on(first)
  const second = await askHere()
  expect((await outcomes()).filter((outcome) => outcome === 'withdrawn')).toHaveLength(1)
  expect(await stateOn(first)).toBe('ended')
  expect(await stateOn(second)).toBe('open')
  expect(await approve(siti, first.code)).toEqual(refused('reset.codeWrong'))

  // Asking for somebody else leaves it alone.
  on(second)
  await askHere('siti')
  expect(await stateOn(second)).toBe('open')
})

test('starting again closes the own open request and deletes the cookie with its path', async () => {
  const other = await askFromNew()
  const device = await askFromNew()
  await startAgain()
  expect(cookieOf('reset')).toMatchObject({ value: '', options: { path: '/sign-in', maxAge: 0 } })
  expect(await deviceReset()).toEqual({ state: 'none' })
  expect(await stateOn(device)).toBe('ended')
  expect(await stateOn(other)).toBe('open')

  // One that was approved is not open any more, and stays as it is.
  await approve(siti, other.code)
  on(other)
  await startAgain()
  expect(await stateOn(other)).toBe('waits')
})

test('with ten open the next is refused, except from a device that holds one, until somebody refuses them', async () => {
  const devices: Device[] = []
  for (let i = 0; i < 10; i++) devices.push(await askFromNew())
  newBrowser()
  expect(await ask()).toEqual({ ...refused('reset.tooMany'), username: 'budi' })
  expect(cookieOf('reset')).toBeUndefined()
  on(devices[3])
  await askHere()
  expect((await outcomes()).filter((outcome) => outcome === null)).toHaveLength(10)

  expect(await refuse(siti)).toEqual(ok)
  expect(await outcomes()).not.toContain(null)
  await askFromNew()
})

test('two sends at once from a device without the cookie leave two open, and with nine open one', async () => {
  newBrowser()
  expect(await Promise.all([ask(), ask()])).toEqual([null, null])
  expect(await outcomes()).toEqual([null, null])
  for (let i = 0; i < 7; i++) await askFromNew()
  newBrowser()
  const both = await Promise.all([ask(), ask()])
  expect(both.filter((answer) => answer === null)).toHaveLength(1)
  expect(await outcomes()).toHaveLength(10)
})

test('two related users who ask at the same moment do not block each other', async () => {
  newBrowser()
  for (let i = 0; i < 5; i++) expect(await Promise.all([ask('budi'), ask('siti')])).toEqual([null, null])
  expect(await outcomes()).toHaveLength(10)
})

test('a signed-in user asks for themself, and stays signed in', async () => {
  await signInAs(budi)
  const device = await askHere()
  expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
  expect(await currentUser()).toMatchObject({ id: budi })
})

test('of four related users three codes are enough and two are not, and it waits 7 days however many approved', async () => {
  const others = [siti, await addAbleUser(household), await addAbleUser(household), await addAbleUser(household)]
  const device = await askFromNew()
  for (const user of others.slice(0, 2)) expect(await approve(user, device.code)).toEqual(ok)
  expect(await stateOn(device)).toBe('open')
  expect(await approve(others[2], device.code)).toEqual(ok)
  expect(await stateOn(device)).toBe('waits')
  expect(await finish(device)).toEqual(refused('ended'))
  await ageResets(6.99)
  expect(await stateOn(device)).toBe('waits')
  await ageResets(0.02)
  expect(await events('reset_approved')).toEqual([['reset_approved', null, budi]])
  await finished(device)
})

test('with one approval the form comes after 7 days and not before', async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  const waits = await stateOn(device)
  expect(waits).toBe('waits')
  const { usable_from } = await db.selectFrom('access_resets').selectAll().executeTakeFirstOrThrow()
  expect((usable_from!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 2)
  expect(await deviceReset()).toEqual({ state: 'waits', from: usable_from })
  expect(await finish(device)).toEqual(refused('ended'))
  await ageResets(6.99)
  expect(await stateOn(device)).toBe('waits')
  expect(await finish(device)).toEqual(refused('ended'))
  await ageResets(0.02)
  expect(await deviceReset()).toEqual({ state: 'usable', username: 'budi' })
  await finished(device)
})

test('one approval waits 7 days also when three were asked and two stayed silent', async () => {
  for (let i = 0; i < 2; i++) await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  expect(await stateOn(device)).toBe('open')
  await ageResets(14)
  expect(await stateOn(device)).toBe('waits')
})

describe('the reset of a member, where an admin can act', () => {
  let joko: string
  beforeEach(async () => {
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
    joko = await addAbleUser(household)
    // None of these is asked: no admin, one who cannot sign in, and one of a related household.
    await addAbleUser(household, { role: 'manager' })
    await addUser(household)
    await addAbleUser(await addHousehold(household))
  })
  const request = () =>
    db.selectFrom('access_requests').selectAll().orderBy('created_at', 'desc').executeTakeFirstOrThrow()

  test('only the admins of the household are asked, and one of them is enough, after 7 days', async () => {
    const device = await askFromNew()
    const asked = await db.selectFrom('access_request_people').select('user_id').execute()
    expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko].sort())
    expect(await request()).toMatchObject({ admin_decides: true, household_id: null })
    await approve(joko, device.code)
    expect(await stateOn(device)).toBe('waits')
    await ageResets(6.99)
    expect(await finish(device)).toEqual(refused('ended'))
    await ageResets(0.02)
    await finished(device)
  })

  test('one refusal ends it, and unanswered it lapses after 14 days', async () => {
    const device = await askFromNew()
    await refuse(siti)
    expect(await stateOn(device)).toBe('refused')
    const next = await askFromNew()
    await ageResets(14)
    expect(await stateOn(next)).toBe('unanswered')
  })

  test('an admin who has lost the role lets nobody in, and with none left it lapses', async () => {
    const device = await askFromNew()
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
    await approve(siti, device.code)
    expect(await stateOn(device)).toBe('open')
    await db.updateTable('users').set({ role: 'reader' }).where('id', '=', joko).execute()
    await approve(joko, device.code)
    expect((await request()).outcome).toBe('lapsed')
    expect(await finish(device)).toEqual(refused('ended'))
  })

  test('the member stops one that an admin asked in their name and approved', async () => {
    const device = await askFromNew()
    await approve(siti, device.code)
    expect(await isWarned()).toBe(true)
    await stop()
    await ageResets(7)
    expect(await finish(device)).toEqual(refused('ended'))
  })

  test('switching the member off ends one that waits and one that is open, also when they are switched on again', async () => {
    // Something is kept for them, so they are not deleted.
    await db.updateTable('users').set({ added_by: budi }).where('id', '=', joko).execute()
    const waiting = await askFromNew()
    await approve(siti, waiting.code)
    const open = await askFromNew()
    await db.transaction().execute((trx) => switchOff({ subject_user_id: budi } as Request, trx, siti))
    await db.updateTable('users').set({ switched_off_at: null }).where('id', '=', budi).execute()
    expect((await outcomes()).filter((outcome) => outcome === 'lapsed')).toHaveLength(1)
    await ageResets(7)
    for (const device of [waiting, open]) {
      expect(await stateOn(device)).toBe('ended')
      expect(await finish(device)).toEqual(refused('ended'))
    }
    expect(await isWarned()).toBe(false)
  })
})

test('the reset of an admin asks the related people, not the other admins alone', async () => {
  const joko = await addAbleUser(household, { role: 'reader' })
  await askFromNew()
  const asked = await db.selectFrom('access_request_people').select('user_id').execute()
  expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko].sort())
  expect(await db.selectFrom('access_requests').select('admin_decides').execute()).toEqual([{ admin_decides: false }])
})

test('approved by one and first opened on day 40, it is usable from day 47', async () => {
  await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(40)
  expect(await stateOn(device)).toBe('waits')
  await ageResets(6.9)
  expect(await stateOn(device)).toBe('waits')
  await ageResets(0.2)
  expect(await stateOn(device)).toBe('usable')
})

test('a code finds its request among three, and a wrong one counts for nothing', async () => {
  const devices = [await askFromNew(), await askFromNew(), await askFromNew()]
  for (const wrong of ['', '0000-0000', codeOf('x')])
    expect(await approve(siti, wrong)).toEqual(refused('reset.codeWrong'))
  expect(await outcomes()).toEqual([null, null, null])
  expect(await db.selectFrom('access_request_people').selectAll().where('answer', 'is not', null).execute()).toEqual([])
  await approve(siti, devices[1].code)
  expect(await stateOn(devices[1])).toBe('waits')
  expect(await stateOn(devices[0])).toBe('open')
  expect(await stateOn(devices[2])).toBe('open')
})

test('only somebody who was asked answers, for the user the code is about', async () => {
  const device = await askFromNew()
  const stranger = await addAbleUser(await addHousehold())
  const late = await addAbleUser(household)
  for (const user of [stranger, late, budi]) {
    expect(await approve(user, device.code)).toEqual(refused('requests.closed'))
    expect(await refuse(user)).toEqual(refused('requests.closed'))
  }
  for (const subject of ['x', '', siti, household])
    expect(await approve(siti, device.code, subject)).toEqual(refused('requests.closed'))
  await askFromNew('siti')
  expect(await approve(budi, device.code, siti)).toEqual(refused('reset.codeWrong'))
  expect(await stateOn(device)).toBe('open')

  newBrowser()
  for (const act of [approveReset, refuseReset])
    await expect(act(null, formOf({ user: budi, code: device.code }))).rejects.toThrow('redirect to /sign-in')
  await expect(stopReset()).rejects.toThrow('redirect to /sign-in')
})

test('the action for the other requests refuses this kind, so the code cannot be left out', async () => {
  const device = await askFromNew()
  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  for (const answer of ['approve', 'refuse'])
    expect(await as(siti, () => answerRequest(null, formOf({ request: id, answer })))).toEqual(refused('denied'))
  expect(await stateOn(device)).toBe('open')
})

test('one refusal ends it, and answers that come after find it closed', async () => {
  const joko = await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  expect(await refuse(joko)).toEqual(ok)
  expect(await outcomes()).toEqual(['refused'])
  expect(await stateOn(device)).toBe('refused')
  expect(await finish(device)).toEqual(refused('ended'))

  const next = await askFromNew()
  await refuse(joko)
  expect(await approve(siti, next.code)).toEqual(refused('requests.closed'))
  expect(await refuse(siti)).toEqual(refused('requests.closed'))
})

test("a refusal passes over one that somebody else's answer closes at that moment", async () => {
  const joko = await addAbleUser(household)
  await askFromNew()
  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  const refusing = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
    const answer = refuse(joko)
    await connectionsWait(1)
    await trx
      .updateTable('access_requests')
      .set({ closed_at: new Date(), outcome: 'refused' })
      .where('id', '=', id)
      .execute()
    return { answer }
  })
  expect(await refusing.answer).toEqual(refused('requests.closed'))
})

test('a refusal passes over one that the same person approves at that moment, and refuses the next', async () => {
  // A third person, so that one approval does not close the request.
  await addAbleUser(household)
  const first = await askFromNew()
  const second = await askFromNew()
  const { id } = await db.selectFrom('access_requests').select('id').orderBy('created_at').executeTakeFirstOrThrow()
  const refusing = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
    const answer = refuse(siti)
    await connectionsWait(1)
    await trx
      .updateTable('access_request_people')
      .set({ answer: 'approve', answered_at: new Date() })
      .where('request_id', '=', id)
      .where('user_id', '=', siti)
      .execute()
    return { answer }
  })
  expect(await refusing.answer).toEqual(ok)
  expect(await stateOn(first)).toBe('open')
  expect(await stateOn(second)).toBe('refused')
})

test.each([
  ['switched off', () => db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()],
  ['deleted', () => db.deleteFrom('users').where('id', '=', budi).execute()],
])('a reset of a user who was %s can still be refused, and the page is the only way to do it', async (_, change) => {
  await askFromNew()
  await change()
  expect(await lines()).toEqual([budi])
  expect(await refuse(siti)).toEqual(ok)
  expect(await lines()).toEqual([])
  expect(await outcomes()).toEqual(['refused'])
})

test('after the right code the line is gone, also for an older request; a newer one brings it back', async () => {
  const joko = await addAbleUser(household)
  const older = await askFromNew()
  await ageResets(1)
  const device = await askFromNew()
  expect(await lines()).toEqual([budi])
  await approve(siti, device.code)
  expect(await lines()).toEqual([])
  expect(await lines(joko)).toEqual([budi])
  await askFromNew()
  expect(await lines()).toEqual([budi])

  // The refusal also ends the older one, which the line did not count.
  expect(await stateOn(older)).toBe('open')
  await refuse(siti)
  expect(await stateOn(older)).toBe('refused')
  expect(await stateOn(device)).toBe('open')
})

test('there is one line for each user, and an approval of another kind does not hide it', async () => {
  const joko = await addAbleUser(household, { username: 'joko' })
  await askFromNew()
  await askFromNew()
  await askFromNew('joko')
  expect((await lines()).sort()).toEqual([budi, joko].sort())
  const { id } = await db
    .insertInto('access_requests')
    .values({ kind: 'user_off', subject_user_id: budi, proposer_user_id: joko })
    .returning('id')
    .executeTakeFirstOrThrow()
  const given = { request_id: id, user_id: siti, answer: 'approve', answered_at: new Date() }
  await db.insertInto('access_request_people').values(given).execute()
  expect(await lines()).toContain(budi)
})

test('when everybody who was asked is switched off it lapses, and is never approved', async () => {
  const joko = await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', 'in', [siti, joko]).execute()
  await ageResets(15)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await outcomes()).toEqual(['lapsed'])
})

test('with nobody signed in, the page itself settles what is due', async () => {
  const device = await askFromNew()
  await ageResets(13.9)
  expect(await stateOn(device)).toBe('open')
  await ageResets(1.1)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await outcomes()).toEqual(['lapsed'])
  await ageResets(30)
  expect(await stateOn(device)).toBe('ended')
})

test('a refused one says so until day 14, and from then on that it was not approved', async () => {
  const device = await askFromNew()
  await refuse(siti)
  await ageResets(5)
  on(device)
  expect(await deviceReset()).toEqual({ state: 'refused' })
  await ageResets(10)
  expect(await stateOn(device)).toBe('unanswered')
  await ageResets(28)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await isWarned()).toBe(true)
  await ageResets(2)
  expect(await stateOn(device)).toBe('ended')
  expect(await isWarned()).toBe(false)
})

test('finishing needs the cookie, works once and within 7 days, and ends whatever the old sign-in opened', async () => {
  const joko = await addAbleUser(household)
  const first = await askFromNew()
  const second = await askFromNew()
  const third = await askFromNew()
  for (const user of [siti, joko]) for (const { code } of [first, second]) await approve(user, code)
  await ageResets(7)
  await signInAs(budi)
  const old = cookieOf('session')!.value
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: 'unknown', attempts: 5 }).execute()
  const code = { setup_code_hash: Buffer.from('x'), setup_code_expires_at: new Date() }
  await db.updateTable('users').set(code).where('id', '=', budi).execute()

  expect(await finish(undefined)).toEqual(refused('ended'))
  expect(await finish(third)).toEqual(refused('ended'))
  expect((await userRow()).password_hash).toBe('set')

  on(first)
  setCookie('locale', 'zh')
  const key = newKey()
  const step = stepAt()
  const fields = { password, repeatPassword: password, key: toBase32(key), code: codeAt(key, step) }
  await expect(finishReset(null, formOf(fields))).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ id: budi, locale: 'en' })
  expect(cookieOf('locale')?.value).toBe('en')
  expect(cookieOf('reset')).toMatchObject({ value: '', options: { path: '/sign-in', maxAge: 0 } })

  const user = await userRow()
  expect(user).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, totp_last_step: String(step) })
  expect(user.password_hash).toMatch(/^scrypt\$17\$/)
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sessions').select('user_id').where('user_id', '=', budi).execute()).toHaveLength(1)
  setCookie('session', old)
  expect(await currentUser()).toBeNull()

  for (const device of [first, second, third]) {
    expect(await stateOn(device)).toBe('ended')
    expect(await finish(device)).toEqual(refused('ended'))
  }
  expect((await outcomes()).sort()).toEqual(['done', 'done', 'withdrawn'])
  expect(await events('reset_used')).toEqual([['reset_used', budi, budi]])
})

test('an approved one is lost after 7 days of use', async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(13.9)
  expect(await stateOn(device)).toBe('usable')
  await ageResets(0.2)
  expect(await stateOn(device)).toBe('ended')
  expect(await finish(device)).toEqual(refused('ended'))
  expect(await isWarned()).toBe(false)
})

const usableOne = async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(7)
  return device
}

test.each([
  ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
  ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ['a wrong code', { code: 'abcdef' }, 'codeWrong'],
  ['a malformed key', { key: 'A' }, 'codeWrong'],
])('finishing refuses %s and uses nothing up', async (_, more, error) => {
  const device = await usableOne()
  const before = await userRow()
  expect(await finish(device, more)).toEqual(refused(error))
  expect(await userRow()).toEqual(before)
  expect(await stateOn(device)).toBe('usable')
})

test('sent twice at once, one gets through', async () => {
  const device = await usableOne()
  const both = await Promise.allSettled([finish(device), finish(device)])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'fulfilled')).toMatchObject({ value: refused('ended') })
  expect(await events('reset_used')).toHaveLength(1)
})

test.each([
  ['stopped', () => db.updateTable('access_resets').set({ ended_at: new Date() }).execute()],
  ['switched off', () => db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()],
  ['deleted', () => db.deleteFrom('users').where('id', '=', budi).execute()],
])('%s while the password is hashed, it changes nothing', async (what, change) => {
  const device = await usableOne()
  vi.mocked(hashPassword).mockImplementationOnce(async () => {
    await change()
    return 'new'
  })
  expect(await finish(device)).toEqual(refused('ended'))
  if (what !== 'deleted') expect((await userRow()).password_hash).toBe('set')
  expect(await db.selectFrom('sessions').selectAll().where('user_id', '=', budi).execute()).toEqual([])
})

test('an approval and a stop at the same moment do not block each other, and the stop holds', async () => {
  const device = await askFromNew()
  // Both wait for the request, so they go on at the same moment, the approval first.
  const both = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('access_requests').select('id').forUpdate().execute()
    const approving = approve(siti, device.code)
    await connectionsWait(1)
    const stopping = stop()
    await connectionsWait(2)
    return { approving, stopping }
  })
  expect(await both.approving).toEqual(ok)
  expect(await both.stopping).toEqual(ok)
  expect(await outcomes()).toEqual(['done'])
  expect(await stateOn(device)).toBe('ended')
  expect(await events('reset_stopped')).toHaveLength(1)
})

test.each([
  ['the approval', 'done', 'waits', ok],
  ['starting again', 'withdrawn', 'ended', refused('requests.closed')],
])(
  'of an approval and starting again at the same moment the first one holds: %s',
  async (first, end, state, answer) => {
    const device = await askFromNew()
    const acts = [() => approve(siti, device.code), () => (on(device), startAgain())]
    if (first === 'starting again') acts.reverse()
    const both = await db.transaction().execute(async (trx) => {
      await trx.selectFrom('access_requests').select('id').forUpdate().execute()
      const one = acts[0]()
      await connectionsWait(1)
      const two = acts[1]()
      await connectionsWait(2)
      return { all: Promise.all([one, two]) }
    })
    expect(await both.all).toContainEqual(answer)
    expect(await outcomes()).toEqual([end])
    expect(await stateOn(device)).toBe(state)
  }
)

test('the user stops it while it is open, after an approval, and after it ended without one', async () => {
  const open = await askFromNew()
  expect(await isWarned()).toBe(true)
  expect(await stop()).toEqual(ok)
  expect(await outcomes()).toEqual(['objected'])
  expect(await stateOn(open)).toBe('ended')
  expect(await isWarned()).toBe(false)

  const approved = await askFromNew()
  await approve(siti, approved.code)
  expect(await isWarned()).toBe(true)
  await stop()
  await ageResets(7)
  expect(await stateOn(approved)).toBe('ended')
  expect(await finish(approved)).toEqual(refused('ended'))

  const silent = await askFromNew()
  const denied = await askFromNew()
  await db
    .updateTable('access_requests')
    .set({ closed_at: new Date(), outcome: 'refused' })
    .where('closed_at', 'is', null)
    .where('id', '=', (eb) =>
      eb.selectFrom('access_resets').select('request_id').where('code_hash', '=', hashSetupCode(denied.code))
    )
    .execute()
  await ageResets(20)
  expect(await stateOn(silent)).toBe('unanswered')
  expect(await stateOn(denied)).toBe('unanswered')
  await stop()
  for (const device of [silent, denied]) expect(await stateOn(device)).toBe('ended')
  expect(await isWarned()).toBe(false)
  expect(await events('reset_stopped')).toEqual(Array(4).fill(['reset_stopped', budi, budi]))
})

test("stopping touches nobody else's reset", async () => {
  const theirs = await askFromNew('siti')
  await askFromNew()
  await stop()
  expect(await stateOn(theirs)).toBe('open')
  expect(await isWarned(siti)).toBe(true)
})

test('a user who is switched off meanwhile finds it ended, open or approved', async () => {
  const open = await askFromNew()
  const approved = await usableOne()
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
  expect(await stateOn(open)).toBe('ended')
  expect(await stateOn(approved)).toBe('ended')
  expect(await finish(approved)).toEqual(refused('ended'))
})
