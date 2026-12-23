import { currentUser } from '@/modules/access/check'
import { getRequestConfig } from 'next-intl/server'
import { cookies } from 'next/headers'
import { defaultLocale, isLocale, localeCookie } from './locales'
import { loadMessages } from './messages'

export default getRequestConfig(async () => {
  const chosen = (await cookies()).get(localeCookie)?.value
  // The language stored with the user goes first. The error page needs a language too, so a failed read is no failure here.
  const user = await currentUser().catch(() => null)
  const locale = user?.locale ?? (isLocale(chosen) ? chosen : defaultLocale)

  return { locale, messages: await loadMessages(locale) }
})
