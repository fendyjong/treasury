# Files: upload, storage and viewing: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every part of treasury can attach files to its own records: upload them, keep them on the homelab's disk, show them and send them back.

**Architecture:** One table names the files; their content lies in `FILES_DIR` under their ids. `store.ts` knows only the disk, `owners.ts` lists which part answers for which kind of record, and `files.ts` joins them. Two server actions write, one route under `src/app/direct/` sends, and `FileList` shows. No page uses it yet.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/7#issuecomment-8004856738 (version 4, Amendment 1 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 615a023
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- A file has no rights of its own. The part that owns the record answers `mayView` and `mayChange`, through `owners`. A kind that is not in the list is refused, looked up with `Object.hasOwn`. The list stays empty; tests put invented kinds in through `vi.mock`.
- PDF, JPEG, PNG and WebP, at most 20 × 1024 × 1024 bytes each. The type is read from the first bytes, never from the name or from what the browser says.
- A file is on the disk before its row is stored, and its row is gone before the file is. The path is made from the id only, in small letters, after checking that it is a UUID.
- `FILES_DIR` unset or not absolute throws `FILES_DIR is not set` at first use.
- `error` is `denied` (its text is in the namespace `access`), or `tooBig` or `wrongType` (namespace `files`). An id that is no UUID is `denied`.
- `FILES_DIR` is already set in the development settings file (the spec's rollout, step 1): no task touches that file.
- The events `file_added` and `file_removed` hold `file`, `record_kind` and `record_id`, never the name.
- Both actions refresh with `revalidatePath('/', 'layout')`, after a refusal too.
- The route answers 404 with an empty body, the same in every case: nobody signed in, no UUID, no such file, `mayView` false, the file missing on the disk. Otherwise the headers of the spec's §6, exactly.
- The names and types of the spec's §4, §5 and §7 are exact: `FileOwner`, `owners`, `FileRow`, `FileResult`, `filesOf`, `addFile`, `removeFile`, `uploadFile`, `deleteFile`, and `FileList` with `files`, `kind`, `record`, `timeZone`, `upload`, `remove`. Other issues are written against them.
- The screen text is the spec's §8, unchanged. No component holds a literal text: the units KB and MB come from next-intl's number format, which writes `kB` and `MB`.
- No route outside `src/app/direct/`. No new library, no DOM library, and nothing new in `vitest.config.mts`. `FileList` is tested in a browser by the first issue that shows it (#19 or #20), as the spec says.
- The submit button of a form uses `disabled` as `main` does; #31 changes that later.
- The files under `docs/circuit/` are not edited: the sector `files` already says what this plan builds.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names, not by retyping. The code was run once as a whole before the plan was written: types, lint, all unit tests, and `FileList` on a throwaway page in a browser (files of 15 and 20 MB, two refusals, a lost connection, asking before a removal).

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names. Commands that do not depend on each other may run side by side. Nobody runs `npm run check` or `npm run test:e2e` unless the task says so. A worktree without `node_modules` gets it from `npm ci`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | the table with the settings, and the disk: disjoint files, neither needs the other |
| 2 | 3 | the functions join both |
| 3 | 4, 5 | the actions with the route, and the component: both use only the functions of Task 3 |
| 4 | 6 | the sweep: what review #1 found, in one task because its small edits share one test run |

### Task 1: The table and the settings

**Files:**
- Create: `db/migrations/20261229171500_files_table.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/events.ts`
- Modify: `next.config.ts`
- Test: `next.config.test.ts`
- Modify: `.env.example`
- Modify: `.github/workflows/ci.yml`
- Modify: `scripts/e2e.mjs`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: the table `files`, its types in `src/db/types.ts`, the event kinds `file_added` and `file_removed`, `FILES_DIR` in every place that runs the app or the tests.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `db/migrations/20261229171500_files_table.sql`:

```sql
-- The files attached to the records of other parts. Their content is on the disk, under the id.
create table files (
  -- Made by the code: the file is on the disk before its row is here.
  id uuid primary key,
  created_at timestamptz not null default now(),
  -- The first two words of the record's actions, for example books.entry. The record is in another part's table.
  record_kind text not null,
  record_id uuid not null,
  -- As the user's device named it, for showing only.
  name text not null check (char_length(name) between 1 and 200),
  type text not null check (type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size integer not null check (size > 0),
  sha256 bytea not null,
  uploaded_by uuid not null references users
);

create index files_record on files (record_kind, record_id);
```

Patch `src/db/types.ts`:

```diff
diff --git a/src/db/types.ts b/src/db/types.ts
index 7a46954..cb6e9cd 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -56,6 +56,18 @@ export interface AccessGrants {
   to_user_id: string
 }
 
+export interface Files {
+  created_at: Generated<Timestamp>
+  id: string
+  name: string
+  record_id: string
+  record_kind: string
+  sha256: Buffer
+  size: number
+  type: string
+  uploaded_by: string
+}
+
 export interface Households {
   country: string
   created_at: Generated<Timestamp>
@@ -114,6 +126,7 @@ export interface DB {
   access_events: AccessEvents
   access_grant_actions: AccessGrantActions
   access_grants: AccessGrants
+  files: Files
   households: Households
   schema_migrations: SchemaMigrations
   sessions: Sessions
```

Patch `src/modules/access/events.ts`:

```diff
diff --git a/src/modules/access/events.ts b/src/modules/access/events.ts
index d4c4969..120fcd7 100644
--- a/src/modules/access/events.ts
+++ b/src/modules/access/events.ts
@@ -14,6 +14,8 @@ type Event = {
     | 'grant_given'
     | 'grant_taken_back'
     | 'grants_removed'
+    | 'file_added'
+    | 'file_removed'
   actor?: string
   subject?: string
   detail?: JsonObject
```

Patch `next.config.ts`:

```diff
diff --git a/next.config.ts b/next.config.ts
index 6c2d881..a5a37ef 100644
--- a/next.config.ts
+++ b/next.config.ts
@@ -4,6 +4,8 @@ import createNextIntlPlugin from 'next-intl/plugin'
 const nextConfig: NextConfig = {
   // A worktree lies inside the main checkout; without this Next.js may pick the outer lockfile's folder.
   turbopack: { root: __dirname },
+  // A file of 20 MB and the form around it. Both are needed: the second cuts a larger form off without an error.
+  experimental: { serverActions: { bodySizeLimit: '21mb' }, proxyClientMaxBodySize: '21mb' },
 }
 
 export default createNextIntlPlugin()(nextConfig)
```

File `next.config.test.ts`:

```ts
import { expect, test } from 'vitest'
import nextConfig from './next.config'

test('a form with a file of 20 MB passes both limits of Next.js', () => {
  expect(nextConfig.experimental).toMatchObject({
    serverActions: { bodySizeLimit: '21mb' },
    proxyClientMaxBodySize: '21mb',
  })
})
```

Patch `.env.example`:

```diff
diff --git a/.env.example b/.env.example
index 89690ed..348b726 100644
--- a/.env.example
+++ b/.env.example
@@ -4,3 +4,5 @@ DB_PORT=
 POSTGRES_PASSWORD=
 # The key that encrypts the authenticator keys in the database, 64 hex characters: openssl rand -hex 32
 SECRET_KEY=
+# The folder that the files users add are kept in: an absolute path outside every checkout.
+FILES_DIR=
```

Patch `.github/workflows/ci.yml`:

```diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index 91c2697..867c3b9 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -47,6 +47,7 @@ jobs:
           DATABASE_URL: postgres://postgres:throwaway@127.0.0.1:${{ job.services.postgres.ports['5432'] }}/treasury_ci
           # Guards nothing. A random-looking value here would fail the secret scan.
           SECRET_KEY: '0000000000000000000000000000000000000000000000000000000000000000'
+          FILES_DIR: ${{ runner.temp }}/files
 
   secrets:
     runs-on: ubuntu-latest
```

Patch `scripts/e2e.mjs`:

```diff
diff --git a/scripts/e2e.mjs b/scripts/e2e.mjs
index 75778ed..d7e48c8 100644
--- a/scripts/e2e.mjs
+++ b/scripts/e2e.mjs
@@ -1,8 +1,11 @@
-// Builds the app and runs the browser tests against it, on a database and a port of their own.
+// Builds the app and runs the browser tests against it, on a database, a folder for files and a port of their own.
 // Run it as `npm run test:e2e`; arguments go to Playwright.
 import { spawnSync } from 'node:child_process'
 import { once } from 'node:events'
+import { mkdtemp, rm } from 'node:fs/promises'
 import { createServer } from 'node:net'
+import { tmpdir } from 'node:os'
+import path from 'node:path'
 import { createDatabase, dropDatabase } from './db-admin.mjs'
 import { migrate } from './migrate.mjs'
 
@@ -24,12 +27,14 @@ function run(env, command, ...args) {
 
 try {
   const address = await createDatabase('treasury_test')
+  const files = await mkdtemp(path.join(tmpdir(), 'treasury-files-'))
   try {
     await migrate(address)
-    const env = { ...process.env, DATABASE_URL: address }
+    const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
     run(env, 'npm', 'run', 'build')
     run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
   } finally {
+    await rm(files, { recursive: true, force: true })
     await dropDatabase(address)
   }
 } catch (error) {
```

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index 63ba142..2ee9a54 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -15,8 +15,9 @@ nothing and say nothing.
    ```
 
    Fill in `DB_PORT`, a free port on your machine, `POSTGRES_PASSWORD`, letters and digits only
-   (`openssl rand -hex 16`), and `SECRET_KEY`, which encrypts the authenticator keys (`openssl rand -hex 32`). With
-   `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
+   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys (`openssl rand -hex 32`), and
+   `FILES_DIR`, the folder for the files users add, an absolute path outside every checkout. With `XDG_CONFIG_HOME` set,
+   the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
 2. `bash scripts/db-up.sh` starts the development database.
 3. `npm run check` installs the libraries and runs every check.
 4. `npm run db:migrate` brings the development database up to date.
@@ -66,6 +67,11 @@ How to run treasury for real is in [operations.md](operations.md).
   `GrantForm`, filled from `grantFormData(record)`, the list from `grantsOf`, and a `TakeBackButton` for each. The part's
   own server actions load the record and pass it, with the taxpayer stored on it, to `giveAccess` and `takeBack`. A part
   that deletes a record calls `removeRecordGrants` in the same transaction.
+- A part whose records have files adds a line to `src/modules/files/owners.ts`: its record kind, and who may see and who
+  may change such a record. The object comes from the part's own module, from a file that does not import
+  `src/modules/files/files.ts`. The page shows `FileList` with `filesOf`, `uploadFile` and `deleteFile`, outside any other
+  form and with a time zone. A part that deletes such a record deletes its files too; the first one that does adds the
+  function for it to `files.ts`.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
@@ -78,6 +84,8 @@ How to run treasury for real is in [operations.md](operations.md).
   before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
   Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `resetDatabase()` keeps
   `access_actions`, so a test that inserts invented actions there takes them out again in `afterAll`.
+- A test that stores files makes a temporary folder and sets `FILES_DIR` to it with `vi.stubEnv`: the settings file's
+  folder is the development one. The bytes of a sample are made in the test.
 - Vitest runs without a browser's DOM, and no library for one is added. A component's test renders it to a string with
   `renderToStaticMarkup` of `react-dom/server` and looks at the text; an async server component is called and awaited
   first. What needs a click, typing or an effect is tested in a browser, in `tests/e2e/`. A rule worth testing by itself
```

- [ ] **Step 2: Run it**

Run: `git add src/db/types.ts && npm run db:types && git diff --exit-code -- src/db/types.ts`
Expected: no difference: the patch is what the migration makes

Run: `npm test -- next.config.test.ts src/modules/access/schema.test.ts`
Expected: PASS

Run: `npm run lint`
Expected: no complaint

Run: `npm run typecheck`
Expected: no error

Run: `npm run test:e2e`
Expected: PASS; no folder `treasury-files-*` is left in the temporary folder

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: the files table and the folder for files (#7)"
```

- [ ] **Step 4: Prove the tests**

Make each break alone, run the named file, see the named test fail, by its assertion or by the error the break lets through, put the file back with `git checkout -- <file>`.

1. In `next.config.ts` take `proxyClientMaxBodySize: '21mb'` out → `next.config.test.ts`, "a form with a file of 20 MB passes both limits of Next.js".
2. In `next.config.ts` take `serverActions: { bodySizeLimit: '21mb' }` out → the same test.

At the end `git status --short` is empty.

### Task 2: The disk and the type of a file

**Files:**
- Create: `src/components/ui/file-limits.ts`
- Create: `src/modules/files/kind-of.ts`
- Test: `src/modules/files/kind-of.test.ts`
- Create: `src/modules/files/store.ts`
- Test: `src/modules/files/store.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `fileTypes`, `FileType`, `maxFileSize`; `kindOf(bytes): FileType | null`; `isId(text)`, `put(id, bytes)`, `open(id): Promise<ReadableStream<Uint8Array>>`, which rejects with `ENOENT` for a missing file, and `remove(id)`.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `src/components/ui/file-limits.ts`:

```ts
/** What may be added: read by the browser before it sends a file and by the server when it arrives. */
export const fileTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const
export type FileType = (typeof fileTypes)[number]

export const maxFileSize = 20 * 1024 * 1024
```

File `src/modules/files/kind-of.ts`:

```ts
import type { FileType } from '@/components/ui/file-limits'

/** The type of a file by its first bytes, or null when it is none that treasury takes. */
export function kindOf(bytes: Uint8Array): FileType | null {
  const start = Buffer.from(bytes.subarray(0, 12)).toString('latin1')
  if (start.startsWith('%PDF-')) return 'application/pdf'
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (start.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (start.startsWith('RIFF') && start.endsWith('WEBP')) return 'image/webp'
  return null
}
```

File `src/modules/files/kind-of.test.ts`:

```ts
import { expect, test } from 'vitest'
import { kindOf } from './kind-of'

const bytes = (text: string) => Buffer.from(text, 'latin1')

test.each([
  ['application/pdf', '%PDF-1.7\n'],
  ['image/jpeg', '\xff\xd8\xff\xe0\x00\x10JFIF'],
  ['image/png', '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR'],
  ['image/webp', 'RIFF\x24\x00\x00\x00WEBPVP8 '],
])('knows %s', (type, start) => {
  expect(kindOf(bytes(start))).toBe(type)
})

test.each([
  ['a text', 'Halo, ini teks biasa.'],
  ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
  ['an HTML page', '<!doctype html><script>1</script>'],
  ['a PDF that starts later', '<html>%PDF-1.7'],
  ['a sound in the same container as WebP', 'RIFF\x24\x00\x00\x00WAVEfmt '],
  ['a file cut off inside the mark', 'RIFF\x24\x00WEBP'.slice(0, 8)],
  ['nothing', ''],
])('refuses %s', (_, start) => {
  expect(kindOf(bytes(start))).toBeNull()
})
```

File `src/modules/files/store.ts`:

```ts
import { createReadStream } from 'node:fs'
import { access, mkdir, open as openHandle, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { ReadableStream } from 'node:stream/web'
import 'server-only'

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export const isId = (text: string) => UUID.test(text)

/** Where the file with this id lies. Only an id becomes a path, never a name that a user gave. */
function pathOf(id: string) {
  const root = process.env.FILES_DIR
  if (!root || !path.isAbsolute(root)) throw new Error('FILES_DIR is not set')
  if (!isId(id)) throw new Error('a file is stored under a UUID only')
  const name = id.toLowerCase()
  return path.join(/* turbopackIgnore: true */ root, name.slice(0, 2), name)
}

/** Makes the names in a folder survive a power cut. */
async function flushFolder(folder: string) {
  const handle = await openHandle(folder, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

/** Stores a file whole or not at all. When it returns, the file survives a power cut. */
export async function put(id: string, bytes: Uint8Array): Promise<void> {
  const file = pathOf(id)
  const folder = path.dirname(file)
  const unfinished = `${file}.new`
  await mkdir(folder, { recursive: true })
  try {
    const handle = await openHandle(unfinished, 'w')
    try {
      await handle.writeFile(bytes)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(unfinished, file)
    await flushFolder(folder)
    // The two-letter folder may be new.
    await flushFolder(path.dirname(folder))
  } catch (error) {
    await rm(unfinished, { force: true })
    await rm(file, { force: true })
    throw error
  }
}

async function* chunksOf(file: string) {
  yield* createReadStream(file)
}

/** The file as a stream, which opens it when it is first read. Rejects with `ENOENT` when the file is not there. */
export async function open(id: string): Promise<ReadableStream<Uint8Array>> {
  const file = pathOf(id)
  await access(file)
  return ReadableStream.from(chunksOf(file))
}

/** Does nothing when the file is gone already. */
export async function remove(id: string): Promise<void> {
  await rm(pathOf(id), { force: true })
}
```

File `src/modules/files/store.test.ts`:

```ts
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { text } from 'node:stream/consumers'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { isId, open, put, remove } from './store'

let folder: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-store-'))
  vi.stubEnv('FILES_DIR', folder)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

const bytes = Buffer.from('invented')

test('writes a file under its id in small letters, reads it and removes it', async () => {
  const id = 'ABCDEF00-1234-4123-8123-123456789ABC'
  await put(id, bytes)
  expect(await readdir(folder, { recursive: true })).toEqual(['ab', `ab/${id.toLowerCase()}`])
  expect(await readFile(path.join(folder, 'ab', id.toLowerCase()))).toEqual(bytes)
  expect(await text(await open(id))).toBe('invented')

  await remove(id)
  await expect(open(id)).rejects.toMatchObject({ code: 'ENOENT' })
  await remove(id)
})

test('makes the folder itself when it is not there yet', async () => {
  vi.stubEnv('FILES_DIR', path.join(folder, 'new'))
  const id = randomUUID()
  await put(id, bytes)
  expect(await text(await open(id))).toBe('invented')
})

test('a file that cannot be written leaves nothing behind', async () => {
  const id = randomUUID()
  await expect(put(id, {} as Uint8Array)).rejects.toThrow()
  expect(await readdir(path.join(folder, id.slice(0, 2)))).toEqual([])
})

test.each(['', '..', '../../etc/passwd', `${randomUUID()}/..`, `../${randomUUID()}`, `${randomUUID()}\n`])(
  'makes no path from %j, which is no UUID',
  async (id) => {
    // Deep enough that a path which got through would still end inside the test's own folder.
    const root = path.join(folder, 'a/b/c/d')
    await mkdir(root, { recursive: true })
    vi.stubEnv('FILES_DIR', root)
    expect(isId(id)).toBe(false)
    await expect(put(id, bytes)).rejects.toThrow('UUID')
    await expect(open(id)).rejects.toThrow('UUID')
    await expect(remove(id)).rejects.toThrow('UUID')
    expect((await readdir(folder, { recursive: true })).sort()).toEqual(['a', 'a/b', 'a/b/c', 'a/b/c/d'])
  }
)

test.each(['', 'files', './files'])('throws when FILES_DIR is %j', async (setting) => {
  vi.stubEnv('FILES_DIR', setting)
  const id = randomUUID()
  await expect(put(id, bytes)).rejects.toThrow('FILES_DIR is not set')
  await expect(open(id)).rejects.toThrow('FILES_DIR is not set')
  await expect(remove(id)).rejects.toThrow('FILES_DIR is not set')
})
```

- [ ] **Step 2: Run it**

Run: `npm test -- src/modules/files`
Expected: PASS

Run: `npm run lint`
Expected: no complaint

Run: `npm run typecheck`
Expected: no error

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: files on the disk, and their type from the first bytes (#7)"
```

- [ ] **Step 4: Prove the tests**

Make each break alone, run the named file, see the named test fail, by its assertion or by the error the break lets through, put the file back with `git checkout -- <file>`.

1. In `store.ts` take `.toLowerCase()` out of `pathOf` → `store.test.ts`, "writes a file under its id in small letters, reads it and removes it".
2. In `store.ts` take the line with `isId(id)` out of `pathOf` → `store.test.ts`, "makes no path from …".
3. In `store.ts` take `|| !path.isAbsolute(root)` out → `store.test.ts`, "throws when FILES_DIR is …". Afterwards look at `git status --short`: remove a folder `files` that the break made in the checkout.
4. In `store.ts` take `await rm(unfinished, { force: true })` out → `store.test.ts`, "a file that cannot be written leaves nothing behind".
5. In `kind-of.ts` change `start.startsWith('%PDF-')` to `start.includes('%PDF-')` → `kind-of.test.ts`, "refuses a PDF that starts later".
6. In `kind-of.ts` take `&& start.endsWith('WEBP')` out → `kind-of.test.ts`, "refuses a sound in the same container as WebP".

At the end `git status --short` is empty.

### Task 3: The functions

**Files:**
- Create: `src/modules/files/owners.ts`
- Create: `src/modules/files/files.ts`
- Test: `src/modules/files/files.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: the table and the event kinds of Task 1; `maxFileSize`, `kindOf`, `isId`, `put`, `open` and `remove` of Task 2.
- Produces: `FileOwner`, `owners`; `FileRow`, `FileResult`, `filesOf`, `addFile`, `removeFile`, and `openFile(id): Promise<{ name, type, content } | null>` for the route.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `src/modules/files/owners.ts`:

```ts
export type FileOwner = {
  /** Whether the signed-in user may see the record. False for a record that does not exist. */
  mayView(recordId: string): Promise<boolean>
  /** Whether the signed-in user may change the record. False for a record that does not exist. */
  mayChange(recordId: string): Promise<boolean>
}

/**
 * Which part answers for which kind of record with files. A part adds one line: the first two words of the record's
 * actions, and an object from a file of its own that does not import `files.ts`, or the two would load each other. It
 * loads the record itself and asks the permission check.
 */
export const owners: Record<string, FileOwner> = {}
```

File `src/modules/files/files.ts`:

```ts
import { maxFileSize } from '@/components/ui/file-limits'
import { db } from '@/db/client'
import { currentUser } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { createHash, randomUUID } from 'node:crypto'
import 'server-only'
import { kindOf } from './kind-of'
import { owners, type FileOwner } from './owners'
import { isId, open, put, remove } from './store'

export type FileRow = { id: string; name: string; type: string; size: number; addedBy: string; addedAt: Date }
/** `error` is `denied`, a key of the screen text `access`, or a key of the screen text `files`. */
export type FileResult = { ok: true } | { ok: false; error: string }

const refused = (error: string): FileResult => ({ ok: false, error })

/** Asks the part that owns the record. The kind may come from a form, so `constructor` must not count as one. */
async function may(question: keyof FileOwner, kind: string, recordId: string) {
  return Object.hasOwn(owners, kind) && isId(recordId) && owners[kind][question](recordId)
}

/** The name for showing: without the folders before it and without control characters, 1 to 200 characters. */
function shownName(name: string) {
  const plain = name
    .slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
    .replace(/\p{Cc}/gu, '')
    .trim()
  return [...plain].slice(0, 200).join('') || 'file'
}

/** Removes a file that no row names, so nobody can reach it: a disk that refuses is only worth a line in the log. */
async function discard(id: string) {
  try {
    await remove(id)
  } catch (error) {
    console.error(`the file ${id} is still on the disk:`, error)
  }
}

/** The files of a record, oldest first; none for a user who may not see the record. */
export async function filesOf(kind: string, recordId: string): Promise<FileRow[]> {
  if (!(await may('mayView', kind, recordId))) return []
  return db
    .selectFrom('files')
    .innerJoin('users', 'users.id', 'files.uploaded_by')
    .select(['files.id', 'name', 'type', 'size', 'display_name as addedBy', 'files.created_at as addedAt'])
    .where('record_kind', '=', kind)
    .where('record_id', '=', recordId)
    .orderBy('files.created_at')
    .orderBy('files.id')
    .execute()
}

export async function addFile(kind: string, recordId: string, file: File): Promise<FileResult> {
  const user = await currentUser()
  if (!user || !(await may('mayChange', kind, recordId))) return refused('denied')
  if (file.size > maxFileSize) return refused('tooBig')
  const bytes = Buffer.from(await file.arrayBuffer())
  const type = kindOf(bytes)
  if (!type) return refused('wrongType')

  const id = randomUUID()
  await put(id, bytes)
  try {
    await db.transaction().execute(async (trx) => {
      const { record_id } = await trx
        .insertInto('files')
        .values({
          id,
          record_kind: kind,
          record_id: recordId,
          name: shownName(file.name),
          type,
          size: bytes.length,
          sha256: createHash('sha256').update(bytes).digest(),
          uploaded_by: user.id,
        })
        .returning('record_id')
        .executeTakeFirstOrThrow()
      await writeEvent(trx, { kind: 'file_added', actor: user.id, detail: { file: id, record_kind: kind, record_id } })
    })
  } catch (error) {
    // A commit whose answer was lost has stored the row, and then the file must stay. So it must when nobody can tell.
    const hasNoRow = await db
      .selectFrom('files')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst()
      .then(
        (row) => !row,
        () => false
      )
    if (hasNoRow) await discard(id)
    throw error
  }
  return { ok: true }
}

export async function removeFile(id: string): Promise<FileResult> {
  const user = await currentUser()
  if (!user || !isId(id)) return refused('denied')
  const file = await db
    .selectFrom('files')
    .select(['id', 'record_kind', 'record_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (!file || !(await may('mayChange', file.record_kind, file.record_id))) return refused('denied')

  const removed = await db.transaction().execute(async (trx) => {
    const { numDeletedRows } = await trx.deleteFrom('files').where('id', '=', file.id).executeTakeFirstOrThrow()
    // Somebody else removed it in the meantime.
    if (numDeletedRows === BigInt(0)) return false
    const { record_kind, record_id } = file
    await writeEvent(trx, { kind: 'file_removed', actor: user.id, detail: { file: file.id, record_kind, record_id } })
    return true
  })
  if (!removed) return refused('denied')
  await discard(file.id)
  return { ok: true }
}

/** A file to send; null when there is none that the signed-in user may see. */
export async function openFile(id: string) {
  if (!(await currentUser()) || !isId(id)) return null
  const file = await db
    .selectFrom('files')
    .select(['id', 'name', 'type', 'record_kind', 'record_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (!file || !(await may('mayView', file.record_kind, file.record_id))) return null
  try {
    return { name: file.name, type: file.type, content: await open(file.id) }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    console.error(`the file ${file.id} has a row but is not on the disk`)
    return null
  }
}
```

File `src/modules/files/files.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { writeEvent } from '@/modules/access/events'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { text } from 'node:stream/consumers'
import type { ReadableStream } from 'node:stream/web'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addFile, filesOf, openFile, removeFile } from './files'
import { put, remove } from './store'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('@/modules/access/events', { spy: true })
vi.mock('./store', { spy: true })
const answers = vi.hoisted(() => ({ mayView: vi.fn(), mayChange: vi.fn() }))
vi.mock('./owners', () => ({ owners: { 'test.record': answers } }))

const KIND = 'test.record'
const record = randomUUID()
const pdf = (name = 'nota.pdf', content = '%PDF-1.7 invented') => new File([content], name)
const denied = { ok: false, error: 'denied' }

let folder: string
let user: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-files-test-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  answers.mayView.mockReset().mockResolvedValue(true)
  answers.mayChange.mockReset().mockResolvedValue(true)
  user = await addUser(await addHousehold(), { display_name: 'Budi Contoh' })
  await signInAs(user)
})
afterEach(async () => {
  vi.mocked(writeEvent).mockReset()
  vi.mocked(remove).mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

/** The names on the disk, without the two-letter folders. */
const onDisk = async () => (await readdir(folder, { recursive: true })).filter((name) => name.includes('/'))
const rows = () => db.selectFrom('files').selectAll().execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
async function added(name?: string) {
  expect(await addFile(KIND, record, pdf(name))).toEqual({ ok: true })
  return (await db.selectFrom('files').select('id').orderBy('created_at', 'desc').executeTakeFirstOrThrow()).id
}

test('stores the file, its row and the event', async () => {
  const id = await added()
  const content = Buffer.from('%PDF-1.7 invented')
  expect(await rows()).toEqual([
    {
      id,
      created_at: expect.any(Date),
      record_kind: KIND,
      record_id: record,
      name: 'nota.pdf',
      type: 'application/pdf',
      size: content.length,
      sha256: createHash('sha256').update(content).digest(),
      uploaded_by: user,
    },
  ])
  expect(await onDisk()).toEqual([`${id.slice(0, 2)}/${id}`])
  expect(answers.mayChange).toHaveBeenCalledWith(record)
  expect(await events()).toEqual([
    { kind: 'file_added', actor_user_id: user, detail: { file: id, record_kind: KIND, record_id: record } },
  ])
})

test('takes the type from the content and not from the name or the browser', async () => {
  await addFile(
    KIND,
    record,
    new File(
      ['\x89PNG\r\n\x1a\n'].map((s) => Buffer.from(s, 'latin1')),
      'a.pdf'
    )
  )
  expect((await rows())[0].type).toBe('image/png')
  const text = new File(['only a text'], 'a.pdf', { type: 'application/pdf' })
  expect(await addFile(KIND, record, text)).toEqual({ ok: false, error: 'wrongType' })
})

test.each([
  ['C:\\Users\\budi\\nota.pdf', 'nota.pdf'],
  ['/tmp/a/nota.pdf', 'nota.pdf'],
  [' no\r\nta\u0000\u007f.pdf ', 'nota.pdf'],
  ['发票 "satu".pdf', '发票 "satu".pdf'],
  ['x'.repeat(300), 'x'.repeat(200)],
  ['😀'.repeat(300), '😀'.repeat(200)],
  ['', 'file'],
  ['folder/ \t', 'file'],
])('the name %j is kept as %j', async (given, kept) => {
  await added(given)
  expect((await rows())[0].name).toBe(kept)
})

test('refuses a user who may not change the record, nobody, an unknown kind and what is no UUID', async () => {
  for (const kind of ['test.other', 'constructor', '__proto__', '']) {
    expect(await addFile(kind, record, pdf())).toEqual(denied)
    expect(await filesOf(kind, record)).toEqual([])
  }
  expect(await addFile(KIND, 'no-uuid', pdf())).toEqual(denied)
  expect(await filesOf(KIND, 'no-uuid')).toEqual([])
  expect(answers.mayChange).not.toHaveBeenCalled()
  expect(answers.mayView).not.toHaveBeenCalled()

  answers.mayChange.mockResolvedValue(false)
  expect(await addFile(KIND, record, pdf())).toEqual(denied)
  answers.mayChange.mockResolvedValue(true)
  newBrowser()
  expect(await addFile(KIND, record, pdf())).toEqual(denied)

  expect(await onDisk()).toEqual([])
  expect(await rows()).toEqual([])
})

test('takes a file of exactly 20 MB and refuses a larger one, and an empty one', async () => {
  const sized = (size: number) => {
    const content = Buffer.alloc(size)
    content.write('%PDF-')
    return new File([content], 'a.pdf')
  }
  expect(await addFile(KIND, record, sized(20 * 1024 * 1024))).toEqual({ ok: true })
  expect(await addFile(KIND, record, sized(20 * 1024 * 1024 + 1))).toEqual({ ok: false, error: 'tooBig' })
  expect(await addFile(KIND, record, new File([], 'a.pdf'))).toEqual({ ok: false, error: 'wrongType' })
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('leaves no file when its row cannot be stored', async () => {
  vi.mocked(writeEvent).mockRejectedValueOnce(new Error('the database is away'))
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the database is away')
  expect(put).toHaveBeenCalled()
  expect(await rows()).toEqual([])
  expect(await onDisk()).toEqual([])
})

test('keeps the file when the row was stored after all, and when nobody can tell', async () => {
  const transaction = db.transaction.bind(db)
  // The commit goes through and its answer is lost.
  const spy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => {
    const real = transaction()
    return {
      execute: async (run: Parameters<typeof real.execute>[0]) => {
        await real.execute(run)
        throw new Error('the connection is gone')
      },
    } as unknown as ReturnType<typeof transaction>
  })
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the connection is gone')
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)

  spy.mockImplementationOnce(() => {
    const look = {
      select: () => look,
      where: () => look,
      executeTakeFirst: () => Promise.reject(new Error('no answer')),
    }
    vi.spyOn(db, 'selectFrom').mockReturnValueOnce(look as unknown as ReturnType<typeof db.selectFrom>)
    throw new Error('the connection is gone')
  })
  await expect(addFile(KIND, record, pdf())).rejects.toThrow('the connection is gone')
  expect(await onDisk()).toHaveLength(2)
})

test('lists the files of one record, oldest first, with who added them', async () => {
  const first = await added('satu.pdf')
  const second = await added('dua.pdf')
  await addFile(KIND, randomUUID(), pdf('lain.pdf'))
  const row = { type: 'application/pdf', size: 17, addedBy: 'Budi Contoh', addedAt: expect.any(Date) }
  expect(await filesOf(KIND, record)).toEqual([
    { id: first, name: 'satu.pdf', ...row },
    { id: second, name: 'dua.pdf', ...row },
  ])
  expect(answers.mayView).toHaveBeenLastCalledWith(record)

  answers.mayView.mockResolvedValue(false)
  expect(await filesOf(KIND, record)).toEqual([])
})

test('removes the row and the file, and writes the event', async () => {
  const id = await added()
  expect(await removeFile(id)).toEqual({ ok: true })
  expect(await rows()).toEqual([])
  expect(await onDisk()).toEqual([])
  expect((await events()).at(-1)).toEqual({
    kind: 'file_removed',
    actor_user_id: user,
    detail: { file: id, record_kind: KIND, record_id: record },
  })
  expect(await removeFile(id)).toEqual(denied)
})

test('removes nothing for a user who may not change the record, for nobody, and for what is no UUID', async () => {
  const id = await added()
  expect(await removeFile('no-uuid')).toEqual(denied)
  expect(await removeFile(randomUUID())).toEqual(denied)
  answers.mayChange.mockResolvedValue(false)
  expect(await removeFile(id)).toEqual(denied)
  expect(answers.mayChange).toHaveBeenLastCalledWith(record)
  answers.mayChange.mockResolvedValue(true)
  newBrowser()
  expect(await removeFile(id)).toEqual(denied)
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('of two who remove one file at once, one does and the other is refused', async () => {
  const id = await added()
  const both = await Promise.all([removeFile(id), removeFile(id)])
  expect(both).toContainEqual({ ok: true })
  expect(both).toContainEqual(denied)
  expect((await events()).filter(({ kind }) => kind === 'file_removed')).toHaveLength(1)
})

test('keeps row and file when the removal cannot be stored', async () => {
  const id = await added()
  vi.mocked(writeEvent).mockRejectedValueOnce(new Error('the database is away'))
  await expect(removeFile(id)).rejects.toThrow('the database is away')
  expect(await rows()).toHaveLength(1)
  expect(await onDisk()).toHaveLength(1)
})

test('a disk that refuses the removal is only logged, with the id', async () => {
  const id = await added()
  vi.mocked(remove).mockRejectedValueOnce(new Error('the disk refuses'))
  expect(await removeFile(id)).toEqual({ ok: true })
  expect(await rows()).toEqual([])
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id), expect.any(Error))
})

test('opens a file for a user who may see the record, and for nobody else', async () => {
  const id = await added()
  const file = await openFile(id)
  expect(file).toMatchObject({ name: 'nota.pdf', type: 'application/pdf' })
  expect(await text(file!.content as ReadableStream)).toBe('%PDF-1.7 invented')

  expect(await openFile('no-uuid')).toBeNull()
  expect(await openFile(randomUUID())).toBeNull()
  answers.mayView.mockResolvedValue(false)
  expect(await openFile(id)).toBeNull()
  answers.mayView.mockResolvedValue(true)
  newBrowser()
  expect(await openFile(id)).toBeNull()
})

test('a row whose file is missing opens as nothing and is logged with its id; a wrong setting is an error', async () => {
  const id = await added()
  await rm(path.join(folder, id.slice(0, 2), id))
  expect(await openFile(id)).toBeNull()
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id))
  vi.stubEnv('FILES_DIR', '')
  await expect(openFile(id)).rejects.toThrow('FILES_DIR is not set')
})
```

- [ ] **Step 2: Run it**

Run: `npm test -- src/modules/files`
Expected: PASS

Run: `npm run lint`
Expected: no complaint

Run: `npm run typecheck`
Expected: no error

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: add, list, remove and open the files of a record (#7)"
```

- [ ] **Step 4: Prove the tests**

Make each break alone, run the named file, see the named test fail, by its assertion or by the error the break lets through, put the file back with `git checkout -- <file>`.

1. In `may` replace `Object.hasOwn(owners, kind)` with `kind in owners` → "refuses a user who may not change the record, …".
2. In `addFile` take `if (hasNoRow) await discard(id)` out → "leaves no file when its row cannot be stored".
3. In `addFile` replace `if (hasNoRow)` with `if (true)` → "keeps the file when the row was stored after all, …".
4. In `addFile` replace `() => false` with `() => true` → the same test, at its last assertion.
5. In `addFile` change `>` to `>=` before `maxFileSize` → "takes a file of exactly 20 MB …".
6. In `removeFile` take the line `if (numDeletedRows === BigInt(0)) return false` out → "of two who remove one file at once, …". Run it three times: it is a race.
7. In `removeFile` replace `await discard(file.id)` with `await remove(file.id)` → "a disk that refuses the removal is only logged, with the id".
8. In `openFile` take `!(await currentUser()) ||` out → "opens a file for a user who may see the record, and for nobody else".

At the end `git status --short` is empty.

### Task 4: The actions and the route

**Files:**
- Create: `src/modules/files/file-actions.ts`
- Test: `src/modules/files/file-actions.test.ts`
- Create: `src/app/direct/files/[id]/route.ts`
- Test: `src/app/direct/files/[id]/route.test.ts`

**Interfaces:**
- Depends: 3
- Model: cheapest
- Consumes: `addFile`, `removeFile`, `openFile`, `FileResult` and `owners`, which the test of the route replaces, of Task 3.
- Produces: `uploadFile(previous, formData)` with the fields `kind`, `record` and `file`; `deleteFile(previous, formData)` with `id`; `GET /direct/files/<id>`, with `?download` to save the file.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `src/modules/files/file-actions.ts`:

```ts
'use server'

import { guarded } from '@/modules/access/guard'
import { revalidatePath } from 'next/cache'
import { addFile, removeFile, type FileResult } from './files'

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Runs the action and refreshes the page, after a refusal too: that mends a list that was out of date. */
async function refreshing(run: () => Promise<FileResult>): Promise<FileResult> {
  const answer = await guarded(run)
  revalidatePath('/', 'layout')
  return answer
}

/** The two actions of `FileList`. Who may do what is decided in `files.ts`. */
export async function uploadFile(_: FileResult | null, form: FormData): Promise<FileResult> {
  return refreshing(async () => {
    const file = form.get('file')
    if (!(file instanceof File)) return { ok: false, error: 'denied' }
    return addFile(text(form, 'kind'), text(form, 'record'), file)
  })
}

export async function deleteFile(_: FileResult | null, form: FormData): Promise<FileResult> {
  return refreshing(() => removeFile(text(form, 'id')))
}
```

File `src/modules/files/file-actions.test.ts`:

```ts
import { AccessDenied } from '@/modules/access/check'
import { revalidatePath } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import { deleteFile, uploadFile } from './file-actions'
import { addFile, removeFile } from './files'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('./files', () => ({ addFile: vi.fn(), removeFile: vi.fn() }))

const denied = { ok: false, error: 'denied' }

function formOf(fields: Record<string, string | File>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(addFile).mockResolvedValue({ ok: true })
  vi.mocked(removeFile).mockResolvedValue({ ok: true })
})

const refreshed = () => expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout')

test('uploads the one file of the form to the record it names', async () => {
  const file = new File(['invented'], 'a.pdf')
  expect(await uploadFile(null, formOf({ kind: 'test.record', record: 'the-record', file }))).toEqual({ ok: true })
  expect(addFile).toHaveBeenCalledExactlyOnceWith('test.record', 'the-record', expect.any(File))
  refreshed()
})

test.each<Record<string, string>>([{}, { file: 'a text' }])(
  'refuses the form %j, which has no file',
  async (fields) => {
    expect(await uploadFile(null, formOf({ kind: 'test.record', record: 'the-record', ...fields }))).toEqual(denied)
    expect(addFile).not.toHaveBeenCalled()
    refreshed()
  }
)

test('removes the file the form names', async () => {
  expect(await deleteFile(null, formOf({ id: 'the-file' }))).toEqual({ ok: true })
  expect(removeFile).toHaveBeenCalledExactlyOnceWith('the-file')
  refreshed()
})

test('a form without its fields asks with empty texts', async () => {
  await uploadFile(null, formOf({ file: new File([], 'a') }))
  expect(addFile).toHaveBeenCalledWith('', '', expect.any(File))
  await deleteFile(null, new FormData())
  expect(removeFile).toHaveBeenCalledWith('')
})

test.each([
  ['an answer', () => vi.mocked(removeFile).mockResolvedValue({ ok: false, error: 'denied' })],
  ['an error', () => vi.mocked(removeFile).mockRejectedValue(new AccessDenied('no'))],
])('a refusal that comes as %s refreshes the page too', async (_, refuse) => {
  refuse()
  expect(await deleteFile(null, formOf({ id: 'the-file' }))).toEqual(denied)
  refreshed()
})

test('any other error passes through', async () => {
  vi.mocked(removeFile).mockRejectedValue(new Error('the database is away'))
  await expect(deleteFile(null, formOf({ id: 'the-file' }))).rejects.toThrow('the database is away')
})
```

File `src/app/direct/files/[id]/route.ts`:

```ts
import { openFile } from '@/modules/files/files'

/** The name in the form of RFC 8187, which leaves nothing that could end the header or start another. */
const encodedName = (name: string) =>
  encodeURIComponent(name).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)

/** Sends one stored file. Every refusal is the same empty 404, so it does not tell whether there is such a file. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const file = await openFile((await params).id)
  if (!file) return new Response(null, { status: 404 })
  const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline'
  return new Response(file.content as BodyInit, {
    headers: {
      'Content-Type': file.type,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName(file.name)}`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
    },
  })
}
```

File `src/app/direct/files/[id]/route.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { addFile } from '@/modules/files/files'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { GET } from './route'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
const answers = vi.hoisted(() => ({ mayView: vi.fn(), mayChange: async () => true }))
vi.mock('@/modules/files/owners', () => ({ owners: { 'test.record': answers } }))

let folder: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-route-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  answers.mayView.mockReset().mockResolvedValue(true)
  await signInAs(await addUser(await addHousehold()))
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

async function stored(name: string, start = '%PDF-1.7') {
  await addFile('test.record', randomUUID(), new File([Buffer.from(start, 'latin1')], name))
  return (await db.selectFrom('files').select('id').executeTakeFirstOrThrow()).id
}
const get = (id: string, query = '') =>
  GET(new Request(`http://treasury.example/direct/files/${id}${query}`), { params: Promise.resolve({ id }) })

test.each([
  ['application/pdf', '%PDF-1.7'],
  ['image/jpeg', '\xff\xd8\xff\xe0'],
])('sends a file of the type %s with its headers', async (type, start) => {
  const answer = await get(await stored('nota', start))
  expect(answer.status).toBe(200)
  expect(Object.fromEntries(answer.headers)).toEqual({
    'content-type': type,
    'x-content-type-options': 'nosniff',
    'content-disposition': "inline; filename*=UTF-8''nota",
    'cache-control': 'private, no-store',
    'content-security-policy': "default-src 'none'; frame-ancestors 'self'",
  })
  expect(Buffer.from(await answer.arrayBuffer()).toString('latin1')).toBe(start)
})

test('an address that ends in ?download saves the file, with any name in a valid header', async () => {
  const id = await stored('placeholder')
  await db.updateTable('files').set({ name: '发票 "satu"\r\n\'(*).pdf' }).execute()
  expect((await get(id, '?download')).headers.get('content-disposition')).toBe(
    "attachment; filename*=UTF-8''%E5%8F%91%E7%A5%A8%20%22satu%22%0D%0A%27%28%2A%29.pdf"
  )
})

test('every refusal is the same empty 404', async () => {
  const id = await stored('nota.pdf')
  const refusals: Response[] = [await get('no-uuid'), await get('constructor'), await get(randomUUID())]
  answers.mayView.mockResolvedValue(false)
  refusals.push(await get(id))
  answers.mayView.mockResolvedValue(true)
  await rm(path.join(folder, id.slice(0, 2), id))
  refusals.push(await get(id))
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id))
  newBrowser()
  refusals.push(await get(id))

  for (const answer of refusals) {
    expect(answer.status).toBe(404)
    expect(Object.fromEntries(answer.headers)).toEqual({})
    expect(await answer.text()).toBe('')
  }
})
```

- [ ] **Step 2: Run it**

Run: `npm test -- src/modules/files src/app`
Expected: PASS, the test that a route exists only under `src/app/direct/` included

Run: `npm run lint`
Expected: no complaint

Run: `npm run typecheck`
Expected: no error

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: upload and remove through actions, and send a file (#7)"
```

- [ ] **Step 4: Prove the tests**

Make each break alone, run the named file, see the named test fail, by its assertion or by the error the break lets through, put the file back with `git checkout -- <file>`.

1. In `file-actions.ts` make the refresh depend on `answer.ok` → `file-actions.test.ts`, "a refusal that comes as an answer refreshes the page too".
2. In `file-actions.ts` replace `guarded(run)` with `run()` → `file-actions.test.ts`, "a refusal that comes as an error refreshes the page too".
3. In `route.ts` replace `encodedName(file.name)` with `encodeURIComponent(file.name)` → `route.test.ts`, "an address that ends in ?download …".
4. In `route.ts` take the header `X-Content-Type-Options` out → `route.test.ts`, "sends a file of the type …".

At the end `git status --short` is empty.

### Task 5: The component and its screen text

**Files:**
- Create: `messages/id/files.json`
- Create: `messages/en/files.json`
- Create: `messages/zh/files.json`
- Create: `src/components/ui/file-list.tsx`
- Test: `src/components/ui/file-list.test.tsx`

**Interfaces:**
- Depends: 2, 3
- Model: cheapest
- Consumes: `fileTypes` and `maxFileSize` of Task 2; the types `FileRow` and `FileResult` of Task 3.
- Produces: `FileList` with `files`, `kind`, `record`, `timeZone`, `upload` and `remove`.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `messages/id/files.json`:

```json
{
  "title": "Berkas",
  "none": "Belum ada berkas.",
  "add": "Tambah foto atau berkas",
  "sending": "Mengirim {name}…",
  "download": "Unduh",
  "remove": "Hapus",
  "removeSure": "Hapus {name}? Ini tidak dapat dibatalkan.",
  "cancel": "Batal",
  "addedBy": "{name}, {date}",
  "tooBig": "Berkas lebih besar dari 20 MB.",
  "wrongType": "Hanya PDF, JPEG, PNG, dan WebP.",
  "removeFailed": "Berkas tidak terhapus. Coba lagi.",
  "failed": "Berkas tidak terkirim. Coba lagi."
}
```

File `messages/en/files.json`:

```json
{
  "title": "Files",
  "none": "No files yet.",
  "add": "Add a photo or a file",
  "sending": "Sending {name}…",
  "download": "Download",
  "remove": "Remove",
  "removeSure": "Remove {name}? This cannot be undone.",
  "cancel": "Cancel",
  "addedBy": "{name}, {date}",
  "tooBig": "The file is larger than 20 MB.",
  "wrongType": "Only PDF, JPEG, PNG and WebP.",
  "removeFailed": "The file was not removed. Try again.",
  "failed": "The file was not sent. Try again."
}
```

File `messages/zh/files.json`:

```json
{
  "title": "文件",
  "none": "尚无文件。",
  "add": "添加照片或文件",
  "sending": "正在上传 {name}…",
  "download": "下载",
  "remove": "删除",
  "removeSure": "删除 {name}？此操作无法撤销。",
  "cancel": "取消",
  "addedBy": "{name}，{date}",
  "tooBig": "文件大于 20 MB。",
  "wrongType": "仅支持 PDF、JPEG、PNG 和 WebP。",
  "removeFailed": "文件未能删除，请重试。",
  "failed": "文件未能上传，请重试。"
}
```

File `src/components/ui/file-list.tsx`:

```tsx
'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { Subheading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import type { FileResult, FileRow } from '@/modules/files/files'
import { useFormatter, useTranslations } from 'next-intl'
import { useId, useRef, useState, type ChangeEvent } from 'react'
import { fileTypes, maxFileSize } from './file-limits'
import { FormError } from './form-error'

type Action = (previous: FileResult | null, form: FormData) => Promise<FileResult>

type Props = {
  /** As `filesOf` gives them. */
  files: FileRow[]
  /** The record they belong to. */
  kind: string
  record: string
  /** The zone the days are shown in: that of the record's household. */
  timeZone: string
  /** Without the two actions the list only shows. */
  upload?: Action
  remove?: Action
}

const MB = 1024 * 1024
const link =
  'text-base/6 text-zinc-950 underline decoration-zinc-950/50 hover:decoration-zinc-950 sm:text-sm/6 dark:text-white dark:decoration-white/50 dark:hover:decoration-white'

function useErrorText() {
  const t = useTranslations('files')
  const tAccess = useTranslations('access')
  return (error: string) => (error === 'denied' ? tAccess('denied') : t(error))
}

/** The files of one record. It is a form of its own: never put it inside another form. */
export function FileList({ files, kind, record, timeZone, upload, remove }: Props) {
  const t = useTranslations('files')
  const format = useFormatter()
  const title = useId()

  const sizeText = (size: number) =>
    size < MB
      ? format.number(Math.ceil(size / 1024), { style: 'unit', unit: 'kilobyte' })
      : format.number(size / MB, {
          style: 'unit',
          unit: 'megabyte',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })

  return (
    <section aria-labelledby={title} className="space-y-4">
      <Subheading id={title}>{t('title')}</Subheading>
      {files.length === 0 ? (
        <Text>{t('none')}</Text>
      ) : (
        <ul role="list" className="divide-y divide-zinc-950/5 dark:divide-white/5">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                {/* A plain link: the kit's would ask for the file before anybody opens it. */}
                <a href={`/direct/files/${file.id}`} target="_blank" className={`${link} break-words`}>
                  {file.name}
                </a>
                <Text>
                  {sizeText(file.size)}
                  {' · '}
                  {t('addedBy', {
                    name: file.addedBy,
                    date: format.dateTime(file.addedAt, { dateStyle: 'medium', timeZone }),
                  })}
                </Text>
              </div>
              <div className="flex items-center gap-4">
                <a
                  href={`/direct/files/${file.id}?download`}
                  aria-label={`${t('download')}: ${file.name}`}
                  className={link}
                >
                  {t('download')}
                </a>
                {remove && <RemoveFile file={file} remove={remove} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {upload && <AddFiles kind={kind} record={record} upload={upload} />}
    </section>
  )
}

function RemoveFile({ file, remove }: { file: FileRow; remove: Action }) {
  const t = useTranslations('files')
  const errorText = useErrorText()
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  function ask() {
    setError(undefined)
    setAsking(true)
  }

  async function send() {
    setPending(true)
    setError(undefined)
    const form = new FormData()
    form.set('id', file.id)
    try {
      const answer = await remove(null, form)
      if (answer.ok) setAsking(false)
      else setError(answer.error)
    } catch {
      setError('removeFailed')
    }
    setPending(false)
  }

  return (
    <>
      <Button type="button" outline onClick={ask} aria-label={`${t('remove')}: ${file.name}`}>
        {t('remove')}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <AlertTitle className="break-words">{t('removeSure', { name: file.name })}</AlertTitle>
        <FormError text={error && errorText(error)} />
        <AlertActions>
          <Button type="button" plain onClick={() => setAsking(false)}>
            {t('cancel')}
          </Button>
          <Button type="button" color="red" disabled={pending} onClick={send}>
            {t('remove')}
          </Button>
        </AlertActions>
      </Alert>
    </>
  )
}

function AddFiles({ kind, record, upload }: { kind: string; record: string; upload: Action }) {
  const t = useTranslations('files')
  const errorText = useErrorText()
  const field = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState<string>()
  const [refusals, setRefusals] = useState<{ name: string; error: string }[]>([])

  /** The reason why the file was not taken, or undefined. */
  async function send(file: File) {
    if (file.size > maxFileSize) return 'tooBig'
    const form = new FormData()
    form.set('kind', kind)
    form.set('record', record)
    form.set('file', file)
    try {
      const answer = await upload(null, form)
      return answer.ok ? undefined : answer.error
    } catch {
      return 'failed'
    }
  }

  async function sendAll(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])]
    // Emptied, so that choosing the same file again counts as a change.
    event.target.value = ''
    setRefusals([])
    for (const file of chosen) {
      setSending(file.name)
      const error = await send(file)
      if (error) setRefusals((before) => [...before, { name: file.name, error }])
    }
    setSending(undefined)
  }

  return (
    <div className="space-y-2">
      <input
        ref={field}
        type="file"
        multiple
        accept={fileTypes.join(',')}
        onChange={sendAll}
        aria-label={t('add')}
        className="hidden"
      />
      <Button type="button" outline disabled={sending !== undefined} onClick={() => field.current?.click()}>
        {t('add')}
      </Button>
      <p role="status" className="text-base/6 text-zinc-500 sm:text-sm/6 dark:text-zinc-400">
        {sending !== undefined && t('sending', { name: sending })}
      </p>
      {refusals.map(({ name, error }, index) => (
        <FormError key={index} text={`${name}: ${errorText(error)}`} />
      ))}
    </div>
  )
}
```

File `src/components/ui/file-list.test.tsx`:

```tsx
import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { FileList } from './file-list'

const action = async () => ({ ok: true }) as const
const file = {
  id: '0b8f7c1e-1111-4111-8111-111111111111',
  name: 'nota.pdf',
  type: 'application/pdf',
  size: 1,
  addedBy: 'Budi Contoh',
  // Already the next day in Jakarta.
  addedAt: new Date('2026-12-23T20:00:00Z'),
}

const render = async (props: Partial<ComponentProps<typeof FileList>>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <FileList files={[file]} kind="test.record" record="the-record" timeZone="Asia/Jakarta" {...props} />
    </NextIntlClientProvider>
  )

test('shows a file with its links, its size, who added it and the day in the zone of the page', async () => {
  const html = await render({})
  expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}" target="_blank"[^>]*>nota.pdf</a>`))
  expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}\\?download"[^>]*>Download</a>`))
  expect(html).toContain('1 kB · Budi Contoh, Dec 24, 2026')
})

