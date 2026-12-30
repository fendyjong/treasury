import { inspect } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fitting } from './models'
import { ask, checkKey, zdrEndpoints } from './openrouter'

vi.mock('./models', () => ({ fitting: vi.fn() }))

const KEY = 'kunci contoh'
const API = 'https://openrouter.ai/api/v1'
// Read before `beforeEach` sets its own: what every unit test starts with.
const urlAtStart = process.env.OPENROUTER_URL
const answer = (status: number, body: unknown = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

const fetched = vi.fn<typeof fetch>()
const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name))

beforeEach(() => {
  // A test that forgot to say what is answered must not reach the real one.
  fetched.mockReset().mockRejectedValue(new Error(`nobody answers ${KEY}`))
  vi.stubGlobal('fetch', fetched)
  vi.stubEnv('OPENROUTER_URL', '')
  vi.mocked(fitting).mockReset().mockResolvedValue(['satu', 'dua/cepat'])
  for (const log of logs) log.mockClear()
})

afterEach(() => {
  // `inspect` shows the text of an error too, which JSON leaves out.
  expect(
    inspect(
      logs.map((log) => log.mock.calls),
      { depth: null }
    )
  ).not.toContain(KEY)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** Answers nothing until the time limit of the request is over. */
const never: typeof fetch = (_, init) =>
  new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)))

const question = { messages: [{ role: 'user', content: 'Halo' }] }

test.each([
  [200, 'ok'],
  [401, 'invalid'],
  [403, 'invalid'],
  [402, 'unreachable'],
  [500, 'unreachable'],
])('a key that is answered with %i is %s', async (status, expected) => {
  fetched.mockResolvedValue(answer(status, 'no JSON'))
  expect(await checkKey(KEY)).toBe(expected)
  const [address, init] = fetched.mock.calls[0]
  expect(address).toBe(`${API}/key`)
  // Nothing else says who is asking.
  expect(init).toMatchObject({ method: 'GET', body: undefined, cache: 'no-store', redirect: 'error' })
  expect(init!.headers).toEqual({ Authorization: `Bearer ${KEY}` })
})

test('no answer, and a key that no request can carry, are unreachable', async () => {
  expect(await checkKey(KEY)).toBe('unreachable')
  // The real one, which refuses the header before it opens a connection, with the key in the text of the error.
  vi.unstubAllGlobals()
  vi.stubEnv('OPENROUTER_URL', 'http://127.0.0.1:9')
  expect(await checkKey(`${KEY}\nbaris kedua`)).toBe('unreachable')
})

test('a unit test that sets no address has one on which nothing answers', () => {
  expect(urlAtStart).toBe('http://127.0.0.1:9')
})

test('the address is that of OPENROUTER_URL when it is set', async () => {
  vi.stubEnv('OPENROUTER_URL', 'http://127.0.0.1:1234/tiruan')
  fetched.mockImplementation(async () => answer(200, { data: [] }))
  await checkKey(KEY)
  await zdrEndpoints(KEY)
  await ask(KEY, 'contoh/satu', question)
  expect(fetched.mock.calls.map(([address]) => address)).toEqual([
    'http://127.0.0.1:1234/tiruan/key',
    'http://127.0.0.1:1234/tiruan/endpoints/zdr',
    'http://127.0.0.1:1234/tiruan/chat/completions',
  ])
})

const endpoint = {
  model_id: 'contoh/satu',
  model_name: 'Satu',
  tag: 'satu',
  pricing: { prompt: '0.1', completion: '0.2' },
  supported_parameters: ['tools'],
  safety_retention: false,
}

