import { expect, test } from 'vitest'
import { hashPassword, isPassword, isPasswordLength } from './password'

test('a hash accepts its password and refuses another', async () => {
  const stored = await hashPassword('one long example')
  expect(stored).toMatch(/^scrypt\$17\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/)
  expect(await isPassword('one long example', stored)).toBe(true)
  expect(await isPassword('one long Example', stored)).toBe(false)
  expect(await hashPassword('one long example')).not.toBe(stored)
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
  expect(isPasswordLength('😀'.repeat(length))).toBe(allowed)
})
