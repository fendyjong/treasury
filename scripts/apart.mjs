// Runs a command in a network of its own: node scripts/apart.mjs <command> [argument...]
// It reaches the database of DATABASE_URL and nothing else over the network, and no link of the computer that comes or
// goes is seen there. Chromium ends its open requests, also those to this machine, with ERR_NETWORK_CHANGED for one.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream'

const UNSHARE = ['--user', '--map-current-user', '--net', '--keep-caps', 'sh', '-c']
const LOOPBACK = 'ip link set lo up'

/** Runs a command and gives its exit status. @param {string} address @param {string} command @param {string[]} args */
async function run(address, command, ...args) {
  // Not `spawnSync`, which would hold up what is passed on to the database.
  const child = spawn(command, args, { stdio: 'inherit', env: { ...process.env, DATABASE_URL: address } })
  const [status] = await once(child, 'exit')
  return status ?? 1
}

/** A socket is a file, so it can be reached from another network. @param {string} address @param {string[]} command */
async function runApart(address, ...command) {
  const url = new URL(address)
  const socket = `.s.PGSQL.${url.port || 5432}`
  const host = url.searchParams.get('host')
  const database = host?.startsWith('/')
    ? { path: path.join(host, socket) }
    : { host: url.hostname, port: Number(url.port || 5432) }

  const folder = await mkdtemp(path.join(tmpdir(), 'treasury-apart-'))
  try {
    const server = createServer((client) => pipeline(client, connect(database), client, () => {}))
    await once(server.listen(path.join(folder, socket)), 'listening')
    url.searchParams.set('host', folder)
    return await run(url.href, 'unshare', ...UNSHARE, `${LOOPBACK} && exec "$@"`, 'sh', ...command)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

let status = 1
try {
  const address = process.env.DATABASE_URL
  if (!address) throw new Error('DATABASE_URL is not set')
  const [command, ...args] = process.argv.slice(2)
  if (spawnSync('unshare', [...UNSHARE, LOOPBACK]).status === 0) status = await runApart(address, command, ...args)
  else {
    console.error('apart: this computer gives no network of its own; a change of its network can fail a browser test')
    status = await run(address, command, ...args)
  }
} catch (error) {
  console.error(`apart: ${error instanceof Error ? error.message : error}`)
}
// A connection to the database that is still open does not hold it.
process.exit(status)
