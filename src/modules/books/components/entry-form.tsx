'use client'

import { Button } from '@/components/catalyst/button'
import { ErrorMessage, Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text } from '@/components/catalyst/text'
import { AssetFields, type AssetFieldValues } from '@/components/ui/asset-fields'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useLocale, useTranslations } from 'next-intl'
import { Fragment, startTransition, useState, type MouseEvent } from 'react'
import type { WorkedOut } from '../entries'
import {
  changed,
  fillIn,
  needsValue,
  noForeign,
  opened,
  type FilledLine,
  type ForeignFields,
  type FormAccount,
} from '../fill-in'
import type { Answer } from '../ledger'
import { amountFormat, fromHundredths, isUnclearRate, parseAmount, sumOf, toHundredths, type What } from '../money'
import { useFormAction, type FormAction } from './use-form-action'

type Line = Omit<FilledLine, 'put' | 'added'>
/** A line of the entry to change, with its place there. */
type StoredLine = Omit<Line, 'asset' | 'foreign'> & {
  position: number
  asset?: string | null
  foreign?: ForeignFields
}
/**
 * `key` tells the lines apart while some are added and removed; `was` and `named` are the account and the asset the
 * entry has there now, and `unmade` is what was typed about a new asset.
 */
type FormLine = FilledLine & { key: number; position: string; was: string; named: string; unmade: AssetFieldValues }

type Props = {
  action: FormAction
  /** Answers what the money that is moved in or goes out is worth, and stores nothing. */
  workOut: (previous: Answer | null, form: FormData) => Promise<WorkedOut>
  taxpayer: string
  currency: string
  /** The accounts the user may post to, and any other on the entry now. */
  accounts: FormAccount[]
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
  start?: { description: string; lines: Omit<Line, 'asset' | 'foreign'>[] }
  /** The entry to change, with the version the page shows. Without it the form is for a new one. */
  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: StoredLine[] }
}

const empty: Line = { account: '', debit: '', credit: '', memo: '', asset: '', foreign: noForeign }
/** Stands for a new asset among the ids. */
const NEW = 'new'
/** Marks a form that the button for foreign money sent. */
const WORK_OUT = 'workOut'
/** The kit's `Input` puts its classes around the field, not on it. */
const amountField = '[&_input]:text-right [&_input]:tabular-nums'
/**
 * As wide as the part of the table that is seen, and in view while the table scrolls sideways: `cqw` measures the box
 * that scrolls, less the padding the kit gives a cell that is the first and the last of its row. The table keeps a
 * cell on one line, so a long message wraps only because this box says so.
 */
const visiblePart = 'whitespace-normal sticky left-2 w-[calc(100cqw-1rem)] sm:left-1 sm:w-[calc(100cqw-0.5rem)]'

/** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
export function EntryForm({ action, workOut, taxpayer, currency, accounts, choice, date, start, entry }: Props) {
  const t = useTranslations('books')
  const show = amountFormat(useLocale(), currency)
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
  const newLine = (key: number): FormLine => ({ ...empty, key, position: '', was: '', named: '', unmade })
  const [lines, setLines] = useState<FormLine[]>(() =>
    entry
      ? opened(
          entry.lines.map(({ position, foreign = noForeign, ...line }, key) => {
            const asset = line.asset ?? ''
            return { ...line, asset, foreign, key, position: String(position), was: line.account, named: asset, unmade }
          }),
          accounts
        )
      : Array.from({ length: Math.max(2, start?.lines.length ?? 0) }, (_, key) => ({
          ...newLine(key),
          ...start?.lines[key],
        }))
  )
  const [nextKey, setNextKey] = useState(lines.length)

  /** Saves, or for the button of foreign money asks what it is worth and fills that in. */
  const send: FormAction = async (previous, sent) => {
    if (!sent.has(WORK_OUT)) return action(previous, sent)
    const answer = await workOut(previous, sent)
    if (answer.ok) {
      // What was changed while it worked is not written over: the button is pressed again.
      setLines((now) => (now === lines ? fillIn(now, answer.values, accounts, () => newLine(nextKey)) : now))
      setNextKey((key) => key + 1)
    }
    return answer
  }
  const { form, pending, refusal } = useFormAction(send)
  // As `useFormAction` sends the form, but without asking the browser whether every field is filled in.
  const work = (event: MouseEvent<HTMLElement>) => {
    const sent = new FormData(event.currentTarget.closest('form')!)
    sent.set(WORK_OUT, '1')
    startTransition(() => form.action(sent))
  }

  const currencyOf = (account: string) => accounts.find(({ id }) => id === account)?.currency ?? null
  const change = (key: number, change: Partial<Line & { unmade: AssetFieldValues }>) =>
    setLines((lines) => lines.map((line) => (line.key === key ? changed<FormLine>(line, change, accounts) : line)))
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
          {lines.map(({ key, account, debit, credit, memo, asset, foreign, position, was, named, unmade }) => {
            const own = currencyOf(account)
            const changeForeign = (typed: Partial<ForeignFields>) => change(key, { foreign: { ...foreign, ...typed } })
            return (
              <Fragment key={key}>
                <TableRow>
                  <TableCell className="min-w-48">
                    <input type="hidden" name="position" value={position} />
                    {choice && (
                      <input type="hidden" name="asset" value={asset === NEW ? JSON.stringify(unmade) : asset} />
                    )}
                    <input type="hidden" name="foreign" value={own ? JSON.stringify(foreign) : ''} />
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
                      readOnly={own !== null}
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
                      readOnly={own !== null}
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
                              onChange={(typed) => change(key, { unmade: { ...unmade, ...typed } })}
                            />
                          )}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
                {own && (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <div className={visiblePart}>
                        <div className="grid gap-4 sm:max-w-3xl sm:grid-cols-2">
                          <Field>
                            <Label>{t('line.foreign', { currency: own })}</Label>
                            <Select
                              value={foreign.what}
                              onChange={(event) => changeForeign({ what: event.target.value as What })}
                            >
                              {(['bought', 'moved', 'out'] as const).map((what) => (
                                <option key={what} value={what}>
                                  {t(`line.${what}`)}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field>
                            <Label>{t('line.foreignAmount', { currency: own })}</Label>
                            <Input
                              inputMode="decimal"
                              autoComplete="off"
                              value={foreign.amount}
                              onChange={(event) => changeForeign({ amount: event.target.value })}
                            />
                          </Field>
                          {foreign.what === 'bought' && (
                            <>
                              <Field>
                                <Label>{t('line.rate', { books: currency, currency: own })}</Label>
                                <Input
                                  inputMode="decimal"
                                  autoComplete="off"
                                  invalid={isUnclearRate(foreign.rate)}
                                  value={foreign.rate}
                                  onChange={(event) => changeForeign({ rate: event.target.value })}
                                />
                                {isUnclearRate(foreign.rate) && (
                                  <ErrorMessage>
                                    {t('line.rateUnclear', {
                                      whole: foreign.rate.trim().replace(/[.,]/, ''),
                                      decimals: `${foreign.rate.trim()}0`,
                                    })}
                                  </ErrorMessage>
                                )}
                              </Field>
                              <Field>
                                <Label>{t('line.boughtOn')}</Label>
                                <Input
                                  type="date"
                                  value={foreign.day}
                                  onChange={(event) => changeForeign({ day: event.target.value })}
                                />
                              </Field>
                            </>
                          )}
                        </div>
                        {/* Debit and credit are out of sight on a phone, and there this is all that shows that the button worked. */}
                        {(debit || credit) && (
                          <Text className="mt-4">
                            {t('accounts.value')} <Strong>{show(debit || credit)}</Strong>
                          </Text>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            )
          })}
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
      <div className="flex flex-wrap gap-4">
        <Button type="button" outline onClick={add}>
          {t('entry.addLine')}
        </Button>
        {/* Hidden and not left out: a `PendingButton` that goes takes the focus from the field that is being changed. */}
        <div hidden={!lines.some((line) => needsValue(line, accounts))}>
          <PendingButton type="button" outline pending={pending} onClick={work}>
            {t('entry.workOut')}
          </PendingButton>
        </div>
      </div>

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
