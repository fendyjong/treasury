'use client'

import { EmptyState } from '@/components/ui/empty-state'
import { useTranslations } from 'next-intl'

/** For every page, with the sidebar and without it. */
export default function ErrorPage() {
  const t = useTranslations('access')

  return (
    <main className="p-6">
      <EmptyState>{t('error.generic')}</EmptyState>
    </main>
  )
}
