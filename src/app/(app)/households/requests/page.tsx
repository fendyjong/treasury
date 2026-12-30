import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { newUsers } from '@/modules/access/request-kinds'
import { openRequests, type OpenRequest } from '@/modules/access/requests'
import { getTranslations } from 'next-intl/server'
import { AnswerForm, ObjectForm, SetupCodeForm, WithdrawForm } from './request-forms'

export default async function RequestsPage() {
  await requireUser()
  const requests = await openRequests()
  const added = await newUsers()
  const t = await getTranslations('people')

  const sentence = ({ kind, role, proposer, person, username, household }: OpenRequest) => {
    const key = kind === 'household_join' && role === 'proposer' ? 'household_join_own' : kind
    const shown = household === null ? 'no' : 'yes'
    return t(`kinds.${key}`, {
      proposer: proposer ?? '',
      person: person ?? '',
      username: username ?? '',
      household: household ?? '',
      shown,
    })
  }

  const howItStands = ({ approvals, anybodyAsked }: OpenRequest, until: string) => {
    if (approvals) return `${t('requests.count', approvals)} · ${t('requests.until', { date: until })}`
    return t(anybodyAsked ? 'requests.unanswered' : 'requests.nobodyAsked', { date: until })
  }

  const list = (role: OpenRequest['role'], button: (request: OpenRequest, about: string) => React.ReactNode) => {
    const own = requests.filter((request) => request.role === role)
    if (own.length === 0) return <Text className="mt-2">{t('requests.none')}</Text>
    return (
      <ul className="mt-4 max-w-xl space-y-6">
        {own.map((request) => (
          <li key={request.id} className="space-y-2">
            <Text>
              <Strong>{sentence(request)}</Strong>
            </Text>
            {request.until && <Text>{howItStands(request, request.until)}</Text>}
            {request.objected && role !== 'proposer' && (
              <Text>{t('requests.objected', { name: request.person ?? '' })}</Text>
            )}
            {button(request, sentence(request))}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      <PageHeader title={t('requests.title')} />
      <div className="mt-8 space-y-10">
        <section aria-label={t('requests.waiting')}>
          <Subheading>{t('requests.waiting')}</Subheading>
          {list('asked', ({ id }, about) => (
            <AnswerForm id={id} about={about} />
          ))}
        </section>

        <section aria-label={t('requests.aboutYou')}>
          <Subheading>{t('requests.aboutYou')}</Subheading>
          {list(
            'subject',
            ({ id, kind, objected, anybodyAsked }, about) =>
              kind === 'user_off' &&
              !objected && (
                <>
                  <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
                  <ObjectForm id={id} about={about} />
                </>
              )
          )}
        </section>

        <section aria-label={t('requests.yours')}>
          <Subheading>{t('requests.yours')}</Subheading>
          {list('proposer', ({ id }, about) => (
            <WithdrawForm id={id} about={about} />
          ))}
          {added.length > 0 && (
            <ul className="mt-6 max-w-xl space-y-6">
              {added.map(({ id, name, username }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    <Strong>{name}</Strong> ({username})
                  </Text>
                  <SetupCodeForm id={id} name={name} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
