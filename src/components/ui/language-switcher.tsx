'use client'

import { Select } from '@/components/catalyst/select'
import { setLocale } from '@/i18n/actions'
import { htmlLang, localeNames, locales, type Locale } from '@/i18n/locales'
import { useLocale, useTranslations } from 'next-intl'
import { startTransition, useOptimistic } from 'react'

export function LanguageSwitcher() {
  const t = useTranslations('common')
  const [shown, show] = useOptimistic(useLocale())

  function choose(locale: Locale) {
    startTransition(async () => {
      show(locale)
      await setLocale(locale)
    })
  }

  return (
    <Select aria-label={t('language')} value={shown} onChange={(event) => choose(event.target.value as Locale)}>
      {locales.map((locale) => (
        <option key={locale} value={locale} lang={htmlLang[locale]}>
          {localeNames[locale]}
        </option>
      ))}
    </Select>
  )
}
