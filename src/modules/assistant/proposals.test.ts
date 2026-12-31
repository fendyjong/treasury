import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { accountId, addForeignCash, addPrivateCash, openBooksOfKeeper } from '@/modules/books/test-support'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { append, remove, type Message } from './conversations'
import { proposalOf, type Proposal } from './proposals'
import { callTool } from './tools'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

const NOTHING = { sent: { error: 'nothing to see' } }
const WRONG = { sent: { error: 'wrong input' } }

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const entry = (input: object) => callTool('propose_entry', JSON.stringify({ taxpayer, ...input }))
const paper = (input: object) => callTool('propose_document', JSON.stringify({ kind: 'passport', ...input }))
const sent = (left_empty: number) => ({ shown: true, left_empty })
const blank = { account: '', debit: '', credit: '', memo: '' }

test('an entry is proposed with the ids of its accounts and its amounts, and the model is told no name, code or amount', async () => {
  const lines = [
    { account_code: '5000', debit: '1500000,5', memo: ' Polis ' },
    { account_code: '1000', credit: '1500000.50' },
  ]
  const answer = await entry({ date: '2026-03-01', description: ' Asuransi mobil\n', lines })
  expect(answer).toEqual({
    sent: sent(0),
    proposal: {
      form: 'entry',
      taxpayer,
      date: '2026-03-01',
      description: 'Asuransi mobil',
      lines: [
        { ...blank, account: await accountId(taxpayer, '5000'), debit: '1500000.50', memo: 'Polis' },
        { ...blank, account: await accountId(taxpayer, '1000'), credit: '1500000.50' },
      ],
      empty: false,
    },
  })
})

test('what is not given stays empty and is not counted as left out', async () => {
  const zeros = ['0', '0.00', '0,0', ' 000 ']
  const lines = [
    {},
    { debit: '', account_code: '', memo: ' ' },
    { debit: ' ', credit: '\t', account_code: ' ' },
    ...zeros.map((zero) => ({ debit: zero, credit: zero })),
  ]
  for (const date of ['', ' '])
    expect(await entry({ date, lines })).toEqual({
      sent: sent(0),
      proposal: { form: 'entry', taxpayer, date: '', description: '', lines: lines.map(() => blank), empty: false },
    })
})

test('a space around an account, an amount or a day changes nothing', async () => {
  expect(await entry({ date: ' 2026-03-01', lines: [{ account_code: '1000 ', debit: ' 5 ' }] })).toMatchObject({
    sent: sent(0),
    proposal: { date: '2026-03-01', lines: [{ account: await accountId(taxpayer, '1000'), debit: '5.00' }] },
  })
})

test('an account that is unknown, archived or closed to the user is left empty', async () => {
  await addPrivateCash(taxpayer, owner)
  const archived = await accountId(taxpayer, '4000')
  await db.updateTable('books_accounts').set({ archived_at: new Date() }).where('id', '=', archived).execute()
  // An id is no code, also the id of an account that the user may post to.
  const codes = ['9999', '4000', '1900', await accountId(taxpayer, '1000')]
  expect(await entry({ lines: codes.map((account_code) => ({ account_code, debit: '1' })) })).toMatchObject({
    sent: sent(4),
    proposal: { lines: codes.map(() => ({ account: '', debit: '1.00' })), empty: true },
  })
})

test('an amount or a day arrives as it was proposed, or not at all', async () => {
  const wrong = ['1.500.000', '1,500', '0.001', '-5', '1e3', 'Rp 5', '5.001', '99999999999999']
  const lines = wrong.flatMap((amount) => [{ debit: amount }, { credit: amount }])
  expect(await entry({ date: '2026-02-30', lines })).toMatchObject({
    sent: sent(17),
    proposal: { date: '', lines: lines.map(() => blank), empty: true },
  })
})

test('a text is cut to what the form takes, by characters, and that is told', async () => {
  const long = '😀'.repeat(1001)
  const some = (count: number) => '😀'.repeat(count)
  expect(await entry({ description: long, lines: [{ memo: long }] })).toMatchObject({
    sent: sent(2),
    proposal: { description: some(500), lines: [{ memo: some(200) }], empty: true },
  })
  expect(await paper({ taxpayer, name: long, number: long, notes: long })).toMatchObject({
    sent: sent(3),
    proposal: { name: some(100), number: some(100), notes: some(1000), empty: true },
  })
  // Saving counts a line break once, however it is written.
  const notes = `${some(998)}\r\nx`
  expect(await paper({ taxpayer, notes })).toMatchObject({ sent: sent(0), proposal: { notes: `${some(998)}\nx` } })
  const fitting = { description: ` ${some(500)} `, lines: [{ memo: some(200) }] }
  expect(await entry(fitting)).toMatchObject({ sent: sent(0), proposal: { description: some(500), empty: false } })
})

test('an entry has 1 to 100 lines, each with the fields of a line and no other', async () => {
  expect(await entry({ lines: Array(100).fill({}) })).toMatchObject({ sent: sent(0) })
  const wrong = [[], Array(101).fill({}), 'x', [null], [[]], ['x'], [{ debit: 5 }], [{ account: 'x' }]]
  for (const lines of wrong) expect([lines, await entry({ lines })]).toEqual([lines, WRONG])
  expect(await entry({})).toEqual(WRONG)
  expect(await entry({ lines: [{}], date: 1 })).toEqual(WRONG)
  expect(await entry({ lines: [{}], asset: 'x' })).toEqual(WRONG)
})

