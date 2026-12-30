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
