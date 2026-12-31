import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import { saveAsset } from './actions'
import * as assets from './assets'

vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('./assets', () => ({ saveAsset: vi.fn() }))

const save = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return saveAsset(null, form)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(assets.saveAsset).mockResolvedValue({ ok: true })
})

test('hands the fields on and shows the page again when they are stored', async () => {
  expect(await save({ asset: 'the-id', version: '3', fields: '{"name":"x"}' })).toEqual({ ok: true })
  expect(assets.saveAsset).toHaveBeenCalledExactlyOnceWith('the-id', 3, { name: 'x' })
  expect(refresh).toHaveBeenCalledOnce()
})

test('a refusal shows nothing again', async () => {
  vi.mocked(assets.saveAsset).mockResolvedValue({ ok: false, error: 'asset.stale' })
  expect(await save({ asset: 'the-id', version: '3', fields: '{}' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(refresh).not.toHaveBeenCalled()
})

test.each([undefined, 'x', '5', 'null'])('fields that are %j are refused', async (fields) => {
  expect(await save({ asset: 'the-id', version: '3', ...(fields && { fields }) })).toEqual({
    ok: false,
    error: 'denied',
  })
  expect(assets.saveAsset).not.toHaveBeenCalled()
})