test('nothing is proposed for books where the user may add no entry, or that are not open', async () => {
  const closed = await addTaxpayerOf(keeper, household)
  for (const id of [closed, randomUUID()]) expect(await entry({ taxpayer: id, lines: [{}] })).toEqual(NOTHING)
  await signInAs(other)
  expect(await entry({ lines: [{}] })).toEqual(NOTHING)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.view'])
  expect(await entry({ lines: [{}] })).toEqual(NOTHING)
})

test('a document is proposed for a taxpayer or for the household of the user, and the model is told nothing of it', async () => {
  const given = { name: 'Paspor lama', number: 'X 123', issued_on: '2020-01-02', notes: 'Di lemari', old: true }
  const fields = { name: 'Paspor lama', number: 'X 123', issuedOn: '2020-01-02', notes: 'Di lemari', old: true }
  expect(await paper({ taxpayer, ...given, expires_on: '2020-13-01' })).toEqual({
    sent: sent(1),
    proposal: { form: 'document', taxpayer, kind: 'passport', ...fields, expiresOn: '', empty: true },
  })
  const none = { name: '', number: '', issuedOn: '', expiresOn: '', notes: '', old: false }
  expect(await paper({ household: true })).toEqual({
    sent: sent(0),
    proposal: { form: 'document', household, kind: 'passport', ...none, empty: false },
  })
})

test('a document needs a kind that there is and one side, which the user may add to', async () => {
  for (const wrong of [{}, { household: false }, { taxpayer, household: true }, { taxpayer, kind: 'toString' }])
    expect([wrong, await paper(wrong)]).toEqual([wrong, WRONG])
  expect(await paper({ household: 'true' })).toEqual(WRONG)
  expect(await callTool('propose_document', JSON.stringify({ taxpayer }))).toEqual(WRONG)
  await signInAs(other)
  expect(await paper({ taxpayer })).toEqual(NOTHING)
  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', other).execute()
  expect(await paper({ household: true })).toEqual(NOTHING)
})

test('a word gives a proposal to the user whose conversation holds it, and to nobody else', async () => {
  const proposal = (await entry({ lines: [{}] })).proposal as Proposal
  const second = (await paper({ taxpayer })).proposal as Proposal
  const said: Message[] = [
    { role: 'user', content: 'Catat' },
    { role: 'assistant', content: 'Silakan.', read: [], proposals: [proposal, second] },
    { role: 'user', content: 'Terima kasih' },
    { role: 'assistant', content: 'Sama-sama.', read: [] },
  ]
  const id = (await append(null, 'Catat', said, 0))!
  expect(await proposalOf(`${id}.1.0`)).toEqual(proposal)
  expect(await proposalOf(`${id}.1.1`)).toEqual(second)
  const wrong = ['0.0', '1.2', '2.0', '3.0', '4.0', '1', '1.0.0', '1.-1', '1.x', '1.length'].map(
    (end) => `${id}.${end}`
  )
  for (const word of [...wrong, undefined, '', 'x', 'x.1.0', `${randomUUID()}.1.0`, [`${id}.1.0`]])
    expect([word, await proposalOf(word)]).toEqual([word, null])

  // With the name of the file that went with its own question, and of no other.
  const file = 'nota.pdf'
  const more: Message[] = [{ role: 'user', content: 'Ini', file }, said[1], { role: 'user', content: 'Itu' }, said[1]]
  expect(await append(id, '', more, 4)).toBe(id)
  expect(await proposalOf(`${id}.5.1`)).toEqual({ ...second, file })
  for (const without of ['1.1', '7.1']) expect(await proposalOf(`${id}.${without}`)).toEqual(second)

  await signInAs(other)
  expect(await proposalOf(`${id}.1.0`)).toBeNull()
  newBrowser()
  await expect(proposalOf(`${id}.1.0`)).rejects.toThrow('redirect to /sign-in')

  await signInAs(keeper)
  const key = process.env.SECRET_KEY
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await proposalOf(`${id}.1.0`)).toBeNull()
  vi.stubEnv('SECRET_KEY', key)
  await remove(id)
  expect(await proposalOf(`${id}.1.0`)).toBeNull()
})

test('an entry with an account in another currency is proposed without any amount', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const lines = [
    { account_code: ' 1010 ', credit: '50', memo: 'USD 50' },
    { account_code: '5000', debit: '50' },
    { account_code: '1000', debit: '0' },
  ]
  expect(await entry({ lines })).toMatchObject({
    sent: sent(2),
    proposal: {
      lines: [
        { ...blank, account: usd, memo: 'USD 50' },
        { ...blank, account: await accountId(taxpayer, '5000') },
        { ...blank, account: await accountId(taxpayer, '1000') },
      ],
      empty: true,
    },
  })

  // Seeing the account is enough, also without the right to post to it.
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.view',
  ])
  await signInAs(other)
  expect(await entry({ lines: lines.slice(0, 1) })).toMatchObject({
    sent: sent(2),
    proposal: { lines: [{ ...blank, memo: 'USD 50' }] },
  })
})

test('an account in another currency that the user may not see changes nothing', async () => {
  await addForeignCash(taxpayer, owner, { code: '1910', isPrivate: true })
  const answer = await entry({ lines: [{ account_code: '1910', credit: '50' }] })
  expect(answer).toMatchObject({ sent: sent(1), proposal: { lines: [{ ...blank, credit: '50.00' }] } })
})
