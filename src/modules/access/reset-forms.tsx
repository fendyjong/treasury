'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { useToldClosed } from './closed-notice'
import { isClosed, PeopleAnswerText, usePeopleForm, type PeopleAction } from './people-form'
import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
import { SetupLastStep, type NewKey } from './setup-form'

export function AskForm() {
  const t = useTranslations('account.reset')
  const texts = useTranslations('account')
  const access = useTranslations('access.signIn')
  const [answer, submit, pending] = useActionState(askReset, null)

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{access('username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <FormError text={answer ? texts(answer.error) : undefined} />
      <PendingButton className="w-full" pending={pending}>
        {t('ask')}
      </PendingButton>
    </form>
  )
}

export function StartAgainForm() {
  const t = useTranslations('account.reset')
  const [, submit, pending] = useActionState(startAgain, undefined)

  return (
    <form action={submit}>
      <PendingButton outline pending={pending}>
        {t('again')}
      </PendingButton>
    </form>
  )
}

export function FinishForm({ username, start }: { username: string; start: NewKey }) {
  const t = useTranslations('account.reset')
  const setup = useTranslations('access.setup')
  const [answer, submit, pending] = useActionState(finishReset, null)
  if (answer?.error === 'ended')
    return (
      <>
        <FormError text={t('ended')} />
        <StartAgainForm />
      </>
    )
  const error = answer ? setup(answer.error) : undefined
  return <SetupLastStep action={submit} pending={pending} hidden={{ username }} start={start} error={error} />
}

const answerReset: PeopleAction = (previous, form) =>
  form.get('answer') === 'refuse' ? refuseReset(previous, form) : approveReset(previous, form)

/** For one of the people asked: the code they were told, or a refusal, which needs none. */
export function ResetAnswerForm({ user, about }: { user: string; about: string }) {
  const t = useTranslations('account.reset')
  const people = useTranslations('people.requests')
  const say = useToldClosed()
  const { answer, typed, submit, pending } = usePeopleForm(answerReset, undefined, (answer) => say(isClosed(answer)))
  const isWrong = answer?.ok === false && answer.error === 'reset.codeWrong'

  return (
    <form action={submit} aria-label={about} className="space-y-4">
      <input type="hidden" name="user" value={user} />
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" defaultValue={typed.code} autoComplete="off" autoCapitalize="characters" required />
      </Field>
      <div className="flex gap-2">
        <PendingButton name="answer" value="approve" pending={pending}>
          {people('approve')}
        </PendingButton>
        <PendingButton name="answer" value="refuse" outline formNoValidate pending={pending}>
          {people('refuse')}
        </PendingButton>
      </div>
      {isWrong ? <FormError text={t('codeWrong')} /> : <PeopleAnswerText answer={answer} />}
    </form>
  )
}

export function StopForm({ about }: { about: string }) {
  const t = useTranslations('account.reset')
  const { answer, submit, pending } = usePeopleForm(stopReset)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <PendingButton pending={pending}>{t('stop')}</PendingButton>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
