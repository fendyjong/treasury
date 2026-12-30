# Somebody signed out is sent nothing of the app's frame: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The answer to somebody who is signed out holds no menu and no line on old backups.

**Architecture:** Next.js renders a layout beside its page, so the body of a page's redirect already holds what the layout rendered. `AppLayout` therefore gives the page alone while nobody is signed in, and the page redirects as before.

**Tech Stack:** Next.js 16.5.3, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/90#issuecomment-8223995249 (version 5, with Amendments 1 to 3)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at 222a9dd
- Spec mismatch: the spec says that the browser is signed out with `clearCookies()`; the code has a proxy that sends the session cookie again with every GET answer, so one still on its way puts it back (src/proxy.ts:12); the plan follows the code and opens a page of its own with `browser.newPage()`, which never had a cookie (Amendment 2).
- `AppLayout` returns the page alone right after `const user = await currentUser()` when `user` is null: no menu, no backup line, no notices. The comment above gains the reason: the answer to a redirect carries what the layout rendered.
- `account={user && …}` becomes `account={<SignedInAs … />}`.
- From Task 2 on (Amendment 3) the line on the early return is replaced: `AppLayout` calls `const user = await requireUser()` in place of `currentUser()` and has no early return, so it redirects before it renders anything.
- This adds nothing to what protects a page: every page under the sidebar still calls `requireUser` first.
- The new test asks for `/`, `/books` and an address that no page answers, with the `request` fixture, which has no cookies, and without following the redirect: each once plainly and once as `<address>?_rsc` with the header `RSC: 1`, where the body is not empty. No body holds `/households`. In a browser context that never had a cookie, each address lands on the sign-in page.
- The screen texts, the labels among them, still go to everybody. The layout of the sign-in pages is not in this issue.
- The line in `docs/circuit/sectors/platform.md` is already on the branch.
- The lap starts once #84 is in `main` and merged into this branch: its `src/app/(app)/default.tsx` redirects at an unknown address.
- The repository is public: invented examples only.

---

### Task 1: The layout gives the page alone while nobody is signed in

**Files:**
- Modify: `src/app/(app)/layout.tsx`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: `currentUser()` from `@/modules/access/check`, as it is.
- Produces: nothing another file uses.

