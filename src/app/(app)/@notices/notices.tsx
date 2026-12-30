import { NoticeBar } from '@/components/ui/notice-bar'
import { lacksSuccessor } from '@/modules/access/people-data'
import { openRequests } from '@/modules/access/requests'
import { runningOut } from '@/modules/documents/documents'
import { getTranslations } from 'next-intl/server'

/** The bars above every page. A part that has something to tell adds its own here. */
export async function Notices() {
  const t = await getTranslations('people')
  const requests = await openRequests()
  const count = requests.filter(({ role }) => role === 'asked').length
  const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
  const isReminded = await lacksSuccessor()
  const documents = await getTranslations('documents')
  const ending = await runningOut()
  if (!isToGo && count === 0 && !isReminded && ending === 0) return null

  return (
    <div className="mb-8 space-y-2">
      {isToGo && (
        <NoticeBar href="/households/requests" red>
          {t('requests.offNotice')}
        </NoticeBar>
      )}
      {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
      {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
      {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
    </div>
  )
}
