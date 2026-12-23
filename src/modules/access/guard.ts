import 'server-only'
import { AccessDenied, type Refused } from './check'

/** Runs a server action's body and turns a refusal into its answer. Any other error, a redirect included, passes through. */
export async function guarded<T>(run: () => Promise<T>): Promise<T | Refused> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof AccessDenied) return { ok: false, error: 'denied' }
    throw error
  }
}
