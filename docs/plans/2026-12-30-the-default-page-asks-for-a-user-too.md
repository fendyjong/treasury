# The test of the pages also holds `default.tsx`: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A unit test fails when `src/app/(app)/default.tsx`, which answers every address that no page answers, no longer asks for a signed-in user first.

**Architecture:** The test that reads every `page.tsx` under `src/app/(app)` reads every `default.tsx` too, all but the one of `@notices`, which renders nothing.

**Tech Stack:** Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/108#issuecomment-8227530288 (version 2)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 8170d16
- Only `src/app/(app)/pages.test.ts` changes, nothing of the app.
- The test reads each `default.tsx` under `src/app/(app)` besides each `page.tsx`, with the same condition on the first statement.
- `@notices/default.tsx` is left out by its path, `path.join('@notices', 'default.tsx')`, with a comment that says why: it renders nothing. A `default.tsx` added later is held to the condition until somebody names it there.
- The guard against an empty list holds both: `pages` contains `page.tsx` and `default.tsx`.
- The title is "every page under the sidebar, and what answers where there is none, asks for a signed-in user first".
- `src/app/direct/`, the pages of `(auth)`, `docs/development.md` and `docs/circuit/` stay as they are.
- The repository is public: invented examples only.

---

### Task 1: The test reads the default page

**Files:**
- Test: `src/app/(app)/pages.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing from another task.
- Produces: nothing another file uses.

This code was run before the plan was written, with the results below. Copy the patch out of this brief by a script, not by retyping. Commands run from the worktree's root. `src/app/(app)/default.tsx` is changed for a try only and never committed.

- [ ] **Step 1: See that the test of today misses it**

```bash
sed -i '/await requireUser()/d' 'src/app/(app)/default.tsx'
bash scripts/with-env.sh npx vitest run 'src/app/(app)/pages.test.ts'
```

Expected: 1 passed, though the call is gone.

- [ ] **Step 2: Apply the change to the test**

With `git apply`:

````diff
diff --git a/src/app/(app)/pages.test.ts b/src/app/(app)/pages.test.ts
index 1fd78b9..591356a 100644
--- a/src/app/(app)/pages.test.ts
+++ b/src/app/(app)/pages.test.ts
@@ -2,10 +2,14 @@ import { readdir, readFile } from 'node:fs/promises'
 import path from 'node:path'
 import { expect, test } from 'vitest'
 
-test('every page under the sidebar asks for a signed-in user first', async () => {
+test('every page under the sidebar, and what answers where there is none, asks for a signed-in user first', async () => {
   const folder = 'src/app/(app)'
-  const pages = (await readdir(folder, { recursive: true })).filter((file) => path.basename(file) === 'page.tsx')
-  expect(pages).toContain('page.tsx')
+  // It renders nothing, so it needs no user.
+  const leftOut = path.join('@notices', 'default.tsx')
+  const pages = (await readdir(folder, { recursive: true })).filter(
+    (file) => ['page.tsx', 'default.tsx'].includes(path.basename(file)) && file !== leftOut
+  )
+  expect(pages).toEqual(expect.arrayContaining(['page.tsx', 'default.tsx']))
 
   const open = []
   for (const page of pages) {
````

- [ ] **Step 3: See it fail**

Run: `bash scripts/with-env.sh npx vitest run 'src/app/(app)/pages.test.ts'`

Expected: 1 failed, `expected [ 'default.tsx' ] to deeply equal []`.

- [ ] **Step 4: Put the line back and see it pass**

```bash
git checkout -- 'src/app/(app)/default.tsx'
bash scripts/with-env.sh npx vitest run 'src/app/(app)/pages.test.ts'
npm run lint
npm run typecheck
```

Expected: 1 passed; lint and types are clean. `git status --short` lists only `src/app/(app)/pages.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/(app)/pages.test.ts'
git commit -m "test: the default page asks for a signed-in user first (#108)"
```

End the commit message with an empty line and the two attribution lines the dispatch gives.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one test file |
