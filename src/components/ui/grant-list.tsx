import { Strong, Text } from '@/components/catalyst/text'
import type { GrantRow } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import type { ComponentProps } from 'react'
import { GrantLines } from './grant-lines'
import { TakeBackButton } from './take-back-button'

type Props = { grants: GrantRow[] } & Pick<ComponentProps<typeof TakeBackButton>, 'action' | 'hidden'>

/** Who has access, what each grant allows, and a button to take it back for whoever may. */
export function GrantList({ grants, action, hidden }: Props) {
  const t = useTranslations('access.grants')
  if (grants.length === 0) return <Text>{t('none')}</Text>

  return (
    <ul className="max-w-md space-y-6">
      {grants.map((grant) => (
        <li key={grant.id} className="space-y-2">
          <Text>
            <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
          </Text>
          <GrantLines grant={grant} />
          {grant.mayTakeBack && (
            <TakeBackButton
              grantId={grant.id}
              action={action}
              hidden={hidden}
              label={`${t('takeBack')}: ${grant.holder.displayName}`}
            />
          )}
        </li>
      ))}
    </ul>
  )
}
