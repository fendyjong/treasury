import { createDecipheriv, randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { keyFor, seal, unseal } from './secret-box'

const anyKey = () => randomBytes(32).toString('hex')
const plain = Buffer.from('an example of twenty')

beforeEach(() => {
  vi.stubEnv('SECRET_KEY', anyKey())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

test('what is encrypted decrypts, and is new each time', () => {
  const sealed = seal(plain)
  expect(sealed).toHaveLength(12 + 16 + plain.length)
  expect(sealed.includes(plain)).toBe(false)
  expect(unseal(sealed)).toEqual(plain)
  expect(seal(plain)).not.toEqual(sealed)
})

test('the nonce comes first, then the tag, then the ciphertext', () => {
  const sealed = seal(plain)
  const key = Buffer.from(process.env.SECRET_KEY!, 'hex')
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12), { authTagLength: 16 })
  decipher.setAuthTag(sealed.subarray(12, 28))
  expect(Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()])).toEqual(plain)
})

test.each([0, 12, 28])('a change of byte %i fails', (index) => {
  const sealed = seal(plain)
  sealed[index] ^= 1
  expect(() => unseal(sealed)).toThrow()
})

test('another key fails', () => {
  const sealed = seal(plain)
  vi.stubEnv('SECRET_KEY', anyKey())
  expect(() => unseal(sealed)).toThrow()
})

test.each(['', 'abc', '0'.repeat(63), 'g'.repeat(64)])('SECRET_KEY %j counts as not set', (value) => {
  vi.stubEnv('SECRET_KEY', value)
  expect(() => seal(plain)).toThrow('SECRET_KEY is not set')
  expect(() => keyFor('x')).toThrow('SECRET_KEY is not set')
})

test('the key for a purpose is HKDF-SHA-256 of SECRET_KEY, without a salt', () => {
  vi.stubEnv('SECRET_KEY', '00'.repeat(32))
  // Made with: openssl kdf -keylen 32 -kdfopt digest:SHA256 -kdfopt hexkey:<SECRET_KEY> -kdfopt info:asset-history HKDF
  expect(keyFor('asset-history').toString('hex')).toBe(
    '2b14679e17e48c3450cf06b79ebf0432c8c3c57ab5581534fcc2db6176152f8e'
  )
  expect(keyFor('another')).not.toEqual(keyFor('asset-history'))
})
