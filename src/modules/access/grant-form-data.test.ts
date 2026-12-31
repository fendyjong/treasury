import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createTranslator } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { grantFormData } from './grant-form-data'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
// Outside a server component next-intl exports stand-ins that throw. The part `test` is invented, and so are its texts.
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    createTranslator({
      locale: 'en',
      messages: {
        ...(await loadMessages('en')),
        test: { actions: { account: { title: 'Accounts', post: 'Post to it', view: 'View it' } } },
      },
    }),
}))

beforeAll(() =>
  db
    .insertInto('access_actions')
    .values([{ name: 'test.account.post' }, { name: 'test.account.view' }])
    .execute()
)
afterAll(() => db.deleteFrom('access_actions').where('name', 'like', 'test.%').execute())

let household: string
let budi: string
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addUser(household, { username: 'budi' })
  await addUser(household, { username: 'wati', display_name: 'Wati Contoh', role: 'reader' })
  await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  await addUser(household, { username: 'rudi', display_name: 'Rudi Contoh', role: 'manager' })
  await addUser(household, { username: 'mati', switched_off_at: new Date() })
  await addUser(await addHousehold(), { username: 'joko' })
  taxpayer = await addTaxpayerOf(budi, household)
  await signInAs(budi)
})

const taxpayerGroup = {
  heading: 'Taxpayer',
  boxes: [
    { name: 'access.taxpayer.edit', label: 'Rename the taxpayer' },
    { name: 'access.taxpayer.view', label: 'View the taxpayer' },
  ],
}
const accountGroup = {
  heading: 'Accounts',
  boxes: [
    { name: 'test.account.post', label: 'Post to it' },
    { name: 'test.account.view', label: 'View it' },
  ],
}

test('suggests the others of the household who are switched on, and has one group for each kind of record', async () => {
  const { users, groups } = await grantFormData(taxpayer)
  expect(users).toEqual([
    { username: 'rudi', displayName: 'Rudi Contoh' },
    { username: 'siti', displayName: 'Siti Contoh' },
    { username: 'wati', displayName: 'Wati Contoh' },
  ])
  // Other parts have their own groups beside these.
  expect(groups.filter(({ boxes }) => /^(access|test)\./.test(boxes[0].name))).toEqual([taxpayerGroup, accountGroup])
})

test('for one record it has the group of its kind alone', async () => {
  const { users, groups } = await grantFormData(taxpayer, {
    kind: 'test.account',
    id: randomUUID(),
    label: 'Kas Contoh',
  })
  expect(groups).toEqual([accountGroup])
  expect(users).toHaveLength(3)
})

test('for a record of a household it suggests those who only read', async () => {
  const { users, groups } = await grantFormData(
    { household },
    { kind: 'documents.household', id: randomUUID(), label: 'Paspor' }
  )
  expect(users).toEqual([{ username: 'wati', displayName: 'Wati Contoh' }])
  expect(groups).toEqual([
    {
      heading: 'Household documents',
      boxes: [
        { name: 'documents.household.delete', label: 'Remove the document' },
        { name: 'documents.household.edit', label: 'Change the document' },
        { name: 'documents.household.view', label: 'View the document' },
      ],
    },
  ])
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  await expect(grantFormData(taxpayer)).rejects.toThrow('redirect to /sign-in')
})