`src/app/(app)/default.tsx` must exist (from #84); without it, stop and report NEEDS_CONTEXT. This code was run before the plan was written: the test failed without the change, at all six bodies, and passed with it; only the way the browser is signed out was changed since. Commands run from the worktree's root; the development database is running.

- [ ] **Step 1: Write the failing test**

Append to the end of `tests/e2e/shell.spec.ts`, after an empty line:

```ts
test('somebody signed out is sent nothing of the menu', async ({ browser, request }) => {
  const page = await browser.newPage()
  for (const address of ['/', '/books', '/nothing-here']) {
    const answer = await request.get(address, { maxRedirects: 0 })
    expect.soft(await answer.text()).not.toContain('/households')

    // What the browser asks for at a move by a link.
    const data = await request.get(`${address}?_rsc`, { maxRedirects: 0, headers: { RSC: '1' } })
    const body = await data.text()
    expect.soft(body).not.toBe('')
    expect.soft(body).not.toContain('/households')

    await page.goto(address)
    await expect(page).toHaveURL('/sign-in')
  }
  await page.close()
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:e2e -- tests/e2e/shell.spec.ts` (about a minute; it builds the app first)

Expected: only the new test fails, with six errors `expect(received).not.toContain(expected)`: the plain body and the page data of each of the three addresses.

- [ ] **Step 3: Change the layout**

In `src/app/(app)/layout.tsx`, below the line `const user = await currentUser()`, add:

```tsx
  // The page redirects, but the answer to a redirect carries what the layout rendered.
  if (!user) return children
```

and replace `account={user && <SignedInAs name={user.displayName} />}` with:

```tsx
      account={<SignedInAs name={user.displayName} />}
```

Nothing else in the file changes.

- [ ] **Step 4: Run what the change touches**

```bash
npm run test:e2e -- tests/e2e/shell.spec.ts tests/e2e/sign-in.spec.ts
npm run lint && npm run typecheck
```

Expected: all pass. `git status --short` lists only the two files of this task.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/(app)/layout.tsx' tests/e2e/shell.spec.ts
git commit -m "fix: somebody signed out is sent nothing of the app's frame (#90)"
```

End the commit message with an empty line and the two attribution lines the dispatch gives.

## Sweep

### Task 2: The layout redirects itself, so no tab keeps a layout without its menu

**Files:**
- Modify: `src/app/(app)/layout.tsx`
- Modify: `docs/circuit/sectors/platform.md`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: from Task 1 the layout with its early return, and its test, which stays as it is. `requireUser()` from `@/modules/access/check`: it gives the signed-in user or redirects to `/sign-in`.
- Produces: nothing another file uses.

Review #1 found it and the spec's Amendment 3 decides it: the browser keeps the layout without its frame as a good answer. After Back while signed out and a sign-in in another tab, Back in the first tab shows a page without the menu. With `requireUser()` in the layout, what the browser keeps is a redirect. Every page keeps its own `requireUser`.

This code was run before the task was written: the new test failed without the change and passed with it. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`. Commands run from the worktree's root.

- [ ] **Step 1: Apply the test only**

````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 73befee..a684144 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -1,5 +1,5 @@
 import { expect, test, type Page } from '@playwright/test'
-import { createUser, setUpAndSignIn } from './helpers'
+import { createUser, setUpAndSignIn, signIn } from './helpers'
 
 test.setTimeout(180_000)
 
@@ -87,3 +87,33 @@ test('somebody signed out is sent nothing of the menu', async ({ browser, reques
   }
   await page.close()
 })
+
+test('the menu is there after Back in a tab that was signed out and is signed in from another one', async ({
+  browser,
+}) => {
+  const context = await browser.newContext()
+  const page = await context.newPage()
+  const user = await createUser()
+  const own = { ...user, ...(await setUpAndSignIn(page, user)) }
+  await entries(page).filter({ hasText: 'Rumah tangga' }).click()
+  await expect(page).toHaveURL('/households')
+  await entries(page).filter({ hasText: 'Pembukuan' }).click()
+  await expect(page).toHaveURL('/books')
+
+  await page.getByRole('button', { name: 'Keluar' }).click()
+  await expect(page).toHaveURL('/sign-in')
+  // What the browser keeps of this answer is used again below.
+  await page.goBack()
+  await expect(page).toHaveURL('/sign-in')
+  await expect(page.locator('input[name=username]')).toBeVisible()
+
+  const other = await context.newPage()
+  await other.goto('/sign-in')
+  await signIn(other, own)
+  await expect(other).toHaveURL('/')
+
+  await page.goBack()
+  await expect(entries(page)).toHaveCount(7)
+  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible()
+  await context.close()
+})
````

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:e2e -- tests/e2e/shell.spec.ts` (about a minute)

Expected: only the new test fails, at `toHaveCount(7)`: received 0.

- [ ] **Step 3: Apply the change**

````diff
diff --git a/docs/circuit/sectors/platform.md b/docs/circuit/sectors/platform.md
index d947d7d..6f0e0bb 100644
--- a/docs/circuit/sectors/platform.md
+++ b/docs/circuit/sectors/platform.md
@@ -25,4 +25,4 @@ The app's skeleton, the database's migrations, the checks and CI: what every oth
 - Each check that needs a database makes one of its own and drops it, so several worktrees can run the checks at once. The development database is shared by all of them. (#3)
 - The real-data guard judges paths, not contents: that `tests/fixtures/` holds invented data only is for people and reviews. (#3)
 - The dependency audit and the code scan also run on `main` once a week, from a workflow of their own, so that GitHub switching an idle schedule off never switches CI off. (#24)
-- The answer to a page that redirects carries what its layouts rendered, so the app's layout renders nothing but the page while nobody is signed in. (#90)
+- The answer to a page that redirects carries what its layouts rendered, so the app's layout redirects somebody signed out before it renders anything. What protects a page stays its own `requireUser`. (#90)
diff --git a/src/app/(app)/layout.tsx b/src/app/(app)/layout.tsx
index 2d8d018..4ac0c44 100644
--- a/src/app/(app)/layout.tsx
+++ b/src/app/(app)/layout.tsx
@@ -1,6 +1,6 @@
 import { AppShell } from '@/components/ui/app-shell'
 import { BackupNotice } from '@/components/ui/backup-notice'
-import { currentUser } from '@/modules/access/check'
+import { requireUser } from '@/modules/access/check'
 import { SignedInAs } from '@/modules/access/signed-in-as'
 import { getTranslations } from 'next-intl/server'
 
@@ -8,10 +8,9 @@ type Props = { children: React.ReactNode; notices: React.ReactNode }
 
 export default async function AppLayout({ children, notices }: Props) {
   const t = await getTranslations('common')
-  // A layout protects nothing: it is not rendered again between pages. Every page calls `requireUser` itself.
-  const user = await currentUser()
-  // The page redirects, but the answer to a redirect carries what the layout rendered.
-  if (!user) return children
+  // A layout protects nothing: it is not rendered again between pages, so every page calls `requireUser` itself.
+  // This one does too because the answer to a redirect carries what the layout rendered.
+  const user = await requireUser()
 
   return (
     <AppShell
````

- [ ] **Step 4: Run what the change touches**

```bash
npm run test:e2e -- tests/e2e/shell.spec.ts tests/e2e/sign-in.spec.ts
npm run lint
npm run typecheck
```

Expected: 10 browser tests pass, the one of Task 1 among them; lint and types are clean. `git status --short` lists only the three files of this task.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/(app)/layout.tsx' docs/circuit/sectors/platform.md tests/e2e/shell.spec.ts
git commit -m "fix: no tab keeps the app's layout without its menu (#90)"
```

End the commit message with an empty line and the two attribution lines the dispatch gives.

## By hand

The racer did this before the lap, on the same code with #84's `default.tsx` beside it: with `BACKUP_STATE_DIR` naming a folder of old times, all six bodies held the date of the last good backup before the change, and none held it, or the line, after it. The same holds with Task 2's layout.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one small change and its test, one review |
| 2 | 2 | the sweep: the one item of review #1 |
