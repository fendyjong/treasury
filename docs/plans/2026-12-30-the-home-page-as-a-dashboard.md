# The Home Page as a Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The home page shows the books of one taxpayer at a glance: four boxes, income and expenses by month, the cash and bank balances, a ring of the expenses, quick links and the latest entries, each figure beside last year's.

**Architecture:** `dashboardOf` in `dashboard.ts` gathers every figure through the reports that exist, so a figure holds only what the signed-in user may see. Two components without state draw the bars and the ring as plain elements. The page picks the taxpayer and the year from the address and shows each block only with its right.

**Tech Stack:** Next.js server components, Tailwind, next-intl, Kysely on Postgres, Vitest, Playwright. No new dependency.

**Spec:** https://github.com/fendyjong/treasury/issues/45#issuecomment-8217216521 (version 5, amendments 1 and 2 included)

## Global Constraints

- Spec check: 1 mismatches the code settles, 4 decisions, at 1c5f808
- The plan was first written against #46's branch at 43ecaf8. #46 is on `main` since 6a0d304, merged in at 1c5f808; there the check was held once more and every diff below applies as it is.
- Spec mismatch: the spec writes the month labels with `Intl.DateTimeFormat(locale, { month: 'short' })`; the code has the rule that a date is always shown with an explicit time zone (docs/development.md, "A date or time is always shown with an explicit time zone"); the plan follows the code and adds `timeZone: 'UTC'`, as §2 does for the days.
- Spec decision: the balances. §4 has three columns, account, now and last year, in a third of the page from `lg`, and lets a wide table scroll. Seen in Chromium with amounts in the billions: at 1440 px last year's amount is cut in the middle, so `Rp 5.958.000.000,00` reads as `Rp 5.958`; at 1024 px this year's amount is cut too; at 375 px last year's is. Nothing shows that the table scrolls. Options: (a) last year's amount under this year's in one column, with both heads under each other, and three blocks in a row only from `xl`, two from `lg`: every amount is whole at 375, 1024 and 1440 px; at 1024 px the quick links stand alone in a second row; (b) the spec's columns, with the balances over the whole width; (c) as the spec says. The racer recommends (a). — decided: (a) (brainstormer, from §4 "nothing runs off the page"; amendment 2, v5)
- Spec decision: the total inside the ring. The drawing has the total of the expenses in the middle of the ring; §5 gives `RingChart` only its parts and says nothing of a total. The total also differs from the box "Expenses" when an account is below zero, because such an account is not in the ring. Options: (a) no total: the box above has it; (b) the total of the parts in the middle, in small type. The racer recommends (a). — decided: (b), as the property `total` of `RingChart`, a text ready to show (brainstormer, from the drawing the owner chose, `prototype/dashboard.html`; amendment 2, v5)
- Spec decision: the table of the latest entries. §4 wants it "as the journal shows them"; the journal's table is written inside `src/app/(app)/books/[taxpayer]/page.tsx`, which §1 does not list as edited. Options: (a) move that table, unchanged, into a component `EntriesTable` in `src/modules/books/components/` that both pages use; (b) a second copy in the home page. The racer recommends (a), by the ruling on reusable components. — decided: (a) (brainstormer, from the sector `platform`; amendment 2, v5)
- Spec decision: very old years. An entry may be dated from the year 1 on. §2 lists every year from the earliest entry, and §3 compares with the year before, but the year before 1 is no day and the database refuses it, so the page would fail. A mistyped year such as 0202 also gives a list of some 1,800 years. Options: (a) the list begins at the year 2 at the earliest, and a mistyped year gives a long list until the entry is corrected; (b) the list begins at a later fixed year, for example 1900, and older entries count only in the balances. The racer recommends (a). — decided: (a) (brainstormer, a technical point; amendment 2, v5)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports. No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- These are figures of money. The expected numbers in the tests are worked out by hand from the spec's rules, never taken from what the code returns. When a test and the code differ, work the number out again from the spec; never change the number to what came out.
- An amount is text with a dot, added and compared as whole hundredths (`toHundredths`), never as a floating-point number. A share and a height are numbers, made only for showing.
- Figures rest only on what the signed-in user may see. A function that reads figures asks `books.report.view` itself and answers `null` without it. `HiddenBefore` and `Hidden`, under the boxes in this order, say how many entries are left out.
- The current year runs from 1 January to today in the taxpayer's zone and is compared with the same days of last year; an earlier year is whole. This year's bars stop today; last year's twelve are whole.
- Nothing tells a user whether a taxpayer they may not open exists.
- The charts are readable without colour, by place, shade and text, and by a screen reader, from the table that only it reads and the list beside the ring.
- The two charts share one scale, `max`. The ring has at most four parts, and their total, which a screen reader reads too, in the middle.
- No API and no route. No chart library, no client component, no animation. No component holds a literal screen text. No hex colour in a component. No new dependency.
- The files under `docs/circuit/` and `prototype/` are not edited: the circuit already says what this plan builds.
- Comments say only why, in one line, in the plain English of the files around them.

**While a lap runs:** a driver runs only the commands its task names, never `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`, and `src/db/types.ts` is in the repository. `npx prettier --write <file>` puts imports and classes in the project's order.

**The code was run as a whole before this plan was written**, on a throwaway copy of the branch: lint, types, the unit tests named here and the browser test `home` passed. Playwright looks for its arguments in the whole path of a file, so `home` alone matches every file under `/home`: name the files with `.spec.ts`.

