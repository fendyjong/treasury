import { Text } from '@/components/catalyst/text'
import { actionTextKey } from '@/modules/access/action-text'
import type { GrantRow } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'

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
