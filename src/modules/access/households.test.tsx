import HouseholdsPage from '@/app/(app)/households/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { decide } from './decide'
import { addTaxpayer, decidersOf, renameTaxpayer } from './households'
import { addAbleUser, addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))
vi.mock('./decide', { spy: true })

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold(await addHousehold())
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  siti = await addUser(household, { display_name: 'Siti Contoh', role: 'reader' })
  await signInAs(budi)
})

async function page() {
  const content = await HouseholdsPage()
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  return html.replaceAll('&#x27;', "'")
}

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const add = (fields: Record<string, string>) => addTaxpayer(null, formOf(fields))
const rename = (taxpayer: string, name: string) => renameTaxpayer(null, formOf({ taxpayer, name }))

const taxpayers = () =>
  db
    .selectFrom('taxpayers')
    .select(['household_id', 'keeper_user_id', 'name', 'kind', 'is_self'])
    .orderBy('created_at')
    .execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
const denied = { ok: false, error: 'denied' }

test('shows the household, its users and its taxpayers, and nothing of another household', async () => {
  await addTaxpayerOf(budi, household, 'Toko Contoh')
  await addTaxpayerOf(siti, household, 'Warung Contoh')
  const elsewhere = await addHousehold()
  await addTaxpayerOf(await addUser(elsewhere), elsewhere, 'Rahasia Contoh')
  await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await addUser(await addHousehold(), { display_name: 'Orang Lain' })

  const html = await page()
  for (const text of [
    'Rumah Contoh',
    'Country: Indonesia',
    'Budi Contoh',
    'Siti Contoh',
    'Toko Contoh',
    'Warung Contoh',
    'This is me',
  ]) {
    expect(html).toContain(text)
  }
  for (const text of ['Rahasia Contoh', 'Tidak Aktif', 'Orang Lain', 'No taxpayers yet']) {
    expect(html).not.toContain(text)
  }
})

test('without a taxpayer it says so, and with a record of oneself the box is gone', async () => {
  expect(await page()).toContain('No taxpayers yet.')
  await add({ name: 'Budi Contoh', kind: 'person', isSelf: 'on' })
  const html = await page()
  expect(html).not.toContain('No taxpayers yet.')
  expect(html).not.toContain('This is me')
  // An admin goes on adding others, of either kind.
  const form = html.split('aria-label="Add taxpayer"')[1].split('</form>')[0]
  expect(form).toMatch(/<select[^>]* name="kind"/)
})

test('whoever may not see the household gets the refusal and nothing else', async () => {
  vi.mocked(decide).mockResolvedValueOnce(false)
  const html = await page()
  expect(html).toContain('You do not have access.')
  expect(html).not.toContain('Rumah Contoh')
})

test('whoever may not see the users gets no name of one', async () => {
  vi.mocked(decide).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  const html = await page()
  expect(html).toContain('Rumah Contoh')
  expect(html).not.toContain('Budi Contoh')
  expect(html).not.toContain('Siti Contoh')
})

test('whoever is no admin is denied the record of somebody else, and nothing is stored', async () => {
  vi.mocked(decide).mockResolvedValueOnce(false)
  expect(await add({ name: 'Contoh', kind: 'person' })).toEqual(denied)
  expect(await taxpayers()).toEqual([])
  expect(await events()).toEqual([])
})

test('each rename form carries the name of its taxpayer', async () => {
  await addTaxpayerOf(budi, household, 'Toko Contoh')
  await addTaxpayerOf(budi, household, 'Warung Contoh')
  const html = await page()
  for (const name of ['Toko Contoh', 'Warung Contoh'])
    expect(html).toMatch(new RegExp(`<form[^>]* aria-label="${name}"`))
})

test('links to the access page of each taxpayer whose access the user gives', async () => {
  const own = await addTaxpayerOf(budi, household, 'Toko Contoh')
  const other = await addTaxpayerOf(siti, household, 'Warung Contoh')
  const links = async () =>
    [...(await page()).matchAll(/href="\/households\/taxpayers\/([^"]*)\/access"/g)].map(([, id]) => id)
  expect(await links()).toEqual([own, other])
  expect(await page()).toMatch(/<a[^>]* aria-label="Access: Toko Contoh"/)
  await signInAs(siti)
  expect(await links()).toEqual([other])
})

