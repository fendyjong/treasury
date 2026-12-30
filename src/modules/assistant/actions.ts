'use server'

import { maxFileSize } from '@/components/ui/file-limits'
import { authorize, requireUser } from '@/modules/access/check'
import { guarded } from '@/modules/access/guard'
import { openFile, shownName } from '@/modules/files/files'
import { kindOf } from '@/modules/files/kind-of'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { askAssistant, type AskError } from './chat'
import { remove } from './conversations'
import { checkKey, type PickedFile } from './openrouter'
import { dropKey, householdModels, settingsOf, storeKey, storeModel } from './settings'

/** `error` is `denied`, or a key of the screen text `assistant`; `model` is the id that `model.gone` speaks of. */
export type Answer =
  | { ok: true }
  | { ok: false; error: 'denied' | 'key.empty' | 'key.invalid' | 'key.unreachable' | 'model.listFailed' }
  | { ok: false; error: 'model.gone'; model: string }

/** `error` is `denied`, or a key of the screen text `assistant`; the last two are keys of the screen text `files`. */
export type Asked = { ok: true } | { ok: false; error: AskError | 'tooBig' | 'wrongType' }

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** The signed-in user, who may change the settings of their own household. No household comes from a form. */
async function editor() {
  const user = await requireUser()
  await authorize('assistant.settings.edit', { household: user.householdId })
  return user
}

function done() {
  refresh()
  return { ok: true } as const
}

export async function saveKey(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await editor()
    const key = text(form, 'key').trim()
    if (!key) return { ok: false, error: 'key.empty' }
    // No request could carry it, and that would look like an OpenRouter that does not answer.
    if (!/^[\x20-\x7e]+$/.test(key)) return { ok: false, error: 'key.invalid' }
    const checked = await checkKey(key)
    if (checked !== 'ok') return { ok: false, error: `key.${checked}` }
    await storeKey(user, key)
    return done()
  })
}

export async function removeKey(): Promise<Answer> {
  return guarded(async () => {
    await dropKey(await editor())
    return done()
  })
}

export async function saveModel(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await editor()
    if ((await settingsOf(user.householdId)).state !== 'set') return { ok: false, error: 'denied' }
    const models = await householdModels(user.householdId)
    if (!models) return { ok: false, error: 'model.listFailed' }
    const model = text(form, 'model')
    if (!models.some(({ id }) => id === model)) return { ok: false, error: 'model.gone', model }
    await storeModel(user, model)
    return done()
  })
}

/** The file that goes with a question, whole: a fresh one, or one kept with a record that the user may view. */
async function pickedIn(form: FormData): Promise<{ file?: PickedFile } | { error: 'denied' | 'tooBig' | 'wrongType' }> {
  const kept = text(form, 'kept')
  const sent = form.get('file')
  // What a field that was left empty holds.
  const fresh = sent instanceof File && sent.size === 0 && !sent.name ? null : sent
  if (fresh !== null) {
    if (kept || !(fresh instanceof File)) return { error: 'denied' }
    if (fresh.size > maxFileSize) return { error: 'tooBig' }
    const bytes = Buffer.from(await fresh.arrayBuffer())
    const type = kindOf(bytes)
    return type ? { file: { name: shownName(fresh.name), type, bytes } } : { error: 'wrongType' }
  }
  if (!kept) return {}
  const found = await openFile(kept)
  if (!found) return { error: 'denied' }
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of found.content) {
    size += chunk.length
    if (size > maxFileSize) return { error: 'tooBig' }
    chunks.push(chunk)
  }
  return { file: { name: found.name, type: found.type, bytes: Buffer.concat(chunks) } }
}

/**
 * A new conversation, without the field `conversation`, opens on its own page. So does one that was asked about a kept
 * file: the address without the file, or it would go out with the next question.
 */
export async function askAction(_: Asked | null, form: FormData): Promise<Asked> {
  return guarded(async () => {
    // First of all, so that whoever is signed out is sent to the page to sign in, with a file as without one.
    await requireUser()
    const picked = await pickedIn(form)
    if ('error' in picked) return { ok: false, error: picked.error }
    const conversation = text(form, 'conversation') || null
    const asked = await askAssistant(conversation, text(form, 'question'), picked.file)
    if (!asked.ok) return asked
    if (conversation === null || text(form, 'kept')) redirect(`/assistant/${asked.conversation}`)
    return done()
  })
}

/** The field `from` is `list` where the conversations are listed. The conversation's own page is left by its form. */
export async function deleteConversation(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    if (!(await remove(text(form, 'conversation')))) return { ok: false, error: 'denied' }
    // Made anew, the page of the conversation would say that there is no access.
    return text(form, 'from') === 'list' ? done() : { ok: true }
  })
}
