import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Endpoint } from './openrouter'
import { modalities, zdrEndpoints } from './openrouter'

vi.mock('./openrouter', () => ({ zdrEndpoints: vi.fn(), modalities: vi.fn() }))

const KEY = 'kunci contoh'
let models: typeof import('./models')

beforeEach(async () => {
  // Without the list that an earlier test left in memory.
  vi.resetModules()
  models = await import('./models')
  vi.mocked(zdrEndpoints).mockReset()
  vi.mocked(modalities).mockReset().mockResolvedValue(null)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T10:00:00Z') })
})
afterEach(() => vi.useRealTimers())

const endpoint = (model: string, tag: string, more: Partial<Endpoint> = {}): Endpoint => ({
  model_id: `contoh/${model}`,
  model_name: model,
  tag,
  pricing: { prompt: '0.000001', completion: '0.000002' },
  supported_parameters: ['tools'],
  safety_retention: false,
  ...more,
})
const tagsOf = async (id: string) => (await models.modelOf(KEY, id))?.tags
const listed = (...endpoints: Endpoint[]) => vi.mocked(zdrEndpoints).mockResolvedValue(endpoints)

test('leaves out an endpoint that may keep prompts or takes no tools, and a model that has no other', async () => {
  listed(
    endpoint('Jambu', 'satu'),
    endpoint('Jambu', 'dua', { safety_retention: true }),
    endpoint('Jambu', 'tiga', { supported_parameters: ['max_tokens'] }),
    endpoint('Jambu', 'empat/cepat'),
    endpoint('Mawar', 'dua', { safety_retention: true }),
    endpoint('Anggrek', 'tiga', { supported_parameters: [] }),
    endpoint('Dahlia', 'dua')
  )
  expect((await models.modelsFor(KEY))!.map(({ name, tags }) => [name, tags])).toEqual([
    ['Dahlia', ['dua']],
    ['Jambu', ['satu', 'empat/cepat']],
  ])
  expect(await tagsOf('contoh/Jambu')).toEqual(['satu', 'empat/cepat'])
  expect(await tagsOf('contoh/Mawar')).toBeUndefined()
})

test('leaves out an endpoint whose tag also stands for one that may keep prompts', async () => {
  const keeps = { safety_retention: true }
  listed(
    endpoint('Jambu', 'satu'),
    endpoint('Jambu', 'satu/timur', keeps),
    endpoint('Jambu', 'satu/barat'),
    endpoint('Jambu', 'satu-lain'),
    endpoint('Mawar', 'dua'),
    endpoint('Mawar', 'dua', keeps),
    endpoint('Dahlia', 'tiga/timur'),
    endpoint('Dahlia', 'tiga', keeps)
  )
  expect(await tagsOf('contoh/Jambu')).toEqual(['satu/barat', 'satu-lain'])
  expect(await tagsOf('contoh/Mawar')).toBeUndefined()
  expect(await tagsOf('contoh/Dahlia')).toEqual(['tiga/timur'])
})

test('the prices are those of the fitting endpoint with the lowest price for what goes in, then for what comes out', async () => {
  const at = (prompt: string, completion: string) => ({ pricing: { prompt, completion } })
  listed(
    endpoint('Jambu', 'mahal', at('0.00001', '0.00001')),
    endpoint('Jambu', 'seri', at('0.000002', '0.00009')),
    endpoint('Jambu', 'murah', at('0.000002', '0.00008')),
    endpoint('Jambu', 'menyimpan', { ...at('0', '0'), safety_retention: true })
  )
  const [{ prompt, completion }] = (await models.modelsFor(KEY))!
  expect({ prompt, completion }).toEqual({ prompt: '0.000002', completion: '0.00008' })
})

test('keeps the list for ten minutes, for every key, and never a failed fetch', async () => {
  vi.mocked(zdrEndpoints).mockResolvedValue(null)
  expect(await models.modelsFor(KEY)).toBeNull()
  expect(await tagsOf('contoh/Jambu')).toBeUndefined()
  listed(endpoint('Jambu', 'satu'))
  expect(await models.modelsFor(KEY)).toHaveLength(1)
  expect(zdrEndpoints).toHaveBeenCalledTimes(3)

  listed()
  vi.setSystemTime(new Date('2026-12-30T10:09:59Z'))
  expect(await models.modelsFor('kunci lain')).toHaveLength(1)
  expect(zdrEndpoints).toHaveBeenCalledTimes(3)
  vi.setSystemTime(new Date('2026-12-30T10:10:00Z'))
  expect(await models.modelsFor(KEY)).toEqual([])
  expect(zdrEndpoints).toHaveBeenLastCalledWith(KEY)
  // What the models read is asked and kept with the list.
  expect(vi.mocked(modalities).mock.calls).toEqual(vi.mocked(zdrEndpoints).mock.calls)
})

test('a model reads what OpenRouter says that it takes, and nothing when that is not known', async () => {
  const names = ['Jambu', 'Mawar', 'Dahlia', 'Anggrek']
  const reads = async () => (await models.modelsFor(KEY))!.map(({ name, reads }) => [name, reads.image, reads.file])
  listed(...names.map((name) => endpoint(name, 'satu')))
  vi.mocked(modalities).mockResolvedValue(
    new Map([
      ['contoh/Jambu', ['text', 'image', 'file']],
      ['contoh/Mawar', ['text', 'image']],
      ['contoh/Dahlia', ['text', 'audio']],
    ])
  )
  expect(await reads()).toEqual([
    ['Anggrek', false, false],
    ['Dahlia', false, false],
    ['Jambu', true, true],
    ['Mawar', true, false],
  ])
  expect(await models.modelOf(KEY, 'contoh/Mawar')).toMatchObject({
    name: 'Mawar',
    reads: { image: true, file: false },
  })
  expect(await models.modelOf(KEY, 'contoh/lain')).toBeUndefined()

  // The list is there all the same.
  vi.setSystemTime(new Date('2026-12-30T10:10:00Z'))
  vi.mocked(modalities).mockResolvedValue(null)
  expect(await reads()).toEqual(['Anggrek', 'Dahlia', 'Jambu', 'Mawar'].map((name) => [name, false, false]))
})
