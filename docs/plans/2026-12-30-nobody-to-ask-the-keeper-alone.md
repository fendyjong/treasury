# With nobody to ask, the keeper hands over alone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A keeper who hands a taxpayer to a user of another household, and whom nobody at all can approve, does it alone and at once.

**Architecture:** `handOver` in `src/modules/access/succession.ts` treats an empty list of people to ask like a hand-over within the household: it calls `give` and answers `done: true`. The hint of the form says so in three languages. No table and no page changes.

**Tech Stack:** Next.js, TypeScript, Kysely, PostgreSQL, Vitest, next-intl.

**Spec:** https://github.com/fendyjong/treasury/issues/47#issuecomment-8208127908 (version 3, with amendment 1)

## Global Constraints

- When `approversOf(trx, from)` without the new keeper is empty, the hand-over takes effect at once: `give(trx, change, from)` and the answer `{ ok: true, done: true }`, one event `taxpayer_handed_over` with the keeper as actor, no request stored.
- One person who can approve is enough to need the approval. A related user who is switched off or has no password cannot approve and does not count, as `access_approvers` has it.
- Everything before that point stays, in its order: `makeWay`, the check that the user is the keeper, `otherUser`, `whyNot`, then `householdOf` of the new keeper, then the list of people to ask. The last two are read after `whyNot` has locked the rows.
- The new keeper is not asked. The event gets no new mark.
- The text `requests.nobody` stays in the three languages. The deletion of a household with nobody to ask still answers it: `request-kinds.ts` and its test do not change.
- `git grep -nw "requests.nobody" -- src` prints lines of `request-kinds.ts` and `request-kinds.test.ts` only.
- The hint `handOver.hint` of `people`, exactly:
  - id: `Kepada orang di rumah tangga Anda, ini langsung berlaku. Kepada orang di rumah tangga lain, orang-orang terkait harus menyetujuinya dahulu; jika tidak ada yang dapat menyetujui, ini langsung berlaku.`
  - en: `To somebody of your household this takes effect at once. To somebody of another household, related people have to approve it first; when there is nobody who can approve, it takes effect at once.`
  - zh: `移交给本家庭成员立即生效；移交给其他家庭的人须先经相关人员同意；若无人可同意，则立即生效。`
- A request that is already waiting keeps the rules of #17, also when everybody asked is switched off meanwhile: `request-outcome.ts` does not change.
- Amendment 1: `handOver` locks the keeper's own row, and reads the keeper's household only then. Under that lock the keeper must still be able (switched on, with a password), otherwise the answer is `denied`.
- `docs/circuit/` already has its lines for this issue; nobody edits it.
- The repository is public: invented names only.
- Spec check: 0 mismatches the code settles, 0 decisions, at 551a2ff

---

### Task 1: The hand-over without anybody to ask

**Files:**
- Modify: `src/modules/access/succession.ts`
- Modify: `messages/id/people.json`
- Modify: `messages/en/people.json`
- Modify: `messages/zh/people.json`
- Test: `src/modules/access/succession.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `handOver(id, typed, own): Promise<Proposed>`, its signature unchanged.

The worktree has no `node_modules`: run `npm ci` once first. `package-lock.json` must not change. The tests need the development database server, started with `bash scripts/db-up.sh`; they make a database of their own.

- [ ] **Step 1: Write the failing tests**

In `src/modules/access/succession.test.ts`, replace the whole test `when only the new keeper is related, nobody can approve and nothing is stored` with these two:

```ts
test('when only the new keeper is related, the keeper hands over alone', async () => {
  await db.deleteFrom('users').where('id', '=', siti).execute()
  await db.updateTable('households').set({ parent_id: household }).where('id', '=', elsewhere).execute()
  const shop = await addTaxpayerOf(budi, household)
  expect(await handOver(shop, 'jauh', false)).toEqual(atOnce)
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household, is_self: false })
  expect(await requests()).toEqual([])
  expect(await events('taxpayer_handed_over')).toEqual([
    { actor: budi, subject: jauh, detail: { taxpayer: shop, from: budi } },
  ])
})

