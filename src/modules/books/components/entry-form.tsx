'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text } from '@/components/catalyst/text'
import { AssetFields, type AssetFieldValues } from '@/components/ui/asset-fields'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useLocale, useTranslations } from 'next-intl'
import { Fragment, useState } from 'react'
import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
import { useFormAction, type FormAction } from './use-form-action'

type Line = { account: string; debit: string; credit: string; memo: string; asset: string }
/** A line of the entry to change, with its place there. */
type StoredLine = Omit<Line, 'asset'> & { position: number; asset?: string | null }

type Props = {
  action: FormAction
  taxpayer: string
  currency: string
  /** The accounts the user may post to, and any other on the entry now. */
  accounts: { id: string; code: string; name: string; archived: boolean }[]
  /** What a line may say about an asset; absent for a user who may not view assets. */
  choice?: {
    /** The accounts whose lines may name one. */
    accounts: string[]
    /** One that is not readable is offered only on a line that names it already. */
    assets: { id: string; label: string; readable: boolean }[]
    mayCreate: boolean
    /** What the country of a new one starts with. */
    country: string
  }
  date: string
  /** What a new entry starts with, when the assistant proposed it. */
  start?: { description: string; lines: Omit<Line, 'asset'>[] }
  /** The entry to change, with the version the page shows. Without it the form is for a new one. */
  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: StoredLine[] }
}

const empty: Line = { account: '', debit: '', credit: '', memo: '', asset: '' }
/** Stands for a new asset among the ids. */
const NEW = 'new'
/** The kit's `Input` puts its classes around the field, not on it. */
const amountField = '[&_input]:text-right [&_input]:tabular-nums'
/**
 * As wide as the part of the table that is seen, and in view while the table scrolls sideways: `cqw` measures the box
 * that scrolls, less the padding the kit gives a cell that is the first and the last of its row.
 */
const visiblePart = 'sticky left-2 w-[calc(100cqw-1rem)] sm:left-1 sm:w-[calc(100cqw-0.5rem)]'

/** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
export function EntryForm({ action, taxpayer, currency, accounts, choice, date, start, entry }: Props) {
  const t = useTranslations('books')
  const show = amountFormat(useLocale(), currency)
  const { form, pending, refusal } = useFormAction(action)
  const unmade: AssetFieldValues = {
    name: '',
    year: '',
    documentType: '',
    documentNumber: '',
    quantity: '',
    unit: '',
    country: choice?.country ?? '',
    notes: '',
  }
  const newLine = (key: number) => ({ ...empty, key, position: '', was: '', named: '', unmade })
  // `key` tells the lines apart while some are added and removed; `was` and `named` are the account and the asset the
  // entry has there now, and `unmade` is what was typed about a new asset.
  const [lines, setLines] = useState(() =>
    entry
      ? entry.lines.map(({ position, ...line }, key) => {
          const asset = line.asset ?? ''
          return { ...line, asset, key, position: String(position), was: line.account, named: asset, unmade }
        })
      : Array.from({ length: Math.max(2, start?.lines.length ?? 0) }, (_, key) => ({
          ...newLine(key),
          ...start?.lines[key],
        }))
  )
  const [nextKey, setNextKey] = useState(lines.length)

  const change = (key: number, changed: Partial<Line & { unmade: AssetFieldValues }>) =>
    setLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...changed } : line)))
  const add = () => {
    setLines([...lines, newLine(nextKey)])
    setNextKey(nextKey + 1)
  }
  // The asset goes with an account that cannot have one.
  const changeAccount = (key: number, account: string) =>
    change(key, { account, ...(!choice?.accounts.includes(account) && { asset: '', unmade }) })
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
          <Input name="description" defaultValue={(entry ?? start)?.description} required />
        </Field>
      </div>

      <Table dense grid className="@container">
        <TableHead>
          <TableRow>
            <TableHeader>{t('entry.account')}</TableHeader>
            <TableHeader>{t('entry.memo')}</TableHeader>
            <TableHeader className="text-right">{t('entry.debit')}</TableHeader>
            <TableHeader className="text-right">{t('entry.credit')}</TableHeader>
            {/* The hidden text is placed absolutely, so without `relative` it would widen the page and not the table. */}
            <TableHeader className="relative">
              <span className="sr-only">{t('entry.removeLine')}</span>
            </TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map(({ key, account, debit, credit, memo, asset, position, was, named, unmade }) => (
            <Fragment key={key}>
              <TableRow>
                <TableCell className="min-w-48">
                  <input type="hidden" name="position" value={position} />
                  {choice && (
                    <input type="hidden" name="asset" value={asset === NEW ? JSON.stringify(unmade) : asset} />
                  )}
                  <Select
                    name="account"
                    aria-label={t('entry.account')}
                    value={account}
                    onChange={(event) => changeAccount(key, event.target.value)}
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
                </TableCell>
                <TableCell className="min-w-48">
                  <Input
                    name="memo"
                    aria-label={t('entry.memo')}
                    value={memo}
                    onChange={(event) => change(key, { memo: event.target.value })}
                  />
                </TableCell>
                <TableCell className="min-w-32">
                  <Input
                    className={amountField}
                    name="debit"
                    aria-label={t('entry.debit')}
                    inputMode="decimal"
                    autoComplete="off"
                    value={debit}
                    onChange={(event) => change(key, { debit: event.target.value })}
                  />
                </TableCell>
                <TableCell className="min-w-32">
                  <Input
                    className={amountField}
                    name="credit"
                    aria-label={t('entry.credit')}
                    inputMode="decimal"
                    autoComplete="off"
                    value={credit}
                    onChange={(event) => change(key, { credit: event.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    plain
                    disabled={lines.length <= 2}
                    onClick={() => setLines(lines.filter((line) => line.key !== key))}
                  >
                    {t('entry.removeLine')}
                  </Button>
                </TableCell>
              </TableRow>
              {choice?.accounts.includes(account) && (
                <TableRow>
                  <TableCell colSpan={5}>
                    <div className={visiblePart}>
                      <div className="space-y-4">
                        <Select
                          className="sm:max-w-md"
                          aria-label={t('line.asset')}
                          value={asset}
                          onChange={(event) => change(key, { asset: event.target.value })}
                        >
                          <option value="">{t('line.noAsset')}</option>
                          {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
                          {choice.assets
                            .filter(({ id, readable }) => readable || id === named)
                            .map(({ id, label }) => (
                              <option key={id} value={id}>
                                {label}
                              </option>
                            ))}
                        </Select>
                        {asset === NEW && (
                          <AssetFields
                            values={unmade}
                            onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
                          />
                        )}
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          ))}
          <TableRow>
            <TableCell />
            <TableCell>{t('entry.total')}</TableCell>
            <TableCell className="text-right tabular-nums">
              <Strong>{show(debit)}</Strong>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              <Strong>{show(credit)}</Strong>
            </TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
      <Button type="button" outline onClick={add}>
        {t('entry.addLine')}
      </Button>

      {debit !== credit && (
        <Text>
          {t('entry.difference')} <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
        </Text>
      )}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(entry?.cancelled ? 'entry.restore' : 'save')}</PendingButton>
    </form>
  )
}
