import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { AccessDenied } from '@/modules/access/check'
import { unseal } from '@/modules/access/secret-box'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { refresh } from 'next/cache'
import { randomBytes } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { inspect } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { modelsFor } from './models'
import { checkKey } from './openrouter'
import { householdModels, lacking, ready, settingsOf, spentIn } from './settings'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('./openrouter', () => ({ checkKey: vi.fn() }))
vi.mock('./models', () => ({ modelsFor: vi.fn() }))

const KEY = 'kunci contoh milik Budi'
const done = { ok: true }
const denied = { ok: false, error: 'denied' }
const jambu = {
  id: 'contoh/jambu',
  name: 'Jambu',
  tags: ['satu'],
  prompt: '0.1',
  completion: '0.2',
  reads: { image: true, file: false },
}

let household: string
let elsewhere: string
let budi: string
let stranger: string
const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name))

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  household = await addHousehold()
  elsewhere = await addHousehold()
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  stranger = await addUser(elsewhere)
  vi.mocked(checkKey).mockReset().mockResolvedValue('ok')
  vi.mocked(modelsFor).mockReset().mockResolvedValue([jambu])
  vi.mocked(refresh).mockClear()
  await signInAs(budi)
})

afterEach(async () => {
  // Whatever a test did: the key is in no event, no log, and nowhere else in the clear.
  expect(inspect([await events(), logs.map((log) => log.mock.calls)], { depth: null })).not.toContain(KEY)
  const stored = (await rows()).map(({ key_sealed, ...row }) => [key_sealed?.toString('latin1'), row])
  expect(JSON.stringify(stored)).not.toContain(KEY)
  vi.unstubAllEnvs()
})

const rows = () => db.selectFrom('assistant_settings').selectAll().orderBy('household_id').execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id as actor', 'detail']).orderBy('id').execute()
function formOf(fields: Record<string, string>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const saveKey = (key: string) => actions.saveKey(null, formOf({ key, household: elsewhere }))
const saveModel = (model: string) => actions.saveModel(null, formOf({ model, household: elsewhere }))

test('a browser can call five actions and nothing else', () => {
  const five = ['askAction', 'deleteConversation', 'removeKey', 'saveKey', 'saveModel']
  expect(Object.keys(actions).sort()).toEqual(five)
})

test('a key is checked and stored sealed, with its end, who set it and when', async () => {
  expect(await saveKey(` ${KEY}\n`)).toEqual(done)
  expect(checkKey).toHaveBeenCalledWith(KEY)
  const [row, ...others] = await rows()
  expect(others).toEqual([])
  expect(row).toMatchObject({ household_id: household, key_end: 'Budi', key_set_by: budi, model: null })
  expect(Date.now() - row.key_set_at!.getTime()).toBeLessThan(60_000)
  expect(unseal(row.key_sealed!).toString()).toBe(KEY)
  expect(await events()).toEqual([{ kind: 'assistant_key_set', actor: budi, detail: { household } }])
  expect(refresh).toHaveBeenCalledTimes(1)

  const settings = { state: 'set', end: 'Budi', by: 'Budi Contoh', at: row.key_set_at, model: null }
  expect(await settingsOf(household)).toEqual(settings)
})

test('a key that is empty, not accepted or not checked is not stored, and the old one stays', async () => {
  await saveKey(KEY)
  const before = await rows()
  expect(await saveKey(' \n')).toEqual({ ok: false, error: 'key.empty' })
  // With a character that no request can carry, as a copied text can have between its letters.
  for (const key of ['kunci\u200blain', 'kunci\nlain'])
    expect(await saveKey(key)).toEqual({ ok: false, error: 'key.invalid' })
  expect(checkKey).toHaveBeenCalledTimes(1)
  for (const checked of ['invalid', 'unreachable'] as const) {
    vi.mocked(checkKey).mockResolvedValue(checked)
    expect(await saveKey('kunci lain')).toEqual({ ok: false, error: `key.${checked}` })
  }
  expect(await rows()).toEqual(before)
  expect(await events()).toHaveLength(1)
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('another user of the household replaces the key and removes it; the model stays', async () => {
  await saveKey(KEY)
  expect(await saveModel(jambu.id)).toEqual(done)
  const siti = await addUser(household)
  await signInAs(siti)
  expect(await saveKey('kunci milik Siti')).toEqual(done)
  expect(await rows()).toMatchObject([{ key_end: 'Siti', key_set_by: siti, model: jambu.id }])

  const without = { household_id: household, key_sealed: null, key_end: null, key_set_by: null, key_set_at: null }
  // The second time there is nothing to remove, and nothing to write down.
  for (let time = 0; time < 2; time += 1) {
    expect(await actions.removeKey()).toEqual(done)
    expect(await rows()).toEqual([{ ...without, model: jambu.id }])
  }
  expect(await settingsOf(household)).toEqual({ state: 'noKey', model: jambu.id })
  expect(await events()).toEqual([
    { kind: 'assistant_key_set', actor: budi, detail: { household } },
    { kind: 'assistant_model_set', actor: budi, detail: { household, model: jambu.id } },
    { kind: 'assistant_key_set', actor: siti, detail: { household } },
    { kind: 'assistant_key_removed', actor: siti, detail: { household } },
  ])
})

test('a model is stored only when it is in the list that the household can fetch', async () => {
  expect(await saveModel(jambu.id)).toEqual(denied)
  expect(modelsFor).not.toHaveBeenCalled()
  await saveKey(KEY)
  expect(await saveModel('contoh/mawar')).toEqual({ ok: false, error: 'model.gone', model: 'contoh/mawar' })
  expect(modelsFor).toHaveBeenCalledWith(KEY)
  expect(await saveModel('')).toEqual({ ok: false, error: 'model.gone', model: '' })
  expect(await ready(household)).toBe('noModel')
  expect(await saveModel(jambu.id)).toEqual(done)
  vi.mocked(modelsFor).mockResolvedValue(null)
  expect(await saveModel(jambu.id)).toEqual({ ok: false, error: 'model.listFailed' })
  expect(await ready(household)).toEqual({ key: KEY, model: jambu.id })
  expect((await events()).map(({ kind }) => kind)).toEqual(['assistant_key_set', 'assistant_model_set'])
})

test('a key that was sealed with another SECRET_KEY is unreadable, and can be replaced', async () => {
  await saveKey(KEY)
  await saveModel(jambu.id)
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await settingsOf(household)).toMatchObject({ state: 'unreadable', end: 'Budi', model: jambu.id })
  expect(await ready(household)).toBe('unreadable')
  expect(await saveModel(jambu.id)).toEqual(denied)
  expect(await saveKey(KEY)).toEqual(done)
  expect(await ready(household)).toEqual({ key: KEY, model: jambu.id })
})

test('a page learns what is missing', async () => {
  expect(await lacking(household)).toBe('noKey')
  await saveKey(KEY)
  expect(await lacking(household)).toBe('model.pick')
  await saveModel(jambu.id)
  expect(await lacking(household)).toBeNull()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await lacking(household)).toBe('key.unreadable')
})

test('the list of models is fetched with the key of the household, and is null without one that opens', async () => {
  expect(await householdModels(household)).toBeNull()
  await saveKey(KEY)
  expect(await householdModels(household)).toEqual([jambu])
  expect(vi.mocked(modelsFor).mock.calls).toEqual([[KEY]])
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await householdModels(household)).toBeNull()
  expect(modelsFor).toHaveBeenCalledTimes(1)
})

