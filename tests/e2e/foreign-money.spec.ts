import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user buys dollars twice, sells a part with the button and finds the gain and what is held', async ({
  page,
}) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Valuta')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Valuta')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Valuta' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Daftar akun' }).click()
  await expect(page).toHaveURL(/\/accounts$/)
  const books = new URL(page.url()).pathname.replace(/\/accounts.*/, '')

  const account = page.getByRole('form', { name: 'Tambah akun' })
  await account.getByLabel('Kode').fill('1010')
  await account.getByLabel('Nama').fill('Kas Dolar')
  await expect(account.getByLabel('Mata uang')).toHaveCount(0)
  await account.getByLabel('Kas atau bank').click()
  await account.getByLabel('Mata uang').fill('usd')
  await account.getByRole('button', { name: 'Tambah akun' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Kas Dolar' })).toContainText('USD')
  await expect(page.getByRole('row').filter({ hasText: '4900' })).toContainText('Laba selisih kurs')

  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  const button = entry.getByRole('button', { name: 'Hitung valuta asing' })
  const date = entry.getByLabel('Tanggal', { exact: true })
  const description = entry.getByLabel('Keterangan')
  const start = async (day: string, what?: string) => {
    await page.goto(`${books}/entries/new`)
    await date.fill(day)
    if (what) await description.fill(what)
    await lines.nth(0).getByLabel('Akun').selectOption({ label: '1010 Kas Dolar' })
  }
  const save = async () => {
    await entry.getByRole('button', { name: 'Simpan' }).click()
    await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  }

  for (const [day, rate, value] of [
    ['2026-01-05', '14000', '1400000.00'],
    ['2026-02-10', '16000', '1600000.00'],
  ]) {
    await start(day, 'Beli dolar')
    await entry.getByLabel('Jumlah dalam USD').fill('100')
    await entry.getByLabel('Kurs, IDR untuk 1 USD').fill(rate)
    await expect(lines.nth(0).getByLabel('Debit')).toHaveValue(value)
    await expect(button).toBeHidden()
    await lines.nth(1).getByLabel('Akun').selectOption({ label: '1000 Kas' })
    await lines.nth(1).getByLabel('Kredit').fill(value)
    await save()
  }

  await start('2026-03-01')
  const what = entry.getByLabel('Uang dalam USD')
  await what.focus()
  await what.selectOption({ label: 'Keluar' })
  await expect(button).toBeVisible()
  // The button goes again, and the focus stays where the user works.
  await what.selectOption({ label: 'Dibeli atau diterima' })
  await expect(button).toBeHidden()
  await expect(what).toBeFocused()
  await what.selectOption({ label: 'Keluar' })
  const amount = entry.getByLabel('Jumlah dalam USD')
  await amount.fill('150')
  await lines.nth(1).getByLabel('Akun').selectOption({ label: '1100 Bank' })
  await lines.nth(1).getByLabel('Debit').fill('2400000')

  /** What the button leaves: the value that goes out, one line for the gain, and nothing saved. */
  const worked = async (value: string, gain: string, typed: string) => {
    await expect(lines.nth(0).getByLabel('Kredit')).toHaveValue(value)
    await expect(lines).toHaveCount(3)
    await expect(lines.nth(2).getByLabel('Akun').locator('option:checked')).toHaveText('4900 Laba selisih kurs')
    await expect(lines.nth(2).getByLabel('Kredit')).toHaveValue(gain)
    await expect(date).toHaveValue('2026-03-01')
    await expect(description).toHaveValue(typed)
    await expect(page).toHaveURL(/\/entries\/new$/)
  }

  // The button does not ask for what only saving needs.
  await button.click()
  await worked('2200000.00', '200000.00', '')
  await description.fill('Jual dolar')
  await expect(lines.nth(0).getByLabel('Kredit')).toHaveValue('2200000.00')

  // Another amount empties the value: saving is refused, and pressing again takes the refusal away and saves nothing.
  await amount.fill('100')
  await expect(lines.nth(0).getByLabel('Kredit')).toHaveValue('')
  await entry.getByRole('button', { name: 'Simpan' }).click()
  const refusal = entry.getByText('Tekan "Hitung valuta asing".')
  await expect(refusal).toBeVisible()
  await button.click()
  await worked('1400000.00', '1000000.00', 'Jual dolar')
  await expect(refusal).toBeHidden()
  await amount.fill('150')
  await button.click()
  await worked('2200000.00', '200000.00', 'Jual dolar')
  await save()

  await page.goto(`${books}/accounts`)
  await page.getByRole('link', { name: 'Kas Dolar' }).click()
  const held = page.getByRole('row').filter({ hasText: '2026-02-10' }).first()
  await expect(held).toContainText('16000')
  await expect(held).toContainText('50,00')
  await expect(held).toContainText('800.000,00')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Saldo kas dan bank' })).toContainText('50,00')
})