test.each([
  [1024, '1 kB'],
  [1025, '2 kB'],
  [1024 * 1024, '1.0 MB'],
  [1.25 * 1024 * 1024, '1.3 MB'],
  [20 * 1024 * 1024, '20.0 MB'],
])('shows %d bytes as %s', async (size, text) => {
  expect(await render({ files: [{ ...file, size }] })).toContain(`${text} · `)
})

test('only shows without the two actions', async () => {
  const html = await render({})
  expect(html).not.toContain('<input')
  expect(html).not.toContain('<button')
})

test('offers a field for the four types, several at once, and a button to remove each file', async () => {
  const html = await render({ upload: action, remove: action })
  const field = html.match(/<input[^>]*>/)![0]
  expect(field).toContain('type="file"')
  expect(field).toContain('multiple=""')
  expect(field).toContain('accept="application/pdf,image/jpeg,image/png,image/webp"')
  expect(field).toContain('aria-label="Add a photo or a file"')
  expect(html).toMatch(/<button[^>]* aria-label="Remove: nota.pdf"/)
  // It asks before it removes.
  expect(html).not.toContain('This cannot be undone')
})

test('says so when there is no file', async () => {
  const html = await render({ files: [] })
  expect(html).toContain('No files yet.')
  expect(html).not.toContain('<li')
})
```

- [ ] **Step 2: Run it**

Run: `npm test -- src/components src/i18n`
Expected: PASS, the test that the languages hold the same keys included

Run: `npm run lint`
Expected: no complaint

Run: `npm run typecheck`
Expected: no error

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: a list of files to show, add to and remove from (#7)"
```

