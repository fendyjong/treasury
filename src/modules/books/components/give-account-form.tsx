'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = {
  action: FormAction
  taxpayer: string
  account: { id: string; code: string; name: string }
  users: { id: string; name: string }[]
}

/** For an admin alone: gives the account of a switched-off owner to one of the users. */
export function GiveAccountForm({ action, taxpayer, account, users }: Props) {
  const t = useTranslations('books.accounts.give')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={`${account.code} ${account.name}`} className="max-w-md space-y-4">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account.id} />
      <Field>
        <Label>{t('to')}</Label>
        <Select name="to" required defaultValue="">
          <option value="" />
          {users.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('submit')}</PendingButton>
    </form>
  )
}
