# A slow disk does not fail the migration tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `scripts/migrate.test.ts` does not fail because dropping a test database took long, and a late clean-up does not make the next test fail.

**Architecture:** `afterEach` only remembers the test's database; one `afterAll` with a limit of its own drops them all at the end and then reads `pg_database` to hold that none is left.

**Tech Stack:** Vitest 5, PostgreSQL through `pg`.

**Spec:** https://github.com/fendyjong/treasury/issues/81#issuecomment-8222512507 (version 2)

## Global Constraints

- The only file of the change is `scripts/migrate.test.ts`. `vitest.config.mts`, `scripts/db-admin.mjs` and the development database are not touched.
- Each test still gets a database and a folder of its own in `beforeEach`.
- `afterEach` keeps the address in a list of the file before it removes the folder, and drops nothing.
- One `afterAll(fn, 900_000)` drops every database of that list, one after another, and goes on to the next when one drop fails. When all were tried it throws the first error, if there was one; else it reads `pg_database` through `connect(process.env.DATABASE_URL)` for the names in the kept addresses and expects none.
- The tests of the file pass unchanged.
- The clean-up drops only databases this run created, by their exact names. The development database and the databases of other sessions stand on the same server: never drop by a pattern, and leave older `treasury_test_…` databases where they are.
- No setting of the database server is changed and the computer's disk is not loaded: a slow drop is a stand-in in a temporary test file that is never committed.
- The repository is public: invented examples only.
- `docs/circuit/` gets no line.
- Spec check: 0 mismatches the code settles, 0 decisions, at 652cbb9

---

### Task 1: One clean-up at the end of the file

**Files:**
- Modify: `scripts/migrate.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: `createDatabase(prefix)` and `dropDatabase(address)` from `scripts/db-admin.mjs`, `connect(address)` from `scripts/migrate.mjs`, all as they are.
- Produces: nothing another file uses.

- [ ] **Step 1: Make stand-ins of the file as it is now, and see it fail**

The stand-in is a temporary copy of the test file whose `dropDatabase` first drops for real and then waits 4 seconds, run with a hook limit of 3 seconds. It drops first, so a hook that runs out of time leaves no database behind. Run from the worktree's root, in bash:

```bash
standin() { # standin <name> <body of dropDatabase>
  sed "s|^import { createDatabase, dropDatabase } from './db-admin.mjs'\$|import { createDatabase, dropDatabase as drop } from './db-admin.mjs'\nlet calls = 0\nconst dropDatabase = async (a: string) => { calls++; $2 }|" \
    scripts/migrate.test.ts > "scripts/standin-$1.test.ts"
}
standin slow 'await drop(a); await new Promise((r) => setTimeout(r, 4000))'
grep -c 'dropDatabase as drop' scripts/standin-slow.test.ts   # 1
bash scripts/with-env.sh npx vitest run scripts/standin-slow.test.ts --hookTimeout=3000
```

Expected: FAIL, the tests report `Hook timed out in 3000ms`.

- [ ] **Step 2: Write the change**

In `scripts/migrate.test.ts` the vitest import becomes:

```ts
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
```

Under `let folder: string` add:

```ts
const addresses: string[] = []
```

Replace the whole `afterEach` with:

```ts
// The databases are dropped at the end: on a slow disk a drop can outlast the limit of a hook.
afterEach(async () => {
  addresses.push(address)
  await rm(folder, { recursive: true })
})

afterAll(async () => {
  const errors: unknown[] = []
  for (const kept of addresses) {
    try {
      await dropDatabase(kept)
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length > 0) throw errors[0]

  const names = addresses.map((kept) => new URL(kept).pathname.slice(1))
  const client = await connect(process.env.DATABASE_URL!)
  try {
    const { rows } = await client.query('select datname from pg_database where datname = any($1)', [names])
    expect(rows).toEqual([])
  } finally {
    await client.end()
  }
}, 900_000)
```

- [ ] **Step 3: See the slow drop pass, and each check of the clean-up fail when it should**

Shell functions and variables may not outlive one command: define `standin` from Step 1 again at the top of this one. Make three stand-ins of the changed file and run them and the file itself at the same time; each run has a database of its own:

```bash
standin slow 'await drop(a); await new Promise((r) => setTimeout(r, 4000))'
standin error 'await drop(a); console.log("drops tried", calls); if (calls === 1) throw new Error("the first drop failed"); if (calls === 2) throw new Error("the second drop failed")'
standin left 'if (calls > 1) await drop(a)'
out=$(mktemp -d); echo "$out"
bash scripts/with-env.sh npx vitest run scripts/standin-slow.test.ts --hookTimeout=3000 > "$out/slow" 2>&1 &
bash scripts/with-env.sh npx vitest run scripts/standin-error.test.ts > "$out/error" 2>&1 &
bash scripts/with-env.sh npx vitest run scripts/standin-left.test.ts > "$out/left" 2>&1 &
bash scripts/with-env.sh npx vitest run scripts/migrate.test.ts > "$out/real" 2>&1 &
wait
tail -n 40 "$out"/*; grep "drops tried 14" "$out/error"
```

Expected:
- `real`: 14 tests pass.
- `slow`: 14 tests pass, though every drop takes longer than the hook limit.
- `error`: the 14 tests pass and the file fails with `the first drop failed`, not the second; its output reaches `drops tried 14`, so the clean-up went on after both failures.
- `left`: the 14 tests pass and the file fails, because the expected `[]` holds one row, `treasury_test_<12 hex digits>`.

- [ ] **Step 4: Remove what the stand-ins left**

`left` leaves exactly one database, the one its failure names. Drop that one by the exact name printed in the file `left` of the folder Step 3 printed, and no other:

```bash
NAME=treasury_test_<the 12 hex digits printed in $out/left> bash scripts/with-env.sh node --input-type=module -e "
import { dropDatabase } from './scripts/db-admin.mjs'
const url = new URL(process.env.DATABASE_URL)
url.pathname = '/' + process.env.NAME
await dropDatabase(url.href)"
rm scripts/standin-slow.test.ts scripts/standin-error.test.ts scripts/standin-left.test.ts
git status --short   # only scripts/migrate.test.ts
```

- [ ] **Step 5: Lint and types**

Run at the same time: `npx eslint scripts/migrate.test.ts`, `npx prettier --check scripts/migrate.test.ts`, `npm run typecheck`.
Expected: all pass. The full `npm run check` is the controller's to run, once, after the review; do not run it.

- [ ] **Step 6: Commit**

```bash
git add scripts/migrate.test.ts
git commit -m "test: the migration tests drop their databases at the end, with a limit of their own (#81)"
```

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one file, one task |
