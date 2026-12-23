import { beforeEach, expect, test, vi } from 'vitest'
import { setLocale } from './actions'
import request from './request'

const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => jar }))
// Outside a server component next-intl exports a stand-in that throws; the real one returns its argument.
vi.mock('next-intl/server', () => ({ getRequestConfig: (config: unknown) => config }))

const shown = () => request({ requestLocale: Promise.resolve(undefined) })

beforeEach(() => vi.resetAllMocks())

test.each([undefined, '', 'fr', 'EN'])('the cookie %j gives Indonesian', async (value) => {
  jar.get.mockReturnValue(value === undefined ? undefined : { value })
  expect(await shown()).toMatchObject({ locale: 'id', messages: { common: { nav: { home: 'Beranda' } } } })
})

test('the cookie zh gives Chinese', async () => {
  jar.get.mockReturnValue({ value: 'zh' })
  expect(await shown()).toMatchObject({ locale: 'zh', messages: { common: { nav: { home: '首页' } } } })
  expect(jar.get).toHaveBeenCalledWith('locale')
})

test('setLocale remembers one of the three languages for a year', async () => {
  await setLocale('en')
  expect(jar.set).toHaveBeenCalledExactlyOnceWith('locale', 'en', { maxAge: 31_536_000, sameSite: 'lax', path: '/' })
})

test.each(['fr', '', 'EN'])('setLocale ignores %j', async (value) => {
  await setLocale(value)
  expect(jar.set).not.toHaveBeenCalled()
})
