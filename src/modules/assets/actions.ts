'use server'

import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import * as assets from './assets'

/** Reads the form of an asset: its id, the version it rests on, and its fields as one JSON object. */
export async function saveAsset(_: assets.AssetAnswer | null, form: FormData): Promise<assets.AssetAnswer> {
  return guarded(async () => {
    const [asset, version, typed] = ['asset', 'version', 'fields'].map((name) => String(form.get(name) ?? ''))
    let fields: unknown
    try {
      fields = JSON.parse(typed)
    } catch {
      return { ok: false, error: 'denied' }
    }
    if (typeof fields !== 'object' || fields === null) return { ok: false, error: 'denied' }
    const answer = await assets.saveAsset(asset, Number(version), fields as Record<string, unknown>)
    if (answer.ok) refresh()
    return answer
  })
}