- [ ] **Step 4: Prove the tests**

Make each break alone, run the named file, see the named test fail, by its assertion or by the error the break lets through, put the file back with `git checkout -- <file>`.

1. In `file-list.tsx` replace `timeZone })` in the date with `timeZone: 'UTC' })` → "shows a file with its links, …".
2. In `file-list.tsx` replace `Math.ceil` with `Math.floor` → "shows a file with its links, …" and "shows 1025 bytes as 2 kB".
3. In `file-list.tsx` replace `{remove && <RemoveFile file={file} remove={remove} />}` with `<RemoveFile file={file} remove={remove!} />` → "only shows without the two actions".
4. In `messages/zh/files.json` take `cancel` out → `src/i18n/messages.test.ts`, "the languages hold the same namespaces with the same keys".

At the end `git status --short` is empty.

## Sweep

What review #1 found and the spec's Amendment 1 (v4) takes in. The four fixes are small and share one test run, so they are one task.

### Task 6: The sweep of review #1

**Files:**
- Modify: `src/modules/files/kind-of.ts`
- Modify: `src/modules/files/files.ts`
- Modify: `src/components/ui/file-list.tsx`
- Modify: `scripts/e2e.mjs`
- Test: `src/modules/files/kind-of.test.ts`
- Test: `src/modules/files/files.test.ts`
- Test: `src/components/ui/file-list.test.tsx`

