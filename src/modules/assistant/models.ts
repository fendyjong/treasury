import 'server-only'
import { modalities, zdrEndpoints, type Endpoint } from './openrouter'

export type Model = {
  id: string
  name: string
  /** What `provider.only` of a request allows. */
  tags: string[]
  /** Dollars per token, of the cheapest of these endpoints. */
  prompt: string
  completion: string
  /** Whether the model itself takes pictures and PDFs. Both false when that is not known. */
  reads: { image: boolean; file: boolean }
}

const KEPT_MS = 10 * 60 * 1000

/** One list for all households: it says nothing about any of them. */
let copy: { at: number; models: Model[] } | undefined

/** To OpenRouter a slug also stands for every endpoint whose slug goes on from it: `a/b` for `a/b/c`. */
const covers = (slug: string, other: string) => other === slug || other.startsWith(`${slug}/`)

const cheapestFirst = ({ pricing: a }: Endpoint, { pricing: b }: Endpoint) =>
  Number(a.prompt) - Number(b.prompt) || Number(a.completion) - Number(b.completion)

/** The models with an endpoint that keeps nothing at all and takes tools. */
function modelsOf(endpoints: Endpoint[], takes: Map<string, string[]> | null): Model[] {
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
      const read = takes?.get(id) ?? []
      const reads = { image: read.includes('image'), file: read.includes('file') }
      return [{ id, name, tags: fit.map(({ tag }) => tag), prompt, completion, reads }]
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

/** The list to pick from, at most ten minutes old; null when it cannot be fetched. */
export async function modelsFor(key: string): Promise<Model[] | null> {
  const now = Date.now()
  if (copy && now - copy.at < KEPT_MS) return copy.models
  const [endpoints, takes] = await Promise.all([zdrEndpoints(key), modalities(key)])
  if (!endpoints) return null
  copy = { at: now, models: modelsOf(endpoints, takes) }
  return copy.models
}

/** One model of the list; undefined when it is not in it or the list cannot be fetched. */
export async function modelOf(key: string, id: string): Promise<Model | undefined> {
  return (await modelsFor(key))?.find((model) => model.id === id)
}
