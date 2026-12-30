'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import type { Answer } from '../actions'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  button: 'key.save' | 'key.replace'
}

/** Give it a new `key` after each key that was stored: what was typed stays in the field otherwise. */
export function KeyForm({ action, button }: Props) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form} aria-label={t('key.label')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('key.label')}</Label>
        <Input type="password" name="key" autoComplete="off" />
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(button)}</PendingButton>
    </form>
  )
}
