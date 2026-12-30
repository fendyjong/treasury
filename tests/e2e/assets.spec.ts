import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn, type NewUser } from './helpers'

test.setTimeout(180_000)

const MB = 1024 * 1024
/** A sample of one kind: its first bytes tell the kind, and the rest is filled up. */
const sample = (name: string, start: string | number[], size = 1024) => {
  const buffer = Buffer.alloc(size, 'x')
  Buffer.from(start as string).copy(buffer)
  return { name, mimeType: 'application/octet-stream', buffer }
}
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Signs the user in and gives them a taxpayer with open books; the address of those. */
async function openBooks(page: Page, user: NewUser) {
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('link', { name: 'Akses: Toko Contoh' })).toBeVisible()
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
  return new URL(page.url()).pathname
}

type Line = { account: string; debit?: string; credit?: string }

/** Fills in a new entry of two lines and leaves it unsent. */
async function fillEntry(page: Page, books: string, date: string, description: string, lines: [Line, Line]) {
  await page.goto(`${books}/entries/new`)
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  await entry.getByLabel('Tanggal').fill(date)
  await entry.getByLabel('Keterangan').fill(description)
  const rows = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  for (const [index, { account, debit, credit }] of lines.entries()) {
    const line = rows.nth(index)
    await line.getByLabel('Akun').selectOption({ label: account })
    if (debit) await line.getByLabel('Debit').fill(debit)
    if (credit) await line.getByLabel('Kredit').fill(credit)
  }
  return entry
}

async function saveEntry(page: Page) {
  await page.getByRole('form', { name: 'Jurnal baru' }).getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
}

const files = (page: Page) => page.getByRole('region', { name: 'Berkas' })

