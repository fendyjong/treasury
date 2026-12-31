import { expect, test } from '@playwright/test'
import pg from 'pg'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user opens books, saves an entry, changes it and finds it on the balance sheet', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')

  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  const open = page.getByRole('form', { name: 'Buka pembukuan' })
  await expect(open.getByLabel('Mata uang')).toHaveValue('IDR')
  await open.getByLabel('Mata uang').fill('XYZ')
  await open.getByRole('button', { name: 'Buka' }).click()
  await expect(open.getByText('Mata uang tidak dikenal.')).toBeVisible()
  await expect(open.getByLabel('Mata uang')).toHaveValue('XYZ')
  await open.getByLabel('Mata uang').fill('IDR')
  await open.getByRole('button', { name: 'Buka' }).click()

  await page.getByRole('link', { name: 'Jurnal baru' }).click()
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  const line = (index: number) => lines.nth(index)
  await entry.getByLabel('Tanggal').fill('2026-03-01')
  await entry.getByLabel('Keterangan').fill('Penjualan pertama')
  await entry.getByRole('button', { name: 'Tambah baris' }).click()
  await expect(lines).toHaveCount(3)
  await line(2).getByRole('button', { name: 'Hapus baris' }).click()
  await expect(lines).toHaveCount(2)
  await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
  await line(0).getByLabel('Debit').fill('1500000,50')
  await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
  await line(1).getByLabel('Kredit').fill('1500000')
  await expect(entry.getByText('Selisih')).toContainText('0,50')

  // A refusal keeps everything that was typed and chosen.
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(entry.getByText('Debit dan kredit tidak sama.')).toBeVisible()
  await expect(entry.getByLabel('Tanggal')).toHaveValue('2026-03-01')
  await expect(entry.getByLabel('Keterangan')).toHaveValue('Penjualan pertama')
  await expect(line(0).getByLabel('Akun').locator('option:checked')).toHaveText('1000 Kas')
  await line(1).getByLabel('Kredit').fill('1500000,50')
  await entry.getByRole('button', { name: 'Simpan' }).click()

  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  const its = new URL(page.url()).pathname
  await page.goto(its.replace(/\/entries.*/, ''))
  await expect(page.getByRole('row').filter({ hasText: 'Penjualan pertama' })).toContainText('1.500.000,50')
  await page.getByRole('link', { name: '1', exact: true }).click()

  const change = page.getByRole('form', { name: 'Jurnal' })
  const changed = change.getByRole('row').filter({ has: page.getByLabel('Akun') })
  await changed.nth(0).getByLabel('Debit').fill('2000000')
  await changed.nth(1).getByLabel('Kredit').fill('2000000')
  await change.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(/^Versi 2, /)).toBeVisible()
  await expect(page.getByText(/^Versi 1, /)).toBeVisible()
  await expect(changed.nth(0).getByLabel('Debit')).toHaveValue('2000000.00')

  // The form rests on the version just saved, so the next step is not refused.
  await page.getByRole('button', { name: 'Batalkan jurnal' }).click()
  await change.getByRole('button', { name: 'Pulihkan dan simpan' }).click()
  await expect(page.getByText(/^Versi 4, /)).toBeVisible()

  await page.goto(`${its.replace(/\/entries.*/, '')}/reports/balance-sheet?asOf=2026-12-31`)
  await expect(page.getByRole('region', { name: 'Aset' })).toContainText('2.000.000,00')
  await expect(page.getByRole('region', { name: 'Modal' })).toContainText('Hasil berjalan')

  // Amounts as long as a household has them, so that a box too narrow for its figure shows. With the 2.000.000 of above
  // this year has 1.286.000.000, a quarter more than the year before.
  const books = its.replace(/\/entries.*/, '')
  for (const [day, amount] of [
    ['2025-03-01', '1028800000'],
    ['2026-04-01', '1284000000'],
  ]) {
    await page.goto(`${books}/entries/new`)
    await entry.getByLabel('Tanggal').fill(day)
    await entry.getByLabel('Keterangan').fill('Penjualan besar')
    await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
    await line(0).getByLabel('Debit').fill(amount)
    await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
    await line(1).getByLabel('Kredit').fill(amount)
    await entry.getByRole('button', { name: 'Simpan' }).click()
    await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  }

  const profitLoss = (year: number) => `${books}/reports/profit-loss?from=${year}-01-01&to=${year}-12-31`
  await page.goto(profitLoss(2026))
  const boxes = page.locator('dl > div')
  await expect(boxes).toHaveCount(3)
  await expect(boxes.nth(2)).toContainText('Hasil')
  await expect(boxes.nth(2)).toContainText('1.286.000.000,00')
  await expect(boxes.nth(2)).toContainText(/Tahun lalu Rp\s1\.028\.800\.000,00 · \+25,0% lebih baik/)

  /** How many boxes stand in the first row, after a look that nothing is too wide and no figure takes a second line. */
  const inFirstRow = async (width: number) => {
    await page.setViewportSize({ width, height: 800 })
    const seen = await page.evaluate(() => {
      const fits = (one: Element) => one.scrollWidth <= one.clientWidth
      const isOneLine = (one: Element) => one.clientHeight <= parseFloat(getComputedStyle(one).lineHeight) + 1
      return {
        page: fits(document.documentElement),
        boxes: [...document.querySelectorAll('dl, dl > div')].every(fits),
        figures: [...document.querySelectorAll('dl dt + dd')].every(isOneLine),
        tops: [...document.querySelectorAll('dl > div')].map((one) => one.getBoundingClientRect().top),
      }
    })
    expect(seen).toMatchObject({ page: true, boxes: true, figures: true })
    return seen.tops.filter((top) => top === seen.tops[0]).length
  }
  expect(await inFirstRow(375)).toBe(1)
  expect(await inFirstRow(1024)).toBe(2)
  // By the font of the machine these amounts leave place for two or for three; short ones always for three.
  expect(await inFirstRow(1440)).toBeGreaterThan(1)
  await page.goto(profitLoss(2020))
  await expect(boxes).toHaveCount(3)
  expect(await inFirstRow(1440)).toBe(3)
})

