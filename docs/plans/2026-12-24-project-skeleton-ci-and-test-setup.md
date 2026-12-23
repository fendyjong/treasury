# Project skeleton, CI and test setup: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Next.js skeleton in three languages on a real Postgres, and the one check (`npm run check`, `ci`) that every later change must pass.

**Architecture:** Next.js App Router with server components and server actions, framed by the Catalyst sidebar. Plain SQL migrations applied by a runner of our own; Kysely types generated from a throwaway database. Shell and Node scripts make every check self-contained: each creates its own database and drops it.

**Tech Stack:** Next.js 16, React 19, Tailwind CSS 4, TypeScript 6, next-intl, Kysely, pg, Postgres 19, Vitest, Playwright, GitHub Actions.

**Spec:** https://github.com/fendyjong/treasury/issues/3#issuecomment-7997614041 (version 5)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 6b2c552
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No host port of any machine is written in the repository, and neither the port nor the password of the settings file is printed.
- `package.json` `dependencies` holds only `next`, `react`, `react-dom`, `next-intl`, `kysely`, `pg`, `server-only`, `@headlessui/react`, `motion`, `clsx`. Everything else is under `devDependencies`. Versions are exact.
- Node is `26` in `.nvmrc` (the active LTS); Postgres is `postgres:19` (the newest stable major), the same tag in `compose.yaml` and the workflow.
- Versions are the newest stable ones, with two exceptions the spec's rule M2 makes: TypeScript stays on major 6 (6.0.3), and ESLint is 9.39.5, because `eslint-config-next` 16.5.3 brings `eslint-plugin-import`, whose peer range ends at ESLint 9.
- Every npm script runs through `bash scripts/with-env.sh` except `lint` and `typecheck`. A script that runs a shell script calls it with `bash`.
- An empty setting counts as unset.
- `dropDatabase` drops only names that start with `treasury_check_` or `treasury_test_`; `reset` only `treasury_dev`; the migration runner refuses a name that does not start with `treasury`.
- No component of ours holds a literal screen text. The language names in `src/i18n/locales.ts` are not screen text.
- A kit file is edited only to take a text built into it from the screen text files.
- A route file may exist only under `src/app/direct/`; this issue creates none. No `pages/` or `src/pages/` folder.
- Every action in the workflow is pinned to a full commit hash with its version in a comment.
- The files under `docs/circuit/` are not edited.
- Nobody weakens, excludes or lowers a security check. A finding stops the race and goes to the owner.
- Not in this issue: login, tables of a part, installing in the homelab, the README, a license file, a web font, a dark-mode switch, offline use, a container image.

**How a task gives a file:** a line ``File `<path>`:`` is followed by a fenced block with the file's full content. Take it over exactly; do it with a small script and not by retyping. The code was run as a whole before this plan was written, so a failure points to a step that was missed.

**How a sweep task gives a change:** a line ``Patch `<path>`:`` is followed by a fenced diff against the branch as it stands after Task 6. Apply it with `git apply`, not by retyping. The changes were run as a whole before the sweep was written.

**While a lap runs:** the machine is under heavy load. Run only the commands a task names, one at a time, with a timeout of at least five minutes. Nobody runs `npm run check` before Task 6, and never two at once.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | owns `package.json`, the lockfile and every tool's settings in their final form; everything needs them |
| 2 | 2 | the test setup needs its scripts, so every later test does |
| 3 | 3, 4 | disjoint files; both need the test setup |
| 4 | 5 | needs the kit, the languages and the database scripts |
| 5 | 6 | the whole check needs every other task |
| 6 | 7, 8, 9 | the sweep: disjoint files, and none needs another |

---

### Task 1: Libraries and tool settings

**Files:**
- Create: `package.json`
- Create: `package-lock.json`
- Create: `.nvmrc`
- Create: `.prettierignore`
- Create: `prettier.config.mjs`
- Create: `eslint.config.mjs`
- Create: `postcss.config.mjs`
- Create: `next.config.ts`
- Create: `tsconfig.json`
- Create: `vitest.config.mts`
- Create: `src/styles/tailwind.css`
- Modify: `.gitignore`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: the npm scripts `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:e2e`, `db:migrate`, `db:types`, `db:reset`, `check`. The scripts they call come in Tasks 2, 5 and 6. The import alias `@/` for `src/`. Vitest runs `**/*.test.ts` with the global setup `tests/global-setup.ts` of Task 2.

This task creates `package-lock.json` on purpose: it is the project's first lockfile and is committed.

- [ ] **Step 1: Write the files**

File `package.json`:

````json
{
  "name": "treasury",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "dev": "bash scripts/with-env.sh next dev",
    "build": "bash scripts/with-env.sh next build",
    "start": "bash scripts/with-env.sh next start",
    "lint": "eslint . && prettier --check .",
    "typecheck": "next typegen && tsc --noEmit",
    "test": "bash scripts/with-env.sh vitest run",
    "test:e2e": "bash scripts/with-env.sh node scripts/e2e.mjs",
    "db:migrate": "bash scripts/with-env.sh node scripts/migrate.mjs",
    "db:types": "bash scripts/with-env.sh node scripts/db-types.mjs",
    "db:reset": "bash scripts/with-env.sh node scripts/db-admin.mjs reset",
    "check": "bash scripts/with-env.sh bash scripts/check.sh"
  },
  "dependencies": {
    "@headlessui/react": "2.2.10",
    "clsx": "2.1.1",
    "kysely": "0.29.10",
    "motion": "15.0.3",
    "next": "16.5.3",
    "next-intl": "4.17.5",
    "pg": "8.23.1",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "server-only": "0.0.1"
  },
  "devDependencies": {
    "@playwright/test": "1.66.1",
    "@tailwindcss/postcss": "4.3.5",
    "@types/node": "26.6.12",
    "@types/pg": "8.23.1",
    "@types/react": "19.3.4",
    "@types/react-dom": "19.3.0",
    "eslint": "9.39.5",
    "eslint-config-next": "16.5.3",
    "kysely-codegen": "0.20.0",
    "prettier": "3.10.3",
    "prettier-plugin-organize-imports": "4.3.0",
    "prettier-plugin-tailwindcss": "0.8.1",
    "tailwindcss": "4.3.5",
    "typescript": "6.0.3",
    "vitest": "5.1.2"
  }
}
````

File `.nvmrc`:

````text
26
````

File `.prettierignore`:

````text
CLAUDE.md
docs/
.pitcall/
package-lock.json
````

File `prettier.config.mjs`:

````js
/** @type {import('prettier').Config} */
const config = {
  semi: false,
  singleQuote: true,
  printWidth: 120,
  trailingComma: 'es5',
  tailwindFunctions: ['clsx', 'tw'],
  plugins: ['prettier-plugin-organize-imports', 'prettier-plugin-tailwindcss'],
  tailwindStylesheet: './src/styles/tailwind.css',
}

export default config
````

File `eslint.config.mjs`:

````js
import nextVitals from 'eslint-config-next/core-web-vitals'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  ...nextVitals,
  globalIgnores([
    '.next/**',
    'next-env.d.ts',
    '.worktrees/**',
    'playwright-report/**',
    'test-results/**',
    'coverage/**',
    // Written by `npm run db:types`.
    'src/db/types.ts',
  ]),
  {
    rules: {
      '@next/next/no-img-element': 'off',
    },
  },
])
````

File `postcss.config.mjs`:

````js
/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}

export default config
````

File `next.config.ts`:

````ts
import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  // A worktree lies inside the main checkout; without this Next.js may pick the outer lockfile's folder.
  turbopack: { root: __dirname },
}

export default createNextIntlPlugin()(nextConfig)
````

File `tsconfig.json`:

````json
{
  "compilerOptions": {
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./src/*"]
    },
    "target": "ES2017"
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", "**/*.mts", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules", ".worktrees"]
}
````

File `vitest.config.mts`:

````ts
import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` throws outside a server component; the package ships this empty module for the server.
      'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    include: ['**/*.test.ts'],
    exclude: [...configDefaults.exclude, '.worktrees/**'],
    globalSetup: './tests/global-setup.ts',
    // The files share one database, so two must never write to it at once.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
````

File `src/styles/tailwind.css`:

````css
@import 'tailwindcss';
````

File `.gitignore`:

````text
.pitcall/*
!.pitcall/config.json
.worktrees/
/NewMF261*

node_modules/
.next/
next-env.d.ts
*.tsbuildinfo

.env
.env.*
!.env.example

playwright-report/
test-results/
coverage/
````

- [ ] **Step 2: Install and look for warnings**

Run: `npm install --strict-peer-deps`
Expected: exit 0, no `ERESOLVE`. On a machine whose Node is not 26 one `EBADENGINE` warning for `vitest` is expected; `eslint` prints that version 9 is deprecated, and npm lists two packages whose install scripts it did not run. Nothing else.

Run: `grep '"resolved"' package-lock.json | grep -vc 'https://registry.npmjs.org/'`
Expected: `0`

- [ ] **Step 3: Check the audit and the formatting**

Run: `npm audit --omit=dev --audit-level=high`
Expected: `found 0 vulnerabilities`

Run: `npx prettier --check .`
Expected: `All matched files use Prettier code style!`

Run: `npx eslint .`
Expected: exit 0. A note that no pages directory was found is fine: Task 5 adds `src/app/`.

- [ ] **Step 4: Check what git ignores**

Run: `git check-ignore node_modules/ .next/ next-env.d.ts .env .env.local playwright-report/ test-results/ coverage/; git check-ignore .env.example; git status --short`
Expected: the first eight paths are printed, `.env.example` is not, and `git status` lists only this task's files.

- [ ] **Step 5: Commit**

```bash
git add --all && git status --short
git commit -m "chore: add the libraries and the tool settings (#3)"
```

### Task 2: Database, settings and migrations

**Files:**
- Create: `compose.yaml`
- Create: `.env.example`
- Create: `scripts/with-env.sh`
- Create: `scripts/db-up.sh`
- Create: `scripts/migrate.mjs`
- Create: `scripts/db-admin.mjs`
- Create: `scripts/db-types.mjs`
- Create: `db/migrations/README.md`
- Create: `tests/global-setup.ts`
- Create: `src/db/client.ts`
- Create: `src/db/types.ts`
- Test: `scripts/with-env.test.ts`
- Test: `scripts/migrate.test.ts`
- Test: `scripts/db-admin.test.ts`
- Test: `src/db/client.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: from Task 1 the npm scripts `test`, `db:types`, `db:migrate`, `db:reset`, and `vitest.config.mts`, which replaces `server-only` with an empty module.
- Produces: `scripts/migrate.mjs` exports `connect(address): Promise<pg.Client>` and `migrate(address, folder?): Promise<void>`. `scripts/db-admin.mjs` exports `createDatabase(prefix: 'treasury_check' | 'treasury_test'): Promise<string>` (the new database's address) and `dropDatabase(address): Promise<void>`. `src/db/client.ts` exports `db`, a `Kysely<DB>`. `tests/global-setup.ts` points `DATABASE_URL` at a migrated throwaway database for every test.

The settings file is already on this machine. Never print its values. The type check is not run in this task: Next.js writes the types it needs only once `src/app/` exists (Task 5).

- [ ] **Step 1: Write the tests**

File `scripts/with-env.test.ts`:

````ts
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

let config: string

beforeEach(async () => {
  config = await mkdtemp(path.join(tmpdir(), 'treasury-settings-'))
  await mkdir(path.join(config, 'treasury'))
})

afterEach(() => rm(config, { recursive: true }))

const settings = (text: string) => writeFile(path.join(config, 'treasury/dev.env'), text)

function run(environment: Record<string, string> = {}) {
  return spawnSync('bash', ['scripts/with-env.sh', 'bash', '-c', 'echo "$DATABASE_URL|${DB_PORT:-}|${EXTRA:-}"'], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH, XDG_CONFIG_HOME: config, ...environment },
  })
}

test('builds DATABASE_URL from the two settings', async () => {
  await settings('# a comment\nDB_PORT=1234\nPOSTGRES_PASSWORD=invented\nEXTRA=a b=c')
  expect(run().stdout).toBe('postgres://postgres:invented@127.0.0.1:1234/treasury_dev|1234|a b=c\n')
})

test('keeps a variable the environment already holds, and counts an empty one as unset', async () => {
  await settings('DB_PORT=1234\nPOSTGRES_PASSWORD=invented\nEXTRA=file\n')
  expect(run({ DB_PORT: '99', EXTRA: '', DATABASE_URL: '' }).stdout).toBe(
    'postgres://postgres:invented@127.0.0.1:99/treasury_dev|99|file\n'
  )
  expect(run({ DATABASE_URL: 'postgres://elsewhere/treasury_x' }).stdout).toBe(
    'postgres://elsewhere/treasury_x|1234|file\n'
  )
})

