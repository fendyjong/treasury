'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { PeopleAnswerText, usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'
import { overrule, resetNow, startHouseholdFor } from './server-actions'

export function StartForm({ countries }: { countries: { code: string; name: string }[] }) {
  const t = useTranslations('server')
  // With the name that was typed for it: the fields are empty once the answer is there.
  const [made, setMade] = useState<{ name: string; code: string } | null>(null)
  const start: PeopleAction = async (previous, form) => {
    const answer = await startHouseholdFor(previous, form)
    if (answer.ok) setMade({ name: String(form.get('displayName')), code: answer.code })
    return answer
  }
  const { answer, typed, submit, pending } = usePeopleForm(start)

  return (
    <form action={submit} aria-label={t('start.title')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('start.household')}</Label>
        <Input name="household" defaultValue={typed.household} autoComplete="off" required />
      </Field>
      <Field>
        <Label>{t('start.country')}</Label>
        {/* The key: React does not put a select back to a new default value. */}
        <Select key={typed.country} name="country" defaultValue={typed.country}>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field>
        <Label>{t('start.username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <Field>
        <Label>{t('start.displayName')}</Label>
        <Input name="displayName" defaultValue={typed.displayName} autoComplete="off" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <div role="status" className="empty:hidden">
        {made && <Text>{t('codeOnce', made)}</Text>}
      </div>
      <PendingButton pending={pending}>{t('start.submit')}</PendingButton>
    </form>
  )
}

type UserProps = { id: string; name: string; may: { reset: boolean; switchOff: boolean; takeRole: boolean } }

/** The buttons of one user, and what the newest of them answered: it stays while the answer changes the buttons. */
export function UserForms({ id, name, may }: UserProps) {
  const t = useTranslations('server')
  const people = useTranslations('people')
  const access = useTranslations('access')
  const [answer, setAnswer] = useState<PeopleAnswer | null>(null)
  const place = useRef<HTMLDivElement>(null)

  const refusal = answer && !answer.ok ? answer.error : undefined
  const about = { user: id, name, told: setAnswer, place }
  return (
    <div className="space-y-2 whitespace-normal">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {may.reset && (
          <AskFirst {...about} action={resetNow} button={t('reset')} question={t('resetConfirm', { name })} />
        )}
        {may.switchOff && (
          <AskFirst
            {...about}
            action={overrule}
            what="off"
            button={t('switchOff')}
            question={t('overruleConfirm', { name })}
          />
        )}
        {may.takeRole && (
          <AskFirst
            {...about}
            action={overrule}
            what="take"
            button={t('takeRole')}
            question={t('overruleConfirm', { name })}
          />
        )}
      </div>
      <FormError text={refusal && (refusal === 'denied' ? access(refusal) : people(refusal))} />
      <div ref={place} role="status" tabIndex={-1} className="empty:hidden">
        {answer?.ok && <Text>{answer.code ? t('codeOnce', { name, code: answer.code }) : t('done')}</Text>}
      </div>
    </div>
  )
}

type AskProps = {
  action: PeopleAction
  user: string
  name: string
  what?: 'off' | 'take'
  button: string
  question: string
  told: (answer: PeopleAnswer) => void
  /** Where the answer shows. */
  place: React.RefObject<HTMLDivElement | null>
}

/** A button that sends its form only after asking once more, and leaves the answer to the row. */
function AskFirst({ button, question, told, place, ...form }: AskProps) {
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
        ;(place.current ?? heading)?.focus()
      })
    },
    [place]
  )

  return (
    <>
      <Button type="button" outline onClick={() => setAsking(true)} aria-label={`${button}: ${form.name}`}>
        {button}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question
          {...form}
          question={question}
          cancel={() => setAsking(false)}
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

type QuestionProps = Pick<AskProps, 'action' | 'user' | 'what' | 'question' | 'told'> & { cancel: () => void }

function Question({ action, user, what, question, told, cancel }: QuestionProps) {
  const t = useTranslations('server')
  const { submit, pending } = usePeopleForm(action, undefined, told)

  return (
    <form action={submit}>
      <input type="hidden" name="user" value={user} />
      {what && <input type="hidden" name="what" value={what} />}
      <AlertTitle>{question}</AlertTitle>
      <AlertActions>
        <Button type="button" plain onClick={cancel}>
          {t('cancel')}
        </Button>
        <PendingButton color="red" pending={pending}>
          {t('confirm')}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
