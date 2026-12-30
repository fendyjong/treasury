'use client'

import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { PendingButton } from '@/components/ui/pending-button'
import { joinHousehold, startOwnHousehold } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'

export function StartHouseholdForm({ countries }: { countries: { code: string; name: string }[] }) {
  const t = useTranslations('people.move')
  const access = useTranslations('access')
  const router = useRouter()
  const { answer, typed, submit, pending } = usePeopleForm(startOwnHousehold, () => router.push('/households'))

  return (
    <form action={submit} aria-label={t('start')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" defaultValue={typed.name} autoComplete="off" required />
      </Field>
      <Field>
        <Label>{access('household.country')}</Label>
        {/* The key: React does not put a select back to a new default value. */}
        <Select key={typed.country} name="country" defaultValue={typed.country}>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <PendingButton pending={pending}>{t('start')}</PendingButton>
    </form>
  )
}

export function JoinHouseholdForm() {
  const t = useTranslations('people.move')
  const { answer, typed, submit, pending } = usePeopleForm(joinHousehold)

  return (
    <form action={submit} aria-label={t('join')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('joinWho')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <PendingButton pending={pending}>{t('join')}</PendingButton>
    </form>
  )
}
