# The same access given twice is stored once: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giving somebody an access they already have in exactly that form stores nothing new, so that taking it back once really takes it away.

**Architecture:** Inside its transaction and before the insert, `giveAccess` reads the live grants with the same giver, holder, taxpayer or household, record and end, and returns the usual success when one of them has exactly the actions asked for. Nothing else changes.

**Tech Stack:** TypeScript, Kysely, PostgreSQL, Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/54#issuecomment-8212005523 (version 4, Amendment 1 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 81241c5
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed.
- An equal grant has the same `given_by`, `to_user_id`, `taxpayer_id` or `household_id`, `record_kind` and `record_id` (both null for the whole taxpayer) and `ends_on` (null equals null), `isLive` of `grant-sql.ts` holds for it, and its rows in `access_grant_actions` are exactly the actions asked for, no more and no fewer. `record_label` does not matter.
- When there is one: nothing is inserted, no event is written, and the answer is the same success as after an insert. No new text.
- A grant of another giver is never equal. A grant that differs in anything is stored as before; grants are never merged.
- Every refusal of `giveAccess` comes before the look-up and stays as it is. `takeBack` does not change.
- No lock and no unique index: two equal grants given at the very same moment may both be stored, and each can be taken back. This is accepted by the spec.
- The circuit line is already in `docs/circuit/sectors/access.md`; nobody writes it again.

**While a lap runs:** run only the commands the task names. Nobody runs `npm run check`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the whole change is one function and its test |
| 2 | 2 | the sweep: the one test that review #1 found missing |

### Task 1: An equal grant is stored once

