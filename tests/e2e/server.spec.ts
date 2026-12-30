import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a server admin resets a sign-in and reads the code, with which that user sets up again', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(theirs, user)

  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
  await page.goto('/server')
  const row = page.getByRole('row').filter({ hasText: user.username })
  await expect(row.getByRole('cell', { name: 'Aktif', exact: true })).toBeVisible()
  const reset = row.getByRole('button', { name: 'Atur ulang masuk' })

  await reset.click()
  const question = page.getByRole('dialog')
  await expect(question).toContainText(`Kata sandi dan autentikator ${user.username} dihapus sekarang`)
  await question.getByRole('button', { name: 'Batal' }).click()
  await expect(question).toHaveCount(0)
  await expect(row.getByRole('status')).toHaveCount(0)

  await reset.click()
  await question.getByRole('button', { name: 'Lanjutkan' }).click()
  await expect(row.getByRole('status')).toContainText(`Kode untuk ${user.username}:`)
  await expect(question).toHaveCount(0)
  await expect(reset).toBeFocused()
  await expect(row.getByRole('cell', { name: 'Belum disiapkan' })).toBeVisible()
  const setupCode = (await row.getByRole('status').innerText()).match(/\w{4}-\w{4}-\w{4}/)![0]

  await theirs.goto('/')
  await expect(theirs).toHaveURL('/sign-in')
  await setUpAndSignIn(theirs, { ...user, setupCode })
  await expect(theirs.getByRole('link', { name: 'Masuk Anda diatur ulang oleh' })).toBeVisible()
  await others.close()
})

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

for (const { step, button, rowStays } of [
  // Nothing refers to this user, so the step deletes them and their row goes with the button that had the focus.
  { step: 'Nonaktifkan', button: 'Nonaktifkan admin ini', rowStays: false },
  { step: 'Cabut peran admin', button: 'Cabut peran admin', rowStays: true },
])
  test(`a server admin overrules an objection to "${step}", and the focus is not lost`, async ({ page, browser }) => {
    const admin = await createUser()
    // An admin as well: the role of the only one is not taken.
    const mate = await createUser({ household: admin.household })
    const contexts = await Promise.all([browser.newContext(), browser.newContext()])
    const [theirs, other] = await Promise.all(contexts.map((context) => context.newPage()))
    await setUpAndSignIn(theirs, admin)
    await setUpAndSignIn(other, mate)

    await other.goto('/households/people')
    const form = other.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
    await form.getByLabel('Nama pengguna').fill(admin.username)
    await form.getByRole('button', { name: step, exact: true }).click()
    await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
    await theirs.goto('/households/requests')
    await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
    await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)

    await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
    await page.goto('/server')
    const row = page.getByRole('row').filter({ hasText: admin.username })
    await row.getByRole('button', { name: button }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Lanjutkan' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('button', { name: `${button}: ${admin.username}` })).toHaveCount(0)
    await expect(row).toHaveCount(rowStays ? 1 : 0)
    await expect(rowStays ? row.getByRole('status') : page.getByRole('heading', { level: 1 })).toBeFocused()

    await other.goto('/')
    await expect(other.getByRole('link', { name: `mengesampingkan keberatan ${admin.username}` })).toBeVisible()
    for (const context of contexts) await context.close()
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
