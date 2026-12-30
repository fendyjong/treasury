import { Subheading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { toHundredths } from '@/modules/books/money'
import clsx from 'clsx'

/** A month with its amount this year and last year, as text with a dot; null while the month has not begun. */
export type Bar = { label: string; now: string | null; before: string | null }

// Without them a page in the reader's own colours has no bars.
const shades = {
  now: 'bg-zinc-900 forced-color-adjust-none dark:bg-zinc-200',
  before: 'bg-zinc-300 forced-color-adjust-none dark:bg-zinc-600',
}

/** The part of the height that an amount takes; null for one without a bar. */
function heightOf(amount: string | null, max: string) {
  const [part, whole] = [Number(toHundredths(amount ?? '0')), Number(toHundredths(max))]
  return part > 0 && whole > 0 ? `${(part / whole) * 100}%` : null
}

/**
 * Two bars a month, last year's on the left, and the same figures in a table for screen readers. `now` and `before` are
 * the years as text. Charts with the same `max` share one scale.
 */
export function BarChart({
  title,
  bars,
  now,
  before,
  max,
  month,
  show,
}: {
  title: string
  bars: Bar[]
  now: string
  before: string
  max: string
  month: string
  show: (amount: string) => string
}) {
  const cell = (amount: string | null) => amount !== null && show(amount)
  const bar = (amount: string | null, of: keyof typeof shades) => {
    const height = heightOf(amount, max)
    return (
      <div
        className={clsx('min-h-px flex-1 rounded-t-xs', height ? shades[of] : 'invisible')}
        style={{ height: height ?? 0 }}
      />
    )
  }

  return (
    <>
      <Subheading>{title}</Subheading>
      <div aria-hidden="true" className="mt-4">
        <div className="flex h-40 items-end gap-1 border-b border-zinc-950/10 sm:gap-2 dark:border-white/10">
          {bars.map(({ label, now, before }) => (
            <div key={label} className="flex h-full flex-1 items-end gap-px">
              {bar(before, 'before')}
              {bar(now, 'now')}
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1 sm:gap-2">
          {bars.map(({ label }) => (
            <span key={label} className="min-w-0 flex-1 text-center text-[0.625rem]/4 text-zinc-500 dark:text-zinc-400">
              {label}
            </span>
          ))}
        </div>
        <Text className="mt-3 flex gap-4">
          {(
            [
              ['before', before],
              ['now', now],
            ] as const
          ).map(([of, year]) => (
            <span key={of} className="flex items-center gap-1.5">
              <span className={clsx('size-3 rounded-xs', shades[of])} />
              {year}
            </span>
          ))}
        </Text>
      </div>
      {/* The class stands on a box around the table: a table itself does not shrink to it. */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{month}</th>
              <th scope="col">{now}</th>
              <th scope="col">{before}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map(({ label, now, before }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{cell(now)}</td>
                <td>{cell(before)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