test('an asset from its purchase to its sale, with its files, a payment and an assessed value', async ({ page }) => {
  const books = await openBooks(page, await createUser())
  const purchase = await fillEntry(page, books, '2023-03-01', 'Beli tanah', [
    { account: '1500 Aset tetap', debit: '1500000' },
    { account: '1000 Kas', credit: '1500000' },
  ])
  // Only the line on the fixed assets asks for an asset, and the field goes with the account.
  const asset = purchase.getByLabel('Aset', { exact: true })
  await expect(asset).toHaveCount(1)
  await asset.selectOption({ label: 'Aset baru' })
  await purchase.getByLabel('Nama aset').fill('Tanah Contoh')
  await purchase.getByLabel('Tahun perolehan').fill('2023')
  await purchase.getByText('Keterangan lain').click()
  await expect(purchase.getByLabel('Negara')).toHaveValue('ID')
  await purchase.getByLabel('Jumlah').fill('1,5')
  await purchase.getByLabel('Satuan').fill('ha')
  await saveEntry(page)

  await files(page)
    .locator('input[type=file]')
    .setInputFiles([sample('foto.png', PNG), sample('akta.pdf', '%PDF-1.7', 15 * MB)])
  for (const [name, type, size] of [
    ['foto.png', 'image/png', 1024],
    ['akta.pdf', 'application/pdf', 15 * MB],
  ] as const) {
    const link = files(page).getByRole('link', { name, exact: true })
    // Both links appear only after the last answer, and 15 MB take long on a busy computer.
    await expect(link).toBeVisible({ timeout: 60_000 })
    const answer = await page.request.get((await link.getAttribute('href'))!)
    expect(answer.headers()['content-type']).toBe(type)
    expect(await answer.body()).toHaveLength(size)
  }

  const payment = await fillEntry(page, books, '2024-04-01', 'Pajak tanah', [
    { account: '5100 Pajak', debit: '7000' },
    { account: '1000 Kas', credit: '7000' },
  ])
  const paid = payment.getByLabel('Aset', { exact: true })
  await paid.selectOption({ label: 'Tanah Contoh (2023)' })
  // An account that takes no asset clears the choice, so it does not come back with the next one.
  const account = payment
    .getByRole('row')
    .filter({ has: page.getByLabel('Akun') })
    .first()
    .getByLabel('Akun')
  await account.selectOption({ label: '1000 Kas' })
  await expect(paid).toHaveCount(0)
  await account.selectOption({ label: '5100 Pajak' })
  await expect(paid).toHaveValue('')
  await paid.selectOption({ label: 'Tanah Contoh (2023)' })
  await saveEntry(page)
  await files(page).locator('input[type=file]').setInputFiles(sample('kuitansi.pdf', '%PDF-1.7'))
  await expect(files(page).getByRole('link', { name: 'kuitansi.pdf', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Tanah Contoh (2023)' }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tanah Contoh')
  await expect(page.getByRole('link', { name: 'Pajak tanah' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'kuitansi.pdf', exact: true })).toBeVisible()
  const form = page.getByRole('form', { name: 'Aset' })
  await expect(form.getByLabel('Jumlah')).toHaveValue('1,5')
  await form.getByLabel('Nilai menurut kantor pajak: Tahun').selectOption('2024')
  await form.getByRole('button', { name: 'Tambah tahun' }).click()
  await form.getByLabel('Nilai menurut kantor pajak 2024').fill('1.500')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Ada isian yang tidak sah: Nilai menurut kantor pajak.')).toBeVisible()
  await form.getByLabel('Nilai menurut kantor pajak 2024').fill('900000')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(/^Versi 2, /)).toBeVisible()
  await expect(form.getByLabel('Nilai menurut kantor pajak 2024')).toHaveValue('900000,00')
  await expect(page.getByText('Riwayat ini utuh.')).toBeVisible()

  const sale = await fillEntry(page, books, '2024-09-01', 'Jual tanah', [
    { account: '1000 Kas', debit: '1500000' },
    { account: '1500 Aset tetap', credit: '1500000' },
  ])
  await sale.getByLabel('Aset', { exact: true }).selectOption({ label: 'Tanah Contoh (2023)' })
  await saveEntry(page)

  await page.goto('/assets')
  await page.getByRole('main').getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByLabel('Akhir tahun').fill('2024')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Tanah Contoh' })
  await expect(row).toContainText('Dijual pada 2024')
  await expect(row).toContainText('1.500.000,00')
  await expect(row).toContainText('900.000,00')
})

test('on a phone the fields of a new asset are as wide as the screen and stay in view beside the lines', async ({
  page,
}) => {
  const books = await openBooks(page, await createUser())
  await page.setViewportSize({ width: 375, height: 800 })
  const entry = await fillEntry(page, books, '2023-03-01', 'Beli tanah', [
    { account: '1500 Aset tetap', debit: '5' },
    { account: '1000 Kas', credit: '5' },
  ])
  await entry.getByLabel('Aset', { exact: true }).selectOption({ label: 'Aset baru' })
  const scrolled = (left: number) =>
    entry.getByRole('table').evaluate((table, left) => {
      const box = table.parentElement!.parentElement!
      box.scrollLeft = left
      return box.scrollLeft
    }, left)
  const name = entry.getByLabel('Nama aset')
  for (const left of [0, 200]) {
    expect(await scrolled(left)).toBe(left)
    const { x, width } = (await name.boundingBox())!
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(375)
    expect(width).toBeGreaterThan(280)
  }
})

test('files: a wrong one does not stop the others, a removal asks first, and who only views gets no button', async ({
  page,
  browser,
}) => {
  const keeper = await createUser()
  const friend = await createUser()
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(theirs, friend)
  const books = await openBooks(page, keeper)
  await fillEntry(page, books, '2024-03-01', 'Belanja', [
    { account: '5000 Beban', debit: '5' },
    { account: '1000 Kas', credit: '5' },
  ])
  await saveEntry(page)
  const entry = new URL(page.url()).pathname

  const field = files(page).locator('input[type=file]')
  await field.setInputFiles([sample('satu.pdf', '%PDF-1.7'), sample('dua.txt', 'tulisan'), sample('tiga.png', PNG)])
  await expect(files(page).getByRole('link', { name: 'satu.pdf', exact: true })).toBeVisible()
  await expect(files(page).getByRole('link', { name: 'tiga.png', exact: true })).toBeVisible()
  await expect(files(page).getByRole('alert')).toHaveText('dua.txt: Hanya PDF, JPEG, PNG, dan WebP.')
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  let sent = 0
  let held: Promise<void> | undefined
  await page.route(`**${entry}`, async (route) => {
    if (route.request().method() === 'POST') {
      sent += 1
      await held
    }
    await route.continue()
  })
  await field.setInputFiles(sample('besar.pdf', '%PDF-1.7', 20 * MB + 1))
  await expect(files(page).getByRole('alert')).toContainText('besar.pdf: ')
  expect(sent).toBe(0)

  const dialog = page.getByRole('dialog')
  const remove = (name: string) => files(page).getByRole('button', { name: `Hapus: ${name}` })
  await remove('satu.pdf').click()
  await expect(dialog).toContainText('satu.pdf')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toBe(0)

  const heading = files(page).getByRole('heading')
  const add = files(page).getByRole('button', { name: 'Tambah foto atau berkas' })
  const hold = () => {
    let answer = () => {}
    held = new Promise<void>((resolve) => (answer = resolve))
    return () => answer()
  }
  await field.setInputFiles([sample('lima.pdf', '%PDF-1.7'), sample('enam.pdf', '%PDF-1.7')])
  await expect(files(page).getByRole('listitem')).toHaveCount(4)
  sent = 0

  // Confirmed in the dialog, which would give the focus back to the button that had it before.
  await add.focus()
  await remove('lima.pdf').press('Enter')
  const first = hold()
  const confirmed = dialog.getByRole('button', { name: 'Hapus' })
  await confirmed.press('Enter')
  await expect(confirmed).toHaveAttribute('aria-disabled', 'true')
  await confirmed.press('Enter')
  first()
  await expect(remove('lima.pdf')).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  await expect(heading).toBeFocused()
  expect(sent).toBe(1)

  // A control outside the row keeps the focus.
  const second = hold()
  await remove('enam.pdf').click()
  await dialog.getByRole('button', { name: 'Hapus' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await add.focus()
  second()
  await expect(remove('enam.pdf')).toHaveCount(0)
  await expect(add).toBeFocused()
  expect(sent).toBe(2)

  // Closed while the answer was awaited; the second one is the last file.
  for (const [name, close] of [
    ['satu.pdf', () => dialog.getByRole('button', { name: 'Batal' }).click()],
    ['tiga.png', () => page.keyboard.press('Escape')],
  ] as const) {
    const answer = hold()
    await remove(name).click()
    const confirm = dialog.getByRole('button', { name: 'Hapus' })
    await confirm.click()
    await expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await close()
    await expect(dialog).toHaveCount(0)
    answer()
    await expect(remove(name)).toHaveCount(0)
    await expect(heading).toBeFocused()
  }
  await expect(files(page).getByRole('listitem')).toHaveCount(0)
  expect(sent).toBe(4)

  held = undefined
  await field.setInputFiles(sample('empat.pdf', '%PDF-1.7'))
  await expect(files(page).getByRole('link', { name: 'empat.pdf', exact: true })).toBeVisible()

  // Somebody else removed the file while the dialog was open: the refusal takes the row away.
  await field.setInputFiles(sample('tujuh.pdf', '%PDF-1.7'))
  await add.focus()
  await remove('tujuh.pdf').click()
  const tab = await page.context().newPage()
  await tab.goto(entry)
  await files(tab).getByRole('button', { name: 'Hapus: tujuh.pdf' }).click()
  await tab.getByRole('dialog').getByRole('button', { name: 'Hapus' }).click()
  await expect(files(tab).getByRole('listitem')).toHaveCount(1)
  await tab.close()
  await dialog.getByRole('button', { name: 'Hapus' }).click()
  await expect(remove('tujuh.pdf')).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  await expect(heading).toBeFocused()

  await page.goto('/households')
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('button', { name: 'Hanya lihat' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()

  await theirs.goto(entry)
  await expect(files(theirs).getByRole('link', { name: 'empat.pdf', exact: true })).toBeVisible()
  await expect(files(theirs).locator('input[type=file]')).toHaveCount(0)
  await expect(files(theirs).getByRole('button')).toHaveCount(0)
  await others.close()
})
