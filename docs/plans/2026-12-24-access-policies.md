# Access policies: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A taxpayer's keeper gives another user exact access to that taxpayer's books and takes it back, and the permission check decides from these grants too.

**Architecture:** One migration adds `access_grants` and `access_grant_actions`. `decide.ts` keeps #11's built-in rule and adds the grants; `check.ts` stays as it is. `grants.ts` holds the functions that give, take back and list, for this part and every later one. The grant form and the button are shared components in `src/components/ui/`; the taxpayer's access page and the household page use them.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/12#issuecomment-8001372123 (version 7, Amendment 1 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at fecc8d4
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- `src/modules/access/check.ts` is not touched. `decide(user, action, resource)` keeps its signature and returns `Promise<boolean>`.
- Grants only allow. A private record (an `owner` is set and `private` is true) is opened only by its owner and by a live grant on that one record whose `given_by` is that owner; never by the keeper and never by a grant on the whole taxpayer. A record marked private without an owner counts as not private.
- A grant is live when `taken_back_at` is null and `ends_on` is null or not before the current date in UTC. `ends_on` is read from the database as text, `YYYY-MM-DD`.
- `decide` reads the user's live grants, and whether the user keeps a taxpayer, through functions wrapped in React's `cache`. Nothing is kept between requests.
- Who gives and takes back: for a private record its owner and nobody else; for everything else the taxpayer's keeper and nobody else. Whoever may not give learns nothing about user names: that refusal comes first.
- Only actions with the scope `taxpayer` can be given. A grant on one record lists only actions of that record's kind, never one that ends in `.create`.
- `grants.ts` has no `'use server'`. Each of its functions asks `requireUser` itself, except `removeRecordGrants`, which is given the user and uses no connection but the transaction it is given.
- The names and types of the spec's §4 and §5 are exact: `RecordRef`, `GrantRow`, `Result`, `mayGive`, `offeredActions`, `giveAccess`, `takeBack`, `grantsOf`, `grantsToMe`, `removeRecordGrants(kind, id, user, trx)`, `grantFormData(record?)`, `presetActions`, `GrantForm` with `users`, `groups`, `action`, `hidden`, and `TakeBackButton` with `grantId`, `action`, `hidden`. #5 is written against them.
- When the form opens no box is ticked. A preset ticks its boxes and unticks the others.
- The events `grant_given` and `grant_taken_back` hold `grant`, `taxpayer`, `record_kind`, `record_id`, `actions` and `ends_on`, with the ids as they are stored; `grants_removed` holds `record_kind`, `record_id` and `count`.
- No REST or JSON endpoint, no route file. No component holds a literal screen text. The screen text is the spec's §6, unchanged, in the namespace `access`. `messages/*/common.json` and `src/app/(app)/layout.tsx` are not touched: another race edits them.
- No DOM library, no new library, and nothing new in `vitest.config.mts`. What needs a click is tested in `tests/e2e/`.
- A test that inserts invented actions into `access_actions` takes them out again in `afterAll`: `resetDatabase()` keeps that table, and other files count its rows.
- The files under `docs/circuit/` are not edited: they already say what this plan builds.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`), not by retyping. The code was run once as a whole before the plan was written: types, lint, the tests named here and the new browser test passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks: commit first, make one break, run the named test file, see the named test fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. After the last one `git status --short` is empty.

**While a lap runs:** the machine is under heavy load. Run only the commands a task names, one at a time, with a timeout of ten minutes. Nobody runs `npm run check`, nor `npm run test:e2e` unless the task says so.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the tables and the rule; everything else reads them |
| 2 | 2 | the functions use the tables and the keeper's lookup of Task 1 |
| 3 | 3 | the form and its data use the types and functions of Task 2 |
| 4 | 4 | the pages join everything; the browser test needs all of it |
| 5 | 5 | the sweep: what review #1 found, in one task because its small edits share files and one test run |

### Task 1: The tables, the screen text and the rule

**Files:**
- Create: `db/migrations/20261224000000_access_grants.sql`
- Create: `src/modules/access/grant-sql.ts`
- Modify: `src/modules/access/decide.ts`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/test-support.ts`
- Modify: `messages/id/access.json`
- Modify: `messages/en/access.json`
- Modify: `messages/zh/access.json`
- Test: `src/modules/access/schema.test.ts`
- Test: `src/modules/access/decide.test.ts`
- Test: `src/modules/access/decide-cache.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the tables `access_grants` and `access_grant_actions`; `isLive` and `itsActions`, two SQL fragments in `grant-sql.ts` for a query on `access_grants` without an alias; `keeps(user: string, taxpayer: string): Promise<boolean>` in `decide.ts`; `addGrant(grant, actions): Promise<string>` in `test-support.ts`, which stores a grant and returns its id; the keys `grants.*` and `actions.taxpayer.*` in the namespace `access`.

- [ ] **Step 1: Take over the tables and the tests, and see the tests of the rule fail**

`python3 <take.py> <brief> db/migrations/20261224000000_access_grants.sql src/modules/access/test-support.ts src/modules/access/schema.test.ts src/modules/access/decide.test.ts src/modules/access/decide-cache.test.ts`, then `npm run db:types`, which writes `src/db/types.ts`.

Run: `npm test -- src/modules/access/schema.test.ts src/modules/access/decide`
Expected: `schema.test.ts` passes; in `decide.test.ts` every test that expects a grant to open something fails with `expected false to be true`, and `decide-cache.test.ts` fails with `expected [] to deeply equal`.

File `db/migrations/20261224000000_access_grants.sql`:

```sql
-- Access given by one user to another: for everything under a taxpayer, or for one record under it.
create table access_grants (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  to_user_id uuid not null references users,
  taxpayer_id uuid not null references taxpayers,
  -- All three are null for the whole taxpayer. The label is the record's name when the grant was given.
  record_kind text null,
  record_id uuid null,
  record_label text null,
  given_by uuid not null references users,
  -- The last day it counts, in UTC.
  ends_on date null,
  taken_back_at timestamptz null,
  constraint access_grants_not_to_oneself check (to_user_id <> given_by),
  constraint access_grants_record_whole check (num_nulls(record_kind, record_id, record_label) in (0, 3))
);

create table access_grant_actions (
  grant_id uuid not null references access_grants on delete cascade,
  action text not null references access_actions,
  primary key (grant_id, action)
);
```

Patch `src/modules/access/test-support.ts`:

```diff
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
index 27f8642..73dbac6 100644
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -3,7 +3,7 @@
 //   vi.mock('next/navigation', () => import('@/modules/access/test-support'))
 // and empties the browser with `newBrowser()` before each test. It must import nothing that imports next/headers.
 import { db } from '@/db/client'
-import type { Users } from '@/db/types'
+import type { AccessGrants, Users } from '@/db/types'
 import type { Insertable } from 'kysely'
 import { createHash, randomBytes } from 'node:crypto'
 
@@ -50,6 +50,23 @@ export async function addTaxpayerOf(keeper_user_id: string, household_id: string
   return (await db.insertInto('taxpayers').values(taxpayer).returning('id').executeTakeFirstOrThrow()).id
 }
 
+type NewGrant = Omit<Insertable<AccessGrants>, 'record_label'>
+
+/** Stores a grant as it is, without asking who may give it. */
+export async function addGrant(grant: NewGrant, actions: string[]) {
+  const record_label = grant.record_id && 'Kas Contoh'
+  const { id: grant_id } = await db
+    .insertInto('access_grants')
+    .values({ ...grant, record_label })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  await db
+    .insertInto('access_grant_actions')
+    .values(actions.map((action) => ({ grant_id, action })))
+    .execute()
+  return grant_id
+}
+
 /** Puts a session of the user into the browser. */
 export async function signInAs(user_id: string) {
   const token = randomBytes(32).toString('base64url')
```

Patch `src/modules/access/schema.test.ts`:

```diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index 3af1f74..ce74be5 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -94,6 +94,54 @@ test('nothing with records is deleted, and only sessions and attempts go with a
   expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
 })
 
+test('a grant is for another user, and names a record whole or not at all', async () => {
+  const { id: household_id } = await household('A')
+  const { id: given_by } = await user('budi', household_id)
+  const { id: to_user_id } = await user('siti', household_id)
+  const taxpayer = { household_id, keeper_user_id: given_by, name: 'Contoh', kind: 'person' }
+  const { id: taxpayer_id } = await db
+    .insertInto('taxpayers')
+    .values(taxpayer)
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  const grant = { to_user_id, given_by, taxpayer_id }
+  const add = (more: object) =>
+    db
+      .insertInto('access_grants')
+      .values({ ...grant, ...more })
+      .execute()
+
+  await add({})
+  await add({ record_kind: 'books.account', record_id: taxpayer_id, record_label: 'Kas Contoh' })
+  await expect(add({ to_user_id: given_by })).rejects.toThrow('"access_grants_not_to_oneself"')
+  for (const part of [{ record_id: taxpayer_id }, { record_kind: 'books.account', record_label: 'Kas Contoh' }])
+    await expect(add(part)).rejects.toThrow('"access_grants_record_whole"')
+})
+
+test('a grant that was taken back still keeps its holder, giver and taxpayer, and its actions go with it', async () => {
+  const { id: household_id } = await household('A')
+  const { id: keeper_user_id } = await user('budi', household_id)
+  const { id: given_by } = await user('siti', household_id)
+  const { id: to_user_id } = await user('wati', household_id)
+  const { id: taxpayer_id } = await db
+    .insertInto('taxpayers')
+    .values({ household_id, keeper_user_id, name: 'Contoh', kind: 'person' })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  const { id: grant_id } = await db
+    .insertInto('access_grants')
+    .values({ to_user_id, given_by, taxpayer_id, taken_back_at: new Date() })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  await db.insertInto('access_grant_actions').values({ grant_id, action: 'access.taxpayer.view' }).execute()
+
+  for (const id of [given_by, to_user_id])
+    await expect(db.deleteFrom('users').where('id', '=', id).execute()).rejects.toThrow('foreign key')
+  await expect(db.deleteFrom('taxpayers').execute()).rejects.toThrow('foreign key')
+  await db.deleteFrom('access_grants').execute()
+  expect(await db.selectFrom('access_grant_actions').selectAll().execute()).toEqual([])
+})
+
 test('the reset keeps the declared actions', async () => {
   const actions = await db.selectFrom('access_actions').selectAll().orderBy('name').execute()
   expect(actions).toEqual([
```

File `src/modules/access/decide.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { can, type Resource } from './check'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const VIEW = 'access.taxpayer.view'
const EDIT = 'access.taxpayer.edit'

let household: string
let users: Record<'keeper' | 'owner' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  users = {
    keeper: await addUser(household),
    owner: await addUser(household),
    member: await addUser(household),
    stranger: await addUser(await addHousehold()),
  }
  taxpayer = await addTaxpayerOf(users.keeper, household)
})

/** The record all these tests are about: the owner's account, open or private, or one without an owner. */
const record = randomUUID()
const open = () => ({ taxpayer, id: record, owner: users.owner })
const secret = () => ({ ...open(), private: true })
const ownerless = () => ({ taxpayer, id: record, private: true })

async function asks(who: keyof typeof users, action: string, resource: Resource) {
  await signInAs(users[who])
  return can(action, resource)
}
const give = (to: keyof typeof users, by: keyof typeof users, more: object = {}, actions = [VIEW]) =>
  addGrant({ to_user_id: users[to], given_by: users[by], taxpayer_id: taxpayer, ...more }, actions)
const onRecord = { record_kind: 'books.account', record_id: record }

test.each(['member', 'stranger'] as const)('without a grant the %s sees nothing', async (who) => {
  for (const resource of [{ taxpayer }, open(), secret(), ownerless()])
    expect(await asks(who, VIEW, resource)).toBe(false)
})

test.each(['member', 'stranger'] as const)(
  'a grant on the whole taxpayer opens to the %s what is not private',
  async (who) => {
    await give(who, 'keeper')
    expect(await asks(who, VIEW, { taxpayer })).toBe(true)
    expect(await asks(who, VIEW, open())).toBe(true)
    expect(await asks(who, VIEW, ownerless())).toBe(true)
    expect(await asks(who, VIEW, secret())).toBe(false)
    expect(await asks(who, EDIT, { taxpayer })).toBe(false)

    const other = await addTaxpayerOf(users.keeper, household)
    expect(await asks(who, VIEW, { taxpayer: other })).toBe(false)
    expect(await asks(who === 'member' ? 'stranger' : 'member', VIEW, { taxpayer })).toBe(false)
  }
)

test('a grant on one record opens that record and nothing else', async () => {
  await give('stranger', 'keeper', onRecord)
  expect(await asks('stranger', VIEW, open())).toBe(true)
  expect(await asks('stranger', EDIT, open())).toBe(false)
  expect(await asks('stranger', VIEW, { ...open(), id: randomUUID() })).toBe(false)
  expect(await asks('stranger', VIEW, { taxpayer })).toBe(false)
  const other = await addTaxpayerOf(users.keeper, household)
  expect(await asks('stranger', VIEW, { ...open(), taxpayer: other })).toBe(false)
})

test('a private record is opened only by a grant that its owner gave', async () => {
  // Given while the record was open: it counts again when the record is open again.
  await give('stranger', 'keeper', onRecord)
  expect(await asks('stranger', VIEW, secret())).toBe(false)
  expect(await asks('stranger', VIEW, ownerless())).toBe(true)

  await give('stranger', 'owner', onRecord)
  expect(await asks('stranger', VIEW, secret())).toBe(true)
  // The record has another owner now, so the former owner's grant opens nothing.
  expect(await asks('stranger', VIEW, { ...secret(), owner: users.member })).toBe(false)
})

test('the keeper sees a private record of somebody else only when its owner lets them', async () => {
  expect(await asks('keeper', VIEW, secret())).toBe(false)
  await give('keeper', 'owner', onRecord)
  expect(await asks('keeper', VIEW, secret())).toBe(true)
})

test('a grant counts through its last day in UTC, and until it is taken back', async () => {
  const day = (days: number) => sql<string>`(now() at time zone 'utc')::date + ${sql.lit(days)}`
  const seen = async () => asks('stranger', VIEW, { taxpayer })

  const id = await give('stranger', 'keeper', { ends_on: day(-1) })
  expect(await seen()).toBe(false)
  for (const ends_on of [day(0), day(1), null]) {
    await db.updateTable('access_grants').set({ ends_on }).where('id', '=', id).execute()
    expect(await seen()).toBe(true)
  }
  await db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', id).execute()
  expect(await seen()).toBe(false)
})

test('a grant opens nothing of the household itself', async () => {
  await give('stranger', 'keeper', {}, [VIEW, EDIT])
  expect(await asks('stranger', 'access.household.view', { household })).toBe(false)
  expect(await asks('stranger', 'access.user.view', { household })).toBe(false)
})
```

File `src/modules/access/decide-cache.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { filterAllowed } from './check'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
// Outside a page's render React's `cache` keeps nothing. This one keeps every answer, as a render does.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <A extends unknown[], T>(run: (...args: A) => T) => {
    const kept = new Map<string, T>()
    return (...args: A) => {
      const key = JSON.stringify(args)
      if (!kept.has(key)) kept.set(key, run(...args))
      return kept.get(key)!
    }
  },
}))

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
})

