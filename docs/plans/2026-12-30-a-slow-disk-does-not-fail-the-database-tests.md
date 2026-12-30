# A slow disk does not fail the tests that create and drop a database Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No unit test fails because creating or dropping one test database took longer than 60 seconds.

**Architecture:** The one test and the one hook that create or drop a database under the general limits get a limit of 300 seconds of their own, as the last argument.

**Tech Stack:** Vitest 5, PostgreSQL through `pg`.

**Spec:** https://github.com/fendyjong/treasury/issues/105#issuecomment-8226278581 (version 2)

## Global Constraints

- The change is two limits of `300_000` and one comment, in `scripts/db-admin.test.ts` and `scripts/migrate.test.ts`. `vitest.config.mts`, `scripts/db-admin.mjs` and the development database are not touched.
- What the tests do and expect stays. The comment above `afterEach` in `scripts/migrate.test.ts` stays.
- That the disk was the cause of the failure seen is probable, not confirmed. The disk is not loaded to provoke it. A test that reaches 300 seconds as well is a stop, not something to work around.
- `docs/circuit/` gets no line.
- The repository is public: invented examples only.
- Spec check: 0 mismatches the code settles, 0 decisions, at a510a17

---

### Task 1: The two limits

**Files:**
- Modify: `scripts/db-admin.test.ts`
- Modify: `scripts/migrate.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: `createDatabase(prefix)` and `dropDatabase(address)` from `scripts/db-admin.mjs`, as they are.
- Produces: nothing another file uses.

The failing run was done while planning, once, and is not repeated: a test that is cut off leaves its database on the shared server. With a limit of 20 ms on the files as they were, both failed at that limit:

```
bash scripts/with-env.sh npx vitest run scripts/db-admin.test.ts -t 'drops a database' --testTimeout=20
  TestTimeoutError: Test timed out in 20ms.
bash scripts/with-env.sh npx vitest run scripts/migrate.test.ts -t 'refuses a database whose name' --hookTimeout=20
  HookTimeoutError: Hook timed out in 20ms.
```

- [ ] **Step 1: Write the change**

In `scripts/db-admin.test.ts` the first test becomes:

```ts
// On a slow disk creating and dropping a database can outlast the limit of a test.
test('drops a database it created while a connection to it is open', async () => {
  const address = await createDatabase('treasury_check')
  const open = await connect(address)
  const cut = new Promise((resolve) => open.on('error', resolve))

  await dropDatabase(address)
  await cut
  await expect(connect(address)).rejects.toThrow('does not exist')
}, 300_000)
```

In `scripts/migrate.test.ts` the hook becomes:

```ts
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-migrations-'))
  address = await createDatabase('treasury_test')
  addresses.push(address)
}, 300_000)
```

- [ ] **Step 2: See that the new limits hold in place of the general ones**

Run the two commands above, with their limit of 20 ms.

Expected: 1 passed each, although each takes longer than 20 ms.

- [ ] **Step 3: Run both files and the format check**

```bash
bash scripts/with-env.sh npx vitest run scripts/db-admin.test.ts scripts/migrate.test.ts
npx eslint scripts && npx prettier --check scripts
```

Expected: 23 passed, no complaint. `git status --short` lists only the two files.

- [ ] **Step 4: Commit**

```bash
git add scripts/db-admin.test.ts scripts/migrate.test.ts
git commit -m "test: a slow disk does not fail the tests that create and drop a database (#105)"
```

End the commit message with an empty line and the two attribution lines the dispatch gives.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the whole change |
