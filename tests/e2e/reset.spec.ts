import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { codeAt, fromBase32, stepAt } from '../../src/modules/access/totp.ts'
import { createUser, setUpAndSignIn, signIn } from './helpers'

test.setTimeout(180_000)

const CODE = /[0-9A-Z]{4}-[0-9A-Z]{4}/
const notice = (page: Page) =>
  page.getByRole('link', { name: 'Ada yang meminta masuk ke akun Anda dari perangkat lain.' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function query(text: string, values: string[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(text, values)
  } finally {
    await client.end()
  }
}

/** Asks on the sign-in page and gives the code that the page shows. */
async function ask(page: Page, username: string) {
  await page.goto('/sign-in')
  await page.getByRole('link', { name: 'Tidak bisa masuk?' }).click()
  // The page before has a field with the same label.
  await expect(page).toHaveURL('/sign-in/reset')
  await page.getByLabel('Nama pengguna').fill(username)
  await button(page, 'Minta').click()
  const told = await page.getByText('sebutkan kode ini:').innerText()
  return told.match(CODE)![0]
}

test('a member gets back in with the approval of an admin, after the days of waiting', async ({ page, browser }) => {
  const budi = await createUser({ role: 'reader' })
  // Before Budi signs in: a household without an admin would make Budi one.
  const siti = await createUser({ household: budi.household })
  const old = { ...budi, ...(await setUpAndSignIn(page, budi)) }
  const theirs = await (await browser.newContext()).newPage()
  await setUpAndSignIn(theirs, siti)
  const locked = await (await browser.newContext()).newPage()

  // Starting again takes the cookie away, so the page asks for the name.
  const first = await ask(locked, budi.username)
  await button(locked, 'Mulai lagi').click()
  await expect(locked.getByLabel('Nama pengguna')).toBeVisible()
  const code = await ask(locked, budi.username)
  expect(code).not.toBe(first)

  await theirs.goto('/households/requests')
  const line = theirs.getByRole('form', { name: `${budi.username} (${budi.username}) tidak bisa masuk.` })
  await line.getByLabel('Kode yang disebutkan orang itu').fill(first)
  await line.getByRole('button', { name: 'Setujui' }).click()
  await expect(line.getByText('Kode salah.')).toBeVisible()
  await line.getByLabel('Kode yang disebutkan orang itu').fill(code.toLowerCase())
  await line.getByRole('button', { name: 'Setujui' }).click()
  await expect(line).toHaveCount(0)

  await locked.reload()
  const zone = process.env.TZ || 'UTC'
  await expect(locked.getByText('Sudah disetujui.')).toContainText(`(${zone})`)
  await page.goto('/')
  await expect(notice(page)).toBeVisible()
  // Until the new one is set the old sign-in works.
  const elsewhere = await (await browser.newContext()).newPage()
  await elsewhere.goto('/sign-in')
  await signIn(elsewhere, old)
  await expect(elsewhere).toHaveURL('/')
  await expect(notice(elsewhere)).toBeVisible()

  await query(
    `update access_resets set usable_from = now() where request_id in
       (select access_requests.id from access_requests join users on users.id = subject_user_id where username = $1)`,
    [budi.username]
  )
  await locked.reload()
  const key = await locked.locator('input[name=key]').inputValue()
  // The page is rendered again in the other language, with the key that was scanned.
  await locked.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
  await expect(button(locked, 'Finish')).toBeVisible()
  await expect(locked.locator('input[name=key]')).toHaveValue(key)
  await locked.getByRole('combobox', { name: 'Language' }).selectOption({ label: 'Bahasa Indonesia' })
  const password = randomBytes(12).toString('base64url')
  const fill = async (typed: string) => {
    await locked.locator('input[name=password]').fill(password)
    await locked.locator('input[name=repeatPassword]').fill(password)
    await locked.locator('input[name=code]').fill(typed)
    await button(locked, 'Selesai').click()
  }
  await fill('abcdef')
  await expect(locked.getByText('Kode salah. Coba kode berikutnya.')).toBeVisible()
  // The key that was scanned is still the one that is sent.
  await expect(locked.locator('input[name=key]')).toHaveValue(key)
  await fill(codeAt(fromBase32(key)!, stepAt()))
  await expect(locked).toHaveURL('/')
  await expect(notice(locked)).toHaveCount(0)

  // The old sign-in is gone, and so are its sessions.
  await page.goto('/')
  await expect(page).toHaveURL('/sign-in')
  await signIn(page, old)
  await expect(page.getByText('Nama pengguna, kata sandi, atau kode salah.')).toBeVisible()
})

test('a user who did not ask stops it with one click, and a refusal needs no code', async ({ page, browser }) => {
  const budi = await createUser()
  await setUpAndSignIn(page, budi)
  const theirs = await (await browser.newContext()).newPage()
  await setUpAndSignIn(theirs, await createUser({ household: budi.household }))
  const stranger = await (await browser.newContext()).newPage()

  await ask(stranger, budi.username)
  await page.goto('/')
  await notice(page).click()
  await button(page, 'Hentikan').click()
  await expect(button(page, 'Hentikan')).toHaveCount(0)
  await expect(notice(page)).toHaveCount(0)
  await stranger.reload()
  await expect(stranger.getByText('Permintaan ini sudah berakhir.')).toBeVisible()

  await button(stranger, 'Mulai lagi').click()
  await ask(stranger, budi.username)
  await theirs.goto('/households/requests')
  await theirs.getByRole('button', { name: 'Tolak' }).click()
  await expect(theirs.getByRole('button', { name: 'Tolak' })).toHaveCount(0)
  await stranger.reload()
  await expect(stranger.getByText('Ada yang menolak permintaan ini.')).toBeVisible()
})

test('the form to ask says when nobody can approve, and when too many have asked', async ({ page, browser }) => {
  const budi = await createUser()
  await setUpAndSignIn(page, budi)
  const locked = await (await browser.newContext()).newPage()
  const send = async () => {
    await locked.goto('/sign-in/reset')
    await locked.getByLabel('Nama pengguna').fill(budi.username)
    await button(locked, 'Minta').click()
  }
  await send()
  await expect(locked.getByText('Tidak ada orang yang dapat menyetujui.')).toBeVisible()

  const theirs = await (await browser.newContext()).newPage()
  await setUpAndSignIn(theirs, await createUser({ household: budi.household }))
  await query(
    `insert into access_requests (kind, subject_user_id)
       select 'sign_in_reset', id from users, generate_series(1, 10) where username = $1`,
    [budi.username]
  )
  await send()
  await expect(locked.getByText('Terlalu banyak permintaan untuk nama ini.')).toBeVisible()
})

test('a reset that ends while its last form is open says so and lets the person start again', async ({
  page,
  browser,
}) => {
  const budi = await createUser()
  await setUpAndSignIn(page, budi)
  await setUpAndSignIn(await (await browser.newContext()).newPage(), await createUser({ household: budi.household }))
  const locked = await (await browser.newContext()).newPage()
  await ask(locked, budi.username)
  const theReset = `request_id in
    (select access_requests.id from access_requests join users on users.id = subject_user_id where username = $1)`
  await query(
    `with closed as (update access_requests set outcome = 'done', closed_at = now()
       where subject_user_id = (select id from users where username = $1))
     update access_resets set usable_from = now() where ${theReset}`,
    [budi.username]
  )
  await locked.reload()
  const key = await locked.locator('input[name=key]').inputValue()
  await query(`update access_resets set ended_at = now() where ${theReset}`, [budi.username])
  await locked.locator('input[name=password]').fill('another long example')
  await locked.locator('input[name=repeatPassword]').fill('another long example')
  await locked.locator('input[name=code]').fill(codeAt(fromBase32(key)!, stepAt()))
  await button(locked, 'Selesai').click()
  await expect(locked.getByText('Permintaan ini sudah berakhir.')).toBeVisible()
  await expect(locked.locator('input[name=key]')).toHaveCount(0)
  await button(locked, 'Mulai lagi').click()
  await expect(locked.getByLabel('Nama pengguna')).toBeVisible()
})

test('a signed-in user changes their password and their authenticator', async ({ page }) => {
  const user = await createUser()
  const old = await setUpAndSignIn(page, user)
  await page.getByRole('link', { name: user.username }).click()
  await expect(page).toHaveURL('/account')

  const form = page.getByRole('form', { name: 'Ganti kata sandi' })
  const password = randomBytes(12).toString('base64url')
  await form.getByLabel('Kata sandi sekarang').fill(old.password)
  await form.getByLabel('Kode autentikator sekarang').fill(codeAt(fromBase32(old.key)!, stepAt()))
  await form.getByLabel('Kata sandi baru').fill(password)
  await form.getByLabel('Ulangi kata sandi').fill(password)
  await form.getByLabel('Ulangi kata sandi').press('Enter')
  await expect(form.getByText('Tersimpan.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ganti kata sandi' })).toBeFocused()

  const other = page.getByRole('form', { name: 'Ganti autentikator' })
  const key = await other.locator('input[name=key]').inputValue()
  await expect(other.locator('[autocomplete=one-time-code]')).toHaveCount(1)
  const send = async (present: string) => {
    await other.getByLabel('Kata sandi sekarang').fill(password)
    await other.getByLabel('Kode autentikator sekarang').fill(present)
    await other.getByLabel('Kode dari aplikasi').fill(codeAt(fromBase32(key)!, stepAt()))
    await other.getByRole('button', { name: 'Simpan' }).click()
  }
  await send('abcdef')
  await expect(other.getByText('Kata sandi atau kode salah.')).toBeVisible()
  await expect(other.locator('input[name=key]')).toHaveValue(key)
  // The code of the next step: that of the present one is used up.
  await send(codeAt(fromBase32(old.key)!, stepAt() + 1))
  await expect(other.getByText('Tersimpan.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ganti autentikator' })).toBeFocused()
  // The key that is stored now is not offered a second time.
  await expect(other.locator('input[name=key]')).toHaveCount(0)
  await page.reload()
  await expect(page).toHaveURL('/account')
  expect(await other.locator('input[name=key]').inputValue()).not.toBe(key)
})
