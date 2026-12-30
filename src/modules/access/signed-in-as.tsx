import { Button } from '@/components/catalyst/button'
import { Text, TextLink } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'
import { signOut } from './sign-in'

/** The foot of the sidebar: who is signed in, with the way to their account, and the button to sign out. */
export function SignedInAs({ name }: { name: string }) {
  const t = useTranslations('access')

  return (
    <form action={signOut} className="mb-2 flex items-center justify-between gap-2 px-2">
      <Text className="truncate">
        <TextLink href="/account">{name}</TextLink>
      </Text>
      <Button type="submit" plain>
        {t('signOut')}
      </Button>
    </form>
  )
}