**For the racer, not for a driver** (the director's orders): push early and open a draft pull request; look at the page at 375, 1024 and 1440 px, light and dark, with amounts in the billions and with empty books, before review #1; ask the director for the landing order before the last full review; when `main` moves, merge it in, never rebase; run `scan-public.sh` before every push and every public text; one full check at a time.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | disjoint files; neither depends on anything |
| 2 | 3 | uses both |
| 3 | 4 | needs the page |
| 4 | 5, 6, 7 | the sweep; disjoint files, none needs another |

---


### Task 1: The figures

**Files:**
- Create: `src/modules/books/dashboard.ts`
- Modify: `src/modules/books/reports.ts`
- Modify: `src/modules/books/ledger.ts`
- Test: `src/modules/books/dashboard.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing from another task.
- Produces: `firstYear(taxpayer: string): Promise<string | null>` (YYYY) and `is_self: boolean` on each answer of `booksOf`, in `ledger.ts`; `byMonth(taxpayer: string, year: string, lastDay?: string): Promise<{ income: string; expense: string }[] | null>` in `reports.ts`; in `dashboard.ts` `type RingPart = { name: string | null; share: number; before: number }` and `dashboardOf(taxpayer: string, year: string, today: string)`, which answers `null` or `{ period: { from, to }, lastPeriod: { from, to }, income: { now, before }, expense: { now, before }, result: { now, before }, cash: { accounts: { id, code, name, now, before }[], now, before }, months: { now: ({ income, expense } | null)[], before: { income, expense }[] }, ring: { parts: RingPart[], total }, hidden: number, hiddenBefore: number }`, every amount a text with a dot.

`movements` of `reports.ts` is split so that `byMonth` sums the very same lines: `linesIn` holds the entries that count, `withSums` puts sums beside accounts. The other reports do not change, and `reports.test.ts` must pass untouched.

- [ ] **Step 1: Apply the tests**

Copy the two diffs of this task out of the brief by a script, not by retyping, each to a file outside the checkout. Then `git apply <tests file>`.

- [ ] **Step 2: See them fail**

Run: `npm test -- books/dashboard`
Expected: FAIL, `./dashboard` cannot be resolved.

- [ ] **Step 3: Apply the code**

`git apply <code file>`. When a hunk does not apply because the file moved on, make the same change by hand and say so in the report.

- [ ] **Step 4: See everything pass**

Run: `npm run lint && npm run typecheck && npm test -- books/dashboard books/reports books/ledger`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add 'src/modules/books/dashboard.ts' 'src/modules/books/reports.ts' 'src/modules/books/ledger.ts' 'src/modules/books/dashboard.test.ts'
git commit -m "feat: the figures of the dashboard (#45)"
```

- [ ] **Step 6: Prove the tests**

One at a time: make the break, run the named test file, quote the failure in the report, undo with `git checkout -- <file>`.

- In `dashboard.ts` make `period` always `whole`: "this year stops today" fails on its first line, 2026-12-31 for 2026-03-15.
- In `dashboard.ts` take `accountsOf` for `viewableAccounts`: "each user gets the figures of what they may see" fails, because the keeper gets the private account.
- In `reports.ts` remove `.where(isVisible(accounts))` from `linesIn`: the same test fails on the keeper's income, 309.00 for 300.00.
- In `reports.ts` remove `.where('v.cancelled', '=', false)`: "the months sum to the profit and loss" fails.

**The tests:**

```diff
diff --git a/src/modules/books/dashboard.test.ts b/src/modules/books/dashboard.test.ts
new file mode 100644
index 0000000..bcd166e
--- /dev/null
+++ b/src/modules/books/dashboard.test.ts
@@ -0,0 +1,271 @@
+import { db } from '@/db/client'
+import { addGrant, signInAs } from '@/modules/access/test-support'
+import { beforeEach, expect, test, vi } from 'vitest'
+import { dashboardOf } from './dashboard'
+import { cancelEntry } from './entries'
+import { firstYear } from './ledger'
+import { sumOf } from './money'
+import { balanceSheet, byMonth, profitLoss } from './reports'
+import { addPrivateCash, enter, openBooksOfKeeper } from './test-support'
+
+vi.mock('next/headers', () => import('@/modules/access/test-support'))
+vi.mock('next/navigation', () => import('@/modules/access/test-support'))
+vi.mock('next-intl/server', () => import('./test-support'))
+
+const TODAY = '2026-03-15'
+
+let keeper: string
+let owner: string
+let other: string
+let taxpayer: string
+
+beforeEach(async () => {
+  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
+})
+
+const move = (date: string, debit: string, credit: string, amount: number) =>
+  enter(taxpayer, date, [
+    [debit, amount],
+    [credit, -amount],
+  ])
+const give = (to_user_id: string, actions: string[]) =>
+  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)
+const addExpense = (code: string) =>
+  db
+    .insertInto('books_accounts')
+    .values({ taxpayer_id: taxpayer, code, name: `Cost ${code}`, type: 'expense', flow: 'operating' })
+    .execute()
+const addCash = (code: string, archived_at: Date | null = null) =>
+  db
+    .insertInto('books_accounts')
+    .values({
+      taxpayer_id: taxpayer,
+      code,
+      name: `Cash ${code}`,
+      type: 'asset',
+      flow: 'operating',
+      is_cash: true,
+      owner_user_id: keeper,
+      archived_at,
+    })
+    .execute()
+const dashboard = async (year = '2026') => (await dashboardOf(taxpayer, year, TODAY))!
+const balances = ({ cash }: Awaited<ReturnType<typeof dashboard>>) =>
+  cash.accounts.map(({ code, now, before }) => [code, now, before])
+const month = (income: string, expense: string) => ({ income, expense })
+const NONE = month('0.00', '0.00')
+
+/** Nine entries that count up to 15 March 2026, three of them up to 15 March 2025; one is cancelled, one is ahead. */
+async function twoYears() {
+  await move('2025-01-10', '1000', '4000', 100)
+  await move('2025-02-01', '5000', '1000', 30)
+  await move('2025-03-15', '1100', '4000', 40)
+  await move('2025-03-16', '1000', '4000', 7)
+  await move('2025-11-05', '5100', '1100', 20)
+  await move('2026-01-05', '1000', '4000', 250)
+  await cancelEntry(taxpayer, await move('2026-01-06', '1000', '4000', 77), 1)
+  await move('2026-02-10', '1100', '4100', 50)
+  await move('2026-02-11', '5000', '1000', 60)
+  await move('2026-03-15', '5100', '1100', 15)
+  await move('2026-03-16', '1000', '4000', 999)
+}
+
+test('this year stops today and stands beside the same days of last year', async () => {
+  await twoYears()
+  const found = await dashboard()
+  expect(found.period).toEqual({ from: '2026-01-01', to: '2026-03-15' })
+  expect(found.lastPeriod).toEqual({ from: '2025-01-01', to: '2025-03-15' })
+  // Income 250 + 50, before 100 + 40. Expenses 60 + 15, before 30.
+  expect(found.income).toEqual({ now: '300.00', before: '140.00' })
+  expect(found.expense).toEqual({ now: '75.00', before: '30.00' })
+  expect(found.result).toEqual({ now: '225.00', before: '110.00' })
+  // 1000: 100 - 30 = 70 a year ago, then + 7 + 250 - 60 = 267. 1100: 40 a year ago, then - 20 + 50 - 15 = 55.
+  expect(balances(found)).toEqual([
+    ['1000', '267.00', '70.00'],
+    ['1100', '55.00', '40.00'],
+  ])
+  expect([found.cash.now, found.cash.before]).toEqual(['322.00', '110.00'])
+  // The same as the reports say for these days.
+  const report = (await profitLoss(taxpayer, found.period))!
+  expect([report.income.total, report.expense.total, report.result]).toEqual(['300.00', '75.00', '225.00'])
+  const { asset } = (await balanceSheet(taxpayer, TODAY))!
+  expect(sumOf(asset.rows.filter(({ account }) => account.is_cash).map(({ amount }) => amount))).toBe('322.00')
+})
+
+test('an earlier year is whole, and so is the one before it', async () => {
+  await twoYears()
+  const found = await dashboard('2025')
+  expect(found.period).toEqual({ from: '2025-01-01', to: '2025-12-31' })
+  expect(found.lastPeriod).toEqual({ from: '2024-01-01', to: '2024-12-31' })
+  // Income 100 + 40 + 7, expenses 30 + 20.
+  expect(found.income).toEqual({ now: '147.00', before: '0.00' })
+  expect(found.expense).toEqual({ now: '50.00', before: '0.00' })
+  expect(found.result).toEqual({ now: '97.00', before: '0.00' })
+  expect(balances(found)).toEqual([
+    ['1000', '77.00', '0.00'],
+    ['1100', '20.00', '0.00'],
+  ])
+  expect(found.months.now).toHaveLength(12)
+  expect(found.months.now[10]).toEqual(month('0.00', '20.00'))
+  expect(found.months.now).not.toContain(null)
+  expect(found.ring.parts).toEqual([
+    { name: 'Expenses', share: 0.6, before: 0 },
+    { name: 'Taxes', share: 0.4, before: 0 },
+  ])
+})
+
+test('the months of this year stop today, and those of last year are whole', async () => {
+  await twoYears()
+  const { months } = await dashboard()
+  expect(months.now).toEqual([
+    month('250.00', '0.00'),
+    month('50.00', '60.00'),
+    month('0.00', '15.00'),
+    ...Array(9).fill(null),
+  ])
+  expect(months.before).toEqual([
+    month('100.00', '0.00'),
+    month('0.00', '30.00'),
+    month('47.00', '0.00'),
+    ...Array(7).fill(NONE),
+    month('0.00', '20.00'),
+    NONE,
+  ])
+})
+
+test('the months sum to the profit and loss of the same days', async () => {
+  await twoYears()
+  const all = (await byMonth(taxpayer, '2026'))!
+  // With the 999 of 16 March, and without the 77 that was cancelled.
+  expect(all[2]).toEqual(month('999.00', '15.00'))
+  const { income, expense } = (await profitLoss(taxpayer, { from: '2026-01-01', to: '2026-12-31' }))!
+  expect([income.total, expense.total]).toEqual(['1299.00', '75.00'])
+  expect(sumOf(all.map((one) => one.income))).toBe('1299.00')
+  expect(sumOf(all.map((one) => one.expense))).toBe('75.00')
+})
+
+test('a cash account at zero is listed, an archived one only with a balance in one of the two years', async () => {
+  await twoYears()
+  await addCash('1010')
+  await addCash('1020')
+  await addCash('1030')
+  await move('2025-02-20', '1030', '3000', 5)
+  await move('2025-12-01', '1000', '1030', 5)
+  await db
+    .updateTable('books_accounts')
+    .set({ archived_at: new Date() })
+    .where('code', 'in', ['1020', '1030'])
+    .execute()
+  const found = await dashboard()
+  expect(balances(found)).toEqual([
+    ['1000', '272.00', '70.00'],
+    ['1010', '0.00', '0.00'],
+    ['1030', '0.00', '5.00'],
+    ['1100', '55.00', '40.00'],
+  ])
+  expect([found.cash.now, found.cash.before]).toEqual(['327.00', '115.00'])
+})
+
+test('up to three expense accounts are a part each, with last year beside them', async () => {
+  await move('2025-01-02', '5000', '1000', 30)
+  await move('2025-06-02', '5100', '1000', 90)
+  await move('2026-01-02', '5000', '1000', 60)
+  await move('2026-01-03', '5100', '1000', 20)
+  // Up to 15 March last year there was only the first account.
+  expect((await dashboard()).ring.parts).toEqual([
+    { name: 'Expenses', share: 0.75, before: 1 },
+    { name: 'Taxes', share: 0.25, before: 0 },
+  ])
+  await addExpense('5200')
+  await move('2026-01-04', '5200', '1000', 80)
+  expect((await dashboard()).ring.parts).toEqual([
+    { name: 'Cost 5200', share: 0.5, before: 0 },
+    { name: 'Expenses', share: 0.375, before: 1 },
+    { name: 'Taxes', share: 0.125, before: 0 },
+  ])
+})
+
+test('more accounts are the three largest and the rest, without one that is not above zero', async () => {
+  for (const code of ['5200', '5300', '5400', '5500']) await addExpense(code)
+  await move('2025-01-02', '5000', '1000', 30)
+  await move('2025-01-03', '5300', '1000', 10)
+  await move('2026-01-02', '5400', '1000', 2)
+  await move('2026-01-02', '5300', '1000', 8)
+  await move('2026-01-02', '5200', '1000', 20)
+  await move('2026-01-02', '5100', '1000', 20)
+  await move('2026-01-02', '5000', '1000', 50)
+  // More came back than was spent.
+  await move('2026-01-03', '1000', '5500', 10)
+  const { ring, expense } = await dashboard()
+  // The ring is of 50 + 20 + 20 + 8 + 2 = 100, the box of 90. Last year it was 30 and 10 of 40.
+  expect(ring.parts).toEqual([
+    { name: 'Expenses', share: 0.5, before: 0.75 },
+    { name: 'Taxes', share: 0.2, before: 0 },
+    { name: 'Cost 5200', share: 0.2, before: 0 },
+    { name: null, share: 0.1, before: 0.25 },
+  ])
+  expect(ring.parts.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1)
+  expect([ring.total, expense.now]).toEqual(['100.00', '90.00'])
+})
+
+test('without an expense above zero the ring has no part', async () => {
+  await move('2026-01-03', '1000', '5000', 10)
+  expect((await dashboard()).ring.parts).toEqual([])
+})
+
+test('each user gets the figures of what they may see, and the number of entries left out', async () => {
+  await twoYears()
+  await addPrivateCash(taxpayer, owner)
+  await give(owner, ['books.report.view', 'books.entry.create', 'books.account.view', 'books.account.post'])
+  await signInAs(owner)
+  await move('2025-02-20', '1900', '4000', 4)
+  await move('2026-02-20', '1900', '4000', 9)
+
+  // The owner of the private account sees everything: 300 + 9, 140 + 4, and 4 + 9 = 13 on the account.
+  const all = await dashboard()
+  expect(all.income).toEqual({ now: '309.00', before: '144.00' })
+  expect(all.months.now[1]).toEqual(month('59.00', '60.00'))
+  expect(balances(all)).toContainEqual(['1900', '13.00', '4.00'])
+  expect([all.cash.now, all.cash.before]).toEqual(['335.00', '114.00'])
+  expect([all.hidden, all.hiddenBefore]).toEqual([0, 0])
+
+  // The keeper sees neither the account nor the two entries on it.
+  await signInAs(keeper)
+  const own = await dashboard()
+  expect(own.income).toEqual({ now: '300.00', before: '140.00' })
+  expect(own.months.now[1]).toEqual(month('50.00', '60.00'))
+  expect(own.months.before[1]).toEqual(month('0.00', '30.00'))
+  expect(balances(own).map(([code]) => code)).toEqual(['1000', '1100'])
+  expect([own.cash.now, own.cash.before]).toEqual(['322.00', '110.00'])
+  expect([own.hidden, own.hiddenBefore]).toEqual([2, 1])
+
+  // With the reports and no account there is nothing to sum: 9 + 2 entries are left out, 3 + 1 of them a year ago.
+  await give(other, ['books.report.view'])
+  await signInAs(other)
+  const nothing = await dashboard()
+  expect([nothing.income.now, nothing.expense.now, nothing.cash.now]).toEqual(['0.00', '0.00', '0.00'])
+  expect([nothing.cash.accounts, nothing.ring.parts]).toEqual([[], []])
+  expect([nothing.hidden, nothing.hiddenBefore]).toEqual([11, 4])
+})
+
+test('without the right to reports there are no figures, and without access no first year', async () => {
+  await twoYears()
+  await signInAs(other)
+  expect(await firstYear(taxpayer)).toBeNull()
+  await give(other, ['books.entry.view', 'books.account.view'])
+  expect(await dashboardOf(taxpayer, '2026', TODAY)).toBeNull()
+  expect(await byMonth(taxpayer, '2026')).toBeNull()
+  expect(await firstYear(taxpayer)).toBe('2025')
+})
+
+test('the first year counts a cancelled entry and a hidden one, and has four digits', async () => {
+  expect(await firstYear(taxpayer)).toBeNull()
+  await cancelEntry(taxpayer, await move('2023-05-01', '1000', '4000', 1), 1)
+  expect(await firstYear(taxpayer)).toBe('2023')
+  await addPrivateCash(taxpayer, owner)
+  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
+  await signInAs(owner)
+  await move('0987-05-01', '1900', '4000', 1)
+  await signInAs(keeper)
+  expect(await firstYear(taxpayer)).toBe('0987')
+})
```

**The code:**

```diff
diff --git a/src/modules/books/dashboard.ts b/src/modules/books/dashboard.ts
new file mode 100644
index 0000000..dddc00d
--- /dev/null
+++ b/src/modules/books/dashboard.ts
@@ -0,0 +1,89 @@
+import { can } from '@/modules/access/check'
+import 'server-only'
+import { fromHundredths, sumOf, toHundredths } from './money'
+import { balanceSheet, byMonth, profitLoss, type Section } from './reports'
+import { yearBefore, yearOf } from './today'
+import { hiddenCount, viewableAccounts } from './visible'
+
+const ZERO = BigInt(0)
+
+/** A part of the ring: an account's name, or null for the rest. The shares are ratios, 0.25 for a quarter. */
+export type RingPart = { name: string | null; share: number; before: number }
+
+const shareOf = (part: bigint, whole: bigint) => (whole === ZERO ? 0 : Number(part) / Number(whole))
+const totalOf = (rows: { amount: bigint }[]) => rows.reduce((sum, { amount }) => sum + amount, ZERO)
+
+/** The three largest expense accounts and the rest, each with its share now and last year, and what they sum to now. */
+function partsOf(now: Section<unknown>, before: Section<unknown>): { parts: RingPart[]; total: string } {
+  const aboveZero = ({ rows }: Section<unknown>) =>
+    rows.map(({ account, amount }) => ({ account, amount: toHundredths(amount) })).filter(({ amount }) => amount > ZERO)
+  // The rows come by code and the sort keeps that order on a tie.
+  const own = aboveZero(now).sort((one, other) => Number(other.amount - one.amount))
+  const last = aboveZero(before)
+  const [whole, lastWhole] = [totalOf(own), totalOf(last)]
+  const largest = own.slice(0, 3)
+  const rest = own.slice(3)
+  const lastOf = (id: string) => last.find(({ account }) => account.id === id)?.amount ?? ZERO
+  const lastRest = largest.reduce((left, { account }) => left - lastOf(account.id), lastWhole)
+  const parts = [
+    ...largest.map(({ account, amount }) => ({
+      name: account.name,
+      share: shareOf(amount, whole),
+      before: shareOf(lastOf(account.id), lastWhole),
+    })),
+    ...(rest.length > 0
+      ? [{ name: null, share: shareOf(totalOf(rest), whole), before: shareOf(lastRest, lastWhole) }]
+      : []),
+  ]
+  return { parts, total: fromHundredths(whole) }
+}
+
+/**
+ * The figures of the home page for a year, YYYY, each beside last year's; null for a user who may not see reports. The
+ * year of `today` stops at that day and is compared with the same days; an earlier one is whole.
+ */
+export async function dashboardOf(taxpayer: string, year: string, today: string) {
+  if (!(await can('books.report.view', { taxpayer }))) return null
+  const whole = yearOf(`${year}-01-01`)
+  const isCurrent = today.startsWith(year)
+  const period = isCurrent ? { from: whole.from, to: today } : whole
+  const lastPeriod = { from: yearBefore(period.from), to: yearBefore(period.to) }
+
+  const [now, last] = [(await profitLoss(taxpayer, period))!, (await profitLoss(taxpayer, lastPeriod))!]
+  const both = (of: (from: typeof now) => string) => ({ now: of(now), before: of(last) })
+
+  const standing = async (day: string) =>
+    new Map((await balanceSheet(taxpayer, day))!.asset.rows.map(({ account, amount }) => [account.id, amount]))
+  const [cashNow, cashBefore] = [await standing(period.to), await standing(lastPeriod.to)]
+  const accounts = (await viewableAccounts(taxpayer))
+    .filter(({ id, is_cash, archived_at }) => is_cash && (!archived_at || cashNow.has(id) || cashBefore.has(id)))
+    .map(({ id, code, name }) => ({
+      id,
+      code,
+      name,
+      now: cashNow.get(id) ?? '0.00',
+      before: cashBefore.get(id) ?? '0.00',
+    }))
+
+  const thisMonth = isCurrent ? Number(today.slice(5, 7)) : 12
+  const months = (await byMonth(taxpayer, year, period.to))!.map((month, index) => (index < thisMonth ? month : null))
+  const monthsBefore = (await byMonth(taxpayer, lastPeriod.from.slice(0, 4)))!
+
+  return {
+    period,
+    lastPeriod,
+    income: both(({ income }) => income.total),
+    expense: both(({ expense }) => expense.total),
+    result: both(({ result }) => result),
+    cash: {
+      accounts,
+      now: sumOf(accounts.map(({ now }) => now)),
+      before: sumOf(accounts.map(({ before }) => before)),
+    },
+    /** Twelve each. A month of this year that has not begun is null. */
+    months: { now: months, before: monthsBefore },
+    ring: partsOf(now.expense, last.expense),
+    hidden: await hiddenCount({ taxpayer, to: period.to }),
+    hiddenBefore: await hiddenCount({ taxpayer, to: lastPeriod.to }),
+  }
+}
diff --git a/src/modules/books/ledger.ts b/src/modules/books/ledger.ts
index 8c5709b..9e7e6b9 100644
--- a/src/modules/books/ledger.ts
+++ b/src/modules/books/ledger.ts
@@ -2,12 +2,12 @@ import { db } from '@/db/client'
 import type { DB } from '@/db/types'
 import { can, requireUser } from '@/modules/access/check'
 import { grantsToMe } from '@/modules/access/grants'
-import type { Transaction } from 'kysely'
+import { sql, type Transaction } from 'kysely'
 import { getTranslations } from 'next-intl/server'
 import 'server-only'
 import { standardChart } from './standard-chart'
 import { settingsOf } from './today'
-import { mayEnter } from './visible'
+import { currentEntries, mayEnter } from './visible'
 
 /** `error` is a key of the screen text `books`, or `denied`. */
 export type Answer = { ok: true } | { ok: false; error: string }
@@ -23,7 +23,7 @@ export async function booksOf(taxpayer: string) {
     .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
     .innerJoin('users as keeper', 'keeper.id', 'taxpayers.keeper_user_id')
     .select(['taxpayers.id', 'taxpayers.name', 'households.name as household', 'country'])
-    .select('taxpayers.kind')
+    .select(['taxpayers.kind', 'taxpayers.is_self'])
     // Null while the books are not open.
     .select(['currency', 'keeper.id as keeperId', 'keeper.display_name as keeperName'])
     .where('taxpayers.id', '=', taxpayer)
@@ -32,6 +32,15 @@ export async function booksOf(taxpayer: string) {
   return { ...found, zone, suggestedCurrency }
 }
 
+/** The year of the earliest entry, YYYY, a cancelled or hidden one too; null without entries or access. */
+export async function firstYear(taxpayer: string) {
+  if (!(await mayEnter(taxpayer))) return null
+  const { year } = await currentEntries(taxpayer)
+    .select(sql<string | null>`to_char(min(v.entry_date), 'YYYY')`.as('year'))
+    .executeTakeFirstOrThrow()
+  return year
+}
+
 /**
  * The ids, by name, of every taxpayer the signed-in user may have a right to: of their household, kept by them, given to
  * them, or with their account. The caller asks which right.
diff --git a/src/modules/books/reports.ts b/src/modules/books/reports.ts
index a6cb00e..b51dea3 100644
--- a/src/modules/books/reports.ts
+++ b/src/modules/books/reports.ts
@@ -35,15 +35,8 @@ export type Section<Of> = { of: Of; rows: Row[]; total: string }
 export const minus = (one: string, other: string) => fromHundredths(toHundredths(one) - toHundredths(other))
 const isDebitSide = (type: AccountType) => type === 'asset' || type === 'expense'
 
-/**
- * Debits less credits of each viewable account that has a line in the period, by code: from visible entries that are
- * not cancelled. `Before` leaves out the day itself.
- */
-async function movements(
-  taxpayer: string,
-  { from, to, before, withCash }: Period & { before?: string; withCash?: boolean }
-) {
-  const accounts = await viewableAccounts(taxpayer)
+/** The lines in a period of the visible entries that are not cancelled. `Before` leaves out the day itself. */
+function linesIn(taxpayer: string, accounts: Account[], { from, to, before }: Period & { before?: string }) {
   let lines = currentEntries(taxpayer)
     .innerJoin('books_lines as l', 'l.version_id', 'v.id')
     .where('v.cancelled', '=', false)
@@ -51,6 +44,24 @@ async function movements(
   if (from) lines = lines.where('v.entry_date', '>=', sql<Date>`${from}::date`)
   if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
   if (before) lines = lines.where('v.entry_date', '<', sql<Date>`${before}::date`)
+  return lines
+}
+
+const debitsLessCredits = sql<string>`sum(l.debit - l.credit)`
+
+/** Each account that has a sum, with it, in the order of the accounts. */
+function withSums(accounts: Account[], sums: { account_id: string; sum: string }[]) {
+  const sumOfAccount = new Map(sums.map(({ account_id, sum }) => [account_id, sum]))
+  return accounts.flatMap((account) => {
+    const sum = sumOfAccount.get(account.id)
+    return sum === undefined ? [] : [{ account, sum }]
+  })
+}
+
+/** Debits less credits of each viewable account that has a line in the period, by code. */
+async function movements(taxpayer: string, { withCash, ...period }: Period & { before?: string; withCash?: boolean }) {
+  const accounts = await viewableAccounts(taxpayer)
+  let lines = linesIn(taxpayer, accounts, period)
   if (withCash) {
     const cash = accounts.filter(({ is_cash }) => is_cash).map(({ id }) => id)
     lines = lines.where(
@@ -58,17 +69,13 @@ async function movements(
     )
   }
   const sums = await lines
-    .select(['l.account_id', sql<string>`sum(l.debit - l.credit)`.as('sum')])
+    .select(['l.account_id', debitsLessCredits.as('sum')])
     .groupBy('l.account_id')
     .execute()
-  const sumOfAccount = new Map(sums.map(({ account_id, sum }) => [account_id, sum]))
-  return accounts.flatMap((account) => {
-    const sum = sumOfAccount.get(account.id)
-    return sum === undefined ? [] : [{ account, sum }]
-  })
+  return withSums(accounts, sums)
 }
 
-type Movements = Awaited<ReturnType<typeof movements>>
+type Movements = ReturnType<typeof withSums>
 
 /** The accounts of one type, each on its own side: an income of 5 is 5 and not -5. */
 function sectionOf(type: AccountType, moved: Movements): Section<AccountType> {
@@ -102,6 +109,24 @@ export async function profitLoss(taxpayer: string, { from, to }: Period) {
   return { income: sectionOf('income', moved), expense: sectionOf('expense', moved), result: resultOf(moved) }
 }
 
+/** The income and the expenses of each of the twelve months of a year, YYYY, up to the last day. */
+export async function byMonth(taxpayer: string, year: string, lastDay = `${year}-12-31`) {
+  if (!(await can('books.report.view', { taxpayer }))) return null
+  const accounts = await viewableAccounts(taxpayer)
+  const sums = await linesIn(taxpayer, accounts, { from: `${year}-01-01`, to: lastDay })
+    .select(['l.account_id', debitsLessCredits.as('sum')])
+    .select(sql<number>`extract(month from v.entry_date)::int`.as('month'))
+    .groupBy(['l.account_id', 'month'])
+    .execute()
+  return Array.from({ length: 12 }, (_, index) => {
+    const moved = withSums(
+      accounts,
+      sums.filter(({ month }) => month === index + 1)
+    )
+    return { income: sectionOf('income', moved).total, expense: sectionOf('expense', moved).total }
+  })
+}
+
 /** The movements on cash accounts, grouped by what the other side of the entry was. */
 export async function cashFlow(taxpayer: string, { from, to }: { from: string; to: string }) {
   if (!(await can('books.report.view', { taxpayer }))) return null
```

### Task 2: The bar chart and the ring

**Files:**
- Create: `src/components/ui/bar-chart.tsx`
- Create: `src/components/ui/ring-chart.tsx`
- Test: `src/components/ui/bar-chart.test.tsx`
- Test: `src/components/ui/ring-chart.test.tsx`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing from another task.
- Produces: in `@/components/ui/bar-chart` `type Bar = { label: string; now: string | null; before: string | null }` and `BarChart({ title: string, bars: Bar[], now: string, before: string, max: string, month: string, show: (amount: string) => string })`; in `@/components/ui/ring-chart` `RingChart({ parts: number[], total: string })` and `RingKey({ index: number })`, the shade of a part for the list beside the ring.

Plain elements sized by the page: no client component, no library, no animation, no hex colour, no text of their own.

- [ ] **Step 1: Apply the tests**

Copy the two diffs of this task out of the brief by a script, not by retyping, each to a file outside the checkout. Then `git apply <tests file>`.

- [ ] **Step 2: See them fail**

Run: `npm test -- bar-chart ring-chart`
Expected: FAIL, `./bar-chart` and `./ring-chart` cannot be resolved.

- [ ] **Step 3: Apply the code**

`git apply <code file>`. When a hunk does not apply because the file moved on, make the same change by hand and say so in the report.

- [ ] **Step 4: See everything pass**

Run: `npm run lint && npm run typecheck && npm test -- bar-chart ring-chart`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add 'src/components/ui/bar-chart.tsx' 'src/components/ui/ring-chart.tsx' 'src/components/ui/bar-chart.test.tsx' 'src/components/ui/ring-chart.test.tsx'
git commit -m "feat: a bar chart and a ring chart (#45)"
```

- [ ] **Step 6: Prove the tests**

One at a time: make the break, run the named test file, quote the failure in the report, undo with `git checkout -- <file>`.

- In `bar-chart.tsx` change `part > 0 && whole > 0` to `whole > 0`: "zero, an amount below it" fails.
- In `ring-chart.tsx` start every part at 0: "each part takes its share" fails.

**The tests:**

```diff
diff --git a/src/components/ui/bar-chart.test.tsx b/src/components/ui/bar-chart.test.tsx
new file mode 100644
index 0000000..d822cd7
--- /dev/null
+++ b/src/components/ui/bar-chart.test.tsx
@@ -0,0 +1,69 @@
+import { renderToStaticMarkup } from 'react-dom/server'
+import { expect, test } from 'vitest'
+import { BarChart, type Bar } from './bar-chart'
+
+const none: Bar = { label: '', now: '0.00', before: '0.00' }
+const bars = (own: Partial<Bar>[]) =>
+  Array.from({ length: 12 }, (_, index): Bar => ({ ...none, ...own[index], label: `M${index + 1}` }))
+const draw = (own: Partial<Bar>[], max: string) =>
+  renderToStaticMarkup(
+    <BarChart
+      title="T"
+      bars={bars(own)}
+      now="2026"
+      before="2025"
+      max={max}
+      month="Col"
+      show={(amount) => `<${amount}>`}
+    />
+  )
+    .replaceAll('&lt;', '<')
+    .replaceAll('&gt;', '>')
+/** The heights of the bars, last year's before this year's for each month. */
+const heights = (html: string) => [...html.matchAll(/style="height:([^"]+)"/g)].map(([, height]) => height)
+
+test('a bar is as high as its share of the largest amount of both charts', () => {
+  const html = draw(
+    [
+      { now: '50.00', before: '25.00' },
+      { now: '200.00', before: '10.00' },
+    ],
+    '200.00'
+  )
+  expect(heights(html).slice(0, 4)).toEqual(['12.5%', '25%', '5%', '100%'])
+  expect(heights(html)).toHaveLength(24)
+})
+
+test('zero, an amount below it, a month ahead and a scale of zero have no bar', () => {
+  const html = draw(
+    [
+      { now: '0.00', before: '-5.00' },
+      { now: null, before: '10.00' },
+    ],
+    '10.00'
+  )
+  expect(heights(html).slice(0, 4)).toEqual(['0', '0', '100%', '0'])
+  expect(html.match(/invisible/g)).toHaveLength(23)
+  expect(draw([], '0.00').match(/invisible/g)).toHaveLength(24)
+})
+
+test('the table for screen readers has every figure, and the bars are hidden from them', () => {
+  const html = draw(
+    [
+      { now: '-5.00', before: '25.00' },
+      { now: null, before: '10.00' },
+    ],
+    '25.00'
+  )
+  const [picture, table] = html.split('<div class="sr-only">')
+  expect(picture).toMatch(/<h2[^>]*>T<\/h2><div aria-hidden="true"/)
+  expect(table).toContain('<th scope="col">Col</th><th scope="col">2026</th><th scope="col">2025</th>')
+  expect(table).toContain('<th scope="row">M1</th><td><-5.00></td><td><25.00></td>')
+  expect(table).toContain('<th scope="row">M2</th><td></td><td><10.00></td>')
+  expect(table.match(/<th scope="row">/g)).toHaveLength(12)
+})
+
+test('no text comes from the chart itself', () => {
+  const texts = [...draw([], '0.00').matchAll(/>([^<>]+)</g)].map(([, text]) => text)
+  expect(texts.filter((text) => !/^(T|Col|2025|2026|M\d+|0\.00)$/.test(text))).toEqual([])
+})
diff --git a/src/components/ui/ring-chart.test.tsx b/src/components/ui/ring-chart.test.tsx
new file mode 100644
index 0000000..8c4104f
--- /dev/null
+++ b/src/components/ui/ring-chart.test.tsx
@@ -0,0 +1,24 @@
+import { renderToStaticMarkup } from 'react-dom/server'
+import { expect, test } from 'vitest'
+import { RingChart, RingKey } from './ring-chart'
+
+test('each part takes its share of the ring, one after the other, in a shade of its own', () => {
+  const html = renderToStaticMarkup(<RingChart parts={[0.5, 0.2, 0.2, 0.1]} total="T" />)
+  expect(html).toContain(
+    'conic-gradient(var(--ring-1) 0% 50%, var(--ring-2) 50% 70%, var(--ring-3) 70% 90%, var(--ring-4) 90% 100%)'
+  )
+  expect(renderToStaticMarkup(<RingChart parts={[1]} total="T" />)).toContain('conic-gradient(var(--ring-1) 0% 100%)')
+})
+
+test('the ring and its keys are hidden from screen readers, and the total is the only text', () => {
+  const html = renderToStaticMarkup(
+    <>
+      <RingChart parts={[1]} total="T" />
+      <RingKey index={2} />
+    </>
+  )
+  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2)
+  expect(html).toContain('background:var(--ring-3)')
+  expect([...html.matchAll(/>([^<]+)</g)].map(([, text]) => text)).toEqual(['T'])
+  expect(html).toMatch(/<\/div><p [^>]*>T<\/p>/)
+})
```

**The code:**

```diff
diff --git a/src/components/ui/bar-chart.tsx b/src/components/ui/bar-chart.tsx
new file mode 100644
index 0000000..951ab16
--- /dev/null
+++ b/src/components/ui/bar-chart.tsx
@@ -0,0 +1,110 @@
+import { Subheading } from '@/components/catalyst/heading'
+import { Text } from '@/components/catalyst/text'
+import { toHundredths } from '@/modules/books/money'
+import clsx from 'clsx'
+
+/** A month with its amount this year and last year, as text with a dot; null while the month has not begun. */
+export type Bar = { label: string; now: string | null; before: string | null }
+
+// Without them a page in the reader's own colours has no bars.
+const shades = {
+  now: 'bg-zinc-900 forced-color-adjust-none dark:bg-zinc-200',
+  before: 'bg-zinc-300 forced-color-adjust-none dark:bg-zinc-600',
+}
+
+/** The part of the height that an amount takes; null for one without a bar. */
+function heightOf(amount: string | null, max: string) {
+  const [part, whole] = [Number(toHundredths(amount ?? '0')), Number(toHundredths(max))]
+  return part > 0 && whole > 0 ? `${(part / whole) * 100}%` : null
+}
+
+/**
+ * Two bars a month, last year's on the left, and the same figures in a table for screen readers. `now` and `before` are
+ * the years as text. Charts with the same `max` share one scale.
+ */
+export function BarChart({
+  title,
+  bars,
+  now,
+  before,
+  max,
+  month,
+  show,
+}: {
+  title: string
+  bars: Bar[]
+  now: string
+  before: string
+  max: string
+  month: string
+  show: (amount: string) => string
+}) {
+  const cell = (amount: string | null) => amount !== null && show(amount)
+  const bar = (amount: string | null, of: keyof typeof shades) => {
+    const height = heightOf(amount, max)
+    return (
+      <div
+        className={clsx('min-h-px flex-1 rounded-t-xs', height ? shades[of] : 'invisible')}
+        style={{ height: height ?? 0 }}
+      />
+    )
+  }
+
+  return (
+    <>
+      <Subheading>{title}</Subheading>
+      <div aria-hidden="true" className="mt-4">
+        <div className="flex h-40 items-end gap-1 border-b border-zinc-950/10 sm:gap-2 dark:border-white/10">
+          {bars.map(({ label, now, before }) => (
+            <div key={label} className="flex h-full flex-1 items-end gap-px">
+              {bar(before, 'before')}
+              {bar(now, 'now')}
+            </div>
+          ))}
+        </div>
+        <div className="mt-1 flex gap-1 sm:gap-2">
+          {bars.map(({ label }) => (
+            <span key={label} className="min-w-0 flex-1 text-center text-[0.625rem]/4 text-zinc-500 dark:text-zinc-400">
+              {label}
+            </span>
+          ))}
+        </div>
+        <Text className="mt-3 flex gap-4">
+          {(
+            [
+              ['before', before],
+              ['now', now],
+            ] as const
+          ).map(([of, year]) => (
+            <span key={of} className="flex items-center gap-1.5">
+              <span className={clsx('size-3 rounded-xs', shades[of])} />
+              {year}
+            </span>
+          ))}
+        </Text>
+      </div>
+      {/* The class stands on a box around the table: a table itself does not shrink to it. */}
+      <div className="sr-only">
+        <table>
+          <caption>{title}</caption>
+          <thead>
+            <tr>
+              <th scope="col">{month}</th>
+              <th scope="col">{now}</th>
+              <th scope="col">{before}</th>
+            </tr>
+          </thead>
+          <tbody>
+            {bars.map(({ label, now, before }) => (
+              <tr key={label}>
+                <th scope="row">{label}</th>
+                <td>{cell(now)}</td>
+                <td>{cell(before)}</td>
+              </tr>
+            ))}
+          </tbody>
+        </table>
+      </div>
+    </>
+  )
+}
diff --git a/src/components/ui/ring-chart.tsx b/src/components/ui/ring-chart.tsx
new file mode 100644
index 0000000..03127ea
--- /dev/null
+++ b/src/components/ui/ring-chart.tsx
@@ -0,0 +1,46 @@
+import clsx from 'clsx'
+
+// Each shade by a name of its own, so that a gradient and the dark theme can use it.
+const shades = clsx(
+  '[--ring-1:var(--color-zinc-900)] [--ring-2:var(--color-zinc-600)] [--ring-3:var(--color-zinc-400)] [--ring-4:var(--color-zinc-300)]',
+  'dark:[--ring-1:var(--color-zinc-100)] dark:[--ring-2:var(--color-zinc-400)] dark:[--ring-3:var(--color-zinc-500)] dark:[--ring-4:var(--color-zinc-700)]'
+)
+const percent = (ratio: number) => `${Math.round(ratio * 10000) / 100}%`
+
+/**
+ * A ring of up to four parts, given as ratios that sum to 1, with their total, ready to show, in the middle. The list
+ * beside it says the same of the parts, with a `RingKey` each.
+ */
+export function RingChart({ parts, total }: { parts: number[]; total: string }) {
+  const stops = parts.map((part, index) => {
+    const start = parts.slice(0, index).reduce((sum, one) => sum + one, 0)
+    return `var(--ring-${index + 1}) ${percent(start)} ${percent(start + part)}`
+  })
+
+  return (
+    <div className="relative grid size-40 shrink-0 place-items-center">
+      <div
+        aria-hidden="true"
+        className={clsx(
+          shades,
+          'absolute inset-0 rounded-full mask-[radial-gradient(closest-side,transparent_72%,black_73%)] forced-color-adjust-none'
+        )}
+        style={{ background: `conic-gradient(${stops.join(', ')})` }}
+      />
+      <p className="max-w-27 text-center text-[0.625rem]/4 wrap-anywhere whitespace-pre-line text-zinc-500 tabular-nums dark:text-zinc-400">
+        {total}
+      </p>
+    </div>
+  )
+}
+
+/** The shade of a part, by its place from 0, for the list beside the ring. */
+export function RingKey({ index }: { index: number }) {
+  return (
+    <span
+      aria-hidden="true"
+      className={clsx(shades, 'inline-block size-3 shrink-0 rounded-xs forced-color-adjust-none')}
+      style={{ background: `var(--ring-${index + 1})` }}
+    />
+  )
+}
```

### Task 3: The page

**Files:**
- Modify: `src/app/(app)/page.tsx`
- Create: `messages/id/home.json`
- Create: `messages/en/home.json`
- Create: `messages/zh/home.json`
- Create: `src/modules/books/components/entries-table.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Test: `src/app/(app)/home.test.tsx`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `dashboardOf`, `firstYear` and `is_self` of `booksOf`; from Task 2 `BarChart`, `RingChart` and `RingKey`. From #46, on `main`: `StatBoxes`, `HiddenBefore`, `statOf`, `percentFormat`.
- Produces: the home page at `/`; the texts `home.*`; `EntriesTable({ taxpayer, entries, show })` in `@/modules/books/components/entries-table`, which the page of a taxpayer's books uses too.

