import { expect, test } from 'vitest'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'

test('a code is three groups of four out of 32 characters, and new each time', () => {
  const codes = Array.from({ length: 200 }, newSetupCode)
  for (const code of codes) {
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
  }
  expect(new Set(codes).size).toBe(200)
  expect(new Set(codes.join('').replaceAll('-', '')).size).toBe(32)
})

test('letter case, hyphens and outer spaces do not matter, a character does', () => {
  const code = newSetupCode()
  const hash = hashSetupCode(code)
  expect(hash).toHaveLength(32)
  expect(hashSetupCode(` ${code.toLowerCase()} `)).toEqual(hash)
  expect(hashSetupCode(code.replaceAll('-', ''))).toEqual(hash)
  expect(hashSetupCode(`${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`)).not.toEqual(hash)
})

test('a code works for seven days', () => {
  const days = (setupCodeExpiry().getTime() - Date.now()) / 86_400_000
  expect(days).toBeCloseTo(7, 3)
})
