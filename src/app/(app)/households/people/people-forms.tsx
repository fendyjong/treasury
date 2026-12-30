'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { addUser, deleteHousehold, saveSuccessor, switchUser } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

export function AddUserForm() {
  const t = useTranslations('people.users')
  const { answer, typed, submit, pending } = usePeopleForm(addUser)

  return (
    <form action={submit} aria-label={t('add')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('displayName')}</Label>
        <Input name="displayName" defaultValue={typed.displayName} autoComplete="off" required />
      </Field>
      <Field>
        <Label>{t('username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('propose')}
      </Button>
    </form>
  )
}

export function SwitchUserForm({ others }: { others: { username: string; name: string }[] }) {
  const t = useTranslations('people.users')
  const suggestions = useId()
  const { answer, typed, submit, pending } = usePeopleForm(switchUser)

  return (
    <form action={submit} aria-label={t('offOn')} className="max-w-md space-y-6">
      {/* Enter presses a form's first submit button. This one does nothing, so nobody is switched off by it. */}
      <button type="submit" hidden disabled />
      <Field>
        <Label>{t('username')}</Label>
        <Input
          name="username"
          defaultValue={typed.username}
          list={suggestions}
          autoComplete="off"
          autoCapitalize="none"
          required
        />
      </Field>
      <datalist id={suggestions}>
        {others.map(({ username, name }) => (
          <option key={username} value={username}>
            {name}
          </option>
        ))}
      </datalist>
      <PeopleAnswerText answer={answer} />
      <div className="flex gap-2">
        <Button type="submit" name="to" value="off" outline disabled={pending}>
          {t('off')}
        </Button>
        <Button type="submit" name="to" value="on" outline disabled={pending}>
          {t('on')}
        </Button>
      </div>
    </form>
  )
}

export function SuccessorForm() {
  const t = useTranslations('people')
  const { answer, typed, submit, pending } = usePeopleForm(saveSuccessor)

  return (
    <form action={submit} aria-label={t('successor.title')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('users.username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('successor.save')}
      </Button>
    </form>
  )
}

export function DeleteHouseholdForm({ id, label }: { id: string; label: string }) {
  const t = useTranslations('people.move')
  const { answer, submit, pending } = usePeopleForm(deleteHousehold)

  return (
    <form action={submit} aria-label={label} className="space-y-2">
      <input type="hidden" name="household" value={id} />
      <Button type="submit" outline disabled={pending}>
        {t('delete')}
      </Button>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
