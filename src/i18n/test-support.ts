// Only for tests. Outside a server component next-intl exports stand-ins that throw, so a test file stands this in:
//   vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// It must import nothing that imports next-intl/server.
import { createTranslator } from 'next-intl'
import { loadMessages } from './messages'

export const getLocale = async () => 'en'
export const getTranslations = async (namespace?: string) =>
  createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace })
