'use client'

import { useTranslations } from 'next-intl'
import type { Answer } from '../actions'
import { AskFirstForm } from './ask-first-form'

type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answer> }

/** Removes the key after asking once more. */
export function RemoveKeyForm({ action }: Props) {
  const t = useTranslations('assistant')
  return <AskFirstForm action={action} button={t('key.remove')} question={t('key.removeConfirm')} />
}
