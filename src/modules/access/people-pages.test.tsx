import { Notices } from '@/app/(app)/@notices/notices'
import NewHouseholdPage from '@/app/(app)/households/new/page'
import PeoplePage from '@/app/(app)/households/people/page'
import RequestsPage from '@/app/(app)/households/requests/page'
import TaxpayerKeeperPage from '@/app/(app)/households/taxpayers/[id]/keeper/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { sql } from 'kysely'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { writeEvent } from './events'
import { givenAccounts } from './people-data'
import {
  proposeDeletion,
  proposeJoin,
  proposeRoleTake,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, object, settle } from './requests'
import { setRole } from './roles'
import { removeAdmin } from './server'
import { handOver, nameSuccessor } from './succession'
import {
  addAbleUser,
  addHousehold,
  addTaxpayerOf,
  addUser,
  newBrowser,
  passDays,
  signInAs,
  withoutAbleAdmin,
} from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))

let household: string
let elsewhere: string
let budi: string
let siti: string
let jauh: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  jauh = await addAbleUser(elsewhere, { username: 'jauh', display_name: 'Orang Jauh' })
  await signInAs(budi)
})

async function html(content: React.ReactNode | Promise<React.ReactNode>) {
  const page = await content
  const text = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {page}
    </NextIntlClientProvider>
  )
  return text.replaceAll('&#x27;', "'").replaceAll('<!-- -->', '')
}
const keeperPage = (id: string) => html(TaxpayerKeeperPage({ params: Promise.resolve({ id }) }))
const requestsAs = async (user: string) => {
  await signInAs(user)
  return html(RequestsPage())
}
/** The part of the page under one of its lists. */
function listed(page: string, name: string) {
  const label = `aria-label="${name}"`
  expect(page).toContain(label)
  return page.split(label)[1].split('</section>')[0]
}
const DAY = 24 * 60 * 60 * 1000
const dayIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

test('the people page shows the household, what the user keeps anywhere, and both sides of succession', async () => {
  await addUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
  const shop = await addTaxpayerOf(budi, elsewhere, 'Toko Contoh')
  await addTaxpayerOf(siti, household, 'Rahasia Contoh')
  await db.updateTable('users').set({ successor_user_id: budi }).where('id', '=', jauh).execute()

  const before = await html(PeoplePage())
  expect(before).toContain('None named')
  expect(before).toContain('You are the successor of')
  expect(before).toContain('Orang Jauh')
  expect(before).toContain('<option value="siti">Siti Contoh</option>')
  expect(before).toContain('Switched off')
  expect(before).toContain('Tidak Aktif (pergi)')
  expect(before).not.toContain('Rahasia Contoh')
  expect(before).not.toContain('Empty households')
  const kept = listed(before, 'Taxpayers you keep')
  expect(kept).toContain('Toko Contoh</strong> · Rumah Jauh')
  expect(kept).toContain('aria-label="Toko Contoh"')
  for (const page of ['access', 'keeper']) expect(kept).toContain(`href="/households/taxpayers/${shop}/${page}"`)

  await nameSuccessor('siti')
  expect(await html(PeoplePage())).not.toContain('None named')
})

