import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

async function addTaxpayer(page: Page) {
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').press('Space')
  await expect(page.getByRole('link', { name: 'Akses: Toko Contoh' })).toBeVisible()
}

test('after the first step of the setup, and after the last, the focus is on the heading of the page', async ({
  page,
}) => {
  const user = await createUser()
  const heading = page.getByRole('heading', { level: 1 })
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').press('Space')
  await expect(page.locator('input[name=key]')).toBeAttached()
  await expect(heading).toBeFocused()

  await setUpAndSignIn(page, user)
  await expect(heading).toHaveText('Treasury')
  await expect(heading).toBeFocused()
})

test('Enter in a field of the first step of the setup leaves the focus on the heading too', async ({ page }) => {
  const user = await createUser()
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('input[name=setupCode]').press('Enter')
  await expect(page.locator('input[name=key]')).toBeAttached()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('giving access keeps the focus on the button, is sent once, and taking it back moves the focus to the heading', async ({
  page,
}) => {
  const user = await createUser()
  const friend = await createUser()
  await setUpAndSignIn(page, user)
  await addTaxpayer(page)
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()

  const form = page.getByRole('form', { name: 'Beri akses' })
  const name = form.getByLabel('Nama pengguna')
  const save = form.getByRole('button', { name: 'Simpan' })
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await name.fill(`${friend.username}-x`)
  await save.press('Space')
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
  await expect(save).toBeFocused()

  let sent = 0
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/access', async (route) => {
    if (route.request().method() === 'POST') {
      sent += 1
      await held
    }
    await route.continue()
  })
  await name.fill(friend.username)
  await save.press('Space')
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await expect(save).toBeFocused()
  await page.keyboard.press('Space')
  await name.press('Enter')
  await save.focus()
  answer()
  const back = page.getByRole('button', { name: `Cabut: ${friend.username}` })
  await expect(back).toBeVisible()
  await expect(save).not.toHaveAttribute('aria-disabled')
  await expect(save).toBeFocused()
  // React would send a second press only after the first answer, so what was sent is counted here.
  expect(sent).toBe(1)

  await back.press('Space')
  await expect(back).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('after a request is refused the focus is on the heading of its list', async ({ page, browser }) => {
  // With only an admin who cannot sign in, adding a user is a request.
  const user = await createUser({ role: 'manager' })
  await createUser({ household: user.household })
  const siti = await createUser({ household: user.household, role: 'manager' })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  await theirs.goto('/households/people')
  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(`${siti.username}-b`)
  await add.getByRole('button', { name: 'Ajukan' }).press('Space')
  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await others.close()

  await page.goto('/households/requests')
  const refuse = page.getByRole('button', { name: 'Tolak' })
  await refuse.press('Space')
  await expect(refuse).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Menunggu' }).getByRole('heading')).toBeFocused()
})

test('a form that is made anew, and a move to another page, leave the focus on the heading above', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  await setUpAndSignIn(await others.newPage(), siti)
  await others.close()
  await setUpAndSignIn(page, user)
  await addTaxpayer(page)
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).press('Space')
  await page.getByRole('link', { name: 'Daftar akun' }).click()

  const form = page.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('1910')
  await form.getByLabel('Nama').fill('Kas Kecil')
  await form.getByRole('button').press('Space')
  await expect(form.getByLabel('Kode')).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Tambah akun' })).toBeFocused()

  await page.getByRole('link', { name: 'Kas Kecil' }).click()
  await page.getByRole('button', { name: 'Hapus' }).press('Space')
  await expect(page).toHaveURL(/\/accounts$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Daftar akun: Toko Contoh')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await page.goto('/households/people')
  await page.getByRole('link', { name: 'Serahkan wajib pajak: Toko Contoh' }).click()
  const over = page.getByRole('form', { name: 'Serahkan wajib pajak' })
  await over.getByLabel('Kepada (nama pengguna)').fill(siti.username)
  await over.getByRole('checkbox', { name: 'Saya mengerti' }).click()
  await over.getByRole('button', { name: 'Serahkan' }).press('Space')
  await expect(page).toHaveURL('/households/people')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Orang dan perubahan')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})
