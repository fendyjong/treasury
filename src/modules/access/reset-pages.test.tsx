import { Notices } from '@/app/(app)/@notices/notices'
import AccountPage from '@/app/(app)/account/page'
import RequestsPage from '@/app/(app)/households/requests/page'
import ResetPage from '@/app/(auth)/sign-in/reset/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createFormatter, createTranslator, NextIntlClientProvider } from 'next-intl'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { proposeSwitch } from './request-kinds'
import { approve, ask, codeOf, refuse } from './reset'
import { addAbleUser, addHousehold, ageResets, cookieOf, newBrowser, setCookie, signInAs } from './test-support'

const spoken = vi.hoisted(() => ({ locale: 'en' as 'id' | 'en' | 'zh' }))
vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getFormatter: async () => createFormatter({ locale: spoken.locale }),
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: spoken.locale, messages: await loadMessages(spoken.locale), namespace }),
}))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  spoken.locale = 'en'
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', successor_user_id: budi })
  await db.updateTable('users').set({ successor_user_id: siti }).where('id', '=', budi).execute()
})
afterEach(() => {
  vi.unstubAllEnvs()
})

async function html(content: Promise<React.ReactNode>) {
  const page = await content
  const text = renderToStaticMarkup(
    <NextIntlClientProvider locale={spoken.locale} timeZone="UTC" messages={await loadMessages(spoken.locale)}>
      {page}
    </NextIntlClientProvider>
  )
  return text.replaceAll('&#x27;', "'").replaceAll('<!-- -->', '')
}
const askFromNew = async (username = 'budi') => {
  newBrowser()
  await ask(username)
  return cookieOf('reset')!.value
}
const pageOn = (token: string) => {
  newBrowser()
  setCookie('reset', token)
  return html(ResetPage())
}
const as = async <T,>(user: string, act: () => Promise<T>) => {
  newBrowser()
  await signInAs(user)
  return act()
}
const requestsOf = (user: string) => as(user, () => html(RequestsPage()))
const barsOf = (user: string) => as(user, () => html(Notices()))
/** The part of the page under one of its lists. */
const listed = (page: string, name: string) => page.split(`aria-label="${name}"`)[1].split('</section>')[0]
const LINE = 'Budi Contoh (budi) cannot sign in. Talk to them, then type the code they tell you.'
const ABOUT = 'Somebody has asked for a new password for your account.'
const BAR = 'Somebody has asked to get into your account from another device.'

test('without the cookie the page asks for the user name, also when somebody is signed in', async () => {
  for (const signedIn of [false, true]) {
    if (signedIn) await signInAs(budi)
    const page = await html(ResetPage())
    expect(page).toContain('Ask to get back in')
    expect(page).toContain('name="username"')
    expect(page).not.toContain('Start again')
  }
})

test('with a request, and for a name nobody has, it shows the code and the button to start again', async () => {
  for (const name of ['budi', 'nobody']) {
    const token = await askFromNew(name)
    const page = await pageOn(token)
    expect(page).toContain(`tell them this code: ${codeOf(token)}. When they have approved`)
    expect(page).toContain('Start again')
    expect(page).not.toContain('name="username"')
  }
})

test('after one approval it shows the day and the time in the zone of the server, with its name', async () => {
  const token = await askFromNew()
  await as(siti, () => approve(budi, codeOf(token)))
  await db
    .updateTable('access_resets')
    .set({ usable_from: new Date('2199-03-04T20:30:00Z') })
    .execute()
  vi.stubEnv('TZ', 'Asia/Jakarta')
  expect(await pageOn(token)).toContain('from March 5, 2199 at 3:30 AM (Asia/Jakarta). Open this page again')
  spoken.locale = 'id'
  expect(await pageOn(token)).toContain('mulai 5 Maret 2199 pukul 03.30 (Asia/Jakarta). Buka halaman ini lagi')
  spoken.locale = 'zh'
  expect(await pageOn(token)).toMatch(/从 2199年3月5日.*03:30 \(Asia\/Jakarta\) 起/)
  vi.stubEnv('TZ', '')
  spoken.locale = 'en'
  expect(await pageOn(token)).toContain('from March 4, 2199 at 8:30 PM (UTC).')
})

test('once it can be used it shows the form with a key of its own', async () => {
  const token = await askFromNew()
  await as(siti, () => approve(budi, codeOf(token)))
  await ageResets(7)
  const page = await pageOn(token)
  for (const name of ['password', 'repeatPassword', 'key', 'code']) expect(page).toContain(`name="${name}"`)
  expect(page).toContain('autoComplete="username" name="username" value="budi"')
  expect(page).toContain('src="data:image/png;base64,')
  const keyOf = (text: string) => text.match(/name="key" value="([A-Z2-7]{32})"/)![1]
  expect(keyOf(await pageOn(token))).not.toBe(keyOf(page))
})