test('needs no settings file while DATABASE_URL is set', () => {
  expect(run({ DATABASE_URL: 'postgres://elsewhere/treasury_x' }).stdout).toBe('postgres://elsewhere/treasury_x||\n')
})

test.each([
  ['there is no settings file', undefined, 'DB_PORT POSTGRES_PASSWORD'],
  ['a setting is empty', 'DB_PORT=\nPOSTGRES_PASSWORD=invented\n', 'DB_PORT'],
  ['a setting is missing', 'DB_PORT=1234\n', 'POSTGRES_PASSWORD'],
])('exits 1 without running the command when %s', async (_, text, missing) => {
  if (text !== undefined) await settings(text)

  const { status, stdout, stderr } = run()
  expect(status).toBe(1)
  expect(stdout).toBe('')
  expect(stderr).toContain(`not set: ${missing}.`)
  expect(stderr).toContain('.env.example')
})
````

File `scripts/migrate.test.ts`:

````ts
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { connect } from './migrate.mjs'

let address: string
let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-migrations-'))
  address = await createDatabase('treasury_test')
})

afterEach(async () => {
  await dropDatabase(address)
  await rm(folder, { recursive: true })
})

const write = (name: string, sql: string) => writeFile(path.join(folder, name), sql)

function run(database = address) {
  const env = { ...process.env, DATABASE_URL: database, MIGRATIONS_DIR: folder }
  return spawnSync('node', ['scripts/migrate.mjs'], { encoding: 'utf8', env })
}

async function query(sql: string) {
  const client = await connect(address)
  try {
    return (await client.query(sql)).rows
  } finally {
    await client.end()
  }
}

const recorded = async () =>
  (await query('select name from schema_migrations order by name')).map((row: { name: string }) => row.name)

test('applies the files in name order, records them, and has nothing to do the second time', async () => {
  await write('20260102000000_books_second.sql', 'alter table sample add column note text')
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')

  const first = run()
  expect(first.stderr).toBe('')
  expect(first.status).toBe(0)
  expect(first.stdout).toBe('applied 20260101000000_platform_first.sql\napplied 20260102000000_books_second.sql\n')
  expect(await recorded()).toEqual(['20260101000000_platform_first.sql', '20260102000000_books_second.sql'])

  const second = run()
  expect(second.status).toBe(0)
  expect(second.stdout).toBe('no migration to apply\n')
})

test('rolls a failing file back, names it, and keeps the earlier ones', async () => {
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')
  await write('20260102000000_platform_broken.sql', 'create table half (id int); select * from missing')

  const { status, stderr } = run()
  expect(status).toBe(1)
  expect(stderr).toContain('20260102000000_platform_broken.sql')
  expect(stderr).toContain('relation "missing" does not exist')
  expect(await recorded()).toEqual(['20260101000000_platform_first.sql'])
  expect(await query(`select to_regclass('half') as found`)).toEqual([{ found: null }])
})

test('a file and its record are one transaction', async () => {
  const name = '20260101000000_platform_twice.sql'
  await write(name, `create table half (id int); insert into schema_migrations (name) values ('${name}')`)

  expect(run().status).toBe(1)
  expect(await recorded()).toEqual([])
  expect(await query(`select to_regclass('half') as found`)).toEqual([{ found: null }])
})

test('ignores a recorded name that has no file, and applies a file that arrives late', async () => {
  await write('20260102000000_platform_gone.sql', 'select 1')
  expect(run().status).toBe(0)
  await rm(path.join(folder, '20260102000000_platform_gone.sql'))
  await write('20260101000000_platform_late.sql', 'select 1')

  const { status, stdout } = run()
  expect(status).toBe(0)
  expect(stdout).toBe('applied 20260101000000_platform_late.sql\n')
})

test('two runners at once apply each file once', async () => {
  await write('20260101000000_platform_slow.sql', 'select pg_sleep(1); create table sample (id int)')
  const { migrate } = await import('./migrate.mjs')

  await Promise.all([migrate(address, folder), migrate(address, folder)])
  expect(await recorded()).toEqual(['20260101000000_platform_slow.sql'])
})

test.each([
  ['an unknown part', '20260102000000_payroll_first.sql'],
  ['a malformed time', '20261302000000_platform_first.sql'],
  ['a day that does not exist', '20260230000000_platform_first.sql'],
  ['a short time', '202601020000_platform_first.sql'],
  ['a capital letter', '20260102000000_platform_First.sql'],
  ['another case of the extension', '20260102000000_platform_first.SQL'],
])('refuses %s before it applies anything', async (_, name) => {
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')
  await write(name, 'select 1')

  const { status, stderr } = run()
  expect(status).toBe(1)
  expect(stderr).toContain(name)
  expect(stderr).toContain('<YYYYMMDDHHMMSS>_<part>_<what>.sql')
  expect(await query(`select to_regclass('sample') as found`)).toEqual([{ found: null }])
})

test('refuses a database whose name does not start with treasury', () => {
  const other = new URL(address)
  other.pathname = '/postgres'

  const { status, stderr } = run(other.href)
  expect(status).toBe(1)
  expect(stderr).toContain('refusing to migrate the database "postgres"')
})
````

File `scripts/db-admin.test.ts`:

````ts
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { connect } from './migrate.mjs'

const named = (database: string) => {
  const url = new URL(process.env.DATABASE_URL!)
  url.pathname = `/${database}`
  return url.href
}

function reset(address: string) {
  return spawnSync('node', ['scripts/db-admin.mjs', 'reset'], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: address },
  })
}

test('drops a database it created while a connection to it is open', async () => {
  const address = await createDatabase('treasury_check')
  const open = await connect(address)
  const cut = new Promise((resolve) => open.on('error', resolve))

  await dropDatabase(address)
  await cut
  await expect(connect(address)).rejects.toThrow('does not exist')
})

test.each(['treasury_dev', 'treasury', 'postgres', 'treasury_checks'])('refuses to drop %s', async (name) => {
  await expect(dropDatabase(named(name))).rejects.toThrow(`refusing to drop the database "${name}"`)
})

test.each(['treasury', 'treasury_test_a1', 'postgres'])('refuses to reset %s', (name) => {
  const { status, stderr } = reset(named(name))
  expect(status).toBe(1)
  expect(stderr).toContain(`refusing to reset the database "${name}"`)
})

test('says where it looked and how to start the database when no server answers', () => {
  // Port 1 is reserved and nothing listens on it.
  const { status, stderr } = reset('postgres://postgres@127.0.0.1:1/treasury_dev')
  expect(status).toBe(1)
  expect(stderr).toContain('127.0.0.1:1')
  expect(stderr).toContain('bash scripts/db-up.sh')
})
````

File `src/db/client.test.ts`:

````ts
import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

test('reads schema_migrations', async () => {
  const { db } = await import('./client')
  const rows = await db.selectFrom('schema_migrations').select('name').execute()
  expect(rows.every((row) => row.name.endsWith('.sql'))).toBe(true)
  await db.destroy()
})

test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const { db } = await import('./client')
  await expect(db.selectFrom('schema_migrations').select('name').execute()).rejects.toThrow('DATABASE_URL is not set')
})
````

- [ ] **Step 2: Write the settings wrapper, the database's service and the global setup**

File `scripts/with-env.sh`:

````bash
#!/usr/bin/env bash
# Runs a command with treasury's settings: with-env.sh <command> [argument...]
# They come from one file outside every checkout. A variable the environment already holds wins,
# and an empty value counts as unset.
set -euo pipefail

settings="${XDG_CONFIG_HOME:-$HOME/.config}/treasury/dev.env"

if [ -f "$settings" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    [[ $line =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.+)$ ]] || continue
    name=${BASH_REMATCH[1]}
    [ -n "${!name:-}" ] || export "$name=${BASH_REMATCH[2]}"
  done <"$settings"
fi

if [ -z "${DATABASE_URL:-}" ]; then
  missing=()
  [ -n "${DB_PORT:-}" ] || missing+=(DB_PORT)
  [ -n "${POSTGRES_PASSWORD:-}" ] || missing+=(POSTGRES_PASSWORD)
  if [ ${#missing[@]} -gt 0 ]; then
    [ -f "$settings" ] || echo "with-env: there is no settings file $settings" >&2
    echo "with-env: not set: ${missing[*]}. .env.example is the template of $settings" >&2
    exit 1
  fi
  export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$DB_PORT/treasury_dev"
fi

exec "$@"
````

File `compose.yaml`:

````yaml
name: treasury

services:
  db:
    image: postgres:19
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?is not set, see .env.example}
      POSTGRES_DB: treasury_dev
    ports:
      - '127.0.0.1:${DB_PORT:?is not set, see .env.example}:5432'
    volumes:
      - db:/var/lib/postgresql
    healthcheck:
      # Over TCP: the server that prepares a new volume listens on its socket only.
      test: ['CMD', 'pg_isready', '--host=127.0.0.1', '--username=postgres']
      interval: 2s
      timeout: 5s
      retries: 60

volumes:
  db:
````

File `.env.example`:

````text
# The port on this machine that the development database listens on.
DB_PORT=
# The database password, letters and digits only: openssl rand -hex 16
POSTGRES_PASSWORD=
````

File `scripts/db-up.sh`:

````bash
#!/usr/bin/env bash
# Starts the development database and waits until it answers.
set -euo pipefail
cd "$(dirname "$0")/.."

exec bash scripts/with-env.sh docker compose up -d --wait db
````

File `tests/global-setup.ts`:

````ts
import { createDatabase, dropDatabase } from '../scripts/db-admin.mjs'
import { migrate } from '../scripts/migrate.mjs'

export default async function setup() {
  const address = await createDatabase('treasury_test')
  try {
    await migrate(address)
  } catch (error) {
    await dropDatabase(address)
    throw error
  }
  process.env.DATABASE_URL = address

  return () => dropDatabase(address)
}
````

File `db/migrations/README.md`:

````markdown
# Migrations

Plain SQL files, applied in the order of their names by `npm run db:migrate`.

- The name is `<YYYYMMDDHHMMSS>_<part>_<what>.sql`: the time in UTC, the part one of `platform`, `access`, `books`,
  `import`, `files`, `assets`, `documents`, `tax`, `assistant`, and `<what>` made of `a-z`, `0-9` and `_`.
  The runner refuses to run while a file breaks this rule.
- They only go forward. A migration on `main` is never edited; a change is a new file. A branch may edit its own
  migration until it is merged.
- One that reaches `main` after a migration with a later time keeps its name: the runner applies whatever a database has
  not recorded in `schema_migrations`.
- Each file runs in one transaction together with its record, so it holds no `begin` or `commit` of its own.
- After adding or editing one, run `npm run db:types` and commit `src/db/types.ts` with it.
````

- [ ] **Step 3: Start the database**

Run: `bash scripts/db-up.sh`
Expected: exit 0 and the container `treasury-db-1` is healthy. It may be running already.

- [ ] **Step 4: Write the scripts and the client**

File `scripts/migrate.mjs`:

````js
// Applies the migrations a database does not have yet. Run it as `npm run db:migrate`.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'

const PARTS = ['platform', 'access', 'books', 'import', 'files', 'assets', 'documents', 'tax', 'assistant']
const NAME = new RegExp(`^(\\d{4})(\\d\\d)(\\d\\d)(\\d\\d)(\\d\\d)(\\d\\d)_(?:${PARTS.join('|')})_[a-z0-9_]+\\.sql$`)
const RULE = `<YYYYMMDDHHMMSS>_<part>_<what>.sql: a real UTC time, a part out of ${PARTS.join(', ')}, and a-z, 0-9 and _`

// Any fixed number will do; it only has to be the same in every runner.
const LOCK = 7328783

/** @param {string} name */
function keepsRule(name) {
  const match = NAME.exec(name)
  if (!match) return false
  const [year, month, day, hour, minute, second] = match.slice(1)
  const time = `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`
  const date = new Date(time)
  return !Number.isNaN(date.getTime()) && date.toISOString() === time
}

/**
 * Opens a connection. Says where it tried and what to do when no server answers.
 * @param {string} address
 */
export async function connect(address) {
  const client = new pg.Client({ connectionString: address })
  try {
    await client.connect()
  } catch (error) {
    if (error instanceof pg.DatabaseError) throw error
    throw new Error(
      `no database server answers at ${client.host}:${client.port}; \`bash scripts/db-up.sh\` starts the development one`,
      { cause: error }
    )
  }
  return client
}

/**
 * @param {string} address
 * @param {string} [folder]
 */
export async function migrate(address, folder = process.env.MIGRATIONS_DIR || 'db/migrations') {
  const { database } = new pg.Client({ connectionString: address })
  if (!database?.startsWith('treasury')) {
    throw new Error(`refusing to migrate the database "${database}": its name does not start with "treasury"`)
  }

  const names = (await readdir(folder)).filter((name) => /\.sql$/i.test(name)).sort()
  const broken = names.filter((name) => !keepsRule(name))
  if (broken.length > 0) {
    throw new Error(`${broken.join(', ')}: a migration's name must be ${RULE}`)
  }

  const client = await connect(address)
  try {
    // Held until the connection closes, so a second runner waits here.
    await client.query('select pg_advisory_lock($1)', [LOCK])
    await client.query(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())'
    )
    const { rows } = await client.query('select name from schema_migrations')
    const applied = new Set(rows.map((row) => row.name))
    const pending = names.filter((name) => !applied.has(name))

    for (const name of pending) {
      const sql = await readFile(path.join(folder, name), 'utf8')
      try {
        await client.query('begin')
        await client.query(sql)
        await client.query('insert into schema_migrations (name) values ($1)', [name])
        await client.query('commit')
      } catch (error) {
        // A lost connection cannot roll back either, and must not hide which file failed.
        await client.query('rollback').catch(() => {})
        throw new Error(`${name}: ${error instanceof Error ? error.message : error}`, { cause: error })
      }
      console.log(`applied ${name}`)
    }
    if (pending.length === 0) console.log('no migration to apply')
  } finally {
    await client.end()
  }
}

