import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

const MB = 1024 * 1024

/** A file of that size whose first bytes are those of a JPEG photograph or a PDF. */
function sample(name: string, size = 1000) {
  const buffer = Buffer.alloc(size)
  const isPhoto = name.endsWith('.jpg')
  buffer.write(isPhoto ? '\xff\xd8\xff\xe0' : '%PDF-1.7', 'latin1')
  return { name, mimeType: isPhoto ? 'image/jpeg' : 'application/pdf', buffer }
}

/** The day so many days from today in Jakarta, where the invented household lives. */
const dayFromNow = (days: number) => new Date(Date.now() + (days * 24 + 7) * 3_600_000).toISOString().slice(0, 10)

/** Adds a document to the household of the user and leaves the browser on its page. */
async function addToHousehold(page: Page, number: string) {
  await page.goto('/documents')
  await page.getByRole('link', { name: 'Tambah dokumen: Dokumen rumah tangga' }).click()
  const form = page.getByRole('form', { name: 'Tambah dokumen' })
  await form.getByLabel('Jenis').selectOption({ label: 'KK' })
  await form.getByLabel('Nomor').fill(number)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('KK: Rumah Contoh')
}

const files = (page: Page) => page.getByRole('region', { name: 'Berkas' })
const addFiles = (page: Page, ...samples: ReturnType<typeof sample>[]) =>
  page.locator('input[type=file]').setInputFiles(samples)

test('a user keeps an identity card with its photograph and is reminded of it until it is marked as old', async ({
  page,
}) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/documents')
  await expect(page.getByText('Untuk menyimpan dokumen pribadi Anda')).toBeVisible()
  await page.getByRole('link', { name: 'Tambah wajib pajak' }).click()
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('checkbox').click()
  await add.getByRole('button').click()
  await expect(page.getByRole('link', { name: 'Akses: Budi Contoh' })).toBeVisible()

  await page.getByRole('navigation').getByRole('link', { name: 'Dokumen' }).click()
  await expect(page.getByRole('link', { name: 'Tambah dokumen: Budi Contoh' })).toBeVisible()
  await expect(page.getByText('Untuk menyimpan dokumen pribadi Anda')).toHaveCount(0)
  await page.getByRole('link', { name: 'Tambah dokumen: Budi Contoh' }).click()
  const form = page.getByRole('form', { name: 'Tambah dokumen' })
  await form.getByLabel('Jenis').selectOption({ label: 'KTP' })
  await form.getByLabel('Nomor').fill('00 11 22')
  await form.getByLabel('Tanggal terbit').fill('2999-01-01')
  await form.getByLabel('Berlaku sampai').fill(dayFromNow(30))
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Isian tidak sah: Berlaku sampai.')).toBeVisible()
  await expect(form.getByLabel('Nomor')).toHaveValue('00 11 22')
  await form.getByLabel('Tanggal terbit').fill('2020-01-01')
  await form.getByRole('button', { name: 'Simpan' }).click()

  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('KTP: Budi Contoh')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const bar = page.getByRole('link', { name: '1 dokumen akan atau sudah berakhir.' })
  await expect(bar).toBeVisible()
  await addFiles(page, sample('ktp.jpg'))
  await expect(files(page).getByRole('link', { name: 'ktp.jpg', exact: true })).toBeVisible()

  await page.getByRole('checkbox', { name: 'Dokumen lama, tidak perlu diingatkan' }).click()
  await page.getByRole('button', { name: 'Simpan' }).first().click()
  await expect(bar).toHaveCount(0)
  await expect(page.getByText('Lama', { exact: true })).toBeVisible()
})

