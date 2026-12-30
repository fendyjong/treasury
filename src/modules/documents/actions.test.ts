import { db } from '@/db/client'
import { giveAccess } from '@/modules/access/grants'
import { addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { giveDocumentAccess, removeDocument, saveDocument, takeBackDocumentGrant } from './actions'
import type { Side } from './documents'
import * as documents from './documents'
import { fieldsOf, putDocument, twoHouseholds } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))
vi.mock('@/modules/access/grants', { spy: true })

const denied = { ok: false, error: 'denied' }
const done = { ok: true }

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  vi.mocked(revalidatePath).mockClear()
  await signInAs(users.keeper)
})

function formOf(fields: Record<string, string>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const { old: _, ...typed } = fieldsOf({ kind: 'passport', number: 'A 1' })
const rows = () =>
  db.selectFrom('documents').select(['id', 'taxpayer_id', 'household_id', 'number', 'is_old']).execute()
const grants = () =>
  db
    .selectFrom('access_grants')
    .select(['taxpayer_id', 'household_id', 'record_kind', 'record_id', 'record_label', 'taken_back_at', 'id'])
    .execute()
const give = (document: string, action: string, more: Record<string, string> = {}) =>
  giveDocumentAccess(null, formOf({ toUsername: 'joko', document, action, ...more }))

test('adds a document, changes it and removes it, and makes the pages and the bars anew each time', async () => {
  const added = await saveDocument(null, formOf({ ...typed, taxpayer, old: 'on' }))
  const [{ id, ...row }] = await rows()
  expect(added).toEqual({ ok: true, id })
  expect(row).toEqual({ taxpayer_id: taxpayer, household_id: null, number: 'A 1', is_old: true })
  // Whose it is stays as it is, whatever the form says.
  expect(await saveDocument(null, formOf({ ...typed, number: 'B 2', document: id, household }))).toEqual(done)
  expect(await rows()).toEqual([{ id, taxpayer_id: taxpayer, household_id: null, number: 'B 2', is_old: false }])
  expect(await removeDocument(null, formOf({ document: id }))).toEqual(done)
  expect(await rows()).toEqual([])
  expect(vi.mocked(revalidatePath).mock.calls).toEqual([
    ['/', 'layout'],
    ['/', 'layout'],
    ['/', 'layout'],
  ])
})

test('a refusal is an answer, and changes nothing', async () => {
  const wrong = formOf({ ...typed, issuedOn: 'x', household })
  expect(await saveDocument(null, wrong)).toEqual({ ok: false, error: 'invalid', field: 'issuedOn' })
  for (const action of [saveDocument, removeDocument, giveDocumentAccess, takeBackDocumentGrant])
    expect(await action(null, new FormData())).toEqual(denied)
  expect(await saveDocument(null, formOf({ ...typed, household: elsewhere }))).toEqual(denied)
  expect(await rows()).toEqual([])
  expect(revalidatePath).not.toHaveBeenCalled()
  newBrowser()
  for (const action of [saveDocument, removeDocument, giveDocumentAccess, takeBackDocumentGrant])
    await expect(action(null, formOf({ ...typed, household }))).rejects.toThrow('redirect to /sign-in')
})

test.each([
  ['a person', 'personal'],
  ['a household', 'household'],
])('gives access to a document of %s and takes it back', async (_, kind) => {
  const side: Side = kind === 'personal' ? { taxpayer } : { household }
  const id = await putDocument(side, users.keeper, { name: 'Lama' })
  expect(await give(id, `documents.${kind}.view`)).toEqual(done)
  const [{ id: grantId, ...grant }] = await grants()
  expect(grant).toEqual({
    taxpayer_id: kind === 'personal' ? taxpayer : null,
    household_id: kind === 'personal' ? null : household,
    record_kind: `documents.${kind}`,
    record_id: id,
    record_label: 'Passport · Lama',
    taken_back_at: null,
  })
  const other = await putDocument(side, users.keeper)
  expect(await takeBackDocumentGrant(null, formOf({ document: other, grantId }))).toEqual(denied)
  expect(await takeBackDocumentGrant(null, formOf({ document: id, grantId }))).toEqual(done)
  expect((await grants())[0].taken_back_at).not.toBeNull()
})

test('nobody gives access to a document of somebody else, whatever the form says', async () => {
  const theirs = await putDocument({ taxpayer }, users.keeper)
  const shared = await putDocument({ household }, users.keeper)
  // The member keeps a taxpayer too, and the stranger has a household.
  const own = await addTaxpayerOf(users.member, household)
  await signInAs(users.member)
  expect(await give(theirs, 'documents.personal.view', { taxpayer: own })).toEqual(denied)
  await signInAs(users.stranger)
  expect(await give(shared, 'documents.household.view', { toUsername: 'siti', household: elsewhere })).toEqual(denied)
  for (const id of ['x', randomUUID()]) expect(await give(id, 'documents.personal.view')).toEqual(denied)
  expect(await grants()).toEqual([])
})

test('no access is left on a document that is removed while access is given, whichever comes first', async () => {
  const VIEW = 'documents.household.view'
  const { giveAccess: real } =
    await vi.importActual<typeof import('@/modules/access/grants')>('@/modules/access/grants')

  // Removed after the document was read and before the grant is stored.
  const first = await putDocument({ household }, users.keeper)
  vi.mocked(giveAccess).mockImplementationOnce(async (input) => {
    expect(await documents.removeDocument(first)).toEqual(done)
    return real(input)
  })
  expect(await give(first, VIEW)).toEqual(denied)
  expect(await grants()).toEqual([])

  // Removed after the grant is stored.
  const second = await putDocument({ household }, users.keeper)
  vi.mocked(giveAccess).mockImplementationOnce(async (input) => {
    const answer = await real(input)
    expect(await documents.removeDocument(second)).toEqual(done)
    return answer
  })
  expect(await give(second, VIEW)).toEqual(denied)
  expect(await grants()).toEqual([])

  const kept = await putDocument({ household }, users.keeper)
  expect(await give(kept, VIEW)).toEqual(done)
  expect(await documents.removeDocument(kept)).toEqual(done)
  expect(await grants()).toEqual([])
})
