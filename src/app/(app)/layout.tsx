import { AppShell } from '@/components/ui/app-shell'
import { BackupNotice } from '@/components/ui/backup-notice'
import { getTranslations } from 'next-intl/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations('common')

  return (
    <AppShell
      entries={[
        { href: '/', label: t('nav.home') },
        { href: '/households', label: t('nav.households') },
        { href: '/books', label: t('nav.books') },
        { href: '/assets', label: t('nav.assets') },
        { href: '/tax', label: t('nav.tax') },
        { href: '/assistant', label: t('nav.assistant') },
      ]}
    >
      <BackupNotice />
      {children}
    </AppShell>
  )
}