test('a page that lists many records of a taxpayer asks for the keeper and the grants once', async () => {
  const household = await addHousehold()
  const keeper = await addUser(household)
  const holder = await addUser(household)
  const taxpayer = await addTaxpayerOf(keeper, household)
  await addGrant({ to_user_id: holder, given_by: keeper, taxpayer_id: taxpayer }, ['access.taxpayer.view'])
  await signInAs(holder)

  const selectFrom = vi.spyOn(db, 'selectFrom')
  const rows = Array.from({ length: 5 }, () => randomUUID())
  expect(await filterAllowed('access.taxpayer.view', rows, (id) => ({ taxpayer, id }))).toEqual(rows)
  const asked = selectFrom.mock.calls.map(([table]) => table)
  expect(asked.filter((table) => table === 'taxpayers')).toHaveLength(1)
  expect(asked.filter((table) => table === 'access_grants')).toHaveLength(1)
})
```

- [ ] **Step 2: Take over the rule and the screen text**

`python3 <take.py> <brief> src/modules/access/grant-sql.ts src/modules/access/decide.ts messages/id/access.json messages/en/access.json messages/zh/access.json`

File `src/modules/access/grant-sql.ts`:

```ts
import { sql } from 'kysely'
import 'server-only'

/** A grant counts until it is taken back, and through the whole of its last day in UTC. */
export const isLive = sql<boolean>`(access_grants.taken_back_at is null
  and (access_grants.ends_on is null or access_grants.ends_on >= (now() at time zone 'utc')::date))`

export const itsActions = sql<string[]>`array(
  select action from access_grant_actions where grant_id = access_grants.id order by action
)`
```

File `src/modules/access/decide.ts`:

```ts
import { db } from '@/db/client'
import { cache } from 'react'
import 'server-only'
import type { Resource } from './check'
import { isLive, itsActions } from './grant-sql'
import type { User } from './session'

const IN_OWN_HOUSEHOLD = ['access.household.view', 'access.user.view', 'access.taxpayer.create']

// React keeps the answers of the next two for one render, so a page that lists many records of one taxpayer asks the
// database once. A server action asks again at each call.

/** Whether the user is the taxpayer's keeper. */
export const keeps = cache(async (user: string, taxpayer: string) => {
  const kept = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('id', '=', taxpayer)
    .where('keeper_user_id', '=', user)
    .executeTakeFirst()
  return kept !== undefined
})

const liveGrants = cache((user: string) =>
  db
    .selectFrom('access_grants')
    .select(['taxpayer_id', 'record_id', 'given_by', itsActions.as('actions')])
    .where('to_user_id', '=', user)
    .where(isLive)
    .execute()
)

/** The rule: a user acts on what is their own, and on what a live grant gives them. */
export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
  if ('household' in resource) return resource.household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)

  const { taxpayer, owner, id } = resource
  if (owner === user.id) return true
  // Without an owner nobody keeps it private.
  const isPrivate = resource.private && owner !== undefined
  if (!isPrivate && (await keeps(user.id, taxpayer))) return true

  return (await liveGrants(user.id)).some((grant) => {
    if (grant.taxpayer_id !== taxpayer || !grant.actions.includes(action)) return false
    if (grant.record_id === null) return !isPrivate
    return grant.record_id === id && (!isPrivate || grant.given_by === owner)
  })
}
```

Patch `messages/id/access.json`:

```diff
diff --git a/messages/id/access.json b/messages/id/access.json
index 7fb4393..7017f31 100644
--- a/messages/id/access.json
+++ b/messages/id/access.json
@@ -44,5 +44,34 @@
     "isSelf": "Ini saya sendiri",
     "save": "Simpan",
     "nameLength": "Nama harus 1 sampai 100 karakter."
+  },
+  "grants": {
+    "title": "Akses",
+    "give": "Beri akses",
+    "to": "Kepada",
+    "username": "Nama pengguna",
+    "scopeAll": "Semua catatan wajib pajak ini",
+    "preset": {
+      "view": "Hanya lihat",
+      "bookkeeping": "Pembukuan",
+      "everything": "Semua"
+    },
+    "endsOn": "Berakhir pada (opsional)",
+    "until": "sampai {date}",
+    "save": "Simpan",
+    "takeBack": "Cabut",
+    "none": "Belum ada akses yang diberikan.",
+    "givenToYou": "Diberikan kepada Anda",
+    "userNotFound": "Pengguna tidak ditemukan.",
+    "self": "Anda tidak dapat memberi akses kepada diri sendiri.",
+    "noActions": "Pilih setidaknya satu tindakan.",
+    "endInPast": "Tanggal berakhir tidak sah atau sudah lewat."
+  },
+  "actions": {
+    "taxpayer": {
+      "title": "Wajib pajak",
+      "view": "Lihat wajib pajak",
+      "edit": "Ubah nama wajib pajak"
+    }
   }
 }
```

Patch `messages/en/access.json`:

```diff
diff --git a/messages/en/access.json b/messages/en/access.json
index dc9edbb..1948a75 100644
--- a/messages/en/access.json
+++ b/messages/en/access.json
@@ -44,5 +44,34 @@
     "isSelf": "This is me",
     "save": "Save",
     "nameLength": "The name needs 1 to 100 characters."
+  },
+  "grants": {
+    "title": "Access",
+    "give": "Give access",
+    "to": "To",
+    "username": "User name",
+    "scopeAll": "Everything under this taxpayer",
+    "preset": {
+      "view": "View only",
+      "bookkeeping": "Bookkeeping",
+      "everything": "Everything"
+    },
+    "endsOn": "Ends on (optional)",
+    "until": "until {date}",
+    "save": "Save",
+    "takeBack": "Take back",
+    "none": "No access given yet.",
+    "givenToYou": "Given to you",
+    "userNotFound": "No such user.",
+    "self": "You cannot give access to yourself.",
+    "noActions": "Choose at least one action.",
+    "endInPast": "The end date is not valid or is in the past."
+  },
+  "actions": {
+    "taxpayer": {
+      "title": "Taxpayer",
+      "view": "View the taxpayer",
+      "edit": "Rename the taxpayer"
+    }
   }
 }
```

Patch `messages/zh/access.json`:

```diff
diff --git a/messages/zh/access.json b/messages/zh/access.json
index eb4ad99..2250d5c 100644
--- a/messages/zh/access.json
+++ b/messages/zh/access.json
@@ -44,5 +44,34 @@
     "isSelf": "这是我本人",
     "save": "保存",
     "nameLength": "名称长度须为 1 至 100 个字符。"
+  },
+  "grants": {
+    "title": "访问权限",
+    "give": "授予访问权限",
+    "to": "授予对象",
+    "username": "用户名",
+    "scopeAll": "该纳税人名下的全部记录",
+    "preset": {
+      "view": "仅查看",
+      "bookkeeping": "记账",
+      "everything": "全部"
+    },
+    "endsOn": "截止日期（可选）",
+    "until": "至 {date}",
+    "save": "保存",
+    "takeBack": "收回",
+    "none": "尚未授予任何访问权限。",
+    "givenToYou": "授予您的访问权限",
+    "userNotFound": "找不到该用户。",
+    "self": "不能向自己授予访问权限。",
+    "noActions": "请至少选择一项操作。",
+    "endInPast": "截止日期无效或已过。"
+  },
+  "actions": {
+    "taxpayer": {
+      "title": "纳税人",
+      "view": "查看纳税人",
+      "edit": "重命名纳税人"
+    }
   }
 }
