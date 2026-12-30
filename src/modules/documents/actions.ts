'use server'

import { requireUser } from '@/modules/access/check'
import { giveAccess, takeBack, type Result } from '@/modules/access/grants'
import { guarded } from '@/modules/access/guard'
import { revalidatePath } from 'next/cache'
import type { Answer } from './documents'
import * as documents from './documents'

// Each action reads its form and leaves every decision to the functions it calls.

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Makes the page and the bars above it anew, unless the answer is a refusal. */
function shown<T extends { ok: boolean }>(answer: T): T {
  if (answer.ok) revalidatePath('/', 'layout')
  return answer
}

/** Changes the document of the form, or adds one to its taxpayer or household. */
export async function saveDocument(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const fields = {
      kind: text(form, 'kind'),
      name: text(form, 'name'),
      number: text(form, 'number'),
      issuedOn: text(form, 'issuedOn'),
      expiresOn: text(form, 'expiresOn'),
      notes: text(form, 'notes'),
      old: form.has('old'),
    }
    if (form.has('document')) return shown(await documents.changeDocument(text(form, 'document'), fields))
    const side = form.has('taxpayer') ? { taxpayer: text(form, 'taxpayer') } : { household: text(form, 'household') }
    return shown(await documents.addDocument(side, fields))
  })
}

export async function removeDocument(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await documents.removeDocument(text(form, 'document'))))
}

/** Whose the document is comes from what is stored, never from the form. */
export async function giveDocumentAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const document = await documents.storedDocument(text(form, 'document'))
    if (!document) return { ok: false, error: 'denied' }
    const answer = await giveAccess({
      toUsername: text(form, 'toUsername'),
      taxpayer: documents.givingOf(document),
      record: await documents.recordOf(document),
      actions: form.getAll('action').map(String),
      endsOn: text(form, 'endsOn'),
    })
    if (answer.ok && !(await documents.keepsGrants(document))) return { ok: false, error: 'denied' }
    return shown(answer)
  })
}

export async function takeBackDocumentGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const document = await documents.storedDocument(text(form, 'document'))
    if (!document) return { ok: false, error: 'denied' }
    return shown(await takeBack(text(form, 'grantId'), await documents.recordOf(document)))
  })
}
