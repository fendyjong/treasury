import { NoticeBar } from '@/components/ui/notice-bar'
import { byServer, givenAccounts, lacksSuccessor, newAdmins, resetsToAnswer } from '@/modules/access/people-data'
import { openRequests } from '@/modules/access/requests'
import { runningOut } from '@/modules/documents/documents'
import { getTranslations } from 'next-intl/server'

/** The bars above every page. A part that has something to tell adds its own here. */
export async function Notices() {
  const t = await getTranslations('people')
  const account = await getTranslations('account')
  const requests = await openRequests()
  // The resets that wait for an answer count by person, as the page shows them.
  const others = requests.filter(({ role, kind }) => role === 'asked' && kind !== 'sign_in_reset')
  const count = others.length + (await resetsToAnswer()).length
  const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
  const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
  const isToLoseRole = requests.some(({ role, kind }) => role === 'subject' && kind === 'role_take')
  const served = await byServer()
  const admins = await newAdmins()
  const given = await givenAccounts()
  const isReminded = await lacksSuccessor()
  const documents = await getTranslations('documents')
  const ending = await runningOut()
  const isAnyRed = isReset || isToGo || isToLoseRole || served.length > 0
  if (!isAnyRed && count === 0 && admins.length === 0 && given.length === 0 && !isReminded && ending === 0) return null

  return (
    <div className="mb-8 space-y-2">
      {isReset && (
        <NoticeBar href="/households/requests" red>
          {account('reset.notice')}
        </NoticeBar>
      )}
      {isToGo && (
        <NoticeBar href="/households/requests" red>
          {t('requests.offNotice')}
        </NoticeBar>
      )}
      {isToLoseRole && (
        <NoticeBar href="/households/requests" red>
          {t('requests.roleNotice')}
        </NoticeBar>
      )}
      {served.map(({ kind, name, by, at: date, own }, index) => (
        <NoticeBar key={index} href="/households/people" red>
          {kind === 'user_off'
            ? t('users.offBy', { name, by, date })
            : own
              ? t('role.takenBy', { by, date })
              : t('role.takenByOf', { name, by, date })}
        </NoticeBar>
      ))}
      {admins.map(({ name, own }, index) => (
        <NoticeBar key={index} href="/households/people">
          {own ? t('role.nowAdmin') : t('role.nowAdminOf', { name })}
        </NoticeBar>
      ))}
      {given.map(({ by, owner, name, at: date }, index) => (
        <NoticeBar key={index} href="/books">
          {t('users.accountGiven', { by, owner, name, date })}
        </NoticeBar>
      ))}
      {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
      {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
      {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
    </div>
  )
}
