import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import 'server-only'

const ALGORITHM = 'aes-256-gcm'
const NONCE = 12
const TAG = 16

function secretKey() {
  const hex = process.env.SECRET_KEY ?? ''
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('SECRET_KEY is not set')
  return Buffer.from(hex, 'hex')
}

/** Encrypts with SECRET_KEY: the nonce, the tag and the ciphertext, in that order. */
export function seal(plain: Buffer) {
  const nonce = randomBytes(NONCE)
  const cipher = createCipheriv(ALGORITHM, secretKey(), nonce, { authTagLength: TAG })
  const text = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), text])
}

/** Decrypts what `seal` made. Throws when a byte was changed or SECRET_KEY is another one. */
export function unseal(sealed: Buffer) {
  const decipher = createDecipheriv(ALGORITHM, secretKey(), sealed.subarray(0, NONCE), { authTagLength: TAG })
  decipher.setAuthTag(sealed.subarray(NONCE, NONCE + TAG))
  return Buffer.concat([decipher.update(sealed.subarray(NONCE + TAG)), decipher.final()])
}