```

- [ ] **Step 3: Run the tests**

Run: `npm test -- src/modules/access/schema.test.ts src/modules/access/decide src/modules/access/check.test.ts src/i18n`
Expected: PASS. Then `npm run typecheck` and `npm run lint`: no error.

- [ ] **Step 4: Commit**

```bash
git add db/migrations src/db/types.ts src/modules/access messages
git commit -m "feat: grants of access, and the rule that reads them (#12)"
```

- [ ] **Step 5: Prove the tests** (`npm test -- src/modules/access/decide`)

1. `decide.ts`: `if (grant.record_id === null) return !isPrivate` → `return true`. Fails: "a grant on the whole taxpayer opens to the member what is not private".
2. `decide.ts`: `(!isPrivate || grant.given_by === owner)` → `true`. Fails: "a private record is opened only by a grant that its owner gave".
3. `decide.ts`: `resource.private && owner !== undefined` → `resource.private`. Fails: "a grant on the whole taxpayer opens …" on the record without an owner.
4. `decide.ts`: drop `grant.taxpayer_id !== taxpayer ||`. Fails: "a grant on the whole taxpayer …" and "a grant on one record …".
5. `decide.ts`: `const liveGrants = cache(` → `const liveGrants = (` … without `cache`; then the same for `keeps`. Fails each time: `decide-cache.test.ts`.
6. `grant-sql.ts`: `>=` → `>`. Fails: "a grant counts through its last day in UTC …".
7. `grant-sql.ts`: `access_grants.taken_back_at is null` → `true`. Fails: the same test, at its end.

### Task 2: Giving, taking back and listing

**Files:**
- Create: `src/modules/access/grants.ts`
- Modify: `src/modules/access/events.ts`
- Test: `src/modules/access/grants.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: from Task 1 the two tables, `isLive` and `itsActions` of `grant-sql.ts`, `keeps` of `decide.ts` and `addGrant` of `test-support.ts`.
- Produces: `RecordRef`, `GrantRow`, `Result`, `mayGive`, `offeredActions`, `giveAccess`, `takeBack`, `grantsOf`, `grantsToMe`, `removeRecordGrants`, as in the code below. An `error` is a key of the namespace `access`.

- [ ] **Step 1: Take over the test and see it fail**

`python3 <take.py> <brief> src/modules/access/grants.test.ts`

Run: `npm test -- src/modules/access/grants.test.ts`
Expected: FAIL, `./grants` cannot be resolved. The breaks of Step 5 show that the assertions tell.

File `src/modules/access/grants.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { can, requireUser } from './check'
import {
  giveAccess,
  grantsOf,
  grantsToMe,
  mayGive,
  offeredActions,
  removeRecordGrants,
  takeBack,
  type RecordRef,
} from './grants'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const VIEW = 'access.taxpayer.view'
const EDIT = 'access.taxpayer.edit'
const invented = ['test.account.create', 'test.account.post', 'test.account.view', 'test.accounts.view']

// The reset keeps the declared actions, so the invented ones are taken out again for the next file.
beforeAll(() =>
  db
    .insertInto('access_actions')
    .values([...invented.map((name) => ({ name })), { name: 'test.account.close', scope: 'household' }])
    .execute()
)
afterAll(async () => {
  await resetDatabase()
  await db.deleteFrom('access_actions').where('name', 'like', 'test.%').execute()
})

let household: string
let users: Record<'keeper' | 'owner' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  users = {
    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh' }),
    owner: await addUser(household, { username: 'siti', display_name: 'Siti Contoh' }),
    member: await addUser(household, { username: 'wati', display_name: 'Wati Contoh' }),
    stranger: await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' }),
  }
  taxpayer = await addTaxpayerOf(users.keeper, household, 'Toko Contoh')
})

const as = (who: keyof typeof users) => signInAs(users[who])
/** An account of the owner. */
const account = (more: Partial<RecordRef> = {}): RecordRef => ({
  kind: 'test.account',
  id: randomUUID(),
  label: 'Kas Contoh',
  owner: users.owner,
  ...more,
})
const utcDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const refused = (error: string) => ({ ok: false, error })
const done = { ok: true }

const events = () =>
  db
    .selectFrom('access_events')
    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .orderBy('id')
    .execute()
const stored = () =>
  db
    .selectFrom('access_grants')
    .select(['id', 'taken_back_at', sql<string | null>`ends_on::text`.as('ends_on')])
    .orderBy('created_at')
    .execute()
const actionsOf = async (grant: string) => {
  const rows = await db.selectFrom('access_grant_actions').select('action').where('grant_id', '=', grant).execute()
  return rows.map(({ action }) => action).sort()
}

test('who may give: the keeper, and for a private record its owner alone', async () => {
  const answers = async (record?: RecordRef) => {
    const may = []
    for (const who of ['keeper', 'owner', 'member', 'stranger'] as const) {
      await as(who)
      if (await mayGive(taxpayer, record)) may.push(who)
    }
    return may
  }
  expect(await answers()).toEqual(['keeper'])
  expect(await answers(account())).toEqual(['keeper'])
  expect(await answers(account({ private: true }))).toEqual(['owner'])
  // Without an owner nobody keeps it private.
  expect(await answers(account({ private: true, owner: undefined }))).toEqual(['keeper'])
})

test('nobody may give access to what is no taxpayer', async () => {
  await as('keeper')
  expect(await mayGive(taxpayer.toUpperCase())).toBe(true)
  for (const id of ['', 'x', `${taxpayer}x`, randomUUID()]) {
    expect(await mayGive(id)).toBe(false)
    expect(await grantsOf(id)).toEqual([])
    expect(await giveAccess({ toUsername: 'joko', taxpayer: id, actions: [VIEW] })).toEqual(refused('denied'))
  }
})

test('offers the taxpayer actions, and for a record those of its kind that need no new record', async () => {
  await as('member')
  expect(await offeredActions()).toEqual([EDIT, VIEW, ...invented])
  expect(await offeredActions(account())).toEqual(['test.account.post', 'test.account.view'])
})

test('gives access: the grant, its actions and the event', async () => {
  await as('keeper')
  expect(await giveAccess({ toUsername: ' JOKO ', taxpayer, actions: [VIEW, EDIT, VIEW], endsOn: '' })).toEqual(done)

  const [grant] = await stored()
  expect(grant).toMatchObject({ taken_back_at: null, ends_on: null })
  expect(await actionsOf(grant.id)).toEqual([EDIT, VIEW])
  const nothing = { record_kind: null, record_id: null, ends_on: null }
  expect(await events()).toEqual([
    {
      kind: 'grant_given',
      actor: users.keeper,
      subject: users.stranger,
      detail: { grant: grant.id, taxpayer, actions: [VIEW, EDIT], ...nothing },
    },
  ])
  await as('stranger')
  expect(await can(EDIT, { taxpayer })).toBe(true)
})

test('the event holds the ids as they are stored', async () => {
  await as('keeper')
  await giveAccess({ toUsername: 'joko', taxpayer: taxpayer.toUpperCase(), actions: [VIEW] })
  expect((await events())[0].detail).toMatchObject({ taxpayer })
})

test('gives access to one record until a day', async () => {
  await as('owner')
  const record = account({ private: true })
  const endsOn = utcDay(0)
  const given = { toUsername: 'wati', taxpayer, record, actions: ['test.account.post'], endsOn }
  expect(await giveAccess(given)).toEqual(done)
  expect((await events())[0].detail).toMatchObject({
    record_kind: 'test.account',
    record_id: record.id,
    ends_on: endsOn,
  })
  expect(await grantsOf(taxpayer, record)).toMatchObject([
    { record: { kind: 'test.account', id: record.id, label: 'Kas Contoh' }, endsOn, actions: ['test.account.post'] },
  ])
})

test('each refusal says why and stores nothing', async () => {
  await addUser(household, { username: 'mati', switched_off_at: new Date() })
  const give = (more: Partial<Parameters<typeof giveAccess>[0]>) =>
    giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW], ...more })

  // Whoever may not give learns nothing about user names either.
  for (const who of ['owner', 'member', 'stranger'] as const) {
    await as(who)
    expect(await give({ toUsername: 'nobody' })).toEqual(refused('denied'))
  }
  await as('keeper')
  expect(await give({ record: account({ private: true }), actions: ['test.account.view'] })).toEqual(refused('denied'))
  for (const toUsername of ['', 'nobody', 'x y', 'mati'])
    expect(await give({ toUsername })).toEqual(refused('grants.userNotFound'))
  expect(await give({ toUsername: 'budi' })).toEqual(refused('grants.self'))
  expect(await give({ actions: [] })).toEqual(refused('grants.noActions'))
  for (const action of ['access.taxpayer.create', 'test.account.close', 'test.account.burn', ''])
    expect(await give({ actions: [VIEW, action] })).toEqual(refused('denied'))
  for (const action of ['test.account.create', 'test.accounts.view', VIEW])
    expect(await give({ record: account(), actions: [action] })).toEqual(refused('denied'))
  for (const endsOn of [utcDay(-1), '2999-02-30', '2999-13-01', '2999-1-1', 'tomorrow', `${utcDay(1)}T00:00`])
    expect(await give({ endsOn })).toEqual(refused('grants.endInPast'))

  expect(await stored()).toEqual([])
  expect(await events()).toEqual([])
})

test('the keeper takes back a grant on the whole taxpayer, once', async () => {
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, ends_on: utcDay(-3) }, [VIEW])
  for (const who of ['owner', 'member', 'stranger'] as const) {
    await as(who)
    expect(await takeBack(id)).toEqual(refused('denied'))
  }
  await as('keeper')
  for (const unknown of ['', 'x', randomUUID()]) expect(await takeBack(unknown)).toEqual(refused('denied'))
  // It is no grant on a record.
  expect(await takeBack(id, account())).toEqual(refused('denied'))
  expect(await events()).toEqual([])

  expect(await takeBack(id)).toEqual(done)
  const first = await stored()
  expect(first[0].taken_back_at).toBeInstanceOf(Date)
  const nothing = { record_kind: null, record_id: null }
  expect(await events()).toEqual([
    {
      kind: 'grant_taken_back',
      actor: users.keeper,
      subject: users.stranger,
      detail: { grant: id, taxpayer, actions: [VIEW], ends_on: utcDay(-3), ...nothing },
    },
  ])

  expect(await takeBack(id)).toEqual(done)
  expect(await stored()).toEqual(first)
  expect(await events()).toHaveLength(1)
})

test('two that take a grant back at once write one event', async () => {
  const id = await addGrant({ to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }, [VIEW])
  await as('keeper')
  expect(await Promise.all([takeBack(id), takeBack(id), takeBack(id)])).toEqual([done, done, done])
  expect(await events()).toHaveLength(1)
})

test('the owner takes back a grant on a private record, and the keeper does not', async () => {
  const record = account({ private: true })
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, record_kind: record.kind, record_id: record.id }, ['test.account.view'])

  await as('keeper')
  expect(await takeBack(id, record)).toEqual(refused('denied'))
  // Without the record nobody can tell who owns it.
  expect(await takeBack(id)).toEqual(refused('denied'))
  await as('owner')
  for (const other of [account({ private: true }), { ...record, kind: 'test.accounts' }])
    expect(await takeBack(id, other)).toEqual(refused('denied'))
  expect(await takeBack(id, record)).toEqual(done)
  expect((await events())[0].detail).toMatchObject({ grant: id, record_kind: record.kind, record_id: record.id })
})

test('lists live grants only, newest first, to whoever may give them and to their holder', async () => {
  const record = account()
  const whole = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const at = (minutes: number) => ({ created_at: new Date(Date.now() - minutes * 60_000) })
  const older = await addGrant({ ...whole, ...at(5) }, [VIEW])
  const newer = await addGrant({ ...whole, ...at(1), ends_on: utcDay(0) }, [VIEW, EDIT])
  await addGrant({ ...whole, taken_back_at: new Date() }, [VIEW])
  await addGrant({ ...whole, ends_on: utcDay(-1) }, [VIEW])
  const onRecord = await addGrant({ ...whole, ...at(3), record_kind: record.kind, record_id: record.id }, [
    'test.account.view',
  ])
  const other = await addTaxpayerOf(users.keeper, household)
  await addGrant({ ...whole, taxpayer_id: other, to_user_id: users.member }, [VIEW])

  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id)
  await as('keeper')
  const rows = await grantsOf(taxpayer)
  expect(ids(rows)).toEqual([newer, older])
  expect(rows[0]).toEqual({
    id: newer,
    holder: { username: 'joko', displayName: 'Joko Contoh' },
    giver: { username: 'budi', displayName: 'Budi Contoh' },
    taxpayer: { id: taxpayer, name: 'Toko Contoh', household: 'Rumah Contoh' },
    record: null,
    actions: [EDIT, VIEW],
    endsOn: utcDay(0),
    givenAt: expect.any(Date),
  })
  expect(ids(await grantsOf(taxpayer, record))).toEqual([onRecord])
  expect(await grantsOf(taxpayer, account())).toEqual([])
  expect(await grantsOf(taxpayer, { ...record, private: true })).toEqual([])
  expect(await grantsToMe()).toEqual([])

  await as('stranger')
  expect(ids(await grantsToMe())).toEqual([newer, onRecord, older])
  expect(await grantsOf(taxpayer)).toEqual([])
  expect(await grantsOf(taxpayer, record)).toEqual([])
})

test('removes the grants of one record in the transaction it is given', async () => {
  const [record, other] = [account(), account()]
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  const on = ({ kind, id }: RecordRef) => ({ ...grant, record_kind: kind, record_id: id })
  await addGrant(on(record), ['test.account.view'])
  await addGrant({ ...on(record), taken_back_at: new Date() }, ['test.account.view'])
  const kept = [await addGrant(on(other), ['test.account.view']), await addGrant(grant, [VIEW])].sort()
  await as('keeper')
  const user = await requireUser()
  const remove = ({ kind, id }: RecordRef) => db.transaction().execute((trx) => removeRecordGrants(kind, id, user, trx))

  const undone = db.transaction().execute(async (trx) => {
    await removeRecordGrants(record.kind, record.id, user, trx)
    throw new Error('undone')
  })
  await expect(undone).rejects.toThrow('undone')
  expect(await stored()).toHaveLength(4)
  expect(await events()).toEqual([])

  await remove(record)
  expect((await stored()).map(({ id }) => id).sort()).toEqual(kept)
  await remove(record)
  expect(await events()).toEqual([
    {
      kind: 'grants_removed',
      actor: users.keeper,
      subject: null,
      detail: { record_kind: record.kind, record_id: record.id, count: 2 },
    },
  ])
})

test('removing grants waits for no second connection', async () => {
  const record = account()
  const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
  await addGrant({ ...grant, record_kind: record.kind, record_id: record.id }, ['test.account.view'])
  await as('keeper')
  const user = await requireUser()
  await db.transaction().execute(async (trx) => {
    const others = (['selectFrom', 'insertInto', 'updateTable', 'deleteFrom', 'transaction'] as const).map((start) =>
      vi.spyOn(db, start)
    )
    await removeRecordGrants(record.kind, record.id, user, trx)
    for (const other of others) {
      expect(other).not.toHaveBeenCalled()
      other.mockRestore()
    }
  })
  expect(await stored()).toEqual([])
})

test('nobody signed in is sent to the sign-in page', async () => {
  for (const ask of [
    () => mayGive(taxpayer),
    () => offeredActions(),
    () => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] }),
    () => takeBack(randomUUID()),
    () => grantsOf(taxpayer),
    () => grantsToMe(),
  ])
    await expect(ask()).rejects.toThrow('redirect to /sign-in')
})
```

- [ ] **Step 2: Take over the functions**

`python3 <take.py> <brief> src/modules/access/events.ts src/modules/access/grants.ts`

Patch `src/modules/access/events.ts`:

```diff
diff --git a/src/modules/access/events.ts b/src/modules/access/events.ts
index c59c745..d4c4969 100644
--- a/src/modules/access/events.ts
+++ b/src/modules/access/events.ts
@@ -1,4 +1,4 @@
-import type { DB } from '@/db/types'
+import type { DB, JsonObject } from '@/db/types'
 import type { Kysely } from 'kysely'
 import 'server-only'
 
@@ -11,9 +11,12 @@ type Event = {
     | 'sign_out'
     | 'taxpayer_created'
     | 'taxpayer_renamed'
+    | 'grant_given'
+    | 'grant_taken_back'
+    | 'grants_removed'
   actor?: string
   subject?: string
-  detail?: Record<string, string>
+  detail?: JsonObject
 }
 
 /** Writes the audit log. `detail` never holds a password, a code, a key, a token or anything typed to sign in. */
```

File `src/modules/access/grants.ts`:

```ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { requireUser, type User } from './check'
import { keeps } from './decide'
import { writeEvent } from './events'
import { isLive, itsActions } from './grant-sql'
import { cleanUsername } from './username'

/**
 * One record that access is given to. The part that owns the record builds it from its own table; nothing in it comes
 * from a browser. `kind` is the first two words of the record's actions, for example `books.account`.
 */
export type RecordRef = { kind: string; id: string; label: string; owner?: string; private?: boolean }

export type GrantRow = {
  id: string
  holder: { username: string; displayName: string }
  giver: { username: string; displayName: string }
  /** `household` is its name. */
  taxpayer: { id: string; name: string; household: string }
  /** Null when the grant is for everything under the taxpayer. */
  record: { kind: string; id: string; label: string } | null
  actions: string[]
  /** YYYY-MM-DD */
  endsOn: string | null
  givenAt: Date
}

/** `error` is a key of the screen text `access`. */
export type Result = { ok: true } | { ok: false; error: string }

const refused = (error: string): Result => ({ ok: false, error })

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** Read as text: `pg` would make a date a time in the server's zone. */
const endsOnText = sql<string | null>`access_grants.ends_on::text`

/** Whether the signed-in user gives and takes back access: a private record's owner, and else the taxpayer's keeper. */
export async function mayGive(taxpayer: string, record?: RecordRef): Promise<boolean> {
  const user = await requireUser()
  if (record?.private && record.owner) return record.owner === user.id
  return UUID.test(taxpayer) && keeps(user.id, taxpayer.toLowerCase())
}

/** The actions that can be given: for a taxpayer, or for one record that exists. */
export async function offeredActions(record?: RecordRef): Promise<string[]> {
  await requireUser()
  const rows = await db.selectFrom('access_actions').select('name').where('scope', '=', 'taxpayer').execute()
  const names = rows.map(({ name }) => name).sort()
  return record ? names.filter((name) => name.startsWith(`${record.kind}.`) && !name.endsWith('.create')) : names
}

/** Whether the text is a day, YYYY-MM-DD, that has not passed in UTC. */
function isDayToCome(text: string) {
  const day = new Date(`${text}T00:00:00Z`)
  // JavaScript moves a day like 2026-02-30 into the next month.
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) return false
  return text >= new Date().toISOString().slice(0, 10)
}

export async function giveAccess(input: {
  toUsername: string
  taxpayer: string
  record?: RecordRef
  actions: string[]
  /** A day, YYYY-MM-DD. Empty means no end. */
  endsOn?: string
}): Promise<Result> {
  const { record } = input
  const giver = await requireUser()
  if (!(await mayGive(input.taxpayer, record))) return refused('denied')

  const username = cleanUsername(input.toUsername)
  const holder =
    username &&
    (await db
      .selectFrom('users')
      .select('id')
      .where('username', '=', username)
      .where('switched_off_at', 'is', null)
      .executeTakeFirst())
  if (!holder) return refused('grants.userNotFound')
  if (holder.id === giver.id) return refused('grants.self')

  const actions = [...new Set(input.actions)]
  if (actions.length === 0) return refused('grants.noActions')
  const offered = await offeredActions(record)
  if (!actions.every((action) => offered.includes(action))) return refused('denied')
  const ends_on = input.endsOn || null
  if (ends_on && !isDayToCome(ends_on)) return refused('grants.endInPast')

  await db.transaction().execute(async (trx) => {
    const grant = await trx
      .insertInto('access_grants')
      .values({
        to_user_id: holder.id,
        taxpayer_id: input.taxpayer,
        record_kind: record?.kind,
        record_id: record?.id,
        record_label: record?.label,
        given_by: giver.id,
        ends_on,
      })
      .returning(['id', 'taxpayer_id', 'record_kind', 'record_id'])
      .executeTakeFirstOrThrow()
    await trx
      .insertInto('access_grant_actions')
      .values(actions.map((action) => ({ grant_id: grant.id, action })))
      .execute()
    const { id, taxpayer_id: taxpayer, record_kind, record_id } = grant
    await writeEvent(trx, {
      kind: 'grant_given',
      actor: giver.id,
      subject: holder.id,
      detail: { grant: id, taxpayer, record_kind, record_id, actions, ends_on },
    })
  })
  return { ok: true }
}

/** Takes a grant back. For a grant on one record, the part that owns the record passes it. */
export async function takeBack(grantId: string, record?: RecordRef): Promise<Result> {
  const user = await requireUser()
  if (!UUID.test(grantId)) return refused('denied')
  const grant = await db
    .selectFrom('access_grants')
    .select(['id', 'to_user_id', 'taxpayer_id', 'record_kind', 'record_id'])
    .select([itsActions.as('actions'), endsOnText.as('ends_on')])
    .where('id', '=', grantId)
    .executeTakeFirst()
  if (!grant) return refused('denied')
  if (grant.record_kind !== (record?.kind ?? null) || grant.record_id !== (record?.id ?? null)) return refused('denied')
  if (!(await mayGive(grant.taxpayer_id, record))) return refused('denied')

  await db.transaction().execute(async (trx) => {
    const taken = await trx
      .updateTable('access_grants')
      .set({ taken_back_at: sql`now()` })
      .where('id', '=', grant.id)
      .where('taken_back_at', 'is', null)
      .returning('id')
      .executeTakeFirst()
    if (!taken) return
    const { id, to_user_id: subject, taxpayer_id: taxpayer, record_kind, record_id, actions, ends_on } = grant
    await writeEvent(trx, {
      kind: 'grant_taken_back',
      actor: user.id,
      subject,
      detail: { grant: id, taxpayer, record_kind, record_id, actions, ends_on },
    })
  })
  return { ok: true }
}

/** The live grants, newest first, narrowed by the caller. */
const liveGrants = () =>
  db
    .selectFrom('access_grants')
    .innerJoin('users as holder', 'holder.id', 'access_grants.to_user_id')
    .innerJoin('users as giver', 'giver.id', 'access_grants.given_by')
    .innerJoin('taxpayers', 'taxpayers.id', 'access_grants.taxpayer_id')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .select(['access_grants.id', 'record_kind', 'record_id', 'record_label', 'access_grants.created_at'])
    .select(['holder.username as holder_username', 'holder.display_name as holder_name'])
    .select(['giver.username as giver_username', 'giver.display_name as giver_name'])
    .select(['taxpayers.id as taxpayer_id', 'taxpayers.name as taxpayer_name', 'households.name as household_name'])
    .select([itsActions.as('actions'), endsOnText.as('ends_on')])
    .where(isLive)
    .orderBy('access_grants.created_at', 'desc')

const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>>[number]): GrantRow => ({
  id: row.id,
  holder: { username: row.holder_username, displayName: row.holder_name },
  giver: { username: row.giver_username, displayName: row.giver_name },
  taxpayer: { id: row.taxpayer_id, name: row.taxpayer_name, household: row.household_name },
  // The table keeps the three together.
  record: row.record_id ? { kind: row.record_kind!, id: row.record_id, label: row.record_label! } : null,
  actions: row.actions,
  endsOn: row.ends_on,
  givenAt: row.created_at,
})

/** The live grants on the whole taxpayer, or on the one record; none for a user who may not give access there. */
export async function grantsOf(taxpayer: string, record?: RecordRef): Promise<GrantRow[]> {
  if (!(await mayGive(taxpayer, record))) return []
  const grants = liveGrants().where('access_grants.taxpayer_id', '=', taxpayer)
  const narrowed = record
    ? grants.where('record_kind', '=', record.kind).where('record_id', '=', record.id)
    : grants.where('record_id', 'is', null)
  return (await narrowed.execute()).map(toRow)
}

/** The signed-in user's own live grants. */
export async function grantsToMe(): Promise<GrantRow[]> {
  const { id } = await requireUser()
  return (await liveGrants().where('to_user_id', '=', id).execute()).map(toRow)
}

/**
 * Deletes every grant on a record that is being deleted. The part that owns the record has authorised that, and calls
 * this in the same transaction. It uses no other connection, because the caller may hold a lock.
 */
export async function removeRecordGrants(kind: string, id: string, user: User, trx: Transaction<DB>): Promise<void> {
  const removed = await trx
    .deleteFrom('access_grants')
    .where('record_kind', '=', kind)
    .where('record_id', '=', id)
    .returning('id')
    .execute()
  if (removed.length === 0) return
  await writeEvent(trx, {
    kind: 'grants_removed',
    actor: user.id,
    detail: { record_kind: kind, record_id: id, count: removed.length },
  })
}
```

- [ ] **Step 3: Run the tests**

Run: `npm test -- src/modules/access/grants.test.ts src/modules/access/schema.test.ts`
Expected: PASS. Then `npm run typecheck` and `npm run lint`: no error.

- [ ] **Step 4: Commit**

```bash
git add src/modules/access
git commit -m "feat: give access, take it back and list it (#12)"
```

- [ ] **Step 5: Prove the tests** (all in `grants.ts`; `npm test -- src/modules/access/grants.test.ts`)

1. `mayGive`: drop the line about `record?.private`. Fails: "who may give …" and "the owner takes back …".
2. `mayGive`: `UUID.test(taxpayer) &&` dropped. Fails: "nobody may give access to what is no taxpayer", with a database error.
3. `giveAccess`: drop the line with `mayGive`. Fails: "each refusal says why and stores nothing".
4. `giveAccess`: drop `.where('switched_off_at', 'is', null)`. Fails: the same test, on `mati`.
5. `giveAccess`: `[...new Set(input.actions)]` → `input.actions`. Fails: "gives access: the grant, its actions and the event", with a duplicate key error.
6. `isDayToCome`: drop the comparison with `day.toISOString()`. Fails: "each refusal …", on `2999-02-30`.
7. `offeredActions`: drop `&& !name.endsWith('.create')`; then, separately, change `` `${record.kind}.` `` to `record.kind`; then drop `.where('scope', '=', 'taxpayer')`. Fails each time: "offers the taxpayer actions …".
8. `takeBack`: drop the line that compares `record_kind` and `record_id`. Fails: "the keeper takes back …" and "the owner takes back …".
9. `takeBack`: drop `.where('taken_back_at', 'is', null)`. Fails: "the keeper takes back …, once" and "two that take a grant back at once …".
10. `grantsOf`: drop the line with `mayGive`. Fails: "lists live grants only …".
11. `grantsOf`: `grants.where('record_id', 'is', null)` → `grants`. Fails: the same test.
12. `removeRecordGrants`: the delete on `db` in place of `trx`. Fails: "removes the grants of one record …" and "removing grants waits for no second connection".

### Task 3: The grant form and what fills it

**Files:**
- Create: `src/components/ui/grant-presets.ts`
- Create: `src/components/ui/grant-form.tsx`
- Create: `src/components/ui/take-back-button.tsx`
- Create: `src/modules/access/grant-form-data.ts`
- Modify: `src/modules/access/households.ts`
- Test: `src/components/ui/grant-presets.test.ts`
- Test: `src/components/ui/grant-form.test.tsx`
- Test: `src/modules/access/grant-form-data.test.ts`
- Test: `src/modules/access/households.test.tsx`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 the screen text; from Task 2 `Result`, `RecordRef`, `mayGive` and `offeredActions`.
- Produces: `GrantForm`, `TakeBackButton`, `presetActions`, `grantFormData(record?): Promise<{ users, groups }>`; in `households.ts` `ownHouseholdUsers()`, `taxpayerName(taxpayer): Promise<string | null>`, and `mayEdit` and `mayGive` on each taxpayer that `ownHousehold()` gives. `mayEdit`, `mayGive` and `taxpayerName` are tested through the pages of Task 4.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/components/ui/grant-presets.test.ts src/components/ui/grant-form.test.tsx src/modules/access/grant-form-data.test.ts`

Run: `npm test -- src/components/ui/grant src/modules/access/grant-form-data.test.ts`
Expected: FAIL, the modules cannot be resolved.

File `src/components/ui/grant-presets.test.ts`:

```ts
import { expect, test } from 'vitest'
import { presetActions } from './grant-presets'

const names = [
  'books.account.delete',
  'books.account.post',
  'books.account.view',
  'books.entry.create',
  'tax.view.edit',
]

test.each([
  ['view', ['books.account.view']],
  ['bookkeeping', ['books.account.post', 'books.account.view', 'books.entry.create', 'tax.view.edit']],
  ['everything', names],
] as const)('%s ticks by the last word of the name', (preset, ticked) => {
  expect(presetActions(preset, names)).toEqual(ticked)
})
```

File `src/components/ui/grant-form.test.tsx`:

```tsx
import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { GrantForm } from './grant-form'
import { TakeBackButton } from './take-back-button'

const render = async (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
      {node}
    </NextIntlClientProvider>
  )
const action = async () => ({ ok: true }) as const

test('the grant form suggests the users, names every box and ticks none', async () => {
  const html = await render(
    <GrantForm
      users={[{ username: 'siti', displayName: 'Siti Contoh' }]}
      groups={[
        { heading: 'Accounts', boxes: [{ name: 'books.account.view', label: 'View the account' }] },
        { heading: 'Entries', boxes: [{ name: 'books.entry.edit', label: 'Change the entry' }] },
      ]}
      action={action}
      hidden={{ taxpayer: 'the-taxpayer' }}
    />
  )
  expect(html).toContain('<option value="siti">Siti Contoh</option>')
  const list = html.match(/<datalist id="([^"]+)"/)![1]
  expect(html).toMatch(new RegExp(`<input[^>]* list="${list}"[^>]* name="toUsername"`))
  expect(html).toContain('<input type="hidden" name="taxpayer" value="the-taxpayer"/>')
  expect(html).toMatch(/<input[^>]* type="date"[^>]* name="endsOn"/)
  for (const text of ['Accounts', 'View the account', 'Entries', 'Change the entry']) expect(html).toContain(text)
  for (const text of ['View only', 'Bookkeeping', 'Everything', 'Ends on (optional)', 'Save'])
    expect(html).toContain(text)

  expect(html.match(/role="checkbox"/g)).toHaveLength(2)
  expect(html).not.toContain('aria-checked="true"')
  expect(html).not.toContain('name="action"')
})

test('the button to take a grant back sends its id and the fields of the page', async () => {
  const html = await render(<TakeBackButton grantId="the-grant" action={action} hidden={{ account: 'the-account' }} />)
  expect(html).toContain('<input type="hidden" name="grantId" value="the-grant"/>')
  expect(html).toContain('<input type="hidden" name="account" value="the-account"/>')
  expect(html).toContain('Take back')
})
```

File `src/modules/access/grant-form-data.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createTranslator } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { grantFormData } from './grant-form-data'
import { addHousehold, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
// Outside a server component next-intl exports stand-ins that throw. The part `test` is invented, and so are its texts.
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    createTranslator({
      locale: 'en',
      messages: {
        ...(await loadMessages('en')),
        test: { actions: { account: { title: 'Accounts', post: 'Post to it', view: 'View it' } } },
      },
    }),
}))

