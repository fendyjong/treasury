import { Text } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'
import { actionTextKey } from './action-text'
import type { GrantRow } from './grants'

/** What a grant opens, what it allows there, and until when. */
export function GrantLines({ grant: { record, actions, endsOn } }: { grant: GrantRow }) {
  const t = useTranslations()

  return (
    <>
      <Text>{record ? record.label : t('access.grants.scopeAll')}</Text>
      <Text>
        {actions.map((name) => t(actionTextKey(name))).join(', ')}
        {endsOn && ` · ${t('access.grants.until', { date: endsOn })}`}
      </Text>
    </>
  )
}
