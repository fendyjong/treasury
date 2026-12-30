'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Code, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { finishSetup, startSetup, type SetupStart } from './sign-in'

export function SetupForm() {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState(startSetup, null)
  if (answer?.ok) return <SetupLastStep start={answer} />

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

function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> }) {
  const t = useTranslations('access.setup')
  const [answer, submit, pending] = useActionState(finishSetup, null)

  return (
    <form action={submit} className="space-y-6">
      <input type="hidden" name="username" value={start.username} autoComplete="username" />
      <input type="hidden" name="setupCode" value={start.setupCode} />
      <input type="hidden" name="key" value={start.key} />
      <Field>
        <Label>{t('newPassword')}</Label>
        <Input name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field>
        <Label>{t('repeatPassword')}</Label>
        <Input name="repeatPassword" type="password" autoComplete="new-password" required />
      </Field>
      <div className="space-y-4">
        <Text>{t('scan')}</Text>
        {/* The text beside it says the same as the image. */}
        <img src={start.qr} alt="" className="rounded-lg" />
        <Text>
          {t('key')}: <Code className="break-all">{start.key}</Code>
        </Text>
      </div>
      <Field>
        <Label>{t('confirmCode')}</Label>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </Field>
      <FormError text={answer ? t(answer.error) : undefined} />
      <PendingButton className="w-full" pending={pending}>
        {t('finish')}
      </PendingButton>
    </form>
  )
}
