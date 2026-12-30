'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import type { Answer } from '../actions'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  button: string
  /** What the button is called where several stand on one page. */
  label?: string
  question: string
  children?: React.ReactNode
}

/** A button that sends its form only after asking once more. What stands inside it goes into that form. */
export function AskFirstForm({ action, button, label, question, children }: Props) {
  const [asking, setAsking] = useState(false)
  const removed = useRef(false)

  // The answer takes this away with its dialog, which then has no button to give the focus back to.
  useEffect(
    () => () => {
      // A control that is still there keeps the focus.
      if (!removed.current || document.activeElement !== document.body) return
      // After the dialog's own hand-back, to whatever had the focus before.
      setTimeout(() => {
        const heading = document.querySelector<HTMLElement>('main h1')
        heading?.setAttribute('tabindex', '-1')
        heading?.focus()
      })
    },
    []
  )

  const remove: Props['action'] = async (previous, form) => {
    const answer = await action(previous, form)
    removed.current = answer.ok
    return answer
  }

  return (
    <>
      <Button type="button" outline onClick={() => setAsking(true)} aria-label={label}>
        {button}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question action={remove} button={button} question={question} cancel={() => setAsking(false)}>
          {children}
        </Question>
      </Alert>
    </>
  )
}

/** Goes with the dialog, so that a refusal is not shown again at the next asking. */
function Question({ action, button, question, cancel, children }: Props & { cancel: () => void }) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form}>
      {children}
      <AlertTitle>{question}</AlertTitle>
      <FormError text={refusal} />
      <AlertActions>
        <Button type="button" plain onClick={cancel}>
          {t('cancel')}
        </Button>
        <PendingButton color="red" pending={pending}>
          {button}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
