import { AppShell } from '@/components/ui/app-shell'
import { BackupNotice } from '@/components/ui/backup-notice'
import { requireUser } from '@/modules/access/check'
import { SignedInAs } from '@/modules/access/signed-in-as'
import { getTranslations } from 'next-intl/server'

type Props = { children: React.ReactNode; notices: React.ReactNode }

export default async function AppLayout({ children, notices }: Props) {
  const t = await getTranslations('common')
  // A layout protects nothing: it is not rendered again between pages, so every page calls `requireUser` itself.
  // This one does too because the answer to a redirect carries what the layout rendered.
  const user = await requireUser()

  return (
    <AppShell
      account={<SignedInAs name={user.displayName} />}
      entries={[
        { href: '/', label: t('nav.home') },
        { href: '/households', label: t('nav.households') },
        { href: '/books', label: t('nav.books') },
        { href: '/assets', label: t('nav.assets') },
        { href: '/documents', label: t('nav.documents') },
        { href: '/tax', label: t('nav.tax') },
        { href: '/assistant', label: t('nav.assistant') },
        ...(user?.serverAdmin ? [{ href: '/server', label: t('nav.server') }] : []),
      ]}
    >
      <BackupNotice />
      {notices}
      {children}
    </AppShell>
  )
}
