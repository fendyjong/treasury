'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Textarea } from '@/components/catalyst/textarea'
import { AssetFields } from '@/components/ui/asset-fields'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import type { AssetAnswer, TextField } from '../assets'

type Values = Record<TextField, string> & { assessed: Record<string, string> }

type Props = {
  action: (previous: AssetAnswer | null, form: FormData) => Promise<AssetAnswer>
  asset: string
  /** The version the form rests on. */
  version: number
  /** The record, its numbers as they can be typed. */
  values: Values
  /** What the other assets of the taxpayer have, to choose from. */
  groups: string[]
  statuses: string[]
  /** The newest year that an assessed value can have. */
  currentYear: number
}

const rest = [
  'documentPlace',
  'place',
  'checkedOn',
  'checkedBy',
  'taxNumber',
  'taxName',
] as const satisfies readonly TextField[]

/** Changes the record of an asset. A page gives it the version as its `key`, so that it starts again from each one. */
export function AssetForm({ action, asset, version, values, groups, statuses, currentYear }: Props) {
  const t = useTranslations('assets')
  const { form, pending, refusal } = useFormAction(action, ({ error, field }) =>
    error === 'asset.invalid' && field
      ? t(error, { field: t(field === 'assessed' ? field : `field.${field}`) })
      : t('asset.stale')
  )
  const [typed, setTyped] = useState(values)
  const [year, setYear] = useState('')
  const lists = useId()
  const change = (changed: Partial<Values>) => setTyped((before) => ({ ...before, ...changed }))
  const assess = (year: string, amount: string) =>
    setTyped((before) => ({ ...before, assessed: { ...before.assessed, [year]: amount } }))
  const free = Array.from({ length: currentYear - 1899 }, (_, back) => String(currentYear - back)).filter(
    (one) => !(one in typed.assessed)
  )
  const chosen = free.includes(year) ? year : free[0]

  return (
    <form {...form} aria-label={t('title')} className="max-w-2xl space-y-6">
      <input type="hidden" name="asset" value={asset} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="fields" value={JSON.stringify(typed)} />
      <AssetFields values={typed} onChange={change} open />
      <div className="grid gap-4 sm:grid-cols-2">
        {(['group', 'status'] as const).map((field) => (
          <Field key={field}>
            <Label>{t(`field.${field}`)}</Label>
            <Input
              list={`${lists}-${field}`}
              value={typed[field]}
              onChange={(event) => change({ [field]: event.target.value })}
            />
            <datalist id={`${lists}-${field}`}>
              {(field === 'group' ? groups : statuses).map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          </Field>
        ))}
        {rest.map((field) => (
          <Field key={field}>
            <Label>{t(`field.${field}`)}</Label>
            <Input
              type={field === 'checkedOn' ? 'date' : 'text'}
              value={typed[field]}
              onChange={(event) => change({ [field]: event.target.value })}
            />
          </Field>
        ))}
      </div>
      <Field>
        <Label>{t('field.taxAddress')}</Label>
        <Textarea value={typed.taxAddress} onChange={(event) => change({ taxAddress: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.keys(typed.assessed).map((year) => (
          <Field key={year}>
            <Label>{`${t('assessed')} ${year}`}</Label>
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={typed.assessed[year]}
              onChange={(event) => assess(year, event.target.value)}
            />
          </Field>
        ))}
      </div>
      {chosen && (
        <div className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{`${t('assessed')}: ${t('assessedYear')}`}</Label>
            <Select value={chosen} onChange={(event) => setYear(event.target.value)}>
              {free.map((one) => (
                <option key={one}>{one}</option>
              ))}
            </Select>
          </Field>
          <Button type="button" outline onClick={() => assess(chosen, '')}>
            {t('addYear')}
          </Button>
        </div>
      )}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}
