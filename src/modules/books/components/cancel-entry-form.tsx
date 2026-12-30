'use client'

import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; entry: string; version: number }

export function CancelEntryForm({ action, taxpayer, entry, version }: Props) {
  const t = useTranslations('books.entry')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="entry" value={entry} />
      <input type="hidden" name="version" value={version} />
      <PendingButton outline pending={pending}>
        {t('cancel')}
      </PendingButton>
      <FormError text={refusal} />
    </form>
  )
}