if (import.meta.main) {
  try {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
    await migrate(process.env.DATABASE_URL)
  } catch (error) {
    console.error(`migrate: ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  }
}
````

File `scripts/db-admin.mjs`:

````js
// Creates and drops databases on the server DATABASE_URL names. As a command it knows only `reset`.
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { connect, migrate } from './migrate.mjs'

const DEVELOPMENT = 'treasury_dev'

/** The address of another database on the same server. @param {string} database */
function addressOf(database) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  const url = new URL(process.env.DATABASE_URL)
  url.pathname = `/${database}`
  return url.href
}

/** @param {string} address */
function databaseOf(address) {
  return new pg.Client({ connectionString: address }).database ?? ''
}

/** @param {string[]} statements */
async function onServer(...statements) {
  const client = await connect(addressOf('postgres'))
  try {
    for (const statement of statements) await client.query(statement)
  } finally {
    await client.end()
  }
}

/** Creates `<prefix>_<random>` and returns its address. @param {'treasury_check' | 'treasury_test'} prefix */
export async function createDatabase(prefix) {
  const name = `${prefix}_${randomBytes(6).toString('hex')}`
  await onServer(`create database ${pg.escapeIdentifier(name)}`)
  return addressOf(name)
}

/** Drops a database `createDatabase` made, and cuts what is still connected to it. @param {string} address */
export async function dropDatabase(address) {
  const name = databaseOf(address)
  if (!/^treasury_(check|test)_/.test(name)) {
    throw new Error(`refusing to drop the database "${name}": it is not one the checks or the tests made`)
  }
  await onServer(`drop database ${pg.escapeIdentifier(name)} with (force)`)
}

async function reset() {
  const address = process.env.DATABASE_URL
  if (!address) throw new Error('DATABASE_URL is not set')
  const name = databaseOf(address)
  if (name !== DEVELOPMENT) {
    throw new Error(`refusing to reset the database "${name}": only "${DEVELOPMENT}" may be reset`)
  }
  await onServer(`drop database if exists ${DEVELOPMENT} with (force)`, `create database ${DEVELOPMENT}`)
  await migrate(address)
}

if (import.meta.main) {
  try {
    if (process.argv[2] !== 'reset') throw new Error('usage: node scripts/db-admin.mjs reset')
    await reset()
  } catch (error) {
    console.error(`db-admin: ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  }
}
````

File `scripts/db-types.mjs`:

````js
// Writes src/db/types.ts from a throwaway database that holds exactly this checkout's migrations.
// Run it as `npm run db:types`.
import { spawnSync } from 'node:child_process'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { migrate } from './migrate.mjs'

const FILE = 'src/db/types.ts'

/** @param {string} address @param {string[]} command */
function run(address, ...command) {
  const env = { ...process.env, DATABASE_URL: address }
  const { status } = spawnSync('npx', ['--no-install', ...command], { stdio: 'inherit', env })
  if (status !== 0) throw new Error(`${command[0]} failed`)
}

try {
  const address = await createDatabase('treasury_check')
  try {
    await migrate(address)
    run(address, 'kysely-codegen', '--dialect', 'postgres', '--out-file', FILE)
    run(address, 'prettier', '--write', FILE)
  } finally {
    await dropDatabase(address)
  }
} catch (error) {
  console.error(`db-types: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
````

File `src/db/client.ts`:

````ts
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import 'server-only'
import type { DB } from './types'

export const db = new Kysely<DB>({
  dialect: new PostgresDialect({
    // Called on the first query, so a build or a page that reads nothing needs no database.
    pool: async () => {
      const connectionString = process.env.DATABASE_URL
      if (!connectionString) throw new Error('DATABASE_URL is not set')
      return new Pool({ connectionString })
    },
  }),
})
````

- [ ] **Step 5: Generate the types**

Run: `npm run db:types`
Expected: `no migration to apply`, then `src/db/types.ts` is written. It holds `export interface DB` with the one table `schema_migrations`. Commit it as written.

- [ ] **Step 6: Run the tests**

Run: `npm test`
Expected: every test of the four files passes.

- [ ] **Step 7: Show that the tests can fail**

Make each change below, run the named file with `bash scripts/with-env.sh npx vitest run <file>`, see the named test fail on its own assertion, and restore the file with `git diff` empty for it (commit first, or keep a copy):

| Change | File | Fails |
|---|---|---|
| in `migrate.mjs`, remove the line `await client.query('begin')` | `scripts/migrate.test.ts` | `a file and its record are one transaction` |
| in `migrate.mjs`, remove the `pg_advisory_lock` line | `scripts/migrate.test.ts` | `two runners at once…` |
| in `migrate.mjs`, make `keepsRule` return `match !== null` right after `NAME.exec` | `scripts/migrate.test.ts` | the malformed time and the day that does not exist |
| in `db-admin.mjs`, remove ` with (force)` from `dropDatabase` | `scripts/db-admin.test.ts` | `drops a database it created while a connection to it is open` |
| in `db-admin.mjs`, change the pattern to `/^treasury_(check\|test)/` | `scripts/db-admin.test.ts` | `refuses to drop treasury_checks` |
| in `with-env.sh`, replace `[ -n "${!name:-}" ] \|\| export` by `export` | `scripts/with-env.test.ts` | `keeps a variable the environment already holds…` |
| in `client.ts`, remove the line that throws; run this one with `PGPORT=1` in front, so that it cannot reach another server | `src/db/client.test.ts` | `throws on first use…` |

- [ ] **Step 8: Try the commands once**

Run: `npm run db:migrate`, then `npm run db:reset`
Expected: both print `no migration to apply` and exit 0.

Run: `bash scripts/with-env.sh bash -c 'psql "$DATABASE_URL" -Atc "select datname from pg_database order by 1"'`
Expected: `postgres`, `template0`, `template1` and `treasury_dev`. The `with (force)` trial of Step 7 leaves one `treasury_check_…` behind; drop what is left with `bash scripts/with-env.sh bash -c 'psql "$DATABASE_URL" -c "drop database treasury_check_<random>"'`.

- [ ] **Step 9: Lint and commit**

Run: `npx eslint . && npx prettier --check .`
Expected: exit 0.

```bash
git add --all && git status --short
git commit -m "feat: add the database scripts, the migration runner and the typed client (#3)"
```

### Task 3: Real-data guard

**Files:**
- Create: `scripts/check-real-data.mjs`
- Create: `tests/fixtures/README.md`
- Test: `scripts/check-real-data.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: cheapest
- Consumes: the test setup of Tasks 1 and 2 (`bash scripts/with-env.sh npx vitest run <file>`).
- Produces: `node scripts/check-real-data.mjs` and `node scripts/check-real-data.mjs --commits <range>`: exit 0 when nothing offends, 1 with one line `<path>: <rule>` per offending path. It exports `brokenRule(file: string): string | undefined`.

- [ ] **Step 1: Write the test**

File `scripts/check-real-data.test.ts`:

````ts
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { brokenRule } from './check-real-data.mjs'

test.each([
  'NewMF1/readme.md',
  'tests/fixtures/newmf-copy/a.txt',
  'docs/NEWMF.md',
  'ledger.dbf',
  'src/LEDGER.DBF',
  'exports/2026.csv',
  'public/scan.jpg',
  'public/deed.PDF',
  'backup.tar.gz',
  'data/.db',
  'dump.sql',
  'db/dump.SQL',
  'db/migrations.sql',
  'src/components/logo.png',
  'photo.webp',
])('%s offends', (file) => {
  expect(brokenRule(file)).toEqual(expect.any(String))
})

test.each([
  'src/app/page.tsx',
  'docs/about-newmf.md',
  'db/migrations/20260101000000_platform_first.sql',
  'tests/fixtures/invented.csv',
  'tests/fixtures/invented.dbf',
  'tests/fixtures/invented.sql',
  'tests/fixtures/invented.png',
  'public/logo.png',
  'src/app/icon.png',
  'src/app/favicon.ico',
  'src/csv',
  'Dockerfile',
])('%s is allowed', (file) => {
  expect(brokenRule(file)).toBeUndefined()
})

describe('on a repository', () => {
  let repository: string

  function git(...args: string[]) {
    const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false']
    const { status, stdout, stderr } = spawnSync('git', [...identity, ...args], { cwd: repository, encoding: 'utf8' })
    if (status !== 0) throw new Error(stderr)
    return stdout.trim()
  }

  async function add(file: string) {
    await mkdir(path.dirname(path.join(repository, file)), { recursive: true })
    await writeFile(path.join(repository, file), 'invented')
    git('add', '--force', file)
  }

  function guard(...args: string[]) {
    const script = path.resolve('scripts/check-real-data.mjs')
    return spawnSync('node', [script, ...args], { cwd: repository, encoding: 'utf8' })
  }

  beforeEach(async () => {
    repository = await mkdtemp(path.join(tmpdir(), 'treasury-guard-'))
    git('init', '--quiet', '--initial-branch=main')
    await add('readme.md')
    git('commit', '--quiet', '--message=first')
    git('tag', 'start')
  })

  afterEach(() => rm(repository, { recursive: true }))

  test('passes when nothing offends', () => {
    expect(guard()).toMatchObject({ status: 0, stderr: '' })
    expect(guard('--commits', 'start..HEAD')).toMatchObject({ status: 0, stderr: '' })
  })

  test('names every tracked path that offends, one with a letter outside ASCII included', async () => {
    await add('dump.sql')
    await add('scans/akta-é.pdf')
    const { status, stderr } = guard()
    expect(status).toBe(1)
    expect(stderr).toContain('dump.sql: ')
    expect(stderr).toContain('scans/akta-é.pdf: ')
  })

  test('a path added in one commit and removed in the next offends', async () => {
    await add('a.txt')
    await add('scan-é.pdf')
    git('commit', '--quiet', '--message=add')
    git('rm', '--quiet', 'scan-é.pdf')
    git('commit', '--quiet', '--message=remove')

    expect(guard().status).toBe(0)
    const { status, stderr } = guard('--commits', 'start..HEAD')
    expect(status).toBe(1)
    expect(stderr).toMatch(/^scan-é\.pdf: /)
  })

  test('a renamed path offends under its new name', async () => {
    git('mv', 'readme.md', 'readme.bak')
    git('commit', '--quiet', '--message=rename')
    expect(guard('--commits', 'start..HEAD').stderr).toMatch(/^readme\.bak: /)
  })

  test('a path that only a merge commit added offends', async () => {
    git('switch', '--quiet', '--create', 'side')
    await add('side.txt')
    git('commit', '--quiet', '--message=side')
    git('switch', '--quiet', 'main')
    await add('main.txt')
    git('commit', '--quiet', '--message=main')
    git('merge', '--quiet', '--no-commit', 'side')
    await add('export.csv')
    git('commit', '--quiet', '--message=merge')

    const { status, stderr } = guard('--commits', 'start..HEAD')
    expect(status).toBe(1)
    expect(stderr).toMatch(/^export\.csv: /)
  })

  test('a commit that only removes an offending path passes', async () => {
    await add('export.csv')
    git('commit', '--quiet', '--message=add')
    git('tag', 'added')
    git('rm', '--quiet', 'export.csv')
    git('commit', '--quiet', '--message=remove')
    expect(guard('--commits', 'added..HEAD')).toMatchObject({ status: 0, stderr: '' })
  })

  test.each([[['--commits']], [['--commits', 'no-such-ref..HEAD']], [['--other']]])('%j fails', (args) => {
    expect(guard(...args).status).not.toBe(0)
  })
})
````

- [ ] **Step 2: Write a stub and see the tests fail on their assertions**

```js
export function brokenRule() {}
```

Run: `bash scripts/with-env.sh npx vitest run scripts/check-real-data.test.ts`
Expected: FAIL: every `… offends` case with `expected undefined to deeply equal Any<String>`, and the repository cases with `expected +0 to be 1`.

- [ ] **Step 3: Write the guard and the note on fixtures**

File `scripts/check-real-data.mjs`:

````js
// Fails when git tracks a path that looks like real data: the old books, exports, scans, dumps.
//   node scripts/check-real-data.mjs                     every tracked path
//   node scripts/check-real-data.mjs --commits <range>   every path the commits in the range added, changed or renamed
// It judges paths, never contents: that tests/fixtures/ holds invented data only is for people and reviews.
import { execFileSync } from 'node:child_process'

const DATA = new Set(
  [
    '.dbf .dat .ntx .mem .dez .mdb .accdb',
    '.csv .tsv .xls .xlsx .ods',
    '.pdf .jpg .jpeg .heic .tif .tiff .bmp .gif',
    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db',
  ].flatMap((extensions) => extensions.split(' '))
)
const IMAGES = new Set(['.png', '.webp', '.ico'])

/**
 * The rule a path breaks, or undefined when it may be tracked.
 * @param {string} file
 */
export function brokenRule(file) {
  /** @param {string[]} folders */
  const inside = (...folders) => folders.some((folder) => file.startsWith(folder))
  const extension = /\.[^./]*$/.exec(file)?.[0].toLowerCase() ?? ''

  if (file.split('/').some((segment) => segment.toLowerCase().startsWith('newmf'))) {
    return 'the old books are never tracked'
  }
  if (DATA.has(extension) && !inside('tests/fixtures/')) {
    return `a ${extension} file may be tracked only in tests/fixtures/`
  }
  if (extension === '.sql' && !inside('db/migrations/', 'tests/fixtures/')) {
    return 'an .sql file may be tracked only in db/migrations/ and tests/fixtures/'
  }
  if (IMAGES.has(extension) && !inside('public/', 'src/app/', 'tests/fixtures/')) {
    return `a ${extension} file may be tracked only in public/, src/app/ and tests/fixtures/`
  }
}

/** @param {string[]} args */
function listedBy(...args) {
  // -z: without it git quotes a path that holds a letter outside ASCII, and its extension is no longer seen.
  const output = execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1024 ** 3 })
  return [...new Set(output.split('\0').filter(Boolean))]
}

if (import.meta.main) {
  const [option, range, ...rest] = process.argv.slice(2)
  if (option !== undefined && (option !== '--commits' || !range || rest.length > 0)) {
    console.error('usage: node scripts/check-real-data.mjs [--commits <range>]')
    process.exit(2)
  }

  const files = option
    ? // -m: without it a merge commit lists nothing. --format=: without it the first path is glued to a header.
      listedBy('log', '-m', '-z', '--format=', '--diff-filter=ACMR', '--name-only', range)
    : listedBy('ls-files', '-z')

  for (const file of files) {
    const rule = brokenRule(file)
    if (rule) {
      console.error(`${file}: ${rule}`)
      process.exitCode = 1
    }
  }
}
````

File `tests/fixtures/README.md`:

````markdown
# Fixtures

Test data, all of it invented. No real name, figure, scan or export goes in here: the repository is public, and
`scripts/check-real-data.mjs` cannot tell invented data from real data.
````

- [ ] **Step 4: Run the test again**

Run: `bash scripts/with-env.sh npx vitest run scripts/check-real-data.test.ts`
Expected: PASS.

- [ ] **Step 5: Show that the three options of `git log` and `-z` matter**

Remove each in turn from `scripts/check-real-data.mjs`, run the file, see the named test fail, restore: `'-m'` → `a path that only a merge commit added offends`; `'--diff-filter=ACMR'` → `a commit that only removes an offending path passes`; `'-z'` of `ls-files` → `names every tracked path that offends…`.

- [ ] **Step 6: Run the guard on this repository, lint, commit**

Run: `node scripts/check-real-data.mjs && node scripts/check-real-data.mjs --commits origin/main..HEAD && npx eslint scripts tests && npx prettier --check scripts tests`
Expected: exit 0.

```bash
git add --all && git status --short
git commit -m "feat: add the real-data guard (#3)"
```

### Task 4: The UI kit and the three languages

**Files:**
- Create: `src/components/catalyst/alert.tsx`
- Create: `src/components/catalyst/auth-layout.tsx`
- Create: `src/components/catalyst/avatar.tsx`
- Create: `src/components/catalyst/badge.tsx`
- Create: `src/components/catalyst/button.tsx`
- Create: `src/components/catalyst/checkbox.tsx`
- Create: `src/components/catalyst/combobox.tsx`
- Create: `src/components/catalyst/description-list.tsx`
- Create: `src/components/catalyst/dialog.tsx`
- Create: `src/components/catalyst/divider.tsx`
- Create: `src/components/catalyst/dropdown.tsx`
- Create: `src/components/catalyst/fieldset.tsx`
- Create: `src/components/catalyst/heading.tsx`
- Create: `src/components/catalyst/input.tsx`
- Create: `src/components/catalyst/link.tsx`
- Create: `src/components/catalyst/listbox.tsx`
- Create: `src/components/catalyst/navbar.tsx`
- Create: `src/components/catalyst/pagination.tsx`
- Create: `src/components/catalyst/radio.tsx`
- Create: `src/components/catalyst/select.tsx`
- Create: `src/components/catalyst/sidebar-layout.tsx`
- Create: `src/components/catalyst/sidebar.tsx`
- Create: `src/components/catalyst/stacked-layout.tsx`
- Create: `src/components/catalyst/switch.tsx`
- Create: `src/components/catalyst/table.tsx`
- Create: `src/components/catalyst/text.tsx`
- Create: `src/components/catalyst/textarea.tsx`
- Create: `src/components/catalyst/README.md`
- Create: `src/i18n/locales.ts`
- Create: `src/i18n/messages.ts`
- Create: `src/i18n/request.ts`
- Create: `src/i18n/actions.ts`
- Create: `messages/id/common.json`
- Create: `messages/en/common.json`
- Create: `messages/zh/common.json`
- Test: `src/i18n/messages.test.ts`
- Test: `src/i18n/language.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: the test setup of Tasks 1 and 2.
- Produces: `src/i18n/locales.ts`: `locales`, `type Locale`, `defaultLocale`, `localeCookie`, `localeNames`, `htmlLang`, `isLocale(value): value is Locale`. `src/i18n/messages.ts`: `loadMessages(locale)`. `src/i18n/request.ts`: the next-intl request config. `src/i18n/actions.ts`: the server action `setLocale(value: string)`. The namespace `common` with the keys `appName`, `nav.home`, `nav.households`, `nav.books`, `nav.assets`, `nav.tax`, `nav.assistant`, `nav.open`, `nav.close`, `notAvailableYet`, `language`. The kit's components at `@/components/catalyst/<name>`.

- [ ] **Step 1: Copy the kit's components**

The dispatch names the kit's archive. Unpack it into a new empty folder outside the checkout and call the folder that holds `typescript/` and `demo/` `$KIT`. Never copy the archive or anything else of the demo project into the checkout.

```bash
mkdir -p src/components/catalyst
cp "$KIT"/typescript/*.tsx src/components/catalyst/
cp "$KIT"/demo/typescript/src/components/link.tsx "$KIT"/demo/typescript/src/components/sidebar-layout.tsx src/components/catalyst/
ls src/components/catalyst/*.tsx | wc -l
```

Expected: `27`

- [ ] **Step 2: Take the two labels of the menu button from the screen text files**

Save this as a file outside the checkout and apply it with `git apply <file>`:

````diff
--- a/src/components/catalyst/sidebar-layout.tsx
+++ b/src/components/catalyst/sidebar-layout.tsx
@@ -4,2 +4,3 @@
 import { motion } from 'motion/react'
+import { useTranslations } from 'next-intl'
 import React, { useState } from 'react'
@@ -24,2 +25,4 @@
 function MobileSidebar({ open, close, children }: React.PropsWithChildren<{ open: boolean; close: () => void }>) {
+  let t = useTranslations('common')
+
   return (
@@ -36,3 +39,3 @@
           <div className="-mb-3 px-4 pt-3">
-            <Headless.CloseButton as={NavbarItem} aria-label="Close navigation">
+            <Headless.CloseButton as={NavbarItem} aria-label={t('nav.close')}>
               <CloseMenuIcon />
@@ -52,2 +55,3 @@
 }: React.PropsWithChildren<{ navbar: React.ReactNode; sidebar: React.ReactNode }>) {
+  let t = useTranslations('common')
   let [showSidebar, setShowSidebar] = useState(false)
@@ -69,3 +73,3 @@
         <div className="py-2.5">
-          <NavbarItem onClick={() => setShowSidebar(true)} aria-label="Open navigation">
+          <NavbarItem onClick={() => setShowSidebar(true)} aria-label={t('nav.open')}>
             <OpenMenuIcon />
````

- [ ] **Step 3: Write the kit's note and the screen text**

File `src/components/catalyst/README.md`:

````markdown
# Catalyst

These components come from [Catalyst](https://catalyst.tailwindui.com), the Tailwind Plus UI kit, and are used under
the [Tailwind Plus license](https://tailwindcss.com/plus/license).

They are kept as the kit ships them. A file is edited for one reason only: to take a text built into it from the screen
text files, so that it shows in every language. These files differ from the kit's `typescript/` folder:

| File                 | Differs because                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `link.tsx`           | Taken from the kit's demo project: the version for the Next.js router.                                                                                                                      |
| `sidebar-layout.tsx` | Taken from the kit's demo project, which fixes the sidebar while the page scrolls. The two labels of the menu button come from the screen text files (`nav.open`, `nav.close` in `common`). |
````

File `messages/id/common.json`:

````json
{
  "appName": "Treasury",
  "nav": {
    "home": "Beranda",
    "households": "Rumah tangga",
    "books": "Pembukuan",
    "assets": "Aset",
    "tax": "Pajak",
    "assistant": "Asisten",
    "open": "Buka navigasi",
    "close": "Tutup navigasi"
  },
  "notAvailableYet": "Belum tersedia",
  "language": "Bahasa"
}
````

File `messages/en/common.json`:

````json
{
  "appName": "Treasury",
  "nav": {
    "home": "Home",
    "households": "Households",
    "books": "Books",
    "assets": "Assets",
    "tax": "Tax",
    "assistant": "Assistant",
    "open": "Open navigation",
    "close": "Close navigation"
  },
  "notAvailableYet": "Not available yet",
  "language": "Language"
}
````

File `messages/zh/common.json`:

````json
{
  "appName": "Treasury",
  "nav": {
    "home": "首页",
    "households": "家庭",
    "books": "账簿",
    "assets": "资产",
    "tax": "税务",
    "assistant": "助手",
    "open": "打开导航",
    "close": "关闭导航"
  },
  "notAvailableYet": "尚未开放",
  "language": "语言"
}
````

- [ ] **Step 4: Write the tests**

File `src/i18n/messages.test.ts`:

````ts
import { expect, test } from 'vitest'
import { locales } from './locales'
import { loadMessages } from './messages'

/** `common`, `common.nav`, `common.nav.home`, … */
function keysOf(value: unknown, prefix: string): string[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inner]) => {
    const name = prefix ? `${prefix}.${key}` : key
    return [name, ...keysOf(inner, name)]
  })
}