test('what a page waits for holds the key neither opened nor sealed', async () => {
  const holdsNoKey = async (state: string) => {
    const settings = await settingsOf(household)
    expect(settings.state).toBe(state)
    expect(settings).not.toHaveProperty('key')
    const seen = [settings, await lacking(household), await householdModels(household)]
    expect(inspect(seen, { depth: null })).not.toMatch(new RegExp(`${KEY}|key_sealed|Buffer|Uint8Array`))
  }
  await holdsNoKey('noKey')
  await saveKey(KEY)
  await saveModel(jambu.id)
  await holdsNoKey('set')
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await holdsNoKey('unreadable')
})

test('no page and no component asks for the opened key', () => {
  const files = globSync(['src/app/**/*.{ts,tsx}', 'src/modules/assistant/components/**/*.{ts,tsx}'])
  for (const file of ['src/app/(app)/assistant/page.tsx', 'src/modules/assistant/components/key-form.tsx'])
    expect(files).toContain(file)
  expect(files.filter((file) => /\bready\(|settings\.key\b/.test(readFileSync(file, 'utf8')))).toEqual([])
})

test('a household is seen and changed by its own users only', async () => {
  expect(await ready(household)).toBe('noKey')
  await saveKey(KEY)
  const [ours] = await rows()
  await signInAs(stranger)
  for (const read of [settingsOf, ready, lacking, householdModels, (id: string) => spentIn(id, 'Asia/Jakarta')])
    await expect(read(household)).rejects.toThrow(AccessDenied)
  // Their own, whatever a form says.
  expect(await actions.saveKey(null, formOf({ key: 'kunci orang lain', household }))).toEqual(done)
  expect(await actions.removeKey()).toEqual(done)
  expect((await rows()).find(({ household_id }) => household_id === household)).toEqual(ours)

  newBrowser()
  for (const act of [() => saveKey(KEY), actions.removeKey, () => saveModel(jambu.id)])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('settings do not keep a household from being deleted, and what was spent does', async () => {
  await saveKey(KEY)
  await saveModel(jambu.id)
  await db.updateTable('users').set({ household_id: elsewhere }).where('id', '=', budi).execute()
  const remove = () => db.deleteFrom('households').where('id', '=', household).execute()
  const { id } = await db
    .insertInto('assistant_usage')
    .values({ household_id: household, user_id: budi, model: jambu.id, cost: '0.1' })
    .returning('id')
    .executeTakeFirstOrThrow()
  await expect(remove()).rejects.toThrow('foreign key')
  await db.deleteFrom('assistant_usage').where('id', '=', id).execute()
  await remove()
  expect(await rows()).toEqual([])
})

test('the four columns of the key are there together or not at all', async () => {
  const half = db.insertInto('assistant_settings').values({ household_id: household, key_end: 'Budi' })
  await expect(half.execute()).rejects.toThrow('"assistant_settings_key_whole"')
})