test('a refused one tells the day of the last resort, then that it is there, and at last that it ended', async () => {
  const token = await askFromNew()
  await as(siti, () => refuse(budi))
  vi.stubEnv('TZ', 'UTC')
  expect(await pageOn(token)).toMatch(
    /Somebody refused this request\. From \w+ \d+, \d{4} at .* \(UTC\) the person who/
  )
  await ageResets(14)
  expect(await pageOn(token)).toContain('This request was not approved within 14 days.')
  await ageResets(31)
  const page = await pageOn(token)
  expect(page).toContain('This request has ended.')
  expect(page).toContain('Start again')
})

test('a person asked sees one line with a field for the code, and the bar counts the lines', async () => {
  await askFromNew()
  const token = await askFromNew()
  const asked = listed(await requestsOf(siti), 'Waiting for your answer')
  expect(asked.match(/<strong/g)).toHaveLength(1)
  expect(asked).toContain(LINE)
  expect(asked).toContain('The code the person told you')
  for (const text of ['Approve', 'Refuse', `name="user" value="${budi}"`]) expect(asked).toContain(text)
  expect(asked).not.toContain('No requests.')
  expect(asked).not.toContain(codeOf(token))
  expect(await barsOf(siti)).toContain('1 request waits for your answer.')

  // Another request beside it is counted and listed as before.
  await addAbleUser(household, { username: 'joko' })
  await as(budi, () => proposeSwitch('joko', 'off'))
  expect(await barsOf(siti)).toContain('2 requests wait for your answer.')
  expect(listed(await requestsOf(siti), 'Waiting for your answer').match(/<strong/g)).toHaveLength(2)

  await as(siti, () => approve(budi, codeOf(token)))
  expect(await barsOf(siti)).toContain('1 request waits for your answer.')
  expect(await requestsOf(siti)).not.toContain(LINE)
})

test('the person it is about sees it once, in red and first, with a button to stop it', async () => {
  await askFromNew()
  await askFromNew()
  await as(siti, () => proposeSwitch('budi', 'off'))
  const bars = await barsOf(budi)
  expect(bars).toContain(BAR)
  expect(bars.indexOf(BAR)).toBeLessThan(bars.indexOf('Somebody has asked to switch your account off.'))
  expect(bars).toMatch(new RegExp(`<a [^>]*bg-red-500[^>]*href="/households/requests"[^>]*>${BAR}`))

  const page = await requestsOf(budi)
  const about = listed(page, 'About you')
  expect(about.split(`<strong class="font-medium text-zinc-950 dark:text-white">${ABOUT}`)).toHaveLength(2)
  expect(about).toContain('Stop it')
  expect(about).toContain('wants to switch off Budi Contoh')
  for (const name of ['Waiting for your answer', 'Your requests']) expect(listed(page, name)).toContain('No requests.')

  for (const text of [BAR, ABOUT]) {
    expect(await barsOf(siti)).not.toContain(text)
    expect(await requestsOf(siti)).not.toContain(text)
  }
})

test('about the user nothing else is said when a reset is all there is, and after 44 days it is gone', async () => {
  await askFromNew()
  await as(siti, () => refuse(budi))
  await ageResets(43.9)
  const about = listed(await requestsOf(budi), 'About you')
  expect(about).toContain(ABOUT)
  expect(about).not.toContain('No requests.')
  expect(await barsOf(budi)).toContain(BAR)
  await ageResets(0.2)
  expect(listed(await requestsOf(budi), 'About you')).toContain('No requests.')
  expect(await barsOf(budi)).toBe('')
})

test('the account page has both forms and the way to a reset, for the signed-in user only', async () => {
  const page = await as(budi, () => html(AccountPage()))
  expect(page).toContain('My account')
  expect(page.match(/name="currentPassword"/g)).toHaveLength(2)
  expect(page.match(/name="currentCode"/g)).toHaveLength(2)
  expect(page.match(/name="key"/g)).toHaveLength(1)
  // Only the form has the name: a section with the same one would be announced twice.
  expect(page.match(/aria-label="[^"]*"/g)).toEqual([
    'aria-label="Change the password"',
    'aria-label="Change the authenticator"',
  ])
  expect(page).toContain('href="/sign-in/reset"')
  newBrowser()
  await expect(AccountPage()).rejects.toThrow('redirect to /sign-in')
})
