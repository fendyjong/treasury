'use server'

import { authorize, requireUser } from '@/modules/access/check'
import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import { modelsFor } from './models'
import { checkKey } from './openrouter'
import { dropKey, settingsOf, storeKey, storeModel } from './settings'

/** `error` is `denied`, or a key of the screen text `assistant`; `model` is the id that `model.gone` speaks of. */
export type Answer =
  | { ok: true }
  | { ok: false; error: 'denied' | 'key.empty' | 'key.invalid' | 'key.unreachable' | 'model.listFailed' }
  | { ok: false; error: 'model.gone'; model: string }

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** The signed-in user, who may change the settings of their own household. No household comes from a form. */
async function editor() {
  const user = await requireUser()
  await authorize('assistant.settings.edit', { household: user.householdId })
  return user
}

function done(): Answer {
  refresh()
  return { ok: true }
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
    const settings = await settingsOf(user.householdId)
    if (settings.state !== 'set') return { ok: false, error: 'denied' }
    const models = await modelsFor(settings.key)
    if (!models) return { ok: false, error: 'model.listFailed' }
    const model = text(form, 'model')
    if (!models.some(({ id }) => id === model)) return { ok: false, error: 'model.gone', model }
    await storeModel(user, model)
    return done()
  })
}
