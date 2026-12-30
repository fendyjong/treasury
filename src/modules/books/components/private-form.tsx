'use client'

import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Description, Label } from '@/components/catalyst/fieldset'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; account: string; isPrivate: boolean }

/** For the owner of a cash account alone. */
export function PrivateForm({ action, taxpayer, account, isPrivate }: Props) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={t('accounts.private')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account} />
      <CheckboxField>
        <Checkbox name="private" defaultChecked={isPrivate} />
        <Label>{t('accounts.private')}</Label>
        <Description>{t('accounts.privateHint')}</Description>
      </CheckboxField>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}