test('a document of the household is opened by another of its users, and leaves the list when it is removed', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  await setUpAndSignIn(page, user)
  await addToHousehold(page, '33 44')

  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, await createUser({ household: user.household }))
  await theirs.goto('/documents')
  await theirs.getByRole('link', { name: 'KK', exact: true }).click()
  await expect(theirs.getByRole('definition').filter({ hasText: '33 44' })).toBeVisible()

  const remove = theirs.getByRole('button', { name: 'Hapus dokumen' })
  const cancel = theirs.getByRole('button', { name: 'Batal' })
  await remove.press('Enter')
  await expect(theirs.getByText('Ini tidak dapat dibatalkan.')).toBeVisible()
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(cancel).toHaveCount(0)
  await expect(remove).toBeFocused()
  await remove.press('Enter')
  await expect(cancel).toBeFocused()
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await theirs.route('**/documents/*', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  await remove.press('Enter')
  await expect(remove).toHaveAttribute('aria-disabled', 'true')
  await expect(cancel).toHaveCount(0)
  await expect(remove).toBeFocused()
  answer()
  await expect(theirs).toHaveURL('/documents')
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Dokumen')
  await expect(theirs.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(theirs.getByText('Belum ada dokumen.')).toBeVisible()
  await expect(theirs.getByText('Anda tidak memiliki akses.')).toHaveCount(0)
  await other.close()

  // The one who still has its page open is refused.
  await page.getByRole('button', { name: 'Simpan' }).first().click()
  await expect(page.getByText('Anda tidak memiliki akses.')).toBeVisible()
})

test('of several files the wrong one is refused and the others arrive, a large one too', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await addToHousehold(page, '55')
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url())
  })

  const text = { ...sample('catatan.pdf'), buffer: Buffer.from('only a text') }
  await addFiles(page, sample('satu.pdf'), text, sample('besar.jpg', 15 * MB))
  await expect(files(page).getByRole('listitem')).toHaveCount(2)
  await expect(files(page).getByRole('link', { name: 'besar.jpg', exact: true })).toBeVisible()
  await expect(files(page)).toContainText('15,0 MB')
  await expect(files(page).getByRole('alert').filter({ hasText: 'catatan.pdf: ' })).toHaveText(
    'catatan.pdf: Hanya PDF, JPEG, PNG, dan WebP.'
  )
  expect(sent).toHaveLength(3)

  await addFiles(page, sample('raksasa.pdf', 20 * MB + 1))
  await expect(files(page).getByRole('alert').filter({ hasText: 'raksasa.pdf: ' })).toBeVisible()
  expect(sent).toHaveLength(3)
})

test('a file is removed after a question, which closes while the removal runs', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await addToHousehold(page, '66')
  await addFiles(page, sample('satu.pdf'), sample('dua.pdf'))
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  const removing = (name: string) => files(page).getByRole('button', { name: `Hapus: ${name}` })
  const dialog = page.getByRole('dialog')
  await removing('satu.pdf').click()
  await expect(dialog).toContainText('satu.pdf')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  for (const [name, left] of [
    ['satu.pdf', 1],
    ['dua.pdf', 0],
  ] as const) {
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/documents/*', async (route) => {
      if (route.request().method() === 'POST') await held
      await route.continue()
    })
    await removing(name).click()
    const remove = dialog.getByRole('button', { name: 'Hapus' })
    await remove.click()
    await expect(remove).toHaveAttribute('aria-disabled', 'true')
    if (left === 1) await dialog.getByRole('button', { name: 'Batal' }).click()
    else await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(removing(name)).toBeVisible()
    answer()
    await expect(files(page).getByRole('listitem')).toHaveCount(left)
    await page.unroute('**/documents/*')
  }
})

test('whoever was given a look at one document sees its files and cannot change them', async ({ page, browser }) => {
  const [user, friend] = [await createUser(), await createUser()]
  await setUpAndSignIn(page, user)
  await addToHousehold(page, '77')
  await addFiles(page, sample('kk.pdf'))
  await expect(files(page).getByRole('listitem')).toHaveCount(1)
  const form = page.getByRole('form', { name: 'Beri akses' })
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await form.getByLabel('Nama pengguna').fill(friend.username)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()

  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, friend)
  await theirs.goto('/documents')
  await theirs.getByRole('region', { name: 'Diberikan kepada Anda' }).getByRole('link', { name: 'KK' }).click()
  await expect(files(theirs).getByRole('link', { name: 'kk.pdf', exact: true })).toBeVisible()
  await expect(theirs.locator('input[type=file]')).toHaveCount(0)
  await expect(files(theirs).getByRole('button')).toHaveCount(0)
  await expect(theirs.getByRole('button', { name: 'Hapus dokumen' })).toHaveCount(0)

  await page.getByRole('button', { name: `Cabut: ${friend.username}` }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toHaveCount(0)
  await theirs.reload()
  await expect(theirs.getByText('Anda tidak memiliki akses.')).toBeVisible()
  await other.close()
})
