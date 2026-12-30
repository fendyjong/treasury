# A busy computer does not fail the large upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `tests/e2e/assets.spec.ts:55` does not fail because sending its file of 15 MB took longer than 15 seconds.

**Architecture:** The wait for the links of the two uploaded files gets a limit of its own, 60 seconds. What the test checks stays the same.

**Tech Stack:** Playwright.

**Spec:** https://github.com/fendyjong/treasury/issues/99#issuecomment-8224992884 (version 2)

## Global Constraints

- Only `tests/e2e/assets.spec.ts` changes: one line and the comment above it. Nothing of the app and nothing of `playwright.config.ts` changes.
- `await expect(link).toBeVisible()` in the loop after the first upload becomes `await expect(link).toBeVisible({ timeout: 60_000 })`, with the comment `// Both links appear only after the last answer, and 15 MB take long on a busy computer.` above it.
- The two files, their sizes and every other wait of the file stay.
- The trial is not committed. It holds the second POST with `page.route` and then calls `route.continue()`, never `route.fetch()`. The computer is not loaded for it: other sessions work on it.
- The repository is public: invented examples only.
- Spec check: 0 mismatches the code settles, 0 decisions, at ca46a79

---

### Task 1: A longer wait for the large upload

**Files:**
- Modify: `tests/e2e/assets.spec.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: nothing another file uses.

- [ ] **Step 1: Copy the test as it is now, with the second upload held back**

The trial is a temporary copy of the test file. The page posts each file to its own address, so the copy holds the second POST for 20 seconds. Run from the worktree's root, in bash:

```bash
cat > tests/e2e/trial.pl <<'PERL'
our $n = s{(  await saveEntry\(page\)\n)(\n  await files\(page\)\n    \.locator)}{$1
  let posts = 0
  await page.route(page.url(), async (route) => {
    if (route.request().method() === 'POST' && ++posts === 2) {
      console.log('the second POST is held for 20 seconds')
      await new Promise((resolve) => setTimeout(resolve, 20_000))
    }
    await route.continue()
  })
$2};
die "not exactly one place\n" unless $n == 1;
PERL
perl -0p tests/e2e/trial.pl tests/e2e/assets.spec.ts > tests/e2e/trial-before.spec.ts
diff tests/e2e/assets.spec.ts tests/e2e/trial-before.spec.ts   # only the added lines
```

- [ ] **Step 2: Make the change**

In the loop after the first upload, `tests/e2e/assets.spec.ts` becomes:

```ts
    const link = files(page).getByRole('link', { name, exact: true })
    // Both links appear only after the last answer, and 15 MB take long on a busy computer.
    await expect(link).toBeVisible({ timeout: 60_000 })
```

- [ ] **Step 3: See the old wait fail and the new one hold, on one build**

```bash
perl -0p tests/e2e/trial.pl tests/e2e/assets.spec.ts > tests/e2e/trial-after.spec.ts
npm run test:e2e -- trial-before trial-after tests/e2e/assets.spec.ts --reporter=list -g 'an asset from its purchase to its sale'
```

Expected: the command ends with status 1, because one of three tests fails.
- `trial-before`: prints that the second POST is held, and fails with `Timeout: 15000ms` waiting for the link `foto.png`.
- `trial-after`: prints the same, and passes.
- `assets.spec.ts`: passes.

Put what the three printed, with their times, into the report: the pull request says what was seen.

If `trial-after` fails, stop and report BLOCKED with its output: 60 seconds are then not enough, which is not yours to settle.

- [ ] **Step 4: Remove the trial, then lint and types**

```bash
rm tests/e2e/trial.pl tests/e2e/trial-before.spec.ts tests/e2e/trial-after.spec.ts
git status --short   # only tests/e2e/assets.spec.ts
```

Then run `npx eslint tests/e2e/assets.spec.ts`, `npx prettier --check tests/e2e/assets.spec.ts` and `npm run typecheck`. Expected: all pass. The full `npm run check`, which runs every browser test, is the controller's to run; do not run it.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/assets.spec.ts
git commit -m "test: a busy computer gets 60 seconds for the upload of 15 MB (#99)"
```

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one file, one task |
