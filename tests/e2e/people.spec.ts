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
  const user = await createUser({ role: 'manager' })
  // An admin who cannot sign in. Without one the user would become admin, and nothing would be proposed.
  await createUser({ household: user.household })
  await setUpAndSignIn(page, user)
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

test('an admin adds a user and switches them off alone, and a member finds no form to add one', async ({
  page,
  browser,
}) => {
  const admin = await createUser()
  const member = await createUser({ household: admin.household, role: 'manager' })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, admin)
  await setUpAndSignIn(theirs, member)

  await page.goto('/households/people')
  const second = `${member.username}-b`
  const add = page.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(second)
  await add.getByRole('button', { name: 'Tambahkan' }).click()
  await expect(add.getByText('Sudah berlaku.')).toBeVisible()

  const change = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
  for (const username of [second, member.username]) {
    await change.getByLabel('Nama pengguna').fill(username)
    // The answer to the one before is still there, so the empty field tells that this one is through.
    await change.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
    await expect(change.getByLabel('Nama pengguna')).toHaveValue('')
    await expect(change.getByText('Sudah berlaku.')).toBeVisible()
    if (username === second) {
      await theirs.goto('/households/people')
      await expect(theirs.getByText('dilakukan oleh admin rumah tangga')).toBeVisible()
      await expect(theirs.getByRole('form', { name: 'Tambah pengguna' })).toHaveCount(0)
    }
  }
  await theirs.goto('/households/people')
  await expect(theirs).toHaveURL('/sign-in')

  await page.goto('/households/requests')
  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
  await others.close()
})

test('a member becomes admin when the only one is switched off, and is told so', async ({ page, browser }) => {
  const admin = await createUser()
  const member = await createUser({ household: admin.household, role: 'reader' })
  const others = await browser.newContext()
  await setUpAndSignIn(await others.newPage(), admin)
  await others.close()
  await setUpAndSignIn(page, member)
  const bar = page.getByRole('link', { name: 'Anda sekarang admin rumah tangga Anda' })
  await expect(successorBar(page)).toBeVisible()
  await expect(bar).toHaveCount(0)

  await query('update users set switched_off_at = now() where username = $1', [admin.username])
  await page.goto('/')
  await bar.click()
  await expect(page).toHaveURL('/households/people')
  const add = page.getByRole('form', { name: 'Tambah pengguna' })
  await expect(add.getByRole('button', { name: 'Tambahkan' })).toBeVisible()
  await expect(add.getByRole('button', { name: 'Ajukan' })).toHaveCount(0)
})

