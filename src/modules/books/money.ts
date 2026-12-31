// Amounts are text with a dot, as the database gives them. They are added as whole hundredths, never as numbers.

/** 9,999,999,999,999.99 in hundredths. */
const LARGEST = BigInt('999999999999999')
const ZERO = BigInt(0)

/** An amount as the database writes it, with a minus or without decimals too, in hundredths. */
export function toHundredths(amount: string): bigint {
  const [whole, decimals = ''] = amount.replace('-', '').split('.')
  const hundredths = BigInt(whole) * BigInt(100) + BigInt(decimals.padEnd(2, '0'))
  return amount.startsWith('-') ? -hundredths : hundredths
}

export function fromHundredths(hundredths: bigint): string {
  const digits = String(hundredths < ZERO ? -hundredths : hundredths).padStart(3, '0')
  return `${hundredths < ZERO ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}

/** What a user typed as an amount. Null for a grouping mark, a sign, zero, or anything else that is not taken. */
export function parseAmount(typed: string): string | null {
  const text = typed.trim()
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null
  const hundredths = toHundredths(text.replace(',', '.'))
  return hundredths > ZERO && hundredths <= LARGEST ? fromHundredths(hundredths) : null
}

export function sumOf(amounts: string[]): string {
  return fromHundredths(amounts.reduce((sum, amount) => sum + toHundredths(amount), ZERO))
}

/** Shows amounts in one language and currency. Always two decimals, so that a column adds up as it is shown. */
export function amountFormat(locale: string, currency: string): (amount: string) => string {
  const format = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  // As text, so that no digit is lost.
  return (amount) => format.format(amount as `${number}`)
}

/** What a line on an account in another currency does: money is bought, moved in from another account, or goes out. */
export type What = 'bought' | 'moved' | 'out'

/** How many decimals a rate has at most, as the database keeps it. */
const RATE_DECIMALS = 16

/** Whether a rate could be meant with a mark for thousands: 14.000 is fourteen thousand to one and fourteen to another. */
export function isUnclearRate(typed: string): boolean {
  const [, whole] = /^(\d{1,3})[.,]\d{3}$/.exec(typed.trim()) ?? []
  return whole !== undefined && /[1-9]/.test(whole)
}

/** A stored rate for a field: it comes without zeros at its end, so one that would not be read again gets one. */
export const rateField = (rate: string) => (isUnclearRate(rate) ? `${rate}0` : rate)

/**
 * What a user typed as a rate, as the database writes it: with a dot and without needless zeros. Null when it is none,
 * or when it could be meant with a mark for thousands.
 */
export function parseRate(typed: string): string | null {
  if (isUnclearRate(typed)) return null
  const [, whole, decimals = ''] = /^(\d{1,10})(?:[.,](\d{1,16}))?$/.exec(typed.trim()) ?? []
  if (whole === undefined) return null
  const kept = decimals.replace(/0+$/, '')
  const rate = `${BigInt(whole)}${kept && `.${kept}`}`
  return rate === '0' ? null : rate
}

/**
 * What an amount of a foreign currency is worth at a rate, rounded half up to hundredths; null when that is zero or more
 * than an amount can be.
 */
export function valueAt(amount: string, rate: string): string | null {
  const [whole, decimals = ''] = rate.split('.')
  const unit = BigInt(10) ** BigInt(RATE_DECIMALS)
  const exact = toHundredths(amount) * BigInt(whole + decimals.padEnd(RATE_DECIMALS, '0'))
  const hundredths = (BigInt(2) * exact + unit) / (BigInt(2) * unit)
  return hundredths > ZERO && hundredths <= LARGEST ? fromHundredths(hundredths) : null
}
