'use server'

import { refresh } from 'next/cache'
import { giveAccess, takeBack, type Result } from './grants'
import { guarded } from './guard'

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** The two actions of a taxpayer's access page. Who may do what is decided in `grants.ts`. */
export async function giveTaxpayerAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    const answer = await giveAccess({
      toUsername: text(form, 'toUsername'),
      taxpayer: text(form, 'taxpayer'),
      actions: form.getAll('action').map(String),
      endsOn: text(form, 'endsOn'),
    })
    if (answer.ok) refresh()
    return answer
  })
}

export async function takeBackTaxpayerGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    const answer = await takeBack(text(form, 'grantId'))
    if (answer.ok) refresh()
    return answer
  })
}