test('the bars come and go as the user moves by links, without the app being loaded again', async ({
  page,
  browser,
}) => {
  // With only an admin who cannot sign in every step is a request.
  const role = 'manager'
  const user = await createUser({ role })
  const { household, username } = user
  await createUser({ household })
  const [siti, joko] = [await createUser({ household, role }), await createUser({ household, role })]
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

  // After an objection the same step cannot be proposed for 60 days.
  await query(
    `update access_requests set closed_at = closed_at - interval '61 days' where detail ->> 'username' = $1`,
    [username]
  )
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

test('an admin makes a member one who manages, who enters a journal entry, and one who only reads again', async ({
  page,
  browser,
}) => {
  const admin = await createUser()
  const member = await createUser({ household: admin.household, role: 'reader' })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, admin)
  await setUpAndSignIn(theirs, member)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('form', { name: 'Toko Contoh' })).toBeVisible()
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()

  await theirs.goto('/households/people')
  const seen = theirs.getByRole('region', { name: 'Peran' })
  await expect(seen.getByRole('listitem').filter({ hasText: member.username })).toContainText('Anggota, hanya melihat')
  await expect(seen.getByRole('combobox')).toHaveCount(0)

  await page.goto('/households/people')
  const row = page.getByRole('region', { name: 'Peran' }).getByRole('listitem').filter({ hasText: member.username })
  const role = row.getByRole('combobox', { name: `Peran ${member.username}` })
  const setRole = async (label: string) => {
    await role.selectOption({ label })
    await row.getByRole('button', { name: 'Simpan peran' }).click()
    await expect(row.locator('strong').locator('..')).toContainText(label)
    await expect(role.locator('option:checked')).toHaveText(label)
  }
  await setRole('Anggota, mengelola')

  await theirs.goto('/books')
  await theirs.getByRole('link', { name: 'Toko Contoh' }).click()
  await theirs.getByRole('link', { name: 'Jurnal baru' }).click()
  const entry = theirs.getByRole('form', { name: 'Jurnal baru' })
  const line = (index: number) =>
    entry
      .getByRole('row')
      .filter({ has: theirs.getByLabel('Akun') })
      .nth(index)
  await entry.getByLabel('Tanggal').fill('2026-03-01')
  await entry.getByLabel('Keterangan').fill('Penjualan pertama')
  await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
  await line(0).getByLabel('Debit').fill('5')
  await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
  await line(1).getByLabel('Kredit').fill('5')
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(theirs).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  await expect(theirs.getByRole('form', { name: 'Jurnal' })).toBeVisible()

  await setRole('Anggota, hanya melihat')
  await theirs.reload()
  await expect(theirs.getByText(/^Versi 1, /)).toBeVisible()
  await expect(theirs.getByText('Penjualan pertama').first()).toBeVisible()
  await expect(theirs.getByRole('form', { name: 'Jurnal' })).toHaveCount(0)
  await others.close()

  // What another admin chose meanwhile shows in the choice too, once saving another role has made the page again.
  await query("update users set role = 'manager' where username = $1", [member.username])
  const own = page.getByRole('region', { name: 'Peran' }).getByRole('listitem').filter({ hasText: admin.username })
  await own.getByRole('button', { name: 'Simpan peran' }).click()
  await expect(row).toContainText('· Anggota, mengelola')
  await expect(role.locator('option:checked')).toHaveText('Anggota, mengelola')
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

test('an answer to a request that was just closed is told so above the lists, until the next answer', async ({
  page,
  browser,
}) => {
  // With only an admin who cannot sign in every step is a request.
  const role = 'manager'
  const user = await createUser({ role })
  const { household } = user
  await createUser({ household })
  const second = await createUser({ household, role })
  const newPage = async () => (await browser.newContext()).newPage()
  const [siti, joko, locked] = [await newPage(), await newPage(), await newPage()]
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(siti, second)
  await setUpAndSignIn(joko, await createUser({ household, role }))

  // Three requests: a new user, switching Siti off, and a reset of the sign-in of the one who made the other two.
  await proposeOff(page, second.username)
  const add = page.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(`${user.username}-b`)
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await locked.goto('/sign-in/reset')
  await locked.getByLabel('Nama pengguna').fill(user.username)
  await locked.getByRole('button', { name: 'Minta', exact: true }).click()
  await expect(locked.getByText('sebutkan kode ini:')).toBeVisible()
  for (const person of [page, siti, joko]) await person.goto('/households/requests')

  const closed = 'Permintaan ini sudah selesai.'
  const told = (person: Page) => person.locator('main p[role=alert]').first()
  const press = async (person: Page, list: string, name: string, button: string) => {
    const region = person.getByRole('region', { name: list })
    const form = region.getByRole('form', { name })
    await form.getByRole('button', { name: button }).press('Space')
    await expect(form).toHaveCount(0)
    await expect(region.getByRole('heading')).toBeFocused()
  }
  for (const person of [page, siti, joko]) await expect(told(person)).toBeEmpty()

  await press(siti, 'Menunggu', 'Ari Contoh', 'Tolak')
  await expect(told(siti)).toBeEmpty()
  await press(joko, 'Menunggu', 'Ari Contoh', 'Setujui')
  await expect(told(joko)).toHaveText(closed)
  await press(page, 'Permintaan Anda', 'Ari Contoh', 'Batalkan')
  await expect(told(page)).toHaveText(closed)

  // The same text a second time is a change of the page again, or a screen reader would not read it out.
  await told(joko).evaluate((place) => {
    const texts: string[] = []
    Object.assign(window, { texts })
    new MutationObserver(() => texts.push(place.textContent)).observe(place, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })
  await press(siti, 'Menunggu', 'tidak bisa masuk', 'Tolak')
  await joko.getByLabel('Kode yang disebutkan orang itu').fill('ABCD-EFGH')
  await press(joko, 'Menunggu', 'tidak bisa masuk', 'Setujui')
  await expect.poll(() => joko.evaluate(() => (window as unknown as { texts: string[] }).texts)).toEqual(['', closed])

  await press(joko, 'Menunggu', second.username, 'Tolak')
  await expect(told(joko)).toBeEmpty()
  await press(siti, 'Tentang Anda', second.username, 'Saya keberatan')
  await expect(told(siti)).toHaveText(closed)

  // The text belongs to the visit: it is gone after a move by links and a step back.
  await toMenu(siti, 'Beranda')
  await expect(siti).toHaveURL('/')
  await siti.goBack()
  await expect(siti).toHaveURL('/households/requests')
  await expect(siti.getByRole('region', { name: 'Tentang Anda' })).toBeVisible()
  await expect(told(siti)).toBeEmpty()
  for (const person of [siti, joko, locked]) await person.context().close()
})
