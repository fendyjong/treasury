# Roles 1, admin and member, and every member reads the household: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each user of a household is an admin, a member who manages or a member who reads only; every member reads what the household holds, and the admin sets the roles and gives access.

**Architecture:** One column `users.role`, set for the users that exist by a migration of its own. The rule in `decide.ts` gains the role, and everything else keeps asking it. `roles.ts` sets a role, counts a household's admins under a lock on the household, and makes the heir an admin when the only one is switched off.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/63#issuecomment-8213949347 (version 7, Amendments 1 to 4 included)

## Global Constraints

- Spec check: 5 mismatches the code settles, 3 decisions, at 60a1f3d
- Spec mismatch: the spec says that whether a taxpayer belongs to the user's household is asked once per render, like `keeps`; the code has a test that a page asks the table `taxpayers` once for a taxpayer (src/modules/access/decide-cache.test.ts:40), which a second question would break; the plan follows the code: one cached question reads the keeper and the household together, and `keeps` uses it.
- Spec mismatch: the spec says a personal document is known by `kindOf` of `documents.ts`; the code has that function private to `documents.ts` (src/modules/documents/documents.ts:24), which itself imports `grants.ts`; the plan follows the code: `grants.ts` compares the record's kind with the text `documents.personal`.
- Spec mismatch: the spec says that `circuit.py cites '#63'` prints six changed lines and two new rows; the code has one more, a new line of the sector `access` on naming an admin, the heir and adding a taxpayer (docs/circuit/sectors/access.md:23), which the brainstormer committed with the others; the plan follows the code: seven lines and two rows.
- Spec mismatch: the spec replaces one line of `books.md` and leaves the reason "because the keeper's grants would open any other" for a cash account that starts as private; the code has it in the sector (docs/circuit/sectors/books.md, "How it is built") and in a comment (src/modules/books/accounts.ts:125), and with roles the household's own users would open it too; the plan follows the code and corrects both.
- Spec mismatch: the spec names `docs/development.md` where it describes the rule and not `docs/plans/`; the code has in it the calls `grantFormData(record)` and who gives access (docs/development.md, "Where things go"), and how `addUser` seeds a role in a test is nowhere; the plan follows the code and corrects and adds these lines.
- Spec decision: the text `handOver.confirm` of `people.json`, which the keeper ticks before handing a taxpayer over, says "from then on the new keeper decides who may see these books, and I no longer see them myself". With roles both halves are untrue in most cases: the household's admins decide too, and the former keeper still reads a taxpayer that stays in their household. The spec's §6 does not name this text. Proposed: id "Saya mengerti: setelah ini pengelola baru dan admin rumah tangganya yang memutuskan siapa yang boleh melihat pembukuan ini. Saya sendiri hanya masih melihatnya selama wajib pajak ini berada di rumah tangga saya. Rekening yang saya miliki tetap milik saya."; en "I understand: from then on the new keeper and the admins of the taxpayer's household decide who may see these books. I still see them myself only while the taxpayer is in my household. Accounts that I own stay mine."; zh "我明白：此后由新的管理者及该纳税人所在家庭的管理员决定谁可以查看此账簿。只有当该纳税人仍在我的家庭中时，我本人才能继续查看。我拥有的账户仍归我所有。" The other way: leave the text to a follow-up issue, with an untrue confirmation until then. — decided: the proposed wordings (brainstormer, from §3, amendment 4)
- Spec decision: `grantFormData` suggests nobody for a record of a household, because "its own users need no access" (src/modules/access/grant-form-data.ts:10). Amendment 2 makes that untrue for a member who reads only. Proposed: suggest the household's users who read only, and nobody else. The other way: still nobody, and the admin types the user name. — decided: suggest the users of the household who only read, and nobody else (brainstormer, from amendment 2, amendment 4)
- Spec decision: §5 gives an admin the `Select` and the button in each row of the people page, and `setRole` refuses every change of another admin's role with `denied`, so on another admin's row the form can only be refused. Proposed: the row of another admin shows the role as text alone; the admin's own row and those of the members have the form. The other way: the form in every row, as §5 is written. — decided: another admin's row shows the role as text alone; the admin's own row and the members' rows have the form (brainstormer, from §4, amendment 4)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The rule, first row that fits: the owner of a record; a private record of somebody else only by its owner's grant; the taxpayer's keeper; then the role in the user's own household; then a live grant. A role counts for nothing outside the user's own household.
- Under a taxpayer of the household: an action ending in `.view` is for all three roles; `access.taxpayer.edit` for `admin`; any other for `admin` and `manager`. Of `documents.personal.*` only `.view`, and only for `admin`.
- In the household: `access.household.view`, `access.user.view`, `documents.household.view`, `assistant.settings.view` and `assistant.settings.edit` for every user; `documents.household.create`, `.edit` and `.delete` for `admin` and `manager`; `access.taxpayer.create` and `access.user.role` for `admin`.
- An account marked private stays with its owner, whatever anybody's role. A personal document is given out by its keeper alone.
- A keeper keeps everything a keeper may do today, whatever their role.
- Whatever counts a household's able admins holds that household's row (`for no key update`), locked after every row of `users` the step locks.
- Permission is asked before a lock is held; `setRole` reads the actor and the subject again under the lock.
- A user is stored as `reader` unless the role is given; `init` and whoever starts a household are `admin`; whoever joins one is `reader` there.
- A test about a user of another household, a private record or a refusal is never weakened. An expectation changes only where the spec's §3 or §4, or in the sweep its amendment 5, changes the answer.
- The screen text of the spec's §6 and of its amendment 4 is exact, and in the sweep that of amendment 5, which replaces the Indonesian `handOver.confirm` of amendment 4. No component holds a literal text.
- A button that waits for an answer is `PendingButton`, never a `disabled` one. No API and no route. No new library.
- The lines of `docs/circuit/` that the spec replaces are on the branch already; only the line of `books.md` in Task 2 changes, and in the sweep two rulings of `access.md`, as amendment 5 words them: `cites '#63'` then prints nine lines and two rows.
- #46 changes pages, `accounts.ts` and `entries.ts` of `books` at the same time: in those files change nothing but what a patch here has.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names, not by retyping. The code was run once as a whole before the plan was written: types, lint, all unit tests and all browser tests; and again as it stands after each task, without the browser tests.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks. Make each one, run the test it names, quote the failure in one or two lines of the report, and put the file back as it was. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names. Commands that do not depend on each other may run side by side. Nobody runs `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the column, its type and who the tests make by default: everything else reads them |
| 2 | 2 | the rule itself, with every test whose answer it changes |
| 3 | 3, 4 | giving access and setting roles both ask the rule; disjoint files |
| 4 | 5, 6 | adding a taxpayer needs the test file that Task 3 leaves; the people page needs `setRole`; disjoint files |
| 5 | 7, 8 | the sweep of review #1; disjoint files |

### Task 1: The role is stored

**Files:**
- Create: `db/migrations/20261230160000_access_roles.sql`
- Create: `db/migrations/20261230160001_access_roles_first.sql`
- Test: `scripts/admin.test.ts`
- Modify: `scripts/admin.ts`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/households.ts`
- Create: `src/modules/access/roles.test.ts`
- Create: `src/modules/access/roles.ts`
- Test: `src/modules/access/schema.test.ts`
- Test: `src/modules/access/session.test.ts`
- Modify: `src/modules/access/session.ts`
- Modify: `src/modules/access/test-support.ts`
- Modify: `tests/e2e/helpers.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: the column `users.role` (`admin`, `manager`, `reader`; `reader` when not given), the action `access.user.role` of the scope `household`, the type `Role` of `src/modules/access/roles.ts`, `role` on the signed-in `User` and on each row of `ownHouseholdUsers()`; `addUser` of the tests and `createUser` of the browser tests make an admin unless a role is given.

No rule changes yet: nobody may do more or less after this task. `npm run db:types` writes `src/db/types.ts`, and the result must be what the patch gives. The second migration holds nothing but the statement that sets the roles of the users that exist, because a test runs the file's text over rows it stored.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `db/migrations/20261230160000_access_roles.sql`:

```sql
-- What a user may do in their own household: an admin sets roles and gives access, a manager changes what the household
-- holds, a reader only reads it.
alter table users add column role text not null default 'reader' check (role in ('admin', 'manager', 'reader'));

insert into access_actions (name, scope) values ('access.user.role', 'household');
```

File `db/migrations/20261230160001_access_roles_first.sql`:

```sql
-- The roles of the users that exist: each household's admin is whoever started it, while they are in it and switched on;
-- else its oldest user who can sign in, else its oldest. Everybody else manages.
update users
set role = case when users.id = first.user_id then 'admin' else 'manager' end
from (
  select distinct on (household_id) household_id, id as user_id
  from users
  order by
    household_id,
    (switched_off_at is null and exists (
      select from access_events
      where kind = 'household_started' and actor_user_id = users.id
        and detail ->> 'household' = users.household_id::text
    )) desc,
    (switched_off_at is null and password_hash is not null) desc,
    created_at,
    id
) as first
where first.household_id = users.household_id;
```

Patch `scripts/admin.test.ts`:

```diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index e8f0b2f..d07937a 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -32,7 +32,12 @@ test('init creates the first household and its user, prints a setup code, and wo
   const [household] = await db.selectFrom('households').selectAll().execute()
   expect(household).toMatchObject({ name: 'Rumah Contoh', country: 'ID', parent_id: null })
   const [user] = await users()
-  expect(user).toMatchObject({ username: 'budi', display_name: 'Budi Contoh', household_id: household.id })
+  expect(user).toMatchObject({
+    username: 'budi',
+    display_name: 'Budi Contoh',
+    household_id: household.id,
+    role: 'admin',
+  })
   expect(user.password_hash).toBeNull()
 
   const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
```

Patch `scripts/admin.ts`:

```diff
diff --git a/scripts/admin.ts b/scripts/admin.ts
index f814932..41e4487 100644
--- a/scripts/admin.ts
+++ b/scripts/admin.ts
@@ -38,8 +38,8 @@ async function init(client: pg.Client, options: Options) {
     `with household as (
        insert into households (name, country) values ($1, $2) returning id
      ), first_user as (
-       insert into users (username, display_name, household_id, setup_code_hash, setup_code_expires_at)
-       select $3, $4, id, $5, $6 from household returning id, household_id
+       insert into users (username, display_name, household_id, role, setup_code_hash, setup_code_expires_at)
+       select $3, $4, id, 'admin', $5, $6 from household returning id, household_id
      )
      insert into access_events (kind, subject_user_id, detail)
      select 'admin_init', id, jsonb_build_object('household', household_id) from first_user`,
```

Patch `src/db/types.ts`:

```diff
diff --git a/src/db/types.ts b/src/db/types.ts
index 613e6d2..329e554 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -253,6 +253,7 @@ export interface Users {
   id: Generated<string>
   locale: Generated<string>
   password_hash: string | null
+  role: Generated<string>
   setup_code_expires_at: Timestamp | null
   setup_code_hash: Buffer | null
   successor_user_id: string | null
```

Patch `src/modules/access/households.ts`:

```diff
diff --git a/src/modules/access/households.ts b/src/modules/access/households.ts
index b2c4457..752e57c 100644
--- a/src/modules/access/households.ts
+++ b/src/modules/access/households.ts
@@ -1,4 +1,5 @@
 import { db } from '@/db/client'
+import { sql } from 'kysely'
 import { revalidatePath } from 'next/cache'
 import { DatabaseError } from 'pg'
 import 'server-only'
@@ -6,6 +7,7 @@ import { AccessDenied, authorize, can, filterAllowed, requireUser } from './chec
 import { writeEvent } from './events'
 import { mayGive } from './grants'
 import { guarded } from './guard'
+import type { Role } from './roles'
 import { cleanName } from './username'
 
 /** The users of the signed-in user's own household who are switched on; none when they may not see them. */
@@ -14,7 +16,7 @@ export async function ownHouseholdUsers() {
   if (!(await can('access.user.view', { household: householdId }))) return []
   return db
     .selectFrom('users')
-    .select(['id', 'username', 'display_name as name'])
+    .select(['id', 'username', 'display_name as name', sql<Role>`role`.as('role')])
     .where('household_id', '=', householdId)
     .where('switched_off_at', 'is', null)
     .orderBy('display_name')
```

File `src/modules/access/roles.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, test } from 'vitest'
import { addAbleUser, addHousehold } from './test-support'

let household: string

beforeEach(async () => {
  await resetDatabase()
  household = await addHousehold()
})

const roleOf = async (id: string) =>
  (await db.selectFrom('users').select('role').where('id', '=', id).executeTakeFirstOrThrow()).role
const change = (id: string, values: { role?: string; switched_off_at?: Date }) =>
  db.updateTable('users').set(values).where('id', '=', id).execute()

describe('the roles of the users that exist when the update comes', () => {
  const day = (days: number) => new Date(Date.UTC(2026, 0, days))
  const started = (user: string, of: string) =>
    db
      .insertInto('access_events')
      .values({ kind: 'household_started', actor_user_id: user, detail: JSON.stringify({ household: of }) })
      .execute()

  test('whoever started the household is its admin, else its oldest user who can sign in, else its oldest', async () => {
    await resetDatabase()
    const roles = new Map<string, string>()
    /** A household with these users, the oldest first, and which of them the update makes its admin. */
    async function seed(admin: number, users: object[], starter?: number) {
      const id = await addHousehold()
      const ids = []
      for (const [index, more] of users.entries())
        ids.push(await addAbleUser(id, { role: 'reader', created_at: day(index + 1), ...more }))
      for (const [index, user] of ids.entries()) roles.set(user, index === admin ? 'admin' : 'manager')
      if (starter !== undefined) await started(ids[starter], id)
      return id
    }
    const off = { switched_off_at: new Date() }
    const cleared = { password_hash: null }
    await seed(1, [{}, {}, {}], 1)
    await seed(0, [{}, off, {}], 1)
    await seed(0, [cleared], 0)
    await seed(0, [{}])
    // The first household, which `init` made without the event.
    await seed(1, [cleared, {}, {}])
    await seed(2, [off, cleared, {}])
    await seed(0, [cleared, off])
    // Its starter has moved away, into a household that somebody else started.
    const left = await seed(0, [{}, {}])
    const there = await seed(1, [{}, {}], 1)
    const [{ id: moved }] = await db
      .selectFrom('users')
      .select('id')
      .where('household_id', '=', there)
      .orderBy('created_at')
      .execute()
    await started(moved, left)

    await sql.raw(await readFile('db/migrations/20261230160001_access_roles_first.sql', 'utf8')).execute(db)
    const stored = await db.selectFrom('users').select(['id', 'role']).execute()
    expect(new Map(stored.map(({ id, role }) => [id, role]))).toEqual(roles)
  })
})

test('a user stored without a role only reads, and the table takes no other word', async () => {
  const user = { username: 'baru', display_name: 'Baru', household_id: household }
  const { id } = await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()
  expect(await roleOf(id)).toBe('reader')
  await expect(change(id, { role: 'owner' })).rejects.toThrow('check constraint')
})
```

File `src/modules/access/roles.ts`:

```ts
/** What a user may do in their own household: `admin` is in charge, `manager` also changes, `reader` only reads. */
export type Role = 'admin' | 'manager' | 'reader'
```

Patch `src/modules/access/schema.test.ts`:

```diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index 0bee823..7c96513 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -236,6 +236,7 @@ test('the reset keeps the declared actions', async () => {
     { name: 'access.taxpayer.create', scope: 'household' },
     { name: 'access.taxpayer.edit', scope: 'taxpayer' },
     { name: 'access.taxpayer.view', scope: 'taxpayer' },
+    { name: 'access.user.role', scope: 'household' },
     { name: 'access.user.view', scope: 'household' },
   ])
 })
```

Patch `src/modules/access/session.test.ts`:

```diff
diff --git a/src/modules/access/session.test.ts b/src/modules/access/session.test.ts
index 5f330e5..0a5cb04 100644
--- a/src/modules/access/session.test.ts
+++ b/src/modules/access/session.test.ts
@@ -14,7 +14,7 @@ beforeEach(async () => {
   await resetDatabase()
   newBrowser()
   household = await addHousehold()
-  user = await addUser(household, { username: 'budi', display_name: 'Budi Contoh', locale: 'en' })
+  user = await addUser(household, { username: 'budi', display_name: 'Budi Contoh', role: 'manager', locale: 'en' })
 })
 
 const sessions = () => db.selectFrom('sessions').selectAll().execute()
@@ -33,6 +33,7 @@ test('finds the user by the cookie, whose token is stored only as its hash', asy
     username: 'budi',
     displayName: 'Budi Contoh',
     householdId: household,
+    role: 'manager',
     locale: 'en',
   })
   const [session] = await sessions()
```

Patch `src/modules/access/session.ts`:

```diff
diff --git a/src/modules/access/session.ts b/src/modules/access/session.ts
index 80657ed..c345e03 100644
--- a/src/modules/access/session.ts
+++ b/src/modules/access/session.ts
@@ -7,9 +7,17 @@ import { createHash, randomBytes } from 'node:crypto'
 import { cache } from 'react'
 import 'server-only'
 import { settle } from './requests'
+import type { Role } from './roles'
 import { sessionCookie, sessionCookieOptions } from './session-cookie'
 
-export type User = { id: string; username: string; displayName: string; householdId: string; locale: Locale }
+export type User = {
+  id: string
+  username: string
+  displayName: string
+  householdId: string
+  role: Role
+  locale: Locale
+}
 
 /** What the database holds of the token of a cookie. */
 export const hashToken = (token: string) => createHash('sha256').update(token).digest()
@@ -55,6 +63,8 @@ export const currentUser = cache(async (): Promise<User | null> => {
     .innerJoin('users', 'users.id', 'sessions.user_id')
     .where('sessions.token_hash', '=', hashToken(token))
     .select(['sessions.id as session', 'users.id', 'username', 'display_name', 'household_id', 'locale'])
+    // The table allows these three only.
+    .select(sql<Role>`role`.as('role'))
     .select([
       sql<boolean>`switched_off_at is not null or last_used_at < now() - interval '30 days'`.as('ended'),
       sql<boolean>`last_used_at < now() - interval '1 hour'`.as('stale'),
@@ -74,7 +84,7 @@ export const currentUser = cache(async (): Promise<User | null> => {
       .execute()
   }
 
-  const { id, username, display_name: displayName, household_id: householdId, locale } = found
+  const { id, username, display_name: displayName, household_id: householdId, role, locale } = found
   if (!isLocale(locale)) throw new Error(`the user ${id} has an unknown language`)
-  return { id, username, displayName, householdId, locale }
+  return { id, username, displayName, householdId, role, locale }
 })
```

Patch `src/modules/access/test-support.ts`:

```diff
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
index 480858d..9f00a1f 100644
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -43,9 +43,10 @@ export async function addHousehold(parent_id: string | null = null) {
   return (await db.insertInto('households').values(household).returning('id').executeTakeFirstOrThrow()).id
 }
 
+/** An admin, unless `more` has another role. */
 export async function addUser(household_id: string, more: Partial<Insertable<Users>> = {}) {
   const username = `user-${randomBytes(4).toString('hex')}`
-  const user = { username, display_name: username, household_id, ...more }
+  const user = { username, display_name: username, household_id, role: 'admin', ...more }
   return (await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()).id
 }
 
```

Patch `tests/e2e/helpers.ts`:

```diff
diff --git a/tests/e2e/helpers.ts b/tests/e2e/helpers.ts
index e61d1e6..369b81d 100644
--- a/tests/e2e/helpers.ts
+++ b/tests/e2e/helpers.ts
@@ -8,8 +8,8 @@ const STEP = 30_000
 
 export type NewUser = { username: string; setupCode: string; household: string }
 
-/** A user with a setup code, in a household of their own unless one is given. */
-export async function createUser(options: { household?: string } = {}): Promise<NewUser> {
+/** A user with a setup code, in a household of their own unless one is given, and an admin unless a role is given. */
+export async function createUser(options: { household?: string; role?: string } = {}): Promise<NewUser> {
   const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
   await client.connect()
   try {
@@ -20,9 +20,9 @@ export async function createUser(options: { household?: string } = {}): Promise<
     const username = `user-${randomBytes(4).toString('hex')}`
     const setupCode = newSetupCode()
     await client.query(
-      `insert into users (username, display_name, household_id, setup_code_hash, setup_code_expires_at)
-       values ($1, $1, $2, $3, $4)`,
-      [username, household, hashSetupCode(setupCode), setupCodeExpiry()]
+      `insert into users (username, display_name, household_id, role, setup_code_hash, setup_code_expires_at)
+       values ($1, $1, $2, $3, $4, $5)`,
+      [username, household, options.role ?? 'admin', hashSetupCode(setupCode), setupCodeExpiry()]
     )
     return { username, setupCode, household }
   } finally {
```

- [ ] **Step 2: Run the checks**

