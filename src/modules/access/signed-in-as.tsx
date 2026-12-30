import { Button } from '@/components/catalyst/button'
import { SidebarItem, SidebarLabel } from '@/components/catalyst/sidebar'
import { useTranslations } from 'next-intl'
import { signOut } from './sign-in'

/** The foot of the sidebar: who is signed in, with the way to their account, and the button to sign out. */
export function SignedInAs({ name }: { name: string }) {
  const t = useTranslations('access')

  return (
    <form action={signOut} className="mb-2 flex items-center justify-between gap-2 pr-2">
      {/* A SidebarItem closes the menu on a phone. */}
      <SidebarItem href="/account" className="min-w-0">
        <SidebarLabel>{name}</SidebarLabel>
      </SidebarItem>
      <Button type="submit" plain>
        {t('signOut')}
      </Button>
    </form>
  )
}
