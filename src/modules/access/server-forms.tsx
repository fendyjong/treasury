'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { AskFirst } from './ask-first'
import { PeopleAnswerText, usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'
import { removeAdmin, startHouseholdFor, switchOnAgain } from './server-actions'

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

type UserProps = { id: string; name: string; may: { switchOff: boolean; takeRole: boolean; switchOn: boolean } }

/** The buttons of one user, and what the newest of them answered: it stays while the answer changes the buttons. */
export function UserForms({ id, name, may }: UserProps) {
  const t = useTranslations('server')
  const people = useTranslations('people')
  const access = useTranslations('access')
  const [answer, setAnswer] = useState<PeopleAnswer | null>(null)
  const place = useRef<HTMLDivElement>(null)

  const refusal = answer && !answer.ok ? answer.error : undefined
  const about = { name, told: setAnswer, place, confirm: t('confirm'), cancel: t('cancel') }
  const remove = (what: 'off' | 'take') => ({ action: removeAdmin, fields: { user: id, what } })
  return (
    <div className="space-y-2 whitespace-normal">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {may.switchOff && (
          <AskFirst {...about} {...remove('off')} button={t('switchOff')} question={t('offConfirm', { name })} />
        )}
        {may.takeRole && (
          <AskFirst {...about} {...remove('take')} button={t('takeRole')} question={t('takeConfirm', { name })} />
        )}
        {may.switchOn && (
          <AskFirst
            {...about}
            action={switchOnAgain}
            fields={{ user: id }}
            button={t('switchOn')}
            question={t('onConfirm', { name })}
          />
        )}
      </div>
      <FormError text={refusal && (refusal === 'denied' ? access(refusal) : people(refusal))} />
      <div ref={place} role="status" tabIndex={-1} className="empty:hidden">
        {answer?.ok && <Text>{t('done')}</Text>}
      </div>
    </div>
  )
}
