import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { connectionsWait, signInAs } from '@/modules/access/test-support'
import { addFile } from '@/modules/files/files'
import { owners } from '@/modules/files/owners'
import { remove } from '@/modules/files/store'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  addDocument,
  changeDocument,
  documentOf,
  documentParts,
  documentsOf,
  mayAdd,
  reminderOf,
  removeDocument,
  runningOut,
  type Fields,
  type Side,
} from './documents'
import { dayFromNow, fieldsOf, open, putDocument, twoHouseholds } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))
vi.mock('@/modules/access/events', { spy: true })
vi.mock('@/modules/files/store', { spy: true })

const denied = { ok: false, error: 'denied' }
const done = { ok: true }

let household: string
let elsewhere: string
let users: Awaited<ReturnType<typeof twoHouseholds>>['users']
let taxpayer: string
let folder: string

beforeEach(async () => {
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-documents-test-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.mocked(writeEvent).mockReset()
  vi.mocked(remove).mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

const as = (who: keyof typeof users) => signInAs(users[who])
const ofPerson = (): Side => ({ taxpayer })
const ofHousehold = (): Side => ({ household })
const rows = () => db.selectFrom('documents').selectAll().orderBy('created_at').execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
const kindsOfEvents = async () => (await events()).map(({ kind }) => kind)
const onDisk = async () => (await readdir(folder, { recursive: true })).filter((name) => name.includes('/'))
const pdf = () => new File(['%PDF-1.7 invented'], 'paspor.pdf')

/** What the signed-in user can do with a document: see it, change it, remove it. */
async function rights(id: string) {
  const document = await documentOf(id)
  return document && [document.mayEdit, document.mayDelete]
}

describe('who sees and does what', () => {
  test('a personal document is changed by its keeper alone, and closed to the other members', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    await as('keeper')
    expect(await rights(id)).toEqual([true, true])
    expect(await documentsOf(ofPerson())).toHaveLength(1)
    expect(await mayAdd(ofPerson())).toBe(true)
    for (const who of ['member', 'reader', 'stranger'] as const) {
      await as(who)
      expect(await rights(id)).toBeNull()
      expect(await documentsOf(ofPerson())).toEqual([])
      expect(await mayAdd(ofPerson())).toBe(false)
      expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
      expect(await changeDocument(id, fieldsOf())).toEqual(denied)
      expect(await removeDocument(id)).toEqual(denied)
    }
    expect(await rows()).toMatchObject([{ id, kind: 'passport' }])
    expect(await events()).toEqual([])
  })

  test('an admin sees the personal documents of the household and changes none', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    await as('admin')
    expect(await rights(id)).toEqual([false, false])
    expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
    expect(await removeDocument(id)).toEqual(denied)
    expect(await documentParts()).toMatchObject({
      ofHousehold: { documents: [], mayAdd: true },
      ofTaxpayers: [{ side: ofPerson(), documents: [{ id }], mayAdd: false }],
    })
  })

  test('a user who only reads sees the documents of the household, and none of another member', async () => {
    await putDocument(ofPerson(), users.keeper)
    const id = await putDocument(ofHousehold(), users.keeper)
    await as('reader')
    expect(await rights(id)).toEqual([false, false])
    expect(await addDocument(ofHousehold(), fieldsOf())).toEqual(denied)
    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
    expect(await removeDocument(id)).toEqual(denied)
    expect(await documentParts()).toMatchObject({
      ofHousehold: { documents: [{ id }], mayAdd: false },
      ofTaxpayers: [],
    })
  })

  test('a document of a household is changed by its admins and those who manage, and by nobody outside', async () => {
    const id = await putDocument(ofHousehold(), users.keeper)
    for (const who of ['keeper', 'member'] as const) {
      await as(who)
      expect(await rights(id)).toEqual([true, true])
      expect(await mayAdd(ofHousehold())).toBe(true)
    }
    await as('stranger')
    expect(await rights(id)).toBeNull()
    expect(await documentsOf(ofHousehold())).toEqual([])
    expect(await addDocument(ofHousehold(), fieldsOf())).toEqual(denied)
    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
    expect(await removeDocument(id)).toEqual(denied)
  })

  test('access to one document opens that one, for what it lists', async () => {
    for (const [side, kind] of [
      [ofPerson(), 'personal'],
      [ofHousehold(), 'household'],
    ] as const) {
      const [one, other] = [await putDocument(side, users.keeper), await putDocument(side, users.keeper)]
      await open(side, one, users.keeper, users.stranger, [`documents.${kind}.view`])
      await as('stranger')
      expect(await rights(one)).toEqual([false, false])
      expect(await rights(other)).toBeNull()
      expect((await documentsOf(side)).map(({ id }) => id)).toEqual([one])
      expect(await mayAdd(side)).toBe(false)
      expect(await changeDocument(one, fieldsOf())).toEqual(denied)
      expect(await removeDocument(one)).toEqual(denied)

      await open(side, one, users.keeper, users.stranger, [`documents.${kind}.edit`, `documents.${kind}.delete`])
      expect(await rights(one)).toEqual([true, true])
      expect(await changeDocument(one, fieldsOf({ number: 'A 1' }))).toEqual(done)
      expect(await removeDocument(one)).toEqual(done)
    }
  })

  test('access to everything under the taxpayer opens documents only when it lists them', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    const books = await db.selectFrom('access_actions').select('name').where('name', 'like', 'books.%').execute()
    await open(
      ofPerson(),
      null,
      users.keeper,
      users.stranger,
      books.map(({ name }) => name)
    )
    await as('stranger')
    expect(await rights(id)).toBeNull()
    await open(ofPerson(), null, users.keeper, users.stranger, ['documents.personal.view'])
    expect(await rights(id)).toEqual([false, false])
  })

  test('adding needs the rights to add, to see and to change', async () => {
    const [view, create, edit] = ['view', 'create', 'edit'].map((verb) => `documents.personal.${verb}`)
    for (const actions of [[create], [create, edit], [create, view], [view, edit]]) {
      await db.deleteFrom('access_grants').execute()
      await open(ofPerson(), null, users.keeper, users.member, actions)
      await as('member')
      expect(await mayAdd(ofPerson())).toBe(false)
      expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
    }
    await open(ofPerson(), null, users.keeper, users.member, [view, create, edit])
    expect(await addDocument(ofPerson(), fieldsOf())).toMatchObject(done)
  })

  test('the new keeper of a taxpayer sees its documents, and the one before no longer', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    await db.updateTable('taxpayers').set({ keeper_user_id: users.stranger, is_self: false }).execute()
    // An admin of the household would still see them.
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', users.keeper).execute()
    await as('stranger')
    expect(await rights(id)).toEqual([true, true])
    await as('keeper')
    expect(await rights(id)).toBeNull()
  })

  test('a malformed id and one that matches nothing are nothing', async () => {
    await as('keeper')
    for (const id of ['', 'x', randomUUID()]) {
      expect(await documentOf(id)).toBeNull()
      expect(await changeDocument(id, fieldsOf())).toEqual(denied)
      expect(await removeDocument(id)).toEqual(denied)
      expect(await addDocument({ taxpayer: id }, fieldsOf())).toEqual(denied)
      expect(await addDocument({ household: id }, fieldsOf())).toEqual(denied)
    }
  })
})

