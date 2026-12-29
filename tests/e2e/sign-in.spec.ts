import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn, signIn } from './helpers'

test.setTimeout(180_000)

test('a user sets up, adds a taxpayer, signs out and signs in again', async ({ page, context }) => {
  await page.goto('/')
  await expect(page).toHaveURL('/sign-in')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Masuk')
  await page.getByRole('link', { name: 'Pertama kali?' }).click()
  await expect(page).toHaveURL('/sign-in/setup')

  const user = await createUser()
  const own = { ...user, ...(await setUpAndSignIn(page, user)) }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treasury')
  const session = (await context.cookies()).find(({ name }) => name === 'session')
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', secure: false, path: '/' })
  await page.goto('/sign-in')
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Rumah tangga' }).click()
  await expect(page.getByText('Negara: Indonesia')).toBeVisible()
  await expect(page.getByText('Belum ada wajib pajak.')).toBeVisible()
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByLabel('Jenis').selectOption({ label: 'Badan usaha' })
  await add.getByRole('button').click()
  const taxpayer = page.getByRole('listitem').filter({ hasText: 'Badan usaha' })
  await expect(taxpayer).toContainText('Toko Contoh')
  await expect(add.getByLabel('Nama')).toHaveValue('')

  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('checkbox', { name: 'Ini saya sendiri' }).click()
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Budi Contoh')
  await expect(add.getByRole('checkbox')).toHaveCount(0)

  await taxpayer.getByRole('textbox').fill('Toko Baru')
  await taxpayer.getByRole('button', { name: 'Simpan' }).click()
  await expect(taxpayer).toContainText('Toko Baru')
  await expect(taxpayer.getByRole('textbox')).toHaveValue('Toko Baru')

  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/sign-in')
  await page.goto('/households')
  await expect(page).toHaveURL('/sign-in')

  await signIn(page, own, 'abcdef')
  await expect(page.getByText('Nama pengguna, kata sandi, atau kode salah.')).toBeVisible()
  await expect(page.locator('input[name=username]')).toHaveValue(user.username)
  await signIn(page, own)
  await expect(page).toHaveURL('/')
  await expect(page.getByText(user.username)).toBeVisible()
})

test('the language chosen on the sign-in page stays after the setup', async ({ page }) => {
  await page.goto('/sign-in')
  await page.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in')

  await setUpAndSignIn(page, await createUser())
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
})

test('a setup that is refused says why and keeps the same key', async ({ page }) => {
  const user = await createUser()
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill('0000-0000-0000')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('kode penyiapan salah')).toBeVisible()
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').click()

  const key = await page.locator('input[name=key]').inputValue()
  await expect(page.getByText(key)).toBeVisible()
  await page.locator('input[name=password]').fill('one long example')
  await page.locator('input[name=repeatPassword]').fill('another example')
  await page.locator('input[name=code]').fill('abcdef')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Kedua kata sandi tidak sama.')).toBeVisible()
  await expect(page.locator('input[name=key]')).toHaveValue(key)
})
