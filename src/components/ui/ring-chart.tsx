import clsx from 'clsx'

// Each shade by a name of its own, so that a gradient and the dark theme can use it.
const shades = clsx(
  '[--ring-1:var(--color-zinc-900)] [--ring-2:var(--color-zinc-600)] [--ring-3:var(--color-zinc-400)] [--ring-4:var(--color-zinc-300)]',
  'dark:[--ring-1:var(--color-zinc-100)] dark:[--ring-2:var(--color-zinc-400)] dark:[--ring-3:var(--color-zinc-500)] dark:[--ring-4:var(--color-zinc-700)]'
)
const percent = (ratio: number) => `${Math.round(ratio * 10000) / 100}%`

/**
 * A ring of up to four parts, given as ratios that sum to 1, with their total, ready to show, in the middle. The list
 * beside it says the same of the parts, with a `RingKey` each.
 */
export function RingChart({ parts, total }: { parts: number[]; total: string }) {
  const stops = parts.map((part, index) => {
    const start = parts.slice(0, index).reduce((sum, one) => sum + one, 0)
    return `var(--ring-${index + 1}) ${percent(start)} ${percent(start + part)}`
  })

  return (
    <div className="relative grid size-40 shrink-0 place-items-center">
      <div
        aria-hidden="true"
        className={clsx(
          shades,
          'absolute inset-0 rounded-full mask-[radial-gradient(closest-side,transparent_72%,black_73%)] forced-color-adjust-none'
        )}
        style={{ background: `conic-gradient(${stops.join(', ')})` }}
      />
      <p className="max-w-27 text-center text-[0.625rem]/4 wrap-anywhere whitespace-pre-line text-zinc-500 tabular-nums dark:text-zinc-400">
        {total}
      </p>
    </div>
  )
}

/** The shade of a part, by its place from 0, for the list beside the ring. */
export function RingKey({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(shades, 'inline-block size-3 shrink-0 rounded-xs forced-color-adjust-none')}
      style={{ background: `var(--ring-${index + 1})` }}
    />
  )
}
