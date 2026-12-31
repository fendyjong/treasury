# An admin decides about members, and the votes about people go: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Who is in a household is decided by its admin alone, who is its admin by a server admin, and nobody votes on a person any more.

**Architecture:** The steps in `src/modules/access/request-kinds.ts` ask for an able admin of the household under the locks they have today, and are made and closed at once as requests that nobody is asked about. The rules on objections and on silence go from `request-outcome.ts` and `requests.ts`. A server admin gets one new step, `switchOnAgain`, and two migrations end the open votes and drop the column of objections.

**Tech Stack:** Next.js 16, React 19, Kysely on PostgreSQL, next-intl, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/114#issuecomment-8244247933 (version 3)

## Global Constraints

- Spec check: 4 mismatches the code settles, 0 decisions, at 1e15606
- Spec mismatch: the spec says `withoutAbleAdmin` of `test-support.ts` stays for what still needs it; the code has no test left that needs it once the tests the spec names are changed (src/modules/access/test-support.ts:64); the plan follows the code: it goes, and `addAdminWhoIsAway`, which three test files use, stays with its comment put right.
- Spec mismatch: the spec says `switchOnAgain` makes its request with `openRequest` as `removeAdmin` does; the code calls `openRequest` there only because `propose` does not tell the request's id (src/modules/access/server.ts:117), which this step does not need; the plan follows the code: it calls `propose`, which wraps `openRequest` and refuses with `requests.failed` as `removeAdmin` does by hand.
- Spec mismatch: the spec puts the test that the command `reset` gives a code after switching on again into `server.test.ts`; the code runs `reset` only from scripts/admin.test.ts:13; the plan follows the code: the test stands there.
- Spec mismatch: the spec has the tests of `succession.test.ts` take the admin's or the server admin's step; the code has one, "the one longest there and not the heir becomes one after a member who could not sign in", about a member who is switched off while no admin can act (src/modules/access/succession.test.ts:242), which no step does any more; the plan follows the code: that test goes.
- Not changed, for the reviewers to know: the red bar about what a server admin did shows for 30 days, also to somebody who was switched on again meanwhile. It is true, and the spec does not touch it.
- The repository is public: invented examples only. No real name or figure in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The server refuses, not only the page: a member, an admin of another household, somebody switched off and somebody signed out are denied each step, and the mark of a server admin gives no step of a household.
- Refusals: `users.adminOnly` for a user of the household who is no able admin; `users.notFound` for a name outside the own household; `users.byServerAdmin` for switching another admin off; `requests.nobody` for a move into a household without an able admin; `denied` for `switchOnAgain`.
- "Can sign in" is `isAble` everywhere: switched on and with a password.
- Locks: the user's row first, then the household (`lockHousehold`); what is decided is read after both.
- What an admin or a server admin does alone keeps its row in `access_requests`, made and closed at once: the log and the rule on who becomes admin next read it.
- Votes stay for handing a taxpayer to another household and for deleting an empty household, and a lost sign-in keeps its approval. An open request of these kinds is untouched, by the code and by the migration.
- The outcome `objected` stays in the type `Outcome` and in the table's check.
- Indonesian, English and Chinese hold the same keys. The texts are those of the spec's table, copied exactly.
- Permissions stay simple: a way that only a dishonest person with a role could use is a note, not a finding to fix. Outsiders, leaks, broken checks and lost data are held to strictly.
- Deletion beats addition: what nothing calls any more goes, in code, texts, tests and comments.
- The circuit's lines are on the branch already. Do not write the numbers of the old issues whose rulings changed into code, tests or this plan.
- Not in this issue: the reset by e-mail, the vote for a server admin, and what a household with nobody left does.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the steps, on which everything rests |
| 2 | 2 | shares `people-actions.ts` and the texts with Task 1 |
| 3 | 3, 4 | disjoint files; 3 needs Task 1, 4 needs Task 2 |
| 4 | 5 | the browser tests need every screen as it ends |
| 5 | 6 | the sweep of review #1, amendment 2 of the spec |

### Task 1: An admin decides alone, and nobody proposes a step against a person