**Interfaces:**
- Depends: 3, 5
- Model: cheapest
- Consumes: `filesOf` of Task 3 and `FileList` of Task 5; `kind-of.ts` and `scripts/e2e.mjs` are merged as well.
- Produces: nothing new. No name, signature or text changes.

- [ ] **Step 1: Take the tests over and see them fail**

`python3 <take.py> <brief> src/modules/files/kind-of.test.ts src/modules/files/files.test.ts src/components/ui/file-list.test.tsx` applies these three only.

Patch `src/modules/files/kind-of.test.ts`:

```diff
diff --git a/src/modules/files/kind-of.test.ts b/src/modules/files/kind-of.test.ts
index 44a942b..e39a02d 100644
--- a/src/modules/files/kind-of.test.ts
+++ b/src/modules/files/kind-of.test.ts
@@ -19,6 +19,7 @@ test.each([
   ['a PDF that starts later', '<html>%PDF-1.7'],
   ['a sound in the same container as WebP', 'RIFF\x24\x00\x00\x00WAVEfmt '],
   ['a file cut off inside the mark', 'RIFF\x24\x00WEBP'.slice(0, 8)],
+  ['a file that ends with the mark before its place', 'RIFFWEBP'],
   ['nothing', ''],
 ])('refuses %s', (_, start) => {
   expect(kindOf(bytes(start))).toBeNull()
```

