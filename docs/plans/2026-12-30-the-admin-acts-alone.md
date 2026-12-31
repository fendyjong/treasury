# Roles 2, the admin adds, switches off and resets members alone: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a household with an admin who can act, the admin adds a member, switches one off or on and lets a newcomer in, alone and at once, and answers a member's request to get back in. Every step against an admin, and every step where no admin can act, stays with approvals and gets a wait and an objection that holds.

**Architecture:** One column `access_requests.admin_decides`, set when a request is made. The rule without a database, `request-outcome.ts`, says what an admin's answer, an approval, an objection and time do; `requests.ts` reads who is an admin now. `request-kinds.ts` and `reset.ts` decide under the lock of the household who decides, and `role_take` is one more kind.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/64#issuecomment-8218715844 (version 10, Amendments 1 to 6 included)

## Global Constraints

- Spec check: 7 mismatches the code settles, 8 decisions, at 0e0d19c
- Spec mismatch: the spec's "Tests" does not name every test that today's approvals run through; the code has four more: src/modules/access/people-actions.test.ts:66 (an admin adds a user, now at once), src/modules/access/reset-pages.test.tsx:153 (the same), src/modules/access/succession.test.ts:181 (an approval that switches off, now on day 14), and tests/e2e/people.spec.ts:81 (its users are admins, and it needs requests that wait; line 130 of it proposes a second time right after an objection, now refused for 60 days); the plan follows the code and changes these too.
- Spec mismatch: amendment 1 names tests/e2e/people.spec.ts:256 (line 263 now) among the tests that change; the code has both users there as admins (tests/e2e/helpers.ts:12), so the step is one against an admin and still waits; the plan follows the code and leaves that test as it is.
- Spec mismatch: §3 lets `outcome` give `done` for a request with `adminDecides` when nobody was asked; the code has a test that a request without a proposer never takes effect without an approval (src/modules/access/request-outcome.test.ts:90), and a `sign_in_reset` has none; the plan follows the code: nobody asked is `done` only with a proposer, else `lapsed`. No request the app makes comes to this.
- Spec mismatch: §3 writes the end of every reset into `switchOff`; the code has the same two statements in src/modules/access/credentials.ts:61, a file §1 does not name; the plan follows the code: they become one function there, `endResetsOf`, and both use it.
- Spec mismatch: §3 refuses a new proposal when a request "was closed as `objected`" in the last 60 days; the code closes a request whose proposer is no longer able as `lapsed` before it looks at an objection (src/modules/access/request-outcome.ts:35), so whoever proposes and is then switched off would take the 60 days from the person who objected, and an admin can switch a member off alone; the plan follows the code's own mark: a closed request with `objected_at` that did not end as `done` holds for 60 days. This also covers a request that was objected to under the old rules and is still open.
- Spec mismatch: amendment 5 no longer counts somebody who moved away for `user_on`, and has `user_add` ask the household's own users; it does not say whether they still count for `user_add` after a move. The code counts them for a join only while they are of the household (`counts`, src/modules/access/requests.ts:47); the plan follows the code for `user_on` and `user_add` alike.
- Spec mismatch: amendment 4 clears, when a user leaves a household, the setup codes "of the users they added"; the spec lets any able admin make a code for every new user of the household (§3, `makeSetupCode`), and `finishSetup` asks for the name and the code only (src/modules/access/sign-in.ts:84), so an admin who made the code for a user somebody else added could leave and still come in with it; the plan follows the reason of amendment 4: whoever leaves, the codes of all users of that household who have not set up are cleared. Found by the review of Task 2; its patch below does not have it, the fix after it does.
- Spec decision: an admin's step alone meets a request by approval of the same kind that is still open about the same person or user name, made while no admin could act or while that person was an admin. The code allows one open request of a kind for one person (`access_requests_once`), so the admin is told `users.alreadyOpen` and cannot switch that member off, or add that user, until the older request ends, up to 60 days. Proposed: the admin's step closes the older one as `lapsed`, as `makeWay` does for a hand-over, and takes effect. The other way: it is refused as the code has it. — decided: the admin's step closes the older one as `lapsed`, also when it is the admin's own, and takes effect (brainstormer, from the owner's ruling 1 on #64)
- Spec decision: §3 refuses `proposeSwitch` to `off` with `users.objectedLately` for 60 days after an objection, without saying whether that binds an admin's step alone. It comes up when the person objected while they were an admin, or while no admin could act, and is a plain member of a household with an admin now: ruling 1 says at once, ruling 12 says not for 60 days. Proposed: refused, as §3 is written, because the other way loosens a protection. The other way: an admin's step alone is not held up. — decided: refused, as §3 is written; the 60 days bind an admin's step alone too, and only the server admin overrules, with #65 (brainstormer, from the owner's ruling 12 on #64)
- Spec decision: "Rollout" says that open requests "end by the old rules", and "Brainstormer's choices" that they get "the new waits and the new objection". The two exclude each other for a request that is open when this lands. Proposed: the new rules for all of them, which are the stricter ones and need no date in the code. — decided: the new rules for all of them (brainstormer, from "Brainstormer's choices" of the spec)
- Spec decision: the mark `admin_decides` never changes, so a reset asked while the person was a member, who becomes an admin before it is answered, is approved by one admin alone and not by related people. The 7 days and the person's right to stop it hold. Proposed: as the spec has it. The other way: the reset lapses when the person is an admin by the time it is decided, and has to be asked again. — decided: as the spec has it, the mark never changes (brainstormer, from §3 of the spec)
- Spec decision: asking for a reset now locks the person's row and then the household's, so the database can end it when it meets an admin's step at once whose heir is that person. `ask` has no answer for that: the error goes through as any other, the app's general error page shows, nothing is stored and the person asks again. Proposed: leave it so, as it takes two steps in the same moment. The other way: a text of its own, or a second try by itself. — decided: left so, the general error page (brainstormer, a technical point)
- Spec decision: amendment 4 has `user_on` by approval ask only the able users of the person's household, and says that with nobody to ask it cannot be proposed (`denied`); §3 says that the proposer alone, with nobody to ask, is done at once. They meet when the proposer is that household's only able user, for example the one admin left who wants a former admin back: read by its words, amendment 4 then keeps that person switched off for good, because no request can be made by anybody (src/modules/access/request-kinds.test.ts:149 and :194 at 4f6ff01 have the case). Proposed: a proposer who is an able user of the household themselves, with nobody else there to ask, does it at once, as §3 has it, because the household's own users then have all agreed; for a proposer of another household, or the named successor, nobody to ask is `denied`. The other way: `denied` for everybody. — decided: as proposed (brainstormer, from §3 and the owner's answer of amendment 4; amendment 5)
- Spec decision: amendment 4 does not say whether somebody asked about a `user_on` still counts after they moved to another household. #63 has the same case for a join and no longer counts them (`counts` in src/modules/access/requests.ts:47 at 0e0d19c). Proposed: the same for `user_on`, by one more kind in that expression. The other way: they go on counting. — decided: as proposed; their refusal still ends the request (brainstormer, from amendment 5 of #63; amendment 5)
- Spec decision: adding a user in a household without an able admin still asks the related households too (§3, "exactly as today"), while a join (#63) and now `user_on` ask the household's own users only, from the owner's words "Only that household's own users". Amendment 4 does not name `user_add`. Proposed: left as the spec has it unless the owner's answer was meant for it too; the change would be one line. — decided: `user_add` without an able admin asks only that household's able users too, and a proposer alone there adds at once (brainstormer, from the owner's answers of 2026-12-30; amendment 5)
- Rules of this repository: it is public, so no real names, figures or anything private; invented examples only, as in the tests that exist. No API endpoints. No new library. Buttons that send a form are `PendingButton`, never `disabled={pending}`.
- "A step by approval takes effect 14 days after the request at the earliest; switching somebody off, or taking the admin role away, takes effect after 60 days when nobody who was asked answers, that person's objection stops it, and it cannot be proposed again for 60 days after an objection."
- "An approved reset waits 7 days before it can be used, however many approved."
- "With several admins, one admin's approval lets a newcomer in and one admin's refusal ends the request."
- Lock order: the row of the user a step is about, then `lockHousehold` of the household, and only then the role and `ableAdmins` are read. `ableAdmins` takes no lock.
- "The three languages have the same keys", and their texts are those of the spec, letter by letter.
- The patches below were cut from the branch of #63 at 0e0d19c, where they were applied and run in a private clone: the test files each task names passed, and so did the type check and the linter, and the three browser test files with all four tasks together. `main` at 71743b8 holds #63 with the same code, so they apply as they are.
- A patch that does not apply cleanly: `git apply --3way` leaves markers. Keep what `main` has and add what the patch adds; report the place. When the two mean different things, report NEEDS_CONTEXT.
- One test file at a time: `npm test -- <file>`. It reads its settings from outside the checkout and makes and drops a database of its own. Never run the full check in a task; the controller does.

---

### Task 1: The rule and the engine of requests

**Files:**

- Create: `db/migrations/20261230180000_access_admin_decides.sql`
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/households/requests/page.tsx`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/request-outcome.ts`
- Modify: `src/modules/access/requests.ts`
- Modify: `src/modules/access/roles.ts`
- Test: `src/modules/access/people-actions.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/reset-pages.test.tsx`
- Test: `src/modules/access/succession.test.ts`

**Interfaces:**

- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `access_requests.admin_decides`; in `request-outcome.ts` `canBeObjectedTo(kind: string): boolean`, `Asked.admin`, `RequestState.adminDecides` and `tally(createdAt, people, now, adminDecides)`; in `requests.ts` `NewRequest.adminDecides?: boolean` and `makeWay(kind, once, proposer, trx, ownToo = false)`; in `roles.ts` `ableAdmins(trx: Trx, household: string): Promise<string[]>`. `OpenRequest.objected` is gone.

What approvals, objections, time and an admin's answer do, without anything that sets the mark yet. From here on a step by approval of the five kinds waits 14 days and an objection ends a step at once. The migration's number is the next free one after #63 (`20261230160001`) and #49 (`20261230170000`). `tests/e2e/` fails between this task and Task 2; that is expected.

- [ ] **Step 1: Write the failing tests**

```bash
awk '/^````diff tests$/{f=1;next} /^````$/{f=0} f' <this task's brief> > tests.patch
git apply --3way tests.patch && rm tests.patch && git reset -q
```

````diff tests
diff --git a/src/modules/access/people-actions.test.ts b/src/modules/access/people-actions.test.ts
index d59aca0b9c530f9060b62f326b769acf9dd2576c..a15c59fcd37301e723ac93ee39d9a182ff9c975b 100644
--- a/src/modules/access/people-actions.test.ts
+++ b/src/modules/access/people-actions.test.ts
@@ -16,7 +16,8 @@ import {
   switchUser,
   withdrawRequest,
 } from './people-actions'
-import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, signInAs } from './test-support'
+import { settle } from './requests'
+import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, passDays, signInAs } from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -66,6 +67,8 @@ test('each action does its step and makes the pages and the bars anew', async ()
   expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: false })
   await signInAs(siti)
   expect(await answerRequest(null, formOf({ request: await newest(), answer: 'approve' }))).toEqual({ ok: true })
+  await passDays(14)
+  await settle()
   expect(await switchUser(null, formOf({ username: 'budi', to: 'off' }))).toEqual({ ok: true, done: false })
   await signInAs(budi)
   expect(await objectToRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index 1e6b34d3fdef2c2348ecba55b03270ab022f2c07..a6c92c1871ee054e1ff3409487795a30848a06fa 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -11,7 +11,7 @@ import { randomUUID } from 'node:crypto'
 import { renderToStaticMarkup } from 'react-dom/server'
 import { beforeEach, expect, test, vi } from 'vitest'
 import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, startHousehold } from './request-kinds'
-import { answer, object } from './requests'
+import { answer, object, settle } from './requests'
 import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
 import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'