**Files:**
- Modify: `src/modules/access/grants.ts`
- Test: `src/modules/access/grants.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing
- Produces: nothing new; the signature and the answers of `giveAccess` stay as they are.

The code below was run once before the plan was written: types, lint and the tests of `access`, `books` and `documents` passed. Apply each patch with `git apply` (save the text between the fences to a file outside the checkout), do not retype it.

- [ ] **Step 1: Write the failing tests**

Patch `src/modules/access/grants.test.ts`:

````diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index a205051..ddd5b8c 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -160,6 +160,89 @@ test('gives access to one record until a day', async () => {
   ])
 })
 
+test('the same access given twice is one grant, and is gone when it is taken back', async () => {
+  await as('keeper')
+  const record = account()
+  const given = { toUsername: 'joko', taxpayer, record, actions: ['test.account.view', 'test.account.post'] }
+  for (const endsOn of [undefined, utcDay(3)]) {
+    expect(await giveAccess({ ...given, endsOn })).toEqual(done)
+    // Neither the order of the actions nor a new name of the record makes it another access.
+    const again = { ...given, endsOn, actions: given.actions.toReversed(), record: { ...record, label: 'Kas Baru' } }
+    expect(await giveAccess(again)).toEqual(done)
+  }
+  const grants = await stored()
+  expect(grants.map(({ ends_on }) => ends_on)).toEqual([null, utcDay(3)])
+  expect((await events()).map(({ kind }) => kind)).toEqual(['grant_given', 'grant_given'])
+
+  for (const { id } of grants) expect(await takeBack(id, record)).toEqual(done)
+  await as('stranger')
+  expect(await can('test.account.view', { taxpayer, id: record.id })).toBe(false)
+})
+
+test('the same access from a second giver is a grant of its own', async () => {
+  const record = account()
+  const given = { toUsername: 'joko', taxpayer, actions: ['test.account.view'] }
+  await as('keeper')
+  expect(await giveAccess({ ...given, record })).toEqual(done)
+  await as('owner')
+  expect(await giveAccess({ ...given, record: { ...record, private: true } })).toEqual(done)
+  expect(await stored()).toHaveLength(2)
+  // The keeper's grant alone would not open what is private.
+  await as('stranger')
+  expect(await can('test.account.view', { taxpayer, id: record.id, owner: users.owner, private: true })).toBe(true)
+})
+
+test('an access given again after it was taken back is a new grant', async () => {
+  await as('keeper')
+  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
+  await giveAccess(given)
+  await takeBack((await stored())[0].id)
+  expect(await giveAccess(given)).toEqual(done)
+  expect((await stored()).map(({ taken_back_at }) => taken_back_at === null)).toEqual([false, true])
+  await as('stranger')
+  expect(await can(VIEW, { taxpayer })).toBe(true)
+})
+
+test('an access that differs in one point is a grant of its own', async () => {
+  await as('keeper')
+  // An action of a record, which may also be given for the whole taxpayer.
+  const [view, post] = ['test.account.view', 'test.account.post']
+  const other = await addTaxpayerOf(users.keeper, household)
+  const record = account()
+  const given = { toUsername: 'joko', taxpayer, record, actions: [view, post], endsOn: utcDay(3) }
+  const differing: Partial<Parameters<typeof giveAccess>[0]>[] = [
+    {},
+    { endsOn: utcDay(4) },
+    { endsOn: undefined },
+    { actions: [view] },
+    { actions: [view, post, 'test.account.close'] },
+    { actions: [view, 'test.account.close'] },
+    { record: undefined },
+    { record: account() },
+    { toUsername: 'wati' },
+    { taxpayer: other },
+  ]
+  for (const [index, difference] of differing.entries()) {
+    expect(await giveAccess({ ...given, ...difference })).toEqual(done)
+    expect(await stored(), JSON.stringify(difference)).toHaveLength(index + 1)
+  }
+  expect(await events()).toHaveLength(differing.length)
+})
+
+test('two equal grants given at once may both be stored, and nothing is left when each is taken back', async () => {
+  await as('keeper')
+  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
+  expect(await Promise.all([giveAccess(given), giveAccess(given)])).toEqual([done, done])
+  const grants = await stored()
+  expect([1, 2]).toContain(grants.length)
+  expect(await events()).toHaveLength(grants.length)
+
+  for (const { id } of grants) expect(await takeBack(id)).toEqual(done)
+  expect(await grantsOf(taxpayer)).toEqual([])
+  await as('stranger')
+  expect(await can(VIEW, { taxpayer })).toBe(false)
+})
+
 test('each refusal says why and stores nothing', async () => {
   await addUser(household, { username: 'mati', switched_off_at: new Date() })
   const give = (more: Partial<Parameters<typeof giveAccess>[0]>) =>
@@ -426,6 +509,21 @@ describe('a record of a household', () => {
     ])
   })
 
+  test('the same access given twice is one grant, and one of another household or kind is not the same', async () => {
+    const record = document()
+    const near = { to_user_id: users.stranger, given_by: users.member, record_id: record.id }
+    await addGrant({ ...near, household_id: await addHousehold(), record_kind: record.kind }, [VIEW_DOCUMENT])
+    await addGrant({ ...near, household_id: household, record_kind: 'documents.personal' }, [VIEW_DOCUMENT])
+
+    await as('member')
+    const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
+    expect(await giveAccess(given)).toEqual(done)
+    expect(await stored()).toHaveLength(3)
+    expect(await giveAccess(given)).toEqual(done)
+    expect(await stored()).toHaveLength(3)
+    expect(await events()).toHaveLength(1)
+  })
+
   test('refuses a user of the same household, who has every right already, and any other action', async () => {
     await as('member')
     const give = (toUsername: string, action: string) =>
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/access/grants.test.ts`
Expected: 2 failed, 22 passed. "the same access given twice is one grant, and is gone when it is taken back" fails with four stored ends where two are expected, and the household's "the same access given twice is one grant, and one of another household or kind is not the same" with a length of 4 where 3 is expected. The other new tests describe what must stay, so they pass already; Step 5 proves them.

- [ ] **Step 3: Write the implementation**

Patch `src/modules/access/grants.ts`:

