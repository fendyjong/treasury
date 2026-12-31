import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { filterAllowed } from './check'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
// Outside a page's render React's `cache` keeps nothing. This one keeps every answer, as a render does.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <A extends unknown[], T>(run: (...args: A) => T) => {
    const kept = new Map<string, T>()
    return (...args: A) => {
      const key = JSON.stringify(args)
      if (!kept.has(key)) kept.set(key, run(...args))
      return kept.get(key)!
    }
  },
}))

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
})

test('a page that lists many records of a taxpayer asks for the taxpayer and the grants once', async () => {
  const household = await addHousehold()
  const keeper = await addUser(household)
  // Their role gives them nothing here, so the question goes on to the grants.
  const holder = await addUser(await addHousehold())
  const taxpayer = await addTaxpayerOf(keeper, household)
  await addGrant({ to_user_id: holder, given_by: keeper, taxpayer_id: taxpayer }, ['access.taxpayer.view'])
  await signInAs(holder)

  const selectFrom = vi.spyOn(db, 'selectFrom')
  const rows = Array.from({ length: 5 }, () => randomUUID())
  expect(await filterAllowed('access.taxpayer.view', rows, (id) => ({ taxpayer, id }))).toEqual(rows)
  const asked = selectFrom.mock.calls.map(([table]) => table)
  expect(asked.filter((table) => table === 'taxpayers')).toHaveLength(1)
  expect(asked.filter((table) => table === 'access_grants')).toHaveLength(1)
})
