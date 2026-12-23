import { scryptSync } from 'node:crypto'
import { expect, test } from 'vitest'
import { hashPassword, isPassword, isPasswordLength } from './password'

test('a hash accepts its password and refuses another', async () => {
  const stored = await hashPassword('one long example')
  expect(stored).toMatch(/^scrypt\$17\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/)
  expect(await isPassword('one long example', stored)).toBe(true)
  expect(await isPassword('one long Example', stored)).toBe(false)
  expect(await hashPassword('one long example')).not.toBe(stored)
})

test('a hash is what scrypt gives at N = 2^17, r = 8, p = 1', async () => {
  const [, , , , salt, result] = (await hashPassword('one long example')).split('$')
  const options = { N: 131_072, r: 8, p: 1, maxmem: 2 ** 28 }
  const expected = scryptSync('one long example', Buffer.from(salt, 'base64'), 32, options)
  expect(result).toBe(expected.toString('base64'))
})

test.each([
  ['an accented letter', 'caf\u00e9 di pojok', 'cafe\u0301 di pojok'],
  ['full-width digits', 'contoh 12345', 'contoh \uff11\uff12\uff13\uff14\uff15'],
])('%s opens in either spelling', async (_, one, other) => {
  const cost = { log: 10, r: 8, p: 1 }
  expect(await isPassword(other, await hashPassword(one, cost))).toBe(true)
  expect(await isPassword(one, await hashPassword(other, cost))).toBe(true)
})

test('a hash made at another cost still verifies', async () => {
  const stored = await hashPassword('one long example', { log: 10, r: 4, p: 2 })
  expect(stored).toMatch(/^scrypt\$10\$4\$2\$/)
  expect(await isPassword('one long example', stored)).toBe(true)
  expect(await isPassword('another example', stored)).toBe(false)
})

test.each([
  [11, false],
  [12, true],
  [200, true],
  [201, false],
])('a password of %i characters: %s', (length, allowed) => {
  expect(isPasswordLength('é'.repeat(length))).toBe(allowed)
  expect(isPasswordLength('e\u0301'.repeat(length))).toBe(allowed)
  expect(isPasswordLength('😀'.repeat(length))).toBe(allowed)
})
