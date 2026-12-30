'use client'

import { Text } from '@/components/catalyst/text'
import { PendingButton } from '@/components/ui/pending-button'
import { useToldClosed } from '@/modules/access/closed-notice'
import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
import { isClosed, PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'

/** `about` is the request's sentence, which tells one form from another. */
type Props = { id: string; about: string }

export function AnswerForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const say = useToldClosed()
  const { answer, submit, pending } = usePeopleForm(answerRequest, undefined, (answer) => say(isClosed(answer)))

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <div className="flex gap-2">
        <PendingButton name="answer" value="approve" pending={pending}>
          {t('approve')}
        </PendingButton>
        <PendingButton name="answer" value="refuse" outline pending={pending}>
          {t('refuse')}
        </PendingButton>
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function ObjectForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const say = useToldClosed()
  const { answer, submit, pending } = usePeopleForm(objectToRequest, undefined, (answer) => say(isClosed(answer)))

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <PendingButton pending={pending}>{t('object')}</PendingButton>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function WithdrawForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const say = useToldClosed()
  const { answer, submit, pending } = usePeopleForm(withdrawRequest, undefined, (answer) => say(isClosed(answer)))

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <PendingButton outline pending={pending}>
        {t('withdraw')}
      </PendingButton>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function SetupCodeForm({ id, name }: { id: string; name: string }) {
  const t = useTranslations('people.users')
  const { answer, submit, pending } = usePeopleForm(makeCode)

  return (
    <form action={submit} aria-label={name} className="space-y-2">
      <input type="hidden" name="user" value={id} />
      <PendingButton outline pending={pending}>
        {t('makeCode')}
      </PendingButton>
      <div role="status" className="empty:hidden">
        {answer?.ok && answer.code && <Text>{t('codeOnce', { name, code: answer.code })}</Text>}
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
