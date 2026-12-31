import 'server-only'
import { modelOf } from './models'

// The only file that calls OpenRouter.

/** One provider's offer of one model, from OpenRouter's list of those that keep nothing by default. */
export type Endpoint = {
  model_id: string
  model_name: string
  /** The provider's slug, with its variant and region. */
  tag: string
  /** Dollars per token. */
  pricing: { prompt: string; completion: string }
  supported_parameters: string[]
  /** The provider may keep the prompts that its safety classifiers flag. */
  safety_retention: boolean
}

export type AskError = 'keyInvalid' | 'noCredits' | 'busy' | 'noProvider' | 'cannotRead' | 'failed'

const errorOf: Record<number, AskError> = {
  401: 'keyInvalid',
  403: 'keyInvalid',
  402: 'noCredits',
  429: 'busy',
  503: 'noProvider',
  404: 'noProvider',
}

/** Null when no answer came in time. The error is dropped, because the text of a failed fetch can hold the key. */
async function call(key: string, path: string, timeoutMs: number, body?: object) {
  try {
    const response = await fetch(`${process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1'}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      cache: 'no-store',
      // A redirect would take the request somewhere else.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    return { status: response.status, answer: (await response.json().catch(() => null)) as unknown }
  } catch {
    return null
  }
}

export async function checkKey(key: string): Promise<'ok' | 'invalid' | 'unreachable'> {
  const status = (await call(key, '/key', 10_000))?.status
  if (status === 200) return 'ok'
  return status === 401 || status === 403 ? 'invalid' : 'unreachable'
}

const isFilled = (text: unknown): text is string => typeof text === 'string' && text.trim() !== ''

function isEndpoint(item: Partial<Endpoint> | null): item is Endpoint {
  return (
    isFilled(item?.model_id) &&
    isFilled(item.tag) &&
    typeof item.model_name === 'string' &&
    [item.pricing?.prompt, item.pricing?.completion].every(
      (price) => isFilled(price) && isFinite(Number(price)) && Number(price) >= 0
    ) &&
    Array.isArray(item.supported_parameters) &&
    typeof item.safety_retention === 'boolean'
  )
}

/** Null when the list does not come, or is not of the form that is known: then nobody can tell what is kept. */
export async function zdrEndpoints(key: string): Promise<Endpoint[] | null> {
  const got = await call(key, '/endpoints/zdr', 10_000)
  const data = got?.status === 200 && (got.answer as { data?: unknown } | null)?.data
  return Array.isArray(data) && data.every(isEndpoint) ? data : null
}

/**
 * What each model takes, by its id, such as `text`, `image` and `file`; a model without such a list is left out. Null when
 * no answer of the known form comes: then nobody can tell.
 */
export async function modalities(key: string): Promise<Map<string, string[]> | null> {
  const got = await call(key, '/models', 10_000)
  const data = got?.status === 200 && (got.answer as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) return null
  return new Map(
    data.flatMap((item): [string, string[]][] => {
      const takes = item?.architecture?.input_modalities
      const isKnown = isFilled(item?.id) && Array.isArray(takes) && takes.every((one) => typeof one === 'string')
      return isKnown ? [[item.id, takes]] : []
    })
  )
}

/** The file that the user picked for a question. The type is told by its bytes, and the name is one for showing. */
export type PickedFile = { name: string; type: string; bytes: Buffer }

const PDF = 'application/pdf'
/** Left out, OpenRouter gives a PDF to a reading service that may keep it. */
const readPdfItself = [{ id: 'file-parser', pdf: { engine: 'native' } }]

function partOf({ name, type, bytes }: PickedFile) {
  const data = `data:${type};base64,${bytes.toString('base64')}`
  return type === PDF
    ? { type: 'file', file: { filename: name, file_data: data } }
    : { type: 'image_url', image_url: { url: data } }
}

/**
 * What a caller may say in a chat request. Another field can send the content elsewhere, or say who is asking; so can a
 * tool of another type, which OpenRouter itself would run.
 */
type Body = {
  messages: { role?: unknown; content?: unknown }[]
  tools?: { type: 'function'; function: object }[]
  tool_choice?: unknown
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Sends a chat request, only to the endpoints of the model that keep nothing, and of the body only the fields of
 * `Body`. Without such an endpoint nothing is sent. The file goes with the last question, to a model that reads its kind
 * itself; only this function makes a part of a message, so nothing is sent of messages that hold one already.
 */
export async function ask(
  key: string,
  model: string,
  { messages, tools, tool_choice }: Body,
  { timeoutMs = 120_000, file }: { timeoutMs?: number; file?: PickedFile } = {}
): Promise<{ ok: Record<string, unknown> } | { error: AskError }> {
  const found = await modelOf(key, model)
  if (!found) return { error: 'noProvider' }
  const last = messages.findLastIndex(({ role }) => role === 'user')
  if (last === -1 || messages.some(({ content }) => Array.isArray(content))) return { error: 'failed' }
  if (file && !found.reads[file.type === PDF ? 'file' : 'image']) return { error: 'cannotRead' }

  const question = messages[last]
  const withFile = file && { ...question, content: [{ type: 'text', text: question.content }, partOf(file)] }
  const provider = { only: found.tags, zdr: true, data_collection: 'deny', allow_fallbacks: false }
  const got = await call(key, '/chat/completions', timeoutMs, {
    messages: withFile ? messages.with(last, withFile) : messages,
    tools,
    tool_choice,
    model,
    provider,
    plugins: file?.type === PDF ? readPdfItself : undefined,
  })
  if (got?.status === 200 && isObject(got.answer) && !got.answer.error) return { ok: got.answer }
  return { error: errorOf[got?.status ?? 0] ?? 'failed' }
}