test('the people page shows the role of each user, and the choices to an admin only', async () => {
  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', siti).execute()
  await addAbleUser(household, { display_name: 'Rini Contoh' })
  await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
  const roles = async () => listed(await html(PeoplePage()), 'Roles')
  const forms = (part: string) => [...part.matchAll(/<select[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)

  const own = await roles()
  for (const text of [
    'Budi Contoh</strong> · Admin',
    'Rini Contoh</strong> · Admin',
    'Siti Contoh</strong> · Member, reads only',
  ])
    expect(own).toContain(text)
  for (const text of ['Tidak Aktif', 'Orang Jauh']) expect(own).not.toContain(text)
  // Nobody sets the role of another admin.
  expect(forms(own)).toEqual(['Role of Budi Contoh', 'Role of Siti Contoh'])
  expect(own.split('Role of Siti Contoh').at(-1)).toMatch(/<option value="reader" selected="">/)

  await setRole(budi, 'reader')
  const given = await roles()
  expect(given).toContain('Budi Contoh</strong> · Member, reads only')
  expect(given).not.toContain('<form')

  await signInAs(siti)
  const theirs = await roles()
  expect(theirs).toContain('Rini Contoh</strong> · Admin')
  expect(theirs).not.toContain('<form')
})

test('an admin adds a user alone, the others do not, and where no admin can act everybody proposes', async () => {
  const HINT = "Adding a member and switching one off or on is done by the household's admin."
  const joko = await addAbleUser(household, { role: 'manager' })
  const own = await html(PeoplePage())
  expect(own).toMatch(/aria-label="Add a user".*>Add<\/button>/)
  expect(own).not.toContain('Propose</button>')
  expect(own).not.toContain(HINT)

  await signInAs(joko)
  const theirs = await html(PeoplePage())
  expect(theirs).not.toContain('Add a user')
  expect(theirs).toContain(HINT)
  // Steps against an admin are still theirs to propose.
  for (const page of [own, theirs]) for (const to of ['off', 'on', 'take']) expect(page).toContain(`value="${to}"`)
  expect(theirs).toContain('Take the admin role away')

  // An admin who cannot sign in does not count.
  await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [budi, siti]).execute()
  const alone = await html(PeoplePage())
  expect(alone).toMatch(/aria-label="Add a user".*>Propose<\/button>/)
  expect(alone).not.toContain(HINT)
})

test('after a move, the own record and the one left behind are both listed with their households', async () => {
  const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', self).execute()
  await addTaxpayerOf(budi, household, 'Toko Contoh')
  await startHousehold('Rumah Baru', 'ID')
  const kept = listed(await html(PeoplePage()), 'Taxpayers you keep')
  expect(kept).toContain('Budi Contoh</strong> · Rumah Baru')
  expect(kept).toContain('Toko Contoh</strong> · Rumah Contoh')
})

test('an empty household is listed by its day and not by its name, for the people related to it', async () => {
  const empty = await addHousehold(household)
  await db
    .updateTable('households')
    .set({ name: 'Rumah Kosong', created_at: '2026-03-04T23:30:00Z' })
    .where('id', '=', empty)
    .execute()
  const page = await html(PeoplePage())
  expect(page).toContain('Started on 2026-03-04')
  expect(page).toContain(`name="household" value="${empty}"`)
  expect(page).not.toContain('Rumah Kosong')
  expect(page.match(/name="household"/g)).toHaveLength(1)
  await signInAs(jauh)
  expect(await html(PeoplePage())).not.toContain('Started on')

  await addUser(empty)
  await signInAs(budi)
  expect(await html(PeoplePage())).not.toContain('Empty households')
})

test('switching somebody off, as the proposer, the person and the people asked read it', async () => {
  await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh' })
  await proposeSwitch('siti', 'off')
  const joko = (await db.selectFrom('users').select('id').where('username', '=', 'joko').executeTakeFirstOrThrow()).id

  const own = await requestsAs(budi)
  expect(own).toContain('Budi Contoh wants to switch off Siti Contoh (siti).')
  expect(own).toContain('Withdraw')
  expect(own).not.toContain('Rumah Contoh')

  const theirs = await requestsAs(siti)
  expect(listed(theirs, 'About you')).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
  expect(theirs).toContain('Your objection stops this request at once.')
  expect(theirs).not.toContain('There is nobody else')
  expect(theirs).toContain('I object')

  const asked = listed(await requestsAs(joko), 'Waiting for your answer')
  expect(asked).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
  expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
  expect(asked).toContain('Approve')

  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  await signInAs(siti)
  await object(id)
  for (const user of [siti, joko, budi]) expect(await requestsAs(user)).not.toContain('wants to switch off')
})

test('taking the admin role away, as the person and the people asked read it', async () => {
  const joko = await addAbleUser(household, { role: 'reader' })
  await proposeRoleTake('siti')
  const text = 'Budi Contoh wants to take the admin role away from Siti Contoh (siti)'
  expect(await requestsAs(budi)).toContain(`${text}.`)
  const theirs = listed(await requestsAs(siti), 'About you')
  expect(theirs).toContain(`${text} of Rumah Contoh.`)
  expect(theirs).toContain('Your objection stops this request at once.')
  expect(theirs).toContain('I object')
  const bars = await html(Notices())
  expect(bars).toMatch(/<a [^>]*bg-red-500[^>]*>Somebody has asked to take your admin role away\./)
  expect(bars).not.toContain('switch your account off')
  expect(listed(await requestsAs(joko), 'Waiting for your answer')).toContain(`${text} of Rumah Contoh.`)
  expect(await html(Notices())).not.toContain('admin role')

  await passDays(20)
  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
})

test('the requests page has an empty place for a refusal above its lists and outside every form', async () => {
  await proposeSwitch('siti', 'off')
  const page = await html(RequestsPage())
  expect(page).toContain('<form')
  const above = page.split('<section')[0]
  expect(above).toMatch(/<p role="alert"[^>]*><\/p>$/)
  expect(above).not.toContain('<form')
})

test('without anybody to ask, and after 14 days of silence, it tells the 60th day', async () => {
  await proposeSwitch('siti', 'off')
  const alone = await requestsAs(siti)
  expect(alone).toContain('There is nobody else who can approve. Your objection stops this request at once.')
  expect(alone).toContain(`There is nobody else who can approve. It takes effect on ${dayIn(60)} unless`)

  await db.deleteFrom('access_requests').execute()
  const joko = await addAbleUser(household)
  await signInAs(budi)
  await proposeSwitch('siti', 'off')
  await passDays(20)
  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
})

test('a request that time will not carry out promises no day when nobody is left to answer', async () => {
  await withoutAbleAdmin()
  await proposeUser('Ari Contoh', 'ari')
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  const page = await html(RequestsPage())
  expect(page).toContain('wants to add Ari Contoh')
  expect(page).not.toMatch(/takes effect|Until/)
})

test('who asks to join reads the name they typed, and the people asked read the household', async () => {
  await addAbleUser(elsewhere)
  await proposeJoin('jauh')
  const own = await html(RequestsPage())
  expect(own).toContain('You want to move into the household of jauh.')
  expect(own).not.toContain('Rumah Jauh')
  const asked = listed(await requestsAs(jauh), 'Waiting for your answer')
  expect(asked).toContain('Budi Contoh wants to move into Rumah Jauh.')
  // Of two admins one is enough.
  expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
})

test('deleting an empty household names it for the people asked only', async () => {
  const empty = await addHousehold(household)
  await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', empty).execute()
  await proposeDeletion(empty)
  const own = await html(RequestsPage())
  expect(own).toContain('Budi Contoh wants to delete an empty household.')
  expect(own).not.toContain('Rumah Kosong')
  expect(await requestsAs(siti)).toContain('Budi Contoh wants to delete the household Rumah Kosong.')
})

test('a hand-over names who gives and who receives, never the taxpayer', async () => {
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')
  await handOver(shop, 'jauh', false)
  const text = 'Budi Contoh wants to hand books they keep over to Orang Jauh (jauh) in'
  expect(await requestsAs(budi)).toContain(`${text} another household.`)
  const asked = await requestsAs(siti)
  expect(asked).toContain(`${text} the household Rumah Jauh.`)
  expect(asked).not.toContain('Toko Contoh')
  const receiver = listed(await requestsAs(jauh), 'About you')
  expect(receiver).toContain(`${text} the household Rumah Jauh.`)
  expect(receiver).not.toContain('<button')
})

test('switching on again names the household for the people asked', async () => {
  await addAbleUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await proposeSwitch('pergi', 'on')
  expect(await html(RequestsPage())).toContain('Budi Contoh wants to switch Tidak Aktif (pergi) on again.')
  expect(await requestsAs(siti)).toContain('wants to switch Tidak Aktif (pergi) of Rumah Contoh on again.')
})

test('an answered request leaves the list and the count, and a new user gets a button for the code', async () => {
  await withoutAbleAdmin()
  await proposeUser('Ari Contoh', 'ari')
  const asked = await requestsAs(siti)
  expect(asked).toContain('Budi Contoh wants to add Ari Contoh (ari) to Rumah Contoh.')
  expect(await html(Notices())).toContain('1 request waits for your answer.')
  await answer((await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()).id, 'approve')
  expect(listed(await html(RequestsPage()), 'Waiting for your answer')).toContain('No requests.')
  expect(await html(Notices())).not.toContain('for your answer')

  await passDays(14)
  await settle()
  const own = await requestsAs(budi)
  expect(own).toContain('Ari Contoh</strong> (ari)')
  expect(own).toContain('Make a setup code')
})

test('the bars: each when it has something to say, the one about being switched off first and in red', async () => {
  expect(await html(Notices())).toContain('You have no successor. Name one now.')
  await nameSuccessor('siti')
  expect(await html(Notices())).toBe('')
  // A successor who is not able does not count as one.
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  expect(await html(Notices())).toContain('You have no successor.')
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', siti).execute()

  await withoutAbleAdmin()
  await signInAs(siti)
  await proposeSwitch('budi', 'off')
  await proposeUser('Ari Contoh', 'ari')
  await proposeUser('Tuti Contoh', 'tuti')
  await signInAs(budi)
  const bars = await html(Notices())
  expect(bars.match(/<a /g)).toHaveLength(2)
  expect(bars.indexOf('Somebody has asked to switch your account off.')).toBeLessThan(
    bars.indexOf('2 requests wait for your answer.')
  )
  expect(bars.match(/bg-red-500/g)).toHaveLength(2)

  // The one about a new admin stands between them.
  await db.updateTable('users').set({ role: 'manager' }).where('role', '=', 'admin').execute()
  const texts = [...(await html(Notices())).matchAll(/<a [^>]*>([^<]*)/g)].map(([, text]) => text)
  expect(texts).toEqual([
    expect.stringContaining('switch your account off'),
    expect.stringContaining('You are now an admin'),
    expect.stringContaining('2 requests wait'),
  ])
})

test('the bar about a new admin: for them and for their household, for 30 days and while they are one', async () => {
  const why = (who: string) =>
    `of your household: it had none left, and of those who can take the role, ${who} been in it longest.`
  const OWN = `You are now an admin ${why('you have')}`
  const OF = `Budi Contoh is now an admin ${why('Budi Contoh has')}`
  const barsOf = async (user: string) => {
    await signInAs(user)
    return html(Notices())
  }
  await db.updateTable('users').set({ role: 'manager' }).where('household_id', '=', household).execute()
  const own = await barsOf(budi)
  expect(own).toMatch(new RegExp(`<a [^>]*href="/households/people"[^>]*>${OWN}`))
  expect(own).not.toContain('bg-red-500')
  expect(own).not.toContain(OF)
  expect(await barsOf(siti)).toContain(OF)
  expect(await barsOf(siti)).not.toContain(OWN)
  expect(await barsOf(jauh)).not.toContain('now an admin')

  // With nothing else to say, the bar is there alone.
  await db.updateTable('users').set({ successor_user_id: jauh }).where('id', '=', siti).execute()
  expect((await barsOf(siti)).match(/<a /g)).toHaveLength(1)

  const age = (days: number) => sql`update access_events set at = at - ${days} * interval '1 day'`.execute(db)
  await age(29)
  expect(await barsOf(siti)).toContain(OF)
  await signInAs(budi)
  await setRole(siti, 'admin')
  // Whom an admin made one is no news of this kind.
  expect(await html(Notices())).not.toContain('Siti Contoh is now')
  await setRole(budi, 'reader')
  for (const user of [budi, siti]) expect(await barsOf(user)).not.toContain('now an admin')
  await setRole(budi, 'admin')
  expect(await barsOf(budi)).toContain(OWN)
  await age(1)
  for (const user of [budi, siti]) expect(await barsOf(user)).not.toContain('now an admin')
})

test('two new admins have one bar each, the newer first, also when one became admin twice', async () => {
  const people = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
  const barsOfSiti = async () => {
    await signInAs(siti)
    return (await html(Notices())).match(/You are now an admin|Budi Contoh is now an admin/g)
  }
  for (const id of [budi, siti]) await people(id, { role: 'manager' })
  await settle()
  await people(budi, { switched_off_at: new Date() })
  await settle()
  await people(budi, { switched_off_at: null })
  expect(await barsOfSiti()).toEqual(['You are now an admin', 'Budi Contoh is now an admin'])

  for (const id of [budi, siti]) await people(id, { role: 'manager' })
  await settle()
  await people(siti, { role: 'admin' })
  expect(await barsOfSiti()).toEqual(['Budi Contoh is now an admin', 'You are now an admin'])
})

test('the bar about a new admin goes when they are switched off or move away', async () => {
  const OF = 'Budi Contoh is now an admin'
  const barsOf = async (user: string) => {
    await signInAs(user)
    return html(Notices())
  }
  const budiIs = (set: { switched_off_at?: Date | null; household_id?: string }) =>
    db.updateTable('users').set(set).where('id', '=', budi).execute()
  await db.updateTable('users').set({ role: 'manager' }).where('household_id', '=', household).execute()
  await barsOf(budi)
  expect(await barsOf(siti)).toContain(OF)

  await budiIs({ switched_off_at: new Date() })
  expect(await barsOf(siti)).not.toContain(OF)

  // Moved with the role, so only where they are now and where it happened keep the bar away.
  await budiIs({ switched_off_at: null, household_id: elsewhere })
  for (const user of [siti, jauh]) expect(await barsOf(user)).not.toContain(OF)
})

test('what a server admin did to an admin has a red bar, for the person and for the household', async () => {
  const ani = await addAbleUser(elsewhere, { display_name: 'Ani Contoh', server_admin: true })
  const joko = await addAbleUser(household, { display_name: 'Joko Contoh' })
  await db.updateTable('users').set({ successor_user_id: ani }).where('household_id', '=', household).execute()
  expect(await html(Notices())).toBe('')

  await signInAs(ani)
  await removeAdmin(siti, 'take')
  await removeAdmin(joko, 'off')

  const today = dayIn(0)
  const barsOf = async (user: string) => {
    await signInAs(user)
    const bars = (await html(Notices())).matchAll(/<a [^>]*?class="([^"]*)"[^>]*?href="([^"]*)"[^>]*>([^<]*)/g)
    return [...bars].filter(([, look]) => look.includes('bg-red-500')).map(([, , href, text]) => [href, text])
  }
  const off = ['/households/people', `Ani Contoh switched Joko Contoh off on ${today}.`]
  expect(await barsOf(budi)).toEqual([
    off,
    ['/households/people', `Ani Contoh took the admin role of Siti Contoh away on ${today}.`],
  ])
  expect(await barsOf(siti)).toEqual([off, ['/households/people', `Ani Contoh took your admin role away on ${today}.`]])
  expect(await barsOf(jauh)).toEqual([])
})

test('the bar about an account given away: for the household, once for two alike, for 30 days, and not the account', async () => {
  const joko = await addUser(elsewhere, { display_name: 'Joko Contoh', switched_off_at: new Date() })
  const given = (to: string, of = household) =>
    writeEvent(db, {
      kind: 'account_given',
      actor: budi,
      subject: to,
      detail: { household: of, taxpayer: randomUUID(), account: randomUUID(), from: joko },
    })
  const barsOf = async (user: string) => {
    await signInAs(user)
    const bars = (await html(Notices())).matchAll(/<a [^>]*?class="([^"]*)"[^>]*?href="([^"]*)"[^>]*>([^<]*)/g)
    return [...bars].filter(([, , href]) => href === '/books').map(([, look, , text]) => [look.includes('red'), text])
  }
  const today = dayIn(0)
  const bar = (name: string) => [
    false,
    `Budi Contoh gave a cash or bank account of Joko Contoh to ${name} on ${today}.`,
  ]

  await given(siti)
  await given(siti)
  await given(budi)
  for (const user of [budi, siti]) expect(await barsOf(user)).toEqual([bar('Budi Contoh'), bar('Siti Contoh')])
  expect(await barsOf(jauh)).toEqual([])

  // With nothing else to say, the bars are there alone.
  await db.updateTable('users').set({ successor_user_id: jauh }).where('id', '=', siti).execute()
  await signInAs(siti)
  expect((await html(Notices())).match(/<a /g)).toHaveLength(2)

  const age = (days: number) => sql`update access_events set at = at - ${days} * interval '1 day'`.execute(db)
  await age(29)
  expect(await barsOf(siti)).toHaveLength(2)
  await age(1)
  expect(await barsOf(siti)).toEqual([])
})

test('an account given away is told on each day it happened, and not once a person in it is deleted', async () => {
  const joko = await addUser(household, { display_name: 'Joko Contoh', switched_off_at: new Date() })
  const given = () =>
    writeEvent(db, { kind: 'account_given', actor: budi, subject: siti, detail: { household, from: joko } })
  await given()
  await sql`update access_events set at = at - interval '1 day'`.execute(db)
  await given()
  const names = { by: 'Budi Contoh', owner: 'Joko Contoh', name: 'Siti Contoh' }
  expect(await givenAccounts()).toEqual([
    { ...names, at: dayIn(0) },
    { ...names, at: dayIn(-1) },
  ])
  await db.deleteFrom('users').where('id', '=', joko).execute()
  expect(await givenAccounts()).toEqual([])
})

test('the page to start or join a household offers the countries by name', async () => {
  const page = await html(NewHouseholdPage())
  expect(page).toContain('<option value="AU">Australia</option>')
  expect(page.match(/my own taxpayer record and its books move with me/g)).toHaveLength(2)
  expect(page.match(/Everybody in the new household will be able to read the books that move with me\./g)).toHaveLength(
    2
  )
})

test('the hand-over page is for the keeper, and says so while a request is open', async () => {
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')
  const page = await keeperPage(shop)
  expect(page).toContain('Hand the taxpayer over: Toko Contoh')
  expect(page).toContain("This is that person's own record")
  expect(page).toContain('To somebody of your household this takes effect at once.')

  await handOver(shop, 'jauh', false)
  const waiting = await keeperPage(shop)
  expect(waiting).toContain('This request waits for approval.')
  expect(waiting).not.toContain('<form')
  for (const id of ['x', randomUUID(), await addTaxpayerOf(siti, household)])
    expect(await keeperPage(id)).toContain('You do not have access.')

  await db.updateTable('taxpayers').set({ kind: 'business', keeper_user_id: siti }).execute()
  await signInAs(siti)
  // The former keeper's request does not stand in the way of the present one.
  const business = await keeperPage(shop)
  expect(business).toContain('<form')
  expect(business).not.toContain('own record')
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  for (const page of [PeoplePage, RequestsPage, NewHouseholdPage, Notices])
    await expect(page()).rejects.toThrow('redirect to /sign-in')
  await expect(keeperPage(household)).rejects.toThrow('redirect to /sign-in')
})
