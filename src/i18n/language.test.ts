import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, signInAs } from '@/modules/access/test-support'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { setLocale } from './actions'
import request from './request'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
// Outside a server component next-intl exports a stand-in that throws; the real one returns its argument.
vi.mock('next-intl/server', () => ({ getRequestConfig: (config: unknown) => config }))

const shown = () => request({ requestLocale: Promise.resolve(undefined) })

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
})
afterEach(() => {
  vi.restoreAllMocks()
})

test.each([undefined, '', 'fr', 'EN'])('the cookie %j gives Indonesian', async (value) => {
  if (value !== undefined) setCookie('locale', value)
  expect(await shown()).toMatchObject({ locale: 'id', messages: { common: { nav: { home: 'Beranda' } } } })
})

test('the cookie zh gives Chinese', async () => {
  setCookie('locale', 'zh')
  expect(await shown()).toMatchObject({ locale: 'zh', messages: { common: { nav: { home: '首页' } } } })
})

test('a signed-in user gets the language stored with them, and a signed-out one that of the cookie', async () => {
  const user = await addUser(await addHousehold(), { locale: 'en' })
  setCookie('locale', 'id')
  expect(await shown()).toMatchObject({ locale: 'id' })
  await signInAs(user)
  expect(await shown()).toMatchObject({ locale: 'en' })
})

test('when the user cannot be read the cookie decides', async () => {
  setCookie('locale', 'zh')
  setCookie('session', 'any')
  vi.spyOn(db, 'selectFrom').mockImplementation(() => {
    throw new Error('no database')
  })
  expect(await shown()).toMatchObject({ locale: 'zh' })
})

test('setLocale remembers one of the three languages for a year', async () => {
  await setLocale('en')
  expect(cookieOf('locale')).toEqual({
    name: 'locale',
    value: 'en',
    options: { maxAge: 31_536_000, sameSite: 'lax', path: '/' },
  })
})

test('setLocale changes the language of the signed-in user and of nobody else', async () => {
  const household = await addHousehold()
  const user = await addUser(household)
  const other = await addUser(household)
  await signInAs(user)
  await setLocale('zh')

  const languages = await db.selectFrom('users').select(['id', 'locale']).execute()
  expect(new Map(languages.map(({ id, locale }) => [id, locale]))).toEqual(
    new Map([
      [user, 'zh'],
      [other, 'id'],
    ])
  )
  expect(await shown()).toMatchObject({ locale: 'zh' })
})

test.each(['fr', '', 'EN'])('setLocale ignores %j', async (value) => {
  await setLocale(value)
  expect(cookieOf('locale')).toBeUndefined()
})
