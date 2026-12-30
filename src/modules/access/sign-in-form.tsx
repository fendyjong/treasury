'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { signIn } from './sign-in'

export function SignInForm() {
  const t = useTranslations('access.signIn')
  const [answer, submit, pending] = useActionState(signIn, null)

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{t('username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <Field>
        <Label>{t('password')}</Label>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </Field>
      <FormError text={answer ? t(answer.error) : undefined} />
      <PendingButton className="w-full" pending={pending}>
        {t('submit')}
      </PendingButton>
    </form>
  )
}