function missingKeys(messages: Record<string, unknown>) {
  const keys = Object.entries(messages).map(([locale, content]) => [locale, new Set(keysOf(content, ''))] as const)
  const all = new Set(keys.flatMap(([, own]) => [...own]))
  return keys.flatMap(([locale, own]) => [...all].filter((key) => !own.has(key)).map((key) => `${locale}: ${key}`))
}

test('names a key and a namespace that one language lacks', () => {
  const id = { common: { nav: { home: 'a', books: 'b' } }, tax: {} }
  const en = { common: { nav: { home: 'a' } } }
  expect(missingKeys({ id, en })).toEqual(['en: common.nav.books', 'en: tax'])
})

test('the languages hold the same namespaces with the same keys', async () => {
  const messages = await Promise.all(locales.map(async (locale) => [locale, await loadMessages(locale)] as const))
  expect(missingKeys(Object.fromEntries(messages))).toEqual([])
})
````

File `src/i18n/language.test.ts`:

````ts
import { beforeEach, expect, test, vi } from 'vitest'
import { setLocale } from './actions'
import request from './request'

const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => jar }))
// Outside a server component next-intl exports a stand-in that throws; the real one returns its argument.
vi.mock('next-intl/server', () => ({ getRequestConfig: (config: unknown) => config }))

