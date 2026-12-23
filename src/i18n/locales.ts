export const locales = ['id', 'en', 'zh'] as const
export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'id'
export const localeCookie = 'locale'
/** Kept for a year. */
export const localeCookieOptions = { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' } as const

/** Each language named in itself: the same on every screen, so not screen text. */
export const localeNames: Record<Locale, string> = { id: 'Bahasa Indonesia', en: 'English', zh: '简体中文' }

/** The value of `<html lang>`. */
export const htmlLang: Record<Locale, string> = { id: 'id', en: 'en', zh: 'zh-Hans' }

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value)
}

declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale
  }
}
