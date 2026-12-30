'use client'

import { useTranslations } from 'next-intl'
import { startTransition, useActionState, type FormEvent } from 'react'

type Refusal = { ok: false; error: string }

/**
 * A form's action with its refusal in words, which `textOf` gives for every refusal but `denied`. The form is sent from
 * `onSubmit`, because React empties a form after each action it runs itself, a refused one too, and what was typed has to
 * stay.
 */
export function useFormAction<T extends { ok: true } | Refusal>(
  action: (previous: T | null, form: FormData) => Promise<T>,
  textOf: (refusal: Extract<T, Refusal>) => string
) {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState<T | null, FormData>(action, null)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refused = answer && !answer.ok ? (answer as Extract<T, Refusal>) : undefined
  const refusal = refused && (refused.error === 'denied' ? t('denied') : textOf(refused))
  return { form: { action: submit, onSubmit }, pending, refusal }
}
