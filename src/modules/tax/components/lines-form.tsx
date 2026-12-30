'use client'

import { Select } from '@/components/catalyst/select'
import { Strong, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import type { Answer } from '@/modules/books/ledger'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

type Choice = { value: string; text: string }
/** An account with its line, which is empty for none. `amount` is what an unassigned one moved in the year. */
export type LineRow = {
  id: string
  account: string
  type: string
  amount?: string
  line: string
  choices: Choice[]
  mayEdit: boolean
}

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  taxpayer: string
  unassigned: LineRow[]
  others: LineRow[]
}

/** Chooses the tax line of each account. Only the accounts whose choice was changed here are sent. */
export function LinesForm({ action, taxpayer, unassigned, others }: Props) {
  const t = useTranslations('tax')
  const tBooks = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => tBooks(error))
  const rows = [...unassigned, ...others]
  const [changed, setChanged] = useState<Record<string, string>>({})
  const [stored, setStored] = useState(rows)
  const before = new Map(stored.map(({ id, line }) => [id, line]))
  // A choice is over once another line is stored for its account, by this form or by somebody else. An account that has
  // come or gone since is noticed too, or a choice on it would never be over.
  if (rows.length !== stored.length || rows.some(({ id, line }) => before.get(id) !== line)) {
    const still = rows.filter(({ id, line }) => id in changed && before.get(id) === line)
    setChanged(Object.fromEntries(still.map(({ id }) => [id, changed[id]])))
    setStored(rows)
  }

  const listOf = (rows: LineRow[]) => (
    <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
      {rows.map(({ id, account, type, amount, line, choices, mayEdit }) => {
        const chosen = changed[id] ?? line
        const isChanged = chosen !== line
        return (
          <li key={id} className="grid items-center gap-2 py-3 sm:grid-cols-[1fr_20rem]">
            <Text>
              <Strong>{account}</Strong> · {type}
              {amount && <span className="tabular-nums"> · {amount}</span>}
            </Text>
            {mayEdit ? (
              <>
                {isChanged && <input type="hidden" name="account" value={id} />}
                <Select
                  name={isChanged ? 'line' : undefined}
                  aria-label={account}
                  value={chosen}
                  onChange={(event) => setChanged({ ...changed, [id]: event.target.value })}
                >
                  {choices.map(({ value, text }) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              <Text>{choices.find(({ value }) => value === line)?.text}</Text>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <form {...form} aria-label={t('accounts')} className="max-w-4xl space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      {unassigned.length > 0 && (
        <div className="space-y-2">
          <Text>{t('unassigned', { count: unassigned.length })}</Text>
          {listOf(unassigned)}
        </div>
      )}
      {others.length > 0 && listOf(others)}
      <FormError text={refusal} />
      {rows.some(({ mayEdit }) => mayEdit) && <PendingButton pending={pending}>{t('save')}</PendingButton>}
    </form>
  )
}