beforeAll(() =>
  db
    .insertInto('access_actions')
    .values([{ name: 'test.account.post' }, { name: 'test.account.view' }])
    .execute()
)
afterAll(() => db.deleteFrom('access_actions').where('name', 'like', 'test.%').execute())

let budi: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  const household = await addHousehold()
  budi = await addUser(household, { username: 'budi' })
  await addUser(household, { username: 'wati', display_name: 'Wati Contoh' })
  await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  await addUser(household, { username: 'mati', switched_off_at: new Date() })
  await addUser(await addHousehold(), { username: 'joko' })
  await signInAs(budi)
})

const taxpayerGroup = {
  heading: 'Taxpayer',
  boxes: [
    { name: 'access.taxpayer.edit', label: 'Rename the taxpayer' },
    { name: 'access.taxpayer.view', label: 'View the taxpayer' },
  ],
}
const accountGroup = {
  heading: 'Accounts',
  boxes: [
    { name: 'test.account.post', label: 'Post to it' },
    { name: 'test.account.view', label: 'View it' },
  ],
}

test('suggests the others of the household who are switched on, and has one group for each kind of record', async () => {
  expect(await grantFormData()).toEqual({
    users: [
      { username: 'siti', displayName: 'Siti Contoh' },
      { username: 'wati', displayName: 'Wati Contoh' },
    ],
    groups: [taxpayerGroup, accountGroup],
  })
})

