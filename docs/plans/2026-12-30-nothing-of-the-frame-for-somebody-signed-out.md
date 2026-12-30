# Somebody signed out is sent nothing of the app's frame: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The answer to somebody who is signed out holds no menu and no line on old backups.

**Architecture:** Next.js renders a layout beside its page, so the body of a page's redirect already holds what the layout rendered. `AppLayout` therefore gives the page alone while nobody is signed in, and the page redirects as before.

**Tech Stack:** Next.js 16.5.3, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/90#issuecomment-8223995249 (version 4, with Amendments 1 and 2)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at 222a9dd
- Spec mismatch: the spec says that the browser is signed out with `clearCookies()`; the code has a proxy that sends the session cookie again with every GET answer, so one still on its way puts it back (src/proxy.ts:12); the plan follows the code and opens a page of its own with `browser.newPage()`, which never had a cookie (Amendment 2).
- `AppLayout` returns the page alone right after `const user = await currentUser()` when `user` is null: no menu, no backup line, no notices. The comment above gains the reason: the answer to a redirect carries what the layout rendered.
- `account={user && …}` becomes `account={<SignedInAs … />}`.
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
  // `clearCookies` is not enough: an answer still on its way brings the session cookie back.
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

## By hand

The racer did this before the lap, on the same code with #84's `default.tsx` beside it: with `BACKUP_STATE_DIR` naming a folder of old times, all six bodies held the date of the last good backup before the change, and none held it, or the line, after it.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one small change and its test, one review |
