# The sign-in pages are served under `npm run dev` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Under `npm run dev` the three pages below `/sign-in` open again, and a start of `next dev` leaves no `AGENTS.md` in the checkout.

**Architecture:** The layout `(app)` has a named slot with a catch-all, so strict route matching needs a `default.tsx` beside it. It asks for a signed-in user first and then says "not found". A unit test calls Next's own check on the files of `src/app`; two browser tests hold what an unknown address answers. Two settings of Next.js stop the file.

**Tech Stack:** Next.js 16.5.3, Vitest 5, Playwright.

**Spec:** https://github.com/fendyjong/treasury/issues/84#issuecomment-8223549555 (version 3, with Amendment 1)

## Global Constraints

- `src/app/(app)/default.tsx` calls `await requireUser()` first and `notFound()` second. Nothing else in the routes changes, `src/app/(app)/layout.tsx` included.
- The deprecated setting `looseRouteMatching` is not used. `next.config.ts` gains `agentRules: false` and `experimental.agentUpgrade: false`, and nothing else.
- Signed out, a browser at an unknown address lands on the sign-in page and sees no menu. The body of the redirect still carries the menu's labels and addresses, as that of every page under the sidebar does; that is accepted here and belongs to #90 (Amendment 1).
- Signed in, an unknown address has the status 404, the text `This page could not be found.` and the menu.
- `src/app/routes.test.ts` expects `{ unmatchedAppPages: [], incompatibleParallelRouteSlots: [] }` of `normalizeCatchAllRoutes(appPaths, undefined, { strictRouteMatching: true, defaultAppPaths })`, and a comment says that it imports an internal of Next.js, so an update may need the call adjusted; when the function is gone, one browser test against `next dev` replaces it.
- No `AGENTS.md` is committed.
- `docs/circuit/` gets no line. Running the browser tests against `next dev` is not in this issue.
- The repository is public: invented examples only.
- The pull request closes #84 and #91.
- Spec mismatch: the spec says the test of somebody signed out first calls `page.context().clearCookies()`; the code has a proxy that sends the session's cookie again with the answer to every GET of a page (`src/proxy.ts:13`), so an answer still on its way after the sign-in puts the cookie back, and the visitor is signed in (seen in CI on 06f723d); the plan follows the code: the test opens a page of its own with `browser.newPage()`, which never had a cookie.
- Spec check: 1 mismatches the code settles, 0 decisions, at c1f1439

---

### Task 1: The default page, its tests and the two settings

**Files:**
- Create: `src/app/(app)/default.tsx`
- Create: `src/app/routes.test.ts`
- Modify: `next.config.ts`
- Modify: `next.config.test.ts`
- Modify: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: `requireUser()` from `src/modules/access/check.ts` and the helper `entries(page)` in `tests/e2e/shell.spec.ts`, both as they are.
- Produces: nothing another file uses.

Commands run from the worktree's root. A command with `scripts/with-env.sh` needs the development database, which is running.

- [ ] **Step 1: Write the failing unit tests**

Create `src/app/routes.test.ts`:

```ts
// Two internals of Next.js: an update of it may need the call below adjusted. When the check is gone, one browser test
// against `next dev` that opens /sign-in replaces this file.
import { normalizeCatchAllRoutes } from 'next/dist/server/lib/router-utils/normalize-catchall-routes'
import { normalizeAppPath } from 'next/dist/shared/lib/router/utils/app-paths'
import { readdir } from 'node:fs/promises'
import { expect, test } from 'vitest'

// Only `next dev` applies the check, and it drops a page that fails it: the page is then not found there.
test('every page builds a complete route under `next dev`', async () => {
  const files = await readdir('src/app', { recursive: true })
  const named = (name: string) =>
    files.filter((file) => `/${file}`.endsWith(`/${name}.tsx`)).map((file) => `/${file.slice(0, -'.tsx'.length)}`)

  const appPaths: Record<string, string[]> = {}
  for (const page of named('page')) (appPaths[normalizeAppPath(page)] ??= []).push(page)
  expect(Object.keys(appPaths)).toContain('/sign-in')

  const defaultAppPaths = named('default')
  expect(normalizeCatchAllRoutes(appPaths, undefined, { strictRouteMatching: true, defaultAppPaths })).toEqual({
    unmatchedAppPages: [],
    incompatibleParallelRouteSlots: [],
  })
})
```

