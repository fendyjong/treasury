/** What the books take from the country of the household. A country in `countries.ts` needs its line here. */
const ofCountry: Record<string, { zone: string; currency: string }> = {
  ID: { zone: 'Asia/Jakarta', currency: 'IDR' },
  AU: { zone: 'Australia/Sydney', currency: 'AUD' },
}

/** The time zone and the suggested currency of a country. */
export function settingsOf(country: string) {
  const settings = ofCountry[country]
  if (!settings) throw new Error(`today.ts has no time zone and currency for the country ${country}`)
  return settings
}

/** The date in a time zone, YYYY-MM-DD. */
export function today(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
    .map(({ type, value }) => [type, value])
  const { year, month, day } = Object.fromEntries(parts)
  return `${year}-${month}-${day}`
}

/** Whether the text is a day that exists, YYYY-MM-DD. */
export function isDay(text: unknown): text is string {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text) || text.startsWith('0000')) return false
  const day = new Date(`${text}T00:00:00Z`)
  // JavaScript moves a day like 2026-02-30 into the next month.
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}

export type Period = { from?: string; to?: string }

/** `from` and `to` of an address. A wrong one takes its default; when they are in the wrong order, both do. */
export function periodOf<T extends Period = Period>(address: { from?: unknown; to?: unknown }, defaults = {} as T): T {
  const from = isDay(address.from) ? address.from : defaults.from
  const to = isDay(address.to) ? address.to : defaults.to
  return from && to && from > to ? defaults : { ...defaults, from, to }
}

/** 1 January to 31 December of the year of a day. */
export function yearOf(day: string) {
  const year = day.slice(0, 4)
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

/** The same day one year earlier; 28 February for 29 February. In the year 1 the answer is no day (`isDay`). */
export function yearBefore(day: string): string {
  const year = String(Number(day.slice(0, 4)) - 1).padStart(4, '0')
  return `${year}${day.slice(4).replace('-02-29', '-02-28')}`
}