test('a user of the household who may only view a taxpayer sees it without the form to rename it', async () => {
  const other = await addTaxpayerOf(budi, household, 'Warung Contoh')
  await signInAs(siti)
  expect(await page()).not.toContain('Given to you')
  await addGrant({ to_user_id: siti, given_by: budi, taxpayer_id: other }, ['access.taxpayer.view'])
  const html = await page()
  // In the list of the household, and under "Given to you".
  expect(html.match(/>Warung Contoh</g)).toHaveLength(2)
  expect(html).toContain('Given to you')
  expect(html).not.toContain('aria-label="Warung Contoh"')
  expect(await rename(other, 'Baru')).toEqual(denied)
})

test('shows what was given in another household, and renames the taxpayer there when that was given', async () => {
  const elsewhere = await addHousehold()
  const joko = await addUser(elsewhere)
  const theirs = await addTaxpayerOf(joko, elsewhere, 'Toko Jauh')
  const grant = { to_user_id: budi, given_by: joko, taxpayer_id: theirs }
  await addGrant({ ...grant, ends_on: '2999-12-31' }, ['access.taxpayer.edit'])
  // On one record the same action does not open the taxpayer's own name.
  const record = { record_kind: 'test.account', record_id: randomUUID() }
  await addGrant({ ...grant, ...record }, ['access.taxpayer.edit'])

  const html = await page()
  for (const text of ['Given to you', 'Toko Jauh', 'Everything under this taxpayer', 'until 2999-12-31', 'Kas Contoh'])
    expect(html).toContain(text)
  expect(html.match(/<form[^>]* aria-label="Toko Jauh"/g)).toHaveLength(1)

  expect(await rename(theirs, 'Toko Baru')).toEqual({ ok: true })
  expect(await page()).toContain('Toko Baru')
})

test('shows what was given of a household with its name and the record', async () => {
  const elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
  const joko = await addUser(elsewhere)
  const record = { record_kind: 'documents.household', record_id: randomUUID() }
  await addGrant({ to_user_id: budi, given_by: joko, household_id: elsewhere, ...record }, ['documents.household.view'])
  const html = await page()
  for (const text of ['Given to you', 'Rumah Jauh', 'Kas Contoh', 'View the document']) expect(html).toContain(text)
})

