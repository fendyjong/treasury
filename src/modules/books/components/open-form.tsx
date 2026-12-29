'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

/** Opens the books, and corrects their currency while there is no entry. */
export function OpenForm({ action, taxpayer, currency }: { action: FormAction; taxpayer: string; currency: string }) {
  const t = useTranslations('books.open')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={t('title')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <Field>
        <Label>{t('currency')}</Label>
        <Input name="currency" defaultValue={currency} maxLength={3} autoCapitalize="characters" required />
      </Field>
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}
