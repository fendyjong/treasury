'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Textarea } from '@/components/catalyst/textarea'
import { useTranslations } from 'next-intl'

const more = ['documentType', 'documentNumber', 'quantity', 'unit', 'country'] as const

/** What the journal form asks about a new asset, as it is typed. */
export type AssetFieldValues = Record<'name' | 'year' | 'notes' | (typeof more)[number], string>

type Props = {
  values: AssetFieldValues
  onChange: (changed: Partial<AssetFieldValues>) => void
  /** Whether the fields that can wait are unfolded from the start. */
  open?: boolean
}

/** The first fields of an asset. They have no names: the form around them sends their values. */
export function AssetFields({ values, onChange, open }: Props) {
  const t = useTranslations('assets')

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field>
          <Label>{t('field.name')}</Label>
          <Input value={values.name} onChange={(event) => onChange({ name: event.target.value })} required />
        </Field>
        <Field>
          <Label>{t('field.year')}</Label>
          <Input
            inputMode="numeric"
            autoComplete="off"
            value={values.year}
            onChange={(event) => onChange({ year: event.target.value })}
            required
          />
        </Field>
      </div>
      <details open={open} className="space-y-4">
        <summary className="cursor-pointer text-base/6 text-zinc-950 sm:text-sm/6 dark:text-white">{t('more')}</summary>
        <div className="grid gap-4 sm:grid-cols-2">
          {more.map((field) => (
            <Field key={field}>
              <Label>{t(`field.${field}`)}</Label>
              <Input
                inputMode={field === 'quantity' ? 'decimal' : undefined}
                maxLength={field === 'country' ? 2 : undefined}
                value={values[field]}
                onChange={(event) => onChange({ [field]: event.target.value })}
              />
            </Field>
          ))}
        </div>
        <Field>
          <Label>{t('field.notes')}</Label>
          <Textarea value={values.notes} onChange={(event) => onChange({ notes: event.target.value })} />
        </Field>
      </details>
    </div>
  )
}
