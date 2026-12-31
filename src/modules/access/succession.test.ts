import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied, can, currentUser } from './check'
import { proposeSwitch } from './request-kinds'
import { answer, settle } from './requests'
import { handOver, nameSuccessor } from './succession'
import {
  addAbleUser,
  addAdminWhoIsAway,
  addGrant,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  passDays,
  signInAs,
} from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let elsewhere: string
let budi: string
let siti: string
let jauh: string

beforeAll(async () => {
  await sql`create table test_accounts (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid references users,
    opened_by uuid references users
  )`.execute(db)
})
afterAll(async () => {
  await sql`drop table test_accounts`.execute(db)
})
beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi' })
  siti = await addAbleUser(household, { username: 'siti' })
  jauh = await addAbleUser(elsewhere, { username: 'jauh' })
  await signInAs(budi)
})

const key = (name: string) => ({ key: name })
const atOnce = { ok: true, done: true }
const waits = { ok: true, done: false }

const setSuccessor = (user: string, successor_user_id: string) =>
  db.updateTable('users').set({ successor_user_id }).where('id', '=', user).execute()
const taxpayer = (id: string) =>
  db
    .selectFrom('taxpayers')
    .select(['keeper_user_id as keeper', 'household_id as household', 'is_self'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow()
const keeperOf = async (id: string) => (await taxpayer(id)).keeper
const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
const events = async (kind: string) =>
  db
    .selectFrom('access_events')
    .select(['actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .where('kind', '=', kind)
    .orderBy('id')
    .execute()

/** Siti is switched off 60 days after Budi asked, because nobody else is there. */
async function sitiGoes() {
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  await passDays(60)
  await settle()
}

test('names an able user of any household as successor, and changes it at any time', async () => {
  await nameSuccessor(' JAUH ')
  await nameSuccessor('siti')
  expect((await user(budi))!.successor_user_id).toBe(siti)
  expect(await events('successor_named')).toEqual(
    [jauh, siti].map((successor) => ({ actor: budi, subject: budi, detail: { successor } }))
  )
  await addUser(household, { username: 'baru' })
  await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
  for (const name of ['baru', 'pergi', 'nobody', ''])
    await expect(nameSuccessor(name)).rejects.toMatchObject(key('users.notFound'))
  await expect(nameSuccessor('budi')).rejects.toMatchObject(key('users.self'))
})

test('a user without records is deleted, with their sessions', async () => {
  await signInAs(siti)
  await signInAs(budi)
  await sitiGoes()
  expect(await user(siti)).toBeUndefined()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).not.toEqual([])
  expect(await events('user_deleted')).toEqual([{ actor: null, subject: siti, detail: { household } }])
})

test('a user with records is switched off, and the successor gets what they kept and owned', async () => {
  await signInAs(siti)
  await signInAs(budi)
  await setSuccessor(siti, jauh)
  const self = await addTaxpayerOf(siti, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const shop = await addTaxpayerOf(siti, elsewhere)
  const other = await addTaxpayerOf(budi, household)
  const { rows: accounts } = await sql<{ id: string }>`
    insert into test_accounts (owner_user_id, opened_by) values (${siti}, ${siti}), (${budi}, ${siti}) returning id
  `.execute(db)

  await sitiGoes()
  expect((await user(siti))!.switched_off_at).not.toBeNull()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
  expect(await taxpayer(self)).toEqual({ keeper: jauh, household, is_self: false })
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household: elsewhere, is_self: false })
  expect(await keeperOf(other)).toBe(budi)
  const { rows } =
    await sql`select owner_user_id as owner, opened_by from test_accounts order by owner_user_id = ${jauh} desc`.execute(
      db
    )
  expect(rows).toEqual([
    { owner: jauh, opened_by: siti },
    { owner: budi, opened_by: siti },
  ])

  const taken = await events('taken_over')
  expect(taken).toHaveLength(3)
  expect(taken).toEqual(
    expect.arrayContaining(
      [{ taxpayer: self }, { taxpayer: shop }, { table: 'test_accounts', record: accounts[0].id }].map((detail) => ({
        actor: null,
        subject: jauh,
        detail: { from: siti, ...detail },
      }))
    )
  )
})

test('the chain of successors goes on past those who are not able, and not around a circle', async () => {
  const shop = await addTaxpayerOf(siti, household)
  const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: null })
  const cleared = await addUser(elsewhere)
  await setSuccessor(siti, gone)
  await setSuccessor(gone, cleared)
  await setSuccessor(cleared, siti)
  await sitiGoes()
  expect((await user(siti))!.switched_off_at).not.toBeNull()
  expect(await keeperOf(shop)).toBe(siti)
  expect(await events('taken_over')).toEqual([])

  await setSuccessor(cleared, jauh)
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  await sitiGoes()
  expect(await keeperOf(shop)).toBe(jauh)
})