describe('the files of a document', () => {
  test('are seen by whoever sees it and changed by whoever changes it, under its own kind only', async () => {
    const person = await putDocument(ofPerson(), users.keeper)
    const shared = await putDocument(ofHousehold(), users.keeper)
    const { 'documents.personal': personal, 'documents.household': ofHome } = owners
    const answers = async (owner: typeof personal, id: string) => [await owner.mayView(id), await owner.mayChange(id)]

    await as('keeper')
    expect(await answers(personal, person)).toEqual([true, true])
    expect(await answers(ofHome, shared)).toEqual([true, true])
    for (const id of [shared, randomUUID()]) expect(await answers(personal, id)).toEqual([false, false])
    for (const id of [person, randomUUID()]) expect(await answers(ofHome, id)).toEqual([false, false])
    expect(await addFile('documents.personal', shared, pdf())).toEqual(denied)
    expect(await addFile('documents.household', person, pdf())).toEqual(denied)
    expect(await onDisk()).toEqual([])

    await as('member')
    expect(await answers(personal, person)).toEqual([false, false])
    expect(await answers(ofHome, shared)).toEqual([true, true])
    await open(ofPerson(), person, users.keeper, users.stranger, ['documents.personal.view'])
    await as('stranger')
    expect(await answers(personal, person)).toEqual([true, false])
    expect(await answers(ofHome, shared)).toEqual([false, false])
  })
})

