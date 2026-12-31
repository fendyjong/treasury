import { expect, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from '../../src/modules/access/setup-code.ts'
import { codeAt, fromBase32, stepAt } from '../../src/modules/access/totp.ts'

const STEP = 30_000

export type NewUser = { username: string; setupCode: string; household: string }

/**
 * A user with a setup code, in a household of their own unless one is given, an admin unless a role is given, and with the
 * mark of the server only when `serverAdmin` is set.
 */
export async function createUser(
  options: { household?: string; role?: string; serverAdmin?: boolean } = {}
): Promise<NewUser> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const household =
      options.household ??
      (await client.query(`insert into households (name, country) values ('Rumah Contoh', 'ID') returning id`)).rows[0]
        .id
    const username = `user-${randomBytes(4).toString('hex')}`
    const setupCode = newSetupCode()
    await client.query(
      `insert into users (username, display_name, household_id, role, server_admin, setup_code_hash,
         setup_code_expires_at)
       values ($1, $1, $2, $3, $4, $5, $6)`,
      [
        username,
        household,
        options.role ?? 'admin',
        options.serverAdmin ?? false,
        hashSetupCode(setupCode),
        setupCodeExpiry(),
      ]
    )
    return { username, setupCode, household }
  } finally {
    await client.end()
  }
}

/** Goes through the setup pages, which signs the user in and ends on `/`. */
export async function setUpAndSignIn(page: Page, user: NewUser): Promise<{ password: string; key: string }> {
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').click()

  const key = await page.locator('input[name=key]').inputValue()
  const password = randomBytes(12).toString('base64url')
  await page.locator('input[name=password]').fill(password)
  await page.locator('input[name=repeatPassword]').fill(password)

  // The code of the step before, so the one of the current step is still unused for a later sign-in. It is accepted until
  // the current step ends, so near the end the next step is waited for.
  const left = STEP - (Date.now() % STEP)
  if (left < 10_000) await page.waitForTimeout(left)
  await page.locator('input[name=code]').fill(codeAt(fromBase32(key)!, stepAt() - 1))
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL('/')
  return { password, key }
}

/** Fills in the sign-in form with the code of the current step, or with another one, and sends it. */
export async function signIn(page: Page, user: { username: string; password: string; key: string }, code?: string) {
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=password]').fill(user.password)
  await page.locator('input[name=code]').fill(code ?? codeAt(fromBase32(user.key)!, stepAt()))
  await page.locator('button[type=submit]').click()
}