The first statement of the page stays `await requireUser()`; `pages.test.ts` looks at it. The test's clock stands on 15 March in Jakarta while UTC still has 14 March.

- [ ] **Step 1: Apply the tests**

Copy the two diffs of this task out of the brief by a script, not by retyping, each to a file outside the checkout. Then `git apply <tests file>`.

- [ ] **Step 2: See them fail**

Run: `npm test -- home.test`
Expected: FAIL, the page of today shows only the name of the app, so every test but that of the sign-in page fails.

- [ ] **Step 3: Apply the code**

`git apply <code file>`. When a hunk does not apply because the file moved on, make the same change by hand and say so in the report.

- [ ] **Step 4: See everything pass**

Run: `npm run lint && npm run typecheck && npm test -- home.test pages.test books.test i18n/messages`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add 'src/app/(app)/page.tsx' 'messages/id/home.json' 'messages/en/home.json' 'messages/zh/home.json' 'src/modules/books/components/entries-table.tsx' 'src/app/(app)/books/[taxpayer]/page.tsx' 'src/app/(app)/home.test.tsx'
git commit -m "feat: the home page as a dashboard (#45)"
```

- [ ] **Step 6: Prove the tests**

One at a time: make the break, run the named test file, quote the failure in the report, undo with `git checkout -- <file>`.

- In `page.tsx` drop `&& keeperId === user.id`: "the own record comes first" fails for somebody else's own record.
- In `page.tsx` change `2) + 1` in `yearsOf` to `1) + 1`: "an entry of the year 1" fails.
- In `page.tsx` drop `mayEnterNew &&` from `mayAddAsset`: "each quick link needs its rights" fails.

**The tests:**

```diff
diff --git a/src/app/(app)/home.test.tsx b/src/app/(app)/home.test.tsx
new file mode 100644
index 0000000..213c107
--- /dev/null
+++ b/src/app/(app)/home.test.tsx
@@ -0,0 +1,267 @@
+import { db } from '@/db/client'
+import { loadMessages } from '@/i18n/messages'
+import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
+import { cancelEntry } from '@/modules/books/entries'
+import { openBooks } from '@/modules/books/ledger'
+import { accountId, addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
+import { NextIntlClientProvider } from 'next-intl'
+import { randomUUID } from 'node:crypto'
+import { prerenderToNodeStream } from 'react-dom/static'
+import { afterEach, beforeEach, expect, test, vi } from 'vitest'
+import HomePage from './page'
+
+vi.mock('next/headers', () => import('@/modules/access/test-support'))
+vi.mock('next/navigation', () => import('@/modules/access/test-support'))
+vi.mock('next/cache', () => ({ refresh: vi.fn() }))
+vi.mock('next-intl/server', () => import('@/modules/books/test-support'))
+
+let household: string
+let keeper: string
+let owner: string
+let other: string
+let taxpayer: string
+
+beforeEach(async () => {
+  // Already 15 March in Jakarta, and still 14 March in UTC.
+  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-14T18:00:00Z') })
+  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
+})
+afterEach(() => {
+  vi.useRealTimers()
+})
+
+async function home(address: Record<string, string | string[]> = {}) {
+  const { prelude } = await prerenderToNodeStream(
+    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
+      {await HomePage({ searchParams: Promise.resolve(address) })}
+    </NextIntlClientProvider>
+  )
+  let html = ''
+  for await (const chunk of prelude) html += chunk
+  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
+}
+
+const give = (to_user_id: string, actions: string[], of = taxpayer) =>
+  addGrant({ to_user_id, given_by: keeper, taxpayer_id: of }, actions)
+const move = (date: string, debit: string, credit: string, amount: number) =>
+  enter(taxpayer, date, [
+    [debit, amount],
+    [credit, -amount],
+  ])
+/** The text of a block, by its heading; undefined when the page does not have it. */
+const block = (html: string, title: string) =>
+  html
+    .match(new RegExp(`<section aria-label="${title}".*?</section>`, 's'))?.[0]
+    .split(/<[^>]*>/)
+    .join(' ')
+    .replace(/\s+/g, ' ')
+const select = (html: string, name: string) => html.match(new RegExp(`<select[^>]*name="${name}".*?</select>`))?.[0]
+const optionsOf = (html: string, name: string) =>
+  [...(select(html, name) ?? '').matchAll(/<option[^>]*>([^<]*)</g)].map(([, text]) => text)
+const chosen = (html: string, name: string) => select(html, name)?.match(/<option[^>]*selected=""[^>]*>([^<]*)</)?.[1]
+const BLOCKS = [
+  'Income by month',
+  'Expenses by month',
+  'Cash and bank balances',
+  'Expenses by account',
+  'Quick links',
+  'Latest entries',
+]
+const blocksOf = (html: string) => BLOCKS.filter((title) => block(html, title) !== undefined)
+
+test('nobody signed in is sent to the sign-in page', async () => {
+  newBrowser()
+  await expect(home()).rejects.toThrow('redirect to /sign-in')
+})
+
+test('without books there is the name of the app and a sentence', async () => {
+  await signInAs(other)
+  const html = await home()
+  expect(html).toContain('>Treasury</h1>')
+  expect(html).toContain('There are no books you can open yet.')
+  expect(html).not.toContain('<form')
+})
+
+test('the boxes, the charts, the balances and the ring show the year up to today beside last year', async () => {
+  await move('2025-01-10', '1000', '4000', 100)
+  await move('2025-02-01', '5000', '1000', 40)
+  await move('2025-06-01', '1000', '4000', 500)
+  await move('2026-01-05', '1000', '4000', 150)
+  await move('2026-02-11', '5000', '1000', 30)
+  await move('2026-03-15', '5100', '1100', 10)
+  await move('2026-03-16', '1000', '4000', 999)
+  const html = await home()
+  expect(html).toContain('>Home</h1>')
+  expect(html).toContain('Jan 1, 2026 to Mar 15, 2026, compared with Jan 1, 2025 to Mar 15, 2025.')
+  const boxes = html
+    .match(/<dl.*?<\/dl>/)![0]
+    .split(/<[^>]*>/)
+    .join(' ')
+    .replace(/\s+/g, ' ')
+  // Cash: 100 - 40 = 60 a year ago, then + 500 + 150 - 30 - 10 = 670, which is 610 / 60 = 1016.7% more.
+  expect(boxes).toBe(
+    ' Cash and bank IDR 670.00 Last year IDR 60.00 · +1,016.7% better' +
+      ' Income IDR 150.00 Last year IDR 100.00 · +50.0% better' +
+      ' Expenses IDR 40.00 Last year IDR 40.00 · 0.0%' +
+      ' Result IDR 110.00 Last year IDR 60.00 · +83.3% better '
+  )
+  expect(blocksOf(html)).toEqual(BLOCKS)
+  const income = block(html, 'Income by month')!
+  expect(income).toContain('Month 2026 2025 Jan IDR 150.00 IDR 100.00 Feb IDR 0.00 IDR 0.00 Mar IDR 0.00 IDR 0.00')
+  // A month ahead has last year's figure alone, and the 500 of June is the largest amount of both charts.
+  expect(income).toContain('Apr IDR 0.00 May IDR 0.00 Jun IDR 500.00 Jul IDR 0.00')
+  expect(html.match(/height:100%/g)).toHaveLength(1)
+  expect(html).toContain('height:30%')
+  expect(html).toContain('height:8%')
+  expect(block(html, 'Cash and bank balances')).toContain(
+    'Account Now Last year 1000 Cash IDR 680.00 IDR 60.00 1100 Bank -IDR 10.00 IDR 0.00 Total IDR 670.00 IDR 60.00'
+  )
+  expect(html).toContain(`href="/books/${taxpayer}/accounts/${await accountId(taxpayer, '1000')}"`)
+  expect(block(html, 'Expenses by account')).toContain(
+    'IDR 40.00 Total Expenses 75% (last year 100%) Taxes 25% (last year 0%)'
+  )
+})
+
+test('an empty year has figures of zero, no bar and no ring', async () => {
+  const html = await home()
+  expect(html.match(/<dd[^>]*>IDR 0\.00</g)).toHaveLength(4)
+  expect(html).not.toMatch(/height:\d+(\.\d+)?%/)
+  expect(block(html, 'Expenses by account')).toContain('There are no expenses in this period yet.')
+  expect(block(html, 'Latest entries')).toContain('No entries yet.')
+  await db.deleteFrom('books_accounts').where('is_cash', '=', true).execute()
+  expect(block(await home(), 'Cash and bank balances')).toContain('There is no cash or bank account yet.')
+})
+
+test('the own record comes first, else the first by name, and only an id that is among them changes it', async () => {
+  // With one taxpayer there is nothing to pick but the year.
+  expect(select(await home(), 'taxpayer')).toBeUndefined()
+  const first = await addTaxpayerOf(keeper, household, 'Aneka Contoh')
+  await openBooks(first, 'IDR')
+  const foreign = await addTaxpayerOf(other, household, 'Warung Wati')
+  expect(optionsOf(await home(), 'taxpayer')).toEqual(['Aneka Contoh', 'Toko Contoh'])
+  expect(chosen(await home(), 'taxpayer')).toBe('Aneka Contoh')
+  await db.updateTable('taxpayers').set({ is_self: true }).where('id', 'in', [taxpayer, foreign]).execute()
+  for (const wrong of [undefined, 'x', randomUUID(), foreign]) {
+    const html = await home(wrong ? { taxpayer: wrong } : {})
+    expect(chosen(html, 'taxpayer')).toBe('Toko Contoh')
+    expect(html).not.toContain('Warung Wati')
+  }
+  expect(chosen(await home({ taxpayer: [first, first] }), 'taxpayer')).toBe('Toko Contoh')
+  expect(chosen(await home({ taxpayer: first }), 'taxpayer')).toBe('Aneka Contoh')
+
+  // Somebody else's own record is not theirs.
+  await give(owner, ['books.report.view'])
+  await give(owner, ['books.report.view'], first)
+  await signInAs(owner)
+  expect(chosen(await home(), 'taxpayer')).toBe('Aneka Contoh')
+})
+
+test('the years run from the first entry to this one, and any other address gives this year', async () => {
+  expect(optionsOf(await home(), 'year')).toEqual(['2026'])
+  await move('2027-01-01', '1000', '4000', 1)
+  expect(optionsOf(await home(), 'year')).toEqual(['2026'])
+  await move('2024-05-01', '1000', '4000', 8)
+  expect(optionsOf(await home(), 'year')).toEqual(['2026', '2025', '2024'])
+  for (const year of ['2023', '2027', '24', 'x', '2024.0']) expect(chosen(await home({ year }), 'year')).toBe('2026')
+  const html = await home({ year: '2024' })
+  expect(chosen(html, 'year')).toBe('2024')
+  expect(html).toContain('Jan 1, 2024 to Dec 31, 2024, compared with Jan 1, 2023 to Dec 31, 2023.')
+  expect(block(html, 'Income by month')).toContain('May IDR 8.00')
+})
+
+test('an entry of the year 1 does not stop the page, which begins at the year 2', async () => {
+  await move('0001-05-01', '1000', '4000', 8)
+  const years = optionsOf(await home(), 'year')
+  expect([years.length, years.at(-1)]).toEqual([2025, '0002'])
+  const html = await home({ year: '0002' })
+  expect(html).toContain('IDR 8.00')
+})
+
+test('books that are not open show the picker of the taxpayer alone', async () => {
+  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  const html = await home({ taxpayer: closed })
+  expect(html).toContain('>Home</h1>')
+  expect(html).toContain('The books are not open yet.')
+  expect(chosen(html, 'taxpayer')).toBe('Warung Contoh')
+  expect(select(html, 'year')).toBeUndefined()
+  expect(blocksOf(html)).toEqual([])
+
+  await give(other, ['access.taxpayer.view'], closed)
+  await signInAs(other)
+  const alone = await home()
+  expect(alone).toContain('The books are not open yet.')
+  expect(alone).not.toContain('<form')
+})
+
+test('a user with the journal and without the reports sees the links and the entries, and no figure', async () => {
+  await move('2026-01-05', '1000', '4000', 150)
+  await give(other, ['books.entry.view', 'books.account.view', 'books.entry.create'])
+  await signInAs(other)
+  const html = await home()
+  expect(blocksOf(html)).toEqual(['Quick links', 'Latest entries'])
+  expect(html).not.toContain('<form')
+  expect(html).not.toContain('<dl')
+  expect(html).not.toContain('compared with')
+  expect(block(html, 'Latest entries')).toContain('IDR 150.00')
+})
+
+test('a user who may open the books and see nothing in them is told so', async () => {
+  await give(other, ['access.taxpayer.view'])
+  await signInAs(other)
+  const html = await home()
+  expect(html).toContain('Nothing of these books can be shown to you here.')
+  expect(blocksOf(html)).toEqual([])
+})
+
+test('each quick link needs its rights, and the first is the dark one', async () => {
+  const entry = `href="/books/${taxpayer}/entries/new"`
+  const document = `href="/documents/new?taxpayer=${taxpayer}"`
+  const all = await home()
+  expect(all.split(entry)).toHaveLength(3)
+  expect(all).toContain(document)
+  const links = [...all.matchAll(/<a class="([^"]*)"[^>]*href="[^"]*\/new[^"]*"/g)].map(([, looks]) => looks)
+  expect(links.map((looks) => looks.includes('bg-(--btn-border)'))).toEqual([true, false, false])
+
+  await signInAs(other)
+  const quick = async () => block(await home(), 'Quick links')
+  await give(other, ['access.taxpayer.view', 'assets.asset.view'])
+  expect(await quick()).toBeUndefined()
+  await give(other, ['assets.asset.create'])
+  expect(await quick()).toBeUndefined()
+  await give(other, ['documents.personal.create', 'documents.personal.view', 'documents.personal.edit'])
+  expect(await quick()).toMatch(/Quick links Add a document $/)
+  await give(other, ['books.entry.create'])
+  expect(await quick()).toMatch(/Add a journal entry Add an asset Add a document $/)
+  await signInAs(owner)
+  await give(owner, ['books.entry.create'])
+  expect(await quick()).toMatch(/Quick links Add a journal entry $/)
+})
+
+test('the five newest entries stand there whatever the year, with a mark on a cancelled one', async () => {
+  for (const day of [1, 2, 3, 4, 5]) await move(`2026-01-0${day}`, '1000', '4000', day)
+  await cancelEntry(taxpayer, await move('2026-01-06', '1000', '4000', 6), 1)
+  await move('2024-01-01', '1000', '4000', 70)
+  for (const year of ['2026', '2024']) {
+    const html = await home({ year })
+    const latest = block(html, 'Latest entries')!
+    expect(latest).toContain('No. Date Description Total 6 2026-01-06 Contoh Cancelled IDR 6.00 5 2026-01-05')
+    expect(latest).toMatch(/2 2026-01-02 Contoh IDR 2\.00 See all entries $/)
+    expect(html).toContain(`href="/books/${taxpayer}">See all entries</a>`)
+  }
+})
+
+test('both notes say how many entries the figures leave out', async () => {
+  await addPrivateCash(taxpayer, owner)
+  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
+  await signInAs(owner)
+  await move('2025-02-20', '1900', '4000', 4)
+  await move('2026-02-20', '1900', '4000', 9)
+  await move('2026-02-21', '1900', '4000', 9)
+  await signInAs(keeper)
+  const html = await home()
+  const [before, now] = ['1 entry of last year', '3 entries are not shown'].map((text) => html.indexOf(text))
+  expect(before).toBeGreaterThan(html.indexOf('</dl>'))
+  expect(now).toBeGreaterThan(before)
+  expect(html).not.toContain('IDR 9.00')
+  expect(html).not.toContain('Kas Siti')
+})
```

**The code:**

```diff
diff --git a/messages/en/home.json b/messages/en/home.json
new file mode 100644
index 0000000..71a9a72
--- /dev/null
+++ b/messages/en/home.json
@@ -0,0 +1,28 @@
+{
+  "title": "Home",
+  "nothing": "Nothing of these books can be shown to you here.",
+  "none": "There are no books you can open yet.",
+  "taxpayer": "Taxpayer",
+  "year": "Year",
+  "show": "Show",
+  "period": "{from} to {to}, compared with {beforeFrom} to {beforeTo}.",
+  "cash": "Cash and bank",
+  "incomeByMonth": "Income by month",
+  "expensesByMonth": "Expenses by month",
+  "month": "Month",
+  "balances": "Cash and bank balances",
+  "account": "Account",
+  "now": "Now",
+  "lastYear": "Last year",
+  "noCash": "There is no cash or bank account yet.",
+  "expensesByAccount": "Expenses by account",
+  "share": "{name} {share} (last year {before})",
+  "rest": "Everything else",
+  "noExpenses": "There are no expenses in this period yet.",
+  "quick": "Quick links",
+  "addEntry": "Add a journal entry",
+  "addAsset": "Add an asset",
+  "addDocument": "Add a document",
+  "latest": "Latest entries",
+  "allEntries": "See all entries"
+}
diff --git a/messages/id/home.json b/messages/id/home.json
new file mode 100644
index 0000000..04dc466
--- /dev/null
+++ b/messages/id/home.json
@@ -0,0 +1,28 @@
+{
+  "title": "Beranda",
+  "nothing": "Tidak ada bagian dari pembukuan ini yang dapat ditampilkan untuk Anda di sini.",
+  "none": "Belum ada pembukuan yang dapat Anda buka.",
+  "taxpayer": "Wajib pajak",
+  "year": "Tahun",
+  "show": "Tampilkan",
+  "period": "{from} sampai {to}, dibandingkan dengan {beforeFrom} sampai {beforeTo}.",
+  "cash": "Kas dan bank",
+  "incomeByMonth": "Pendapatan per bulan",
+  "expensesByMonth": "Pengeluaran per bulan",
+  "month": "Bulan",
+  "balances": "Saldo kas dan bank",
+  "account": "Akun",
+  "now": "Sekarang",
+  "lastYear": "Tahun lalu",
+  "noCash": "Belum ada akun kas atau bank.",
+  "expensesByAccount": "Pengeluaran per akun",
+  "share": "{name} {share} (tahun lalu {before})",
+  "rest": "Lainnya",
+  "noExpenses": "Belum ada pengeluaran pada periode ini.",
+  "quick": "Tautan cepat",
+  "addEntry": "Tambah entri jurnal",
+  "addAsset": "Tambah aset",
+  "addDocument": "Tambah dokumen",
+  "latest": "Entri terbaru",
+  "allEntries": "Lihat semua entri"
+}
diff --git a/messages/zh/home.json b/messages/zh/home.json
new file mode 100644
index 0000000..3038583
--- /dev/null
+++ b/messages/zh/home.json
@@ -0,0 +1,28 @@
+{
+  "title": "首页",
+  "nothing": "这里没有可以向您显示的账簿内容。",
+  "none": "还没有您可以打开的账簿。",
+  "taxpayer": "纳税人",
+  "year": "年份",
+  "show": "显示",
+  "period": "{from} 至 {to}，对比 {beforeFrom} 至 {beforeTo}。",
+  "cash": "现金和银行",
+  "incomeByMonth": "每月收入",
+  "expensesByMonth": "每月支出",
+  "month": "月份",
+  "balances": "现金和银行余额",
+  "account": "科目",
+  "now": "现在",
+  "lastYear": "去年",
+  "noCash": "还没有现金或银行科目。",
+  "expensesByAccount": "各科目支出",
+  "share": "{name} {share}（去年 {before}）",
+  "rest": "其他",
+  "noExpenses": "本期还没有支出。",
+  "quick": "快捷入口",
+  "addEntry": "新增分录",
+  "addAsset": "新增资产",
+  "addDocument": "新增证件",
+  "latest": "最新分录",
+  "allEntries": "查看全部分录"
+}
diff --git a/src/app/(app)/books/[taxpayer]/page.tsx b/src/app/(app)/books/[taxpayer]/page.tsx
index c704958..0976d1e 100644
--- a/src/app/(app)/books/[taxpayer]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/page.tsx
@@ -1,6 +1,4 @@
-import { Badge } from '@/components/catalyst/badge'
 import { Subheading } from '@/components/catalyst/heading'
-import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
@@ -9,6 +7,7 @@ import { StatBoxes } from '@/components/ui/stat-boxes'
 import { can, requireUser } from '@/modules/access/check'
 import { openBooks } from '@/modules/books/actions'
 import { countFormat, percentFormat, periodBefore, statOf } from '@/modules/books/compare'
+import { EntriesTable } from '@/modules/books/components/entries-table'
 import { OpenForm } from '@/modules/books/components/open-form'
 import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
 import { journalOf, journalTotals } from '@/modules/books/entries'
@@ -97,32 +96,7 @@ export default async function TaxpayerBooksPage({ params, searchParams }: Props)
             <HiddenBefore count={lastPeriod ? await hiddenCount({ taxpayer, ...lastPeriod }) : 0} />
             <Hidden count={await hiddenCount({ taxpayer, ...period })} />
             {entries.length === 0 && <Text>{t('journal.empty')}</Text>}
-            {entries.length > 0 && (
-              <Table>
-                <TableHead>
-                  <TableRow>
-                    <TableHeader>{t('entry.number')}</TableHeader>
-                    <TableHeader>{t('entry.date')}</TableHeader>
-                    <TableHeader>{t('entry.description')}</TableHeader>
-                    <TableHeader className="text-right">{t('entry.total')}</TableHeader>
-                  </TableRow>
-                </TableHead>
-                <TableBody>
-                  {entries.map(({ id, number, date, description, total, cancelled }) => (
-                    <TableRow key={id}>
-                      <TableCell>
-                        <TextLink href={`/books/${taxpayer}/entries/${id}`}>{number}</TextLink>
-                      </TableCell>
-                      <TableCell>{date}</TableCell>
-                      <TableCell className="whitespace-normal">
-                        {description} {cancelled && <Badge>{t('entry.cancelled')}</Badge>}
-                      </TableCell>
-                      <TableCell className="text-right tabular-nums">{show(total)}</TableCell>
-                    </TableRow>
-                  ))}
-                </TableBody>
-              </Table>
-            )}
+            {entries.length > 0 && <EntriesTable taxpayer={taxpayer} entries={entries} show={show} />}
             <Pager {...period} page={page} more={more} />
           </section>
         )}