describe('saving', () => {
  test('stores what was typed, trimmed, with an event that holds neither name nor number', async () => {
    await as('keeper')
    const typed = {
      kind: 'other',
      name: ' Kartu Contoh ',
      number: ' 12 34 ',
      issuedOn: '2024-02-29',
      expiresOn: '2024-02-29',
      notes: ' satu\ndua ',
      old: true,
    }
    const answer = await addDocument(ofPerson(), typed)
    const [{ id, created_at, issued_on, expires_on, ...row }] = await rows()
    expect(answer).toEqual({ ok: true, id })
    expect(created_at).toBeInstanceOf(Date)
    expect([issued_on, expires_on]).not.toContain(null)
    expect(row).toEqual({
      taxpayer_id: taxpayer,
      household_id: null,
      kind: 'other',
      name: 'Kartu Contoh',
      number: '12 34',
      notes: 'satu\ndua',
      is_old: true,
      added_by: users.keeper,
    })
    expect(await documentOf(id)).toMatchObject({
      issuedOn: '2024-02-29',
      expiresOn: '2024-02-29',
      whose: 'Budi Contoh',
    })

    expect(await changeDocument(id, fieldsOf({ name: '  ' }))).toEqual(done)
    expect(await rows()).toMatchObject([
      {
        kind: 'identity_card',
        name: null,
        number: null,
        issued_on: null,
        expires_on: null,
        notes: null,
        is_old: false,
      },
    ])
    expect(await events()).toEqual([
      { kind: 'document_added', actor_user_id: users.keeper, detail: { document: id, taxpayer, kind: 'other' } },
      {
        kind: 'document_changed',
        actor_user_id: users.keeper,
        detail: { document: id, taxpayer, kind: 'identity_card' },
      },
    ])

    await as('member')
    const shared = await addDocument(ofHousehold(), fieldsOf({ kind: 'household_register' }))
    expect((await events()).at(-1)).toEqual({
      kind: 'document_added',
      actor_user_id: users.member,
      detail: { document: shared.ok && shared.id, household, kind: 'household_register' },
    })
  })

  test.each<[string, Partial<Fields>]>([
    ['kind', { kind: '' }],
    ['kind', { kind: 'constructor' }],
    ['name', { name: 'x'.repeat(101) }],
    ['name', { kind: 'other' }],
    ['name', { kind: 'other', name: '  ' }],
    ['number', { number: 'x'.repeat(101) }],
    ['issuedOn', { issuedOn: '2026-02-30' }],
    ['issuedOn', { issuedOn: 'today' }],
    ['expiresOn', { expiresOn: '2026-13-01' }],
    ['expiresOn', { issuedOn: '2026-01-02', expiresOn: '2026-01-01' }],
    ['notes', { notes: 'x'.repeat(1001) }],
  ])('a wrong %s is named, and nothing is stored: %j', async (field, wrong) => {
    const id = await putDocument(ofPerson(), users.keeper)
    const before = await rows()
    await as('keeper')
    const refusal = { ok: false, error: 'invalid', field }
    expect(await addDocument(ofPerson(), fieldsOf(wrong))).toEqual(refusal)
    expect(await changeDocument(id, fieldsOf(wrong))).toEqual(refusal)
    expect(await rows()).toEqual(before)
    expect(await events()).toEqual([])
  })

  test('takes the longest texts, counted in characters', async () => {
    await as('keeper')
    const longest = { name: '😀'.repeat(100), number: '证'.repeat(100), notes: '😀'.repeat(1000) }
    expect(await addDocument(ofPerson(), fieldsOf(longest))).toMatchObject(done)
    expect(await rows()).toMatchObject([longest])
  })

  test('counts a line break in the notes as one character, though a browser sends it as two', async () => {
    await as('keeper')
    const rest = 'x'.repeat(998)
    expect(await addDocument(ofPerson(), fieldsOf({ notes: `a\r\n${rest}` }))).toMatchObject(done)
    expect(await rows()).toMatchObject([{ notes: `a\n${rest}` }])
  })

  test('the table refuses what the rules forbid', async () => {
    const put = (more: object, side = ofPerson()) => putDocument(side, users.keeper, more)
    await expect(put({ kind: 'other' })).rejects.toThrow('"documents_other_named"')
    await expect(put({ household_id: household })).rejects.toThrow('"documents_one_side"')
    await expect(put({ taxpayer_id: null })).rejects.toThrow('"documents_one_side"')
    const dates = { issued_on: '2026-01-02', expires_on: '2026-01-01' }
    await expect(put(dates)).rejects.toThrow('"documents_issued_first"')
    for (const column of ['name', 'number', 'notes'])
      for (const text of ['', 'x'.repeat(1001)])
        await expect(put({ [column]: text })).rejects.toThrow('check constraint')
  })

  test('a household and a taxpayer with documents cannot be deleted', async () => {
    await putDocument(ofPerson(), users.keeper)
    await putDocument({ household: elsewhere }, users.keeper)
    await db.updateTable('users').set({ household_id: household }).execute()
    await expect(db.deleteFrom('taxpayers').execute()).rejects.toThrow('foreign key')
    await expect(db.deleteFrom('households').where('id', '=', elsewhere).execute()).rejects.toThrow('foreign key')
  })
})

