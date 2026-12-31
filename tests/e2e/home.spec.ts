import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

/** This year where the household is. Every entry is on 1 January, so none is ahead whatever day the test runs. */
const thisYear = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format())

async function save(page: Page, books: string, year: number, debit: string, credit: string, amount: string) {
  await page.goto(`${books}/entries/new`)
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  await entry.getByLabel('Tanggal').fill(`${year}-01-01`)
  await entry.getByLabel('Keterangan').fill(`Contoh ${year}`)
  await entry.getByLabel('Akun').nth(0).selectOption({ label: debit })
  await entry.getByLabel('Debit').nth(0).fill(amount)
  await entry.getByLabel('Akun').nth(1).selectOption({ label: credit })
  await entry.getByLabel('Kredit').nth(1).fill(amount)
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
}

/** Looks that nothing is wider than the page, no block runs into the next, and the one table of balances is not cut off. */
async function expectToFit(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 })
  const seen = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('main section, main form, main dl')]
    return {
      page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      cut: [...document.querySelectorAll('[aria-label="Saldo kas dan bank"] .overflow-x-auto')].map(
        (one) => one.scrollWidth > one.clientWidth
      ),
      wide: blocks.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.getAttribute('aria-label')),
    }
  })
  expect(seen, `at ${width} px`).toEqual({ page: true, cut: [false], wide: [] })
}

test('the home page shows the figures of the books, follows the year and fits every screen', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await expect(page.getByText('Belum ada pembukuan yang dapat Anda buka.')).toBeVisible()
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/')
  await expect(page.getByText('Pembukuan belum dibuka.')).toBeVisible()
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
  const books = new URL(page.url()).pathname

  await page.goto('/')
  await expect(page.getByText('Belum ada pengeluaran pada periode ini.')).toBeVisible()
  for (const width of [375, 1024, 1440]) await expectToFit(page, width)

  // Income 1.028.800.000 and 1.286.000.000, a quarter more; expenses 500.000.000 and 400.000.000, a fifth less.
  await save(page, books, thisYear - 1, '1000 Kas', '4000 Pendapatan', '1028800000')
  await save(page, books, thisYear - 1, '5000 Beban', '1000 Kas', '500000000')
  await save(page, books, thisYear, '1100 Bank', '4000 Pendapatan', '1286000000')
  await save(page, books, thisYear, '5000 Beban', '1100 Bank', '400000000')

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Beranda')
  const boxes = page.locator('dl > div')
  await expect(boxes).toHaveCount(4)
  // 528.800.000 of last year and 886.000.000 of this one.
  await expect(boxes.nth(0)).toContainText('1.414.800.000,00')
  await expect(boxes.nth(1)).toContainText(/1\.286\.000\.000,00.*1\.028\.800\.000,00 · \+25,0% lebih baik/)
  await expect(boxes.nth(2)).toContainText(/400\.000\.000,00.*500\.000\.000,00 · -20,0% lebih baik/)
  await expect(boxes.nth(3)).toContainText('886.000.000,00')
  const ring = page.getByRole('region', { name: 'Pengeluaran per akun' })
  await expect(ring).toContainText('400.000.000,00')
  await expect(ring.getByRole('listitem')).toHaveText('Beban 100% (tahun lalu 100%)')
  // The bars of January: 1.286.000.000 is the largest and fills the height, for both charts.
  const heights = async (title: string) => {
    const bars = page.getByRole('region', { name: title }).locator('[style*="height"]')
    return [await bars.nth(0).boundingBox(), await bars.nth(1).boundingBox()].map((box) => box!.height)
  }
  const [incomeBefore, income] = await heights('Pendapatan per bulan')
  const [expenseBefore, expense] = await heights('Pengeluaran per bulan')
  expect(income).toBeGreaterThan(100)
  expect(incomeBefore / income).toBeCloseTo(0.8)
  expect(expenseBefore / income).toBeCloseTo(500 / 1286)
  expect(expense / income).toBeCloseTo(400 / 1286)
  const balances = page.getByRole('region', { name: 'Saldo kas dan bank' }).getByRole('row')
  await expect(balances.nth(1)).toHaveText(/^1000 Kas.*528\.800\.000,00.*528\.800\.000,00$/)
  await expect(balances.nth(2)).toHaveText(/^1100 Bank.*886\.000\.000,00.*\D0,00$/)
  const latest = page.getByRole('region', { name: 'Entri terbaru' }).getByRole('row')
  await expect(latest).toHaveCount(5)
  await expect(latest.nth(1)).toHaveText(new RegExp(`^4${thisYear}-01-01Contoh ${thisYear}.*400\\.000\\.000,00$`))
  for (const width of [375, 1024, 1440]) await expectToFit(page, width)

  await page.getByLabel('Tahun').selectOption(String(thisYear - 1))
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(page).toHaveURL(new RegExp(`\\?year=${thisYear - 1}$`))
  await expect(page.getByLabel('Tahun')).toHaveValue(String(thisYear - 1))
  const last = ['1.028.800.000,00', '500.000.000,00', '528.800.000,00']
  for (const [index, amount] of last.entries()) await expect(boxes.nth(index + 1)).toContainText(amount)
  // The report of the same days has the same three.
  await page.goto(`${books}/reports/profit-loss?from=${thisYear - 1}-01-01&to=${thisYear - 1}-12-31`)
  await expect(boxes).toHaveCount(3)
  for (const [index, amount] of last.entries()) await expect(boxes.nth(index)).toContainText(amount)

  await page.goto('/')
  await page.getByRole('link', { name: 'Tambah entri jurnal' }).click()
  await expect(page).toHaveURL(`${books}/entries/new`)
})
