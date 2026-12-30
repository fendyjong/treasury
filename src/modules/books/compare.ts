import type { Stat } from '@/components/ui/stat-boxes'
import { toHundredths } from './money'
import { isDay, yearBefore, type Period } from './today'

/** A figure of a box, as text with a dot. `good` says which way is for the better; without it neither is. */
export type Figure = { label: string; now: string; before?: string; good?: 'up' | 'down' }

const ZERO = BigInt(0)
/** The smallest change that `percentFormat` does not write as zero. */
const SHOWN = 0.0005

/** The same days one year earlier, or null when the period has no first or no last day to move. */
export function periodBefore({ from, to }: Period): { from: string; to: string } | null {
  if (!from || !to) return null
  const moved = { from: yearBefore(from), to: yearBefore(to) }
  return isDay(moved.from) && isDay(moved.to) ? moved : null
}

/** The change against the size of the figure before, 0.25 for a quarter more; null when that was zero. */
export function ratioOf(now: string, before: string): number | null {
  const base = toHundredths(before)
  if (base === ZERO) return null
  // Divided as whole numbers, so that no hundredth of a large amount is lost.
  return Number(((toHundredths(now) - base) * BigInt(1000000)) / (base < ZERO ? -base : base)) / 1000000
}

/** A figure as a box shows it. */
export function statOf(
  { label, now, before, good }: Figure,
  show: (amount: string) => string,
  percent: (ratio: number) => string
): Stat {
  const value = show(now)
  if (before === undefined) return { label, value }
  const ratio = ratioOf(now, before)
  if (ratio === null) return { label, value, before: show(before) }
  const isNeither = !good || Math.abs(ratio) < SHOWN
  const tone = isNeither ? undefined : ratio > 0 === (good === 'up') ? 'better' : 'worse'
  return { label, value, before: show(before), change: percent(ratio), tone }
}

/** Shows a ratio as a percent with its sign, in one language. */
export function percentFormat(locale: string): (ratio: number) => string {
  const format = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  })
  return (ratio) => format.format(ratio)
}

/** Shows a whole number in one language. */
export function countFormat(locale: string): (count: string) => string {
  const format = new Intl.NumberFormat(locale)
  return (count) => format.format(Number(count))
}
