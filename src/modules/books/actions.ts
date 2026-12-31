'use server'

import { requireUser } from '@/modules/access/check'
import { giveAccess, takeBack, type Result } from '@/modules/access/grants'
import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import * as accounts from './accounts'
import * as entries from './entries'
import { openBooks as open, type Answer } from './ledger'

// Each action reads its form and leaves every decision to the functions it calls.

const text = (form: FormData, name: string) => String(form.get(name) ?? '')
const texts = (form: FormData, name: string) => form.getAll(name).map(String)

/** Shows the page again, on what is stored now, unless the answer is a refusal. */
function shown<T extends { ok: boolean }>(answer: T): T {
  if (answer.ok) refresh()
  return answer
}

export async function openBooks(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await open(text(form, 'taxpayer'), text(form, 'currency'))))
}

/** A hidden field of a line: a text such as an id, a JSON object, or empty for none; undefined without the field. */
function fieldIn(typed: string | undefined) {
  if (!typed) return typed === undefined ? undefined : null
  if (!typed.startsWith('{')) return typed
  try {
    return JSON.parse(typed) as Record<string, unknown>
  } catch {
    // No id either, so it is refused.
    return typed
  }
}

/** To the page of the entry, or to the books when the user may not see it there. An entry's own page stays open. */
async function afterSaving(taxpayer: string, entry: string, isNew: boolean): Promise<Answer> {
  const mayOpen = await entries.maySeeEntry(taxpayer, entry)
  if (!mayOpen) redirect(`/books/${taxpayer}`)
  if (isNew) redirect(`/books/${taxpayer}/entries/${entry}`)
  return shown({ ok: true })
}

/** The entry that the journal form holds. */
function entryFields(form: FormData): entries.EntryFields {
  // The fields of a line stand in the same order under each name.
  const [debit, credit, memo, position, asset, foreign] = [
    'debit',
    'credit',
    'memo',
    'position',
    'asset',
    'foreign',
  ].map((name) => texts(form, name))
  return {
    taxpayer: text(form, 'taxpayer'),
    ...(form.has('entry') && { entry: text(form, 'entry'), version: Number(text(form, 'version')) }),
    date: text(form, 'date'),
    description: text(form, 'description'),
    lines: texts(form, 'account').map((account, index) => ({
      account,
      debit: debit[index] ?? '',
      credit: credit[index] ?? '',
      memo: memo[index] ?? '',
      position: position[index] ? Number(position[index]) : null,
      asset: fieldIn(asset[index]),
      foreign: fieldIn(foreign[index]),
    })),
  }
}

export async function saveEntry(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const fields = entryFields(form)
    const answer = await entries.saveEntry(fields)
    return answer.ok ? afterSaving(fields.taxpayer, answer.entry, fields.entry === undefined) : answer
  })
}

/** What the money in another currency on the form is worth. It stores nothing; only the button of the form sends to it. */
export async function workOutEntry(_: Answer | null, form: FormData): Promise<entries.WorkedOut> {
  return guarded(() => entries.workOut(entryFields(form)))
}

export async function cancelEntry(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const taxpayer = text(form, 'taxpayer')
    const answer = await entries.cancelEntry(taxpayer, text(form, 'entry'), Number(text(form, 'version')))
    return answer.ok ? afterSaving(taxpayer, answer.entry, false) : answer
  })
}

const accountFields = (form: FormData) => ({
  code: text(form, 'code'),
  name: text(form, 'name'),
  flow: text(form, 'flow'),
})

export async function addAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(
      await accounts.addAccount(text(form, 'taxpayer'), {
        ...accountFields(form),
        type: text(form, 'type'),
        isCash: form.has('isCash'),
        owner: text(form, 'owner'),
        currency: text(form, 'currency'),
      })
    )
  )
}

export async function changeAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.changeAccount(text(form, 'taxpayer'), text(form, 'account'), accountFields(form)))
  )
}

export async function setPrivate(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.setPrivate(text(form, 'taxpayer'), text(form, 'account'), form.has('private')))
  )
}

export async function removeAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const taxpayer = text(form, 'taxpayer')
    const answer = await accounts.removeAccount(taxpayer, text(form, 'account'))
    if (answer.ok) redirect(`/books/${taxpayer}/accounts`)
    return answer
  })
}

export async function unarchiveAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await accounts.unarchiveAccount(text(form, 'taxpayer'), text(form, 'account'))))
}

export async function giveAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.giveAccount(text(form, 'taxpayer'), text(form, 'account'), text(form, 'to')))
  )
}

/** The taxpayer of a grant is the one stored on the account; the page's own must be the same. */
export async function giveAccountAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const account = await accounts.storedAccount(text(form, 'taxpayer'), text(form, 'account'))
    if (!account) return { ok: false, error: 'denied' }
    return shown(
      await giveAccess({
        toUsername: text(form, 'toUsername'),
        taxpayer: account.taxpayer_id,
        record: accounts.recordOf(account),
        actions: texts(form, 'action'),
        endsOn: text(form, 'endsOn'),
      })
    )
  })
}

export async function takeBackAccountGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const account = await accounts.storedAccount(text(form, 'taxpayer'), text(form, 'account'))
    if (!account) return { ok: false, error: 'denied' }
    return shown(await takeBack(text(form, 'grantId'), accounts.recordOf(account)))
  })
}
