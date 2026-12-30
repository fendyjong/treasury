import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

// Without the user's own name at the foot, which leads to their account.
const entries = (page: Page) => page.getByRole('navigation').locator('a:not([href="/account"])')

test.beforeEach(async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
})

test('starts in Indonesian and follows the language a member picks', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'id')
  await expect(entries(page)).toHaveText([
    'Beranda',
    'Rumah tangga',
    'Pembukuan',
    'Aset',
    'Dokumen',
    'Pajak',
    'Asisten',
  ])
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treasury')

  await page.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(entries(page)).toHaveText(['Home', 'Households', 'Books', 'Assets', 'Documents', 'Tax', 'Assistant'])

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
})

test('the menu of a server admin ends with the page Server', async ({ browser }) => {
  // Of their own: the page of the other tests is signed in already.
  const context = await browser.newContext()
  const page = await context.newPage()
  await setUpAndSignIn(page, await createUser({ role: 'reader', serverAdmin: true }))
  await expect(entries(page)).toHaveText([
    'Beranda',
    'Rumah tangga',
    'Pembukuan',
    'Aset',
    'Dokumen',
    'Pajak',
    'Asisten',
    'Server',
  ])
  await context.close()
})

test('on a phone the menu button opens the navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(entries(page)).toHaveCount(0)

  await page.getByRole('button', { name: 'Buka navigasi' }).click()
  await expect(page.getByRole('button', { name: 'Tutup navigasi' })).toBeVisible()
  await entries(page).filter({ hasText: 'Pembukuan' }).click()
  await expect(page).toHaveURL('/books')
  await expect(entries(page)).toHaveCount(0)
})

test('on a phone the way to the own account closes the menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Buka navigasi' }).click()
  await page.getByRole('navigation').locator('a[href="/account"]').click()
  await expect(page).toHaveURL('/account')
  await expect(page.getByRole('button', { name: 'Tutup navigasi' })).toHaveCount(0)
})
