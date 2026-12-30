import 'server-only'
import { zdrEndpoints, type Endpoint } from './openrouter'

export type Model = {
  id: string
  name: string
  /** What `provider.only` of a request allows. */
  tags: string[]
  /** Dollars per token, of the cheapest of these endpoints. */
  prompt: string
  completion: string
}

const KEPT_MS = 10 * 60 * 1000

/** One list for all households: it says nothing about any of them. */
let copy: { at: number; models: Model[] } | undefined

/** To OpenRouter a slug also stands for every endpoint whose slug goes on from it: `a/b` for `a/b/c`. */
const covers = (slug: string, other: string) => other === slug || other.startsWith(`${slug}/`)

const cheapestFirst = ({ pricing: a }: Endpoint, { pricing: b }: Endpoint) =>
  Number(a.prompt) - Number(b.prompt) || Number(a.completion) - Number(b.completion)

/** The models with an endpoint that keeps nothing at all and takes tools. */
function modelsOf(endpoints: Endpoint[]): Model[] {
  return [...Map.groupBy(endpoints, ({ model_id }) => model_id)]
    .flatMap(([id, own]) => {
      const keeping = own.filter(({ safety_retention }) => safety_retention)
      const fit = own
        .filter(({ safety_retention, supported_parameters, tag }) => {
          if (safety_retention || !supported_parameters.includes('tools')) return false
          return !keeping.some((other) => covers(tag, other.tag))
        })
        .sort(cheapestFirst)
      if (fit.length === 0) return []
      const { model_name: name, pricing } = fit[0]
      const { prompt, completion } = pricing
      return [{ id, name, tags: fit.map(({ tag }) => tag), prompt, completion }]
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

/** The list to pick from, at most ten minutes old; null when it cannot be fetched. */
export async function modelsFor(key: string): Promise<Model[] | null> {
  const now = Date.now()
  if (copy && now - copy.at < KEPT_MS) return copy.models
  const endpoints = await zdrEndpoints(key)
  if (!endpoints) return null
  copy = { at: now, models: modelsOf(endpoints) }
  return copy.models
}

/** The tags of one model; none when it is not in the list or the list cannot be fetched. */
export async function fitting(key: string, model: string): Promise<string[]> {
  return (await modelsFor(key))?.find(({ id }) => id === model)?.tags ?? []
}