Patch `src/modules/files/files.test.ts`:

```diff
diff --git a/src/modules/files/files.test.ts b/src/modules/files/files.test.ts
index 11976a8..4cc1468 100644
--- a/src/modules/files/files.test.ts
+++ b/src/modules/files/files.test.ts
@@ -189,6 +189,9 @@ test('lists the files of one record, oldest first, with who added them', async (
 
   answers.mayView.mockResolvedValue(false)
   expect(await filesOf(KIND, record)).toEqual([])
+  answers.mayView.mockResolvedValue(true)
+  newBrowser()
+  expect(await filesOf(KIND, record)).toEqual([])
 })
 
 test('removes the row and the file, and writes the event', async () => {
```

Patch `src/components/ui/file-list.test.tsx`:

```diff
diff --git a/src/components/ui/file-list.test.tsx b/src/components/ui/file-list.test.tsx
index c9d494f..2ffaaf7 100644
--- a/src/components/ui/file-list.test.tsx
+++ b/src/components/ui/file-list.test.tsx
@@ -33,6 +33,8 @@ test('shows a file with its links, its size, who added it and the day in the zon
 test.each([
   [1024, '1 kB'],
   [1025, '2 kB'],
+  [1023 * 1024, '1,023 kB'],
+  [1023 * 1024 + 1, '1.0 MB'],
   [1024 * 1024, '1.0 MB'],
   [1.25 * 1024 * 1024, '1.3 MB'],
   [20 * 1024 * 1024, '20.0 MB'],
```