test('lists the old ones last, then by kind, then the newest first, and those without a date last', async () => {
  const put = (name: string, more: object) => putDocument(ofPerson(), users.keeper, { name, ...more })
  await put('old', { kind: 'identity_card', is_old: true, issued_on: '2026-01-01' })
  await put('other', { kind: 'other', issued_on: '2026-01-01' })
  await put('undated', { kind: 'passport' })
  await put('earlier', { kind: 'passport', issued_on: '2020-01-01' })
  await put('later', { kind: 'passport', issued_on: '2025-01-01' })
  await put('card', { kind: 'identity_card' })
  await as('keeper')
  const names = (await documentsOf(ofPerson())).map(({ name }) => name)
  expect(names).toEqual(['card', 'later', 'earlier', 'undated', 'other', 'old'])
})

describe('the reminder', () => {
  test.each([
    ['2026-03-02', null],
    ['2026-03-01', 'runsOut'],
    ['2025-12-31', 'runsOut'],
    ['2025-12-30', 'ranOut'],
    [null, null],
  ])('a document until %s, on 2025-12-31: %s', (expiresOn, reminder) => {
    expect(reminderOf(expiresOn, '2025-12-31')).toBe(reminder)
  })

  test('counts from 60 days before the end, and on after it, but no old document', async () => {
    await as('keeper')
    const id = await putDocument(ofPerson(), users.keeper)
    const change = (values: object) => db.updateTable('documents').set(values).where('id', '=', id).execute()
    expect(await runningOut()).toBe(0)
    for (const [days, count] of [
      [61, 0],
      [60, 1],
      [0, 1],
      [-1, 1],
    ]) {
      await change({ expires_on: dayFromNow(days) })
      expect([days, await runningOut()]).toEqual([days, count])
    }
    await change({ is_old: true })
    expect(await runningOut()).toBe(0)
    expect(await documentOf(id)).toMatchObject({ reminder: null })
  })

  test('goes to the keeper and to the users of the household, and not to whoever was given access', async () => {
    const soon = { expires_on: dayFromNow(1) }
    const person = await putDocument(ofPerson(), users.keeper, soon)
    const shared = await putDocument(ofHousehold(), users.keeper, soon)
    await open(ofPerson(), person, users.keeper, users.stranger, ['documents.personal.view', 'documents.personal.edit'])
    await open(ofHousehold(), shared, users.keeper, users.stranger, ['documents.household.view'])
    const counts = []
    for (const who of ['keeper', 'member', 'stranger'] as const) {
      await as(who)
      counts.push(await runningOut())
    }
    expect(counts).toEqual([2, 1, 0])
  })

  test('goes by the day where the household is', async () => {
    // It is still 1 March in Jakarta, and 2 March has begun in Sydney.
    vi.useFakeTimers({ now: new Date('2026-03-01T13:00:00Z'), toFake: ['Date'] })
    try {
      await putDocument(ofPerson(), users.keeper, { expires_on: '2026-05-01' })
      await as('keeper')
      expect(await runningOut()).toBe(0)
      await db.updateTable('households').set({ country: 'AU' }).where('id', '=', household).execute()
      expect(await runningOut()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('removing', () => {
  /** A document of the household with two files and access given to somebody outside. */
  async function whole() {
    await as('keeper')
    const id = await putDocument(ofHousehold(), users.keeper)
    for (let count = 0; count < 2; count++) expect(await addFile('documents.household', id, pdf())).toEqual(done)
    await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
    await db.deleteFrom('access_events').execute()
    return id
  }
  const left = async () => [
    (await rows()).length,
    (await db.selectFrom('files').select('id').execute()).length,
    (await db.selectFrom('access_grants').select('id').execute()).length,
    (await onDisk()).length,
  ]

  test('takes the document, its files and the access to it', async () => {
    const id = await whole()
    const other = await putDocument(ofHousehold(), users.keeper)
    await addFile('documents.household', other, pdf())
    await db.deleteFrom('access_events').execute()
    expect(await removeDocument(id)).toEqual(done)
    expect(await left()).toEqual([1, 1, 0, 1])
    expect(await kindsOfEvents()).toEqual(['grants_removed', 'file_removed', 'file_removed', 'document_removed'])
    expect((await events()).at(-1)).toEqual({
      kind: 'document_removed',
      actor_user_id: users.keeper,
      detail: { document: id, household, kind: 'passport' },
    })
    await as('stranger')
    expect(await can('documents.household.view', { household, id })).toBe(false)
  })

  test('leaves everything when it cannot be stored', async () => {
    const id = await whole()
    const write = vi.mocked(writeEvent).getMockImplementation()
    vi.mocked(writeEvent).mockImplementation(async (on, event) => {
      if (event.kind === 'document_removed') throw new Error('the database is away')
      return write?.(on, event)
    })
    await expect(removeDocument(id)).rejects.toThrow('the database is away')
    expect(await left()).toEqual([1, 2, 1, 2])
  })

  test('a disk that refuses is only logged, with the file’s id', async () => {
    const id = await whole()
    const files = (await db.selectFrom('files').select('id').execute()).map((file) => file.id)
    vi.mocked(remove).mockRejectedValue(new Error('the disk refuses'))
    expect(await removeDocument(id)).toEqual(done)
    expect(await left()).toEqual([0, 0, 0, 2])
    for (const file of files)
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining(file), expect.any(Error))
  })

  /** Runs both while the document is locked, so that each has asked for permission before either can write. */
  async function atOnce(id: string, one: () => Promise<unknown>, two: () => Promise<unknown>) {
    const locked = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const holding = db.transaction().execute(async (trx) => {
      await trx.selectFrom('documents').select('id').where('id', '=', id).forUpdate().execute()
      locked.resolve()
      await release.promise
    })
    await locked.promise
    const first = one()
    await connectionsWait(1)
    const second = two()
    await connectionsWait(2)
    release.resolve()
    await holding
    return Promise.all([first, second])
  }

  test('of two who remove it at once one is refused, and there is one event', async () => {
    const id = await whole()
    const remove = () => removeDocument(id)
    const answers = await atOnce(id, remove, remove)
    expect(answers).toContainEqual(done)
    expect(answers).toContainEqual(denied)
    expect((await kindsOfEvents()).filter((kind) => kind === 'document_removed')).toHaveLength(1)
  })

  test('whoever saves it after it was removed is refused, without an event', async () => {
    const id = await whole()
    const answers = await atOnce(
      id,
      () => removeDocument(id),
      () => changeDocument(id, fieldsOf())
    )
    expect(answers).toEqual([done, denied])
    expect(await kindsOfEvents()).not.toContain('document_changed')
    expect(await rows()).toEqual([])
  })

  test('of two who change it at once the later stands, and both are in the log', async () => {
    const id = await whole()
    const save = (number: string) => () => changeDocument(id, fieldsOf({ number }))
    expect(await atOnce(id, save('1'), save('2'))).toEqual([done, done])
    expect(await rows()).toMatchObject([{ number: '2' }])
    expect(await kindsOfEvents()).toEqual(['document_changed', 'document_changed'])
  })
})
