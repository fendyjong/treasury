'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { PendingButton } from '@/components/ui/pending-button'
import { useEffect, useRef, useState } from 'react'
import { usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'

type Props = {
  action: PeopleAction
  /** What the form sends. */
  fields: Record<string, string>
  button: string
  /** Whom it is about, which tells one button from another. */
  name: string
  question: string
  confirm: string
  cancel: string
  told: (answer: PeopleAnswer) => void
  /** Where the answer shows, when it may take the button away. */
  place?: React.RefObject<HTMLElement | null>
}

/** A button that sends its form only after asking once more, and leaves the answer to the row. */
export function AskFirst({ button, name, told, place, ...asked }: Props) {
  const [asking, setAsking] = useState(false)
  const done = useRef(false)

  // The answer may take this button away, and the dialog then has nothing to give the focus back to.
  useEffect(
    () => () => {
      if (!done.current || document.activeElement !== document.body) return
      // After the dialog's own hand-back.
      setTimeout(() => {
        const heading = document.querySelector<HTMLElement>('main h1')
        heading?.setAttribute('tabindex', '-1')
        ;(place?.current ?? heading)?.focus()
      })
    },
    [place]
  )

  return (
    <>
      <Button type="button" outline onClick={() => setAsking(true)} aria-label={`${button}: ${name}`}>
        {button}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question
          {...asked}
          close={() => setAsking(false)}
          told={(answer) => {
            done.current = answer.ok
            told(answer)
            setAsking(false)
          }}
        />
      </Alert>
    </>
  )
}

type QuestionProps = Pick<Props, 'action' | 'fields' | 'question' | 'confirm' | 'cancel' | 'told'> & {
  close: () => void
}

function Question({ action, fields, question, confirm, cancel, told, close }: QuestionProps) {
  const { submit, pending } = usePeopleForm(action, undefined, told)

  return (
    <form action={submit}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <AlertTitle>{question}</AlertTitle>
      <AlertActions>
        <Button type="button" plain onClick={close}>
          {cancel}
        </Button>
        <PendingButton color="red" pending={pending}>
          {confirm}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