test('without a successor the books stay with the user who was switched off', async () => {
  const shop = await addTaxpayerOf(siti, household)
  await sitiGoes()
  expect(await keeperOf(shop)).toBe(siti)
})

describe('when the only admin of a household is switched off', () => {
  const role = async (id: string) => (await user(id))?.role
  let ari: string
  beforeEach(async () => {
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
    ari = await addAbleUser(household, { role: 'reader' })
  })
  // Ari and Budi are both there, so Ari is asked and answers, and the 14 days pass.
  async function sitiIsSwitchedOff() {
    await proposeSwitch('siti', 'off')
    const [{ id }] = await requests()
    await signInAs(ari)
    await answer(id, 'approve')
    await passDays(14)
    await settle()
  }
  const after = () => ({ household, role: 'admin', after: siti })

  test.each(['switched off', 'deleted'])(
    'the heir of the household becomes one, also when the user is %s',
    async (how) => {
      if (how === 'switched off') await addTaxpayerOf(siti, household)
      await setSuccessor(siti, ari)
      await sitiIsSwitchedOff()
      expect((await user(siti)) === undefined).toBe(how === 'deleted')
      expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
      expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
    }
  )

  test('the heir becomes one also when the only admin could not sign in at the end', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
    await sitiIsSwitchedOff()
    expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
  })

  test('nobody becomes one while another admin is there whose sign-in is being set up again too', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
    const away = await addAdminWhoIsAway(household)
    await sitiIsSwitchedOff()
    await signInAs(budi)
    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
    expect(await user(siti)).toBeUndefined()
    expect([await role(ari), await role(away)]).toEqual(['reader', 'admin'])
    expect(await events('role_set')).toEqual([])
  })

  test('the heir and not the one longest there becomes one when the other admin has never set up', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
    await addUser(household, { added_by: budi, ...code })
    await sitiIsSwitchedOff()
    await signInAs(budi)
    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
    expect(await role(ari)).toBe('admin')
    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
  })

  test('the heir and not the one longest there becomes one when the other admin is switched off', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
    await addUser(household, { switched_off_at: new Date() })
    await sitiIsSwitchedOff()
    expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
  })

  test('the one longest there and not the heir becomes one after a member who could not sign in', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ password_hash: null, role: 'manager' }).where('id', '=', siti).execute()
    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
    await addUser(household, { added_by: budi, ...code })
    await sitiIsSwitchedOff()
    expect([await role(ari), await role(budi)]).toEqual(['reader', 'admin'])
    const detail = { household, role: 'admin', longest: true }
    expect(await events('role_set')).toEqual([{ actor: null, subject: budi, detail }])
  })

  test('the heir is the first able user along the chain', async () => {
    const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: ari })
    await setSuccessor(siti, gone)
    await sitiIsSwitchedOff()
    expect(await role(ari)).toBe('admin')
  })

  test.each(['of another household', 'none'])(
    'with an heir %s the one longest in each household without an admin becomes one',
    async (heir) => {
      const shop = await addTaxpayerOf(siti, household)
      if (heir !== 'none') await setSuccessor(siti, jauh)
      await db.updateTable('users').set({ role: 'reader' }).where('id', '=', jauh).execute()
      await sitiIsSwitchedOff()
      expect((await user(siti))!.switched_off_at).not.toBeNull()
      expect(await keeperOf(shop)).toBe(heir === 'none' ? siti : jauh)
      expect([await role(ari), await role(budi), await role(jauh)]).toEqual(['reader', 'admin', 'admin'])
      const detail = { role: 'admin', longest: true }
      // The other household had no admin from the start.
      expect(await events('role_set')).toEqual([
        { actor: null, subject: jauh, detail: { household: elsewhere, ...detail } },
        { actor: null, subject: budi, detail: { household, ...detail } },
      ])
    }
  )

  test('with a second admin, or for a user who is none, no role changes', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
    await sitiIsSwitchedOff()
    expect(await role(ari)).toBe('reader')
    expect(await events('role_set')).toEqual([])
  })

  test('a second admin who gives up the role at that moment is not counted', async () => {
    await setSuccessor(siti, ari)
    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
    let switching
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
      await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
      switching = sitiIsSwitchedOff()
      // Without the lock it would end here, having counted Budi.
      await Promise.race([switching, connectionsWait(1)])
    })
    await switching
    expect(await user(siti)).toBeUndefined()
    expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
  })
})

