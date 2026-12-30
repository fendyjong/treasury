import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

// The one that `openrouter-stand-in.mjs` accepts.
const KEY = 'kunci contoh yang diterima'

/** Every text that the server sends to the page, whole answers included. */
function textsSentTo(page: Page) {
  const texts: Promise<string>[] = []
  page.on('response', (response) => {
    // A redirect has no body, and one of a page that was left cannot be read any more.
    if (response.url().includes('/assistant')) texts.push(response.text().catch(() => ''))
  })
  return () => Promise.all(texts)
}

test('a household enters its key, picks a model, finds both again, and removes the key', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  const sent = textsSentTo(page)
  await page.goto('/assistant')
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Asisten')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(page.getByText('Belum ada yang dipakai.')).toBeVisible()

  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
  await field.fill('kunci yang salah')
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await expect(page.getByText('OpenRouter tidak menerima kunci ini.')).toBeVisible()
  await expect(field).toHaveValue('kunci yang salah')

  await field.fill(` ${KEY} `)
  await page.getByRole('button', { name: 'Simpan kunci' }).press('Space')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  // What was typed is gone from the page.
  await expect(field).toHaveValue('')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await expect(page.getByText('Pilih model untuk memakai asisten.')).toBeVisible()
  const save = page.getByRole('button', { name: 'Simpan model' })
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Pilih model untuk memakai asisten.' })).toBeVisible()
  const model = page.getByRole('combobox', { name: 'Model' })
  // The third one may keep prompts, so it is not offered.
  await model.fill('Contoh')
  await expect(page.getByRole('option')).toHaveCount(2)
  await model.fill('awar')
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option')).toContainText('$1,50 masuk · $6,00 keluar, per sejuta token')
  await page.getByRole('option', { name: 'Contoh: Mawar' }).click()
  // A clicked option focuses the input again a frame later, which would take the Space; the list is gone only after that.
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await save.press('Space')
  await expect(page.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)

  await page.reload()
  await expect(model).toHaveValue('Contoh: Mawar')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ganti kunci' })).toBeVisible()

  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  await dialog.getByRole('button', { name: 'Hapus kunci' }).press('Space')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(model).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  const texts = await sent()
  expect(texts.some((text) => text.includes('rima'))).toBe(true)
  expect(texts.filter((text) => text.includes(KEY))).toEqual([])
})

test('the picker follows a model that was picked elsewhere', async ({ page, context }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/assistant')
  const model = page.getByRole('combobox', { name: 'Model' })
  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
  await field.fill(KEY)
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await expect(model).toHaveValue('')

  const other = await context.newPage()
  await other.goto('/assistant')
  await other.getByRole('combobox', { name: 'Model' }).fill('awar')
  await other.getByRole('option', { name: 'Contoh: Mawar' }).click()
  await other.getByRole('button', { name: 'Simpan model' }).click()
  await expect(other.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)

  // Replacing the key brings the page up to date without loading it again.
  await field.fill(KEY)
  await page.getByRole('button', { name: 'Ganti kunci' }).click()
  await expect(model).toHaveValue('Contoh: Mawar')
})