test('a user adds an account, makes it private and gives access to it', async ({ page }) => {
  const user = await createUser()
  const friend = await createUser({ household: user.household })
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Daftar akun' }).click()

  const form = page.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('1000')
  await form.getByLabel('Nama').fill('Kas Kecil')
  // The group follows the type, and a cash account has none.
  await form.getByLabel('Jenis').selectOption({ label: 'Kewajiban' })
  await expect(form.getByLabel('Kelompok arus kas').locator('option:checked')).toHaveText('Pendanaan')
  await expect(form.getByRole('checkbox')).toHaveCount(0)
  await form.getByLabel('Jenis').selectOption({ label: 'Aset' })
  await form.getByRole('checkbox', { name: 'Kas atau bank' }).click()
  await expect(form.getByLabel('Kelompok arus kas')).toHaveCount(0)
  await form.getByRole('button').click()
  await expect(form.getByText('Kode sudah dipakai.')).toBeVisible()
  await expect(form.getByRole('checkbox')).toBeChecked()
  await form.getByLabel('Kode').fill('1010')
  await form.getByRole('button').click()
  await page.getByRole('link', { name: 'Kas Kecil' }).click()

  const own = page.getByRole('form', { name: 'Pribadi' })
  await own.getByRole('checkbox').click()
  await own.getByRole('button').click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('button', { name: 'Hanya lihat' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()
  await page.reload()
  await expect(own.getByRole('checkbox')).toBeChecked()

  await page.getByRole('button', { name: 'Hapus' }).click()
  await expect(page).toHaveURL(/\/accounts$/)
  await expect(page.getByRole('link', { name: 'Kas Kecil' })).toHaveCount(0)
})

test('a user who may only add accounts gets an empty form after each, and may own a cash account', async ({
  page,
  browser,
}) => {
  const keeper = await createUser()
  // Of another household: a member of this one would see every account.
  const friend = await createUser()
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(page, keeper)
  await setUpAndSignIn(theirs, friend)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('checkbox', { name: 'Tambah akun' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  const given = page.getByRole('listitem').filter({ hasText: `(${friend.username})` })
  await expect(given).toContainText('Tambah akun')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Daftar akun' })).toBeVisible()

  await theirs.goto('/books')
  await theirs.getByRole('link', { name: 'Toko Contoh' }).click()
  await theirs.getByRole('link', { name: 'Daftar akun' }).click()
  const form = theirs.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('2100')
  await form.getByLabel('Nama').fill('Utang Lain')
  await form.getByLabel('Jenis').selectOption({ label: 'Kewajiban' })
  await form.getByRole('button').click()
  // They may not see the new account, so the empty form is the only sign that it was added.
  await expect(form.getByLabel('Kode')).toHaveValue('')
  await expect(form.getByLabel('Nama')).toHaveValue('')
  await expect(form.getByLabel('Jenis').locator('option:checked')).toHaveText('Aset')

  await form.getByLabel('Kode').fill('1910')
  await form.getByLabel('Nama').fill('Kas Titipan')
  await form.getByRole('checkbox', { name: 'Kas atau bank' }).click()
  await expect(form.getByLabel('Pemilik').locator('option')).toHaveText([keeper.username, friend.username])
  await form.getByLabel('Pemilik').selectOption({ label: friend.username })
  await form.getByRole('button').click()
  await expect(theirs.getByRole('row').filter({ hasText: 'Kas Titipan' })).toContainText('Pribadi')
  await other.close()
})

test('an admin takes the private account of a switched-off user, opens it, and the household is told', async ({
  page,
}) => {
  const admin = await createUser()
  const gone = await createUser({ household: admin.household, role: 'reader' })
  await setUpAndSignIn(page, admin)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Daftar akun' })).toBeVisible()

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(
      `insert into books_accounts (taxpayer_id, code, name, type, flow, is_cash, owner_user_id, private)
       select taxpayers.id, '1900', 'Kas Titipan', 'asset', 'operating', true, users.id, true
       from taxpayers join users using (household_id) where username = $1`,
      [gone.username]
    )
    await client.query('update users set switched_off_at = now() where username = $1', [gone.username])
  } finally {
    await client.end()
  }

  await page.getByRole('link', { name: 'Daftar akun' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Kas Titipan' })
  const form = page.getByRole('form', { name: '1900 Kas Titipan' })
  await expect(page.getByText(`Pemilik: ${gone.username}`)).toBeVisible()
  await expect(row).toHaveCount(0)
  const to = form.getByLabel('Pemilik baru')
  await expect(to).toHaveValue('')
  // Without a choice the browser does not send it.
  await form.getByRole('button', { name: 'Berikan' }).click()
  await expect(form).toBeVisible()
  await to.selectOption({ label: admin.username })
  await form.getByRole('button', { name: 'Berikan' }).click()
  await expect(form).toHaveCount(0)
  await expect(page.getByText('Akun tanpa pemilik aktif')).toHaveCount(0)
  await expect(row).toContainText('Pribadi')

  await row.getByRole('link', { name: 'Kas Titipan' }).click()
  await expect(page).toHaveURL(/\/accounts\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('form', { name: 'Pribadi' }).getByRole('checkbox')).toBeChecked()
  const told = `${admin.username} memberikan akun kas atau bank milik ${gone.username} kepada ${admin.username} pada `
  await expect(page.getByRole('link', { name: told })).toHaveAttribute('href', '/books')
})
