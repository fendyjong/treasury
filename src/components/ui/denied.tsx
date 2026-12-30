import { useTranslations } from 'next-intl'
import { EmptyState } from './empty-state'

/** What a page shows in place of something the user may not see. */
export function Denied() {
  const t = useTranslations('access')

  return <EmptyState>{t('denied')}</EmptyState>
}