test('an heir who is switched off at that moment is passed over', async () => {
  const shop = await addTaxpayerOf(siti, household)
  const heir = await addAbleUser(elsewhere, { successor_user_id: jauh })
  await setSuccessor(siti, heir)
  await proposeSwitch('siti', 'off')
  await passDays(60)

  let settling
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', heir).execute()
    settling = settle()
    await connectionsWait(1)
  })
  await settling
  expect(await keeperOf(shop)).toBe(jauh)
})

test('within the household a taxpayer is handed over at once, and the old keeper keeps what their role gives', async () => {
  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', budi).execute()
  const shop = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  await addGrant({ to_user_id: jauh, given_by: budi, taxpayer_id: shop }, ['access.taxpayer.view'])
  // The id is stored in lower case, also when the form spells it in capitals.
  expect(await handOver(shop.toUpperCase(), ' Siti ', false)).toEqual(atOnce)
  expect(await taxpayer(shop)).toEqual({ keeper: siti, household, is_self: false })
  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(true)
  expect(await can('books.entry.create', { taxpayer: shop })).toBe(false)
  expect(await requests()).toEqual([])
  expect(await events('taxpayer_handed_over')).toEqual([
    { actor: budi, subject: siti, detail: { taxpayer: shop, from: budi } },
  ])
  await signInAs(jauh)
  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(true)
})

test('to another household it waits for the approvals, and the new keeper is not asked', async () => {
  // The new keeper's household comes from the giver's, so they are related.
  await db.updateTable('households').set({ parent_id: household }).where('id', '=', elsewhere).execute()
  const shop = await addTaxpayerOf(budi, household)
  expect(await handOver(shop, 'jauh', true)).toEqual(waits)
  const [request] = await requests()
  expect(request).toMatchObject({
    subject_user_id: jauh,
    household_id: elsewhere,
    once: shop,
    detail: { username: 'jauh', household: 'Rumah Contoh', taxpayer: shop, own: true },
  })
  expect(await db.selectFrom('access_request_people').select('user_id').execute()).toEqual([{ user_id: siti }])
  expect(await keeperOf(shop)).toBe(budi)

  await signInAs(siti)
  await answer(request.id, 'approve')
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household: elsewhere, is_self: true })
})

test('a new keeper who moves to another household at that moment does not get it without approval', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const ani = await addAbleUser(household)
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ household_id: elsewhere }).where('id', '=', siti).execute()
    handing = handOver(shop, 'siti', false)
    await connectionsWait(1)
  })
  expect(await handing).toEqual(waits)
  expect(await db.selectFrom('access_request_people').select('user_id').execute()).toEqual([{ user_id: ani }])
  expect(await keeperOf(shop)).toBe(budi)
})

test('a keeper who moves to another household at that moment needs approval for the household they left', async () => {
  const own = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ household_id: elsewhere }).where('id', '=', budi).execute()
    await trx.updateTable('taxpayers').set({ household_id: elsewhere }).where('id', '=', own).execute()
    handing = handOver(own, 'siti', false)
    await connectionsWait(1)
  })
  expect(await handing).toEqual(waits)
  expect(await keeperOf(own)).toBe(budi)
})

