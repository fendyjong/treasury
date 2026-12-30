'use client'

import { Button } from '@/components/catalyst/button'
import { Text } from '@/components/catalyst/text'
import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'

/** `about` is the request's sentence, which tells one form from another. */
type Props = { id: string; about: string }

export function AnswerForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(answerRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <div className="flex gap-2">
        <Button type="submit" name="answer" value="approve" disabled={pending}>
          {t('approve')}
        </Button>
        <Button type="submit" name="answer" value="refuse" outline disabled={pending}>
          {t('refuse')}
        </Button>
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function ObjectForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(objectToRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <Button type="submit" disabled={pending}>
        {t('object')}
      </Button>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function WithdrawForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(withdrawRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <Button type="submit" outline disabled={pending}>
        {t('withdraw')}
      </Button>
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
      <Button type="submit" outline disabled={pending}>
        {t('makeCode')}
      </Button>
      <div role="status" className="empty:hidden">
        {answer?.ok && answer.code && <Text>{t('codeOnce', { name, code: answer.code })}</Text>}
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
