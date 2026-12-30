'use client'

import { useTranslations } from 'next-intl'
import { startTransition, useActionState, type FormEvent } from 'react'
import type { Answer } from '../ledger'

export type FormAction = (previous: Answer | null, form: FormData) => Promise<Answer>

/**
 * A form's action with its refusal in words. The form is sent from `onSubmit`, because React empties a form after each
 * action it runs itself, a refused one too, and what was typed has to stay.
 */
export function useFormAction(action: FormAction) {
  const t = useTranslations()
  const [answer, submit, pending] = useActionState(action, null)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refusal =
    answer && !answer.ok ? t(answer.error === 'denied' ? 'access.denied' : `books.${answer.error}`) : undefined
  return { form: { action: submit, onSubmit }, pending, refusal }
}
