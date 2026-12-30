import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import readExcelFile from 'read-excel-file/node'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

/** Presses the button and reads the file the browser saves: its name, and the rows of the sheet of income and costs. */
async function download(page: Page) {
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh lembar kerja' }).click()
  const file = await saved
  const sheets = await readExcelFile(await readFile(await file.path()))
  expect(sheets.map(({ sheet }) => sheet)).toEqual(['Bulanan', 'Penghasilan dan biaya', 'Harta', 'Utang'])
  return { name: file.suggestedFilename(), rows: sheets[1].data.map((row) => row.filter((cell) => cell !== null)) }
}

test('a user gives accounts their tax lines, and each file holds what is stored by then', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Budi Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Budi Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Jurnal baru' }).click()
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  await entry.getByLabel('Tanggal').fill('2026-03-01')
  await entry.getByLabel('Keterangan').fill('Penjualan')
  await entry.getByLabel('Akun').nth(0).selectOption({ label: '1000 Kas' })
  await entry.getByLabel('Debit').nth(0).fill('1500000,50')
  await entry.getByLabel('Akun').nth(1).selectOption({ label: '4000 Pendapatan' })
  await entry.getByLabel('Kredit').nth(1).fill('1500000,50')
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)

  await page.goto('/tax')
  await page.getByRole('link', { name: 'Budi Contoh' }).click()
  await page.getByLabel('Tahun').fill('2026')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(page).toHaveURL(/\?year=2026$/)
  const lines = page.getByRole('form', { name: 'Akun dan pos pajak' })
  const save = lines.getByRole('button', { name: 'Simpan' })
  await expect(lines.getByText('4 akun belum memiliki pos pajak.')).toBeVisible()
  await lines.getByLabel('4100 Pendapatan lain').selectOption({ label: 'Penghasilan luar negeri' })
  await lines.getByLabel('5000 Beban').selectOption({ label: 'Tidak untuk pajak' })
  await save.click()
  await expect(lines.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
  await expect(lines.getByLabel('5000 Beban').locator('option:checked')).toHaveText('Tidak untuk pajak')
  await expect(page.getByText(/^Ditentukan oleh .* pada \d{4}-\d{2}-\d{2}$/)).toBeVisible()
  await expect(save).toBeFocused()

  const first = await download(page)
  expect(first.name).toBe('2026 Budi Contoh.xlsx')
  expect(first.rows).toContainEqual(['Belum ditentukan', 'Pendapatan', '4000', 'Pendapatan', 1500000.5])

  await lines.getByLabel('4000 Pendapatan').selectOption({ label: 'Omzet usaha' })
  await save.click()
  await expect(lines.getByText('1 akun belum memiliki pos pajak.')).toBeVisible()
  const second = await download(page)
  const form = 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)'
  expect(second.rows).toContainEqual(['Omzet usaha', form, 'Pendapatan', '4000', 'Pendapatan', 1500000.5])
  expect(second.rows.flat()).not.toContain('Belum ditentukan')

  // An account that is added on another page is in the form after the next save, which changes no line.
  const elsewhere = await page.context().newPage()
  await elsewhere.goto(new URL(page.url()).pathname.replace('/tax/', '/books/') + '/accounts')
  const added = elsewhere.getByRole('form', { name: 'Tambah akun' })
  await added.getByLabel('Kode').fill('4200')
  await added.getByLabel('Nama').fill('Sewa')
  await added.getByLabel('Jenis').selectOption({ label: 'Pendapatan' })
  await added.getByRole('button').click()
  await expect(elsewhere.getByRole('link', { name: 'Sewa' })).toBeVisible()
  await save.click()
  const rent = lines.getByLabel('4200 Sewa')
  await rent.selectOption({ label: 'Omzet usaha' })
  await save.click()
  await expect(lines.getByText('1 akun belum memiliki pos pajak.')).toBeVisible()
  // What is stored for it on the other page is shown, and not the choice made here before.
  await elsewhere.goto(page.url())
  await elsewhere.getByLabel('4200 Sewa').selectOption({ label: 'Belum ditentukan' })
  await elsewhere.getByRole('button', { name: 'Simpan' }).click()
  await expect(elsewhere.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
  await save.click()
  await expect(lines.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
  await expect(rent.locator('option:checked')).toHaveText('Belum ditentukan')

  // On a phone nothing is wider than the screen.
  await page.setViewportSize({ width: 375, height: 812 })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(wide).toBeLessThanOrEqual(0)
})
