'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Code, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState, useState } from 'react'
import { finishSetup, startSetup, type SetupStart } from './sign-in'

export function SetupForm() {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState(startSetup, null)
  if (answer?.ok) return <SetupFinish start={answer} />

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{t('signIn.username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <Field>
        <Label>{t('setup.setupCode')}</Label>
        <Input name="setupCode" autoComplete="off" required />
      </Field>
      <FormError text={answer ? t('setup.invalid') : undefined} />
      <PendingButton className="w-full" pending={pending}>
        {t('setup.continue')}
      </PendingButton>
    </form>
  )
}

function SetupFinish({ start }: { start: Extract<SetupStart, { ok: true }> }) {
  const t = useTranslations('access.setup')
  const [answer, submit, pending] = useActionState(finishSetup, null)
  const { username, setupCode } = start
  const error = answer ? t(answer.error) : undefined
  return (
    <SetupLastStep action={submit} pending={pending} hidden={{ username, setupCode }} start={start} error={error} />
  )
}

type LastStepProps = {
  action: (form: FormData) => void
  pending: boolean
  /** The fields that say whose sign-in it is. The user name is for the password manager too. */
  hidden: { username: string } & Record<string, string>
  start: NewKey
  error?: string
}

/** The new password and authenticator, for the setup and for a reset. */
export function SetupLastStep({ action, pending, hidden, start, error }: LastStepProps) {
  const t = useTranslations('access.setup')

  return (
    <form action={action} className="space-y-6">
      {Object.entries(hidden).map(([name, value]) => (
        <input
          key={name}
          type="hidden"
          name={name}
          value={value}
          autoComplete={name === 'username' ? name : undefined}
        />
      ))}
      <NewPasswordFields />
      <NewKeyFields start={start} />
      <FormError text={error} />
      <PendingButton className="w-full" pending={pending}>
        {t('finish')}
      </PendingButton>
    </form>
  )
}

export function NewPasswordFields() {
  const t = useTranslations('access.setup')
  return (
    <>
      <Field>
        <Label>{t('newPassword')}</Label>
        <Input name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field>
        <Label>{t('repeatPassword')}</Label>
        <Input name="repeatPassword" type="password" autoComplete="new-password" required />
      </Field>
    </>
  )
}

export type NewKey = { key: string; qr: string }

/** The key to take over into the authenticator app, and a code from there. */
export function NewKeyFields({ start, autoComplete = 'one-time-code' }: { start: NewKey; autoComplete?: string }) {
  const t = useTranslations('access.setup')
  // The first one stays: the page makes another when it is rendered again, as after a change of the language.
  const [{ key, qr }] = useState(start)
  return (
    <>
      <input type="hidden" name="key" value={key} />
      <div className="space-y-4">
        <Text>{t('scan')}</Text>
        {/* The text beside it says the same as the image. */}
        <img src={qr} alt="" className="rounded-lg" />
        <Text>
          {t('key')}: <Code className="break-all">{key}</Code>
        </Text>
      </div>
      <Field>
        <Label>{t('confirmCode')}</Label>
        <Input name="code" inputMode="numeric" autoComplete={autoComplete} required />
      </Field>
    </>
  )
}