Append to `next.config.test.ts`, after an empty line:

```ts
test('`next dev` writes no AGENTS.md into the checkout', () => {
  expect(nextConfig).toMatchObject({ agentRules: false, experimental: { agentUpgrade: false } })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bash scripts/with-env.sh npx vitest run src/app/routes.test.ts next.config.test.ts`

Expected: 2 failed, 1 passed. The first names `/(auth)/sign-in/page`, `/(auth)/sign-in/reset/page` and `/(auth)/sign-in/setup/page` in `unmatchedAppPages`; the second misses `agentRules` and `agentUpgrade`.

- [ ] **Step 3: Write the browser tests**

Append to `tests/e2e/shell.spec.ts`, after an empty line:

```ts
test('an unknown address sends somebody signed out to the sign-in page, without the menu', async ({ browser }) => {
  // Not the page signed in above with its cookies cleared: an answer still on its way sends the session's cookie again.
  const page = await browser.newPage()
  await page.goto('/nothing-here')
  await expect(page).toHaveURL('/sign-in')
  await expect(page.locator('input[name=username]')).toBeVisible()
  await expect(entries(page)).toHaveCount(0)
  await page.close()
})

test('an unknown address is not found inside the menu for somebody signed in', async ({ page }) => {
  expect((await page.goto('/nothing-here'))?.status()).toBe(404)
  await expect(page.getByText('This page could not be found.')).toBeVisible()
  await expect(entries(page)).toHaveCount(7)
})
```

- [ ] **Step 4: Run them to see them fail**

Run: `npm run test:e2e -- tests/e2e/shell.spec.ts` (about a minute; it builds the app first)

Expected: the two new tests fail, the first at the address (it stays `/nothing-here`), the second at the seven entries of the menu (it finds none); the other three pass.

- [ ] **Step 5: Write the default page and the settings**

Create `src/app/(app)/default.tsx`:

```tsx
import { requireUser } from '@/modules/access/check'
import { notFound } from 'next/navigation'

export default async function NoPage() {
  await requireUser()
  notFound()
}
```

`next.config.ts` becomes:

```ts
import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  // A worktree lies inside the main checkout; without this Next.js may pick the outer lockfile's folder.
  turbopack: { root: __dirname },
  // Without this and `agentUpgrade` below, `next dev` writes AGENTS.md into the checkout at every start.
  agentRules: false,
  // A file of 20 MB and the form around it. Both are needed: the second cuts a larger form off without an error.
  experimental: { serverActions: { bodySizeLimit: '21mb' }, proxyClientMaxBodySize: '21mb', agentUpgrade: false },
}

export default createNextIntlPlugin()(nextConfig)
```

- [ ] **Step 6: Run everything the change touches**

```bash
bash scripts/with-env.sh npx vitest run src/app next.config.test.ts
npm run test:e2e -- tests/e2e/shell.spec.ts tests/e2e/people.spec.ts
npm run lint && npm run typecheck
```

Expected: all pass; `tests/e2e/people.spec.ts` still finds 404 at `/households/nothing-here`. `git status --short` lists only the five files of this task.

- [ ] **Step 7: Commit**

```bash
git add 'src/app/(app)/default.tsx' src/app/routes.test.ts next.config.ts next.config.test.ts tests/e2e/shell.spec.ts
git commit -m "fix: the sign-in pages are served under npm run dev (#84, #91)"
```

End the commit message with an empty line and the two attribution lines the dispatch gives.

## By hand, after the lap

The racer does this once on the integrated commit, not the driver of Task 1, and writes the result in the pull request.

1. Start `next dev` on a free port with a throwaway database and an invented user.
2. Its output has no "do not match any complete route"; `/sign-in`, `/sign-in/setup` and `/sign-in/reset` answer 200; a browser signs in.
3. Signed out, an unknown address leads to the sign-in page; signed in, it is a 404 inside the menu.
4. `git status --short` after the start is empty: no `AGENTS.md` and nothing else. When something is still written, it is filed as an issue and left.
5. Stop only that server and drop only that database.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one small change; its tests and its settings are reviewed together |
