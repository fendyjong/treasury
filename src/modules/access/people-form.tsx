'use client'

import { Text, TextLink } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

export type PeopleAnswer = { ok: true; done?: boolean; code?: string } | { ok: false; error: string }
export type PeopleAction = (previous: unknown, form: FormData) => Promise<PeopleAnswer>
type State = { answer: PeopleAnswer; typed: Record<string, string> } | null

/**
 * The state of a form of the pages about people. `typed` keeps what was filled in when the form is refused, because React
 * empties a form after every answer. `after` runs as soon as the action has succeeded and not in an effect: the page is
 * made anew at the same moment and may no longer hold the form.
 */
export function usePeopleForm(action: PeopleAction, after?: (answer: PeopleAnswer & { ok: true }) => void) {
  const [state, submit, pending] = useActionState(async (_: State, form: FormData): Promise<State> => {
    const answer = await action(null, form)
    if (!answer.ok)
      return { answer, typed: Object.fromEntries([...form].map(([name, value]) => [name, String(value)])) }
    after?.(answer)
    return { answer, typed: {} }
  }, null)
  return { answer: state?.answer ?? null, typed: state?.typed ?? {}, submit, pending }
}

/** Why the form was refused, or for a proposal whether it has taken effect. */
export function PeopleAnswerText({ answer }: { answer: PeopleAnswer | null }) {
  const t = useTranslations('people')
  const access = useTranslations('access')

  const refusal = answer && !answer.ok ? answer.error : undefined
  const isShared = refusal === 'denied' || refusal === 'taxpayers.nameLength'
  return (
    <>
      <FormError text={refusal && (isShared ? access(refusal) : t(refusal))} />
      <div role="status" className="empty:hidden">
        {answer?.ok && answer.done !== undefined && (
          <Text>
            {answer.done ? t('requests.done') : t('requests.sent')}{' '}
            <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
        )}
      </div>
    </>
  )
}