const shown = () => request({ requestLocale: Promise.resolve(undefined) })

beforeEach(() => vi.resetAllMocks())

test.each([undefined, '', 'fr', 'EN'])('the cookie %j gives Indonesian', async (value) => {
  jar.get.mockReturnValue(value === undefined ? undefined : { value })
  expect(await shown()).toMatchObject({ locale: 'id', messages: { common: { nav: { home: 'Beranda' } } } })
})

test('the cookie zh gives Chinese', async () => {
  jar.get.mockReturnValue({ value: 'zh' })
  expect(await shown()).toMatchObject({ locale: 'zh', messages: { common: { nav: { home: '首页' } } } })
  expect(jar.get).toHaveBeenCalledWith('locale')
})

test('setLocale remembers one of the three languages for a year', async () => {
  await setLocale('en')
  expect(jar.set).toHaveBeenCalledExactlyOnceWith('locale', 'en', { maxAge: 31_536_000, sameSite: 'lax', path: '/' })
})

test.each(['fr', '', 'EN'])('setLocale ignores %j', async (value) => {
  await setLocale(value)
  expect(jar.set).not.toHaveBeenCalled()
})
````

- [ ] **Step 5: Write the language code**

File `src/i18n/locales.ts`:

````ts
export const locales = ['id', 'en', 'zh'] as const
export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'id'
export const localeCookie = 'locale'

/** Each language named in itself: the same on every screen, so not screen text. */
export const localeNames: Record<Locale, string> = { id: 'Bahasa Indonesia', en: 'English', zh: '简体中文' }

/** The value of `<html lang>`. */
export const htmlLang: Record<Locale, string> = { id: 'id', en: 'en', zh: 'zh-Hans' }

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value)
}

declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale
  }
}
````

File `src/i18n/messages.ts`:

````ts
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Locale } from './locales'

const folder = path.join(process.cwd(), 'messages')

/** Every namespace of one language: the content of each messages/<language>/<namespace>.json under its name. */
export async function loadMessages(locale: Locale): Promise<Record<string, Record<string, unknown>>> {
  const files = (await readdir(path.join(folder, locale))).filter((file) => file.endsWith('.json'))
  const entries = files.map(async (file) => [
    path.basename(file, '.json'),
    JSON.parse(await readFile(path.join(folder, locale, file), 'utf8')),
  ])
  return Object.fromEntries(await Promise.all(entries))
}
````

File `src/i18n/request.ts`:

````ts
import { getRequestConfig } from 'next-intl/server'
import { cookies } from 'next/headers'
import { defaultLocale, isLocale, localeCookie } from './locales'
import { loadMessages } from './messages'

export default getRequestConfig(async () => {
  const chosen = (await cookies()).get(localeCookie)?.value
  const locale = isLocale(chosen) ? chosen : defaultLocale

  return { locale, messages: await loadMessages(locale) }
})
````

File `src/i18n/actions.ts`:

````ts
'use server'

import { cookies } from 'next/headers'
import { isLocale, localeCookie } from './locales'

const YEAR = 60 * 60 * 24 * 365

/** Remembers the language. Setting a cookie in a server action makes Next.js render the open page again. */
export async function setLocale(value: string) {
  if (!isLocale(value)) return
  const store = await cookies()
  store.set(localeCookie, value, { maxAge: YEAR, sameSite: 'lax', path: '/' })
}
````

- [ ] **Step 6: Run the tests**

Run: `bash scripts/with-env.sh npx vitest run src/i18n`
Expected: PASS.

- [ ] **Step 7: Show that the tests can fail**

Make each change, run `bash scripts/with-env.sh npx vitest run src/i18n`, see the named test fail, restore: remove `"tax"` from `messages/en/common.json` → the parity test names `en: common.nav.tax`; in `actions.ts` remove the `isLocale` line → `setLocale ignores …`; in `request.ts` use `chosen ?? defaultLocale` as the language → `the cookie "fr" gives Indonesian`.

- [ ] **Step 8: Lint and commit**

Run: `npx eslint src && npx prettier --check src messages`
Expected: exit 0, no kit file reported. The kit's files are never reformatted.

```bash
git add --all && git status --short
git commit -m "feat: add the Catalyst components and the three languages (#3)"
```

### Task 5: The app shell, its pages and the browser test

**Files:**
- Create: `src/app/layout.tsx`
- Create: `src/app/(app)/layout.tsx`
- Create: `src/app/(app)/page.tsx`
- Create: `src/app/(app)/households/page.tsx`
- Create: `src/app/(app)/books/page.tsx`
- Create: `src/app/(app)/assets/page.tsx`
- Create: `src/app/(app)/tax/page.tsx`
- Create: `src/app/(app)/assistant/page.tsx`
- Create: `src/components/ui/app-shell.tsx`
- Create: `src/components/ui/current-entry.ts`
- Create: `src/components/ui/language-switcher.tsx`
- Create: `src/components/ui/page-header.tsx`
- Create: `src/components/ui/empty-state.tsx`
- Create: `scripts/e2e.mjs`
- Create: `playwright.config.ts`
- Test: `src/components/ui/current-entry.test.ts`
- Test: `src/app/no-api.test.ts`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1, 2, 4
- Model: standard
- Consumes: from Task 2 `createDatabase`, `dropDatabase`, `migrate`; from Task 4 the kit's `sidebar`, `sidebar-layout`, `select`, `heading` and `text`, everything `src/i18n/` exports, and the keys of `common`; from Task 1 the scripts `build` and `test:e2e`.
- Produces: `AppShell` (takes `entries: Entry[]` and wraps the page) with `Entry = { href: string; label: string }`, `PageHeader` (takes `title`), `EmptyState` (wraps a text), `LanguageSwitcher`, `isCurrentEntry(href, pathname): boolean`. `npm run test:e2e` builds the app and runs Playwright against it on a database and a port of its own.

- [ ] **Step 1: Write the unit tests**

File `src/components/ui/current-entry.test.ts`:

````ts
import { expect, test } from 'vitest'
import { isCurrentEntry } from './current-entry'

test.each([
  ['/books', '/books', true],
  ['/books', '/books/2026/12', true],
  ['/books', '/bookshelf', false],
  ['/books', '/', false],
  ['/', '/', true],
  ['/', '/books', false],
])('the entry %s on the page %s: %s', (href, pathname, current) => {
  expect(isCurrentEntry(href, pathname)).toBe(current)
})
````

File `src/app/no-api.test.ts`:

````ts
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { expect, test } from 'vitest'

/** Treasury has no API: a route may only send a stored file or the assistant's answer, from src/app/direct/. */
const forbidden = (files: string[]) =>
  files.filter((file) => /(^|\/)route\.(ts|tsx|js|jsx)$/.test(file) && !file.startsWith('direct/'))

test('tells a route outside direct/ from one inside it and from other files', () => {
  const allowed = ['direct/files/[id]/route.ts', '(app)/route/page.tsx', '(app)/my-route.ts']
  const offending = ['route.ts', 'api/books/route.js', '(app)/books/route.tsx', '(app)/direct/route.jsx']
  expect(forbidden([...allowed, ...offending])).toEqual(offending)
})

test('no route exists outside src/app/direct/', async () => {
  expect(forbidden(await readdir('src/app', { recursive: true }))).toEqual([])
})

test.each(['pages', 'src/pages'])('there is no %s folder, the older way to make an endpoint', (folder) => {
  expect(existsSync(folder)).toBe(false)
})
````

- [ ] **Step 2: See the sidebar test fail on its assertions**

Write `src/components/ui/current-entry.ts` first as `export function isCurrentEntry(href: string, pathname: string) { return pathname.startsWith(href) }` and run `bash scripts/with-env.sh npx vitest run src/components/ui src/app`.
Expected: FAIL for `/books` on `/bookshelf` and for `/` on `/books`.

- [ ] **Step 3: Write the components**

File `src/components/ui/current-entry.ts`:

````ts
/** Whether a sidebar entry is the open page's: its own page or one below it, and home on `/` only. */
export function isCurrentEntry(href: string, pathname: string) {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))
}
````

File `src/components/ui/page-header.tsx`:

````tsx
import { Heading } from '@/components/catalyst/heading'

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="border-b border-zinc-950/10 pb-6 dark:border-white/10">
      <Heading>{title}</Heading>
    </header>
  )
}
````

File `src/components/ui/empty-state.tsx`:

````tsx
import { Text } from '@/components/catalyst/text'

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-8 rounded-lg border border-dashed border-zinc-950/15 px-6 py-16 text-center dark:border-white/15">
      <Text>{children}</Text>
    </div>
  )
}
````

File `src/components/ui/language-switcher.tsx`:

````tsx
'use client'

import { Select } from '@/components/catalyst/select'
import { setLocale } from '@/i18n/actions'
import { htmlLang, localeNames, locales, type Locale } from '@/i18n/locales'
import { useLocale, useTranslations } from 'next-intl'
import { startTransition, useOptimistic } from 'react'

export function LanguageSwitcher() {
  const t = useTranslations('common')
  const [shown, show] = useOptimistic(useLocale())

  function choose(locale: Locale) {
    startTransition(async () => {
      show(locale)
      await setLocale(locale)
    })
  }

  return (
    <Select aria-label={t('language')} value={shown} onChange={(event) => choose(event.target.value as Locale)}>
      {locales.map((locale) => (
        <option key={locale} value={locale} lang={htmlLang[locale]}>
          {localeNames[locale]}
        </option>
      ))}
    </Select>
  )
}
````

File `src/components/ui/app-shell.tsx`:

````tsx
'use client'

import {
  Sidebar,
  SidebarBody,
  SidebarFooter,
  SidebarHeader,
  SidebarItem,
  SidebarLabel,
  SidebarSection,
} from '@/components/catalyst/sidebar'
import { SidebarLayout } from '@/components/catalyst/sidebar-layout'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { isCurrentEntry } from './current-entry'
import { LanguageSwitcher } from './language-switcher'

export type Entry = { href: string; label: string }

export function AppShell({ entries, children }: { entries: Entry[]; children: React.ReactNode }) {
  const t = useTranslations('common')
  const pathname = usePathname()

  return (
    <SidebarLayout
      navbar={<span className="font-semibold">{t('appName')}</span>}
      sidebar={
        <Sidebar>
          <SidebarHeader>
            <span className="px-2 py-1 font-semibold">{t('appName')}</span>
          </SidebarHeader>
          <SidebarBody>
            <SidebarSection>
              {entries.map(({ href, label }) => {
                const current = isCurrentEntry(href, pathname)
                return (
                  <SidebarItem key={href} href={href} current={current} aria-current={current ? 'page' : undefined}>
                    <SidebarLabel>{label}</SidebarLabel>
                  </SidebarItem>
                )
              })}
            </SidebarSection>
          </SidebarBody>
          <SidebarFooter>
            <LanguageSwitcher />
          </SidebarFooter>
        </Sidebar>
      }
    >
      {children}
    </SidebarLayout>
  )
}
````

- [ ] **Step 4: Write the layouts and the pages**

File `src/app/layout.tsx`:

````tsx
import { htmlLang } from '@/i18n/locales'
import '@/styles/tailwind.css'
import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getTranslations } from 'next-intl/server'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common')
  return { title: t('appName') }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={htmlLang[await getLocale()]}
      className="text-zinc-950 antialiased lg:bg-zinc-100 dark:bg-zinc-900 dark:text-white dark:lg:bg-zinc-950"
    >
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  )
}
````

File `src/app/(app)/layout.tsx`:

