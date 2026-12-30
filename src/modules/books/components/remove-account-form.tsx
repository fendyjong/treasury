'use client'

import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; account: string; archived: boolean }

/** Removes an account, or takes it out of the archive: `action` is the one that fits `archived`. */
export function RemoveAccountForm({ action, taxpayer, account, archived }: Props) {
  const t = useTranslations('books.accounts')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account} />
      <PendingButton outline pending={pending}>
        {t(archived ? 'unarchive' : 'remove')}
      </PendingButton>
      <FormError text={refusal} />
    </form>
  )
}
