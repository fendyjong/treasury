import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn, signIn } from './helpers'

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

test('an unknown address sends somebody signed out to the sign-in page, without the menu', async ({ browser }) => {
  // Not the page signed in above with its cookies cleared: an answer still on its way sends the session's cookie again.
  const page = await browser.newPage()
  await page.goto('/nothing-here')
  await expect(page).toHaveURL('/sign-in')
  await expect(page.locator('input[name=username]')).toBeVisible()
  await expect(entries(page)).toHaveCount(0)
  await page.close()
})

test('an unknown address is not found inside the menu for somebody signed in', async ({ page }) => {
  expect((await page.goto('/nothing-here'))?.status()).toBe(404)
  await expect(page.getByText('This page could not be found.')).toBeVisible()
  await expect(entries(page)).toHaveCount(7)
})

test('somebody signed out is sent nothing of the menu', async ({ browser, request }) => {
  const page = await browser.newPage()
  for (const address of ['/', '/books', '/nothing-here']) {
    const answer = await request.get(address, { maxRedirects: 0 })
    expect.soft(await answer.text()).not.toContain('/households')

    // What the browser asks for at a move by a link.
    const data = await request.get(`${address}?_rsc`, { maxRedirects: 0, headers: { RSC: '1' } })
    const body = await data.text()
    expect.soft(body).not.toBe('')
    expect.soft(body).not.toContain('/households')

    await page.goto(address)
    await expect(page).toHaveURL('/sign-in')
  }
  await page.close()
})

test('the menu is there after Back in a tab that was signed out and is signed in from another one', async ({
  browser,
}) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const user = await createUser()
  const own = { ...user, ...(await setUpAndSignIn(page, user)) }
  await entries(page).filter({ hasText: 'Rumah tangga' }).click()
  await expect(page).toHaveURL('/households')
  await entries(page).filter({ hasText: 'Pembukuan' }).click()
  await expect(page).toHaveURL('/books')

  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/sign-in')
  // What the browser keeps of this answer is used again below.
  await page.goBack()
  await expect(page).toHaveURL('/sign-in')
  await expect(page.locator('input[name=username]')).toBeVisible()

  const other = await context.newPage()
  await other.goto('/sign-in')
  await signIn(other, own)
  await expect(other).toHaveURL('/')

  await page.goBack()
  await expect(entries(page)).toHaveCount(7)
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
  await context.close()
})