test('the list is what OpenRouter answers, or null when it is not of the known form', async () => {
  fetched.mockResolvedValue(answer(200, { data: [endpoint] }))
  expect(await zdrEndpoints(KEY)).toEqual([endpoint])
  expect(fetched.mock.calls[0][0]).toBe(`${API}/endpoints/zdr`)
  expect(await zdrEndpoints(KEY)).toBeNull()

  const free = { ...endpoint, pricing: { prompt: '0', completion: '0' } }
  fetched.mockResolvedValue(answer(200, { data: [free] }))
  expect(await zdrEndpoints(KEY)).toEqual([free])

  const { safety_retention: _, ...without } = endpoint
  const wrong = [
    answer(403, { data: [endpoint] }),
    answer(200, 'no JSON'),
    answer(200, null),
    answer(200, { data: {} }),
    answer(200, { data: [endpoint, without] }),
    answer(200, { data: [{ ...endpoint, pricing: null }] }),
    answer(200, { data: [{ ...endpoint, pricing: { prompt: 'gratis', completion: '0.2' } }] }),
    answer(200, { data: [{ ...endpoint, pricing: { prompt: '0.1', completion: '' } }] }),
    answer(200, { data: [endpoint, { ...endpoint, pricing: { prompt: '-0.000001', completion: '0.2' } }] }),
    answer(200, { data: [endpoint, { ...endpoint, pricing: { prompt: '0.1', completion: '-0.000001' } }] }),
    answer(200, { data: [{ ...endpoint, tag: '' }] }),
    answer(200, { data: [{ ...endpoint, model_id: ' ' }] }),
    answer(200, { data: [null] }),
  ]
  for (const one of wrong) {
    fetched.mockResolvedValue(one)
    expect(await zdrEndpoints(KEY)).toBeNull()
  }
})

test('a question goes to the fitting endpoints only, with the known fields of its body only', async () => {
  const said = { id: 'x', choices: [], usage: { cost: 0.01 } }
  fetched.mockResolvedValue(answer(200, said))
  const provider = { only: ['lain'], zdr: false, data_collection: 'allow', allow_fallbacks: true, order: ['lain'] }
  const known = { ...question, tools: [{ type: 'function' as const, function: { name: 'cari' } }], tool_choice: 'auto' }
  const others = { model: 'contoh/lain', models: ['contoh/lain'], provider, plugins: [{ id: 'web' }], user: 'budi' }
  expect(await ask(KEY, 'contoh/satu', { ...known, ...others })).toEqual({ ok: said })

  expect(fitting).toHaveBeenCalledWith(KEY, 'contoh/satu')
  const [address, init] = fetched.mock.calls[0]
  expect(address).toBe(`${API}/chat/completions`)
  expect(init).toMatchObject({ method: 'POST', cache: 'no-store', redirect: 'error' })
  expect(init!.headers).toEqual({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' })
  expect(JSON.parse(init!.body as string)).toEqual({
    ...known,
    model: 'contoh/satu',
    provider: { only: ['satu', 'dua/cepat'], zdr: true, data_collection: 'deny', allow_fallbacks: false },
  })
})

test('without a fitting endpoint nothing is sent', async () => {
  vi.mocked(fitting).mockResolvedValue([])
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error: 'noProvider' })
  expect(fetched).not.toHaveBeenCalled()
})

test.each([
  [401, {}, 'keyInvalid'],
  [403, {}, 'keyInvalid'],
  [402, {}, 'noCredits'],
  [429, 'no JSON', 'busy'],
  [503, {}, 'noProvider'],
  [404, {}, 'noProvider'],
  [500, {}, 'failed'],
  [200, 'no JSON', 'failed'],
  [200, [], 'failed'],
  [200, '"x"', 'failed'],
  [200, 5, 'failed'],
  [200, { error: { code: 502, message: KEY } }, 'failed'],
])('a question that is answered with %i %j is %s', async (status, body, error) => {
  fetched.mockResolvedValue(answer(status, body))
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error })
})

test('a question without an answer in time has failed', async () => {
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error: 'failed' })
  fetched.mockImplementation(never)
  expect(await ask(KEY, 'contoh/satu', question, { timeoutMs: 20 })).toEqual({ error: 'failed' })
})