```bash
npm run db:types && git status --short src/db/types.ts
bash scripts/with-env.sh npx vitest run src/modules/access/roles.test.ts src/modules/access/schema.test.ts src/modules/access/session.test.ts scripts/admin.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `20261230160001_access_roles_first.sql`: leave out the three lines of `household_started` with their `exists` (roles, "whoever started the household")
- the same file: leave out `password_hash is not null` (the same test)
- the same file: leave out `switched_off_at is null and` before `exists` (the same test)
- the same file: `'reader'` in place of `'manager'` (the same test)
- the same file: leave out `created_at,` at the end of the order (the same test may pass by luck, since ids are random; run it five times)
- `20261230160000_access_roles.sql`: leave out the `check` (roles, "a user stored without a role only reads")
- `scripts/admin.ts`: `'reader'` in place of `'admin'` (admin, "init creates the first household")
- `session.ts`: return `role: 'reader'` always (session)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: each user of a household has a role (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 2: What a role gives

**Files:**
- Modify: `docs/circuit/sectors/books.md`
- Modify: `docs/development.md`
- Test: `src/app/(app)/assets/assets.test.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `src/app/(app)/documents/documents.test.tsx`
- Test: `src/modules/access/check.test.ts`
- Test: `src/modules/access/decide-cache.test.ts`
- Test: `src/modules/access/decide.test.ts`
- Modify: `src/modules/access/decide.ts`
- Test: `src/modules/access/households.test.tsx`
- Test: `src/modules/access/succession.test.ts`
- Modify: `src/modules/books/accounts.ts`
- Test: `src/modules/books/ledger.test.ts`
- Test: `src/modules/books/reports.test.ts`
- Modify: `src/modules/books/test-support.ts`
- Test: `src/modules/books/visible.test.ts`
- Test: `src/modules/documents/documents.test.ts`
- Modify: `src/modules/documents/test-support.ts`
- Test: `tests/e2e/assets.spec.ts`
- Test: `tests/e2e/books.spec.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: `Role`, `User.role`, `addUser(household, { role })` and the column from Task 1.
- Produces: in `src/modules/access/decide.ts`: `roleGives(role: Role, action: string): boolean`, what a role alone gives about a household or one of its records in the user's own household; `isAdminOf(user: User, taxpayer: string): Promise<boolean>`; `keeps(user, taxpayer)` and `decide(user, action, resource)` as before.

This is the security rule of the whole app. The patch follows the seven rows of the spec's §3; hold it against them row by row before you prove the tests. The other tests change because the rule changes the answer for a user of the same household: a user who has to be refused becomes one of another household, or one who only reads where a change is refused. Say in your report, for each test file, which users moved, and that no assertion about a user of another household went away.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `docs/circuit/sectors/books.md`:

```diff
diff --git a/docs/circuit/sectors/books.md b/docs/circuit/sectors/books.md
index 01a192d..8f8f79e 100644
--- a/docs/circuit/sectors/books.md
+++ b/docs/circuit/sectors/books.md
@@ -25,7 +25,7 @@ Each taxpayer's accounts and entries, and the reports made from them.
 - The database itself refuses to change or delete a version or a line. (#5)
 - The journal and the reports are made from visible entries only, so what a user sees always balances; a report says how many were left out. The ledger of a cash account shows every line on it to whoever may view the account. (#5)
 - Posting, changing or cancelling needs `books.account.post` on every account of the new and the current version. (#5)
-- A cash account whose owner is not the keeper starts as private, because the keeper's grants would open any other. (#5)
+- A cash account whose owner is not the keeper starts as private, because the roles of the household and the grants of its keeper and admins would open any other. (#5)
 - "Today" is the date in the country of the taxpayer's household. A country added to `countries.ts` also needs its zone and currency in `today.ts`. (#5)
 - The permission check uses its own connection, so it is asked before a lock is taken, never while one is held. (#5)
 - A journal line on an asset or expense account may name an asset of the same taxpayer. The part `assets` reads its figures from these lines. (#19)
```

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index 4e4357c..58059df 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -61,6 +61,10 @@ How to run treasury for real is in [operations.md](operations.md).
   wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
   takes `taxpayer` or `household`, `owner`, `private` and `id` from the stored row, never from a form or an address. A
   part declares its actions in `access_actions`, by its own migration.
+- What a user may do in their own household goes by their role, `admin`, `manager` or `reader`, in
+  `src/modules/access/decide.ts`. Under a taxpayer it goes by the action's name: one that ends in `.view` is for every
+  user of the household, any other for those who manage and for admins, so a new part names its actions that way. An
+  action about the household itself is listed there with its roles. Outside their household a user has what grants give.
 - An action with the scope `taxpayer` can be given to another user, and so can one with the scope `household` that is about
   one record of a household. Each needs its texts in the part's screen text: `actions.<word>.title`, the heading of its
   kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word: `account` for `books.account.post`. A
@@ -88,8 +92,10 @@ How to run treasury for real is in [operations.md](operations.md).
 
 - Database tests share one database and run one file after another. A test file that writes to it empties the tables
   before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
-  Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `resetDatabase()` keeps
-  `access_actions`, so a test that inserts invented actions there takes them out again in `afterAll`.
+  Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `addUser` makes an admin
+  unless the test gives a `role`: a user who must be refused has `role: 'reader'` or is of another household.
+  `resetDatabase()` keeps `access_actions`, so a test that inserts invented actions there takes them out again in
+  `afterAll`.
 - A test that stores files makes a temporary folder and sets `FILES_DIR` to it with `vi.stubEnv`: the settings file's
   folder is the development one. The bytes of a sample are made in the test.
 - Vitest runs without a browser's DOM, and no library for one is added. A component's test renders it to a string with
```

Patch `src/app/(app)/assets/assets.test.tsx`:

```diff
diff --git a/src/app/(app)/assets/assets.test.tsx b/src/app/(app)/assets/assets.test.tsx
index 9936113..5fced6f 100644
--- a/src/app/(app)/assets/assets.test.tsx
+++ b/src/app/(app)/assets/assets.test.tsx
@@ -1,5 +1,5 @@
 import { loadMessages } from '@/i18n/messages'
-import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
+import { addGrant, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
 import { saveAsset } from '@/modules/assets/assets'
 import { makeAsset, tamper } from '@/modules/assets/test-support'
 import { openBooks } from '@/modules/books/ledger'
@@ -117,6 +117,19 @@ test('a taxpayer without an asset sees so, one without open books that they are
   expect(await list({}, empty)).toContain('No assets yet.')
 })
 
+test('of the household, whoever only reads sees an asset without a form, and whoever manages has the forms', async () => {
+  await bought()
+  await signInAs(await addUser(household, { role: 'reader' }))
+  expect(await assets()).toContain('Toko Contoh')
+  expect(await list({ year: '2022' })).toContain('IDR 100.00')
+  const seen = await page()
+  expect(seen).toContain('Tanah Contoh')
+  for (const absent of ['<form', '<button', 'type="file"']) expect(seen).not.toContain(absent)
+  await signInAs(await addUser(household, { role: 'manager' }))
+  const managed = await page()
+  for (const text of ['<form', 'type="file"']) expect(managed).toContain(text)
+})
+
 test('an asset under another taxpayer, one the user may not view, and an id that is none are denied', async () => {
   const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
   await openBooks(second, 'IDR')
```

Patch `src/app/(app)/books/books.test.tsx`:

```diff
diff --git a/src/app/(app)/books/books.test.tsx b/src/app/(app)/books/books.test.tsx
index ae67893..2bc510a 100644
--- a/src/app/(app)/books/books.test.tsx
+++ b/src/app/(app)/books/books.test.tsx
@@ -1,5 +1,5 @@
 import { loadMessages } from '@/i18n/messages'
-import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
+import { addGrant, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
 import { makeAsset } from '@/modules/assets/test-support'
 import { removeAccount } from '@/modules/books/accounts'
 import { cancelEntry, saveEntry } from '@/modules/books/entries'
@@ -256,6 +256,33 @@ test('the page of an entry shows its versions, and the form with the current one
   expect(seen).not.toContain('<form')
 })
 
+test('of the household, whoever only reads sees the books without a form, and whoever manages has the forms', async () => {
+  const entry = await sale()
+  const cash = await accountId(taxpayer, '1000')
+  const secret = await addPrivateCash(taxpayer, owner)
+  const pages = async () => Promise.all([books(), accounts(), entryPage(entry), account(cash), newEntry()])
+  await signInAs(await addUser(household, { role: 'reader' }))
+  expect(await list()).toContain('Toko Contoh')
+  const [journal, all, one, its, added] = await pages()
+  expect(journal).toContain('IDR 5.00')
+  expect(journal).not.toContain('/entries/new')
+  for (const page of [all, one, its]) expect(page).toContain('Cash')
+  expect(all).not.toContain('Kas Siti')
+  for (const page of [all, one]) expect(page).not.toContain('<form')
+  // The one that chooses the dates.
+  expect(its.match(/<form/g)).toHaveLength(1)
+  expect(added).toContain(DENIED)
+  expect(await account(secret)).toContain(DENIED)
+
+  await signInAs(await addUser(household, { role: 'manager' }))
+  const [journalToo, allToo, oneToo, , addedToo] = await pages()
+  expect(journalToo).toContain('/entries/new')
+  expect(allToo).toContain('aria-label="Add account"')
+  contains(oneToo, ['>Save<', 'Cancel entry'])
+  expect(addedToo).toContain('<form')
+  expect(await account(secret)).toContain(DENIED)
+})
+
 test('the list of accounts has a form for whoever may add one', async () => {
   contains(await accounts(), ['>Cash</a>', 'Assets · Cash or bank', 'aria-label="Add account"'])
   await give(other, ['books.account.view'], await accountId(taxpayer, '1100'))
```

Patch `src/app/(app)/documents/documents.test.tsx`:

```diff
diff --git a/src/app/(app)/documents/documents.test.tsx b/src/app/(app)/documents/documents.test.tsx
index 7199930..c432d2d 100644
--- a/src/app/(app)/documents/documents.test.tsx
+++ b/src/app/(app)/documents/documents.test.tsx
@@ -24,7 +24,7 @@ const NO_RECORD = 'first add yourself as a taxpayer'
 
 let household: string
 let elsewhere: string
-let users: Record<'keeper' | 'member' | 'stranger', string>
+let users: Awaited<ReturnType<typeof twoHouseholds>>['users']
 let taxpayer: string
 
 beforeEach(async () => {
@@ -53,6 +53,7 @@ const ofPerson = (): Side => ({ taxpayer })
 const ofHousehold = (): Side => ({ household })
 
 test('the list has the household first, then the taxpayers, those the user keeps before the others', async () => {
+  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', users.keeper).execute()
   const theirs = await addTaxpayerOf(users.member, household, 'Ari Contoh')
   const hidden = await addTaxpayerOf(users.member, household, 'Rahasia Contoh')
   await putDocument({ taxpayer: hidden }, users.member, { name: 'Tersembunyi' })
@@ -169,9 +170,20 @@ test('the page of a document shows what is known, and offers what the user may d
   for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(seen).not.toContain(absent)
 })
 
+test('an admin sees the documents of another member, with no form', async () => {
+  const id = await putDocument(ofPerson(), users.keeper, { number: 'X 123' })
+  await signInAs(users.admin)
+  const all = await list()
+  expect(headings(all)).toEqual(['Documents of the household', 'Budi Contoh'])
+  expect(all).not.toContain('new?taxpayer=')
+  const html = await page(id)
+  expect(html).toContain('X 123')
+  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(html).not.toContain(absent)
+})
+
 test('any user of the household gives access to its document, and nobody is suggested', async () => {
   const id = await putDocument(ofHousehold(), users.keeper)
-  await signInAs(users.member)
+  await signInAs(users.admin)
   const html = await page(id)
   expect(html).toContain('Passport: Rumah Contoh')
   expect(html).toContain('No access given yet.')
```

Patch `src/modules/access/check.test.ts`:

```diff
diff --git a/src/modules/access/check.test.ts b/src/modules/access/check.test.ts
index 23bf7cf..3364bcb 100644
--- a/src/modules/access/check.test.ts
+++ b/src/modules/access/check.test.ts
@@ -19,14 +19,19 @@ beforeEach(async () => {
   newBrowser()
   household = await addHousehold()
   elsewhere = await addHousehold()
-  users = { keeper: await addUser(household), member: await addUser(household), stranger: await addUser(elsewhere) }
+  users = {
+    keeper: await addUser(household),
+    member: await addUser(household, { role: 'reader' }),
+    stranger: await addUser(elsewhere),
+  }
   taxpayer = await addTaxpayerOf(users.keeper, household)
 })
 
 test.each([
   ['access.household.view', 'keeper', true],
   ['access.user.view', 'member', true],
-  ['access.taxpayer.create', 'member', true],
+  ['access.taxpayer.create', 'keeper', true],
+  ['access.taxpayer.create', 'member', false],
   ['access.household.view', 'stranger', false],
   ['access.user.view', 'stranger', false],
   ['access.taxpayer.create', 'stranger', false],
@@ -35,12 +40,12 @@ test.each([
   expect(await can(action, { household })).toBe(answer)
 })
 
-// The owner is the member, who is not the keeper.
+// The owner is the member, who is not the keeper and only reads.
 test.each([
-  ['under the taxpayer', {}, { keeper: true, member: false, stranger: false }],
+  ['under the taxpayer', {}, { keeper: true, member: true, stranger: false }],
   ['owned by the member', { owned: true }, { keeper: true, member: true, stranger: false }],
   ['private to the member', { owned: true, private: true }, { keeper: false, member: true, stranger: false }],
-  ['private, without an owner', { private: true }, { keeper: true, member: false, stranger: false }],
+  ['private, without an owner', { private: true }, { keeper: true, member: true, stranger: false }],
 ])('a record %s', async (_, { owned, ...rest }: { owned?: boolean; private?: boolean }, answers) => {
   const resource: Resource = { taxpayer, id: randomUUID(), ...(owned && { owner: users.member }), ...rest }
   for (const who of ['keeper', 'member', 'stranger'] as const) {
@@ -95,8 +100,8 @@ test('nobody signed in: `can` is false, and the others redirect', async () => {
 })
 
 test('`authorize` passes or throws, and `guarded` turns only the refusal into an answer', async () => {
-  await signInAs(users.member)
-  await authorize('access.household.view', { household })
+  await signInAs(users.stranger)
+  await authorize('access.household.view', { household: elsewhere })
   await expect(authorize('access.taxpayer.view', { taxpayer })).rejects.toThrow(AccessDenied)
 
   const denied = await guarded(() => authorize('access.taxpayer.view', { taxpayer }))
@@ -110,7 +115,7 @@ test('`filterAllowed` keeps the allowed rows in their order', async () => {
   const rows = []
   for (const name of names) {
     rows.push({ name, id: await addTaxpayerOf(users.keeper, household, name) })
-    rows.push({ name: `not ${name}`, id: await addTaxpayerOf(users.member, household, name) })
+    rows.push({ name: `not ${name}`, id: await addTaxpayerOf(users.stranger, elsewhere, name) })
   }
   await signInAs(users.keeper)
   const allowed = await filterAllowed('access.taxpayer.view', rows, ({ id }) => ({ taxpayer: id }))
```

Patch `src/modules/access/decide-cache.test.ts`:

```diff
diff --git a/src/modules/access/decide-cache.test.ts b/src/modules/access/decide-cache.test.ts
index 9255900..5dec7e2 100644
--- a/src/modules/access/decide-cache.test.ts
+++ b/src/modules/access/decide-cache.test.ts
@@ -25,10 +25,11 @@ beforeEach(async () => {
   newBrowser()
 })
 
-test('a page that lists many records of a taxpayer asks for the keeper and the grants once', async () => {
+test('a page that lists many records of a taxpayer asks for the taxpayer and the grants once', async () => {
   const household = await addHousehold()
   const keeper = await addUser(household)
-  const holder = await addUser(household)
+  // Their role gives them nothing here, so the question goes on to the grants.
+  const holder = await addUser(await addHousehold())
   const taxpayer = await addTaxpayerOf(keeper, household)
   await addGrant({ to_user_id: holder, given_by: keeper, taxpayer_id: taxpayer }, ['access.taxpayer.view'])
   await signInAs(holder)
```

Patch `src/modules/access/decide.test.ts`:

```diff
diff --git a/src/modules/access/decide.test.ts b/src/modules/access/decide.test.ts
index 99ecd9b..b5b8d87 100644
--- a/src/modules/access/decide.test.ts
+++ b/src/modules/access/decide.test.ts
@@ -13,7 +13,7 @@ const VIEW = 'access.taxpayer.view'
 const EDIT = 'access.taxpayer.edit'
 
 let household: string
-let users: Record<'keeper' | 'owner' | 'member' | 'stranger', string>
+let users: Record<'keeper' | 'owner' | 'admin' | 'manager' | 'reader' | 'stranger', string>
 let taxpayer: string
 
 beforeEach(async () => {
@@ -21,9 +21,13 @@ beforeEach(async () => {
   newBrowser()
   household = await addHousehold()
   users = {
-    keeper: await addUser(household),
-    owner: await addUser(household),
-    member: await addUser(household),
+    // These two only read by their role, so what else they may do comes from keeping and owning.
+    keeper: await addUser(household, { role: 'reader' }),
+    owner: await addUser(household, { role: 'reader' }),
+    admin: await addUser(household, { role: 'admin' }),
+    manager: await addUser(household, { role: 'manager' }),
+    reader: await addUser(household, { role: 'reader' }),
+    // An admin, which counts for nothing outside their own household.
     stranger: await addUser(await addHousehold()),
   }
   taxpayer = await addTaxpayerOf(users.keeper, household)
@@ -43,28 +47,101 @@ const give = (to: keyof typeof users, by: keyof typeof users, more: object = {},
   addGrant({ to_user_id: users[to], given_by: users[by], taxpayer_id: taxpayer, ...more }, actions)
 const onRecord = { record_kind: 'books.account', record_id: record }
 
-test.each(['member', 'stranger'] as const)('without a grant the %s sees nothing', async (who) => {
+test('without a grant a user of another household sees nothing', async () => {
   for (const resource of [{ taxpayer }, open(), secret(), ownerless()])
-    expect(await asks(who, VIEW, resource)).toBe(false)
+    expect(await asks('stranger', VIEW, resource)).toBe(false)
 })
 
-test.each(['member', 'stranger'] as const)(
-  'a grant on the whole taxpayer opens to the %s what is not private',
-  async (who) => {
-    await give(who, 'keeper')
-    expect(await asks(who, VIEW, { taxpayer })).toBe(true)
-    expect(await asks(who, VIEW, open())).toBe(true)
-    expect(await asks(who, VIEW, ownerless())).toBe(true)
-    expect(await asks(who, VIEW, secret())).toBe(false)
-    // Not even when the record's owner is the keeper, who gave the grant.
-    expect(await asks(who, VIEW, { ...secret(), owner: users.keeper })).toBe(false)
-    expect(await asks(who, EDIT, { taxpayer })).toBe(false)
-
-    const other = await addTaxpayerOf(users.keeper, household)
-    expect(await asks(who, VIEW, { taxpayer: other })).toBe(false)
-    expect(await asks(who === 'member' ? 'stranger' : 'member', VIEW, { taxpayer })).toBe(false)
-  }
-)
+test('a grant on the whole taxpayer opens to a user of another household what is not private', async () => {
+  await give('stranger', 'keeper')
+  expect(await asks('stranger', VIEW, { taxpayer })).toBe(true)
+  expect(await asks('stranger', VIEW, open())).toBe(true)
+  expect(await asks('stranger', VIEW, ownerless())).toBe(true)
+  expect(await asks('stranger', VIEW, secret())).toBe(false)
+  // Not even when the record's owner is the keeper, who gave the grant.
+  expect(await asks('stranger', VIEW, { ...secret(), owner: users.keeper })).toBe(false)
+  expect(await asks('stranger', EDIT, { taxpayer })).toBe(false)
+
+  const other = await addTaxpayerOf(users.keeper, household)
+  expect(await asks('stranger', VIEW, { taxpayer: other })).toBe(false)
+})
+
+const rolesOf = ['admin', 'manager', 'reader'] as const
+/** Who of the three may, by their role alone. */
+async function byRole(action: string, resource: Resource) {
+  const may = []
+  for (const who of rolesOf) if (await asks(who, action, resource)) may.push(who)
+  return may
+}
+const EVERYBODY = [...rolesOf]
+const MANAGING = ['admin', 'manager']
+
+describe('what a role gives under a taxpayer of the household', () => {
+  test.each([
+    [VIEW, EVERYBODY],
+    ['books.entry.view', EVERYBODY],
+    ['books.report.view', EVERYBODY],
+    ['assets.asset.view', EVERYBODY],
+    ['books.entry.create', MANAGING],
+    ['books.ledger.open', MANAGING],
+    ['books.account.post', MANAGING],
+    ['assets.asset.edit', MANAGING],
+    [EDIT, ['admin']],
+    ['documents.personal.view', ['admin']],
+    ['documents.personal.create', []],
+    ['documents.personal.edit', []],
+    ['documents.personal.delete', []],
+  ])('%s: %j', async (action, who) => {
+    // The whole taxpayer, another user's record that is not private, and one that nobody owns.
+    for (const resource of [{ taxpayer }, open(), ownerless()]) expect(await byRole(action, resource)).toEqual(who)
+    expect(await asks('stranger', action, { taxpayer })).toBe(false)
+    expect(await asks('keeper', action, { taxpayer })).toBe(true)
+  })
+
+  test('a private account of another member is closed to all three, and open to its owner', async () => {
+    for (const action of ['books.account.view', 'books.account.edit']) {
+      expect(await byRole(action, secret())).toEqual([])
+      expect(await asks('owner', action, secret())).toBe(true)
+    }
+  })
+
+  test('a taxpayer of another household is closed to all three', async () => {
+    const elsewhere = await addTaxpayerOf(users.stranger, await addHousehold())
+    for (const action of [VIEW, EDIT, 'books.entry.view', 'documents.personal.view'])
+      expect(await byRole(action, { taxpayer: elsewhere })).toEqual([])
+  })
+
+  test('a grant gives a reader what their role does not', async () => {
+    await give('reader', 'keeper', {}, ['books.entry.create', 'documents.personal.edit'])
+    expect(await byRole('books.entry.create', { taxpayer })).toEqual(EVERYBODY)
+    expect(await byRole('documents.personal.edit', { taxpayer })).toEqual(['reader'])
+    expect(await asks('reader', 'books.entry.edit', { taxpayer })).toBe(false)
+  })
+
+  test('a user who moves away loses it, and the role counts in the household they are in now', async () => {
+    const there = await addHousehold()
+    const theirs = await addTaxpayerOf(users.stranger, there)
+    await db.updateTable('users').set({ household_id: there }).where('id', '=', users.admin).execute()
+    expect(await asks('admin', VIEW, { taxpayer })).toBe(false)
+    expect(await asks('admin', EDIT, { taxpayer: theirs })).toBe(true)
+  })
+})
+
+test.each([
+  ['access.household.view', EVERYBODY],
+  ['access.user.view', EVERYBODY],
+  ['assistant.settings.view', EVERYBODY],
+  ['assistant.settings.edit', EVERYBODY],
+  ['documents.household.view', EVERYBODY],
+  ['documents.household.create', MANAGING],
+  ['documents.household.edit', MANAGING],
+  ['documents.household.delete', MANAGING],
+  ['access.taxpayer.create', ['admin']],
+  ['access.user.role', ['admin']],
+])('what a role gives in the household: %s: %j', async (action, who) => {
+  expect(await byRole(action, { household })).toEqual(who)
+  expect(await asks('stranger', action, { household })).toBe(false)
+})
 
 test('a grant on one record opens that record and nothing else', async () => {
   await give('stranger', 'keeper', onRecord)
@@ -85,7 +162,7 @@ test('a private record is opened only by a grant that its owner gave', async ()
   await give('stranger', 'owner', onRecord)
   expect(await asks('stranger', VIEW, secret())).toBe(true)
   // The record has another owner now, so the former owner's grant opens nothing.
-  expect(await asks('stranger', VIEW, { ...secret(), owner: users.member })).toBe(false)
+  expect(await asks('stranger', VIEW, { ...secret(), owner: users.manager })).toBe(false)
 })
 
 test('the keeper sees a private record of somebody else only when its owner lets them', async () => {
@@ -121,16 +198,22 @@ describe('a record of a household', () => {
   const onDocument = { record_kind: 'documents.household', record_id: document }
   const giveDocument = (actions = [DOCUMENT], more: object = {}) =>
     addGrant(
-      { to_user_id: users.stranger, given_by: users.member, household_id: household, ...onDocument, ...more },
+      { to_user_id: users.stranger, given_by: users.admin, household_id: household, ...onDocument, ...more },
       actions
     )
 
-  test('is open to every user of that household, for each of the four actions, and to nobody else', async () => {
-    for (const action of verbs)
-      for (const resource of [{ household }, { household, id: document }]) {
-        for (const who of ['keeper', 'owner', 'member'] as const) expect(await asks(who, action, resource)).toBe(true)
-        expect(await asks('stranger', action, resource)).toBe(false)
-      }
+  test('is seen by every user of that household, changed by those who manage, and closed to everybody else', async () => {
+    for (const action of verbs) {
+      expect(await byRole(action, { household, id: document })).toEqual(action === DOCUMENT ? EVERYBODY : MANAGING)
+      expect(await asks('stranger', action, { household, id: document })).toBe(false)
+    }
+  })
+
+  test('a grant lets a reader change that one record', async () => {
+    await giveDocument(['documents.household.edit'], { to_user_id: users.reader })
+    expect(await asks('reader', 'documents.household.edit', { household, id: document })).toBe(true)
+    expect(await asks('reader', 'documents.household.edit', { household, id: randomUUID() })).toBe(false)
+    expect(await asks('reader', 'documents.household.edit', { household })).toBe(false)
   })
 
   test('a grant opens that one record to somebody outside, for the actions it lists', async () => {
@@ -182,8 +265,8 @@ describe('a record of a household', () => {
     await db
       .updateTable('users')
       .set({ household_id: await addHousehold() })
-      .where('id', '=', users.member)
+      .where('id', '=', users.manager)
       .execute()
-    for (const action of verbs) expect(await asks('member', action, { household, id: document })).toBe(false)
+    for (const action of verbs) expect(await asks('manager', action, { household, id: document })).toBe(false)
   })
 })
```

Patch `src/modules/access/decide.ts`:

```diff
diff --git a/src/modules/access/decide.ts b/src/modules/access/decide.ts
index e2352be..0f48780 100644
--- a/src/modules/access/decide.ts
+++ b/src/modules/access/decide.ts
@@ -3,33 +3,56 @@ import { cache } from 'react'
 import 'server-only'
 import type { Resource } from './check'
 import { isLive, itsActions } from './grant-sql'
+import type { Role } from './roles'
 import type { User } from './session'
 
-const IN_OWN_HOUSEHOLD = [
-  'access.household.view',
-  'access.user.view',
-  'access.taxpayer.create',
-  'documents.household.view',
-  'documents.household.create',
-  'documents.household.edit',
-  'documents.household.delete',
-  'assistant.settings.view',
-  'assistant.settings.edit',
-]
+const everybody: readonly Role[] = ['admin', 'manager', 'reader']
+const managing: readonly Role[] = ['admin', 'manager']
 
-// React keeps the answers of the next two for one render, so a page that lists many records of one taxpayer asks the
-// database once. A server action asks again at each call.
+/** What a user may do in their own household by their role, for the actions about a household or one of its records. */
+const IN_OWN_HOUSEHOLD = new Map<string, readonly Role[]>([
+  ['access.household.view', everybody],
+  ['access.user.view', everybody],
+  ['access.user.role', ['admin']],
+  ['access.taxpayer.create', ['admin']],
+  ['documents.household.view', everybody],
+  ['documents.household.create', managing],
+  ['documents.household.edit', managing],
+  ['documents.household.delete', managing],
+  ['assistant.settings.view', everybody],
+  ['assistant.settings.edit', everybody],
+])
 
-/** Whether the user is the taxpayer's keeper. */
-export const keeps = cache(async (user: string, taxpayer: string) => {
-  const kept = await db
+/** Whether the role alone gives the action, asked about a household or one of its records, in the user's own household. */
+export const roleGives = (role: Role, action: string) => IN_OWN_HOUSEHOLD.get(action)?.includes(role) ?? false
+
+/** The same for what is kept under a taxpayer of the user's own household. */
+function roleGivesUnderTaxpayer(role: Role, action: string) {
+  if (action.startsWith('documents.personal.')) return role === 'admin' && action === 'documents.personal.view'
+  if (action.endsWith('.view')) return true
+  if (action === 'access.taxpayer.edit') return role === 'admin'
+  return managing.includes(role)
+}
+
+// React keeps the answers of `placeOf` and `liveGrants` for one render, so a page that lists many records of one
+// taxpayer asks the database once. A server action asks again at each call.
+
+const placeOf = cache((taxpayer: string) =>
+  db
     .selectFrom('taxpayers')
-    .select('id')
+    .select(['keeper_user_id as keeper', 'household_id as household'])
     .where('id', '=', taxpayer)
-    .where('keeper_user_id', '=', user)
     .executeTakeFirst()
-  return kept !== undefined
-})
+)
+
+/** Whether the user is the taxpayer's keeper. */
+export const keeps = async (user: string, taxpayer: string) => (await placeOf(taxpayer))?.keeper === user
+
+const isOfHousehold = async (household: string, taxpayer: string) => (await placeOf(taxpayer))?.household === household
+
+/** Whether the user is an admin of the taxpayer's household. */
+export const isAdminOf = async ({ role, householdId }: User, taxpayer: string) =>
+  role === 'admin' && isOfHousehold(householdId, taxpayer)
 
 const liveGrants = cache((user: string) =>
   db
@@ -40,11 +63,11 @@ const liveGrants = cache((user: string) =>
     .execute()
 )
 
-/** The rule: a user acts on what is their own or their household's, and on what a live grant gives them. */
+/** The rule: a user acts on what is their own, on what their role gives them in their household, and on what a live grant gives. */
 export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
   if ('household' in resource) {
     const { household, id } = resource
-    if (household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)) return true
+    if (household === user.householdId && roleGives(user.role, action)) return true
     // A grant opens one record of a household, never the household.
     if (id === undefined) return false
     return (await liveGrants(user.id)).some(
@@ -56,7 +79,10 @@ export async function decide(user: User, action: string, resource: Resource): Pr
   if (owner === user.id) return true
   // Without an owner nobody keeps it private.
   const isPrivate = resource.private && owner !== undefined
-  if (!isPrivate && (await keeps(user.id, taxpayer))) return true
+  if (!isPrivate) {
+    if (await keeps(user.id, taxpayer)) return true
+    if (roleGivesUnderTaxpayer(user.role, action) && (await isOfHousehold(user.householdId, taxpayer))) return true
+  }
 
   return (await liveGrants(user.id)).some((grant) => {
     if (grant.taxpayer_id !== taxpayer || !grant.actions.includes(action)) return false
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index aec1e11..a866381 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -30,7 +30,7 @@ beforeEach(async () => {
   newBrowser()
   household = await addHousehold(await addHousehold())
   budi = await addUser(household, { display_name: 'Budi Contoh' })
-  siti = await addUser(household, { display_name: 'Siti Contoh' })
+  siti = await addUser(household, { display_name: 'Siti Contoh', role: 'reader' })
   await signInAs(budi)
 })
 
@@ -61,9 +61,11 @@ const taxpayers = () =>
 const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
 const denied = { ok: false, error: 'denied' }
 
-test('without a grant, shows the household, its users and only the taxpayers the user keeps', async () => {
+test('shows the household, its users and its taxpayers, and nothing of another household', async () => {
   await addTaxpayerOf(budi, household, 'Toko Contoh')
-  await addTaxpayerOf(siti, household, 'Rahasia Contoh')
+  await addTaxpayerOf(siti, household, 'Warung Contoh')
+  const elsewhere = await addHousehold()
+  await addTaxpayerOf(await addUser(elsewhere), elsewhere, 'Rahasia Contoh')
   await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
   await addUser(await addHousehold(), { display_name: 'Orang Lain' })
 
@@ -74,6 +76,7 @@ test('without a grant, shows the household, its users and only the taxpayers the
     'Budi Contoh',
     'Siti Contoh',
     'Toko Contoh',
+    'Warung Contoh',
     'This is me',
   ]) {
     expect(html).toContain(text)
@@ -133,9 +136,10 @@ test('links to the access page of each taxpayer the user keeps', async () => {
 })
 
 test('a user of the household who may only view a taxpayer sees it without the form to rename it', async () => {
-  const other = await addTaxpayerOf(siti, household, 'Warung Contoh')
+  const other = await addTaxpayerOf(budi, household, 'Warung Contoh')
+  await signInAs(siti)
   expect(await page()).not.toContain('Given to you')
-  await addGrant({ to_user_id: budi, given_by: siti, taxpayer_id: other }, ['access.taxpayer.view'])
+  await addGrant({ to_user_id: siti, given_by: budi, taxpayer_id: other }, ['access.taxpayer.view'])
   const html = await page()
   // In the list of the household, and under "Given to you".
   expect(html.match(/>Warung Contoh</g)).toHaveLength(2)
@@ -201,15 +205,22 @@ test('a second record of oneself and an unknown kind are denied, and nothing is
   expect(await events()).toHaveLength(1)
 })
 
-test('without a grant, renames a taxpayer the user keeps and no other', async () => {
-  const own = await addTaxpayerOf(budi, household, 'Lama')
-  const other = await addTaxpayerOf(siti, household, 'Rahasia Contoh')
+test('without a grant, a member renames a taxpayer they keep and no other, and an admin each of the household', async () => {
+  const own = await addTaxpayerOf(siti, household, 'Lama')
+  const other = await addTaxpayerOf(budi, household, 'Rahasia Contoh')
+  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
+  await signInAs(siti)
   // The event holds the id as it is stored, also when the form spells it in capital letters.
   expect(await rename(own.toUpperCase(), ' Baru ')).toEqual({ ok: true })
   for (const id of [other, randomUUID(), 'x', '']) expect(await rename(id, 'Baru')).toEqual(denied)
 
   expect((await taxpayers()).map(({ name }) => name)).toEqual(['Baru', 'Rahasia Contoh'])
-  expect(await events()).toEqual([{ kind: 'taxpayer_renamed', actor_user_id: budi, detail: { taxpayer: own } }])
+  expect(await events()).toEqual([{ kind: 'taxpayer_renamed', actor_user_id: siti, detail: { taxpayer: own } }])
+
+  await signInAs(budi)
+  expect(await rename(own, 'Lagi')).toEqual({ ok: true })
+  const elsewhere = await addHousehold()
+  expect(await rename(await addTaxpayerOf(await addUser(elsewhere), elsewhere), 'Baru')).toEqual(denied)
 })
 
 test.each(['   ', 'x'.repeat(101)])('the name %j is refused', async (name) => {
```

Patch `src/modules/access/succession.test.ts`:

```diff
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
index 15614ae..2715b85 100644
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -184,14 +184,16 @@ test('an heir who is switched off at that moment is passed over', async () => {
   expect(await keeperOf(shop)).toBe(jauh)
 })
 
-test('within the household a taxpayer is handed over at once, and the old keeper no longer sees it', async () => {
+test('within the household a taxpayer is handed over at once, and the old keeper keeps what their role gives', async () => {
+  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', budi).execute()
   const shop = await addTaxpayerOf(budi, household)
   await db.updateTable('taxpayers').set({ is_self: true }).execute()
   await addGrant({ to_user_id: jauh, given_by: budi, taxpayer_id: shop }, ['access.taxpayer.view'])
   // The id is stored in lower case, also when the form spells it in capitals.
   expect(await handOver(shop.toUpperCase(), ' Siti ', false)).toEqual(atOnce)
   expect(await taxpayer(shop)).toEqual({ keeper: siti, household, is_self: false })
-  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(false)
+  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(true)
+  expect(await can('books.entry.create', { taxpayer: shop })).toBe(false)
   expect(await requests()).toEqual([])
   expect(await events('taxpayer_handed_over')).toEqual([
     { actor: budi, subject: siti, detail: { taxpayer: shop, from: budi } },
```

Patch `src/modules/books/accounts.ts`:

```diff
diff --git a/src/modules/books/accounts.ts b/src/modules/books/accounts.ts
index 47fd987..25cf82d 100644
--- a/src/modules/books/accounts.ts
+++ b/src/modules/books/accounts.ts
@@ -120,7 +120,7 @@ export async function addAccount(
         is_cash,
         flow: is_cash ? 'operating' : fields.flow,
         owner_user_id: is_cash ? owner : null,
-        // The keeper's grants would open it otherwise, and only its owner may do that.
+        // The household and the keeper's grants would open it otherwise, and only its owner may do that.
         private: is_cash && owner !== keeperId,
       })
       .execute()
```

Patch `src/modules/books/ledger.test.ts`:

```diff
diff --git a/src/modules/books/ledger.test.ts b/src/modules/books/ledger.test.ts
index 1cf5a06..d26e7c8 100644
--- a/src/modules/books/ledger.test.ts
+++ b/src/modules/books/ledger.test.ts
@@ -23,7 +23,7 @@ beforeEach(async () => {
   newBrowser()
   household = await addHousehold()
   keeper = await addUser(household)
-  member = await addUser(household)
+  member = await addUser(await addHousehold())
   taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
   await signInAs(keeper)
 })
@@ -151,6 +151,16 @@ test('lists the taxpayers whose books the user may open, wherever they are', asy
   expect(await names()).toEqual(['Bengkel Contoh', 'Rahasia Contoh'])
 })
 
+test('every user of a household reaches its taxpayers and their assets, whatever their role', async () => {
+  await addTaxpayerOf(member, await addHousehold(), 'Rahasia Contoh')
+  await signInAs(await addUser(household, { role: 'reader' }))
+  for (const reached of [await booksToEnter(), await ownersToView()])
+    expect(reached.map(({ id }) => id)).toEqual([taxpayer])
+  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
+  await signInAs(await addUser(household, { role: 'manager' }))
+  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
+})
+
 test('a grant for one document opens neither the books nor the assets', async () => {
   const elsewhere = await addHousehold()
   const stranger = await addUser(elsewhere)
```

Patch `src/modules/books/reports.test.ts`:

```diff
diff --git a/src/modules/books/reports.test.ts b/src/modules/books/reports.test.ts
index fc2f096..5b6697d 100644
--- a/src/modules/books/reports.test.ts
+++ b/src/modules/books/reports.test.ts
@@ -11,13 +11,14 @@ vi.mock('next/navigation', () => import('@/modules/access/test-support'))
 vi.mock('next-intl/server', () => import('./test-support'))
 
 let household: string
+let elsewhere: string
 let keeper: string
 let owner: string
 let other: string
 let taxpayer: string
 
 beforeEach(async () => {
-  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
+  ;({ household, elsewhere, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
 })
 
 const year = { from: '2026-01-01', to: '2026-12-31' }
@@ -171,7 +172,7 @@ test('the combined view adds up one currency, and gives another its own table',
     await addTaxpayerOf(keeper, household, 'Bengkel Contoh'),
   ]
   // Open to nobody else, and not open at all.
-  const hidden = await addTaxpayerOf(other, household, 'Rahasia Contoh')
+  const hidden = await addTaxpayerOf(other, elsewhere, 'Rahasia Contoh')
   await addTaxpayerOf(keeper, household, 'Belum Contoh')
   await openBooks(warung, 'IDR')
   await openBooks(bengkel, 'AUD')
```

Patch `src/modules/books/test-support.ts`:

```diff
diff --git a/src/modules/books/test-support.ts b/src/modules/books/test-support.ts
index dc208c2..c108209 100644
--- a/src/modules/books/test-support.ts
+++ b/src/modules/books/test-support.ts
@@ -8,18 +8,22 @@ import { openBooks } from './ledger'
 // For `vi.mock('next-intl/server', …)`.
 export { getLocale, getTranslations } from '@/i18n/test-support'
 
-/** A household with a keeper, who is signed in, two more users, and a taxpayer with open books in rupiah. */
+/**
+ * A household with a keeper, who is signed in, and a taxpayer with open books in rupiah; and two users of another
+ * household, who have only what is given to them.
+ */
 export async function openBooksOfKeeper() {
   await resetDatabase()
   newBrowser()
   const household = await addHousehold()
   const keeper = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
-  const owner = await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
-  const other = await addUser(household, { username: 'wati', display_name: 'Wati Contoh' })
+  const elsewhere = await addHousehold()
+  const owner = await addUser(elsewhere, { username: 'siti', display_name: 'Siti Contoh' })
+  const other = await addUser(elsewhere, { username: 'wati', display_name: 'Wati Contoh' })
   const taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
   await signInAs(keeper)
   await openBooks(taxpayer, 'IDR')
-  return { household, keeper, owner, other, taxpayer }
+  return { household, elsewhere, keeper, owner, other, taxpayer }
 }
 
 /** The id of an account by its code. */
```

Patch `src/modules/books/visible.test.ts`:

```diff
diff --git a/src/modules/books/visible.test.ts b/src/modules/books/visible.test.ts
index 683f402..688d7f3 100644
--- a/src/modules/books/visible.test.ts
+++ b/src/modules/books/visible.test.ts
@@ -24,13 +24,14 @@ const EVERYTHING = [
   'books.report.view',
 ]
 
+let household: string
 let keeper: string
 let owner: string
 let other: string
 let taxpayer: string
 
 beforeEach(async () => {
-  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
+  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
   await addPrivateCash(taxpayer, owner)
   for (const user of [owner, other])
     await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id: taxpayer }, EVERYTHING)
@@ -247,6 +248,8 @@ test('a private account passes to the successor of its owner, who finds the book
   await signInAs(other)
   expect(await viewable()).toContain(account)
 
+  // Somebody of the same household may propose to switch the owner off.
+  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
   const heir = await addAbleUser(await addHousehold())
   await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
   await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
```

Patch `src/modules/documents/documents.test.ts`:

```diff
diff --git a/src/modules/documents/documents.test.ts b/src/modules/documents/documents.test.ts
index c81576b..999bb89 100644
--- a/src/modules/documents/documents.test.ts
+++ b/src/modules/documents/documents.test.ts
@@ -14,6 +14,7 @@ import {
   addDocument,
   changeDocument,
   documentOf,
+  documentParts,
   documentsOf,
   mayAdd,
   reminderOf,
@@ -35,7 +36,7 @@ const done = { ok: true }
 
 let household: string
 let elsewhere: string
-let users: Record<'keeper' | 'member' | 'stranger', string>
+let users: Awaited<ReturnType<typeof twoHouseholds>>['users']
 let taxpayer: string
 let folder: string
 
@@ -69,13 +70,13 @@ async function rights(id: string) {
 }
 
 describe('who sees and does what', () => {
-  test('a personal document is its keeper’s alone', async () => {
+  test('a personal document is changed by its keeper alone, and closed to the other members', async () => {
     const id = await putDocument(ofPerson(), users.keeper)
     await as('keeper')
     expect(await rights(id)).toEqual([true, true])
     expect(await documentsOf(ofPerson())).toHaveLength(1)
     expect(await mayAdd(ofPerson())).toBe(true)
-    for (const who of ['member', 'stranger'] as const) {
+    for (const who of ['member', 'reader', 'stranger'] as const) {
       await as(who)
       expect(await rights(id)).toBeNull()
       expect(await documentsOf(ofPerson())).toEqual([])
@@ -88,7 +89,34 @@ describe('who sees and does what', () => {
     expect(await events()).toEqual([])
   })
 
-  test('a document of a household belongs to every user of it, and to nobody outside', async () => {
+  test('an admin sees the personal documents of the household and changes none', async () => {
+    const id = await putDocument(ofPerson(), users.keeper)
+    await as('admin')
+    expect(await rights(id)).toEqual([false, false])
+    expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
+    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
+    expect(await removeDocument(id)).toEqual(denied)
+    expect(await documentParts()).toMatchObject({
+      ofHousehold: { documents: [], mayAdd: true },
+      ofTaxpayers: [{ side: ofPerson(), documents: [{ id }], mayAdd: false }],
+    })
+  })
+
+  test('a user who only reads sees the documents of the household, and none of another member', async () => {
+    await putDocument(ofPerson(), users.keeper)
+    const id = await putDocument(ofHousehold(), users.keeper)
+    await as('reader')
+    expect(await rights(id)).toEqual([false, false])
+    expect(await addDocument(ofHousehold(), fieldsOf())).toEqual(denied)
+    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
+    expect(await removeDocument(id)).toEqual(denied)
+    expect(await documentParts()).toMatchObject({
+      ofHousehold: { documents: [{ id }], mayAdd: false },
+      ofTaxpayers: [],
+    })
+  })
+
+  test('a document of a household is changed by its admins and those who manage, and by nobody outside', async () => {
     const id = await putDocument(ofHousehold(), users.keeper)
     for (const who of ['keeper', 'member'] as const) {
       await as(who)
@@ -157,6 +185,8 @@ describe('who sees and does what', () => {
   test('the new keeper of a taxpayer sees its documents, and the one before no longer', async () => {
     const id = await putDocument(ofPerson(), users.keeper)
     await db.updateTable('taxpayers').set({ keeper_user_id: users.stranger, is_self: false }).execute()
+    // An admin of the household would still see them.
+    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', users.keeper).execute()
     await as('stranger')
     expect(await rights(id)).toEqual([true, true])
     await as('keeper')
```

Patch `src/modules/documents/test-support.ts`:

```diff
diff --git a/src/modules/documents/test-support.ts b/src/modules/documents/test-support.ts
index 35cab37..1540e9a 100644
--- a/src/modules/documents/test-support.ts
+++ b/src/modules/documents/test-support.ts
@@ -7,7 +7,10 @@ import { today } from '@/modules/books/today'
 import type { Insertable } from 'kysely'
 import type { Fields, Side } from './documents'
 
-/** Two households: `keeper` and `member` in one, with the keeper's own taxpayer, and `stranger` in the other. */
+/**
+ * Two households: in one `keeper`, who is an admin, with their own taxpayer, `admin`, `member`, who manages, and `reader`;
+ * in the other `stranger`.
+ */
 export async function twoHouseholds() {
   await resetDatabase()
   newBrowser()
@@ -16,7 +19,9 @@ export async function twoHouseholds() {
   await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
   const users = {
     keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh' }),
-    member: await addUser(household, { username: 'siti', display_name: 'Siti Contoh' }),
+    admin: await addUser(household, { username: 'rini', display_name: 'Rini Contoh' }),
+    member: await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' }),
+    reader: await addUser(household, { username: 'tono', display_name: 'Tono Contoh', role: 'reader' }),
     stranger: await addUser(elsewhere, { username: 'joko', display_name: 'Joko Contoh' }),
   }
   const taxpayer = await addTaxpayerOf(users.keeper, household, 'Budi Contoh')
```

Patch `tests/e2e/assets.spec.ts`:

```diff
diff --git a/tests/e2e/assets.spec.ts b/tests/e2e/assets.spec.ts
index e4b3a8a..a9c3af8 100644
--- a/tests/e2e/assets.spec.ts
+++ b/tests/e2e/assets.spec.ts
@@ -170,7 +170,7 @@ test('files: a wrong one does not stop the others, a removal asks first, and who
   browser,
 }) => {
   const keeper = await createUser()
-  const friend = await createUser({ household: keeper.household })
+  const friend = await createUser()
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(theirs, friend)
```

Patch `tests/e2e/books.spec.ts`:

```diff
diff --git a/tests/e2e/books.spec.ts b/tests/e2e/books.spec.ts
index 1836773..c07858e 100644
--- a/tests/e2e/books.spec.ts
+++ b/tests/e2e/books.spec.ts
@@ -124,7 +124,8 @@ test('a user who may only add accounts gets an empty form after each, and may ow
   browser,
 }) => {
   const keeper = await createUser()
-  const friend = await createUser({ household: keeper.household })
+  // Of another household: a member of this one would see every account.
+  const friend = await createUser()
   const other = await browser.newContext()
   const theirs = await other.newPage()
   await setUpAndSignIn(page, keeper)
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access
bash scripts/with-env.sh npx vitest run src/modules/books src/modules/tax
bash scripts/with-env.sh npx vitest run src/modules/documents src/modules/assets src/modules/files src/modules/assistant
bash scripts/with-env.sh npx vitest run "src/app/(app)"
npm run typecheck
npm run lint
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `decide.ts`: drop `!isPrivate` around the keeper and the role (decide, "a private account of another member")
- `decide.ts`: drop the comparison with the user's household for a taxpayer: `isOfHousehold` answers true (decide, "a taxpayer of another household", and "without a grant a user of another household sees nothing")
- `decide.ts`: drop `household === user.householdId` (decide, "what a role gives in the household")
- `decide.ts`: drop the line for `documents.personal.` in `roleGivesUnderTaxpayer` (decide, and documents, "a user who only reads sees")
- `decide.ts`: let that line give an admin every action of personal documents (decide; documents, "an admin sees the personal documents")
- `decide.ts`: `endsWith('view')` gives nothing: answer false for `.view` (decide; ledger, "every user of a household reaches")
- `decide.ts`: drop the line of `access.taxpayer.edit` (decide; households, "a member renames")
- `decide.ts`: `managing` holds `reader` too (decide; books pages, "whoever only reads")
- `decide.ts`: `access.taxpayer.create` for everybody (decide; check)
- `decide.ts`: take `cache` off `placeOf` (decide-cache)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: every user reads what their household holds, and the role says who changes it (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 3: Who gives access

**Files:**
- Modify: `docs/development.md`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Modify: `src/app/(app)/documents/[document]/page.tsx`
- Test: `src/app/(app)/documents/documents.test.tsx`
- Test: `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`
- Modify: `src/app/(app)/households/taxpayers/[id]/access/page.tsx`
- Modify: `src/components/ui/grant-list.tsx`
- Test: `src/modules/access/grant-form-data.test.ts`
- Modify: `src/modules/access/grant-form-data.ts`
- Test: `src/modules/access/grants.test.ts`
- Modify: `src/modules/access/grants.ts`
- Test: `src/modules/access/households.test.tsx`
- Modify: `src/modules/access/decide.ts`

**Interfaces:**
- Depends: 1, 2
- Model: most-capable
- Consumes: `isAdminOf`, `keeps` and `roleGives` from Task 2; `role` on the rows of `ownHouseholdUsers()` from Task 1; `twoHouseholds()` of `src/modules/documents/test-support.ts`, whose household has since Task 2 also the users `admin` (`rini`), `member` (`siti`, who manages) and `reader` (`tono`).
- Produces: `offeredActions(of: Giving, record?: RecordRef)`, `grantFormData(of: Giving, record?: RecordRef)`, `GrantRow.mayTakeBack: boolean`; `mayGive`, `giveAccess`, `takeBack` and `grantsOf` with the signatures they have.

`Giving` is the id of a taxpayer or `{ household }`. An admin who is not the keeper never gives, and never takes back, an action of `documents.personal.*`.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index 58059df..dc13c47 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -65,16 +65,18 @@ How to run treasury for real is in [operations.md](operations.md).
   `src/modules/access/decide.ts`. Under a taxpayer it goes by the action's name: one that ends in `.view` is for every
   user of the household, any other for those who manage and for admins, so a new part names its actions that way. An
   action about the household itself is listed there with its roles. Outside their household a user has what grants give.
+- A taxpayer's keeper and the admins of its household give access to it, an admin to a record of the household, the owner
+  to a private record, and the keeper alone to personal documents: `mayGive` and `offeredActions` say so.
 - An action with the scope `taxpayer` can be given to another user, and so can one with the scope `household` that is about
   one record of a household. Each needs its texts in the part's screen text: `actions.<word>.title`, the heading of its
   kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word: `account` for `books.account.post`. A
   test names a missing one. The `kind` of a record in the functions below is the first two words, `books.account`.
 - A record's own screen lets a user give access to that record when `mayGive` of `src/modules/access/grants.ts` is true:
-  `GrantForm`, filled from `grantFormData(record)`, and `GrantList`, filled from `grantsOf`, which shows each grant with
-  `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends. The part's own server actions load the
-  record and pass it to `giveAccess` and `takeBack`. `mayGive`, `giveAccess` and `grantsOf` also get the taxpayer stored
-  on the record, or `{ household }` for a record of a household; `takeBack` gets the grant's id instead. A part that
-  deletes a record calls `removeRecordGrants` in the same transaction.
+  `GrantForm`, filled from `grantFormData(of, record)`, and `GrantList`, filled from `grantsOf`, which shows each grant
+  with `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends. The part's own server actions load
+  the record and pass it to `giveAccess` and `takeBack`. `mayGive`, `grantFormData`, `giveAccess` and `grantsOf` also get
+  the taxpayer stored on the record, or `{ household }` for a record of a household; `takeBack` gets the grant's id
+  instead. A part that deletes a record calls `removeRecordGrants` in the same transaction.
 - A part whose records have files adds a line to `src/modules/files/owners.ts`: its record kind, and who may see and who
   may change such a record. The object comes from the part's own module, from a file that does not import
   `src/modules/files/files.ts`. The page shows `FileList` with `filesOf`, `uploadFile` and `deleteFile`, outside any other
```

Patch `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`:

```diff
diff --git a/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx b/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
index 3bf8a0c..39dad07 100644
--- a/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
@@ -36,7 +36,7 @@ async function Access({ account }: { account: Account }) {
   if (!(await mayGive(account.taxpayer_id, record))) return null
   const t = await getTranslations('access.grants')
   const grants = await grantsOf(account.taxpayer_id, record)
-  const { users, groups } = await grantFormData(record)
+  const { users, groups } = await grantFormData(account.taxpayer_id, record)
   const hidden = { taxpayer: account.taxpayer_id, account: account.id }
 
   return (
```

Patch `src/app/(app)/documents/[document]/page.tsx`:

```diff
diff --git a/src/app/(app)/documents/[document]/page.tsx b/src/app/(app)/documents/[document]/page.tsx
index a3d4423..fb59d2b 100644
--- a/src/app/(app)/documents/[document]/page.tsx
+++ b/src/app/(app)/documents/[document]/page.tsx
@@ -28,7 +28,7 @@ async function Access({ document }: { document: Document }) {
   if (!(await mayGive(of, record))) return null
   const t = await getTranslations('access.grants')
   const grants = await grantsOf(of, record)
-  const { users, groups } = await grantFormData(record)
+  const { users, groups } = await grantFormData(of, record)
   const hidden = { document: document.id }
 
   return (
```

Patch `src/app/(app)/documents/documents.test.tsx`:

```diff
diff --git a/src/app/(app)/documents/documents.test.tsx b/src/app/(app)/documents/documents.test.tsx
index c432d2d..1b82581 100644
--- a/src/app/(app)/documents/documents.test.tsx
+++ b/src/app/(app)/documents/documents.test.tsx
@@ -181,10 +181,28 @@ test('an admin sees the documents of another member, with no form', async () =>
   for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(html).not.toContain(absent)
 })
 
-test('any user of the household gives access to its document, and nobody is suggested', async () => {
+test('a member who only reads sees the documents of the household, with no form', async () => {
+  await putDocument(ofPerson(), users.keeper, { name: 'Tersembunyi' })
+  const id = await putDocument(ofHousehold(), users.keeper, { number: 'X 123' })
+  await signInAs(users.reader)
+  const all = await list()
+  expect(all).toContain(`href="/documents/${id}"`)
+  for (const absent of ['Tersembunyi', 'href="/documents/new']) expect(all).not.toContain(absent)
+  expect(await adding({ household })).toContain(DENIED)
+  const html = await page(id)
+  expect(html).toContain('X 123')
+  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(html).not.toContain(absent)
+})
+
+test('an admin gives access to a document of the household, and those who only read are suggested', async () => {
   const id = await putDocument(ofHousehold(), users.keeper)
+  await signInAs(users.member)
+  const managed = await page(id)
+  expect(managed).toContain('name="issuedOn"')
+  expect(managed).not.toContain('Give access')
   await signInAs(users.admin)
   const html = await page(id)
+  expect(html).toContain('<option value="tono">Tono Contoh</option>')
   expect(html).toContain('Passport: Rumah Contoh')
   expect(html).toContain('No access given yet.')
   expect(html).not.toContain('<option value="budi"')
```

Patch `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`:

```diff
diff --git a/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx b/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
index e3fc115..96cca1a 100644
--- a/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/access/page.test.tsx
@@ -33,7 +33,7 @@ beforeEach(async () => {
   vi.mocked(refresh).mockClear()
   household = await addHousehold()
   budi = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
-  siti = await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
+  siti = await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' })
   joko = await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' })
   taxpayer = await addTaxpayerOf(budi, household, 'Toko Contoh')
   await signInAs(budi)
@@ -78,7 +78,19 @@ test('shows the keeper who has access to everything under the taxpayer, and the
   expect(html).not.toContain('Kas Contoh')
 })
 
-test('anyone but the keeper, and an id that is no taxpayer, gets the refusal and nothing else', async () => {
+test('an admin who is not the keeper has the page, without the button at a grant that opens personal documents', async () => {
+  const rini = await addUser(household, { display_name: 'Rini Contoh' })
+  const grant = { to_user_id: joko, given_by: budi, taxpayer_id: taxpayer }
+  const id = await addGrant(grant, [VIEW])
+  await addGrant({ ...grant, to_user_id: siti }, ['documents.personal.view'])
+  await signInAs(rini)
+  const html = await page()
+  for (const text of ['Joko Contoh', 'Siti Contoh', 'View the taxpayer']) expect(html).toContain(text)
+  expect(html.match(/name="grantId" value="[^"]*"/g)).toEqual([`name="grantId" value="${id}"`])
+  expect(html).not.toContain('value="documents.personal.')
+})
+
+test('anyone but the keeper and an admin, and an id that is no taxpayer, gets the refusal and nothing else', async () => {
   await addGrant({ to_user_id: siti, given_by: budi, taxpayer_id: taxpayer }, [VIEW])
   for (const id of ['x', randomUUID()]) expect(await page(id)).toContain('You do not have access.')
   for (const user of [siti, joko]) {
```

Patch `src/app/(app)/households/taxpayers/[id]/access/page.tsx`:

```diff
diff --git a/src/app/(app)/households/taxpayers/[id]/access/page.tsx b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
index 12efc09..59823ad 100644
--- a/src/app/(app)/households/taxpayers/[id]/access/page.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
@@ -17,7 +17,7 @@ export default async function TaxpayerAccessPage({ params }: { params: Promise<{
 
   const t = await getTranslations('access')
   const grants = await grantsOf(id)
-  const { users, groups } = await grantFormData()
+  const { users, groups } = await grantFormData(id)
 
   return (
     <>
```

Patch `src/components/ui/grant-list.tsx`:

```diff
diff --git a/src/components/ui/grant-list.tsx b/src/components/ui/grant-list.tsx
index 3743699..1875659 100644
--- a/src/components/ui/grant-list.tsx
+++ b/src/components/ui/grant-list.tsx
@@ -7,7 +7,7 @@ import { TakeBackButton } from './take-back-button'
 
 type Props = { grants: GrantRow[] } & Pick<ComponentProps<typeof TakeBackButton>, 'action' | 'hidden'>
 
-/** Who has access, what each grant allows, and a button to take it back. */
+/** Who has access, what each grant allows, and a button to take it back for whoever may. */
 export function GrantList({ grants, action, hidden }: Props) {
   const t = useTranslations('access.grants')
   if (grants.length === 0) return <Text>{t('none')}</Text>
@@ -20,12 +20,14 @@ export function GrantList({ grants, action, hidden }: Props) {
             <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
           </Text>
           <GrantLines grant={grant} />
-          <TakeBackButton
-            grantId={grant.id}
-            action={action}
-            hidden={hidden}
-            label={`${t('takeBack')}: ${grant.holder.displayName}`}
-          />
+          {grant.mayTakeBack && (
+            <TakeBackButton
+              grantId={grant.id}
+              action={action}
+              hidden={hidden}
+              label={`${t('takeBack')}: ${grant.holder.displayName}`}
+            />
+          )}
         </li>
       ))}
     </ul>
```

Patch `src/modules/access/grant-form-data.test.ts`:

```diff
diff --git a/src/modules/access/grant-form-data.test.ts b/src/modules/access/grant-form-data.test.ts
index c2011cb..166af36 100644
--- a/src/modules/access/grant-form-data.test.ts
+++ b/src/modules/access/grant-form-data.test.ts
@@ -5,7 +5,7 @@ import { createTranslator } from 'next-intl'
 import { randomUUID } from 'node:crypto'
 import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
 import { grantFormData } from './grant-form-data'
-import { addHousehold, addUser, newBrowser, signInAs } from './test-support'
+import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -29,17 +29,21 @@ beforeAll(() =>
 )
 afterAll(() => db.deleteFrom('access_actions').where('name', 'like', 'test.%').execute())
 
+let household: string
 let budi: string
+let taxpayer: string
 
 beforeEach(async () => {
   await resetDatabase()
   newBrowser()
-  const household = await addHousehold()
+  household = await addHousehold()
   budi = await addUser(household, { username: 'budi' })
-  await addUser(household, { username: 'wati', display_name: 'Wati Contoh' })
+  await addUser(household, { username: 'wati', display_name: 'Wati Contoh', role: 'reader' })
   await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
+  await addUser(household, { username: 'rudi', display_name: 'Rudi Contoh', role: 'manager' })
   await addUser(household, { username: 'mati', switched_off_at: new Date() })
   await addUser(await addHousehold(), { username: 'joko' })
+  taxpayer = await addTaxpayerOf(budi, household)
   await signInAs(budi)
 })
 
@@ -59,8 +63,9 @@ const accountGroup = {
 }
 
 test('suggests the others of the household who are switched on, and has one group for each kind of record', async () => {
-  const { users, groups } = await grantFormData()
+  const { users, groups } = await grantFormData(taxpayer)
   expect(users).toEqual([
+    { username: 'rudi', displayName: 'Rudi Contoh' },
     { username: 'siti', displayName: 'Siti Contoh' },
     { username: 'wati', displayName: 'Wati Contoh' },
   ])
@@ -69,14 +74,21 @@ test('suggests the others of the household who are switched on, and has one grou
 })
 
 test('for one record it has the group of its kind alone', async () => {
-  const { users, groups } = await grantFormData({ kind: 'test.account', id: randomUUID(), label: 'Kas Contoh' })
+  const { users, groups } = await grantFormData(taxpayer, {
+    kind: 'test.account',
+    id: randomUUID(),
+    label: 'Kas Contoh',
+  })
   expect(groups).toEqual([accountGroup])
-  expect(users).toHaveLength(2)
+  expect(users).toHaveLength(3)
 })
 
-test('for a record of a household it suggests nobody', async () => {
-  const { users, groups } = await grantFormData({ kind: 'documents.household', id: randomUUID(), label: 'Paspor' })
-  expect(users).toEqual([])
+test('for a record of a household it suggests those who only read', async () => {
+  const { users, groups } = await grantFormData(
+    { household },
+    { kind: 'documents.household', id: randomUUID(), label: 'Paspor' }
+  )
+  expect(users).toEqual([{ username: 'wati', displayName: 'Wati Contoh' }])
   expect(groups).toEqual([
     {
       heading: 'Household documents',
@@ -91,5 +103,5 @@ test('for a record of a household it suggests nobody', async () => {
 
 test('nobody signed in is sent to the sign-in page', async () => {
   newBrowser()
-  await expect(grantFormData()).rejects.toThrow('redirect to /sign-in')
+  await expect(grantFormData(taxpayer)).rejects.toThrow('redirect to /sign-in')
 })
```

Patch `src/modules/access/grant-form-data.ts`:

```diff
diff --git a/src/modules/access/grant-form-data.ts b/src/modules/access/grant-form-data.ts
index 0f267b7..5e4cb6c 100644
--- a/src/modules/access/grant-form-data.ts
+++ b/src/modules/access/grant-form-data.ts
@@ -1,34 +1,24 @@
-import { db } from '@/db/client'
 import { getTranslations } from 'next-intl/server'
 import 'server-only'
 import { actionTextKey } from './action-text'
 import { requireUser } from './check'
-import { offeredActions, type RecordRef } from './grants'
+import { offeredActions, type Giving, type RecordRef } from './grants'
 import { ownHouseholdUsers } from './households'
 
 /**
  * What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. For a
- * record of a household it suggests nobody: its own users need no access, and those of other households are never listed.
+ * record of a household it suggests those who only read there: the others may do everything with it already, and the users
+ * of other households are never listed.
  */
-export async function grantFormData(record?: RecordRef) {
+export async function grantFormData(of: Giving, record?: RecordRef) {
   const { id: self } = await requireUser()
-  const ofHousehold =
-    record &&
-    (await db
-      .selectFrom('access_actions')
-      .select('name')
-      .where('name', 'like', `${record.kind}.%`)
-      .where('scope', '=', 'household')
-      .executeTakeFirst())
-  const users = ofHousehold
-    ? []
-    : (await ownHouseholdUsers())
-        .filter(({ id }) => id !== self)
-        .map(({ username, name }) => ({ username, displayName: name }))
+  const users = (await ownHouseholdUsers())
+    .filter(({ id, role }) => id !== self && (typeof of === 'string' || role === 'reader'))
+    .map(({ username, name }) => ({ username, displayName: name }))
 
   // `<part>.<second>.<verb>`: the part's own screen text names the kind and the action.
   const t = await getTranslations()
-  const kinds = Map.groupBy(await offeredActions(record), (name) => name.slice(0, name.lastIndexOf('.')))
+  const kinds = Map.groupBy(await offeredActions(of, record), (name) => name.slice(0, name.lastIndexOf('.')))
   const groups = [...kinds].map(([kind, names]) => ({
     heading: t(actionTextKey(`${kind}.title`)),
     boxes: names.map((name) => ({ name, label: t(actionTextKey(name)) })),
```

Patch `src/modules/access/grants.test.ts`:

```diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index 62adc9e..8e6437a 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -38,7 +38,7 @@ afterAll(async () => {
 })
 
 let household: string
-let users: Record<'keeper' | 'owner' | 'member' | 'stranger', string>
+let users: Record<'keeper' | 'admin' | 'owner' | 'member' | 'stranger', string>
 let taxpayer: string
 
 beforeEach(async () => {
@@ -46,9 +46,11 @@ beforeEach(async () => {
   newBrowser()
   household = await addHousehold()
   users = {
-    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh' }),
-    owner: await addUser(household, { username: 'siti', display_name: 'Siti Contoh' }),
-    member: await addUser(household, { username: 'wati', display_name: 'Wati Contoh' }),
+    // The keeper only reads by their role, so what they may give comes from keeping.
+    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh', role: 'reader' }),
+    admin: await addUser(household, { username: 'rini', display_name: 'Rini Contoh', role: 'admin' }),
+    owner: await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' }),
+    member: await addUser(household, { username: 'wati', display_name: 'Wati Contoh', role: 'manager' }),
     stranger: await addUser(await addHousehold(), { username: 'joko', display_name: 'Joko Contoh' }),
   }
   taxpayer = await addTaxpayerOf(users.keeper, household, 'Toko Contoh')
@@ -84,23 +86,26 @@ const actionsOf = async (grant: string) => {
   return rows.map(({ action }) => action).sort()
 }
 
-test('who may give: the keeper, and for a private record its owner alone', async () => {
+test('who may give: the keeper and an admin, for a private record its owner alone, for a personal document the keeper', async () => {
   const answers = async (record?: RecordRef) => {
     const may = []
-    for (const who of ['keeper', 'owner', 'member', 'stranger'] as const) {
+    for (const who of ['keeper', 'admin', 'owner', 'member', 'stranger'] as const) {
       await as(who)
       if (await mayGive(taxpayer, record)) may.push(who)
     }
     return may
   }
-  expect(await answers()).toEqual(['keeper'])
-  expect(await answers(account())).toEqual(['keeper'])
+  expect(await answers()).toEqual(['keeper', 'admin'])
+  expect(await answers(account())).toEqual(['keeper', 'admin'])
+  expect(await answers(account({ kind: 'documents.personal', owner: undefined }))).toEqual(['keeper'])
   expect(await answers(account({ private: true }))).toEqual(['owner'])
   // Without an owner nobody keeps it private.
-  expect(await answers(account({ private: true, owner: undefined }))).toEqual(['keeper'])
+  expect(await answers(account({ private: true, owner: undefined }))).toEqual(['keeper', 'admin'])
 })
 
 test('nobody may give access to what is no taxpayer', async () => {
+  await as('admin')
+  expect(await mayGive(taxpayer.toUpperCase())).toBe(true)
   await as('keeper')
   expect(await mayGive(taxpayer.toUpperCase())).toBe(true)
   for (const id of ['', 'x', `${taxpayer}x`, randomUUID()]) {
@@ -113,9 +118,13 @@ test('nobody may give access to what is no taxpayer', async () => {
 test('offers the taxpayer actions, and for a record those of its kind that need no new record, of either scope', async () => {
   await as('member')
   // Other parts declare their own beside these.
-  const offered = (await offeredActions()).filter((name) => /^(access|test)\./.test(name))
+  const offered = (await offeredActions(taxpayer)).filter((name) => /^(access|test)\./.test(name))
   expect(offered).toEqual([EDIT, VIEW, ...invented])
-  expect(await offeredActions(account())).toEqual(['test.account.close', 'test.account.post', 'test.account.view'])
+  expect(await offeredActions(taxpayer, account())).toEqual([
+    'test.account.close',
+    'test.account.post',
+    'test.account.view',
+  ])
 })
 
 test('gives access: the grant, its actions and the event', async () => {
@@ -375,6 +384,7 @@ test('lists live grants only, newest first, to whoever may give them and to thei
     actions: [EDIT, VIEW],
     endsOn: utcDay(0),
     givenAt: expect.any(Date),
+    mayTakeBack: true,
   })
   expect(ids(await grantsOf(taxpayer, record))).toEqual([onRecord])
   expect(await grantsOf(taxpayer, account())).toEqual([])
@@ -441,7 +451,7 @@ test('removing grants waits for no second connection', async () => {
 test('nobody signed in is sent to the sign-in page', async () => {
   for (const ask of [
     () => mayGive(taxpayer),
-    () => offeredActions(),
+    () => offeredActions(taxpayer),
     () => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] }),
     () => takeBack(randomUUID()),
     () => grantsOf(taxpayer),
@@ -450,23 +460,80 @@ test('nobody signed in is sent to the sign-in page', async () => {
     await expect(ask()).rejects.toThrow('redirect to /sign-in')
 })
 
+describe('an admin who is not the keeper', () => {
+  const SEE = 'documents.personal.view'
+  const personal = () => ({ kind: 'documents.personal', id: randomUUID(), label: 'Paspor' })
+  const kept = (actions: string[], more: object = {}) =>
+    addGrant({ to_user_id: users.stranger, given_by: users.keeper, taxpayer_id: taxpayer, ...more }, actions)
+
+  test('gives access to a taxpayer of the household and takes it back', async () => {
+    await as('admin')
+    expect(await giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW] })).toEqual(done)
+    const [grant] = await grantsOf(taxpayer)
+    expect(grant).toMatchObject({ giver: { username: 'rini' }, actions: [VIEW], mayTakeBack: true })
+    expect(await takeBack(grant.id)).toEqual(done)
+    // Also what the keeper gave.
+    expect(await takeBack(await kept([VIEW]))).toEqual(done)
+    expect(await grantsOf(taxpayer)).toEqual([])
+  })
+
+  test('is not offered the actions of personal documents and cannot give one', async () => {
+    const offered = async () =>
+      (await offeredActions(taxpayer)).filter((name) => name.startsWith('documents.personal.'))
+    await as('admin')
+    expect(await offered()).toEqual([])
+    const give = (more: object) => giveAccess({ toUsername: 'joko', taxpayer, actions: [VIEW, SEE], ...more })
+    expect(await give({})).toEqual(refused('denied'))
+    expect(await give({ record: personal(), actions: [SEE] })).toEqual(refused('denied'))
+    expect(await stored()).toEqual([])
+    await as('keeper')
+    expect(await offered()).toHaveLength(4)
+    expect(await give({})).toEqual(done)
+    expect(await give({ record: personal(), actions: [SEE] })).toEqual(done)
+  })
+
+  test('sees and cannot take back a grant that opens personal documents', async () => {
+    const document = personal()
+    const whole = await kept([VIEW, SEE])
+    const one = await kept([SEE], { record_kind: document.kind, record_id: document.id })
+    await as('admin')
+    expect(await grantsOf(taxpayer)).toMatchObject([{ id: whole, mayTakeBack: false }])
+    expect(await grantsOf(taxpayer, document)).toEqual([])
+    expect(await takeBack(whole)).toEqual(refused('denied'))
+    expect(await takeBack(one, document)).toEqual(refused('denied'))
+    await as('keeper')
+    expect(await grantsOf(taxpayer)).toMatchObject([{ id: whole, mayTakeBack: true }])
+    expect(await takeBack(whole)).toEqual(done)
+    expect(await takeBack(one, document)).toEqual(done)
+  })
+
+  test('has no say over a taxpayer of another household', async () => {
+    const elsewhere = await addTaxpayerOf(users.stranger, await addHousehold())
+    await as('admin')
+    expect(await mayGive(elsewhere)).toBe(false)
+    expect(await giveAccess({ toUsername: 'wati', taxpayer: elsewhere, actions: [VIEW] })).toEqual(refused('denied'))
+  })
+})
+
 describe('a record of a household', () => {
   const VIEW_DOCUMENT = 'documents.household.view'
   const document = () => ({ kind: 'documents.household', id: randomUUID(), label: 'Household register' })
   const of = () => ({ household })
 
-  test('each user of the household gives access, for one record only', async () => {
+  test('an admin of the household gives access, for one record only', async () => {
     const record = document()
-    for (const who of ['keeper', 'owner', 'member'] as const) {
+    for (const who of ['keeper', 'member', 'stranger'] as const) {
       await as(who)
-      expect(await mayGive(of(), record)).toBe(true)
-      expect(await mayGive({ household: household.toUpperCase() }, record)).toBe(true)
-      expect(await mayGive(of())).toBe(false)
-      expect(await grantsOf(of())).toEqual([])
+      expect(await mayGive(of(), record)).toBe(false)
+      expect(await giveAccess({ toUsername: 'siti', taxpayer: of(), record, actions: [VIEW_DOCUMENT] })).toEqual(
+        refused('denied')
+      )
     }
-    await as('stranger')
-    expect(await mayGive(of(), record)).toBe(false)
-    await as('member')
+    await as('admin')
+    expect(await mayGive(of(), record)).toBe(true)
+    expect(await mayGive({ household: household.toUpperCase() }, record)).toBe(true)
+    expect(await mayGive(of())).toBe(false)
+    expect(await grantsOf(of())).toEqual([])
     expect(await mayGive({ household: 'x' }, record)).toBe(false)
     expect(await giveAccess({ toUsername: 'joko', taxpayer: of(), actions: [VIEW_DOCUMENT] })).toEqual(
       refused('denied')
@@ -476,13 +543,13 @@ describe('a record of a household', () => {
 
   test('gives access and takes it back, and the events name the household', async () => {
     const record = document()
-    await as('member')
+    await as('admin')
     const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
     expect(await giveAccess(given)).toEqual(done)
     const [grant] = await grantsOf(of(), record)
     expect(grant).toMatchObject({
       holder: { username: 'joko' },
-      giver: { username: 'wati' },
+      giver: { username: 'rini' },
       taxpayer: null,
       household: { id: household, name: 'Rumah Contoh' },
       record,
@@ -491,11 +558,14 @@ describe('a record of a household', () => {
     expect(await grantsOf(of(), document())).toEqual([])
 
     await as('stranger')
-    expect(await grantsToMe()).toEqual([grant])
+    expect(await grantsToMe()).toEqual([{ ...grant, mayTakeBack: false }])
     expect(await can(VIEW_DOCUMENT, { household, id: record.id })).toBe(true)
     expect(await takeBack(grant.id, record)).toEqual(refused('denied'))
     expect(await grantsOf(of(), record)).toEqual([])
-    // Another user of the household than the one who gave it.
+    await as('member')
+    expect(await takeBack(grant.id, record)).toEqual(refused('denied'))
+    // Another admin of the household than the one who gave it.
+    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', users.owner).execute()
     await as('owner')
     expect(await takeBack(grant.id)).toEqual(refused('denied'))
     expect(await takeBack(grant.id, document())).toEqual(refused('denied'))
@@ -505,7 +575,7 @@ describe('a record of a household', () => {
     expect(await events()).toEqual([
       {
         kind: 'grant_given',
-        actor: users.member,
+        actor: users.admin,
         subject: users.stranger,
         detail: { ...detail, actions: [VIEW_DOCUMENT] },
       },
@@ -520,11 +590,11 @@ describe('a record of a household', () => {
 
   test('the same access given twice is one grant, and one of another household or kind is not the same', async () => {
     const record = document()
-    const near = { to_user_id: users.stranger, given_by: users.member, record_id: record.id }
+    const near = { to_user_id: users.stranger, given_by: users.admin, record_id: record.id }
     await addGrant({ ...near, household_id: await addHousehold(), record_kind: record.kind }, [VIEW_DOCUMENT])
     await addGrant({ ...near, household_id: household, record_kind: 'documents.personal' }, [VIEW_DOCUMENT])
 
-    await as('member')
+    await as('admin')
     const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
     expect(await giveAccess(given)).toEqual(done)
     expect(await stored()).toHaveLength(3)
@@ -533,14 +603,28 @@ describe('a record of a household', () => {
     expect(await events()).toHaveLength(1)
   })
 
-  test('refuses a user of the same household, who has every right already, and any other action', async () => {
-    await as('member')
-    const give = (toUsername: string, action: string) =>
-      giveAccess({ toUsername, taxpayer: of(), record: document(), actions: [action] })
-    expect(await give('siti', VIEW_DOCUMENT)).toEqual(refused('grants.hasAlready'))
-    expect(await give('wati', VIEW_DOCUMENT)).toEqual(refused('grants.self'))
+  test('refuses a user of the same household whose role gives all of it already, and any other action', async () => {
+    await as('admin')
+    const give = (toUsername: string, ...actions: string[]) =>
+      giveAccess({ toUsername, taxpayer: of(), record: document(), actions })
+    const EDIT_DOCUMENT = 'documents.household.edit'
+    expect(await give('siti', VIEW_DOCUMENT, EDIT_DOCUMENT)).toEqual(refused('grants.hasAlready'))
+    // The keeper only reads.
+    expect(await give('budi', VIEW_DOCUMENT)).toEqual(refused('grants.hasAlready'))
+    expect(await give('rini', VIEW_DOCUMENT)).toEqual(refused('grants.self'))
     for (const action of ['documents.household.create', 'documents.personal.view', 'access.household.view', VIEW])
       expect(await give('joko', action)).toEqual(refused('denied'))
     expect(await stored()).toEqual([])
   })
+
+  test('a user who only reads can be given the right to change one record', async () => {
+    const record = document()
+    const change = 'documents.household.edit'
+    await as('admin')
+    const actions = [VIEW_DOCUMENT, change]
+    expect(await giveAccess({ toUsername: 'budi', taxpayer: of(), record, actions })).toEqual(done)
+    await as('keeper')
+    expect(await can(change, { household, id: record.id })).toBe(true)
+    expect(await can(change, { household, id: randomUUID() })).toBe(false)
+  })
 })
```

Patch `src/modules/access/grants.ts`:

```diff
diff --git a/src/modules/access/grants.ts b/src/modules/access/grants.ts
index 19d9b4f..8ca8b8b 100644
--- a/src/modules/access/grants.ts
+++ b/src/modules/access/grants.ts
@@ -3,9 +3,10 @@ import type { DB } from '@/db/types'
 import { sql, type Transaction } from 'kysely'
 import 'server-only'
 import { requireUser, type User } from './check'
-import { keeps } from './decide'
+import { isAdminOf, keeps, roleGives } from './decide'
 import { writeEvent } from './events'
 import { isLive, itsActions } from './grant-sql'
+import type { Role } from './roles'
 import { cleanUsername } from './username'
 
 /**
@@ -35,6 +36,8 @@ export type GrantRow = {
   /** YYYY-MM-DD */
   endsOn: string | null
   givenAt: Date
+  /** Whether the signed-in user may take it back; `grantsOf` alone says so. */
+  mayTakeBack: boolean
 }
 
 /** `error` is a key of the screen text `access`. */
@@ -51,25 +54,38 @@ const sideOf = (grant: { taxpayer_id: string | null; household_id: string | null
 /** Read as text: `pg` would make a date a time in the server's zone. */
 const endsOnText = sql<string | null>`access_grants.ends_on::text`
 
+/** The kind of a person's own documents, whose access the keeper alone gives and takes back. */
+const PERSONAL = 'documents.personal'
+const isPersonal = (action: string) => action.startsWith(`${PERSONAL}.`)
+
+/** Whether the user keeps the taxpayer. False for a text that is no id. */
+const keepsIt = async (user: User, taxpayer: string) => UUID.test(taxpayer) && keeps(user.id, taxpayer.toLowerCase())
+
 /**
- * Whether the signed-in user gives and takes back access: for a record of a household each of its users, for a private
- * record its owner, and else the taxpayer's keeper.
+ * Whether the signed-in user gives and takes back access: for a record of a household its admins, for a private record its
+ * owner, for a personal document the taxpayer's keeper, and else the keeper and the admins of the taxpayer's household.
  */
 export async function mayGive(of: Giving, record?: RecordRef): Promise<boolean> {
   const user = await requireUser()
-  if (typeof of !== 'string') return record !== undefined && of.household.toLowerCase() === user.householdId
+  if (typeof of !== 'string')
+    return record !== undefined && user.role === 'admin' && of.household.toLowerCase() === user.householdId
   if (record?.private && record.owner) return record.owner === user.id
-  return UUID.test(of) && keeps(user.id, of.toLowerCase())
+  if (await keepsIt(user, of)) return true
+  return record?.kind !== PERSONAL && UUID.test(of) && isAdminOf(user, of.toLowerCase())
 }
 
-/** The actions that can be given: for a taxpayer, or for one record that exists. */
-export async function offeredActions(record?: RecordRef): Promise<string[]> {
-  await requireUser()
+/**
+ * The actions that the signed-in user can give: for a taxpayer, or for one record that exists. Those of personal documents
+ * are the keeper's to give.
+ */
+export async function offeredActions(of: Giving, record?: RecordRef): Promise<string[]> {
+  const user = await requireUser()
   const rows = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
   const offered = record
     ? rows.filter(({ name }) => name.startsWith(`${record.kind}.`) && !name.endsWith('.create'))
     : rows.filter(({ scope }) => scope === 'taxpayer')
-  return offered.map(({ name }) => name).sort()
+  const names = offered.map(({ name }) => name).sort()
+  return typeof of !== 'string' || (await keepsIt(user, of)) ? names : names.filter((name) => !isPersonal(name))
 }
 
 /** Whether the text is a day, YYYY-MM-DD, that has not passed in UTC. */
@@ -97,17 +113,19 @@ export async function giveAccess(input: {
     username &&
     (await db
       .selectFrom('users')
-      .select(['id', 'household_id'])
+      .select(['id', 'household_id', sql<Role>`role`.as('role')])
       .where('username', '=', username)
       .where('switched_off_at', 'is', null)
       .executeTakeFirst())
   if (!holder) return refused('grants.userNotFound')
   if (holder.id === giver.id) return refused('grants.self')
-  if (typeof of !== 'string' && holder.household_id === giver.householdId) return refused('grants.hasAlready')
 
   const actions = [...new Set(input.actions)]
   if (actions.length === 0) return refused('grants.noActions')
-  const offered = await offeredActions(record)
+  const isOfGiversHousehold = typeof of !== 'string' && holder.household_id === giver.householdId
+  if (isOfGiversHousehold && actions.every((action) => roleGives(holder.role, action)))
+    return refused('grants.hasAlready')
+  const offered = await offeredActions(of, record)
   if (!actions.every((action) => offered.includes(action))) return refused('denied')
   const ends_on = input.endsOn || null
   if (ends_on && !isDayToCome(ends_on)) return refused('grants.endInPast')
@@ -157,6 +175,13 @@ export async function giveAccess(input: {
   return { ok: true }
 }
 
+/**
+ * Whether somebody who may give access there also takes back a grant with these actions: one that opens personal documents
+ * is the keeper's alone.
+ */
+const mayTakeBack = async (user: User, of: Giving, actions: string[]) =>
+  typeof of !== 'string' || !actions.some(isPersonal) || (await keepsIt(user, of))
+
 /** Takes a grant back. For a grant on one record, the part that owns the record passes it. */
 export async function takeBack(grantId: string, record?: RecordRef): Promise<Result> {
   const user = await requireUser()
@@ -169,7 +194,8 @@ export async function takeBack(grantId: string, record?: RecordRef): Promise<Res
     .executeTakeFirst()
   if (!grant) return refused('denied')
   if (grant.record_kind !== (record?.kind ?? null) || grant.record_id !== (record?.id ?? null)) return refused('denied')
-  if (!(await mayGive(grant.taxpayer_id ?? { household: grant.household_id! }, record))) return refused('denied')
+  const of = grant.taxpayer_id ?? { household: grant.household_id! }
+  if (!(await mayGive(of, record)) || !(await mayTakeBack(user, of, grant.actions))) return refused('denied')
 
   await db.transaction().execute(async (trx) => {
     const taken = await trx
@@ -210,7 +236,9 @@ const liveGrants = () =>
     .where(isLive)
     .orderBy('access_grants.created_at', 'desc')
 
-const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>>[number]): GrantRow => ({
+type LiveGrant = Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>>[number]
+
+const toRow = (row: LiveGrant, mayTakeBack = false): GrantRow => ({
   id: row.id,
   holder: { username: row.holder_username, displayName: row.holder_name },
   giver: { username: row.giver_username, displayName: row.giver_name },
@@ -222,10 +250,12 @@ const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>
   actions: row.actions,
   endsOn: row.ends_on,
   givenAt: row.created_at,
+  mayTakeBack,
 })
 
 /** The live grants on the whole taxpayer, or on the one record; none for a user who may not give access there. */
 export async function grantsOf(of: Giving, record?: RecordRef): Promise<GrantRow[]> {
+  const user = await requireUser()
   if (!(await mayGive(of, record))) return []
   const grants =
     typeof of === 'string'
@@ -234,13 +264,14 @@ export async function grantsOf(of: Giving, record?: RecordRef): Promise<GrantRow
   const narrowed = record
     ? grants.where('record_kind', '=', record.kind).where('record_id', '=', record.id)
     : grants.where('record_id', 'is', null)
-  return (await narrowed.execute()).map(toRow)
+  const rows = await narrowed.execute()
+  return Promise.all(rows.map(async (row) => toRow(row, await mayTakeBack(user, of, row.actions))))
 }
 
 /** The signed-in user's own live grants. */
 export async function grantsToMe(): Promise<GrantRow[]> {
   const { id } = await requireUser()
-  return (await liveGrants().where('to_user_id', '=', id).execute()).map(toRow)
+  return (await liveGrants().where('to_user_id', '=', id).execute()).map((row) => toRow(row))
 }
 
 /**
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index a866381..730f85f 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -124,15 +124,15 @@ test('each rename form carries the name of its taxpayer', async () => {
     expect(html).toMatch(new RegExp(`<form[^>]* aria-label="${name}"`))
 })
 
-test('links to the access page of each taxpayer the user keeps', async () => {
+test('links to the access page of each taxpayer whose access the user gives', async () => {
   const own = await addTaxpayerOf(budi, household, 'Toko Contoh')
   const other = await addTaxpayerOf(siti, household, 'Warung Contoh')
-  await addGrant({ to_user_id: budi, given_by: siti, taxpayer_id: other }, ['access.taxpayer.view'])
-  const html = await page()
-  expect(html).toMatch(
-    new RegExp(`<a[^>]* aria-label="Access: Toko Contoh"[^>]* href="/households/taxpayers/${own}/access"`)
-  )
-  expect(html).not.toContain(`/households/taxpayers/${other}/access`)
+  const links = async () =>
+    [...(await page()).matchAll(/href="\/households\/taxpayers\/([^"]*)\/access"/g)].map(([, id]) => id)
+  expect(await links()).toEqual([own, other])
+  expect(await page()).toMatch(/<a[^>]* aria-label="Access: Toko Contoh"/)
+  await signInAs(siti)
+  expect(await links()).toEqual([other])
 })
 
 test('a user of the household who may only view a taxpayer sees it without the form to rename it', async () => {
```

Then two changes by hand, from the review of Task 2:

- `docs/development.md`, in the item that starts "What a user may do in their own household goes by their role": after the sentence that ends "so a new part names its actions that way.", add: "Three things are apart: a record that is private to its owner is open to no role, a person's own documents (`documents.personal.*`) are only seen, and only by an admin, and `access.taxpayer.edit` is an admin's." Wrap the item again at 120 characters.
- `src/modules/access/decide.ts`: the comment above `decide` that starts "The rule:" is longer than 120 characters; make it a comment of several lines (`/**`, ` * …`, ` */`) with the same words. Nothing else in that file changes.

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access
bash scripts/with-env.sh npx vitest run "src/app/(app)" src/modules/documents src/modules/books/actions.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `grants.ts`: drop `record?.kind !== PERSONAL` in `mayGive` (grants, "who may give")
- `grants.ts`: drop `user.role === 'admin'` for a record of a household (grants, "an admin of the household gives access")
- `grants.ts`: `offeredActions` always answers all names (grants, "is not offered the actions of personal documents")
- `grants.ts`: drop `mayTakeBack` in `takeBack` (grants, "sees and cannot take back")
- `grants.ts`: `mayTakeBack` true in `grantsOf` (grants, the same; the access page, "an admin who is not the keeper has the page")
- `grants.ts`: `some` in place of `every` before `grants.hasAlready` (grants, "a user who only reads can be given the right")
- `grants.ts`: drop that refusal (grants, "refuses a user of the same household")
- `grants.ts`: ask `isAdminOf` before the owner of a private record (grants, "who may give")
- `grant-form-data.ts`: drop `role === 'reader'` (grant-form-data)
- `grant-list.tsx`: always draw the button (the access page)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the admins of a household give access beside the keeper (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 4: Setting a role, and the last admin

**Files:**
- Test: `src/modules/access/request-kinds.test.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Modify: `src/modules/access/requests.ts`
- Test: `src/modules/access/roles.test.ts`
- Modify: `src/modules/access/roles.ts`
- Test: `src/modules/access/succession.test.ts`
- Modify: `src/modules/access/succession.ts`

**Interfaces:**
- Depends: 1, 2
- Model: most-capable
- Consumes: the action `access.user.role` that Task 2 gives to an admin; the column and the type `Role` from Task 1.
- Produces: in `src/modules/access/roles.ts`: `setRole(user: string, role: string): Promise<void>`, which throws `AccessDenied` or `Refusal('role.lastAdmin')`; `adminAfter(trx, user: { id, household }, heir: string | null, actor: string | null)`; `lockHousehold`, `ableUsersOf`, `isOnlyAdmin`; the event kind `role_set`.

The key `role.lastAdmin` gets its text in Task 6. The lock order is part of the task: rows of `users` first, then the row of the household, then the count.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `src/modules/access/request-kinds.test.ts`:

```diff
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 35c7b07..d6ea271 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -102,7 +102,7 @@ const finish = (username: string, setupCode: string) => {
 test('alone, a user adds another at once, and with a second one it waits', async () => {
   expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
   const siti = await named('siti')
-  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi })
+  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
   expect(await events()).toEqual([['user_added', budi, siti.id, { household }]])
 
   // Siti has not set up, so she cannot be asked yet.
@@ -257,7 +257,7 @@ test('starting a household moves the user and their own record, and nothing else
     .where('name', '=', 'Rumah Baru')
     .executeTakeFirstOrThrow()
   expect(started).toMatchObject({ country: 'AU', parent_id: household })
-  expect((await user(budi))!.household_id).toBe(started.id)
+  expect(await user(budi)).toMatchObject({ household_id: started.id, role: 'admin' })
   const taxpayers = await db.selectFrom('taxpayers').select(['id', 'household_id']).execute()
   expect(new Map(taxpayers.map(({ id, household_id }) => [id, household_id]))).toEqual(
     new Map([
@@ -331,7 +331,7 @@ test('joining asks the people related to the other household, who then let the u
   expect(await asked()).toEqual([tuti, parent].sort())
 
   await everybodyApproves()
-  expect((await user(budi))!.household_id).toBe(there)
+  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
   const { household_id } = await db
     .selectFrom('taxpayers')
     .select('household_id')
@@ -340,6 +340,35 @@ test('joining asks the people related to the other household, who then let the u
   expect(household_id).toBe(there)
 })
 
+test('the only admin moves away only when nobody who can sign in is left behind', async () => {
+  const there = await addHousehold()
+  const tuti = await addAbleUser(there, { username: 'tuti' })
+  const siti = await addAbleUser(household, { role: 'manager' })
+  const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
+  const lastAdmin = key('role.lastAdmin')
+  await expect(proposeJoin('tuti')).rejects.toMatchObject(lastAdmin)
+  await expect(startHousehold('Rumah Baru', 'ID')).rejects.toMatchObject(lastAdmin)
+  expect(await requests()).toEqual([])
+
+  // A second admin was there when it was proposed, and is none when it is carried out.
+  await setRoleOf(siti, 'admin')
+  expect(await proposeJoin('tuti')).toEqual(waits)
+  await setRoleOf(siti, 'manager')
+  await everybodyApproves()
+  expect((await requests())[0].outcome).toBe('lapsed')
+  expect(await user(budi)).toMatchObject({ household_id: household, role: 'admin' })
+
+  // A member who is no admin goes, and so does the admin who is then alone.
+  await signInAs(siti)
+  await startHousehold('Rumah Siti', 'ID')
+  expect((await user(siti))!.role).toBe('admin')
+  await signInAs(budi)
+  expect(await proposeJoin('tuti')).toEqual(waits)
+  await signInAs(tuti)
+  await answer((await requests())[1].id, 'approve')
+  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
+})
+
 test('joining a household that is gone lapses', async () => {
   const there = await addHousehold()
   const tuti = await addAbleUser(there, { username: 'tuti' })
```

Patch `src/modules/access/request-kinds.ts`:

```diff
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index 223c6ff..a6b5fc0 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -19,6 +19,7 @@ import {
   type Trx,
 } from './requests'
 import { allowReset } from './reset'
+import { ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { carryOutHandOver, switchOff } from './succession'
 import { cleanName, cleanUsername } from './username'
@@ -136,10 +137,16 @@ async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx
   await writePeopleEvent(trx, { kind: 'user_switched_on', actor, subject, detail: { household } })
 }
 
+/** Whether the household would be left with able users and no able admin. */
+async function leavesNoAdmin(trx: Trx, user: string, household: string) {
+  const able = await ableUsersOf(trx, household)
+  return able.length > 1 && isOnlyAdmin(able, user)
+}
+
 /** The own record goes with the user, and everything under it, because that names the taxpayer only. */
-async function move(trx: Trx, user: string, household: string, actor: string | null) {
+async function move(trx: Trx, user: string, household: string, role: Role, actor: string | null) {
   const { id: from } = await householdOf(trx, user)
-  await trx.updateTable('users').set({ household_id: household }).where('id', '=', user).execute()
+  await trx.updateTable('users').set({ household_id: household, role }).where('id', '=', user).execute()
   await trx
     .updateTable('taxpayers')
     .set({ household_id: household })
@@ -161,15 +168,9 @@ export async function startHousehold(typed: string, country: string) {
     await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
     const { id: parent_id } = await householdOf(trx, user)
     // Of two who leave at once, the second waits here and finds themself alone.
-    await trx.selectFrom('households').select('id').where('id', '=', parent_id).forNoKeyUpdate().execute()
-    const other = await trx
-      .selectFrom('users')
-      .select('id')
-      .where('household_id', '=', parent_id)
-      .where('id', '<>', user)
-      .where(isAble)
-      .executeTakeFirst()
-    if (!other) throw new Refusal('move.alone')
+    await lockHousehold(trx, parent_id)
+    if (!(await ableUsersOf(trx, parent_id)).some(({ id }) => id !== user)) throw new Refusal('move.alone')
+    if (await leavesNoAdmin(trx, user, parent_id)) throw new Refusal('role.lastAdmin')
 
     const { id: household } = await trx
       .insertInto('households')
@@ -178,7 +179,7 @@ export async function startHousehold(typed: string, country: string) {
       .executeTakeFirstOrThrow()
     const detail = { household, from: parent_id }
     await writePeopleEvent(trx, { kind: 'household_started', actor: user, subject: user, detail })
-    await move(trx, user, household, user)
+    await move(trx, user, household, 'admin', user)
   })
 }
 
@@ -190,6 +191,7 @@ export async function proposeJoin(typed: string): Promise<Proposed> {
     if (!there.able) throw new Refusal('users.notFound')
     const { id: own } = await householdOf(trx, proposer)
     if (there.household_id === own) throw new Refusal('move.sameHousehold')
+    if (await leavesNoAdmin(trx, proposer, own)) throw new Refusal('role.lastAdmin')
     const detail = { username: there.username, household: there.household }
     const asked = await householdApproversOf(trx, there.household_id)
     const about = { household: there.household_id, detail, once: proposer }
@@ -205,7 +207,12 @@ async function joinHousehold({ proposer_user_id, household_id }: Request, trx: T
     .forKeyShare()
     .executeTakeFirst()
   if (!there) throw new CannotCarryOut('the household is gone')
-  await move(trx, proposer_user_id!, there.id, actor)
+  const user = proposer_user_id!
+  await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
+  const { id: from } = await householdOf(trx, user)
+  await lockHousehold(trx, from)
+  if (await leavesNoAdmin(trx, user, from)) throw new CannotCarryOut('the household would have no admin')
+  await move(trx, user, there.id, 'reader', actor)
 }
 
 /** Proposes to delete a household to which nothing refers. For a person related to it. */
```

Patch `src/modules/access/requests.ts`:

```diff
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index adb1b45..e64d260 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -9,8 +9,8 @@ import { steps } from './request-kinds'
 import { ANSWER_TIME, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
 import { isAlive } from './reset'
 
-// This module and `check.ts`, `request-kinds.ts`, `succession.ts` and `reset.ts` import each other. None uses another
-// while it loads.
+// This module and `check.ts`, `request-kinds.ts`, `succession.ts`, `roles.ts` and `reset.ts` import each other. None uses
+// another while it loads.
 
 export type Trx = Transaction<DB>
 export type Request = Selectable<AccessRequests>
@@ -60,6 +60,7 @@ type PeopleEvent = {
     | 'taxpayer_handed_over'
     | 'taken_over'
     | 'setup_code_made'
+    | 'role_set'
   /** Null when time caused it. */
   actor: string | null
   subject?: string | null
```

Patch `src/modules/access/roles.test.ts`:

```diff
diff --git a/src/modules/access/roles.test.ts b/src/modules/access/roles.test.ts
index a004a17..a21d8e1 100644
--- a/src/modules/access/roles.test.ts
+++ b/src/modules/access/roles.test.ts
@@ -1,21 +1,129 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
+import { randomUUID } from 'node:crypto'
 import { readFile } from 'node:fs/promises'
-import { beforeEach, describe, expect, test } from 'vitest'
-import { addAbleUser, addHousehold } from './test-support'
+import { beforeEach, describe, expect, test, vi } from 'vitest'
+import { AccessDenied } from './check'
+import { setRole } from './roles'
+import { addAbleUser, addHousehold, addUser, connectionsWait, newBrowser, signInAs } from './test-support'
+
+vi.mock('next/headers', () => import('./test-support'))
+vi.mock('next/navigation', () => import('./test-support'))
 
 let household: string
+let budi: string
+let siti: string
 
 beforeEach(async () => {
   await resetDatabase()
+  newBrowser()
   household = await addHousehold()
+  budi = await addAbleUser(household)
+  siti = await addAbleUser(household, { role: 'reader' })
+  await signInAs(budi)
 })
 
+const lastAdmin = { key: 'role.lastAdmin' }
 const roleOf = async (id: string) =>
   (await db.selectFrom('users').select('role').where('id', '=', id).executeTakeFirstOrThrow()).role
 const change = (id: string, values: { role?: string; switched_off_at?: Date }) =>
   db.updateTable('users').set(values).where('id', '=', id).execute()
+const events = () =>
+  db
+    .selectFrom('access_events')
+    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
+    .orderBy('id')
+    .execute()
+
+test('an admin sets each role of a member, with an event', async () => {
+  for (const role of ['manager', 'reader', 'admin']) {
+    await setRole(siti, role)
+    expect(await roleOf(siti)).toBe(role)
+  }
+  expect(await events()).toEqual(
+    ['manager', 'reader', 'admin'].map((role) => ({
+      kind: 'role_set',
+      actor: budi,
+      subject: siti,
+      detail: { household, role },
+    }))
+  )
+})
+
+test('nobody else sets a role, not even their own', async () => {
+  for (const role of ['manager', 'reader']) {
+    await change(siti, { role })
+    await signInAs(siti)
+    for (const user of [siti, budi]) await expect(setRole(user, 'admin')).rejects.toThrow(AccessDenied)
+  }
+  expect(await roleOf(siti)).toBe('reader')
+  expect(await events()).toEqual([])
+  newBrowser()
+  await expect(setRole(siti, 'admin')).rejects.toThrow('redirect to /sign-in')
+})
+
+test('another admin, a user of another household, an unknown role and an id that is none are denied', async () => {
+  const other = await addAbleUser(household)
+  const stranger = await addAbleUser(await addHousehold(), { role: 'reader' })
+  for (const [user, role] of [
+    [other, 'reader'],
+    [other, 'admin'],
+    [stranger, 'manager'],
+    [siti, 'owner'],
+    [siti, ''],
+    ['x', 'reader'],
+    [randomUUID(), 'reader'],
+  ])
+    await expect(setRole(user, role)).rejects.toThrow(AccessDenied)
+  expect(await Promise.all([other, stranger, siti].map(roleOf))).toEqual(['admin', 'reader', 'reader'])
+  expect(await events()).toEqual([])
+})
+
+test('the last admin who can sign in stays one, and may give it up once there is a second', async () => {
+  await addUser(household)
+  await addAbleUser(household, { switched_off_at: new Date() })
+  await addAbleUser(await addHousehold())
+  for (const role of ['manager', 'reader']) await expect(setRole(budi, role)).rejects.toMatchObject(lastAdmin)
+  expect(await roleOf(budi)).toBe('admin')
+  await setRole(budi, 'admin')
+
+  await setRole(siti, 'admin')
+  await setRole(budi, 'manager')
+  expect(await roleOf(budi)).toBe('manager')
+  await expect(setRole(siti, 'reader')).rejects.toThrow(AccessDenied)
+})
+
+test.each([
+  ['demoted', { role: 'manager' }],
+  ['switched off', { switched_off_at: new Date() }],
+])('an admin who is %s between the check and the lock is denied', async (_, values) => {
+  let setting
+  await db.transaction().execute(async (trx) => {
+    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+    setting = expect(setRole(siti, 'admin')).rejects.toThrow(AccessDenied)
+    await connectionsWait(1)
+    await trx.updateTable('users').set(values).where('id', '=', budi).execute()
+  })
+  await setting
+  expect(await roleOf(siti)).toBe('reader')
+})
+
+test('of two admins who give up the role at once, one stays', async () => {
+  await change(siti, { role: 'admin' })
+  // The events are held, so neither call commits before the other has counted the admins.
+  const calls = await db.transaction().execute(async (trx) => {
+    await sql`lock table access_events in share mode`.execute(trx)
+    const first = setRole(budi, 'reader')
+    await connectionsWait(1)
+    await signInAs(siti)
+    const both = Promise.allSettled([first, setRole(siti, 'reader')])
+    await connectionsWait(2)
+    return { both }
+  })
+  expect(await calls.both).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: lastAdmin }])
+  expect([await roleOf(budi), await roleOf(siti)]).toEqual(['reader', 'admin'])
+})
 
 describe('the roles of the users that exist when the update comes', () => {
   const day = (days: number) => new Date(Date.UTC(2026, 0, days))
```

Patch `src/modules/access/roles.ts`:

```diff
diff --git a/src/modules/access/roles.ts b/src/modules/access/roles.ts
index 964fc74..3ddf45b 100644
--- a/src/modules/access/roles.ts
+++ b/src/modules/access/roles.ts
@@ -1,2 +1,66 @@
-/** What a user may do in their own household: `admin` is in charge, `manager` also changes, `reader` only reads. */
-export type Role = 'admin' | 'manager' | 'reader'
+import 'server-only'
+import { AccessDenied, authorize, requireUser } from './check'
+import { allOrNothing, isAble, isId, Refusal, writePeopleEvent, type Trx } from './requests'
+
+const roles = ['admin', 'manager', 'reader'] as const
+/** What a user may do in their own household. `decide.ts` says what each may. */
+export type Role = (typeof roles)[number]
+
+/** Whoever counts a household's admins holds this lock, and takes it after the users it locks. */
+export const lockHousehold = (trx: Trx, household: string) =>
+  trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+
+export const ableUsersOf = (trx: Trx, household: string) =>
+  trx.selectFrom('users').select(['id', 'role']).where('household_id', '=', household).where(isAble).execute()
+
+type AbleUsers = Awaited<ReturnType<typeof ableUsersOf>>
+
+const isAdmin = (able: AbleUsers, user: string) => able.some(({ id, role }) => id === user && role === 'admin')
+
+/** Whether the user is the one admin among the able users of a household. */
+export const isOnlyAdmin = (able: AbleUsers, user: string) =>
+  isAdmin(able, user) && able.filter(({ role }) => role === 'admin').length === 1
+
+/**
+ * Makes the heir of a user who is about to be switched off an admin, when the user is the only able one and the heir is of
+ * the same household. Without such an heir the household has no admin. The caller holds the rows of both.
+ */
+export async function adminAfter(
+  trx: Trx,
+  user: { id: string; household: string },
+  heir: string | null,
+  actor: string | null
+) {
+  const { id: after, household } = user
+  await lockHousehold(trx, household)
+  const able = await ableUsersOf(trx, household)
+  if (!isOnlyAdmin(able, after) || !able.some(({ id }) => id === heir)) return
+  await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', heir).execute()
+  await writePeopleEvent(trx, { kind: 'role_set', actor, subject: heir, detail: { household, role: 'admin', after } })
+}
+
+/** Sets the role of a user of the signed-in admin's household. An admin sets no other admin's, only their own. */
+export async function setRole(user: string, role: string) {
+  const { id: actor, householdId: household } = await requireUser()
+  await authorize('access.user.role', { household })
+  if (!isId(user) || !(roles as readonly string[]).includes(role)) throw new AccessDenied('no user or no role')
+
+  await allOrNothing('setting a role', async (trx) => {
+    const subject = await trx
+      .selectFrom('users')
+      .select(['id', 'household_id', 'role'])
+      .where('id', '=', user)
+      .forNoKeyUpdate()
+      .executeTakeFirst()
+    await lockHousehold(trx, household)
+    const able = await ableUsersOf(trx, household)
+    if (!isAdmin(able, actor)) throw new AccessDenied('no longer an admin of the household')
+    if (subject?.household_id !== household) throw new AccessDenied('not a user of the household')
+    const isOwn = subject.id === actor
+    if (subject.role === 'admin' && !isOwn) throw new AccessDenied('the role of another admin')
+    if (role !== 'admin' && isOwn && isOnlyAdmin(able, actor)) throw new Refusal('role.lastAdmin')
+
+    await trx.updateTable('users').set({ role }).where('id', '=', subject.id).execute()
+    await writePeopleEvent(trx, { kind: 'role_set', actor, subject: subject.id, detail: { household, role } })
+  })
+}
```

Patch `src/modules/access/succession.test.ts`:

```diff
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
index 2715b85..c15471c 100644
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -2,7 +2,7 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
-import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
+import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
 import { AccessDenied, can } from './check'
 import { proposeSwitch } from './request-kinds'
 import { answer, settle } from './requests'
@@ -167,6 +167,64 @@ test('without a successor the books stay with the user who was switched off', as
   expect(await keeperOf(shop)).toBe(siti)
 })
 
+describe('when the only admin of a household is switched off', () => {
+  const role = async (id: string) => (await user(id))?.role
+  let ari: string
+  beforeEach(async () => {
+    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+    ari = await addAbleUser(household, { role: 'reader' })
+  })
+  // Ari and Budi are both there, so Ari is asked and answers.
+  async function sitiIsSwitchedOff() {
+    await proposeSwitch('siti', 'off')
+    const [{ id }] = await requests()
+    await signInAs(ari)
+    await answer(id, 'approve')
+  }
+  const after = () => ({ household, role: 'admin', after: siti })
+
+  test.each(['switched off', 'deleted'])(
+    'the heir of the household becomes one, also when the user is %s',
+    async (how) => {
+      if (how === 'switched off') await addTaxpayerOf(siti, household)
+      await setSuccessor(siti, ari)
+      await sitiIsSwitchedOff()
+      expect((await user(siti)) === undefined).toBe(how === 'deleted')
+      expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
+      expect(await events('role_set')).toEqual([{ actor: ari, subject: ari, detail: after() }])
+    }
+  )
+
+  test('the heir is the first able user along the chain', async () => {
+    const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: ari })
+    await setSuccessor(siti, gone)
+    await sitiIsSwitchedOff()
+    expect(await role(ari)).toBe('admin')
+  })
+
+  test.each(['of another household', 'none'])(
+    'an heir %s leaves the household without an admin, and nothing fails',
+    async (heir) => {
+      const shop = await addTaxpayerOf(siti, household)
+      if (heir !== 'none') await setSuccessor(siti, jauh)
+      await db.updateTable('users').set({ role: 'reader' }).where('id', '=', jauh).execute()
+      await sitiIsSwitchedOff()
+      expect((await user(siti))!.switched_off_at).not.toBeNull()
+      expect(await keeperOf(shop)).toBe(heir === 'none' ? siti : jauh)
+      expect([await role(ari), await role(budi), await role(jauh)]).toEqual(['reader', 'manager', 'reader'])
+      expect(await events('role_set')).toEqual([])
+    }
+  )
+
+  test('with a second admin, or for a user who is none, no role changes', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
+    await sitiIsSwitchedOff()
+    expect(await role(ari)).toBe('reader')
+    expect(await events('role_set')).toEqual([])
+  })
+})
+
 test('an heir who is switched off at that moment is passed over', async () => {
   const shop = await addTaxpayerOf(siti, household)
   const heir = await addAbleUser(elsewhere, { successor_user_id: jauh })
```

Patch `src/modules/access/succession.ts`:

```diff
diff --git a/src/modules/access/succession.ts b/src/modules/access/succession.ts
index b9dca4e..4be0a5e 100644
--- a/src/modules/access/succession.ts
+++ b/src/modules/access/succession.ts
@@ -17,6 +17,7 @@ import {
   type RequestDetail,
   type Trx,
 } from './requests'
+import { adminAfter } from './roles'
 
 /** Names who takes over when the signed-in user is switched off. */
 export async function nameSuccessor(typed: string) {
@@ -41,6 +42,8 @@ export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: s
   if (!user) throw new CannotCarryOut('the user is gone or switched off already')
 
   const { id: subject, household } = user
+  const heir = await heirOf(trx, subject, user.successor_user_id)
+  await adminAfter(trx, user, heir, actor)
   if (await tryDelete(trx, 'users', subject)) {
     await writePeopleEvent(trx, { kind: 'user_deleted', actor, subject, detail: { household } })
     return
@@ -53,7 +56,6 @@ export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: s
   await trx.deleteFrom('sessions').where('user_id', '=', subject).execute()
   await writePeopleEvent(trx, { kind: 'user_switched_off', actor, subject, detail: { household } })
 
-  const heir = await heirOf(trx, subject, user.successor_user_id)
   if (heir) await passOn(trx, subject, heir, actor)
 }
 
```

Then two changes by hand in `src/modules/access/roles.test.ts`, from the review of Task 1:

- In the test of the second migration, after `await seed(0, [cleared], 0)`, add a starter without a password beside an older user who has one, which no case has yet: `await seed(1, [{}, cleared], 1)`. Its break: add `and password_hash is not null` to the starter's clause in `db/migrations/20261230160001_access_roles_first.sql`, see the test fail, and put the file back.
- The helper `change` takes `values: { role: string }` only; nothing passes it `switched_off_at`.

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access/roles.test.ts src/modules/access/succession.test.ts src/modules/access/request-kinds.test.ts
bash scripts/with-env.sh npx vitest run src/modules/access/requests.test.ts src/modules/access/people-actions.test.ts src/modules/access/people-pages.test.tsx src/modules/access/reset.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `roles.ts`: drop `lockHousehold` in `setRole` (roles, "of two admins who give up the role at once")
- `roles.ts`: drop the look at the actor after the lock (roles, "between the check and the lock")
- `roles.ts`: drop the refusal for another admin (roles)
- `roles.ts`: drop the comparison of the subject's household (roles)
- `roles.ts`: count every admin and not only the able ones: leave out `.where(isAble)` (roles, "the last admin who can sign in")
- `roles.ts`: drop `able.some(({ id }) => id === heir)` in `adminAfter` (succession, "of another household")
- `succession.ts`: call `adminAfter` after `tryDelete` (succession, "deleted")
- `request-kinds.ts`: drop the check in `startHousehold`, in `proposeJoin` and in `joinHousehold`, one at a time (request-kinds, "the only admin moves away")
- `request-kinds.ts`: `'admin'` in place of `'reader'` in `joinHousehold` (request-kinds)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: an admin sets the roles, and a household keeps an admin (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 5: A member adds their own record, an admin any

**Files:**
- Modify: `src/app/(app)/households/page.tsx`
- Test: `src/modules/access/households.test.tsx`
- Modify: `src/modules/access/households.ts`
- Modify: `src/modules/access/taxpayer-forms.tsx`

**Interfaces:**
- Depends: 1, 2, 3
- Model: standard
- Consumes: `access.taxpayer.create` for admins alone from Task 2; the test file `households.test.tsx` as Task 3 leaves it.
- Produces: `mayAddAny: boolean` of `ownHousehold()`; `AddTaxpayerForm` with `onlySelf: boolean`.

The hidden fields of the form are a convenience; `addTaxpayer` decides again from the stored role.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `src/app/(app)/households/page.tsx`:

```diff
diff --git a/src/app/(app)/households/page.tsx b/src/app/(app)/households/page.tsx
index 086a9fb..30b1bab 100644
--- a/src/app/(app)/households/page.tsx
+++ b/src/app/(app)/households/page.tsx
@@ -92,10 +92,12 @@ export default async function HouseholdsPage() {
           </section>
         )}
 
-        <section className="space-y-4">
-          <Subheading>{t('taxpayers.add')}</Subheading>
-          <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} />
-        </section>
+        {(household.mayAddAny || !household.hasSelf) && (
+          <section className="space-y-4">
+            <Subheading>{t('taxpayers.add')}</Subheading>
+            <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} onlySelf={!household.mayAddAny} />
+          </section>
+        )}
       </div>
     </>
   )
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index 730f85f..6665133 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -196,6 +196,26 @@ test('adds a person and a business, kept by the user, and writes the events', as
   expect(written[0].detail).toEqual({ taxpayer: id })
 })
 
+test.each(['reader', 'manager'])('a %s adds the record that is themselves, once, and nothing else', async (role) => {
+  await db.updateTable('users').set({ role }).where('id', '=', siti).execute()
+  await signInAs(siti)
+  const form = await page()
+  expect(form).toContain('<input type="hidden" name="kind" value="person"/>')
+  expect(form).toContain('<input type="hidden" name="isSelf" value="on"/>')
+  expect(form).not.toContain('<select')
+  expect(form).not.toContain('This is me')
+
+  expect(await add({ name: 'Joko Contoh', kind: 'person' })).toEqual(denied)
+  expect(await add({ name: 'Toko Contoh', kind: 'business', isSelf: 'on' })).toEqual(denied)
+  expect(await taxpayers()).toEqual([])
+  expect(await add({ name: 'Siti Contoh', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
+  expect(await add({ name: 'Siti Lagi', kind: 'person', isSelf: 'on' })).toEqual(denied)
+  expect(await taxpayers()).toEqual([
+    { household_id: household, keeper_user_id: siti, name: 'Siti Contoh', kind: 'person', is_self: true },
+  ])
+  expect(await page()).not.toContain('Add a taxpayer')
+})
+
 test('a second record of oneself and an unknown kind are denied, and nothing is stored', async () => {
   await add({ name: 'Budi Contoh', kind: 'person', isSelf: 'on' })
   expect(await add({ name: 'Budi Lagi', kind: 'person', isSelf: 'on' })).toEqual(denied)
```

Patch `src/modules/access/households.ts`:

```diff
diff --git a/src/modules/access/households.ts b/src/modules/access/households.ts
index 752e57c..3a9d948 100644
--- a/src/modules/access/households.ts
+++ b/src/modules/access/households.ts
@@ -68,6 +68,7 @@ export async function ownHousehold() {
       }))
     ),
     hasSelf: self !== undefined,
+    mayAddAny: await can('access.taxpayer.create', household),
   }
 }
 
@@ -77,13 +78,15 @@ export async function addTaxpayer(_: TaxpayerAnswer, form: FormData): Promise<Ta
   'use server'
   return guarded(async () => {
     const { id: keeper_user_id, householdId: household_id } = await requireUser()
-    await authorize('access.taxpayer.create', { household: household_id })
+    const mayAddAny = await can('access.taxpayer.create', { household: household_id })
     const kind = form.get('kind')
+    const is_self = kind === 'person' && form.has('isSelf')
+    // Everybody may add the one record that is themselves; the database refuses a second one.
+    if (!mayAddAny && !is_self) throw new AccessDenied('only an admin adds the record of somebody else')
     if (kind !== 'person' && kind !== 'business') throw new AccessDenied('an unknown kind of taxpayer')
     const name = cleanName(String(form.get('name') ?? ''))
     if (!name) return { ok: false, error: 'nameLength' }
 
-    const is_self = kind === 'person' && form.has('isSelf')
     try {
       await db.transaction().execute(async (trx) => {
         const { id } = await trx
```

Patch `src/modules/access/taxpayer-forms.tsx`:

```diff
diff --git a/src/modules/access/taxpayer-forms.tsx b/src/modules/access/taxpayer-forms.tsx
index 7486350..5b52acb 100644
--- a/src/modules/access/taxpayer-forms.tsx
+++ b/src/modules/access/taxpayer-forms.tsx
@@ -18,7 +18,10 @@ function Refusal({ answer }: { answer: TaxpayerAnswer }) {
   return <FormError text={answer.error === 'denied' ? t('denied') : t('taxpayers.nameLength')} />
 }
 
-export function AddTaxpayerForm({ action, offerSelf }: { action: Action; offerSelf: boolean }) {
+type AddProps = { action: Action; offerSelf: boolean; onlySelf: boolean }
+
+/** `onlySelf`: the user adds the record that is themselves and no other, so the form asks for the name alone. */
+export function AddTaxpayerForm({ action, offerSelf, onlySelf }: AddProps) {
   const t = useTranslations('access.taxpayers')
   const [answer, submit, pending] = useActionState(action, null)
 
@@ -28,18 +31,27 @@ export function AddTaxpayerForm({ action, offerSelf }: { action: Action; offerSe
         <Label>{t('name')}</Label>
         <Input name="name" required />
       </Field>
-      <Field>
-        <Label>{t('kind')}</Label>
-        <Select name="kind">
-          <option value="person">{t('person')}</option>
-          <option value="business">{t('business')}</option>
-        </Select>
-      </Field>
-      {offerSelf && (
-        <CheckboxField>
-          <Checkbox name="isSelf" />
-          <Label>{t('isSelf')}</Label>
-        </CheckboxField>
+      {onlySelf ? (
+        <>
+          <input type="hidden" name="kind" value="person" />
+          <input type="hidden" name="isSelf" value="on" />
+        </>
+      ) : (
+        <>
+          <Field>
+            <Label>{t('kind')}</Label>
+            <Select name="kind">
+              <option value="person">{t('person')}</option>
+              <option value="business">{t('business')}</option>
+            </Select>
+          </Field>
+          {offerSelf && (
+            <CheckboxField>
+              <Checkbox name="isSelf" />
+              <Label>{t('isSelf')}</Label>
+            </CheckboxField>
+          )}
+        </>
       )}
       <Refusal answer={answer} />
       <PendingButton pending={pending}>{t('add')}</PendingButton>
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access/households.test.tsx
npm run typecheck
npm run lint
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `households.ts`: drop the line that refuses (households, "adds the record that is themselves")
- `households.ts`: refuse everybody who is not an admin (the same test)
- `page.tsx`: always show the form (the same test)
- `page.tsx`: `onlySelf={false}` (the same test)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a member adds the record that is themselves, an admin adds any (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 6: The roles on the people page

**Files:**
- Modify: `docs/operations.md`
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/households/people/page.tsx`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Test: `src/modules/access/people-actions.test.ts`
- Modify: `src/modules/access/people-actions.ts`
- Modify: `src/modules/access/people-data.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: 1, 2, 4
- Model: standard
- Consumes: `setRole` and `Refusal('role.lastAdmin')` from Task 4; `Role` and `ownHouseholdUsers()` with `role` from Task 1; `createUser({ household, role })` of `tests/e2e/helpers.ts` from Task 1.
- Produces: `setRoleAction`, `RoleForm`, `peoplePage().users` with `maySetRole`, and the texts `role.*` of `people.json`.

The browser test runs once with the build; it takes about two minutes.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `docs/operations.md`:

```diff
diff --git a/docs/operations.md b/docs/operations.md
index 0f37e68..445f6ae 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -183,6 +183,9 @@ new version is tried on a copy of the database, where no user can reach it, and
 works. When anything fails before that, the old version goes on with its own database, and the message says what failed.
 After a power cut, run it again.
 
+After the update that brings the roles, each household's admin is whoever started it, and that admin sets the others under
+"Orang dan perubahan". Until then everybody else in the household manages.
+
 **Going back to the version from before the last update.** The database from before is kept under the name
 `treasury_before` until the next update or restore. **Whatever was entered since the update is then no longer seen.**
 
```

Patch `messages/en/people.json`:

```diff
diff --git a/messages/en/people.json b/messages/en/people.json
index 813bee6..93d6b5e 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -1,5 +1,14 @@
 {
   "title": "People and changes",
+  "role": {
+    "title": "Roles",
+    "admin": "Admin",
+    "manager": "Member, manages",
+    "reader": "Member, reads only",
+    "save": "Save the role",
+    "of": "Role of {name}",
+    "lastAdmin": "A household needs at least one admin. Make somebody else an admin first."
+  },
   "users": {
     "add": "Add a user",
     "displayName": "Name",
@@ -83,7 +92,7 @@
     "title": "Hand the taxpayer over",
     "to": "To (user name)",
     "own": "This is that person's own record",
-    "confirm": "I understand: from then on the new keeper decides who may see these books, and I no longer see them myself. Accounts that I own stay mine.",
+    "confirm": "I understand: from then on the new keeper and the admins of the taxpayer's household decide who may see these books. I still see them myself only while the taxpayer is in my household. Accounts that I own stay mine.",
     "hint": "To somebody of your household this takes effect at once. To somebody of another household, related people have to approve it first; when there is nobody who can approve, it takes effect at once.",
     "waits": "This request waits for approval.",
     "hasOwn": "This person already has a record of their own.",
```

Patch `messages/id/people.json`:

```diff
diff --git a/messages/id/people.json b/messages/id/people.json
index 7d4890f..649b4d4 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -1,5 +1,14 @@
 {
   "title": "Orang dan perubahan",
+  "role": {
+    "title": "Peran",
+    "admin": "Admin",
+    "manager": "Anggota, mengelola",
+    "reader": "Anggota, hanya melihat",
+    "save": "Simpan peran",
+    "of": "Peran {name}",
+    "lastAdmin": "Rumah tangga harus punya setidaknya satu admin. Jadikan orang lain admin dahulu."
+  },
   "users": {
     "add": "Tambah pengguna",
     "displayName": "Nama",
@@ -83,7 +92,7 @@
     "title": "Serahkan wajib pajak",
     "to": "Kepada (nama pengguna)",
     "own": "Ini catatan orang itu sendiri",
-    "confirm": "Saya mengerti: setelah ini pengelola baru yang memutuskan siapa yang boleh melihat pembukuan ini, dan saya sendiri tidak lagi melihatnya. Rekening yang saya miliki tetap milik saya.",
+    "confirm": "Saya mengerti: setelah ini pengelola baru dan admin rumah tangganya yang memutuskan siapa yang boleh melihat pembukuan ini. Saya sendiri hanya masih melihatnya selama wajib pajak ini berada di rumah tangga saya. Rekening yang saya miliki tetap milik saya.",
     "hint": "Kepada orang di rumah tangga Anda, ini langsung berlaku. Kepada orang di rumah tangga lain, orang-orang terkait harus menyetujuinya dahulu; jika tidak ada yang dapat menyetujui, ini langsung berlaku.",
     "waits": "Permintaan ini menunggu persetujuan.",
     "hasOwn": "Orang ini sudah memiliki catatan sendiri.",
```

Patch `messages/zh/people.json`:

```diff
diff --git a/messages/zh/people.json b/messages/zh/people.json
index d05a51e..205a458 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -1,5 +1,14 @@
 {
   "title": "成员与变更",
+  "role": {
+    "title": "角色",
+    "admin": "管理员",
+    "manager": "成员（可管理）",
+    "reader": "成员（仅查看）",
+    "save": "保存角色",
+    "of": "{name} 的角色",
+    "lastAdmin": "家庭至少需要一名管理员。请先将其他人设为管理员。"
+  },
   "users": {
     "add": "添加用户",
     "displayName": "姓名",
@@ -83,7 +92,7 @@
     "title": "移交纳税人",
     "to": "移交给（用户名）",
     "own": "这是对方本人的记录",
-    "confirm": "我明白：此后由新的管理者决定谁可以查看此账簿，我本人将无法再查看。我拥有的账户仍归我所有。",
+    "confirm": "我明白：此后由新的管理者及该纳税人所在家庭的管理员决定谁可以查看此账簿。只有当该纳税人仍在我的家庭中时，我本人才能继续查看。我拥有的账户仍归我所有。",
     "hint": "移交给本家庭成员立即生效；移交给其他家庭的人须先经相关人员同意；若无人可同意，则立即生效。",
     "waits": "该请求正在等待同意。",
     "hasOwn": "此人已有本人的记录。",
```

Patch `src/app/(app)/households/people/page.tsx`:

```diff
diff --git a/src/app/(app)/households/people/page.tsx b/src/app/(app)/households/people/page.tsx
index f62dc12..d58018d 100644
--- a/src/app/(app)/households/people/page.tsx
+++ b/src/app/(app)/households/people/page.tsx
@@ -6,11 +6,11 @@ import { renameTaxpayer } from '@/modules/access/households'
 import { peoplePage } from '@/modules/access/people-data'
 import { RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
 import { getTranslations } from 'next-intl/server'
-import { AddUserForm, DeleteHouseholdForm, SuccessorForm, SwitchUserForm } from './people-forms'
+import { AddUserForm, DeleteHouseholdForm, RoleForm, SuccessorForm, SwitchUserForm } from './people-forms'
 
 export default async function PeoplePage() {
   await requireUser()
-  const { others, switchedOff, kept, successor, successorOf, emptyHouseholds } = await peoplePage()
+  const { users, others, switchedOff, kept, successor, successorOf, emptyHouseholds } = await peoplePage()
   const t = await getTranslations('people')
 
   return (
@@ -47,6 +47,20 @@ export default async function PeoplePage() {
           )}
         </section>
 
+        <section aria-label={t('role.title')}>
+          <Subheading>{t('role.title')}</Subheading>
+          <ul className="mt-4 max-w-md space-y-6">
+            {users.map(({ id, name, role, maySetRole }) => (
+              <li key={id} className="space-y-2">
+                <Text>
+                  <Strong>{name}</Strong> · {t(`role.${role}`)}
+                </Text>
+                {maySetRole && <RoleForm id={id} name={name} role={role} />}
+              </li>
+            ))}
+          </ul>
+        </section>
+
         <section className="space-y-4">
           <Subheading>{t('users.add')}</Subheading>
           <AddUserForm />
```

Patch `src/app/(app)/households/people/people-forms.tsx`:

```diff
diff --git a/src/app/(app)/households/people/people-forms.tsx b/src/app/(app)/households/people/people-forms.tsx
index 199a0f2..c721896 100644
--- a/src/app/(app)/households/people/people-forms.tsx
+++ b/src/app/(app)/households/people/people-forms.tsx
@@ -2,9 +2,13 @@
 
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
+import { Select } from '@/components/catalyst/select'
+import { FormError } from '@/components/ui/form-error'
 import { PendingButton } from '@/components/ui/pending-button'
-import { addUser, deleteHousehold, saveSuccessor, switchUser } from '@/modules/access/people-actions'
+import { useFormAction } from '@/components/ui/use-form-action'
+import { addUser, deleteHousehold, saveSuccessor, setRoleAction, switchUser } from '@/modules/access/people-actions'
 import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
+import type { Role } from '@/modules/access/roles'
 import { useTranslations } from 'next-intl'
 import { useId } from 'react'
 
@@ -84,6 +88,29 @@ export function SuccessorForm() {
   )
 }
 
+export function RoleForm({ id, name, role }: { id: string; name: string; role: Role }) {
+  const t = useTranslations('people')
+  const { form, pending, refusal } = useFormAction(setRoleAction, ({ error }) => t(error))
+  const label = t('role.of', { name })
+
+  return (
+    <form {...form} aria-label={label} className="space-y-2">
+      <input type="hidden" name="user" value={id} />
+      <div className="flex gap-2">
+        <Select name="role" aria-label={label} defaultValue={role}>
+          <option value="admin">{t('role.admin')}</option>
+          <option value="manager">{t('role.manager')}</option>
+          <option value="reader">{t('role.reader')}</option>
+        </Select>
+        <PendingButton outline pending={pending}>
+          {t('role.save')}
+        </PendingButton>
+      </div>
+      <FormError text={refusal} />
+    </form>
+  )
+}
+
 export function DeleteHouseholdForm({ id, label }: { id: string; label: string }) {
   const t = useTranslations('people.move')
   const { answer, submit, pending } = usePeopleForm(deleteHousehold)
```

Patch `src/modules/access/people-actions.test.ts`:

```diff
diff --git a/src/modules/access/people-actions.test.ts b/src/modules/access/people-actions.test.ts
index 8536500..d59aca0 100644
--- a/src/modules/access/people-actions.test.ts
+++ b/src/modules/access/people-actions.test.ts
@@ -11,6 +11,7 @@ import {
   makeCode,
   objectToRequest,
   saveSuccessor,
+  setRoleAction,
   startOwnHousehold,
   switchUser,
   withdrawRequest,
@@ -51,7 +52,7 @@ test('a form with nothing in it is refused by every action, and no page is made
   expect(await saveSuccessor(null, empty)).toEqual(refused('users.notFound'))
   for (const action of [startOwnHousehold, joinHousehold, handTaxpayerOver])
     expect(await action(null, empty)).toEqual(refused('move.confirmNeeded'))
-  for (const action of [deleteHousehold, answerRequest, objectToRequest, withdrawRequest, makeCode])
+  for (const action of [deleteHousehold, answerRequest, objectToRequest, withdrawRequest, makeCode, setRoleAction])
     expect(await action(null, empty)).toEqual(refused('denied'))
   expect(revalidatePath).not.toHaveBeenCalled()
 })
@@ -103,6 +104,16 @@ test('an answer to a request that is closed already is refused, and the pages ar
   expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/', 'layout']])
 })
 
+test('sets a role and makes the pages anew, and a refusal is an answer', async () => {
+  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', siti).execute()
+  expect(await setRoleAction(null, formOf({ user: budi, role: 'manager' }))).toEqual(refused('role.lastAdmin'))
+  expect(revalidatePath).not.toHaveBeenCalled()
+  expect(await setRoleAction(null, formOf({ user: siti, role: 'manager' }))).toEqual({ ok: true })
+  expect(revalidatePath).toHaveBeenCalledTimes(1)
+  const { role } = await db.selectFrom('users').select('role').where('id', '=', siti).executeTakeFirstOrThrow()
+  expect(role).toBe('manager')
+})
+
 test('an answer that is neither yes nor no is refused, and the request stays unanswered', async () => {
   await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))
   const request = await newest()
```

Patch `src/modules/access/people-actions.ts`:

```diff
diff --git a/src/modules/access/people-actions.ts b/src/modules/access/people-actions.ts
index 9088e15..fe2f9e3 100644
--- a/src/modules/access/people-actions.ts
+++ b/src/modules/access/people-actions.ts
@@ -11,6 +11,7 @@ import {
   startHousehold,
 } from './request-kinds'
 import { answer, object, Refusal, withdraw, type Proposed } from './requests'
+import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
 
 type MaybeDone = Proposed | Refusing
@@ -41,6 +42,13 @@ export async function saveSuccessor(_: unknown, form: FormData): Promise<Done> {
   })
 }
 
+export async function setRoleAction(_: unknown, form: FormData): Promise<Done> {
+  return acted(async () => {
+    await setRole(text(form, 'user'), text(form, 'role'))
+    return { ok: true }
+  })
+}
+
 export async function deleteHousehold(_: unknown, form: FormData): Promise<MaybeDone> {
   return acted(() => proposeDeletion(text(form, 'household')))
 }
```

Patch `src/modules/access/people-data.ts`:

```diff
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index 65688f3..561f093 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -1,7 +1,8 @@
 import { db } from '@/db/client'
 import { sql } from 'kysely'
 import 'server-only'
-import { requireUser } from './check'
+import { can, requireUser } from './check'
+import { ownHouseholdUsers } from './households'
 import { dayOf, isAble, isId, waitingFor, type RequestDetail } from './requests'
 
 /** The successor the user named, able to take over now or not. */
@@ -72,6 +73,7 @@ export async function keptTaxpayer(id: string) {
 /** What `/households/people` shows the signed-in user. */
 export async function peoplePage() {
   const { id: user, householdId } = await requireUser()
+  const maySetRoles = await can('access.user.role', { household: householdId })
 
   const others = await db
     .selectFrom('users')
@@ -119,6 +121,13 @@ export async function peoplePage() {
     .execute()
 
   return {
+    users: (await ownHouseholdUsers()).map(({ id, name, role }) => ({
+      id,
+      name,
+      role,
+      // Nobody sets the role of another admin.
+      maySetRole: maySetRoles && (role !== 'admin' || id === user),
+    })),
     others: others.map(({ username, name }) => ({ username, name })),
     switchedOff: others.filter((other) => other.switched_off_at),
     kept,
```

Patch `src/modules/access/people-pages.test.tsx`:

```diff
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index 6b70fd7..42ff29e 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -90,6 +90,31 @@ test('the people page shows the household, what the user keeps anywhere, and bot
   expect(await html(PeoplePage())).not.toContain('None named')
 })
 
+test('the people page shows the role of each user, and the choices to an admin only', async () => {
+  await db.updateTable('users').set({ role: 'reader' }).where('id', '=', siti).execute()
+  await addAbleUser(household, { display_name: 'Rini Contoh' })
+  await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
+  const roles = async () => listed(await html(PeoplePage()), 'Roles')
+  const forms = (part: string) => [...part.matchAll(/<select[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)
+
+  const own = await roles()
+  for (const text of [
+    'Budi Contoh</strong> · Admin',
+    'Rini Contoh</strong> · Admin',
+    'Siti Contoh</strong> · Member, reads only',
+  ])
+    expect(own).toContain(text)
+  for (const text of ['Tidak Aktif', 'Orang Jauh']) expect(own).not.toContain(text)
+  // Nobody sets the role of another admin.
+  expect(forms(own)).toEqual(['Role of Budi Contoh', 'Role of Siti Contoh'])
+  expect(own.split('Role of Siti Contoh').at(-1)).toMatch(/<option value="reader" selected="">/)
+
+  await signInAs(siti)
+  const theirs = await roles()
+  expect(theirs).toContain('Rini Contoh</strong> · Admin')
+  expect(theirs).not.toContain('<form')
+})
+
 test('after a move, the own record and the one left behind are both listed with their households', async () => {
   const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
   await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', self).execute()
```

Patch `tests/e2e/people.spec.ts`:

```diff
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
index 8f9cb4a..f3d9e51 100644
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -190,6 +190,69 @@ test('a keeper hands a taxpayer over, renames another, and starts a household of
   await expect(page.getByText('Negara: Australia')).toBeVisible()
 })
 
+test('an admin makes a member one who manages, who enters a journal entry, and one who only reads again', async ({
+  page,
+  browser,
+}) => {
+  const admin = await createUser()
+  const member = await createUser({ household: admin.household, role: 'reader' })
+  const others = await browser.newContext()
+  const theirs = await others.newPage()
+  await setUpAndSignIn(page, admin)
+  await setUpAndSignIn(theirs, member)
+  await page.goto('/households')
+  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
+  await add.getByLabel('Nama').fill('Toko Contoh')
+  await add.getByRole('button').click()
+  await expect(page.getByRole('form', { name: 'Toko Contoh' })).toBeVisible()
+  await page.goto('/books')
+  await page.getByRole('link', { name: 'Toko Contoh' }).click()
+  await page.getByRole('button', { name: 'Buka', exact: true }).click()
+  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
+
+  await theirs.goto('/households/people')
+  const seen = theirs.getByRole('region', { name: 'Peran' })
+  await expect(seen.getByRole('listitem').filter({ hasText: member.username })).toContainText('Anggota, hanya melihat')
+  await expect(seen.getByRole('combobox')).toHaveCount(0)
+
+  await page.goto('/households/people')
+  const row = page.getByRole('region', { name: 'Peran' }).getByRole('listitem').filter({ hasText: member.username })
+  const role = row.getByRole('combobox', { name: `Peran ${member.username}` })
+  const setRole = async (label: string) => {
+    await role.selectOption({ label })
+    await row.getByRole('button', { name: 'Simpan peran' }).click()
+    await expect(row.locator('strong').locator('..')).toContainText(label)
+    await expect(role.locator('option:checked')).toHaveText(label)
+  }
+  await setRole('Anggota, mengelola')
+
+  await theirs.goto('/books')
+  await theirs.getByRole('link', { name: 'Toko Contoh' }).click()
+  await theirs.getByRole('link', { name: 'Jurnal baru' }).click()
+  const entry = theirs.getByRole('form', { name: 'Jurnal baru' })
+  const line = (index: number) =>
+    entry
+      .getByRole('row')
+      .filter({ has: theirs.getByLabel('Akun') })
+      .nth(index)
+  await entry.getByLabel('Tanggal').fill('2026-03-01')
+  await entry.getByLabel('Keterangan').fill('Penjualan pertama')
+  await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
+  await line(0).getByLabel('Debit').fill('5')
+  await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
+  await line(1).getByLabel('Kredit').fill('5')
+  await entry.getByRole('button', { name: 'Simpan' }).click()
+  await expect(theirs).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
+  await expect(theirs.getByRole('form', { name: 'Jurnal' })).toBeVisible()
+
+  await setRole('Anggota, hanya melihat')
+  await theirs.reload()
+  await expect(theirs.getByText(/^Versi 1, /)).toBeVisible()
+  await expect(theirs.getByText('Penjualan pertama').first()).toBeVisible()
+  await expect(theirs.getByRole('form', { name: 'Jurnal' })).toHaveCount(0)
+  await others.close()
+})
+
 test('whoever is due to be switched off opens the sign-in page, with nothing of the app before it', async ({
   page,
   browser,
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access/people-actions.test.ts src/modules/access/people-pages.test.tsx src/i18n
npm run typecheck
npm run lint
npm run test:e2e -- tests/e2e/people.spec.ts
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `people-data.ts`: `maySetRole: maySetRoles` (people-pages, "the people page shows the role")
- `people-data.ts`: `maySetRole: true` (the same test)
- `page.tsx`: leave out the role's text (the same test)
- `people-actions.ts`: do not call `setRole` (people-actions, "sets a role")
- `messages/zh/people.json`: take out `role.save` (the test that the languages hold the same keys)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the people page shows the roles, and an admin sets them (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

## Sweep

What review #1 found and amendment 5 of the spec settles. The patches were run once together before this was written: types, lint, the tests of the files below and the browser tests of the people page.

### Task 7: Only the household joined lets somebody in

**Files:**
- Modify: `docs/circuit/sectors/access.md`
- Test: `src/modules/access/request-kinds.test.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Modify: `src/modules/access/request-outcome.ts`
- Modify: `src/modules/access/requests.ts`

**Interfaces:**
- Depends: 4
- Model: standard
- Consumes: `ableUsersOf` of `roles.ts` from Task 4.
- Produces: nothing another task uses.

Items 12 and 13 of review #1 (must-fix), as amendment 5 of the spec settles them. A request to join asked the users of related households too, and could be carried out with nobody of the household joined approving, which since the roles opens its books to the newcomer. Now only its own able users are asked, and the approval of somebody who has moved away from it since does not count. A refusal still ends the request. The two rulings of the circuit are the words of amendment 5.

- [ ] **Step 1: Take the tests over and see them fail**

`python3 <take.py> <brief>` in the worktree applies the patches below. Then put the files that are no tests back (`git checkout -- <file>`), run the tests of Step 2, note which fail and how, and take the patches of those files over again.

Patch `docs/circuit/sectors/access.md`:

```diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
index efeced0..1481ed7 100644
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -5,9 +5,9 @@ Users, sign-in, households, taxpayers, and who may do what.
 ## Rulings
 
 - Nobody has power over all users. Each household runs itself, and a sensitive step takes effect only when related people approve it. Nobody can lock another person out alone; when nobody else is there to approve, or nobody who was asked answers within 14 days, switching somebody off takes effect 60 days after the request unless that person objects. A keeper whom nobody at all can approve hands a taxpayer to another household alone. (ruled 2026-12-23, #1; 2026-12-24, #17; 2026-12-30, #47)
-- Each user names a successor. When the user is switched off, the successor takes over what the user kept and owned, without further approvals; when nobody was named, it stays closed. (ruled 2026-12-24, #17)
+- Each user names a successor. When the user is switched off, the successor takes over what the user kept and owned, without further approvals; when nobody was named, their private accounts stay closed, and the household reads and manages the rest as its roles say. (ruled 2026-12-24, #17; 2026-12-30, #63)
 - A keeper hands a taxpayer over alone within their own household; to somebody of another household it needs approvals, and when nobody at all can approve, the keeper does it alone. (ruled 2026-12-24, #17; 2026-12-30, #47)
-- A user moves into an existing household when people related to it approve. (ruled 2026-12-24, #17)
+- A user moves into an existing household when users of that household approve. (ruled 2026-12-24, #17; 2026-12-30, #63)
 - The people asked see the names of the household and the person in the request they have to answer, and nothing else of that household. (ruled 2026-12-24, #17)
 - The administrator has no screen for managing users. A command on the server does two things only, both in the audit log: it creates the first household and user while the system is empty, and it resets a sign-in when no user is left who could approve that reset, or when a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days. (ruled 2026-12-23, #1; 2026-12-30, #15)
 - A lost sign-in is reset by approval. With one approval the reset waits 7 days before it can be used; each approver types the code the person tells them; and the person can stop it wherever they are signed in. (ruled 2026-12-24 and 2026-12-30, #15)
```

Patch `src/modules/access/request-kinds.test.ts`:

```diff
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 6a9963a..8591eaf 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -13,7 +13,7 @@ import {
   proposeUser,
   startHousehold,
 } from './request-kinds'
-import { answer, settle, type Proposed } from './requests'
+import { answer, openRequests, settle, type Proposed } from './requests'
 import { finishSetup } from './sign-in'
 import { nameSuccessor } from './succession'
 import {
@@ -312,14 +312,14 @@ test('of two calls by one user at once, one starts a household', async () => {
   expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(2)
 })
 
-test('joining asks the people related to the other household, who then let the user move', async () => {
-  const there = await addHousehold(await addHousehold())
+test('joining asks the users of the other household and nobody related to it, and they let the user move', async () => {
+  const parent = await addHousehold()
+  const there = await addHousehold(parent)
+  for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
   const self = await addTaxpayerOf(budi, household)
   await db.updateTable('taxpayers').set({ is_self: true }).execute()
   const tuti = await addAbleUser(there, { username: 'tuti' })
-  const parent = await addAbleUser(
-    (await db.selectFrom('households').select('parent_id').where('id', '=', there).executeTakeFirstOrThrow()).parent_id!
-  )
+  const tono = await addAbleUser(there, { role: 'reader' })
   await addUser(there, { username: 'baru' })
   await addUser(household, { username: 'siti' })
 
@@ -328,7 +328,7 @@ test('joining asks the people related to the other household, who then let the u
   await db.updateTable('users').set({ password_hash: 'set' }).where('username', '=', 'siti').execute()
   await expect(proposeJoin('siti')).rejects.toMatchObject(key('move.sameHousehold'))
   expect(await proposeJoin('Tuti')).toEqual(waits)
-  expect(await asked()).toEqual([tuti, parent].sort())
+  expect(await asked()).toEqual([tuti, tono].sort())
 
   await everybodyApproves()
   expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
@@ -386,6 +386,35 @@ test('an admin stays when the other one gives up the role at the moment of the m
   expect(await user(budi)).toMatchObject({ household_id: household, role: 'admin' })
 })
 
+test('whoever moved away from the household joined no longer lets somebody in', async () => {
+  const there = await addHousehold()
+  const tuti = await addAbleUser(there, { username: 'tuti' })
+  const tono = await addAbleUser(there)
+  await proposeJoin('tuti')
+  await db
+    .updateTable('users')
+    .set({ household_id: await addHousehold() })
+    .where('id', '=', tono)
+    .execute()
+  const [{ id }] = await requests()
+  await signInAs(tono)
+  await answer(id, 'approve')
+  await signInAs(tuti)
+  expect((await openRequests())[0].approvals).toEqual({ approved: 0, needed: 1 })
+
+  // Nobody of the household has answered in time, so the approval of somebody who left it lets nobody in.
+  await passDays(14)
+  await settle()
+  expect((await requests())[0].outcome).toBe('lapsed')
+  expect((await user(budi))!.household_id).toBe(household)
+
+  await signInAs(budi)
+  await proposeJoin('tuti')
+  await signInAs(tuti)
+  await answer((await requests())[1].id, 'approve')
+  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
+})
+
 test('joining a household that is gone lapses', async () => {
   const there = await addHousehold()
   const tuti = await addAbleUser(there, { username: 'tuti' })
```

Patch `src/modules/access/request-kinds.ts`:

```diff
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index 7382f31..e498437 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -194,7 +194,8 @@ export async function proposeJoin(typed: string): Promise<Proposed> {
     // Without the lock, only to refuse early: `joinHousehold` counts again under it.
     if (await leavesNoAdmin(trx, proposer, own)) throw new Refusal('role.lastAdmin')
     const detail = { username: there.username, household: there.household }
-    const asked = await householdApproversOf(trx, there.household_id)
+    // Whoever joins reads the household's books, so nobody of a related household is asked.
+    const asked = (await ableUsersOf(trx, there.household_id)).map(({ id }) => id)
     const about = { household: there.household_id, detail, once: proposer }
     return propose({ kind: 'household_join', proposer, ...about, asked }, trx)
   })
```

Patch `src/modules/access/request-outcome.ts`:

```diff
diff --git a/src/modules/access/request-outcome.ts b/src/modules/access/request-outcome.ts
index 510c2cd..053e0ca 100644
--- a/src/modules/access/request-outcome.ts
+++ b/src/modules/access/request-outcome.ts
@@ -1,7 +1,7 @@
 /** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
 export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'
 
-/** One of the people asked. `able`: switched on, with a password, now. */
+/** One of the people asked. `able`: switched on, with a password, now, and for a join still of the household joined. */
 export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean }
 
 export type RequestState = {
```

Patch `src/modules/access/requests.ts`:

```diff
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index e64d260..2ef4f79 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -43,6 +43,10 @@ export const isId = (text: string) => UUID.test(text)
 /** For a query on `users` without an alias: switched on and with a password, as `access_approvers` tells it. */
 export const isAble = sql<boolean>`(users.switched_off_at is null and users.password_hash is not null)`
 
+/** For a query on `users` and `access_requests`: whether the answer counts. A join is for the household joined alone. */
+const counts = sql<boolean>`(${isAble} and (access_requests.kind <> 'household_join'
+  or users.household_id = access_requests.household_id))`
+
 type PeopleEvent = {
   kind:
     | 'request_made'
@@ -159,7 +163,8 @@ async function decide(trx: Trx, request: Request, actor: string | null): Promise
   const people = await trx
     .selectFrom('access_request_people')
     .innerJoin('users', 'users.id', 'user_id')
-    .select(['answer', isAble.as('able')])
+    .innerJoin('access_requests', 'access_requests.id', 'request_id')
+    .select(['answer', counts.as('able')])
     .where('request_id', '=', request.id)
     .execute()
   const proposer =
@@ -409,7 +414,8 @@ export async function openRequests(): Promise<OpenRequest[]> {
   const people = await db
     .selectFrom('access_request_people')
     .innerJoin('users', 'users.id', 'user_id')
-    .select(['request_id', 'answer', isAble.as('able')])
+    .innerJoin('access_requests', 'access_requests.id', 'request_id')
+    .select(['request_id', 'answer', counts.as('able')])
     .where(
       'request_id',
       'in',
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access/request-kinds.test.ts src/modules/access/requests.test.ts src/modules/access/request-outcome.test.ts src/modules/access/people-pages.test.tsx src/modules/access/reset.test.ts src/modules/access/succession.test.ts
npm run typecheck
npm run lint
python3 <the circuit.py the dispatch names> check   # and: cites '#63' prints 11 lines of the circuit
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `request-kinds.ts`, `proposeJoin`: ask `householdApproversOf(trx, there.household_id)` again (request-kinds, "joining asks the users of the other household and nobody related to it"); this is the check that fails today
- `requests.ts`, `decide`: `isAble` in place of `counts` (request-kinds, "whoever moved away from the household joined": `done` in place of `lapsed`); this too
- `requests.ts`, `openRequests`: `isAble` in place of `counts` (the same test)
- `requests.ts`: leave out `access_requests.kind <> 'household_join' or` (request-kinds, "switching off asks everybody related to the person" and "an empty household is deleted when the others related to it approve")

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "fix: only the users of a household let somebody join it (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 8: The texts, the choice of a role, and three tests

**Files:**
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Test: `src/modules/access/households.test.tsx`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: 5, 6
- Model: standard
- Consumes: `RoleForm` and the texts of Task 6; `households.test.tsx` as Task 5 leaves it.
- Produces: nothing another task uses.

Items 6 to 11 of review #1, as amendment 5 of the spec settles them: the choice in `RoleForm` follows the stored role; `move.confirm` says who reads the books that move along; the Indonesian `handOver.confirm` names the household of the taxpayer; an admin with a record of their own still sees the choice of kind; an admin who gave up the role sees no form; and a test title is made true. The English sentence says "with me", as the sentence before it does, where amendment 5 says "with you". No test compares the Indonesian and the Chinese sentences: compare them with the patch by eye.

- [ ] **Step 1: Take the tests over and see them fail**

`python3 <take.py> <brief>` in the worktree applies the patches below. Then put the files that are no tests back (`git checkout -- <file>`), run the tests of Step 2, note which fail and how, and take the patches of those files over again.

Patch `messages/en/people.json`:

```diff
diff --git a/messages/en/people.json b/messages/en/people.json
index 93d6b5e..114a332 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -79,7 +79,7 @@
     "joinWho": "User name of somebody there",
     "alone": "You already have a household of your own.",
     "sameHousehold": "This person is already in your household.",
-    "confirm": "I understand: my own taxpayer record and its books move with me, everything else stays in the old household.",
+    "confirm": "I understand: my own taxpayer record and its books move with me, everything else stays in the old household. Everybody in the new household will be able to read the books that move with me.",
     "confirmNeeded": "Tick the box first.",
     "empty": "Empty households",
     "emptyOne": "Started on {date}",
```

Patch `messages/id/people.json`:

```diff
diff --git a/messages/id/people.json b/messages/id/people.json
index 649b4d4..4942882 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -79,7 +79,7 @@
     "joinWho": "Nama pengguna seseorang di sana",
     "alone": "Rumah tangga ini sudah milik Anda sendiri.",
     "sameHousehold": "Orang ini sudah serumah tangga dengan Anda.",
-    "confirm": "Saya mengerti: catatan wajib pajak saya sendiri dan pembukuannya ikut pindah, yang lain tetap di rumah tangga lama.",
+    "confirm": "Saya mengerti: catatan wajib pajak saya sendiri dan pembukuannya ikut pindah, yang lain tetap di rumah tangga lama. Semua orang di rumah tangga yang baru akan dapat melihat pembukuan yang ikut pindah.",
     "confirmNeeded": "Centang kotaknya terlebih dahulu.",
     "empty": "Rumah tangga kosong",
     "emptyOne": "Dibuat pada {date}",
@@ -92,7 +92,7 @@
     "title": "Serahkan wajib pajak",
     "to": "Kepada (nama pengguna)",
     "own": "Ini catatan orang itu sendiri",
-    "confirm": "Saya mengerti: setelah ini pengelola baru dan admin rumah tangganya yang memutuskan siapa yang boleh melihat pembukuan ini. Saya sendiri hanya masih melihatnya selama wajib pajak ini berada di rumah tangga saya. Rekening yang saya miliki tetap milik saya.",
+    "confirm": "Saya mengerti: setelah ini pengelola baru dan admin rumah tangga wajib pajak ini yang memutuskan siapa yang boleh melihat pembukuan ini. Saya sendiri hanya masih melihatnya selama wajib pajak ini berada di rumah tangga saya. Rekening yang saya miliki tetap milik saya.",
     "hint": "Kepada orang di rumah tangga Anda, ini langsung berlaku. Kepada orang di rumah tangga lain, orang-orang terkait harus menyetujuinya dahulu; jika tidak ada yang dapat menyetujui, ini langsung berlaku.",
     "waits": "Permintaan ini menunggu persetujuan.",
     "hasOwn": "Orang ini sudah memiliki catatan sendiri.",
```

Patch `messages/zh/people.json`:

```diff
diff --git a/messages/zh/people.json b/messages/zh/people.json
index 205a458..0b4aafe 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -79,7 +79,7 @@
     "joinWho": "该家庭中某人的用户名",
     "alone": "您已经拥有自己的家庭。",
     "sameHousehold": "此人已在您的家庭中。",
-    "confirm": "我明白：我本人的纳税人记录及其账簿随我迁移，其余保留在原家庭。",
+    "confirm": "我明白：我本人的纳税人记录及其账簿随我迁移，其余保留在原家庭。新家庭中的所有人都可以查看随我迁移的账簿。",
     "confirmNeeded": "请先勾选。",
     "empty": "空家庭",
     "emptyOne": "建立于 {date}",
```

Patch `src/app/(app)/households/people/people-forms.tsx`:

```diff
diff --git a/src/app/(app)/households/people/people-forms.tsx b/src/app/(app)/households/people/people-forms.tsx
index c721896..bf33ec4 100644
--- a/src/app/(app)/households/people/people-forms.tsx
+++ b/src/app/(app)/households/people/people-forms.tsx
@@ -97,7 +97,8 @@ export function RoleForm({ id, name, role }: { id: string; name: string; role: R
     <form {...form} aria-label={label} className="space-y-2">
       <input type="hidden" name="user" value={id} />
       <div className="flex gap-2">
-        <Select name="role" aria-label={label} defaultValue={role}>
+        {/* The key: a role that another admin changed is chosen here too, once the page is made again. */}
+        <Select key={role} name="role" aria-label={label} defaultValue={role}>
           <option value="admin">{t('role.admin')}</option>
           <option value="manager">{t('role.manager')}</option>
           <option value="reader">{t('role.reader')}</option>
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index 49d7ab7..8e489d7 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -92,6 +92,9 @@ test('without a taxpayer it says so, and with a record of oneself the box is gon
   const html = await page()
   expect(html).not.toContain('No taxpayers yet.')
   expect(html).not.toContain('This is me')
+  // An admin goes on adding others, of either kind.
+  const form = html.split('aria-label="Add taxpayer"')[1].split('</form>')[0]
+  expect(form).toMatch(/<select[^>]* name="kind"/)
 })
 
 test('whoever may not see the household gets the refusal and nothing else', async () => {
@@ -109,7 +112,7 @@ test('whoever may not see the users gets no name of one', async () => {
   expect(html).not.toContain('Siti Contoh')
 })
 
-test('whoever may not add a taxpayer is denied, and nothing is stored', async () => {
+test('whoever is no admin is denied the record of somebody else, and nothing is stored', async () => {
   vi.mocked(decide).mockResolvedValueOnce(false)
   expect(await add({ name: 'Contoh', kind: 'person' })).toEqual(denied)
   expect(await taxpayers()).toEqual([])
```

Patch `src/modules/access/people-pages.test.tsx`:

```diff
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index 42ff29e..d8a8320 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -12,6 +12,7 @@ import { renderToStaticMarkup } from 'react-dom/server'
 import { beforeEach, expect, test, vi } from 'vitest'
 import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, startHousehold } from './request-kinds'
 import { answer, object } from './requests'
+import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
 import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'
 
@@ -109,6 +110,11 @@ test('the people page shows the role of each user, and the choices to an admin o
   expect(forms(own)).toEqual(['Role of Budi Contoh', 'Role of Siti Contoh'])
   expect(own.split('Role of Siti Contoh').at(-1)).toMatch(/<option value="reader" selected="">/)
 
+  await setRole(budi, 'reader')
+  const given = await roles()
+  expect(given).toContain('Budi Contoh</strong> · Member, reads only')
+  expect(given).not.toContain('<form')
+
   await signInAs(siti)
   const theirs = await roles()
   expect(theirs).toContain('Rini Contoh</strong> · Admin')
@@ -283,6 +289,9 @@ test('the page to start or join a household offers the countries by name', async
   const page = await html(NewHouseholdPage())
   expect(page).toContain('<option value="AU">Australia</option>')
   expect(page.match(/my own taxpayer record and its books move with me/g)).toHaveLength(2)
+  expect(
+    page.match(/Everybody in the new household will be able to read the books that move with me\./g)
+  ).toHaveLength(2)
 })
 
 test('the hand-over page is for the keeper, and says so while a request is open', async () => {
```

Patch `tests/e2e/people.spec.ts`:

```diff
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
index f3d9e51..54a0336 100644
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -251,6 +251,13 @@ test('an admin makes a member one who manages, who enters a journal entry, and o
   await expect(theirs.getByText('Penjualan pertama').first()).toBeVisible()
   await expect(theirs.getByRole('form', { name: 'Jurnal' })).toHaveCount(0)
   await others.close()
+
+  // What another admin chose meanwhile shows in the choice too, once saving another role has made the page again.
+  await query("update users set role = 'manager' where username = $1", [member.username])
+  const own = page.getByRole('region', { name: 'Peran' }).getByRole('listitem').filter({ hasText: admin.username })
+  await own.getByRole('button', { name: 'Simpan peran' }).click()
+  await expect(row).toContainText('· Anggota, mengelola')
+  await expect(role.locator('option:checked')).toHaveText('Anggota, mengelola')
 })
 
 test('whoever is due to be switched off opens the sign-in page, with nothing of the app before it', async ({
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/access/households.test.tsx src/modules/access/people-pages.test.tsx src/i18n
npm run typecheck
npm run lint
npm run test:e2e -- tests/e2e/people.spec.ts
```

Expected: every test passes, and the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `people-forms.tsx`: leave out `key={role}` (the browser test "an admin makes a member one who manages"); this is the check that fails today
- `households/page.tsx`: show the form of an admin only while they have no record of their own, or with `onlySelf={household.hasSelf}` (households, "without a taxpayer it says so"); each by itself
- `people-pages.test.tsx`: leave out `await setRole(budi, 'reader')` (the new lines after it fail, so they do look at who may set a role)
- `messages/en/people.json`: leave out the new sentence (people-pages, "the page to start or join a household")

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "fix: the choice of a role follows the stored one, and the texts say who reads the books (#63)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```