@@ -163,21 +163,19 @@ test('switching somebody off, as the proposer, the person and the people asked r
 
   const theirs = await requestsAs(siti)
   expect(listed(theirs, 'About you')).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
-  expect(theirs).toContain('Your objection is shown to the people who can approve.')
+  expect(theirs).toContain('Your objection stops this request at once.')
+  expect(theirs).not.toContain('There is nobody else')
   expect(theirs).toContain('I object')
 
   const asked = listed(await requestsAs(joko), 'Waiting for your answer')
   expect(asked).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
   expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
   expect(asked).toContain('Approve')
-  expect(asked).not.toContain('objects')
 
   const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
   await signInAs(siti)
   await object(id)
-  expect(await html(RequestsPage())).not.toContain('I object<')
-  expect(await requestsAs(joko)).toContain('Siti Contoh objects.')
-  expect(await requestsAs(budi)).not.toContain('objects')
+  for (const user of [siti, joko, budi]) expect(await requestsAs(user)).not.toContain('wants to switch off')
 })
 
 test('the requests page has an empty place for a refusal above its lists and outside every form', async () => {
@@ -258,6 +256,8 @@ test('an answered request leaves the list and the count, and a new user gets a b
   expect(listed(await html(RequestsPage()), 'Waiting for your answer')).toContain('No requests.')
   expect(await html(Notices())).not.toContain('for your answer')
 
+  await passDays(14)
+  await settle()
   const own = await requestsAs(budi)
   expect(own).toContain('Ari Contoh</strong> (ari)')
   expect(own).toContain('Make a setup code')
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 8591eaf21ca2a3c76087725a68d0c0dac5ab2970..6f88e0dc9ded6b3aa01572a0cb8c5bb6080d51dc 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -75,13 +75,15 @@ const events = async () =>
       .orderBy('id')
       .execute()
   ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
-/** Every person asked approves the only open request. */
+/** Every person asked approves the only open request, and its 14 days pass. */
 async function everybodyApproves() {
   const [{ id }] = (await requests()).filter(({ closed_at }) => !closed_at)
   for (const person of await asked()) {
     await signInAs(person)
     await answer(id, 'approve')
   }
+  await passDays(14)
+  await settle()
 }
 const finish = (username: string, setupCode: string) => {
   const own = newKey()
@@ -210,7 +212,7 @@ test('switching on again asks as adding does', async () => {
   expect(await asked()).toEqual([joko])
   await everybodyApproves()
   expect((await user(siti))!.switched_off_at).toBeNull()
-  expect(await events()).toEqual([['user_switched_on', joko, siti, { household }]])
+  expect(await events()).toEqual([['user_switched_on', null, siti, { household }]])
 })
 
 test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
@@ -366,6 +368,8 @@ test('the only admin moves away only when nobody who can sign in is left behind'
   expect(await proposeJoin('tuti')).toEqual(waits)
   await signInAs(tuti)
   await answer((await requests())[1].id, 'approve')
+  await passDays(14)
+  await settle()
   expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
 })
 
@@ -412,6 +416,8 @@ test('whoever moved away from the household joined no longer lets somebody in',
   await proposeJoin('tuti')
   await signInAs(tuti)
   await answer((await requests())[1].id, 'approve')
+  await passDays(14)
+  await settle()
   expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
 })
 
diff --git a/src/modules/access/request-outcome.test.ts b/src/modules/access/request-outcome.test.ts
index 7182added8ae8185af375746c248f9a6d3b19454..0f449477357a1245b11ceb77f732334e3fea9ce7 100644
--- a/src/modules/access/request-outcome.test.ts
+++ b/src/modules/access/request-outcome.test.ts
@@ -4,23 +4,36 @@ import { outcome, tally, type Asked, type RequestState } from './request-outcome
 const start = new Date('2026-01-01T00:00:00Z')
 const onDay = (days: number) => new Date(start.getTime() + days * 24 * 60 * 60 * 1000)
 
-const yes: Asked = { answer: 'approve', able: true }
-const no: Asked = { answer: 'refuse', able: true }
-const silent: Asked = { answer: null, able: true }
+const yes: Asked = { answer: 'approve', able: true, admin: false }
+const no: Asked = { answer: 'refuse', able: true, admin: false }
+const silent: Asked = { answer: null, able: true, admin: false }
+const admin = (person: Asked): Asked => ({ ...person, admin: true })
 const gone = (person: Asked): Asked => ({ ...person, able: false })
 
 const request = (kind: string, more: Partial<RequestState> = {}): RequestState => ({
   kind,
   createdAt: start,
   objected: false,
+  adminDecides: false,
   proposer: { able: true, inHousehold: true },
   ...more,
 })
 const decided = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
   outcome(request(kind, more), people, onDay(day))
 
-const kinds = ['user_add', 'user_off', 'user_on', 'household_join', 'taxpayer_hand_over', 'household_delete']
-const others = kinds.filter((kind) => kind !== 'user_off')
+const kinds = [
+  'user_add',
+  'user_off',
+  'role_take',
+  'user_on',
+  'household_join',
+  'taxpayer_hand_over',
+  'household_delete',
+]
+const against = ['user_off', 'role_take']
+const others = kinds.filter((kind) => !against.includes(kind))
+/** What enough approvals give before day 14. */
+const early = (kind: string) => (['taxpayer_hand_over', 'household_delete'].includes(kind) ? 'done' : 'open')
 
 test.each(kinds)('%s lapses when the proposer is not able any more, also with every approval', (kind) => {
   expect(decided(kind, [yes, yes, yes], 1, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
@@ -29,17 +42,29 @@ test.each(kinds)('%s lapses when the proposer is not able any more, also with ev
 test('only adding a user asks that the proposer still belongs to the household', () => {
   const moved = { proposer: { able: true, inHousehold: false } }
   expect(decided('user_add', [yes], 1, moved)).toBe('lapsed')
-  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 1, moved)).toBe('done')
+  expect(decided('user_add', [yes], 14, moved)).toBe('lapsed')
+  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 14, moved)).toBe('done')
 })
 
 test.each(kinds)('%s takes effect with three approvals, or with all when fewer count', (kind) => {
   expect(decided(kind, [yes, yes, silent, silent, silent])).toBe('open')
-  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe('done')
+  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe(early(kind))
   expect(decided(kind, [yes, silent])).toBe('open')
-  expect(decided(kind, [yes, yes])).toBe('done')
+  expect(decided(kind, [yes, yes])).toBe(early(kind))
   expect(decided(kind, [silent])).toBe('open')
 })
 
+test.each(kinds.filter((kind) => early(kind) === 'open'))(
+  '%s takes effect on day 14 at the earliest, however many approve, and a refusal ends it until then',
+  (kind) => {
+    for (const day of [0, 13, 13.99]) {
+      expect(decided(kind, [yes, yes, yes], day)).toBe('open')
+      expect(decided(kind, [yes, yes, yes, no], day)).toBe('refused')
+    }
+    expect(decided(kind, [yes, yes, yes], 14)).toBe('done')
+  }
+)
+
 test.each(kinds)('a refusal ends %s, also after two approvals and by somebody who is switched off since', (kind) => {
   expect(decided(kind, [yes, yes, no])).toBe('refused')
   expect(decided(kind, [yes, gone(no)])).toBe('refused')
@@ -53,10 +78,10 @@ test.each(kinds)('of two people asked for %s, one approval is enough from day 14
 
 test.each(kinds)('for %s an approval by somebody who is switched off since does not count', (kind) => {
   expect(decided(kind, [gone(yes), silent])).toBe('open')
-  expect(decided(kind, [gone(yes), yes])).toBe('done')
-  expect(decided(kind, [yes, gone(silent)])).toBe('done')
-  // Alone it carries nothing: a switch-off goes on waiting for its 60th day.
-  expect(decided(kind, [gone(yes)])).toBe(kind === 'user_off' ? 'open' : 'lapsed')
+  expect(decided(kind, [gone(yes), yes], 14)).toBe('done')
+  expect(decided(kind, [yes, gone(silent)], 14)).toBe('done')
+  // Alone it carries nothing: a step against a person goes on waiting for its 60th day.
+  expect(decided(kind, [gone(yes)], 14)).toBe(against.includes(kind) ? 'open' : 'lapsed')
 })
 
 test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was asked is left', (kind) => {
@@ -65,22 +90,22 @@ test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was
   expect(decided(kind, [gone(silent)])).toBe('lapsed')
 })
 
-test('switching a user off takes effect after 60 days when nobody is there or nobody answers', () => {
+test.each(against)('%s takes effect after 60 days when nobody is there or nobody answers', (kind) => {
   for (const people of [[], [silent, silent]]) {
-    expect(decided('user_off', people, 14)).toBe('open')
-    expect(decided('user_off', people, 59.99)).toBe('open')
-    expect(decided('user_off', people, 60)).toBe('done')
+    expect(decided(kind, people, 14)).toBe('open')
+    expect(decided(kind, people, 59.99)).toBe('open')
+    expect(decided(kind, people, 60)).toBe('done')
   }
-  expect(decided('user_off', [silent, yes], 20)).toBe('done')
+  expect(decided(kind, [silent, yes], 20)).toBe('done')
+})
+
+test.each(against)('an objection ends %s at once, whoever approved', (kind) => {
+  for (const people of [[], [silent], [yes], [yes, yes, yes]])
+    for (const day of [0, 5, 14, 60]) expect(decided(kind, people, day, { objected: true })).toBe('objected')
 })
 
-test('an objection decides once nobody else counts, also when it was made earlier', () => {
-  const objected = { objected: true }
-  expect(decided('user_off', [silent], 5, objected)).toBe('open')
-  expect(decided('user_off', [silent], 14, objected)).toBe('objected')
-  expect(decided('user_off', [silent], 60, objected)).toBe('objected')
-  expect(decided('user_off', [], 0, objected)).toBe('objected')
-  expect(decided('user_off', [yes], 5, objected)).toBe('done')
+test.each(others)('an objection means nothing for %s', (kind) => {
+  expect(decided(kind, [yes], 14, { objected: true })).toBe('done')
 })
 
 test('with nobody to ask, the proposer alone adds a user or switches one on, and nothing else', () => {
@@ -91,7 +116,8 @@ test('a request without a proposer never takes effect without an approval', () =
   const nobody = { proposer: null }
   for (const kind of ['user_add', 'user_on', 'sign_in_reset']) {
     expect(decided(kind, [], 0, nobody)).toBe('lapsed')
-    expect(decided(kind, [yes], 0, nobody)).toBe('done')
+    expect(decided(kind, [], 0, { ...nobody, adminDecides: true })).toBe('lapsed')
+    expect(decided(kind, [yes], 14, nobody)).toBe('done')
   }
 })
 
@@ -104,12 +130,52 @@ test('a reset, which has no proposer, never ends as done without an approval tha
   }
 })
 
+const byAdmin = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
+  decided(kind, people, day, { adminDecides: true, ...more })
+
+test.each(['user_add', 'user_off', 'user_on'])(
+  'when the admin decides, %s with nobody asked is done at once',
+  (kind) => {
+    expect(byAdmin(kind, [], 0)).toBe('done')
+    expect(byAdmin(kind, [], 0, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
+  }
+)
+
+test.each([
+  ['household_join', { able: true, inHousehold: false }],
+  ['sign_in_reset', null],
+])('when the admin decides %s, the answer of one admin counts and no other', (kind, proposer) => {
+  const by = (people: Asked[], day = 1) => byAdmin(kind, people, day, { proposer })
+  expect(by([admin(yes), admin(silent), silent])).toBe('done')
+  expect(by([admin(no), admin(silent)])).toBe('refused')
+  expect(by([admin(gone(no)), admin(silent)])).toBe('refused')
+
+  // Somebody who was an admin when asked and is none now neither lets it through nor stops it.
+  for (const answer of [yes, no]) {
+    expect(by([answer, admin(silent)])).toBe('open')
+    expect(by([answer, answer, answer])).toBe('lapsed')
+  }
+  // Neither does an admin who is switched off, and with none left it waits for nobody.
+  expect(by([admin(gone(yes)), admin(silent)])).toBe('open')
+  expect(by([admin(gone(silent)), silent])).toBe('lapsed')
+
+  expect(by([admin(silent)], 13.99)).toBe('open')
+  expect(by([admin(silent)], 14)).toBe('lapsed')
+})
+
+test('when the admin decides, one approval is needed and only admins are counted', () => {
+  const people = [admin(silent), admin(silent), silent, yes]
+  expect(tally(start, people, onDay(1), true)).toEqual({ counting: 2, approved: 0, needed: 1 })
+  expect(tally(start, [admin(yes), ...people], onDay(14), true)).toEqual({ counting: 1, approved: 1, needed: 1 })
+  expect(tally(start, people, onDay(14), true)).toEqual({ counting: 0, approved: 0, needed: 1 })
+})
+
 test('counts who counts now, who approved and how many are needed', () => {
-  expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1))).toEqual({
+  expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1), false)).toEqual({
     counting: 4,
     approved: 1,
     needed: 3,
   })
-  expect(tally(start, [yes, silent], onDay(14))).toEqual({ counting: 1, approved: 1, needed: 1 })
-  expect(tally(start, [silent, no], onDay(14))).toEqual({ counting: 0, approved: 0, needed: 0 })
+  expect(tally(start, [yes, silent], onDay(14), false)).toEqual({ counting: 1, approved: 1, needed: 1 })
+  expect(tally(start, [silent, no], onDay(14), false)).toEqual({ counting: 0, approved: 0, needed: 0 })
 })
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
index 1267fe425f1dee1464aef7a0a6976965c5fb7462..9e8d00833bd7af0258aa4b80da3951254f20597f 100644
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -4,7 +4,7 @@ import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import { AccessDenied, currentUser } from './check'
-import { proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
+import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
 import { answer, makeWay, object, openRequests, settle, waitingFor, withdraw } from './requests'
 import { addAbleUser, addHousehold, connectionsWait, newBrowser, passDays, signInAs } from './test-support'
 
@@ -21,10 +21,12 @@ beforeEach(async () => {
   await resetDatabase()
   newBrowser()
   household = await addHousehold()
-  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
-  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
-  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh' })
-  wati = await addAbleUser(household, { username: 'wati', display_name: 'Wati Contoh' })
+  // Without an admin every step goes by approval.
+  const role = 'manager'
+  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', role })
+  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', role })
+  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role })
+  wati = await addAbleUser(household, { username: 'wati', display_name: 'Wati Contoh', role })
   await signInAs(budi)
 })
 afterEach(() => {
@@ -51,20 +53,30 @@ const switchedOff = async (user: string) =>
     .switched_off_at !== null
 const failing = () => vi.spyOn(console, 'error').mockImplementation(() => {})
 
+/** A request that takes effect with the last approval: it does not wait for day 14. */
+async function deletingAHousehold() {
+  await as(budi, async () => proposeDeletion(await addHousehold(household)))
+  return (await requests())[0].id
+}
+
 async function addingAri() {
   expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: false })
   return (await requests())[0].id
 }
 
-test('the third approval of three carries the step out, with who gave it as the actor', async () => {
+test('three approvals of three carry the step out on day 14, with nobody as the actor', async () => {
   const id = await addingAri()
   const asked = await db.selectFrom('access_request_people').select('user_id').execute()
   expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko, wati].sort())
 
   await as(siti, () => answer(id, 'approve'))
   await as(joko, () => answer(id, 'approve'))
-  expect(await usernames()).not.toContain('ari')
   await as(wati, () => answer(id, 'approve'))
+  await passDays(13)
+  await settle()
+  expect(await usernames()).not.toContain('ari')
+  await passDays(1)
+  await settle()
   expect(await usernames()).toContain('ari')
   expect(await outcomes()).toEqual(['done'])
 
@@ -77,9 +89,9 @@ test('the third approval of three carries the step out, with who gave it as the
       subject: null,
       detail: { ...about, answer: 'approve' },
     })),
-    { kind: 'request_closed', actor: wati, subject: null, detail: { ...about, outcome: 'done' } },
+    { kind: 'request_closed', actor: null, subject: null, detail: { ...about, outcome: 'done' } },
   ])
-  expect(await events('user_added')).toMatchObject([{ actor: wati, detail: { household } }])
+  expect(await events('user_added')).toMatchObject([{ actor: null, detail: { household } }])
 })
 
 test('one refusal stops it, and nothing is changed', async () => {
@@ -123,26 +135,61 @@ test('only the proposer withdraws, and only the subject of a switch-off objects'
     await expect(as(joko, act)).rejects.toThrow('requests.closed')
 })
 
-test('an objection is shown to the people asked, and decides once nobody else counts', async () => {
+test('an objection ends the request at once, also after everybody has approved', async () => {
   await proposeSwitch('siti', 'off')
   const [{ id }] = await requests()
+  for (const user of [joko, wati]) await as(user, () => answer(id, 'approve'))
+  await passDays(13)
   await as(siti, () => object(id))
-  await object(id)
-  expect(await outcomes()).toEqual([null])
-  expect(await events('request_objected')).toEqual([
-    { kind: 'request_objected', actor: siti, subject: siti, detail: { request: id, kind: 'user_off' } },
+  expect(await outcomes()).toEqual(['objected'])
+  const about = { request: id, kind: 'user_off' }
+  expect(await events('request_objected', 'request_closed')).toEqual([
+    { kind: 'request_objected', actor: siti, subject: siti, detail: about },
+    { kind: 'request_closed', actor: siti, subject: siti, detail: { ...about, outcome: 'objected' } },
   ])
-  expect(await as(joko, openRequests)).toMatchObject([{ role: 'asked', objected: true }])
+  await expect(object(id)).rejects.toThrow('requests.closed')
+  expect(await as(joko, openRequests)).toEqual([])
 
-  await passDays(14)
+  await passDays(60)
   await settle()
-  expect(await outcomes()).toEqual(['objected'])
   expect(await switchedOff(siti)).toBe(false)
-  expect((await events('request_closed'))[0].actor).toBeNull()
+})
+
+test.each([
+  ['switching somebody on', () => proposeSwitch('ari', 'on')],
+  ['adding somebody', () => proposeUser('Ari Lain', 'baru')],
+])('whoever moved away does not let anybody in by %s, and their refusal still ends it', async (_, propose) => {
+  await addAbleUser(household, { username: 'ari', switched_off_at: new Date() })
+  const moveAway = async (id: string) => {
+    const away = { household_id: await addHousehold(household) }
+    await db.updateTable('users').set(away).where('id', '=', id).execute()
+  }
+  await as(budi, propose)
+  const [{ id }] = await requests()
+  await as(siti, () => answer(id, 'approve'))
+  await moveAway(siti)
+  await passDays(14)
+  await settle()
+  expect(await outcomes()).toEqual(['lapsed'])
+
+  await as(budi, propose)
+  await moveAway(joko)
+  await as(joko, async () => answer((await requests())[1].id, 'refuse'))
+  expect(await outcomes()).toEqual(['lapsed', 'refused'])
+})
+
+test('nobody objects to a step that an admin decides', async () => {
+  const { id } = await db
+    .insertInto('access_requests')
+    .values({ kind: 'user_off', subject_user_id: siti, proposer_user_id: budi, admin_decides: true })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  await expect(as(siti, () => object(id))).rejects.toThrow(AccessDenied)
+  expect(await outcomes()).toEqual([null])
 })
 
 test('two last answers at once carry the step out once', async () => {
-  const id = await addingAri()
+  const id = await deletingAHousehold()
   await as(siti, () => answer(id, 'approve'))
   // The events are held, so neither call commits before the other has started: each writes one before it decides.
   const calls = await db.transaction().execute(async (trx) => {
@@ -158,7 +205,7 @@ test('two last answers at once carry the step out once', async () => {
   })
   await calls.both
   expect(await outcomes()).toEqual(['done'])
-  expect(await events('user_added')).toHaveLength(1)
+  expect(await events('household_deleted')).toHaveLength(1)
 })
 
 test('of two answers at once, where the first closes the request, the second is told', async () => {
@@ -174,11 +221,11 @@ test('of two answers at once, where the first closes the request, the second is
 })
 
 test('a step that fails takes the answer back with it, and the same person can answer again', async () => {
-  const id = await addingAri()
+  const id = await deletingAHousehold()
   await as(siti, () => answer(id, 'approve'))
   await as(joko, () => answer(id, 'approve'))
   const log = failing()
-  const step = vi.spyOn(steps, 'user_add').mockRejectedValueOnce(new Error('made to fail'))
+  const step = vi.spyOn(steps, 'household_delete').mockRejectedValueOnce(new Error('made to fail'))
   await expect(as(wati, () => answer(id, 'approve'))).rejects.toMatchObject({ key: 'requests.failed' })
   expect(log.mock.calls.flat().join(' ')).toContain(id)
   expect(await outcomes()).toEqual([null])
@@ -193,6 +240,8 @@ test('a request that cannot be carried out any more lapses and changes nothing',
   const id = await addingAri()
   await addAbleUser(await addHousehold(), { username: 'ari' })
   for (const user of [siti, joko, wati]) await as(user, () => answer(id, 'approve'))
+  await passDays(14)
+  await settle()
   expect(await outcomes()).toEqual(['lapsed'])
   expect(await events('user_added')).toEqual([])
 })
diff --git a/src/modules/access/reset-pages.test.tsx b/src/modules/access/reset-pages.test.tsx
index 1af256c1452d7b8820ce9c9408c5d57d025bd915..a553057b7cbcbe2b9d988810d93a2e5c0a2b4c07 100644
--- a/src/modules/access/reset-pages.test.tsx
+++ b/src/modules/access/reset-pages.test.tsx
@@ -8,7 +8,7 @@ import { loadMessages } from '@/i18n/messages'
 import { createFormatter, createTranslator, NextIntlClientProvider } from 'next-intl'
 import { renderToStaticMarkup } from 'react-dom/server'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
-import { proposeSwitch, proposeUser } from './request-kinds'
+import { proposeSwitch } from './request-kinds'
 import { approve, ask, codeOf, refuse } from './reset'
 import { addAbleUser, addHousehold, ageResets, cookieOf, newBrowser, setCookie, signInAs } from './test-support'
 
@@ -150,7 +150,8 @@ test('a person asked sees one line with a field for the code, and the bar counts
   expect(await barsOf(siti)).toContain('1 request waits for your answer.')
 
   // Another request beside it is counted and listed as before.
-  await as(budi, () => proposeUser('Ari Contoh', 'ari'))
+  await addAbleUser(household, { username: 'joko' })
+  await as(budi, () => proposeSwitch('joko', 'off'))
   expect(await barsOf(siti)).toContain('2 requests wait for your answer.')
   expect(listed(await requestsOf(siti), 'Waiting for your answer').match(/<strong/g)).toHaveLength(2)
 
diff --git a/src/modules/access/succession.test.ts b/src/modules/access/succession.test.ts
index 285ceefc62395c9203dc44caae3a843eeda7557d..3fb3e27a86858af0b0614d8d553f8a9631cea83a 100644
--- a/src/modules/access/succession.test.ts
+++ b/src/modules/access/succession.test.ts
@@ -174,12 +174,14 @@ describe('when the only admin of a household is switched off', () => {
     await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
     ari = await addAbleUser(household, { role: 'reader' })
   })
-  // Ari and Budi are both there, so Ari is asked and answers.
+  // Ari and Budi are both there, so Ari is asked and answers, and the 14 days pass.
   async function sitiIsSwitchedOff() {
     await proposeSwitch('siti', 'off')
     const [{ id }] = await requests()
     await signInAs(ari)
     await answer(id, 'approve')
+    await passDays(14)
+    await settle()
   }
   const after = () => ({ household, role: 'admin', after: siti })
 
@@ -191,7 +193,7 @@ describe('when the only admin of a household is switched off', () => {
       await sitiIsSwitchedOff()
       expect((await user(siti)) === undefined).toBe(how === 'deleted')
       expect([await role(ari), await role(budi)]).toEqual(['admin', 'manager'])
-      expect(await events('role_set')).toEqual([{ actor: ari, subject: ari, detail: after() }])
+      expect(await events('role_set')).toEqual([{ actor: null, subject: ari, detail: after() }])
     }
   )
 
````

- [ ] **Step 2: Run them to verify they fail**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/request-outcome.test.ts`, `npm test -- src/modules/access/requests.test.ts`
Expected: FAIL, among others with `expected 'done' to be 'open'` for the waits.

- [ ] **Step 3: Write the code**

```bash
awk '/^````diff code$/{f=1;next} /^````$/{f=0} f' <this task's brief> > code.patch
git apply --3way code.patch && rm code.patch && git reset -q
```

````diff code
diff --git a/db/migrations/20261230180000_access_admin_decides.sql b/db/migrations/20261230180000_access_admin_decides.sql
new file mode 100644
index 0000000000000000000000000000000000000000..82c3b17ea7f4d3912b4371b63f45d4dfeab56094
--- /dev/null
+++ b/db/migrations/20261230180000_access_admin_decides.sql
@@ -0,0 +1,3 @@
+-- Whether an admin's answer alone decides the request, and nobody's when nobody is asked. Set when the request is made and
+-- never changed.
+alter table access_requests add column admin_decides boolean not null default false;
diff --git a/messages/en/people.json b/messages/en/people.json
index 114a332c8ffa6cda1cfd0e331b0adaeb948f5748..6c9b9f0a4bf642402537a8b3e4b7c925f451e4b5 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -47,9 +47,8 @@
     "refuse": "Refuse",
     "withdraw": "Withdraw",
     "object": "I object",
-    "objectHint": "Your objection is shown to the people who can approve. When none of them answers, it stops this request.",
+    "objectHint": "Your objection stops this request at once.",
     "objectAlone": "There is nobody else who can approve. Your objection stops this request at once.",
-    "objected": "{name} objects.",
     "count": "{approved} of {needed} approvals",
     "until": "Until {date}",
     "unanswered": "Nobody has answered. It takes effect on {date} at the latest, sooner if somebody approves, unless somebody refuses or the person objects.",
diff --git a/messages/id/people.json b/messages/id/people.json
index 4942882f8260d3ea5c5c5316b85b65e53dda80ab..2901dc3f89c8b621b442d6dd5e5e1b9c5dc588c3 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -47,9 +47,8 @@
     "refuse": "Tolak",
     "withdraw": "Batalkan",
     "object": "Saya keberatan",
-    "objectHint": "Keberatan Anda ditunjukkan kepada orang yang dapat menyetujui. Jika tidak ada yang menjawab, keberatan Anda menghentikan permintaan ini.",
+    "objectHint": "Keberatan Anda langsung menghentikan permintaan ini.",
     "objectAlone": "Tidak ada orang lain yang dapat menyetujui. Keberatan Anda langsung menghentikan permintaan ini.",
-    "objected": "{name} keberatan.",
     "count": "{approved} dari {needed} persetujuan",
     "until": "Sampai {date}",
     "unanswered": "Belum ada yang menjawab. Berlaku paling lambat pada {date}, atau lebih cepat jika ada yang menyetujui, kecuali ada yang menolak atau orangnya keberatan.",
diff --git a/messages/zh/people.json b/messages/zh/people.json
index 0b4aafe165e8f40c76c615b91ce973bba9611cdc..3963690443edc84ea52a47af503e6fa18acba706 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -47,9 +47,8 @@
     "refuse": "拒绝",
     "withdraw": "撤回",
     "object": "我反对",
-    "objectHint": "您的反对会显示给有权同意的人。如果无人答复，您的反对将终止此请求。",
+    "objectHint": "您的反对将立即终止此请求。",
     "objectAlone": "没有其他人可以批准。您的反对将立即终止此请求。",
-    "objected": "{name} 表示反对。",
     "count": "已同意 {approved} / 需 {needed}",
     "until": "截至 {date}",
     "unanswered": "尚无人答复。最迟于 {date} 生效，若有人同意则提前生效；有人拒绝或本人反对则不生效。",
diff --git a/src/app/(app)/households/requests/page.tsx b/src/app/(app)/households/requests/page.tsx
index f2cdb75aa0ae1a0c6ff82e5a86b1ec16654563d5..d7cc108a16aaff9c3eee3b891609743ce76cb2bc 100644
--- a/src/app/(app)/households/requests/page.tsx
+++ b/src/app/(app)/households/requests/page.tsx
@@ -5,6 +5,7 @@ import { requireUser } from '@/modules/access/check'
 import { ClosedNotice } from '@/modules/access/closed-notice'
 import { resetsToAnswer } from '@/modules/access/people-data'
 import { newUsers } from '@/modules/access/request-kinds'
+import { canBeObjectedTo } from '@/modules/access/request-outcome'
 import { openRequests, type OpenRequest } from '@/modules/access/requests'
 import { ResetAnswerForm, StopForm } from '@/modules/access/reset-forms'
 import { getTranslations } from 'next-intl/server'
@@ -53,9 +54,6 @@ export default async function RequestsPage() {
               <Strong>{sentence(request)}</Strong>
             </Text>
             {request.until && <Text>{howItStands(request, request.until)}</Text>}
-            {request.objected && role !== 'proposer' && (
-              <Text>{t('requests.objected', { name: request.person ?? '' })}</Text>
-            )}
             {button(request, sentence(request))}
           </li>
         ))}
@@ -106,9 +104,8 @@ export default async function RequestsPage() {
             )}
             {list(
               'subject',
-              ({ id, kind, objected, anybodyAsked }, about) =>
-                kind === 'user_off' &&
-                !objected && (
+              ({ id, kind, anybodyAsked }, about) =>
+                canBeObjectedTo(kind) && (
                   <>
                     <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
                     <ObjectForm id={id} about={about} />
diff --git a/src/db/types.ts b/src/db/types.ts
index 329e5545b210cca37dbf5cdaa1019b3d3410fae7..de416d9b6477985309154d2dd75f1bf7b7f76779 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -67,6 +67,7 @@ export interface AccessRequestPeople {
 }
 
 export interface AccessRequests {
+  admin_decides: Generated<boolean>
   closed_at: Timestamp | null
   created_at: Generated<Timestamp>
   detail: Generated<Json>
diff --git a/src/modules/access/request-outcome.ts b/src/modules/access/request-outcome.ts
index 053e0ca3812dd59a049ff3411c9ee0e4f083bf5b..58c7f52f5974c510509fb44be48be2cc8d811e63 100644
--- a/src/modules/access/request-outcome.ts
+++ b/src/modules/access/request-outcome.ts
@@ -1,13 +1,18 @@
 /** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
 export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'
 
-/** One of the people asked. `able`: switched on, with a password, now, and for a join still of the household joined. */
-export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean }
+/**
+ * One of the people asked, as they are now. `able`: switched on, with a password, and for a step that lets somebody into a
+ * household still of that household. `admin`: an admin of the household it is about.
+ */
+export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }
 
 export type RequestState = {
   kind: string
   createdAt: Date
   objected: boolean
+  /** An admin's answer alone decides it, and nobody's when nobody was asked. */
+  adminDecides: boolean
   /** Null for a request from somebody who is not signed in. `inHousehold`: belongs to the household of the request. */
   proposer: { able: boolean; inHousehold: boolean } | null
 }
@@ -15,34 +20,49 @@ export type RequestState = {
 const DAY = 24 * 60 * 60 * 1000
 const NEEDED = 3
 
-/** The time given to the people asked, and the one after which a `user_off` that nobody answers takes effect. */
+/**
+ * The time given to the people asked, which is also the least before most steps by approval take effect, and the one after
+ * which a step that can be objected to takes effect when nobody answers.
+ */
 export const ANSWER_TIME = 14 * DAY
 export const SILENCE_TIME = 60 * DAY
 
+/** The steps against a person, who can stop them by an objection. */
+export const canBeObjectedTo = (kind: string) => kind === 'user_off' || kind === 'role_take'
+
+/** The steps that enough approvals do not carry out before `ANSWER_TIME` is over, so that there is time to stop them. */
+const waitsWithApprovals = (kind: string) =>
+  canBeObjectedTo(kind) || ['user_add', 'user_on', 'household_join'].includes(kind)
+
 /** How many of the people asked count now, how many of those approved, and how many approvals are needed. */
-export function tally(createdAt: Date, people: Asked[], now: Date) {
+export function tally(createdAt: Date, people: Asked[], now: Date, adminDecides: boolean) {
   const waits = now.getTime() - createdAt.getTime() < ANSWER_TIME
-  const counting = people.filter(({ able, answer }) => able && (answer === 'approve' || (answer === null && waits)))
+  const counting = people.filter(
+    ({ able, admin, answer }) =>
+      able && (admin || !adminDecides) && (answer === 'approve' || (answer === null && waits))
+  )
   return {
     counting: counting.length,
     approved: counting.filter(({ answer }) => answer === 'approve').length,
-    needed: Math.min(NEEDED, counting.length),
+    needed: adminDecides ? 1 : Math.min(NEEDED, counting.length),
   }
 }
 
 export function outcome(request: RequestState, people: Asked[], now: Date): 'open' | Outcome {
-  const { kind, createdAt, objected, proposer } = request
+  const { kind, createdAt, objected, adminDecides, proposer } = request
   if (proposer && (!proposer.able || (kind === 'user_add' && !proposer.inHousehold))) return 'lapsed'
-  if (people.some(({ answer }) => answer === 'refuse')) return 'refused'
+  if (people.some(({ answer, admin }) => answer === 'refuse' && (admin || !adminDecides))) return 'refused'
+  if (objected && canBeObjectedTo(kind) && !adminDecides) return 'objected'
 
-  const { counting, approved, needed } = tally(createdAt, people, now)
-  if (approved > 0 && approved >= needed) return 'done'
+  const age = now.getTime() - createdAt.getTime()
+  const { counting, approved, needed } = tally(createdAt, people, now, adminDecides)
+  if (approved > 0 && approved >= needed)
+    return adminDecides || !waitsWithApprovals(kind) || age >= ANSWER_TIME ? 'done' : 'open'
   if (counting > 0) return 'open'
 
-  if (kind === 'user_off') {
-    if (objected) return 'objected'
-    return now.getTime() - createdAt.getTime() >= SILENCE_TIME ? 'done' : 'open'
-  }
+  // Without a proposer nobody at all would have agreed to it.
+  if (adminDecides) return people.length === 0 && proposer ? 'done' : 'lapsed'
+  if (canBeObjectedTo(kind)) return age >= SILENCE_TIME ? 'done' : 'open'
   // The proposer alone, when there was nobody to ask.
   if (people.length === 0 && proposer && (kind === 'user_add' || kind === 'user_on')) return 'done'
   return 'lapsed'
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index 2ef4f79697e63469dff125e9f152ef16dc3cc505..8d4715b6c7d62d9bef2fd9283e2bb35e1f0d4411 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -1,12 +1,12 @@
 import { db } from '@/db/client'
 import type { AccessRequests, DB, JsonObject } from '@/db/types'
-import { sql, type Selectable, type Transaction } from 'kysely'
+import { sql, type Kysely, type Selectable, type Transaction } from 'kysely'
 import { DatabaseError } from 'pg'
 import { cache } from 'react'
 import 'server-only'
 import { AccessDenied, requireUser } from './check'
 import { steps } from './request-kinds'
-import { ANSWER_TIME, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
+import { ANSWER_TIME, canBeObjectedTo, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
 import { isAlive } from './reset'
 
 // This module and `check.ts`, `request-kinds.ts`, `succession.ts`, `roles.ts` and `reset.ts` import each other. None uses
@@ -43,8 +43,11 @@ export const isId = (text: string) => UUID.test(text)
 /** For a query on `users` without an alias: switched on and with a password, as `access_approvers` tells it. */
 export const isAble = sql<boolean>`(users.switched_off_at is null and users.password_hash is not null)`
 
-/** For a query on `users` and `access_requests`: whether the answer counts. A join is for the household joined alone. */
-const counts = sql<boolean>`(${isAble} and (access_requests.kind <> 'household_join'
+/**
+ * For a query on `users` and `access_requests`: whether the answer counts. Who comes into a household, or back into it, is
+ * for its own users alone.
+ */
+const counts = sql<boolean>`(${isAble} and (access_requests.kind not in ('household_join', 'user_add', 'user_on')
   or users.household_id = access_requests.household_id))`
 
 type PeopleEvent = {
@@ -158,15 +161,28 @@ async function carryOut(trx: Trx, request: Request, actor: string | null) {
   }
 }
 
-/** Decides a locked, open request, and carries it out and closes it when its time has come. */
-async function decide(trx: Trx, request: Request, actor: string | null): Promise<'open' | Outcome> {
-  const people = await trx
+/** The people asked by these requests, as they are now. A `sign_in_reset` stores no household: it is the user's own. */
+async function peopleAsked(on: Kysely<DB>, requests: string[]) {
+  const people = await on
     .selectFrom('access_request_people')
     .innerJoin('users', 'users.id', 'user_id')
     .innerJoin('access_requests', 'access_requests.id', 'request_id')
-    .select(['answer', counts.as('able')])
-    .where('request_id', '=', request.id)
+    .leftJoin('users as subject', 'subject.id', 'subject_user_id')
+    .select(['request_id', 'answer', counts.as('able')])
+    .select(
+      sql<boolean>`users.role = 'admin'
+        and users.household_id is not distinct from coalesce(access_requests.household_id, subject.household_id)`.as(
+        'admin'
+      )
+    )
+    .where('request_id', 'in', requests)
     .execute()
+  return people as (Asked & { request_id: string })[]
+}
+
+/** Decides a locked, open request, and carries it out and closes it when its time has come. */
+async function decide(trx: Trx, request: Request, actor: string | null): Promise<'open' | Outcome> {
+  const people = await peopleAsked(trx, [request.id])
   const proposer =
     request.proposer_user_id === null
       ? null
@@ -180,9 +196,10 @@ async function decide(trx: Trx, request: Request, actor: string | null): Promise
     kind: request.kind,
     createdAt: request.created_at,
     objected: request.objected_at !== null,
+    adminDecides: request.admin_decides,
     proposer: proposer && { able: proposer.able, inHousehold: proposer.household_id === request.household_id },
   }
-  const decided = outcome(state, people as Asked[], new Date())
+  const decided = outcome(state, people, new Date())
   if (decided === 'open') return 'open'
   const ended = decided === 'done' && !(await carryOut(trx, request, actor)) ? 'lapsed' : decided
   await close(trx, request, ended, actor)
@@ -201,6 +218,8 @@ export type NewRequest = {
   detail?: RequestDetail
   once?: string
   asked: string[]
+  /** An admin's answer alone decides it, and with nobody asked it is done at once. The caller has asked `ableAdmins`. */
+  adminDecides?: boolean
 }
 
 /** Makes a request and decides it at once. The caller has asked who may propose it. */
@@ -215,6 +234,7 @@ export async function openRequest(input: NewRequest, trx: Trx): Promise<{ id: st
       household_id: household,
       detail: JSON.stringify(detail ?? {}),
       once,
+      admin_decides: input.adminDecides,
     })
     .returningAll()
     .executeTakeFirstOrThrow()
@@ -274,11 +294,11 @@ export function answer(id: string, given: 'approve' | 'refuse', throughReset = f
   })
 }
 
-/** For the person whom a `user_off` is about. */
+/** For the person whom a step against them is about: it ends the request at once. */
 export function object(id: string) {
   return change(id, async (trx, request, user) => {
-    if (request.kind !== 'user_off' || request.subject_user_id !== user) throw new AccessDenied('not theirs to object')
-    if (request.objected_at) return
+    if (!canBeObjectedTo(request.kind) || request.admin_decides || request.subject_user_id !== user)
+      throw new AccessDenied('not theirs to object')
     const objected = await trx
       .updateTable('access_requests')
       .set({ objected_at: sql`now()` })
@@ -307,8 +327,11 @@ export async function waitingFor(kind: string, once: string, proposer: string) {
   return open !== undefined
 }
 
-/** Closes an open request of this kind for `once` that somebody else made. False when the user's own is in the way. */
-export async function makeWay(kind: string, once: string, proposer: string, trx: Trx) {
+/**
+ * Closes an open request of this kind for `once`, to make place for a new one. False when the user's own is in the way,
+ * unless that one gives way too: what an admin does alone waits for no older request.
+ */
+export async function makeWay(kind: string, once: string, proposer: string, trx: Trx, ownToo = false) {
   const open = await trx
     .selectFrom('access_requests')
     .selectAll()
@@ -318,7 +341,7 @@ export async function makeWay(kind: string, once: string, proposer: string, trx:
     .forUpdate()
     .executeTakeFirst()
   if (!open) return true
-  if (open.proposer_user_id === proposer) return false
+  if (open.proposer_user_id === proposer && !ownToo) return false
   await close(trx, open, 'lapsed', proposer)
   return true
 }
@@ -363,7 +386,6 @@ export type OpenRequest = {
   anybodyAsked: boolean
   /** The day in UTC on which the time given ends; null when nobody counts and time will not carry it out. */
   until: string | null
-  objected: boolean
 }
 
 /** The day of a time, in UTC. */
@@ -411,24 +433,18 @@ export async function openRequests(): Promise<OpenRequest[]> {
     .execute()
   if (rows.length === 0) return []
 
-  const people = await db
-    .selectFrom('access_request_people')
-    .innerJoin('users', 'users.id', 'user_id')
-    .innerJoin('access_requests', 'access_requests.id', 'request_id')
-    .select(['request_id', 'answer', counts.as('able')])
-    .where(
-      'request_id',
-      'in',
-      rows.map(({ id }) => id)
-    )
-    .execute()
+  const people = await peopleAsked(
+    db,
+    rows.map(({ id }) => id)
+  )
 
   return rows.map((row) => {
     const role = row.proposer_user_id === user ? 'proposer' : row.subject_user_id === user ? 'subject' : 'asked'
     const { person, username, household } = row.detail as RequestDetail
-    const asked = people.filter(({ request_id }) => request_id === row.id) as Asked[]
-    const { counting, approved, needed } = tally(row.created_at, asked, new Date())
-    const time = counting > 0 ? ANSWER_TIME : row.kind === 'user_off' ? SILENCE_TIME : null
+    const asked = people.filter(({ request_id }) => request_id === row.id)
+    const { counting, approved, needed } = tally(row.created_at, asked, new Date(), row.admin_decides)
+    const waitsLonger = canBeObjectedTo(row.kind) && !row.admin_decides
+    const time = counting > 0 ? ANSWER_TIME : waitsLonger ? SILENCE_TIME : null
     return {
       id: row.id,
       kind: row.kind,
@@ -441,7 +457,6 @@ export async function openRequests(): Promise<OpenRequest[]> {
       approvals: counting > 0 ? { approved, needed } : null,
       anybodyAsked: asked.length > 0,
       until: time === null ? null : dayOf(new Date(row.created_at.getTime() + time)),
-      objected: row.objected_at !== null,
     }
   })
 }
diff --git a/src/modules/access/roles.ts b/src/modules/access/roles.ts
index 6f010eb69053a5c2d138209c76cf8a73d8f06467..bccc8c9a7ece712e8486dc1c97ef469c6e368ceb 100644
--- a/src/modules/access/roles.ts
+++ b/src/modules/access/roles.ts
@@ -13,6 +13,10 @@ export const lockHousehold = (trx: Trx, household: string) =>
 export const ableUsersOf = (trx: Trx, household: string) =>
   trx.selectFrom('users').select(['id', 'role']).where('household_id', '=', household).where(isAble).execute()
 
+/** The admins of a household who can act. The caller holds `lockHousehold`. */
+export const ableAdmins = async (trx: Trx, household: string) =>
+  (await ableUsersOf(trx, household)).filter(({ role }) => role === 'admin').map(({ id }) => id)
+
 type AbleUsers = Awaited<ReturnType<typeof ableUsersOf>>
 
 const isAdmin = (able: AbleUsers, user: string) => able.some(({ id, role }) => id === user && role === 'admin')
````

- [ ] **Step 4: Run the tests to verify they pass**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/request-outcome.test.ts`, `npm test -- src/modules/access/requests.test.ts`, `npm test -- src/modules/access/request-kinds.test.ts`, `npm test -- src/modules/access/people-actions.test.ts`, `npm test -- src/modules/access/people-pages.test.tsx`, `npm test -- src/modules/access/succession.test.ts`, `npm test -- src/modules/access/reset.test.ts`, `npm test -- src/modules/access/reset-pages.test.tsx`, `npm test -- src/modules/access/roles.test.ts`
Expected: PASS. Then `npm run db:types`; `git status` shows no change in `src/db/types.ts` besides the patch.

Then `npm run typecheck`, and `npx eslint` and `npx prettier --check` on the files of this task. Expected: nothing found.

- [ ] **Step 5: Commit**

```bash
git add <the files of this task>
git commit -m "feat: steps by approval wait 14 days, and an objection ends them at once (#64)"
```

### Task 2: The admin acts alone, and the role is taken away by approval

**Files:**

- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `src/app/(app)/households/people/page.tsx`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Modify: `src/modules/access/people-actions.ts`
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Test: `src/modules/access/people-actions.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `tests/e2e/focus.spec.ts`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**

- Depends: 1
- Model: standard
- Consumes: from Task 1 `ableAdmins`, `canBeObjectedTo`, `NewRequest.adminDecides` and `makeWay(…, ownToo)`.
- Produces: `proposeRoleTake(typed: string): Promise<Proposed>` and the kind `role_take`; `peoplePage()` also gives `isAdmin` and `hasAdmin`; `AddUserForm({ atOnce: boolean })`.

An able admin adds a user and switches a member off or on alone and at once, an admin of the household lets a newcomer in, and related people take the admin role away. `subjectOf` finds the user, locks them, reads them again and locks the household before it asks who the admins are. The look for an objection comes after the insert on purpose: the unique index `access_requests_once` makes it wait for an objection of the same moment. Adding a user, switching one on and joining by approval ask the able users of that household only; switching off and taking the role away ask related people. A user who leaves a household takes the setup codes of those they added along.

- [ ] **Step 1: Write the failing tests**

```bash
awk '/^````diff tests$/{f=1;next} /^````$/{f=0} f' <this task's brief> > tests.patch
git apply --3way tests.patch && rm tests.patch && git reset -q
```

````diff tests
diff --git a/src/modules/access/people-actions.test.ts b/src/modules/access/people-actions.test.ts
index a15c59fcd37301e723ac93ee39d9a182ff9c975b..49d9a5a7f437a0faa15d88e737c10b131aed1b4b 100644
--- a/src/modules/access/people-actions.test.ts
+++ b/src/modules/access/people-actions.test.ts
@@ -16,8 +16,7 @@ import {
   switchUser,
   withdrawRequest,
 } from './people-actions'
-import { settle } from './requests'
-import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, passDays, signInAs } from './test-support'
+import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, signInAs } from './test-support'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
@@ -61,14 +60,13 @@ test('a form with nothing in it is refused by every action, and no page is made
 test('each action does its step and makes the pages and the bars anew', async () => {
   const shop = await addTaxpayerOf(budi, household)
   const confirm = 'on'
+  expect(await switchUser(null, formOf({ username: 'siti', to: 'take' }))).toEqual({ ok: true, done: false })
+  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
   expect(await saveSuccessor(null, formOf({ username: 'siti' }))).toEqual({ ok: true })
   expect(await switchUser(null, formOf({ username: 'siti', to: 'off' }))).toEqual({ ok: true, done: false })
   expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
-  expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: false })
+  expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: true })
   await signInAs(siti)
-  expect(await answerRequest(null, formOf({ request: await newest(), answer: 'approve' }))).toEqual({ ok: true })
-  await passDays(14)
-  await settle()
   expect(await switchUser(null, formOf({ username: 'budi', to: 'off' }))).toEqual({ ok: true, done: false })
   await signInAs(budi)
   expect(await objectToRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
@@ -83,11 +81,14 @@ test('each action does its step and makes the pages and the bars anew', async ()
   })
   const empty = await addHousehold(household)
   expect(await deleteHousehold(null, formOf({ household: empty }))).toEqual({ ok: true, done: false })
+  await signInAs(siti)
+  expect(await answerRequest(null, formOf({ request: await newest(), answer: 'approve' }))).toEqual({ ok: true })
+  await signInAs(budi)
   await addAbleUser(await addHousehold(), { username: 'jauh' })
   expect(await joinHousehold(null, formOf({ username: 'jauh', confirm }))).toEqual({ ok: true, done: false })
   expect(await startOwnHousehold(null, formOf({ name: 'Rumah Baru', country: 'ID', confirm }))).toEqual({ ok: true })
 
-  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(12).fill(['/', 'layout']))
+  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(14).fill(['/', 'layout']))
 })
 
 test('a hand-over with the box for an own record makes it one', async () => {
@@ -98,7 +99,8 @@ test('a hand-over with the box for an own record makes it one', async () => {
 })
 
 test('an answer to a request that is closed already is refused, and the pages are made anew without it', async () => {
-  await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))
+  await addAbleUser(household, { username: 'joko' })
+  await switchUser(null, formOf({ username: 'joko', to: 'off' }))
   const request = await newest()
   await signInAs(siti)
   await answerRequest(null, formOf({ request, answer: 'refuse' }))
@@ -118,7 +120,8 @@ test('sets a role and makes the pages anew, and a refusal is an answer', async (
 })
 
 test('an answer that is neither yes nor no is refused, and the request stays unanswered', async () => {
-  await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))
+  await addAbleUser(household, { username: 'joko' })
+  await switchUser(null, formOf({ username: 'joko', to: 'off' }))
   const request = await newest()
   await signInAs(siti)
   expect(await answerRequest(null, formOf({ request, answer: 'maybe' }))).toEqual(refused('denied'))
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index a6c92c1871ee054e1ff3409487795a30848a06fa..027ab85ba1abe8d29dd9b5b6604248ae9fff3cf2 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -10,7 +10,14 @@ import { createTranslator, NextIntlClientProvider } from 'next-intl'
 import { randomUUID } from 'node:crypto'
 import { renderToStaticMarkup } from 'react-dom/server'
 import { beforeEach, expect, test, vi } from 'vitest'
-import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, startHousehold } from './request-kinds'
+import {
+  proposeDeletion,
+  proposeJoin,
+  proposeRoleTake,
+  proposeSwitch,
+  proposeUser,
+  startHousehold,
+} from './request-kinds'
 import { answer, object, settle } from './requests'
 import { setRole } from './roles'
 import { handOver, nameSuccessor } from './succession'
@@ -64,6 +71,8 @@ function listed(page: string, name: string) {
   expect(page).toContain(label)
   return page.split(label)[1].split('</section>')[0]
 }
+/** From now on every step in the households that exist goes by approval. */
+const withoutAdmin = () => db.updateTable('users').set({ role: 'manager' }).execute()
 const DAY = 24 * 60 * 60 * 1000
 const dayIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)
 
@@ -121,6 +130,29 @@ test('the people page shows the role of each user, and the choices to an admin o
   expect(theirs).not.toContain('<form')
 })
 
+test('an admin adds a user alone, the others do not, and where no admin can act everybody proposes', async () => {
+  const HINT = "Adding a member and switching one off or on is done by the household's admin."
+  const joko = await addAbleUser(household, { role: 'manager' })
+  const own = await html(PeoplePage())
+  expect(own).toMatch(/aria-label="Add a user".*>Add<\/button>/)
+  expect(own).not.toContain('Propose</button>')
+  expect(own).not.toContain(HINT)
+
+  await signInAs(joko)
+  const theirs = await html(PeoplePage())
+  expect(theirs).not.toContain('Add a user')
+  expect(theirs).toContain(HINT)
+  // Steps against an admin are still theirs to propose.
+  for (const page of [own, theirs]) for (const to of ['off', 'on', 'take']) expect(page).toContain(`value="${to}"`)
+  expect(theirs).toContain('Take the admin role away')
+
+  // An admin who cannot sign in does not count.
+  await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [budi, siti]).execute()
+  const alone = await html(PeoplePage())
+  expect(alone).toMatch(/aria-label="Add a user".*>Propose<\/button>/)
+  expect(alone).not.toContain(HINT)
+})
+
 test('after a move, the own record and the one left behind are both listed with their households', async () => {
   const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
   await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', self).execute()
@@ -178,6 +210,25 @@ test('switching somebody off, as the proposer, the person and the people asked r
   for (const user of [siti, joko, budi]) expect(await requestsAs(user)).not.toContain('wants to switch off')
 })
 
+test('taking the admin role away, as the person and the people asked read it', async () => {
+  const joko = await addAbleUser(household, { role: 'reader' })
+  await proposeRoleTake('siti')
+  const text = 'Budi Contoh wants to take the admin role away from Siti Contoh (siti)'
+  expect(await requestsAs(budi)).toContain(`${text}.`)
+  const theirs = listed(await requestsAs(siti), 'About you')
+  expect(theirs).toContain(`${text} of Rumah Contoh.`)
+  expect(theirs).toContain('Your objection stops this request at once.')
+  expect(theirs).toContain('I object')
+  const bars = await html(Notices())
+  expect(bars).toMatch(/<a [^>]*bg-red-500[^>]*>Somebody has asked to take your admin role away\./)
+  expect(bars).not.toContain('switch your account off')
+  expect(listed(await requestsAs(joko), 'Waiting for your answer')).toContain(`${text} of Rumah Contoh.`)
+  expect(await html(Notices())).not.toContain('admin role')
+
+  await passDays(20)
+  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
+})
+
 test('the requests page has an empty place for a refusal above its lists and outside every form', async () => {
   await proposeSwitch('siti', 'off')
   const page = await html(RequestsPage())
@@ -202,6 +253,7 @@ test('without anybody to ask, and after 14 days of silence, it tells the 60th da
 })
 
 test('a request that time will not carry out promises no day when nobody is left to answer', async () => {
+  await withoutAdmin()
   await proposeUser('Ari Contoh', 'ari')
   await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
   const page = await html(RequestsPage())
@@ -210,11 +262,15 @@ test('a request that time will not carry out promises no day when nobody is left
 })
 
 test('who asks to join reads the name they typed, and the people asked read the household', async () => {
+  await addAbleUser(elsewhere)
   await proposeJoin('jauh')
   const own = await html(RequestsPage())
   expect(own).toContain('You want to move into the household of jauh.')
   expect(own).not.toContain('Rumah Jauh')
-  expect(await requestsAs(jauh)).toContain('Budi Contoh wants to move into Rumah Jauh.')
+  const asked = listed(await requestsAs(jauh), 'Waiting for your answer')
+  expect(asked).toContain('Budi Contoh wants to move into Rumah Jauh.')
+  // Of two admins one is enough.
+  expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
 })
 
 test('deleting an empty household names it for the people asked only', async () => {
@@ -248,6 +304,7 @@ test('switching on again names the household for the people asked', async () =>
 })
 
 test('an answered request leaves the list and the count, and a new user gets a button for the code', async () => {
+  await withoutAdmin()
   await proposeUser('Ari Contoh', 'ari')
   const asked = await requestsAs(siti)
   expect(asked).toContain('Budi Contoh wants to add Ari Contoh (ari) to Rumah Contoh.')
@@ -272,6 +329,7 @@ test('the bars: each when it has something to say, the one about being switched
   expect(await html(Notices())).toContain('You have no successor.')
   await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', siti).execute()
 
+  await withoutAdmin()
   await signInAs(siti)
   await proposeSwitch('budi', 'off')
   await proposeUser('Ari Contoh', 'ari')
diff --git a/src/modules/access/request-kinds.test.ts b/src/modules/access/request-kinds.test.ts
index 6f88e0dc9ded6b3aa01572a0cb8c5bb6080d51dc..f3f621ecca2fef7fba19ff008d97e95ba9568294 100644
--- a/src/modules/access/request-kinds.test.ts
+++ b/src/modules/access/request-kinds.test.ts
@@ -2,18 +2,19 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomBytes, randomUUID } from 'node:crypto'
-import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
+import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
 import { AccessDenied } from './check'
 import {
   makeSetupCode,
   newUsers,
   proposeDeletion,
   proposeJoin,
+  proposeRoleTake,
   proposeSwitch,
   proposeUser,
   startHousehold,
 } from './request-kinds'
-import { answer, openRequests, settle, type Proposed } from './requests'
+import { answer, object, openRequests, settle, type Proposed } from './requests'
 import { finishSetup } from './sign-in'
 import { nameSuccessor } from './succession'
 import {
@@ -75,6 +76,10 @@ const events = async () =>
       .orderBy('id')
       .execute()
   ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
+/** From now on every step in the households that exist goes by approval. */
+const withoutAdmin = () => db.updateTable('users').set({ role: 'manager' }).execute()
+const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
+const switchedOff = async (id: string) => (await user(id))!.switched_off_at !== null
 /** Every person asked approves the only open request, and its 14 days pass. */
 async function everybodyApproves() {
   const [{ id }] = (await requests()).filter(({ closed_at }) => !closed_at)
@@ -101,7 +106,8 @@ const finish = (username: string, setupCode: string) => {
   return finishSetup(null, form)
 }
 
-test('alone, a user adds another at once, and with a second one it waits', async () => {
+test('without an admin a user alone adds another at once, and with a second one it waits', async () => {
+  await withoutAdmin()
   expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
   const siti = await named('siti')
   expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
@@ -125,6 +131,7 @@ test('a user is not added with a bad or a taken name, and nothing is stored', as
 
 test('adding a user lapses when the proposer has moved away', async () => {
   const siti = await addAbleUser(household)
+  await withoutAdmin()
   await proposeUser('Joko Contoh', 'joko')
   await db
     .updateTable('users')
@@ -145,9 +152,12 @@ test('the code of the one who added a user finishes the setup, a second one repl
   expect(JSON.stringify(await events())).not.toContain(second)
   expect((await events()).slice(1)).toEqual(Array(2).fill(['setup_code_made', budi, id, null]))
 
-  const other = await addAbleUser(household)
-  await signInAs(other)
-  expect(await newUsers()).toEqual([])
+  const others = [await addAbleUser(household, { role: 'manager' }), await addAbleUser(await addHousehold(household))]
+  for (const other of others) {
+    await signInAs(other)
+    expect(await newUsers()).toEqual([])
+    await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
+  }
   for (const none of [id, 'x', randomUUID()]) await expect(makeSetupCode(none)).rejects.toThrow(AccessDenied)
 
   expect(await finish('siti', first)).toEqual({ ok: false, error: 'invalid' })
@@ -188,7 +198,7 @@ test('switching off asks everybody related to the person, without the proposer a
   expect(await user(siti)).toBeUndefined()
 })
 
-test('a person nobody is related to is switched off by their successor after 60 days, and on again at once', async () => {
+test('a person nobody is related to is switched off by their successor after 60 days, who does not bring them back', async () => {
   const jauh = await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
   await addTaxpayerOf(jauh, (await user(jauh))!.household_id)
   expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
@@ -199,24 +209,55 @@ test('a person nobody is related to is switched off by their successor after 60
   await settle()
   expect((await user(jauh))!.switched_off_at).not.toBeNull()
 
-  expect(await proposeSwitch('jauh', 'on')).toEqual(atOnce)
+  // Nobody of that household can agree, and nobody else is asked.
+  await expect(proposeSwitch('jauh', 'on')).rejects.toThrow(AccessDenied)
+  const rini = await addAbleUser((await user(jauh))!.household_id, { role: 'manager' })
+  expect(await proposeSwitch('jauh', 'on')).toEqual(waits)
+  expect(await asked()).toEqual([rini])
+  await everybodyApproves()
   // They had been in, so nobody becomes the one who makes their code.
   expect(await user(jauh)).toMatchObject({ switched_off_at: null, password_hash: 'set', added_by: null })
   await expect(makeSetupCode(jauh)).rejects.toThrow(AccessDenied)
 })
 
-test('switching on again asks as adding does', async () => {
+test('switching on again asks the users of the household and nobody related to it', async () => {
+  const child = await addHousehold(household)
+  const ayu = await addAbleUser(child)
   const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
   const joko = await addAbleUser(household)
+  // Siti's stored role is admin, so Budi, who is one too, does not do it alone.
   expect(await proposeSwitch('siti', 'on')).toEqual(waits)
   expect(await asked()).toEqual([joko])
   await everybodyApproves()
   expect((await user(siti))!.switched_off_at).toBeNull()
   expect(await events()).toEqual([['user_switched_on', null, siti, { household }]])
+
+  // Somebody related proposes it, and only the household's own users are asked.
+  await db.deleteFrom('access_request_people').execute()
+  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
+  await signInAs(ayu)
+  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
+  expect(await asked()).toEqual([budi, joko].sort())
+})
+
+test('the only able user left in a household switches a former admin on alone', async () => {
+  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
+  await addAbleUser(await addHousehold(household))
+  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
+  expect(await switchedOff(siti)).toBe(false)
+})
+
+test('without an admin adding a user asks the users of the household and nobody related to it', async () => {
+  const joko = await addAbleUser(household)
+  await addAbleUser(await addHousehold(household))
+  await withoutAdmin()
+  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
+  expect(await asked()).toEqual([joko])
 })
 
 test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
   const joko = await addAbleUser(household)
+  await withoutAdmin()
   await proposeUser('Siti Contoh', 'siti')
   await everybodyApproves()
   const { id } = await named('siti')
@@ -246,6 +287,466 @@ test('a user whose sign-in the administrator cleared stays without somebody who
   await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
 })
 
+test('an admin adds a member at once, whoever else is there, with the request made and closed', async () => {
+  await addAbleUser(household)
+  await addAbleUser(household, { role: 'manager' })
+  expect(await proposeUser('Siti Contoh', 'siti')).toEqual(atOnce)
+  const siti = await named('siti')
+  expect(siti).toMatchObject({ household_id: household, added_by: budi, role: 'reader' })
+  const [request] = await requests()
+  expect(request).toMatchObject({ kind: 'user_add', proposer_user_id: budi, admin_decides: true, outcome: 'done' })
+  expect(await asked()).toEqual([])
+  const { rows } = await sql<{ kind: string; actor: string }>`
+    select kind, actor_user_id as actor from access_events order by id`.execute(db)
+  expect(rows).toEqual(['request_made', 'user_added', 'request_closed'].map((kind) => ({ kind, actor: budi })))
+})
+
+test('an admin switches a member off and on at once, which ends their sessions', async () => {
+  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
+  await addAbleUser(household)
+  await addTaxpayerOf(siti, household)
+  await signInAs(siti)
+  await signInAs(budi)
+  expect(await proposeSwitch('siti', 'off')).toEqual(atOnce)
+  expect(await user(siti)).toMatchObject({ switched_off_at: expect.any(Date), role: 'manager' })
+  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.alreadySo'))
+  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
+  expect(await switchedOff(siti)).toBe(false)
+  expect(await asked()).toEqual([])
+  expect(await events()).toEqual([
+    ['user_switched_off', budi, siti, { household }],
+    ['user_switched_on', budi, siti, { household }],
+  ])
+})
+
+test('an admin alone closes an older request that waits for approvals, whoever made it', async () => {
+  const siti = await addAbleUser(household, { username: 'siti' })
+  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
+  await addTaxpayerOf(siti, household)
+  // Siti is an admin, so it waits, and then is none any more; nobody can act alone when Joko adds Ari.
+  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
+  await withoutAdmin()
+  await signInAs(joko)
+  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
+  await setRoleOf(budi, 'admin')
+
+  await signInAs(budi)
+  expect(await proposeSwitch('siti', 'off')).toEqual(atOnce)
+  expect(await proposeUser('Ari Lain', 'ari')).toEqual(atOnce)
+  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
+    ['user_off', 'lapsed'],
+    ['user_add', 'lapsed'],
+    ['user_off', 'done'],
+    ['user_add', 'done'],
+  ])
+  expect(await switchedOff(siti)).toBe(true)
+  expect(await named('ari')).toMatchObject({ display_name: 'Ari Lain' })
+})
+
+test('an objection holds for 60 days against an admin alone too, when the person is a member by now', async () => {
+  const siti = await addAbleUser(household, { username: 'siti' })
+  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
+  await signInAs(siti)
+  await object((await requests())[0].id)
+  await setRoleOf(siti, 'manager')
+  await signInAs(budi)
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
+  expect(await switchedOff(siti)).toBe(false)
+  expect(await requests()).toHaveLength(1)
+})
+
+test('an objection holds although the proposer was switched off before it', async () => {
+  const siti = await addAbleUser(household, { username: 'siti' })
+  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
+  await addTaxpayerOf(joko, household)
+  await signInAs(joko)
+  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')]) await propose()
+  await signInAs(budi)
+  expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
+  await signInAs(siti)
+  for (const { id } of (await requests()).filter(({ subject_user_id }) => subject_user_id === siti)) await object(id)
+
+  await signInAs(budi)
+  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')])
+    await expect(propose()).rejects.toMatchObject(key('users.objectedLately'))
+})
+
+test('an older request that was objected to and is still open holds an admin alone up too', async () => {
+  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
+  // As the rules before this one left it.
+  await db
+    .insertInto('access_requests')
+    .values({
+      kind: 'user_off',
+      once: siti,
+      subject_user_id: siti,
+      household_id: household,
+      proposer_user_id: budi,
+      objected_at: new Date(),
+    })
+    .execute()
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
+  expect(await switchedOff(siti)).toBe(false)
+  expect((await requests()).map(({ closed_at }) => closed_at)).toEqual([null])
+})
+
+test('where an admin can act nobody else adds a user or switches a member off or on', async () => {
+  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
+  const off = await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
+  const child = await addHousehold(household)
+  const others = [
+    await addAbleUser(household, { role: 'manager' }),
+    await addAbleUser(household, { role: 'reader' }),
+    // An admin, but of a related household; and somebody named as the successor.
+    await addAbleUser(child),
+    await addAbleUser(await addHousehold()),
+  ]
+  await db.updateTable('users').set({ successor_user_id: others[3] }).where('id', 'in', [siti, off]).execute()
+  for (const other of others) {
+    await signInAs(other)
+    await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
+    await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.adminOnly'))
+  }
+  for (const other of others.slice(0, 2)) {
+    await signInAs(other)
+    await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
+  }
+  // An admin of a household that is not related learns nothing.
+  await signInAs(await addAbleUser(await addHousehold()))
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.notFound'))
+  expect(await requests()).toEqual([])
+  expect([await switchedOff(siti), await switchedOff(off)]).toEqual([false, true])
+})
+
+test.each([
+  ['has no password', { password_hash: null }],
+  ['is switched off', { switched_off_at: new Date() }],
+])('an admin who %s leaves the household to approvals', async (_, changes) => {
+  const joko = await addAbleUser(household, { role: 'manager' })
+  await addAbleUser(household, { username: 'siti', role: 'manager' })
+  await db.updateTable('users').set(changes).where('id', '=', budi).execute()
+  await signInAs(joko)
+  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
+  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
+  expect((await requests()).map(({ admin_decides }) => admin_decides)).toEqual([false, false])
+})
+
+test('an admin switches another admin off by approval only, on day 14 at the earliest', async () => {
+  const siti = await addAbleUser(household, { username: 'siti' })
+  await addTaxpayerOf(siti, household)
+  const joko = await addAbleUser(household, { role: 'reader' })
+  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
+  expect(await asked()).toEqual([joko])
+  await signInAs(joko)
+  await answer((await requests())[0].id, 'approve')
+  await passDays(13)
+  await settle()
+  expect(await switchedOff(siti)).toBe(false)
+  await passDays(1)
+  await settle()
+  expect(await switchedOff(siti)).toBe(true)
+  // Switching the former admin on again is no step for an admin alone either.
+  await signInAs(budi)
+  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
+})
+
+test('somebody who was switched off or lost the role and still has a session open does nothing alone', async () => {
+  await addAbleUser(household, { username: 'siti', role: 'manager' })
+  await addAbleUser(household)
+  await setRoleOf(budi, 'manager')
+  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
+  await db.updateTable('users').set({ switched_off_at: new Date(), role: 'admin' }).where('id', '=', budi).execute()
+  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toThrow('redirect to /sign-in')
+  expect(await requests()).toEqual([])
+})
+
+test.each([
+  ['adds a user', () => proposeUser('Ari Contoh', 'ari')],
+  ['switches a member off', () => proposeSwitch('siti', 'off')],
+])('an admin who loses the role at the moment they %s is refused', async (_, act) => {
+  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
+  await addAbleUser(household)
+  let acting
+  await db.transaction().execute(async (trx) => {
+    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+    await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+    acting = expect(act()).rejects.toMatchObject(key('users.adminOnly'))
+    // Without the lock it would end here, having counted Budi.
+    await Promise.race([acting, connectionsWait(1)])
+  })
+  await acting
+  expect(await requests()).toEqual([])
+  expect(await switchedOff(siti)).toBe(false)
+})
+
+test('a member who becomes an admin at that moment is not switched off by another admin alone', async () => {
+  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
+  let switching
+  await db.transaction().execute(async (trx) => {
+    await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', siti).execute()
+    switching = proposeSwitch('siti', 'off')
+    await connectionsWait(1)
+  })
+  expect(await switching).toEqual(waits)
+  expect(await user(siti)).toMatchObject({ switched_off_at: null, role: 'admin' })
+})
+
+test('a second admin sees the new user and makes a code, and nobody makes one for a user who has set up', async () => {
+  const joko = await addAbleUser(household)
+  await addUser(household, { username: 'cleared', role: 'reader' })
+  await addUser(await addHousehold(household), { username: 'lain', added_by: joko })
+  await addUser(household, { username: 'pergi', added_by: joko, switched_off_at: new Date() })
+  await proposeUser('Siti Contoh', 'siti')
+  const { id } = await named('siti')
+
+  await signInAs(joko)
+  // Lain is of another household, so not even Joko, who added them, makes their code.
+  expect((await newUsers()).map(({ username }) => username)).toEqual(['siti'])
+  await expect(makeSetupCode((await named('lain')).id)).rejects.toThrow(AccessDenied)
+  await signInAs(budi)
+  expect((await newUsers()).map(({ username }) => username)).toEqual(['siti'])
+  await signInAs(joko)
+  const code = await makeSetupCode(id)
+  await signInAs(budi)
+  // Whose code an administrator cleared, a user of another household, one who is switched off: none is a new user here.
+  for (const name of ['cleared', 'lain', 'pergi'])
+    await expect(makeSetupCode((await named(name)).id)).rejects.toThrow(AccessDenied)
+  await expect(finish('siti', code)).rejects.toThrow('redirect to /')
+  for (const admin of [budi, joko]) {
+    await signInAs(admin)
+    await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
+  }
+})
+
+describe('whoever added a user and then leaves the household', () => {
+  let siti: string
+  beforeEach(async () => {
+    await addAbleUser(household)
+    await proposeUser('Siti Contoh', 'siti')
+    siti = (await named('siti')).id
+  })
+  const noCode = async (code: string) => {
+    expect(await user(siti)).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, added_by: budi })
+    expect(await finish('siti', code)).toEqual({ ok: false, error: 'invalid' })
+    await signInAs(budi)
+    expect(await newUsers()).toEqual([])
+    await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
+  }
+
+  test('takes the code along when they start one of their own', async () => {
+    const code = await makeSetupCode(siti)
+    await startHousehold('Rumah Baru', 'ID')
+    await noCode(code)
+  })
+
+  test('takes the code along when they join another', async () => {
+    const code = await makeSetupCode(siti)
+    const tuti = await addAbleUser(await addHousehold(), { username: 'tuti' })
+    await proposeJoin('tuti')
+    const joining = (await requests()).find(({ kind }) => kind === 'household_join')!
+    await signInAs(tuti)
+    await answer(joining.id, 'approve')
+    expect((await user(budi))!.household_id).not.toBe(household)
+    await noCode(code)
+  })
+
+  test('makes no code at that moment', async () => {
+    let making
+    await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+      const away = { household_id: await addHousehold() }
+      await trx.updateTable('users').set(away).where('id', '=', budi).execute()
+      making = expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
+      // Without the lock it would end here, having found Budi in the household.
+      await Promise.race([making, connectionsWait(1)])
+    })
+    await making
+    expect((await user(siti))!.setup_code_hash).toBeNull()
+  })
+})
+
+describe('joining a household that has admins', () => {
+  let there: string
+  let tuti: string
+  let wati: string
+  beforeEach(async () => {
+    there = await addHousehold(household)
+    tuti = await addAbleUser(there, { username: 'tuti' })
+    wati = await addAbleUser(there)
+    await addAbleUser(there, { role: 'manager' })
+    expect(await proposeJoin('tuti')).toEqual(waits)
+  })
+  const joining = async () => (await requests())[0]
+
+  test('asks them only, and one of them lets the user in at once, who only reads there', async () => {
+    expect(await asked()).toEqual([tuti, wati].sort())
+    await signInAs(wati)
+    await answer((await joining()).id, 'approve')
+    expect(await joining()).toMatchObject({ admin_decides: true, outcome: 'done' })
+    expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
+  })
+
+  test('one refusal ends it', async () => {
+    await signInAs(tuti)
+    await answer((await joining()).id, 'refuse')
+    await signInAs(wati)
+    await expect(answer((await joining()).id, 'approve')).rejects.toMatchObject(key('requests.closed'))
+    expect((await joining()).outcome).toBe('refused')
+    expect((await user(budi))!.household_id).toBe(household)
+  })
+
+  test('the answer of somebody who is no admin of it any more does not count', async () => {
+    await setRoleOf(tuti, 'manager')
+    await signInAs(tuti)
+    await answer((await joining()).id, 'approve')
+    expect((await joining()).outcome).toBeNull()
+    expect((await user(budi))!.household_id).toBe(household)
+    // The admin of another household by now, so not an admin of this one.
+    await db.updateTable('users').set({ household_id: household }).where('id', '=', wati).execute()
+    await signInAs(wati)
+    await answer((await joining()).id, 'approve')
+    expect((await joining()).outcome).toBe('lapsed')
+    expect((await user(budi))!.household_id).toBe(household)
+  })
+
+  test('of an approval and a refusal at the same moment the first one holds', async () => {
+    const { id } = await joining()
+    const calls = await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
+      await signInAs(tuti)
+      const first = answer(id, 'refuse')
+      await connectionsWait(1)
+      await signInAs(wati)
+      const both = Promise.allSettled([first, answer(id, 'approve')])
+      await connectionsWait(2)
+      return { both }
+    })
+    expect(await calls.both).toMatchObject([
+      { status: 'fulfilled' },
+      { status: 'rejected', reason: key('requests.closed') },
+    ])
+    expect((await user(budi))!.household_id).toBe(household)
+  })
+
+  test('unanswered for 14 days it lapses', async () => {
+    await passDays(14)
+    await settle()
+    expect((await joining()).outcome).toBe('lapsed')
+  })
+})
+
+describe('taking the admin role away', () => {
+  let siti: string
+  let joko: string
+  beforeEach(async () => {
+    siti = await addAbleUser(household, { username: 'siti' })
+    joko = await addAbleUser(household, { username: 'joko', role: 'reader' })
+  })
+
+  test('goes by the approval of related people, and leaves a member who manages', async () => {
+    await signInAs(joko)
+    expect(await proposeRoleTake('siti')).toEqual(waits)
+    const [request] = await requests()
+    expect(request).toMatchObject({ kind: 'role_take', admin_decides: false, once: siti, household_id: household })
+    expect(await asked()).toEqual([budi])
+    await signInAs(budi)
+    await answer(request.id, 'approve')
+    await passDays(13)
+    await settle()
+    expect((await user(siti))!.role).toBe('admin')
+    await passDays(1)
+    await settle()
+    expect((await user(siti))!.role).toBe('manager')
+    expect(await events()).toEqual([['role_set', null, siti, { household, role: 'manager' }]])
+  })
+
+  test('an admin alone does not take it from another admin', async () => {
+    expect(await proposeRoleTake('siti')).toEqual(waits)
+    expect(await asked()).toEqual([joko])
+    expect((await user(siti))!.role).toBe('admin')
+  })
+
+  test('is refused for a member, for a user who is switched off, for the only admin and by a stranger', async () => {
+    await expect(proposeRoleTake('joko')).rejects.toMatchObject(key('users.notAdmin'))
+    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('users.self'))
+    await signInAs(await addAbleUser(await addHousehold()))
+    for (const name of ['siti', 'nobody'])
+      await expect(proposeRoleTake(name)).rejects.toMatchObject(key('users.notFound'))
+    await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
+    await signInAs(joko)
+    await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.notAdmin'))
+    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('role.lastAdmin'))
+    expect(await requests()).toEqual([])
+  })
+
+  test('the successor the person named may propose it', async () => {
+    const heir = await addAbleUser(await addHousehold())
+    await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', siti).execute()
+    await signInAs(heir)
+    expect(await proposeRoleTake('siti')).toEqual(waits)
+  })
+
+  test('the person sees it, their objection ends it at once, and it is not proposed again for 60 days', async () => {
+    await signInAs(joko)
+    await proposeRoleTake('siti')
+    const [{ id }] = await requests()
+    await signInAs(budi)
+    await answer(id, 'approve')
+    await signInAs(siti)
+    expect(await openRequests()).toMatchObject([{ kind: 'role_take', role: 'subject', approvals: { approved: 1 } }])
+    await object(id)
+    expect((await requests())[0].outcome).toBe('objected')
+    for (const proposer of [joko, budi]) {
+      await signInAs(proposer)
+      await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.objectedLately'))
+    }
+    // The other step against the same person is another one.
+    expect(await proposeSwitch('siti', 'off')).toEqual(waits)
+  })
+
+  test('unanswered it takes effect after 60 days, and the page tells that day', async () => {
+    await signInAs(joko)
+    await proposeRoleTake('siti')
+    await passDays(59)
+    await settle()
+    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
+    expect(await openRequests()).toMatchObject([{ kind: 'role_take', approvals: null, until: tomorrow }])
+    expect((await user(siti))!.role).toBe('admin')
+    await passDays(1)
+    await settle()
+    expect((await user(siti))!.role).toBe('manager')
+  })
+
+  test('lapses when the person has become the only admin, so of two against each other one stays', async () => {
+    expect(await proposeRoleTake('siti')).toEqual(waits)
+    await signInAs(siti)
+    expect(await proposeRoleTake('budi')).toEqual(waits)
+    await passDays(60)
+    await settle()
+    expect((await requests()).map(({ outcome }) => outcome)).toEqual(['done', 'lapsed'])
+    expect([(await user(budi))!.role, (await user(siti))!.role]).toEqual(['admin', 'manager'])
+  })
+
+  test('does not count an admin who gives up the role at that moment', async () => {
+    await signInAs(joko)
+    await proposeRoleTake('siti')
+    await passDays(60)
+    let settling
+    await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
+      await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+      settling = settle()
+      // Without the lock it would end here, having counted Budi.
+      await Promise.race([settling, connectionsWait(1)])
+    })
+    await settling
+    expect((await user(siti))!.role).toBe('admin')
+    expect((await requests())[0].outcome).toBe('lapsed')
+  })
+})
+
 test('starting a household moves the user and their own record, and nothing else', async () => {
   await addAbleUser(household)
   const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
@@ -314,13 +815,13 @@ test('of two calls by one user at once, one starts a household', async () => {
   expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(2)
 })
 
-test('joining asks the users of the other household and nobody related to it, and they let the user move', async () => {
+test('joining a household without an admin asks its own users and nobody related to it, and they let the user move', async () => {
   const parent = await addHousehold()
   const there = await addHousehold(parent)
   for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
   const self = await addTaxpayerOf(budi, household)
   await db.updateTable('taxpayers').set({ is_self: true }).execute()
-  const tuti = await addAbleUser(there, { username: 'tuti' })
+  const tuti = await addAbleUser(there, { username: 'tuti', role: 'manager' })
   const tono = await addAbleUser(there, { role: 'reader' })
   await addUser(there, { username: 'baru' })
   await addUser(household, { username: 'siti' })
@@ -346,7 +847,6 @@ test('the only admin moves away only when nobody who can sign in is left behind'
   const there = await addHousehold()
   const tuti = await addAbleUser(there, { username: 'tuti' })
   const siti = await addAbleUser(household, { role: 'manager' })
-  const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
   const lastAdmin = key('role.lastAdmin')
   await expect(proposeJoin('tuti')).rejects.toMatchObject(lastAdmin)
   await expect(startHousehold('Rumah Baru', 'ID')).rejects.toMatchObject(lastAdmin)
@@ -368,8 +868,6 @@ test('the only admin moves away only when nobody who can sign in is left behind'
   expect(await proposeJoin('tuti')).toEqual(waits)
   await signInAs(tuti)
   await answer((await requests())[1].id, 'approve')
-  await passDays(14)
-  await settle()
   expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
 })
 
@@ -471,6 +969,7 @@ test('nobody signed in proposes anything', async () => {
   for (const act of [
     () => proposeUser('Siti Contoh', 'siti'),
     () => proposeSwitch('budi', 'off'),
+    () => proposeRoleTake('budi'),
     () => proposeJoin('budi'),
     () => proposeDeletion(household),
     () => startHousehold('Rumah Baru', 'ID'),
diff --git a/src/modules/access/requests.test.ts b/src/modules/access/requests.test.ts
index 9e8d00833bd7af0258aa4b80da3951254f20597f..ffa77711f699895c87fcc6e01c75a17ff2456902 100644
--- a/src/modules/access/requests.test.ts
+++ b/src/modules/access/requests.test.ts
@@ -178,6 +178,51 @@ test.each([
   expect(await outcomes()).toEqual(['lapsed', 'refused'])
 })
 
+/** Moves the end of the closed requests back, as if so many days had passed since. */
+const daysSinceClosed = (days: number) =>
+  db
+    .updateTable('access_requests')
+    .set({ closed_at: sql`now() - ${days} * interval '1 day'` })
+    .where('closed_at', 'is not', null)
+    .execute()
+
+test('after an objection nobody proposes the same step for 60 days', async () => {
+  await proposeSwitch('siti', 'off')
+  await as(siti, async () => object((await requests())[0].id))
+  const again = { key: 'users.objectedLately' }
+  for (const user of [budi, joko])
+    await expect(as(user, () => proposeSwitch('siti', 'off'))).rejects.toMatchObject(again)
+  // About somebody else it says nothing.
+  expect(await proposeSwitch('wati', 'off')).toEqual({ ok: true, done: false })
+  await withdraw((await requests())[1].id)
+
+  await daysSinceClosed(59.9)
+  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(again)
+  expect(await requests()).toHaveLength(2)
+  await daysSinceClosed(61)
+  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
+})
+
+test('a proposal made while the person objects to the one before does not slip past the objection', async () => {
+  await proposeSwitch('siti', 'off')
+  const [{ id }] = await requests()
+  // The events are held, so the objection is written and not committed when the next proposal is made.
+  const calls = await db.transaction().execute(async (trx) => {
+    await sql`lock table access_events in share mode`.execute(trx)
+    await signInAs(siti)
+    const objecting = object(id)
+    await connectionsWait(1)
+    await signInAs(joko)
+    const both = Promise.allSettled([objecting, proposeSwitch('siti', 'off')])
+    await connectionsWait(2)
+    return { both }
+  })
+  const [objected, proposed] = await calls.both
+  expect(objected.status).toBe('fulfilled')
+  expect(proposed).toMatchObject({ status: 'rejected', reason: { key: 'users.objectedLately' } })
+  expect(await outcomes()).toEqual(['objected'])
+})
+
 test('nobody objects to a step that an admin decides', async () => {
   const { id } = await db
     .insertInto('access_requests')
diff --git a/tests/e2e/focus.spec.ts b/tests/e2e/focus.spec.ts
index a66c961c4bccfaf7ebd7f0384d4fc692e123b23d..ee5d642af95bc8d9478ff025e7713c326d446bd9 100644
--- a/tests/e2e/focus.spec.ts
+++ b/tests/e2e/focus.spec.ts
@@ -87,8 +87,9 @@ test('giving access keeps the focus on the button, is sent once, and taking it b
 })
 
 test('after a request is refused the focus is on the heading of its list', async ({ page, browser }) => {
-  const user = await createUser()
-  const siti = await createUser({ household: user.household })
+  // Without an admin, adding a user is a request.
+  const user = await createUser({ role: 'manager' })
+  const siti = await createUser({ household: user.household, role: 'manager' })
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(page, user)
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
index 54a0336a5c7e4fe2bb86bb852809c61aa17034d1..48e47188f05e8680daf7656833ed05989fcf4a4a 100644
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -42,7 +42,7 @@ test('Enter in the field of the form that switches users off or on sends nothing
 })
 
 test('a user alone adds a second one, who comes in and objects to being switched off', async ({ page, browser }) => {
-  await setUpAndSignIn(page, await createUser())
+  await setUpAndSignIn(page, await createUser({ role: 'manager' }))
   await toMenu(page, 'Rumah tangga')
   await page.getByRole('link', { name: 'Orang dan perubahan' }).click()
 
@@ -78,13 +78,55 @@ test('a user alone adds a second one, who comes in and objects to being switched
   await other.close()
 })
 
+test('an admin adds a user and switches them off alone, and a member finds no form to add one', async ({
+  page,
+  browser,
+}) => {
+  const admin = await createUser()
+  const member = await createUser({ household: admin.household, role: 'manager' })
+  const others = await browser.newContext()
+  const theirs = await others.newPage()
+  await setUpAndSignIn(page, admin)
+  await setUpAndSignIn(theirs, member)
+
+  await page.goto('/households/people')
+  const second = `${member.username}-b`
+  const add = page.getByRole('form', { name: 'Tambah pengguna' })
+  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
+  await add.getByLabel('Nama pengguna').fill(second)
+  await add.getByRole('button', { name: 'Tambahkan' }).click()
+  await expect(add.getByText('Sudah berlaku.')).toBeVisible()
+
+  const change = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
+  for (const username of [second, member.username]) {
+    await change.getByLabel('Nama pengguna').fill(username)
+    // The answer to the one before is still there, so the empty field tells that this one is through.
+    await change.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
+    await expect(change.getByLabel('Nama pengguna')).toHaveValue('')
+    await expect(change.getByText('Sudah berlaku.')).toBeVisible()
+    if (username === second) {
+      await theirs.goto('/households/people')
+      await expect(theirs.getByText('dilakukan oleh admin rumah tangga')).toBeVisible()
+      await expect(theirs.getByRole('form', { name: 'Tambah pengguna' })).toHaveCount(0)
+    }
+  }
+  await theirs.goto('/households/people')
+  await expect(theirs).toHaveURL('/sign-in')
+
+  await page.goto('/households/requests')
+  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
+  await others.close()
+})
+
 test('the bars come and go as the user moves by links, without the app being loaded again', async ({
   page,
   browser,
 }) => {
-  const user = await createUser()
+  // Without an admin every step is a request.
+  const role = 'manager'
+  const user = await createUser({ role })
   const { household, username } = user
-  const [siti, joko] = [await createUser({ household }), await createUser({ household })]
+  const [siti, joko] = [await createUser({ household, role }), await createUser({ household, role })]
   const others = await browser.newContext()
   const theirs = await others.newPage()
   await setUpAndSignIn(page, user)
@@ -127,6 +169,11 @@ test('the bars come and go as the user moves by links, without the app being loa
   await page.getByRole('button', { name: 'Tolak' }).click()
   await expect(waitingBar(page)).toHaveCount(0)
 
+  // After an objection the same step cannot be proposed for 60 days.
+  await query(
+    `update access_requests set closed_at = closed_at - interval '61 days' where detail ->> 'username' = $1`,
+    [username]
+  )
   await proposeOff(theirs, username)
   await toMenu(page, 'Beranda')
   await expect(offBar(page)).toBeVisible()
@@ -288,14 +335,16 @@ test('an answer to a request that was just closed is told so above the lists, un
   page,
   browser,
 }) => {
-  const user = await createUser()
+  // Without an admin every step is a request.
+  const role = 'manager'
+  const user = await createUser({ role })
   const { household } = user
-  const second = await createUser({ household })
+  const second = await createUser({ household, role })
   const newPage = async () => (await browser.newContext()).newPage()
   const [siti, joko, locked] = [await newPage(), await newPage(), await newPage()]
   await setUpAndSignIn(page, user)
   await setUpAndSignIn(siti, second)
-  await setUpAndSignIn(joko, await createUser({ household }))
+  await setUpAndSignIn(joko, await createUser({ household, role }))
 
   // Three requests: a new user, switching Siti off, and a reset of the sign-in of the one who made the other two.
   await proposeOff(page, second.username)
````

- [ ] **Step 2: Run them to verify they fail**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/request-kinds.test.ts`, `npm test -- src/modules/access/requests.test.ts`, `npm test -- src/modules/access/people-actions.test.ts`, `npm test -- src/modules/access/people-pages.test.tsx`
Expected: FAIL, first with `proposeRoleTake is not a function`.

- [ ] **Step 3: Write the code**

```bash
awk '/^````diff code$/{f=1;next} /^````$/{f=0} f' <this task's brief> > code.patch
git apply --3way code.patch && rm code.patch && git reset -q
```

````diff code
diff --git a/messages/en/people.json b/messages/en/people.json
index 6c9b9f0a4bf642402537a8b3e4b7c925f451e4b5..ecaf3d689e746d99153afca46636574454794f40 100644
--- a/messages/en/people.json
+++ b/messages/en/people.json
@@ -16,14 +16,20 @@
     "usernameInvalid": "The user name needs 3 to 32 characters: a-z, 0-9, dot, underscore or hyphen.",
     "usernameTaken": "This user name is taken.",
     "propose": "Propose",
+    "addNow": "Add",
     "offOn": "Switch a user off or on",
     "off": "Switch off",
     "on": "Switch on",
+    "takeAdmin": "Take the admin role away",
+    "adminHint": "Adding a member and switching one off or on is done by the household's admin. Here you can only propose a step against an admin.",
     "switchedOff": "Switched off",
     "notFound": "No such user.",
     "alreadySo": "This user is already switched that way.",
     "self": "You cannot choose yourself.",
     "alreadyOpen": "The same request is still open.",
+    "adminOnly": "Only an admin of the household can do this.",
+    "notAdmin": "This user is not an admin.",
+    "objectedLately": "This person objected to this step less than 60 days ago. It cannot be proposed again yet.",
     "kept": "Taxpayers you keep",
     "access": "Access",
     "makeCode": "Make a setup code",
@@ -59,12 +65,14 @@
     "sent": "The request is made. You can follow it on the page Requests.",
     "nobody": "There is nobody yet who can approve this.",
     "notice": "{count, plural, one {# request waits} other {# requests wait}} for your answer.",
-    "offNotice": "Somebody has asked to switch your account off."
+    "offNotice": "Somebody has asked to switch your account off.",
+    "roleNotice": "Somebody has asked to take your admin role away."
   },
   "kinds": {
     "user_add": "{proposer} wants to add {person} ({username}) to {household}.",
     "user_off": "{proposer} wants to switch off {person} ({username}){shown, select, yes { of {household}} other {}}.",
     "user_on": "{proposer} wants to switch {person} ({username}){shown, select, yes { of {household}} other {}} on again.",
+    "role_take": "{proposer} wants to take the admin role away from {person} ({username}){shown, select, yes { of {household}} other {}}.",
     "household_join": "{proposer} wants to move into {household}.",
     "household_join_own": "You want to move into the household of {username}.",
     "household_delete": "{proposer} wants to delete {shown, select, yes {the household {household}} other {an empty household}}.",
diff --git a/messages/id/people.json b/messages/id/people.json
index 2901dc3f89c8b621b442d6dd5e5e1b9c5dc588c3..381de2319f2bce35f3fdf39066e1d7d9718f564d 100644
--- a/messages/id/people.json
+++ b/messages/id/people.json
@@ -16,14 +16,20 @@
     "usernameInvalid": "Nama pengguna harus 3 sampai 32 karakter: a-z, 0-9, titik, garis bawah, atau tanda hubung.",
     "usernameTaken": "Nama pengguna sudah dipakai.",
     "propose": "Ajukan",
+    "addNow": "Tambahkan",
     "offOn": "Nonaktifkan atau aktifkan pengguna",
     "off": "Nonaktifkan",
     "on": "Aktifkan",
+    "takeAdmin": "Cabut peran admin",
+    "adminHint": "Menambahkan, menonaktifkan, dan mengaktifkan anggota dilakukan oleh admin rumah tangga. Di sini Anda hanya dapat mengajukan langkah terhadap seorang admin.",
     "switchedOff": "Dinonaktifkan",
     "notFound": "Pengguna tidak ditemukan.",
     "alreadySo": "Pengguna ini sudah dalam keadaan itu.",
     "self": "Anda tidak dapat memilih diri sendiri.",
     "alreadyOpen": "Permintaan yang sama masih berjalan.",
+    "adminOnly": "Hanya admin rumah tangga yang dapat melakukan ini.",
+    "notAdmin": "Pengguna ini bukan admin.",
+    "objectedLately": "Orang ini berkeberatan atas langkah ini kurang dari 60 hari yang lalu. Langkah ini belum dapat diajukan lagi.",
     "kept": "Wajib pajak yang Anda kelola",
     "access": "Akses",
     "makeCode": "Buat kode penyiapan",
@@ -59,12 +65,14 @@
     "sent": "Permintaan sudah dibuat. Kelanjutannya ada di halaman Permintaan.",
     "nobody": "Belum ada orang yang dapat menyetujui ini.",
     "notice": "{count} permintaan menunggu jawaban Anda.",
-    "offNotice": "Ada permintaan untuk menonaktifkan akun Anda."
+    "offNotice": "Ada permintaan untuk menonaktifkan akun Anda.",
+    "roleNotice": "Seseorang meminta agar peran admin Anda dicabut."
   },
   "kinds": {
     "user_add": "{proposer} ingin menambahkan {person} ({username}) ke {household}.",
     "user_off": "{proposer} ingin menonaktifkan {person} ({username}){shown, select, yes { dari {household}} other {}}.",
     "user_on": "{proposer} ingin mengaktifkan kembali {person} ({username}){shown, select, yes { dari {household}} other {}}.",
+    "role_take": "{proposer} ingin mencabut peran admin dari {person} ({username}){shown, select, yes { dari {household}} other {}}.",
     "household_join": "{proposer} ingin pindah ke {household}.",
     "household_join_own": "Anda ingin pindah ke rumah tangga {username}.",
     "household_delete": "{proposer} ingin menghapus {shown, select, yes {rumah tangga {household}} other {sebuah rumah tangga kosong}}.",
diff --git a/messages/zh/people.json b/messages/zh/people.json
index 3963690443edc84ea52a47af503e6fa18acba706..5253de5a5c0263db7759d572195de4f65999796d 100644
--- a/messages/zh/people.json
+++ b/messages/zh/people.json
@@ -16,14 +16,20 @@
     "usernameInvalid": "用户名须为 3 至 32 个字符：a-z、0-9、点、下划线或连字符。",
     "usernameTaken": "该用户名已被使用。",
     "propose": "提议",
+    "addNow": "添加",
     "offOn": "停用或启用用户",
     "off": "停用",
     "on": "启用",
+    "takeAdmin": "撤销管理员角色",
+    "adminHint": "添加、停用和启用成员由家庭管理员执行。您在此只能提议针对管理员的操作。",
     "switchedOff": "已停用",
     "notFound": "找不到该用户。",
     "alreadySo": "该用户已处于此状态。",
     "self": "不能选择自己。",
     "alreadyOpen": "相同的请求仍在进行中。",
+    "adminOnly": "只有家庭管理员可以执行此操作。",
+    "notAdmin": "该用户不是管理员。",
+    "objectedLately": "此人在不到 60 天前对该操作提出过反对。暂时不能再次提议。",
     "kept": "您管理的纳税人",
     "access": "访问权限",
     "makeCode": "生成设置代码",
@@ -59,12 +65,14 @@
     "sent": "请求已提交，可在“请求”页面查看进展。",
     "nobody": "目前没有人可以批准此事。",
     "notice": "有 {count} 个请求等待您的答复。",
-    "offNotice": "有人请求停用您的账户。"
+    "offNotice": "有人请求停用您的账户。",
+    "roleNotice": "有人请求撤销您的管理员角色。"
   },
   "kinds": {
     "user_add": "{proposer} 想将 {person}（{username}）加入 {household}。",
     "user_off": "{proposer} 想停用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
     "user_on": "{proposer} 想重新启用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
+    "role_take": "{proposer} 想撤销{shown, select, yes { {household} 的} other {}} {person}（{username}）的管理员角色。",
     "household_join": "{proposer} 想迁入 {household}。",
     "household_join_own": "您想迁入 {username} 的家庭。",
     "household_delete": "{proposer} 想删除{shown, select, yes {家庭 {household}} other {一个空的家庭}}。",
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
index bd5e501bb24542d6f903365cace314001401187e..33cf44ebd53fd73ba2a6feaf6777e391e8d94ae1 100644
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -14,10 +14,11 @@ export async function Notices() {
   const count = others.length + (await resetsToAnswer()).length
   const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
   const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
+  const isToLoseRole = requests.some(({ role, kind }) => role === 'subject' && kind === 'role_take')
   const isReminded = await lacksSuccessor()
   const documents = await getTranslations('documents')
   const ending = await runningOut()
-  if (!isReset && !isToGo && count === 0 && !isReminded && ending === 0) return null
+  if (!isReset && !isToGo && !isToLoseRole && count === 0 && !isReminded && ending === 0) return null
 
   return (
     <div className="mb-8 space-y-2">
@@ -31,6 +32,11 @@ export async function Notices() {
           {t('requests.offNotice')}
         </NoticeBar>
       )}
+      {isToLoseRole && (
+        <NoticeBar href="/households/requests" red>
+          {t('requests.roleNotice')}
+        </NoticeBar>
+      )}
       {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
       {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
       {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
diff --git a/src/app/(app)/households/people/page.tsx b/src/app/(app)/households/people/page.tsx
index d58018dc4616728d708467637df6551d21e0017e..5443148309eac3d7295cce4c2adc222186c5486f 100644
--- a/src/app/(app)/households/people/page.tsx
+++ b/src/app/(app)/households/people/page.tsx
@@ -10,7 +10,8 @@ import { AddUserForm, DeleteHouseholdForm, RoleForm, SuccessorForm, SwitchUserFo
 
 export default async function PeoplePage() {
   await requireUser()
-  const { users, others, switchedOff, kept, successor, successorOf, emptyHouseholds } = await peoplePage()
+  const { isAdmin, hasAdmin, users, others, switchedOff, kept, successor, successorOf, emptyHouseholds } =
+    await peoplePage()
   const t = await getTranslations('people')
 
   return (
@@ -61,14 +62,17 @@ export default async function PeoplePage() {
           </ul>
         </section>
 
-        <section className="space-y-4">
-          <Subheading>{t('users.add')}</Subheading>
-          <AddUserForm />
-        </section>
+        {(isAdmin || !hasAdmin) && (
+          <section className="space-y-4">
+            <Subheading>{t('users.add')}</Subheading>
+            <AddUserForm atOnce={isAdmin} />
+          </section>
+        )}
 
         <section className="space-y-4">
           <Subheading>{t('users.offOn')}</Subheading>
           <SwitchUserForm others={others} />
+          {hasAdmin && !isAdmin && <Text>{t('users.adminHint')}</Text>}
           {switchedOff.length > 0 && (
             <>
               <Text>{t('users.switchedOff')}</Text>
diff --git a/src/app/(app)/households/people/people-forms.tsx b/src/app/(app)/households/people/people-forms.tsx
index bf33ec466b80e27ff8fdc68545973ae2b02cdc25..0b21a31d4a286e71bcc43ec3e5bee85a9e81bb88 100644
--- a/src/app/(app)/households/people/people-forms.tsx
+++ b/src/app/(app)/households/people/people-forms.tsx
@@ -12,7 +12,8 @@ import type { Role } from '@/modules/access/roles'
 import { useTranslations } from 'next-intl'
 import { useId } from 'react'
 
-export function AddUserForm() {
+/** `atOnce`: the signed-in user adds alone, so nothing is proposed. */
+export function AddUserForm({ atOnce }: { atOnce: boolean }) {
   const t = useTranslations('people.users')
   const { answer, typed, submit, pending } = usePeopleForm(addUser)
 
@@ -27,7 +28,7 @@ export function AddUserForm() {
         <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
       </Field>
       <PeopleAnswerText answer={answer} />
-      <PendingButton pending={pending}>{t('propose')}</PendingButton>
+      <PendingButton pending={pending}>{t(atOnce ? 'addNow' : 'propose')}</PendingButton>
     </form>
   )
 }
@@ -60,13 +61,16 @@ export function SwitchUserForm({ others }: { others: { username: string; name: s
         ))}
       </datalist>
       <PeopleAnswerText answer={answer} />
-      <div className="flex gap-2">
+      <div className="flex flex-wrap gap-2">
         <PendingButton name="to" value="off" outline pending={pending}>
           {t('off')}
         </PendingButton>
         <PendingButton name="to" value="on" outline pending={pending}>
           {t('on')}
         </PendingButton>
+        <PendingButton name="to" value="take" outline pending={pending}>
+          {t('takeAdmin')}
+        </PendingButton>
       </div>
     </form>
   )
diff --git a/src/modules/access/people-actions.ts b/src/modules/access/people-actions.ts
index fe2f9e38e4e50fa8551151d7e4faaa3adde72314..b9dec046c9edbdd2ac46f94e56ebf1db60529fd0 100644
--- a/src/modules/access/people-actions.ts
+++ b/src/modules/access/people-actions.ts
@@ -6,6 +6,7 @@ import {
   makeSetupCode,
   proposeDeletion,
   proposeJoin,
+  proposeRoleTake,
   proposeSwitch,
   proposeUser,
   startHousehold,
@@ -30,7 +31,8 @@ export async function addUser(_: unknown, form: FormData): Promise<MaybeDone> {
 export async function switchUser(_: unknown, form: FormData): Promise<MaybeDone> {
   return acted(async () => {
     const to = text(form, 'to')
-    if (to !== 'off' && to !== 'on') throw new AccessDenied('neither off nor on')
+    if (to === 'take') return proposeRoleTake(text(form, 'username'))
+    if (to !== 'off' && to !== 'on') throw new AccessDenied('no such change')
     return proposeSwitch(text(form, 'username'), to)
   })
 }
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index 561f09363ea2d78783d9567914691ca9537b383c..f94492475772c835d2f47ae8ef0fe9bbd1f1a513 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -72,9 +72,18 @@ export async function keptTaxpayer(id: string) {
 
 /** What `/households/people` shows the signed-in user. */
 export async function peoplePage() {
-  const { id: user, householdId } = await requireUser()
+  const { id: user, householdId, role } = await requireUser()
   const maySetRoles = await can('access.user.role', { household: householdId })
 
+  const isAdmin = role === 'admin'
+  const ableAdmin = await db
+    .selectFrom('users')
+    .select('id')
+    .where('household_id', '=', householdId)
+    .where('role', '=', 'admin')
+    .where(isAble)
+    .executeTakeFirst()
+
   const others = await db
     .selectFrom('users')
     .select(['id', 'username', 'display_name as name', 'switched_off_at'])
@@ -121,6 +130,8 @@ export async function peoplePage() {
     .execute()
 
   return {
+    isAdmin,
+    hasAdmin: ableAdmin !== undefined,
     users: (await ownHouseholdUsers()).map(({ id, name, role }) => ({
       id,
       name,
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index e49843789895e2ea1f8bc71b330eb17054ccaeeb..644630ec4e058bd5b46a936245f97b367b0f057b 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -4,22 +4,25 @@ import { DatabaseError } from 'pg'
 import 'server-only'
 import { AccessDenied, requireUser } from './check'
 import { countries } from './countries'
+import { SILENCE_TIME } from './request-outcome'
 import {
   allOrNothing,
   CannotCarryOut,
   isAble,
   isId,
+  makeWay,
   propose,
   Refusal,
   tryDelete,
   writePeopleEvent,
+  type NewRequest,
   type Proposed,
   type Request,
   type RequestDetail,
   type Trx,
 } from './requests'
 import { allowReset } from './reset'
-import { ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
+import { ableAdmins, ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { carryOutHandOver, switchOff } from './succession'
 import { cleanName, cleanUsername } from './username'
@@ -31,6 +34,7 @@ export const steps: Record<string, Step> = {
   user_add: addUser,
   user_off: (...of) => switchOff(...of),
   user_on: switchOn,
+  role_take: takeRole,
   household_join: joinHousehold,
   taxpayer_hand_over: (...of) => carryOutHandOver(...of),
   household_delete: deleteHousehold,
@@ -57,7 +61,7 @@ export async function otherUser(trx: Trx, typed: string, self: string) {
       .selectFrom('users')
       .innerJoin('households', 'households.id', 'household_id')
       .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
-      .select(['successor_user_id', 'switched_off_at', isAble.as('able')])
+      .select(['role', 'successor_user_id', 'switched_off_at', isAble.as('able')])
       .where('username', '=', username)
       .executeTakeFirst())
   if (!found) throw new Refusal('users.notFound')
@@ -65,6 +69,22 @@ export async function otherUser(trx: Trx, typed: string, self: string) {
   return found
 }
 
+/**
+ * The user a step is about, with the able admins of their household. Both rows are held, the user's first, so neither the
+ * role, the household nor the admins change before the commit.
+ */
+async function subjectOf(trx: Trx, typed: string, proposer: string) {
+  const { id } = await otherUser(trx, typed, proposer)
+  await trx.selectFrom('users').select('id').where('id', '=', id).forNoKeyUpdate().execute()
+  // Again: before the row was held it could still change.
+  const user = await otherUser(trx, typed, proposer)
+  await lockHousehold(trx, user.household_id)
+  const related = await approversOf(trx, id)
+  // Whether the name exists is not told to somebody who has nothing to do with the user.
+  if (!related.includes(proposer) && user.successor_user_id !== proposer) throw new Refusal('users.notFound')
+  return { ...user, related, admins: await ableAdmins(trx, user.household_id) }
+}
+
 /** The household of a user, as it is now. */
 export const householdOf = (trx: Trx, user: string) =>
   trx
@@ -85,9 +105,14 @@ export async function proposeUser(displayName: string, typed: string): Promise<P
     const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
     if (taken) throw new Refusal('users.usernameTaken')
     const { id: household, name } = await householdOf(trx, proposer)
+    await lockHousehold(trx, household)
+    const admins = await ableAdmins(trx, household)
+    const adminDecides = admins.length > 0
+    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
+    if (adminDecides) await makeWay('user_add', username, proposer, trx, true)
     const detail = { person, username, household: name }
-    const asked = await approversOf(trx, proposer)
-    return propose({ kind: 'user_add', proposer, household, detail, once: username, asked }, trx)
+    const asked = adminDecides ? [] : (await ableUsersOf(trx, household)).map(({ id }) => id)
+    return propose({ kind: 'user_add', proposer, household, detail, once: username, asked, adminDecides }, trx)
   })
 }
 
@@ -105,21 +130,84 @@ async function addUser({ proposer_user_id, household_id, detail }: Request, trx:
   await writePeopleEvent(trx, { kind: 'user_added', actor, subject: id, detail: { household: household_id } })
 }
 
-/** Proposes to switch a user off, or on again. For a person related to them, or the successor they named. */
+/**
+ * `propose` for a step that the person can object to. An objection holds for 60 days. It is looked for after the request is
+ * stored, because storing waits for an objection that ends the request before this one at the same moment.
+ */
+async function proposeAgainst(input: NewRequest & { subject: string }, trx: Trx) {
+  const proposed = await propose(input, trx)
+  const objected = await trx
+    .selectFrom('access_requests')
+    .select('id')
+    .where('kind', '=', input.kind)
+    .where('subject_user_id', '=', input.subject)
+    // Not by the outcome: one whose proposer was switched off meanwhile ends as `lapsed`, and the objection holds.
+    .where('objected_at', 'is not', null)
+    .where('outcome', '<>', 'done')
+    .where('closed_at', '>', new Date(Date.now() - SILENCE_TIME))
+    .executeTakeFirst()
+  if (objected) throw new Refusal('users.objectedLately')
+  return proposed
+}
+
+/**
+ * Switches a user off, or on again. An able admin of the household does it alone to a member; about an admin, and where no
+ * admin can act, a person related to the user or the successor they named proposes it. Related people are asked about
+ * switching off, the household's own users about switching on.
+ */
 export async function proposeSwitch(typed: string, to: 'off' | 'on'): Promise<Proposed> {
   const { id: proposer } = await requireUser()
   return allOrNothing('switching a user', async (trx) => {
-    const { id: subject, person, username, ...user } = await otherUser(trx, typed, proposer)
-    const asked = await approversOf(trx, subject)
-    // Whether the name exists is not told to somebody who has nothing to do with the user.
-    if (!asked.includes(proposer) && user.successor_user_id !== proposer) throw new Refusal('users.notFound')
+    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
     if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
+    const adminDecides = user.role !== 'admin' && admins.length > 0
+    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
+    if (adminDecides) await makeWay(`user_${to}`, subject, proposer, trx, true)
+    const detail = { person, username, household: user.household }
+    const about = { subject, household: user.household_id, detail, once: subject }
+    if (to === 'off')
+      return proposeAgainst(
+        { kind: 'user_off', proposer, ...about, asked: adminDecides ? [] : related, adminDecides },
+        trx
+      )
+
+    // Who comes back into a household is for its own users alone. One who is the only one of them does it at once.
+    const own = (await ableUsersOf(trx, user.household_id)).map(({ id }) => id)
+    if (own.length === 0) throw new AccessDenied('nobody of the household can agree')
+    return propose({ kind: 'user_on', proposer, ...about, asked: adminDecides ? [] : own, adminDecides }, trx)
+  })
+}
+
+/** Proposes to make an admin a member who manages. For a person related to them, or the successor they named. */
+export async function proposeRoleTake(typed: string): Promise<Proposed> {
+  const { id: proposer } = await requireUser()
+  return allOrNothing('taking the admin role', async (trx) => {
+    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
+    if (user.role !== 'admin' || user.switched_off_at) throw new Refusal('users.notAdmin')
+    if (admins.length === 1 && admins[0] === subject) throw new Refusal('role.lastAdmin')
     const detail = { person, username, household: user.household }
     const about = { subject, household: user.household_id, detail, once: subject }
-    return propose({ kind: `user_${to}`, proposer, ...about, asked }, trx)
+    return proposeAgainst({ kind: 'role_take', proposer, ...about, asked: related }, trx)
   })
 }
 
+async function takeRole({ subject_user_id, household_id }: Request, trx: Trx, actor: string | null) {
+  const [subject, household] = [subject_user_id!, household_id!]
+  const user = await trx
+    .selectFrom('users')
+    .select('id')
+    .where('id', '=', subject)
+    .where('household_id', '=', household)
+    .where('role', '=', 'admin')
+    .forNoKeyUpdate()
+    .executeTakeFirst()
+  await lockHousehold(trx, household)
+  const others = (await ableAdmins(trx, household)).filter((id) => id !== subject)
+  if (!user || others.length === 0) throw new CannotCarryOut('no admin of the household, or its only one')
+  await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
+  await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
+}
+
 async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx, actor: string | null) {
   const user = await trx
     .updateTable('users')
@@ -147,6 +235,12 @@ async function leavesNoAdmin(trx: Trx, user: string, household: string) {
 async function move(trx: Trx, user: string, household: string, role: Role, actor: string | null) {
   const { id: from } = await householdOf(trx, user)
   await trx.updateTable('users').set({ household_id: household, role }).where('id', '=', user).execute()
+  // Nobody brings somebody into a household they have left: `added_by` is set until the user has set up.
+  await trx
+    .updateTable('users')
+    .set({ setup_code_hash: null, setup_code_expires_at: null })
+    .where('added_by', '=', user)
+    .execute()
   await trx
     .updateTable('taxpayers')
     .set({ household_id: household })
@@ -183,7 +277,7 @@ export async function startHousehold(typed: string, country: string) {
   })
 }
 
-/** Asks to join the household of the user whose name was typed. */
+/** Asks to join the household of the user whose name was typed. Its admins let the user in, or its users where none can act. */
 export async function proposeJoin(typed: string): Promise<Proposed> {
   const { id: proposer } = await requireUser()
   return allOrNothing('joining a household', async (trx) => {
@@ -194,10 +288,13 @@ export async function proposeJoin(typed: string): Promise<Proposed> {
     // Without the lock, only to refuse early: `joinHousehold` counts again under it.
     if (await leavesNoAdmin(trx, proposer, own)) throw new Refusal('role.lastAdmin')
     const detail = { username: there.username, household: there.household }
+    await lockHousehold(trx, there.household_id)
+    const admins = await ableAdmins(trx, there.household_id)
+    const adminDecides = admins.length > 0
     // Whoever joins reads the household's books, so nobody of a related household is asked.
-    const asked = (await ableUsersOf(trx, there.household_id)).map(({ id }) => id)
+    const asked = adminDecides ? admins : (await ableUsersOf(trx, there.household_id)).map(({ id }) => id)
     const about = { household: there.household_id, detail, once: proposer }
-    return propose({ kind: 'household_join', proposer, ...about, asked }, trx)
+    return propose({ kind: 'household_join', proposer, ...about, asked, adminDecides }, trx)
   })
 }
 
@@ -249,13 +346,14 @@ async function deleteHousehold({ household_id }: Request, trx: Trx, actor: strin
   await writePeopleEvent(trx, { kind: 'household_deleted', actor, detail: { household: there.id } })
 }
 
-/** The users whom the signed-in user added and who have never been in. */
+/** The users of the household who have never been in: those the signed-in user added, and for an admin all of them. */
 export async function newUsers() {
-  const { id } = await requireUser()
+  const { id, householdId, role } = await requireUser()
   return db
     .selectFrom('users')
     .select(['id', 'username', 'display_name as name'])
-    .where('added_by', '=', id)
+    .where('household_id', '=', householdId)
+    .where('added_by', role === 'admin' ? 'is not' : '=', role === 'admin' ? null : id)
     .where('switched_off_at', 'is', null)
     .orderBy('display_name')
     .execute()
@@ -268,14 +366,24 @@ export async function makeSetupCode(id: string) {
   const code = newSetupCode()
   await allOrNothing('making a setup code', async (trx) => {
     const user = await trx
-      .updateTable('users')
-      .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
+      .selectFrom('users')
+      .select(['id', 'household_id', 'added_by'])
       .where('id', '=', id)
-      .where('added_by', '=', actor)
+      .where('added_by', 'is not', null)
       .where('switched_off_at', 'is', null)
-      .returning('id')
+      .forNoKeyUpdate()
       .executeTakeFirst()
-    if (!user) throw new AccessDenied('not a new user of theirs')
+    if (!user) throw new AccessDenied('not a new user')
+    await lockHousehold(trx, user.household_id)
+    // Read under the lock, so whoever added the user and moves away at this moment is no longer among them.
+    const maker = (await ableUsersOf(trx, user.household_id)).find((able) => able.id === actor)
+    if (!maker || (user.added_by !== actor && maker.role !== 'admin'))
+      throw new AccessDenied('not of the household, or neither its admin nor the one who added the user')
+    await trx
+      .updateTable('users')
+      .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
+      .where('id', '=', user.id)
+      .execute()
     await writePeopleEvent(trx, { kind: 'setup_code_made', actor, subject: user.id })
   })
   return code
````

- [ ] **Step 4: Run the tests to verify they pass**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/request-kinds.test.ts`, `npm test -- src/modules/access/requests.test.ts`, `npm test -- src/modules/access/people-actions.test.ts`, `npm test -- src/modules/access/people-pages.test.tsx`, `npm test -- src/modules/access/succession.test.ts`, `npm test -- src/modules/books/visible.test.ts`
Expected: PASS. Then `npm run test:e2e -- people.spec focus.spec`. Expected: PASS.

Then `npm run typecheck`, and `npx eslint` and `npx prettier --check` on the files of this task. Expected: nothing found.

- [ ] **Step 5: Commit**

```bash
git add <the files of this task>
git commit -m "feat: an admin adds and switches off members alone, and related people take the role away (#64)"
```

### Task 3: The reset of a sign-in

**Files:**

- Modify: `messages/en/account.json`
- Modify: `messages/id/account.json`
- Modify: `messages/zh/account.json`
- Modify: `src/app/(auth)/sign-in/reset/page.tsx`
- Modify: `src/modules/access/credentials.ts`
- Modify: `src/modules/access/reset.ts`
- Modify: `src/modules/access/succession.ts`
- Test: `src/modules/access/reset-pages.test.tsx`
- Test: `src/modules/access/reset.test.ts`
- Test: `tests/e2e/reset.spec.ts`

**Interfaces:**

- Depends: 1
- Model: standard
- Consumes: from Task 1 `ableAdmins` and `NewRequest.adminDecides`.
- Produces: `endResetsOf(trx: Trx, user: string, outcome: Outcome, actor: string | null): Promise<void>` in `credentials.ts`; `DeviceReset` has `refused` without `from`.

An admin answers a member's reset, every reset waits 7 days, and switching a user off ends theirs. `endResetsOf` is what `setCredentials` did already, now also used by `switchOff`.

- [ ] **Step 1: Write the failing tests**

```bash
awk '/^````diff tests$/{f=1;next} /^````$/{f=0} f' <this task's brief> > tests.patch
git apply --3way tests.patch && rm tests.patch && git reset -q
```

````diff tests
diff --git a/src/modules/access/reset-pages.test.tsx b/src/modules/access/reset-pages.test.tsx
index a553057b7cbcbe2b9d988810d93a2e5c0a2b4c07..6845ca675d402bc6f5c87ec434f91fbf07d7b1d2 100644
--- a/src/modules/access/reset-pages.test.tsx
+++ b/src/modules/access/reset-pages.test.tsx
@@ -86,7 +86,7 @@ test('with a request, and for a name nobody has, it shows the code and the butto
   for (const name of ['budi', 'nobody']) {
     const token = await askFromNew(name)
     const page = await pageOn(token)
-    expect(page).toContain(`tell them this code: ${codeOf(token)}. When they have approved`)
+    expect(page).toContain(`tell them this code: ${codeOf(token)}. When it is approved`)
     expect(page).toContain('Start again')
     expect(page).not.toContain('name="username"')
   }
@@ -122,12 +122,11 @@ test('once it can be used it shows the form with a key of its own', async () =>
   expect(keyOf(await pageOn(token))).not.toBe(keyOf(page))
 })
 
-test('a refused one tells the day of the last resort, then that it is there, and at last that it ended', async () => {
+test('a refused one sends to who runs the server, then says it was not approved, and at last that it ended', async () => {
   const token = await askFromNew()
   await as(siti, () => refuse(budi))
-  vi.stubEnv('TZ', 'UTC')
-  expect(await pageOn(token)).toMatch(
-    /Somebody refused this request\. From \w+ \d+, \d{4} at .* \(UTC\) the person who/
+  expect(await pageOn(token)).toContain(
+    'Somebody refused this request. The person who runs the server can help you back in.'
   )
   await ageResets(14)
   expect(await pageOn(token)).toContain('This request was not approved within 14 days.')
diff --git a/src/modules/access/reset.test.ts b/src/modules/access/reset.test.ts
index 82d0b7ea0031c667fa9d2071f0aa9f07cfe8ae8a..178a7c1bd3cd57f17d2b5d29ec90c836312bbb3b 100644
--- a/src/modules/access/reset.test.ts
+++ b/src/modules/access/reset.test.ts
@@ -1,15 +1,16 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { randomBytes } from 'node:crypto'
-import { afterEach, beforeEach, expect, test, vi } from 'vitest'
+import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
 import { hashPassword } from './password'
 import { answerRequest } from './people-actions'
 import { resetsToAnswer } from './people-data'
-import { openRequests } from './requests'
+import { openRequests, type Request } from './requests'
 import { codeOf, deviceReset } from './reset'
 import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
 import { currentUser } from './session'
 import { hashSetupCode } from './setup-code'
+import { switchOff } from './succession'
 import {
   addAbleUser,
   addHousehold,
@@ -254,13 +255,17 @@ test('a signed-in user asks for themself, and stays signed in', async () => {
   expect(await currentUser()).toMatchObject({ id: budi })
 })
 
-test('of four related users three codes are enough and two are not, and it works at once', async () => {
+test('of four related users three codes are enough and two are not, and it waits 7 days however many approved', async () => {
   const others = [siti, await addAbleUser(household), await addAbleUser(household), await addAbleUser(household)]
   const device = await askFromNew()
   for (const user of others.slice(0, 2)) expect(await approve(user, device.code)).toEqual(ok)
   expect(await stateOn(device)).toBe('open')
   expect(await approve(others[2], device.code)).toEqual(ok)
-  expect(await stateOn(device)).toBe('usable')
+  expect(await stateOn(device)).toBe('waits')
+  expect(await finish(device)).toEqual(refused('ended'))
+  await ageResets(6.99)
+  expect(await stateOn(device)).toBe('waits')
+  await ageResets(0.02)
   expect(await events('reset_approved')).toEqual([['reset_approved', null, budi]])
   await finished(device)
 })
@@ -291,21 +296,85 @@ test('one approval waits 7 days also when three were asked and two stayed silent
   expect(await stateOn(device)).toBe('waits')
 })
 
-test('two approvals of two work at once, but not when one of the two was switched off since', async () => {
-  const joko = await addAbleUser(household)
-  const device = await askFromNew()
-  await approve(siti, device.code)
-  await approve(joko, device.code)
-  expect(await stateOn(device)).toBe('usable')
+describe('the reset of a member, where an admin can act', () => {
+  let joko: string
+  beforeEach(async () => {
+    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
+    joko = await addAbleUser(household)
+    // None of these is asked: no admin, one who cannot sign in, and one of a related household.
+    await addAbleUser(household, { role: 'manager' })
+    await addUser(household)
+    await addAbleUser(await addHousehold(household))
+  })
+  const request = () =>
+    db.selectFrom('access_requests').selectAll().orderBy('created_at', 'desc').executeTakeFirstOrThrow()
 
-  await db.updateTable('access_resets').set({ ended_at: new Date() }).execute()
-  const wati = await addAbleUser(household)
-  const next = await askFromNew()
-  await approve(siti, next.code)
-  await approve(joko, next.code)
-  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', 'in', [joko, wati]).execute()
-  await ageResets(14)
-  expect(await stateOn(next)).toBe('waits')
+  test('only the admins of the household are asked, and one of them is enough, after 7 days', async () => {
+    const device = await askFromNew()
+    const asked = await db.selectFrom('access_request_people').select('user_id').execute()
+    expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko].sort())
+    expect(await request()).toMatchObject({ admin_decides: true, household_id: null })
+    await approve(joko, device.code)
+    expect(await stateOn(device)).toBe('waits')
+    await ageResets(6.99)
+    expect(await finish(device)).toEqual(refused('ended'))
+    await ageResets(0.02)
+    await finished(device)
+  })
+
+  test('one refusal ends it, and unanswered it lapses after 14 days', async () => {
+    const device = await askFromNew()
+    await refuse(siti)
+    expect(await stateOn(device)).toBe('refused')
+    const next = await askFromNew()
+    await ageResets(14)
+    expect(await stateOn(next)).toBe('unanswered')
+  })
+
+  test('an admin who has lost the role lets nobody in, and with none left it lapses', async () => {
+    const device = await askFromNew()
+    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
+    await approve(siti, device.code)
+    expect(await stateOn(device)).toBe('open')
+    await db.updateTable('users').set({ role: 'reader' }).where('id', '=', joko).execute()
+    await approve(joko, device.code)
+    expect((await request()).outcome).toBe('lapsed')
+    expect(await finish(device)).toEqual(refused('ended'))
+  })
+
+  test('the member stops one that an admin asked in their name and approved', async () => {
+    const device = await askFromNew()
+    await approve(siti, device.code)
+    expect(await isWarned()).toBe(true)
+    await stop()
+    await ageResets(7)
+    expect(await finish(device)).toEqual(refused('ended'))
+  })
+
+  test('switching the member off ends one that waits and one that is open, also when they are switched on again', async () => {
+    // Something is kept for them, so they are not deleted.
+    await db.updateTable('users').set({ added_by: budi }).where('id', '=', joko).execute()
+    const waiting = await askFromNew()
+    await approve(siti, waiting.code)
+    const open = await askFromNew()
+    await db.transaction().execute((trx) => switchOff({ subject_user_id: budi } as Request, trx, siti))
+    await db.updateTable('users').set({ switched_off_at: null }).where('id', '=', budi).execute()
+    expect((await outcomes()).filter((outcome) => outcome === 'lapsed')).toHaveLength(1)
+    await ageResets(7)
+    for (const device of [waiting, open]) {
+      expect(await stateOn(device)).toBe('ended')
+      expect(await finish(device)).toEqual(refused('ended'))
+    }
+    expect(await isWarned()).toBe(false)
+  })
+})
+
+test('the reset of an admin asks the related people, not the other admins alone', async () => {
+  const joko = await addAbleUser(household, { role: 'reader' })
+  await askFromNew()
+  const asked = await db.selectFrom('access_request_people').select('user_id').execute()
+  expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko].sort())
+  expect(await db.selectFrom('access_requests').select('admin_decides').execute()).toEqual([{ admin_decides: false }])
 })
 
 test('approved by one and first opened on day 40, it is usable from day 47', async () => {
@@ -484,14 +553,12 @@ test('with nobody signed in, the page itself settles what is due', async () => {
   expect(await stateOn(device)).toBe('ended')
 })
 
-test('a refused one tells the day of the last resort, and from day 14 that it is there', async () => {
+test('a refused one says so until day 14, and from then on that it was not approved', async () => {
   const device = await askFromNew()
   await refuse(siti)
   await ageResets(5)
   on(device)
-  const state = await deviceReset()
-  if (state.state !== 'refused') throw new Error(state.state)
-  expect((state.from.getTime() - Date.now()) / 86_400_000).toBeCloseTo(9, 2)
+  expect(await deviceReset()).toEqual({ state: 'refused' })
   await ageResets(10)
   expect(await stateOn(device)).toBe('unanswered')
   await ageResets(28)
@@ -508,6 +575,7 @@ test('finishing needs the cookie, works once and within 7 days, and ends whateve
   const second = await askFromNew()
   const third = await askFromNew()
   for (const user of [siti, joko]) for (const { code } of [first, second]) await approve(user, code)
+  await ageResets(7)
   await signInAs(budi)
   const old = cookieOf('session')!.value
   await db.insertInto('sign_in_attempts').values({ user_id: budi, address: 'unknown', attempts: 5 }).execute()
diff --git a/tests/e2e/reset.spec.ts b/tests/e2e/reset.spec.ts
index 169f0da95096addd51e4c7faef76acc91fc2fbfd..64c1005c601ce3e14836b8863d579c87ebefb44e 100644
--- a/tests/e2e/reset.spec.ts
+++ b/tests/e2e/reset.spec.ts
@@ -33,8 +33,8 @@ async function ask(page: Page, username: string) {
   return told.match(CODE)![0]
 }
 
-test('a user gets back in with the approval of another one, after the days of waiting', async ({ page, browser }) => {
-  const budi = await createUser()
+test('a member gets back in with the approval of an admin, after the days of waiting', async ({ page, browser }) => {
+  const budi = await createUser({ role: 'reader' })
   const old = { ...budi, ...(await setUpAndSignIn(page, budi)) }
   const siti = await createUser({ household: budi.household })
   const theirs = await (await browser.newContext()).newPage()
@@ -59,7 +59,7 @@ test('a user gets back in with the approval of another one, after the days of wa
 
   await locked.reload()
   const zone = process.env.TZ || 'UTC'
-  await expect(locked.getByText('Disetujui oleh satu orang.')).toContainText(`(${zone})`)
+  await expect(locked.getByText('Sudah disetujui.')).toContainText(`(${zone})`)
   await page.goto('/')
   await expect(notice(page)).toBeVisible()
   // Until the new one is set the old sign-in works.
````

- [ ] **Step 2: Run them to verify they fail**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/reset.test.ts`, `npm test -- src/modules/access/reset-pages.test.tsx`
Expected: FAIL, among others with `expected 'usable' to be 'waits'`.

- [ ] **Step 3: Write the code**

```bash
awk '/^````diff code$/{f=1;next} /^````$/{f=0} f' <this task's brief> > code.patch
git apply --3way code.patch && rm code.patch && git reset -q
```

````diff code
diff --git a/messages/en/account.json b/messages/en/account.json
index 2e35b185e35e984f621709bb0f4a0c60ab7b21d9..c9b22cd65471b42aa924c2e64d2923b55a2b1416 100644
--- a/messages/en/account.json
+++ b/messages/en/account.json
@@ -4,14 +4,14 @@
     "title": "Ask to get back in",
     "ask": "Ask",
     "nobody": "There is nobody who can approve. Ask the person who runs the server.",
-    "tell": "Talk to the other people who use this app and tell them this code: {code}. When they have approved, open this page again on this device.",
-    "tooMany": "Too many requests are open for this name. Ask somebody of your household to refuse them, then try again.",
-    "wait": "One person approved. You can set a new password from {date}. Open this page again on this device.",
+    "tell": "Talk to an admin of your household, or to the other people who use this app, and tell them this code: {code}. When it is approved, open this page again on this device.",
+    "tooMany": "Too many requests are open for this name. Ask an admin of your household, or the other people who use this app, to refuse them, then try again.",
+    "wait": "It is approved. You can set a new password from {date}. Open this page again on this device. If it is urgent, the person who runs the server can help you now.",
     "aboutYou": "Somebody has asked for a new password for your account. If it was not you, stop it.",
     "again": "Start again",
     "ended": "This request has ended.",
     "unanswered": "This request was not approved within 14 days. The person who runs the server can now help you back in.",
-    "refused": "Somebody refused this request. From {date} the person who runs the server can help you back in.",
+    "refused": "Somebody refused this request. The person who runs the server can help you back in.",
     "codeWrong": "Wrong code. Ask the person themselves.",
     "code": "The code the person told you",
     "notice": "Somebody has asked to get into your account from another device. If it was not you, stop it.",
diff --git a/messages/id/account.json b/messages/id/account.json
index cbb17bf69967c7162244c19b79a16a9d820577b2..e24185e7a35aeddf03ecca3cec62b0a077537116 100644
--- a/messages/id/account.json
+++ b/messages/id/account.json
@@ -4,14 +4,14 @@
     "title": "Minta masuk kembali",
     "ask": "Minta",
     "nobody": "Tidak ada orang yang dapat menyetujui. Hubungi orang yang mengurus server.",
-    "tell": "Bicaralah langsung dengan orang lain yang memakai aplikasi ini dan sebutkan kode ini: {code}. Setelah mereka menyetujui, buka halaman ini lagi di perangkat ini.",
-    "tooMany": "Terlalu banyak permintaan untuk nama ini. Minta seseorang di rumah tangga Anda menolaknya, lalu coba lagi.",
-    "wait": "Disetujui oleh satu orang. Anda dapat membuat kata sandi baru mulai {date}. Buka halaman ini lagi di perangkat ini.",
+    "tell": "Bicaralah langsung dengan admin rumah tangga Anda, atau dengan orang lain yang memakai aplikasi ini, dan sebutkan kode ini: {code}. Setelah disetujui, buka halaman ini lagi di perangkat ini.",
+    "tooMany": "Terlalu banyak permintaan untuk nama ini. Minta admin rumah tangga Anda, atau orang lain yang memakai aplikasi ini, menolaknya, lalu coba lagi.",
+    "wait": "Sudah disetujui. Anda dapat membuat kata sandi baru mulai {date}. Buka halaman ini lagi di perangkat ini. Jika mendesak, orang yang mengurus server dapat membantu Anda sekarang.",
     "aboutYou": "Ada yang meminta kata sandi baru untuk akun Anda. Jika bukan Anda, hentikan.",
     "again": "Mulai lagi",
     "ended": "Permintaan ini sudah berakhir.",
     "unanswered": "Permintaan ini tidak disetujui dalam 14 hari. Orang yang mengurus server sekarang dapat membantu Anda masuk kembali.",
-    "refused": "Ada yang menolak permintaan ini. Mulai {date}, orang yang mengurus server dapat membantu Anda masuk kembali.",
+    "refused": "Ada yang menolak permintaan ini. Orang yang mengurus server dapat membantu Anda masuk kembali.",
     "codeWrong": "Kode salah. Tanyakan langsung kepada orangnya.",
     "code": "Kode yang disebutkan orang itu",
     "notice": "Ada yang meminta masuk ke akun Anda dari perangkat lain. Jika bukan Anda, hentikan.",
diff --git a/messages/zh/account.json b/messages/zh/account.json
index b3df568b797e2f8d8736276e1410015cef8dc74c..fb4f1c7c1a1d9f5dbf1ce0f0b463f2433b158038 100644
--- a/messages/zh/account.json
+++ b/messages/zh/account.json
@@ -4,14 +4,14 @@
     "title": "申请恢复登录",
     "ask": "申请",
     "nobody": "没有可以批准的人。请联系负责服务器的人。",
-    "tell": "请直接联系使用本应用的其他人，并告知此代码：{code}。待他们同意后，请在此设备上重新打开本页面。",
-    "tooMany": "该用户名的申请过多。请让您家庭中的人先拒绝这些申请，然后重试。",
-    "wait": "已有一人同意。您可以从 {date} 起设置新密码。届时请在此设备上重新打开本页面。",
+    "tell": "请直接联系您家庭的管理员或使用本应用的其他人，并告知此代码：{code}。同意后，请在此设备上重新打开本页面。",
+    "tooMany": "该用户名的申请过多。请让您家庭的管理员或使用本应用的其他人先拒绝这些申请，然后重试。",
+    "wait": "已同意。您可以从 {date} 起设置新密码。届时请在此设备上重新打开本页面。如果情况紧急，负责服务器的人现在可以帮助您。",
     "aboutYou": "有人为您的账户申请新密码。如非本人，请立即终止。",
     "again": "重新开始",
     "ended": "此申请已结束。",
     "unanswered": "此申请在 14 天内未获批准。现在负责服务器的人可以帮助您恢复登录。",
-    "refused": "有人拒绝了此申请。自 {date} 起，负责服务器的人可以帮助您恢复登录。",
+    "refused": "有人拒绝了此申请。负责服务器的人可以帮助您恢复登录。",
     "codeWrong": "代码错误。请直接向本人询问。",
     "code": "对方告诉您的代码",
     "notice": "有人从其他设备申请登录您的账户。如非本人，请立即终止。",
diff --git a/src/app/(auth)/sign-in/reset/page.tsx b/src/app/(auth)/sign-in/reset/page.tsx
index 91b5e1583967262e348a80186e9beddf5dc8cdad..e919f69dd163b38ad16789dfbfe06abadda964f4 100644
--- a/src/app/(auth)/sign-in/reset/page.tsx
+++ b/src/app/(auth)/sign-in/reset/page.tsx
@@ -34,8 +34,6 @@ async function textOf(reset: Exclude<DeviceReset, { state: 'none' | 'usable' }>)
       return t('tell', { code: reset.code })
     case 'waits':
       return t('wait', { date: await timeOf(reset.from) })
-    case 'refused':
-      return t('refused', { date: await timeOf(reset.from) })
     default:
       return t(reset.state)
   }
diff --git a/src/modules/access/credentials.ts b/src/modules/access/credentials.ts
index 8b07a229587283c6fb13f4ca872810f1e52712a3..773b2196880df3bac499d877d0698b20008b8a14 100644
--- a/src/modules/access/credentials.ts
+++ b/src/modules/access/credentials.ts
@@ -3,7 +3,8 @@ import { sql, type Transaction } from 'kysely'
 import QRCode from 'qrcode'
 import 'server-only'
 import { isPasswordLength, oneSpelling } from './password'
-import { closeOpen } from './requests'
+import type { Outcome } from './request-outcome'
+import { closeOpen, type Trx } from './requests'
 import { seal } from './secret-box'
 import { createSession } from './session'
 import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'
@@ -58,7 +59,13 @@ export async function setCredentials(
     .execute()
   await trx.deleteFrom('sessions').where('user_id', '=', user).execute()
   await trx.deleteFrom('sign_in_attempts').where('user_id', '=', user).execute()
-  await closeOpen(trx, { kind: 'sign_in_reset', subject: user }, 'withdrawn', user)
+  await endResetsOf(trx, user, 'withdrawn', user)
+  return createSession(trx, user)
+}
+
+/** Ends every reset of the user's sign-in, and closes those that are open. The caller holds the user's row. */
+export async function endResetsOf(trx: Trx, user: string, outcome: Outcome, actor: string | null) {
+  await closeOpen(trx, { kind: 'sign_in_reset', subject: user }, outcome, actor)
   await trx
     .updateTable('access_resets')
     .set({ ended_at: sql`now()` })
@@ -67,5 +74,4 @@ export async function setCredentials(
       eb.selectFrom('access_requests').select('id').where('subject_user_id', '=', user)
     )
     .execute()
-  return createSession(trx, user)
 }
diff --git a/src/modules/access/reset.ts b/src/modules/access/reset.ts
index eff9132eac71c25d4ba41885975a2b483888157c..8f222ebc251dff61cd03ef45b9b2e61da5ff04fd 100644
--- a/src/modules/access/reset.ts
+++ b/src/modules/access/reset.ts
@@ -8,18 +8,8 @@ import { readNewKey, readNewPassword, setCredentials } from './credentials'
 import { writeEvent } from './events'
 import { hashPassword } from './password'
 import { approversOf } from './request-kinds'
-import {
-  allOrNothing,
-  answer,
-  closeOpen,
-  isAble,
-  isId,
-  openRequest,
-  Refusal,
-  settle,
-  type Request,
-  type Trx,
-} from './requests'
+import { allOrNothing, answer, closeOpen, isId, openRequest, Refusal, settle, type Request, type Trx } from './requests'
+import { ableAdmins, lockHousehold } from './roles'
 import { hashToken, setSignedInCookies } from './session'
 import { sessionCookieOptions } from './session-cookie'
 import { hashSetupCode, LETTERS } from './setup-code'
@@ -34,7 +24,7 @@ const COOKIE_AGE = 60 * 24 * 60 * 60
 // For a query on `access_resets` joined with `access_requests`. Whether the user is switched off is asked beside them.
 const isUsable = sql<boolean>`(access_resets.ended_at is null and access_requests.outcome = 'done'
   and access_resets.usable_from <= now() and access_resets.usable_from >= now() - interval '7 days')`
-/** The reset can still lead to a new sign-in, by itself or through the administrator's command. */
+/** The reset can still lead to a new sign-in, or ended without an approval so lately that both sides are still told of it. */
 export const isAlive = sql<boolean>`(access_resets.ended_at is null and (
   access_requests.closed_at is null
   or (access_requests.outcome = 'done' and access_resets.usable_from >= now() - interval '7 days')
@@ -104,7 +94,7 @@ export async function ask(typed: string) {
 async function askFor(trx: Trx, username: string, token: string, own: string | null) {
   const user = await trx
     .selectFrom('users')
-    .select(['id', 'display_name as person'])
+    .select(['id', 'display_name as person', 'role', 'household_id'])
     .where('username', '=', username)
     .where('switched_off_at', 'is', null)
     // Set while a user who was added has never been in.
@@ -112,7 +102,10 @@ async function askFor(trx: Trx, username: string, token: string, own: string | n
     .forNoKeyUpdate()
     .executeTakeFirst()
   if (!user) return
-  const asked = await approversOf(trx, user.id)
+  await lockHousehold(trx, user.household_id)
+  const admins = await ableAdmins(trx, user.household_id)
+  const adminDecides = user.role !== 'admin' && admins.length > 0
+  const asked = adminDecides ? admins : await approversOf(trx, user.id)
   if (asked.length === 0) throw new Refusal('reset.nobody')
 
   if (own) await withdrawOwn(trx, own, user.id)
@@ -126,7 +119,7 @@ async function askFor(trx: Trx, username: string, token: string, own: string | n
   if (open.length >= MOST_OPEN) throw new Refusal('reset.tooMany')
 
   const detail = { person: user.person, username }
-  const { id } = await openRequest({ kind: KIND, proposer: null, subject: user.id, detail, asked }, trx)
+  const { id } = await openRequest({ kind: KIND, proposer: null, subject: user.id, detail, asked, adminDecides }, trx)
   await trx
     .insertInto('access_resets')
     .values({ request_id: id, token_hash: hashToken(token), code_hash: hashSetupCode(codeOf(token)) })
@@ -142,9 +135,9 @@ export async function forget() {
 }
 
 export type DeviceReset =
-  | { state: 'none' | 'ended' | 'unanswered' }
+  | { state: 'none' | 'ended' | 'unanswered' | 'refused' }
   | { state: 'open'; code: string }
-  | { state: 'waits' | 'refused'; from: Date }
+  | { state: 'waits'; from: Date }
   | { state: 'usable'; username: string }
 
 /** How the reset of this device stands. */
@@ -157,10 +150,7 @@ export async function deviceReset(): Promise<DeviceReset> {
     .leftJoin('users', (join) => join.onRef('users.id', '=', 'subject_user_id').on('users.switched_off_at', 'is', null))
     .where('token_hash', '=', hashToken(token))
     .select(['username', 'outcome', 'usable_from', isAlive.as('alive'), isUsable.as('usable')])
-    .select([
-      sql<Date>`access_requests.created_at + interval '14 days'`.as('answered_by'),
-      sql<boolean>`access_requests.created_at > now() - interval '14 days'`.as('young'),
-    ])
+    .select(sql<boolean>`access_requests.created_at > now() - interval '14 days'`.as('young'))
     .executeTakeFirst()
 
   // Nothing says whether the name exists: the code that leads nowhere is shown like any other.
@@ -170,23 +160,17 @@ export async function deviceReset(): Promise<DeviceReset> {
   if (found.usable) return { state: 'usable', username: found.username }
   if (found.outcome === 'done') return { state: 'waits', from: found.usable_from! }
   if (!found.young) return { state: 'unanswered' }
-  return found.outcome === 'refused' ? { state: 'refused', from: found.answered_by } : { state: 'ended' }
+  return { state: found.outcome === 'refused' ? 'refused' : 'ended' }
 }
 
-/** The step of the kind. One person alone could have asked in the user's name, so a single approval waits 7 days. */
+/**
+ * The step of the kind. It waits 7 days, however many approved: an admin alone can make approvers, and the user needs the
+ * time to stop a reset that somebody else asked in their name.
+ */
 export async function allowReset({ id, subject_user_id }: Request, trx: Trx) {
-  const approved = await trx
-    .selectFrom('access_request_people')
-    .innerJoin('users', 'users.id', 'user_id')
-    .select('user_id')
-    .where('request_id', '=', id)
-    .where('answer', '=', 'approve')
-    .where(isAble)
-    .execute()
-  const days = approved.length > 1 ? 0 : 7
   await trx
     .updateTable('access_resets')
-    .set({ usable_from: sql`now() + ${days} * interval '1 day'` })
+    .set({ usable_from: sql`now() + interval '7 days'` })
     .where('request_id', '=', id)
     .execute()
   await writeEvent(trx, { kind: 'reset_approved', subject: subject_user_id!, detail: { request: id } })
diff --git a/src/modules/access/succession.ts b/src/modules/access/succession.ts
index 4be0a5e50ff809e77adc2f178ebedc47c4f6714c..51f3f971a0050484d248305a0225e4d7e31e338d 100644
--- a/src/modules/access/succession.ts
+++ b/src/modules/access/succession.ts
@@ -1,6 +1,7 @@
 import { sql } from 'kysely'
 import 'server-only'
 import { AccessDenied, requireUser } from './check'
+import { endResetsOf } from './credentials'
 import { approversOf, householdOf, otherUser } from './request-kinds'
 import {
   allOrNothing,
@@ -44,6 +45,8 @@ export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: s
   const { id: subject, household } = user
   const heir = await heirOf(trx, subject, user.successor_user_id)
   await adminAfter(trx, user, heir, actor)
+  // Or switching off and on again would keep the user from stopping one that waits.
+  await endResetsOf(trx, subject, 'lapsed', actor)
   if (await tryDelete(trx, 'users', subject)) {
     await writePeopleEvent(trx, { kind: 'user_deleted', actor, subject, detail: { household } })
     return
````

- [ ] **Step 4: Run the tests to verify they pass**

Run, each in a command of its own and side by side: `npm test -- src/modules/access/reset.test.ts`, `npm test -- src/modules/access/reset-pages.test.tsx`, `npm test -- src/modules/access/succession.test.ts`, `npm test -- src/modules/access/sign-in.test.ts`, `npm test -- src/modules/access/account.test.ts`
Expected: PASS. Then `npm run test:e2e -- reset.spec`. Expected: PASS.

Then `npm run typecheck`, and `npx eslint` and `npx prettier --check` on the files of this task. Expected: nothing found.

- [ ] **Step 5: Commit**

```bash
git add <the files of this task>
git commit -m "feat: an admin answers a member's reset, and every reset waits 7 days (#64)"
```

### Task 4: The server's command and the guides

**Files:**

- Modify: `README.md`
- Modify: `docs/circuit/sectors/access.md`
- Modify: `docs/development.md`
- Modify: `docs/operations.md`
- Modify: `scripts/admin.ts`
- Test: `scripts/admin.test.ts`

**Interfaces:**

- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `npm run admin -- reset --username <name>` works for every user who is not switched off.

The command loses its two conditions and ends every reset of the user that waits, in the same transaction and with no event besides `admin_reset`.

- [ ] **Step 1: Write the failing tests**

```bash
awk '/^````diff tests$/{f=1;next} /^````$/{f=0} f' <this task's brief> > tests.patch
git apply --3way tests.patch && rm tests.patch && git reset -q
```

````diff tests
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index d07937a3bade9d51fa86d37771454efa71f93add..84b83b0e19539d6ae0a5e67043af3e82b93fa3ac 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -101,7 +101,7 @@ test.each([
   expect(stderr).toContain(reason)
 })
 
-test('reset gives a user alone in the related households a new setup code and ends every session', async () => {
+test('reset gives a user a new setup code at once and ends every session, whoever could approve a reset', async () => {
   const household = await addHousehold()
   const id = await addUser(household, {
     username: 'budi',
@@ -109,9 +109,8 @@ test('reset gives a user alone in the related households a new setup code and en
     totp_secret: Buffer.from('x'),
     totp_last_step: 1,
   })
-  // Neither can sign in, so neither could approve.
-  await addUser(household, { setup_code_hash: Buffer.from('x') })
-  await addUser(household, { password_hash: 'set', switched_off_at: new Date() })
+  await addAbleUser(household)
+  await addAbleUser(await addHousehold(household))
   await signInAs(id)
   await db.insertInto('sign_in_attempts').values({ user_id: id, address: 'unknown', attempts: 5 }).execute()
 
@@ -127,16 +126,10 @@ test('reset gives a user alone in the related households a new setup code and en
   expect(await events()).toEqual([{ kind: 'admin_reset', actor_user_id: null, subject_user_id: id, detail: null }])
 })
 
-test('reset refuses when another user could approve it, for an unknown user and for a switched-off one', async () => {
-  const household = await addHousehold()
-  await addUser(household, { username: 'budi', password_hash: 'set' })
-  await addUser(await addHousehold(household), { password_hash: 'set' })
+test('reset refuses an unknown user and one who is switched off', async () => {
   await addUser(await addHousehold(), { username: 'siti', password_hash: 'set', switched_off_at: new Date() })
   const before = await users()
-
   for (const [username, reason] of [
-    ['budi', '1 other user(s) could approve'],
-    ['budi', 'was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'],
     ['nobody', 'no such user'],
     ['siti', 'switched off'],
   ]) {
@@ -148,96 +141,40 @@ test('reset refuses when another user could approve it, for an unknown user and
   expect(await events()).toEqual([])
 })
 
-let budi: string
-let siti: string
-let joko: string
-
-/** Three users of one household. The requests about Budi are stored as the app leaves them. */
-async function threeUsers() {
+test("reset ends every reset of the user that waits, open or approved, and nobody else's", async () => {
   const household = await addHousehold()
-  budi = await addAbleUser(household, { username: 'budi' })
-  siti = await addAbleUser(household)
-  joko = await addAbleUser(household)
-}
-
-type Stored = { kind?: string; outcome?: string; ended?: boolean; approved?: string; daysAgo: number }
-
-async function addRequest({ kind = 'sign_in_reset', outcome, ended, approved, daysAgo }: Stored) {
-  const made = new Date(Date.now() - daysAgo * 86_400_000)
-  const { id } = await db
-    .insertInto('access_requests')
-    .values({ kind, subject_user_id: budi, created_at: made, outcome, closed_at: outcome && made })
-    .returning('id')
-    .executeTakeFirstOrThrow()
-  const answers = [siti, joko].map((user_id) =>
-    user_id === approved
-      ? { request_id: id, user_id, answer: 'approve', answered_at: made }
-      : { request_id: id, user_id, answer: null, answered_at: null }
+  const budi = await addAbleUser(household, { username: 'budi' })
+  const siti = await addAbleUser(household)
+  const add = async (subject_user_id: string, more: object, usable_from: Date | null) => {
+    const request = { kind: 'sign_in_reset', subject_user_id, ...more }
+    const { id } = await db.insertInto('access_requests').values(request).returning('id').executeTakeFirstOrThrow()
+    const reset = { request_id: id, token_hash: randomBytes(32), code_hash: randomBytes(32), usable_from }
+    await db.insertInto('access_resets').values(reset).execute()
+    return id
+  }
+  const open = await add(budi, {}, null)
+  const approved = await add(budi, { outcome: 'done', closed_at: new Date() }, new Date())
+  const theirs = await add(siti, {}, null)
+  const other = { kind: 'user_off', subject_user_id: budi }
+  const { id: off } = await db.insertInto('access_requests').values(other).returning('id').executeTakeFirstOrThrow()
+
+  expect((await admin('reset', '--username', 'budi')).status).toBe(0)
+  const requests = await db.selectFrom('access_requests').select(['id', 'outcome']).execute()
+  expect(new Map(requests.map(({ id, outcome }) => [id, outcome]))).toEqual(
+    new Map([
+      [open, 'lapsed'],
+      [approved, 'done'],
+      [theirs, null],
+      [off, null],
+    ])
   )
-  await db.insertInto('access_request_people').values(answers).execute()
-  if (kind !== 'sign_in_reset') return
-  const hashes = { token_hash: randomBytes(32), code_hash: randomBytes(32) }
-  const usable_from = outcome === 'done' ? made : null
-  await db
-    .insertInto('access_resets')
-    .values({ request_id: id, ...hashes, usable_from, ended_at: ended ? made : null })
-    .execute()
-}
-
-const resetBudi = async () => (await admin('reset', '--username', 'budi')).status
-
-test.each<[string, Stored[]]>([
-  ['one that nobody answered, not settled yet, on day 14', [{ daysAgo: 14.01 }]],
-  ['one that nobody answered, not settled yet, on day 44', [{ daysAgo: 43.99 }]],
-  ['one that lapsed, on day 15', [{ outcome: 'lapsed', daysAgo: 15 }]],
-  ['one that was refused, on day 14', [{ outcome: 'refused', daysAgo: 14.01 }]],
-  ['one that was approved by one and then refused', [{ outcome: 'refused', approved: 'siti', daysAgo: 20 }]],
-  ['one beside a newer one that is open', [{ outcome: 'lapsed', daysAgo: 20 }, { daysAgo: 1 }]],
-  ['one beside another that was refused', [{ daysAgo: 20 }, { outcome: 'refused', daysAgo: 5 }]],
-])('reset works for %s', async (_, requests) => {
-  await threeUsers()
-  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
-  expect(await resetBudi()).toBe(0)
-  expect(await db.selectFrom('users').select('password_hash').where('id', '=', budi).execute()).toEqual([
-    { password_hash: null },
-  ])
-})
-
-test.each<[string, Stored[]]>([
-  ['one that nobody answered, before day 14', [{ daysAgo: 13.99 }]],
-  ['one that nobody answered, after day 44', [{ daysAgo: 44.01 }]],
-  ['one that lapsed, after day 44', [{ outcome: 'lapsed', daysAgo: 44.01 }]],
-  ['one that was refused, before day 14', [{ outcome: 'refused', daysAgo: 13.99 }]],
-  ['one that ended as approved', [{ outcome: 'done', daysAgo: 20 }]],
-  ['one with an approval, not settled yet', [{ approved: 'siti', daysAgo: 20 }]],
-  ['one that the user stopped while it was open', [{ outcome: 'objected', ended: true, daysAgo: 20 }]],
-  ['one that was refused and that the user then stopped', [{ outcome: 'refused', ended: true, daysAgo: 20 }]],
-  [
-    'one that was approved by one and then withdrawn',
-    [{ outcome: 'withdrawn', ended: true, approved: 'siti', daysAgo: 20 }],
-  ],
-  ['a request to switch the user off', [{ kind: 'user_off', daysAgo: 20 }]],
-])('reset refuses for %s', async (_, requests) => {
-  await threeUsers()
-  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
-  expect(await resetBudi()).toBe(1)
-  expect(await events()).toEqual([])
-})
-
-test.each([
-  ['was switched off since', { switched_off_at: new Date() }],
-  ['has no password any more', { password_hash: null }],
-])('an approval by somebody who %s does not stand in the way of a reset', async (_, changes) => {
-  await threeUsers()
-  await addRequest({ approved: siti, daysAgo: 15 })
-  expect(await resetBudi()).toBe(1)
-  await db.updateTable('users').set(changes).where('id', '=', siti).execute()
-  expect(await resetBudi()).toBe(0)
-})
-
-test('a request about somebody else does not count', async () => {
-  await threeUsers()
-  await addRequest({ daysAgo: 20 })
-  await db.updateTable('access_requests').set({ subject_user_id: siti }).execute()
-  expect(await resetBudi()).toBe(1)
+  const resets = await db.selectFrom('access_resets').select(['request_id', 'ended_at']).execute()
+  expect(new Map(resets.map(({ request_id, ended_at }) => [request_id, ended_at !== null]))).toEqual(
+    new Map([
+      [open, true],
+      [approved, true],
+      [theirs, false],
+    ])
+  )
+  expect((await events()).map(({ kind }) => kind)).toEqual(['admin_reset'])
 })
````

- [ ] **Step 2: Run them to verify they fail**

Run, each in a command of its own and side by side: `npm test -- scripts/admin.test.ts`
Expected: FAIL, with `other user(s) could approve this reset`.

- [ ] **Step 3: Write the code**

```bash
awk '/^````diff code$/{f=1;next} /^````$/{f=0} f' <this task's brief> > code.patch
git apply --3way code.patch && rm code.patch && git reset -q
```

````diff code
diff --git a/README.md b/README.md
index 60bce3b59f79c5702c13f4865f62aca6721417e3..92965e9ff60d739d8a301ddebdb88eda8b93f87e 100644
--- a/README.md
+++ b/README.md
@@ -4,7 +4,7 @@ Treasury is an accounting system for households: each household keeps separate b
 
 ## Parts
 
-- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. Adding a user or switching one off needs the approval of related people; nobody is in charge of everyone.
+- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin adds and switches off its members alone; a step against an admin, and every such step where no admin can act, needs approvals. Nobody is in charge of everyone.
 - **Access**: nobody sees another person's records unless that access was given, action by action.
 - **Books**: a chart of accounts, one journal form, and the balance sheet, profit and loss and cash-flow reports, per taxpayer, with a combined view for the household.
 - **Files**: documents photographed or uploaded and kept with the records they belong to.
diff --git a/docs/development.md b/docs/development.md
index 359697f2bc1c7f95db8edb2e766404d11b1326a5..c0c8a18f838029437d979a62329cee08fd864354 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -41,7 +41,7 @@ How to run treasury for real is in [operations.md](operations.md).
 | `npm run db:migrate` | Applies the migrations the development database does not have |
 | `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
 | `npm run db:reset` | Empties the development database and migrates it again |
-| `npm run admin -- reset --username <name>` | A new setup code for a user, when no user is left who could approve the reset, or when a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days |
+| `npm run admin -- reset --username <name>` | A new setup code for a user, at once, whoever could approve a reset; it ends their sessions and every reset that waits |
 
 - The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
   that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
diff --git a/docs/operations.md b/docs/operations.md
index 445f6ae2f6128837d6ecac1fab18960a1732b30c..37839ab42b87cad34191fee16722eb1b78138729 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -120,15 +120,17 @@ Tailscale account of their own is not in your list: they remove it in their own
 with them and make a new one. Then the user signs in to treasury on another device.
 
 When the authenticator was on the lost phone, their sign-in has to be reset. They ask for that themselves on the page
-`/sign-in/reset`, and the people related to them approve it. When that does not help, this prints a new setup code, and
-ends every sign-in of that user:
+`/sign-in/reset`. An admin of their household approves it; for an admin, and where no admin can act, the people related to
+them do. Then it can be used after 7 days. In an urgent case this prints a new setup code at once, and ends every sign-in of
+that user and every reset of theirs that waits:
 
 ```bash
 ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts reset --username <user name>
 ```
 
-It works when no user is left who could approve the reset, or when a request for it was not approved within 14 days of being
-asked and the user did not stop it, and then for 30 days. Otherwise it refuses.
+It asks nobody and works for every user who is not switched off. Whoever holds the code gets that user's sign-in, so use it
+only when the person asks you themselves in a way you can be sure of, face to face or by a voice you know, and tell them the
+code the same way.
 
 **The page cannot be reached and Tailscale's volume or key is lost.** Nothing of treasury is lost. In this order:
 
diff --git a/scripts/admin.ts b/scripts/admin.ts
index 41e4487fbf85149f29f4acdfdf9a88fe23abe522..6f04931d4969d36a7169086d1086813899d1acef 100644
--- a/scripts/admin.ts
+++ b/scripts/admin.ts
@@ -1,7 +1,6 @@
 // The administrator's command. It does two things only, both written to the audit log: it creates the first household and
-// its first user, and it resets a sign-in when no user is left who could approve that reset, or when a request for it was
-// not approved within 14 days of being asked and the user did not stop it, and then for 30 days. Run it as
-// `npm run admin -- <command>`.
+// its first user, and it resets the sign-in of a user at once, on the administrator's own authority, for the urgent case.
+// Run it as `npm run admin -- <command>`.
 import { parseArgs } from 'node:util'
 import type pg from 'pg'
 import { countries } from '../src/modules/access/countries.ts'
@@ -48,27 +47,6 @@ async function init(client: pg.Client, options: Options) {
   return () => printCode(user, code)
 }
 
-/**
- * Whether a reset of the user was asked 14 to 44 days ago, not approved and not stopped. A request that is still open and
- * has no approval by somebody who can still approve counts as not approved: the app closes it when a page is next opened.
- */
-async function hasUnapprovedReset(client: pg.Client, user: string) {
-  const { rowCount } = await client.query(
-    `select from access_requests request
-     join access_resets reset on reset.request_id = request.id
-     where request.kind = 'sign_in_reset' and request.subject_user_id = $1 and reset.ended_at is null
-       and request.created_at between now() - interval '44 days' and now() - interval '14 days'
-       and (request.outcome in ('refused', 'lapsed') or request.closed_at is null and not exists (
-         select from access_request_people people
-         join users on users.id = people.user_id
-         where people.request_id = request.id and people.answer = 'approve'
-           and users.switched_off_at is null and users.password_hash is not null
-       ))`,
-    [user]
-  )
-  return Boolean(rowCount)
-}
-
 async function reset(client: pg.Client, { username }: Options) {
   if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
   const name = cleanUsername(username)
@@ -76,14 +54,6 @@ async function reset(client: pg.Client, { username }: Options) {
   const [user] = rows
   if (!user) throw new Error('there is no such user')
   if (user.switched_off_at) throw new Error('the user is switched off')
-  const approvers = await client.query('select access_approvers($1)', [user.id])
-  if (approvers.rowCount && !(await hasUnapprovedReset(client, user.id))) {
-    throw new Error(
-      `${approvers.rowCount} other user(s) could approve this reset, so it is not the administrator's. It becomes so when ` +
-        'a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'
-    )
-  }
-
   const code = newSetupCode()
   await client.query(
     `update users set password_hash = null, totp_secret = null, totp_last_step = null,
@@ -93,6 +63,17 @@ async function reset(client: pg.Client, { username }: Options) {
   )
   await client.query('delete from sessions where user_id = $1', [user.id])
   await client.query('delete from sign_in_attempts where user_id = $1', [user.id])
+  // None that waits can be used as well. The requests are held before the resets, as an answer in the app does it.
+  await client.query(
+    `update access_requests set closed_at = now(), outcome = 'lapsed'
+     where kind = 'sign_in_reset' and subject_user_id = $1 and closed_at is null`,
+    [user.id]
+  )
+  await client.query(
+    `update access_resets set ended_at = now()
+     where ended_at is null and request_id in (select id from access_requests where subject_user_id = $1)`,
+    [user.id]
+  )
   await client.query(`insert into access_events (kind, subject_user_id) values ('admin_reset', $1)`, [user.id])
   return () => printCode(name!, code)
 }
````

- [ ] **Step 4: The circuit**

All in `docs/circuit/sectors/access.md`. First, in the ruling that begins "Each household runs itself.", replace `, needs the approval of related people. A step by approval` with `, needs approval: of related people for switching off, resetting the sign-in and taking the admin role away; of the household's own users who can act for adding a member and switching on, where somebody who is alone there does it at once. A step by approval`.

Second, under "How it is built", after the line that begins "Taking the admin role away is the request kind", add: `- Whoever added a user makes their setup code only while both are of the same household; when they leave it, the codes of those who have not set up are cleared. (#64)`.

Third, in `docs/circuit/sectors/access.md`, in the line #63 brought that begins "Each user of a household is an admin, a member who manages or a member who reads only.", replace `only an admin sets roles.` with `only an admin sets roles, and related people take the admin role away by approval.`, and replace its ending `(ruled 2026-12-30, #58, #63; #48)` with `(ruled 2026-12-30, #58, #63, #64; #48)`. Change nothing else there: the other lines of #64 are in the file already.

- [ ] **Step 5: Run the tests to verify they pass**

Run, each in a command of its own and side by side: `npm test -- scripts/admin.test.ts`
Expected: PASS. And `circuit.py check` of the pitcall plugin, whose path the controller gives. Expected: exit 0.

Then `npm run typecheck`, and `npx eslint` and `npx prettier --check` on the files of this task. Expected: nothing found.

- [ ] **Step 6: Commit**

```bash
git add <the files of this task>
git commit -m "feat: the server's command resets a sign-in at once (#64)"
```

## Sweep

### Task 5: Whoever is switched off takes no setup code along

**Files:**

- Modify: `docs/circuit/sectors/access.md`
- Modify: `src/modules/access/credentials.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Modify: `src/modules/access/succession.ts`
- Test: `src/modules/access/request-kinds.test.ts`

**Interfaces:**

- Depends: 2, 3
- Model: standard
- Consumes: `move` from Task 2 (with its fix 32a8dd9), `endResetsOf` and `switchOff` from Task 3.
- Produces: `clearSetupCodes(trx: Trx, household: string): Promise<void>` in `credentials.ts`.

Spec, amendment 7: when a user is switched off, the setup codes of every user of that household who has not set up are cleared, as `move` does when somebody leaves. "Has not set up" means `added_by` is set. An admin who stays makes a new code. The clearing moves from `move` into one function that both use.

- [ ] **Step 1: Write the failing test**

In `src/modules/access/request-kinds.test.ts`, inside `describe('whoever added a user and then leaves the household', …)`:

Give the second admin a name to switch them off by:

```ts
    second = await addAbleUser(household, { username: 'joko' })
```

Below `ways`, add:

```ts
  // An admin alone switches off no other admin, so the one who made the code has lost the role since.
  const switchOffTheMaker = async () => {
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', second).execute()
    await signInAs(budi)
    expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
  }
```

and let the second `test.each` run over the third way too, with its body unchanged:

```ts
  test.each([...ways, ['are switched off', switchOffTheMaker] as const])(
    'takes along a code they made for a user another admin added, when they %s',
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/access/request-kinds.test.ts`
Expected: one failure, "… when they are switched off", at `expect(await finish('siti', code)).toEqual({ ok: false, error: 'invalid' })`: the setup is finished and the test sees the redirect to `/`. Everything else passes.

- [ ] **Step 3: Write the code**

At the end of `src/modules/access/credentials.ts`:

```ts
/**
 * Clears the setup code of every user of the household who has not set up. Whoever leaves it or is switched off may know
 * one, and could finish that setup to get back in. The caller holds the household.
 */
export async function clearSetupCodes(trx: Trx, household: string) {
  await trx
    .updateTable('users')
    .set({ setup_code_hash: null, setup_code_expires_at: null })
    .where('household_id', '=', household)
    .where('added_by', 'is not', null)
    .execute()
}
```

In `move` of `src/modules/access/request-kinds.ts`, replace the comment "Whoever leaves may know the code …" and the statement below it with the line below, and import `clearSetupCodes` from `./credentials`:

```ts
  await clearSetupCodes(trx, from)
```

In `switchOff` of `src/modules/access/succession.ts`, right after `await endResetsOf(trx, subject, 'lapsed', actor)` and so before `tryDelete`, add the line below, and import `clearSetupCodes` beside `endResetsOf`. `adminAfter` above it has locked the household:

```ts
  await clearSetupCodes(trx, household)
```

In `docs/circuit/sectors/access.md`, replace the line "Whoever added a user makes their setup code only while both are of the same household; when they leave it, the codes of those who have not set up are cleared. (#64)" with:

```markdown
- The setup code of a new user is made by whoever added them or by any admin, of the user's household only. When somebody leaves a household or is switched off, the codes of all its users who have not set up are cleared. (#64)
```

- [ ] **Step 4: Run the tests**

Run, each a command of its own: `npm test -- src/modules/access/request-kinds.test.ts`, `npm test -- src/modules/access/succession.test.ts`, `npm test -- src/modules/access/reset.test.ts`, `npm test -- src/modules/access/people-pages.test.tsx`
Expected: all pass.

Then `npm run typecheck`, and `npx eslint` and `npx prettier --check` on the files of this task. Expected: nothing found.

- [ ] **Step 5: Commit**

```bash
git add <the files of this task>
git commit -m "fix: whoever is switched off takes no setup code along (#64)"
```

## Laps

| Lap | Tasks | Rationale |
| --- | ----- | --------- |
| 1   | 1, 4  | disjoint files; neither depends on anything |
| 2   | 2, 3  | both build on 1; disjoint files, and each has its own message file |
| 3   | 5     | the sweep: one item of review #1 |
