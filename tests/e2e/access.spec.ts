import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user gives another household access to a taxpayer and takes it back', async ({ page, browser }) => {
  const [keeper, holder] = [await createUser(), await createUser()]
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(page, keeper)
  await setUpAndSignIn(theirs, holder)

  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Akses: Toko Contoh')
  await expect(page.getByText('Belum ada akses yang diberikan.')).toBeVisible()

  const form = page.getByRole('form', { name: 'Beri akses' })
  const view = form.getByRole('checkbox', { name: 'Lihat wajib pajak' })
  const rename = form.getByRole('checkbox', { name: 'Ubah nama wajib pajak' })
  await expect(view).not.toBeChecked()
  await expect(rename).not.toBeChecked()
  await form.getByRole('button', { name: 'Semua' }).click()
  await expect(rename).toBeChecked()
  // A box can still be changed by itself, both ways.
  await view.click()
  await expect(view).not.toBeChecked()
  await expect(rename).toBeChecked()
  await view.click()
  await expect(view).toBeChecked()
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await expect(view).toBeChecked()
  await expect(rename).not.toBeChecked()

  // A refusal keeps what was filled in, so the second try sends the same boxes.
  await form.getByLabel('Nama pengguna').fill(`${holder.username}-x`)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
  await expect(view).toBeChecked()
  await form.getByLabel('Nama pengguna').fill(holder.username)
  await form.getByRole('button', { name: 'Simpan' }).click()

  const given = page.getByRole('listitem').filter({ hasText: `(${holder.username})` })
  await expect(given).toContainText('Lihat wajib pajak')
  await expect(given).not.toContainText('Ubah nama wajib pajak')
  await expect(form.getByLabel('Nama pengguna')).toHaveValue('')
  await expect(view).not.toBeChecked()

  await theirs.goto('/households')
  const received = theirs.getByRole('region', { name: 'Diberikan kepada Anda' })
  await expect(received).toContainText('Toko Contoh')
  await expect(received.getByRole('textbox')).toHaveCount(0)

  await given.getByRole('button', { name: 'Cabut' }).click()
  await expect(given).toHaveCount(0)
  await theirs.reload()
  await expect(theirs.getByText('Belum ada wajib pajak.')).toBeVisible()
  await expect(received).toHaveCount(0)
  await other.close()
})
