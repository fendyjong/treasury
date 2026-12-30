'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Textarea } from '@/components/catalyst/textarea'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import type { Asked } from '../actions'

type Props = {
  action: (previous: Asked | null, form: FormData) => Promise<Asked>
  /** The conversation that the question goes on with; a new one without it. */
  conversation?: string
}

/** Give it a new `key` after each stored answer: the question stays in the field otherwise. */
export function ChatForm({ action, conversation }: Props) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form} aria-label={t('ask.label')} className="max-w-2xl space-y-6">
      {conversation !== undefined && <input type="hidden" name="conversation" value={conversation} />}
      <Field>
        <Label>{t('ask.label')}</Label>
        <Textarea name="question" rows={3} />
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(pending ? 'ask.working' : 'ask.send')}</PendingButton>
    </form>
  )
}