Run: `npm test -- src/modules/files src/components/ui`
Expected: three failures, each by its assertion: "refuses a file that ends with the mark before its place", "lists the files of one record, oldest first, with who added them" and "shows 1047553 bytes as 1.0 MB".

For `scripts/e2e.mjs` the check is a run whose temporary folder cannot be made. List the test databases before and after it:

```bash
bash scripts/with-env.sh node -e "const pg = require('pg'); (async () => { const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect(); console.log((await c.query(\"select datname from pg_database where datname like 'treasury_test%' order by 1\")).rows.map((r) => r.datname).join(' ')); await c.end() })()"
TMPDIR=/nonexistent npm run test:e2e
```

Expected before the fix: the run stops with `ENOENT … mkdtemp`, and one database more is there afterwards. Another worktree's run may add one of its own for a while; the left one stays. Drop none: other sessions share the server. Name the left one in the report, and the controller removes it.

- [ ] **Step 2: Take the fixes over**

`python3 <take.py> <brief> src/modules/files/kind-of.ts src/modules/files/files.ts src/components/ui/file-list.tsx scripts/e2e.mjs` applies these four.

Patch `src/modules/files/kind-of.ts`:

```diff
diff --git a/src/modules/files/kind-of.ts b/src/modules/files/kind-of.ts
index 0ad29de..6ddd979 100644
--- a/src/modules/files/kind-of.ts
+++ b/src/modules/files/kind-of.ts
@@ -6,6 +6,6 @@ export function kindOf(bytes: Uint8Array): FileType | null {
   if (start.startsWith('%PDF-')) return 'application/pdf'
   if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg'
   if (start.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
-  if (start.startsWith('RIFF') && start.endsWith('WEBP')) return 'image/webp'
+  if (start.startsWith('RIFF') && start.slice(8) === 'WEBP') return 'image/webp'
   return null
 }
```