test('related people who are switched off or never set up cannot approve, so the keeper hands over alone', async () => {
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
  await addUser(household)
  const own = await addTaxpayerOf(budi, household)
  expect(await handOver(own, 'jauh', true)).toEqual(atOnce)
  expect(await taxpayer(own)).toEqual({ keeper: jauh, household: elsewhere, is_self: true })
  expect(await requests()).toEqual([])
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test -- src/modules/access/succession.test.ts`
Expected: these two FAIL with the refusal `requests.nobody`; every other test passes.

- [ ] **Step 3: Write the implementation**

In `handOver` of `src/modules/access/succession.ts`, replace everything from the comment `// Read now that the new keeper's row is locked` up to and including the line that throws `Refusal('requests.nobody')` with:

```ts
    // Read now that the new keeper's row is locked: a move in between would let the books leave without approval.
    const there = await householdOf(trx, to)
    const asked =
      there.id === kept.household ? [] : (await approversOf(trx, from)).filter((user) => user !== to)
    if (asked.length === 0) {
      await give(trx, change, from)
      return { ok: true, done: true }
    }

```

The lines from `const detail = …` on stay. Replace the docstring of `handOver` with:

```ts
/**
 * Hands a taxpayer to another keeper: at once within the household or when nobody at all can approve, and otherwise by
 * a request. `own`: it is their own.
 */
```

`Refusal` is still used in the file. Format with `npx prettier --write src/modules/access/succession.ts src/modules/access/succession.test.ts`.

- [ ] **Step 4: Run the tests, and mend the one whose fixture had nobody to ask**

Run: `npm test -- src/modules/access/succession.test.ts src/modules/access/people-pages.test.tsx src/modules/access/request-kinds.test.ts`
Expected: only `a new keeper who moves to another household at that moment does not get it without approval` FAILS, because nobody else is related to Budi in it. If another test fails because a hand-over took effect at once, give its fixture a related user who can approve, and name it in the report. `people-pages.test.tsx` is expected to need no change.

That test keeps its title. Replace its body so that it reads:

```ts
test('a new keeper who moves to another household at that moment does not get it without approval', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const ani = await addAbleUser(household)
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ household_id: elsewhere }).where('id', '=', siti).execute()
    handing = handOver(shop, 'siti', false)
    await connectionsWait(1)
  })
  expect(await handing).toEqual(waits)
  expect(await db.selectFrom('access_request_people').select('user_id').execute()).toEqual([{ user_id: ani }])
  expect(await keeperOf(shop)).toBe(budi)
})
```

Run the same command again. Expected: PASS.

- [ ] **Step 5: Prove that the mended test still guards the read after the lock**

It passes on the old code too, so break the code for a moment: in `handOver`, move the line `const there = await householdOf(trx, to)` above `const reason = await whyNot(trx, change)`. Run `npm test -- src/modules/access/succession.test.ts`.
Expected: that test FAILS, with `done: true` in place of `done: false`. Put the line back, check with `git diff` that the file is as Step 3 left it, and run again: PASS. Quote the failing output in the report.

- [ ] **Step 6: Change the hint**

Set `handOver.hint` in `messages/id/people.json`, `messages/en/people.json` and `messages/zh/people.json` to:

```json
"hint": "Kepada orang di rumah tangga Anda, ini langsung berlaku. Kepada orang di rumah tangga lain, orang-orang terkait harus menyetujuinya dahulu; jika tidak ada yang dapat menyetujui, ini langsung berlaku.",
```

```json
"hint": "To somebody of your household this takes effect at once. To somebody of another household, related people have to approve it first; when there is nobody who can approve, it takes effect at once.",
```

```json
"hint": "移交给本家庭成员立即生效；移交给其他家庭的人须先经相关人员同意；若无人可同意，则立即生效。",
```

Change nothing else in these files.

- [ ] **Step 7: Check everything the task touched**

Run: `git grep -nw "requests.nobody" -- src`
Expected: lines of `request-kinds.ts` and `request-kinds.test.ts` only.

Run: `npm run lint && npm run typecheck && npm test`
Expected: all pass. Do not run `npm run check`; the race runs it once at its end.

- [ ] **Step 8: Commit**

```bash
git add src/modules/access/succession.ts src/modules/access/succession.test.ts messages/id/people.json messages/en/people.json messages/zh/people.json
# and people-pages.test.tsx, when Step 4 made you change it
git commit -m "feat: with nobody to ask the keeper hands a taxpayer over alone (#47)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

## Sweep

### Task 2: The keeper's own row is locked

**Files:**
- Modify: `src/modules/access/succession.ts`
- Test: `src/modules/access/succession.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `handOver` as Task 1 left it: an empty list of people to ask gives the taxpayer over at once.
- Produces: `handOver(id, typed, own): Promise<Proposed>`, its signature unchanged.

`handOver` reads the keeper's household before any lock, so the keeper's own move, committed in between, lets the books go to the old household without approval. With nobody to ask, a keeper who is switched off in that moment also still hands over. One lock on the keeper's row closes both.

The libraries are installed and the database server is up (`bash scripts/db-up.sh` starts it).

- [ ] **Step 1: Write the failing tests**

In `src/modules/access/succession.test.ts`, put these two after the test `a new keeper who moves to another household at that moment does not get it without approval`:

```ts
test('a keeper who moves to another household at that moment needs approval for the household they left', async () => {
  const own = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ household_id: elsewhere }).where('id', '=', budi).execute()
    await trx.updateTable('taxpayers').set({ household_id: elsewhere }).where('id', '=', own).execute()
    handing = handOver(own, 'siti', false)
    await connectionsWait(1)
  })
  expect(await handing).toEqual(waits)
  expect(await keeperOf(own)).toBe(budi)
})

test('a keeper who is switched off at that moment hands nothing over, with nobody to ask too', async () => {
  await db.deleteFrom('users').where('id', '=', siti).execute()
  const shop = await addTaxpayerOf(budi, household)
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
    // Holds up a hand-over that does not look at the keeper's row.
    await trx.selectFrom('users').select('id').where('id', '=', jauh).forUpdate().execute()
    handing = handOver(shop, 'jauh', false).catch((error) => error)
    await connectionsWait(1)
  })
  expect(await handing).toBeInstanceOf(AccessDenied)
  expect(await keeperOf(shop)).toBe(budi)
})
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npm test -- src/modules/access/succession.test.ts`
Expected: these two FAIL, each because the answer is `{ ok: true, done: true }`; every other test passes.

- [ ] **Step 3: Write the implementation**

In `handOver` of `src/modules/access/succession.ts`, replace everything from the comment `// Before the name is looked up` up to and including the line `if (!kept) throw new AccessDenied('not the keeper')` with:

```ts
    // Locked before anything is read of them: until the commit the keeper neither moves nor is switched off.
    const keeper = await trx
      .selectFrom('users')
      .select(['household_id as household', isAble.as('able')])
      .where('id', '=', from)
      .forNoKeyUpdate()
      .executeTakeFirst()
    // Before the name is looked up: whoever is not the keeper learns nothing about user names.
    const kept = await trx
      .selectFrom('taxpayers')
      .select('id')
      .where('id', '=', taxpayer)
      .where('keeper_user_id', '=', from)
      .executeTakeFirst()
    if (!keeper?.able || !kept) throw new AccessDenied('not the keeper, or no longer able')
```

Further down, `kept.household` becomes `keeper.household`. Nothing else in the function changes, and the order of the rest stays.

- [ ] **Step 4: Run the tests to make sure they pass**

Run: `npm test -- src/modules/access`
Expected: PASS, all files.

- [ ] **Step 5: Check and commit**

Run: `npx prettier --check src/modules/access/succession.ts src/modules/access/succession.test.ts && npm run lint && npm run typecheck && npm test`
Expected: all pass. Do not run `npm run check`.

```bash
git add src/modules/access/succession.ts src/modules/access/succession.test.ts
git commit -m "fix: a keeper who moves or is switched off meanwhile hands nothing over alone (#47)"
```

End the commit message with the attribution line your session prescribes.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one change with its tests and its text |
| 2 | 2 | the sweep of review #1: both items are one lock in the same function |
