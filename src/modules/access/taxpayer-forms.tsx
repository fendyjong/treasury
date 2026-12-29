'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import type { TaxpayerAnswer } from './households'

type Action = (previous: TaxpayerAnswer, form: FormData) => Promise<TaxpayerAnswer>

function Refusal({ answer }: { answer: TaxpayerAnswer }) {
  const t = useTranslations('access')
  if (!answer || answer.ok) return <FormError />
  return <FormError text={answer.error === 'denied' ? t('denied') : t('taxpayers.nameLength')} />
}

export function AddTaxpayerForm({ action, offerSelf }: { action: Action; offerSelf: boolean }) {
  const t = useTranslations('access.taxpayers')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} aria-label={t('add')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" required />
      </Field>
      <Field>
        <Label>{t('kind')}</Label>
        <Select name="kind">
          <option value="person">{t('person')}</option>
          <option value="business">{t('business')}</option>
        </Select>
      </Field>
      {offerSelf && (
        <CheckboxField>
          <Checkbox name="isSelf" />
          <Label>{t('isSelf')}</Label>
        </CheckboxField>
      )}
      <Refusal answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('add')}
      </Button>
    </form>
  )
}

export function RenameTaxpayerForm({ action, id, name }: { action: Action; id: string; name: string }) {
  const t = useTranslations('access.taxpayers')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} aria-label={name} className="space-y-2">
      <input type="hidden" name="taxpayer" value={id} />
      <div className="flex gap-2">
        <Input name="name" aria-label={t('name')} defaultValue={name} required />
        <Button type="submit" outline disabled={pending}>
          {t('save')}
        </Button>
      </div>
      <Refusal answer={answer} />
    </form>
  )
}
