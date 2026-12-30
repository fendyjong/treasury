# The browser tests run in a network of their own: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A network link that comes up or goes down on the computer does not fail a browser test, and no other failure is hidden by it.

**Architecture:** `scripts/apart.mjs` runs a command in a Linux network namespace of its own, where only the database can be reached, through a socket file that it passes on. `npm run test:e2e` puts it before `scripts/e2e.mjs`, so the build, the app, the stand-in for OpenRouter and the browser share that one namespace. Where the computer gives none, the command runs as before and one line says so.

**Tech Stack:** Node's own modules, `unshare` of util-linux, `ip` of iproute2, Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/102#issuecomment-8225884435 (version 2)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at a510a17
- No test is repeated and none is skipped because of this. A failure in the namespace fails the check with the command's own exit status.
- Where a namespace is not allowed, the tests run as before and exactly this line goes to stderr: `apart: this computer gives no network of its own; a change of its network can fail a browser test`
- Without `DATABASE_URL`, before anything else: `apart: DATABASE_URL is not set`, and exit status 1.
- Nothing needs root or sudo and no setting of the computer is changed. Nobody starts or stops a container, or adds a link to the computer's own network, to try this; links are made only inside a namespace.
- The app, `scripts/e2e.mjs`, `scripts/check.sh`, `playwright.config.ts` and the existing tests are not edited. No new library, no change in CI's workflow.
- The repository is public: invented examples only, no secret in it and none printed. A failure never prints `DATABASE_URL`, which holds a password.
- The line of the circuit (`docs/circuit/sectors/platform.md`) is already on the branch.

**What was tried before this plan** (2026-12-30, on the code below): the whole `npm run test:e2e` passed in the namespace, 44 tests, and nothing in the build or the tests needed the internet. It passed again, 44 tests, while a pair of links came and went 89 times in a network around it. With the links in the browsers' own namespace instead, 2 of the 44 failed, with `net::ERR_NETWORK_CHANGED`. Each test of `apart.test.ts` was seen to fail for a break of the line it guards.

**What the controller does after the task**, not the driver: the whole run with links that come and go is repeated on the committed code, with an outer `node scripts/apart.mjs` around the run, so that the links are made in a namespace and never on the computer; the pull request says what was seen there and whether CI's job `check` printed the line that starts with `apart:`; `circuit.py check` and `npm run check` pass before the merge.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one deliverable: the script, its test, the command that uses it and its row in the documents |

---

### Task 1: `scripts/apart.mjs`, and the browser tests through it

**Files:**
- Create: `scripts/apart.mjs`
- Modify: `package.json`
- Modify: `docs/development.md`
- Test: `scripts/apart.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: `DATABASE_URL` as `scripts/with-env.sh` or the tests' `tests/global-setup.ts` sets it.
- Produces: `node scripts/apart.mjs <command> [argument...]`

- [ ] **Step 1: Write the failing test**

File `scripts/apart.test.ts`:

```ts
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const NO_NETWORK = 'apart: this computer gives no network of its own; a change of its network can fail a browser test\n'

/** Where apart.mjs makes its folder. */
let folder: string
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'treasury-test-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** Runs a script of Node apart, with its arguments. It is ended after 20 seconds, and has no status then. */
function apart(script: string, args: string[] = [], env: Partial<NodeJS.ProcessEnv> = {}) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['scripts/apart.mjs', process.execPath, '-e', script, ...args],
    { encoding: 'utf8', timeout: 20_000, env: { ...process.env, TMPDIR: folder, ...env } }
  )
  return { status, stdout, stderr }
}
/** Asked here too, so that a script that finds no network of its own where there is one does not pass. */
const GIVEN =
  spawnSync('unshare', ['--user', '--map-current-user', '--net', '--keep-caps', 'sh', '-c', 'ip link set lo up'])
    .status === 0
/** A computer that gives a network of its own says nothing. GitHub's gives none, and there one line says so. */
const isApart = (stderr: string) => {
  expect(stderr).toBe(GIVEN ? '' : NO_NETWORK)
  return GIVEN
}
const QUERY = `
  const client = new (require('pg').Client)({ connectionString: process.env.DATABASE_URL })
  const answer = client.connect().then(() => client.query('select 1 + 1 as two'))
`

