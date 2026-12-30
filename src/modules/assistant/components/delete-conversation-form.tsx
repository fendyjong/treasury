'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import type { Answer } from '../actions'
import { AskFirstForm } from './ask-first-form'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  conversation: string
  /** The conversation's name in the list of all of them; none on its own page, which its deletion leaves. */
  listed?: string
}

/** Deletes a conversation after asking once more. */
export function DeleteConversationForm({ action, conversation, listed }: Props) {
  const t = useTranslations('assistant.conversations')
  const router = useRouter()
  const label = listed === undefined ? undefined : `${t('delete')}: ${listed}`

  // Not a redirect of the action: that takes this away before there is a heading to give the focus to.
  const remove: Props['action'] = async (previous, form) => {
    const answer = await action(previous, form)
    if (answer.ok && listed === undefined) router.push('/assistant')
    return answer
  }

  return (
    <AskFirstForm action={remove} button={t('delete')} label={label} question={t('deleteConfirm')}>
      <input type="hidden" name="conversation" value={conversation} />
      {listed !== undefined && <input type="hidden" name="from" value="list" />}
    </AskFirstForm>
  )
}