test('a keeper who is switched off at that moment hands nothing over, with nobody to ask too', async () => {
  await db.deleteFrom('users').where('id', '=', siti).execute()
  const shop = await addTaxpayerOf(budi, household)
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
    // Holds up a hand-over that does not look at the keeper's row.
    await trx.selectFrom('users').select('id').where('id', '=', jauh).forUpdate().execute()
    handing = handOver(shop, 'jauh', false).catch((error) => error)
    await connectionsWait(1)
  })
  expect(await handing).toBeInstanceOf(AccessDenied)
  expect(await keeperOf(shop)).toBe(budi)
})

test('when only the new keeper is related, the keeper hands over alone', async () => {
  await db.deleteFrom('users').where('id', '=', siti).execute()
  await db.updateTable('households').set({ parent_id: household }).where('id', '=', elsewhere).execute()
  const shop = await addTaxpayerOf(budi, household)
  expect(await handOver(shop, 'jauh', false)).toEqual(atOnce)
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household, is_self: false })
  expect(await requests()).toEqual([])
  expect(await events('taxpayer_handed_over')).toEqual([
    { actor: budi, subject: jauh, detail: { taxpayer: shop, from: budi } },
  ])
})

test('related people who are switched off or never set up cannot approve, so the keeper hands over alone', async () => {
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
  await addUser(household)
  const own = await addTaxpayerOf(budi, household)
  expect(await handOver(own, 'jauh', true)).toEqual(atOnce)
  expect(await taxpayer(own)).toEqual({ keeper: jauh, household: elsewhere, is_self: true })
  expect(await requests()).toEqual([])
})

test('a hand-over is refused to anyone but the keeper, for a bad name, a business and a second own record', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const theirs = await addTaxpayerOf(siti, household)
  await addUser(household, { username: 'baru' })
  for (const id of [theirs, randomUUID(), 'x'])
    await expect(handOver(id, 'nobody', false)).rejects.toThrow(AccessDenied)
  for (const name of ['nobody', 'baru'])
    await expect(handOver(shop, name, false)).rejects.toMatchObject(key('users.notFound'))
  await expect(handOver(shop, 'budi', false)).rejects.toMatchObject(key('users.self'))

  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', theirs).execute()
  await expect(handOver(shop, 'siti', true)).rejects.toMatchObject(key('handOver.hasOwn'))
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', shop).execute()
  await expect(handOver(shop, 'siti', true)).rejects.toThrow(AccessDenied)
  expect(await keeperOf(shop)).toBe(budi)
  newBrowser()
  await expect(handOver(shop, 'siti', false)).rejects.toThrow('redirect to /sign-in')
})

test("the keeper's own open request is in the way, and one of a former keeper is not", async () => {
  const shop = await addTaxpayerOf(budi, household)
  await handOver(shop, 'jauh', false)
  await expect(handOver(shop, 'siti', false)).rejects.toMatchObject(key('users.alreadyOpen'))
  expect(await keeperOf(shop)).toBe(budi)

  await db.updateTable('taxpayers').set({ keeper_user_id: siti }).execute()
  await signInAs(siti)
  expect(await handOver(shop, 'budi', false)).toEqual(atOnce)
  expect((await requests()).map(({ outcome }) => outcome)).toEqual(['lapsed'])
})

test('somebody who is no longer the keeper is denied, and the request of the present one stands', async () => {
  const shop = await addTaxpayerOf(siti, household)
  await signInAs(siti)
  await handOver(shop, 'jauh', false)
  await signInAs(budi)
  await expect(handOver(shop, 'siti', false)).rejects.toThrow(AccessDenied)
  expect((await requests()).map(({ outcome }) => outcome)).toEqual([null])
})

test.each([
  ['the taxpayer has another keeper', () => db.updateTable('taxpayers').set({ keeper_user_id: siti })],
  [
    'the new keeper is not able',
    () => db.updateTable('users').set({ password_hash: null }).where('username', '=', 'jauh'),
  ],
])('an approved hand-over lapses when %s', async (_, meanwhile) => {
  const shop = await addTaxpayerOf(budi, household)
  await handOver(shop, 'jauh', false)
  await meanwhile().execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
  expect(await keeperOf(shop)).not.toBe(jauh)
})

test('an approved hand-over of an own record lapses when the new keeper has one by then', async () => {
  const own = await addTaxpayerOf(budi, household)
  await handOver(own, 'jauh', true)
  const theirs = await addTaxpayerOf(jauh, elsewhere)
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', theirs).execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
})