Patch `src/modules/files/files.ts`:

```diff
diff --git a/src/modules/files/files.ts b/src/modules/files/files.ts
index 524f13f..79dbd15 100644
--- a/src/modules/files/files.ts
+++ b/src/modules/files/files.ts
@@ -39,7 +39,7 @@ async function discard(id: string) {
 
 /** The files of a record, oldest first; none for a user who may not see the record. */
 export async function filesOf(kind: string, recordId: string): Promise<FileRow[]> {
-  if (!(await may('mayView', kind, recordId))) return []
+  if (!(await currentUser()) || !(await may('mayView', kind, recordId))) return []
   return db
     .selectFrom('files')
     .innerJoin('users', 'users.id', 'files.uploaded_by')
```

Patch `src/components/ui/file-list.tsx`:

```diff
diff --git a/src/components/ui/file-list.tsx b/src/components/ui/file-list.tsx
index 2839615..bf53ec1 100644
--- a/src/components/ui/file-list.tsx
+++ b/src/components/ui/file-list.tsx
@@ -25,7 +25,6 @@ type Props = {
   remove?: Action
 }
 
-const MB = 1024 * 1024
 const link =
   'text-base/6 text-zinc-950 underline decoration-zinc-950/50 hover:decoration-zinc-950 sm:text-sm/6 dark:text-white dark:decoration-white/50 dark:hover:decoration-white'
 
@@ -41,15 +40,12 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
   const format = useFormatter()
   const title = useId()
 
-  const sizeText = (size: number) =>
-    size < MB
-      ? format.number(Math.ceil(size / 1024), { style: 'unit', unit: 'kilobyte' })
-      : format.number(size / MB, {
-          style: 'unit',
-          unit: 'megabyte',
-          minimumFractionDigits: 1,
-          maximumFractionDigits: 1,
-        })
+  function sizeText(size: number) {
+    const kB = Math.ceil(size / 1024)
+    if (kB < 1024) return format.number(kB, { style: 'unit', unit: 'kilobyte' })
+    const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 }
+    return format.number(size / 1024 / 1024, { style: 'unit', unit: 'megabyte', ...digits })
+  }
 
   return (
     <section aria-labelledby={title} className="space-y-4">
```

