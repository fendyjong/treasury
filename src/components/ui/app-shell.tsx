'use client'

import {
  Sidebar,
  SidebarBody,
  SidebarFooter,
  SidebarHeader,
  SidebarItem,
  SidebarLabel,
  SidebarSection,
} from '@/components/catalyst/sidebar'
import { SidebarLayout } from '@/components/catalyst/sidebar-layout'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { isCurrentEntry } from './current-entry'
import { LanguageSwitcher } from './language-switcher'

export type Entry = { href: string; label: string }

type AppShellProps = { entries: Entry[]; account: React.ReactNode; children: React.ReactNode }

/** `account` stands at the foot of the sidebar, above the language switcher. */
export function AppShell({ entries, account, children }: AppShellProps) {
  const t = useTranslations('common')
  const pathname = usePathname()

  return (
    <SidebarLayout
      navbar={<span className="font-semibold">{t('appName')}</span>}
      sidebar={
        <Sidebar>
          <SidebarHeader>
            <span className="px-2 py-1 font-semibold">{t('appName')}</span>
          </SidebarHeader>
          <SidebarBody>
            <SidebarSection>
              {entries.map(({ href, label }) => {
                const current = isCurrentEntry(href, pathname)
                return (
                  <SidebarItem key={href} href={href} current={current} aria-current={current ? 'page' : undefined}>
                    <SidebarLabel>{label}</SidebarLabel>
                  </SidebarItem>
                )
              })}
            </SidebarSection>
          </SidebarBody>
          <SidebarFooter>
            {account}
            <LanguageSwitcher />
          </SidebarFooter>
        </Sidebar>
      }
    >
      {children}
    </SidebarLayout>
  )
}
