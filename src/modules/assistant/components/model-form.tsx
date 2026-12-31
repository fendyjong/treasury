'use client'

import { Combobox, ComboboxDescription, ComboboxLabel, ComboboxOption } from '@/components/catalyst/combobox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import type { Answer } from '../actions'
import type { Model } from '../models'

/** The prices are dollars per token. */
type Row = Pick<Model, 'id' | 'name' | 'prompt' | 'completion' | 'reads'>
type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  rows: Row[]
  /** The id of the stored model. */
  stored: string | null
}

export function ModelForm({ action, rows, stored }: Props) {
  const t = useTranslations('assistant')
  const format = useFormatter()
  const find = () => rows.find(({ id }) => id === stored) ?? null
  const [chosen, setChosen] = useState(find)
  const [shown, setShown] = useState(stored)
  // Another user picked another model: saving here must not put the old one back.
  if (shown !== stored) {
    setShown(stored)
    setChosen(find)
  }
  const { form, pending, refusal } = useFormAction(action, (refused) => {
    if (refused.error !== 'model.gone') return t(refused.error)
    return refused.model ? t('model.gone', { model: refused.model }) : t('model.pick')
  })
  const perMillion = (price: string) =>
    format.number(Number(price) * 1_000_000, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const about = ({ prompt, completion, reads }: Row) => [
    t('model.price', { prompt: perMillion(prompt), completion: perMillion(completion) }),
    ...(reads.image ? [t('model.readsImage')] : []),
    ...(reads.file ? [t('model.readsFile')] : []),
  ]

  return (
    <form {...form} aria-label={t('model.label')} className="max-w-xl space-y-6">
      <input type="hidden" name="model" value={chosen?.id ?? ''} />
      <Field>
        <Label>{t('model.label')}</Label>
        <Combobox<Row | null>
          options={rows}
          by={(a, b) => a?.id === b?.id}
          value={chosen}
          onChange={setChosen}
          displayValue={(row) => row?.name}
        >
          {(row) => (
            <ComboboxOption value={row}>
              <ComboboxLabel>{row.name}</ComboboxLabel>
              <ComboboxDescription>{about(row).join(' · ')}</ComboboxDescription>
            </ComboboxOption>
          )}
        </Combobox>
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('model.save')}</PendingButton>
    </form>
  )
}
