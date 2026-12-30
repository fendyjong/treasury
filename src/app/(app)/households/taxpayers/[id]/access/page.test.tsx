import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import TaxpayerAccessPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace?: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))

const VIEW = 'access.taxpayer.view'

let household: string
let budi: string
let siti: string
let joko: string
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.mocked(refresh).mockClear()
  household = await addHousehold()
  budi = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' })
  joko = await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' })
  taxpayer = await addTaxpayerOf(budi, household, 'Toko Contoh')
  await signInAs(budi)
})

async function page(id = taxpayer) {
  const content = await TaxpayerAccessPage({ params: Promise.resolve({ id }) })
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
}

function formOf(fields: Record<string, string | string[]>) {
  const form = new FormData()
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) form.append(name, value)
  return form
}
const give = (fields: Record<string, string | string[]> = {}) =>
  giveTaxpayerAccess(null, formOf({ toUsername: 'joko', taxpayer, action: VIEW, ...fields }))
const grants = () => db.selectFrom('access_grants').select(['id', 'to_user_id', 'taken_back_at']).execute()
const denied = { ok: false, error: 'denied' }

test('shows the keeper who has access to everything under the taxpayer, and the form', async () => {
  const empty = await page()
  expect(empty).toContain('Access: Toko Contoh')
  expect(empty).toContain('No access given yet.')
  expect(empty).toContain('<option value="siti">Siti Contoh</option>')
  expect(empty).toContain('View the taxpayer')

  const grant = { to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, ends_on: '2999-12-31' }, [VIEW, 'access.taxpayer.edit'])
  await addGrant({ ...grant, record_kind: 'test.account', record_id: randomUUID() }, [VIEW])
  const html = await page()
  expect(html).not.toContain('No access given yet.')
  for (const text of ['Joko Contoh', '(joko)', 'Everything under this taxpayer', 'until 2999-12-31'])
    expect(html).toContain(text)
  expect(html).toContain('Rename the taxpayer, View the taxpayer')
  expect(html).toMatch(/<button[^>]* aria-label="Take back: Joko Contoh"/)
  expect(html.match(/name="grantId" value="[^"]*"/g)).toEqual([`name="grantId" value="${id}"`])
  expect(html).not.toContain('Kas Contoh')
})

test('an admin who is not the keeper has the page, without the button at a grant that opens personal documents', async () => {
  const rini = await addUser(household, { display_name: 'Rini Contoh' })
  const grant = { to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }
  const id = await addGrant(grant, [VIEW])
  await addGrant({ ...grant, to_user_id: siti }, ['documents.personal.view'])
  await signInAs(rini)
  const html = await page()
  for (const text of ['Joko Contoh', 'Siti Contoh', 'View the taxpayer']) expect(html).toContain(text)
  expect(html.match(/name="grantId" value="[^"]*"/g)).toEqual([`name="grantId" value="${id}"`])
  expect(html).not.toContain('value="documents.personal.')
})

test('anyone but the keeper and an admin, and an id that is no taxpayer, gets the refusal and nothing else', async () => {
  await addGrant({ to_user_id: siti, given_by: budi, taxpayer_id: taxpayer }, [VIEW])
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain('You do not have access.')
  for (const user of [siti, joko]) {
    await signInAs(user)
    const html = await page()
    expect(html).toContain('You do not have access.')
    expect(html).not.toContain('Contoh')
  }
  newBrowser()
  await expect(page()).rejects.toThrow('redirect to /sign-in')
})

test('the keeper gives access and takes it back from the page', async () => {
  expect(await give({ action: [VIEW, 'access.taxpayer.edit'], endsOn: '' })).toEqual({ ok: true })
  const [{ id, ...grant }] = await grants()
  expect(grant).toEqual({ to_user_id: joko, taken_back_at: null })
  expect(refresh).toHaveBeenCalledTimes(1)

  expect(await takeBackTaxpayerGrant(null, formOf({ grantId: id }))).toEqual({ ok: true })
  expect((await grants())[0].taken_back_at).not.toBeNull()
  expect(refresh).toHaveBeenCalledTimes(2)
})

test('a refused form says why, and changes nothing', async () => {
  expect(await give({ action: [] })).toEqual({ ok: false, error: 'grants.noActions' })
  expect(await give({ endsOn: '2020-01-01' })).toEqual({ ok: false, error: 'grants.endInPast' })
  expect(await giveTaxpayerAccess(null, new FormData())).toEqual(denied)
  expect(await takeBackTaxpayerGrant(null, new FormData())).toEqual(denied)

  const id = await addGrant({ to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }, [VIEW])
  await signInAs(siti)
  expect(await give()).toEqual(denied)
  expect(await takeBackTaxpayerGrant(null, formOf({ grantId: id }))).toEqual(denied)
  expect(await grants()).toEqual([{ id, to_user_id: joko, taken_back_at: null }])
  expect(refresh).not.toHaveBeenCalled()
})
