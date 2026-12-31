# A household with members and no admin gets one by itself: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A household whose only admin is gone gets as its admin, at once and by itself, the user who has been in it longest among those who can sign in, and the household is told so.

**Architecture:** `fillAdmins` in `roles.ts` finds the households without an admin who counts and gives each one in a transaction of its own. `settle` calls it after its loop, so it runs before the signed-in user is read. `newAdmins` in `people-data.ts` reads the events it wrote, and `Notices` shows a bar for each.

**Tech Stack:** Next.js server components, Kysely on Postgres, next-intl, Vitest, Playwright.

**Spec:** issue #87, the comment that starts with `# Spec:` (version 6, with amendments 1 to 4)

## Global Constraints

- "No admin" means that nobody is there who counts as one: a user with the role `admin`, whose `switched_off_at` is null, and whose `added_by` is null or whose `setup_code_expires_at` is later than now. An admin whose sign-in is being set up again counts.
- The candidate is the able user (switched on, with a password) of the household who came into it at the earliest moment, then the earliest `created_at`, then the lowest id; somebody whose admin role was taken away there comes after everybody else (Task 3). The moment is the `at` of their newest event `user_moved`, and without one their `created_at`. A member who only reads counts too.
- The user's row is locked `for no key update` before `lockHousehold`, and both are read again under the locks.
- The event is `role_set` with no actor, the user as subject and `detail: { household, role: 'admin', longest: true }`.
- A failure of the first reading and one of each household's transaction are caught separately and logged with `logFailure`; they stop neither the other households nor the reading of the signed-in user.
- The notice stands for 30 days, only for users of that household and only while the new admin is a user of it, switched on and an admin. It is a `NoticeBar`, not red, to `/households/people`, after the red bars and before the one for waiting requests.
- `role.nowAdmin` and `role.nowAdminOf` have exactly the texts of the spec's table with the last clause of amendment 1 (from Task 3 on, of amendment 4), in Indonesian, English and Chinese.
- No migration. No new dependency. Every changed test still proves what it proved: no assertion is dropped or weakened; a test that needs steps by approval gives its household an admin who cannot sign in (role `admin`, no password, `added_by` null).
- The repository is public: invented names only.
- The owner answered the open points on 2026-12-31 (amendment 4): an admin who never set up and has no valid code does not count, as built; somebody whose admin role was taken away comes after everybody else; somebody with an open request to switch them off is a candidate like any other, as built. Whatever turns the order round is a term of the `order by` in `nextAdmins`, after `household_id`, never of its `where`: with a condition there a household whose only able user it hits would get no admin.
- The tests of #65 that the spec lists (`server.test.ts`, `src/app/(app)/server/server.test.tsx`, `tests/e2e/server.spec.ts`) are not on this branch. They change when `main` with #65 is merged in, before the last full review; no task here holds them. One is new then, in `server.test.ts`: after an overruling that takes the role from the one longest in the household, the next longest becomes admin (amendment 4).
- Spec decision: §1 names only the two test files for `withoutAdmin`, which is the same function twice (src/modules/access/people-pages.test.tsx:75, src/modules/access/request-kinds.test.ts:80) — decided: one `withoutAbleAdmin` in the shared `test-support.ts`, which #82 builds on (director, 2026-12-30: "in one place where you can")
- Spec decision: the heir of an only admin who could not sign in when they were switched off — decided: the heir follows, unless another admin is there, not switched off, who has set up a sign-in before (`added_by` null) (brainstormer, from amendments 1 and 2)
- Spec decision: what tests of a lone user or a former only admin say — decided: the admin who cannot sign in is added where amendment 1 lists it, and no assertion changes (brainstormer, from amendment 1)
- Spec check: 0 mismatches the code settles, 3 decisions, at f896264

---

### Task 1: The step, and the tests whose household has no admin

