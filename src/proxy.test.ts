import { NextRequest } from 'next/server'
import { expect, test } from 'vitest'
import { proxy } from './proxy'

function answer(path: string, { method = 'GET', cookie = 'session=abc; locale=en', protocol = 'https' } = {}) {
  const headers = { cookie, 'x-forwarded-proto': protocol }
  return proxy(new NextRequest(`http://treasury.test${path}`, { method, headers })).headers.getSetCookie()
}

test.each(['/', '/books', '/sign-inside'])('a GET of %s sends the session cookie again', (path) => {
  const [cookie, ...others] = answer(path)
  expect(others).toEqual([])
  expect(cookie).toMatch(/^session=abc; /)
  for (const part of ['Path=/', 'Max-Age=34560000', 'HttpOnly', 'SameSite=lax', 'Secure']) {
    expect(cookie.split('; ')).toContain(part)
  }
})

test('without https the cookie is not Secure', () => {
  expect(answer('/', { protocol: 'http' })[0]).not.toContain('Secure')
})

test('a POST, the sign-in pages and a request without the cookie get none', () => {
  expect(answer('/', { method: 'POST' })).toEqual([])
  expect(answer('/sign-in')).toEqual([])
  expect(answer('/sign-in/setup')).toEqual([])
  expect(answer('/', { cookie: 'locale=en' })).toEqual([])
})