test('for one record it has the group of its kind alone', async () => {
  const { groups } = await grantFormData({ kind: 'test.account', id: randomUUID(), label: 'Kas Contoh' })
  expect(groups).toEqual([accountGroup])
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  await expect(grantFormData()).rejects.toThrow('redirect to /sign-in')
})
```

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief> src/components/ui/grant-presets.ts src/components/ui/grant-form.tsx src/components/ui/take-back-button.tsx src/modules/access/grant-form-data.ts src/modules/access/households.ts`

File `src/components/ui/grant-presets.ts`:

```ts
export const presets = ['view', 'bookkeeping', 'everything'] as const

/** The actions that a preset ticks: it goes by the last word of an action's name. */
export function presetActions(preset: (typeof presets)[number], names: string[]): string[] {
  if (preset === 'view') return names.filter((name) => name.endsWith('.view'))
  if (preset === 'bookkeeping') return names.filter((name) => !name.endsWith('.delete'))
  return names
}
```

File `src/components/ui/grant-form.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField, CheckboxGroup } from '@/components/catalyst/checkbox'
import { Field, Fieldset, Label, Legend } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import type { Result } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import { useActionState, useId, useState } from 'react'
import { FormError } from './form-error'
import { presetActions, presets } from './grant-presets'

type Props = {
  /** The people suggested. Any other user name can be typed. */
  users: { username: string; displayName: string }[]
  groups: { heading: string; boxes: { name: string; label: string }[] }[]
  action: (previous: Result | null, form: FormData) => Promise<Result>
  /** Fields the page adds, such as the taxpayer's id. */
  hidden: Record<string, string>
}

const empty = { toUsername: '', endsOn: '', ticked: [] as string[] }

/** Gives a user access. The fields are kept here, because React empties a form after every answer, a refusal too. */
export function GrantForm({ users, groups, action, hidden }: Props) {
  const t = useTranslations('access')
  const suggestions = useId()
  const [fields, setFields] = useState(empty)
  const [answer, submit, pending] = useActionState(async (previous: Result | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok) setFields(empty)
    return answer
  }, null)

  const change = (changed: Partial<typeof empty>) => setFields((fields) => ({ ...fields, ...changed }))
  const { ticked } = fields
  const names = groups.flatMap(({ boxes }) => boxes.map(({ name }) => name))

  return (
    <form action={submit} aria-label={t('grants.give')} className="max-w-md space-y-8">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {ticked.map((name) => (
        <input key={name} type="hidden" name="action" value={name} />
      ))}

      <Fieldset>
        <Legend>{t('grants.to')}</Legend>
        <Field className="mt-4">
          <Label>{t('grants.username')}</Label>
          <Input
            name="toUsername"
            value={fields.toUsername}
            onChange={(event) => change({ toUsername: event.target.value })}
            list={suggestions}
            autoComplete="off"
            autoCapitalize="none"
            required
          />
        </Field>
        <datalist id={suggestions}>
          {users.map(({ username, displayName }) => (
            <option key={username} value={username}>
              {displayName}
            </option>
          ))}
        </datalist>
      </Fieldset>

      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <Button key={preset} type="button" outline onClick={() => change({ ticked: presetActions(preset, names) })}>
            {t(`grants.preset.${preset}`)}
          </Button>
        ))}
      </div>

      {groups.map(({ heading, boxes }) => (
        <Fieldset key={heading}>
          <Legend>{heading}</Legend>
          <CheckboxGroup className="mt-4">
            {boxes.map(({ name, label }) => (
              <CheckboxField key={name}>
                <Checkbox
                  checked={ticked.includes(name)}
                  onChange={(on) => change({ ticked: on ? [...ticked, name] : ticked.filter((one) => one !== name) })}
                />
                <Label>{label}</Label>
              </CheckboxField>
            ))}
          </CheckboxGroup>
        </Fieldset>
      ))}

      <Field>
        <Label>{t('grants.endsOn')}</Label>
        <Input
          name="endsOn"
          type="date"
          value={fields.endsOn}
          onChange={(event) => change({ endsOn: event.target.value })}
        />
      </Field>

      <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
      <Button type="submit" disabled={pending}>
        {t('grants.save')}
      </Button>
    </form>
  )
}
```

File `src/components/ui/take-back-button.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import type { Result } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { FormError } from './form-error'

type Props = {
  grantId: string
  action: (previous: Result | null, form: FormData) => Promise<Result>
  /** Fields the page adds, such as the record's id. */
  hidden: Record<string, string>
}

/** Takes one grant back. */
export function TakeBackButton({ grantId, action, hidden }: Props) {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} className="space-y-2">
      {Object.entries({ ...hidden, grantId }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" outline disabled={pending}>
        {t('grants.takeBack')}
      </Button>
      <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
    </form>
  )
}
```

File `src/modules/access/grant-form-data.ts`:

```ts
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { requireUser } from './check'
import { offeredActions, type RecordRef } from './grants'
import { ownHouseholdUsers } from './households'

/** What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. */
export async function grantFormData(record?: RecordRef) {
  const { id: self } = await requireUser()
  const users = (await ownHouseholdUsers())
    .filter(({ id }) => id !== self)
    .map(({ username, name }) => ({ username, displayName: name }))

  // `<part>.<second>.<verb>`: the part's own screen text names the kind and the action.
  const t = await getTranslations()
  const kinds = Map.groupBy(await offeredActions(record), (name) => name.slice(0, name.lastIndexOf('.')))
  const groups = [...kinds].map(([kind, names]) => ({
    heading: t(`${kind.replace('.', '.actions.')}.title`),
    boxes: names.map((name) => ({ name, label: t(name.replace('.', '.actions.')) })),
  }))
  return { users, groups }
}
```

Patch `src/modules/access/households.ts`:

```diff
diff --git a/src/modules/access/households.ts b/src/modules/access/households.ts
index fa7e2ad..b2c4457 100644
--- a/src/modules/access/households.ts
+++ b/src/modules/access/households.ts
@@ -4,9 +4,30 @@ import { DatabaseError } from 'pg'
 import 'server-only'
 import { AccessDenied, authorize, can, filterAllowed, requireUser } from './check'
 import { writeEvent } from './events'
+import { mayGive } from './grants'
 import { guarded } from './guard'
 import { cleanName } from './username'
 
+/** The users of the signed-in user's own household who are switched on; none when they may not see them. */
+export async function ownHouseholdUsers() {
+  const { householdId } = await requireUser()
+  if (!(await can('access.user.view', { household: householdId }))) return []
+  return db
+    .selectFrom('users')
+    .select(['id', 'username', 'display_name as name'])
+    .where('household_id', '=', householdId)
+    .where('switched_off_at', 'is', null)
+    .orderBy('display_name')
+    .execute()
+}
+
+/** The name of a taxpayer; null when the signed-in user may not see it. */
+export async function taxpayerName(taxpayer: string) {
+  if (!(await can('access.taxpayer.view', { taxpayer }))) return null
+  const { name } = await db.selectFrom('taxpayers').select('name').where('id', '=', taxpayer).executeTakeFirstOrThrow()
+  return name
+}
+
 /** What the household page shows of the signed-in user's own household; null when they may not see it. */
 export async function ownHousehold() {
   const user = await requireUser()
@@ -18,15 +39,7 @@ export async function ownHousehold() {
     .select(['name', 'country'])
     .where('id', '=', user.householdId)
     .executeTakeFirstOrThrow()
-  const users = (await can('access.user.view', household))
-    ? await db
-        .selectFrom('users')
-        .select(['id', 'display_name as name'])
-        .where('household_id', '=', user.householdId)
-        .where('switched_off_at', 'is', null)
-        .orderBy('display_name')
-        .execute()
-    : []
+  const users = await ownHouseholdUsers()
   const taxpayers = await db
     .selectFrom('taxpayers')
     .select(['id', 'name', 'kind'])
@@ -40,11 +53,18 @@ export async function ownHousehold() {
     .where('is_self', '=', true)
     .executeTakeFirst()
 
+  const seen = await filterAllowed('access.taxpayer.view', taxpayers, ({ id }) => ({ taxpayer: id }))
   return {
     name,
     country,
     users,
-    taxpayers: await filterAllowed('access.taxpayer.view', taxpayers, ({ id }) => ({ taxpayer: id })),
+    taxpayers: await Promise.all(
+      seen.map(async (taxpayer) => ({
+        ...taxpayer,
+        mayEdit: await can('access.taxpayer.edit', { taxpayer: taxpayer.id }),
+        mayGive: await mayGive(taxpayer.id),
+      }))
+    ),
     hasSelf: self !== undefined,
   }
 }
```

- [ ] **Step 3: Run the tests**

Run: `npm test -- src/components/ui/grant src/modules/access/grant-form-data.test.ts src/modules/access/households.test.tsx`
Expected: PASS; `households.test.tsx` passes unchanged, so the household page still asks its permissions in the same order. Then `npm run typecheck` and `npm run lint`: no error.

- [ ] **Step 4: Commit**

```bash
git add src/components/ui src/modules/access
git commit -m "feat: the form that gives access, and what fills it (#12)"
```

- [ ] **Step 5: Prove the tests**

1. `grant-presets.ts`: `'.delete'` → `'.view'`. Fails: "bookkeeping ticks by the last word of the name" (`npm test -- src/components/ui/grant`).
2. `grant-form.tsx`: `ticked: [] as string[]` → `ticked: ['books.account.view']`. Fails: "the grant form … ticks none".
3. `grant-form-data.ts`: drop the `.filter(…)`. Fails: "suggests the others of the household …" (`npm test -- src/modules/access/grant-form-data.test.ts`).
4. `grant-form-data.ts`: `offeredActions(record)` → `offeredActions()`. Fails: "for one record it has the group of its kind alone".
5. `households.ts`, in `ownHouseholdUsers`: drop the line with `can`. Fails: "whoever may not see the users gets no name of one" (`npm test -- src/modules/access/households.test.tsx`).

### Task 4: The access page and "Given to you"

