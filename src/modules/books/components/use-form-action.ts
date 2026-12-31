'use client'

import { useFormAction as useForm } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import type { Answer } from '../ledger'

export type FormAction = (previous: Answer | null, form: FormData) => Promise<Answer>

/** The action of a form of the books, with its refusal in the words of the books. */
export function useFormAction(action: FormAction) {
  const t = useTranslations('books')
  return useForm(action, ({ error, values }) => t(error, values))
}
