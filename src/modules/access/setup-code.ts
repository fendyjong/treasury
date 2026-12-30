// One-time setup codes: twelve characters in three groups, such as 7K2M-04XQ-9ZTB. Only their hash is stored.
import { createHash, randomBytes } from 'node:crypto'

export const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const WEEK = 7 * 24 * 60 * 60 * 1000

export function newSetupCode() {
  const letters = [...randomBytes(12)].map((byte) => LETTERS[byte & 31]).join('')
  return letters.replace(/^(.{4})(.{4})/, '$1-$2-')
}

/** The hash of a code as it was typed: in any letter case, with or without hyphens. */
export function hashSetupCode(typed: string) {
  return createHash('sha256').update(typed.trim().replaceAll('-', '').toUpperCase()).digest()
}

/** When a code made now stops working. */
export const setupCodeExpiry = () => new Date(Date.now() + WEEK)
