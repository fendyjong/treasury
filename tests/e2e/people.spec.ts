import { expect, test, type Page } from '@playwright/test'
import pg from 'pg'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

const offBar = (page: Page) => page.getByRole('link', { name: 'Ada permintaan untuk menonaktifkan akun Anda.' })
const waitingBar = (page: Page) => page.getByRole('link', { name: 'permintaan menunggu jawaban Anda.' })
const successorBar = (page: Page) => page.getByRole('link', { name: 'Anda belum memiliki penerus.' })
const toMenu = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()

async function query(text: string, values: string[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(text, values)
  } finally {
    await client.end()
  }
}

async function proposeOff(page: Page, username: string) {
  await page.goto('/households/people')
  const form = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
  await form.getByLabel('Nama pengguna').fill(username)
  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
}

test('Enter in the field of the form that switches users off or on sends nothing', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households/people')
  const form = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
  await form.evaluate((element) => element.addEventListener('submit', () => element.setAttribute('data-sent', 'yes')))
  await form.getByLabel('Nama pengguna').fill('tidak-ada')
  await form.getByLabel('Nama pengguna').press('Enter')
  await expect(form).not.toHaveAttribute('data-sent')
  // The buttons still send, so the listener above would have seen it.
  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
  await expect(form).toHaveAttribute('data-sent', 'yes')
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
})

test('a user alone adds a second one, who comes in and objects to being switched off', async ({ page, browser }) => {
  await setUpAndSignIn(page, await createUser())
  await toMenu(page, 'Rumah tangga')
  await page.getByRole('link', { name: 'Orang dan perubahan' }).click()

  const second = `user-${Date.now().toString(36)}`
  const add = page.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Siti Contoh')
  // A refusal keeps what was filled in.
  await add.getByLabel('Nama pengguna').fill('s!')
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Nama pengguna harus 3 sampai 32 karakter')).toBeVisible()
  await expect(add.getByLabel('Nama', { exact: true })).toHaveValue('Siti Contoh')
  await add.getByLabel('Nama pengguna').fill(second)
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Sudah berlaku.')).toBeVisible()
  await add.getByRole('link', { name: 'Permintaan' }).click()

  await page.getByRole('button', { name: 'Buat kode penyiapan' }).click()
  const told = await page.getByText('Kode untuk Siti Contoh:').innerText()
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, { username: second, setupCode: told.match(/\w{4}-\w{4}-\w{4}/)![0], household: '' })
  await expect(offBar(theirs)).toHaveCount(0)

  await proposeOff(page, second)
  await theirs.reload()
  await offBar(theirs).click()
  await expect(theirs.getByText('Keberatan Anda langsung menghentikan permintaan ini.')).toBeVisible()
  await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
  await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
  await expect(offBar(theirs)).toHaveCount(0)
  await page.goto('/households/requests')
  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
  await other.close()
})

test('the bars come and go as the user moves by links, without the app being loaded again', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const { household, username } = user
  const [siti, joko] = [await createUser({ household }), await createUser({ household })]
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  const loaded = () => page.evaluate(() => 'loadedOnce' in window)
  await page.evaluate(() => Object.assign(window, { loadedOnce: true }))

  await expect(successorBar(page)).toBeVisible()
  await expect(waitingBar(page)).toHaveCount(0)

  // Somebody else asks while the page is open: the bar is there at the next move.
  await theirs.goto('/households/people')
  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(`${joko.username}-b`)
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await proposeOff(theirs, username)
  await toMenu(page, 'Pembukuan')
  await expect(page).toHaveURL('/books')
  await expect(offBar(page)).toBeVisible()
  await expect(waitingBar(page)).toContainText('1 permintaan')
  await expect(successorBar(page)).toBeVisible()
  await expect(page.locator('main a[href^="/households/"]')).toHaveText([
    /menonaktifkan/,
    /menunggu jawaban/,
    /penerus/,
  ])

  await successorBar(page).click()
  const successor = page.getByRole('form', { name: 'Penerus Anda' })
  await successor.getByLabel('Nama pengguna').fill(siti.username)
  await successor.getByRole('button', { name: 'Simpan' }).click()
  await expect(successorBar(page)).toHaveCount(0)

  await offBar(page).click()
  await page.getByRole('button', { name: 'Saya keberatan' }).click()
  await expect(offBar(page)).toHaveCount(0)
  await expect(waitingBar(page)).toBeVisible()
  await page.getByRole('button', { name: 'Tolak' }).click()
  await expect(waitingBar(page)).toHaveCount(0)

  await proposeOff(theirs, username)
  await toMenu(page, 'Beranda')
  await expect(offBar(page)).toBeVisible()
  await expect(waitingBar(page)).toHaveCount(0)
  await expect(successorBar(page)).toHaveCount(0)
  await expect(page).toHaveURL('/')
  expect(await loaded()).toBe(true)

  expect((await page.goto('/households/nothing-here'))?.status()).toBe(404)
  await others.close()
})