**Files:**
- Modify: `src/modules/access/roles.ts`
- Modify: `src/modules/access/requests.ts`
- Modify: `src/modules/access/succession.ts`
- Modify: `src/modules/access/test-support.ts`
- Modify: `docs/development.md`
- Test: `src/modules/access/roles.test.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/succession.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `fillAdmins(): Promise<void>` in `roles.ts`; events `role_set` with `detail.longest: true`; `addAdminWhoIsAway(household_id: string): Promise<string>` and `withoutAbleAdmin(): Promise<void>` in `test-support.ts`.

The blocks are unified diffs against the branch; each can be saved to a file and applied with `git apply`.

- [ ] **Step 1: The fixtures and the tests**

```diff
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -54,6 +54,18 @@ export async function addUser(household_id: string, more: Partial<Insertable<Use
 export const addAbleUser = (household_id: string, more: Partial<Insertable<Users>> = {}) =>
   addUser(household_id, { password_hash: 'set', ...more })
 
+/**
+ * An admin who cannot sign in at the moment. While one is there, nobody becomes admin of the household by themselves, and
+ * without another every step in it goes by approval. They are never asked.
+ */
+export const addAdminWhoIsAway = (household_id: string) => addUser(household_id)
+
+/** From now on every step in the households that exist goes by approval. */
+export async function withoutAbleAdmin() {
+  await db.updateTable('users').set({ role: 'manager' }).execute()
+  for (const { id } of await db.selectFrom('households').select('id').execute()) await addAdminWhoIsAway(id)
+}
+
 /** Makes every open request so many days older. */
 export const passDays = (days: number) =>
   db
```

```diff
diff --git a/src/modules/access/roles.test.ts b/src/modules/access/roles.test.ts
--- a/src/modules/access/roles.test.ts
+++ b/src/modules/access/roles.test.ts
@@ -4,9 +4,17 @@ import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
 import { readFile } from 'node:fs/promises'
 import { beforeEach, describe, expect, test, vi } from 'vitest'
-import { AccessDenied } from './check'
-import { setRole } from './roles'
-import { addAbleUser, addHousehold, addUser, connectionsWait, newBrowser, signInAs } from './test-support'
+import { AccessDenied, currentUser } from './check'
+import { fillAdmins, setRole } from './roles'
+import {
+  addAbleUser,
+  addAdminWhoIsAway,
+  addHousehold,
+  addUser,
+  connectionsWait,
+  newBrowser,
+  signInAs,
+} from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -65,7 +73,9 @@ test('nobody else sets a role, not even their own', async () => {
 
 test('another admin, a user of another household, an unknown role and an id that is none are denied', async () => {
   const other = await addAbleUser(household)
-  const stranger = await addAbleUser(await addHousehold(), { role: 'reader' })
+  const elsewhere = await addHousehold()
+  await addAdminWhoIsAway(elsewhere)
+  const stranger = await addAbleUser(elsewhere, { role: 'reader' })
   for (const [user, role] of [
     [other, 'reader'],
     [other, 'admin'],
@@ -125,6 +135,184 @@ test('of two admins who give up the role at once, one stays', async () => {
   expect([await roleOf(budi), await roleOf(siti)]).toEqual(['reader', 'admin'])
 })
 
+describe('a household without an admin', () => {
+  const day = (days: number) => new Date(Date.UTC(2026, 0, days))
+  const role = 'reader'
+  let rumah: string
+  let ani: string
+  let bima: string
+  let citra: string
+  beforeEach(async () => {
+    rumah = await addHousehold()
+    // Not in the order of their days, which counts.
+    citra = await addAbleUser(rumah, { role, created_at: day(3) })
+    ani = await addAbleUser(rumah, { role, created_at: day(1) })
+    bima = await addAbleUser(rumah, { role: 'manager', created_at: day(2) })
+  })
+  const adminsOf = async (of: string) =>
+    (
+      await db.selectFrom('users').select('id').where('household_id', '=', of).where('role', '=', 'admin').execute()
+    ).map(({ id }) => id)
+  const set = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
+  const madeAdmin = (subject: string, of = rumah) => ({
+    kind: 'role_set',
+    actor: null,
+    subject,
+    detail: { household: of, role: 'admin', longest: true },
+  })
+  const moved = (user: string, at: Date) =>
+    db.insertInto('access_events').values({ kind: 'user_moved', subject_user_id: user, at }).execute()
+
+  test('gets the one who has been in it longest, once, and no other household changes', async () => {
+    await fillAdmins()
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([ani])
+    expect(await roleOf(siti)).toBe('reader')
+    expect(await events()).toEqual([madeAdmin(ani)])
+  })
+
+  test('counts from the last move into it, and of equal times takes the older user, then the lower id', async () => {
+    await moved(ani, day(1))
+    await moved(ani, day(9))
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([bima])
+
+    await set(bima, { role })
+    await moved(bima, day(9))
+    await moved(citra, day(9))
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([ani])
+
+    await set(ani, { role })
+    await db
+      .updateTable('users')
+      .set({ created_at: day(1) })
+      .where('household_id', '=', rumah)
+      .execute()
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([[ani, bima, citra].sort()[0]])
+  })
+
+  test('passes over who is switched off and who has no password, and without an able user stays as it is', async () => {
+    await set(ani, { switched_off_at: new Date() })
+    await set(bima, { password_hash: null })
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([citra])
+
+    await set(citra, { role, switched_off_at: new Date() })
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([])
+    expect(await events()).toEqual([madeAdmin(citra)])
+  })
+
+  test('is none while an admin is there who cannot sign in, or who has never set up and has a valid code', async () => {
+    const away = await addAdminWhoIsAway(rumah)
+    await fillAdmins()
+    // Added by somebody, so they have never set up. The code of the admin above was never asked about.
+    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
+    await set(away, { added_by: ani, ...code })
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([away])
+    expect(await events()).toEqual([])
+  })
+
+  test.each([
+    ['is switched off', { switched_off_at: new Date() }],
+    ['has never set up and has a code that ran out', { setup_code_expires_at: new Date(Date.now() - 1000) }],
+    ['has never set up and whose code was taken away', { setup_code_expires_at: null }],
+  ])('is one whose only admin %s', async (_, values) => {
+    await addUser(rumah, { added_by: ani, setup_code_expires_at: new Date(Date.now() + 60_000), ...values })
+    await fillAdmins()
+    expect(await roleOf(ani)).toBe('admin')
+    expect(await events()).toEqual([madeAdmin(ani)])
+  })
+
+  test('two readings at the same moment make one admin and one event', async () => {
+    // The events are held, so the first has not committed when the second starts.
+    const calls = await db.transaction().execute(async (trx) => {
+      await sql`lock table access_events in share mode`.execute(trx)
+      const first = fillAdmins()
+      await connectionsWait(1)
+      const both = Promise.all([first, fillAdmins()])
+      await connectionsWait(2)
+      return { both }
+    })
+    await calls.both
+    expect(await adminsOf(rumah)).toEqual([ani])
+    expect(await events()).toEqual([madeAdmin(ani)])
+  })
+
+  test.each([
+    ['is switched off', async () => ({ switched_off_at: new Date() })],
+    ['moves away', async () => ({ household_id: household })],
+  ])('when the one it would get %s at that moment, the next reading takes the next one', async (_, values) => {
+    let filling
+    await db.transaction().execute(async (trx) => {
+      await trx
+        .updateTable('users')
+        .set(await values())
+        .where('id', '=', ani)
+        .execute()
+      filling = fillAdmins()
+      await connectionsWait(1)
+    })
+    await filling
+    expect(await events()).toEqual([])
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([bima])
+    expect(await roleOf(ani)).toBe('reader')
+  })
+
+  test('gets nobody else when somebody is made its admin at that moment', async () => {
+    let filling
+    await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('households').select('id').where('id', '=', rumah).forNoKeyUpdate().execute()
+      await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', bima).execute()
+      filling = fillAdmins()
+      await connectionsWait(1)
+    })
+    await filling
+    expect(await adminsOf(rumah)).toEqual([bima])
+    expect(await events()).toEqual([])
+  })
+
+  test('is not one while its admin is only just leaving it', async () => {
+    const leaving = await addAbleUser(rumah)
+    await db.transaction().execute(async (trx) => {
+      await trx.updateTable('users').set({ household_id: household }).where('id', '=', leaving).execute()
+      await fillAdmins()
+    })
+    expect(await adminsOf(rumah)).toEqual([])
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([ani])
+  })
+
+  test('a failure is logged and stops neither another household nor the signed-in user', async () => {
+    const other = await addHousehold()
+    const dewi = await addAbleUser(other, { role })
+    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
+    const block = sql.raw(`alter table users add constraint test_fails check (id <> '${ani}' or role <> 'admin')`)
+    await block.execute(db)
+    try {
+      expect(await currentUser()).toMatchObject({ id: budi })
+      expect([await adminsOf(rumah), await adminsOf(other)]).toEqual([[], [dewi]])
+      expect(log.mock.calls.flat().join(' ')).toContain(rumah)
+      await sql`alter table access_events rename to test_events`.execute(db)
+      try {
+        expect(await currentUser()).toMatchObject({ id: budi })
+      } finally {
+        await sql`alter table test_events rename to access_events`.execute(db)
+      }
+      expect(log.mock.calls.flat().join(' ')).toContain('looking for households without an admin')
+    } finally {
+      await sql`alter table users drop constraint test_fails`.execute(db)
+      log.mockRestore()
+    }
+    await fillAdmins()
+    expect(await adminsOf(rumah)).toEqual([ani])
+  })
+})
+
 describe('the roles of the users that exist when the update comes', () => {
   const day = (days: number) => new Date(Date.UTC(2026, 0, days))
   const started = (user: string, of: string) =>
```

```diff
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -2,11 +2,19 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
-import { afterEach, beforeEach, expect, test, vi } from 'vitest'
+import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
 import { AccessDenied, currentUser } from './check'
 import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
 import { answer, makeWay, object, openRequests, settle, waitingFor, withdraw } from './requests'
-import { addAbleUser, addHousehold, connectionsWait, newBrowser, passDays, signInAs } from './test-support'
+import {
+  addAbleUser,
+  addAdminWhoIsAway,
+  addHousehold,
+  connectionsWait,
+  newBrowser,
+  passDays,
+  signInAs,
+} from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -16,12 +24,14 @@ let budi: string
 let siti: string
 let joko: string
 let wati: string
+let away: string
 
 beforeEach(async () => {
   await resetDatabase()
   newBrowser()
   household = await addHousehold()
-  // Without an admin every step goes by approval.
+  // Without an admin who can act every step goes by approval.
+  away = await addAdminWhoIsAway(household)
   const role = 'manager'
   budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', role })
   siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', role })
@@ -336,6 +346,32 @@ test('whoever is due to be switched off is so before they are looked up', async
   expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
 })
 
+describe('when the only admin is switched off by a request that is due', () => {
+  beforeEach(async () => {
+    await db.deleteFrom('users').where('id', '=', away).execute()
+    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', joko).execute()
+    expect(await proposeSwitch('joko', 'off')).toEqual({ ok: true, done: false })
+    await passDays(60)
+  })
+  const admins = async () =>
+    (await db.selectFrom('users').select('id').where('role', '=', 'admin').execute()).map(({ id }) => id)
+
+  test('the same reading of the signed-in user makes the one longest in the household admin', async () => {
+    expect(await currentUser()).toMatchObject({ id: budi, role: 'admin' })
+    expect(await admins()).toEqual([budi])
+    const detail = { household, role: 'admin', longest: true }
+    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: budi, detail }])
+  })
+
+  test('their heir in the household follows, and nobody else', async () => {
+    await db.updateTable('users').set({ successor_user_id: wati }).where('id', '=', joko).execute()
+    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
+    expect(await admins()).toEqual([wati])
+    const detail = { household, role: 'admin', after: joko }
+    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: wati, detail }])
+  })
+})
+
 test('settles for somebody who is not signed in too', async () => {
   await addingAri()
   await passDays(14)
```

```diff
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -3,7 +3,7 @@ import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomBytes, randomUUID } from 'node:crypto'
 import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
-import { AccessDenied } from './check'
+import { AccessDenied, currentUser } from './check'
 import {
   makeSetupCode,
   newUsers,
@@ -15,10 +15,12 @@ import {
   startHousehold,
 } from './request-kinds'
 import { answer, object, openRequests, settle, type Proposed } from './requests'
+import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { finishSetup } from './sign-in'
 import { nameSuccessor } from './succession'
 import {
   addAbleUser,
+  addAdminWhoIsAway,
   addHousehold,
   addTaxpayerOf,
   addUser,
@@ -26,6 +28,7 @@ import {
   newBrowser,
   passDays,
   signInAs,
+  withoutAbleAdmin,
 } from './test-support'
 import { codeAt, newKey, stepAt, toBase32 } from './totp'
 
@@ -76,8 +79,6 @@ const events = async () =>
       .orderBy('id')
       .execute()
   ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
-/** From now on every step in the households that exist goes by approval. */
-const withoutAdmin = () => db.updateTable('users').set({ role: 'manager' }).execute()
 const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
 const switchedOff = async (id: string) => (await user(id))!.switched_off_at !== null
 /** Every person asked approves the only open request, and its 14 days pass. */
@@ -106,8 +107,8 @@ const finish = (username: string, setupCode: string) => {
   return finishSetup(null, form)
 }
 
-test('without an admin a user alone adds another at once, and with a second one it waits', async () => {
-  await withoutAdmin()
+test('without an admin who can act a user alone adds another at once, and with a second one it waits', async () => {
+  await withoutAbleAdmin()
   expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
   const siti = await named('siti')
   expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
@@ -115,7 +116,7 @@ test('without an admin a user alone adds another at once, and with a second one
 
   // Siti has not set up, so she cannot be asked yet.
   expect(await proposeUser('Joko Contoh', 'joko')).toEqual(atOnce)
-  await db.updateTable('users').set({ password_hash: 'set' }).execute()
+  await db.updateTable('users').set({ password_hash: 'set' }).where('added_by', 'is not', null).execute()
   expect(await proposeUser('Wati Contoh', 'wati')).toEqual(waits)
   expect(await asked()).toEqual([siti.id, (await named('joko')).id].sort())
   await everybodyApproves()
@@ -131,7 +132,7 @@ test('a user is not added with a bad or a taken name, and nothing is stored', as
 
 test('adding a user lapses when the proposer has moved away', async () => {
   const siti = await addAbleUser(household)
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await proposeUser('Joko Contoh', 'joko')
   await db
     .updateTable('users')
@@ -167,6 +168,18 @@ test('the code of the one who added a user finishes the setup, a second one repl
   await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
 })
 
+test('a newcomer who sets up in a household without an admin becomes its admin', async () => {
+  const empty = await addHousehold()
+  await addAbleUser(empty, { switched_off_at: new Date() })
+  const code = newSetupCode()
+  const setup = { setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() }
+  const ari = await addUser(empty, { username: 'ari', role: 'reader', ...setup })
+  await currentUser()
+  expect((await user(ari))!.role).toBe('reader')
+  await expect(finish('ari', code)).rejects.toThrow('redirect to /')
+  expect(await currentUser()).toMatchObject({ id: ari, role: 'admin' })
+})
+
 test('who may propose to switch a user off: a related person or the successor they named', async () => {
   const child = await addHousehold(household)
   await addAbleUser(child, { username: 'siti' })
@@ -247,17 +260,17 @@ test('the only able user left in a household switches a former admin on alone',
   expect(await switchedOff(siti)).toBe(false)
 })
 
-test('without an admin adding a user asks the users of the household and nobody related to it', async () => {
+test('without an admin who can act adding a user asks the users of the household and nobody related to it', async () => {
   const joko = await addAbleUser(household)
   await addAbleUser(await addHousehold(household))
-  await withoutAdmin()
+  await withoutAbleAdmin()
   expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
   expect(await asked()).toEqual([joko])
 })
 
 test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
   const joko = await addAbleUser(household)
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await proposeUser('Siti Contoh', 'siti')
   await everybodyApproves()
   const { id } = await named('siti')
@@ -326,7 +339,7 @@ test('an admin alone closes an older request that waits for approvals, whoever m
   await addTaxpayerOf(siti, household)
   // Siti is an admin, so it waits, and then is none any more; nobody can act alone when Joko adds Ari.
   expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await signInAs(joko)
   expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
   await setRoleOf(budi, 'admin')
@@ -421,8 +434,9 @@ test('where an admin can act nobody else adds a user or switches a member off or
 
 test.each([
   ['has no password', { password_hash: null }],
-  ['is switched off', { switched_off_at: new Date() }],
+  ['is switched off while the other cannot sign in', { switched_off_at: new Date() }],
 ])('an admin who %s leaves the household to approvals', async (_, changes) => {
+  await addAdminWhoIsAway(household)
   const joko = await addAbleUser(household, { role: 'manager' })
   await addAbleUser(household, { username: 'siti', role: 'manager' })
   await db.updateTable('users').set(changes).where('id', '=', budi).execute()
@@ -628,7 +642,8 @@ describe('joining a household that has admins', () => {
     await answer((await joining()).id, 'approve')
     expect((await joining()).outcome).toBeNull()
     expect((await user(budi))!.household_id).toBe(household)
-    // The admin of another household by now, so not an admin of this one.
+    // The admin of another household by now, so not an admin of this one. Nobody here becomes one instead.
+    await addAdminWhoIsAway(there)
     await db.updateTable('users').set({ household_id: household }).where('id', '=', wati).execute()
     await signInAs(wati)
     await answer((await joining()).id, 'approve')
```

```diff
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -3,12 +3,13 @@ import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
 import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
-import { AccessDenied, can } from './check'
+import { AccessDenied, can, currentUser } from './check'
 import { proposeSwitch } from './request-kinds'
 import { answer, settle } from './requests'
 import { handOver, nameSuccessor } from './succession'
 import {
   addAbleUser,
+  addAdminWhoIsAway,
   addGrant,
   addHousehold,
   addTaxpayerOf,
@@ -197,6 +198,38 @@ describe('when the only admin of a household is switched off', () => {
     }
   )
 
+  test('the heir becomes one also when the only admin could not sign in at the end', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
+    await sitiIsSwitchedOff()
+    expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
+    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+  })
+
+  test('nobody becomes one while another admin is there whose sign-in is being set up again too', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
+    const away = await addAdminWhoIsAway(household)
+    await sitiIsSwitchedOff()
+    await signInAs(budi)
+    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
+    expect(await user(siti)).toBeUndefined()
+    expect([await role(ari), await role(away)]).toEqual(['reader', 'admin'])
+    expect(await events('role_set')).toEqual([])
+  })
+
+  test('the heir and not the one longest there becomes one when the other admin has never set up', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
+    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
+    await addUser(household, { added_by: budi, ...code })
+    await sitiIsSwitchedOff()
+    await signInAs(budi)
+    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
+    expect(await role(ari)).toBe('admin')
+    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+  })
+
   test('the heir is the first able user along the chain', async () => {
     const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: ari })
     await setSuccessor(siti, gone)
@@ -205,7 +238,7 @@ describe('when the only admin of a household is switched off', () => {
   })
 
   test.each(['of another household', 'none'])(
-    'an heir %s leaves the household without an admin, and nothing fails',
+    'with an heir %s the one longest in each household without an admin becomes one',
     async (heir) => {
       const shop = await addTaxpayerOf(siti, household)
       if (heir !== 'none') await setSuccessor(siti, jauh)
@@ -213,8 +246,13 @@ describe('when the only admin of a household is switched off', () => {
       await sitiIsSwitchedOff()
       expect((await user(siti))!.switched_off_at).not.toBeNull()
       expect(await keeperOf(shop)).toBe(heir === 'none' ? siti : jauh)
-      expect([await role(ari), await role(budi), await role(jauh)]).toEqual(['reader', 'manager', 'reader'])
-      expect(await events('role_set')).toEqual([])
+      expect([await role(ari), await role(budi), await role(jauh)]).toEqual(['reader', 'admin', 'admin'])
+      const detail = { role: 'admin', longest: true }
+      // The other household had no admin from the start.
+      expect(await events('role_set')).toEqual([
+        { actor: null, subject: jauh, detail: { household: elsewhere, ...detail } },
+        { actor: null, subject: budi, detail: { household, ...detail } },
+      ])
     }
   )
 
```

```diff
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -21,7 +22,16 @@ import {
 import { answer, object, settle } from './requests'
 import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
-import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'
+import {
+  addAbleUser,
+  addHousehold,
+  addTaxpayerOf,
+  addUser,
+  newBrowser,
+  passDays,
+  signInAs,
+  withoutAbleAdmin,
+} from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -71,8 +81,6 @@ function listed(page: string, name: string) {
   expect(page).toContain(label)
   return page.split(label)[1].split('</section>')[0]
 }
-/** From now on every step in the households that exist goes by approval. */
-const withoutAdmin = () => db.updateTable('users').set({ role: 'manager' }).execute()
 const DAY = 24 * 60 * 60 * 1000
 const dayIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)
 
@@ -253,7 +261,7 @@ test('without anybody to ask, and after 14 days of silence, it tells the 60th da
 })
 
 test('a request that time will not carry out promises no day when nobody is left to answer', async () => {
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await proposeUser('Ari Contoh', 'ari')
   await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
   const page = await html(RequestsPage())
@@ -304,7 +312,7 @@ test('switching on again names the household for the people asked', async () =>
 })
 
 test('an answered request leaves the list and the count, and a new user gets a button for the code', async () => {
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await proposeUser('Ari Contoh', 'ari')
   const asked = await requestsAs(siti)
   expect(asked).toContain('Budi Contoh wants to add Ari Contoh (ari) to Rumah Contoh.')
@@ -329,7 +337,7 @@ test('the bars: each when it has something to say, the one about being switched
   expect(await html(Notices())).toContain('You have no successor.')
   await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', siti).execute()
 
-  await withoutAdmin()
+  await withoutAbleAdmin()
   await signInAs(siti)
   await proposeSwitch('budi', 'off')
   await proposeUser('Ari Contoh', 'ari')
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/access/roles src/modules/access/succession`
Expected: FAIL. The tests under "a household without an admin" say that `fillAdmins` is not a function, and those of `succession.test.ts` about an heir find the old roles.

- [ ] **Step 3: The step itself**

```diff
diff --git a/src/modules/access/roles.ts b/src/modules/access/roles.ts
--- a/src/modules/access/roles.ts
+++ b/src/modules/access/roles.ts
@@ -1,6 +1,9 @@
+import { db } from '@/db/client'
+import type { DB } from '@/db/types'
+import { sql, type Kysely } from 'kysely'
 import 'server-only'
 import { AccessDenied, authorize, requireUser } from './check'
-import { allOrNothing, isAble, isId, Refusal, writePeopleEvent, type Trx } from './requests'
+import { allOrNothing, isAble, isId, logFailure, Refusal, writePeopleEvent, type Trx } from './requests'
 
 const roles = ['admin', 'manager', 'reader'] as const
 /** What a user may do in their own household. `decide.ts` says what each may. */
@@ -26,23 +29,85 @@ export const isOnlyAdmin = (able: AbleUsers, user: string) =>
   isAdmin(able, user) && able.filter(({ role }) => role === 'admin').length === 1
 
 /**
- * Makes the heir of a user who is about to be switched off an admin, when the user is the only able one and the heir is of
- * the same household. Without such an heir the household has no admin. The caller holds the rows of both.
+ * Whether another admin is there who has set up a sign-in before, able now or not. One who never has does not count: when
+ * somebody is switched off, their setup code is cleared.
+ */
+const hasOtherAdmin = async (trx: Trx, user: { id: string; household: string }) =>
+  (await trx
+    .selectFrom('users')
+    .select('id')
+    .where('household_id', '=', user.household)
+    .where('id', '<>', user.id)
+    .where('role', '=', 'admin')
+    .where('switched_off_at', 'is', null)
+    .where('added_by', 'is', null)
+    .executeTakeFirst()) !== undefined
+
+/**
+ * Makes the heir of a household's only admin, who is about to be switched off, an admin, when the heir is an able user of
+ * the same household. Without such an heir `fillAdmins` gives the household one. The caller holds the rows of both.
  */
 export async function adminAfter(
   trx: Trx,
-  user: { id: string; household: string },
+  user: { id: string; household: string; role: string },
   heir: string | null,
   actor: string | null
 ) {
   const { id: after, household } = user
   await lockHousehold(trx, household)
   const able = await ableUsersOf(trx, household)
-  if (!isOnlyAdmin(able, after) || !able.some(({ id }) => id === heir)) return
+  const canSignIn = able.some(({ id }) => id === after)
+  const isOnly = canSignIn ? isOnlyAdmin(able, after) : user.role === 'admin' && !(await hasOtherAdmin(trx, user))
+  if (!isOnly || !able.some(({ id }) => id === heir)) return
   await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', heir).execute()
   await writePeopleEvent(trx, { kind: 'role_set', actor, subject: heir, detail: { household, role: 'admin', after } })
 }
 
+/**
+ * Who becomes admin of each household, or of the one given, that has able users and no admin who counts: the able user who
+ * has been in it longest. An admin counts who is not switched off, and before their first setup only while their code works.
+ */
+async function nextAdmins(on: Kysely<DB>, household: string | null = null) {
+  const { rows } = await sql<{ user: string; household: string }>`
+    select distinct on (household_id) id as user, household_id as household
+    from users
+    where ${isAble}
+      and household_id = coalesce(${household}::uuid, household_id)
+      and not exists (
+        select from users as admins
+        where admins.household_id = users.household_id and admins.role = 'admin' and admins.switched_off_at is null
+          and (admins.added_by is null or admins.setup_code_expires_at > now())
+      )
+    order by household_id,
+      coalesce((select max(at) from access_events where kind = 'user_moved' and subject_user_id = users.id), created_at),
+      created_at, id`.execute(on)
+  return rows
+}
+
+/** Gives each household without an admin one. A failure is only logged: it stops neither the others nor the page. */
+export async function fillAdmins() {
+  const found = await nextAdmins(db).catch((error) => {
+    logFailure('looking for households without an admin', error)
+    return []
+  })
+  for (const { user, household } of found) {
+    try {
+      await db.transaction().execute(async (trx) => {
+        await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
+        await lockHousehold(trx, household)
+        // Again under the locks: when it is somebody else by now, or nobody, the next reading sees to it.
+        const [next] = await nextAdmins(trx, household)
+        if (next?.user !== user) return
+        await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', user).execute()
+        const detail = { household, role: 'admin', longest: true }
+        await writePeopleEvent(trx, { kind: 'role_set', actor: null, subject: user, detail })
+      })
+    } catch (error) {
+      logFailure(`giving the household ${household} an admin`, error)
+    }
+  }
+}
+
 /** Sets the role of a user of the signed-in admin's household. An admin sets no other admin's, only their own. */
 export async function setRole(user: string, role: string) {
   const { id: actor, householdId: household } = await requireUser()
```

```diff
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -8,6 +8,7 @@ import { AccessDenied, requireUser } from './check'
 import { steps } from './request-kinds'
 import { ANSWER_TIME, canBeObjectedTo, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
 import { isAlive } from './reset'
+import { fillAdmins } from './roles'
 
 // This module and `check.ts`, `request-kinds.ts`, `succession.ts`, `roles.ts` and `reset.ts` import each other. None uses
 // another while it loads.
@@ -68,7 +69,7 @@ type PeopleEvent = {
     | 'taken_over'
     | 'setup_code_made'
     | 'role_set'
-  /** Null when time caused it. */
+  /** Null when nobody did it: time, or a household without an admin. */
   actor: string | null
   subject?: string | null
   /** Ids only: never a name or a code. */
@@ -83,7 +84,7 @@ export async function writePeopleEvent(trx: Trx, { kind, actor, subject, detail
 }
 
 /** The text of a database error names the constraint, but its detail holds the values, so only the text is written. */
-const logFailure = (what: string, error: unknown) =>
+export const logFailure = (what: string, error: unknown) =>
   console.error(`${what} failed and was rolled back:`, error instanceof Error ? error.message : error)
 
 /** Runs a change that a person asked for, all of it or nothing. `what` names it in the server's log. */
@@ -347,8 +348,8 @@ export async function makeWay(kind: string, once: string, proposer: string, trx:
 }
 
 /**
- * Decides every request whose time is up. Nothing on the server runs by the clock, so `currentUser` calls it before it
- * looks the session up. React keeps it to once for one render.
+ * Decides every request whose time is up. Then it gives each household without an admin one. Nothing on the server runs by
+ * the clock, so `currentUser` calls it before it looks the session up. React keeps it to once for one render.
  */
 export const settle = cache(async () => {
   const due = await db
@@ -369,6 +370,7 @@ export const settle = cache(async () => {
       logFailure(`the request ${id}`, error)
     }
   }
+  await fillAdmins()
 })
 
 export type OpenRequest = {
```

```diff
diff --git a/src/modules/access/succession.ts b/src/modules/access/succession.ts
--- a/src/modules/access/succession.ts
+++ b/src/modules/access/succession.ts
@@ -35,7 +35,7 @@ export async function nameSuccessor(typed: string) {
 export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: string | null) {
   const user = await trx
     .selectFrom('users')
-    .select(['id', 'household_id as household', 'successor_user_id'])
+    .select(['id', 'household_id as household', 'role', 'successor_user_id'])
     .where('id', '=', subject_user_id)
     .where('switched_off_at', 'is', null)
     .forUpdate()
```

- [ ] **Step 4: The line for whoever writes a test**

```diff
diff --git a/docs/development.md b/docs/development.md
--- a/docs/development.md
+++ b/docs/development.md
@@ -101,7 +101,8 @@ How to run treasury for real is in [operations.md](operations.md).
 - Database tests share one database and run one file after another. A test file that writes to it empties the tables
   before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
   Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `addUser` makes an admin
-  unless the test gives a `role`: a user who must be refused has `role: 'reader'` or is of another household.
+  unless the test gives a `role`: a user who must be refused has `role: 'reader'` in a household that has an admin, or is
+  of another household: a household without one makes its longest able user admin at the next `currentUser`.
   `resetDatabase()` keeps `access_actions`, so a test that inserts invented actions there takes them out again in
   `afterAll`.
 - A test that stores files makes a temporary folder and sets `FILES_DIR` to it with `vi.stubEnv`: the settings file's
```

- [ ] **Step 5: Run the tests of the module**

Run: `npm test -- src/modules/access`
Expected: PASS, every file. Then `npx tsc --noEmit`, `npx eslint src/modules/access` and `npx prettier --check src/modules/access docs/development.md`: no findings. Four browser tests in `people.spec.ts` and `focus.spec.ts` fail until Task 2 changes them; do not run them here.

- [ ] **Step 6: Commit**

```bash
git add src/modules/access docs/development.md
git commit -m "feat: a household without an admin gets the one longest in it (#87)"
```

### Task 2: The notice, and the browser tests

**Files:**
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `messages/id/people.json`
- Modify: `messages/en/people.json`
- Modify: `messages/zh/people.json`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/people.spec.ts`
- Test: `tests/e2e/focus.spec.ts`
- Test: `tests/e2e/reset.spec.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: the event `role_set` with `detail.longest: true` that `fillAdmins` of Task 1 writes when `currentUser` is read.
- Produces: `newAdmins(): Promise<{ name: string; own: boolean }[]>` in `people-data.ts`.

- [ ] **Step 1: The test of the bar**

```diff
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -6,6 +6,7 @@ import TaxpayerKeeperPage from '@/app/(app)/households/taxpayers/[id]/keeper/pag
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { loadMessages } from '@/i18n/messages'
+import { sql } from 'kysely'
 import { createTranslator, NextIntlClientProvider } from 'next-intl'
 import { randomUUID } from 'node:crypto'
 import { renderToStaticMarkup } from 'react-dom/server'
@@ -341,6 +349,52 @@ test('the bars: each when it has something to say, the one about being switched
     bars.indexOf('2 requests wait for your answer.')
   )
   expect(bars.match(/bg-red-500/g)).toHaveLength(2)
+
+  // The one about a new admin stands between them.
+  await db.updateTable('users').set({ role: 'manager' }).where('role', '=', 'admin').execute()
+  const texts = [...(await html(Notices())).matchAll(/<a [^>]*>([^<]*)/g)].map(([, text]) => text)
+  expect(texts).toEqual([
+    expect.stringContaining('switch your account off'),
+    expect.stringContaining('You are now an admin'),
+    expect.stringContaining('2 requests wait'),
+  ])
+})
+
+test('the bar about a new admin: for them and for their household, for 30 days and while they are one', async () => {
+  const why = (who: string) =>
+    `of your household: it had none left, and of those who can sign in, ${who} been in it longest.`
+  const OWN = `You are now an admin ${why('you have')}`
+  const OF = `Budi Contoh is now an admin ${why('Budi Contoh has')}`
+  const barsOf = async (user: string) => {
+    await signInAs(user)
+    return html(Notices())
+  }
+  await db.updateTable('users').set({ role: 'manager' }).where('household_id', '=', household).execute()
+  const own = await barsOf(budi)
+  expect(own).toMatch(new RegExp(`<a [^>]*href="/households/people"[^>]*>${OWN}`))
+  expect(own).not.toContain('bg-red-500')
+  expect(own).not.toContain(OF)
+  expect(await barsOf(siti)).toContain(OF)
+  expect(await barsOf(siti)).not.toContain(OWN)
+  expect(await barsOf(jauh)).not.toContain('now an admin')
+
+  // With nothing else to say, the bar is there alone.
+  await db.updateTable('users').set({ successor_user_id: jauh }).where('id', '=', siti).execute()
+  expect((await barsOf(siti)).match(/<a /g)).toHaveLength(1)
+
+  const age = (days: number) => sql`update access_events set at = at - ${days} * interval '1 day'`.execute(db)
+  await age(29)
+  expect(await barsOf(siti)).toContain(OF)
+  await signInAs(budi)
+  await setRole(siti, 'admin')
+  // Whom an admin made one is no news of this kind.
+  expect(await html(Notices())).not.toContain('Siti Contoh is now')
+  await setRole(budi, 'reader')
+  for (const user of [budi, siti]) expect(await barsOf(user)).not.toContain('now an admin')
+  await setRole(budi, 'admin')
+  expect(await barsOf(budi)).toContain(OWN)
+  await age(1)
+  for (const user of [budi, siti]) expect(await barsOf(user)).not.toContain('now an admin')
 })
 
 test('the page to start or join a household offers the countries by name', async () => {
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/access/people-pages`
Expected: FAIL in "the bar about a new admin" and in "the bars: each when it has something to say", which do not find the text.

- [ ] **Step 3: The reading, the bar and the texts**

```diff
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -19,6 +19,25 @@ export async function lacksSuccessor() {
   return !(await successorNamedBy(id))?.able
 }
 
+/** Who became admin of the signed-in user's household by themselves in the last 30 days and still is, newest first. */
+export async function newAdmins() {
+  const { id: user, householdId } = await requireUser()
+  const rows = await db
+    .selectFrom('access_events')
+    .innerJoin('users', 'users.id', 'subject_user_id')
+    .select(['users.id', 'display_name as name'])
+    .where('kind', '=', 'role_set')
+    .where('at', '>', sql<Date>`now() - interval '30 days'`)
+    .where(sql<boolean>`detail @> ${JSON.stringify({ household: householdId, longest: true })}::jsonb`)
+    .where('household_id', '=', householdId)
+    .where('role', '=', 'admin')
+    .where('switched_off_at', 'is', null)
+    .groupBy('users.id')
+    .orderBy(sql`max(at)`, 'desc')
+    .execute()
+  return rows.map(({ id, name }) => ({ name, own: id === user }))
+}
+
 /**
  * The users whose reset waits for the signed-in user's answer, one line for each, with the names as they were in the newest
  * request. After an approval only a request made later brings the user back: the person approved has their code through.
```

```diff
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -1,5 +1,5 @@
 import { NoticeBar } from '@/components/ui/notice-bar'
-import { lacksSuccessor, resetsToAnswer } from '@/modules/access/people-data'
+import { lacksSuccessor, newAdmins, resetsToAnswer } from '@/modules/access/people-data'
 import { openRequests } from '@/modules/access/requests'
 import { runningOut } from '@/modules/documents/documents'
 import { getTranslations } from 'next-intl/server'
@@ -15,10 +15,12 @@ export async function Notices() {
   const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
   const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
   const isToLoseRole = requests.some(({ role, kind }) => role === 'subject' && kind === 'role_take')
+  const admins = await newAdmins()
   const isReminded = await lacksSuccessor()
   const documents = await getTranslations('documents')
   const ending = await runningOut()
-  if (!isReset && !isToGo && !isToLoseRole && count === 0 && !isReminded && ending === 0) return null
+  if (!isReset && !isToGo && !isToLoseRole && count === 0 && admins.length === 0 && !isReminded && ending === 0)
+    return null
 
   return (
     <div className="mb-8 space-y-2">
@@ -37,6 +39,11 @@ export async function Notices() {
           {t('requests.roleNotice')}
         </NoticeBar>
       )}
+      {admins.map(({ name, own }, index) => (
+        <NoticeBar key={index} href="/households/people">
+          {own ? t('role.nowAdmin') : t('role.nowAdminOf', { name })}
+        </NoticeBar>
+      ))}
       {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
       {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
       {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
```

```diff
diff --git a/messages/id/people.json b/messages/id/people.json
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -7,7 +7,9 @@
     "reader": "Anggota, hanya melihat",
     "save": "Simpan peran",
     "of": "Peran {name}",
-    "lastAdmin": "Rumah tangga harus punya setidaknya satu admin. Jadikan orang lain admin dahulu."
+    "lastAdmin": "Rumah tangga harus punya setidaknya satu admin. Jadikan orang lain admin dahulu.",
+    "nowAdmin": "Anda sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa masuk, Anda yang paling lama berada di dalamnya.",
+    "nowAdminOf": "{name} sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa masuk, {name} yang paling lama berada di dalamnya."
   },
   "users": {
     "add": "Tambah pengguna",
```

```diff
diff --git a/messages/en/people.json b/messages/en/people.json
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -7,7 +7,9 @@
     "reader": "Member, reads only",
     "save": "Save the role",
     "of": "Role of {name}",
-    "lastAdmin": "A household needs at least one admin. Make somebody else an admin first."
+    "lastAdmin": "A household needs at least one admin. Make somebody else an admin first.",
+    "nowAdmin": "You are now an admin of your household: it had none left, and of those who can sign in, you have been in it longest.",
+    "nowAdminOf": "{name} is now an admin of your household: it had none left, and of those who can sign in, {name} has been in it longest."
   },
   "users": {
     "add": "Add a user",
```

```diff
diff --git a/messages/zh/people.json b/messages/zh/people.json
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -7,7 +7,9 @@
     "reader": "成员（仅查看）",
     "save": "保存角色",
     "of": "{name} 的角色",
-    "lastAdmin": "家庭至少需要一名管理员。请先将其他人设为管理员。"
+    "lastAdmin": "家庭至少需要一名管理员。请先将其他人设为管理员。",
+    "nowAdmin": "您现在是您家庭的管理员：该家庭已没有管理员，而在能登录的成员中，您在其中时间最长。",
+    "nowAdminOf": "{name} 现在是您家庭的管理员：该家庭已没有管理员，而在能登录的成员中，{name} 在其中时间最长。"
   },
   "users": {
     "add": "添加用户",
```

- [ ] **Step 4: Run it again**

Run: `npm test -- src/modules/access/people-pages src/i18n`
Expected: PASS.

- [ ] **Step 5: The browser tests**

A user whom `createUser` makes has `added_by` null, so an admin who never signs in counts as one and is never asked.

```diff
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -42,7 +42,10 @@ test('Enter in the field of the form that switches users off or on sends nothing
 })
 
 test('a user alone adds a second one, who comes in and objects to being switched off', async ({ page, browser }) => {
-  await setUpAndSignIn(page, await createUser({ role: 'manager' }))
+  const user = await createUser({ role: 'manager' })
+  // An admin who cannot sign in. Without one the user would become admin, and nothing would be proposed.
+  await createUser({ household: user.household })
+  await setUpAndSignIn(page, user)
   await toMenu(page, 'Rumah tangga')
   await page.getByRole('link', { name: 'Orang dan perubahan' }).click()
 
@@ -118,14 +121,35 @@ test('an admin adds a user and switches them off alone, and a member finds no fo
   await others.close()
 })
 
+test('a member becomes admin when the only one is switched off, and is told so', async ({ page, browser }) => {
+  const admin = await createUser()
+  const member = await createUser({ household: admin.household, role: 'reader' })
+  const others = await browser.newContext()
+  await setUpAndSignIn(await others.newPage(), admin)
+  await others.close()
+  await setUpAndSignIn(page, member)
+  const bar = page.getByRole('link', { name: 'Anda sekarang admin rumah tangga Anda' })
+  await expect(successorBar(page)).toBeVisible()
+  await expect(bar).toHaveCount(0)
+
+  await query('update users set switched_off_at = now() where username = $1', [admin.username])
+  await page.goto('/')
+  await bar.click()
+  await expect(page).toHaveURL('/households/people')
+  const add = page.getByRole('form', { name: 'Tambah pengguna' })
+  await expect(add.getByRole('button', { name: 'Tambahkan' })).toBeVisible()
+  await expect(add.getByRole('button', { name: 'Ajukan' })).toHaveCount(0)
+})
+
 test('the bars come and go as the user moves by links, without the app being loaded again', async ({
   page,
   browser,
 }) => {
-  // Without an admin every step is a request.
+  // With only an admin who cannot sign in every step is a request.
   const role = 'manager'
   const user = await createUser({ role })
   const { household, username } = user
+  await createUser({ household })
   const [siti, joko] = [await createUser({ household, role }), await createUser({ household, role })]
   const others = await browser.newContext()
   const theirs = await others.newPage()
@@ -335,10 +359,11 @@ test('an answer to a request that was just closed is told so above the lists, un
   page,
   browser,
 }) => {
-  // Without an admin every step is a request.
+  // With only an admin who cannot sign in every step is a request.
   const role = 'manager'
   const user = await createUser({ role })
   const { household } = user
+  await createUser({ household })
   const second = await createUser({ household, role })
   const newPage = async () => (await browser.newContext()).newPage()
   const [siti, joko, locked] = [await newPage(), await newPage(), await newPage()]
```

```diff
diff --git a/tests/e2e/focus.spec.ts b/tests/e2e/focus.spec.ts
--- a/tests/e2e/focus.spec.ts
+++ b/tests/e2e/focus.spec.ts
@@ -87,8 +87,9 @@ test('giving access keeps the focus on the button, is sent once, and taking it b
 })
 
 test('after a request is refused the focus is on the heading of its list', async ({ page, browser }) => {
-  // Without an admin, adding a user is a request.
+  // With only an admin who cannot sign in, adding a user is a request.
   const user = await createUser({ role: 'manager' })
+  await createUser({ household: user.household })
   const siti = await createUser({ household: user.household, role: 'manager' })
   const others = await browser.newContext()
   const theirs = await others.newPage()
```

```diff
diff --git a/tests/e2e/reset.spec.ts b/tests/e2e/reset.spec.ts
--- a/tests/e2e/reset.spec.ts
+++ b/tests/e2e/reset.spec.ts
@@ -35,8 +35,9 @@ async function ask(page: Page, username: string) {
 
 test('a member gets back in with the approval of an admin, after the days of waiting', async ({ page, browser }) => {
   const budi = await createUser({ role: 'reader' })
-  const old = { ...budi, ...(await setUpAndSignIn(page, budi)) }
+  // Before Budi signs in: a household without an admin would make Budi one.
   const siti = await createUser({ household: budi.household })
+  const old = { ...budi, ...(await setUpAndSignIn(page, budi)) }
   const theirs = await (await browser.newContext()).newPage()
   await setUpAndSignIn(theirs, siti)
   const locked = await (await browser.newContext()).newPage()
```

- [ ] **Step 6: Run them**

Run: `npm run test:e2e -- people focus reset`
Expected: PASS, 19 tests. Then `npx tsc --noEmit`, `npm run lint`: no findings.

- [ ] **Step 7: Commit**

```bash
git add src messages tests/e2e
git commit -m "feat: a bar tells the household who became its admin (#87)"
```

## Sweep

Review #1 at 3bb3474, amendments 3 and 4 of the spec. The correction of this plan is above, in the Global Constraints.

### Task 3: Whose role was taken away comes last, and the tests that were missing

**Files:**
- Modify: `docs/circuit/sectors/access.md`
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/modules/access/roles.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/roles.test.ts`
- Test: `src/modules/access/succession.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: `nextAdmins` and `hasOtherAdmin` from Task 1; `newAdmins` and the bar from Task 2.
- Produces: nothing new; `nextAdmins` keeps its signature.

The blocks are unified diffs against the branch; each can be saved to a file and applied with `git apply`.

- [ ] **Step 1: The tests**

```diff
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -362,7 +362,7 @@ test('the bars: each when it has something to say, the one about being switched
 
 test('the bar about a new admin: for them and for their household, for 30 days and while they are one', async () => {
   const why = (who: string) =>
-    `of your household: it had none left, and of those who can sign in, ${who} been in it longest.`
+    `of your household: it had none left, and of those who can take the role, ${who} been in it longest.`
   const OWN = `You are now an admin ${why('you have')}`
   const OF = `Budi Contoh is now an admin ${why('Budi Contoh has')}`
   const barsOf = async (user: string) => {
@@ -397,6 +397,25 @@ test('the bar about a new admin: for them and for their household, for 30 days a
   for (const user of [budi, siti]) expect(await barsOf(user)).not.toContain('now an admin')
 })
 
+test('two new admins have one bar each, the newer first, also when one became admin twice', async () => {
+  const people = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
+  const barsOfSiti = async () => {
+    await signInAs(siti)
+    return (await html(Notices())).match(/You are now an admin|Budi Contoh is now an admin/g)
+  }
+  for (const id of [budi, siti]) await people(id, { role: 'manager' })
+  await settle()
+  await people(budi, { switched_off_at: new Date() })
+  await settle()
+  await people(budi, { switched_off_at: null })
+  expect(await barsOfSiti()).toEqual(['You are now an admin', 'Budi Contoh is now an admin'])
+
+  for (const id of [budi, siti]) await people(id, { role: 'manager' })
+  await settle()
+  await people(siti, { role: 'admin' })
+  expect(await barsOfSiti()).toEqual(['Budi Contoh is now an admin', 'You are now an admin'])
+})
+
 test('the bar about a new admin goes when they are switched off or move away', async () => {
   const OF = 'Budi Contoh is now an admin'
   const barsOf = async (user: string) => {
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -855,7 +855,7 @@ test('of two calls by one user at once, one starts a household', async () => {
   expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(2)
 })
 
-test('joining a household without an admin asks its own users and nobody related to it, and they let the user move', async () => {
+test('joining a household without an admin who can act asks its own users and nobody related to it, and they let the user move', async () => {
   const parent = await addHousehold()
   const there = await addHousehold(parent)
   for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
diff --git a/src/modules/access/roles.test.ts b/src/modules/access/roles.test.ts
--- a/src/modules/access/roles.test.ts
+++ b/src/modules/access/roles.test.ts
@@ -205,6 +205,60 @@ describe('a household without an admin', () => {
     expect(await events()).toEqual([madeAdmin(citra)])
   })
 
+  describe('when the role was taken away from the one longest in it', () => {
+    const roleTaken = (subject: string, more: object = {}) =>
+      db
+        .insertInto('access_requests')
+        .values({
+          kind: 'role_take',
+          outcome: 'done',
+          closed_at: day(20),
+          subject_user_id: subject,
+          household_id: rumah,
+          ...more,
+        })
+        .execute()
+    const roleSet = (subject: string, at: Date, detail: object) =>
+      db
+        .insertInto('access_events')
+        .values({ kind: 'role_set', subject_user_id: subject, at, detail: JSON.stringify(detail) })
+        .execute()
+
+    test('the next one gets it, unless nobody else is able, and that does not put them first again', async () => {
+      await roleSet(ani, day(19), { household: rumah, role: 'admin' })
+      await roleTaken(ani)
+      await roleSet(ani, day(21), { household: rumah, role })
+      await roleSet(ani, day(21), { household, role: 'admin' })
+      await roleSet(citra, day(21), { household: rumah, role: 'admin' })
+      await fillAdmins()
+      expect(await adminsOf(rumah)).toEqual([bima])
+
+      for (const id of [bima, citra]) await set(id, { role, switched_off_at: new Date() })
+      await fillAdmins()
+      expect(await adminsOf(rumah)).toEqual([ani])
+
+      await set(ani, { role })
+      for (const id of [bima, citra]) await set(id, { switched_off_at: null })
+      await fillAdmins()
+      expect(await adminsOf(rumah)).toEqual([bima])
+    })
+
+    test('they get it when an admin has made them one again since', async () => {
+      await roleTaken(ani)
+      await roleSet(ani, day(21), { household: rumah, role: 'admin' })
+      await fillAdmins()
+      expect(await adminsOf(rumah)).toEqual([ani])
+    })
+
+    test('they get it when it was taken away in another household, or a request had another end or aim', async () => {
+      await roleTaken(ani, { household_id: household })
+      await roleTaken(ani, { outcome: 'refused' })
+      await roleTaken(ani, { kind: 'user_on' })
+      await fillAdmins()
+      expect(await adminsOf(rumah)).toEqual([ani])
+    })
+  })
+
   test('is none while an admin is there who cannot sign in, or who has never set up and has a valid code', async () => {
     const away = await addAdminWhoIsAway(rumah)
     await fillAdmins()
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -230,6 +230,26 @@ describe('when the only admin of a household is switched off', () => {
     expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
   })
 
+  test('the heir and not the one longest there becomes one when the other admin is switched off', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
+    await addUser(household, { switched_off_at: new Date() })
+    await sitiIsSwitchedOff()
+    expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
+    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+  })
+
+  test('the one longest there and not the heir becomes one after a member who could not sign in', async () => {
+    await setSuccessor(siti, ari)
+    await db.updateTable('users').set({ password_hash: null, role: 'manager' }).where('id', '=', siti).execute()
+    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
+    await addUser(household, { added_by: budi, ...code })
+    await sitiIsSwitchedOff()
+    expect([await role(ari), await role(budi)]).toEqual(['reader', 'admin'])
+    const detail = { household, role: 'admin', longest: true }
+    expect(await events('role_set')).toEqual([{ actor: null, subject: budi, detail }])
+  })
+
   test('the heir is the first able user along the chain', async () => {
     const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: ari })
     await setSuccessor(siti, gone)
```

- [ ] **Step 2: Run them and see which fail**

Run: `npm test -- src/modules/access/roles src/modules/access/succession src/modules/access/people-pages src/modules/access/request-kinds`
Expected: 2 failed. In `roles.test.ts` "the next one gets it, unless nobody else is able, and that does not put them first again": the one whose role was taken away is admin. In `people-pages.test.tsx` "the bar about a new admin: for them and for their household …": the old text.

The other new tests hold conditions that are right already, so they pass; Step 5 shows each of them failing.

- [ ] **Step 3: The order, the texts and the circuit**

```diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -20,7 +20,7 @@ Users, sign-in, households, taxpayers, and who may do what.
 - Access is given by policies, down to the single action on the single kind of record, and also to a user of another household. A grant covers one taxpayer or one single record, lists its exact actions, and lasts until it is taken back or until its end date. (ruled 2026-12-23, #1, #12)
 - A taxpayer's keeper and the admins of its household give and take back access to its books; for a private account, only its owner; for a personal document, only the keeper. Access cannot be passed on. (ruled 2026-12-23, #12; 2026-12-30, #63)
 - A household's documents are corrected and removed by its admins and its members who manage; only an admin gives and takes back access to them. (ruled 2026-12-30, #63)
-- An admin makes a member an admin and gives up their own role while another able admin is there; a household's only admin who is switched off is followed as admin by their heir in the household. A household that has users who can sign in, and no admin who is not switched off, gets one at once and by itself: the one of them who has been in it longest. An admin who has never set up counts only while their setup code is valid. Every member adds the one taxpayer record that is themselves; only an admin adds another. A keeper keeps what a keeper may do, whatever their role. (ruled 2026-12-30, #63, #87)
+- An admin makes a member an admin and gives up their own role while another able admin is there; a household's only admin who is switched off is followed as admin by their heir in the household. A household that has users who can sign in, and no admin who is not switched off, gets one at once and by itself: the one of them who has been in it longest, and somebody whose admin role was taken away there only when nobody else can sign in. An admin who has never set up counts only while their setup code is valid. Every member adds the one taxpayer record that is themselves; only an admin adds another. A keeper keeps what a keeper may do, whatever their role. (ruled 2026-12-30 and 2026-12-31, #63, #87)
 - Related people take the admin role from an admin by approval, never from the household's only admin who can act; that person is then a member who manages. (ruled 2026-12-30, #64)
 
 ## How it is built
diff --git a/messages/en/people.json b/messages/en/people.json
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -8,8 +8,8 @@
     "save": "Save the role",
     "of": "Role of {name}",
     "lastAdmin": "A household needs at least one admin. Make somebody else an admin first.",
-    "nowAdmin": "You are now an admin of your household: it had none left, and of those who can sign in, you have been in it longest.",
-    "nowAdminOf": "{name} is now an admin of your household: it had none left, and of those who can sign in, {name} has been in it longest."
+    "nowAdmin": "You are now an admin of your household: it had none left, and of those who can take the role, you have been in it longest.",
+    "nowAdminOf": "{name} is now an admin of your household: it had none left, and of those who can take the role, {name} has been in it longest."
   },
   "users": {
     "add": "Add a user",
diff --git a/messages/id/people.json b/messages/id/people.json
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -8,8 +8,8 @@
     "save": "Simpan peran",
     "of": "Peran {name}",
     "lastAdmin": "Rumah tangga harus punya setidaknya satu admin. Jadikan orang lain admin dahulu.",
-    "nowAdmin": "Anda sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa masuk, Anda yang paling lama berada di dalamnya.",
-    "nowAdminOf": "{name} sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa masuk, {name} yang paling lama berada di dalamnya."
+    "nowAdmin": "Anda sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa mengambil peran itu, Anda yang paling lama berada di dalamnya.",
+    "nowAdminOf": "{name} sekarang admin rumah tangga Anda: rumah tangga ini tidak punya admin lagi, dan di antara yang bisa mengambil peran itu, {name} yang paling lama berada di dalamnya."
   },
   "users": {
     "add": "Tambah pengguna",
diff --git a/messages/zh/people.json b/messages/zh/people.json
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -8,8 +8,8 @@
     "save": "保存角色",
     "of": "{name} 的角色",
     "lastAdmin": "家庭至少需要一名管理员。请先将其他人设为管理员。",
-    "nowAdmin": "您现在是您家庭的管理员：该家庭已没有管理员，而在能登录的成员中，您在其中时间最长。",
-    "nowAdminOf": "{name} 现在是您家庭的管理员：该家庭已没有管理员，而在能登录的成员中，{name} 在其中时间最长。"
+    "nowAdmin": "您现在是您家庭的管理员：该家庭已没有管理员，而在可以担任此职的成员中，您在其中时间最长。",
+    "nowAdminOf": "{name} 现在是您家庭的管理员：该家庭已没有管理员，而在可以担任此职的成员中，{name} 在其中时间最长。"
   },
   "users": {
     "add": "添加用户",
diff --git a/src/modules/access/roles.ts b/src/modules/access/roles.ts
--- a/src/modules/access/roles.ts
+++ b/src/modules/access/roles.ts
@@ -65,7 +65,8 @@ export async function adminAfter(
 
 /**
  * Who becomes admin of each household, or of the one given, that has able users and no admin who counts: the able user who
- * has been in it longest. An admin counts who is not switched off, and before their first setup only while their code works.
+ * has been in it longest, and one whose admin role was taken away there only when nobody else is able. An admin counts who
+ * is not switched off, and before their first setup only while their code works.
  */
 async function nextAdmins(on: Kysely<DB>, household: string | null = null) {
   const { rows } = await sql<{ user: string; household: string }>`
@@ -79,6 +80,18 @@ async function nextAdmins(on: Kysely<DB>, household: string | null = null) {
           and (admins.added_by is null or admins.setup_code_expires_at > now())
       )
     order by household_id,
+      -- Whom an admin of the household has made admin again since, or who followed one, is like anybody else.
+      exists (
+        select from access_requests as taken
+        where taken.kind = 'role_take' and taken.outcome = 'done'
+          and taken.subject_user_id = users.id and taken.household_id = users.household_id
+          and not exists (
+            select from access_events
+            where kind = 'role_set' and subject_user_id = users.id and at > taken.closed_at
+              and detail @> jsonb_build_object('household', users.household_id, 'role', 'admin')
+              and not detail @> '{"longest": true}'
+          )
+      ),
       coalesce((select max(at) from access_events where kind = 'user_moved' and subject_user_id = users.id), created_at),
       created_at, id`.execute(on)
   return rows
```

- [ ] **Step 4: Run the tests again**

Run the command of Step 2, then `npx tsc --noEmit`, `npx eslint src/modules/access`, `npx prettier --check .` and `python3 <pitcall>/scripts/circuit.py check`.
Expected: all pass.

- [ ] **Step 5: Each condition once without it**

Take one out, run the test file, put it back. Each turns the named test red.

| Without | Red |
|---|---|
| `switched_off_at is null` in `hasOtherAdmin` | "the heir and not the one longest there becomes one when the other admin is switched off" |
| `user.role === 'admin' &&` in `adminAfter` | "the one longest there and not the heir becomes one after a member who could not sign in" |
| the `orderBy` in `newAdmins`; or `min` for its `max`; or `access_events.id` added to its `groupBy` | "two new admins have one bar each, the newer first, also when one became admin twice" |
| in the new term: the subject of the request, `at > taken.closed_at`, the household, the role, the subject or `longest` of the event | "the next one gets it, unless nobody else is able, and that does not put them first again" |
| in the new term: the whole `not exists` | "they get it when an admin has made them one again since" |
| in the new term: the kind, the outcome or the household of the request | "they get it when it was taken away in another household, or a request had another end or aim" |

- [ ] **Step 6: The whole suite, then commit**

Run: `npm test`
Expected: all pass.

```bash
git add docs/circuit messages src
git commit -m "feat: whoever had the admin role taken away gets it back last (#87)"
```

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the step and every fixture it needs, or the unit tests fail in between |
| 2 | 2 | reads the events of Task 1 and shares `people-pages.test.tsx` with it |
| 3 | 3 | the sweep: one task, for its parts share `roles.ts` and the test files |