diff --git a/src/app/(app)/page.tsx b/src/app/(app)/page.tsx
index ec99c7e..c8eaf54 100644
--- a/src/app/(app)/page.tsx
+++ b/src/app/(app)/page.tsx
@@ -1,10 +1,312 @@
+import { Button } from '@/components/catalyst/button'
+import { Field, Label } from '@/components/catalyst/fieldset'
+import { Subheading } from '@/components/catalyst/heading'
+import { Select } from '@/components/catalyst/select'
+import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
+import { Text, TextLink } from '@/components/catalyst/text'
+import { BarChart } from '@/components/ui/bar-chart'
+import { EmptyState } from '@/components/ui/empty-state'
+import { Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
-import { requireUser } from '@/modules/access/check'
-import { getTranslations } from 'next-intl/server'
+import { RingChart, RingKey } from '@/components/ui/ring-chart'
+import { StatBoxes } from '@/components/ui/stat-boxes'
+import { can, requireUser } from '@/modules/access/check'
+import { percentFormat, statOf, type Figure } from '@/modules/books/compare'
+import { EntriesTable } from '@/modules/books/components/entries-table'
+import { dashboardOf } from '@/modules/books/dashboard'
+import { journalOf } from '@/modules/books/entries'
+import { booksToEnter, firstYear } from '@/modules/books/ledger'
+import { amountFormat, toHundredths } from '@/modules/books/money'
+import { today } from '@/modules/books/today'
+import { mayAdd } from '@/modules/documents/documents'
+import clsx from 'clsx'
+import { getLocale, getTranslations } from 'next-intl/server'
 
-export default async function HomePage() {
-  await requireUser()
-  const t = await getTranslations('common')
+type Dashboard = NonNullable<Awaited<ReturnType<typeof dashboardOf>>>
+type Show = (amount: string) => string
 
-  return <PageHeader title={t('appName')} />
+/** The years from the first entry to this one, newest first. The year 1 has no year before it to compare with. */
+function yearsOf(first: string | null, thisYear: string) {
+  const last = Number(thisYear)
+  const count = Math.max(last - Math.max(Number(first ?? last), 2) + 1, 1)
+  return Array.from({ length: count }, (_, index) => String(last - index).padStart(4, '0'))
+}
+
+function Block({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
+  return (
+    <section
+      aria-label={title}
+      className={clsx(className, 'relative min-w-0 rounded-lg border border-zinc-950/10 p-4 dark:border-white/10')}
+    >
+      {children}
+    </section>
+  )
+}
+
+async function Charts({ year, months, show }: { year: string; months: Dashboard['months']; show: Show }) {
+  const t = await getTranslations('home')
+  const month = new Intl.DateTimeFormat(await getLocale(), { month: 'short', timeZone: 'UTC' })
+  const max = [...months.now, ...months.before]
+    .flatMap((one) => (one ? [one.income, one.expense] : []))
+    .reduce((largest, amount) => (toHundredths(amount) > toHundredths(largest) ? amount : largest), '0.00')
+
+  return (
+    <div className="grid gap-4 lg:grid-cols-2">
+      {(['income', 'expense'] as const).map((of) => {
+        const title = t(of === 'income' ? 'incomeByMonth' : 'expensesByMonth')
+        return (
+          <Block key={of} title={title}>
+            <BarChart
+              title={title}
+              bars={months.now.map((now, index) => ({
+                label: month.format(Date.UTC(2000, index)),
+                now: now && now[of],
+                before: months.before[index][of],
+              }))}
+              now={year}
+              before={String(Number(year) - 1).padStart(4, '0')}
+              max={max}
+              month={t('month')}
+              show={show}
+            />
+          </Block>
+        )
+      })}
+    </div>
+  )
+}
+
+async function Balances({ taxpayer, cash, show }: { taxpayer: string; cash: Dashboard['cash']; show: Show }) {
+  const t = await getTranslations('home')
+  const tBooks = await getTranslations('books')
+  if (cash.accounts.length === 0) return <Text className="mt-4">{t('noCash')}</Text>
+  // Under each other, so that no amount is cut off where the block is narrow.
+  const amounts = (now: string, before: string) => (
+    <>
+      {show(now)}
+      <div className="font-normal text-zinc-500 dark:text-zinc-400">{show(before)}</div>
+    </>
+  )
+
+  return (
+    <Table dense className="mt-2">
+      <TableHead>
+        <TableRow>
+          <TableHeader>{t('account')}</TableHeader>
+          <TableHeader className="text-right">
+            {t('now')}
+            <div className="font-normal">{t('lastYear')}</div>
+          </TableHeader>
+        </TableRow>
+      </TableHead>
+      <TableBody>
+        {cash.accounts.map(({ id, code, name, now, before }) => (
+          <TableRow key={id}>
+            <TableCell className="whitespace-normal">
+              <TextLink href={`/books/${taxpayer}/accounts/${id}`}>
+                {code} {name}
+              </TextLink>
+            </TableCell>
+            <TableCell className="text-right tabular-nums">{amounts(now, before)}</TableCell>
+          </TableRow>
+        ))}
+        <TableRow className="font-semibold">
+          <TableCell>{tBooks('report.total')}</TableCell>
+          <TableCell className="text-right tabular-nums">{amounts(cash.now, cash.before)}</TableCell>
+        </TableRow>
+      </TableBody>
+    </Table>
+  )
+}
+
+async function Expenses({ ring: { parts, total }, show }: { ring: Dashboard['ring']; show: Show }) {
+  const t = await getTranslations('home')
+  const tBooks = await getTranslations('books')
+  const percent = new Intl.NumberFormat(await getLocale(), { style: 'percent', maximumFractionDigits: 0 })
+  if (parts.length === 0) return <Text className="mt-4">{t('noExpenses')}</Text>
+
+  return (
+    <div className="mt-4 flex flex-wrap items-center gap-6">
+      <RingChart parts={parts.map(({ share }) => share)} total={`${show(total)}\n${tBooks('report.total')}`} />
+      <ul className="min-w-0 flex-[1_1_8rem] space-y-2">
+        {parts.map(({ name, share, before }, index) => (
+          <li key={index} className="flex items-baseline gap-2">
+            <RingKey index={index} />
+            <Text className="min-w-0 wrap-break-word">
+              {t('share', { name: name ?? t('rest'), share: percent.format(share), before: percent.format(before) })}
+            </Text>
+          </li>
+        ))}
+      </ul>
+    </div>
+  )
+}
+
+type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }
+
+export default async function HomePage({ searchParams }: Props) {
+  const user = await requireUser()
+  const t = await getTranslations('home')
+  const books = await booksToEnter()
+  if (books.length === 0) {
+    const tCommon = await getTranslations('common')
+    return (
+      <>
+        <PageHeader title={tCommon('appName')} />
+        <EmptyState>{t('none')}</EmptyState>
+      </>
+    )
+  }
+
+  const address = await searchParams
+  const chosen =
+    books.find(({ id }) => id === address.taxpayer) ??
+    books.find(({ is_self, keeperId }) => is_self && keeperId === user.id) ??
+    books[0]
+  const { id: taxpayer, currency, zone } = chosen
+  const day = today(zone)
+  const thisYear = day.slice(0, 4)
+  const years =
+    currency && (await can('books.report.view', { taxpayer })) ? yearsOf(await firstYear(taxpayer), thisYear) : []
+  const year = years.find((one) => one === address.year) ?? thisYear
+
+  const pickers = (books.length > 1 || years.length > 0) && (
+    // The key puts the choice of a new address into the fields.
+    <form key={`${taxpayer} ${year}`} method="get" className="flex flex-wrap items-end gap-4">
+      {books.length > 1 && (
+        <Field className="max-w-full">
+          <Label>{t('taxpayer')}</Label>
+          <Select name="taxpayer" defaultValue={taxpayer}>
+            {books.map(({ id, name }) => (
+              <option key={id} value={id}>
+                {name}
+              </option>
+            ))}
+          </Select>
+        </Field>
+      )}
+      {years.length > 0 && (
+        <Field>
+          <Label>{t('year')}</Label>
+          <Select name="year" defaultValue={year}>
+            {years.map((one) => (
+              <option key={one}>{one}</option>
+            ))}
+          </Select>
+        </Field>
+      )}
+      <Button type="submit" outline>
+        {t('show')}
+      </Button>
+    </form>
+  )
+  if (!currency)
+    return (
+      <>
+        <PageHeader title={t('title')} />
+        <div className="mt-8 space-y-6">
+          {pickers}
+          <NotOpened />
+        </div>
+      </>
+    )
+
+  const tBooks = await getTranslations('books')
+  const locale = await getLocale()
+  const show = amountFormat(locale, currency)
+  const dashboard = await dashboardOf(taxpayer, year, day)
+  const figures: Figure[] = dashboard
+    ? [
+        { label: t('cash'), now: dashboard.cash.now, before: dashboard.cash.before, good: 'up' },
+        { label: tBooks('type.income'), ...dashboard.income, good: 'up' },
+        { label: tBooks('type.expense'), ...dashboard.expense, good: 'down' },
+        { label: tBooks('report.result'), ...dashboard.result, good: 'up' },
+      ]
+    : []
+  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
+  const written = (text: string) => dayFormat.format(new Date(`${text}T00:00:00Z`))
+
+  const mayEnterNew = await can('books.entry.create', { taxpayer })
+  const mayAddAsset =
+    mayEnterNew && (await can('assets.asset.view', { taxpayer })) && (await can('assets.asset.create', { taxpayer }))
+  const links = [
+    mayEnterNew && { text: t('addEntry'), href: `/books/${taxpayer}/entries/new` },
+    mayAddAsset && { text: t('addAsset'), href: `/books/${taxpayer}/entries/new` },
+    (await mayAdd({ taxpayer })) && { text: t('addDocument'), href: `/documents/new?taxpayer=${taxpayer}` },
+  ].filter((link) => link !== false)
+  const seesEntries = await can('books.entry.view', { taxpayer })
+  const latest = (await journalOf(taxpayer, {}, 1)).entries.slice(0, 5)
+
+  return (
+    <>
+      <PageHeader title={t('title')} />
+      <div className="mt-8 space-y-6">
+        {pickers}
+        {!dashboard && links.length === 0 && !seesEntries && <Text>{t('nothing')}</Text>}
+        {dashboard && (
+          <>
+            <Text>
+              {t('period', {
+                from: written(dashboard.period.from),
+                to: written(dashboard.period.to),
+                beforeFrom: written(dashboard.lastPeriod.from),
+                beforeTo: written(dashboard.lastPeriod.to),
+              })}
+            </Text>
+            <StatBoxes stats={figures.map((figure) => statOf(figure, show, percentFormat(locale)))} />
+            <HiddenBefore count={dashboard.hiddenBefore} />
+            <Hidden count={dashboard.hidden} />
+            <Charts year={year} months={dashboard.months} show={show} />
+          </>
+        )}
+        {(dashboard || links.length > 0) && (
+          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
+            {dashboard && (
+              <>
+                <Block title={t('balances')}>
+                  <Subheading>{t('balances')}</Subheading>
+                  <Balances taxpayer={taxpayer} cash={dashboard.cash} show={show} />
+                </Block>
+                <Block title={t('expensesByAccount')}>
+                  <Subheading>{t('expensesByAccount')}</Subheading>
+                  <Expenses ring={dashboard.ring} show={show} />
+                </Block>
+              </>
+            )}
+            {links.length > 0 && (
+              <Block title={t('quick')}>
+                <Subheading>{t('quick')}</Subheading>
+                <div className="mt-4 flex flex-col items-start gap-2">
+                  {links.map(({ text, href }, index) => (
+                    <Button
+                      key={text}
+                      href={href}
+                      {...(index === 0 ? { color: 'dark/zinc' as const } : { outline: true as const })}
+                    >
+                      {text}
+                    </Button>
+                  ))}
+                </div>
+              </Block>
+            )}
+          </div>
+        )}
+        {seesEntries && (
+          <Block title={t('latest')}>
+            <Subheading>{t('latest')}</Subheading>
+            {latest.length === 0 ? (
+              <Text className="mt-4">{tBooks('journal.empty')}</Text>
+            ) : (
+              <div className="mt-2">
+                <EntriesTable taxpayer={taxpayer} entries={latest} show={show} />
+              </div>
+            )}
+            <Text className="mt-4">
+              <TextLink href={`/books/${taxpayer}`}>{t('allEntries')}</TextLink>
+            </Text>
+          </Block>
+        )}
+      </div>
+    </>
+  )
 }
diff --git a/src/modules/books/components/entries-table.tsx b/src/modules/books/components/entries-table.tsx
new file mode 100644
index 0000000..89734f1
--- /dev/null
+++ b/src/modules/books/components/entries-table.tsx
@@ -0,0 +1,47 @@
+import { Badge } from '@/components/catalyst/badge'
+import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
+import { TextLink } from '@/components/catalyst/text'
+import { useTranslations } from 'next-intl'
+import type { journalOf } from '../entries'
+
+type Entries = Awaited<ReturnType<typeof journalOf>>['entries']
+
+/** Entries of the journal of a taxpayer, each with a link to its page. */
+export function EntriesTable({
+  taxpayer,
+  entries,
+  show,
+}: {
+  taxpayer: string
+  entries: Entries
+  show: (amount: string) => string
+}) {
+  const t = useTranslations('books.entry')
+
+  return (
+    <Table>
+      <TableHead>
+        <TableRow>
+          <TableHeader>{t('number')}</TableHeader>
+          <TableHeader>{t('date')}</TableHeader>
+          <TableHeader>{t('description')}</TableHeader>
+          <TableHeader className="text-right">{t('total')}</TableHeader>
+        </TableRow>
+      </TableHead>
+      <TableBody>
+        {entries.map(({ id, number, date, description, total, cancelled }) => (
+          <TableRow key={id}>
+            <TableCell>
+              <TextLink href={`/books/${taxpayer}/entries/${id}`}>{number}</TextLink>
+            </TableCell>
+            <TableCell>{date}</TableCell>
+            <TableCell className="whitespace-normal">
+              {description} {cancelled && <Badge>{t('cancelled')}</Badge>}
+            </TableCell>
+            <TableCell className="text-right tabular-nums">{show(total)}</TableCell>
+          </TableRow>
+        ))}
+      </TableBody>
+    </Table>
+  )
+}
```

### Task 4: The browser test

**Files:**
- Test: `tests/e2e/home.spec.ts`

**Interfaces:**
- Depends: 3
- Model: standard
- Consumes: the home page of Task 3, in Indonesian, the language a new user starts in.
- Produces: nothing for another task.

The years come from the clock in Jakarta and every entry is on 1 January, so the test holds on any day. The amounts are in the billions, because a narrow block shows only then.

- [ ] **Step 1: Apply the tests**

Copy the diff of this task out of the brief by a script, not by retyping, to a file outside the checkout. Then `git apply <tests file>`.

- [ ] **Step 2: See everything pass**

Run: `npm run lint && npm run typecheck && npm run test:e2e -- home.spec.ts shell.spec.ts sign-in.spec.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add 'tests/e2e/home.spec.ts'
git commit -m "test: the home page in a browser (#45)"
```

- [ ] **Step 4: Prove the tests**

One at a time: make the break, run the named test file, quote the failure in the report, undo with `git checkout -- <file>`.

- In `src/app/(app)/page.tsx` put `min-w-[30rem]` on the `section` of `Block` in place of `min-w-0`, and run `npm run test:e2e -- home.spec.ts`: the test fails `at 375 px`.

**The tests:**

```diff
diff --git a/tests/e2e/home.spec.ts b/tests/e2e/home.spec.ts
new file mode 100644
index 0000000..c013f8f
--- /dev/null
+++ b/tests/e2e/home.spec.ts
@@ -0,0 +1,92 @@
+import { expect, test, type Page } from '@playwright/test'
+import { createUser, setUpAndSignIn } from './helpers'
+
+test.setTimeout(180_000)
+
+/** This year where the household is. Every entry is on 1 January, so none is ahead whatever day the test runs. */
+const thisYear = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format())
+
+async function save(page: Page, books: string, year: number, debit: string, credit: string, amount: string) {
+  await page.goto(`${books}/entries/new`)
+  const entry = page.getByRole('form', { name: 'Jurnal baru' })
+  await entry.getByLabel('Tanggal').fill(`${year}-01-01`)
+  await entry.getByLabel('Keterangan').fill(`Contoh ${year}`)
+  await entry.getByLabel('Akun').nth(0).selectOption({ label: debit })
+  await entry.getByLabel('Debit').nth(0).fill(amount)
+  await entry.getByLabel('Akun').nth(1).selectOption({ label: credit })
+  await entry.getByLabel('Kredit').nth(1).fill(amount)
+  await entry.getByRole('button', { name: 'Simpan' }).click()
+  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
+}
+
+/** Looks that nothing is wider than the page, no block runs into the next, and no balance is cut off. */
+async function expectToFit(page: Page, width: number) {
+  await page.setViewportSize({ width, height: 900 })
+  const seen = await page.evaluate(() => {
+    const blocks = [...document.querySelectorAll('main section, main form, main dl')]
+    return {
+      page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
+      cut: [...document.querySelectorAll('[aria-label="Saldo kas dan bank"] .overflow-x-auto')].some(
+        (one) => one.scrollWidth > one.clientWidth
+      ),
+      wide: blocks.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.getAttribute('aria-label')),
+    }
+  })
+  expect(seen, `at ${width} px`).toEqual({ page: true, cut: false, wide: [] })
+}
+
+test('the home page shows the figures of the books, follows the year and fits every screen', async ({ page }) => {
+  await setUpAndSignIn(page, await createUser())
+  await expect(page.getByText('Belum ada pembukuan yang dapat Anda buka.')).toBeVisible()
+  await page.goto('/households')
+  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
+  await add.getByLabel('Nama').fill('Toko Contoh')
+  await add.getByRole('button').click()
+  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
+  await page.goto('/')
+  await expect(page.getByText('Pembukuan belum dibuka.')).toBeVisible()
+  await page.goto('/books')
+  await page.getByRole('link', { name: 'Toko Contoh' }).click()
+  await page.getByRole('button', { name: 'Buka', exact: true }).click()
+  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
+  const books = new URL(page.url()).pathname
+
+  await page.goto('/')
+  await expect(page.getByText('Belum ada pengeluaran pada periode ini.')).toBeVisible()
+  for (const width of [375, 1024, 1440]) await expectToFit(page, width)
+
+  // Income 1.028.800.000 and 1.286.000.000, a quarter more; expenses 500.000.000 and 400.000.000, a fifth less.
+  await save(page, books, thisYear - 1, '1000 Kas', '4000 Pendapatan', '1028800000')
+  await save(page, books, thisYear - 1, '5000 Beban', '1000 Kas', '500000000')
+  await save(page, books, thisYear, '1100 Bank', '4000 Pendapatan', '1286000000')
+  await save(page, books, thisYear, '5000 Beban', '1100 Bank', '400000000')
+
+  await page.goto('/')
+  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Beranda')
+  const boxes = page.locator('dl > div')
+  await expect(boxes).toHaveCount(4)
+  // 528.800.000 of last year and 886.000.000 of this one.
+  await expect(boxes.nth(0)).toContainText('1.414.800.000,00')
+  await expect(boxes.nth(1)).toContainText(/1\.286\.000\.000,00.*1\.028\.800\.000,00 · \+25,0% lebih baik/)
+  await expect(boxes.nth(2)).toContainText(/400\.000\.000,00.*500\.000\.000,00 · -20,0% lebih baik/)
+  await expect(boxes.nth(3)).toContainText('886.000.000,00')
+  const ring = page.getByRole('region', { name: 'Pengeluaran per akun' })
+  await expect(ring).toContainText('400.000.000,00')
+  await expect(ring.getByRole('listitem')).toHaveText('Beban 100% (tahun lalu 100%)')
+  for (const width of [375, 1024, 1440]) await expectToFit(page, width)
+
+  await page.getByLabel('Tahun').selectOption(String(thisYear - 1))
+  await page.getByRole('button', { name: 'Tampilkan' }).click()
+  await expect(page).toHaveURL(new RegExp(`\\?year=${thisYear - 1}$`))
+  await expect(page.getByLabel('Tahun')).toHaveValue(String(thisYear - 1))
+  const last = ['1.028.800.000,00', '500.000.000,00', '528.800.000,00']
+  for (const [index, amount] of last.entries()) await expect(boxes.nth(index + 1)).toContainText(amount)
+  // The report of the same days has the same three.
+  await page.goto(`${books}/reports/profit-loss?from=${thisYear - 1}-01-01&to=${thisYear - 1}-12-31`)
+  await expect(boxes).toHaveCount(3)
+  for (const [index, amount] of last.entries()) await expect(boxes.nth(index)).toContainText(amount)
+
+  await page.goto('/')
+  await page.getByRole('link', { name: 'Tambah entri jurnal' }).click()
+  await expect(page).toHaveURL(`${books}/entries/new`)
+})
```

## Sweep

What review #1 found, as the spec's amendment 3 (version 6) decides it. Every diff was run once on this branch: types, lint, the unit tests and the browser test passed.

### Task 5: What the latest entries leave out

**Files:**
- Modify: `src/app/(app)/page.tsx`
- Test: `src/app/(app)/home.test.tsx`

**Interfaces:**
- Depends: 3
- Model: standard
- Consumes: `hiddenCount({ taxpayer })` of `src/modules/books/visible.ts` and `Hidden({ count })` of `src/components/ui/notes.tsx`, both as they are.
- Produces: nothing for another task.

A user with the journal and without the reports reads in the block of the latest entries how many entries are left out. With the dashboard the note stands above the charts, as before, and not a second time.

- [ ] **Step 1: Write the failing tests**

Copy the diff out of the brief by a script, not by retyping, to a file outside the checkout. Then `git apply <file>`. This is the diff of the tests.

- [ ] **Step 2: See them fail**

Run: `npm test -- home.test`
Expected: FAIL in "without the reports the latest entries say how many are left out", which misses `2 entries are not shown`. The test "a rise of the expenses is worse" passes at once: the code is right and had no test. Its red run is step 5.

- [ ] **Step 3: Write the code**

Apply the diff of the code in the same way.

- [ ] **Step 4: See everything pass, and commit**

Run: `npm run lint && npm run typecheck && npm test -- home.test`
Expected: PASS

```bash
git add 'src/app/(app)/page.tsx' 'src/app/(app)/home.test.tsx'
git commit -m "feat: the latest entries say how many are left out (#45)"
```

- [ ] **Step 5: Prove the tests**

One at a time: make the break, run the task's test command, quote the assertion that fails in the report, undo with `git checkout -- <file>`.

- In `page.tsx` put `good: 'up'` for `good: 'down'`: "a rise of the expenses is worse" fails.
- In `page.tsx` drop `&& !dashboard`: "without the reports the latest entries say how many are left out" fails on the number of notes.

**The tests:**

```diff
diff --git a/src/app/(app)/home.test.tsx b/src/app/(app)/home.test.tsx
index 213c107..0930a15 100644
--- a/src/app/(app)/home.test.tsx
+++ b/src/app/(app)/home.test.tsx
@@ -122,6 +122,13 @@ test('the boxes, the charts, the balances and the ring show the year up to today
   )
 })
 