**Files:**
- Create: `src/modules/access/grant-actions.ts`
- Create: `src/modules/access/grant-lines.tsx`
- Create: `src/app/(app)/households/taxpayers/[id]/access/page.tsx`
- Modify: `src/app/(app)/households/page.tsx`
- Test: `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`
- Test: `src/modules/access/households.test.tsx`
- Test: `tests/e2e/access.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3
- Model: standard
- Consumes: from Task 1 the screen text and `addGrant`; from Task 2 `giveAccess`, `takeBack`, `grantsOf`, `grantsToMe`, `mayGive`, `GrantRow`, `Result`; from Task 3 `GrantForm`, `TakeBackButton`, `grantFormData`, `taxpayerName`, and `mayEdit` and `mayGive` on the taxpayers of `ownHousehold()`.
- Produces: the page `/households/taxpayers/<id>/access`; the server actions `giveTaxpayerAccess` and `takeBackTaxpayerGrant`; `GrantLines`, which shows what a grant opens, its actions and its end.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> "src/app/(app)/households/taxpayers/[id]/access/page.test.tsx" src/modules/access/households.test.tsx tests/e2e/access.spec.ts`

Run: `npm test -- src/modules/access/households.test.tsx access/page.test.tsx`
Expected: FAIL. In `households.test.tsx` the three new tests fail on what the page does not show yet; the other file cannot be resolved.

File `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`:

```tsx
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import TaxpayerAccessPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace?: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))

const VIEW = 'access.taxpayer.view'

let household: string
let budi: string
let siti: string
let joko: string
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.mocked(refresh).mockClear()
  household = await addHousehold()
  budi = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  joko = await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' })
  taxpayer = await addTaxpayerOf(budi, household, 'Toko Contoh')
  await signInAs(budi)
})

async function page(id = taxpayer) {
  const content = await TaxpayerAccessPage({ params: Promise.resolve({ id }) })
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
}

function formOf(fields: Record<string, string | string[]>) {
  const form = new FormData()
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) form.append(name, value)
  return form
}
const give = (fields: Record<string, string | string[]> = {}) =>
  giveTaxpayerAccess(null, formOf({ toUsername: 'joko', taxpayer, action: VIEW, ...fields }))
const grants = () => db.selectFrom('access_grants').select(['id', 'to_user_id', 'taken_back_at']).execute()
const denied = { ok: false, error: 'denied' }

test('shows the keeper who has access to everything under the taxpayer, and the form', async () => {
  const empty = await page()
  expect(empty).toContain('Access: Toko Contoh')
  expect(empty).toContain('No access given yet.')
  expect(empty).toContain('<option value="siti">Siti Contoh</option>')
  expect(empty).toContain('View the taxpayer')

  const grant = { to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }
  const id = await addGrant({ ...grant, ends_on: '2999-12-31' }, [VIEW, 'access.taxpayer.edit'])
  await addGrant({ ...grant, record_kind: 'test.account', record_id: randomUUID() }, [VIEW])
  const html = await page()
  expect(html).not.toContain('No access given yet.')
  for (const text of ['Joko Contoh', '(joko)', 'Everything under this taxpayer', 'until 2999-12-31'])
    expect(html).toContain(text)
  expect(html).toContain('Rename the taxpayer, View the taxpayer')
  expect(html.match(/name="grantId" value="[^"]*"/g)).toEqual([`name="grantId" value="${id}"`])
  expect(html).not.toContain('Kas Contoh')
})

test('anyone but the keeper, and an id that is no taxpayer, gets the refusal and nothing else', async () => {
  await addGrant({ to_user_id: siti, given_by: budi, taxpayer_id: taxpayer }, [VIEW])
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain('You do not have access.')
  for (const user of [siti, joko]) {
    await signInAs(user)
    const html = await page()
    expect(html).toContain('You do not have access.')
    expect(html).not.toContain('Contoh')
  }
  newBrowser()
  await expect(page()).rejects.toThrow('redirect to /sign-in')
})

test('the keeper gives access and takes it back from the page', async () => {
  expect(await give({ action: [VIEW, 'access.taxpayer.edit'], endsOn: '' })).toEqual({ ok: true })
  const [{ id, ...grant }] = await grants()
  expect(grant).toEqual({ to_user_id: joko, taken_back_at: null })
  expect(refresh).toHaveBeenCalledTimes(1)

  expect(await takeBackTaxpayerGrant(null, formOf({ grantId: id }))).toEqual({ ok: true })
  expect((await grants())[0].taken_back_at).not.toBeNull()
  expect(refresh).toHaveBeenCalledTimes(2)
})

test('a refused form says why, and changes nothing', async () => {
  expect(await give({ action: [] })).toEqual({ ok: false, error: 'grants.noActions' })
  expect(await give({ endsOn: '2020-01-01' })).toEqual({ ok: false, error: 'grants.endInPast' })
  expect(await giveTaxpayerAccess(null, new FormData())).toEqual(denied)
  expect(await takeBackTaxpayerGrant(null, new FormData())).toEqual(denied)

  const id = await addGrant({ to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }, [VIEW])
  await signInAs(siti)
  expect(await give()).toEqual(denied)
  expect(await takeBackTaxpayerGrant(null, formOf({ grantId: id }))).toEqual(denied)
  expect(await grants()).toEqual([{ id, to_user_id: joko, taken_back_at: null }])
  expect(refresh).not.toHaveBeenCalled()
})
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index 3f85df7..566909a 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -8,7 +8,7 @@ import { renderToStaticMarkup } from 'react-dom/server'
 import { beforeEach, expect, test, vi } from 'vitest'
 import { decide } from './decide'
 import { addTaxpayer, renameTaxpayer } from './households'
-import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
+import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -121,6 +121,48 @@ test('each rename form carries the name of its taxpayer', async () => {
     expect(html).toMatch(new RegExp(`<form[^>]* aria-label="${name}"`))
 })
 
+test('links to the access page of each taxpayer the user keeps', async () => {
+  const own = await addTaxpayerOf(budi, household, 'Toko Contoh')
+  const other = await addTaxpayerOf(siti, household, 'Warung Contoh')
+  await addGrant({ to_user_id: budi, given_by: siti, taxpayer_id: other }, ['access.taxpayer.view'])
+  const html = await page()
+  expect(html).toMatch(
+    new RegExp(`<a[^>]* aria-label="Access: Toko Contoh"[^>]* href="/households/taxpayers/${own}/access"`)
+  )
+  expect(html).not.toContain(`/households/taxpayers/${other}/access`)
+})
+
+test('a user of the household who may only view a taxpayer sees it without the form to rename it', async () => {
+  const other = await addTaxpayerOf(siti, household, 'Warung Contoh')
+  expect(await page()).not.toContain('Given to you')
+  await addGrant({ to_user_id: budi, given_by: siti, taxpayer_id: other }, ['access.taxpayer.view'])
+  const html = await page()
+  // In the list of the household, and under "Given to you".
+  expect(html.match(/>Warung Contoh</g)).toHaveLength(2)
+  expect(html).toContain('Given to you')
+  expect(html).not.toContain('aria-label="Warung Contoh"')
+  expect(await rename(other, 'Baru')).toEqual(denied)
+})
+
+test('shows what was given in another household, and renames the taxpayer there when that was given', async () => {
+  const elsewhere = await addHousehold()
+  const joko = await addUser(elsewhere)
+  const theirs = await addTaxpayerOf(joko, elsewhere, 'Toko Jauh')
+  const grant = { to_user_id: budi, given_by: joko, taxpayer_id: theirs }
+  await addGrant({ ...grant, ends_on: '2999-12-31' }, ['access.taxpayer.edit'])
+  // On one record the same action does not open the taxpayer's own name.
+  const record = { record_kind: 'test.account', record_id: randomUUID() }
+  await addGrant({ ...grant, ...record }, ['access.taxpayer.edit'])
+
+  const html = await page()
+  for (const text of ['Given to you', 'Toko Jauh', 'Everything under this taxpayer', 'until 2999-12-31', 'Kas Contoh'])
+    expect(html).toContain(text)
+  expect(html.match(/<form[^>]* aria-label="Toko Jauh"/g)).toHaveLength(1)
+
+  expect(await rename(theirs, 'Toko Baru')).toEqual({ ok: true })
+  expect(await page()).toContain('Toko Baru')
+})
+
 test('adds a person and a business, kept by the user, and writes the events', async () => {
   expect(await add({ name: ' Budi Contoh ', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
   // The box is ignored for a business.
```

File `tests/e2e/access.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user gives another household access to a taxpayer and takes it back', async ({ page, browser }) => {
  const [keeper, holder] = [await createUser(), await createUser()]
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(page, keeper)
  await setUpAndSignIn(theirs, holder)

  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Akses: Toko Contoh')
  await expect(page.getByText('Belum ada akses yang diberikan.')).toBeVisible()

  const form = page.getByRole('form', { name: 'Beri akses' })
  const view = form.getByRole('checkbox', { name: 'Lihat wajib pajak' })
  const rename = form.getByRole('checkbox', { name: 'Ubah nama wajib pajak' })
  await expect(view).not.toBeChecked()
  await expect(rename).not.toBeChecked()
  await form.getByRole('button', { name: 'Semua' }).click()
  await expect(rename).toBeChecked()
  // A box can still be changed by itself, both ways.
  await view.click()
  await expect(view).not.toBeChecked()
  await expect(rename).toBeChecked()
  await view.click()
  await expect(view).toBeChecked()
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await expect(view).toBeChecked()
  await expect(rename).not.toBeChecked()

  // A refusal keeps what was filled in, so the second try sends the same boxes.
  await form.getByLabel('Nama pengguna').fill(`${holder.username}-x`)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
  await expect(view).toBeChecked()
  await form.getByLabel('Nama pengguna').fill(holder.username)
  await form.getByRole('button', { name: 'Simpan' }).click()

  const given = page.getByRole('listitem').filter({ hasText: `(${holder.username})` })
  await expect(given).toContainText('Lihat wajib pajak')
  await expect(given).not.toContainText('Ubah nama wajib pajak')
  await expect(form.getByLabel('Nama pengguna')).toHaveValue('')
  await expect(view).not.toBeChecked()

  await theirs.goto('/households')
  const received = theirs.getByRole('region', { name: 'Diberikan kepada Anda' })
  await expect(received).toContainText('Toko Contoh')
  await expect(received.getByRole('textbox')).toHaveCount(0)

  await given.getByRole('button', { name: 'Cabut' }).click()
  await expect(given).toHaveCount(0)
  await theirs.reload()
  await expect(theirs.getByText('Belum ada wajib pajak.')).toBeVisible()
  await expect(received).toHaveCount(0)
  await other.close()
})
```

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief> src/modules/access/grant-actions.ts src/modules/access/grant-lines.tsx "src/app/(app)/households/taxpayers/[id]/access/page.tsx" "src/app/(app)/households/page.tsx"`

File `src/modules/access/grant-actions.ts`:

```ts
'use server'

import { refresh } from 'next/cache'
import { giveAccess, takeBack, type Result } from './grants'
import { guarded } from './guard'

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** The two actions of a taxpayer's access page. Who may do what is decided in `grants.ts`. */
export async function giveTaxpayerAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    const answer = await giveAccess({
      toUsername: text(form, 'toUsername'),
      taxpayer: text(form, 'taxpayer'),
      actions: form.getAll('action').map(String),
      endsOn: text(form, 'endsOn'),
    })
    if (answer.ok) refresh()
    return answer
  })
}

export async function takeBackTaxpayerGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    const answer = await takeBack(text(form, 'grantId'))
    if (answer.ok) refresh()
    return answer
  })
}
```

File `src/modules/access/grant-lines.tsx`:

```tsx
import { Text } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'
import type { GrantRow } from './grants'

/** What a grant opens, what it allows there, and until when. */
export function GrantLines({ grant: { record, actions, endsOn } }: { grant: GrantRow }) {
  const t = useTranslations()

  return (
    <>
      <Text>{record ? record.label : t('access.grants.scopeAll')}</Text>
      <Text>
        {actions.map((name) => t(name.replace('.', '.actions.'))).join(', ')}
        {endsOn && ` · ${t('access.grants.until', { date: endsOn })}`}
      </Text>
    </>
  )
}
```

File `src/app/(app)/households/taxpayers/[id]/access/page.tsx`:

```tsx
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { GrantForm } from '@/components/ui/grant-form'
import { PageHeader } from '@/components/ui/page-header'
import { TakeBackButton } from '@/components/ui/take-back-button'
import { requireUser } from '@/modules/access/check'
import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
import { grantFormData } from '@/modules/access/grant-form-data'
import { GrantLines } from '@/modules/access/grant-lines'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { taxpayerName } from '@/modules/access/households'
import { getTranslations } from 'next-intl/server'