````diff
diff --git a/src/modules/access/grants.ts b/src/modules/access/grants.ts
index 89b0c28..19d9b4f 100644
--- a/src/modules/access/grants.ts
+++ b/src/modules/access/grants.ts
@@ -112,18 +112,34 @@ export async function giveAccess(input: {
   const ends_on = input.endsOn || null
   if (ends_on && !isDayToCome(ends_on)) return refused('grants.endInPast')
 
+  const wanted = {
+    to_user_id: holder.id,
+    taxpayer_id: typeof of === 'string' ? of : null,
+    household_id: typeof of === 'string' ? null : of.household,
+    record_kind: record?.kind ?? null,
+    record_id: record?.id ?? null,
+    given_by: giver.id,
+    ends_on,
+  }
   await db.transaction().execute(async (trx) => {
+    const alike = await trx
+      .selectFrom('access_grants')
+      .select(itsActions.as('actions'))
+      .where('to_user_id', '=', wanted.to_user_id)
+      .where('taxpayer_id', 'is not distinct from', wanted.taxpayer_id)
+      .where('household_id', 'is not distinct from', wanted.household_id)
+      .where('record_kind', 'is not distinct from', wanted.record_kind)
+      .where('record_id', 'is not distinct from', wanted.record_id)
+      .where('given_by', '=', wanted.given_by)
+      .where(endsOnText, 'is not distinct from', wanted.ends_on)
+      .where(isLive)
+      .execute()
+    // A second equal grant would stay in force when the first is taken back.
+    const asked = [...actions].sort().join()
+    if (alike.some((grant) => [...grant.actions].sort().join() === asked)) return
     const grant = await trx
       .insertInto('access_grants')
-      .values({
-        to_user_id: holder.id,
-        ...(typeof of === 'string' ? { taxpayer_id: of } : { household_id: of.household }),
-        record_kind: record?.kind,
-        record_id: record?.id,
-        record_label: record?.label,
-        given_by: giver.id,
-        ends_on,
-      })
+      .values({ ...wanted, record_label: record?.label })
       .returning(['id', 'taxpayer_id', 'household_id', 'record_kind', 'record_id'])
       .executeTakeFirstOrThrow()
     await trx
````

- [ ] **Step 4: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/grants.test.ts`, `npm run typecheck`, `npx eslint src/modules/access`, `npx prettier --check src/modules/access`
Expected: 24 passed; no type error, no lint error, all files formatted.

Commit:

```bash
git add src/modules/access/grants.ts src/modules/access/grants.test.ts
git commit -m "fix: the same access given twice is stored once (#54)"
```

- [ ] **Step 5: Prove the tests**

After the commit, make one break at a time in the look-up of `giveAccess`, run `npm test -- src/modules/access/grants.test.ts`, see the named test fail on its own assertion, and put the file back with `git checkout -- src/modules/access/grants.ts`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so.

| Break | The test that fails |
|---|---|
| remove the `given_by` line | the same access from a second giver is a grant of its own |
| remove the `isLive` line | an access given again after it was taken back is a new grant |
| remove the `to_user_id`, `taxpayer_id`, `record_id` or `endsOnText` line (four breaks) | an access that differs in one point is a grant of its own |
| compare the number of actions only | an access that differs in one point is a grant of its own |
| remove the `household_id` or `record_kind` line (two breaks) | the same access given twice is one grant, and one of another household or kind is not the same |

At the end `git status --short` is empty.

## Sweep

### Task 2: The whole taxpayer given twice

**Files:**
- Test: `src/modules/access/grants.test.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: the look-up in `giveAccess` from Task 1
- Produces: nothing

Review #1 found that no test gives the same access to a whole taxpayer twice in sequence: `=` in place of `is not distinct from` for `record_kind` or `record_id` in `giveAccess` passes all 24 tests, although `null = null` matches nothing and every such grant would be stored twice again. The code is right; only its guard is missing, so `src/modules/access/grants.ts` is not changed. Apply the patch with `git apply`, do not retype it.

- [ ] **Step 1: Write the test**

Patch `src/modules/access/grants.test.ts`:

````diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index ddd5b8c..62adc9e 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -179,6 +179,15 @@ test('the same access given twice is one grant, and is gone when it is taken bac
   expect(await can('test.account.view', { taxpayer, id: record.id })).toBe(false)
 })
 
+test('the same access to the whole taxpayer given twice is one grant', async () => {
+  await as('keeper')
+  const given = { toUsername: 'joko', taxpayer, actions: [VIEW] }
+  expect(await giveAccess(given)).toEqual(done)
+  expect(await giveAccess(given)).toEqual(done)
+  expect(await stored()).toHaveLength(1)
+  expect(await events()).toHaveLength(1)
+})
+
 test('the same access from a second giver is a grant of its own', async () => {
   const record = account()
   const given = { toUsername: 'joko', taxpayer, actions: ['test.account.view'] }
````

- [ ] **Step 2: Run it, and commit**

Run: `npm test -- src/modules/access/grants.test.ts`, `npx eslint src/modules/access/grants.test.ts`, `npx prettier --check src/modules/access/grants.test.ts`
Expected: 25 passed; no lint error, the file is formatted.

```bash
git add src/modules/access/grants.test.ts
git commit -m "test: the same access to a whole taxpayer given twice is one grant (#54)"
```

- [ ] **Step 3: Prove the test**

After the commit, in `src/modules/access/grants.ts` replace `'is not distinct from'` by `'='` in the `record_kind` line of the look-up, run `npm test -- src/modules/access/grants.test.ts`, see "the same access to the whole taxpayer given twice is one grant" fail with a length of 2 where 1 is expected, and put the file back with `git checkout -- src/modules/access/grants.ts`. Do the same with the `record_id` line. Quote both failures in the report. At the end `git status --short` is empty.