test('a keeper hands a taxpayer over, renames another, and starts a household of their own', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  await setUpAndSignIn(await others.newPage(), siti)
  await others.close()
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  for (const name of ['Toko Contoh', 'Warung Contoh']) {
    await add.getByLabel('Nama').fill(name)
    await add.getByRole('button').click()
    await expect(page.getByRole('form', { name })).toBeVisible()
  }

  await page.getByRole('link', { name: 'Orang dan perubahan' }).click()
  const kept = page.getByRole('region', { name: 'Wajib pajak yang Anda kelola' })
  const warung = kept.getByRole('form', { name: 'Warung Contoh' })
  await warung.getByRole('textbox').fill('Warung Baru')
  await warung.getByRole('button', { name: 'Simpan' }).click()
  await expect(kept.getByRole('form', { name: 'Warung Baru' })).toBeVisible()

  await kept.getByRole('link', { name: 'Serahkan wajib pajak: Toko Contoh' }).click()
  const form = page.getByRole('form', { name: 'Serahkan wajib pajak' })
  await form.getByLabel('Kepada (nama pengguna)').fill(siti.username)
  await form.getByRole('button', { name: 'Serahkan' }).click()
  await expect(form.getByText('Centang kotaknya terlebih dahulu.')).toBeVisible()
  await expect(form.getByLabel('Kepada (nama pengguna)')).toHaveValue(siti.username)
  await form.getByRole('checkbox', { name: 'Saya mengerti' }).click()
  await form.getByRole('button', { name: 'Serahkan' }).click()
  await expect(page).toHaveURL('/households/people')
  await expect(kept.getByRole('form')).toHaveCount(1)
  await expect(page.getByText('Anda tidak memiliki akses.')).toHaveCount(0)

  await page.getByRole('link', { name: 'Pindah rumah tangga' }).click()
  const start = page.getByRole('form', { name: 'Mulai rumah tangga sendiri' })
  await start.getByLabel('Nama rumah tangga').fill('Rumah Baru')
  await start.getByLabel('Negara').selectOption({ label: 'Australia' })
  await start.getByRole('button').click()
  await expect(start.getByText('Centang kotaknya terlebih dahulu.')).toBeVisible()
  await expect(start.getByLabel('Negara')).toHaveValue('AU')
  await start.getByRole('checkbox').click()
  await start.getByRole('button').click()
  await expect(page).toHaveURL('/households')
  await expect(page.getByText('Rumah Baru')).toBeVisible()
  await expect(page.getByText('Negara: Australia')).toBeVisible()
})

test('whoever is due to be switched off opens the sign-in page, with nothing of the app before it', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  await proposeOff(page, siti.username)
  await query(
    `update access_requests set created_at = created_at - interval '61 days' where detail ->> 'username' = $1`,
    [siti.username]
  )
  // Without scripts the browser shows what the server sent, and nothing that came later.
  const answer = await others.request.get('/households', { maxRedirects: 0 })
  expect(await answer.text()).not.toContain(siti.username)
  await theirs.goto('/households')
  await expect(theirs).toHaveURL('/sign-in')
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Masuk')
  await others.close()
})
