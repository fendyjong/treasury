# Roles 3, the server admin's page: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Since amendments 7 to 9** the page resets nobody and overrules nothing: it removes an admin at once. Their line under Global Constraints holds where the text and the tasks below differ.

**Goal:** A user with the mark of the server gets one page that shows every household and its users, and there starts a household for a newcomer, resets a sign-in at once and overrules an objection.

**Architecture:** A column `users.server_admin`, which a command on the server sets and `requireServerAdmin` asks for. `src/modules/access/server.ts` holds what the page reads and does; an overruling is a request that nobody is asked about, so the steps of `user_off` and `role_take` do the work. The audit log's events `admin_reset` and `overruled` give the red bars above every page.

**Tech Stack:** Next.js 16, React 19, Kysely on PostgreSQL, next-intl, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/65#issuecomment-8220201991 (version 16; amendments 1 to 9 override the body)

## Global Constraints

- Spec check: 2 mismatches the code settles, 2 decisions, at 2d0c330
- Spec mismatch: the spec says `overrule` goes through `propose` of `requests.ts` and that the event `overruled` holds the request's id; the code's `propose` gives `{ ok, done }` and no id (src/modules/access/requests.ts:263-267); the plan follows the code: it calls `openRequest`, which `propose` wraps and which gives the id, and refuses with `requests.failed` as `propose` does.
- Spec mismatch: the spec counts `request-kinds.test.ts:513` among the titles of tests with the word "administrator"; the code has a comment there (src/modules/access/request-kinds.test.ts:513); the plan follows the code: the comment is reworded.
- Spec decision: whether the page resets the sign-in of somebody of the server admin's own household, on which the spec said two things — decided: no; `resetNow` answers `denied` for a user of the actor's household, the button is not shown for one, and the sector's line stays as it is (brainstormer, from the owner's ruling that in their own household a server admin has the powers of their role there, no more and no less; amendment 3)
- Spec decision: whether an objection may be overruled after the person has changed household — decided: no; an objection counts only while the request's `household_id` is the user's present household, for both kinds, in `everyone()` and in `overrule` under the lock (brainstormer, from the owner's ruling that only the step that was objected to is overruled; amendment 3)
- Amendment 4: the first user of a household that a server admin starts has `added_by` set to that server admin, until the user has set up; #82 and #87 tell by it whether an admin has ever set up.
- Amendment 5, from review #1: the notice of a reset stays for its 30 days when the server admin or the person is deleted, with the names from the event; `--off` is refused for every command but `server-admin`.
- Amendment 6, after the sweep, from the owner on 2026-12-31: `resetNow` works in the server admin's own household too, also when they may only read there, and the page shows the button there; it stays `denied` for themself, another server admin and somebody switched off. Overruling stays out of their own household. This replaces the first `Spec decision:` line above.
- Amendments 7 to 9, after amendment 6, from the owner on 2026-12-31, replace amendment 6 and everything here about `resetNow`, `overrule`, objections, `admin_reset` and names in an event: the page resets nobody. `removeAdmin(user, what)` takes the admin role from an admin (`take`) or switches an admin off (`off`), at once, in every household, able or not; `denied` for oneself, for somebody who is no admin or is switched off, and `off` for a user with the mark; `role.lastAdmin` for `take` when nobody else there can sign in. An open request of the same kind gives way. It is a request with `admin_decides`, for which `takeRole` asks for another able user, and otherwise for another able admin. The event is `admin_removed` with `{ household, kind, request }`. A setup code is made on the page once only, for the first user of a started household; `makeSetupCode` is unchanged. Built as one change after the last lap, with a review of its own.
- The repository is public: invented examples only. No real name or figure in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- Every function of `server.ts` that reads or acts calls `requireServerAdmin()` first; no check of `decide.ts` knows the mark, so it opens no book, document or asset. `/server` starts with `const user = await requireUser()` and shows `Denied` without the mark.
- The page and `server.ts` read nothing but `households`, `users` and `access_requests`.
- A setup code is in the action's answer only: never in the audit log, a request, a log or an error text. An event's `detail` holds ids, never a name; `admin_reset` alone also holds the two display names, for its notice (amendment 5).
- Refusals: `denied` of `access`; `users.usernameTaken`, `users.usernameInvalid`, `users.alreadyOpen`, `requests.failed` and `role.lastAdmin` of `people`; `taxpayers.nameLength` of `access`.
- An objection may be overruled for 60 days (`SILENCE_TIME`); a notice shows for 30 days, to the person and to every user of the household in the event's detail, and cannot be put away.
- Indonesian, English and Chinese hold the same keys. The texts are those of the spec's §5, copied exactly.
- `src/modules/access/request-kinds.ts` and `request-outcome.ts` are not touched: #87 and #82 follow there.
- Beyond the spec's words, from the project's own way with forms that ask first: when an overruling takes its button away, the focus goes to the answer in the row, or to the page's heading when the row is gone.
- Amendment 2, from #89: only the comment above `isAlive` in `src/modules/access/reset.ts` changes, in Task 1; the 44 days stay. The pull request closes #65 and #89.
- Not in this issue: #82, #87; a search or paging; adding users to a household that exists. The circuit's lines are on the branch already.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the column, the type and the guard, on which everything rests |
| 2 | 2 | needs the mark of Task 1; ends with the server's side tested by itself |
| 3 | 3 | needs the functions of Task 2; the page, its texts, the bars and the documents |
| 4 | 4 | sweep: the command, the notice of a reset, their tests and the circuit's line |
| 5 | 5 | sweep: tests of the page only, run on the code of lap 4 |

### Task 1: The mark, the command and its guard

**Files:**
- Create: `db/migrations/20261230190000_access_server_admin.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/session.ts`
- Modify: `src/modules/access/check.ts`
- Modify: `src/modules/access/requests.ts`
- Modify: `src/modules/access/reset.ts`
- Modify: `scripts/admin.ts`
- Test: `src/modules/access/session.test.ts`
- Test: `src/modules/access/check.test.ts`
- Test: `scripts/admin.test.ts`
- Test: `src/modules/access/sign-in.test.ts`
- Test: `src/modules/access/reset.test.ts`
- Test: `src/modules/access/request-kinds.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing from another task.
- Produces: the column `users.server_admin`; `User.serverAdmin: boolean`; `requireServerAdmin(): Promise<User>` of `check.ts`, which throws `AccessDenied` without the mark; the kinds `admin_reset` and `overruled` of `writePeopleEvent`; the command `server-admin --username <name> [--off]`.

The code was run before this plan was written. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index 84b83b0..b68eb89 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -37,6 +37,7 @@ test('init creates the first household and its user, prints a setup code, and wo
     display_name: 'Budi Contoh',
     household_id: household.id,
     role: 'admin',
+    server_admin: true,
   })
   expect(user.password_hash).toBeNull()
 
@@ -94,6 +95,7 @@ test.each([
   ['a missing option', ['init', '--household', 'Contoh'], 'missing'],
   ['an unknown command', ['delete', '--username', 'budi'], 'usage:'],
   ['no command', [], 'usage:'],
+  ['server-admin without a user', ['server-admin', '--off'], 'missing'],
   ['an unknown option', ['reset', '--user', 'budi'], '--user'],
 ])('refuses %s', async (_, args, reason) => {
   const { status, stderr } = await admin(...args)
@@ -178,3 +180,38 @@ test("reset ends every reset of the user that waits, open or approved, and nobod
   )
   expect((await events()).map(({ kind }) => kind)).toEqual(['admin_reset'])
 })
+
+test('server-admin sets the mark and takes it, also from a user who is switched off, each with its event', async () => {
+  const household = await addHousehold()
+  const budi = await addAbleUser(household, { username: 'budi' })
+  const siti = await addAbleUser(household, { username: 'siti' })
+  const marked = async () =>
+    (await db.selectFrom('users').select('id').where('server_admin', '=', true).execute()).map(({ id }) => id)
+
+  expect(await admin('server-admin', '--username', ' Budi ')).toMatchObject({ status: 0 })
+  expect(await marked()).toEqual([budi])
+  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
+  expect(await admin('server-admin', '--username', 'budi', '--off')).toMatchObject({ status: 0 })
+  expect(await marked()).toEqual([])
+  const of = { kind: 'server_admin_set', actor_user_id: null, subject_user_id: budi }
+  expect(await events()).toEqual([
+    { ...of, detail: { on: true } },
+    { ...of, detail: { on: false } },
+  ])
+  expect((await users()).find(({ id }) => id === siti)).toMatchObject({ role: 'admin', password_hash: 'set' })
+})
+
+test('server-admin refuses an unknown user, and gives the mark to nobody who is switched off', async () => {
+  await addUser(await addHousehold(), { username: 'siti', switched_off_at: new Date() })
+  const before = await users()
+  for (const [username, reason] of [
+    ['nobody', 'no such user'],
+    ['siti', 'switched off'],
+  ]) {
+    const { status, stdout, stderr } = await admin('server-admin', '--username', username)
+    expect({ status, stdout }).toEqual({ status: 1, stdout: '' })
+    expect(stderr).toContain(reason)
+  }
+  expect(await users()).toEqual(before)
+  expect(await events()).toEqual([])
+})
diff --git a/src/modules/access/check.test.ts b/src/modules/access/check.test.ts
index 3364bcb..d863237 100644
--- a/src/modules/access/check.test.ts
+++ b/src/modules/access/check.test.ts
@@ -1,7 +1,7 @@
 import { resetDatabase } from '@/db/test-reset'
 import { randomUUID } from 'node:crypto'
 import { beforeEach, expect, test, vi } from 'vitest'
-import { AccessDenied, authorize, can, filterAllowed, requireUser, type Resource } from './check'
+import { AccessDenied, authorize, can, filterAllowed, requireServerAdmin, requireUser, type Resource } from './check'
 import { decide } from './decide'
 import { guarded } from './guard'
 import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
@@ -54,6 +54,23 @@ test.each([
   }
 })
 
+test('only the mark makes a server admin, and it opens nothing that `can` guards', async () => {
+  const marked = await addUser(elsewhere, { role: 'reader', server_admin: true })
+  for (const who of [users.keeper, users.member]) {
+    await signInAs(who)
+    await expect(requireServerAdmin()).rejects.toThrow(AccessDenied)
+  }
+  await signInAs(marked)
+  expect((await requireServerAdmin()).id).toBe(marked)
+  for (const action of ['access.household.view', 'access.user.view', 'access.user.role', 'access.taxpayer.create'])
+    expect([action, await can(action, { household })]).toEqual([action, false])
+  for (const action of ['access.taxpayer.view', 'access.taxpayer.edit'])
+    expect([action, await can(action, { taxpayer })]).toEqual([action, false])
+
+  newBrowser()
+  await expect(requireServerAdmin()).rejects.toThrow('redirect to /sign-in')
+})
+
 test('the keeper sees their own private record', async () => {
   await signInAs(users.keeper)
   expect(await can('access.taxpayer.view', { taxpayer, owner: users.keeper, private: true })).toBe(true)
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 4386088..3f4f627 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -276,7 +276,7 @@ test('a user who never set up and has a record goes off, on again, and gets the
   expect((await user(id))!.added_by).toBeNull()
 })
 
-test('a user whose sign-in the administrator cleared stays without somebody who can make their code', async () => {
+test('a user whose sign-in the command on the server cleared stays without somebody who can make their code', async () => {
   const siti = await addUser(household, { username: 'siti' })
   await addTaxpayerOf(siti, household)
   await proposeSwitch('siti', 'off')
@@ -510,7 +510,7 @@ test('a second admin sees the new user and makes a code, and nobody makes one fo
   await signInAs(joko)
   const code = await makeSetupCode(id)
   await signInAs(budi)
-  // Whose code an administrator cleared, a user of another household, one who is switched off: none is a new user here.
+  // Whose code the command on the server cleared, a user of another household, one who is switched off: none is a new user here.
   for (const name of ['cleared', 'lain', 'pergi'])
     await expect(makeSetupCode((await named(name)).id)).rejects.toThrow(AccessDenied)
   await expect(finish('siti', code)).rejects.toThrow('redirect to /')
diff --git a/src/modules/access/reset.test.ts b/src/modules/access/reset.test.ts
index 178a7c1..7ebff21 100644
--- a/src/modules/access/reset.test.ts
+++ b/src/modules/access/reset.test.ts
@@ -171,7 +171,7 @@ test('a user whom nobody can approve is told so', async () => {
   expect(await db.selectFrom('access_requests').selectAll().execute()).toEqual([])
 })
 
-test("somebody whose sign-in the administrator's command cleared asks and gets back in", async () => {
+test('somebody whose sign-in the command on the server cleared asks and gets back in', async () => {
   await db.updateTable('users').set({ password_hash: null, totp_secret: null }).where('id', '=', budi).execute()
   const device = await askFromNew()
   await approve(siti, device.code)
diff --git a/src/modules/access/session.test.ts b/src/modules/access/session.test.ts
index 0a5cb04..7c348f4 100644
--- a/src/modules/access/session.test.ts
+++ b/src/modules/access/session.test.ts
@@ -34,6 +34,7 @@ test('finds the user by the cookie, whose token is stored only as its hash', asy
     displayName: 'Budi Contoh',
     householdId: household,
     role: 'manager',
+    serverAdmin: false,
     locale: 'en',
   })
   const [session] = await sessions()
diff --git a/src/modules/access/sign-in.test.ts b/src/modules/access/sign-in.test.ts
index ff37750..5b96b6b 100644
--- a/src/modules/access/sign-in.test.ts
+++ b/src/modules/access/sign-in.test.ts
@@ -332,7 +332,7 @@ test.each([
   expect(await events()).toEqual([])
 })
 
-test("the code that the administrator's `init` prints finishes the setup", async () => {
+test('the code that `init` of the command on the server prints finishes the setup', async () => {
   await resetDatabase()
   const args = ['--household', 'Rumah Contoh', '--country', 'AU', '--username', 'siti', '--display-name', 'Siti Contoh']
   const { stdout } = spawnSync('node', ['scripts/admin.ts', 'init', ...args], { encoding: 'utf8' })
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/access/session.test.ts src/modules/access/check.test.ts scripts/admin.test.ts src/modules/access/sign-in.test.ts src/modules/access/reset.test.ts src/modules/access/request-kinds.test.ts`
Expected: `check.test.ts` fails because `requireServerAdmin` is no function, `session.test.ts` because the user has no `serverAdmin`, `admin.test.ts` because the column is missing and `server-admin` is an unknown command. The renamed titles in the other three pass.

- [ ] **Step 3: Apply the code**

````diff
diff --git a/db/migrations/20261230190000_access_server_admin.sql b/db/migrations/20261230190000_access_server_admin.sql
new file mode 100644
index 0000000..692e993
--- /dev/null
+++ b/db/migrations/20261230190000_access_server_admin.sql
@@ -0,0 +1,2 @@
+-- The mark of a server admin, who manages people for the whole server. It opens no book, document or asset.
+alter table users add column server_admin boolean not null default false;
diff --git a/scripts/admin.ts b/scripts/admin.ts
index 6f04931..57dffd3 100644
--- a/scripts/admin.ts
+++ b/scripts/admin.ts
@@ -1,5 +1,6 @@
-// The administrator's command. It does two things only, both written to the audit log: it creates the first household and
-// its first user, and it resets the sign-in of a user at once, on the administrator's own authority, for the urgent case.
+// The command on the server. It has three commands, each written to the audit log: `init` creates the first household and
+// its first user, who is a server admin; `reset` resets the sign-in of a user at once, on the authority of whoever runs the
+// server, for the urgent case; `server-admin` sets the mark of a server admin, or takes it.
 // Run it as `npm run admin -- <command>`.
 import { parseArgs } from 'node:util'
 import type pg from 'pg'
@@ -10,9 +11,10 @@ import { connect } from './migrate.mjs'
 
 const USAGE = `usage:
   npm run admin -- init --household <name> --country <${countries.join('|')}> --username <name> --display-name <name>
-  npm run admin -- reset --username <name>`
+  npm run admin -- reset --username <name>
+  npm run admin -- server-admin --username <name> [--off]`
 
-type Options = { household?: string; country?: string; username?: string; 'display-name'?: string }
+type Options = { household?: string; country?: string; username?: string; 'display-name'?: string; off?: boolean }
 
 function printCode(username: string, code: string) {
   console.log(`The setup code of ${username}, shown only now and valid for 7 days: ${code}`)
@@ -37,8 +39,9 @@ async function init(client: pg.Client, options: Options) {
     `with household as (
        insert into households (name, country) values ($1, $2) returning id
      ), first_user as (
-       insert into users (username, display_name, household_id, role, setup_code_hash, setup_code_expires_at)
-       select $3, $4, id, 'admin', $5, $6 from household returning id, household_id
+       insert into users (username, display_name, household_id, role, server_admin, setup_code_hash,
+         setup_code_expires_at)
+       select $3, $4, id, 'admin', true, $5, $6 from household returning id, household_id
      )
      insert into access_events (kind, subject_user_id, detail)
      select 'admin_init', id, jsonb_build_object('household', household_id) from first_user`,
@@ -78,13 +81,29 @@ async function reset(client: pg.Client, { username }: Options) {
   return () => printCode(name!, code)
 }
 
+async function serverAdmin(client: pg.Client, { username, off = false }: Options) {
+  if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
+  const name = cleanUsername(username)
+  const { rows } = await client.query('select id, switched_off_at from users where username = $1 for update', [name])
+  const [user] = rows
+  if (!user) throw new Error('there is no such user')
+  if (user.switched_off_at && !off) throw new Error('the user is switched off')
+  await client.query('update users set server_admin = $2 where id = $1', [user.id, !off])
+  await client.query(
+    `insert into access_events (kind, subject_user_id, detail)
+     values ('server_admin_set', $1, jsonb_build_object('on', $2::boolean))`,
+    [user.id, !off]
+  )
+  return () => console.log(off ? `${name} is no longer a server admin.` : `${name} is a server admin now.`)
+}
+
 async function run() {
   const text = { type: 'string' } as const
   const { values, positionals } = parseArgs({
     allowPositionals: true,
-    options: { household: text, country: text, username: text, 'display-name': text },
+    options: { household: text, country: text, username: text, 'display-name': text, off: { type: 'boolean' } },
   })
-  const command = positionals.length === 1 && { init, reset }[positionals[0]]
+  const command = positionals.length === 1 && { init, reset, 'server-admin': serverAdmin }[positionals[0]]
   if (!command) throw new Error(USAGE)
   if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
 
diff --git a/src/db/types.ts b/src/db/types.ts
index 2c01f37..997853c 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -268,6 +268,7 @@ export interface Users {
   locale: Generated<string>
   password_hash: string | null
   role: Generated<string>
+  server_admin: Generated<boolean>
   setup_code_expires_at: Timestamp | null
   setup_code_hash: Buffer | null
   successor_user_id: string | null
diff --git a/src/modules/access/check.ts b/src/modules/access/check.ts
index f081183..cff40be 100644
--- a/src/modules/access/check.ts
+++ b/src/modules/access/check.ts
@@ -36,6 +36,13 @@ export async function requireUser(): Promise<User> {
   return (await currentUser()) ?? redirect('/sign-in')
 }
 
+/** The signed-in user, who has the mark of the server. It says nothing about any record: `can` does not know the mark. */
+export async function requireServerAdmin(): Promise<User> {
+  const user = await requireUser()
+  if (!user.serverAdmin) throw new AccessDenied('no server admin')
+  return user
+}
+
 /** Whether the signed-in user may do the action. Throws for an action or a form of resource that is a mistake in the code. */
 export async function can(action: string, resource: Resource): Promise<boolean> {
   const form = 'household' in resource ? 'household' : 'taxpayer'
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index 8d4715b..f50001d 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -68,6 +68,8 @@ type PeopleEvent = {
     | 'taken_over'
     | 'setup_code_made'
     | 'role_set'
+    | 'admin_reset'
+    | 'overruled'
   /** Null when time caused it. */
   actor: string | null
   subject?: string | null
diff --git a/src/modules/access/reset.ts b/src/modules/access/reset.ts
index 8f222eb..273e371 100644
--- a/src/modules/access/reset.ts
+++ b/src/modules/access/reset.ts
@@ -24,7 +24,11 @@ const COOKIE_AGE = 60 * 24 * 60 * 60
 // For a query on `access_resets` joined with `access_requests`. Whether the user is switched off is asked beside them.
 const isUsable = sql<boolean>`(access_resets.ended_at is null and access_requests.outcome = 'done'
   and access_resets.usable_from <= now() and access_resets.usable_from >= now() - interval '7 days')`
-/** The reset can still lead to a new sign-in, or ended without an approval so lately that both sides are still told of it. */
+/**
+ * The reset can still lead to a new sign-in, or ended without an approval so lately that both sides are still told of it.
+ * The 44 days are the 14 for answers and 30 in which they are told how it ended, as long as a server admin's steps are
+ * told. They count from the request, so one refused early and one never answered go on the same day.
+ */
 export const isAlive = sql<boolean>`(access_resets.ended_at is null and (
   access_requests.closed_at is null
   or (access_requests.outcome = 'done' and access_resets.usable_from >= now() - interval '7 days')
diff --git a/src/modules/access/session.ts b/src/modules/access/session.ts
index c345e03..c5c0c98 100644
--- a/src/modules/access/session.ts
+++ b/src/modules/access/session.ts
@@ -16,6 +16,8 @@ export type User = {
   displayName: string
   householdId: string
   role: Role
+  /** Has the mark of the server, which opens the page Server and nothing else. */
+  serverAdmin: boolean
   locale: Locale
 }
 
@@ -62,7 +64,15 @@ export const currentUser = cache(async (): Promise<User | null> => {
     .selectFrom('sessions')
     .innerJoin('users', 'users.id', 'sessions.user_id')
     .where('sessions.token_hash', '=', hashToken(token))
-    .select(['sessions.id as session', 'users.id', 'username', 'display_name', 'household_id', 'locale'])
+    .select([
+      'sessions.id as session',
+      'users.id',
+      'username',
+      'display_name',
+      'household_id',
+      'server_admin as serverAdmin',
+      'locale',
+    ])
     // The table allows these three only.
     .select(sql<Role>`role`.as('role'))
     .select([
@@ -85,6 +95,7 @@ export const currentUser = cache(async (): Promise<User | null> => {
   }
 
   const { id, username, display_name: displayName, household_id: householdId, role, locale } = found
+  const { serverAdmin } = found
   if (!isLocale(locale)) throw new Error(`the user ${id} has an unknown language`)
-  return { id, username, displayName, householdId, role, locale }
+  return { id, username, displayName, householdId, role, serverAdmin, locale }
 })
````

- [ ] **Step 4: Run the tests again, with the types and the lint**

Run: `npm test -- src/modules/access/session.test.ts src/modules/access/check.test.ts scripts/admin.test.ts src/modules/access/sign-in.test.ts src/modules/access/reset.test.ts src/modules/access/request-kinds.test.ts`, `npm run typecheck` and `npm run lint`
Expected: all pass.

Run `npm run db:types`; `git status` must show `src/db/types.ts` as the patch left it.

- [ ] **Step 5: Commit the files above, and no other**

```bash
git commit -m "feat: the mark of a server admin, set by the command on the server (#65)"
```

### Task 2: What a server admin does, and who is told

**Files:**
- Create: `src/modules/access/server.ts`
- Create: `src/modules/access/server-actions.ts`
- Modify: `src/modules/access/people-data.ts`
- Test: `src/modules/access/server.test.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: `requireServerAdmin`, `User.serverAdmin`, `users.server_admin` and the event kinds `admin_reset` and `overruled` from Task 1.
- Produces: `everyone()`, `startFor(input): Promise<string>`, `resetNow(user): Promise<string>`, `overrule(user, 'off' | 'take'): Promise<void>` of `server.ts`; the actions `startHouseholdFor`, `resetNow`, `overrule` of `server-actions.ts`; `byServer()` of `people-data.ts`, which gives `{ kind, name, by, at, own }[]`.

The code was run before this plan was written. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/src/modules/access/server.test.ts b/src/modules/access/server.test.ts
new file mode 100644
index 0000000..51bc74d
--- /dev/null
+++ b/src/modules/access/server.test.ts
@@ -0,0 +1,493 @@
+import { db } from '@/db/client'
+import { resetDatabase } from '@/db/test-reset'
+import { sql } from 'kysely'
+import { randomBytes, randomUUID } from 'node:crypto'
+import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
+import { AccessDenied } from './check'
+import { byServer } from './people-data'
+import { proposeRoleTake, proposeSwitch } from './request-kinds'
+import { object } from './requests'
+import { everyone, overrule, resetNow, startFor } from './server'
+import * as actions from './server-actions'
+import { finishSetup } from './sign-in'
+import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
+import { codeAt, newKey, stepAt, toBase32 } from './totp'
+
+vi.mock('next/headers', () => import('./test-support'))
+vi.mock('next/navigation', () => import('./test-support'))
+vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
+
+let household: string
+let elsewhere: string
+let ani: string
+let budi: string
+let siti: string
+let joko: string
+
+// Ani is the server admin, of a household of her own. Budi and Siti are admins of another, and Joko is a member of it.
+beforeEach(async () => {
+  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
+  await resetDatabase()
+  newBrowser()
+  household = await addHousehold()
+  elsewhere = await addHousehold()
+  await db.updateTable('households').set({ name: 'Rumah Ani' }).where('id', '=', elsewhere).execute()
+  ani = await addAbleUser(elsewhere, { username: 'ani', display_name: 'Ani Contoh', server_admin: true })
+  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
+  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
+  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
+  await signInAs(ani)
+})
+afterEach(() => {
+  vi.unstubAllEnvs()
+})
+
+const key = (name: string) => ({ key: name })
+const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
+const change = (id: string, to: object) => db.updateTable('users').set(to).where('id', '=', id).execute()
+const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
+const events = async (...kinds: string[]) =>
+  (
+    await db
+      .selectFrom('access_events')
+      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
+      .where('kind', 'in', kinds)
+      .orderBy('id')
+      .execute()
+  ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
+const finish = (username: string, setupCode: string) => {
+  const own = newKey()
+  const password = 'one long example'
+  const code = codeAt(own, stepAt())
+  const form = new FormData()
+  const fields = { username, setupCode, password, repeatPassword: password, key: toBase32(own), code }
+  for (const [name, value] of Object.entries(fields)) form.set(name, value)
+  return finishSetup(null, form)
+}
+
+/** A step against a user which the proposer asked for and the user stopped so many days ago. Ani is signed in after it. */
+async function objected(subject: string, what: 'off' | 'take', { proposer = joko, days = 0 } = {}) {
+  const { username } = (await user(subject))!
+  await signInAs(proposer)
+  await (what === 'off' ? proposeSwitch(username, 'off') : proposeRoleTake(username))
+  await signInAs(subject)
+  const { id } = (await requests()).find(({ closed_at }) => !closed_at)!
+  await object(id)
+  await db
+    .updateTable('access_requests')
+    .set({ closed_at: sql`closed_at - ${days} * interval '1 day'` })
+    .where('id', '=', id)
+    .execute()
+  await signInAs(ani)
+}
+
+const newHousehold = { household: ' Rumah Baru ', country: 'ID', username: ' TUTI ', displayName: ' Tuti Contoh ' }
+
+test('without the mark nothing works, whoever asks, and nothing changes', async () => {
+  await objected(budi, 'off')
+  await objected(budi, 'take')
+  await change(ani, { server_admin: false })
+  const off = await addAbleUser(household, { server_admin: true, switched_off_at: new Date() })
+  const state = async () => [
+    await db.selectFrom('users').selectAll().orderBy('id').execute(),
+    await db.selectFrom('households').selectAll().orderBy('id').execute(),
+    await requests(),
+  ]
+  const before = await state()
+  const calls = () => [
+    () => everyone(),
+    () => startFor(newHousehold),
+    () => resetNow(budi),
+    () => overrule(budi, 'off'),
+    () => overrule(budi, 'take'),
+  ]
+  // The former server admin, an admin of a household, a member of it.
+  for (const who of [ani, siti, joko]) {
+    await signInAs(who)
+    for (const call of calls()) await expect(call()).rejects.toThrow(AccessDenied)
+  }
+  // One who is switched off, with the mark, and nobody.
+  await signInAs(off)
+  for (const call of calls()) await expect(call()).rejects.toThrow('redirect to /sign-in')
+  newBrowser()
+  for (const call of calls()) await expect(call()).rejects.toThrow('redirect to /sign-in')
+  expect(await state()).toEqual(before)
+})
+
+describe('the actions', () => {
+  const formOf = (fields: Record<string, string>) => {
+    const form = new FormData()
+    for (const [name, value] of Object.entries(fields)) form.set(name, value)
+    return form
+  }
+  const refused = (error: string) => ({ ok: false, error })
+  const code = expect.stringMatching(/^\w{4}-\w{4}-\w{4}$/)
+
+  test('each does its step, and gives a refusal as its key', async () => {
+    await objected(budi, 'take')
+    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual({ ok: true, code })
+    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('users.usernameTaken'))
+    expect(await actions.overrule(null, formOf({ user: budi, what: 'on' }))).toEqual(refused('denied'))
+    expect(await actions.overrule(null, formOf({ user: budi, what: 'take' }))).toEqual({ ok: true, done: true })
+    expect(await actions.resetNow(null, formOf({ user: budi }))).toEqual({ ok: true, code })
+    const empty = new FormData()
+    for (const action of [actions.startHouseholdFor, actions.resetNow, actions.overrule])
+      expect(await action(null, empty)).toEqual(refused('denied'))
+  })
+
+  test('each is denied to an admin without the mark', async () => {
+    await objected(budi, 'off')
+    await signInAs(siti)
+    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('denied'))
+    expect(await actions.resetNow(null, formOf({ user: budi }))).toEqual(refused('denied'))
+    expect(await actions.overrule(null, formOf({ user: budi, what: 'off' }))).toEqual(refused('denied'))
+  })
+})
+
+test('everyone gives each household by name with its users, their role and state', async () => {
+  const child = await addHousehold(household)
+  await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', child).execute()
+  await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', role: 'reader' })
+  await addUser(household, { username: 'pergi', display_name: 'Wati Contoh', switched_off_at: new Date() })
+  const plain = { role: 'admin', state: 'on', serverAdmin: false, objected: [] }
+  expect(
+    (await everyone()).map(({ users, ...one }) => ({ ...one, users: users.map(({ username }) => username) }))
+  ).toEqual([
+    { id: elsewhere, name: 'Rumah Ani', from: null, noAdmin: false, users: ['ani'] },
+    {
+      id: household,
+      name: 'Rumah Contoh',
+      from: null,
+      noAdmin: false,
+      users: ['budi', 'joko', 'siti', 'baru', 'pergi'],
+    },
+    { id: child, name: 'Rumah Kosong', from: 'Rumah Contoh', noAdmin: false, users: [] },
+  ])
+  const [own, theirs] = await everyone()
+  expect(own.users).toEqual([{ id: ani, name: 'Ani Contoh', username: 'ani', ...plain, serverAdmin: true }])
+  expect(theirs.users[0]).toEqual({ id: budi, name: 'Budi Contoh', username: 'budi', ...plain })
+  expect(theirs.users.map(({ role, state }) => [role, state])).toEqual([
+    ['admin', 'on'],
+    ['manager', 'on'],
+    ['admin', 'on'],
+    ['reader', 'new'],
+    ['admin', 'off'],
+  ])
+
+  // An admin who is switched off is none, and one who has not set up is one.
+  await db.updateTable('users').set({ role: 'manager' }).where('id', 'in', [budi, siti]).execute()
+  const noAdmin = async () => (await everyone())[1].noAdmin
+  expect(await noAdmin()).toBe(true)
+  await db.updateTable('users').set({ role: 'admin' }).where('username', '=', 'baru').execute()
+  expect(await noAdmin()).toBe(false)
+  await db.updateTable('users').set({ switched_off_at: new Date() }).where('household_id', '=', household).execute()
+  expect(await noAdmin()).toBe(false)
+})
+
+test('everyone names the steps a user objected to, until 60 days have passed or the step is done', async () => {
+  const of = async (id: string) =>
+    (await everyone()).flatMap(({ users }) => users).find((one) => one.id === id)!.objected
+  await objected(budi, 'off')
+  expect(await of(budi)).toEqual(['user_off'])
+  await objected(budi, 'take', { days: 59 })
+  expect((await of(budi)).sort()).toEqual(['role_take', 'user_off'])
+  expect(await of(siti)).toEqual([])
+  await db
+    .updateTable('access_requests')
+    .set({ closed_at: sql`now() - interval '61 days'` })
+    .where('kind', '=', 'role_take')
+    .execute()
+  expect(await of(budi)).toEqual(['user_off'])
+
+  await addTaxpayerOf(budi, household)
+  await overrule(budi, 'off')
+  expect(await of(budi)).toEqual([])
+})
+
+test('a household for a newcomer comes from none, and its first user is its admin and sets up with the code', async () => {
+  const code = await startFor(newHousehold)
+  const tuti = await db.selectFrom('users').selectAll().where('username', '=', 'tuti').executeTakeFirstOrThrow()
+  expect(tuti).toMatchObject({
+    display_name: 'Tuti Contoh',
+    role: 'admin',
+    server_admin: false,
+    password_hash: null,
+    added_by: ani,
+  })
+  const there = await db.selectFrom('households').selectAll().where('id', '=', tuti.household_id).executeTakeFirst()
+  expect(there).toMatchObject({ name: 'Rumah Baru', country: 'ID', parent_id: null })
+  expect(await events('household_started', 'user_added')).toEqual([
+    ['household_started', ani, tuti.id, { household: tuti.household_id, from: null }],
+    ['user_added', ani, tuti.id, { household: tuti.household_id }],
+  ])
+  expect(JSON.stringify(await db.selectFrom('access_events').selectAll().execute())).not.toContain(code)
+  await expect(finish('tuti', code)).rejects.toThrow('redirect to /')
+  expect((await user(tuti.id))!.added_by).toBeNull()
+})
+
+test('no household is started with a bad name, a taken user name or another country', async () => {
+  const before = await db.selectFrom('households').select('id').execute()
+  for (const [more, error] of [
+    [{ household: '  ' }, 'taxpayers.nameLength'],
+    [{ displayName: 'x'.repeat(101) }, 'taxpayers.nameLength'],
+    [{ username: 'a b' }, 'users.usernameInvalid'],
+    [{ username: 'Budi' }, 'users.usernameTaken'],
+  ] as const)
+    await expect(startFor({ ...newHousehold, ...more })).rejects.toMatchObject(key(error))
+  await expect(startFor({ ...newHousehold, country: 'XX' })).rejects.toThrow(AccessDenied)
+  expect(await db.selectFrom('households').select('id').execute()).toEqual(before)
+
+  // Of two at the same moment one finds the name taken by the other.
+  const both = await Promise.allSettled([startFor(newHousehold), startFor(newHousehold)])
+  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
+  expect(both.find(({ status }) => status === 'rejected')).toMatchObject({ reason: key('users.usernameTaken') })
+  expect(await db.selectFrom('households').select('id').execute()).toHaveLength(before.length + 1)
+})
+
+test('a reset clears the sign-in, ends the sessions and the resets, and gives a code that sets the user up', async () => {
+  await change(budi, { totp_secret: Buffer.from('x'), totp_last_step: 1 })
+  await signInAs(budi)
+  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: 'unknown', attempts: 5 }).execute()
+  const { id: request_id } = await db
+    .insertInto('access_requests')
+    .values({ kind: 'sign_in_reset', subject_user_id: budi })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  await db
+    .insertInto('access_resets')
+    .values({ request_id, token_hash: randomBytes(32), code_hash: randomBytes(32) })
+    .execute()
+
+  await signInAs(ani)
+  const code = await resetNow(budi)
+  expect(await user(budi)).toMatchObject({
+    password_hash: null,
+    totp_secret: null,
+    totp_last_step: null,
+    household_id: household,
+    role: 'admin',
+  })
+  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).toEqual([])
+  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
+  expect(await requests()).toMatchObject([{ id: request_id, outcome: 'lapsed' }])
+  expect((await db.selectFrom('access_resets').select('ended_at').executeTakeFirstOrThrow()).ended_at).not.toBeNull()
+  expect(await events('admin_reset')).toEqual([['admin_reset', ani, budi, { household }]])
+  expect(JSON.stringify(await db.selectFrom('access_events').selectAll().execute())).not.toContain(code)
+  await expect(finish('budi', code)).rejects.toThrow('redirect to /')
+})
+
+test('a new code for a user who never set up is a reset like any other', async () => {
+  const baru = await addUser(household, { username: 'baru', added_by: budi })
+  const code = await resetNow(baru)
+  expect(await events('admin_reset')).toEqual([['admin_reset', ani, baru, { household }]])
+  await signInAs(budi)
+  expect(await byServer()).toHaveLength(1)
+  await expect(finish('baru', code)).rejects.toThrow('redirect to /')
+})
+
+test('nobody resets themself, a user of their household, another server admin, or one who is switched off', async () => {
+  const other = await addAbleUser(household, { server_admin: true })
+  const mate = await addAbleUser(elsewhere)
+  await change(siti, { switched_off_at: new Date() })
+  const before = await db.selectFrom('users').selectAll().orderBy('id').execute()
+  for (const id of [ani, ani.toUpperCase(), mate, other, siti, randomUUID(), 'x'])
+    await expect(resetNow(id)).rejects.toThrow(AccessDenied)
+  expect(await db.selectFrom('users').selectAll().orderBy('id').execute()).toEqual(before)
+  expect(await events('admin_reset')).toEqual([])
+})
+
+test('an overruling takes the admin role at once, by a request that is made and closed', async () => {
+  await objected(budi, 'take')
+  await overrule(budi, 'take')
+  expect(await user(budi)).toMatchObject({ role: 'manager', switched_off_at: null })
+  const [first, second, ...more] = await requests()
+  expect(more).toEqual([])
+  expect(first.outcome).toBe('objected')
+  expect(second).toMatchObject({
+    kind: 'role_take',
+    proposer_user_id: ani,
+    subject_user_id: budi,
+    household_id: household,
+    detail: { person: 'Budi Contoh', username: 'budi', household: 'Rumah Contoh' },
+    once: budi,
+    admin_decides: true,
+    outcome: 'done',
+  })
+  expect(
+    await db.selectFrom('access_request_people').where('request_id', '=', second.id).selectAll().execute()
+  ).toEqual([])
+  const detail = { household, kind: 'role_take', request: second.id }
+  expect(await events('overruled')).toEqual([['overruled', ani, budi, detail]])
+  // Once: the objection is used up, also when the role comes back.
+  await change(budi, { role: 'admin' })
+  await expect(overrule(budi, 'take')).rejects.toThrow(AccessDenied)
+})
+
+test('an overruling switches an admin off at once, and the heir follows the only one', async () => {
+  await change(siti, { role: 'manager' })
+  await change(budi, { successor_user_id: joko })
+  await addTaxpayerOf(budi, household)
+  await objected(budi, 'off')
+  await signInAs(budi)
+  await signInAs(ani)
+  await overrule(budi, 'off')
+  expect((await user(budi))!.switched_off_at).not.toBeNull()
+  expect((await user(joko))!.role).toBe('admin')
+  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).toEqual([])
+  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
+    ['user_off', 'objected'],
+    ['user_off', 'done'],
+  ])
+})
+
+describe('an objection is not overruled', () => {
+  const denied = async (id: string, what: 'off' | 'take') => {
+    const before = [await user(id), await requests()]
+    await expect(overrule(id, what)).rejects.toThrow(AccessDenied)
+    expect([await user(id), await requests()]).toEqual(before)
+    expect(await events('overruled')).toEqual([])
+  }
+
+  test('when there is none, or it was to the other step', async () => {
+    for (const what of ['off', 'take'] as const) await denied(budi, what)
+    await objected(budi, 'off')
+    await denied(budi, 'take')
+    await objected(siti, 'take')
+    await denied(siti, 'off')
+    for (const id of [randomUUID(), 'x']) await expect(overrule(id, 'off')).rejects.toThrow(AccessDenied)
+  })
+
+  test('when it is 61 days old', async () => {
+    await objected(budi, 'off', { days: 61 })
+    await denied(budi, 'off')
+  })
+
+  test.each(['off', 'take'] as const)(
+    'to %s, which the server admin or somebody of their household proposed',
+    async (what) => {
+      await db.updateTable('households').set({ parent_id: elsewhere }).where('id', '=', household).execute()
+      const mate = await addAbleUser(elsewhere, { role: 'reader' })
+      await objected(budi, what, { proposer: ani })
+      await denied(budi, what)
+      await objected(siti, what, { proposer: mate })
+      await denied(siti, what)
+      // Whoever proposed it has moved into the server admin's household since.
+      const third = await addAbleUser(household)
+      await objected(third, what)
+      await change(joko, { household_id: elsewhere })
+      await denied(third, what)
+    }
+  )
+
+  test("of the server admin's own household", async () => {
+    await objected(budi, 'off')
+    await change(ani, { household_id: household })
+    // Proposed by somebody who is of another household now, so only the subject stands in the way.
+    await change(joko, { household_id: elsewhere })
+    await denied(budi, 'off')
+  })
+
+  test.each(['off', 'take'] as const)('to %s in a household that the user has left since', async (what) => {
+    await objected(budi, what)
+    const there = await addHousehold()
+    await addAbleUser(there)
+    await change(budi, { household_id: there })
+    expect((await everyone()).flatMap(({ users }) => users).filter(({ objected }) => objected.length > 0)).toEqual([])
+    await denied(budi, what)
+    await change(budi, { household_id: household })
+    await overrule(budi, what)
+  })
+
+  test('of somebody who cannot sign in, is switched off, or is no longer an admin', async () => {
+    await objected(budi, 'off')
+    for (const [to, back] of [
+      [{ password_hash: null }, { password_hash: 'set' }],
+      [{ switched_off_at: new Date() }, { switched_off_at: null }],
+      [{ role: 'manager' }, { role: 'admin' }],
+    ]) {
+      await change(budi, to)
+      await denied(budi, 'off')
+      await change(budi, back)
+    }
+    await overrule(budi, 'off')
+  })
+})
+
+test('the role of the only able admin is not taken', async () => {
+  await objected(budi, 'take')
+  await change(siti, { password_hash: null })
+  await expect(overrule(budi, 'take')).rejects.toMatchObject(key('role.lastAdmin'))
+  expect((await user(budi))!.role).toBe('admin')
+  expect(await requests()).toHaveLength(1)
+})
+
+test('a step that is already open again is not made twice', async () => {
+  await objected(budi, 'take')
+  await db.insertInto('access_requests').values({ kind: 'role_take', subject_user_id: budi, once: budi }).execute()
+  await expect(overrule(budi, 'take')).rejects.toMatchObject(key('users.alreadyOpen'))
+  expect(await events('overruled')).toEqual([])
+})
+
+describe('what a server admin did is told', () => {
+  const today = new Date().toISOString().slice(0, 10)
+  const told = async (id: string) => {
+    await signInAs(id)
+    return byServer()
+  }
+
+  test('to the person and to every user of the household for 30 days, and to nobody else', async () => {
+    const jauh = await addAbleUser(await addHousehold(household))
+    await objected(budi, 'take')
+    await overrule(budi, 'take')
+    await resetNow(joko)
+    await change(joko, { password_hash: 'set' })
+    const reset = { kind: 'admin_reset', name: 'Joko Contoh', by: 'Ani Contoh', at: today, own: false }
+    const overruled = { kind: 'overruled', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false }
+    expect(await told(siti)).toEqual([reset, overruled])
+    expect(await told(joko)).toEqual([{ ...reset, own: true }, overruled])
+    expect(await told(budi)).toEqual([reset, { ...overruled, own: true }])
+    for (const id of [jauh, ani]) expect(await told(id)).toEqual([])
+
+    // The person takes the notice along, and the household keeps it.
+    await change(joko, { household_id: elsewhere })
+    expect(await told(joko)).toEqual([{ ...reset, own: true }])
+    expect(await told(siti)).toEqual([reset, overruled])
+
+    const age = (days: number) =>
+      db
+        .updateTable('access_events')
+        .set({ at: sql`now() - ${days} * interval '1 day'` })
+        .execute()
+    await age(29)
+    expect(await told(siti)).toHaveLength(2)
+    await age(31)
+    expect(await told(siti)).toEqual([])
+  })
+
+  test.each([
+    ['deleted', false],
+    ['kept', true],
+  ])('to the household also when the user who was switched off is %s', async (_, isKept) => {
+    if (isKept) await addTaxpayerOf(budi, household)
+    await objected(budi, 'off')
+    await overrule(budi, 'off')
+    expect((await user(budi)) !== undefined).toBe(isKept)
+    expect(await told(siti)).toEqual([
+      { kind: 'overruled', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false },
+    ])
+  })
+
+  test('but not the reset by the command on the server, nor one whose user is gone', async () => {
+    await db.insertInto('access_events').values({ kind: 'admin_reset', subject_user_id: budi }).execute()
+    const detail = JSON.stringify({ household })
+    const gone = { kind: 'admin_reset', detail }
+    await db
+      .insertInto('access_events')
+      .values([
+        { ...gone, actor_user_id: ani, subject_user_id: randomUUID() },
+        { ...gone, actor_user_id: randomUUID(), subject_user_id: siti },
+      ])
+      .execute()
+    for (const id of [budi, siti]) expect(await told(id)).toEqual([])
+  })
+})
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/access/server.test.ts`
Expected: the file does not load, because `./server` does not exist.

- [ ] **Step 3: Apply the code**

````diff
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index f944924..783d07b 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -57,6 +57,37 @@ export async function resetsToAnswer() {
   })
 }
 
+/**
+ * What server admins did in the last 30 days to the signed-in user or in their household, newest first. The command on the
+ * server has no actor and is not told. A user whom an overruling deleted has their name from its request.
+ */
+export async function byServer() {
+  const { id, householdId } = await requireUser()
+  const rows = await db
+    .selectFrom('access_events')
+    .innerJoin('users as actor', 'actor.id', 'actor_user_id')
+    .leftJoin('users as subject', 'subject.id', 'access_events.subject_user_id')
+    .leftJoin('access_requests', (join) =>
+      join.on(sql`access_requests.id`, '=', sql`(access_events.detail ->> 'request')::uuid`)
+    )
+    .select(['at', 'access_events.subject_user_id', 'actor.display_name as by'])
+    .select(sql<'admin_reset' | 'overruled'>`access_events.kind`.as('kind'))
+    .select(sql<string | null>`coalesce(subject.display_name, access_requests.detail ->> 'person')`.as('name'))
+    .where('access_events.kind', 'in', ['admin_reset', 'overruled'])
+    .where('at', '>', sql<Date>`now() - interval '30 days'`)
+    .where((eb) =>
+      eb.or([
+        eb('access_events.subject_user_id', '=', id),
+        eb(sql`access_events.detail ->> 'household'`, '=', householdId),
+      ])
+    )
+    .orderBy('access_events.id', 'desc')
+    .execute()
+  return rows.flatMap(({ kind, name, by, at, subject_user_id }) =>
+    name === null ? [] : [{ kind, name, by, at: dayOf(at), own: subject_user_id === id }]
+  )
+}
+
 /** What the page to hand a taxpayer over shows its keeper; null for anyone else. */
 export async function keptTaxpayer(id: string) {
   const { id: user } = await requireUser()
diff --git a/src/modules/access/server-actions.ts b/src/modules/access/server-actions.ts
new file mode 100644
index 0000000..b32fd1c
--- /dev/null
+++ b/src/modules/access/server-actions.ts
@@ -0,0 +1,30 @@
+'use server'
+
+import { AccessDenied } from './check'
+import { acted, type Refusing } from './guard'
+import * as server from './server'
+
+type Code = { ok: true; code: string } | Refusing
+
+const text = (form: FormData, name: string) => String(form.get(name) ?? '')
+
+export async function startHouseholdFor(_: unknown, form: FormData): Promise<Code> {
+  return acted(async () => {
+    const [household, country] = [text(form, 'household'), text(form, 'country')]
+    const [username, displayName] = [text(form, 'username'), text(form, 'displayName')]
+    return { ok: true, code: await server.startFor({ household, country, username, displayName }) }
+  })
+}
+
+export async function resetNow(_: unknown, form: FormData): Promise<Code> {
+  return acted(async () => ({ ok: true, code: await server.resetNow(text(form, 'user')) }))
+}
+
+export async function overrule(_: unknown, form: FormData): Promise<{ ok: true; done: true } | Refusing> {
+  return acted(async () => {
+    const what = text(form, 'what')
+    if (what !== 'off' && what !== 'take') throw new AccessDenied('no such step')
+    await server.overrule(text(form, 'user'), what)
+    return { ok: true, done: true }
+  })
+}
diff --git a/src/modules/access/server.ts b/src/modules/access/server.ts
new file mode 100644
index 0000000..9b8145f
--- /dev/null
+++ b/src/modules/access/server.ts
@@ -0,0 +1,215 @@
+import { db } from '@/db/client'
+import type { DB } from '@/db/types'
+import { sql, type Kysely } from 'kysely'
+import { DatabaseError } from 'pg'
+import 'server-only'
+import { AccessDenied, requireServerAdmin, type User } from './check'
+import { countries } from './countries'
+import { endResetsOf } from './credentials'
+import { SILENCE_TIME } from './request-outcome'
+import { allOrNothing, isAble, isId, openRequest, Refusal, writePeopleEvent } from './requests'
+import { ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
+import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
+import { cleanName, cleanUsername } from './username'
+
+// What a server admin does on the page Server: about people only. Nothing here reads a book, a document or an asset.
+
+/** A step against an admin that the admin can stop by objecting. */
+type Step = 'user_off' | 'role_take'
+
+/**
+ * The steps this server admin may overrule an objection to: stopped by one within the last 60 days, proposed by nobody of
+ * their own household, themself included, and not carried out since. It counts only while the user is of the household that
+ * the step was about.
+ */
+const objections = (on: Kysely<DB>, { householdId }: User) =>
+  on
+    .selectFrom('access_requests')
+    .innerJoin('users as proposer', 'proposer.id', 'proposer_user_id')
+    .innerJoin('users as subject', 'subject.id', 'subject_user_id')
+    .whereRef('subject.household_id', '=', 'access_requests.household_id')
+    .select(['subject_user_id', sql<Step>`access_requests.kind`.as('kind')])
+    .where('access_requests.kind', 'in', ['user_off', 'role_take'])
+    // Not by the outcome alone: one whose proposer was switched off meanwhile ends as `lapsed`, and the objection holds.
+    .where('objected_at', 'is not', null)
+    .where('outcome', '<>', 'done')
+    .where('closed_at', '>', new Date(Date.now() - SILENCE_TIME))
+    .where('proposer.household_id', '<>', householdId)
+    .where(({ not, exists, selectFrom }) =>
+      not(
+        exists(
+          selectFrom('access_requests as later')
+            .select('later.id')
+            .whereRef('later.kind', '=', 'access_requests.kind')
+            .whereRef('later.subject_user_id', '=', 'access_requests.subject_user_id')
+            .where('later.outcome', '=', 'done')
+            .whereRef('later.closed_at', '>', 'access_requests.closed_at')
+        )
+      )
+    )
+
+/** Every household with its users, by name. */
+export async function everyone() {
+  const admin = await requireServerAdmin()
+  const households = await db
+    .selectFrom('households')
+    .leftJoin('households as origin', 'origin.id', 'households.parent_id')
+    .select(['households.id', 'households.name', 'origin.name as from'])
+    .orderBy('households.name')
+    .orderBy('households.id')
+    .execute()
+  const users = await db
+    .selectFrom('users')
+    .select(['id', 'display_name as name', 'username', 'household_id', 'server_admin as serverAdmin'])
+    // The table allows these three only.
+    .select(sql<Role>`role`.as('role'))
+    .select(
+      sql<'on' | 'off' | 'new'>`case when switched_off_at is not null then 'off'
+        when password_hash is null then 'new' else 'on' end`.as('state')
+    )
+    .orderBy('display_name')
+    .orderBy('username')
+    .execute()
+  const objected = await objections(db, admin).execute()
+
+  return households.map((household) => {
+    const own = users
+      .filter(({ household_id }) => household_id === household.id)
+      .map(({ id, name, username, role, state, serverAdmin }) => {
+        const kinds = objected.filter(({ subject_user_id }) => subject_user_id === id).map(({ kind }) => kind)
+        return { id, name, username, role, state, serverAdmin, objected: [...new Set(kinds)] }
+      })
+    const on = own.filter(({ state }) => state !== 'off')
+    return { ...household, noAdmin: on.length > 0 && !on.some(({ role }) => role === 'admin'), users: own }
+  })
+}
+
+type NewHousehold = { household: string; country: string; username: string; displayName: string }
+
+/** Starts a household that comes from none, with its first user as its admin, and gives that user's setup code. */
+export async function startFor(typed: NewHousehold) {
+  const { id: actor } = await requireServerAdmin()
+  const { country } = typed
+  if (!countries.includes(country)) throw new AccessDenied('a country that is not offered')
+  const name = cleanName(typed.household)
+  const display_name = cleanName(typed.displayName)
+  if (!name || !display_name) throw new Refusal('taxpayers.nameLength')
+  const username = cleanUsername(typed.username)
+  if (!username) throw new Refusal('users.usernameInvalid')
+
+  const code = newSetupCode()
+  await allOrNothing('starting a household for a newcomer', async (trx) => {
+    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
+    if (taken) throw new Refusal('users.usernameTaken')
+    const { id: household } = await trx
+      .insertInto('households')
+      .values({ name, country })
+      .returning('id')
+      .executeTakeFirstOrThrow()
+    const setup = { setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() }
+    const { id: subject } = await trx
+      .insertInto('users')
+      .values({ username, display_name, household_id: household, role: 'admin', added_by: actor, ...setup })
+      .returning('id')
+      .executeTakeFirstOrThrow()
+      .catch((error) => {
+        const twice = error instanceof DatabaseError && error.constraint === 'users_username_key'
+        throw twice ? new Refusal('users.usernameTaken') : error
+      })
+    await writePeopleEvent(trx, { kind: 'household_started', actor, subject, detail: { household, from: null } })
+    await writePeopleEvent(trx, { kind: 'user_added', actor, subject, detail: { household } })
+  })
+  return code
+}
+
+/**
+ * Ends the sign-in of a user at once and gives a new setup code, as the command `reset` on the server does. Not for a user
+ * of the server admin's own household, themself included, nor for another server admin: the command does that.
+ */
+export async function resetNow(user: string) {
+  const { id: actor, householdId } = await requireServerAdmin()
+  if (!isId(user)) throw new AccessDenied('no id of a user')
+  const code = newSetupCode()
+  await allOrNothing('resetting a sign-in', async (trx) => {
+    const subject = await trx
+      .selectFrom('users')
+      .select(['id', 'household_id as household'])
+      .where('id', '=', user)
+      .where('id', '<>', actor)
+      .where('household_id', '<>', householdId)
+      .where('switched_off_at', 'is', null)
+      .where('server_admin', '=', false)
+      .forUpdate()
+      .executeTakeFirst()
+    if (!subject) throw new AccessDenied('no user whose sign-in a server admin resets')
+    const { id, household } = subject
+    await trx
+      .updateTable('users')
+      .set({
+        password_hash: null,
+        totp_secret: null,
+        totp_last_step: null,
+        setup_code_hash: hashSetupCode(code),
+        setup_code_expires_at: setupCodeExpiry(),
+      })
+      .where('id', '=', id)
+      .execute()
+    await trx.deleteFrom('sessions').where('user_id', '=', id).execute()
+    await trx.deleteFrom('sign_in_attempts').where('user_id', '=', id).execute()
+    await endResetsOf(trx, id, 'lapsed', actor)
+    await writePeopleEvent(trx, { kind: 'admin_reset', actor, subject: id, detail: { household } })
+  })
+  return code
+}
+
+/**
+ * Carries out at once the step against an admin that the admin stopped by objecting. It is a request like any other, which
+ * nobody is asked about, so the steps of `user_off` and `role_take` do the work.
+ */
+export async function overrule(user: string, what: 'off' | 'take') {
+  const admin = await requireServerAdmin()
+  const { id: actor } = admin
+  if (!isId(user)) throw new AccessDenied('no id of a user')
+  const kind: Step = what === 'off' ? 'user_off' : 'role_take'
+
+  await allOrNothing('overruling an objection', async (trx) => {
+    // The user's row first and then the household, in the order in which a proposal holds them.
+    const subject = await trx
+      .selectFrom('users')
+      .innerJoin('households', 'households.id', 'household_id')
+      .select([
+        'users.id',
+        'username',
+        'display_name as person',
+        'role',
+        'household_id',
+        'households.name as household',
+      ])
+      .where('users.id', '=', user)
+      .where(isAble)
+      .forNoKeyUpdate('users')
+      .executeTakeFirst()
+    if (subject?.role !== 'admin' || subject.household_id === admin.householdId)
+      throw new AccessDenied('no able admin of another household')
+    const { id, username, person, household_id: household } = subject
+    await lockHousehold(trx, household)
+    const objected = await objections(trx, admin)
+      .where('subject_user_id', '=', id)
+      .where('access_requests.kind', '=', kind)
+      .executeTakeFirst()
+    if (!objected) throw new AccessDenied('no objection of theirs to overrule')
+    if (what === 'take' && isOnlyAdmin(await ableUsersOf(trx, household), id)) throw new Refusal('role.lastAdmin')
+
+    const detail = { person, username, household: subject.household }
+    const about = { subject: id, household, detail, once: id }
+    // Not `proposeAgainst`, which refuses because of the objection, nor `propose`, which does not tell the request's id.
+    const made = await openRequest({ kind, proposer: actor, ...about, asked: [], adminDecides: true }, trx)
+    if (made.outcome !== 'done') throw new Refusal('requests.failed')
+    await writePeopleEvent(trx, {
+      kind: 'overruled',
+      actor,
+      subject: id,
+      detail: { household, kind, request: made.id },
+    })
+  })
+}
````

- [ ] **Step 4: Run the tests again, with the types and the lint**

Run: `npm test -- src/modules/access/server.test.ts`, `npm run typecheck` and `npm run lint`
Expected: all pass.

- [ ] **Step 5: Commit the files above, and no other**

```bash
git commit -m "feat: a server admin starts a household, resets a sign-in and overrules an objection (#65)"
```

### Task 3: The page Server, its forms, the menu and the notices

**Files:**
- Create: `src/modules/access/server-forms.tsx`
- Create: `src/app/(app)/server/page.tsx`
- Create: `messages/id/server.json`
- Create: `messages/en/server.json`
- Create: `messages/zh/server.json`
- Modify: `messages/id/account.json`
- Modify: `messages/id/people.json`
- Modify: `messages/id/common.json`
- Modify: `messages/en/account.json`
- Modify: `messages/en/people.json`
- Modify: `messages/en/common.json`
- Modify: `messages/zh/account.json`
- Modify: `messages/zh/people.json`
- Modify: `messages/zh/common.json`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `README.md`
- Modify: `docs/development.md`
- Modify: `docs/operations.md`
- Test: `src/app/(app)/server/server.test.tsx`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/helpers.ts`
- Test: `tests/e2e/shell.spec.ts`
- Test: `tests/e2e/server.spec.ts`

**Interfaces:**
- Depends: 1, 2
- Model: cheapest
- Consumes: `User.serverAdmin` from Task 1; `everyone`, the three actions and `byServer` from Task 2.
- Produces: the page `/server`; `StartForm` and `UserForms` of `server-forms.tsx`; `createUser({ serverAdmin })` of the browser tests.

The code was run before this plan was written. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/src/app/(app)/server/server.test.tsx b/src/app/(app)/server/server.test.tsx
new file mode 100644
index 0000000..94b8c42
--- /dev/null
+++ b/src/app/(app)/server/server.test.tsx
@@ -0,0 +1,132 @@
+import { db } from '@/db/client'
+import { resetDatabase } from '@/db/test-reset'
+import { loadMessages } from '@/i18n/messages'
+import { proposeRoleTake, proposeSwitch } from '@/modules/access/request-kinds'
+import { object } from '@/modules/access/requests'
+import { addAbleUser, addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
+import { NextIntlClientProvider } from 'next-intl'
+import { readFile } from 'node:fs/promises'
+import { renderToStaticMarkup } from 'react-dom/server'
+import { beforeEach, expect, test, vi } from 'vitest'
+import ServerPage from './page'
+
+vi.mock('next/headers', () => import('@/modules/access/test-support'))
+vi.mock('next/navigation', () => import('@/modules/access/test-support'))
+vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
+vi.mock('next-intl/server', () => import('@/i18n/test-support'))
+
+let own: string
+let household: string
+let ani: string
+let budi: string
+let joko: string
+
+// Ani is the server admin, of a household of her own.
+beforeEach(async () => {
+  await resetDatabase()
+  newBrowser()
+  own = await addHousehold()
+  await db.updateTable('households').set({ name: 'Rumah Ani' }).execute()
+  household = await addHousehold(own)
+  ani = await addAbleUser(own, { username: 'ani', display_name: 'Ani Contoh', server_admin: true })
+  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
+  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
+  await signInAs(ani)
+})
+
+const html = async () =>
+  renderToStaticMarkup(
+    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
+      {await ServerPage()}
+    </NextIntlClientProvider>
+  ).replaceAll('<!-- -->', '')
+const section = (page: string, name: string) => page.split(`<section aria-label="${name}"`)[1].split('</section>')[0]
+/** The names of the buttons in the row of a user. */
+const buttons = (page: string, username: string) => {
+  const row = page.split('<tr').find((one) => one.includes(`>${username}</td>`))!
+  return [...row.matchAll(/<button[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)
+}
+
+test('without the mark an admin and a member read that they have no access, and nobody is sent to sign in', async () => {
+  for (const user of [budi, joko]) {
+    await signInAs(user)
+    const page = await html()
+    expect(page).toContain('You do not have access.')
+    expect(page).not.toMatch(/<table|<form|Contoh/)
+  }
+  newBrowser()
+  await expect(ServerPage()).rejects.toThrow('redirect to /sign-in')
+})
+
+test('each household has its table, with where it comes from and whether it has an admin', async () => {
+  await addUser(household, { username: 'baru', role: 'reader' })
+  await addUser(household, { username: 'pergi', switched_off_at: new Date() })
+  await db.insertInto('households').values({ name: 'Rumah Kosong', country: 'ID' }).execute()
+  const page = await html()
+  expect(page).toContain('never their books, documents or assets')
+  expect(page).toContain('<option value="AU">Australia</option>')
+  expect(section(page, 'Rumah Ani')).not.toMatch(/comes from|No admin/)
+
+  const theirs = section(page, 'Rumah Contoh')
+  expect(theirs).toContain('comes from Rumah Ani')
+  expect(theirs).not.toContain('No admin')
+  for (const [username, role, state] of [
+    ['budi', 'Admin', 'Switched on'],
+    ['joko', 'Member, manages', 'Switched on'],
+    ['baru', 'Member, reads only', 'Not set up yet'],
+    ['pergi', 'Admin', 'Switched off'],
+  ])
+    expect(theirs).toMatch(new RegExp(`>${username}</td><td[^>]*>${role}</td><td[^>]*>${state}</td>`))
+
+  const empty = section(page, 'Rumah Kosong')
+  expect(empty).toContain('No users.')
+  expect(empty).not.toMatch(/<table|No admin/)
+
+  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+  expect(section(await html(), 'Rumah Contoh')).toContain('No admin')
+})
+
+test('each button stands only in the rows it is for', async () => {
+  await addUser(household, { username: 'baru' })
+  await addUser(household, { username: 'pergi', switched_off_at: new Date() })
+  await addAbleUser(household, { username: 'lain', server_admin: true })
+  await addAbleUser(own, { username: 'mira', role: 'reader' })
+  const before = await html()
+  expect(buttons(before, 'budi')).toEqual(['Reset the sign-in: Budi Contoh'])
+  expect(buttons(before, 'baru')).toHaveLength(1)
+  for (const username of ['ani', 'mira', 'pergi', 'lain'])
+    expect([username, buttons(before, username)]).toEqual([username, []])
+
+  const objectTo = async (propose: () => Promise<unknown>) => {
+    await signInAs(joko)
+    await propose()
+    await signInAs(budi)
+    const open = db.selectFrom('access_requests').select('id').where('closed_at', 'is', null)
+    await object((await open.executeTakeFirstOrThrow()).id)
+    await signInAs(ani)
+  }
+  await objectTo(() => proposeSwitch('budi', 'off'))
+  expect(buttons(await html(), 'budi')).toEqual([
+    'Reset the sign-in: Budi Contoh',
+    'Switch this admin off: Budi Contoh',
+  ])
+  await objectTo(() => proposeRoleTake('budi'))
+  expect(buttons(await html(), 'budi')).toEqual([
+    'Reset the sign-in: Budi Contoh',
+    'Switch this admin off: Budi Contoh',
+    'Take the admin role away: Budi Contoh',
+  ])
+
+  // Not of a member, nor in the server admin's own household.
+  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+  expect(buttons(await html(), 'budi')).toHaveLength(1)
+  await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
+  await db.updateTable('users').set({ household_id: household }).where('id', '=', ani).execute()
+  expect(buttons(await html(), 'budi')).toEqual([])
+})
+
+test('the page and what it reads import nothing of books, documents or assets', async () => {
+  const files = ['src/app/(app)/server/page.tsx', 'src/modules/access/server.ts', 'src/modules/access/server-forms.tsx']
+  for (const file of files)
+    expect(await readFile(file, 'utf8')).not.toMatch(/@\/modules\/(books|documents|assets|files|tax|assistant)/)
+})
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index 027ab85..13181be 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -20,6 +20,7 @@ import {
 } from './request-kinds'
 import { answer, object, settle } from './requests'
 import { setRole } from './roles'
+import { overrule, resetNow } from './server'
 import { handOver, nameSuccessor } from './succession'
 import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'
 
@@ -343,6 +344,43 @@ test('the bars: each when it has something to say, the one about being switched
   expect(bars.match(/bg-red-500/g)).toHaveLength(2)
 })
 
+test('a reset and an overruling by a server admin each have a red bar, for the person and for the household', async () => {
+  const ani = await addAbleUser(elsewhere, { display_name: 'Ani Contoh', server_admin: true })
+  const joko = await addAbleUser(household, { role: 'reader', display_name: 'Joko Contoh' })
+  await db.updateTable('users').set({ successor_user_id: ani }).where('household_id', '=', household).execute()
+  expect(await html(Notices())).toBe('')
+
+  await proposeRoleTake('siti')
+  await signInAs(siti)
+  await object((await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()).id)
+  await signInAs(ani)
+  await resetNow(joko)
+  await overrule(siti, 'take')
+  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', joko).execute()
+
+  const today = dayIn(0)
+  const barsOf = async (user: string) => {
+    await signInAs(user)
+    const bars = (await html(Notices())).matchAll(/<a [^>]*?class="([^"]*)"[^>]*?href="([^"]*)"[^>]*>([^<]*)/g)
+    return [...bars].filter(([, look]) => look.includes('bg-red-500')).map(([, , href, text]) => [href, text])
+  }
+  const reset = ['/account', `The sign-in of Joko Contoh was reset by Ani Contoh on ${today}.`]
+  const overruled = ['/households/people', `Ani Contoh overruled the objection of Siti Contoh on ${today}.`]
+  expect(await barsOf(budi)).toEqual([overruled, reset])
+  expect(await barsOf(joko)).toEqual([
+    overruled,
+    [
+      '/account',
+      `Your sign-in was reset by Ani Contoh on ${today}. If you did not ask for it, tell the people of your household.`,
+    ],
+  ])
+  expect(await barsOf(siti)).toEqual([
+    ['/households/people', `Ani Contoh overruled your objection on ${today}.`],
+    reset,
+  ])
+  expect(await barsOf(jauh)).toEqual([])
+})
+
 test('the page to start or join a household offers the countries by name', async () => {
   const page = await html(NewHouseholdPage())
   expect(page).toContain('<option value="AU">Australia</option>')
diff --git a/tests/e2e/helpers.ts b/tests/e2e/helpers.ts
index 369b81d..3fadcf3 100644
--- a/tests/e2e/helpers.ts
+++ b/tests/e2e/helpers.ts
@@ -8,8 +8,13 @@ const STEP = 30_000
 
 export type NewUser = { username: string; setupCode: string; household: string }
 
-/** A user with a setup code, in a household of their own unless one is given, and an admin unless a role is given. */
-export async function createUser(options: { household?: string; role?: string } = {}): Promise<NewUser> {
+/**
+ * A user with a setup code, in a household of their own unless one is given, an admin unless a role is given, and with the
+ * mark of the server only when `serverAdmin` is set.
+ */
+export async function createUser(
+  options: { household?: string; role?: string; serverAdmin?: boolean } = {}
+): Promise<NewUser> {
   const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
   await client.connect()
   try {
@@ -20,9 +25,17 @@ export async function createUser(options: { household?: string; role?: string }
     const username = `user-${randomBytes(4).toString('hex')}`
     const setupCode = newSetupCode()
     await client.query(
-      `insert into users (username, display_name, household_id, role, setup_code_hash, setup_code_expires_at)
-       values ($1, $1, $2, $3, $4, $5)`,
-      [username, household, options.role ?? 'admin', hashSetupCode(setupCode), setupCodeExpiry()]
+      `insert into users (username, display_name, household_id, role, server_admin, setup_code_hash,
+         setup_code_expires_at)
+       values ($1, $1, $2, $3, $4, $5, $6)`,
+      [
+        username,
+        household,
+        options.role ?? 'admin',
+        options.serverAdmin ?? false,
+        hashSetupCode(setupCode),
+        setupCodeExpiry(),
+      ]
     )
     return { username, setupCode, household }
   } finally {
diff --git a/tests/e2e/server.spec.ts b/tests/e2e/server.spec.ts
new file mode 100644
index 0000000..0631a2e
--- /dev/null
+++ b/tests/e2e/server.spec.ts
@@ -0,0 +1,110 @@
+import { expect, test } from '@playwright/test'
+import { createUser, setUpAndSignIn } from './helpers'
+
+test.setTimeout(180_000)
+
+test('a server admin resets a sign-in and reads the code, with which that user sets up again', async ({
+  page,
+  browser,
+}) => {
+  const user = await createUser()
+  const others = await browser.newContext()
+  const theirs = await others.newPage()
+  await setUpAndSignIn(theirs, user)
+
+  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
+  await page.goto('/server')
+  const row = page.getByRole('row').filter({ hasText: user.username })
+  await expect(row.getByRole('cell', { name: 'Aktif', exact: true })).toBeVisible()
+  const reset = row.getByRole('button', { name: 'Atur ulang masuk' })
+
+  await reset.click()
+  const question = page.getByRole('dialog')
+  await expect(question).toContainText(`Kata sandi dan autentikator ${user.username} dihapus sekarang`)
+  await question.getByRole('button', { name: 'Batal' }).click()
+  await expect(question).toHaveCount(0)
+  await expect(row.getByRole('status')).toHaveCount(0)
+
+  await reset.click()
+  await question.getByRole('button', { name: 'Lanjutkan' }).click()
+  await expect(row.getByRole('status')).toContainText(`Kode untuk ${user.username}:`)
+  await expect(question).toHaveCount(0)
+  await expect(reset).toBeFocused()
+  await expect(row.getByRole('cell', { name: 'Belum disiapkan' })).toBeVisible()
+  const setupCode = (await row.getByRole('status').innerText()).match(/\w{4}-\w{4}-\w{4}/)![0]
+
+  await theirs.goto('/')
+  await expect(theirs).toHaveURL('/sign-in')
+  await setUpAndSignIn(theirs, { ...user, setupCode })
+  await expect(theirs.getByRole('link', { name: 'Masuk Anda diatur ulang oleh' })).toBeVisible()
+  await others.close()
+})
+
+test('a server admin starts a household, and its first user comes in with the code', async ({ page, browser }) => {
+  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
+  await page.goto('/server')
+  const username = `user-${Date.now().toString(36)}`
+  const form = page.getByRole('form', { name: 'Rumah tangga baru' })
+  await form.getByLabel('Nama rumah tangga').fill('Rumah Baru Contoh')
+  await form.getByLabel('Nama pengguna').fill('s!')
+  await form.getByLabel('Nama', { exact: true }).fill('Tuti Contoh')
+  await form.getByRole('button', { name: 'Buat rumah tangga' }).click()
+  await expect(form.getByText('Nama pengguna harus 3 sampai 32 karakter')).toBeVisible()
+  await form.getByLabel('Nama pengguna').fill(username)
+  await form.getByRole('button', { name: 'Buat rumah tangga' }).click()
+  await expect(form.getByText('Kode untuk Tuti Contoh:')).toBeVisible()
+  const setupCode = (await form.getByText('Kode untuk Tuti Contoh:').innerText()).match(/\w{4}-\w{4}-\w{4}/)![0]
+  await expect(page.getByRole('row').filter({ hasText: username })).toContainText('Admin')
+
+  const others = await browser.newContext()
+  await setUpAndSignIn(await others.newPage(), { username, setupCode, household: '' })
+  await others.close()
+})
+
+test('a server admin overrules an objection, and the focus is not lost', async ({ page, browser }) => {
+  const admin = await createUser()
+  const member = await createUser({ household: admin.household, role: 'manager' })
+  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
+  const [theirs, other] = await Promise.all(contexts.map((context) => context.newPage()))
+  await setUpAndSignIn(theirs, admin)
+  await setUpAndSignIn(other, member)
+
+  await other.goto('/households/people')
+  const form = other.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
+  await form.getByLabel('Nama pengguna').fill(admin.username)
+  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
+  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
+  await theirs.goto('/households/requests')
+  await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
+  await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
+
+  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
+  await page.goto('/server')
+  // Nothing refers to this user, so the step deletes them and their row goes with the button that had the focus.
+  const row = page.getByRole('row').filter({ hasText: admin.username })
+  await row.getByRole('button', { name: 'Nonaktifkan admin ini' }).click()
+  await page.getByRole('dialog').getByRole('button', { name: 'Lanjutkan' }).click()
+  await expect(page.getByRole('dialog')).toHaveCount(0)
+  await expect(page.getByRole('button', { name: `Nonaktifkan admin ini: ${admin.username}` })).toHaveCount(0)
+  await expect(page.locator('body')).not.toBeFocused()
+
+  await other.goto('/')
+  await expect(other.getByRole('link', { name: `mengesampingkan keberatan ${admin.username}` })).toBeVisible()
+  for (const context of contexts) await context.close()
+})
+
+test('a member who opens the page is refused, and somebody not signed in is sent to sign in', async ({
+  page,
+  browser,
+}) => {
+  const nobody = await browser.newContext()
+  const theirs = await nobody.newPage()
+  await theirs.goto('/server')
+  await expect(theirs).toHaveURL('/sign-in')
+  await nobody.close()
+
+  await setUpAndSignIn(page, await createUser({ role: 'manager' }))
+  await page.goto('/server')
+  await expect(page.getByText('Anda tidak memiliki akses.')).toBeVisible()
+  await expect(page.getByRole('table')).toHaveCount(0)
+})
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index b208a4e..658aa09 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -33,6 +33,24 @@ test('starts in Indonesian and follows the language a member picks', async ({ pa
   await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
 })
 
+test('the menu of a server admin ends with the page Server', async ({ browser }) => {
+  // Of their own: the page of the other tests is signed in already.
+  const context = await browser.newContext()
+  const page = await context.newPage()
+  await setUpAndSignIn(page, await createUser({ role: 'reader', serverAdmin: true }))
+  await expect(entries(page)).toHaveText([
+    'Beranda',
+    'Rumah tangga',
+    'Pembukuan',
+    'Aset',
+    'Dokumen',
+    'Pajak',
+    'Asisten',
+    'Server',
+  ])
+  await context.close()
+})
+
 test('on a phone the menu button opens the navigation', async ({ page }) => {
   await page.setViewportSize({ width: 375, height: 812 })
   await page.goto('/')
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- "src/app/(app)/server" src/modules/access/people-pages.test.tsx src/i18n/messages.test.ts`
Expected: `server.test.tsx` does not load, because `./page` does not exist, and the new test of `people-pages.test.tsx` finds no red bar.

- [ ] **Step 3: Apply the code**

````diff
diff --git a/README.md b/README.md
index 92965e9..20488cd 100644
--- a/README.md
+++ b/README.md
@@ -4,7 +4,7 @@ Treasury is an accounting system for households: each household keeps separate b
 
 ## Parts
 
-- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin adds and switches off its members alone; a step against an admin, and every such step where no admin can act, needs approvals. Nobody is in charge of everyone.
+- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin adds and switches off its members alone; a step against an admin, and every such step where no admin can act, needs approvals. A server admin manages people for the whole server and never reads books by it.
 - **Access**: nobody sees another person's records unless that access was given, action by action.
 - **Books**: a chart of accounts, one journal form, and the balance sheet, profit and loss and cash-flow reports, per taxpayer, with a combined view for the household.
 - **Files**: documents photographed or uploaded and kept with the records they belong to.
diff --git a/docs/development.md b/docs/development.md
index 6ed2536..d6ef065 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -43,6 +43,7 @@ How to run treasury for real is in [operations.md](operations.md).
 | `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
 | `npm run db:reset` | Empties the development database and migrates it again |
 | `npm run admin -- reset --username <name>` | A new setup code for a user, at once, whoever could approve a reset; it ends their sessions and every reset that waits |
+| `npm run admin -- server-admin --username <name> [--off]` | Sets the mark of a server admin, or takes it |
 
 - The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
   that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
diff --git a/docs/operations.md b/docs/operations.md
index 1a04f56..45c1eca 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -66,7 +66,27 @@ ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scri
   --household "<name>" --country <two letters, such as ID> --username <user name> --display-name "<name>"
 ```
 
-Then see that treasury tells devices apart. On one device, signed out, sign in with a wrong password until it says that there
+This first user is a server admin too.
+
+### The server admins
+
+A server admin is a user like any other, with one more page, "Server". It shows every household and its users, never their
+books, documents or assets. There a server admin
+
+- starts a household for somebody who is in none yet, and tells its first user the setup code;
+- resets a sign-in at once, but not of anybody in their own household, themself included, nor of another server admin;
+- overrules an admin of another household who stopped a step by objecting to it.
+
+Every user of the household concerned sees a reset and an overruling above every page for 30 days, and all of it is in the
+audit log. This command gives the page to a user, and with `--off` at its end takes it away again:
+
+```bash
+ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts server-admin --username <user name>
+```
+
+### After the first sign-in
+
+See that treasury tells devices apart. On one device, signed out, sign in with a wrong password until it says that there
 were too many attempts; this ends by itself after 15 minutes. On another device the same user must still be able to sign in.
 When that one is locked too, Tailscale does not pass on who is asking, and anybody on the network could lock everybody out:
 report it before you enter anything real.
@@ -125,16 +145,18 @@ with them and make a new one. Then the user signs in to treasury on another devi
 
 When the authenticator was on the lost phone, their sign-in has to be reset. They ask for that themselves on the page
 `/sign-in/reset`. An admin of their household approves it; for an admin, and where no admin can act, the people related to
-them do. Then it can be used after 7 days. In an urgent case this prints a new setup code at once, and ends every sign-in of
-that user and every reset of theirs that waits:
+them do. Then it can be used after 7 days. In an urgent case a server admin resets it at once on the page "Server". The page
+resets nobody of the server admin's own household and no other server admin. For those, and when no server admin can sign in,
+this command does the same: it prints a new setup code, and ends every sign-in of that user and every reset of theirs that
+waits:
 
 ```bash
 ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts reset --username <user name>
 ```
 
-It asks nobody and works for every user who is not switched off. Whoever holds the code gets that user's sign-in, so use it
-only when the person asks you themselves in a way you can be sure of, face to face or by a voice you know, and tell them the
-code the same way.
+It asks nobody, works for every user who is not switched off, and no page tells anybody of it. Whoever holds the code gets
+that user's sign-in, so use it only when the person asks you themselves in a way you can be sure of, face to face or by a
+voice you know, and tell them the code the same way.
 
 **The page cannot be reached and Tailscale's volume or key is lost.** Nothing of treasury is lost. In this order:
 
@@ -192,6 +214,9 @@ After a power cut, run it again.
 After the update that brings the roles, each household's admin is whoever started it, and that admin sets the others under
 "Orang dan perubahan". Until then everybody else in the household manages.
 
+After the update that brings the page "Server", no user has it yet. Give it to whoever is to be a server admin with the
+command under [The server admins](#the-server-admins).
+
 **Going back to the version from before the last update.** The database from before is kept under the name
 `treasury_before` until the next update or restore. **Whatever was entered since the update is then no longer seen.**
 
diff --git a/messages/en/account.json b/messages/en/account.json
index c9b22cd..32aa512 100644
--- a/messages/en/account.json
+++ b/messages/en/account.json
@@ -15,7 +15,9 @@
     "codeWrong": "Wrong code. Ask the person themselves.",
     "code": "The code the person told you",
     "notice": "Somebody has asked to get into your account from another device. If it was not you, stop it.",
-    "stop": "Stop it"
+    "stop": "Stop it",
+    "byServer": "Your sign-in was reset by {by} on {date}. If you did not ask for it, tell the people of your household.",
+    "byServerOf": "The sign-in of {name} was reset by {by} on {date}."
   },
   "resetRequest": "{person} ({username}) cannot sign in. Talk to them, then type the code they tell you.",
   "account": {
diff --git a/messages/en/common.json b/messages/en/common.json
index 430b223..df93dfc 100644
--- a/messages/en/common.json
+++ b/messages/en/common.json
@@ -8,6 +8,7 @@
     "documents": "Documents",
     "tax": "Tax",
     "assistant": "Assistant",
+    "server": "Server",
     "open": "Open navigation",
     "close": "Close navigation"
   },
diff --git a/messages/en/people.json b/messages/en/people.json
index ecaf3d6..69c6fc4 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -66,7 +66,9 @@
     "nobody": "There is nobody yet who can approve this.",
     "notice": "{count, plural, one {# request waits} other {# requests wait}} for your answer.",
     "offNotice": "Somebody has asked to switch your account off.",
-    "roleNotice": "Somebody has asked to take your admin role away."
+    "roleNotice": "Somebody has asked to take your admin role away.",
+    "overruled": "{by} overruled your objection on {date}.",
+    "overruledOf": "{by} overruled the objection of {name} on {date}."
   },
   "kinds": {
     "user_add": "{proposer} wants to add {person} ({username}) to {household}.",
diff --git a/messages/en/server.json b/messages/en/server.json
new file mode 100644
index 0000000..fde6682
--- /dev/null
+++ b/messages/en/server.json
@@ -0,0 +1,34 @@
+{
+  "title": "Server",
+  "intro": "You are a server admin. Here you see every household and its users, never their books, documents or assets. Every step is written to the log.",
+  "from": "comes from {household}",
+  "noAdmin": "No admin",
+  "empty": "No users.",
+  "name": "Name",
+  "username": "User name",
+  "role": "Role",
+  "state": {
+    "label": "State",
+    "on": "Switched on",
+    "off": "Switched off",
+    "new": "Not set up yet"
+  },
+  "reset": "Reset the sign-in",
+  "resetConfirm": "The password and authenticator of {name} are removed now and all their sessions end. You get a setup code to tell the person yourself.",
+  "codeOnce": "Code for {name}: {code}. It is shown once and lasts 7 days. Tell it to the person yourself.",
+  "switchOff": "Switch this admin off",
+  "takeRole": "Take the admin role away",
+  "overruleConfirm": "{name} objected to this step. You overrule the objection: it takes effect now.",
+  "start": {
+    "title": "A new household",
+    "hint": "For somebody who is in no household yet. Its first user becomes its admin.",
+    "household": "Household name",
+    "country": "Country",
+    "username": "User name",
+    "displayName": "Name",
+    "submit": "Start the household"
+  },
+  "confirm": "Go on",
+  "cancel": "Cancel",
+  "done": "Done."
+}
diff --git a/messages/id/account.json b/messages/id/account.json
index e24185e..f28d753 100644
--- a/messages/id/account.json
+++ b/messages/id/account.json
@@ -15,7 +15,9 @@
     "codeWrong": "Kode salah. Tanyakan langsung kepada orangnya.",
     "code": "Kode yang disebutkan orang itu",
     "notice": "Ada yang meminta masuk ke akun Anda dari perangkat lain. Jika bukan Anda, hentikan.",
-    "stop": "Hentikan"
+    "stop": "Hentikan",
+    "byServer": "Masuk Anda diatur ulang oleh {by} pada {date}. Jika bukan Anda yang memintanya, beri tahu orang-orang di rumah tangga Anda.",
+    "byServerOf": "Masuk {name} diatur ulang oleh {by} pada {date}."
   },
   "resetRequest": "{person} ({username}) tidak bisa masuk. Bicaralah dengan orangnya, lalu ketik kode yang disebutkannya.",
   "account": {
diff --git a/messages/id/common.json b/messages/id/common.json
index 4a15e37..b9b9b72 100644
--- a/messages/id/common.json
+++ b/messages/id/common.json
@@ -8,6 +8,7 @@
     "documents": "Dokumen",
     "tax": "Pajak",
     "assistant": "Asisten",
+    "server": "Server",
     "open": "Buka navigasi",
     "close": "Tutup navigasi"
   },
diff --git a/messages/id/people.json b/messages/id/people.json
index 381de23..62ac389 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -66,7 +66,9 @@
     "nobody": "Belum ada orang yang dapat menyetujui ini.",
     "notice": "{count} permintaan menunggu jawaban Anda.",
     "offNotice": "Ada permintaan untuk menonaktifkan akun Anda.",
-    "roleNotice": "Seseorang meminta agar peran admin Anda dicabut."
+    "roleNotice": "Seseorang meminta agar peran admin Anda dicabut.",
+    "overruled": "{by} mengesampingkan keberatan Anda pada {date}.",
+    "overruledOf": "{by} mengesampingkan keberatan {name} pada {date}."
   },
   "kinds": {
     "user_add": "{proposer} ingin menambahkan {person} ({username}) ke {household}.",
diff --git a/messages/id/server.json b/messages/id/server.json
new file mode 100644
index 0000000..18ecd40
--- /dev/null
+++ b/messages/id/server.json
@@ -0,0 +1,34 @@
+{
+  "title": "Server",
+  "intro": "Anda admin server. Di sini Anda melihat semua rumah tangga dan penggunanya, tidak pernah pembukuan, dokumen, atau aset mereka. Setiap langkah dicatat.",
+  "from": "berasal dari {household}",
+  "noAdmin": "Tanpa admin",
+  "empty": "Tidak ada pengguna.",
+  "name": "Nama",
+  "username": "Nama pengguna",
+  "role": "Peran",
+  "state": {
+    "label": "Status",
+    "on": "Aktif",
+    "off": "Nonaktif",
+    "new": "Belum disiapkan"
+  },
+  "reset": "Atur ulang masuk",
+  "resetConfirm": "Kata sandi dan autentikator {name} dihapus sekarang, dan semua sesinya diakhiri. Anda mendapat kode penyiapan untuk disampaikan sendiri kepada orang itu.",
+  "codeOnce": "Kode untuk {name}: {code}. Hanya ditampilkan sekali dan berlaku 7 hari. Sampaikan sendiri kepada orang itu.",
+  "switchOff": "Nonaktifkan admin ini",
+  "takeRole": "Cabut peran admin",
+  "overruleConfirm": "{name} berkeberatan atas langkah ini. Anda mengesampingkan keberatan itu: langkah ini berlaku sekarang.",
+  "start": {
+    "title": "Rumah tangga baru",
+    "hint": "Untuk orang yang belum berada di rumah tangga mana pun. Pengguna pertamanya menjadi adminnya.",
+    "household": "Nama rumah tangga",
+    "country": "Negara",
+    "username": "Nama pengguna",
+    "displayName": "Nama",
+    "submit": "Buat rumah tangga"
+  },
+  "confirm": "Lanjutkan",
+  "cancel": "Batal",
+  "done": "Selesai."
+}
diff --git a/messages/zh/account.json b/messages/zh/account.json
index fb4f1c7..b558528 100644
--- a/messages/zh/account.json
+++ b/messages/zh/account.json
@@ -15,7 +15,9 @@
     "codeWrong": "代码错误。请直接向本人询问。",
     "code": "对方告诉您的代码",
     "notice": "有人从其他设备申请登录您的账户。如非本人，请立即终止。",
-    "stop": "终止"
+    "stop": "终止",
+    "byServer": "您的登录已于 {date} 由 {by} 重置。如果这不是您的要求，请告知您家庭的成员。",
+    "byServerOf": "{name} 的登录已于 {date} 由 {by} 重置。"
   },
   "resetRequest": "{person}（{username}）无法登录。请与本人联系，然后输入其告知的代码。",
   "account": {
diff --git a/messages/zh/common.json b/messages/zh/common.json
index ed1862d..d8c5c57 100644
--- a/messages/zh/common.json
+++ b/messages/zh/common.json
@@ -8,6 +8,7 @@
     "documents": "证件",
     "tax": "税务",
     "assistant": "助手",
+    "server": "服务器",
     "open": "打开导航",
     "close": "关闭导航"
   },
diff --git a/messages/zh/people.json b/messages/zh/people.json
index 5253de5..23de3d7 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -66,7 +66,9 @@
     "nobody": "目前没有人可以批准此事。",
     "notice": "有 {count} 个请求等待您的答复。",
     "offNotice": "有人请求停用您的账户。",
-    "roleNotice": "有人请求撤销您的管理员角色。"
+    "roleNotice": "有人请求撤销您的管理员角色。",
+    "overruled": "{by} 已于 {date} 否决了您的反对。",
+    "overruledOf": "{by} 已于 {date} 否决了 {name} 的反对。"
   },
   "kinds": {
     "user_add": "{proposer} 想将 {person}（{username}）加入 {household}。",
diff --git a/messages/zh/server.json b/messages/zh/server.json
new file mode 100644
index 0000000..6d47eed
--- /dev/null
+++ b/messages/zh/server.json
@@ -0,0 +1,34 @@
+{
+  "title": "服务器",
+  "intro": "您是服务器管理员。您在此可以看到所有家庭及其用户，但绝不会看到他们的账簿、文件或资产。每一步操作都会记入日志。",
+  "from": "来自 {household}",
+  "noAdmin": "没有管理员",
+  "empty": "没有用户。",
+  "name": "姓名",
+  "username": "用户名",
+  "role": "角色",
+  "state": {
+    "label": "状态",
+    "on": "已启用",
+    "off": "已停用",
+    "new": "尚未设置"
+  },
+  "reset": "重置登录",
+  "resetConfirm": "{name} 的密码和验证器将立即被移除，其所有会话也将结束。您会得到一个设置代码，请亲自告知此人。",
+  "codeOnce": "{name} 的代码：{code}。仅显示一次，有效期 7 天。请亲自告知此人。",
+  "switchOff": "停用此管理员",
+  "takeRole": "撤销管理员角色",
+  "overruleConfirm": "{name} 曾对此操作提出反对。您将否决该反对：操作立即生效。",
+  "start": {
+    "title": "新家庭",
+    "hint": "适用于尚未加入任何家庭的人。其第一位用户将成为管理员。",
+    "household": "家庭名称",
+    "country": "国家",
+    "username": "用户名",
+    "displayName": "姓名",
+    "submit": "创建家庭"
+  },
+  "confirm": "继续",
+  "cancel": "取消",
+  "done": "已完成。"
+}
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
index 33cf44e..82c0c55 100644
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -1,5 +1,5 @@
 import { NoticeBar } from '@/components/ui/notice-bar'
-import { lacksSuccessor, resetsToAnswer } from '@/modules/access/people-data'
+import { byServer, lacksSuccessor, resetsToAnswer } from '@/modules/access/people-data'
 import { openRequests } from '@/modules/access/requests'
 import { runningOut } from '@/modules/documents/documents'
 import { getTranslations } from 'next-intl/server'
@@ -15,10 +15,12 @@ export async function Notices() {
   const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
   const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
   const isToLoseRole = requests.some(({ role, kind }) => role === 'subject' && kind === 'role_take')
+  const served = await byServer()
   const isReminded = await lacksSuccessor()
   const documents = await getTranslations('documents')
   const ending = await runningOut()
-  if (!isReset && !isToGo && !isToLoseRole && count === 0 && !isReminded && ending === 0) return null
+  const isAnyRed = isReset || isToGo || isToLoseRole || served.length > 0
+  if (!isAnyRed && count === 0 && !isReminded && ending === 0) return null
 
   return (
     <div className="mb-8 space-y-2">
@@ -37,6 +39,17 @@ export async function Notices() {
           {t('requests.roleNotice')}
         </NoticeBar>
       )}
+      {served.map(({ kind, name, by, at: date, own }, index) =>
+        kind === 'admin_reset' ? (
+          <NoticeBar key={index} href="/account" red>
+            {own ? account('reset.byServer', { by, date }) : account('reset.byServerOf', { name, by, date })}
+          </NoticeBar>
+        ) : (
+          <NoticeBar key={index} href="/households/people" red>
+            {own ? t('requests.overruled', { by, date }) : t('requests.overruledOf', { name, by, date })}
+          </NoticeBar>
+        )
+      )}
       {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
       {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
       {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
diff --git a/src/app/(app)/layout.tsx b/src/app/(app)/layout.tsx
index a3e65ea..aae7379 100644
--- a/src/app/(app)/layout.tsx
+++ b/src/app/(app)/layout.tsx
@@ -22,6 +22,7 @@ export default async function AppLayout({ children, notices }: Props) {
         { href: '/documents', label: t('nav.documents') },
         { href: '/tax', label: t('nav.tax') },
         { href: '/assistant', label: t('nav.assistant') },
+        ...(user?.serverAdmin ? [{ href: '/server', label: t('nav.server') }] : []),
       ]}
     >
       <BackupNotice />
diff --git a/src/app/(app)/server/page.tsx b/src/app/(app)/server/page.tsx
new file mode 100644
index 0000000..682aceb
--- /dev/null
+++ b/src/app/(app)/server/page.tsx
@@ -0,0 +1,80 @@
+import { Badge } from '@/components/catalyst/badge'
+import { Subheading } from '@/components/catalyst/heading'
+import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
+import { Text } from '@/components/catalyst/text'
+import { Denied } from '@/components/ui/denied'
+import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
+import { countries } from '@/modules/access/countries'
+import { everyone } from '@/modules/access/server'
+import { StartForm, UserForms } from '@/modules/access/server-forms'
+import { getLocale, getTranslations } from 'next-intl/server'
+
+export default async function ServerPage() {
+  const user = await requireUser()
+  if (!user.serverAdmin) return <Denied />
+  const t = await getTranslations('server')
+  const people = await getTranslations('people')
+  const names = new Intl.DisplayNames(await getLocale(), { type: 'region' })
+  const households = await everyone()
+
+  return (
+    <>
+      <PageHeader title={t('title')} />
+      <div className="mt-8 space-y-10">
+        <Text>{t('intro')}</Text>
+        <section className="space-y-4">
+          <Subheading>{t('start.title')}</Subheading>
+          <Text>{t('start.hint')}</Text>
+          <StartForm countries={countries.map((code) => ({ code, name: names.of(code) ?? code }))} />
+        </section>
+        {households.map(({ id, name, from, noAdmin, users }) => (
+          <section key={id} aria-label={name} className="space-y-4">
+            <div className="flex flex-wrap items-center gap-2">
+              <Subheading>{name}</Subheading>
+              {noAdmin && <Badge color="amber">{t('noAdmin')}</Badge>}
+            </div>
+            {from !== null && <Text>{t('from', { household: from })}</Text>}
+            {users.length === 0 ? (
+              <Text>{t('empty')}</Text>
+            ) : (
+              <Table>
+                <TableHead>
+                  <TableRow>
+                    <TableHeader>{t('name')}</TableHeader>
+                    <TableHeader>{t('username')}</TableHeader>
+                    <TableHeader>{t('role')}</TableHeader>
+                    <TableHeader>{t('state.label')}</TableHeader>
+                    <TableHeader />
+                  </TableRow>
+                </TableHead>
+                <TableBody>
+                  {users.map((one) => {
+                    const isOther = id !== user.householdId
+                    const mayOverrule = isOther && one.state === 'on' && one.role === 'admin'
+                    const may = {
+                      reset: isOther && one.state !== 'off' && !one.serverAdmin,
+                      switchOff: mayOverrule && one.objected.includes('user_off'),
+                      takeRole: mayOverrule && one.objected.includes('role_take'),
+                    }
+                    return (
+                      <TableRow key={one.id}>
+                        <TableCell>{one.name}</TableCell>
+                        <TableCell>{one.username}</TableCell>
+                        <TableCell>{people(`role.${one.role}`)}</TableCell>
+                        <TableCell>{t(`state.${one.state}`)}</TableCell>
+                        <TableCell>
+                          <UserForms id={one.id} name={one.name} may={may} />
+                        </TableCell>
+                      </TableRow>
+                    )
+                  })}
+                </TableBody>
+              </Table>
+            )}
+          </section>
+        ))}
+      </div>
+    </>
+  )
+}
diff --git a/src/modules/access/server-forms.tsx b/src/modules/access/server-forms.tsx
new file mode 100644
index 0000000..f543a0a
--- /dev/null
+++ b/src/modules/access/server-forms.tsx
@@ -0,0 +1,179 @@
+'use client'
+
+import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
+import { Button } from '@/components/catalyst/button'
+import { Field, Label } from '@/components/catalyst/fieldset'
+import { Input } from '@/components/catalyst/input'
+import { Select } from '@/components/catalyst/select'
+import { Text } from '@/components/catalyst/text'
+import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
+import { useTranslations } from 'next-intl'
+import { useEffect, useRef, useState } from 'react'
+import { PeopleAnswerText, usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'
+import { overrule, resetNow, startHouseholdFor } from './server-actions'
+
+export function StartForm({ countries }: { countries: { code: string; name: string }[] }) {
+  const t = useTranslations('server')
+  // With the name that was typed for it: the fields are empty once the answer is there.
+  const [made, setMade] = useState<{ name: string; code: string } | null>(null)
+  const start: PeopleAction = async (previous, form) => {
+    const answer = await startHouseholdFor(previous, form)
+    if (answer.ok) setMade({ name: String(form.get('displayName')), code: answer.code })
+    return answer
+  }
+  const { answer, typed, submit, pending } = usePeopleForm(start)
+
+  return (
+    <form action={submit} aria-label={t('start.title')} className="max-w-md space-y-6">
+      <Field>
+        <Label>{t('start.household')}</Label>
+        <Input name="household" defaultValue={typed.household} autoComplete="off" required />
+      </Field>
+      <Field>
+        <Label>{t('start.country')}</Label>
+        {/* The key: React does not put a select back to a new default value. */}
+        <Select key={typed.country} name="country" defaultValue={typed.country}>
+          {countries.map(({ code, name }) => (
+            <option key={code} value={code}>
+              {name}
+            </option>
+          ))}
+        </Select>
+      </Field>
+      <Field>
+        <Label>{t('start.username')}</Label>
+        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
+      </Field>
+      <Field>
+        <Label>{t('start.displayName')}</Label>
+        <Input name="displayName" defaultValue={typed.displayName} autoComplete="off" required />
+      </Field>
+      <PeopleAnswerText answer={answer} />
+      <div role="status" className="empty:hidden">
+        {made && <Text>{t('codeOnce', made)}</Text>}
+      </div>
+      <PendingButton pending={pending}>{t('start.submit')}</PendingButton>
+    </form>
+  )
+}
+
+type UserProps = { id: string; name: string; may: { reset: boolean; switchOff: boolean; takeRole: boolean } }
+
+/** The buttons of one user, and what the newest of them answered: it stays while the answer changes the buttons. */
+export function UserForms({ id, name, may }: UserProps) {
+  const t = useTranslations('server')
+  const people = useTranslations('people')
+  const access = useTranslations('access')
+  const [answer, setAnswer] = useState<PeopleAnswer | null>(null)
+  const place = useRef<HTMLDivElement>(null)
+
+  const refusal = answer && !answer.ok ? answer.error : undefined
+  const about = { user: id, name, told: setAnswer, place }
+  return (
+    <div className="space-y-2 whitespace-normal">
+      <div className="flex flex-wrap gap-2 empty:hidden">
+        {may.reset && (
+          <AskFirst {...about} action={resetNow} button={t('reset')} question={t('resetConfirm', { name })} />
+        )}
+        {may.switchOff && (
+          <AskFirst
+            {...about}
+            action={overrule}
+            what="off"
+            button={t('switchOff')}
+            question={t('overruleConfirm', { name })}
+          />
+        )}
+        {may.takeRole && (
+          <AskFirst
+            {...about}
+            action={overrule}
+            what="take"
+            button={t('takeRole')}
+            question={t('overruleConfirm', { name })}
+          />
+        )}
+      </div>
+      <FormError text={refusal && (refusal === 'denied' ? access(refusal) : people(refusal))} />
+      <div ref={place} role="status" tabIndex={-1} className="empty:hidden">
+        {answer?.ok && <Text>{answer.code ? t('codeOnce', { name, code: answer.code }) : t('done')}</Text>}
+      </div>
+    </div>
+  )
+}
+
+type AskProps = {
+  action: PeopleAction
+  user: string
+  name: string
+  what?: 'off' | 'take'
+  button: string
+  question: string
+  told: (answer: PeopleAnswer) => void
+  /** Where the answer shows. */
+  place: React.RefObject<HTMLDivElement | null>
+}
+
+/** A button that sends its form only after asking once more, and leaves the answer to the row. */
+function AskFirst({ button, question, told, place, ...form }: AskProps) {
+  const [asking, setAsking] = useState(false)
+  const done = useRef(false)
+
+  // The answer may take this button away, and the dialog then has nothing to give the focus back to.
+  useEffect(
+    () => () => {
+      if (!done.current || document.activeElement !== document.body) return
+      // After the dialog's own hand-back.
+      setTimeout(() => {
+        const heading = document.querySelector<HTMLElement>('main h1')
+        heading?.setAttribute('tabindex', '-1')
+        ;(place.current ?? heading)?.focus()
+      })
+    },
+    [place]
+  )
+
+  return (
+    <>
+      <Button type="button" outline onClick={() => setAsking(true)} aria-label={`${button}: ${form.name}`}>
+        {button}
+      </Button>
+      <Alert open={asking} onClose={setAsking}>
+        <Question
+          {...form}
+          question={question}
+          cancel={() => setAsking(false)}
+          told={(answer) => {
+            done.current = answer.ok
+            told(answer)
+            setAsking(false)
+          }}
+        />
+      </Alert>
+    </>
+  )
+}
+
+type QuestionProps = Pick<AskProps, 'action' | 'user' | 'what' | 'question' | 'told'> & { cancel: () => void }
+
+function Question({ action, user, what, question, told, cancel }: QuestionProps) {
+  const t = useTranslations('server')
+  const { submit, pending } = usePeopleForm(action, undefined, told)
+
+  return (
+    <form action={submit}>
+      <input type="hidden" name="user" value={user} />
+      {what && <input type="hidden" name="what" value={what} />}
+      <AlertTitle>{question}</AlertTitle>
+      <AlertActions>
+        <Button type="button" plain onClick={cancel}>
+          {t('cancel')}
+        </Button>
+        <PendingButton color="red" pending={pending}>
+          {t('confirm')}
+        </PendingButton>
+      </AlertActions>
+    </form>
+  )
+}
````

- [ ] **Step 4: Run the tests again, with the types and the lint**

Run: `npm test -- "src/app/(app)/server" src/modules/access/people-pages.test.tsx src/i18n/messages.test.ts`, `npm run typecheck` and `npm run lint`
Expected: all pass.

Run `npm run test:e2e -- server.spec.ts shell.spec.ts`; every test passes.

- [ ] **Step 5: Commit the files above, and no other**

```bash
git commit -m "feat: the page Server, and the notices of what a server admin did (#65)"
```

## Sweep

From review #1 at c93645b and amendment 5 of the spec.

### Task 4: The command, the notice of a reset and the circuit's line

**Files:**
- Modify: `scripts/admin.ts`
- Modify: `src/modules/access/server.ts`
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/modules/access/requests.ts`
- Modify: `docs/circuit/sectors/access.md`
- Test: `scripts/admin.test.ts`
- Test: `src/modules/access/server.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: cheapest
- Consumes: `serverAdmin` and `run` of `scripts/admin.ts` from Task 1; `resetNow`, `overrule`, `everyone` and `byServer()` from Task 2.
- Produces: nothing another file sees. `byServer()` gives the same fields.

The code was run before this plan was written. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index b68eb89..a6d8a6b 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -97,6 +97,8 @@ test.each([
   ['no command', [], 'usage:'],
   ['server-admin without a user', ['server-admin', '--off'], 'missing'],
   ['an unknown option', ['reset', '--user', 'budi'], '--user'],
+  ['--off for init', ['init', '--off'], '--off belongs to server-admin'],
+  ['--off for reset', ['reset', '--username', 'budi', '--off'], '--off belongs to server-admin'],
 ])('refuses %s', async (_, args, reason) => {
   const { status, stderr } = await admin(...args)
   expect(status).toBe(1)
diff --git a/src/modules/access/server.test.ts b/src/modules/access/server.test.ts
index c419530..55b156b 100644
--- a/src/modules/access/server.test.ts
+++ b/src/modules/access/server.test.ts
@@ -10,7 +10,15 @@ import { object } from './requests'
 import { everyone, overrule, resetNow, startFor } from './server'
 import * as actions from './server-actions'
 import { finishSetup } from './sign-in'
-import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
+import {
+  addAbleUser,
+  addHousehold,
+  addTaxpayerOf,
+  addUser,
+  connectionsWait,
+  newBrowser,
+  signInAs,
+} from './test-support'
 import { codeAt, newKey, stepAt, toBase32 } from './totp'
 
 vi.mock('next/headers', () => import('./test-support'))
@@ -65,11 +73,15 @@ const finish = (username: string, setupCode: string) => {
   return finishSetup(null, form)
 }
 
-/** A step against a user which the proposer asked for and the user stopped so many days ago. Ani is signed in after it. */
-async function objected(subject: string, what: 'off' | 'take', { proposer = joko, days = 0 } = {}) {
+/**
+ * A step against a user which the proposer asked for and the user stopped so many days ago. `gone`: the proposer was
+ * switched off in between. Ani is signed in after it.
+ */
+async function objected(subject: string, what: 'off' | 'take', { proposer = joko, days = 0, gone = false } = {}) {
   const { username } = (await user(subject))!
   await signInAs(proposer)
   await (what === 'off' ? proposeSwitch(username, 'off') : proposeRoleTake(username))
+  if (gone) await change(proposer, { switched_off_at: new Date() })
   await signInAs(subject)
   const { id } = (await requests()).find(({ closed_at }) => !closed_at)!
   await object(id)
@@ -271,15 +283,19 @@ test('a reset clears the sign-in, ends the sessions and the resets, and gives a
   expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
   expect(await requests()).toMatchObject([{ id: request_id, outcome: 'lapsed' }])
   expect((await db.selectFrom('access_resets').select('ended_at').executeTakeFirstOrThrow()).ended_at).not.toBeNull()
-  expect(await events('admin_reset')).toEqual([['admin_reset', ani, budi, { household }]])
+  expect(await events('admin_reset')).toEqual([
+    ['admin_reset', ani, budi, { household, person: 'Budi Contoh', by: 'Ani Contoh' }],
+  ])
   expect(JSON.stringify(await db.selectFrom('access_events').selectAll().execute())).not.toContain(code)
   await expect(finish('budi', code)).rejects.toThrow('redirect to /')
 })
 
 test('a new code for a user who never set up is a reset like any other', async () => {
-  const baru = await addUser(household, { username: 'baru', added_by: budi })
+  const baru = await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', added_by: budi })
   const code = await resetNow(baru)
-  expect(await events('admin_reset')).toEqual([['admin_reset', ani, baru, { household }]])
+  expect(await events('admin_reset')).toEqual([
+    ['admin_reset', ani, baru, { household, person: 'Tuti Contoh', by: 'Ani Contoh' }],
+  ])
   await signInAs(budi)
   expect(await byServer()).toHaveLength(1)
   await expect(finish('baru', code)).rejects.toThrow('redirect to /')
@@ -323,6 +339,30 @@ test('an overruling takes the admin role at once, by a request that is made and
   await expect(overrule(budi, 'take')).rejects.toThrow(AccessDenied)
 })
 
+test('an objection counts also when its proposer was switched off before it, and the request lapsed', async () => {
+  await objected(budi, 'take', { gone: true })
+  expect(await requests()).toMatchObject([{ outcome: 'lapsed' }])
+  const users = (await everyone()).flatMap(({ users }) => users)
+  expect(users.find(({ id }) => id === budi)!.objected).toEqual(['role_take'])
+  await overrule(budi, 'take')
+  expect((await user(budi))!.role).toBe('manager')
+})
+
+test('a server admin who is switched off while an overruling waits changes nothing', async () => {
+  await objected(budi, 'take')
+  const { waiting } = await db.transaction().execute(async (trx) => {
+    await trx.selectFrom('users').select('id').where('id', '=', budi).forUpdate().execute()
+    const waiting = overrule(budi, 'take').catch((error: unknown) => error)
+    await connectionsWait(1)
+    await change(ani, { switched_off_at: new Date() })
+    return { waiting }
+  })
+  expect(await waiting).toMatchObject(key('requests.failed'))
+  expect((await user(budi))!.role).toBe('admin')
+  expect(await requests()).toHaveLength(1)
+  expect(await events('overruled')).toEqual([])
+})
+
 test('an overruling switches an admin off at once, and the heir follows the only one', async () => {
   await change(siti, { role: 'manager' })
   await change(budi, { successor_user_id: joko })
@@ -477,17 +517,19 @@ describe('what a server admin did is told', () => {
     ])
   })
 
-  test('but not the reset by the command on the server, nor one whose user is gone', async () => {
+  test.each([
+    ['person who was reset', () => joko],
+    ['server admin', () => ani],
+  ])('to the household with both names, also when the %s is deleted', async (_, gone) => {
+    await resetNow(joko)
+    await db.deleteFrom('users').where('id', '=', gone()).execute()
+    expect(await told(siti)).toEqual([
+      { kind: 'admin_reset', name: 'Joko Contoh', by: 'Ani Contoh', at: today, own: false },
+    ])
+  })
+
+  test('but not the reset by the command on the server', async () => {
     await db.insertInto('access_events').values({ kind: 'admin_reset', subject_user_id: budi }).execute()
-    const detail = JSON.stringify({ household })
-    const gone = { kind: 'admin_reset', detail }
-    await db
-      .insertInto('access_events')
-      .values([
-        { ...gone, actor_user_id: ani, subject_user_id: randomUUID() },
-        { ...gone, actor_user_id: randomUUID(), subject_user_id: siti },
-      ])
-      .execute()
     for (const id of [budi, siti]) expect(await told(id)).toEqual([])
   })
 })
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- scripts/admin.test.ts src/modules/access/server.test.ts`
Expected: these fail, each on an assertion: `--off for init` and `--off for reset`; the two tests of a reset whose event now holds the names; the two of `to the household with both names`. The two new tests of an overruling pass already, because their code is right; prove each by a change of `server.ts` that is put back at once:

- `.where('outcome', '<>', 'done')` in `objections` becomes `.where('outcome', '=', 'objected')`: `an objection counts also when its proposer was switched off before it` fails.
- The line `if (made.outcome !== 'done') throw new Refusal('requests.failed')` is removed: `a server admin who is switched off while an overruling waits changes nothing` fails.

After each, `git diff --exit-code -- src/modules/access/server.ts` shows nothing.

- [ ] **Step 3: Apply the code and the circuit's line**

````diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
index 25899a7..4a88e91 100644
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -45,4 +45,4 @@ Users, sign-in, households, taxpayers, and who may do what.
 - A request whose `admin_decides` is set is decided by an admin's answer alone, and at once when nobody is asked, as the server admin's overruling is; the mark is set when the request is made and never changed. (#64, #65)
 - The mark `users.server_admin` is asked only by `requireServerAdmin`; the permission check of `decide.ts` does not know it, so it opens no book, document or asset. (#65)
 - Taking the admin role away is the request kind `role_take`. (#64)
-- The setup code of a new user is made by whoever added them or by any admin, of the user's household only. When somebody leaves a household or is switched off, the codes of all its users who have not set up are cleared. (#64)
+- The setup code of a new user is made by whoever added them or by any admin, of the user's household only; and by a server admin on the page Server, for the first user of a household they start and, as a reset, for a user of any household but their own. When somebody leaves a household or is switched off, the codes of all its users who have not set up are cleared. (#64, #65)
diff --git a/scripts/admin.ts b/scripts/admin.ts
index 57dffd3..c94d798 100644
--- a/scripts/admin.ts
+++ b/scripts/admin.ts
@@ -105,6 +105,7 @@ async function run() {
   })
   const command = positionals.length === 1 && { init, reset, 'server-admin': serverAdmin }[positionals[0]]
   if (!command) throw new Error(USAGE)
+  if (values.off && command !== serverAdmin) throw new Error(`--off belongs to server-admin\n${USAGE}`)
   if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
 
   const client = await connect(process.env.DATABASE_URL)
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index 783d07b..faa0520 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -59,21 +59,28 @@ export async function resetsToAnswer() {
 
 /**
  * What server admins did in the last 30 days to the signed-in user or in their household, newest first. The command on the
- * server has no actor and is not told. A user whom an overruling deleted has their name from its request.
+ * server has no actor and is not told. Somebody who is deleted has their name from the event, or from the request of an
+ * overruling.
  */
 export async function byServer() {
   const { id, householdId } = await requireUser()
   const rows = await db
     .selectFrom('access_events')
-    .innerJoin('users as actor', 'actor.id', 'actor_user_id')
+    .leftJoin('users as actor', 'actor.id', 'actor_user_id')
     .leftJoin('users as subject', 'subject.id', 'access_events.subject_user_id')
     .leftJoin('access_requests', (join) =>
       join.on(sql`access_requests.id`, '=', sql`(access_events.detail ->> 'request')::uuid`)
     )
-    .select(['at', 'access_events.subject_user_id', 'actor.display_name as by'])
+    .select(['at', 'access_events.subject_user_id'])
     .select(sql<'admin_reset' | 'overruled'>`access_events.kind`.as('kind'))
-    .select(sql<string | null>`coalesce(subject.display_name, access_requests.detail ->> 'person')`.as('name'))
+    .select(sql<string>`coalesce(actor.display_name, access_events.detail ->> 'by')`.as('by'))
+    .select(
+      sql<string>`coalesce(subject.display_name, access_requests.detail ->> 'person', access_events.detail ->> 'person')`.as(
+        'name'
+      )
+    )
     .where('access_events.kind', 'in', ['admin_reset', 'overruled'])
+    .where('actor_user_id', 'is not', null)
     .where('at', '>', sql<Date>`now() - interval '30 days'`)
     .where((eb) =>
       eb.or([
@@ -83,9 +90,13 @@ export async function byServer() {
     )
     .orderBy('access_events.id', 'desc')
     .execute()
-  return rows.flatMap(({ kind, name, by, at, subject_user_id }) =>
-    name === null ? [] : [{ kind, name, by, at: dayOf(at), own: subject_user_id === id }]
-  )
+  return rows.map(({ kind, name, by, at, subject_user_id }) => ({
+    kind,
+    name,
+    by,
+    at: dayOf(at),
+    own: subject_user_id === id,
+  }))
 }
 
 /** What the page to hand a taxpayer over shows its keeper; null for anyone else. */
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index f50001d..081e923 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -73,7 +73,7 @@ type PeopleEvent = {
   /** Null when time caused it. */
   actor: string | null
   subject?: string | null
-  /** Ids only: never a name or a code. */
+  /** Ids only, never a name or a code; `admin_reset` alone holds the two display names, for its notice. */
   detail?: JsonObject
 }
 
diff --git a/src/modules/access/server.ts b/src/modules/access/server.ts
index 4765475..becc03e 100644
--- a/src/modules/access/server.ts
+++ b/src/modules/access/server.ts
@@ -127,13 +127,13 @@ export async function startFor(typed: NewHousehold) {
  * of the server admin's own household, themself included, nor for another server admin: the command does that.
  */
 export async function resetNow(user: string) {
-  const { id: actor, householdId } = await requireServerAdmin()
+  const { id: actor, displayName: by, householdId } = await requireServerAdmin()
   if (!isId(user)) throw new AccessDenied('no id of a user')
   const code = newSetupCode()
   await allOrNothing('resetting a sign-in', async (trx) => {
     const subject = await trx
       .selectFrom('users')
-      .select(['id', 'household_id as household'])
+      .select(['id', 'display_name as person', 'household_id as household'])
       .where('id', '=', user)
       .where('id', '<>', actor)
       .where('household_id', '<>', householdId)
@@ -142,7 +142,7 @@ export async function resetNow(user: string) {
       .forUpdate()
       .executeTakeFirst()
     if (!subject) throw new AccessDenied('no user whose sign-in a server admin resets')
-    const { id, household } = subject
+    const { id, person, household } = subject
     await trx
       .updateTable('users')
       .set({
@@ -157,7 +157,8 @@ export async function resetNow(user: string) {
     await trx.deleteFrom('sessions').where('user_id', '=', id).execute()
     await trx.deleteFrom('sign_in_attempts').where('user_id', '=', id).execute()
     await endResetsOf(trx, id, 'lapsed', actor)
-    await writePeopleEvent(trx, { kind: 'admin_reset', actor, subject: id, detail: { household } })
+    // The names too: the household is told for 30 days, also when one of the two is deleted meanwhile.
+    await writePeopleEvent(trx, { kind: 'admin_reset', actor, subject: id, detail: { household, person, by } })
   })
   return code
 }
````

- [ ] **Step 4: Run the tests again, with the types and the lint**

Run: `npm test -- scripts/admin.test.ts src/modules/access`, `npm run typecheck` and `npm run lint`
Expected: all pass.

- [ ] **Step 5: Commit the files above, and no other**

```bash
git commit -m "fix: the notice of a reset outlives its two users, and --off is for server-admin only (#65)"
```

### Task 5: Tests of the page Server that can fail

**Files:**
- Test: `src/app/(app)/server/server.test.tsx`
- Test: `tests/e2e/server.spec.ts`

**Interfaces:**
- Depends: 3, 4
- Model: cheapest
- Consumes: the page of Task 3, and the functions of Task 4 as they are then.
- Produces: nothing.

The code was run before this plan was written. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests**

````diff
diff --git a/src/app/(app)/server/server.test.tsx b/src/app/(app)/server/server.test.tsx
index 94b8c42..9388137 100644
--- a/src/app/(app)/server/server.test.tsx
+++ b/src/app/(app)/server/server.test.tsx
@@ -47,7 +47,7 @@ const buttons = (page: string, username: string) => {
   return [...row.matchAll(/<button[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)
 }
 
-test('without the mark an admin and a member read that they have no access, and nobody is sent to sign in', async () => {
+test('without the mark an admin and a member read that they have no access, and a visitor is sent to sign in', async () => {
   for (const user of [budi, joko]) {
     await signInAs(user)
     const page = await html()
@@ -117,7 +117,10 @@ test('each button stands only in the rows it is for', async () => {
     'Take the admin role away: Budi Contoh',
   ])
 
-  // Not of a member, nor in the server admin's own household.
+  // Not of one who cannot sign in, nor of a member, nor in the server admin's own household.
+  await db.updateTable('users').set({ password_hash: null }).where('id', '=', budi).execute()
+  expect(buttons(await html(), 'budi')).toEqual(['Reset the sign-in: Budi Contoh'])
+  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', budi).execute()
   await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
   expect(buttons(await html(), 'budi')).toHaveLength(1)
   await db.updateTable('users').set({ role: 'admin' }).where('id', '=', budi).execute()
diff --git a/tests/e2e/server.spec.ts b/tests/e2e/server.spec.ts
index 0631a2e..6d35653 100644
--- a/tests/e2e/server.spec.ts
+++ b/tests/e2e/server.spec.ts
@@ -61,37 +61,43 @@ test('a server admin starts a household, and its first user comes in with the co
   await others.close()
 })
 
-test('a server admin overrules an objection, and the focus is not lost', async ({ page, browser }) => {
-  const admin = await createUser()
-  const member = await createUser({ household: admin.household, role: 'manager' })
-  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
-  const [theirs, other] = await Promise.all(contexts.map((context) => context.newPage()))
-  await setUpAndSignIn(theirs, admin)
-  await setUpAndSignIn(other, member)
+for (const { step, button, rowStays } of [
+  // Nothing refers to this user, so the step deletes them and their row goes with the button that had the focus.
+  { step: 'Nonaktifkan', button: 'Nonaktifkan admin ini', rowStays: false },
+  { step: 'Cabut peran admin', button: 'Cabut peran admin', rowStays: true },
+])
+  test(`a server admin overrules an objection to "${step}", and the focus is not lost`, async ({ page, browser }) => {
+    const admin = await createUser()
+    // An admin as well: the role of the only one is not taken.
+    const mate = await createUser({ household: admin.household })
+    const contexts = await Promise.all([browser.newContext(), browser.newContext()])
+    const [theirs, other] = await Promise.all(contexts.map((context) => context.newPage()))
+    await setUpAndSignIn(theirs, admin)
+    await setUpAndSignIn(other, mate)
 
-  await other.goto('/households/people')
-  const form = other.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
-  await form.getByLabel('Nama pengguna').fill(admin.username)
-  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
-  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
-  await theirs.goto('/households/requests')
-  await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
-  await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
+    await other.goto('/households/people')
+    const form = other.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
+    await form.getByLabel('Nama pengguna').fill(admin.username)
+    await form.getByRole('button', { name: step, exact: true }).click()
+    await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
+    await theirs.goto('/households/requests')
+    await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
+    await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
 
-  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
-  await page.goto('/server')
-  // Nothing refers to this user, so the step deletes them and their row goes with the button that had the focus.
-  const row = page.getByRole('row').filter({ hasText: admin.username })
-  await row.getByRole('button', { name: 'Nonaktifkan admin ini' }).click()
-  await page.getByRole('dialog').getByRole('button', { name: 'Lanjutkan' }).click()
-  await expect(page.getByRole('dialog')).toHaveCount(0)
-  await expect(page.getByRole('button', { name: `Nonaktifkan admin ini: ${admin.username}` })).toHaveCount(0)
-  await expect(page.locator('body')).not.toBeFocused()
+    await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
+    await page.goto('/server')
+    const row = page.getByRole('row').filter({ hasText: admin.username })
+    await row.getByRole('button', { name: button }).click()
+    await page.getByRole('dialog').getByRole('button', { name: 'Lanjutkan' }).click()
+    await expect(page.getByRole('dialog')).toHaveCount(0)
+    await expect(page.getByRole('button', { name: `${button}: ${admin.username}` })).toHaveCount(0)
+    await expect(row).toHaveCount(rowStays ? 1 : 0)
+    await expect(rowStays ? row.getByRole('status') : page.getByRole('heading', { level: 1 })).toBeFocused()
 
-  await other.goto('/')
-  await expect(other.getByRole('link', { name: `mengesampingkan keberatan ${admin.username}` })).toBeVisible()
-  for (const context of contexts) await context.close()
-})
+    await other.goto('/')
+    await expect(other.getByRole('link', { name: `mengesampingkan keberatan ${admin.username}` })).toBeVisible()
+    for (const context of contexts) await context.close()
+  })
 
 test('a member who opens the page is refused, and somebody not signed in is sent to sign in', async ({
   page,
````

- [ ] **Step 2: Prove that they can fail**

The code they test is right already, so break it for a moment, run, quote the failing assertion, and put it back; `git diff --exit-code -- "src/app/(app)/server/page.tsx" src/modules/access/server-forms.tsx` shows nothing after each.

- In `src/app/(app)/server/page.tsx` remove `one.state === 'on' && ` from `mayOverrule`. Run `npm test -- "src/app/(app)/server"`: `each button stands only in the rows it is for` fails with three buttons in place of one.
- In `src/modules/access/server-forms.tsx` remove the line `;(place.current ?? heading)?.focus()`. Run `npm run test:e2e -- server.spec.ts`: both tests `a server admin overrules an objection to …` fail at `toBeFocused`.

- [ ] **Step 3: Run the tests on the code as it is, with the types and the lint**

Run: `npm test -- "src/app/(app)/server"`, `npm run test:e2e -- server.spec.ts`, `npm run typecheck` and `npm run lint`
Expected: all pass.

- [ ] **Step 4: Commit the files above, and no other**

```bash
git commit -m "test: the page Server holds who may be overruled and where the focus goes (#65)"
```
