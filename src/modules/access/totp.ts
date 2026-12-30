// Authenticator codes: TOTP, RFC 6238, with SHA-1, six digits and steps of 30 seconds, as every authenticator app has it.
import { createHmac, randomBytes } from 'node:crypto'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export const newKey = () => randomBytes(20)

/** The number of the 30-second step that a time in milliseconds lies in. */
export const stepAt = (time = Date.now()) => Math.floor(time / 30_000)

export function codeAt(key: Buffer, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', key).update(counter).digest()
  const number = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

/**
 * The step whose code was typed: the current one, the one before or the one after. Null when it is none of them, or not
 * later than the last step used, so that a code works once.
 */
export function acceptedStep(key: Buffer, typed: string, lastStep: number | null, time = Date.now()) {
  const current = stepAt(time)
  const steps = [current - 1, current, current + 1].filter((step) => lastStep === null || step > lastStep)
  return steps.find((step) => codeAt(key, step) === typed) ?? null
}

/** 20 bytes as 32 letters, the form an authenticator app takes. */
export function toBase32(key: Buffer) {
  const bits = [...key].map((byte) => byte.toString(2).padStart(8, '0')).join('')
  return bits.replace(/.{5}/g, (five) => LETTERS[parseInt(five, 2)])
}

/** The 20 bytes that `toBase32` wrote; null when the text is not the base32 of exactly 20 bytes. */
export function fromBase32(text: string) {
  if (!/^[A-Z2-7]{32}$/.test(text)) return null
  const bits = [...text].map((letter) => LETTERS.indexOf(letter).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
}

/** What the QR image holds. */
export const keyAddress = (username: string, key: string) =>
  `otpauth://totp/Treasury:${username}?secret=${key}&issuer=Treasury`