Patch `scripts/e2e.mjs`:

```diff
diff --git a/scripts/e2e.mjs b/scripts/e2e.mjs
index d7e48c8..ff86eac 100644
--- a/scripts/e2e.mjs
+++ b/scripts/e2e.mjs
@@ -27,14 +27,17 @@ function run(env, command, ...args) {
 
 try {
   const address = await createDatabase('treasury_test')
-  const files = await mkdtemp(path.join(tmpdir(), 'treasury-files-'))
   try {
-    await migrate(address)
-    const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
-    run(env, 'npm', 'run', 'build')
-    run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
+    const files = await mkdtemp(path.join(tmpdir(), 'treasury-files-'))
+    try {
+      await migrate(address)
+      const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
+      run(env, 'npm', 'run', 'build')
+      run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
+    } finally {
+      await rm(files, { recursive: true, force: true })
+    }
   } finally {
-    await rm(files, { recursive: true, force: true })
     await dropDatabase(address)
   }
 } catch (error) {
```

- [ ] **Step 3: Run it**

Side by side: `npm test -- src/modules/files src/components/ui`, `npm run lint`, `npm run typecheck`.
Expected: PASS, no complaint, no error.

Then repeat the two commands for `scripts/e2e.mjs`. Expected: the same `ENOENT`, and no database more than before.
Then `npm run test:e2e`. Expected: PASS, and no folder `treasury-files-*` is left in the temporary folder.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "fix: the sweep of review 1 of files (#7)"
```
