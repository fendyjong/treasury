import { revalidatePath } from 'next/cache'
import 'server-only'
import { AccessDenied, type Refused } from './check'
import { Refusal } from './requests'

/** `error` is a key of `Refusal`, or `denied` of the screen text `access`. */
export type Refusing = Refused | { ok: false; error: string }
export type Done = { ok: true } | Refusing

/** Runs a server action's body and turns a refusal into its answer. Any other error, a redirect included, passes through. */
export async function guarded<T>(run: () => Promise<T>): Promise<T | Refused> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof AccessDenied) return { ok: false, error: 'denied' }
    throw error
  }
}

/**
 * Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. Also when
 * the request was closed already: the page that was answered from still shows it.
 */
export function acted<T extends { ok: true }>(run: () => Promise<T>): Promise<T | Refusing> {
  return guarded(async () => {
    try {
      const done = await run()
      revalidatePath('/', 'layout')
      return done
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      if (error.key === 'requests.closed') revalidatePath('/', 'layout')
      return { ok: false, error: error.key }
    }
  })
}