**Files:**
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/households/people/page.tsx`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Test: `src/modules/access/people-actions.test.ts`
- Modify: `src/modules/access/people-actions.ts`
- Modify: `src/modules/access/people-data.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `src/modules/access/request-kinds.test.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/reset-pages.test.tsx`
- Test: `src/modules/access/server.test.ts`
- Modify: `src/modules/access/server.ts`
- Test: `src/modules/access/succession.test.ts`
- Test: `src/modules/access/test-support.ts`
- Test: `src/modules/books/visible.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing
- Produces: `proposeUser(displayName, typed)`, `proposeSwitch(typed, to: 'off' | 'on')`, `proposeJoin(typed)`, `newUsers()` and `makeSetupCode(id)` with the signatures they have, for an able admin only; `proposeRoleTake` is gone; `makeWay` is called without its last argument by everybody; `peoplePage()` without `hasAdmin`; `AddUserForm` without properties; `withoutAbleAdmin` of `test-support.ts` is gone.

The steps of `request-kinds.ts` belong to an able admin of the household, asked under the locks they have today: the user's row first, then the household. Nobody is asked, so `adminDecides` is always set and each is done at once. `switchOn` brings a former admin back as `manager`. Whether a user name is taken is told to an admin only. The tests of requests, races and settling move to the kinds that still go by approval, and the tests elsewhere that needed somebody switched off take the admin's or the server admin's step.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the tests in**

```bash
put tests
```

````diff tests
diff --git a/src/modules/access/people-actions.test.ts b/src/modules/access/people-actions.test.ts
index 49d9a5a..fc790ce 100644
--- a/src/modules/access/people-actions.test.ts
+++ b/src/modules/access/people-actions.test.ts
@@ -9,7 +9,6 @@ import {
   handTaxpayerOver,
   joinHousehold,
   makeCode,
-  objectToRequest,
   saveSuccessor,
   setRoleAction,
   startOwnHousehold,
@@ -52,7 +51,7 @@ test('a form with nothing in it is refused by every action, and no page is made
   expect(await saveSuccessor(null, empty)).toEqual(refused('users.notFound'))
   for (const action of [startOwnHousehold, joinHousehold, handTaxpayerOver])
     expect(await action(null, empty)).toEqual(refused('move.confirmNeeded'))
-  for (const action of [deleteHousehold, answerRequest, objectToRequest, withdrawRequest, makeCode, setRoleAction])
+  for (const action of [deleteHousehold, answerRequest, withdrawRequest, makeCode, setRoleAction])
     expect(await action(null, empty)).toEqual(refused('denied'))
   expect(revalidatePath).not.toHaveBeenCalled()
 })
@@ -60,16 +59,10 @@ test('a form with nothing in it is refused by every action, and no page is made
 test('each action does its step and makes the pages and the bars anew', async () => {
   const shop = await addTaxpayerOf(budi, household)
   const confirm = 'on'
-  expect(await switchUser(null, formOf({ username: 'siti', to: 'take' }))).toEqual({ ok: true, done: false })
-  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
   expect(await saveSuccessor(null, formOf({ username: 'siti' }))).toEqual({ ok: true })
-  expect(await switchUser(null, formOf({ username: 'siti', to: 'off' }))).toEqual({ ok: true, done: false })
-  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
+  await addAbleUser(household, { username: 'joko', role: 'manager' })
+  expect(await switchUser(null, formOf({ username: 'joko', to: 'off' }))).toEqual({ ok: true, done: true })
   expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: true })
-  await signInAs(siti)
-  expect(await switchUser(null, formOf({ username: 'budi', to: 'off' }))).toEqual({ ok: true, done: false })
-  await signInAs(budi)
-  expect(await objectToRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
   const { id: user } = await db.selectFrom('users').select('id').where('username', '=', 'ari').executeTakeFirstOrThrow()
   expect(await makeCode(null, formOf({ user }))).toEqual({
     ok: true,
@@ -86,9 +79,10 @@ test('each action does its step and makes the pages and the bars anew', async ()
   await signInAs(budi)
   await addAbleUser(await addHousehold(), { username: 'jauh' })
   expect(await joinHousehold(null, formOf({ username: 'jauh', confirm }))).toEqual({ ok: true, done: false })
+  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
   expect(await startOwnHousehold(null, formOf({ name: 'Rumah Baru', country: 'ID', confirm }))).toEqual({ ok: true })
 
-  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(14).fill(['/', 'layout']))
+  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(10).fill(['/', 'layout']))
 })
 
 test('a hand-over with the box for an own record makes it one', async () => {
@@ -98,9 +92,11 @@ test('a hand-over with the box for an own record makes it one', async () => {
   expect(taxpayer).toEqual({ keeper_user_id: siti, is_self: true })
 })
 
+/** Budi asks to delete an empty household, and Siti is asked. */
+const askSiti = async () => deleteHousehold(null, formOf({ household: await addHousehold(household) }))
+
 test('an answer to a request that is closed already is refused, and the pages are made anew without it', async () => {
-  await addAbleUser(household, { username: 'joko' })
-  await switchUser(null, formOf({ username: 'joko', to: 'off' }))
+  await askSiti()
   const request = await newest()
   await signInAs(siti)
   await answerRequest(null, formOf({ request, answer: 'refuse' }))
@@ -120,11 +116,15 @@ test('sets a role and makes the pages anew, and a refusal is an answer', async (
 })
 
 test('an answer that is neither yes nor no is refused, and the request stays unanswered', async () => {
-  await addAbleUser(household, { username: 'joko' })
-  await switchUser(null, formOf({ username: 'joko', to: 'off' }))
+  await askSiti()
   const request = await newest()
   await signInAs(siti)
   expect(await answerRequest(null, formOf({ request, answer: 'maybe' }))).toEqual(refused('denied'))
   const asked = await db.selectFrom('access_request_people').select('answer').execute()
   expect(asked).toEqual([{ answer: null }])
 })
+
+test('the step that took the admin role away is none of this page any more', async () => {
+  expect(await switchUser(null, formOf({ username: 'siti', to: 'take' }))).toEqual(refused('denied'))
+  expect(await db.selectFrom('access_requests').select('id').execute()).toEqual([])
+})
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index 7d15376..9cec4ea 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -11,28 +11,12 @@ import { createTranslator, NextIntlClientProvider } from 'next-intl'
 import { randomUUID } from 'node:crypto'
 import { renderToStaticMarkup } from 'react-dom/server'
 import { beforeEach, expect, test, vi } from 'vitest'
-import {
-  proposeDeletion,
-  proposeJoin,
-  proposeRoleTake,
-  proposeSwitch,
-  proposeUser,
-  startHousehold,
-} from './request-kinds'
-import { answer, object, settle } from './requests'
+import { proposeDeletion, proposeJoin, proposeUser, startHousehold } from './request-kinds'
+import { answer, settle } from './requests'
 import { setRole } from './roles'
 import { removeAdmin } from './server'
 import { handOver, nameSuccessor } from './succession'
-import {
-  addAbleUser,
-  addHousehold,
-  addTaxpayerOf,
-  addUser,
-  newBrowser,
-  passDays,
-  signInAs,
-  withoutAbleAdmin,
-} from './test-support'
+import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -139,27 +123,27 @@ test('the people page shows the role of each user, and the choices to an admin o
   expect(theirs).not.toContain('<form')
 })
 
-test('an admin adds a user alone, the others do not, and where no admin can act everybody proposes', async () => {
-  const HINT = "Adding a member and switching one off or on is done by the household's admin."
+test('an admin has the forms to add a user and to switch one off or on, and a member has neither', async () => {
   const joko = await addAbleUser(household, { role: 'manager' })
   const own = await html(PeoplePage())
   expect(own).toMatch(/aria-label="Add a user".*>Add<\/button>/)
-  expect(own).not.toContain('Propose</button>')
-  expect(own).not.toContain(HINT)
+  for (const to of ['off', 'on']) expect(own).toContain(`value="${to}"`)
+  expect(own).not.toContain('value="take"')
+
+  // Also while no admin can sign in.
+  for (const password_hash of ['set', null]) {
+    await db.updateTable('users').set({ password_hash }).where('id', 'in', [budi, siti]).execute()
+    await signInAs(joko)
+    const theirs = await html(PeoplePage())
+    for (const text of ['Add a user', 'Switch a user off or on', 'name="to"', 'Switched off'])
+      expect(theirs).not.toContain(text)
+  }
 
-  await signInAs(joko)
+  await addUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
   const theirs = await html(PeoplePage())
-  expect(theirs).not.toContain('Add a user')
-  expect(theirs).toContain(HINT)
-  // Steps against an admin are still theirs to propose.
-  for (const page of [own, theirs]) for (const to of ['off', 'on', 'take']) expect(page).toContain(`value="${to}"`)
-  expect(theirs).toContain('Take the admin role away')
-
-  // An admin who cannot sign in does not count.
-  await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [budi, siti]).execute()
-  const alone = await html(PeoplePage())
-  expect(alone).toMatch(/aria-label="Add a user".*>Propose<\/button>/)
-  expect(alone).not.toContain(HINT)
+  expect(theirs).toContain('>Switched off</h2>')
+  expect(theirs).toContain('Tidak Aktif (pergi)')
+  expect(theirs).not.toContain('name="to"')
 })
 
 test('after a move, the own record and the one left behind are both listed with their households', async () => {
@@ -192,54 +176,8 @@ test('an empty household is listed by its day and not by its name, for the peopl
   expect(await html(PeoplePage())).not.toContain('Empty households')
 })
 
-test('switching somebody off, as the proposer, the person and the people asked read it', async () => {
-  await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh' })
-  await proposeSwitch('siti', 'off')
-  const joko = (await db.selectFrom('users').select('id').where('username', '=', 'joko').executeTakeFirstOrThrow()).id
-
-  const own = await requestsAs(budi)
-  expect(own).toContain('Budi Contoh wants to switch off Siti Contoh (siti).')
-  expect(own).toContain('Withdraw')
-  expect(own).not.toContain('Rumah Contoh')
-
-  const theirs = await requestsAs(siti)
-  expect(listed(theirs, 'About you')).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
-  expect(theirs).toContain('Your objection stops this request at once.')
-  expect(theirs).not.toContain('There is nobody else')
-  expect(theirs).toContain('I object')
-
-  const asked = listed(await requestsAs(joko), 'Waiting for your answer')
-  expect(asked).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
-  expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
-  expect(asked).toContain('Approve')
-
-  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
-  await signInAs(siti)
-  await object(id)
-  for (const user of [siti, joko, budi]) expect(await requestsAs(user)).not.toContain('wants to switch off')
-})
-
-test('taking the admin role away, as the person and the people asked read it', async () => {
-  const joko = await addAbleUser(household, { role: 'reader' })
-  await proposeRoleTake('siti')
-  const text = 'Budi Contoh wants to take the admin role away from Siti Contoh (siti)'
-  expect(await requestsAs(budi)).toContain(`${text}.`)
-  const theirs = listed(await requestsAs(siti), 'About you')
-  expect(theirs).toContain(`${text} of Rumah Contoh.`)
-  expect(theirs).toContain('Your objection stops this request at once.')
-  expect(theirs).toContain('I object')
-  const bars = await html(Notices())
-  expect(bars).toMatch(/<a [^>]*bg-red-500[^>]*>Somebody has asked to take your admin role away\./)
-  expect(bars).not.toContain('switch your account off')
-  expect(listed(await requestsAs(joko), 'Waiting for your answer')).toContain(`${text} of Rumah Contoh.`)
-  expect(await html(Notices())).not.toContain('admin role')
-
-  await passDays(20)
-  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
-})
-
 test('the requests page has an empty place for a refusal above its lists and outside every form', async () => {
-  await proposeSwitch('siti', 'off')
+  await proposeDeletion(await addHousehold(household))
   const page = await html(RequestsPage())
   expect(page).toContain('<form')
   const above = page.split('<section')[0]
@@ -247,27 +185,13 @@ test('the requests page has an empty place for a refusal above its lists and out
   expect(above).not.toContain('<form')
 })
 
-test('without anybody to ask, and after 14 days of silence, it tells the 60th day', async () => {
-  await proposeSwitch('siti', 'off')
-  const alone = await requestsAs(siti)
-  expect(alone).toContain('There is nobody else who can approve. Your objection stops this request at once.')
-  expect(alone).toContain(`There is nobody else who can approve. It takes effect on ${dayIn(60)} unless`)
-
-  await db.deleteFrom('access_requests').execute()
-  const joko = await addAbleUser(household)
-  await signInAs(budi)
-  await proposeSwitch('siti', 'off')
-  await passDays(20)
-  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
-})
-
-test('a request that time will not carry out promises no day when nobody is left to answer', async () => {
-  await withoutAbleAdmin()
-  await proposeUser('Ari Contoh', 'ari')
+test('a request promises no day when nobody is left to answer', async () => {
+  await proposeDeletion(await addHousehold(household))
+  expect(await html(RequestsPage())).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
   await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
   const page = await html(RequestsPage())
-  expect(page).toContain('wants to add Ari Contoh')
-  expect(page).not.toMatch(/takes effect|Until/)
+  expect(page).toContain('wants to delete an empty household')
+  expect(page).not.toMatch(/approvals|Until/)
 })
 
 test('who asks to join reads the name they typed, and the people asked read the household', async () => {
@@ -305,31 +229,32 @@ test('a hand-over names who gives and who receives, never the taxpayer', async (
   expect(receiver).not.toContain('<button')
 })
 
-test('switching on again names the household for the people asked', async () => {
-  await addAbleUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
-  await proposeSwitch('pergi', 'on')
-  expect(await html(RequestsPage())).toContain('Budi Contoh wants to switch Tidak Aktif (pergi) on again.')
-  expect(await requestsAs(siti)).toContain('wants to switch Tidak Aktif (pergi) of Rumah Contoh on again.')
-})
-
-test('an answered request leaves the list and the count, and a new user gets a button for the code', async () => {
-  await withoutAbleAdmin()
-  await proposeUser('Ari Contoh', 'ari')
-  const asked = await requestsAs(siti)
-  expect(asked).toContain('Budi Contoh wants to add Ari Contoh (ari) to Rumah Contoh.')
+test('an answered request leaves the list and the count', async () => {
+  await addAbleUser(household)
+  await proposeDeletion(await addHousehold(household))
+  expect(await requestsAs(siti)).toContain('wants to delete the household')
   expect(await html(Notices())).toContain('1 request waits for your answer.')
   await answer((await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()).id, 'approve')
   expect(listed(await html(RequestsPage()), 'Waiting for your answer')).toContain('No requests.')
   expect(await html(Notices())).not.toContain('for your answer')
+})
 
-  await passDays(14)
-  await settle()
-  const own = await requestsAs(budi)
-  expect(own).toContain('Ari Contoh</strong> (ari)')
-  expect(own).toContain('Make a setup code')
+test('a new user gets a button for the code on the page of an admin, and of nobody else', async () => {
+  await proposeUser('Ari Contoh', 'ari')
+  for (const admin of [budi, siti]) {
+    const page = await requestsAs(admin)
+    expect(page).toContain('Ari Contoh</strong> (ari)')
+    expect(page).toContain('Make a setup code')
+  }
+  // Also when the member is the one who added them.
+  const joko = await addAbleUser(household, { role: 'manager' })
+  await db.updateTable('users').set({ added_by: joko }).where('username', '=', 'ari').execute()
+  const theirs = await requestsAs(joko)
+  expect(theirs).not.toContain('Ari Contoh')
+  expect(theirs).not.toContain('Make a setup code')
 })
 
-test('the bars: each when it has something to say, the one about being switched off first and in red', async () => {
+test('the bars: each when it has something to say, the one about a new admin before what waits', async () => {
   expect(await html(Notices())).toContain('You have no successor. Name one now.')
   await nameSuccessor('siti')
   expect(await html(Notices())).toBe('')
@@ -338,27 +263,16 @@ test('the bars: each when it has something to say, the one about being switched
   expect(await html(Notices())).toContain('You have no successor.')
   await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', siti).execute()
 
-  await withoutAbleAdmin()
   await signInAs(siti)
-  await proposeSwitch('budi', 'off')
-  await proposeUser('Ari Contoh', 'ari')
-  await proposeUser('Tuti Contoh', 'tuti')
+  for (let count = 0; count < 2; count++) await proposeDeletion(await addHousehold(household))
+  await db.updateTable('users').set({ role: 'manager' }).where('household_id', '=', household).execute()
   await signInAs(budi)
   const bars = await html(Notices())
-  expect(bars.match(/<a /g)).toHaveLength(2)
-  expect(bars.indexOf('Somebody has asked to switch your account off.')).toBeLessThan(
-    bars.indexOf('2 requests wait for your answer.')
-  )
-  expect(bars.match(/bg-red-500/g)).toHaveLength(2)
-
-  // The one about a new admin stands between them.
-  await db.updateTable('users').set({ role: 'manager' }).where('role', '=', 'admin').execute()
-  const texts = [...(await html(Notices())).matchAll(/<a [^>]*>([^<]*)/g)].map(([, text]) => text)
-  expect(texts).toEqual([
-    expect.stringContaining('switch your account off'),
+  expect([...bars.matchAll(/<a [^>]*>([^<]*)/g)].map(([, text]) => text)).toEqual([
     expect.stringContaining('You are now an admin'),
     expect.stringContaining('2 requests wait'),
   ])
+  expect(bars).not.toContain('bg-red-500')
 })
 
 test('the bar about a new admin: for them and for their household, for 30 days and while they are one', async () => {
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 932597f..598c2ac 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -9,12 +9,11 @@ import {
   newUsers,
   proposeDeletion,
   proposeJoin,
-  proposeRoleTake,
   proposeSwitch,
   proposeUser,
   startHousehold,
 } from './request-kinds'
-import { answer, object, openRequests, settle, type Proposed } from './requests'
+import { answer, openRequests, settle, type Proposed } from './requests'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { finishSetup } from './sign-in'
 import { nameSuccessor } from './succession'
@@ -28,7 +27,6 @@ import {
   newBrowser,
   passDays,
   signInAs,
-  withoutAbleAdmin,
 } from './test-support'
 import { codeAt, newKey, stepAt, toBase32 } from './totp'
 
@@ -107,20 +105,23 @@ const finish = (username: string, setupCode: string) => {
   return finishSetup(null, form)
 }
 
-test('without an admin who can act a user alone adds another at once, and with a second one it waits', async () => {
-  await withoutAbleAdmin()
-  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
-  const siti = await named('siti')
-  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
-  expect(await events()).toEqual([['user_added', budi, siti.id, { household }]])
-
-  // Siti has not set up, so she cannot be asked yet.
-  expect(await proposeUser('Joko Contoh', 'joko')).toEqual(atOnce)
-  await db.updateTable('users').set({ password_hash: 'set' }).where('added_by', 'is not', null).execute()
-  expect(await proposeUser('Wati Contoh', 'wati')).toEqual(waits)
-  expect(await asked()).toEqual([siti.id, (await named('joko')).id].sort())
-  await everybodyApproves()
-  expect((await named('wati')).added_by).toBe(budi)
+test('while no admin can sign in, nobody is added, switched off or on, or let in, and no member becomes admin', async () => {
+  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
+  await addAbleUser(household, { username: 'siti', role: 'reader' })
+  await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
+  const jauh = await addAbleUser(await addHousehold())
+  await db.updateTable('users').set({ password_hash: null }).where('id', '=', budi).execute()
+  await signInAs(joko)
+  for (const act of [
+    () => proposeUser('Ari Contoh', 'ari'),
+    () => proposeSwitch('siti', 'off'),
+    () => proposeSwitch('pergi', 'on'),
+  ])
+    await expect(act()).rejects.toMatchObject(key('users.adminOnly'))
+  await signInAs(jauh)
+  await expect(proposeJoin('joko')).rejects.toMatchObject(key('requests.nobody'))
+  expect(await requests()).toEqual([])
+  expect((await user(joko))!.role).toBe('manager')
 })
 
 test('a user is not added with a bad or a taken name, and nothing is stored', async () => {
@@ -130,21 +131,7 @@ test('a user is not added with a bad or a taken name, and nothing is stored', as
   expect(await requests()).toEqual([])
 })
 
-test('adding a user lapses when the proposer has moved away', async () => {
-  const siti = await addAbleUser(household)
-  await withoutAbleAdmin()
-  await proposeUser('Joko Contoh', 'joko')
-  await db
-    .updateTable('users')
-    .set({ household_id: await addHousehold() })
-    .where('id', '=', budi)
-    .execute()
-  await signInAs(siti)
-  await answer((await requests())[0].id, 'approve')
-  expect((await requests())[0].outcome).toBe('lapsed')
-})
-
-test('the code of the one who added a user finishes the setup, a second one replaces it, and nobody else makes one', async () => {
+test('the code of an admin finishes the setup, a second one replaces it, and nobody else makes one', async () => {
   await proposeUser('Siti Contoh', 'siti')
   const { id } = await named('siti')
   expect(await newUsers()).toEqual([{ id, username: 'siti', name: 'Siti Contoh' }])
@@ -154,6 +141,8 @@ test('the code of the one who added a user finishes the setup, a second one repl
   expect((await events()).slice(1)).toEqual(Array(2).fill(['setup_code_made', budi, id, null]))
 
   const others = [await addAbleUser(household, { role: 'manager' }), await addAbleUser(await addHousehold(household))]
+  // Whoever added the user makes no code either, once they are no admin.
+  await db.updateTable('users').set({ added_by: others[0] }).where('id', '=', id).execute()
   for (const other of others) {
     await signInAs(other)
     expect(await newUsers()).toEqual([])
@@ -180,121 +169,34 @@ test('a newcomer who sets up in a household without an admin becomes its admin',
   expect(await currentUser()).toMatchObject({ id: ari, role: 'admin' })
 })
 
-test('who may propose to switch a user off: a related person or the successor they named', async () => {
-  const child = await addHousehold(household)
-  await addAbleUser(child, { username: 'siti' })
-  await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
-  await addAbleUser(await addHousehold(), { username: 'asing' })
-
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
-  for (const name of ['asing', 'nobody', 'x!'])
-    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.notFound'))
-  await expect(proposeSwitch(' BUDI ', 'off')).rejects.toMatchObject(key('users.self'))
-  await expect(proposeSwitch('siti', 'on')).rejects.toMatchObject(key('users.alreadySo'))
-  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.alreadyOpen'))
-  expect(await asked()).toEqual([])
-})
-
-test('switching off asks everybody related to the person, without the proposer and the person', async () => {
-  const parent = await addHousehold()
-  const beside = await addHousehold(parent)
-  await db.updateTable('households').set({ parent_id: parent }).where('id', '=', household).execute()
-  const [ayu, dewi] = [await addAbleUser(parent), await addAbleUser(beside)]
-  const siti = await addAbleUser(household, { username: 'siti' })
-  await addUser(household)
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  expect(await asked()).toEqual([ayu, dewi].sort())
-  const [request] = await requests()
-  expect(request).toMatchObject({ subject_user_id: siti, household_id: household, once: siti })
-  await everybodyApproves()
-  expect(await user(siti)).toBeUndefined()
-})
-
-test('a person nobody is related to is switched off by their successor after 60 days, who does not bring them back', async () => {
-  const jauh = await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
-  await addTaxpayerOf(jauh, (await user(jauh))!.household_id)
-  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
-  await passDays(59)
-  await settle()
-  expect((await user(jauh))!.switched_off_at).toBeNull()
-  await passDays(1)
-  await settle()
-  expect((await user(jauh))!.switched_off_at).not.toBeNull()
-
-  // Nobody of that household can agree, and nobody else is asked.
-  await expect(proposeSwitch('jauh', 'on')).rejects.toThrow(AccessDenied)
-  const rini = await addAbleUser((await user(jauh))!.household_id, { role: 'manager' })
-  expect(await proposeSwitch('jauh', 'on')).toEqual(waits)
-  expect(await asked()).toEqual([rini])
-  await everybodyApproves()
-  // They had been in, so nobody becomes the one who makes their code.
-  expect(await user(jauh)).toMatchObject({ switched_off_at: null, password_hash: 'set', added_by: null })
-  await expect(makeSetupCode(jauh)).rejects.toThrow(AccessDenied)
-})
-
-test('switching on again asks the users of the household and nobody related to it', async () => {
-  const child = await addHousehold(household)
-  const ayu = await addAbleUser(child)
+test('somebody who was an admin comes back as a member who manages', async () => {
   const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
-  const joko = await addAbleUser(household)
-  // Siti's stored role is admin, so Budi, who is one too, does not do it alone.
-  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
-  expect(await asked()).toEqual([joko])
-  await everybodyApproves()
-  expect((await user(siti))!.switched_off_at).toBeNull()
-  expect(await events()).toEqual([['user_switched_on', null, siti, { household }]])
-
-  // Somebody related proposes it, and only the household's own users are asked.
-  await db.deleteFrom('access_request_people').execute()
-  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
-  await signInAs(ayu)
-  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
-  expect(await asked()).toEqual([budi, joko].sort())
-})
-
-test('the only able user left in a household switches a former admin on alone', async () => {
-  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
-  await addAbleUser(await addHousehold(household))
+  await addAbleUser(household)
   expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
-  expect(await switchedOff(siti)).toBe(false)
-})
-
-test('without an admin who can act adding a user asks the users of the household and nobody related to it', async () => {
-  const joko = await addAbleUser(household)
-  await addAbleUser(await addHousehold(household))
-  await withoutAbleAdmin()
-  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
-  expect(await asked()).toEqual([joko])
+  expect(await user(siti)).toMatchObject({ switched_off_at: null, role: 'manager', password_hash: 'set' })
+  expect(await events()).toEqual([
+    ['user_switched_on', budi, siti, { household }],
+    ['role_set', budi, siti, { household, role: 'manager' }],
+  ])
 })
 
-test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
+test('a user who never set up and has a record goes off, on again, and gets a code from any admin', async () => {
   const joko = await addAbleUser(household)
-  await withoutAbleAdmin()
   await proposeUser('Siti Contoh', 'siti')
-  await everybodyApproves()
   const { id } = await named('siti')
   await sql`insert into test_notes (user_id) values (${id})`.execute(db)
 
   await signInAs(joko)
-  for (const to of ['off', 'on'] as const) {
-    await signInAs(joko)
-    await db.deleteFrom('access_request_people').execute()
-    await proposeSwitch('siti', to)
-    await everybodyApproves()
-  }
-  expect(await user(id)).toMatchObject({ added_by: joko, switched_off_at: null })
-  await signInAs(joko)
+  for (const to of ['off', 'on'] as const) expect(await proposeSwitch('siti', to)).toEqual(atOnce)
+  expect(await user(id)).toMatchObject({ switched_off_at: null, role: 'reader' })
   await expect(finish('siti', await makeSetupCode(id))).rejects.toThrow('redirect to /')
   expect((await user(id))!.added_by).toBeNull()
 })
 
 test('a user whose sign-in the command on the server cleared stays without somebody who can make their code', async () => {
-  const siti = await addUser(household, { username: 'siti' })
+  const siti = await addUser(household, { username: 'siti', role: 'reader' })
   await addTaxpayerOf(siti, household)
   await proposeSwitch('siti', 'off')
-  await passDays(60)
-  await settle()
   expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
   expect(await newUsers()).toEqual([])
   await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
@@ -333,136 +235,49 @@ test('an admin switches a member off and on at once, which ends their sessions',
   ])
 })
 
-test('an admin alone closes an older request that waits for approvals, whoever made it', async () => {
-  const siti = await addAbleUser(household, { username: 'siti' })
-  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
-  await addTaxpayerOf(siti, household)
-  // Siti is an admin, so it waits, and then is none any more; nobody can act alone when Joko adds Ari.
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  await withoutAbleAdmin()
-  await signInAs(joko)
-  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
-  await setRoleOf(budi, 'admin')
-
-  await signInAs(budi)
-  expect(await proposeSwitch('siti', 'off')).toEqual(atOnce)
-  expect(await proposeUser('Ari Lain', 'ari')).toEqual(atOnce)
-  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
-    ['user_off', 'lapsed'],
-    ['user_add', 'lapsed'],
-    ['user_off', 'done'],
-    ['user_add', 'done'],
-  ])
-  expect(await switchedOff(siti)).toBe(true)
-  expect(await named('ari')).toMatchObject({ display_name: 'Ari Lain' })
-})
-
-test('an objection holds for 60 days against an admin alone too, when the person is a member by now', async () => {
-  const siti = await addAbleUser(household, { username: 'siti' })
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  await signInAs(siti)
-  await object((await requests())[0].id)
-  await setRoleOf(siti, 'manager')
-  await signInAs(budi)
-  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
-  expect(await switchedOff(siti)).toBe(false)
-  expect(await requests()).toHaveLength(1)
-})
-
-test('an objection holds although the proposer was switched off before it', async () => {
-  const siti = await addAbleUser(household, { username: 'siti' })
-  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
-  await addTaxpayerOf(joko, household)
-  await signInAs(joko)
-  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')]) await propose()
-  await signInAs(budi)
-  expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
-  await signInAs(siti)
-  for (const { id } of (await requests()).filter(({ subject_user_id }) => subject_user_id === siti)) await object(id)
-
-  await signInAs(budi)
-  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')])
-    await expect(propose()).rejects.toMatchObject(key('users.objectedLately'))
-})
-
-test('an older request that was objected to and is still open holds an admin alone up too', async () => {
-  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
-  // As the rules before this one left it.
-  await db
-    .insertInto('access_requests')
-    .values({
-      kind: 'user_off',
-      once: siti,
-      subject_user_id: siti,
-      household_id: household,
-      proposer_user_id: budi,
-      objected_at: new Date(),
-    })
-    .execute()
-  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
-  expect(await switchedOff(siti)).toBe(false)
-  expect((await requests()).map(({ closed_at }) => closed_at)).toEqual([null])
-})
-
-test('where an admin can act nobody else adds a user or switches a member off or on', async () => {
+test('nobody but an admin of the household adds a user or switches a member off or on', async () => {
   const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
   const off = await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
-  const child = await addHousehold(household)
-  const others = [
-    await addAbleUser(household, { role: 'manager' }),
-    await addAbleUser(household, { role: 'reader' }),
-    // An admin, but of a related household; and somebody named as the successor.
-    await addAbleUser(child),
-    await addAbleUser(await addHousehold()),
-  ]
-  await db.updateTable('users').set({ successor_user_id: others[3] }).where('id', 'in', [siti, off]).execute()
-  for (const other of others) {
-    await signInAs(other)
+  const successor = await addAbleUser(await addHousehold())
+  await db.updateTable('users').set({ successor_user_id: successor }).where('id', 'in', [siti, off]).execute()
+  for (const role of ['manager', 'reader']) {
+    await signInAs(await addAbleUser(household, { role }))
     await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
     await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.adminOnly'))
+    // Not even whether a user name is taken.
+    for (const name of ['ari', 'budi'])
+      await expect(proposeUser('Ari Contoh', name)).rejects.toMatchObject(key('users.adminOnly'))
   }
-  for (const other of others.slice(0, 2)) {
+  // Admins too, but of a household that comes from this one, of one that is not related, and named as the successor.
+  for (const other of [
+    await addAbleUser(await addHousehold(household)),
+    await addAbleUser(await addHousehold()),
+    successor,
+  ]) {
     await signInAs(other)
-    await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
+    await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.notFound'))
+    await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.notFound'))
   }
-  // An admin of a household that is not related learns nothing.
-  await signInAs(await addAbleUser(await addHousehold()))
-  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.notFound'))
   expect(await requests()).toEqual([])
   expect([await switchedOff(siti), await switchedOff(off)]).toEqual([false, true])
 })
 
-test.each([
-  ['has no password', { password_hash: null }],
-  ['is switched off while the other cannot sign in', { switched_off_at: new Date() }],
-])('an admin who %s leaves the household to approvals', async (_, changes) => {
-  await addAdminWhoIsAway(household)
-  const joko = await addAbleUser(household, { role: 'manager' })
+test('an admin is told of a name that is unknown, their own, or switched that way already', async () => {
   await addAbleUser(household, { username: 'siti', role: 'manager' })
-  await db.updateTable('users').set(changes).where('id', '=', budi).execute()
-  await signInAs(joko)
-  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  expect((await requests()).map(({ admin_decides }) => admin_decides)).toEqual([false, false])
+  for (const name of ['nobody', 'x!'])
+    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.notFound'))
+  await expect(proposeSwitch(' BUDI ', 'off')).rejects.toMatchObject(key('users.self'))
+  await expect(proposeSwitch('siti', 'on')).rejects.toMatchObject(key('users.alreadySo'))
+  expect(await requests()).toEqual([])
 })
 
-test('an admin switches another admin off by approval only, on day 14 at the earliest', async () => {
+test('an admin does not switch another admin off, able to sign in or not', async () => {
   const siti = await addAbleUser(household, { username: 'siti' })
-  await addTaxpayerOf(siti, household)
-  const joko = await addAbleUser(household, { role: 'reader' })
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  expect(await asked()).toEqual([joko])
-  await signInAs(joko)
-  await answer((await requests())[0].id, 'approve')
-  await passDays(13)
-  await settle()
-  expect(await switchedOff(siti)).toBe(false)
-  await passDays(1)
-  await settle()
-  expect(await switchedOff(siti)).toBe(true)
-  // Switching the former admin on again is no step for an admin alone either.
-  await signInAs(budi)
-  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
+  const joko = await addUser(household, { username: 'joko' })
+  for (const name of ['siti', 'joko'])
+    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.byServerAdmin'))
+  expect(await requests()).toEqual([])
+  expect([await switchedOff(siti), await switchedOff(joko)]).toEqual([false, false])
 })
 
 test('somebody who was switched off or lost the role and still has a session open does nothing alone', async () => {
@@ -495,15 +310,15 @@ test.each([
   expect(await switchedOff(siti)).toBe(false)
 })
 
-test('a member who becomes an admin at that moment is not switched off by another admin alone', async () => {
+test('a member who becomes an admin at that moment is not switched off', async () => {
   const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
   let switching
   await db.transaction().execute(async (trx) => {
     await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', siti).execute()
-    switching = proposeSwitch('siti', 'off')
+    switching = expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.byServerAdmin'))
     await connectionsWait(1)
   })
-  expect(await switching).toEqual(waits)
+  await switching
   expect(await user(siti)).toMatchObject({ switched_off_at: null, role: 'admin' })
 })
 
@@ -562,7 +377,7 @@ describe('whoever added a user and then leaves the household', () => {
     ['start one of their own', () => startHousehold('Rumah Baru', 'ID')],
     ['join another', joinAnother],
   ] as const
-  // An admin alone switches off no other admin, so the one who made the code has lost the role since.
+  // An admin switches off no other admin, so the one who made the code has lost the role since.
   const switchOffTheMaker = async () => {
     await db.updateTable('users').set({ role: 'manager' }).where('id', '=', second).execute()
     await signInAs(budi)
@@ -620,11 +435,15 @@ describe('joining a household that has admins', () => {
   const joining = async () => (await requests())[0]
 
   test('asks them only, and one of them lets the user in at once, who only reads there', async () => {
+    const self = await addTaxpayerOf(budi, household)
+    await db.updateTable('taxpayers').set({ is_self: true }).execute()
     expect(await asked()).toEqual([tuti, wati].sort())
     await signInAs(wati)
     await answer((await joining()).id, 'approve')
     expect(await joining()).toMatchObject({ admin_decides: true, outcome: 'done' })
     expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
+    const own = db.selectFrom('taxpayers').select('household_id').where('id', '=', self)
+    expect(await own.executeTakeFirstOrThrow()).toEqual({ household_id: there })
   })
 
   test('one refusal ends it', async () => {
@@ -677,116 +496,6 @@ describe('joining a household that has admins', () => {
   })
 })
 
-describe('taking the admin role away', () => {
-  let siti: string
-  let joko: string
-  beforeEach(async () => {
-    siti = await addAbleUser(household, { username: 'siti' })
-    joko = await addAbleUser(household, { username: 'joko', role: 'reader' })
-  })
-
-  test('goes by the approval of related people, and leaves a member who manages', async () => {
-    await signInAs(joko)
-    expect(await proposeRoleTake('siti')).toEqual(waits)
-    const [request] = await requests()
-    expect(request).toMatchObject({ kind: 'role_take', admin_decides: false, once: siti, household_id: household })
-    expect(await asked()).toEqual([budi])
-    await signInAs(budi)
-    await answer(request.id, 'approve')
-    await passDays(13)
-    await settle()
-    expect((await user(siti))!.role).toBe('admin')
-    await passDays(1)
-    await settle()
-    expect((await user(siti))!.role).toBe('manager')
-    expect(await events()).toEqual([['role_set', null, siti, { household, role: 'manager' }]])
-  })
-
-  test('an admin alone does not take it from another admin', async () => {
-    expect(await proposeRoleTake('siti')).toEqual(waits)
-    expect(await asked()).toEqual([joko])
-    expect((await user(siti))!.role).toBe('admin')
-  })
-
-  test('is refused for a member, for a user who is switched off, for the only admin and by a stranger', async () => {
-    await expect(proposeRoleTake('joko')).rejects.toMatchObject(key('users.notAdmin'))
-    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('users.self'))
-    await signInAs(await addAbleUser(await addHousehold()))
-    for (const name of ['siti', 'nobody'])
-      await expect(proposeRoleTake(name)).rejects.toMatchObject(key('users.notFound'))
-    await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
-    await signInAs(joko)
-    await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.notAdmin'))
-    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('role.lastAdmin'))
-    expect(await requests()).toEqual([])
-  })
-
-  test('the successor the person named may propose it', async () => {
-    const heir = await addAbleUser(await addHousehold())
-    await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', siti).execute()
-    await signInAs(heir)
-    expect(await proposeRoleTake('siti')).toEqual(waits)
-  })
-
-  test('the person sees it, their objection ends it at once, and it is not proposed again for 60 days', async () => {
-    await signInAs(joko)
-    await proposeRoleTake('siti')
-    const [{ id }] = await requests()
-    await signInAs(budi)
-    await answer(id, 'approve')
-    await signInAs(siti)
-    expect(await openRequests()).toMatchObject([{ kind: 'role_take', role: 'subject', approvals: { approved: 1 } }])
-    await object(id)
-    expect((await requests())[0].outcome).toBe('objected')
-    for (const proposer of [joko, budi]) {
-      await signInAs(proposer)
-      await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.objectedLately'))
-    }
-    // The other step against the same person is another one.
-    expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  })
-
-  test('unanswered it takes effect after 60 days, and the page tells that day', async () => {
-    await signInAs(joko)
-    await proposeRoleTake('siti')
-    await passDays(59)
-    await settle()
-    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
-    expect(await openRequests()).toMatchObject([{ kind: 'role_take', approvals: null, until: tomorrow }])
-    expect((await user(siti))!.role).toBe('admin')
-    await passDays(1)
-    await settle()
-    expect((await user(siti))!.role).toBe('manager')
-  })
-
-  test('lapses when the person has become the only admin, so of two against each other one stays', async () => {
-    expect(await proposeRoleTake('siti')).toEqual(waits)
-    await signInAs(siti)
-    expect(await proposeRoleTake('budi')).toEqual(waits)
-    await passDays(60)
-    await settle()
-    expect((await requests()).map(({ outcome }) => outcome)).toEqual(['done', 'lapsed'])
-    expect([(await user(budi))!.role, (await user(siti))!.role]).toEqual(['admin', 'manager'])
-  })
-
-  test('does not count an admin who gives up the role at that moment', async () => {
-    await signInAs(joko)
-    await proposeRoleTake('siti')
-    await passDays(60)
-    let settling
-    await db.transaction().execute(async (trx) => {
-      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
-      await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
-      settling = settle()
-      // Without the lock it would end here, having counted Budi.
-      await Promise.race([settling, connectionsWait(1)])
-    })
-    await settling
-    expect((await user(siti))!.role).toBe('admin')
-    expect((await requests())[0].outcome).toBe('lapsed')
-  })
-})
-
 test('starting a household moves the user and their own record, and nothing else', async () => {
   await addAbleUser(household)
   const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
@@ -855,32 +564,13 @@ test('of two calls by one user at once, one starts a household', async () => {
   expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(2)
 })
 
-test('joining a household without an admin who can act asks its own users and nobody related to it, and they let the user move', async () => {
-  const parent = await addHousehold()
-  const there = await addHousehold(parent)
-  for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
-  const self = await addTaxpayerOf(budi, household)
-  await db.updateTable('taxpayers').set({ is_self: true }).execute()
-  const tuti = await addAbleUser(there, { username: 'tuti', role: 'manager' })
-  const tono = await addAbleUser(there, { role: 'reader' })
-  await addUser(there, { username: 'baru' })
-  await addUser(household, { username: 'siti' })
-
-  await expect(proposeJoin('baru')).rejects.toMatchObject(key('users.notFound'))
+test('nobody asks to join by a name that is unknown, cannot sign in, is their own or of their household', async () => {
+  await addUser(await addHousehold(), { username: 'baru' })
+  await addAbleUser(household, { username: 'siti' })
+  for (const name of ['nobody', 'baru']) await expect(proposeJoin(name)).rejects.toMatchObject(key('users.notFound'))
   await expect(proposeJoin('budi')).rejects.toMatchObject(key('users.self'))
-  await db.updateTable('users').set({ password_hash: 'set' }).where('username', '=', 'siti').execute()
   await expect(proposeJoin('siti')).rejects.toMatchObject(key('move.sameHousehold'))
-  expect(await proposeJoin('Tuti')).toEqual(waits)
-  expect(await asked()).toEqual([tuti, tono].sort())
-
-  await everybodyApproves()
-  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
-  const { household_id } = await db
-    .selectFrom('taxpayers')
-    .select('household_id')
-    .where('id', '=', self)
-    .executeTakeFirstOrThrow()
-  expect(household_id).toBe(there)
+  expect(await requests()).toEqual([])
 })
 
 test('the only admin moves away only when nobody who can sign in is left behind', async () => {
@@ -1009,7 +699,6 @@ test('nobody signed in proposes anything', async () => {
   for (const act of [
     () => proposeUser('Siti Contoh', 'siti'),
     () => proposeSwitch('budi', 'off'),
-    () => proposeRoleTake('budi'),
     () => proposeJoin('budi'),
     () => proposeDeletion(household),
     () => startHousehold('Rumah Baru', 'ID'),
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
index 936e01e..4c0608b 100644
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -2,14 +2,15 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
-import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
+import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import { AccessDenied, currentUser } from './check'
-import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
-import { answer, makeWay, object, openRequests, settle, waitingFor, withdraw } from './requests'
+import { proposeDeletion, proposeJoin, steps } from './request-kinds'
+import { answer, makeWay, openRequests, settle, waitingFor, withdraw } from './requests'
+import { handOver } from './succession'
 import {
   addAbleUser,
-  addAdminWhoIsAway,
   addHousehold,
+  addTaxpayerOf,
   connectionsWait,
   newBrowser,
   passDays,
@@ -24,16 +25,13 @@ let budi: string
 let siti: string
 let joko: string
 let wati: string
-let away: string
 
 beforeEach(async () => {
   await resetDatabase()
   newBrowser()
   household = await addHousehold()
-  // Without an admin who can act every step goes by approval.
-  away = await addAdminWhoIsAway(household)
   const role = 'manager'
-  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', role })
+  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
   siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', role })
   joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role })
   wati = await addAbleUser(household, { username: 'wati', display_name: 'Wati Contoh', role })
@@ -56,41 +54,30 @@ const events = async (...kinds: string[]) =>
     .where('kind', 'in', kinds)
     .orderBy('id')
     .execute()
-const usernames = async () =>
-  (await db.selectFrom('users').select('username').orderBy('username').execute()).map(({ username }) => username)
-const switchedOff = async (user: string) =>
-  (await db.selectFrom('users').select('switched_off_at').where('id', '=', user).executeTakeFirstOrThrow())
-    .switched_off_at !== null
+const households = async () => (await db.selectFrom('households').select('id').execute()).map(({ id }) => id)
 const failing = () => vi.spyOn(console, 'error').mockImplementation(() => {})
 
-/** A request that takes effect with the last approval: it does not wait for day 14. */
+let empty: string
+/** Budi asks to delete an empty household, and Siti, Joko and Wati are asked. */
 async function deletingAHousehold() {
-  await as(budi, async () => proposeDeletion(await addHousehold(household)))
-  return (await requests())[0].id
+  empty = await addHousehold(household)
+  expect(await as(budi, () => proposeDeletion(empty))).toEqual({ ok: true, done: false })
+  return (await requests()).at(-1)!.id
 }
 
-async function addingAri() {
-  expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: false })
-  return (await requests())[0].id
-}
-
-test('three approvals of three carry the step out on day 14, with nobody as the actor', async () => {
-  const id = await addingAri()
+test('three approvals of three carry the step out at once, by whoever gave the last', async () => {
+  const id = await deletingAHousehold()
   const asked = await db.selectFrom('access_request_people').select('user_id').execute()
   expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko, wati].sort())
 
   await as(siti, () => answer(id, 'approve'))
   await as(joko, () => answer(id, 'approve'))
+  expect(await outcomes()).toEqual([null])
   await as(wati, () => answer(id, 'approve'))
-  await passDays(13)
-  await settle()
-  expect(await usernames()).not.toContain('ari')
-  await passDays(1)
-  await settle()
-  expect(await usernames()).toContain('ari')
+  expect(await households()).toEqual([household])
   expect(await outcomes()).toEqual(['done'])
 
-  const about = { request: id, kind: 'user_add' }
+  const about = { request: id, kind: 'household_delete' }
   expect(await events('request_made', 'request_answered', 'request_closed')).toEqual([
     { kind: 'request_made', actor: budi, subject: null, detail: about },
     ...[siti, joko, wati].map((actor) => ({
@@ -99,22 +86,22 @@ test('three approvals of three carry the step out on day 14, with nobody as the
       subject: null,
       detail: { ...about, answer: 'approve' },
     })),
-    { kind: 'request_closed', actor: null, subject: null, detail: { ...about, outcome: 'done' } },
+    { kind: 'request_closed', actor: wati, subject: null, detail: { ...about, outcome: 'done' } },
   ])
-  expect(await events('user_added')).toMatchObject([{ actor: null, detail: { household } }])
+  expect(await events('household_deleted')).toMatchObject([{ actor: wati, detail: { household: empty } }])
 })
 
 test('one refusal stops it, and nothing is changed', async () => {
-  const id = await addingAri()
+  const id = await deletingAHousehold()
   await as(siti, () => answer(id, 'approve'))
   await as(joko, () => answer(id, 'refuse'))
   expect(await outcomes()).toEqual(['refused'])
-  expect(await usernames()).not.toContain('ari')
+  expect(await households()).toContain(empty)
   await expect(as(wati, () => answer(id, 'approve'))).rejects.toThrow('requests.closed')
 })
 
 test('an answer is given once, by somebody who was asked', async () => {
-  const id = await addingAri()
+  const id = await deletingAHousehold()
   await as(siti, () => answer(id, 'approve'))
   await expect(answer(id, 'refuse')).rejects.toThrow(AccessDenied)
   await expect(as(budi, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
@@ -123,126 +110,27 @@ test('an answer is given once, by somebody who was asked', async () => {
   // Added after the request was made, so not asked.
   const late = await addAbleUser(household)
   await expect(as(late, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
-  expect(await outcomes()).toEqual([null])
+  // Asked, and switched off since.
+  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', joko).execute()
+  await expect(as(joko, () => answer(id, 'approve'))).rejects.toThrow('redirect to /sign-in')
+  await signInAs(siti)
   for (const none of ['x', randomUUID()]) await expect(answer(none, 'approve')).rejects.toThrow(AccessDenied)
+  expect(await outcomes()).toEqual([null])
 
   newBrowser()
-  for (const act of [() => answer(id, 'approve'), () => object(id), () => withdraw(id), openRequests])
+  for (const act of [() => answer(id, 'approve'), () => withdraw(id), openRequests])
     await expect(act()).rejects.toThrow('redirect to /sign-in')
 })
 
-test('only the proposer withdraws, and only the subject of a switch-off objects', async () => {
-  const adding = await addingAri()
-  await proposeSwitch('siti', 'off')
-  const [, off] = await requests()
-  for (const id of [adding, off.id]) await expect(as(joko, () => withdraw(id))).rejects.toThrow(AccessDenied)
-  for (const user of [budi, joko]) await expect(as(user, () => object(off.id))).rejects.toThrow(AccessDenied)
-  await expect(as(siti, () => object(adding))).rejects.toThrow(AccessDenied)
-
-  await as(budi, () => withdraw(adding))
-  expect(await outcomes()).toEqual(['withdrawn', null])
-  for (const act of [() => withdraw(adding), () => object(adding), () => answer(adding, 'approve')])
+test('only the proposer withdraws, and only while it is open', async () => {
+  const id = await deletingAHousehold()
+  await expect(as(joko, () => withdraw(id))).rejects.toThrow(AccessDenied)
+  await as(budi, () => withdraw(id))
+  expect(await outcomes()).toEqual(['withdrawn'])
+  for (const act of [() => withdraw(id), () => answer(id, 'approve')])
     await expect(as(joko, act)).rejects.toThrow('requests.closed')
 })
 
-test('an objection ends the request at once, also after everybody has approved', async () => {
-  await proposeSwitch('siti', 'off')
-  const [{ id }] = await requests()
-  for (const user of [joko, wati]) await as(user, () => answer(id, 'approve'))
-  await passDays(13)
-  await as(siti, () => object(id))
-  expect(await outcomes()).toEqual(['objected'])
-  const about = { request: id, kind: 'user_off' }
-  expect(await events('request_objected', 'request_closed')).toEqual([
-    { kind: 'request_objected', actor: siti, subject: siti, detail: about },
-    { kind: 'request_closed', actor: siti, subject: siti, detail: { ...about, outcome: 'objected' } },
-  ])
-  await expect(object(id)).rejects.toThrow('requests.closed')
-  expect(await as(joko, openRequests)).toEqual([])
-
-  await passDays(60)
-  await settle()
-  expect(await switchedOff(siti)).toBe(false)
-})
-
-test.each([
-  ['switching somebody on', () => proposeSwitch('ari', 'on')],
-  ['adding somebody', () => proposeUser('Ari Lain', 'baru')],
-])('whoever moved away does not let anybody in by %s, and their refusal still ends it', async (_, propose) => {
-  await addAbleUser(household, { username: 'ari', switched_off_at: new Date() })
-  const moveAway = async (id: string) => {
-    const away = { household_id: await addHousehold(household) }
-    await db.updateTable('users').set(away).where('id', '=', id).execute()
-  }
-  await as(budi, propose)
-  const [{ id }] = await requests()
-  await as(siti, () => answer(id, 'approve'))
-  await moveAway(siti)
-  await passDays(14)
-  await settle()
-  expect(await outcomes()).toEqual(['lapsed'])
-
-  await as(budi, propose)
-  await moveAway(joko)
-  await as(joko, async () => answer((await requests())[1].id, 'refuse'))
-  expect(await outcomes()).toEqual(['lapsed', 'refused'])
-})
-
-/** Moves the end of the closed requests back, as if so many days had passed since. */
-const daysSinceClosed = (days: number) =>
-  db
-    .updateTable('access_requests')
-    .set({ closed_at: sql`now() - ${days} * interval '1 day'` })
-    .where('closed_at', 'is not', null)
-    .execute()
-
-test('after an objection nobody proposes the same step for 60 days', async () => {
-  await proposeSwitch('siti', 'off')
-  await as(siti, async () => object((await requests())[0].id))
-  const again = { key: 'users.objectedLately' }
-  for (const user of [budi, joko])
-    await expect(as(user, () => proposeSwitch('siti', 'off'))).rejects.toMatchObject(again)
-  // About somebody else it says nothing.
-  expect(await proposeSwitch('wati', 'off')).toEqual({ ok: true, done: false })
-  await withdraw((await requests())[1].id)
-
-  await daysSinceClosed(59.9)
-  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(again)
-  expect(await requests()).toHaveLength(2)
-  await daysSinceClosed(61)
-  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
-})
-
-test('a proposal made while the person objects to the one before does not slip past the objection', async () => {
-  await proposeSwitch('siti', 'off')
-  const [{ id }] = await requests()
-  // The events are held, so the objection is written and not committed when the next proposal is made.
-  const calls = await db.transaction().execute(async (trx) => {
-    await sql`lock table access_events in share mode`.execute(trx)
-    await signInAs(siti)
-    const objecting = object(id)
-    await connectionsWait(1)
-    await signInAs(joko)
-    const both = Promise.allSettled([objecting, proposeSwitch('siti', 'off')])
-    await connectionsWait(2)
-    return { both }
-  })
-  const [objected, proposed] = await calls.both
-  expect(objected.status).toBe('fulfilled')
-  expect(proposed).toMatchObject({ status: 'rejected', reason: { key: 'users.objectedLately' } })
-  expect(await outcomes()).toEqual(['objected'])
-})
-
-test('nobody objects to a step that an admin decides', async () => {
-  const { id } = await db
-    .insertInto('access_requests')
-    .values({ kind: 'user_off', subject_user_id: siti, proposer_user_id: budi, admin_decides: true })
-    .returning('id')
-    .executeTakeFirstOrThrow()
-  await expect(as(siti, () => object(id))).rejects.toThrow(AccessDenied)
-  expect(await outcomes()).toEqual([null])
-})
-
 test('two last answers at once carry the step out once', async () => {
   const id = await deletingAHousehold()
   await as(siti, () => answer(id, 'approve'))
@@ -264,7 +152,7 @@ test('two last answers at once carry the step out once', async () => {
 })
 
 test('of two answers at once, where the first closes the request, the second is told', async () => {
-  const id = await addingAri()
+  const id = await deletingAHousehold()
   await signInAs(joko)
   const first = answer(id, 'refuse')
   await signInAs(wati)
@@ -292,88 +180,53 @@ test('a step that fails takes the answer back with it, and the same person can a
 })
 
 test('a request that cannot be carried out any more lapses and changes nothing', async () => {
-  const id = await addingAri()
-  await addAbleUser(await addHousehold(), { username: 'ari' })
+  const id = await deletingAHousehold()
+  await addHousehold(empty)
   for (const user of [siti, joko, wati]) await as(user, () => answer(id, 'approve'))
-  await passDays(14)
-  await settle()
   expect(await outcomes()).toEqual(['lapsed'])
-  expect(await events('user_added')).toEqual([])
+  expect(await events('household_deleted')).toEqual([])
 })
 
-test('nothing is settled before day 14, and then what is due is, the oldest first', async () => {
-  await proposeSwitch('siti', 'off')
-  await as(siti, () => proposeSwitch('budi', 'off'))
+test('nothing is settled before day 14, and then what is due is, the oldest first and with nobody as the actor', async () => {
+  const [first, second] = [await deletingAHousehold(), await deletingAHousehold()]
   await db
     .updateTable('access_requests')
     .set({ created_at: new Date(Date.now() - 1000) })
-    .where('proposer_user_id', '=', budi)
+    .where('id', '=', second)
     .execute()
-  // Joko and Wati say nothing, so both are due after 60 days.
+  // One of three has answered: enough only once the time of the others is over.
+  for (const id of [first, second]) await as(siti, () => answer(id, 'approve'))
   await passDays(13)
   await settle()
   expect(await outcomes()).toEqual([null, null])
-  await passDays(47)
+  await passDays(1)
   await settle()
-  expect((await requests()).map(({ proposer_user_id, outcome }) => [proposer_user_id, outcome])).toEqual([
-    [budi, 'done'],
-    [siti, 'lapsed'],
+  const closed = await events('request_closed')
+  expect(closed).toMatchObject([
+    { actor: null, detail: { request: second, outcome: 'done' } },
+    { actor: null, detail: { request: first, outcome: 'done' } },
   ])
-  // Budi and Siti have proposed something, so they are switched off and not deleted.
-  expect([await switchedOff(siti), await switchedOff(budi)]).toEqual([true, false])
-  expect(await events('user_switched_off')).toMatchObject([{ actor: null, subject: siti }])
+  expect(await households()).toEqual([household])
 })
 
 test('a request whose step throws stays open, and the others are settled', async () => {
-  await proposeSwitch('siti', 'off')
-  await addingAri().catch(() => {})
-  await passDays(60)
+  const id = await deletingAHousehold()
+  await as(siti, () => answer(id, 'approve'))
+  await addAbleUser(await addHousehold(), { username: 'tuti' })
+  await as(joko, () => proposeJoin('tuti'))
+  await passDays(14)
   const log = failing()
-  vi.spyOn(steps, 'user_off').mockRejectedValue(new Error('made to fail'))
-  expect(await currentUser()).toMatchObject({ id: budi })
-  const [off] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_off').execute()
-  expect(off.closed_at).toBeNull()
-  expect(log.mock.calls.flat().join(' ')).toContain(off.id)
-  const [add] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_add').execute()
-  expect(add.outcome).toBe('lapsed')
-})
-
-test('whoever is due to be switched off is so before they are looked up', async () => {
-  await proposeSwitch('siti', 'off')
-  await passDays(61)
-  await signInAs(siti)
-  expect(await currentUser()).toBeNull()
-  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
-})
-
-describe('when the only admin is switched off by a request that is due', () => {
-  beforeEach(async () => {
-    await db.deleteFrom('users').where('id', '=', away).execute()
-    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', joko).execute()
-    expect(await proposeSwitch('joko', 'off')).toEqual({ ok: true, done: false })
-    await passDays(60)
-  })
-  const admins = async () =>
-    (await db.selectFrom('users').select('id').where('role', '=', 'admin').execute()).map(({ id }) => id)
-
-  test('the same reading of the signed-in user makes the one longest in the household admin', async () => {
-    expect(await currentUser()).toMatchObject({ id: budi, role: 'admin' })
-    expect(await admins()).toEqual([budi])
-    const detail = { household, role: 'admin', longest: true }
-    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: budi, detail }])
-  })
-
-  test('their heir in the household follows, and nobody else', async () => {
-    await db.updateTable('users').set({ successor_user_id: wati }).where('id', '=', joko).execute()
-    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
-    expect(await admins()).toEqual([wati])
-    const detail = { household, role: 'admin', after: joko }
-    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: wati, detail }])
-  })
+  vi.spyOn(steps, 'household_delete').mockRejectedValue(new Error('made to fail'))
+  expect(await currentUser()).toMatchObject({ id: joko })
+  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
+    ['household_delete', null],
+    ['household_join', 'lapsed'],
+  ])
+  expect(log.mock.calls.flat().join(' ')).toContain(id)
 })
 
 test('settles for somebody who is not signed in too', async () => {
-  await addingAri()
+  await deletingAHousehold()
   await passDays(14)
   newBrowser()
   expect(await currentUser()).toBeNull()
@@ -381,60 +234,61 @@ test('settles for somebody who is not signed in too', async () => {
 })
 
 test('the same thing is asked once at a time, and two people may ask to join the same household', async () => {
-  await addingAri()
-  await expect(as(siti, () => proposeUser('Ari Lain', 'ari'))).rejects.toMatchObject({ key: 'users.alreadyOpen' })
+  await deletingAHousehold()
+  await expect(as(siti, () => proposeDeletion(empty))).rejects.toMatchObject({ key: 'users.alreadyOpen' })
 
   await addAbleUser(await addHousehold(), { username: 'tuti' })
-  await as(budi, () => proposeJoin('tuti'))
+  await as(joko, () => proposeJoin('tuti'))
   await expect(proposeJoin('tuti')).rejects.toMatchObject({ key: 'users.alreadyOpen' })
   await as(siti, () => proposeJoin('tuti'))
   expect(await outcomes()).toEqual([null, null, null])
 })
 
 test('makeWay closes what somebody else asked, and leaves what the user asked', async () => {
-  const id = await addingAri()
-  expect([await waitingFor('user_add', 'ari', budi), await waitingFor('user_add', 'ari', siti)]).toEqual([true, false])
-  const way = (user: string, once = 'ari') => db.transaction().execute((trx) => makeWay('user_add', once, user, trx))
+  const id = await deletingAHousehold()
+  const kind = 'household_delete'
+  expect([await waitingFor(kind, empty, budi), await waitingFor(kind, empty, siti)]).toEqual([true, false])
+  const way = (user: string, once = empty) => db.transaction().execute((trx) => makeWay(kind, once, user, trx))
   expect(await way(siti, 'another')).toBe(true)
   expect(await way(budi)).toBe(false)
   expect(await outcomes()).toEqual([null])
   expect(await way(siti)).toBe(true)
   expect(await outcomes()).toEqual(['lapsed'])
-  expect(await events('request_closed')).toEqual([
-    {
-      kind: 'request_closed',
-      actor: siti,
-      subject: null,
-      detail: { request: id, kind: 'user_add', outcome: 'lapsed' },
-    },
-  ])
-  expect(await waitingFor('user_add', 'ari', budi)).toBe(false)
+  const detail = { request: id, kind, outcome: 'lapsed' }
+  expect(await events('request_closed')).toEqual([{ kind: 'request_closed', actor: siti, subject: null, detail }])
+  expect(await waitingFor(kind, empty, budi)).toBe(false)
 })
 
 test('lists what waits for the user, is about them or was made by them, newest first', async () => {
-  const adding = await addingAri()
-  await proposeSwitch('siti', 'off')
+  const id = await deletingAHousehold()
+  const elsewhere = await addHousehold()
+  const jauh = await addAbleUser(elsewhere, { username: 'jauh', display_name: 'Orang Jauh' })
+  await as(budi, async () => handOver(await addTaxpayerOf(budi, household), 'jauh', false))
   const own = await openRequests()
   expect(own.map(({ kind, role }) => [kind, role])).toEqual([
-    ['user_off', 'proposer'],
-    ['user_add', 'proposer'],
+    ['taxpayer_hand_over', 'proposer'],
+    ['household_delete', 'proposer'],
   ])
-  // The household is not named to who proposed to switch somebody off.
-  expect(own.map(({ household }) => household)).toEqual([null, 'Rumah Contoh'])
+  // No household is named to who proposed it.
+  expect(own.map(({ household }) => household)).toEqual([null, null])
 
   const until = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
+  const approvals = { approved: 0, needed: 3 }
+  const handing = { kind: 'taxpayer_hand_over', proposer: 'Budi Contoh', person: 'Orang Jauh', username: 'jauh' }
+  expect(await as(jauh, openRequests)).toMatchObject([
+    { ...handing, role: 'subject', household: 'Rumah Contoh', approvals, until },
+  ])
   expect(await as(siti, openRequests)).toMatchObject([
-    { kind: 'user_off', role: 'subject', household: 'Rumah Contoh', approvals: { approved: 0, needed: 2 }, until },
-    { kind: 'user_add', role: 'asked', proposer: 'Budi Contoh', person: 'Ari Contoh', username: 'ari' },
+    { ...handing, role: 'asked', approvals, until },
+    { kind: 'household_delete', role: 'asked', household: 'Rumah Contoh', approvals, until },
   ])
-  await answer(adding, 'approve')
-  expect((await openRequests()).map(({ kind }) => kind)).toEqual(['user_off'])
+  await answer(id, 'approve')
+  expect((await openRequests()).map(({ kind }) => kind)).toEqual(['taxpayer_hand_over'])
   expect(await as(await addAbleUser(household), openRequests)).toEqual([])
 })
 
-test('when nobody counts any more, it tells the day on which 60 days are over', async () => {
-  await proposeSwitch('siti', 'off')
-  await passDays(20)
-  const until = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
-  expect(await as(joko, openRequests)).toMatchObject([{ approvals: null, anybodyAsked: true, until }])
+test('when nobody counts any more, it tells no day', async () => {
+  await deletingAHousehold()
+  await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [siti, joko, wati]).execute()
+  expect(await as(budi, openRequests)).toMatchObject([{ approvals: null, until: null }])
 })
diff --git a/src/modules/access/reset-pages.test.tsx b/src/modules/access/reset-pages.test.tsx
index 6845ca6..119c07d 100644
--- a/src/modules/access/reset-pages.test.tsx
+++ b/src/modules/access/reset-pages.test.tsx
@@ -8,7 +8,7 @@ import { loadMessages } from '@/i18n/messages'
 import { createFormatter, createTranslator, NextIntlClientProvider } from 'next-intl'
 import { renderToStaticMarkup } from 'react-dom/server'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
-import { proposeSwitch } from './request-kinds'
+import { proposeDeletion } from './request-kinds'
 import { approve, ask, codeOf, refuse } from './reset'
 import { addAbleUser, addHousehold, ageResets, cookieOf, newBrowser, setCookie, signInAs } from './test-support'
 
@@ -149,8 +149,7 @@ test('a person asked sees one line with a field for the code, and the bar counts
   expect(await barsOf(siti)).toContain('1 request waits for your answer.')
 
   // Another request beside it is counted and listed as before.
-  await addAbleUser(household, { username: 'joko' })
-  await as(budi, () => proposeSwitch('joko', 'off'))
+  await as(budi, async () => proposeDeletion(await addHousehold(household)))
   expect(await barsOf(siti)).toContain('2 requests wait for your answer.')
   expect(listed(await requestsOf(siti), 'Waiting for your answer').match(/<strong/g)).toHaveLength(2)
 
@@ -162,18 +161,18 @@ test('a person asked sees one line with a field for the code, and the bar counts
 test('the person it is about sees it once, in red and first, with a button to stop it', async () => {
   await askFromNew()
   await askFromNew()
-  await as(siti, () => proposeSwitch('budi', 'off'))
+  await as(siti, async () => proposeDeletion(await addHousehold(household)))
   const bars = await barsOf(budi)
   expect(bars).toContain(BAR)
-  expect(bars.indexOf(BAR)).toBeLessThan(bars.indexOf('Somebody has asked to switch your account off.'))
+  expect(bars.indexOf(BAR)).toBeLessThan(bars.indexOf('1 request waits for your answer.'))
   expect(bars).toMatch(new RegExp(`<a [^>]*bg-red-500[^>]*href="/households/requests"[^>]*>${BAR}`))
 
   const page = await requestsOf(budi)
   const about = listed(page, 'About you')
   expect(about.split(`<strong class="font-medium text-zinc-950 dark:text-white">${ABOUT}`)).toHaveLength(2)
   expect(about).toContain('Stop it')
-  expect(about).toContain('wants to switch off Budi Contoh')
-  for (const name of ['Waiting for your answer', 'Your requests']) expect(listed(page, name)).toContain('No requests.')
+  expect(listed(page, 'Waiting for your answer')).toContain('wants to delete the household')
+  expect(listed(page, 'Your requests')).toContain('No requests.')
 
   for (const text of [BAR, ABOUT]) {
     expect(await barsOf(siti)).not.toContain(text)
diff --git a/src/modules/access/server.test.ts b/src/modules/access/server.test.ts
index 2beb647..baff269 100644
--- a/src/modules/access/server.test.ts
+++ b/src/modules/access/server.test.ts
@@ -5,8 +5,8 @@ import { randomBytes, randomUUID } from 'node:crypto'
 import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
 import { AccessDenied } from './check'
 import { byServer } from './people-data'
-import { proposeRoleTake, proposeSwitch } from './request-kinds'
-import { settle } from './requests'
+import { makeSetupCode, proposeJoin, proposeSwitch, proposeUser } from './request-kinds'
+import { answer, settle } from './requests'
 import { everyone, removeAdmin, startFor } from './server'
 import * as actions from './server-actions'
 import { finishSetup } from './sign-in'
@@ -338,15 +338,35 @@ test('the role of an admin is not taken when nobody else there can sign in', asy
   expect(await events('admin_removed')).toEqual([])
 })
 
-test.each(['off', 'take'] as const)('an open request by approval about the same step ends: %s', async (what) => {
-  await addTaxpayerOf(budi, household)
-  const propose = () => (what === 'off' ? proposeSwitch('budi', 'off') : proposeRoleTake('budi'))
-  // By the server admin too, whose own request gives way as well.
+test('the mark alone gives no step of a household: nobody is added, switched, given a code or let in by it', async () => {
+  const baru = await addUser(household, { username: 'baru', role: 'reader', added_by: budi })
+  await expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('users.notFound'))
+  await expect(makeSetupCode(baru)).rejects.toThrow(AccessDenied)
+  const tono = await addAbleUser(await addHousehold(), { username: 'tono' })
+  await signInAs(tono)
+  await proposeJoin('budi')
+  const [{ id }] = await requests()
+  await signInAs(ani)
+  await expect(answer(id, 'approve')).rejects.toThrow(AccessDenied)
+  // Nor in the server admin's own household, as a member of it.
   await change(ani, { household_id: household, role: 'manager' })
-  await propose()
-  expect(await requests()).toMatchObject([{ proposer_user_id: ani, closed_at: null }])
-  await removeAdmin(budi, what)
-  expect((await requests()).map(({ outcome }) => outcome)).toEqual(['lapsed', 'done'])
+  await expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('users.adminOnly'))
+  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
+  await expect(makeSetupCode(baru)).rejects.toThrow(AccessDenied)
+})
+
+test('a household whose only admin is gone: a server admin removes them, and the next one adds somebody', async () => {
+  // Siti is a member and longest there; Budi can sign in no more.
+  await change(siti, { role: 'manager', created_at: sql`now() - interval '1 day'` })
+  await change(budi, { password_hash: null })
+  await signInAs(siti)
+  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
+  await signInAs(ani)
+  await removeAdmin(budi, 'off')
+  await settle()
+  await signInAs(siti)
+  expect((await user(siti))!.role).toBe('admin')
+  expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: true })
 })
 
 describe('what a server admin did is told', () => {
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
index 0148eec..fc79236 100644
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -6,6 +6,7 @@ import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vit
 import { AccessDenied, can, currentUser } from './check'
 import { proposeSwitch } from './request-kinds'
 import { answer, settle } from './requests'
+import { removeAdmin } from './server'
 import { handOver, nameSuccessor } from './succession'
 import {
   addAbleUser,
@@ -16,7 +17,6 @@ import {
   addUser,
   connectionsWait,
   newBrowser,
-  passDays,
   signInAs,
 } from './test-support'
 
@@ -47,6 +47,7 @@ beforeEach(async () => {
   budi = await addAbleUser(household, { username: 'budi' })
   siti = await addAbleUser(household, { username: 'siti' })
   jauh = await addAbleUser(elsewhere, { username: 'jauh' })
+  ani = await addAbleUser(await addHousehold(), { username: 'ani', server_admin: true })
   await signInAs(budi)
 })
 
@@ -73,11 +74,11 @@ const events = async (kind: string) =>
     .orderBy('id')
     .execute()
 
-/** Siti is switched off 60 days after Budi asked, because nobody else is there. */
+let ani: string
+/** Ani, a server admin, switches Siti off, who is an admin. */
 async function sitiGoes() {
-  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
-  await passDays(60)
-  await settle()
+  await signInAs(ani)
+  await removeAdmin(siti, 'off')
 }
 
 test('names an able user of any household as successor, and changes it at any time', async () => {
@@ -101,7 +102,7 @@ test('a user without records is deleted, with their sessions', async () => {
   expect(await user(siti)).toBeUndefined()
   expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
   expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).not.toEqual([])
-  expect(await events('user_deleted')).toEqual([{ actor: null, subject: siti, detail: { household } }])
+  expect(await events('user_deleted')).toEqual([{ actor: ani, subject: siti, detail: { household } }])
 })
 
 test('a user with records is switched off, and the successor gets what they kept and owned', async () => {
@@ -136,7 +137,7 @@ test('a user with records is switched off, and the successor gets what they kept
   expect(taken).toEqual(
     expect.arrayContaining(
       [{ taxpayer: self }, { taxpayer: shop }, { table: 'test_accounts', record: accounts[0].id }].map((detail) => ({
-        actor: null,
+        actor: ani,
         subject: jauh,
         detail: { from: siti, ...detail },
       }))
@@ -157,8 +158,9 @@ test('the chain of successors goes on past those who are not able, and not aroun
   expect(await events('taken_over')).toEqual([])
 
   await setSuccessor(cleared, jauh)
-  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
-  await sitiGoes()
+  await signInAs(budi)
+  // Siti comes back as a member, whom Budi switches off alone.
+  for (const to of ['on', 'off'] as const) expect(await proposeSwitch('siti', to)).toEqual(atOnce)
   expect(await keeperOf(shop)).toBe(jauh)
 })
 
@@ -175,13 +177,9 @@ describe('when the only admin of a household is switched off', () => {
     await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
     ari = await addAbleUser(household, { role: 'reader' })
   })
-  // Ari and Budi are both there, so Ari is asked and answers, and the 14 days pass.
+  /** And whoever opens a page next lets a household without an admin get one. */
   async function sitiIsSwitchedOff() {
-    await proposeSwitch('siti', 'off')
-    const [{ id }] = await requests()
-    await signInAs(ari)
-    await answer(id, 'approve')
-    await passDays(14)
+    await sitiGoes()
     await settle()
   }
   const after = () => ({ household, role: 'admin', after: siti })
@@ -194,7 +192,7 @@ describe('when the only admin of a household is switched off', () => {
       await sitiIsSwitchedOff()
       expect((await user(siti)) === undefined).toBe(how === 'deleted')
       expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
-      expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+      expect(await events('role_set')).toEqual([{ actor: ani, subject: ari, detail: after() }])
     }
   )
 
@@ -203,7 +201,7 @@ describe('when the only admin of a household is switched off', () => {
     await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
     await sitiIsSwitchedOff()
     expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
-    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+    expect(await events('role_set')).toEqual([{ actor: ani, subject: ari, detail: after() }])
   })
 
   test('nobody becomes one while another admin is there whose sign-in is being set up again too', async () => {
@@ -227,7 +225,7 @@ describe('when the only admin of a household is switched off', () => {
     await signInAs(budi)
     expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
     expect(await role(ari)).toBe('admin')
-    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
+    expect(await events('role_set')).toEqual([{ actor: ani, subject: ari, detail: after() }])
   })
 
   test('the heir and not the one longest there becomes one when the other admin is switched off', async () => {
@@ -236,18 +234,7 @@ describe('when the only admin of a household is switched off', () => {
     await addUser(household, { switched_off_at: new Date() })
     await sitiIsSwitchedOff()
     expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
-    expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
-  })
-
-  test('the one longest there and not the heir becomes one after a member who could not sign in', async () => {
-    await setSuccessor(siti, ari)
-    await db.updateTable('users').set({ password_hash: null, role: 'manager' }).where('id', '=', siti).execute()
-    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
-    await addUser(household, { added_by: budi, ...code })
-    await sitiIsSwitchedOff()
-    expect([await role(ari), await role(budi)]).toEqual(['reader', 'admin'])
-    const detail = { household, role: 'admin', longest: true }
-    expect(await events('role_set')).toEqual([{ actor: null, subject: budi, detail }])
+    expect(await events('role_set')).toEqual([{ actor: ani, subject: ari, detail: after() }])
   })
 
   test('the heir is the first able user along the chain', async () => {
@@ -305,16 +292,14 @@ test('an heir who is switched off at that moment is passed over', async () => {
   const shop = await addTaxpayerOf(siti, household)
   const heir = await addAbleUser(elsewhere, { successor_user_id: jauh })
   await setSuccessor(siti, heir)
-  await proposeSwitch('siti', 'off')
-  await passDays(60)
 
-  let settling
+  let switching
   await db.transaction().execute(async (trx) => {
     await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', heir).execute()
-    settling = settle()
+    switching = sitiGoes()
     await connectionsWait(1)
   })
-  await settling
+  await switching
   expect(await keeperOf(shop)).toBe(jauh)
 })
 
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
index 54c82e3..e1f6e36 100644
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -54,18 +54,9 @@ export async function addUser(household_id: string, more: Partial<Insertable<Use
 export const addAbleUser = (household_id: string, more: Partial<Insertable<Users>> = {}) =>
   addUser(household_id, { password_hash: 'set', ...more })
 
-/**
- * An admin who cannot sign in at the moment. While one is there, nobody becomes admin of the household by themselves, and
- * without another every step in it goes by approval. They are never asked.
- */
+/** An admin who cannot sign in at the moment. While one is there, nobody becomes admin of the household by themselves. */
 export const addAdminWhoIsAway = (household_id: string) => addUser(household_id)
 
-/** From now on every step in the households that exist goes by approval. */
-export async function withoutAbleAdmin() {
-  await db.updateTable('users').set({ role: 'manager' }).execute()
-  for (const { id } of await db.selectFrom('households').select('id').execute()) await addAdminWhoIsAway(id)
-}
-
 /** Makes every open request so many days older. */
 export const passDays = (days: number) =>
   db
diff --git a/src/modules/books/visible.test.ts b/src/modules/books/visible.test.ts
index e4edccc..22ff545 100644
--- a/src/modules/books/visible.test.ts
+++ b/src/modules/books/visible.test.ts
@@ -1,7 +1,6 @@
 import { db } from '@/db/client'
-import { proposeSwitch } from '@/modules/access/request-kinds'
-import { settle } from '@/modules/access/requests'
-import { addAbleUser, addGrant, addHousehold, passDays, signInAs } from '@/modules/access/test-support'
+import { removeAdmin } from '@/modules/access/server'
+import { addAbleUser, addGrant, addHousehold, signInAs } from '@/modules/access/test-support'
 import { randomUUID } from 'node:crypto'
 import { beforeEach, expect, test, vi } from 'vitest'
 import { ledgerOf, storedAccount } from './accounts'
@@ -236,6 +235,12 @@ test('who may enter: any action on the books, or one account to see', async () =
   for (const id of ['', 'x', randomUUID()]) expect(await mayEnter(id)).toBe(false)
 })
 
+/** By a server admin, because the owner is an admin. */
+async function ownerIsSwitchedOff() {
+  await signInAs(await addAbleUser(await addHousehold(), { server_admin: true }))
+  await removeAdmin(owner, 'off')
+}
+
 test('a private account passes to the successor of its owner, who finds the books', async () => {
   const account = await accountId(taxpayer, '1900')
   await enter(taxpayer, '2026-03-01', [
@@ -248,17 +253,11 @@ test('a private account passes to the successor of its owner, who finds the book
   await signInAs(other)
   expect(await viewable()).toContain(account)
 
-  // Somebody of the same household may propose to switch the owner off.
-  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
   const heir = await addAbleUser(await addHousehold())
-  await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
   await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
   await signInAs(heir)
   expect(await booksToEnter()).toEqual([])
-  await signInAs(keeper)
-  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
-  await passDays(60)
-  await settle()
+  await ownerIsSwitchedOff()
 
   expect(await storedAccount(taxpayer, account)).toMatchObject({ owner_user_id: heir, private: true })
   await signInAs(heir)
@@ -274,13 +273,9 @@ test('a private account of closed books passes to the successor of its owner too
   const account = await accountId(taxpayer, '1900')
   await signInAs(keeper)
   await closeIntoOther(taxpayer, household, keeper)
-  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
   const heir = await addAbleUser(await addHousehold())
-  await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
   await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
-  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
-  await passDays(60)
-  await settle()
+  await ownerIsSwitchedOff()
   expect(await storedAccount(taxpayer, account)).toMatchObject({ owner_user_id: heir, private: true })
   await signInAs(heir)
   expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
````

- [ ] **Step 2: Run them and see them fail**

```bash
npm test -- src/modules/access/request-kinds.test.ts
npm test -- src/modules/access/people-pages.test.tsx
```

Expected: 6 tests of `request-kinds.test.ts` fail, one of them with `promise resolved "{ ok: true, done: false }" instead of rejecting`, and 2 of `people-pages.test.tsx`, one with `not to contain 'value="take"'`.

- [ ] **Step 3: Put the code in**

```bash
put code
```

````diff code
diff --git a/messages/en/people.json b/messages/en/people.json
index 60d2616..86b4669 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -19,21 +19,17 @@
     "username": "User name",
     "usernameInvalid": "The user name needs 3 to 32 characters: a-z, 0-9, dot, underscore or hyphen.",
     "usernameTaken": "This user name is taken.",
-    "propose": "Propose",
     "addNow": "Add",
     "offOn": "Switch a user off or on",
     "off": "Switch off",
     "on": "Switch on",
-    "takeAdmin": "Take the admin role away",
-    "adminHint": "Adding a member and switching one off or on is done by the household's admin. Here you can only propose a step against an admin.",
     "switchedOff": "Switched off",
     "notFound": "No such user.",
     "alreadySo": "This user is already switched that way.",
     "self": "You cannot choose yourself.",
     "alreadyOpen": "The same request is still open.",
     "adminOnly": "Only an admin of the household can do this.",
-    "notAdmin": "This user is not an admin.",
-    "objectedLately": "This person objected to this step less than 60 days ago. It cannot be proposed again yet.",
+    "byServerAdmin": "An admin is switched off by a server admin only.",
     "kept": "Taxpayers you keep",
     "access": "Access",
     "makeCode": "Make a setup code",
diff --git a/messages/id/people.json b/messages/id/people.json
index 645301c..6ea1303 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -19,21 +19,17 @@
     "username": "Nama pengguna",
     "usernameInvalid": "Nama pengguna harus 3 sampai 32 karakter: a-z, 0-9, titik, garis bawah, atau tanda hubung.",
     "usernameTaken": "Nama pengguna sudah dipakai.",
-    "propose": "Ajukan",
     "addNow": "Tambahkan",
     "offOn": "Nonaktifkan atau aktifkan pengguna",
     "off": "Nonaktifkan",
     "on": "Aktifkan",
-    "takeAdmin": "Cabut peran admin",
-    "adminHint": "Menambahkan, menonaktifkan, dan mengaktifkan anggota dilakukan oleh admin rumah tangga. Di sini Anda hanya dapat mengajukan langkah terhadap seorang admin.",
     "switchedOff": "Dinonaktifkan",
     "notFound": "Pengguna tidak ditemukan.",
     "alreadySo": "Pengguna ini sudah dalam keadaan itu.",
     "self": "Anda tidak dapat memilih diri sendiri.",
     "alreadyOpen": "Permintaan yang sama masih berjalan.",
     "adminOnly": "Hanya admin rumah tangga yang dapat melakukan ini.",
-    "notAdmin": "Pengguna ini bukan admin.",
-    "objectedLately": "Orang ini berkeberatan atas langkah ini kurang dari 60 hari yang lalu. Langkah ini belum dapat diajukan lagi.",
+    "byServerAdmin": "Admin hanya dapat dinonaktifkan oleh admin server.",
     "kept": "Wajib pajak yang Anda kelola",
     "access": "Akses",
     "makeCode": "Buat kode penyiapan",
diff --git a/messages/zh/people.json b/messages/zh/people.json
index d3502fd..04c5674 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -19,21 +19,17 @@
     "username": "用户名",
     "usernameInvalid": "用户名须为 3 至 32 个字符：a-z、0-9、点、下划线或连字符。",
     "usernameTaken": "该用户名已被使用。",
-    "propose": "提议",
     "addNow": "添加",
     "offOn": "停用或启用用户",
     "off": "停用",
     "on": "启用",
-    "takeAdmin": "撤销管理员角色",
-    "adminHint": "添加、停用和启用成员由家庭管理员执行。您在此只能提议针对管理员的操作。",
     "switchedOff": "已停用",
     "notFound": "找不到该用户。",
     "alreadySo": "该用户已处于此状态。",
     "self": "不能选择自己。",
     "alreadyOpen": "相同的请求仍在进行中。",
     "adminOnly": "只有家庭管理员可以执行此操作。",
-    "notAdmin": "该用户不是管理员。",
-    "objectedLately": "此人在不到 60 天前对该操作提出过反对。暂时不能再次提议。",
+    "byServerAdmin": "管理员只能由服务器管理员停用。",
     "kept": "您管理的纳税人",
     "access": "访问权限",
     "makeCode": "生成设置代码",
diff --git a/src/app/(app)/households/people/page.tsx b/src/app/(app)/households/people/page.tsx
index 5443148..80d4baf 100644
--- a/src/app/(app)/households/people/page.tsx
+++ b/src/app/(app)/households/people/page.tsx
@@ -10,8 +10,7 @@ import { AddUserForm, DeleteHouseholdForm, RoleForm, SuccessorForm, SwitchUserFo
 
 export default async function PeoplePage() {
   await requireUser()
-  const { isAdmin, hasAdmin, users, others, switchedOff, kept, successor, successorOf, emptyHouseholds } =
-    await peoplePage()
+  const { isAdmin, users, others, switchedOff, kept, successor, successorOf, emptyHouseholds } = await peoplePage()
   const t = await getTranslations('people')
 
   return (
@@ -62,20 +61,19 @@ export default async function PeoplePage() {
           </ul>
         </section>
 
-        {(isAdmin || !hasAdmin) && (
+        {isAdmin && (
           <section className="space-y-4">
             <Subheading>{t('users.add')}</Subheading>
-            <AddUserForm atOnce={isAdmin} />
+            <AddUserForm />
           </section>
         )}
 
-        <section className="space-y-4">
-          <Subheading>{t('users.offOn')}</Subheading>
-          <SwitchUserForm others={others} />
-          {hasAdmin && !isAdmin && <Text>{t('users.adminHint')}</Text>}
-          {switchedOff.length > 0 && (
-            <>
-              <Text>{t('users.switchedOff')}</Text>
+        {(isAdmin || switchedOff.length > 0) && (
+          <section className="space-y-4">
+            <Subheading>{t(isAdmin ? 'users.offOn' : 'users.switchedOff')}</Subheading>
+            {isAdmin && <SwitchUserForm others={others} />}
+            {isAdmin && switchedOff.length > 0 && <Text>{t('users.switchedOff')}</Text>}
+            {switchedOff.length > 0 && (
               <ul>
                 {switchedOff.map(({ id, name, username }) => (
                   <li key={id}>
@@ -85,9 +83,9 @@ export default async function PeoplePage() {
                   </li>
                 ))}
               </ul>
-            </>
-          )}
-        </section>
+            )}
+          </section>
+        )}
 
         {kept.length > 0 && (
           <section aria-label={t('users.kept')}>
diff --git a/src/app/(app)/households/people/people-forms.tsx b/src/app/(app)/households/people/people-forms.tsx
index 0b21a31..ef37fe1 100644
--- a/src/app/(app)/households/people/people-forms.tsx
+++ b/src/app/(app)/households/people/people-forms.tsx
@@ -12,8 +12,7 @@ import type { Role } from '@/modules/access/roles'
 import { useTranslations } from 'next-intl'
 import { useId } from 'react'
 
-/** `atOnce`: the signed-in user adds alone, so nothing is proposed. */
-export function AddUserForm({ atOnce }: { atOnce: boolean }) {
+export function AddUserForm() {
   const t = useTranslations('people.users')
   const { answer, typed, submit, pending } = usePeopleForm(addUser)
 
@@ -28,7 +27,7 @@ export function AddUserForm({ atOnce }: { atOnce: boolean }) {
         <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
       </Field>
       <PeopleAnswerText answer={answer} />
-      <PendingButton pending={pending}>{t(atOnce ? 'addNow' : 'propose')}</PendingButton>
+      <PendingButton pending={pending}>{t('addNow')}</PendingButton>
     </form>
   )
 }
@@ -68,9 +67,6 @@ export function SwitchUserForm({ others }: { others: { username: string; name: s
         <PendingButton name="to" value="on" outline pending={pending}>
           {t('on')}
         </PendingButton>
-        <PendingButton name="to" value="take" outline pending={pending}>
-          {t('takeAdmin')}
-        </PendingButton>
       </div>
     </form>
   )
diff --git a/src/modules/access/people-actions.ts b/src/modules/access/people-actions.ts
index b9dec04..9aed3e7 100644
--- a/src/modules/access/people-actions.ts
+++ b/src/modules/access/people-actions.ts
@@ -6,7 +6,6 @@ import {
   makeSetupCode,
   proposeDeletion,
   proposeJoin,
-  proposeRoleTake,
   proposeSwitch,
   proposeUser,
   startHousehold,
@@ -31,7 +30,6 @@ export async function addUser(_: unknown, form: FormData): Promise<MaybeDone> {
 export async function switchUser(_: unknown, form: FormData): Promise<MaybeDone> {
   return acted(async () => {
     const to = text(form, 'to')
-    if (to === 'take') return proposeRoleTake(text(form, 'username'))
     if (to !== 'off' && to !== 'on') throw new AccessDenied('no such change')
     return proposeSwitch(text(form, 'username'), to)
   })
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index bb29286..00c1afb 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -129,15 +129,6 @@ export async function peoplePage() {
   const { id: user, householdId, role } = await requireUser()
   const maySetRoles = await can('access.user.role', { household: householdId })
 
-  const isAdmin = role === 'admin'
-  const ableAdmin = await db
-    .selectFrom('users')
-    .select('id')
-    .where('household_id', '=', householdId)
-    .where('role', '=', 'admin')
-    .where(isAble)
-    .executeTakeFirst()
-
   const others = await db
     .selectFrom('users')
     .select(['id', 'username', 'display_name as name', 'switched_off_at'])
@@ -184,8 +175,7 @@ export async function peoplePage() {
     .execute()
 
   return {
-    isAdmin,
-    hasAdmin: ableAdmin !== undefined,
+    isAdmin: role === 'admin',
     users: (await ownHouseholdUsers()).map(({ id, name, role }) => ({
       id,
       name,
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index 1fd5539..a2803f5 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -5,18 +5,15 @@ import 'server-only'
 import { AccessDenied, requireUser } from './check'
 import { countries } from './countries'
 import { clearSetupCodes } from './credentials'
-import { SILENCE_TIME } from './request-outcome'
 import {
   allOrNothing,
   CannotCarryOut,
   isAble,
   isId,
-  makeWay,
   propose,
   Refusal,
   tryDelete,
   writePeopleEvent,
-  type NewRequest,
   type Proposed,
   type Request,
   type RequestDetail,
@@ -62,7 +59,7 @@ export async function otherUser(trx: Trx, typed: string, self: string) {
       .selectFrom('users')
       .innerJoin('households', 'households.id', 'household_id')
       .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
-      .select(['role', 'successor_user_id', 'switched_off_at', isAble.as('able')])
+      .select(['role', 'switched_off_at', isAble.as('able')])
       .where('username', '=', username)
       .executeTakeFirst())
   if (!found) throw new Refusal('users.notFound')
@@ -71,8 +68,8 @@ export async function otherUser(trx: Trx, typed: string, self: string) {
 }
 
 /**
- * The user a step is about, with the able admins of their household. Both rows are held, the user's first, so neither the
- * role, the household nor the admins change before the commit.
+ * The user of the proposer's household whom a step is about. Both rows are held, the user's first, so neither the role, the
+ * household nor its admins change before the commit.
  */
 async function subjectOf(trx: Trx, typed: string, proposer: string) {
   const { id } = await otherUser(trx, typed, proposer)
@@ -80,10 +77,9 @@ async function subjectOf(trx: Trx, typed: string, proposer: string) {
   // Again: before the row was held it could still change.
   const user = await otherUser(trx, typed, proposer)
   await lockHousehold(trx, user.household_id)
-  const related = await approversOf(trx, id)
-  // Whether the name exists is not told to somebody who has nothing to do with the user.
-  if (!related.includes(proposer) && user.successor_user_id !== proposer) throw new Refusal('users.notFound')
-  return { ...user, related, admins: await ableAdmins(trx, user.household_id) }
+  // Whether the name exists is not told to somebody of another household.
+  if ((await householdOf(trx, proposer)).id !== user.household_id) throw new Refusal('users.notFound')
+  return user
 }
 
 /** The household of a user, as it is now. */
@@ -95,6 +91,7 @@ export const householdOf = (trx: Trx, user: string) =>
     .where('users.id', '=', user)
     .executeTakeFirstOrThrow()
 
+/** Adds a user to the signed-in admin's household, at once. */
 export async function proposeUser(displayName: string, typed: string): Promise<Proposed> {
   const { id: proposer } = await requireUser()
   const person = cleanName(displayName)
@@ -103,17 +100,14 @@ export async function proposeUser(displayName: string, typed: string): Promise<P
   if (!username) throw new Refusal('users.usernameInvalid')
 
   return allOrNothing('adding a user', async (trx) => {
-    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
-    if (taken) throw new Refusal('users.usernameTaken')
     const { id: household, name } = await householdOf(trx, proposer)
     await lockHousehold(trx, household)
-    const admins = await ableAdmins(trx, household)
-    const adminDecides = admins.length > 0
-    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
-    if (adminDecides) await makeWay('user_add', username, proposer, trx, true)
-    const detail = { person, username, household: name }
-    const asked = adminDecides ? [] : (await ableUsersOf(trx, household)).map(({ id }) => id)
-    return propose({ kind: 'user_add', proposer, household, detail, once: username, asked, adminDecides }, trx)
+    // Before the name is looked up: whether it is taken is told to an admin only.
+    if (!(await ableAdmins(trx, household)).includes(proposer)) throw new Refusal('users.adminOnly')
+    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
+    if (taken) throw new Refusal('users.usernameTaken')
+    const about = { household, detail: { person, username, household: name }, once: username }
+    return propose({ kind: 'user_add', proposer, ...about, asked: [], adminDecides: true }, trx)
   })
 }
 
@@ -132,67 +126,23 @@ async function addUser({ proposer_user_id, household_id, detail }: Request, trx:
 }
 
 /**
- * `propose` for a step that the person can object to. An objection holds for 60 days. It is looked for after the request is
- * stored, because storing waits for an objection that ends the request before this one at the same moment.
- */
-async function proposeAgainst(input: NewRequest & { subject: string }, trx: Trx) {
-  const proposed = await propose(input, trx)
-  const objected = await trx
-    .selectFrom('access_requests')
-    .select('id')
-    .where('kind', '=', input.kind)
-    .where('subject_user_id', '=', input.subject)
-    // Not by the outcome: one whose proposer was switched off meanwhile ends as `lapsed`, and the objection holds.
-    .where('objected_at', 'is not', null)
-    .where('outcome', '<>', 'done')
-    .where('closed_at', '>', new Date(Date.now() - SILENCE_TIME))
-    .executeTakeFirst()
-  if (objected) throw new Refusal('users.objectedLately')
-  return proposed
-}
-
-/**
- * Switches a user off, or on again. An able admin of the household does it alone to a member; about an admin, and where no
- * admin can act, a person related to the user or the successor they named proposes it. Related people are asked about
- * switching off, the household's own users about switching on.
+ * Switches a member of the household off, or anybody of it on again, at once. For its admins alone; another admin is
+ * switched off by a server admin only.
  */
 export async function proposeSwitch(typed: string, to: 'off' | 'on'): Promise<Proposed> {
   const { id: proposer } = await requireUser()
   return allOrNothing('switching a user', async (trx) => {
-    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
+    const { id: subject, person, username, ...user } = await subjectOf(trx, typed, proposer)
+    if (!(await ableAdmins(trx, user.household_id)).includes(proposer)) throw new Refusal('users.adminOnly')
     if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
-    const adminDecides = user.role !== 'admin' && admins.length > 0
-    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
-    if (adminDecides) await makeWay(`user_${to}`, subject, proposer, trx, true)
+    if (to === 'off' && user.role === 'admin') throw new Refusal('users.byServerAdmin')
     const detail = { person, username, household: user.household }
     const about = { subject, household: user.household_id, detail, once: subject }
-    if (to === 'off')
-      return proposeAgainst(
-        { kind: 'user_off', proposer, ...about, asked: adminDecides ? [] : related, adminDecides },
-        trx
-      )
-
-    // Who comes back into a household is for its own users alone. One who is the only one of them does it at once.
-    const own = (await ableUsersOf(trx, user.household_id)).map(({ id }) => id)
-    if (own.length === 0) throw new AccessDenied('nobody of the household can agree')
-    return propose({ kind: 'user_on', proposer, ...about, asked: adminDecides ? [] : own, adminDecides }, trx)
-  })
-}
-
-/** Proposes to make an admin a member who manages. For a person related to them, or the successor they named. */
-export async function proposeRoleTake(typed: string): Promise<Proposed> {
-  const { id: proposer } = await requireUser()
-  return allOrNothing('taking the admin role', async (trx) => {
-    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
-    if (user.role !== 'admin' || user.switched_off_at) throw new Refusal('users.notAdmin')
-    if (admins.length === 1 && admins[0] === subject) throw new Refusal('role.lastAdmin')
-    const detail = { person, username, household: user.household }
-    const about = { subject, household: user.household_id, detail, once: subject }
-    return proposeAgainst({ kind: 'role_take', proposer, ...about, asked: related }, trx)
+    return propose({ kind: `user_${to}`, proposer, ...about, asked: [], adminDecides: true }, trx)
   })
 }
 
-async function takeRole({ subject_user_id, household_id, admin_decides }: Request, trx: Trx, actor: string | null) {
+async function takeRole({ subject_user_id, household_id }: Request, trx: Trx, actor: string | null) {
   const [subject, household] = [subject_user_id!, household_id!]
   const user = await trx
     .selectFrom('users')
@@ -203,30 +153,32 @@ async function takeRole({ subject_user_id, household_id, admin_decides }: Reques
     .forNoKeyUpdate()
     .executeTakeFirst()
   await lockHousehold(trx, household)
-  // A server admin may take the only admin's role: one of the others then follows by themself, see `fillAdmins`.
-  const others = (await ableUsersOf(trx, household)).filter(
-    ({ id, role }) => id !== subject && (admin_decides || role === 'admin')
-  )
-  if (!user || others.length === 0) throw new CannotCarryOut('no admin of the household, or nobody who can follow')
+  // It may be the only admin's: one of the others then follows by themself, see `fillAdmins`.
+  if (!user || !(await ableUsersOf(trx, household)).some(({ id }) => id !== subject))
+    throw new CannotCarryOut('no admin of the household, or nobody who can follow')
   await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
   await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
 }
 
+/** Whoever was an admin comes back as a member who manages. */
 async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx, actor: string | null) {
   const user = await trx
     .updateTable('users')
     .set({
       switched_off_at: null,
-      // Somebody who has never been in needs a code, which the proposer makes. For anyone else it stays null.
+      // Set while somebody has never been in and needs a code. For anyone else it stays null.
       added_by: sql`case when added_by is not null then ${proposer_user_id}::uuid end`,
     })
     .where('id', '=', subject_user_id)
     .where('switched_off_at', 'is not', null)
-    .returning(['id', 'household_id as household'])
+    .returning(['id', 'household_id as household', 'role'])
     .executeTakeFirst()
   if (!user) throw new CannotCarryOut('the user is gone or switched on already')
   const { id: subject, household } = user
   await writePeopleEvent(trx, { kind: 'user_switched_on', actor, subject, detail: { household } })
+  if (user.role !== 'admin') return
+  await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
+  await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
 }
 
 /** Whether the household would be left with able users and no able admin. */
@@ -276,7 +228,7 @@ export async function startHousehold(typed: string, country: string) {
   })
 }
 
-/** Asks to join the household of the user whose name was typed. Its admins let the user in, or its users where none can act. */
+/** Asks to join the household of the user whose name was typed. One of its admins lets the user in, and nobody else. */
 export async function proposeJoin(typed: string): Promise<Proposed> {
   const { id: proposer } = await requireUser()
   return allOrNothing('joining a household', async (trx) => {
@@ -288,12 +240,10 @@ export async function proposeJoin(typed: string): Promise<Proposed> {
     if (await leavesNoAdmin(trx, proposer, own)) throw new Refusal('role.lastAdmin')
     const detail = { username: there.username, household: there.household }
     await lockHousehold(trx, there.household_id)
-    const admins = await ableAdmins(trx, there.household_id)
-    const adminDecides = admins.length > 0
-    // Whoever joins reads the household's books, so nobody of a related household is asked.
-    const asked = adminDecides ? admins : (await ableUsersOf(trx, there.household_id)).map(({ id }) => id)
+    const asked = await ableAdmins(trx, there.household_id)
+    if (asked.length === 0) throw new Refusal('requests.nobody')
     const about = { household: there.household_id, detail, once: proposer }
-    return propose({ kind: 'household_join', proposer, ...about, asked, adminDecides }, trx)
+    return propose({ kind: 'household_join', proposer, ...about, asked, adminDecides: true }, trx)
   })
 }
 
@@ -345,14 +295,15 @@ async function deleteHousehold({ household_id }: Request, trx: Trx, actor: strin
   await writePeopleEvent(trx, { kind: 'household_deleted', actor, detail: { household: there.id } })
 }
 
-/** The users of the household who have never been in: those the signed-in user added, and for an admin all of them. */
+/** The users of the signed-in admin's household who have never been in; none for anybody else. */
 export async function newUsers() {
-  const { id, householdId, role } = await requireUser()
+  const { householdId, role } = await requireUser()
+  if (role !== 'admin') return []
   return db
     .selectFrom('users')
     .select(['id', 'username', 'display_name as name'])
     .where('household_id', '=', householdId)
-    .where('added_by', role === 'admin' ? 'is not' : '=', role === 'admin' ? null : id)
+    .where('added_by', 'is not', null)
     .where('switched_off_at', 'is', null)
     .orderBy('display_name')
     .execute()
@@ -366,7 +317,7 @@ export async function makeSetupCode(id: string) {
   await allOrNothing('making a setup code', async (trx) => {
     const user = await trx
       .selectFrom('users')
-      .select(['id', 'household_id', 'added_by'])
+      .select(['id', 'household_id'])
       .where('id', '=', id)
       .where('added_by', 'is not', null)
       .where('switched_off_at', 'is', null)
@@ -374,10 +325,8 @@ export async function makeSetupCode(id: string) {
       .executeTakeFirst()
     if (!user) throw new AccessDenied('not a new user')
     await lockHousehold(trx, user.household_id)
-    // Read under the lock, so whoever added the user and moves away at this moment is no longer among them.
-    const maker = (await ableUsersOf(trx, user.household_id)).find((able) => able.id === actor)
-    if (!maker || (user.added_by !== actor && maker.role !== 'admin'))
-      throw new AccessDenied('not of the household, or neither its admin nor the one who added the user')
+    // Read under the lock, so an admin who moves away or gives up the role at this moment is no longer among them.
+    if (!(await ableAdmins(trx, user.household_id)).includes(actor)) throw new AccessDenied('no admin of the household')
     await trx
       .updateTable('users')
       .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
diff --git a/src/modules/access/server.ts b/src/modules/access/server.ts
index 78d7bdf..32e46f6 100644
--- a/src/modules/access/server.ts
+++ b/src/modules/access/server.ts
@@ -4,7 +4,7 @@ import { DatabaseError } from 'pg'
 import 'server-only'
 import { AccessDenied, requireServerAdmin } from './check'
 import { countries } from './countries'
-import { allOrNothing, isId, makeWay, openRequest, Refusal, writePeopleEvent } from './requests'
+import { allOrNothing, isId, openRequest, Refusal, writePeopleEvent } from './requests'
 import { ableUsersOf, lockHousehold, type Role } from './roles'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { cleanName, cleanUsername } from './username'
@@ -91,7 +91,7 @@ export async function removeAdmin(user: string, what: 'off' | 'take') {
   const kind = what === 'off' ? 'user_off' : 'role_take'
 
   await allOrNothing('removing an admin', async (trx) => {
-    // The user's row first and then the household, in the order in which a proposal holds them.
+    // The user's row first and then the household, in the order in which an admin's step holds them.
     const subject = await trx
       .selectFrom('users')
       .innerJoin('households', 'households.id', 'household_id')
@@ -109,7 +109,6 @@ export async function removeAdmin(user: string, what: 'off' | 'take') {
     await lockHousehold(trx, household)
     if (what === 'take' && !(await ableUsersOf(trx, household)).some((able) => able.id !== id))
       throw new Refusal('role.lastAdmin')
-    await makeWay(kind, id, actor, trx, true)
 
     const detail = { person, username, household: subject.household }
     const about = { subject: id, household, detail, once: id }
````

- [ ] **Step 4: Run the checks**

```bash
npm run typecheck
npx eslint src scripts && npx prettier --check src messages
npm test -- src/modules/access src/modules/books/visible.test.ts
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git status --short   # only the files listed above
git add 'messages/en/people.json' 'messages/id/people.json' 'messages/zh/people.json' 'src/app/(app)/households/people/page.tsx' 'src/app/(app)/households/people/people-forms.tsx' 'src/modules/access/people-actions.test.ts' 'src/modules/access/people-actions.ts' 'src/modules/access/people-data.ts' 'src/modules/access/people-pages.test.tsx' 'src/modules/access/request-kinds.test.ts' 'src/modules/access/request-kinds.ts' 'src/modules/access/requests.test.ts' 'src/modules/access/reset-pages.test.tsx' 'src/modules/access/server.test.ts' 'src/modules/access/server.ts' 'src/modules/access/succession.test.ts' 'src/modules/access/test-support.ts' 'src/modules/books/visible.test.ts'
git commit -m "feat: an admin decides alone about the members, and nobody votes on a person (#114)"
```

### Task 2: A request ends without objections and without silence

**Files:**
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `src/app/(app)/households/requests/page.tsx`
- Modify: `src/app/(app)/households/requests/request-forms.tsx`
- Modify: `src/modules/access/people-actions.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Modify: `src/modules/access/request-outcome.ts`
- Modify: `src/modules/access/requests.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: from Task 1: nothing calls `proposeAgainst` or passes `makeWay` its last argument any more, so `SILENCE_TIME` and `ownToo` have no other user.
- Produces: `outcome({ createdAt, adminDecides, proposer: { able } | null }, people, now)`; `RequestState` without `kind` and `objected`; `makeWay(kind, once, proposer, trx)`; `OpenRequest` without `anybodyAsked`; `object` and `objectToRequest` are gone, and nothing reads the column `objected_at`.

Only deletion. `outcome` keeps this order: lapsed when the proposer cannot sign in; refused; done when enough of those who count approved; open while somebody counts; done when an admin decides, nobody was asked and there is a proposer; else lapsed. The word `objected` stays in the type `Outcome`, because `stop` in `reset.ts` closes a reset with it.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the tests in**

```bash
put tests
```

````diff tests
diff --git a/src/modules/access/request-outcome.test.ts b/src/modules/access/request-outcome.test.ts
index 0f44947..1bf5c3d 100644
--- a/src/modules/access/request-outcome.test.ts
+++ b/src/modules/access/request-outcome.test.ts
@@ -10,142 +10,67 @@ const silent: Asked = { answer: null, able: true, admin: false }
 const admin = (person: Asked): Asked => ({ ...person, admin: true })
 const gone = (person: Asked): Asked => ({ ...person, able: false })
 
-const request = (kind: string, more: Partial<RequestState> = {}): RequestState => ({
-  kind,
-  createdAt: start,
-  objected: false,
-  adminDecides: false,
-  proposer: { able: true, inHousehold: true },
-  ...more,
-})
-const decided = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
-  outcome(request(kind, more), people, onDay(day))
-
-const kinds = [
-  'user_add',
-  'user_off',
-  'role_take',
-  'user_on',
-  'household_join',
-  'taxpayer_hand_over',
-  'household_delete',
-]
-const against = ['user_off', 'role_take']
-const others = kinds.filter((kind) => !against.includes(kind))
-/** What enough approvals give before day 14. */
-const early = (kind: string) => (['taxpayer_hand_over', 'household_delete'].includes(kind) ? 'done' : 'open')
-
-test.each(kinds)('%s lapses when the proposer is not able any more, also with every approval', (kind) => {
-  expect(decided(kind, [yes, yes, yes], 1, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
-})
-
-test('only adding a user asks that the proposer still belongs to the household', () => {
-  const moved = { proposer: { able: true, inHousehold: false } }
-  expect(decided('user_add', [yes], 1, moved)).toBe('lapsed')
-  expect(decided('user_add', [yes], 14, moved)).toBe('lapsed')
-  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 14, moved)).toBe('done')
-})
-
-test.each(kinds)('%s takes effect with three approvals, or with all when fewer count', (kind) => {
-  expect(decided(kind, [yes, yes, silent, silent, silent])).toBe('open')
-  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe(early(kind))
-  expect(decided(kind, [yes, silent])).toBe('open')
-  expect(decided(kind, [yes, yes])).toBe(early(kind))
-  expect(decided(kind, [silent])).toBe('open')
-})
-
-test.each(kinds.filter((kind) => early(kind) === 'open'))(
-  '%s takes effect on day 14 at the earliest, however many approve, and a refusal ends it until then',
-  (kind) => {
-    for (const day of [0, 13, 13.99]) {
-      expect(decided(kind, [yes, yes, yes], day)).toBe('open')
-      expect(decided(kind, [yes, yes, yes, no], day)).toBe('refused')
-    }
-    expect(decided(kind, [yes, yes, yes], 14)).toBe('done')
-  }
-)
+const decided = (people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
+  outcome({ createdAt: start, adminDecides: false, proposer: { able: true }, ...more }, people, onDay(day))
 
-test.each(kinds)('a refusal ends %s, also after two approvals and by somebody who is switched off since', (kind) => {
-  expect(decided(kind, [yes, yes, no])).toBe('refused')
-  expect(decided(kind, [yes, gone(no)])).toBe('refused')
-  expect(decided(kind, [silent, no], 20)).toBe('refused')
+test('lapses when the proposer is not able any more, also with every approval or a refusal', () => {
+  for (const people of [[yes, yes, yes], [no], []])
+    for (const adminDecides of [false, true])
+      expect(decided(people.map(admin), 1, { proposer: { able: false }, adminDecides })).toBe('lapsed')
 })
 
-test.each(kinds)('of two people asked for %s, one approval is enough from day 14 on', (kind) => {
-  expect(decided(kind, [yes, silent], 13.99)).toBe('open')
-  expect(decided(kind, [yes, silent], 14)).toBe('done')
+test('takes effect at once with three approvals, or with all when fewer count', () => {
+  expect(decided([yes, yes, silent, silent, silent])).toBe('open')
+  expect(decided([yes, yes, yes, silent, silent], 0)).toBe('done')
+  expect(decided([yes, silent])).toBe('open')
+  expect(decided([yes, yes])).toBe('done')
+  expect(decided([silent])).toBe('open')
 })
 
-test.each(kinds)('for %s an approval by somebody who is switched off since does not count', (kind) => {
-  expect(decided(kind, [gone(yes), silent])).toBe('open')
-  expect(decided(kind, [gone(yes), yes], 14)).toBe('done')
-  expect(decided(kind, [yes, gone(silent)], 14)).toBe('done')
-  // Alone it carries nothing: a step against a person goes on waiting for its 60th day.
-  expect(decided(kind, [gone(yes)], 14)).toBe(against.includes(kind) ? 'open' : 'lapsed')
+test('a refusal ends it, also after approvals and by somebody who is switched off since', () => {
+  expect(decided([yes, yes, no])).toBe('refused')
+  expect(decided([yes, yes, yes, no])).toBe('refused')
+  expect(decided([yes, gone(no)])).toBe('refused')
+  expect(decided([silent, no], 20)).toBe('refused')
 })
 
-test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was asked is left', (kind) => {
-  expect(decided(kind, [silent, silent], 13.99)).toBe('open')
-  expect(decided(kind, [silent, silent], 14)).toBe('lapsed')
-  expect(decided(kind, [gone(silent)])).toBe('lapsed')
+test('of two people asked, one approval is enough from day 14 on', () => {
+  expect(decided([yes, silent], 13.99)).toBe('open')
+  expect(decided([yes, silent], 14)).toBe('done')
 })
 
-test.each(against)('%s takes effect after 60 days when nobody is there or nobody answers', (kind) => {
-  for (const people of [[], [silent, silent]]) {
-    expect(decided(kind, people, 14)).toBe('open')
-    expect(decided(kind, people, 59.99)).toBe('open')
-    expect(decided(kind, people, 60)).toBe('done')
-  }
-  expect(decided(kind, [silent, yes], 20)).toBe('done')
+test('an approval by somebody who is switched off since does not count', () => {
+  expect(decided([gone(yes), silent])).toBe('open')
+  expect(decided([gone(yes), yes])).toBe('done')
+  expect(decided([yes, gone(silent)])).toBe('done')
+  expect(decided([gone(yes)])).toBe('lapsed')
 })
 
-test.each(against)('an objection ends %s at once, whoever approved', (kind) => {
-  for (const people of [[], [silent], [yes], [yes, yes, yes]])
-    for (const day of [0, 5, 14, 60]) expect(decided(kind, people, day, { objected: true })).toBe('objected')
+test('lapses when nobody answers for 14 days, nobody who was asked is left, or nobody was asked', () => {
+  expect(decided([silent, silent], 13.99)).toBe('open')
+  expect(decided([silent, silent], 14)).toBe('lapsed')
+  expect(decided([gone(silent)])).toBe('lapsed')
+  expect(decided([], 0)).toBe('lapsed')
 })
 
-test.each(others)('an objection means nothing for %s', (kind) => {
-  expect(decided(kind, [yes], 14, { objected: true })).toBe('done')
-})
-
-test('with nobody to ask, the proposer alone adds a user or switches one on, and nothing else', () => {
-  expect(others.map((kind) => decided(kind, [], 0))).toEqual(['done', 'done', 'lapsed', 'lapsed', 'lapsed'])
-})
-
-test('a request without a proposer never takes effect without an approval', () => {
-  const nobody = { proposer: null }
-  for (const kind of ['user_add', 'user_on', 'sign_in_reset']) {
-    expect(decided(kind, [], 0, nobody)).toBe('lapsed')
-    expect(decided(kind, [], 0, { ...nobody, adminDecides: true })).toBe('lapsed')
-    expect(decided(kind, [yes], 14, nobody)).toBe('done')
-  }
-})
-
-test('a reset, which has no proposer, never ends as done without an approval that still counts', () => {
-  const reset = (people: Asked[], day: number) => decided('sign_in_reset', people, day, { proposer: null })
+test('a request without a proposer, as a reset is, never takes effect without an approval that counts', () => {
   for (const day of [0, 14, 60]) {
     for (const people of [[], [silent], [silent, silent], [gone(silent)], [gone(yes)], [gone(yes), silent], [yes, no]])
-      expect(reset(people, day)).not.toBe('done')
-    expect(reset([yes], day)).toBe('done')
+      expect(decided(people, day, { proposer: null })).not.toBe('done')
+    expect(decided([], day, { proposer: null, adminDecides: true })).toBe('lapsed')
+    expect(decided([yes], day, { proposer: null })).toBe('done')
   }
 })
 
-const byAdmin = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
-  decided(kind, people, day, { adminDecides: true, ...more })
-
-test.each(['user_add', 'user_off', 'user_on'])(
-  'when the admin decides, %s with nobody asked is done at once',
-  (kind) => {
-    expect(byAdmin(kind, [], 0)).toBe('done')
-    expect(byAdmin(kind, [], 0, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
-  }
-)
+test('when the admin decides and nobody is asked, it is done at once', () => {
+  expect(decided([], 0, { adminDecides: true })).toBe('done')
+})
 
 test.each([
-  ['household_join', { able: true, inHousehold: false }],
-  ['sign_in_reset', null],
-])('when the admin decides %s, the answer of one admin counts and no other', (kind, proposer) => {
-  const by = (people: Asked[], day = 1) => byAdmin(kind, people, day, { proposer })
+  ['with a proposer', { able: true }],
+  ['without one', null],
+])('when the admin decides a request %s, the answer of one admin counts and no other', (_, proposer) => {
+  const by = (people: Asked[], day = 1) => decided(people, day, { adminDecides: true, proposer })
   expect(by([admin(yes), admin(silent), silent])).toBe('done')
   expect(by([admin(no), admin(silent)])).toBe('refused')
   expect(by([admin(gone(no)), admin(silent)])).toBe('refused')
````

- [ ] **Step 2: Run them and see them fail**

```bash
npm run typecheck
```

Expected: it fails in `request-outcome.test.ts`: `kind`, `objected` and `inHousehold` are still asked for. The tests themselves pass already, because the rules that stay do not change.

- [ ] **Step 3: Put the code in**

```bash
put code
```

````diff code
diff --git a/messages/en/people.json b/messages/en/people.json
index 86b4669..50c490d 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -53,27 +53,16 @@
     "approve": "Approve",
     "refuse": "Refuse",
     "withdraw": "Withdraw",
-    "object": "I object",
-    "objectHint": "Your objection stops this request at once.",
-    "objectAlone": "There is nobody else who can approve. Your objection stops this request at once.",
     "count": "{approved} of {needed} approvals",
     "until": "Until {date}",
-    "unanswered": "Nobody has answered. It takes effect on {date} at the latest, sooner if somebody approves, unless somebody refuses or the person objects.",
-    "nobodyAsked": "There is nobody else who can approve. It takes effect on {date} unless the person objects.",
     "closed": "This request is already closed.",
     "failed": "Something went wrong and nothing was saved. Try again.",
     "done": "It has taken effect.",
     "sent": "The request is made. You can follow it on the page Requests.",
     "nobody": "There is nobody yet who can approve this.",
-    "notice": "{count, plural, one {# request waits} other {# requests wait}} for your answer.",
-    "offNotice": "Somebody has asked to switch your account off.",
-    "roleNotice": "Somebody has asked to take your admin role away."
+    "notice": "{count, plural, one {# request waits} other {# requests wait}} for your answer."
   },
   "kinds": {
-    "user_add": "{proposer} wants to add {person} ({username}) to {household}.",
-    "user_off": "{proposer} wants to switch off {person} ({username}){shown, select, yes { of {household}} other {}}.",
-    "user_on": "{proposer} wants to switch {person} ({username}){shown, select, yes { of {household}} other {}} on again.",
-    "role_take": "{proposer} wants to take the admin role away from {person} ({username}){shown, select, yes { of {household}} other {}}.",
     "household_join": "{proposer} wants to move into {household}.",
     "household_join_own": "You want to move into the household of {username}.",
     "household_delete": "{proposer} wants to delete {shown, select, yes {the household {household}} other {an empty household}}.",
diff --git a/messages/id/people.json b/messages/id/people.json
index 6ea1303..0bc00b5 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -53,27 +53,16 @@
     "approve": "Setujui",
     "refuse": "Tolak",
     "withdraw": "Batalkan",
-    "object": "Saya keberatan",
-    "objectHint": "Keberatan Anda langsung menghentikan permintaan ini.",
-    "objectAlone": "Tidak ada orang lain yang dapat menyetujui. Keberatan Anda langsung menghentikan permintaan ini.",
     "count": "{approved} dari {needed} persetujuan",
     "until": "Sampai {date}",
-    "unanswered": "Belum ada yang menjawab. Berlaku paling lambat pada {date}, atau lebih cepat jika ada yang menyetujui, kecuali ada yang menolak atau orangnya keberatan.",
-    "nobodyAsked": "Tidak ada orang lain yang dapat menyetujui. Berlaku pada {date}, kecuali orangnya keberatan.",
     "closed": "Permintaan ini sudah selesai.",
     "failed": "Terjadi kesalahan dan tidak ada yang disimpan. Coba lagi.",
     "done": "Sudah berlaku.",
     "sent": "Permintaan sudah dibuat. Kelanjutannya ada di halaman Permintaan.",
     "nobody": "Belum ada orang yang dapat menyetujui ini.",
-    "notice": "{count} permintaan menunggu jawaban Anda.",
-    "offNotice": "Ada permintaan untuk menonaktifkan akun Anda.",
-    "roleNotice": "Seseorang meminta agar peran admin Anda dicabut."
+    "notice": "{count} permintaan menunggu jawaban Anda."
   },
   "kinds": {
-    "user_add": "{proposer} ingin menambahkan {person} ({username}) ke {household}.",
-    "user_off": "{proposer} ingin menonaktifkan {person} ({username}){shown, select, yes { dari {household}} other {}}.",
-    "user_on": "{proposer} ingin mengaktifkan kembali {person} ({username}){shown, select, yes { dari {household}} other {}}.",
-    "role_take": "{proposer} ingin mencabut peran admin dari {person} ({username}){shown, select, yes { dari {household}} other {}}.",
     "household_join": "{proposer} ingin pindah ke {household}.",
     "household_join_own": "Anda ingin pindah ke rumah tangga {username}.",
     "household_delete": "{proposer} ingin menghapus {shown, select, yes {rumah tangga {household}} other {sebuah rumah tangga kosong}}.",
diff --git a/messages/zh/people.json b/messages/zh/people.json
index 04c5674..ed732d0 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -53,27 +53,16 @@
     "approve": "同意",
     "refuse": "拒绝",
     "withdraw": "撤回",
-    "object": "我反对",
-    "objectHint": "您的反对将立即终止此请求。",
-    "objectAlone": "没有其他人可以批准。您的反对将立即终止此请求。",
     "count": "已同意 {approved} / 需 {needed}",
     "until": "截至 {date}",
-    "unanswered": "尚无人答复。最迟于 {date} 生效，若有人同意则提前生效；有人拒绝或本人反对则不生效。",
-    "nobodyAsked": "没有其他人可以批准。将于 {date} 生效，除非本人反对。",
     "closed": "该请求已结束。",
     "failed": "出现错误，未保存任何内容。请重试。",
     "done": "已生效。",
     "sent": "请求已提交，可在“请求”页面查看进展。",
     "nobody": "目前没有人可以批准此事。",
-    "notice": "有 {count} 个请求等待您的答复。",
-    "offNotice": "有人请求停用您的账户。",
-    "roleNotice": "有人请求撤销您的管理员角色。"
+    "notice": "有 {count} 个请求等待您的答复。"
   },
   "kinds": {
-    "user_add": "{proposer} 想将 {person}（{username}）加入 {household}。",
-    "user_off": "{proposer} 想停用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
-    "user_on": "{proposer} 想重新启用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
-    "role_take": "{proposer} 想撤销{shown, select, yes { {household} 的} other {}} {person}（{username}）的管理员角色。",
     "household_join": "{proposer} 想迁入 {household}。",
     "household_join_own": "您想迁入 {username} 的家庭。",
     "household_delete": "{proposer} 想删除{shown, select, yes {家庭 {household}} other {一个空的家庭}}。",
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
index df15210..4ddc3c2 100644
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -13,14 +13,12 @@ export async function Notices() {
   const others = requests.filter(({ role, kind }) => role === 'asked' && kind !== 'sign_in_reset')
   const count = others.length + (await resetsToAnswer()).length
   const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
-  const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
-  const isToLoseRole = requests.some(({ role, kind }) => role === 'subject' && kind === 'role_take')
   const served = await byServer()
   const admins = await newAdmins()
   const isReminded = await lacksSuccessor()
   const documents = await getTranslations('documents')
   const ending = await runningOut()
-  const isAnyRed = isReset || isToGo || isToLoseRole || served.length > 0
+  const isAnyRed = isReset || served.length > 0
   if (!isAnyRed && count === 0 && admins.length === 0 && !isReminded && ending === 0) return null
 
   return (
@@ -30,16 +28,6 @@ export async function Notices() {
           {account('reset.notice')}
         </NoticeBar>
       )}
-      {isToGo && (
-        <NoticeBar href="/households/requests" red>
-          {t('requests.offNotice')}
-        </NoticeBar>
-      )}
-      {isToLoseRole && (
-        <NoticeBar href="/households/requests" red>
-          {t('requests.roleNotice')}
-        </NoticeBar>
-      )}
       {served.map(({ kind, name, by, at: date, own }, index) => (
         <NoticeBar key={index} href="/households/people" red>
           {kind === 'user_off'
diff --git a/src/app/(app)/households/requests/page.tsx b/src/app/(app)/households/requests/page.tsx
index d7cc108..c44b164 100644
--- a/src/app/(app)/households/requests/page.tsx
+++ b/src/app/(app)/households/requests/page.tsx
@@ -5,11 +5,10 @@ import { requireUser } from '@/modules/access/check'
 import { ClosedNotice } from '@/modules/access/closed-notice'
 import { resetsToAnswer } from '@/modules/access/people-data'
 import { newUsers } from '@/modules/access/request-kinds'
-import { canBeObjectedTo } from '@/modules/access/request-outcome'
 import { openRequests, type OpenRequest } from '@/modules/access/requests'
 import { ResetAnswerForm, StopForm } from '@/modules/access/reset-forms'
 import { getTranslations } from 'next-intl/server'
-import { AnswerForm, ObjectForm, SetupCodeForm, WithdrawForm } from './request-forms'
+import { AnswerForm, SetupCodeForm, WithdrawForm } from './request-forms'
 
 export default async function RequestsPage() {
   await requireUser()
@@ -34,14 +33,9 @@ export default async function RequestsPage() {
     })
   }
 
-  const howItStands = ({ approvals, anybodyAsked }: OpenRequest, until: string) => {
-    if (approvals) return `${t('requests.count', approvals)} · ${t('requests.until', { date: until })}`
-    return t(anybodyAsked ? 'requests.unanswered' : 'requests.nobodyAsked', { date: until })
-  }
-
   const list = (
     role: OpenRequest['role'],
-    button: (request: OpenRequest, about: string) => React.ReactNode,
+    button?: (request: OpenRequest, about: string) => React.ReactNode,
     hasReset = false
   ) => {
     const own = requests.filter((request) => request.role === role)
@@ -53,8 +47,12 @@ export default async function RequestsPage() {
             <Text>
               <Strong>{sentence(request)}</Strong>
             </Text>
-            {request.until && <Text>{howItStands(request, request.until)}</Text>}
-            {button(request, sentence(request))}
+            {request.approvals && request.until && (
+              <Text>
+                {t('requests.count', request.approvals)} · {t('requests.until', { date: request.until })}
+              </Text>
+            )}
+            {button?.(request, sentence(request))}
           </li>
         ))}
       </ul>
@@ -102,17 +100,7 @@ export default async function RequestsPage() {
                 <StopForm about={account('reset.aboutYou')} />
               </div>
             )}
-            {list(
-              'subject',
-              ({ id, kind, anybodyAsked }, about) =>
-                canBeObjectedTo(kind) && (
-                  <>
-                    <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
-                    <ObjectForm id={id} about={about} />
-                  </>
-                ),
-              isReset
-            )}
+            {list('subject', undefined, isReset)}
           </section>
 
           <section aria-label={t('requests.yours')}>
diff --git a/src/app/(app)/households/requests/request-forms.tsx b/src/app/(app)/households/requests/request-forms.tsx
index 8a116ea..7c2cf4b 100644
--- a/src/app/(app)/households/requests/request-forms.tsx
+++ b/src/app/(app)/households/requests/request-forms.tsx
@@ -3,7 +3,7 @@
 import { Text } from '@/components/catalyst/text'
 import { PendingButton } from '@/components/ui/pending-button'
 import { useToldClosed } from '@/modules/access/closed-notice'
-import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
+import { answerRequest, makeCode, withdrawRequest } from '@/modules/access/people-actions'
 import { isClosed, PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
 
@@ -31,20 +31,6 @@ export function AnswerForm({ id, about }: Props) {
   )
 }
 
-export function ObjectForm({ id, about }: Props) {
-  const t = useTranslations('people.requests')
-  const say = useToldClosed()
-  const { answer, submit, pending } = usePeopleForm(objectToRequest, undefined, (answer) => say(isClosed(answer)))
-
-  return (
-    <form action={submit} aria-label={about} className="space-y-2">
-      <input type="hidden" name="request" value={id} />
-      <PendingButton pending={pending}>{t('object')}</PendingButton>
-      <PeopleAnswerText answer={answer} />
-    </form>
-  )
-}
-
 export function WithdrawForm({ id, about }: Props) {
   const t = useTranslations('people.requests')
   const say = useToldClosed()
diff --git a/src/modules/access/people-actions.ts b/src/modules/access/people-actions.ts
index 9aed3e7..5e2017c 100644
--- a/src/modules/access/people-actions.ts
+++ b/src/modules/access/people-actions.ts
@@ -10,7 +10,7 @@ import {
   proposeUser,
   startHousehold,
 } from './request-kinds'
-import { answer, object, Refusal, withdraw, type Proposed } from './requests'
+import { answer, Refusal, withdraw, type Proposed } from './requests'
 import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
 
@@ -84,13 +84,6 @@ export async function answerRequest(_: unknown, form: FormData): Promise<Done> {
   })
 }
 
-export async function objectToRequest(_: unknown, form: FormData): Promise<Done> {
-  return acted(async () => {
-    await object(text(form, 'request'))
-    return { ok: true }
-  })
-}
-
 export async function withdrawRequest(_: unknown, form: FormData): Promise<Done> {
   return acted(async () => {
     await withdraw(text(form, 'request'))
diff --git a/src/modules/access/request-outcome.ts b/src/modules/access/request-outcome.ts
index 58c7f52..c22de3b 100644
--- a/src/modules/access/request-outcome.ts
+++ b/src/modules/access/request-outcome.ts
@@ -8,31 +8,18 @@ export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'
 export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }
 
 export type RequestState = {
-  kind: string
   createdAt: Date
-  objected: boolean
   /** An admin's answer alone decides it, and nobody's when nobody was asked. */
   adminDecides: boolean
-  /** Null for a request from somebody who is not signed in. `inHousehold`: belongs to the household of the request. */
-  proposer: { able: boolean; inHousehold: boolean } | null
+  /** Null for a request from somebody who is not signed in. */
+  proposer: { able: boolean } | null
 }
 
 const DAY = 24 * 60 * 60 * 1000
 const NEEDED = 3
 
-/**
- * The time given to the people asked, which is also the least before most steps by approval take effect, and the one after
- * which a step that can be objected to takes effect when nobody answers.
- */
+/** The time given to the people asked. */
 export const ANSWER_TIME = 14 * DAY
-export const SILENCE_TIME = 60 * DAY
-
-/** The steps against a person, who can stop them by an objection. */
-export const canBeObjectedTo = (kind: string) => kind === 'user_off' || kind === 'role_take'
-
-/** The steps that enough approvals do not carry out before `ANSWER_TIME` is over, so that there is time to stop them. */
-const waitsWithApprovals = (kind: string) =>
-  canBeObjectedTo(kind) || ['user_add', 'user_on', 'household_join'].includes(kind)
 
 /** How many of the people asked count now, how many of those approved, and how many approvals are needed. */
 export function tally(createdAt: Date, people: Asked[], now: Date, adminDecides: boolean) {
@@ -49,21 +36,14 @@ export function tally(createdAt: Date, people: Asked[], now: Date, adminDecides:
 }
 
 export function outcome(request: RequestState, people: Asked[], now: Date): 'open' | Outcome {
-  const { kind, createdAt, objected, adminDecides, proposer } = request
-  if (proposer && (!proposer.able || (kind === 'user_add' && !proposer.inHousehold))) return 'lapsed'
+  const { createdAt, adminDecides, proposer } = request
+  if (proposer && !proposer.able) return 'lapsed'
   if (people.some(({ answer, admin }) => answer === 'refuse' && (admin || !adminDecides))) return 'refused'
-  if (objected && canBeObjectedTo(kind) && !adminDecides) return 'objected'
 
-  const age = now.getTime() - createdAt.getTime()
   const { counting, approved, needed } = tally(createdAt, people, now, adminDecides)
-  if (approved > 0 && approved >= needed)
-    return adminDecides || !waitsWithApprovals(kind) || age >= ANSWER_TIME ? 'done' : 'open'
+  if (approved > 0 && approved >= needed) return 'done'
   if (counting > 0) return 'open'
 
   // Without a proposer nobody at all would have agreed to it.
-  if (adminDecides) return people.length === 0 && proposer ? 'done' : 'lapsed'
-  if (canBeObjectedTo(kind)) return age >= SILENCE_TIME ? 'done' : 'open'
-  // The proposer alone, when there was nobody to ask.
-  if (people.length === 0 && proposer && (kind === 'user_add' || kind === 'user_on')) return 'done'
-  return 'lapsed'
+  return adminDecides && people.length === 0 && proposer ? 'done' : 'lapsed'
 }
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index bde04f6..86fdda1 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -6,7 +6,7 @@ import { cache } from 'react'
 import 'server-only'
 import { AccessDenied, requireUser } from './check'
 import { steps } from './request-kinds'
-import { ANSWER_TIME, canBeObjectedTo, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
+import { ANSWER_TIME, outcome, tally, type Asked, type Outcome } from './request-outcome'
 import { isAlive } from './reset'
 import { fillAdmins } from './roles'
 
@@ -45,17 +45,16 @@ export const isId = (text: string) => UUID.test(text)
 export const isAble = sql<boolean>`(users.switched_off_at is null and users.password_hash is not null)`
 
 /**
- * For a query on `users` and `access_requests`: whether the answer counts. Who comes into a household, or back into it, is
- * for its own users alone.
+ * For a query on `users` and `access_requests`: whether the answer counts. Who moves into a household is for its own users
+ * alone.
  */
-const counts = sql<boolean>`(${isAble} and (access_requests.kind not in ('household_join', 'user_add', 'user_on')
+const counts = sql<boolean>`(${isAble} and (access_requests.kind <> 'household_join'
   or users.household_id = access_requests.household_id))`
 
 type PeopleEvent = {
   kind:
     | 'request_made'
     | 'request_answered'
-    | 'request_objected'
     | 'request_closed'
     | 'user_added'
     | 'user_switched_off'
@@ -190,16 +189,14 @@ async function decide(trx: Trx, request: Request, actor: string | null): Promise
       ? null
       : await trx
           .selectFrom('users')
-          .select(['household_id', isAble.as('able')])
+          .select(isAble.as('able'))
           .where('id', '=', request.proposer_user_id)
           .executeTakeFirstOrThrow()
 
   const state = {
-    kind: request.kind,
     createdAt: request.created_at,
-    objected: request.objected_at !== null,
     adminDecides: request.admin_decides,
-    proposer: proposer && { able: proposer.able, inHousehold: proposer.household_id === request.household_id },
+    proposer,
   }
   const decided = outcome(state, people, new Date())
   if (decided === 'open') return 'open'
@@ -296,22 +293,6 @@ export function answer(id: string, given: 'approve' | 'refuse', throughReset = f
   })
 }
 
-/** For the person whom a step against them is about: it ends the request at once. */
-export function object(id: string) {
-  return change(id, async (trx, request, user) => {
-    if (!canBeObjectedTo(request.kind) || request.admin_decides || request.subject_user_id !== user)
-      throw new AccessDenied('not theirs to object')
-    const objected = await trx
-      .updateTable('access_requests')
-      .set({ objected_at: sql`now()` })
-      .where('id', '=', request.id)
-      .returningAll()
-      .executeTakeFirstOrThrow()
-    await writePeopleEvent(trx, { kind: 'request_objected', actor: user, subject: user, detail: about(request, {}) })
-    await decide(trx, objected, user)
-  })
-}
-
 /** For the proposer. */
 export function withdraw(id: string) {
   return change(id, async (trx, request, user) => {
@@ -330,10 +311,9 @@ export async function waitingFor(kind: string, once: string, proposer: string) {
 }
 
 /**
- * Closes an open request of this kind for `once`, to make place for a new one. False when the user's own is in the way,
- * unless that one gives way too: what an admin does alone waits for no older request.
+ * Closes an open request of this kind for `once`, to make place for a new one. False when the user's own is in the way.
  */
-export async function makeWay(kind: string, once: string, proposer: string, trx: Trx, ownToo = false) {
+export async function makeWay(kind: string, once: string, proposer: string, trx: Trx) {
   const open = await trx
     .selectFrom('access_requests')
     .selectAll()
@@ -343,7 +323,7 @@ export async function makeWay(kind: string, once: string, proposer: string, trx:
     .forUpdate()
     .executeTakeFirst()
   if (!open) return true
-  if (open.proposer_user_id === proposer && !ownToo) return false
+  if (open.proposer_user_id === proposer) return false
   await close(trx, open, 'lapsed', proposer)
   return true
 }
@@ -386,8 +366,7 @@ export type OpenRequest = {
   household: string | null
   /** While somebody counts, the approvals; null when nobody does any more. */
   approvals: { approved: number; needed: number } | null
-  anybodyAsked: boolean
-  /** The day in UTC on which the time given ends; null when nobody counts and time will not carry it out. */
+  /** The day in UTC on which the time given ends; null when nobody counts any more. */
   until: string | null
 }
 
@@ -446,8 +425,6 @@ export async function openRequests(): Promise<OpenRequest[]> {
     const { person, username, household } = row.detail as RequestDetail
     const asked = people.filter(({ request_id }) => request_id === row.id)
     const { counting, approved, needed } = tally(row.created_at, asked, new Date(), row.admin_decides)
-    const waitsLonger = canBeObjectedTo(row.kind) && !row.admin_decides
-    const time = counting > 0 ? ANSWER_TIME : waitsLonger ? SILENCE_TIME : null
     return {
       id: row.id,
       kind: row.kind,
@@ -455,11 +432,10 @@ export async function openRequests(): Promise<OpenRequest[]> {
       proposer: row.proposer_name,
       person,
       username,
-      // Only the people asked and the subject are told which household it is; a new user's is the proposer's own.
-      household: role === 'proposer' && row.kind !== 'user_add' ? null : (household ?? null),
+      // Only the people asked and the subject are told which household it is.
+      household: role === 'proposer' ? null : (household ?? null),
       approvals: counting > 0 ? { approved, needed } : null,
-      anybodyAsked: asked.length > 0,
-      until: time === null ? null : dayOf(new Date(row.created_at.getTime() + time)),
+      until: counting > 0 ? dayOf(new Date(row.created_at.getTime() + ANSWER_TIME)) : null,
     }
   })
 }
````

- [ ] **Step 4: Run the checks**

```bash
npm run typecheck
npx eslint src && npx prettier --check src messages
npm test -- src/modules/access
git grep -nE 'SILENCE_TIME|canBeObjectedTo|waitsWithApprovals|objectToRequest|anybodyAsked|objected_at' -- src ':!src/db/types.ts'
```

Expected: all pass, and the last command prints nothing.

- [ ] **Step 5: Commit**

```bash
git status --short   # only the files listed above
git add 'messages/en/people.json' 'messages/id/people.json' 'messages/zh/people.json' 'src/app/(app)/@notices/notices.tsx' 'src/app/(app)/households/requests/page.tsx' 'src/app/(app)/households/requests/request-forms.tsx' 'src/modules/access/people-actions.ts' 'src/modules/access/request-outcome.test.ts' 'src/modules/access/request-outcome.ts' 'src/modules/access/requests.ts'
git commit -m "feat: nobody objects to a request, and silence decides nothing (#114)"
```

### Task 3: A server admin switches somebody on again

**Files:**
- Modify: `messages/en/server.json`
- Modify: `messages/id/server.json`
- Modify: `messages/zh/server.json`
- Test: `scripts/admin.test.ts`
- Modify: `src/app/(app)/server/page.tsx`
- Test: `src/app/(app)/server/server.test.tsx`
- Modify: `src/modules/access/server-actions.ts`
- Modify: `src/modules/access/server-forms.tsx`
- Test: `src/modules/access/server.test.ts`
- Modify: `src/modules/access/server.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: from Task 1: `switchOn` of `request-kinds.ts`, the step of the kind `user_on`, which gives a former admin the role `manager`.
- Produces: `switchOnAgain(user: string): Promise<void>` in `server.ts`; `mayReturn: boolean` on each user of `everyone()`; the action `switchOnAgain(_, form)` in `server-actions.ts` with the field `user`; `UserForms` with `may: { switchOff, takeRole, switchOn }`.

One condition in SQL, `mayReturn`, serves the page and the check under the locks, so they cannot differ: the user is switched off, nobody of the household can sign in, and the newest `user_off` that was done is the request of an event `admin_removed`. Everybody else is refused with `AccessDenied`.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the tests in**

```bash
put tests
```

````diff tests
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index a6d8a6b..2cb4667 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -1,13 +1,16 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
+import { removeAdmin, switchOnAgain } from '@/modules/access/server'
 import { hashSetupCode } from '@/modules/access/setup-code'
-import { addAbleUser, addHousehold, addUser, signInAs } from '@/modules/access/test-support'
+import { addAbleUser, addHousehold, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
 import { sql } from 'kysely'
 import { spawn } from 'node:child_process'
 import { randomBytes } from 'node:crypto'
 import { text } from 'node:stream/consumers'
 import { beforeEach, expect, test, vi } from 'vitest'
 
+vi.mock('next/headers', () => import('@/modules/access/test-support'))
+
 beforeEach(resetDatabase)
 
 async function admin(...args: string[]) {
@@ -145,6 +148,21 @@ test('reset refuses an unknown user and one who is switched off', async () => {
   expect(await events()).toEqual([])
 })
 
+test('reset gives a code to somebody without a password whom a server admin switched off and on again', async () => {
+  const household = await addHousehold()
+  const id = await addUser(household, { username: 'budi' })
+  await addTaxpayerOf(id, household)
+  await signInAs(await addAbleUser(await addHousehold(), { server_admin: true }))
+  await removeAdmin(id, 'off')
+  expect(await admin('reset', '--username', 'budi')).toMatchObject({ status: 1 })
+  await switchOnAgain(id)
+  const { status, stdout } = await admin('reset', '--username', 'budi')
+  expect(status).toBe(0)
+  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
+  const { setup_code_hash } = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
+  expect(setup_code_hash).toEqual(hashSetupCode(code))
+})
+
 test("reset ends every reset of the user that waits, open or approved, and nobody else's", async () => {
   const household = await addHousehold()
   const budi = await addAbleUser(household, { username: 'budi' })
diff --git a/src/app/(app)/server/server.test.tsx b/src/app/(app)/server/server.test.tsx
index 8e4b7e6..a434f63 100644
--- a/src/app/(app)/server/server.test.tsx
+++ b/src/app/(app)/server/server.test.tsx
@@ -1,7 +1,8 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { loadMessages } from '@/i18n/messages'
-import { addAbleUser, addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
+import { removeAdmin } from '@/modules/access/server'
+import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
 import { NextIntlClientProvider } from 'next-intl'
 import { readFile } from 'node:fs/promises'
 import { renderToStaticMarkup } from 'react-dom/server'
@@ -108,6 +109,21 @@ test('the buttons stand only in the rows of admins whom a server admin may remov
     expect([username, buttons(page, username)]).toEqual([username, expected])
 })
 
+test('the button to switch on again stands only in the row of somebody who may return', async () => {
+  const there = await addHousehold()
+  const gone = await addAbleUser(there, { username: 'pergi', display_name: 'Wati Contoh' })
+  await addTaxpayerOf(gone, there)
+  await addAbleUser(household, { username: 'lain', switched_off_at: new Date() })
+  await removeAdmin(gone, 'off')
+  const page = await html()
+  expect(buttons(page, 'pergi')).toEqual(['Switch on again: Wati Contoh'])
+  for (const username of ['lain', 'joko', 'ani']) expect([username, buttons(page, username)]).toEqual([username, []])
+
+  // Somebody there can sign in by now.
+  await addAbleUser(there, { username: 'mira', role: 'reader' })
+  expect(buttons(await html(), 'pergi')).toEqual([])
+})
+
 test('the page and what it reads import nothing of books, documents or assets', async () => {
   const files = ['src/app/(app)/server/page.tsx', 'src/modules/access/server.ts', 'src/modules/access/server-forms.tsx']
   for (const file of files)
diff --git a/src/modules/access/server.test.ts b/src/modules/access/server.test.ts
index baff269..a7eec1b 100644
--- a/src/modules/access/server.test.ts
+++ b/src/modules/access/server.test.ts
@@ -7,7 +7,7 @@ import { AccessDenied } from './check'
 import { byServer } from './people-data'
 import { makeSetupCode, proposeJoin, proposeSwitch, proposeUser } from './request-kinds'
 import { answer, settle } from './requests'
-import { everyone, removeAdmin, startFor } from './server'
+import { everyone, removeAdmin, startFor, switchOnAgain } from './server'
 import * as actions from './server-actions'
 import { finishSetup } from './sign-in'
 import {
@@ -73,11 +73,21 @@ const finish = (username: string, setupCode: string) => {
   return finishSetup(null, form)
 }
 
+/** Somebody whom Ani switched off and may switch on again: nobody else is in their household. */
+async function goneFromAnEmptyHousehold(more = {}) {
+  const there = await addHousehold()
+  const id = await addAbleUser(there, { username: 'pergi', display_name: 'Tidak Aktif', ...more })
+  await addTaxpayerOf(id, there)
+  await removeAdmin(id, 'off')
+  return id
+}
+
 const newHousehold = { household: ' Rumah Baru ', country: 'ID', username: ' TUTI ', displayName: ' Tuti Contoh ' }
 
 test('without the mark nothing works, whoever asks, and nothing changes', async () => {
-  await change(ani, { server_admin: false })
   const off = await addAbleUser(household, { server_admin: true, switched_off_at: new Date() })
+  const pergi = await goneFromAnEmptyHousehold()
+  await change(ani, { server_admin: false })
   const state = async () => [
     await db.selectFrom('users').selectAll().orderBy('id').execute(),
     await db.selectFrom('households').selectAll().orderBy('id').execute(),
@@ -89,6 +99,7 @@ test('without the mark nothing works, whoever asks, and nothing changes', async
     () => startFor(newHousehold),
     () => removeAdmin(budi, 'off'),
     () => removeAdmin(budi, 'take'),
+    () => switchOnAgain(pergi),
   ]
   // The former server admin, an admin of a household, a member of it.
   for (const who of [ani, siti, joko]) {
@@ -118,15 +129,20 @@ describe('the actions', () => {
     expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'on' }))).toEqual(refused('denied'))
     expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'take' }))).toEqual({ ok: true, done: true })
     expect((await user(budi))!.role).toBe('manager')
+    const pergi = await goneFromAnEmptyHousehold()
+    expect(await actions.switchOnAgain(null, formOf({ user: pergi }))).toEqual({ ok: true, done: true })
+    expect((await user(pergi))!.switched_off_at).toBeNull()
     const empty = new FormData()
-    for (const action of [actions.startHouseholdFor, actions.removeAdmin])
+    for (const action of [actions.startHouseholdFor, actions.removeAdmin, actions.switchOnAgain])
       expect(await action(null, empty)).toEqual(refused('denied'))
   })
 
   test('each is denied to an admin without the mark', async () => {
+    const pergi = await goneFromAnEmptyHousehold()
     await signInAs(siti)
     expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('denied'))
     expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'off' }))).toEqual(refused('denied'))
+    expect(await actions.switchOnAgain(null, formOf({ user: pergi }))).toEqual(refused('denied'))
   })
 })
 
@@ -135,7 +151,7 @@ test('everyone gives each household by name with its users, their role and state
   await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', child).execute()
   await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', role: 'reader' })
   await addUser(household, { username: 'pergi', display_name: 'Wati Contoh', switched_off_at: new Date() })
-  const plain = { role: 'admin', state: 'on', serverAdmin: false }
+  const plain = { role: 'admin', state: 'on', serverAdmin: false, mayReturn: false }
   expect(
     (await everyone()).map(({ users, ...one }) => ({ ...one, users: users.map(({ username }) => username) }))
   ).toEqual([
@@ -369,6 +385,93 @@ test('a household whose only admin is gone: a server admin removes them, and the
   expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: true })
 })
 
+describe('switching somebody on again', () => {
+  const mayReturn = async () =>
+    (await everyone())
+      .flatMap(({ users }) => users)
+      .filter((one) => one.mayReturn)
+      .map(({ id }) => id)
+  const denied = async (id: string) => {
+    expect(await mayReturn()).toEqual([])
+    const before = [await user(id), await requests()]
+    await expect(switchOnAgain(id)).rejects.toThrow(AccessDenied)
+    expect([await user(id), await requests()]).toEqual(before)
+  }
+
+  test('they come back with their own sign-in as a member, and are admin at the next reading', async () => {
+    const pergi = await goneFromAnEmptyHousehold()
+    const { household_id } = (await user(pergi))!
+    expect(await mayReturn()).toEqual([pergi])
+    await switchOnAgain(pergi)
+    expect(await user(pergi)).toMatchObject({ switched_off_at: null, role: 'manager', password_hash: 'set' })
+    expect((await requests()).at(-1)).toMatchObject({
+      kind: 'user_on',
+      proposer_user_id: ani,
+      subject_user_id: pergi,
+      household_id,
+      detail: { person: 'Tidak Aktif', username: 'pergi', household: 'Rumah Contoh' },
+      admin_decides: true,
+      outcome: 'done',
+    })
+    expect(await db.selectFrom('access_request_people').selectAll().execute()).toEqual([])
+    expect(await events('user_switched_on')).toEqual([['user_switched_on', ani, pergi, { household: household_id }]])
+    await settle()
+    expect((await user(pergi))!.role).toBe('admin')
+    // They are on now, so there is nothing left to switch.
+    await denied(pergi)
+  })
+
+  test('what a successor took over stays with the successor', async () => {
+    const pergi = await goneFromAnEmptyHousehold({ successor_user_id: joko })
+    await switchOnAgain(pergi)
+    expect(await db.selectFrom('taxpayers').select('keeper_user_id').execute()).toEqual([{ keeper_user_id: joko }])
+  })
+
+  test('is denied while somebody of the household can sign in, and not for one who cannot', async () => {
+    const pergi = await goneFromAnEmptyHousehold()
+    const there = (await user(pergi))!.household_id
+    const mate = await addAbleUser(there, { role: 'reader' })
+    await denied(pergi)
+    await change(mate, { password_hash: null })
+    expect(await mayReturn()).toEqual([pergi])
+    await switchOnAgain(pergi)
+    expect((await user(pergi))!.switched_off_at).toBeNull()
+  })
+
+  test("is denied when the household's admin switched them off, also after a server admin once did", async () => {
+    const pergi = await goneFromAnEmptyHousehold()
+    await switchOnAgain(pergi)
+    const { household_id } = (await user(pergi))!
+    const mate = await addAbleUser(household_id)
+    await signInAs(mate)
+    expect(await proposeSwitch('pergi', 'off')).toEqual({ ok: true, done: true })
+    await change(mate, { password_hash: null })
+    await signInAs(ani)
+    await denied(pergi)
+  })
+
+  test('is denied for somebody whom no server admin switched off, and for no user at all', async () => {
+    const gone = await addAbleUser(await addHousehold(), { switched_off_at: new Date() })
+    for (const id of [gone, joko, ani]) await denied(id)
+    for (const none of [randomUUID(), 'x']) await expect(switchOnAgain(none)).rejects.toThrow(AccessDenied)
+  })
+
+  test('is denied when somebody of the household can sign in at that moment', async () => {
+    const pergi = await goneFromAnEmptyHousehold()
+    const there = (await user(pergi))!.household_id
+    let switching
+    await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('households').select('id').where('id', '=', there).forNoKeyUpdate().execute()
+      await trx.updateTable('users').set({ household_id: there }).where('id', '=', joko).execute()
+      switching = expect(switchOnAgain(pergi)).rejects.toThrow(AccessDenied)
+      // Without the lock it would end here, having found nobody there.
+      await Promise.race([switching, connectionsWait(1)])
+    })
+    await switching
+    expect((await user(pergi))!.switched_off_at).not.toBeNull()
+  })
+})
+
 describe('what a server admin did is told', () => {
   const today = new Date().toISOString().slice(0, 10)
   const told = async (id: string) => {
````

- [ ] **Step 2: Run them and see them fail**

```bash
npm test -- src/modules/access/server.test.ts
npm test -- 'src/app/(app)/server/server.test.tsx'
npm test -- scripts/admin.test.ts
```

Expected: 10, 1 and 1 tests fail, most with `switchOnAgain is not a function`.

- [ ] **Step 3: Put the code in**

```bash
put code
```

````diff code
diff --git a/messages/en/server.json b/messages/en/server.json
index 4819002..9aee866 100644
--- a/messages/en/server.json
+++ b/messages/en/server.json
@@ -16,8 +16,10 @@
   "codeOnce": "Code for {name}: {code}. It is shown once and lasts 7 days. Tell it to the person yourself.",
   "switchOff": "Switch this admin off",
   "takeRole": "Take the admin role away",
-  "offConfirm": "{name} can no longer sign in from now on, and their successor takes over what they keep. Their household is told.",
+  "switchOn": "Switch on again",
+  "offConfirm": "{name} can no longer sign in from now on. A successor they named takes over what they keep. Their household is told.",
   "takeConfirm": "The admin role of {name} is taken away now; {name} becomes a member who manages. Their household is told.",
+  "onConfirm": "{name} is switched on again, with the password and authenticator they had. What a successor took over stays with the successor.",
   "start": {
     "title": "A new household",
     "hint": "For somebody who is in no household yet. Its first user becomes its admin.",
diff --git a/messages/id/server.json b/messages/id/server.json
index 2c91eca..9d75041 100644
--- a/messages/id/server.json
+++ b/messages/id/server.json
@@ -16,8 +16,10 @@
   "codeOnce": "Kode untuk {name}: {code}. Hanya ditampilkan sekali dan berlaku 7 hari. Sampaikan sendiri kepada orang itu.",
   "switchOff": "Nonaktifkan admin ini",
   "takeRole": "Cabut peran admin",
-  "offConfirm": "{name} tidak dapat masuk lagi mulai sekarang, dan penerusnya mengambil alih apa yang dikelolanya. Rumah tangganya diberi tahu.",
+  "switchOn": "Aktifkan kembali",
+  "offConfirm": "{name} tidak dapat masuk lagi mulai sekarang. Penerus yang telah ditunjuknya mengambil alih apa yang dikelolanya. Rumah tangganya diberi tahu.",
   "takeConfirm": "Peran admin {name} dicabut sekarang; {name} menjadi anggota yang mengelola. Rumah tangganya diberi tahu.",
+  "onConfirm": "{name} diaktifkan kembali, dengan kata sandi dan autentikator yang dimilikinya. Yang sudah diambil alih penerus tetap pada penerus.",
   "start": {
     "title": "Rumah tangga baru",
     "hint": "Untuk orang yang belum berada di rumah tangga mana pun. Pengguna pertamanya menjadi adminnya.",
diff --git a/messages/zh/server.json b/messages/zh/server.json
index 4ef8136..4c53042 100644
--- a/messages/zh/server.json
+++ b/messages/zh/server.json
@@ -16,8 +16,10 @@
   "codeOnce": "{name} 的代码：{code}。仅显示一次，有效期 7 天。请亲自告知此人。",
   "switchOff": "停用此管理员",
   "takeRole": "撤销管理员角色",
-  "offConfirm": "{name} 从现在起无法登录，其继任者将接管其管理的内容。其家庭会收到通知。",
+  "switchOn": "重新启用",
+  "offConfirm": "{name} 从现在起无法登录。其指定的继任者将接管其管理的内容。其家庭会收到通知。",
   "takeConfirm": "现在将撤销 {name} 的管理员角色，{name} 将成为可管理的成员。其家庭会收到通知。",
+  "onConfirm": "{name} 将重新启用，沿用其原有的密码和验证器。继任者已接管的内容仍归继任者。",
   "start": {
     "title": "新家庭",
     "hint": "适用于尚未加入任何家庭的人。其第一位用户将成为管理员。",
diff --git a/src/app/(app)/server/page.tsx b/src/app/(app)/server/page.tsx
index df16e79..5e758c5 100644
--- a/src/app/(app)/server/page.tsx
+++ b/src/app/(app)/server/page.tsx
@@ -51,7 +51,11 @@ export default async function ServerPage() {
                 <TableBody>
                   {users.map((one) => {
                     const isAdminThere = one.id !== user.id && one.state !== 'off' && one.role === 'admin'
-                    const may = { switchOff: isAdminThere && !one.serverAdmin, takeRole: isAdminThere }
+                    const may = {
+                      switchOff: isAdminThere && !one.serverAdmin,
+                      takeRole: isAdminThere,
+                      switchOn: one.mayReturn,
+                    }
                     return (
                       <TableRow key={one.id}>
                         <TableCell>{one.name}</TableCell>
diff --git a/src/modules/access/server-actions.ts b/src/modules/access/server-actions.ts
index 1286fd8..9abea4c 100644
--- a/src/modules/access/server-actions.ts
+++ b/src/modules/access/server-actions.ts
@@ -24,3 +24,10 @@ export async function removeAdmin(_: unknown, form: FormData): Promise<{ ok: tru
     return { ok: true, done: true }
   })
 }
+
+export async function switchOnAgain(_: unknown, form: FormData): Promise<{ ok: true; done: true } | Refusing> {
+  return acted(async () => {
+    await server.switchOnAgain(text(form, 'user'))
+    return { ok: true, done: true }
+  })
+}
diff --git a/src/modules/access/server-forms.tsx b/src/modules/access/server-forms.tsx
index 817e8fd..f2f12f2 100644
--- a/src/modules/access/server-forms.tsx
+++ b/src/modules/access/server-forms.tsx
@@ -11,7 +11,7 @@ import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useEffect, useRef, useState } from 'react'
 import { PeopleAnswerText, usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'
-import { removeAdmin, startHouseholdFor } from './server-actions'
+import { removeAdmin, startHouseholdFor, switchOnAgain } from './server-actions'
 
 export function StartForm({ countries }: { countries: { code: string; name: string }[] }) {
   const t = useTranslations('server')
@@ -58,7 +58,7 @@ export function StartForm({ countries }: { countries: { code: string; name: stri
   )
 }
 
-type UserProps = { id: string; name: string; may: { switchOff: boolean; takeRole: boolean } }
+type UserProps = { id: string; name: string; may: { switchOff: boolean; takeRole: boolean; switchOn: boolean } }
 
 /** The buttons of one user, and what the newest of them answered: it stays while the answer changes the buttons. */
 export function UserForms({ id, name, may }: UserProps) {
@@ -79,6 +79,7 @@ export function UserForms({ id, name, may }: UserProps) {
         {may.takeRole && (
           <AskFirst {...about} what="take" button={t('takeRole')} question={t('takeConfirm', { name })} />
         )}
+        {may.switchOn && <AskFirst {...about} what="on" button={t('switchOn')} question={t('onConfirm', { name })} />}
       </div>
       <FormError text={refusal && (refusal === 'denied' ? access(refusal) : people(refusal))} />
       <div ref={place} role="status" tabIndex={-1} className="empty:hidden">
@@ -91,7 +92,7 @@ export function UserForms({ id, name, may }: UserProps) {
 type AskProps = {
   user: string
   name: string
-  what: 'off' | 'take'
+  what: 'off' | 'take' | 'on'
   button: string
   question: string
   told: (answer: PeopleAnswer) => void
@@ -143,7 +144,7 @@ type QuestionProps = Pick<AskProps, 'user' | 'what' | 'question' | 'told'> & { c
 
 function Question({ user, what, question, told, cancel }: QuestionProps) {
   const t = useTranslations('server')
-  const { submit, pending } = usePeopleForm(removeAdmin, undefined, told)
+  const { submit, pending } = usePeopleForm(what === 'on' ? switchOnAgain : removeAdmin, undefined, told)
 
   return (
     <form action={submit}>
diff --git a/src/modules/access/server.ts b/src/modules/access/server.ts
index 32e46f6..3b25605 100644
--- a/src/modules/access/server.ts
+++ b/src/modules/access/server.ts
@@ -4,13 +4,31 @@ import { DatabaseError } from 'pg'
 import 'server-only'
 import { AccessDenied, requireServerAdmin } from './check'
 import { countries } from './countries'
-import { allOrNothing, isId, openRequest, Refusal, writePeopleEvent } from './requests'
+import { allOrNothing, isId, openRequest, propose, Refusal, writePeopleEvent } from './requests'
 import { ableUsersOf, lockHousehold, type Role } from './roles'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { cleanName, cleanUsername } from './username'
 
 // What a server admin does on the page Server: about people only. Nothing here reads a book, a document or an asset.
 
+/**
+ * For a query on `users`: whether a server admin may switch the user on again. The newest switching off was a server
+ * admin's, and nobody of the household can sign in.
+ */
+const mayReturn = sql<boolean>`(users.switched_off_at is not null
+  and not exists (
+    select from users as others
+    where others.household_id = users.household_id and others.switched_off_at is null and others.password_hash is not null
+  )
+  and exists (
+    select from access_events
+    where kind = 'admin_removed' and detail ->> 'request' = (
+      select id::text from access_requests
+      where kind = 'user_off' and outcome = 'done' and subject_user_id = users.id
+      order by created_at desc limit 1
+    )
+  ))`
+
 /** Every household with its users, by name. */
 export async function everyone() {
   await requireServerAdmin()
@@ -30,6 +48,7 @@ export async function everyone() {
       sql<'on' | 'off' | 'new'>`case when switched_off_at is not null then 'off'
         when password_hash is null then 'new' else 'on' end`.as('state')
     )
+    .select(mayReturn.as('mayReturn'))
     .orderBy('display_name')
     .orderBy('username')
     .execute()
@@ -37,7 +56,7 @@ export async function everyone() {
   return households.map((household) => {
     const own = users
       .filter(({ household_id }) => household_id === household.id)
-      .map(({ id, name, username, role, state, serverAdmin }) => ({ id, name, username, role, state, serverAdmin }))
+      .map(({ household_id: _, ...user }) => user)
     const on = own.filter(({ state }) => state !== 'off')
     return { ...household, noAdmin: on.length > 0 && !on.some(({ role }) => role === 'admin'), users: own }
   })
@@ -123,3 +142,31 @@ export async function removeAdmin(user: string, what: 'off' | 'take') {
     })
   })
 }
+
+/** Switches on again whom a server admin switched off, at once and while nobody else of the household can sign in. */
+export async function switchOnAgain(user: string) {
+  const { id: actor } = await requireServerAdmin()
+  if (!isId(user)) throw new AccessDenied('no id of a user')
+
+  await allOrNothing('switching a user on again', async (trx) => {
+    // The user's row first and then the household, as in `removeAdmin`.
+    const held = await trx
+      .selectFrom('users')
+      .select('household_id')
+      .where('id', '=', user)
+      .forNoKeyUpdate()
+      .executeTakeFirst()
+    if (held) await lockHousehold(trx, held.household_id)
+    const subject = await trx
+      .selectFrom('users')
+      .innerJoin('households', 'households.id', 'household_id')
+      .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
+      .where('users.id', '=', user)
+      .where(mayReturn)
+      .executeTakeFirst()
+    if (!subject) throw new AccessDenied('nobody whom a server admin switches on again')
+    const { id, username, person, household_id: household } = subject
+    const about = { subject: id, household, detail: { person, username, household: subject.household }, once: id }
+    await propose({ kind: 'user_on', proposer: actor, ...about, asked: [], adminDecides: true }, trx)
+  })
+}
````

- [ ] **Step 4: Run the checks**

```bash
npm run typecheck
npx eslint src scripts && npx prettier --check src messages scripts
npm test -- src/modules/access/server.test.ts
npm test -- 'src/app/(app)/server/server.test.tsx'
npm test -- scripts/admin.test.ts
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git status --short   # only the files listed above
git add 'messages/en/server.json' 'messages/id/server.json' 'messages/zh/server.json' 'scripts/admin.test.ts' 'src/app/(app)/server/page.tsx' 'src/app/(app)/server/server.test.tsx' 'src/modules/access/server-actions.ts' 'src/modules/access/server-forms.tsx' 'src/modules/access/server.test.ts' 'src/modules/access/server.ts'
git commit -m "feat: a server admin switches on again whom they switched off (#114)"
```

### Task 4: The open votes end, and the column of objections goes

**Files:**
- Create: `db/migrations/20261231140000_access_votes_end.sql`
- Create: `db/migrations/20261231140100_access_objections_go.sql`
- Modify: `src/db/types.ts`
- Test: `src/modules/access/requests.test.ts`

**Interfaces:**
- Depends: 2
- Model: cheapest
- Consumes: from Task 2: nothing reads `access_requests.objected_at` any more.
- Produces: the two migrations, and `src/db/types.ts` without `objected_at`.

Two files, so that a test can run the first on a migrated database. The outcome `objected` stays allowed: old rows have it, and a reset that its person stops. `src/db/types.ts` is made by the command, not by hand; the patch holds what it writes.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the tests in**

```bash
put tests
```

````diff tests
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
index 4c0608b..1250347 100644
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -2,6 +2,7 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
+import { readFile } from 'node:fs/promises'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import { AccessDenied, currentUser } from './check'
 import { proposeDeletion, proposeJoin, steps } from './request-kinds'
@@ -292,3 +293,33 @@ test('when nobody counts any more, it tells no day', async () => {
   await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [siti, joko, wati]).execute()
   expect(await as(budi, openRequests)).toMatchObject([{ approvals: null, until: null }])
 })
+
+test('the migration ends the votes about people that are open, and leaves every other request open', async () => {
+  const kinds = ['user_add', 'user_off', 'user_on', 'role_take', 'household_join']
+  const rest = ['household_delete', 'taxpayer_hand_over', 'sign_in_reset']
+  const add = (kind: string, more = {}) =>
+    db
+      .insertInto('access_requests')
+      .values({ kind, once: randomUUID(), ...more })
+      .execute()
+  for (const kind of [...kinds, ...rest]) await add(kind)
+  // A move that an admin decides goes on, and what is closed keeps how it ended.
+  for (const kind of ['household_join', 'sign_in_reset']) await add(kind, { admin_decides: true })
+  await add('user_off', { closed_at: new Date(), outcome: 'objected' })
+
+  await sql.raw(await readFile('db/migrations/20261231140000_access_votes_end.sql', 'utf8')).execute(db)
+  const ended = kinds.map((kind) => [kind, false, 'lapsed'])
+  const open = rest.map((kind) => [kind, false, null])
+  const stored = (await requests()).map(({ kind, admin_decides, outcome }) => [kind, admin_decides, outcome])
+  expect(stored).toHaveLength(11)
+  expect(stored).toEqual(
+    expect.arrayContaining([
+      ...ended,
+      ...open,
+      ['household_join', true, null],
+      ['sign_in_reset', true, null],
+      ['user_off', false, 'objected'],
+    ])
+  )
+  for (const { closed_at, outcome } of await requests()) expect(closed_at === null).toBe(outcome === null)
+})
````

- [ ] **Step 2: Run them and see them fail**

```bash
npm test -- src/modules/access/requests.test.ts
```

Expected: 1 test fails with `ENOENT: no such file or directory, open 'db/migrations/20261231140000_access_votes_end.sql'`.

- [ ] **Step 3: Put the code in**

```bash
put code
```

````diff code
diff --git a/db/migrations/20261231140000_access_votes_end.sql b/db/migrations/20261231140000_access_votes_end.sql
new file mode 100644
index 0000000..15bd590
--- /dev/null
+++ b/db/migrations/20261231140000_access_votes_end.sql
@@ -0,0 +1,5 @@
+-- Nobody votes any more on who is in a household or who is its admin. A vote that is still open ends without effect; a move
+-- that an admin decides goes on.
+update access_requests set closed_at = now(), outcome = 'lapsed'
+where closed_at is null and not admin_decides
+  and kind in ('user_add', 'user_off', 'user_on', 'role_take', 'household_join');
diff --git a/db/migrations/20261231140100_access_objections_go.sql b/db/migrations/20261231140100_access_objections_go.sql
new file mode 100644
index 0000000..aa969a2
--- /dev/null
+++ b/db/migrations/20261231140100_access_objections_go.sql
@@ -0,0 +1,3 @@
+-- Nobody objects to a request any more. The outcome `objected` stays: old requests have it, and a reset that its person
+-- stops is closed with it.
+alter table access_requests drop column objected_at;
diff --git a/src/db/types.ts b/src/db/types.ts
index 60ece4b..51a817b 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -74,7 +74,6 @@ export interface AccessRequests {
   household_id: string | null
   id: Generated<string>
   kind: string
-  objected_at: Timestamp | null
   once: string | null
   outcome: string | null
   proposer_user_id: string | null
````

- [ ] **Step 4: Run the checks**

```bash
npm run db:types && git diff --stat -- src/db/types.ts
npm run typecheck
npx prettier --check src/db db
npm test -- src/modules/access/requests.test.ts
```

Expected: all pass; `git diff` lists `src/db/types.ts` with one line removed, and running `npm run db:types` once more changes nothing.

- [ ] **Step 5: Commit**

```bash
git status --short   # only the files listed above
git add 'db/migrations/20261231140000_access_votes_end.sql' 'db/migrations/20261231140100_access_objections_go.sql' 'src/db/types.ts' 'src/modules/access/requests.test.ts'
git commit -m "feat: the votes about people that are open end, and the column of objections goes (#114)"
```

### Task 5: The browser tests, the README and the operations guide

**Files:**
- Modify: `README.md`
- Modify: `docs/operations.md`
- Test: `tests/e2e/focus.spec.ts`
- Test: `tests/e2e/people.spec.ts`
- Test: `tests/e2e/server.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4
- Model: standard
- Consumes: from Tasks 1 to 4: the screens as they are now, with the Indonesian texts of `messages/id`.
- Produces: nothing for other tasks.

The browser tests on objecting, on the bar about being switched off and on a switching off that falls due become what is left: a member is switched off by the admin and is signed out at the next move, and a move into the household that was closed meanwhile is told so. `docs/operations.md` says what to have ready before this update and what to do when the only server admin is gone.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the change in**

```bash
put code
```

````diff code
diff --git a/README.md b/README.md
index 5c2c003..de58e91 100644
--- a/README.md
+++ b/README.md
@@ -4,7 +4,7 @@ Treasury is an accounting system for households: each household keeps separate b
 
 ## Parts
 
-- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin adds and switches off its members alone; a step against an admin, unless a server admin takes it on the page Server, and every such step where no admin can act, needs approvals. A server admin manages people for the whole server and never reads books by it.
+- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin alone lets people in and switches its members off; only a server admin removes an admin. A server admin manages people for the whole server and never reads books by it.
 - **Access**: nobody sees another person's records unless that access was given, action by action.
 - **Books**: a chart of accounts, one journal form, and the balance sheet, profit and loss and cash-flow reports, per taxpayer, with a combined view for the household.
 - **Files**: documents photographed or uploaded and kept with the records they belong to.
diff --git a/docs/operations.md b/docs/operations.md
index 3cc317c..19d5345 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -74,7 +74,10 @@ A server admin is a user like any other, with one more page, "Server". It shows
 books, documents or assets. There a server admin
 
 - starts a household for somebody who is in none yet, and tells its first user the setup code;
-- takes the admin role from a household's admin, or switches that admin off, at once.
+- takes the admin role from a household's admin, or switches that admin off, at once;
+- switches somebody they switched off on again, while nobody in that household can sign in. Somebody who had no password at
+  that time still has none; the command `reset`, under "A lost phone" in [The private network](#the-private-network), then
+  gives them a code.
 
 Every user of the household concerned sees a step against an admin above every page for 30 days, and all of it is in the
 audit log. This command gives the page to a user, and with `--off` at its end takes it away again:
@@ -83,6 +86,11 @@ audit log. This command gives the page to a user, and with `--off` at its end ta
 ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts server-admin --username <user name>
 ```
 
+**The only server admin is gone for good.** Nobody can switch them off on the page, and a server admin does not switch off
+another one. Give the mark to somebody else with this command and take it from the one who is gone with `--off`. The new
+server admin then switches them off on the page "Server", when they are an admin of their household. Two server admins in
+different households make this rare.
+
 ### After the first sign-in
 
 See that treasury tells devices apart. On one device, signed out, sign in with a wrong password until it says that there
@@ -218,6 +226,10 @@ After the update that brings the roles, each household's admin is whoever starte
 After the update that brings the page "Server", no user has it yet. Give it to whoever is to be a server admin with the
 command under [The server admins](#the-server-admins).
 
+Before the update that ends the votes about people, at least one user must be a server admin, better two in different
+households: after it nobody else can remove an admin who is gone. A vote about a person that is open at the update ends
+without effect.
+
 **Going back to the version from before the last update.** The database from before is kept under the name
 `treasury_before` until the next update or restore. **Whatever was entered since the update is then no longer seen.**
 
diff --git a/tests/e2e/focus.spec.ts b/tests/e2e/focus.spec.ts
index 4ac3311..567bd86 100644
--- a/tests/e2e/focus.spec.ts
+++ b/tests/e2e/focus.spec.ts
@@ -87,20 +87,17 @@ test('giving access keeps the focus on the button, is sent once, and taking it b
 })
 
 test('after a request is refused the focus is on the heading of its list', async ({ page, browser }) => {
-  // With only an admin who cannot sign in, adding a user is a request.
-  const user = await createUser({ role: 'manager' })
-  await createUser({ household: user.household })
-  const siti = await createUser({ household: user.household, role: 'manager' })
+  const user = await createUser()
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(page, user)
-  await setUpAndSignIn(theirs, siti)
-  await theirs.goto('/households/people')
-  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
-  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
-  await add.getByLabel('Nama pengguna').fill(`${siti.username}-b`)
-  await add.getByRole('button', { name: 'Ajukan' }).press('Space')
-  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
+  await setUpAndSignIn(theirs, await createUser())
+  await theirs.goto('/households/new')
+  const join = theirs.getByRole('form', { name: 'Minta bergabung dengan rumah tangga lain' })
+  await join.getByLabel('Nama pengguna seseorang di sana').fill(user.username)
+  await join.getByRole('checkbox').click()
+  await join.getByRole('button').press('Space')
+  await expect(join.getByText('Permintaan sudah dibuat.')).toBeVisible()
   await others.close()
 
   await page.goto('/households/requests')
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
index befb303..0dc2b62 100644
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -4,7 +4,6 @@ import { createUser, setUpAndSignIn } from './helpers'
 
 test.setTimeout(180_000)
 
-const offBar = (page: Page) => page.getByRole('link', { name: 'Ada permintaan untuk menonaktifkan akun Anda.' })
 const waitingBar = (page: Page) => page.getByRole('link', { name: 'permintaan menunggu jawaban Anda.' })
 const successorBar = (page: Page) => page.getByRole('link', { name: 'Anda belum memiliki penerus.' })
 const toMenu = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()
@@ -19,11 +18,22 @@ async function query(text: string, values: string[]) {
   }
 }
 
-async function proposeOff(page: Page, username: string) {
+/** An admin switches a member of their household off. */
+async function switchOff(page: Page, username: string) {
   await page.goto('/households/people')
   const form = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
   await form.getByLabel('Nama pengguna').fill(username)
   await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
+  await expect(form.getByText('Sudah berlaku.')).toBeVisible()
+}
+
+/** Asks to move into the household of the user with this name. */
+async function askToJoin(page: Page, username: string) {
+  await page.goto('/households/new')
+  const form = page.getByRole('form', { name: 'Minta bergabung dengan rumah tangga lain' })
+  await form.getByLabel('Nama pengguna seseorang di sana').fill(username)
+  await form.getByRole('checkbox').click()
+  await form.getByRole('button').click()
   await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
 }
 
@@ -41,11 +51,8 @@ test('Enter in the field of the form that switches users off or on sends nothing
   await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
 })
 
-test('a user alone adds a second one, who comes in and objects to being switched off', async ({ page, browser }) => {
-  const user = await createUser({ role: 'manager' })
-  // An admin who cannot sign in. Without one the user would become admin, and nothing would be proposed.
-  await createUser({ household: user.household })
-  await setUpAndSignIn(page, user)
+test('an admin adds a second user, who comes in with the code', async ({ page, browser }) => {
+  await setUpAndSignIn(page, await createUser())
   await toMenu(page, 'Rumah tangga')
   await page.getByRole('link', { name: 'Orang dan perubahan' }).click()
 
@@ -54,11 +61,11 @@ test('a user alone adds a second one, who comes in and objects to being switched
   await add.getByLabel('Nama', { exact: true }).fill('Siti Contoh')
   // A refusal keeps what was filled in.
   await add.getByLabel('Nama pengguna').fill('s!')
-  await add.getByRole('button', { name: 'Ajukan' }).click()
+  await add.getByRole('button', { name: 'Tambahkan' }).click()
   await expect(add.getByText('Nama pengguna harus 3 sampai 32 karakter')).toBeVisible()
   await expect(add.getByLabel('Nama', { exact: true })).toHaveValue('Siti Contoh')
   await add.getByLabel('Nama pengguna').fill(second)
-  await add.getByRole('button', { name: 'Ajukan' }).click()
+  await add.getByRole('button', { name: 'Tambahkan' }).click()
   await expect(add.getByText('Sudah berlaku.')).toBeVisible()
   await add.getByRole('link', { name: 'Permintaan' }).click()
 
@@ -67,21 +74,12 @@ test('a user alone adds a second one, who comes in and objects to being switched
   const other = await browser.newContext()
   const theirs = await other.newPage()
   await setUpAndSignIn(theirs, { username: second, setupCode: told.match(/\w{4}-\w{4}-\w{4}/)![0], household: '' })
-  await expect(offBar(theirs)).toHaveCount(0)
-
-  await proposeOff(page, second)
-  await theirs.reload()
-  await offBar(theirs).click()
-  await expect(theirs.getByText('Keberatan Anda langsung menghentikan permintaan ini.')).toBeVisible()
-  await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
-  await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
-  await expect(offBar(theirs)).toHaveCount(0)
-  await page.goto('/households/requests')
-  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
+  await theirs.goto('/households/people')
+  await expect(theirs.getByRole('region', { name: 'Peran' })).toContainText('Anggota, hanya melihat')
   await other.close()
 })
 
-test('an admin adds a user and switches them off alone, and a member finds no form to add one', async ({
+test('an admin adds a user and switches them off alone, and a member finds no form for it', async ({
   page,
   browser,
 }) => {
@@ -109,8 +107,9 @@ test('an admin adds a user and switches them off alone, and a member finds no fo
     await expect(change.getByText('Sudah berlaku.')).toBeVisible()
     if (username === second) {
       await theirs.goto('/households/people')
-      await expect(theirs.getByText('dilakukan oleh admin rumah tangga')).toBeVisible()
-      await expect(theirs.getByRole('form', { name: 'Tambah pengguna' })).toHaveCount(0)
+      await expect(theirs.getByRole('region', { name: 'Peran' })).toBeVisible()
+      for (const name of ['Tambah pengguna', 'Nonaktifkan atau aktifkan pengguna'])
+        await expect(theirs.getByRole('form', { name })).toHaveCount(0)
     }
   }
   await theirs.goto('/households/people')
@@ -138,19 +137,13 @@ test('a member becomes admin when the only one is switched off, and is told so',
   await expect(page).toHaveURL('/households/people')
   const add = page.getByRole('form', { name: 'Tambah pengguna' })
   await expect(add.getByRole('button', { name: 'Tambahkan' })).toBeVisible()
-  await expect(add.getByRole('button', { name: 'Ajukan' })).toHaveCount(0)
 })
 
 test('the bars come and go as the user moves by links, without the app being loaded again', async ({
   page,
   browser,
 }) => {
-  // With only an admin who cannot sign in every step is a request.
-  const role = 'manager'
-  const user = await createUser({ role })
-  const { household, username } = user
-  await createUser({ household })
-  const [siti, joko] = [await createUser({ household, role }), await createUser({ household, role })]
+  const [user, siti] = [await createUser(), await createUser()]
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(page, user)
@@ -162,23 +155,12 @@ test('the bars come and go as the user moves by links, without the app being loa
   await expect(waitingBar(page)).toHaveCount(0)
 
   // Somebody else asks while the page is open: the bar is there at the next move.
-  await theirs.goto('/households/people')
-  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
-  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
-  await add.getByLabel('Nama pengguna').fill(`${joko.username}-b`)
-  await add.getByRole('button', { name: 'Ajukan' }).click()
-  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
-  await proposeOff(theirs, username)
+  await askToJoin(theirs, user.username)
   await toMenu(page, 'Pembukuan')
   await expect(page).toHaveURL('/books')
-  await expect(offBar(page)).toBeVisible()
   await expect(waitingBar(page)).toContainText('1 permintaan')
   await expect(successorBar(page)).toBeVisible()
-  await expect(page.locator('main a[href^="/households/"]')).toHaveText([
-    /menonaktifkan/,
-    /menunggu jawaban/,
-    /penerus/,
-  ])
+  await expect(page.locator('main a[href^="/households/"]')).toHaveText([/menunggu jawaban/, /penerus/])
 
   await successorBar(page).click()
   const successor = page.getByRole('form', { name: 'Penerus Anda' })
@@ -186,22 +168,13 @@ test('the bars come and go as the user moves by links, without the app being loa
   await successor.getByRole('button', { name: 'Simpan' }).click()
   await expect(successorBar(page)).toHaveCount(0)
 
-  await offBar(page).click()
-  await page.getByRole('button', { name: 'Saya keberatan' }).click()
-  await expect(offBar(page)).toHaveCount(0)
-  await expect(waitingBar(page)).toBeVisible()
+  await waitingBar(page).click()
   await page.getByRole('button', { name: 'Tolak' }).click()
   await expect(waitingBar(page)).toHaveCount(0)
 
-  // After an objection the same step cannot be proposed for 60 days.
-  await query(
-    `update access_requests set closed_at = closed_at - interval '61 days' where detail ->> 'username' = $1`,
-    [username]
-  )
-  await proposeOff(theirs, username)
+  await askToJoin(theirs, user.username)
   await toMenu(page, 'Beranda')
-  await expect(offBar(page)).toBeVisible()
-  await expect(waitingBar(page)).toHaveCount(0)
+  await expect(waitingBar(page)).toBeVisible()
   await expect(successorBar(page)).toHaveCount(0)
   await expect(page).toHaveURL('/')
   expect(await loaded()).toBe(true)
@@ -331,21 +304,17 @@ test('an admin makes a member one who manages, who enters a journal entry, and o
   await expect(role.locator('option:checked')).toHaveText('Anggota, mengelola')
 })
 
-test('whoever is due to be switched off opens the sign-in page, with nothing of the app before it', async ({
+test('whoever was switched off opens the sign-in page, with nothing of the app before it', async ({
   page,
   browser,
 }) => {
   const user = await createUser()
-  const siti = await createUser({ household: user.household })
+  const siti = await createUser({ household: user.household, role: 'manager' })
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(page, user)
   await setUpAndSignIn(theirs, siti)
-  await proposeOff(page, siti.username)
-  await query(
-    `update access_requests set created_at = created_at - interval '61 days' where detail ->> 'username' = $1`,
-    [siti.username]
-  )
+  await switchOff(page, siti.username)
   // Without scripts the browser shows what the server sent, and nothing that came later.
   const answer = await others.request.get('/households', { maxRedirects: 0 })
   expect(await answer.text()).not.toContain(siti.username)
@@ -359,29 +328,28 @@ test('an answer to a request that was just closed is told so above the lists, un
   page,
   browser,
 }) => {
-  // With only an admin who cannot sign in every step is a request.
-  const role = 'manager'
-  const user = await createUser({ role })
-  const { household } = user
-  await createUser({ household })
-  const second = await createUser({ household, role })
+  const first = await createUser()
+  const { household } = first
+  const member = await createUser({ household, role: 'manager' })
+  const mover = await createUser()
   const newPage = async () => (await browser.newContext()).newPage()
   const [siti, joko, locked] = [await newPage(), await newPage(), await newPage()]
-  await setUpAndSignIn(page, user)
-  await setUpAndSignIn(siti, second)
-  await setUpAndSignIn(joko, await createUser({ household, role }))
-
-  // Three requests: a new user, switching Siti off, and a reset of the sign-in of the one who made the other two.
-  await proposeOff(page, second.username)
-  const add = page.getByRole('form', { name: 'Tambah pengguna' })
-  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
-  await add.getByLabel('Nama pengguna').fill(`${user.username}-b`)
-  await add.getByRole('button', { name: 'Ajukan' }).click()
-  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
+  await setUpAndSignIn(page, mover)
+  await setUpAndSignIn(siti, first)
+  await setUpAndSignIn(joko, await createUser({ household }))
+  const memberPage = await newPage()
+  await setUpAndSignIn(memberPage, member)
+
+  // Three requests: a move into the household, a reset of the sign-in of a member, and the end of an empty household.
+  await askToJoin(page, first.username)
   await locked.goto('/sign-in/reset')
-  await locked.getByLabel('Nama pengguna').fill(user.username)
+  await locked.getByLabel('Nama pengguna').fill(member.username)
   await locked.getByRole('button', { name: 'Minta', exact: true }).click()
   await expect(locked.getByText('sebutkan kode ini:')).toBeVisible()
+  await query(`insert into households (name, country, parent_id) values ('Rumah Kosong', 'ID', $1)`, [household])
+  await joko.goto('/households/people')
+  await joko.getByRole('button', { name: 'Ajukan penghapusan' }).click()
+  await expect(joko.getByText('Permintaan sudah dibuat.')).toBeVisible()
   for (const person of [page, siti, joko]) await person.goto('/households/requests')
 
   const closed = 'Permintaan ini sudah selesai.'
@@ -395,11 +363,11 @@ test('an answer to a request that was just closed is told so above the lists, un
   }
   for (const person of [page, siti, joko]) await expect(told(person)).toBeEmpty()
 
-  await press(siti, 'Menunggu', 'Ari Contoh', 'Tolak')
+  await press(siti, 'Menunggu', 'ingin pindah', 'Tolak')
   await expect(told(siti)).toBeEmpty()
-  await press(joko, 'Menunggu', 'Ari Contoh', 'Setujui')
+  await press(joko, 'Menunggu', 'ingin pindah', 'Setujui')
   await expect(told(joko)).toHaveText(closed)
-  await press(page, 'Permintaan Anda', 'Ari Contoh', 'Batalkan')
+  await press(page, 'Permintaan Anda', 'ingin pindah', 'Batalkan')
   await expect(told(page)).toHaveText(closed)
 
   // The same text a second time is a change of the page again, or a screen reader would not read it out.
@@ -417,9 +385,9 @@ test('an answer to a request that was just closed is told so above the lists, un
   await press(joko, 'Menunggu', 'tidak bisa masuk', 'Setujui')
   await expect.poll(() => joko.evaluate(() => (window as unknown as { texts: string[] }).texts)).toEqual(['', closed])
 
-  await press(joko, 'Menunggu', second.username, 'Tolak')
+  await press(joko, 'Permintaan Anda', 'ingin menghapus', 'Batalkan')
   await expect(told(joko)).toBeEmpty()
-  await press(siti, 'Tentang Anda', second.username, 'Saya keberatan')
+  await press(siti, 'Menunggu', 'ingin menghapus', 'Setujui')
   await expect(told(siti)).toHaveText(closed)
 
   // The text belongs to the visit: it is gone after a move by links and a step back.
@@ -429,5 +397,5 @@ test('an answer to a request that was just closed is told so above the lists, un
   await expect(siti).toHaveURL('/households/requests')
   await expect(siti.getByRole('region', { name: 'Tentang Anda' })).toBeVisible()
   await expect(told(siti)).toBeEmpty()
-  for (const person of [siti, joko, locked]) await person.context().close()
+  for (const person of [siti, joko, locked, memberPage]) await person.context().close()
 })
diff --git a/tests/e2e/server.spec.ts b/tests/e2e/server.spec.ts
index 5a51031..6b48d7f 100644
--- a/tests/e2e/server.spec.ts
+++ b/tests/e2e/server.spec.ts
@@ -1,5 +1,5 @@
 import { expect, test } from '@playwright/test'
-import { createUser, setUpAndSignIn } from './helpers'
+import { createUser, setUpAndSignIn, signIn } from './helpers'
 
 test.setTimeout(180_000)
 
@@ -72,6 +72,40 @@ for (const { button, asks, told, rowStays } of [
     await others.close()
   })
 
+test('a server admin switches an admin off and on again, who signs in as before', async ({ page, browser }) => {
+  const admin = await createUser()
+  const others = await browser.newContext()
+  const theirs = await others.newPage()
+  const known = await setUpAndSignIn(theirs, admin)
+  // With a taxpayer the step leaves the user there, switched off.
+  await theirs.goto('/households')
+  const add = theirs.getByRole('form', { name: 'Tambah wajib pajak' })
+  await add.getByLabel('Nama').fill('Toko Contoh')
+  await add.getByRole('button').click()
+  await expect(theirs.getByRole('form', { name: 'Toko Contoh' })).toBeVisible()
+
+  await setUpAndSignIn(page, await createUser({ serverAdmin: true }))
+  await page.goto('/server')
+  const row = page.getByRole('row').filter({ hasText: admin.username })
+  const question = page.getByRole('dialog')
+  for (const [button, asks, state] of [
+    ['Nonaktifkan admin ini', 'tidak dapat masuk lagi mulai sekarang', 'Nonaktif'],
+    ['Aktifkan kembali', 'diaktifkan kembali', 'Aktif'],
+  ]) {
+    await row.getByRole('button', { name: button }).click()
+    await expect(question).toContainText(asks)
+    await question.getByRole('button', { name: 'Lanjutkan' }).click()
+    await expect(row.getByRole('status')).toBeFocused()
+    await expect(row.getByRole('cell', { name: state, exact: true })).toBeVisible()
+  }
+
+  await theirs.goto('/')
+  await expect(theirs).toHaveURL('/sign-in')
+  await signIn(theirs, { username: admin.username, ...known })
+  await expect(theirs).toHaveURL('/')
+  await others.close()
+})
+
 test('a member who opens the page is refused, and somebody not signed in is sent to sign in', async ({
   page,
   browser,
````

- [ ] **Step 2: Run the checks**

```bash
npx eslint tests && npx tsc --noEmit && npx prettier --check tests README.md
npm run test:e2e -- tests/e2e/people.spec.ts tests/e2e/focus.spec.ts tests/e2e/server.spec.ts
```

Expected: all pass, 19 browser tests among them. The browser run builds the app and takes about 3 minutes; run no other build beside it.

- [ ] **Step 3: Commit**

```bash
git status --short   # only the files listed above
git add 'README.md' 'docs/operations.md' 'tests/e2e/focus.spec.ts' 'tests/e2e/people.spec.ts' 'tests/e2e/server.spec.ts'
git commit -m "docs: who removes an admin, and the browser tests of what is left (#114)"
```

## Sweep

### Task 6: What review #1 found

**Files:**
- Modify: `docs/operations.md`
- Modify: `src/modules/access/request-kinds.ts`
- Modify: `src/modules/access/request-outcome.ts`
- Modify: `src/modules/access/requests.ts`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/server.test.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4, 5
- Model: cheapest
- Consumes: from Tasks 1 to 5: the files as they are now.
- Produces: nothing for other tasks. `NewRequest` is no longer exported; nothing outside `requests.ts` uses it.

The ten items of amendment 2 of the spec. A user name that is taken at the same moment is refused with `users.usernameTaken`, as `startFor` does it. Three rules that already hold get the test that was missing: names are trimmed, a server admin takes the role only under the lock on the household, and somebody without a password who is on again is not offered once more. The rest is wording, one `export` and one assertion that could not fail.

The change stands below as patches that were run before this plan was written. Do not retype them. Define this once, with the path of your own brief, in the checkout of this task; each step that says `put` uses it:

```bash
put() { awk -v start='````diff '"$1" '$0==start{on=1;next} $0=="````"{on=0} on' "$BRIEF" | git apply --whitespace=nowarn -; }
```

A patch that does not apply means that the branch has moved: read the file, make the same change by hand, and say so in your report.

- [ ] **Step 1: Put the tests in**

```bash
put tests
```

````diff tests
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 598c2ac..cfe8ef1 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -131,6 +131,21 @@ test('a user is not added with a bad or a taken name, and nothing is stored', as
   expect(await requests()).toEqual([])
 })
 
+test('a user name that another household takes at that moment is refused, and nothing is stored', async () => {
+  const elsewhere = await addHousehold()
+  let adding
+  await db.transaction().execute(async (trx) => {
+    const siti = { username: 'siti', display_name: 'Siti Lain', household_id: elsewhere, role: 'admin' }
+    await trx.insertInto('users').values(siti).execute()
+    adding = expect(proposeUser('Siti Contoh', 'siti')).rejects.toMatchObject(key('users.usernameTaken'))
+    await connectionsWait(1)
+  })
+  await adding
+  expect((await named('siti')).household_id).toBe(elsewhere)
+  expect(await requests()).toEqual([])
+  expect(await events()).toEqual([])
+})
+
 test('the code of an admin finishes the setup, a second one replaces it, and nobody else makes one', async () => {
   await proposeUser('Siti Contoh', 'siti')
   const { id } = await named('siti')
@@ -205,9 +220,9 @@ test('a user whose sign-in the command on the server cleared stays without someb
 test('an admin adds a member at once, whoever else is there, with the request made and closed', async () => {
   await addAbleUser(household)
   await addAbleUser(household, { role: 'manager' })
-  expect(await proposeUser('Siti Contoh', 'siti')).toEqual(atOnce)
+  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
   const siti = await named('siti')
-  expect(siti).toMatchObject({ household_id: household, added_by: budi, role: 'reader' })
+  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
   const [request] = await requests()
   expect(request).toMatchObject({ kind: 'user_add', proposer_user_id: budi, admin_decides: true, outcome: 'done' })
   expect(await asked()).toEqual([])
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
index 1250347..27aac40 100644
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -321,5 +321,4 @@ test('the migration ends the votes about people that are open, and leaves every
       ['user_off', false, 'objected'],
     ])
   )
-  for (const { closed_at, outcome } of await requests()) expect(closed_at === null).toBe(outcome === null)
 })
diff --git a/src/modules/access/server.test.ts b/src/modules/access/server.test.ts
index a7eec1b..9c77f88 100644
--- a/src/modules/access/server.test.ts
+++ b/src/modules/access/server.test.ts
@@ -6,7 +6,7 @@ import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
 import { AccessDenied } from './check'
 import { byServer } from './people-data'
 import { makeSetupCode, proposeJoin, proposeSwitch, proposeUser } from './request-kinds'
-import { answer, settle } from './requests'
+import { answer, Refusal, settle } from './requests'
 import { everyone, removeAdmin, startFor, switchOnAgain } from './server'
 import * as actions from './server-actions'
 import { finishSetup } from './sign-in'
@@ -354,6 +354,21 @@ test('the role of an admin is not taken when nobody else there can sign in', asy
   expect(await events('admin_removed')).toEqual([])
 })
 
+test('nor when the only one who could follow stops being able to sign in at that moment', async () => {
+  await change(siti, { password_hash: null })
+  let taking
+  await db.transaction().execute(async (trx) => {
+    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', joko).execute()
+    taking = expect(removeAdmin(budi, 'take')).rejects.toThrow(Refusal)
+    // Without the lock it would end here, with Joko still counted.
+    await Promise.race([taking, connectionsWait(1)])
+  })
+  await taking
+  expect((await user(budi))!.role).toBe('admin')
+  expect(await requests()).toEqual([])
+})
+
 test('the mark alone gives no step of a household: nobody is added, switched, given a code or let in by it', async () => {
   const baru = await addUser(household, { username: 'baru', role: 'reader', added_by: budi })
   await expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('users.notFound'))
@@ -421,6 +436,13 @@ describe('switching somebody on again', () => {
     await denied(pergi)
   })
 
+  test('somebody without a password who is on again is not offered once more', async () => {
+    const pergi = await goneFromAnEmptyHousehold({ password_hash: null })
+    await switchOnAgain(pergi)
+    expect(await user(pergi)).toMatchObject({ switched_off_at: null, password_hash: null })
+    await denied(pergi)
+  })
+
   test('what a successor took over stays with the successor', async () => {
     const pergi = await goneFromAnEmptyHousehold({ successor_user_id: joko })
     await switchOnAgain(pergi)
````

- [ ] **Step 2: See what fails**

```bash
npm test -- src/modules/access/request-kinds.test.ts src/modules/access/requests.test.ts src/modules/access/server.test.ts
```

Expected: one test fails, "a user name that another household takes at that moment is refused, and nothing is stored", with `requests.failed` in place of `users.usernameTaken`. The other new tests pass, because their rules hold already; Step 4 shows that each can fail.

- [ ] **Step 3: Put the code in**

```bash
put code
```

````diff code
diff --git a/docs/operations.md b/docs/operations.md
index 19d5345..8837eb1 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -75,9 +75,9 @@ books, documents or assets. There a server admin
 
 - starts a household for somebody who is in none yet, and tells its first user the setup code;
 - takes the admin role from a household's admin, or switches that admin off, at once;
-- switches somebody they switched off on again, while nobody in that household can sign in. Somebody who had no password at
-  that time still has none; the command `reset`, under "A lost phone" in [The private network](#the-private-network), then
-  gives them a code.
+- switches on again somebody whom a server admin switched off, while nobody in that household can sign in. Somebody who had
+  no password at that time still has none; the command `reset`, under "A lost phone" in
+  [The private network](#the-private-network), then gives them a code.
 
 Every user of the household concerned sees a step against an admin above every page for 30 days, and all of it is in the
 audit log. This command gives the page to a user, and with `--off` at its end takes it away again:
@@ -86,9 +86,9 @@ audit log. This command gives the page to a user, and with `--off` at its end ta
 ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts server-admin --username <user name>
 ```
 
-**The only server admin is gone for good.** Nobody can switch them off on the page, and a server admin does not switch off
-another one. Give the mark to somebody else with this command and take it from the one who is gone with `--off`. The new
-server admin then switches them off on the page "Server", when they are an admin of their household. Two server admins in
+**The only server admin is gone for good.** Give the mark to somebody else with this command and take it from the one who
+is gone with `--off`. If they are a member of their household, its admin switches them off. If they are its admin, the new
+server admin does it on the page "Server", where nobody who still has the mark can be switched off. Two server admins in
 different households make this rare.
 
 ### After the first sign-in
@@ -227,8 +227,8 @@ After the update that brings the page "Server", no user has it yet. Give it to w
 command under [The server admins](#the-server-admins).
 
 Before the update that ends the votes about people, at least one user must be a server admin, better two in different
-households: after it nobody else can remove an admin who is gone. A vote about a person that is open at the update ends
-without effect.
+households: after it nobody else can remove an admin who is gone. A vote on who is in a household or who is its admin that
+is open at the update ends without effect.
 
 **Going back to the version from before the last update.** The database from before is kept under the name
 `treasury_before` until the next update or restore. **Whatever was entered since the update is then no longer seen.**
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index a2803f5..33d74b4 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -120,7 +120,7 @@ async function addUser({ proposer_user_id, household_id, detail }: Request, trx:
     .executeTakeFirstOrThrow()
     .catch((error) => {
       const taken = error instanceof DatabaseError && error.constraint === 'users_username_key'
-      throw taken ? new CannotCarryOut('the user name was taken meanwhile') : error
+      throw taken ? new Refusal('users.usernameTaken') : error
     })
   await writePeopleEvent(trx, { kind: 'user_added', actor, subject: id, detail: { household: household_id } })
 }
diff --git a/src/modules/access/request-outcome.ts b/src/modules/access/request-outcome.ts
index c22de3b..c05d542 100644
--- a/src/modules/access/request-outcome.ts
+++ b/src/modules/access/request-outcome.ts
@@ -2,8 +2,8 @@
 export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'
 
 /**
- * One of the people asked, as they are now. `able`: switched on, with a password, and for a step that lets somebody into a
- * household still of that household. `admin`: an admin of the household it is about.
+ * One of the people asked, as they are now. `able`: switched on, with a password, and for a move into a household still of
+ * that household. `admin`: an admin of the household it is about.
  */
 export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }
 
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index 86fdda1..0c945dc 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -209,7 +209,7 @@ async function decide(trx: Trx, request: Request, actor: string | null): Promise
 const lock = (trx: Trx, id: string) =>
   trx.selectFrom('access_requests').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
 
-export type NewRequest = {
+type NewRequest = {
   kind: string
   proposer: string | null
   subject?: string
````

Run the command of Step 2 again. Expected: 86 tests pass.

- [ ] **Step 4: Break each rule that had no test**

One at a time, run the command of Step 2 for each, and take the change back before the next:

| Break | Turns red |
|---|---|
| in `proposeUser`, store `displayName` in place of `person` in `detail` | "an admin adds a member at once, whoever else is there, with the request made and closed" |
| take `lockHousehold` out of `removeAdmin` and out of `takeRole`, both | "nor when the only one who could follow stops being able to sign in at that moment" |
| in `mayReturn`, `true` in place of `users.switched_off_at is not null` | "somebody without a password who is on again is not offered once more" |

With the lock gone from only one of the two the test stays green, and that is right. At the end `git diff` shows the change of Steps 1 and 3 and nothing else.

- [ ] **Step 5: Run the checks**

```bash
npm run typecheck && npx eslint src && npx prettier --check src docs/operations.md
npm test -- src/modules/access
```

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git status --short   # only the files listed above
git add docs/operations.md src/modules/access/request-kinds.ts src/modules/access/request-outcome.ts src/modules/access/requests.ts src/modules/access/request-kinds.test.ts src/modules/access/requests.test.ts src/modules/access/server.test.ts
git commit -m "fix: a user name taken at the same moment is refused by name, and what review #1 found (#114)"
```
