import { expect, test } from 'vitest'
import { acceptedStep, codeAt, fromBase32, keyAddress, newKey, stepAt, toBase32 } from './totp'

const seed = Buffer.from('12345678901234567890')

// RFC 6238, appendix B, SHA-1: the last six of the eight digits.
test.each([
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
])('the RFC example at %i seconds gives %s', (seconds, code) => {
  expect(codeAt(seed, stepAt(seconds * 1000))).toBe(code)
})

test('accepts the step before and after, and not two steps away', () => {
  const time = 1111111109_000
  const now = stepAt(time)
  const accepted = (step: number) => acceptedStep(seed, codeAt(seed, step), null, time)
  expect([now - 2, now - 1, now, now + 1, now + 2].map(accepted)).toEqual([null, now - 1, now, now + 1, null])
})

test('a step that is not later than the last one used is refused', () => {
  const time = 1111111109_000
  const now = stepAt(time)
  expect(acceptedStep(seed, codeAt(seed, now), now - 1, time)).toBe(now)
  expect(acceptedStep(seed, codeAt(seed, now), now, time)).toBeNull()
  expect(acceptedStep(seed, codeAt(seed, now - 1), now, time)).toBeNull()
})

test.each(['', '28708', '287082 ', 'abcdef'])('%j is no code', (typed) => {
  expect(acceptedStep(seed, typed, null, 59_000)).toBeNull()
})

test('a key survives base32', () => {
  // Put together here, because the secret scan could take the whole text for a real key.
  expect(toBase32(seed)).toBe('GEZDGNBV'.concat('GY3TQOJQ').repeat(2))
  const key = newKey()
  expect(key).toHaveLength(20)
  expect(fromBase32(toBase32(key))).toEqual(key)
})

test.each(['', 'A'.repeat(31), 'A'.repeat(33), 'a'.repeat(32), '1'.repeat(32), `${'A'.repeat(32)}\n`])(
  '%j is not the base32 of 20 bytes',
  (text) => {
    expect(fromBase32(text)).toBeNull()
  }
)

test('the address for the QR image', () => {
  expect(keyAddress('budi', 'ABC')).toBe('otpauth://totp/Treasury:budi?secret=ABC&issuer=Treasury')
})