````tsx
import { AppShell } from '@/components/ui/app-shell'
import { getTranslations } from 'next-intl/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations('common')

  return (
    <AppShell
      entries={[
        { href: '/', label: t('nav.home') },
        { href: '/households', label: t('nav.households') },
        { href: '/books', label: t('nav.books') },
        { href: '/assets', label: t('nav.assets') },
        { href: '/tax', label: t('nav.tax') },
        { href: '/assistant', label: t('nav.assistant') },
      ]}
    >
      {children}
    </AppShell>
  )
}
````

File `src/app/(app)/page.tsx`:

````tsx
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function HomePage() {
  const t = await getTranslations('common')

  return <PageHeader title={t('appName')} />
}
````

File `src/app/(app)/households/page.tsx`:

````tsx
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function HouseholdsPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.households')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}
````

File `src/app/(app)/books/page.tsx`:

````tsx
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function BooksPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.books')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}
````

File `src/app/(app)/assets/page.tsx`:

````tsx
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function AssetsPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.assets')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}
````

File `src/app/(app)/tax/page.tsx`:

````tsx
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function TaxPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.tax')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}
````

File `src/app/(app)/assistant/page.tsx`:

````tsx
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function AssistantPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.assistant')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}
````

- [ ] **Step 5: Run the unit tests and the type check**

Run: `bash scripts/with-env.sh npx vitest run src/components/ui src/app`
Expected: PASS.

To see the rule on routes fail: create `src/app/api/route.ts` with `export {}`, run the same command, see `no route exists outside src/app/direct/` fail and name `api/route.ts`, then delete the folder `src/app/api`.

Run: `npm run typecheck`
Expected: exit 0. It covers the files of the earlier tasks as well, for the first time.

- [ ] **Step 6: Write the browser test and its runner**

File `tests/e2e/shell.spec.ts`:

````ts
import { expect, test, type Page } from '@playwright/test'

const entries = (page: Page) => page.getByRole('navigation').getByRole('link')

test('starts in Indonesian and follows the language a member picks', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'id')
  await expect(entries(page)).toHaveText(['Beranda', 'Rumah tangga', 'Pembukuan', 'Aset', 'Pajak', 'Asisten'])
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treasury')

  await page.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(entries(page)).toHaveText(['Home', 'Households', 'Books', 'Assets', 'Tax', 'Assistant'])

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
})

test('a placeholder page says it is not available yet and marks its entry', async ({ page }) => {
  await page.goto('/books')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pembukuan')
  await expect(page.getByText('Belum tersedia')).toBeVisible()
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Pembukuan')
})

test('on a phone the menu button opens the navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(entries(page)).toHaveCount(0)

  await page.getByRole('button', { name: 'Buka navigasi' }).click()
  await expect(page.getByRole('button', { name: 'Tutup navigasi' })).toBeVisible()
  await entries(page).filter({ hasText: 'Pembukuan' }).click()
  await expect(page).toHaveURL('/books')
  await expect(entries(page)).toHaveCount(0)
})
````

File `playwright.config.ts`:

````ts
import { defineConfig, devices } from '@playwright/test'

// Started by scripts/e2e.mjs, which makes the database and the build and picks the port.
const baseURL = `http://127.0.0.1:${process.env.PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: { command: 'npx next start --hostname 127.0.0.1', url: baseURL, timeout: 120_000 },
})
````

File `scripts/e2e.mjs`:

````js
// Builds the app and runs the browser tests against it, on a database and a port of their own.
// Run it as `npm run test:e2e`; arguments go to Playwright.
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { migrate } from './migrate.mjs'

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (!address || typeof address === 'string') throw new Error('no free port')
  return String(address.port)
}

/** @param {NodeJS.ProcessEnv} env @param {string} command @param {string[]} args */
function run(env, command, ...args) {
  const { status } = spawnSync(command, args, { stdio: 'inherit', env })
  if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed`)
}

