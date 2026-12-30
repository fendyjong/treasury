'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Strong, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
import { useFormAction, type FormAction } from './use-form-action'

type Line = { account: string; debit: string; credit: string; memo: string }

type Props = {
  action: FormAction
  taxpayer: string
  currency: string
  /** The accounts the user may post to, and any other on the entry now. */
  accounts: { id: string; code: string; name: string; archived: boolean }[]
  date: string
  /** The entry to change, with the version the page shows. Without it the form is for a new one. */
  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: Line[] }
}

const empty: Line = { account: '', debit: '', credit: '', memo: '' }

/** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
export function EntryForm({ action, taxpayer, currency, accounts, date, entry }: Props) {
  const t = useTranslations('books')
  const show = amountFormat(useLocale(), currency)
  const { form, pending, refusal } = useFormAction(action)
  // `key` tells the lines apart while some are added and removed; `was` is the account the entry has there now.
  const [lines, setLines] = useState(() =>
    (entry?.lines ?? [empty, empty]).map((line, key) => ({ ...line, key, was: line.account }))
  )
  const [nextKey, setNextKey] = useState(lines.length)

  const change = (key: number, changed: Partial<Line>) =>
    setLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...changed } : line)))
  const add = () => {
    setLines([...lines, { ...empty, key: nextKey, was: '' }])
    setNextKey(nextKey + 1)
  }
  // What is no amount yet counts as nothing; the server says so when it is sent.
  const total = (side: 'debit' | 'credit') => sumOf(lines.map((line) => parseAmount(line[side]) ?? '0'))
  const [debit, credit] = [total('debit'), total('credit')]

  return (
    <form {...form} aria-label={t(entry ? 'journal.title' : 'journal.new')} className="space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      {entry && (
        <>
          <input type="hidden" name="entry" value={entry.id} />
          <input type="hidden" name="version" value={entry.version} />
        </>
      )}
      <div className="grid max-w-2xl gap-4 sm:grid-cols-[12rem_1fr]">
        <Field>
          <Label>{t('entry.date')}</Label>
          <Input name="date" type="date" defaultValue={date} required />
        </Field>
        <Field>
          <Label>{t('entry.description')}</Label>
          <Input name="description" defaultValue={entry?.description} required />
        </Field>
      </div>

      <ol className="space-y-4">
        {lines.map(({ key, account, debit, credit, memo, was }) => (
          <li key={key} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
            <Select
              name="account"
              aria-label={t('entry.account')}
              value={account}
              onChange={(event) => change(key, { account: event.target.value })}
            >
              <option value="">{t('entry.account')}</option>
              {accounts
                .filter(({ id, archived }) => !archived || id === was)
                .map(({ id, code, name }) => (
                  <option key={id} value={id}>
                    {code} {name}
                  </option>
                ))}
            </Select>
            <Input
              name="debit"
              aria-label={t('entry.debit')}
              placeholder={t('entry.debit')}
              inputMode="decimal"
              autoComplete="off"
              value={debit}
              onChange={(event) => change(key, { debit: event.target.value })}
            />
            <Input
              name="credit"
              aria-label={t('entry.credit')}
              placeholder={t('entry.credit')}
              inputMode="decimal"
              autoComplete="off"
              value={credit}
              onChange={(event) => change(key, { credit: event.target.value })}
            />
            <Input
              name="memo"
              aria-label={t('entry.memo')}
              placeholder={t('entry.memo')}
              value={memo}
              onChange={(event) => change(key, { memo: event.target.value })}
            />
            <Button
              type="button"
              plain
              disabled={lines.length <= 2}
              onClick={() => setLines(lines.filter((line) => line.key !== key))}
            >
              {t('entry.removeLine')}
            </Button>
          </li>
        ))}
      </ol>
      <Button type="button" outline onClick={add}>
        {t('entry.addLine')}
      </Button>

      <Text>
        {t('entry.total')}: {t('entry.debit')} <Strong>{show(debit)}</Strong> · {t('entry.credit')}{' '}
        <Strong>{show(credit)}</Strong> · {t('entry.difference')}{' '}
        <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
      </Text>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(entry?.cancelled ? 'entry.restore' : 'save')}</PendingButton>
    </form>
  )
}