+test('a rise of the expenses is worse', async () => {
+  await move('2025-01-10', '5000', '1000', 40)
+  await move('2026-01-10', '5000', '1000', 50)
+  // 10 more than 40 is a quarter.
+  expect((await home()).replace(/<[^>]*>/g, '')).toContain('IDR 50.00Last year IDR 40.00 · +25.0% worse')
+})
+
 test('an empty year has figures of zero, no bar and no ring', async () => {
   const html = await home()
   expect(html.match(/<dd[^>]*>IDR 0\.00</g)).toHaveLength(4)
@@ -205,6 +212,24 @@ test('a user with the journal and without the reports sees the links and the ent
   expect(block(html, 'Latest entries')).toContain('IDR 150.00')
 })
 
+test('without the reports the latest entries say how many are left out', async () => {
+  await addPrivateCash(taxpayer, owner)
+  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
+  await signInAs(owner)
+  await move('2025-02-20', '1900', '4000', 4)
+  await move('2026-02-20', '1900', '4000', 9)
+  await give(other, ['books.entry.view', 'books.account.view'])
+  await signInAs(other)
+  const latest = block(await home(), 'Latest entries')
+  expect(latest).toContain('2 entries are not shown')
+  expect(latest).not.toContain('IDR')
+  // With the reports the note stands above the charts, once.
+  await signInAs(keeper)
+  const html = await home()
+  expect(html.split('2 entries are not shown')).toHaveLength(2)
+  expect(block(html, 'Latest entries')).not.toContain('not shown')
+})
+
 test('a user who may open the books and see nothing in them is told so', async () => {
   await give(other, ['access.taxpayer.view'])
   await signInAs(other)
```

**The code:**

```diff
diff --git a/src/app/(app)/page.tsx b/src/app/(app)/page.tsx
index c8eaf54..cd1c9f5 100644
--- a/src/app/(app)/page.tsx
+++ b/src/app/(app)/page.tsx
@@ -18,6 +18,7 @@ import { journalOf } from '@/modules/books/entries'
 import { booksToEnter, firstYear } from '@/modules/books/ledger'
 import { amountFormat, toHundredths } from '@/modules/books/money'
 import { today } from '@/modules/books/today'
+import { hiddenCount } from '@/modules/books/visible'
 import { mayAdd } from '@/modules/documents/documents'
 import clsx from 'clsx'
 import { getLocale, getTranslations } from 'next-intl/server'
@@ -236,6 +237,8 @@ export default async function HomePage({ searchParams }: Props) {
   ].filter((link) => link !== false)
   const seesEntries = await can('books.entry.view', { taxpayer })
   const latest = (await journalOf(taxpayer, {}, 1)).entries.slice(0, 5)
+  // With the dashboard the note stands above the charts.
+  const hidden = seesEntries && !dashboard ? await hiddenCount({ taxpayer }) : 0
 
   return (
     <>
@@ -294,6 +297,11 @@ export default async function HomePage({ searchParams }: Props) {
         {seesEntries && (
           <Block title={t('latest')}>
             <Subheading>{t('latest')}</Subheading>
+            {hidden > 0 && (
+              <div className="mt-4">
+                <Hidden count={hidden} />
+              </div>
+            )}
             {latest.length === 0 ? (
               <Text className="mt-4">{tBooks('journal.empty')}</Text>
             ) : (
```

### Task 6: The missing cases of the figures

**Files:**
- Test: `src/modules/books/dashboard.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `dashboardOf` as it is.
- Produces: nothing for another task.

An expense account used only last year counts in the rest's share of last year, one below zero last year does not count, and an archived cash account with a balance now and none last year is listed. Last year's ring is 30 + 10 + 20 = 60, so the largest has 30 / 60 and the rest 30 / 60. The cash is 327 + 8 = 335.

- [ ] **Step 1: Write the tests**

Copy the diff out of the brief by a script, not by retyping, to a file outside the checkout. Then `git apply <file>`.

- [ ] **Step 2: See them pass, and commit**

The code is right already; step 3 is the red run.

Run: `npm run lint && npm run typecheck && npm test -- books/dashboard`
Expected: PASS

```bash
git add src/modules/books/dashboard.test.ts
git commit -m "test: accounts used in one of the two years only (#45)"
```

- [ ] **Step 3: Prove the tests**

One at a time: make the break, run the task's test command, quote the assertion that fails in the report, undo with `git checkout -- <file>`.

- In `src/modules/books/dashboard.ts` drop `cashNow.has(id) || `: "a cash account at zero is listed, …" fails, 1040 is missing.
- In `partsOf` take for `lastRest` the sum over `rest` of `lastOf(account.id)`: "more accounts are the three largest and the rest, …" fails, the rest's `before` is a sixth and not a half.
- In `partsOf` drop `.filter(({ amount }) => amount > ZERO)` for `last` alone (map `before.rows` to the same shape without the filter): the same test fails, `before` is 0.6 and not 0.5.

**The tests:**

```diff
diff --git a/src/modules/books/dashboard.test.ts b/src/modules/books/dashboard.test.ts
index bcd166e..f990247 100644
--- a/src/modules/books/dashboard.test.ts
+++ b/src/modules/books/dashboard.test.ts
@@ -147,23 +147,26 @@ test('the months sum to the profit and loss of the same days', async () => {
 test('a cash account at zero is listed, an archived one only with a balance in one of the two years', async () => {
   await twoYears()
   await addCash('1010')
-  await addCash('1020')
+  await addCash('1020', new Date())
   await addCash('1030')
+  await addCash('1040')
   await move('2025-02-20', '1030', '3000', 5)
   await move('2025-12-01', '1000', '1030', 5)
+  await move('2025-12-02', '1040', '3000', 8)
   await db
     .updateTable('books_accounts')
     .set({ archived_at: new Date() })
-    .where('code', 'in', ['1020', '1030'])
+    .where('code', 'in', ['1030', '1040'])
     .execute()
   const found = await dashboard()
   expect(balances(found)).toEqual([
     ['1000', '272.00', '70.00'],
     ['1010', '0.00', '0.00'],
     ['1030', '0.00', '5.00'],
+    ['1040', '8.00', '0.00'],
     ['1100', '55.00', '40.00'],
   ])
-  expect([found.cash.now, found.cash.before]).toEqual(['327.00', '115.00'])
+  expect([found.cash.now, found.cash.before]).toEqual(['335.00', '115.00'])
 })
 
 test('up to three expense accounts are a part each, with last year beside them', async () => {
@@ -186,9 +189,11 @@ test('up to three expense accounts are a part each, with last year beside them',
 })
 
 test('more accounts are the three largest and the rest, without one that is not above zero', async () => {
-  for (const code of ['5200', '5300', '5400', '5500']) await addExpense(code)
+  for (const code of ['5200', '5300', '5400', '5500', '5600']) await addExpense(code)
   await move('2025-01-02', '5000', '1000', 30)
   await move('2025-01-03', '5300', '1000', 10)
+  await move('2025-01-04', '5600', '1000', 20)
+  await move('2025-01-05', '1000', '5500', 10)
   await move('2026-01-02', '5400', '1000', 2)
   await move('2026-01-02', '5300', '1000', 8)
   await move('2026-01-02', '5200', '1000', 20)
@@ -197,12 +202,12 @@ test('more accounts are the three largest and the rest, without one that is not
   // More came back than was spent.
   await move('2026-01-03', '1000', '5500', 10)
   const { ring, expense } = await dashboard()
-  // The ring is of 50 + 20 + 20 + 8 + 2 = 100, the box of 90. Last year it was 30 and 10 of 40.
+  // The ring is of 50 + 20 + 20 + 8 + 2 = 100, the box of 90. Last year it was 30 and 10 + 20 of 60.
   expect(ring.parts).toEqual([
-    { name: 'Expenses', share: 0.5, before: 0.75 },
+    { name: 'Expenses', share: 0.5, before: 0.5 },
     { name: 'Taxes', share: 0.2, before: 0 },
     { name: 'Cost 5200', share: 0.2, before: 0 },
-    { name: null, share: 0.1, before: 0.25 },
+    { name: null, share: 0.1, before: 0.5 },
   ])
   expect(ring.parts.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1)
   expect([ring.total, expense.now]).toEqual(['100.00', '90.00'])
```

### Task 7: The browser test looks at every block

**Files:**
- Test: `tests/e2e/home.spec.ts`

**Interfaces:**
- Depends: 4
- Model: standard
- Consumes: the home page as it is, in Indonesian.
- Produces: nothing for another task.

The check for a cut balance expects its one table, so it cannot pass on nothing. The bars of January have the heights of their amounts on one scale, two balance rows have both amounts, and the newest entry is the first of four.

- [ ] **Step 1: Write the test**

Copy the diff out of the brief by a script, not by retyping, to a file outside the checkout. Then `git apply <file>`.

- [ ] **Step 2: See it pass, and commit**

The page is right already; step 3 is the red run.

Run: `npm run lint && npm run typecheck && npm run test:e2e -- home.spec.ts`
Expected: PASS

```bash
git add tests/e2e/home.spec.ts
git commit -m "test: the bars, the balances and the latest entries in a browser (#45)"
```

- [ ] **Step 3: Prove the test**

One at a time: make the break, run the task's test command, quote the assertion that fails in the report, undo with `git checkout -- <file>`.

- In `src/components/ui/bar-chart.tsx` put `flex-1` for `h-full flex-1` in the box of a month: the heights fail.
- In `tests/e2e/home.spec.ts` misspell `Saldo kas dan bank` in the selector of `cut`: the test fails `at 375 px`, `cut` is an empty list.
- In `src/app/(app)/page.tsx` put `amounts(before, now)` for `amounts(now, before)` in the row of an account: the row of the bank fails.
- In `src/app/(app)/page.tsx` put `slice(1, 5)` for `slice(0, 5)`: the number of rows of the latest entries fails.

**The test:**

```diff
diff --git a/tests/e2e/home.spec.ts b/tests/e2e/home.spec.ts
index c013f8f..caaaf40 100644
--- a/tests/e2e/home.spec.ts
+++ b/tests/e2e/home.spec.ts
@@ -19,20 +19,20 @@ async function save(page: Page, books: string, year: number, debit: string, cred
   await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
 }
 
-/** Looks that nothing is wider than the page, no block runs into the next, and no balance is cut off. */
+/** Looks that nothing is wider than the page, no block runs into the next, and the one table of balances is not cut off. */
 async function expectToFit(page: Page, width: number) {
   await page.setViewportSize({ width, height: 900 })
   const seen = await page.evaluate(() => {
     const blocks = [...document.querySelectorAll('main section, main form, main dl')]
     return {
       page: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
-      cut: [...document.querySelectorAll('[aria-label="Saldo kas dan bank"] .overflow-x-auto')].some(
+      cut: [...document.querySelectorAll('[aria-label="Saldo kas dan bank"] .overflow-x-auto')].map(
         (one) => one.scrollWidth > one.clientWidth
       ),
       wide: blocks.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.getAttribute('aria-label')),
     }
   })
-  expect(seen, `at ${width} px`).toEqual({ page: true, cut: false, wide: [] })
+  expect(seen, `at ${width} px`).toEqual({ page: true, cut: [false], wide: [] })
 }
 
 test('the home page shows the figures of the books, follows the year and fits every screen', async ({ page }) => {
@@ -73,6 +73,23 @@ test('the home page shows the figures of the books, follows the year and fits ev
   const ring = page.getByRole('region', { name: 'Pengeluaran per akun' })
   await expect(ring).toContainText('400.000.000,00')
   await expect(ring.getByRole('listitem')).toHaveText('Beban 100% (tahun lalu 100%)')
+  // The bars of January: 1.286.000.000 is the largest and fills the height, for both charts.
+  const heights = async (title: string) => {
+    const bars = page.getByRole('region', { name: title }).locator('[style*="height"]')
+    return [await bars.nth(0).boundingBox(), await bars.nth(1).boundingBox()].map((box) => box!.height)
+  }
+  const [incomeBefore, income] = await heights('Pendapatan per bulan')
+  const [expenseBefore, expense] = await heights('Pengeluaran per bulan')
+  expect(income).toBeGreaterThan(100)
+  expect(incomeBefore / income).toBeCloseTo(0.8)
+  expect(expenseBefore / income).toBeCloseTo(500 / 1286)
+  expect(expense / income).toBeCloseTo(400 / 1286)
+  const balances = page.getByRole('region', { name: 'Saldo kas dan bank' }).getByRole('row')
+  await expect(balances.nth(1)).toHaveText(/^1000 Kas.*528\.800\.000,00.*528\.800\.000,00$/)
+  await expect(balances.nth(2)).toHaveText(/^1100 Bank.*886\.000\.000,00.*\D0,00$/)
+  const latest = page.getByRole('region', { name: 'Entri terbaru' }).getByRole('row')
+  await expect(latest).toHaveCount(5)
+  await expect(latest.nth(1)).toHaveText(new RegExp(`^4${thisYear}-01-01Contoh ${thisYear}.*400\\.000\\.000,00$`))
   for (const width of [375, 1024, 1440]) await expectToFit(page, width)
 
   await page.getByLabel('Tahun').selectOption(String(thisYear - 1))
```
