import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { proposeRoleTake, proposeSwitch } from '@/modules/access/request-kinds'
import { object } from '@/modules/access/requests'
import { addAbleUser, addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { readFile } from 'node:fs/promises'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import ServerPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let own: string
let household: string
let ani: string
let budi: string
let joko: string

// Ani is the server admin, of a household of her own.
beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  own = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Ani' }).execute()
  household = await addHousehold(own)
  ani = await addAbleUser(own, { username: 'ani', display_name: 'Ani Contoh', server_admin: true })
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
  await signInAs(ani)
})

const html = async () =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {await ServerPage()}
    </NextIntlClientProvider>
  ).replaceAll('<!-- -->', '')
const section = (page: string, name: string) => page.split(`<section aria-label="${name}"`)[1].split('</section>')[0]
/** The names of the buttons in the row of a user. */
const buttons = (page: string, username: string) => {
  const row = page.split('<tr').find((one) => one.includes(`>${username}</td>`))!
  return [...row.matchAll(/<button[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)
}

test('without the mark an admin and a member read that they have no access, and a visitor is sent to sign in', async () => {
  for (const user of [budi, joko]) {
    await signInAs(user)
    const page = await html()
    expect(page).toContain('You do not have access.')
    expect(page).not.toMatch(/<table|<form|Contoh/)
  }
  newBrowser()
  await expect(ServerPage()).rejects.toThrow('redirect to /sign-in')
})

test('each household has its table, with where it comes from and whether it has an admin', async () => {
  await addUser(household, { username: 'baru', role: 'reader' })
  await addUser(household, { username: 'pergi', switched_off_at: new Date() })
  await db.insertInto('households').values({ name: 'Rumah Kosong', country: 'ID' }).execute()
  const page = await html()
  expect(page).toContain('never their books, documents or assets')
  expect(page).toContain('<option value="AU">Australia</option>')
  expect(section(page, 'Rumah Ani')).not.toMatch(/comes from|No admin/)

  const theirs = section(page, 'Rumah Contoh')
  expect(theirs).toContain('comes from Rumah Ani')
  expect(theirs).not.toContain('No admin')
  for (const [username, role, state] of [
    ['budi', 'Admin', 'Switched on'],
    ['joko', 'Member, manages', 'Switched on'],
    ['baru', 'Member, reads only', 'Not set up yet'],
    ['pergi', 'Admin', 'Switched off'],
  ])
    expect(theirs).toMatch(new RegExp(`>${username}</td><td[^>]*>${role}</td><td[^>]*>${state}</td>`))

  const empty = section(page, 'Rumah Kosong')
  expect(empty).toContain('No users.')
  expect(empty).not.toMatch(/<table|No admin/)

  // Nobody can sign in there, or one of them would become admin by themselves.
  const toNobody = { role: 'manager', password_hash: null }
  await db.updateTable('users').set(toNobody).where('household_id', '=', household).execute()
  expect(section(await html(), 'Rumah Contoh')).toContain('No admin')
})

test('each button stands only in the rows it is for', async () => {
  await addUser(household, { username: 'baru' })
  await addUser(household, { username: 'pergi', switched_off_at: new Date() })
  await addAbleUser(household, { username: 'lain', server_admin: true })
  await addAbleUser(own, { username: 'mira', role: 'reader' })
  const before = await html()
  expect(buttons(before, 'budi')).toEqual(['Reset the sign-in: Budi Contoh'])
  for (const username of ['baru', 'mira'])
    expect(buttons(before, username)).toEqual([expect.stringMatching(/^Reset the sign-in: /)])
  for (const username of ['ani', 'pergi', 'lain']) expect([username, buttons(before, username)]).toEqual([username, []])

  const objectTo = async (propose: () => Promise<unknown>) => {
    await signInAs(joko)
    await propose()
    await signInAs(budi)
    const open = db.selectFrom('access_requests').select('id').where('closed_at', 'is', null)
    await object((await open.executeTakeFirstOrThrow()).id)
    await signInAs(ani)
  }
  await objectTo(() => proposeSwitch('budi', 'off'))
  expect(buttons(await html(), 'budi')).toEqual([
    'Reset the sign-in: Budi Contoh',
    'Switch this admin off: Budi Contoh',
  ])
  await objectTo(() => proposeRoleTake('budi'))
  expect(buttons(await html(), 'budi')).toEqual([
    'Reset the sign-in: Budi Contoh',
    'Switch this admin off: Budi Contoh',
    'Take the admin role away: Budi Contoh',
  ])

  // No overruling of one who cannot sign in, nor of a member, nor in the server admin's own household.
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', budi).execute()
  expect(buttons(await html(), 'budi')).toEqual(['Reset the sign-in: Budi Contoh'])
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', budi).execute()
  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
  expect(buttons(await html(), 'budi')).toHaveLength(1)
  await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
  await db.updateTable('users').set({ household_id: household }).where('id', '=', ani).execute()
  // Proposed by somebody who is of another household now, so only the subject stands in the way.
  await db.updateTable('users').set({ household_id: own }).where('id', '=', joko).execute()
  expect(buttons(await html(), 'budi')).toEqual(['Reset the sign-in: Budi Contoh'])
})

test('the page and what it reads import nothing of books, documents or assets', async () => {
  const files = ['src/app/(app)/server/page.tsx', 'src/modules/access/server.ts', 'src/modules/access/server-forms.tsx']
  for (const file of files)
    expect(await readFile(file, 'utf8')).not.toMatch(/@\/modules\/(books|documents|assets|files|tax|assistant)/)
})
