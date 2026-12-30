import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import 'server-only'

/** The cost of a new hash: N is 2 to the power of `log`. Each hash carries its own, so raising it keeps the old ones. */
const COST = { log: 17, r: 8, p: 1 }

/** One letter can be typed as other characters on another device. NFKC gives them one spelling. */
export const oneSpelling = (password: string) => password.normalize('NFKC')

function derive(password: string, salt: Buffer, { log, r, p }: typeof COST) {
  const N = 2 ** log
  return new Promise<Buffer>((resolve, reject) => {
    // scrypt needs 128 * N * r bytes and a little more, which is above Node's own limit.
    const options = { N, r, p, maxmem: 256 * N * r }
    scrypt(oneSpelling(password), salt, 32, options, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

export function isPasswordLength(password: string) {
  const { length } = [...oneSpelling(password)]
  return length >= 12 && length <= 200
}

/** `scrypt$<log>$<r>$<p>$<salt>$<result>` */
export async function hashPassword(password: string, cost = COST) {
  const salt = randomBytes(16)
  const result = await derive(password, salt, cost)
  return ['scrypt', cost.log, cost.r, cost.p, salt.toString('base64'), result.toString('base64')].join('$')
}

export async function isPassword(password: string, stored: string) {
  const [, log, r, p, salt, result] = stored.split('$')
  const derived = await derive(password, Buffer.from(salt, 'base64'), { log: Number(log), r: Number(r), p: Number(p) })
  return timingSafeEqual(derived, Buffer.from(result, 'base64'))
}
