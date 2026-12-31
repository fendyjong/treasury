import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn, signIn } from './helpers'

test.setTimeout(180_000)

test('a server admin starts a household, and its first user comes in with the code', async ({ page, browser }) => {
  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
  await page.goto('/server')
  const username = `user-${Date.now().toString(36)}`
  const form = page.getByRole('form', { name: 'Rumah tangga baru' })
  await form.getByLabel('Nama rumah tangga').fill('Rumah Baru Contoh')
  await form.getByLabel('Nama pengguna').fill('s!')
  await form.getByLabel('Nama', { exact: true }).fill('Tuti Contoh')
  await form.getByRole('button', { name: 'Buat rumah tangga' }).click()
  await expect(form.getByText('Nama pengguna harus 3 sampai 32 karakter')).toBeVisible()
  await form.getByLabel('Nama pengguna').fill(username)
  await form.getByRole('button', { name: 'Buat rumah tangga' }).click()
  await expect(form.getByText('Kode untuk Tuti Contoh:')).toBeVisible()
  const setupCode = (await form.getByText('Kode untuk Tuti Contoh:').innerText()).match(/\w{4}-\w{4}-\w{4}/)![0]
  await expect(page.getByRole('row').filter({ hasText: username })).toContainText('Admin')

  const others = await browser.newContext()
  await setUpAndSignIn(await others.newPage(), { username, setupCode, household: '' })
  await others.close()
})

for (const { button, asks, told, rowStays } of [
  // Nothing refers to this user, so the step deletes them and their row goes with the button that had the focus.
  {
    button: 'Nonaktifkan admin ini',
    asks: 'tidak dapat masuk lagi mulai sekarang',
    told: (name: string) => `menonaktifkan ${name} pada`,
    rowStays: false,
  },
  {
    button: 'Cabut peran admin',
    asks: 'dicabut sekarang',
    told: (name: string) => `mencabut peran admin ${name} pada`,
    rowStays: true,
  },
])
  test(`a server admin removes an admin at once with "${button}", and the focus is not lost`, async ({
    page,
    browser,
  }) => {
    const admin = await createUser()
    const mate = await createUser({ household: admin.household, role: 'manager' })
    const others = await browser.newContext()
    const theirs = await others.newPage()
    await setUpAndSignIn(theirs, mate)

    await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
    await page.goto('/server')
    const row = page.getByRole('row').filter({ hasText: admin.username })
    const open = row.getByRole('button', { name: button })
    await open.click()
    const question = page.getByRole('dialog')
    await expect(question).toContainText(asks)
    await question.getByRole('button', { name: 'Batal' }).click()
    await expect(question).toHaveCount(0)
    await expect(open).toBeFocused()

    await open.click()
    await question.getByRole('button', { name: 'Lanjutkan' }).click()
    await expect(question).toHaveCount(0)
    await expect(page.getByRole('button', { name: `${button}: ${admin.username}` })).toHaveCount(0)
    await expect(row).toHaveCount(rowStays ? 1 : 0)
    await expect(rowStays ? row.getByRole('status') : page.getByRole('heading', { level: 1 })).toBeFocused()

    await theirs.goto('/')
    await expect(theirs.getByRole('link', { name: told(admin.username) })).toBeVisible()
    await others.close()
  })

test('a server admin switches an admin off and on again, who signs in as before', async ({ page, browser }) => {
  const admin = await createUser()
  const others = await browser.newContext()
  const theirs = await others.newPage()
  const known = await setUpAndSignIn(theirs, admin)
  // With a taxpayer the step leaves the user there, switched off.
  await theirs.goto('/households')
  const add = theirs.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(theirs.getByRole('form', { name: 'Toko Contoh' })).toBeVisible()

  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
  await page.goto('/server')
  const row = page.getByRole('row').filter({ hasText: admin.username })
  const question = page.getByRole('dialog')
  for (const [button, asks, state] of [
    ['Nonaktifkan admin ini', 'tidak dapat masuk lagi mulai sekarang', 'Nonaktif'],
    ['Aktifkan kembali', 'diaktifkan kembali', 'Aktif'],
  ]) {
    await row.getByRole('button', { name: button }).click()
    await expect(question).toContainText(asks)
    await question.getByRole('button', { name: 'Lanjutkan' }).click()
    await expect(row.getByRole('status')).toBeFocused()
    await expect(row.getByRole('cell', { name: state, exact: true })).toBeVisible()
  }

  await theirs.goto('/')
  await expect(theirs).toHaveURL('/sign-in')
  await signIn(theirs, { username: admin.username, ...known })
  await expect(theirs).toHaveURL('/')
  await others.close()
})

test('a member who opens the page is refused, and somebody not signed in is sent to sign in', async ({
  page,
  browser,
}) => {
  const nobody = await browser.newContext()
  const theirs = await nobody.newPage()
  await theirs.goto('/server')
  await expect(theirs).toHaveURL('/sign-in')
  await nobody.close()

  await setUpAndSignIn(page, await createUser({ role: 'manager' }))
  await page.goto('/server')
  await expect(page.getByText('Anda tidak memiliki akses.')).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
})
