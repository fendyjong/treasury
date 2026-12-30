// Plays OpenRouter for the browser tests: node openrouter-stand-in.mjs <port>. It says one line once it listens.
import { createServer } from 'node:http'

const acceptedKey = 'kunci contoh yang diterima'

/** @param {string} model_id @param {string} model_name @param {object} more */
const endpoint = (model_id, model_name, more = {}) => ({
  model_id,
  model_name,
  provider_name: 'Contoh',
  tag: 'contoh',
  pricing: { prompt: '0.0000015', completion: '0.000006' },
  supported_parameters: ['tools', 'max_tokens'],
  safety_retention: false,
  ...more,
})

const zdr = [
  endpoint('contoh/jambu', 'Contoh: Jambu'),
  endpoint('contoh/mawar', 'Contoh: Mawar'),
  endpoint('contoh/anggrek', 'Contoh: Anggrek', { safety_retention: true }),
]

/** @type {Record<string, unknown>} */
const answers = { '/key': { label: 'contoh' }, '/endpoints/zdr': zdr }

/** The last body of a chat request. @type {any} */
let last = null

/** What a question begins with whose rest is the input of `propose_entry`, as JSON. */
const PROPOSES = 'usul '

/** Asks for one tool, and answers with what that tool gave. */
function chatAnswer() {
  const { role, content } = last.messages.at(-1)
  const [name, input] =
    role === 'user' && content.startsWith(PROPOSES)
      ? ['propose_entry', content.slice(PROPOSES.length)]
      : ['list_taxpayers', '{}']
  const message =
    role === 'tool'
      ? { role: 'assistant', content: `Stand-in: ${content}` }
      : {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'panggilan', type: 'function', function: { name, arguments: input } }],
        }
  return { choices: [{ message }], usage: { cost: 0.01 } }
}

createServer(async (request, response) => {
  const accepted = request.headers.authorization === `Bearer ${acceptedKey}`
  let sent = ''
  for await (const part of request.setEncoding('utf8')) sent += part
  let answer
  if (request.url === '/last') answer = last
  else if (request.method === 'POST' && request.url === '/chat/completions') {
    if (accepted) last = JSON.parse(sent)
    answer = accepted && chatAnswer()
  } else if (answers[request.url ?? '']) answer = { data: answers[request.url ?? ''] }
  const status = accepted ? (answer ? 200 : 404) : 401
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(status === 200 ? answer : { error: { code: status, message: 'refused' } }))
}).listen(Number(process.argv[2]), '127.0.0.1', () => console.log('listening'))