test('adds a person and a business, kept by the user, and writes the events', async () => {
  expect(await add({ name: ' Budi Contoh ', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
  // The box is ignored for a business.
  expect(await add({ name: 'Toko Contoh', kind: 'business', isSelf: 'on' })).toEqual({ ok: true })

  const own = { household_id: household, keeper_user_id: budi }
  expect(await taxpayers()).toEqual([
    { ...own, name: 'Budi Contoh', kind: 'person', is_self: true },
    { ...own, name: 'Toko Contoh', kind: 'business', is_self: false },
  ])
  const written = await events()
  expect(written.map(({ kind, actor_user_id }) => [kind, actor_user_id])).toEqual([
    ['taxpayer_created', budi],
    ['taxpayer_created', budi],
  ])
  const { id } = await db.selectFrom('taxpayers').select('id').where('is_self', '=', true).executeTakeFirstOrThrow()
  expect(written[0].detail).toEqual({ taxpayer: id })
})

test.each(['reader', 'manager'])('a %s adds the record that is themselves, once, and nothing else', async (role) => {
  await db.updateTable('users').set({ role }).where('id', '=', siti).execute()
  await signInAs(siti)
  const form = await page()
  expect(form).toContain('<input type="hidden" name="kind" value="person"/>')
  expect(form).toContain('<input type="hidden" name="isSelf" value="on"/>')
  expect(form).not.toContain('<select')
  expect(form).not.toContain('This is me')

  expect(await add({ name: 'Joko Contoh', kind: 'person' })).toEqual(denied)
  expect(await add({ name: 'Toko Contoh', kind: 'business', isSelf: 'on' })).toEqual(denied)
  expect(await taxpayers()).toEqual([])
  expect(await add({ name: 'Siti Contoh', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
  expect(await add({ name: 'Siti Lagi', kind: 'person', isSelf: 'on' })).toEqual(denied)
  expect(await taxpayers()).toEqual([
    { household_id: household, keeper_user_id: siti, name: 'Siti Contoh', kind: 'person', is_self: true },
  ])
  expect(await page()).not.toContain('Add taxpayer')
})

test('a second record of oneself and an unknown kind are denied, and nothing is stored', async () => {
  await add({ name: 'Budi Contoh', kind: 'person', isSelf: 'on' })
  expect(await add({ name: 'Budi Lagi', kind: 'person', isSelf: 'on' })).toEqual(denied)
  expect(await add({ name: 'Contoh', kind: 'trust' })).toEqual(denied)
  expect(await add({ name: 'Contoh' })).toEqual(denied)
  expect(await taxpayers()).toHaveLength(1)
  expect(await events()).toHaveLength(1)
})

test('without a grant, a member renames a taxpayer they keep and no other, and an admin each of the household', async () => {
  const own = await addTaxpayerOf(siti, household, 'Lama')
  const other = await addTaxpayerOf(budi, household, 'Rahasia Contoh')
  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
  await signInAs(siti)
  // The event holds the id as it is stored, also when the form spells it in capital letters.
  expect(await rename(own.toUpperCase(), ' Baru ')).toEqual({ ok: true })
  for (const id of [other, randomUUID(), 'x', '']) expect(await rename(id, 'Baru')).toEqual(denied)

  expect((await taxpayers()).map(({ name }) => name)).toEqual(['Baru', 'Rahasia Contoh'])
  expect(await events()).toEqual([{ kind: 'taxpayer_renamed', actor_user_id: siti, detail: { taxpayer: own } }])

  await signInAs(budi)
  expect(await rename(own, 'Lagi')).toEqual({ ok: true })
  const elsewhere = await addHousehold()
  expect(await rename(await addTaxpayerOf(await addUser(elsewhere), elsewhere), 'Baru')).toEqual(denied)
})

test.each(['   ', 'x'.repeat(101)])('the name %j is refused', async (name) => {
  const own = await addTaxpayerOf(budi, household, 'Lama')
  const refused = { ok: false, error: 'nameLength' }
  expect(await add({ name, kind: 'person' })).toEqual(refused)
  expect(await rename(own, name)).toEqual(refused)
  expect((await taxpayers()).map((taxpayer) => taxpayer.name)).toEqual(['Lama'])
  expect(await events()).toEqual([])
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  await expect(HouseholdsPage()).rejects.toThrow('redirect to /sign-in')
  await expect(add({ name: 'Contoh', kind: 'person' })).rejects.toThrow('redirect to /sign-in')
  await expect(rename(randomUUID(), 'Contoh')).rejects.toThrow('redirect to /sign-in')
})

test('who decides about two taxpayers: their keepers and the admins who can sign in, in one household only', async () => {
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  await addUser(household, { display_name: 'Tanpa Sandi' })
  await addAbleUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await addAbleUser(household, { display_name: 'Joko Contoh', role: 'manager' })
  const elsewhere = await addHousehold()
  await addAbleUser(elsewhere, { display_name: 'Orang Lain' })
  const [from, to] = [await addTaxpayerOf(siti, household), await addTaxpayerOf(ani, household)]
  const person = (id: string, name: string) => ({ id, name })
  // Siti has no password: like somebody whose sign-in was reset, she is waited for.
  expect(await decidersOf(db, from, to)).toEqual({
    closing: person(siti, 'Siti Contoh'),
    staying: person(ani, 'Ani Contoh'),
    admins: [person(ani, 'Ani Contoh')],
  })

  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
  expect(await decidersOf(db, from, to)).toMatchObject({ closing: null, staying: person(ani, 'Ani Contoh') })
  expect(await decidersOf(db, to, from)).toMatchObject({ closing: person(ani, 'Ani Contoh'), staying: null })

  await db.updateTable('taxpayers').set({ household_id: elsewhere }).where('id', '=', from).execute()
  expect(await decidersOf(db, from, to)).toBeNull()
  expect(await decidersOf(db, randomUUID(), to)).toBeNull()
})
