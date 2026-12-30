import { Text } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'

/** One box, its texts ready to show. `before` is last year's figure, `change` how far this one is from it. */
export type Stat = { label: string; value: string; before?: string; change?: string; tone?: 'better' | 'worse' }

const colours = {
  better: 'text-emerald-700 dark:text-emerald-500',
  worse: 'text-rose-700 dark:text-rose-500',
}

/** The key figures above a report or a list, each beside last year's: as many next to each other as fit, none narrower than its figure. */
export function StatBoxes({ stats }: { stats: Stat[] }) {
  const t = useTranslations('books')

  return (
    <dl className="flex flex-wrap gap-4">
      {stats.map(({ label, value, before, change, tone }) => (
        <div
          key={label}
          className="max-w-full flex-[1_1_15rem] rounded-lg border border-zinc-950/10 p-4 dark:border-white/10"
        >
          <dt>
            <Text>{label}</Text>
          </dt>
          <dd className="mt-1 text-xl/8 font-semibold wrap-break-word text-zinc-950 tabular-nums dark:text-white">
            {value}
          </dd>
          {before !== undefined && (
            <dd className="mt-1">
              <Text className="tabular-nums">
                {t('stat.before', { amount: before })}
                {change !== undefined && (
                  <>
                    {' '}
                    <span className="whitespace-nowrap">
                      {'· '}
                      <span className={tone && colours[tone]}>
                        {change}
                        {tone && <span className="sr-only"> {t(`stat.${tone}`)}</span>}
                      </span>
                    </span>
                  </>
                )}
              </Text>
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
