'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { AskFirst } from '@/modules/access/ask-first'
import {
  addUser,
  changeServerAdmin,
  deleteHousehold,
  saveSuccessor,
  setRoleAction,
  switchUser,
} from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm, type PeopleAnswer } from '@/modules/access/people-form'
import type { Role } from '@/modules/access/roles'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'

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
      <PendingButton pending={pending}>{t('addNow')}</PendingButton>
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
      <div className="flex flex-wrap gap-2">
        <PendingButton name="to" value="off" outline pending={pending}>
          {t('off')}
        </PendingButton>
        <PendingButton name="to" value="on" outline pending={pending}>
          {t('on')}
        </PendingButton>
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
      <PendingButton pending={pending}>{t('successor.save')}</PendingButton>
    </form>
  )
}

export function RoleForm({ id, name, role }: { id: string; name: string; role: Role }) {
  const t = useTranslations('people')
  const { form, pending, refusal } = useFormAction(setRoleAction, ({ error }) => t(error))
  const label = t('role.of', { name })

  return (
    <form {...form} aria-label={label} className="space-y-2">
      <input type="hidden" name="user" value={id} />
      <div className="flex gap-2">
        {/* The key: a role that another admin changed is chosen here too, once the page is made again. */}
        <Select key={role} name="role" aria-label={label} defaultValue={role}>
          <option value="admin">{t('role.admin')}</option>
          <option value="manager">{t('role.manager')}</option>
          <option value="reader">{t('role.reader')}</option>
        </Select>
        <PendingButton outline pending={pending}>
          {t('role.save')}
        </PendingButton>
      </div>
      <FormError text={refusal} />
    </form>
  )
}

export function DeleteHouseholdForm({ id, label }: { id: string; label: string }) {
  const t = useTranslations('people.move')
  const { answer, submit, pending } = usePeopleForm(deleteHousehold)

  return (
    <form action={submit} aria-label={label} className="space-y-2">
      <input type="hidden" name="household" value={id} />
      <PendingButton outline pending={pending}>
        {t('delete')}
      </PendingButton>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function NameServerAdminForm() {
  const t = useTranslations('people')
  const { answer, typed, submit, pending } = usePeopleForm(changeServerAdmin)

  return (
    <form action={submit} aria-label={t('server.name')} className="max-w-md space-y-6">
      <input type="hidden" name="to" value="name" />
      <Field>
        <Label>{t('users.username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <PendingButton pending={pending}>{t('server.name')}</PendingButton>
    </form>
  )
}

export function TakeServerAdminForm({ username, name }: { username: string; name: string }) {
  const t = useTranslations('people.server')
  const [answer, setAnswer] = useState<PeopleAnswer | null>(null)

  return (
    <div className="space-y-2">
      <AskFirst
        action={changeServerAdmin}
        fields={{ username, to: 'take' }}
        button={t('take')}
        name={name}
        question={t('takeConfirm', { name })}
        confirm={t('take')}
        cancel={t('cancel')}
        told={setAnswer}
      />
      <PeopleAnswerText answer={answer} />
    </div>
  )
}
