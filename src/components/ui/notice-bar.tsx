import { Link } from '@/components/catalyst/link'
import clsx from 'clsx'

/** One bar above the page: a text that leads somewhere. Red for what cannot wait. */
export function NoticeBar({ href, red, children }: { href: string; red?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={clsx(
        'block rounded-lg px-4 py-3 text-sm/6 underline underline-offset-2',
        red
          ? 'bg-red-500/15 text-red-700 dark:bg-red-500/10 dark:text-red-400'
          : 'bg-amber-400/20 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400'
      )}
    >
      {children}
    </Link>
  )
}
