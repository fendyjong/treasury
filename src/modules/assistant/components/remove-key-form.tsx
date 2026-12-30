'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import type { Answer } from '../actions'

type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answer> }

/** Removes the key after asking once more. */
export function RemoveKeyForm({ action }: Props) {
  const t = useTranslations('assistant')
  const [asking, setAsking] = useState(false)
  const removed = useRef(false)

  // The answer takes this away with its dialog, which then has no button to give the focus back to.
  useEffect(
    () => () => {
      if (!removed.current) return
      setTimeout(() => {
        // A control that is still there keeps the focus.
        if (document.activeElement !== document.body) return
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
      <Button type="button" outline onClick={() => setAsking(true)}>
        {t('key.remove')}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question action={remove} cancel={() => setAsking(false)} />
      </Alert>
    </>
  )
}

/** Goes with the dialog, so that a refusal is not shown again at the next asking. */
function Question({ action, cancel }: Props & { cancel: () => void }) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form}>
      <AlertTitle>{t('key.removeConfirm')}</AlertTitle>
      <FormError text={refusal} />
      <AlertActions>
        <Button type="button" plain onClick={cancel}>
          {t('cancel')}
        </Button>
        <PendingButton color="red" pending={pending}>
          {t('key.remove')}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
