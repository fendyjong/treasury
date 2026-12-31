import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { removeAdmin } from '@/modules/access/server'
import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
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

test('the buttons stand only in the rows of admins whom a server admin may remove', async () => {
  await addUser(household, { username: 'baru', display_name: 'Tuti Contoh' })
  await addUser(household, { username: 'pergi', switched_off_at: new Date() })
  await addAbleUser(household, { username: 'lain', display_name: 'Lina Contoh', server_admin: true })
  await addAbleUser(own, { username: 'mira', display_name: 'Mira Contoh' })
  await addAbleUser(own, { username: 'wati', role: 'reader' })
  const page = await html()
  const both = (name: string) => [`Switch this admin off: ${name}`, `Take the admin role away: ${name}`]
  for (const [username, expected] of [
    ['budi', both('Budi Contoh')],
    // Also one who cannot sign in, and one of the server admin's own household.
    ['baru', both('Tuti Contoh')],
    ['mira', both('Mira Contoh')],
    ['lain', ['Take the admin role away: Lina Contoh']],
    ['ani', []],
    ['joko', []],
    ['wati', []],
    ['pergi', []],
  ] as const)
    expect([username, buttons(page, username)]).toEqual([username, expected])
})

test('the button to switch on again stands only in the row of somebody who may return', async () => {
  const there = await addHousehold()
  const gone = await addAbleUser(there, { username: 'pergi', display_name: 'Wati Contoh' })
  await addTaxpayerOf(gone, there)
  await addAbleUser(household, { username: 'lain', switched_off_at: new Date() })
  await removeAdmin(gone, 'off')
  const page = await html()
  expect(buttons(page, 'pergi')).toEqual(['Switch on again: Wati Contoh'])
  for (const username of ['lain', 'joko', 'ani']) expect([username, buttons(page, username)]).toEqual([username, []])

  // Somebody there can sign in by now.
  await addAbleUser(there, { username: 'mira', role: 'reader' })
  expect(buttons(await html(), 'pergi')).toEqual([])
})

test('the page and what it reads import nothing of books, documents or assets', async () => {
  const files = [
    'src/app/(app)/server/page.tsx',
    'src/modules/access/server.ts',
    'src/modules/access/server-forms.tsx',
    'src/modules/access/ask-first.tsx',
  ]
  for (const file of files)
    expect(await readFile(file, 'utf8')).not.toMatch(/@\/modules\/(books|documents|assets|files|tax|assistant)/)
})
