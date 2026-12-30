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

createServer((request, response) => {
  const accepted = request.headers.authorization === `Bearer ${acceptedKey}`
  const data = answers[request.url ?? '']
  const status = accepted ? (data ? 200 : 404) : 401
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(status === 200 ? { data } : { error: { code: status, message: 'refused' } }))
}).listen(Number(process.argv[2]), '127.0.0.1', () => console.log('listening'))