try {
  const address = await createDatabase('treasury_test')
  try {
    await migrate(address)
    const env = { ...process.env, DATABASE_URL: address }
    run(env, 'npm', 'run', 'build')
    run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
  } finally {
    await dropDatabase(address)
  }
} catch (error) {
  console.error(`e2e: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
````

- [ ] **Step 7: Run the browser test**

Run: `npx playwright install chromium`, then `npm run test:e2e`
Expected: the build lists the routes `/`, `/assets`, `/assistant`, `/books`, `/households`, `/tax`, and 3 browser tests pass. The build takes about a minute on a busy machine.

- [ ] **Step 8: Show that the browser test can fail**

In `src/components/ui/language-switcher.tsx` remove the line `await setLocale(locale)`, run `npm run test:e2e -- -g "starts in Indonesian"`, see it fail on `lang` being `en`, restore the line.

- [ ] **Step 9: Lint and commit**

Run: `npx eslint . && npx prettier --check .`
Expected: exit 0.

```bash
git add --all && git status --short
git commit -m "feat: add the app shell with its pages and the browser test (#3)"
```

### Task 6: The one check, CI and the notes for developers

**Files:**
- Create: `scripts/check.sh`
- Create: `.github/workflows/ci.yml`
- Create: `docs/development.md`
- Modify: `.pitcall/config.json`

**Interfaces:**
- Depends: 1, 2, 3, 4, 5
- Model: standard
- Consumes: the npm scripts of Task 1; `scripts/with-env.sh`, `scripts/db-types.mjs` and `scripts/db-up.sh` of Task 2; `scripts/check-real-data.mjs` with `--commits` of Task 3; `scripts/e2e.mjs` of Task 5.
- Produces: `npm run check`; the workflow job `ci`, which `required_check` names.

- [ ] **Step 1: Write the check**

File `scripts/check.sh`:

````bash
#!/usr/bin/env bash
# Every check a change must pass, in order; stops at the first that fails. Run it as `npm run check`.
set -euo pipefail
cd "$(dirname "$0")/.."

wanted=$(cut -d. -f1 .nvmrc)
running=$(node -p 'process.versions.node.split(".")[0]')
if [ "$running" != "$wanted" ]; then
  echo "check: warning: this is Node $running, CI uses Node $wanted (.nvmrc)" >&2
fi

step() {
  printf '\n== %s\n' "$*"
  "$@"
}

# npm writes node_modules/.package-lock.json at the end of an install.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  step npm ci
fi

step node scripts/check-real-data.mjs
step npm run lint
step npm run db:types
changed=$(git status --porcelain -- src/db/types.ts)
if [ -n "$changed" ]; then
  echo 'check: src/db/types.ts was stale: run `npm run db:types` and commit the result' >&2
  exit 1
fi
step npm run typecheck
step npm test
step npx playwright install chromium
step npm run test:e2e
````

- [ ] **Step 2: See it stop at stale types**

Create `db/migrations/20260101000000_platform_trial.sql` with `create table trial (id int);` and run `npm run check`.
Expected: a first line that warns about the Node version when it is not 26; the guard and the lint pass; then it stops after `db:types` with the line that starts `check: src/db/types.ts was stale` and exits 1.

Delete the trial migration, run `git checkout -- src/db/types.ts`, and see that `git status --short` lists `scripts/check.sh` only.

- [ ] **Step 3: Write the workflow**

File `.github/workflows/ci.yml`:

````yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

# An older run is cancelled only for a pull request. Every run on main has a group of its own, because GitHub drops a
# waiting run of a group when a newer one arrives, and each push to main must get its secret scan.
concurrency:
  group: ci-${{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    services:
      postgres:
        image: postgres:19
        env:
          # A throwaway server that lives as long as this job: the password guards nothing.
          POSTGRES_PASSWORD: throwaway
          POSTGRES_DB: treasury_ci
        ports:
          - 5432/tcp
        options: >-
          --health-cmd "pg_isready --host=127.0.0.1 --username=postgres"
          --health-interval 2s
          --health-timeout 5s
          --health-retries 60
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run check
        env:
          DATABASE_URL: postgres://postgres:throwaway@127.0.0.1:${{ job.services.postgres.ports['5432'] }}/treasury_ci

  secrets:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    env:
      RANGE: ${{ github.event.pull_request.base.sha || github.event.before }}..${{ github.event.pull_request.head.sha || github.sha }}
      GITLEAKS_VERSION: 8.30.1
      GITLEAKS_SHA256: 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          package-manager-cache: false
      - name: gitleaks
        # -m: without it a secret typed while resolving a merge is not seen. --redact: these logs are public.
        run: |
          curl --fail --silent --show-error --location --output "$RUNNER_TEMP/gitleaks.tar.gz" \
            "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
          echo "$GITLEAKS_SHA256  $RUNNER_TEMP/gitleaks.tar.gz" | sha256sum --check
          tar --extract --gzip --file "$RUNNER_TEMP/gitleaks.tar.gz" --directory "$RUNNER_TEMP" gitleaks
          "$RUNNER_TEMP/gitleaks" git --redact --no-banner --log-opts="-m $RANGE" .
      - name: Real-data guard
        # It also fails on a range git does not know, where gitleaks scans nothing and reports success.
        run: node scripts/check-real-data.mjs --commits "$RANGE"

  audit:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          package-manager-cache: false
      - run: npm audit --omit=dev --audit-level=high

  codeql:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: github/codeql-action/init@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7
        with:
          languages: javascript-typescript
      - uses: github/codeql-action/analyze@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7
        with:
          output: sarif-results
      - name: No finding
        # main starts with none and every change passes this job, so any result is a new finding.
        run: |
          jq --raw-output '.runs[].results[]? | "\(.ruleId) \(.locations[0].physicalLocation | "\(.artifactLocation.uri):\(.region.startLine)")"' sarif-results/*.sarif
          count=$(jq --slurp '[.[].runs[].results[]?] | length' sarif-results/*.sarif)
          echo "$count findings"
          test "$count" -eq 0

  ci:
    if: always()
    needs: [check, secrets, audit, codeql]
    runs-on: ubuntu-latest
    timeout-minutes: 5
    env:
      RESULTS: ${{ join(needs.*.result, ' ') }}
    steps:
      - name: Every job succeeded
        run: |
          echo "check, secrets, audit, codeql: $RESULTS"
          test "$RESULTS" = 'success success success success'
````

- [ ] **Step 4: Lint the workflow**

Run: `docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:latest -color=false`
Expected: no output, exit 0.

Every pinned hash must be the commit its comment names:

```bash
for pin in $(grep -ohE 'uses: [^@]+@[0-9a-f]{40} # v[0-9.]+' .github/workflows/ci.yml | sort -u | sed -E 's/uses: ([^@]+)@([0-9a-f]+) # (.*)/\1,\2,\3/'); do
  IFS=, read -r action hash version <<<"$pin"
  repository=$(cut -d/ -f1,2 <<<"$action")
  [ "$(gh api "repos/$repository/commits/$version" --jq .sha)" = "$hash" ] && echo "ok $action $version" || echo "WRONG $action"
done
```

Expected: `ok` for `actions/checkout`, `actions/setup-node`, `github/codeql-action/init` and `github/codeql-action/analyze`.

- [ ] **Step 5: Write the notes and the pitcall config**

File `docs/development.md`:

````markdown
# Development

## Start

You need Node (the version in `.nvmrc`; the scripts do nothing on one older than 24.2), Docker with Compose, and git.

1. Make the settings file. It lives outside every checkout, so a password never sits in one, and every worktree reads
   the same file:

   ```bash
   mkdir -p ~/.config/treasury
   install -m 600 .env.example ~/.config/treasury/dev.env
   ```

   Fill in `DB_PORT`, a free port on your machine, and `POSTGRES_PASSWORD`, letters and digits only
   (`openssl rand -hex 16`). With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
2. `bash scripts/db-up.sh` starts the development database.
3. `npm run check` installs the libraries and runs every check.
4. `npm run db:migrate` brings the development database up to date.
5. `npm run dev` starts the app.

## Commands

| Command | Does |
|---|---|
| `npm run check` | Every check a change must pass; CI runs the same |
| `npm test` | Unit and database tests |
| `npm run test:e2e` | Builds the app and runs the browser tests; arguments go to Playwright |
| `npm run lint`, `npm run typecheck` | ESLint and Prettier; the TypeScript compiler |
| `npx prettier --write .` | Formats what `npm run lint` complains about |
| `npm run db:migrate` | Applies the migrations the development database does not have |
| `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
| `npm run db:reset` | Empties the development database and migrates it again |

- The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
  that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
  data, the development database included.
- The development database is shared by every worktree and holds nothing worth keeping. A reset cuts every connection to
  it, another worktree's `npm run dev` included.

## Where things go

- A part (`access`, `books`, `import`, `files`, `assets`, `documents`, `tax`, `assistant`) keeps its server code, server
  actions and own components in `src/modules/<part>/`, its screen text in `messages/<language>/<part>.json`, and its
  tables in migrations that carry its name. It creates these itself and edits no shared file for them.
- There is no API. Pages read through functions of the part in server components, and write through its server actions.
  A route may exist only under `src/app/direct/`, to send a stored file or the assistant's answer to a signed-in member.
- `src/db/client.ts` is the one database client. It works on the server only.
- Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
  copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
- Unit and database tests sit beside the code as `*.test.ts`, browser tests in `tests/e2e/`, invented test data in
  `tests/fixtures/`.

## Screen text

- The languages are Indonesian (`id`, the default), English (`en`) and Simplified Chinese (`zh`). The choice is kept in
  the cookie `locale`.
- No component holds a literal text. Add the key to the same namespace in all three languages; a test names a key that
  one of them lacks.

## Migrations

`db/migrations/README.md` has the naming rule. A migration on `main` is never edited; a change is a new file. After adding
one, run `npm run db:types` and commit the result. When two branches both changed `src/db/types.ts`, the later one brings
`main` in and runs it again.

## Real data

This repository is public. No real name, figure, scan or backup goes into it: examples are invented.
`scripts/check-real-data.mjs` fails when git tracks a path that looks like real data, but it cannot read inside a file.
Excluding a finding of a security check, or lowering its level, is the owner's decision.
````

File `.pitcall/config.json`:

````json
{
  "default_branch": "main",
  "out_lap": "bash scripts/db-up.sh",
  "validate": "npm run check",
  "required_check": "ci",
  "branch_prefix": "feat/",
  "circuit_dir": "docs/circuit/",
  "backlog_milestone": "Backlog",
  "worktree_dir": ".worktrees/",
  "plan_dir": "docs/plans/",
  "claim_expiry_hours": 24,
  "migration_homes": ["db/migrations/"]
}
````

- [ ] **Step 6: Commit**

This task changes `.pitcall/config.json` on purpose: git tracks that one file of the folder, and the change is committed.

Run: `npx prettier --check . && git status --short`
Expected: exit 0, and only this task's four files.

```bash
git add --all && git status --short
git commit -m "feat: add the one check, the CI workflow and the development notes (#3)"
```

- [ ] **Step 7: Run the whole check in a fresh clone**

```bash
clone=$(mktemp -d)
git clone --quiet . "$clone/treasury"
(cd "$clone/treasury" && npm run check); echo "exit $?"
bash scripts/with-env.sh bash -c 'psql "$DATABASE_URL" -Atc "select datname from pg_database order by 1"'
rm -rf "$clone"
```

Expected: it installs the libraries first, goes through every step, ends with `3 passed` and `exit 0`. The databases are `postgres`, `template0`, `template1` and `treasury_dev`: none is left behind. Allow fifteen minutes.

---

## Sweep

What review #1 found and the spec's Amendment 1 (version 6) takes into this run. The bracketed numbers are those of the review's report.

### Task 7: The real-data guard misses nothing it should see

**Files:**
- Modify: `scripts/check-real-data.mjs`
- Test: `scripts/check-real-data.test.ts`

**Interfaces:**
- Depends: 3
- Model: cheapest
- Consumes: `brokenRule` and the `--commits` option from Task 3.
- Produces: the same two calls. `--commits` takes only a range with two sides (`<from>..<to>` or `<from>...<to>`); anything else ends with status 2 or git's own failure.

Items 6, 7, 8, 10 and 11: a name that ends in a space or a dot, a start in a subfolder, a value that is not a range, a test for every extension, and thirteen more extensions.

- [ ] **Step 1: Change the test**

Patch `scripts/check-real-data.test.ts`:

````diff
diff --git a/scripts/check-real-data.test.ts b/scripts/check-real-data.test.ts
index dcc6eeb..e1a0419 100644
--- a/scripts/check-real-data.test.ts
+++ b/scripts/check-real-data.test.ts
@@ -21,6 +21,8 @@ test.each([
   'db/migrations.sql',
   'src/components/logo.png',
   'photo.webp',
+  'scan.pdf ',
+  'old.csv.',
 ])('%s offends', (file) => {
   expect(brokenRule(file)).toEqual(expect.any(String))
 })
@@ -37,11 +39,25 @@ test.each([
   'src/app/icon.png',
   'src/app/favicon.ico',
   'src/csv',
+  'src/app/help/page.mdx',
   'Dockerfile',
 ])('%s is allowed', (file) => {
   expect(brokenRule(file)).toBeUndefined()
 })
 
+test.each(
+  [
+    '.dbf .dat .ntx .mem .dez .mdb .accdb .dbt .ndx .cdx',
+    '.csv .tsv .xls .xlsx .ods .doc .docx .odt .xlsm .xlsb',
+    '.pdf .jpg .jpeg .heic .tif .tiff .bmp .gif',
+    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db .sqlite3 .db3 .xz .bz2 .zst',
+    '.sql .png .webp .ico',
+  ].flatMap((extensions) => extensions.split(' '))
+)('%s offends at the root and is allowed in tests/fixtures/', (extension) => {
+  expect(brokenRule(`invented${extension}`)).toEqual(expect.any(String))
+  expect(brokenRule(`tests/fixtures/invented${extension}`)).toBeUndefined()
+})
+
 describe('on a repository', () => {
   let repository: string
 
@@ -58,10 +74,11 @@ describe('on a repository', () => {
     git('add', '--force', file)
   }
 
-  function guard(...args: string[]) {
+  function guardIn(folder: string, ...args: string[]) {
     const script = path.resolve('scripts/check-real-data.mjs')
-    return spawnSync('node', [script, ...args], { cwd: repository, encoding: 'utf8' })
+    return spawnSync('node', [script, ...args], { cwd: path.join(repository, folder), encoding: 'utf8' })
   }
+  const guard = (...args: string[]) => guardIn('.', ...args)
 
   beforeEach(async () => {
     repository = await mkdtemp(path.join(tmpdir(), 'treasury-guard-'))
@@ -87,6 +104,14 @@ describe('on a repository', () => {
     expect(stderr).toContain('scans/akta-é.pdf: ')
   })
 
+  test('judges the whole repository from a subfolder, by the full paths', async () => {
+    await add('tests/fixtures/invented.csv')
+    await add('export.csv')
+    const { status, stderr } = guardIn('tests')
+    expect(status).toBe(1)
+    expect(stderr).toMatch(/^export\.csv: .*\n$/)
+  })
+
   test('a path added in one commit and removed in the next offends', async () => {
     await add('a.txt')
     await add('scan-é.pdf')
@@ -131,7 +156,17 @@ describe('on a repository', () => {
     expect(guard('--commits', 'added..HEAD')).toMatchObject({ status: 0, stderr: '' })
   })
 
-  test.each([[['--commits']], [['--commits', 'no-such-ref..HEAD']], [['--other']]])('%j fails', (args) => {
+  test.each([
+    [['--commits']],
+    [['--commits', 'no-such-ref..HEAD']],
+    [['--commits', '..HEAD']],
+    [['--commits', 'start..']],
+    [['--commits', 'HEAD']],
+    [['--commits', 'readme.md']],
+    [['--commits', '-n0']],
+    [['--commits', '--max-count=0..1']],
+    [['--other']],
+  ])('%j fails', (args) => {
     expect(guard(...args).status).not.toBe(0)
   })
 })
````

- [ ] **Step 2: See it fail**

Run: `bash scripts/with-env.sh npx vitest run scripts/check-real-data.test.ts`
Expected: 22 tests fail: the two names, the thirteen new extensions, the subfolder, and six values of `--commits` (`..HEAD`, `start..`, `HEAD`, `readme.md`, `-n0`, `--max-count=0..1`).

- [ ] **Step 3: Change the guard**

Patch `scripts/check-real-data.mjs`:

````diff
diff --git a/scripts/check-real-data.mjs b/scripts/check-real-data.mjs
index 0da6041..721a3b7 100644
--- a/scripts/check-real-data.mjs
+++ b/scripts/check-real-data.mjs
@@ -6,12 +6,14 @@ import { execFileSync } from 'node:child_process'
 
 const DATA = new Set(
   [
-    '.dbf .dat .ntx .mem .dez .mdb .accdb',
-    '.csv .tsv .xls .xlsx .ods',
+    '.dbf .dat .ntx .mem .dez .mdb .accdb .dbt .ndx .cdx',
+    '.csv .tsv .xls .xlsx .ods .doc .docx .odt .xlsm .xlsb',
     '.pdf .jpg .jpeg .heic .tif .tiff .bmp .gif',
-    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db',
+    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db .sqlite3 .db3 .xz .bz2 .zst',
   ].flatMap((extensions) => extensions.split(' '))
 )
+// git takes `..HEAD` for a range as well, an empty one, in which nothing would offend.
+const TWO_SIDES = /[^.]\.{2,3}[^.]/
 const IMAGES = new Set(['.png', '.webp', '.ico'])
 
 /**
@@ -21,7 +23,8 @@ const IMAGES = new Set(['.png', '.webp', '.ico'])
 export function brokenRule(file) {
   /** @param {string[]} folders */
   const inside = (...folders) => folders.some((folder) => file.startsWith(folder))
-  const extension = /\.[^./]*$/.exec(file)?.[0].toLowerCase() ?? ''
+  // `scan.pdf ` and `scan.pdf.` are scans too.
+  const extension = /\.[^./]*$/.exec(file.replace(/[\s.]+$/, ''))?.[0].toLowerCase() ?? ''
 
   if (file.split('/').some((segment) => segment.toLowerCase().startsWith('newmf'))) {
     return 'the old books are never tracked'
@@ -46,15 +49,16 @@ function listedBy(...args) {
 
 if (import.meta.main) {
   const [option, range, ...rest] = process.argv.slice(2)
-  if (option !== undefined && (option !== '--commits' || !range || rest.length > 0)) {
-    console.error('usage: node scripts/check-real-data.mjs [--commits <range>]')
+  if (option !== undefined && (option !== '--commits' || !TWO_SIDES.test(range) || rest.length > 0)) {
+    console.error('usage: node scripts/check-real-data.mjs [--commits <from>..<to>]')
     process.exit(2)
   }
 
   const files = option
     ? // -m: without it a merge commit lists nothing. --format=: without it the first path is glued to a header.
-      listedBy('log', '-m', '-z', '--format=', '--diff-filter=ACMR', '--name-only', range)
-    : listedBy('ls-files', '-z')
+      listedBy('log', '-m', '-z', '--format=', '--diff-filter=ACMR', '--name-only', '--end-of-options', range, '--')
+    : // :/ is the whole repository, also from a subfolder.
+      listedBy('ls-files', '-z', '--full-name', '--', ':/')
 
   for (const file of files) {
     const rule = brokenRule(file)
````

- [ ] **Step 4: See it pass, run the guard here, lint, commit**

Run: `bash scripts/with-env.sh npx vitest run scripts/check-real-data.test.ts`
Expected: PASS.

Run: `node scripts/check-real-data.mjs && node scripts/check-real-data.mjs --commits origin/main..HEAD && npx eslint scripts && npx prettier --check scripts`
Expected: exit 0.

```bash
git add --all && git status --short
git commit -m "fix: close the gaps of the real-data guard (#3)"
```

### Task 8: A lost database connection is reported, not thrown

**Files:**
- Modify: `scripts/migrate.mjs`
- Modify: `src/db/client.ts`
- Test: `scripts/migrate.test.ts`
- Test: `src/db/client.test.ts`

**Interfaces:**
- Depends: 2
- Model: standard
- Consumes: `connect(address)` of `scripts/migrate.mjs` and `db` of `src/db/client.ts` from Task 2.
- Produces: the same names and types.

Items 2 and 3: the runner names the migration during which the connection was lost, and the pool logs a cut idle connection by its code alone.

- [ ] **Step 1: Change the tests**

Patch `scripts/migrate.test.ts`:

````diff
diff --git a/scripts/migrate.test.ts b/scripts/migrate.test.ts
index 43c0ded..fd07ee3 100644
--- a/scripts/migrate.test.ts
+++ b/scripts/migrate.test.ts
@@ -65,6 +65,15 @@ test('rolls a failing file back, names it, and keeps the earlier ones', async ()
   expect(await query(`select to_regclass('half') as found`)).toEqual([{ found: null }])
 })
 
+test('names the file during which the connection was lost', async () => {
+  const name = '20260101000000_platform_cut.sql'
+  await write(name, 'select pg_terminate_backend(pg_backend_pid())')
+
+  const { status, stderr } = run()
+  expect(status).toBe(1)
+  expect(stderr).toMatch(new RegExp(`^migrate: ${name}: .*\\n$`))
+})
+
 test('a file and its record are one transaction', async () => {
   const name = '20260101000000_platform_twice.sql'
   await write(name, `create table half (id int); insert into schema_migrations (name) values ('${name}')`)
````

Patch `src/db/client.test.ts`:

````diff
diff --git a/src/db/client.test.ts b/src/db/client.test.ts
index 740d862..df13570 100644
--- a/src/db/client.test.ts
+++ b/src/db/client.test.ts
@@ -1,8 +1,10 @@
 import { afterEach, expect, test, vi } from 'vitest'
+import { connect } from '../../scripts/migrate.mjs'
 
 afterEach(() => {
   vi.unstubAllEnvs()
   vi.resetModules()
+  vi.restoreAllMocks()
 })
 
 test('reads schema_migrations', async () => {
@@ -12,6 +14,23 @@ test('reads schema_migrations', async () => {
   await db.destroy()
 })
 
+test('logs an idle connection that is cut by its code alone, and connects again', async () => {
+  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
+  const { db } = await import('./client')
+  const read = () => db.selectFrom('schema_migrations').select('name').execute()
+  await read()
+
+  const other = await connect(process.env.DATABASE_URL!)
+  await other.query(
+    'select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()'
+  )
+  await other.end()
+
+  await vi.waitFor(() => expect(log.mock.calls).toEqual([['an idle database connection was lost:', '57P01']]))
+  await read()
+  await db.destroy()
+})
+
 test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
   vi.stubEnv('DATABASE_URL', '')
   const { db } = await import('./client')
````

- [ ] **Step 2: See both fail, without printing the port**

The uncaught error that Vitest prints here holds the port. Write the output to a file outside the checkout and show only the lines named below; delete the file afterwards.

```bash
log=$(mktemp)
bash scripts/with-env.sh npx vitest run scripts/migrate.test.ts src/db/client.test.ts >"$log" 2>&1; echo "exit $?"
grep -E "×|AssertionError|Tests |Errors " "$log" | cut -c1-160
rm "$log"
```

Expected: exit 1; `names the file during which the connection was lost` and `logs an idle connection that is cut by its code alone, and connects again` fail, each on its assertion.

- [ ] **Step 3: Add the two listeners**

Patch `scripts/migrate.mjs`:

````diff
diff --git a/scripts/migrate.mjs b/scripts/migrate.mjs
index 6700947..dec4c7f 100644
--- a/scripts/migrate.mjs
+++ b/scripts/migrate.mjs
@@ -26,6 +26,8 @@ function keepsRule(name) {
  */
 export async function connect(address) {
   const client = new pg.Client({ connectionString: address })
+  // Without a listener a lost connection ends the process at once; with one, the query fails and its caller reports it.
+  client.on('error', () => {})
   try {
     await client.connect()
   } catch (error) {
````

Patch `src/db/client.ts`:

````diff
diff --git a/src/db/client.ts b/src/db/client.ts
index e7efc8b..472dcfc 100644
--- a/src/db/client.ts
+++ b/src/db/client.ts
@@ -9,7 +9,12 @@ export const db = new Kysely<DB>({
     pool: async () => {
       const connectionString = process.env.DATABASE_URL
       if (!connectionString) throw new Error('DATABASE_URL is not set')
-      return new Pool({ connectionString })
+      const pool = new Pool({ connectionString })
+      // A database reset cuts idle connections. Unheard, that is an uncaught error, and its text can name address and port.
+      pool.on('error', (error) => {
+        console.error('an idle database connection was lost:', 'code' in error ? error.code : 'no code')
+      })
+      return pool
     },
   }),
 })
````

- [ ] **Step 4: See them pass, lint, commit**

Run the block of Step 2 again.
Expected: exit 0 and no failing test.

Run: `npm run typecheck && npx eslint scripts src && npx prettier --check scripts src`
Expected: exit 0.

```bash
git add --all && git status --short
git commit -m "fix: report a lost database connection instead of crashing (#3)"
```

### Task 9: Tool settings, the secret scan and the notes

**Files:**
- Modify: `eslint.config.mjs`
- Modify: `vitest.config.mts`
- Modify: `.github/workflows/ci.yml`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: 1, 5, 6
- Model: standard
- Consumes: `EmptyState` of `src/components/ui/empty-state.tsx` from Task 5, for a check that is not kept.
- Produces: Vitest collects `**/*.test.ts` and `**/*.test.tsx`, outside `tests/e2e/` and `.pitcall/`.

Items 1, 16 and 20, and recommendations 2, 3 and 5. These are settings and text: each setting is proven by a check run before and after the change, and none of the scratch files is kept.

- [ ] **Step 1: Make the scratch files and see the old settings go wrong**

```bash
mkdir -p .pitcall/race/scratch
printf 'import { expect, test } from "vitest"\ntest("collected", () => expect(1).toBe(1))\n' | tee .pitcall/race/scratch/scratch.test.ts > tests/e2e/scratch.test.ts
echo 'const = 1' > .pitcall/race/scratch/scratch.mjs
cat > src/components/ui/scratch.test.tsx <<'END'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { EmptyState } from './empty-state'

test('renders', () => {
  expect(renderToStaticMarkup(<EmptyState>Nothing yet</EmptyState>)).toContain('Nothing yet')
})
END
npx vitest list --filesOnly | grep scratch
npx eslint .; echo "exit $?"
```

Expected: Vitest lists the two `scratch.test.ts` and not the `.tsx`; ESLint reports a parsing error in `.pitcall/race/scratch/scratch.mjs` and ends with 1.

- [ ] **Step 2: Change the settings and see them right**

Patch `eslint.config.mjs`:

````diff
diff --git a/eslint.config.mjs b/eslint.config.mjs
index dea9a5b..e26d8d0 100644
--- a/eslint.config.mjs
+++ b/eslint.config.mjs
@@ -7,6 +7,7 @@ export default defineConfig([
     '.next/**',
     'next-env.d.ts',
     '.worktrees/**',
+    '.pitcall/**',
     'playwright-report/**',
     'test-results/**',
     'coverage/**',
````

Patch `vitest.config.mts`:

````diff
diff --git a/vitest.config.mts b/vitest.config.mts
index b653639..564df52 100644
--- a/vitest.config.mts
+++ b/vitest.config.mts
@@ -10,8 +10,8 @@ export default defineConfig({
     },
   },
   test: {
-    include: ['**/*.test.ts'],
-    exclude: [...configDefaults.exclude, '.worktrees/**'],
+    include: ['**/*.test.{ts,tsx}'],
+    exclude: [...configDefaults.exclude, '.worktrees/**', '.pitcall/**', 'tests/e2e/**'],
     globalSetup: './tests/global-setup.ts',
     // The files share one database, so two must never write to it at once.
     fileParallelism: false,
````

```bash
npx vitest list --filesOnly | grep scratch
npx eslint .; echo "exit $?"
bash scripts/with-env.sh npx vitest run src/components/ui
rm -r .pitcall/race/scratch tests/e2e/scratch.test.ts src/components/ui/scratch.test.tsx
```

Expected: only `src/components/ui/scratch.test.tsx` is listed, ESLint ends with 0, and the run passes with the scratch test in it. Remove only the scratch files: `.pitcall/config.json` stays.

- [ ] **Step 3: See the secret scan miss a hidden file**

Write this script to a file outside the checkout, for example `scan-trial.sh`, and run it with `bash` from the checkout. It takes the step's own lines out of the workflow, the download with its checksum included, and runs them on a throwaway repository with a token made at run time, then on this branch.

````bash
set -uo pipefail
work=$(mktemp -d)
sed -n '/- name: gitleaks/,/- name: Real-data guard/p' .github/workflows/ci.yml | sed -n 's/^          //p' > "$work/step.sh"
export RUNNER_TEMP="$work" GITLEAKS_VERSION=8.30.1 NO_COLOR=1
export GITLEAKS_SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
RANGE=origin/main..HEAD bash -e "$work/step.sh"; echo "this branch: exit $?"
git init --quiet "$work/repository"; cd "$work/repository"
commit() { git add --all; git -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false commit --quiet --message="$1"; }
echo one > readme.md; commit first; git tag start
printf 'token = "ghp_%s"\n' "$(head -c 300 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 36)" > conf.txt
echo 'conf.txt -diff' > .gitattributes; commit hidden
RANGE=start..HEAD bash -e "$work/step.sh"; echo "hidden token: exit $?"
rm -rf "$work"
````

Expected: `no leaks found` and exit 0 for both: the token is missed.

- [ ] **Step 4: Let it see the file**

Patch `.github/workflows/ci.yml`:

````diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index e79db8c..cb1597e 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -63,18 +63,19 @@ jobs:
           node-version-file: .nvmrc
           package-manager-cache: false
       - name: gitleaks
-        # -m: without it a secret typed while resolving a merge is not seen. --redact: these logs are public.
+        # -m: without it a secret typed while resolving a merge is not seen. --text: a line in .gitattributes could
+        # hide a file. --redact: these logs are public.
         # git reads the range first: gitleaks stops at a git warning or an unknown range and still reports success.
         run: |
           curl --fail --silent --show-error --location --output "$RUNNER_TEMP/gitleaks.tar.gz" \
             "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
           echo "$GITLEAKS_SHA256  $RUNNER_TEMP/gitleaks.tar.gz" | sha256sum --check
           tar --extract --gzip --file "$RUNNER_TEMP/gitleaks.tar.gz" --directory "$RUNNER_TEMP" gitleaks
-          if ! git log -p -U0 -m "$RANGE" 2>"$RUNNER_TEMP/git-stderr" >/dev/null || [ -s "$RUNNER_TEMP/git-stderr" ]; then
+          if ! git log -p -U0 -m --text "$RANGE" 2>"$RUNNER_TEMP/git-stderr" >/dev/null || [ -s "$RUNNER_TEMP/git-stderr" ]; then
             cat "$RUNNER_TEMP/git-stderr"
             exit 1
           fi
-          "$RUNNER_TEMP/gitleaks" git --redact --no-banner --log-opts="-m $RANGE" .
+          "$RUNNER_TEMP/gitleaks" git --redact --no-banner --log-opts="-m --text $RANGE" .
       - name: Real-data guard
         run: node scripts/check-real-data.mjs --commits "$RANGE"
 
````

Run the script of Step 3 again, then delete it.
Expected: for this branch `no leaks found`, a number of commits above 0 and exit 0; for the hidden token `leaks found: 1` and exit 1.

Run: `docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:latest -color=false`
Expected: no output.

- [ ] **Step 5: Write the notes**

Patch `docs/development.md`:

````diff
diff --git a/docs/development.md b/docs/development.md
index 9b85bbd..9983927 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -2,7 +2,8 @@
 
 ## Start
 
-You need Node (the version in `.nvmrc`; the scripts do nothing on one older than 24.2), Docker with Compose, and git.
+You need Node, Docker with Compose, and git. The version of Node is in `.nvmrc`. The scripts also run on 22.23, but on a
+version without `import.meta.main`, such as 24.1, they do nothing and say nothing.
 
 1. Make the settings file. It lives outside every checkout, so a password never sits in one, and every worktree reads
    the same file:
@@ -48,8 +49,18 @@ You need Node (the version in `.nvmrc`; the scripts do nothing on one older than
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
-- Unit and database tests sit beside the code as `*.test.ts`, browser tests in `tests/e2e/`, invented test data in
-  `tests/fixtures/`.
+- Unit and database tests sit beside the code as `*.test.ts` or, for a component, `*.test.tsx`. Browser tests are
+  `tests/e2e/*.spec.ts`, and invented test data is in `tests/fixtures/`.
+
+## Tests and dates
+
+- Database tests share one database and run one file after another. A test file that writes to it empties the tables
+  before each test, with `resetDatabase()` from `src/db/test-reset.ts`, which comes with issue #11.
+- Browser tests run at the same time against one app and one database. Each makes its own users and records, asserts only
+  on those, and never empties a table or counts on one being empty.
+- A date or time is always shown with an explicit time zone, which the server component picks and hands to a client
+  component; neither the server's nor the browser's own is relied on. A calendar day without a time stays the text
+  `YYYY-MM-DD`, also when it is read from the database.
 
 ## Screen text
 
````

- [ ] **Step 6: Lint, commit**

Run: `npx eslint . && npx prettier --check . && git status --short`
Expected: exit 0, and only this task's four files.

```bash
git add --all && git status --short
git commit -m "chore: tighten the test settings and the secret scan, and note the test rules (#3)"
```