test('a command reaches the database, and no link but its own', () => {
  const { status, stdout, stderr } = apart(`${QUERY}
    answer.then(({ rows }) => {
      const host = new URL(process.env.DATABASE_URL).searchParams.get('host')
      console.log(JSON.stringify({ rows, host, links: Object.keys(require('os').networkInterfaces()) }))
      return client.end()
    })`)
  expect(status).toBe(0)
  const { rows, host, links } = JSON.parse(stdout)
  expect(rows).toEqual([{ two: 2 }])
  if (!isApart(stderr)) return
  expect(links).toEqual(['lo'])
  expect(path.dirname(host)).toBe(folder)
  expect(readdirSync(folder)).toEqual([])
})

test('a command gets its arguments whole and gives its exit status back, or 1 when a signal ended it', () => {
  const args = ['a b', "it's $HOME", '']
  const { status, stdout, stderr } = apart(
    'console.log(JSON.stringify(process.argv.slice(1))); process.exitCode = 7',
    args
  )
  isApart(stderr)
  expect([status, JSON.parse(stdout)]).toEqual([7, args])
  expect(apart('process.kill(process.pid)').status).toBe(1)
})

test('a connection that outlives the command does not hold it', () => {
  const { status, stderr } = apart(
    `const child = require('child_process').spawn(process.execPath, ['-e', process.argv[1]], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    child.stdout.once('data', () => process.exit(0))`,
    [`${QUERY}; answer.then(() => console.log('connected')); setTimeout(process.exit, 30_000)`]
  )
  isApart(stderr)
  expect(status).toBe(0)
})

test('where the computer gives no network of its own the command runs all the same, and one line says so', () => {
  writeFileSync(path.join(folder, 'unshare'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  const { status, stdout, stderr } = apart('console.log(process.env.DATABASE_URL)', [], {
    PATH: `${folder}:${process.env.PATH}`,
    DATABASE_URL: 'postgres://elsewhere/treasury_x',
  })
  expect({ status, stdout, stderr }).toEqual({
    status: 0,
    stdout: 'postgres://elsewhere/treasury_x\n',
    stderr: NO_NETWORK,
  })
})

test('without an address, or a place for its socket, nothing runs', () => {
  const none = apart('console.log("ran")', [], { DATABASE_URL: undefined })
  expect(none).toEqual({ status: 1, stdout: '', stderr: 'apart: DATABASE_URL is not set\n' })

  const long = mkdtempSync(path.join(folder, 'x'.repeat(100)))
  const { status, stdout, stderr } = apart('console.log("ran")', [], { TMPDIR: long })
  if (!GIVEN) return
  expect([status, stdout]).toEqual([1, ''])
  expect(stderr).toMatch(/^apart: .*\n$/)
  expect(readdirSync(long)).toEqual([])
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- scripts/apart.test.ts`
Expected: FAIL, all 5 tests: node finds no `scripts/apart.mjs`.

- [ ] **Step 3: Write the script**

File `scripts/apart.mjs`:

```js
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
```

- [ ] **Step 4: Run the test to see it pass**

Run: `npm test -- scripts/apart.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Use it, and say so in the documents**

In `package.json` the script `test:e2e` becomes:

```json
    "test:e2e": "bash scripts/with-env.sh node scripts/apart.mjs node scripts/e2e.mjs",
```

In `docs/development.md` the row of `npm run test:e2e` becomes:

```markdown
| `npm run test:e2e` | Builds the app and runs the browser tests, in a network of their own where the computer allows it; arguments go to Playwright |
```

- [ ] **Step 6: Try it through the command**

Run: `npm run test:e2e`
Expected: PASS, all tests, and no line that begins with `apart:` on a computer that gives a namespace. It takes about two minutes. If a test fails because the browser says that it is offline (`navigator.onLine`), change nothing and report BLOCKED with the output: that is a question for the spec.

Run: `npm run test:e2e -- tests/e2e/no-such.spec.ts; echo "exit $?"`
Expected: Playwright finds no tests, `e2e: … failed`, and `exit 1`.

- [ ] **Step 7: Types, lint, commit**

Run: `npm run typecheck && npm run lint`
Expected: both pass.

```bash
git add scripts/apart.mjs scripts/apart.test.ts package.json docs/development.md
git commit -m "test: the browser tests run in a network of their own (#102)"
```
