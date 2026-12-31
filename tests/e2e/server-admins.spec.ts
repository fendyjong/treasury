import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('an admin proposes a server admin, and an admin of another household approves', async ({ page, browser }) => {
  const admin = await createUser({ serverAdmin: true })
  const other = await createUser({ serverAdmin: true })
  const candidate = await createUser({ household: admin.household, role: 'manager' })
  const far = await createUser()
  const others = await browser.newContext()
  const farPage = await others.newPage()
  // Only somebody who can sign in can be named, or be told to be a server admin already.
  for (const user of [other, candidate]) {
    const theirs = await browser.newContext()
    await setUpAndSignIn(await theirs.newPage(), user)
    await theirs.close()
  }
  await setUpAndSignIn(farPage, far)
  await setUpAndSignIn(page, admin)

  await page.goto('/households/people')
  const section = page.getByRole('region', { name: 'Admin server' })
  const form = section.getByRole('form', { name: 'Usulkan sebagai admin server' })
  await form.getByLabel('Nama pengguna').fill(other.username)
  await form.getByRole('button').click()
  await expect(form.getByText('Orang ini sudah menjadi admin server.')).toBeVisible()
  await form.getByLabel('Nama pengguna').fill(candidate.username)
  await form.getByRole('button').click()
  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()

  // The removal asks once more, and its answer shows under the line.
  const line = section.getByRole('listitem').filter({ hasText: other.username })
  const open = line.getByRole('button', { name: `Usulkan pemberhentian: ${other.username}` })
  await open.click()
  const question = page.getByRole('dialog')
  await expect(question).toContainText(`${other.username} tidak dapat menghentikannya.`)
  await question.getByRole('button', { name: 'Batal' }).click()
  await expect(question).toHaveCount(0)
  await expect(open).toBeFocused()
  await open.click()
  await question.getByRole('button', { name: 'Usulkan pemberhentian' }).click()
  await expect(line.getByText('Permintaan sudah dibuat.')).toBeVisible()
  const own = section.getByRole('listitem').filter({ hasText: admin.username })
  await expect(own).toBeVisible()
  await expect(own.getByRole('button')).toHaveCount(0)

  await farPage.goto('/households/requests')
  const naming = farPage.getByRole('listitem').filter({ hasText: `menjadikan ${candidate.username}` })
  await expect(naming).toContainText('Rumah tangga yang menyetujui: 0,')
  await naming.getByRole('button', { name: 'Setujui' }).click()
  await expect(naming).toHaveCount(0)
  await others.close()

  await page.goto('/households/requests')
  await expect(page.getByRole('listitem').filter({ hasText: `menjadikan ${candidate.username}` })).toContainText(
    /Rumah tangga yang menyetujui: 1, diperlukan: [1-3] · Pemungutan suara berakhir \d{4}-\d\d-\d\d/
  )
})