export default async function TaxpayerAccessPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!(await mayGive(id))) return <Denied />

  const t = await getTranslations('access')
  const grants = await grantsOf(id)
  const { users, groups } = await grantFormData()

  return (
    <>
      <PageHeader title={`${t('grants.title')}: ${await taxpayerName(id)}`} />
      <div className="mt-8 space-y-10">
        <section>
          {grants.length === 0 && <Text>{t('grants.none')}</Text>}
          <ul className="max-w-md space-y-6">
            {grants.map((grant) => (
              <li key={grant.id} className="space-y-2">
                <Text>
                  <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
                </Text>
                <GrantLines grant={grant} />
                <TakeBackButton grantId={grant.id} action={takeBackTaxpayerGrant} hidden={{}} />
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <Subheading>{t('grants.give')}</Subheading>
          <GrantForm users={users} groups={groups} action={giveTaxpayerAccess} hidden={{ taxpayer: id }} />
        </section>
      </div>
    </>
  )
}
```

Patch `src/app/(app)/households/page.tsx`:

```diff
diff --git a/src/app/(app)/households/page.tsx b/src/app/(app)/households/page.tsx
index 34a3865..b7e42d9 100644
--- a/src/app/(app)/households/page.tsx
+++ b/src/app/(app)/households/page.tsx
@@ -1,8 +1,10 @@
 import { Subheading } from '@/components/catalyst/heading'
-import { Strong, Text } from '@/components/catalyst/text'
+import { Strong, Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
+import { GrantLines } from '@/modules/access/grant-lines'
+import { grantsToMe } from '@/modules/access/grants'
 import { addTaxpayer, ownHousehold, renameTaxpayer } from '@/modules/access/households'
 import { AddTaxpayerForm, RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
 import { getLocale, getTranslations } from 'next-intl/server'
@@ -11,6 +13,7 @@ export default async function HouseholdsPage() {
   await requireUser()
   const household = await ownHousehold()
   if (!household) return <Denied />
+  const given = await grantsToMe()
 
   const common = await getTranslations('common')
   const t = await getTranslations('access')
@@ -42,17 +45,43 @@ export default async function HouseholdsPage() {
           <Subheading>{t('taxpayers.title')}</Subheading>
           {household.taxpayers.length === 0 && <Text className="mt-2">{t('taxpayers.none')}</Text>}
           <ul className="mt-4 max-w-md space-y-6">
-            {household.taxpayers.map(({ id, name, kind }) => (
+            {household.taxpayers.map(({ id, name, kind, mayEdit, mayGive }) => (
               <li key={id} className="space-y-2">
                 <Text>
                   <Strong>{name}</Strong> · {kind === 'person' ? t('taxpayers.person') : t('taxpayers.business')}
                 </Text>
-                <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />
+                {mayEdit && <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />}
+                {mayGive && (
+                  <Text>
+                    <TextLink href={`/households/taxpayers/${id}/access`} aria-label={`${t('grants.title')}: ${name}`}>
+                      {t('grants.title')}
+                    </TextLink>
+                  </Text>
+                )}
               </li>
             ))}
           </ul>
         </section>
 
+        {given.length > 0 && (
+          <section aria-label={t('grants.givenToYou')}>
+            <Subheading>{t('grants.givenToYou')}</Subheading>
+            <ul className="mt-4 max-w-md space-y-6">
+              {given.map((grant) => (
+                <li key={grant.id} className="space-y-2">
+                  <Text>
+                    <Strong>{grant.taxpayer.name}</Strong> · {grant.taxpayer.household}
+                  </Text>
+                  <GrantLines grant={grant} />
+                  {!grant.record && grant.actions.includes('access.taxpayer.edit') && (
+                    <RenameTaxpayerForm action={renameTaxpayer} id={grant.taxpayer.id} name={grant.taxpayer.name} />
+                  )}
+                </li>
+              ))}
+            </ul>
+          </section>
+        )}
+
         <section className="space-y-4">
           <Subheading>{t('taxpayers.add')}</Subheading>
           <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} />
```

- [ ] **Step 3: Run the tests**

Run: `npm test -- src/modules/access/households.test.tsx access/page.test.tsx src/app`
Expected: PASS, `src/app/(app)/pages.test.ts` included, which reads the new page. Then `npm run typecheck` and `npm run lint`: no error. Then `npm run test:e2e -- tests/e2e/access.spec.ts`: 1 passed.

- [ ] **Step 4: Commit**

```bash
git add src/app src/modules/access tests/e2e
git commit -m "feat: the access page of a taxpayer, and what was given to you (#12)"
```

- [ ] **Step 5: Prove the tests**

1. The access page: drop the line with `mayGive`. Fails: "anyone but the keeper, …" (`npm test -- access/page.test.tsx`).
2. `grant-actions.ts`: drop `endsOn: …`. Fails: "a refused form says why, and changes nothing".
3. `grant-actions.ts`: call `refresh()` whatever the answer is. Fails: the same test.
4. The household page: `{mayEdit && <RenameTaxpayerForm …/>}` without `mayEdit &&`. Fails: "a user of the household who may only view …" (`npm test -- src/modules/access/households.test.tsx`).
5. The household page: `{mayGive && (` → `{true && (`. Fails: "links to the access page of each taxpayer the user keeps".
6. The household page: drop `!grant.record &&`. Fails: "shows what was given in another household, …".
7. `grant-form.tsx`, the box's `onChange`: tick and untick the wrong way round (`!on ?`). Fails: the browser test, at the first box that is clicked by itself (`npm run test:e2e -- tests/e2e/access.spec.ts`).

## Sweep

What review #1 found and the spec's Amendment 2 (version 8) orders. The amendment is the authority for this task.

### Task 5: What review #1 found

**Files:**
- Create: `src/modules/access/action-text.ts`
- Modify: `src/modules/access/grant-form-data.ts`
- Modify: `src/modules/access/grant-lines.tsx`
- Modify: `src/modules/access/grants.ts`
- Modify: `src/components/ui/grant-form.tsx`
- Modify: `src/components/ui/take-back-button.tsx`
- Modify: `src/app/(app)/households/taxpayers/[id]/access/page.tsx`
- Modify: `docs/development.md`
- Modify: `docs/circuit/sectors/access.md`
- Test: `src/modules/access/action-text.test.ts`
- Test: `src/modules/access/decide.test.ts`
- Test: `src/modules/access/grants.test.ts`
- Test: `src/modules/access/households.test.tsx`
- Test: `src/components/ui/grant-form.test.tsx`
- Test: `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`

**Interfaces:**
- Depends: 1, 2, 3, 4
- Model: standard
- Consumes: from Task 1 `decide.test.ts` and the screen text; from Task 2 `grants.ts`; from Task 3 `GrantForm`, `TakeBackButton`, `grantFormData`; from Task 4 `GrantLines` and the access page.
- Produces: `actionTextKey(action: string): string`; the optional property `label?: string` of `TakeBackButton`.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/modules/access/action-text.test.ts src/modules/access/decide.test.ts src/modules/access/grants.test.ts src/modules/access/households.test.tsx src/components/ui/grant-form.test.tsx "src/app/(app)/households/taxpayers/[id]/access/page.test.tsx"`

Run: `npm test -- action-text.test.ts decide.test.ts access/grants.test.ts households.test.tsx grant-form.test.tsx access/page.test.tsx`
Expected: FAIL. `action-text.test.ts` cannot be resolved; "the button to take a grant back can be told from the others by its name" and "shows the keeper who has access …" fail on the missing `aria-label`. The new lines in `decide.test.ts` and `grants.test.ts` pass at once, because the code is right already: step 5 shows them failing.

File `src/modules/access/action-text.test.ts`:

```ts
import { db } from '@/db/client'
import { locales } from '@/i18n/locales'
import { loadMessages } from '@/i18n/messages'
import { expect, test } from 'vitest'
import { actionTextKey } from './action-text'

test('every action that can be given has its title and its label in every language', async () => {
  const actions = await db.selectFrom('access_actions').select('name').where('scope', '=', 'taxpayer').execute()
  const names = actions.map(({ name }) => name)
  expect(names).toContain('access.taxpayer.view')

  const missing = []
  for (const locale of locales) {
    const messages: unknown = await loadMessages(locale)
    const textOf = (key: string) =>
      key.split('.').reduce((inner, part) => (inner as Record<string, unknown> | undefined)?.[part], messages)
    const keys = new Set(names.flatMap((name) => [name, name.replace(/\w+$/, 'title')]).map(actionTextKey))
    for (const key of keys) if (typeof textOf(key) !== 'string') missing.push(`${locale}: ${key}`)
  }
  expect(missing).toEqual([])
})
```

Patch `src/modules/access/decide.test.ts`:

```diff
diff --git a/src/modules/access/decide.test.ts b/src/modules/access/decide.test.ts
index 58eee1a..09f874a 100644
--- a/src/modules/access/decide.test.ts
+++ b/src/modules/access/decide.test.ts
@@ -56,6 +56,8 @@ test.each(['member', 'stranger'] as const)(
     expect(await asks(who, VIEW, open())).toBe(true)
     expect(await asks(who, VIEW, ownerless())).toBe(true)
     expect(await asks(who, VIEW, secret())).toBe(false)
+    // Not even when the record's owner is the keeper, who gave the grant.
+    expect(await asks(who, VIEW, { ...secret(), owner: users.keeper })).toBe(false)
     expect(await asks(who, EDIT, { taxpayer })).toBe(false)
 
     const other = await addTaxpayerOf(users.keeper, household)
```

Patch `src/modules/access/grants.test.ts`:

```diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index e11fcf8..5feee91 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -4,6 +4,7 @@ import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
 import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
 import { can, requireUser } from './check'
+import { writeEvent } from './events'
 import {
   giveAccess,
   grantsOf,
@@ -18,6 +19,7 @@ import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs }
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
+vi.mock('./events', { spy: true })
 
 const VIEW = 'access.taxpayer.view'
 const EDIT = 'access.taxpayer.edit'
@@ -221,6 +223,20 @@ test('two that take a grant back at once write one event', async () => {
   expect(await events()).toHaveLength(1)
 })
 
+test('giving and taking back are undone when their event cannot be written', async () => {
+  const id = await addGrant({ to_user_id: users.member, given_by: users.keeper, taxpayer_id: taxpayer }, [VIEW])
+  await as('keeper')
+  const before = await stored()
+  for (const change of [() => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] }), () => takeBack(id)]) {
+    vi.mocked(writeEvent).mockImplementationOnce(async (on) => {
+      expect(on.isTransaction).toBe(true)
+      throw new Error('no event')
+    })
+    await expect(change()).rejects.toThrow('no event')
+    expect(await stored()).toEqual(before)
+  }
+})
+
 test('the owner takes back a grant on a private record, and the keeper does not', async () => {
   const record = account({ private: true })
   const grant = { to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer }
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index 566909a..2a3c6c5 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -61,7 +61,7 @@ const taxpayers = () =>
 const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
 const denied = { ok: false, error: 'denied' }
 
-test('shows the household, its users and only the taxpayers the user keeps', async () => {
+test('without a grant, shows the household, its users and only the taxpayers the user keeps', async () => {
   await addTaxpayerOf(budi, household, 'Toko Contoh')
   await addTaxpayerOf(siti, household, 'Rahasia Contoh')
   await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
@@ -191,7 +191,7 @@ test('a second record of oneself and an unknown kind are denied, and nothing is
   expect(await events()).toHaveLength(1)
 })
 
-test('renames a taxpayer the user keeps and no other', async () => {
+test('without a grant, renames a taxpayer the user keeps and no other', async () => {
   const own = await addTaxpayerOf(budi, household, 'Lama')
   const other = await addTaxpayerOf(siti, household, 'Rahasia Contoh')
   // The event holds the id as it is stored, also when the form spells it in capital letters.
```

Patch `src/components/ui/grant-form.test.tsx`:

```diff
diff --git a/src/components/ui/grant-form.test.tsx b/src/components/ui/grant-form.test.tsx
index a3cdafd..6338d36 100644
--- a/src/components/ui/grant-form.test.tsx
+++ b/src/components/ui/grant-form.test.tsx
@@ -8,7 +8,7 @@ import { TakeBackButton } from './take-back-button'
 
 const render = async (node: ReactNode) =>
   renderToStaticMarkup(
-    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
+    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
       {node}
     </NextIntlClientProvider>
   )
@@ -42,7 +42,13 @@ test('the grant form suggests the users, names every box and ticks none', async
 
 test('the button to take a grant back sends its id and the fields of the page', async () => {
   const html = await render(<TakeBackButton grantId="the-grant" action={action} hidden={{ account: 'the-account' }} />)
+  expect(html).not.toContain('aria-label')
   expect(html).toContain('<input type="hidden" name="grantId" value="the-grant"/>')
   expect(html).toContain('<input type="hidden" name="account" value="the-account"/>')
   expect(html).toContain('Take back')
 })
+
+test('the button to take a grant back can be told from the others by its name', async () => {
+  const html = await render(<TakeBackButton grantId="the-grant" action={action} hidden={{}} label="Take back: Siti" />)
+  expect(html).toMatch(/<button[^>]* aria-label="Take back: Siti"/)
+})
```

Patch `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`:

```diff
diff --git a/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx b/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
index e57ad90..e3fc115 100644
--- a/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
@@ -42,7 +42,7 @@ beforeEach(async () => {
 async function page(id = taxpayer) {
   const content = await TaxpayerAccessPage({ params: Promise.resolve({ id }) })
   return renderToStaticMarkup(
-    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
+    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
       {content}
     </NextIntlClientProvider>
   )
@@ -73,6 +73,7 @@ test('shows the keeper who has access to everything under the taxpayer, and the
   for (const text of ['Joko Contoh', '(joko)', 'Everything under this taxpayer', 'until 2999-12-31'])
     expect(html).toContain(text)
   expect(html).toContain('Rename the taxpayer, View the taxpayer')
+  expect(html).toMatch(/<button[^>]* aria-label="Take back: Joko Contoh"/)
   expect(html.match(/name="grantId" value="[^"]*"/g)).toEqual([`name="grantId" value="${id}"`])
   expect(html).not.toContain('Kas Contoh')
 })
```

- [ ] **Step 2: Take over the code and the documents**

`python3 <take.py> <brief> src/modules/access/action-text.ts src/modules/access/grant-form-data.ts src/modules/access/grant-lines.tsx src/modules/access/grants.ts src/components/ui/grant-form.tsx src/components/ui/take-back-button.tsx "src/app/(app)/households/taxpayers/[id]/access/page.tsx" docs/development.md docs/circuit/sectors/access.md`

File `src/modules/access/action-text.ts`:

```ts
/**
 * The key of an action's screen text, all namespaces included: `books.account.post` has `books.actions.account.post`.
 * With `title` as its last word it is the heading of that kind of record.
 */
export const actionTextKey = (action: string) => action.replace('.', '.actions.')
```

Patch `src/modules/access/grant-form-data.ts`:

```diff
diff --git a/src/modules/access/grant-form-data.ts b/src/modules/access/grant-form-data.ts
index d80ca85..840a5cd 100644
--- a/src/modules/access/grant-form-data.ts
+++ b/src/modules/access/grant-form-data.ts
@@ -1,5 +1,6 @@
 import { getTranslations } from 'next-intl/server'
 import 'server-only'
+import { actionTextKey } from './action-text'
 import { requireUser } from './check'
 import { offeredActions, type RecordRef } from './grants'
 import { ownHouseholdUsers } from './households'
@@ -15,8 +16,8 @@ export async function grantFormData(record?: RecordRef) {
   const t = await getTranslations()
   const kinds = Map.groupBy(await offeredActions(record), (name) => name.slice(0, name.lastIndexOf('.')))
   const groups = [...kinds].map(([kind, names]) => ({
-    heading: t(`${kind.replace('.', '.actions.')}.title`),
-    boxes: names.map((name) => ({ name, label: t(name.replace('.', '.actions.')) })),
+    heading: t(actionTextKey(`${kind}.title`)),
+    boxes: names.map((name) => ({ name, label: t(actionTextKey(name)) })),
   }))
   return { users, groups }
 }
```

Patch `src/modules/access/grant-lines.tsx`:

```diff
diff --git a/src/modules/access/grant-lines.tsx b/src/modules/access/grant-lines.tsx
index 1cd59c1..ea258c1 100644
--- a/src/modules/access/grant-lines.tsx
+++ b/src/modules/access/grant-lines.tsx
@@ -1,5 +1,6 @@
 import { Text } from '@/components/catalyst/text'
 import { useTranslations } from 'next-intl'
+import { actionTextKey } from './action-text'
 import type { GrantRow } from './grants'
 
 /** What a grant opens, what it allows there, and until when. */
@@ -10,7 +11,7 @@ export function GrantLines({ grant: { record, actions, endsOn } }: { grant: Gran
     <>
       <Text>{record ? record.label : t('access.grants.scopeAll')}</Text>
       <Text>
-        {actions.map((name) => t(name.replace('.', '.actions.'))).join(', ')}
+        {actions.map((name) => t(actionTextKey(name))).join(', ')}
         {endsOn && ` · ${t('access.grants.until', { date: endsOn })}`}
       </Text>
     </>
```

Patch `src/modules/access/grants.ts`:

```diff
diff --git a/src/modules/access/grants.ts b/src/modules/access/grants.ts
index 0c9db15..b89b178 100644
--- a/src/modules/access/grants.ts
+++ b/src/modules/access/grants.ts
@@ -11,6 +11,9 @@ import { cleanUsername } from './username'
 /**
  * One record that access is given to. The part that owns the record builds it from its own table; nothing in it comes
  * from a browser. `kind` is the first two words of the record's actions, for example `books.account`.
+ *
+ * It has no taxpayer, so nothing here can check that the two belong together: whoever calls `mayGive`, `giveAccess` or
+ * `grantsOf` with a record passes the taxpayer stored on that record's row, never one from a form or an address.
  */
 export type RecordRef = { kind: string; id: string; label: string; owner?: string; private?: boolean }
 
```

Patch `src/components/ui/grant-form.tsx`:

```diff
diff --git a/src/components/ui/grant-form.tsx b/src/components/ui/grant-form.tsx
index 5dc34d2..b895738 100644
--- a/src/components/ui/grant-form.tsx
+++ b/src/components/ui/grant-form.tsx
@@ -15,7 +15,7 @@ type Props = {
   users: { username: string; displayName: string }[]
   groups: { heading: string; boxes: { name: string; label: string }[] }[]
   action: (previous: Result | null, form: FormData) => Promise<Result>
-  /** Fields the page adds, such as the taxpayer's id. */
+  /** The id of what the grant is for. For a record that is the record's own id alone: the page's action loads the rest. */
   hidden: Record<string, string>
 }
 
@@ -77,7 +77,7 @@ export function GrantForm({ users, groups, action, hidden }: Props) {
       </div>
 
       {groups.map(({ heading, boxes }) => (
-        <Fieldset key={heading}>
+        <Fieldset key={boxes[0].name}>
           <Legend>{heading}</Legend>
           <CheckboxGroup className="mt-4">
             {boxes.map(({ name, label }) => (
```

Patch `src/components/ui/take-back-button.tsx`:

```diff
diff --git a/src/components/ui/take-back-button.tsx b/src/components/ui/take-back-button.tsx
index ea3862b..70e75e7 100644
--- a/src/components/ui/take-back-button.tsx
+++ b/src/components/ui/take-back-button.tsx
@@ -11,10 +11,12 @@ type Props = {
   action: (previous: Result | null, form: FormData) => Promise<Result>
   /** Fields the page adds, such as the record's id. */
   hidden: Record<string, string>
+  /** The button's accessible name, which says whose access it ends. */
+  label?: string
 }
 
 /** Takes one grant back. */
-export function TakeBackButton({ grantId, action, hidden }: Props) {
+export function TakeBackButton({ grantId, action, hidden, label }: Props) {
   const t = useTranslations('access')
   const [answer, submit, pending] = useActionState(action, null)
 
@@ -23,7 +25,7 @@ export function TakeBackButton({ grantId, action, hidden }: Props) {
       {Object.entries({ ...hidden, grantId }).map(([name, value]) => (
         <input key={name} type="hidden" name={name} value={value} />
       ))}
-      <Button type="submit" outline disabled={pending}>
+      <Button type="submit" outline disabled={pending} aria-label={label}>
         {t('grants.takeBack')}
       </Button>
       <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
```

Patch `src/app/(app)/households/taxpayers/[id]/access/page.tsx`:

```diff
diff --git a/src/app/(app)/households/taxpayers/[id]/access/page.tsx b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
index 66fd961..5bdbbc2 100644
--- a/src/app/(app)/households/taxpayers/[id]/access/page.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
@@ -34,7 +34,12 @@ export default async function TaxpayerAccessPage({ params }: { params: Promise<{
                   <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
                 </Text>
                 <GrantLines grant={grant} />
-                <TakeBackButton grantId={grant.id} action={takeBackTaxpayerGrant} hidden={{}} />
+                <TakeBackButton
+                  grantId={grant.id}
+                  action={takeBackTaxpayerGrant}
+                  hidden={{}}
+                  label={`${t('grants.takeBack')}: ${grant.holder.displayName}`}
+                />
               </li>
             ))}
           </ul>
```

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index edf2030..4a0fd24 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -55,8 +55,14 @@ nothing and say nothing.
 - Every page under `src/app/(app)/` calls `requireUser` first; a layout protects nothing. Every server action and every
   function that reads data asks `can`, `authorize` or `requireUser` of `src/modules/access/check.ts` itself. An action
   wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
-  takes `owner` and `private` from the stored row, never from a form or an address. A part declares its actions in
-  `access_actions`, by its own migration.
+  takes `taxpayer`, `owner`, `private` and `id` from the stored row, never from a form or an address. A part declares its
+  actions in `access_actions`, by its own migration.
+- An action with the scope `taxpayer` can be given to another user, so it needs its texts in the part's screen text:
+  `actions.<kind>.title`, the heading of its kind, and `actions.<kind>.<verb>`. A test names a missing one.
+- A record's own screen lets a user give access to that record when `mayGive` of `src/modules/access/grants.ts` is true:
+  `GrantForm`, filled from `grantFormData(record)`, the list from `grantsOf`, and a `TakeBackButton` for each. The part's
+  own server actions load the record and pass it, with the taxpayer stored on it, to `giveAccess` and `takeBack`. A part
+  that deletes a record calls `removeRecordGrants` in the same transaction.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
@@ -67,7 +73,8 @@ nothing and say nothing.
 
 - Database tests share one database and run one file after another. A test file that writes to it empties the tables
   before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
-  Next.js's cookies, headers and redirect, and adds households, users and taxpayers.
+  Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `resetDatabase()` keeps
+  `access_actions`, so a test that inserts invented actions there takes them out again in `afterAll`.
 - Vitest runs without a browser's DOM, and no library for one is added. A component's test renders it to a string with
   `renderToStaticMarkup` of `react-dom/server` and looks at the text; an async server component is called and awaited
   first. What needs a click, typing or an effect is tested in a browser, in `tests/e2e/`. A rule worth testing by itself
```

Patch `docs/circuit/sectors/access.md`:

```diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
index 813a0de..8940965 100644
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -18,7 +18,7 @@ Users, sign-in, households, taxpayers, and who may do what.
 
 - Every other part asks the permission check in `src/modules/access/check.ts` and never decides access itself. Every page under the sidebar calls `requireUser` first, because a layout is not rendered again between pages. (#11)
 - The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. (#11)
-- Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. (#11)
+- Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. An action that can be given has its title and its label in the three languages. (#11, #12)
 - A record kept under a taxpayer stores the taxpayer, never the household, so it moves with the taxpayer. (#11)
 - A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. Only `sessions`, `sign_in_attempts` and the actions of a grant cascade. (#11, #12)
 - Wrong passwords lock a user only at the network address they came from, because a lock on the user would let one person shut another out. It relies on a proxy that writes `x-forwarded-for`. (#11)
@@ -26,5 +26,5 @@ Users, sign-in, households, taxpayers, and who may do what.
 - While a user is signed in, the language is the one stored with the user; the cookie counts only while nobody is. (#11)
 - Grants only allow; no rule forbids. A private record is opened by a grant on that one record that its owner gave, and by nothing else. (#12)
 - What is done inside a record is named under the record's kind: posting to an account is `books.account.post`. (#12)
-- The part that owns a kind of record loads the record itself and passes it to the grant functions; nothing a browser says about a record is trusted. (#12)
+- The part that owns a kind of record loads the record itself, its taxpayer included, and passes both to the grant functions; nothing a browser says about a record is trusted. When it deletes the record, it calls `removeRecordGrants` in the same transaction. (#12)
 - A grant, also one taken back, counts as a record: its holder, giver and taxpayer can no longer be deleted. (#12)
```

- [ ] **Step 3: See everything pass**

Run: `npm test -- action-text.test.ts decide.test.ts access/grants.test.ts households.test.tsx grant-form-data.test.ts grant-form.test.tsx access/page.test.tsx`, `npm run typecheck`, `npm run lint`, `npm run test:e2e -- tests/e2e/access.spec.ts`
Expected: PASS, and no message from the type checker or the linter. The browser test still finds the button by "Cabut", with which its name begins.

Run: `npm test -- grant-form.test.tsx access/page.test.tsx --silent=false`
Expected: PASS without a line that holds `ENVIRONMENT_FALLBACK`.

Run: `python3 <pitcall>/scripts/circuit.py check`
Expected: ok.

- [ ] **Step 4: Commit**

```bash
git add src docs/development.md docs/circuit
git commit -m "fix: what the review of the access policies found (#12)"
```

- [ ] **Step 5: Prove the tests**

After the commit, so that `git checkout -- <file>` gives back exactly what was committed. One break at a time: run the named file, note the failure, restore with `git checkout -- <file>`, and see that `git status --short` is empty before the next. Breaks 2 and 6 are in files this task does not change; nothing of any break is ever committed.

1. `action-text.ts`: return `action` unchanged. Fails: "every action that can be given has its title and its label in every language" (`action-text.test.ts`), and "shows the keeper who has access …" (`access/page.test.tsx`).
2. `messages/zh/access.json`: rename the key `actions.taxpayer.title`. Fails: `action-text.test.ts`, naming `zh: access.actions.taxpayer.title`.
3. `take-back-button.tsx`: drop `aria-label={label}`. Fails: `grant-form.test.tsx` and `access/page.test.tsx`.
4. `grants.ts`, `giveAccess`: insert the grant with `db` in place of `trx`. Fails: "giving and taking back are undone …" (`access/grants.test.ts`).
5. `grants.ts`, `takeBack`: update the grant with `db` in place of `trx`. Fails: the same test.
6. `src/modules/access/decide.ts`: a grant on the whole taxpayer opens a private record when its giver is the record's owner, `if (grant.record_id === null) return !isPrivate || grant.given_by === owner`. Fails: `decide.test.ts`, at the new line.

The React key of the form's groups has no test: rendering to a string reports no key that comes twice, and the project has no DOM library. It is seen by reading.
