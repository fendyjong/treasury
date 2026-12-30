# The figures for the tax reports, as a spreadsheet: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** For each person in an Indonesian household, one spreadsheet per year with the figures their monthly and yearly tax reports ask for, drawn from their books.

**Architecture:** Each account gets a tax line, stored on `books_accounts` and chosen on the tax page. `src/modules/tax/` holds the lines of each country, the figures of a year (sums in SQL over the visible entries), and the spreadsheet made from them. The page is a server component that carries the finished file to a small client button; no route sends figures.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, Postgres, Vitest, Playwright. New: `write-excel-file` 4.1.24, and for tests `read-excel-file` 9.3.33.

**Spec:** https://github.com/fendyjong/treasury/issues/8#issuecomment-8006137042 (version 12, amendments 1 to 3 included)

## Global Constraints

- Spec check: 1 mismatches the code settles, 3 decisions, at 2d2617b
- Spec mismatch: the spec says (§4) that #19's cost, amount and assessed value are brought to the form with exactly two decimals; the code has them in that form already (src/modules/books/money.ts:16 for the first two, src/modules/assets/assets.ts:77 for the third, which `parseAmount` wrote); the plan follows the code and converts nothing.
- Spec decision: §5 gives each column a width that fits its longest cell. The lines on top of each sheet stand in the first column and are up to about 100 characters long, so read to the letter that column is as wide, and the figures of the months start beyond the edge of a phone's screen. A note of an asset may have 5000 characters, and a column of the file format is at most 255 wide. — decided: the width fits the longest cell of the table, its head included, and is at most 255 (brainstormer, from §5's own reason; amendment 1, v10)
- Spec decision: §6 lists an archived account only when it has a tax line or movement in the year. An archived account of assets or debts without a line, which still has a balance but did not move in that year, is in the file (§4) and not on the page, so nobody can leave it out while looking at that year; only on the page of a year in which it moved. Either as written, or listed too while its balance at the end of the year is not zero. — decided: listed too while its balance at the end of the year is not zero; what counts as unassigned does not change (brainstormer, from the owner's ruling of 2026-12-30 on #8; amendment 1, v10)
- Spec decision: §4 says that `figures` gives two things, `file` and `left`. The page (§6) also needs to know which accounts moved in the year or still have a balance, for an archived account of assets or debts without a line; neither of the two says it, and the code has no exported function that does (`movements` in src/modules/books/reports.ts is its own). Either a third thing from `figures`, or a function of its own that makes the same sums a second time. Recommended, and what the code below does: a third thing, `accounts`, for the page alone; nothing of it reaches the file. — decided: the third thing, `accounts`: for each account the user may view, whether it moved in the year and whether its balance at the end of the year is not zero; nothing of it reaches the file (brainstormer, from §6 and amendment 1; amendment 2, v11)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- These figures go into a tax return. The expected numbers in the tests are worked out by hand from the spec's rules, never taken from what the code returns. When a test and the code differ, work the number out again from the spec; never change the number to what came out.
- Treasury prepares the figures and does not work out the tax.
- Every figure comes from visible entries that are not cancelled, in their current version. What the user may not see is left out and counted (`hidden`), on the page and in the file.
- Nothing of an account with `notForTax` is in the file: not in a sum, not as a row, not through an asset. The page always shows such accounts, each with its total, who set it and when.
- An asset counts when none of its lines up to the end of the year is on an account of the type `asset` with `notForTax`. One that does not count is not listed; what its lines leave on counting accounts goes into the row of that account.
- All sums are made in SQL, except the sum of the assets (`sumOf`). An amount is text with a dot and exactly two decimals, never a floating-point number, until `workbook.ts` writes the cell. There it is a number with the format `#,##0.00` when `Number(text).toFixed(2)` gives the same text and it has at most 15 digits, and otherwise a text.
- Every text cell has the type `String`.
- Whoever may both `books.report.view` and `assets.asset.view` gets the page and the file; there is no new permission. Choosing a line needs `books.account.edit` on that account. Everything else is `denied`, and nothing is stored.
- Permissions are asked before the lock is taken. Inside a transaction nothing uses the global `db`, `can` or `requireUser`.
- No API, no route, and no action that sends figures. No component holds a literal screen text; the texts are the table of the spec's §7, unchanged. Every page calls `requireUser` as its first statement.
- A button that waits for an answer is `PendingButton`, never a `disabled` one.
- A calendar day is shown as `YYYY-MM-DD`, made with the time zone of the taxpayer's household.
- The files under `docs/circuit/` are not edited: they already say what this plan builds. No migration on `main` is edited.
- Nobody weakens, excludes or lowers a security check.
- #48 moves the placeholder test of `tests/e2e/shell.spec.ts` to `/tax`. Whichever of #8 and #48 lands second removes that test and the text `notAvailableYet`. No task here touches either; the racer does it when `main` with #48 is merged in.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`; quote a path that holds brackets), not by retyping. The code was run once as a whole before the plan was written: types, lint, the unit tests of `books`, `assets`, `tax`, `i18n` and the pages, a build, and the new browser test.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Commit first. Then each task lists breaks: make one, run the test it names, quote the failure in one or two lines of the report, and undo it with `git checkout -- <file>`. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names, and run those that do not depend on each other at the same time. Nobody runs `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | what `books`, `assets` and `ui` give, and the lines with their texts: disjoint files, neither needs the other |
| 2 | 3 | the figures need both |
| 3 | 4, 5 | the choice of the lines and the spreadsheet: disjoint files, both rest on the figures |
| 4 | 6 | the pages join everything, with the browser test |
| 5 | 7, 8 | the sweep of review #1: tests alone, and the two small changes with theirs; disjoint files |

### Task 1: What the other parts give

**Files:**
- Create: `db/migrations/20261230140000_books_account_tax_line.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/books/visible.ts`
- Modify: `src/modules/books/accounts.ts`
- Test: `src/modules/books/accounts.test.ts`
- Modify: `src/modules/books/ledger.ts`
- Test: `src/modules/books/ledger.test.ts`
- Modify: `src/modules/assets/amounts.ts`
- Test: `src/modules/assets/amounts.test.ts`
- Delete: `src/modules/books/components/notes.tsx`
- Create: `src/components/ui/notes.tsx`
- Modify: `src/app/(app)/books/household/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/assets/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `Account` with `tax_line: string | null`, `tax_line_by: string | null` and `tax_line_at: Date | null`; `setTaxLine(account: string, line: string | null, user: string, trx: Transaction<DB>): Promise<void>`, which throws `AccessDenied` when the account is gone; `booksOf()` also gives `kind: string` and `country: string`; `AssetLine.account: string`, the account's id; `Hidden` and `NotOpened` from `@/components/ui/notes`.

- [ ] **Step 1: Take over the code and generate the types**

`python3 <take.py> <brief>`, then `npm run db:types`. Expected: `git diff --stat` shows `src/db/types.ts` with exactly the three new columns, as in the patch, so the generated file and the patch agree.

File `db/migrations/20261230140000_books_account_tax_line.sql`:

````sql
-- What the account counts as in the tax reports: a key of the list of its household's country, which the code holds.
alter table books_accounts add column tax_line text null;
-- Who said that it does not count for tax, and when; null with any other line.
alter table books_accounts add column tax_line_by uuid null references users;
alter table books_accounts add column tax_line_at timestamptz null;
````

Patch `src/db/types.ts`:

````diff
diff --git a/src/db/types.ts b/src/db/types.ts
index 8548c7f..10eb1fa 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -116,6 +116,9 @@ export interface BooksAccounts {
   name: string
   owner_user_id: string | null
   private: Generated<boolean>
+  tax_line: string | null
+  tax_line_at: Timestamp | null
+  tax_line_by: string | null
   taxpayer_id: string
   type: string
 }
````

Patch `src/modules/books/visible.ts`:

````diff
diff --git a/src/modules/books/visible.ts b/src/modules/books/visible.ts
index 4dab362..31daf52 100644
--- a/src/modules/books/visible.ts
+++ b/src/modules/books/visible.ts
@@ -15,6 +15,7 @@ export async function accountsOf(taxpayer: string) {
   return db
     .selectFrom('books_accounts')
     .select(['id', 'taxpayer_id', 'code', 'name', 'is_cash', 'owner_user_id', 'private', 'archived_at'])
+    .select(['tax_line', 'tax_line_by', 'tax_line_at'])
     .select([sql<AccountType>`type`.as('type'), sql<Flow>`flow`.as('flow')])
     .where('taxpayer_id', '=', taxpayer)
     .orderBy(sql`code collate "C"`)
````

Patch `src/modules/books/accounts.ts`:

````diff
diff --git a/src/modules/books/accounts.ts b/src/modules/books/accounts.ts
index bc2072a..47fd987 100644
--- a/src/modules/books/accounts.ts
+++ b/src/modules/books/accounts.ts
@@ -1,6 +1,6 @@
 import { db } from '@/db/client'
 import type { DB } from '@/db/types'
-import { can, requireUser, type User } from '@/modules/access/check'
+import { AccessDenied, can, requireUser, type User } from '@/modules/access/check'
 import { removeRecordGrants, type RecordRef } from '@/modules/access/grants'
 import { cleanName } from '@/modules/access/username'
 import { sql, type Transaction } from 'kysely'
@@ -181,3 +181,18 @@ export async function removeAccount(taxpayer: string, id: string): Promise<Answe
 export async function unarchiveAccount(taxpayer: string, id: string): Promise<Answer> {
   return onAccount(taxpayer, id, mayRemove, (trx) => change(trx, id, { archived_at: null }))
 }
+
+/**
+ * Stores what an account counts as in the tax reports, and who said so when it does not count at all. The part `tax`
+ * calls it, which has checked the line, asked for the permission and locked the books.
+ */
+export async function setTaxLine(account: string, line: string | null, user: string, trx: Transaction<DB>) {
+  const isLeftOut = line === 'notForTax'
+  const { ok } = await change(trx, account, {
+    tax_line: line,
+    tax_line_by: isLeftOut ? user : null,
+    tax_line_at: isLeftOut ? new Date() : null,
+  })
+  // Thrown, so that the lines chosen with this one are not stored either.
+  if (!ok) throw new AccessDenied(`the account ${account} is gone`)
+}
````

Patch `src/modules/books/accounts.test.ts`:

````diff
diff --git a/src/modules/books/accounts.test.ts b/src/modules/books/accounts.test.ts
index 6378191..e81320c 100644
--- a/src/modules/books/accounts.test.ts
+++ b/src/modules/books/accounts.test.ts
@@ -1,5 +1,5 @@
 import { db } from '@/db/client'
-import { can } from '@/modules/access/check'
+import { AccessDenied, can } from '@/modules/access/check'
 import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
 import { randomUUID } from 'node:crypto'
 import { beforeEach, expect, test, vi } from 'vitest'
@@ -10,6 +10,7 @@ import {
   ledgerOf,
   removeAccount,
   setPrivate,
+  setTaxLine,
   storedAccount,
   unarchiveAccount,
 } from './accounts'
@@ -235,3 +236,27 @@ test('an id that is none finds nothing', async () => {
     expect(await removeAccount(taxpayer, id)).toEqual(refused('denied'))
   }
 })
+
+test('a tax line is stored, and who chose it and when only with the one that leaves the account out', async () => {
+  const set = async (code: string, line: string | null) => {
+    const id = await accountId(taxpayer, code)
+    await db.transaction().execute((trx) => setTaxLine(id, line, keeper, trx))
+    const { tax_line, tax_line_by, tax_line_at } = (await stored(code))!
+    return [tax_line, tax_line_by, tax_line_at instanceof Date]
+  }
+  expect(await set('4000', 'turnover')).toEqual(['turnover', null, false])
+  expect(await set('4000', 'notForTax')).toEqual(['notForTax', keeper, true])
+  expect(await set('4000', 'otherIncome')).toEqual(['otherIncome', null, false])
+  expect(await set('4000', 'notForTax')).toEqual(['notForTax', keeper, true])
+  expect(await set('4000', null)).toEqual([null, null, false])
+})
+
+test('a tax line for an account that is gone takes back what the transaction did before', async () => {
+  const id = await accountId(taxpayer, '4000')
+  const both = db.transaction().execute(async (trx) => {
+    await setTaxLine(id, 'turnover', keeper, trx)
+    await setTaxLine(randomUUID(), 'turnover', keeper, trx)
+  })
+  await expect(both).rejects.toThrow(AccessDenied)
+  expect(await stored('4000')).toMatchObject({ tax_line: null })
+})
````

Patch `src/modules/books/ledger.ts`:

````diff
diff --git a/src/modules/books/ledger.ts b/src/modules/books/ledger.ts
index 929c4ac..8c5709b 100644
--- a/src/modules/books/ledger.ts
+++ b/src/modules/books/ledger.ts
@@ -17,17 +17,18 @@ export const refused = (error: string) => ({ ok: false as const, error })
 /** A taxpayer with its household and its books; null when the signed-in user may not open them. */
 export async function booksOf(taxpayer: string) {
   if (!(await mayEnter(taxpayer))) return null
-  const { country, ...found } = await db
+  const found = await db
     .selectFrom('taxpayers')
     .innerJoin('households', 'households.id', 'taxpayers.household_id')
     .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
     .innerJoin('users as keeper', 'keeper.id', 'taxpayers.keeper_user_id')
     .select(['taxpayers.id', 'taxpayers.name', 'households.name as household', 'country'])
+    .select('taxpayers.kind')
     // Null while the books are not open.
     .select(['currency', 'keeper.id as keeperId', 'keeper.display_name as keeperName'])
     .where('taxpayers.id', '=', taxpayer)
     .executeTakeFirstOrThrow()
-  const { zone, currency: suggestedCurrency } = settingsOf(country)
+  const { zone, currency: suggestedCurrency } = settingsOf(found.country)
   return { ...found, zone, suggestedCurrency }
 }
 
````

Patch `src/modules/books/ledger.test.ts`:

````diff
diff --git a/src/modules/books/ledger.test.ts b/src/modules/books/ledger.test.ts
index 3653aec..1cf5a06 100644
--- a/src/modules/books/ledger.test.ts
+++ b/src/modules/books/ledger.test.ts
@@ -41,7 +41,13 @@ const accounts = () =>
     .execute()
 
 test('opens the books with the twelve accounts, named in the language of the moment', async () => {
-  expect(await booksOf(taxpayer)).toMatchObject({ currency: null, suggestedCurrency: 'IDR', zone: 'Asia/Jakarta' })
+  expect(await booksOf(taxpayer)).toMatchObject({
+    currency: null,
+    suggestedCurrency: 'IDR',
+    zone: 'Asia/Jakarta',
+    country: 'ID',
+    kind: 'person',
+  })
   expect(await openBooks(taxpayer, ' idr ')).toEqual(ok)
   expect(await ledgers()).toEqual([{ taxpayer_id: taxpayer, currency: 'IDR', opened_by: keeper }])
   const cash = { type: 'asset', is_cash: true, flow: 'operating', owner_user_id: keeper, private: false }
````

Patch `src/modules/assets/amounts.ts`:

````diff
diff --git a/src/modules/assets/amounts.ts b/src/modules/assets/amounts.ts
index 4baee46..5aa29de 100644
--- a/src/modules/assets/amounts.ts
+++ b/src/modules/assets/amounts.ts
@@ -10,6 +10,8 @@ import 'server-only'
 
 export type AssetLine = {
   asset: string
+  /** The id of the account the line is on. */
+  account: string
   entry: string
   number: number
   date: string
@@ -32,7 +34,7 @@ export async function assetLines(taxpayer: string): Promise<AssetLine[] | null>
   if (!(await can('assets.asset.view', { taxpayer }))) return null
   if (!(await can('books.report.view', { taxpayer })) && !(await can('books.entry.view', { taxpayer }))) return null
   return (await visibleLines(taxpayer))
-    .select(['e.id as entry', 'e.number', 'v.description', 'l.memo'])
+    .select(['e.id as entry', 'e.number', 'v.description', 'l.memo', 'a.id as account'])
     .select([
       sql<string>`l.asset_id`.as('asset'),
       sql<string>`v.entry_date::text`.as('date'),
````

Patch `src/modules/assets/amounts.test.ts`:

````diff
diff --git a/src/modules/assets/amounts.test.ts b/src/modules/assets/amounts.test.ts
index 1fbc70b..21b1dff 100644
--- a/src/modules/assets/amounts.test.ts
+++ b/src/modules/assets/amounts.test.ts
@@ -1,6 +1,7 @@
 import { addGrant, signInAs } from '@/modules/access/test-support'
 import { cancelEntry, saveEntry } from '@/modules/books/entries'
 import {
+  accountId,
   addPrivateCash,
   enter,
   enterWith,
@@ -26,6 +27,7 @@ describe('what the lines of an asset say', () => {
         number += 1
         const line = {
           asset: 'a',
+          account: 'b',
           entry: `${number}`,
           number,
           date,
@@ -115,6 +117,16 @@ test('cost counts the lines on asset accounts and payments those on expense acco
   ])
 })
 
+test('each line says which account it is on', async () => {
+  await bought()
+  await paid('2024-03-01', 3)
+  const [cost, payment] = await linesNow()
+  expect([cost.account, payment.account]).toEqual([
+    await accountId(taxpayer, '1500'),
+    await accountId(taxpayer, '5100'),
+  ])
+})
+
 test('a cancelled entry does not count until it is restored, and only the current version does', async () => {
   const entry = await bought()
   await cancelEntry(taxpayer, entry, 1)
````

Patch `src/components/ui/notes.tsx`:

````diff
diff --git a/src/modules/books/components/notes.tsx b/src/components/ui/notes.tsx
similarity index 100%
rename from src/modules/books/components/notes.tsx
rename to src/components/ui/notes.tsx
````

Patch `src/app/(app)/books/household/page.tsx`:

````diff
diff --git a/src/app/(app)/books/household/page.tsx b/src/app/(app)/books/household/page.tsx
index a7121b3..3a4cc49 100644
--- a/src/app/(app)/books/household/page.tsx
+++ b/src/app/(app)/books/household/page.tsx
@@ -1,9 +1,9 @@
 import { Subheading } from '@/components/catalyst/heading'
 import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { EmptyState } from '@/components/ui/empty-state'
+import { Hidden } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
-import { Hidden } from '@/modules/books/components/notes'
 import { PeriodForm, type Address } from '@/modules/books/components/period-form'
 import { amountFormat } from '@/modules/books/money'
 import { combined, isReport, ownZone, reportDates, reports, reportTitle } from '@/modules/books/reports'
````

Patch `src/app/(app)/books/[taxpayer]/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/page.tsx b/src/app/(app)/books/[taxpayer]/page.tsx
index 0639a61..c1d89e5 100644
--- a/src/app/(app)/books/[taxpayer]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/page.tsx
@@ -3,10 +3,10 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
+import { Hidden, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
 import { openBooks } from '@/modules/books/actions'
-import { Hidden, NotOpened } from '@/modules/books/components/notes'
 import { OpenForm } from '@/modules/books/components/open-form'
 import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
 import { journalOf } from '@/modules/books/entries'
````

Patch `src/app/(app)/books/[taxpayer]/accounts/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/accounts/page.tsx b/src/app/(app)/books/[taxpayer]/accounts/page.tsx
index 15ac9bd..6ca0a8a 100644
--- a/src/app/(app)/books/[taxpayer]/accounts/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/accounts/page.tsx
@@ -3,11 +3,11 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
+import { NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
 import { addAccount } from '@/modules/books/actions'
 import { AddAccountForm } from '@/modules/books/components/account-form'
-import { NotOpened } from '@/modules/books/components/notes'
 import { booksOf } from '@/modules/books/ledger'
 import { viewableAccounts } from '@/modules/books/visible'
 import { getTranslations } from 'next-intl/server'
````

Patch `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx b/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
index 14ad7a9..3bf8a0c 100644
--- a/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx
@@ -5,6 +5,7 @@ import { Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { GrantForm } from '@/components/ui/grant-form'
 import { GrantList } from '@/components/ui/grant-list'
+import { Hidden, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
 import { grantFormData } from '@/modules/access/grant-form-data'
@@ -19,7 +20,6 @@ import {
   unarchiveAccount,
 } from '@/modules/books/actions'
 import { ChangeAccountForm } from '@/modules/books/components/account-form'
-import { Hidden, NotOpened } from '@/modules/books/components/notes'
 import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
 import { PrivateForm } from '@/modules/books/components/private-form'
 import { RemoveAccountForm } from '@/modules/books/components/remove-account-form'
````

Patch `src/app/(app)/books/[taxpayer]/assets/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/assets/page.tsx b/src/app/(app)/books/[taxpayer]/assets/page.tsx
index ffbb916..5956cae 100644
--- a/src/app/(app)/books/[taxpayer]/assets/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/assets/page.tsx
@@ -6,11 +6,11 @@ import { Input } from '@/components/catalyst/input'
 import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { Strong, Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
+import { Hidden, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
 import { assetList, listYear } from '@/modules/assets/asset-list'
 import { labelOf, numberFormat, ownerOf } from '@/modules/assets/assets'
-import { Hidden, NotOpened } from '@/modules/books/components/notes'
 import type { Address } from '@/modules/books/components/period-form'
 import { amountFormat } from '@/modules/books/money'
 import { today } from '@/modules/books/today'
````

Patch `src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx b/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
index 8164c42..e5e31b0 100644
--- a/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
@@ -5,6 +5,7 @@ import { Strong, Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { FileList } from '@/components/ui/file-list'
 import { FormError } from '@/components/ui/form-error'
+import { Hidden, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
 import { saveAsset } from '@/modules/assets/actions'
@@ -19,7 +20,6 @@ import {
   type TextField,
 } from '@/modules/assets/assets'
 import { AssetForm } from '@/modules/assets/components/asset-form'
-import { Hidden, NotOpened } from '@/modules/books/components/notes'
 import { amountFormat } from '@/modules/books/money'
 import { today } from '@/modules/books/today'
 import { deleteFile, uploadFile } from '@/modules/files/file-actions'
````

Patch `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/entries/new/page.tsx b/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
index 3fd9108..e24e920 100644
--- a/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
@@ -1,9 +1,9 @@
 import { Denied } from '@/components/ui/denied'
+import { NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
 import { saveEntry } from '@/modules/books/actions'
 import { EntryForm } from '@/modules/books/components/entry-form'
-import { NotOpened } from '@/modules/books/components/notes'
 import { assetChoice, postableAccounts } from '@/modules/books/entries'
 import { booksOf } from '@/modules/books/ledger'
 import { today } from '@/modules/books/today'
````

Patch `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
index 62ab97b..0268060 100644
--- a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
@@ -4,12 +4,12 @@ import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@
 import { Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { FileList } from '@/components/ui/file-list'
+import { NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
 import { cancelEntry, saveEntry } from '@/modules/books/actions'
 import { CancelEntryForm } from '@/modules/books/components/cancel-entry-form'
 import { EntryForm } from '@/modules/books/components/entry-form'
-import { NotOpened } from '@/modules/books/components/notes'
 import { assetChoice, entryOf, postableAccounts } from '@/modules/books/entries'
 import { booksOf } from '@/modules/books/ledger'
 import { amountFormat } from '@/modules/books/money'
````

Patch `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`:

````diff
diff --git a/src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx b/src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx
index a689a5b..6ba6ee6 100644
--- a/src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx
@@ -1,9 +1,9 @@
 import { Subheading } from '@/components/catalyst/heading'
 import { Table, TableBody, TableCell, TableRow } from '@/components/catalyst/table'
 import { Denied } from '@/components/ui/denied'
+import { Hidden, NotOpened } from '@/components/ui/notes'
 import { PageHeader } from '@/components/ui/page-header'
 import { can, requireUser } from '@/modules/access/check'
-import { Hidden, NotOpened } from '@/modules/books/components/notes'
 import { PeriodForm, type Address } from '@/modules/books/components/period-form'
 import { booksOf } from '@/modules/books/ledger'
 import { amountFormat } from '@/modules/books/money'
````

- [ ] **Step 2: Check and commit**

Run at the same time: `npm test -- src/modules/books`, `npm test -- src/modules/assets "src/app/(app)"`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass, and `grep -rn "books/components/notes" src` finds nothing.

`git add -A db src && git commit -m "feat: an account may have a tax line, and an asset's line says its account (#8)"`

- [ ] **Step 3: Prove the tests**

| Break | Test that must fail |
|---|---|
| `setTaxLine` stores `user` with every line | `src/modules/books/accounts.test.ts`: a tax line is stored, and who chose it |
| `setTaxLine` does not throw | the same file: a tax line for an account that is gone |
| `assetLines` selects `l.id as account` | `src/modules/assets/amounts.test.ts`: each line says which account it is on |

### Task 2: The tax lines and the screen text

**Files:**
- Create: `src/modules/tax/lines.ts`
- Test: `src/modules/tax/lines.test.ts`
- Create: `messages/id/tax.json`
- Create: `messages/en/tax.json`
- Create: `messages/zh/tax.json`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `TaxLine = { key: string; types: AccountType[]; form: string | null }`; `NOT_FOR_TAX`; `linesOf(country: string): TaxLine[] | null`; `linesFor(lines, { type, is_cash }): TaxLine[]`; `lineOf(lines, { type, is_cash, tax_line }): string | null`; the namespace `tax`.

- [ ] **Step 1: Take over the code**

`python3 <take.py> <brief>`. The parts of the form and the texts are the spec's, letter by letter: compare each with the tables of its §3 and §7.

File `src/modules/tax/lines.ts`:

````ts
import type { AccountType } from '@/modules/books/standard-chart'

export type TaxLine = {
  /** Stored on the account, and a key of the screen text `tax.line`. */
  key: string
  types: AccountType[]
  /** The part of the form it belongs to, in the language of the form. */
  form: string | null
}

type Account = { type: AccountType; is_cash: boolean }

/** Says that somebody has decided that the account does not count for tax. The only line a cash account may have. */
export const NOT_FOR_TAX = 'notForTax'

/** The tax lines of each country, by its code, in the order of the file. */
const ofCountry: Record<string, TaxLine[]> = {
  ID: [
    { key: 'employment', types: ['income'], form: 'Lampiran 1: Penghasilan neto dalam negeri dari pekerjaan' },
    { key: 'turnover', types: ['income'], form: 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)' },
    { key: 'otherIncome', types: ['income'], form: 'Lampiran 3A-4: Penghasilan neto dalam negeri lainnya' },
    { key: 'finalIncome', types: ['income'], form: 'Lampiran 2: Penghasilan yang dikenakan PPh bersifat final' },
    { key: 'exemptIncome', types: ['income'], form: 'Lampiran 2: Penghasilan yang tidak termasuk objek pajak' },
    { key: 'foreignIncome', types: ['income'], form: 'Lampiran 2: Penghasilan neto luar negeri' },
    { key: 'wages', types: ['expense'], form: 'SPT Masa PPh Pasal 21/26: penghasilan bruto' },
    { key: 'businessCost', types: ['expense'], form: null },
    { key: 'deduction', types: ['expense'], form: 'Lampiran 5: Pengurang penghasilan neto' },
    {
      key: 'taxCredit',
      types: ['expense', 'asset'],
      form: 'Lampiran 1: Daftar bukti pemotongan/pemungutan PPh',
    },
    { key: 'withheld', types: ['liability'], form: 'SPT Masa PPh Pasal 21/26: PPh yang dipotong' },
    { key: NOT_FOR_TAX, types: ['income', 'expense', 'asset', 'liability'], form: null },
  ],
}

/** The tax lines of a country; null for one whose tax reports are not built. */
export const linesOf = (country: string) => ofCountry[country] ?? null

/** The lines among those of a country that an account may be given. */
export const linesFor = (lines: TaxLine[], { type, is_cash }: Account) =>
  lines.filter(({ key, types }) => types.includes(type) && (!is_cash || key === NOT_FOR_TAX))

/** The line an account has, or null: also when the stored one is none that the account may be given here. */
export const lineOf = (lines: TaxLine[], account: Account & { tax_line: string | null }) =>
  linesFor(lines, account).find(({ key }) => key === account.tax_line)?.key ?? null
````

File `src/modules/tax/lines.test.ts`:

````ts
import { locales } from '@/i18n/locales'
import { loadMessages } from '@/i18n/messages'
import { types } from '@/modules/books/standard-chart'
import { expect, test } from 'vitest'
import { lineOf, linesFor, linesOf } from './lines'

const lines = linesOf('ID')!
const keysFor = (type: (typeof types)[number], is_cash = false) =>
  linesFor(lines, { type, is_cash }).map(({ key }) => key)

test('each type of account has its lines, and a cash account only the one that leaves it out', () => {
  expect(Object.fromEntries(types.map((type) => [type, keysFor(type)]))).toEqual({
    asset: ['taxCredit', 'notForTax'],
    liability: ['withheld', 'notForTax'],
    equity: [],
    income: ['employment', 'turnover', 'otherIncome', 'finalIncome', 'exemptIncome', 'foreignIncome', 'notForTax'],
    expense: ['wages', 'businessCost', 'deduction', 'taxCredit', 'notForTax'],
  })
  expect(keysFor('asset', true)).toEqual(['notForTax'])
})

test('a stored line that does not fit the account counts as none', () => {
  const line = (type: (typeof types)[number], tax_line: string | null, is_cash = false) =>
    lineOf(lines, { type, tax_line, is_cash })
  expect(line('income', 'turnover')).toBe('turnover')
  expect(line('income', null)).toBeNull()
  expect(line('expense', 'turnover')).toBeNull()
  expect(line('income', 'lineOfAnotherCountry')).toBeNull()
  expect(line('asset', 'taxCredit')).toBe('taxCredit')
  expect(line('asset', 'taxCredit', true)).toBeNull()
  expect(line('asset', 'notForTax', true)).toBe('notForTax')
})

test('a country without lines has none', () => {
  expect(linesOf('AU')).toBeNull()
})

test.each(locales)('every line has its text in %s', async (locale) => {
  const { line } = (await loadMessages(locale)).tax as { line: Record<string, string> }
  expect(Object.keys(line)).toEqual(lines.map(({ key }) => key))
  expect(Object.values(line).every(Boolean)).toBe(true)
})
````

File `messages/id/tax.json`:

````json
{
  "title": "Pajak",
  "none": "Tidak ada wajib pajak yang laporannya boleh Anda lihat.",
  "personsOnly": "Laporan pajak untuk badan usaha belum tersedia.",
  "noCountry": "Laporan pajak untuk negara ini belum tersedia.",
  "year": "Tahun",
  "download": "Unduh lembar kerja",
  "failed": "Berkas tidak dapat dibuat. Coba lagi.",
  "notTax": "Angka-angka ini berasal dari pembukuan. Treasury tidak menghitung pajaknya.",
  "accounts": "Akun dan pos pajak",
  "unassigned": "{count} akun belum memiliki pos pajak.",
  "unassignedTitle": "Belum ditentukan",
  "save": "Simpan",
  "inFile": "Masuk berkas pajak",
  "leftOut": "Tidak masuk berkas pajak",
  "setBy": "Ditentukan oleh {name} pada {date}",
  "line": {
    "employment": "Penghasilan dari pekerjaan",
    "turnover": "Omzet usaha",
    "otherIncome": "Penghasilan dalam negeri lainnya",
    "finalIncome": "Penghasilan yang dikenakan pajak final",
    "exemptIncome": "Penghasilan bukan objek pajak",
    "foreignIncome": "Penghasilan luar negeri",
    "wages": "Gaji karyawan",
    "businessCost": "Biaya usaha",
    "deduction": "Pengurang penghasilan",
    "taxCredit": "Pajak yang sudah dipotong atau dibayar",
    "withheld": "Pajak karyawan yang dipotong",
    "notForTax": "Tidak untuk pajak"
  },
  "sheet": {
    "months": "Bulanan",
    "income": "Penghasilan dan biaya",
    "assets": "Harta",
    "debts": "Utang"
  },
  "column": {
    "month": "Bulan",
    "turnover": "Omzet",
    "turnoverSoFar": "Omzet sejak Januari",
    "wages": "Gaji bruto",
    "withheld": "Pajak dipotong",
    "paidOver": "Pajak disetor",
    "income": "Penghasilan",
    "expenses": "Pengeluaran",
    "result": "Selisih",
    "line": "Pos pajak",
    "form": "Bagian formulir",
    "type": "Jenis",
    "code": "Kode",
    "name": "Nama",
    "amount": "Jumlah",
    "sold": "Dijual tahun"
  },
  "total": "Jumlah",
  "madeOn": "Dibuat pada {date}"
}
````

File `messages/en/tax.json`:

````json
{
  "title": "Tax",
  "none": "There is no taxpayer whose reports you may see.",
  "personsOnly": "Tax reports for a business are not available yet.",
  "noCountry": "Tax reports for this country are not available yet.",
  "year": "Year",
  "download": "Download the spreadsheet",
  "failed": "The file could not be made. Try again.",
  "notTax": "These figures come from the books. Treasury does not work out the tax.",
  "accounts": "Accounts and tax lines",
  "unassigned": "{count, plural, one {# account has} other {# accounts have}} no tax line yet.",
  "unassignedTitle": "Not assigned",
  "save": "Save",
  "inFile": "In the tax file",
  "leftOut": "Not in the tax file",
  "setBy": "Set by {name} on {date}",
  "line": {
    "employment": "Income from employment",
    "turnover": "Business turnover",
    "otherIncome": "Other domestic income",
    "finalIncome": "Income under final tax",
    "exemptIncome": "Income that is not taxed",
    "foreignIncome": "Foreign income",
    "wages": "Wages of employees",
    "businessCost": "Business costs",
    "deduction": "Deductions from income",
    "taxCredit": "Tax already withheld or paid",
    "withheld": "Tax withheld for employees",
    "notForTax": "Not for tax"
  },
  "sheet": {
    "months": "Months",
    "income": "Income and costs",
    "assets": "Assets",
    "debts": "Debts"
  },
  "column": {
    "month": "Month",
    "turnover": "Turnover",
    "turnoverSoFar": "Turnover since January",
    "wages": "Gross wages",
    "withheld": "Tax withheld",
    "paidOver": "Tax paid over",
    "income": "Income",
    "expenses": "Expenses",
    "result": "Difference",
    "line": "Tax line",
    "form": "Part of the form",
    "type": "Type",
    "code": "Code",
    "name": "Name",
    "amount": "Amount",
    "sold": "Sold in"
  },
  "total": "Total",
  "madeOn": "Made on {date}"
}
````

File `messages/zh/tax.json`:

````json
{
  "title": "税务",
  "none": "没有您可以查看报表的纳税人。",
  "personsOnly": "企业税务报表尚未提供。",
  "noCountry": "该国家的税务报表尚未提供。",
  "year": "年度",
  "download": "下载电子表格",
  "failed": "无法生成文件，请重试。",
  "notTax": "这些数字来自账簿。Treasury 不计算税额。",
  "accounts": "科目与税务项目",
  "unassigned": "有 {count} 个科目尚未指定税务项目。",
  "unassignedTitle": "未指定",
  "save": "保存",
  "inFile": "计入税务文件",
  "leftOut": "未计入税务文件",
  "setBy": "由 {name} 于 {date} 设定",
  "line": {
    "employment": "受雇收入",
    "turnover": "营业额",
    "otherIncome": "其他国内收入",
    "finalIncome": "适用最终税的收入",
    "exemptIncome": "免税收入",
    "foreignIncome": "境外收入",
    "wages": "员工工资",
    "businessCost": "经营费用",
    "deduction": "收入扣除项",
    "taxCredit": "已扣缴或已付税款",
    "withheld": "代扣员工税款",
    "notForTax": "与税务无关"
  },
  "sheet": {
    "months": "月度",
    "income": "收入与费用",
    "assets": "资产",
    "debts": "负债"
  },
  "column": {
    "month": "月份",
    "turnover": "营业额",
    "turnoverSoFar": "自一月起营业额",
    "wages": "工资总额",
    "withheld": "已代扣税款",
    "paidOver": "已缴税款",
    "income": "收入",
    "expenses": "支出",
    "result": "差额",
    "line": "税务项目",
    "form": "表格部分",
    "type": "类型",
    "code": "代码",
    "name": "名称",
    "amount": "金额",
    "sold": "售出年份"
  },
  "total": "合计",
  "madeOn": "生成日期 {date}"
}
````

- [ ] **Step 2: Check and commit**

Run at the same time: `npm test -- src/modules/tax src/i18n`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

`git add messages src && git commit -m "feat: the tax lines of Indonesia and the words of the tax pages (#8)"`

- [ ] **Step 3: Prove the tests**

| Break | Test that must fail (`src/modules/tax/lines.test.ts`) |
|---|---|
| `linesFor` ignores `is_cash` | each type of account has its lines |
| `lineOf` returns `account.tax_line` as it is | a stored line that does not fit |
| `messages/zh/tax.json` without `line.wages` | every line has its text in zh |

### Task 3: The figures of a year

**Files:**
- Create: `src/modules/tax/figures.ts`
- Create: `src/modules/tax/test-support.ts`
- Test: `src/modules/tax/figures.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 the three columns on `Account`, `setTaxLine`, `booksOf().country` and `AssetLine.account`; from Task 2 `linesOf`, `lineOf` and `NOT_FOR_TAX`.
- Produces: `maySeeTax(taxpayer: string): Promise<boolean>`; `figures(taxpayer: string, year: string)`, null or `{ file, left, accounts }`; the types `Figures`, `Month` and `AssetRow`; for tests `choose(taxpayer, user, { code: line })`, `addAccountOf(taxpayer, code, type, name?)` and `archive(taxpayer, code)`.

- [ ] **Step 1: Take over the code**

`python3 <take.py> <brief>`.

File `src/modules/tax/figures.ts`:

````ts
import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { assetLines, standingAt, type AssetLine } from '@/modules/assets/amounts'
import { assetsOf, type NamedAsset } from '@/modules/assets/assets'
import { booksOf } from '@/modules/books/ledger'
import { sumOf } from '@/modules/books/money'
import type { AccountType } from '@/modules/books/standard-chart'
import { today } from '@/modules/books/today'
import { currentEntries, hiddenCount, isVisible, viewableAccounts, type Account } from '@/modules/books/visible'
import { sql } from 'kysely'
import 'server-only'
import { lineOf, linesOf, NOT_FOR_TAX } from './lines'

/** Whether the signed-in user may have the figures of a taxpayer: whoever sees both the reports and the assets. */
export const maySeeTax = async (taxpayer: string) =>
  (await can('books.report.view', { taxpayer })) && (await can('assets.asset.view', { taxpayer }))

type Counted = Account & { line: string | null }
type Named = Pick<Account, 'id' | 'code' | 'name' | 'type'>

export type Month = {
  /** 1 to 12, or null for the total of the year. */
  month: number | null
  turnover: string
  /** Since January; null in the total. */
  turnoverSoFar: string | null
  wages: string
  withheld: string
  paidOver: string
  income: string
  expenses: string
  result: string
}

/** A row of the assets: a cash account, an asset, or what the lines of an account give to no asset that is listed. */
export type AssetRow = { cost: string; amount: string } & (
  { of: 'cash' | 'rest'; account: Named } | ({ of: 'asset'; sold?: string } & NamedAsset)
)

const named = ({ id, code, name, type }: Account): Named => ({ id, code, name, type })

/** The visible lines that count, up to the end of the year. `month` is null for those of an earlier year. */
const linesUpTo = async (taxpayer: string, year: string) =>
  currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('v.cancelled', '=', false)
    .where(isVisible(await viewableAccounts(taxpayer)))
    .where('v.entry_date', '<=', sql<Date>`${`${year}-12-31`}::date`)
    .select(['l.account_id', 'l.asset_id', 'l.debit', 'l.credit'])
    .select(
      sql`case when v.entry_date >= ${`${year}-01-01`}::date then extract(month from v.entry_date)::int end`.as('month')
    )

type Lines = Awaited<ReturnType<typeof linesUpTo>>

/** The twelve months and, last, their total. */
async function monthsOf(lines: Lines, accounts: Counted[]) {
  const on = (which: (account: Counted) => boolean) =>
    sql`account_id = any(${accounts.filter(which).map(({ id }) => id)}::uuid[])`
  const counts = (type: AccountType) => on((account) => account.type === type && account.line !== NOT_FOR_TAX)
  const turnover = on(({ line }) => line === 'turnover')
  const wages = on(({ line }) => line === 'wages')
  const withheld = on(({ line }) => line === 'withheld')
  const exact = (sum: ReturnType<typeof sql>) => sql`coalesce(${sum}, 0)::numeric(30, 2)`
  const { rows } = await sql<Month>`
    with lines as (${lines})
    select month,
      ${exact(sql`sum(credit - debit) filter (where ${turnover})`)} as turnover,
      case when month is not null
        then ${exact(sql`sum(sum(credit - debit) filter (where ${turnover})) over (order by month)`)}
      end as "turnoverSoFar",
      ${exact(sql`sum(debit - credit) filter (where ${wages})`)} as wages,
      ${exact(sql`sum(credit) filter (where ${withheld})`)} as withheld,
      ${exact(sql`sum(debit) filter (where ${withheld})`)} as "paidOver",
      ${exact(sql`sum(credit - debit) filter (where ${counts('income')})`)} as income,
      ${exact(sql`sum(debit - credit) filter (where ${counts('expense')})`)} as expenses,
      ${exact(sql`sum(credit - debit) filter (where ${counts('income')} or ${counts('expense')})`)} as result
    from generate_series(1, 12) as month left join lines using (month)
    group by rollup (month)
    order by month nulls last`.execute(db)
  return rows
}

type Sums = {
  id: string
  /** Within the year; null without movement. */
  moved: string | null
  /** The same of every account with its line. */
  ofLine: string | null
  /** Up to the end of the year. */
  balance: string
  /** The part of the balance that no listed asset has. */
  rest: string
  /** The balances of all debts that count. */
  debts: string | null
}

/** The sums of each account that has a line, each on its own side: an income of 5 is 5 and not -5. */
async function sumsOf(lines: Lines, accounts: Counted[], listed: string[]) {
  const { rows } = await sql<Sums>`
    with lines as (${lines}),
    accounts as (
      select * from unnest(
        ${accounts.map(({ id }) => id)}::uuid[],
        ${accounts.map(({ line }) => line)}::text[],
        ${accounts.map(({ type }) => (type === 'income' || type === 'liability' ? -1 : 1))}::int[],
        ${accounts.map(({ type, line }) => type === 'liability' && line !== NOT_FOR_TAX)}::boolean[]
      ) as account (id, line, sign, is_debt)
    ),
    sums as (
      select id, line, is_debt,
        sum(sign * (debit - credit)) filter (where month is not null) as moved,
        sum(sign * (debit - credit)) as balance,
        coalesce(sum(sign * (debit - credit)) filter (
          where asset_id is null or asset_id <> all(${listed}::uuid[])
        ), 0.00) as rest
      from lines join accounts on id = account_id
      group by id, line, is_debt
    )
    select id, moved, balance, rest,
      sum(moved) over (partition by line) as "ofLine",
      sum(balance) filter (where is_debt) over () as debts
    from sums`.execute(db)
  return new Map(rows.map((row) => [row.id, row]))
}

/** Without a group last, as in the yearly list. The assets come by name already. */
const byGroup = ({ record }: NamedAsset, { record: other }: NamedAsset) =>
  Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')

/** The assets that count at the end of the year. One follows its account: a single line on one left out leaves it out. */
async function assetsAt(taxpayer: string, year: string, accounts: Counted[]) {
  const day = `${year}-12-31`
  const leftOut = new Set(accounts.filter(({ line }) => line === NOT_FOR_TAX).map(({ id }) => id))
  const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
  const isLeftOut = ({ type, date, account }: AssetLine) => type === 'asset' && date <= day && leftOut.has(account)
  const counting = (await assetsOf(taxpayer)).filter(({ id }) => !lines.get(id)?.some(isLeftOut))
  const rows = counting.sort(byGroup).flatMap((asset): AssetRow[] => {
    const standing = standingAt(lines.get(asset.id) ?? [], day)
    if (standing.is === 'owned') return [{ of: 'asset', ...asset, cost: standing.cost, amount: standing.cost }]
    if (standing.is === 'sold' && standing.year === year)
      return [{ of: 'asset', ...asset, cost: standing.cost, amount: '0.00', sold: year }]
    return []
  })
  return { counting: counting.map(({ id }) => id), rows }
}

/** The accounts left out, each with its total and with who said so and when. */
async function leftOutOf(accounts: Counted[], sums: Map<string, Sums>, zone: string) {
  const out = accounts.filter(({ line }) => line === NOT_FOR_TAX)
  const people = out.flatMap(({ tax_line_by }) => tax_line_by ?? [])
  const names = people.length
    ? await db.selectFrom('users').select(['id', 'display_name']).where('id', 'in', people).execute()
    : []
  const nameOf = new Map(names.map(({ id, display_name }) => [id, display_name]))
  return out.map((account) => {
    const sum = sums.get(account.id)
    const isOfYear = account.type === 'income' || account.type === 'expense'
    return {
      ...named(account),
      by: nameOf.get(account.tax_line_by!)!,
      on: today(zone, account.tax_line_at!),
      total: (isOfYear ? sum?.moved : sum?.balance) ?? '0.00',
    }
  })
}

/**
 * The figures of a person's tax reports for a year, from the entries the signed-in user may see: `file` for the
 * spreadsheet, `left` for the accounts that do not count, which are in no figure of the file, and `accounts` for the
 * page alone: each account with its line, its sum of the year or null without movement, and whether it still has a
 * balance. Null for a user who may not have them, and while there is nothing to make them from.
 */
export async function figures(taxpayer: string, year: string) {
  if (!(await maySeeTax(taxpayer))) return null
  const books = await booksOf(taxpayer)
  const taxLines = books && linesOf(books.country)
  if (!books?.currency || !taxLines) return null

  const accounts = (await viewableAccounts(taxpayer))
    .filter(({ type }) => type !== 'equity')
    .map((account): Counted => ({ ...account, line: lineOf(taxLines, account) }))
  const lines = await linesUpTo(taxpayer, year)
  const assets = await assetsAt(taxpayer, year, accounts)
  const sums = await sumsOf(lines, accounts, assets.counting)

  const movedOf = ({ id }: Counted) => sums.get(id)?.moved ?? null
  const inYear = (some: Counted[]) =>
    some.flatMap((account) => {
      const amount = movedOf(account)
      return amount === null ? [] : [{ ...named(account), amount }]
    })
  const costs = taxLines
    .filter(({ key }) => key !== 'withheld' && key !== NOT_FOR_TAX)
    .flatMap(({ key, form }) => {
      const rows = inYear(accounts.filter(({ line }) => line === key))
      return rows.length ? [{ line: key, form, rows, total: sums.get(rows[0].id)!.ofLine! }] : []
    })
  const isUnassigned = ({ type, line }: Counted) => line === null && (type === 'income' || type === 'expense')
  const unassigned = accounts.filter(isUnassigned)
  /** Whether an account of assets or debts still has a balance at the end of the year, so that it is in the file. */
  const stands = ({ id, type }: Counted) =>
    (type === 'asset' || type === 'liability') && (sums.get(id)?.balance ?? '0.00') !== '0.00'

  const counting = accounts.filter(({ line }) => line !== NOT_FOR_TAX)
  const standing = (some: Counted[], which: 'balance' | 'rest') =>
    some.flatMap((account) => {
      const amount = sums.get(account.id)?.[which] ?? '0.00'
      return amount === '0.00' ? [] : [{ account: named(account), amount }]
    })
  const asRows = (of: 'cash' | 'rest', some: ReturnType<typeof standing>): AssetRow[] =>
    some.map(({ account, amount }) => ({ of, account, cost: amount, amount }))
  const onAssets = counting.filter(({ type }) => type === 'asset')
  const rows = [
    ...asRows(
      'cash',
      standing(
        onAssets.filter(({ is_cash }) => is_cash),
        'balance'
      )
    ),
    ...assets.rows,
    ...asRows(
      'rest',
      standing(
        onAssets.filter(({ is_cash }) => !is_cash),
        'rest'
      )
    ),
  ]
  const debts = standing(
    counting.filter(({ type }) => type === 'liability'),
    'balance'
  )

  return {
    file: {
      months: await monthsOf(lines, accounts),
      costs,
      unassigned: {
        /** An archived account without movement is not waited for. */
        count: unassigned.filter((account) => !account.archived_at || movedOf(account) !== null).length,
        rows: inYear(unassigned),
      },
      assets: { rows, total: sumOf(rows.map(({ amount }) => amount)) },
      debts: { rows: debts, total: debts.length ? sums.get(debts[0].account.id)!.debts! : '0.00' },
      hidden: await hiddenCount({ taxpayer, to: `${year}-12-31` }),
    },
    left: await leftOutOf(accounts, sums, books.zone),
    accounts: accounts.map((account) => ({
      account,
      line: account.line,
      isUnassigned: isUnassigned(account),
      moved: movedOf(account),
      stands: stands(account),
    })),
  }
}

export type Figures = NonNullable<Awaited<ReturnType<typeof figures>>>
````

File `src/modules/tax/test-support.ts`:

````ts
// Only for tests, beside the ones of `access`, `books` and `assets`.
import { db } from '@/db/client'
import { setTaxLine } from '@/modules/books/accounts'
import { accountId } from '@/modules/books/test-support'

/** Stores the tax line of accounts by their code, without asking. */
export const choose = (taxpayer: string, user: string, lines: Record<string, string | null>) =>
  db.transaction().execute(async (trx) => {
    for (const [code, line] of Object.entries(lines)) await setTaxLine(await accountId(taxpayer, code), line, user, trx)
  })

/** Stores an account that is not cash, without asking. */
export const addAccountOf = (taxpayer_id: string, code: string, type: string, name = `Akun ${code}`) =>
  db.insertInto('books_accounts').values({ taxpayer_id, code, name, type, flow: 'operating' }).execute()

/** Archives an account by its code, without asking. */
export const archive = async (taxpayer: string, code: string) =>
  db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('id', '=', await accountId(taxpayer, code))
    .execute()
````

File `src/modules/tax/figures.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { makeAsset, tamper } from '@/modules/assets/test-support'
import { cancelEntry } from '@/modules/books/entries'
import { balanceSheet } from '@/modules/books/reports'
import { addPrivateCash, enter, enterWith, openBooksOfKeeper, type Lines } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { figures, type AssetRow, type Figures, type Month } from './figures'
import { addAccountOf, archive, choose } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const of = async (year: string) => (await figures(taxpayer, year))!
const byCode = (rows: { code: string; amount: string }[]) => rows.map(({ code, amount }) => [code, amount])
const costsOf = ({ file }: Figures) => file.costs.map(({ line, rows, total }) => [line, byCode(rows), total])
/** Each row as its name, its cost and its amount; the name of an account is its code. */
const assetsOf = ({ file }: Figures) =>
  file.assets.rows.map((row: AssetRow) => [
    row.of === 'asset' ? (row.record?.name ?? 'unreadable') : `${row.of} ${row.account.code}`,
    row.cost,
    row.amount,
  ])
const month = (month: number | null, more: Partial<Month> = {}): Month => ({
  month,
  turnover: '0.00',
  turnoverSoFar: month === null ? null : '0.00',
  wages: '0.00',
  withheld: '0.00',
  paidOver: '0.00',
  income: '0.00',
  expenses: '0.00',
  result: '0.00',
  ...more,
})

test('the months, and the income and costs of the year', async () => {
  await addAccountOf(taxpayer, '1210', 'asset')
  await addAccountOf(taxpayer, '2100', 'liability')
  await addAccountOf(taxpayer, '4200', 'income')
  await addAccountOf(taxpayer, '4300', 'income')
  await addAccountOf(taxpayer, '4400', 'income')
  await addAccountOf(taxpayer, '5200', 'expense')
  await choose(taxpayer, keeper, {
    '1210': 'taxCredit',
    '2100': 'withheld',
    '4000': 'turnover',
    '5100': 'taxCredit',
    '5200': 'wages',
  })
  // Before and after the year.
  await enter(taxpayer, '2025-12-31', [['1000', 390], ['3000', -300], ['4000', -90]]) // prettier-ignore
  await enter(taxpayer, '2027-01-01', [['1000', 9], ['4000', -9]]) // prettier-ignore
  await enter(taxpayer, '2026-01-31', [['1000', 1000], ['4000', -1000]]) // prettier-ignore
  // A credit note, in a month without other turnover.
  await enter(taxpayer, '2026-02-01', [['4000', 150], ['1000', -150]]) // prettier-ignore
  // Withheld in March, paid over in April.
  await enter(taxpayer, '2026-03-25', [['5200', 400], ['2100', -40], ['1000', -360]]) // prettier-ignore
  await enter(taxpayer, '2026-04-10', [['2100', 40], ['1000', -40]]) // prettier-ignore
  await enter(taxpayer, '2026-04-30', [['1000', 500.25], ['4000', -500.25]]) // prettier-ignore
  const cancelled = await enter(taxpayer, '2026-05-01', [['1000', 999], ['4000', -999]]) // prettier-ignore
  await cancelEntry(taxpayer, cancelled, 1)
  await enter(taxpayer, '2026-06-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
  await enter(taxpayer, '2026-06-02', [['1210', 12], ['5100', 8], ['1000', -20]]) // prettier-ignore
  await enter(taxpayer, '2026-07-01', [['1000', 5], ['4300', -5]]) // prettier-ignore
  await archive(taxpayer, '4300')
  await archive(taxpayer, '4400')

  const seen = await of('2026')
  expect(seen.file.months).toEqual([
    month(1, { turnover: '1000.00', turnoverSoFar: '1000.00', income: '1000.00', result: '1000.00' }),
    // 1000 - 150
    month(2, { turnover: '-150.00', turnoverSoFar: '850.00', income: '-150.00', result: '-150.00' }),
    month(3, { turnoverSoFar: '850.00', wages: '400.00', withheld: '40.00', expenses: '400.00', result: '-400.00' }),
    // 850 + 500.25
    month(4, { turnover: '500.25', turnoverSoFar: '1350.25', paidOver: '40.00', income: '500.25', result: '500.25' }),
    month(5, { turnoverSoFar: '1350.25' }),
    // 70 without a tax line, less the 8 on an expense; the 12 on an asset account are no expense
    month(6, { turnoverSoFar: '1350.25', income: '70.00', expenses: '8.00', result: '62.00' }),
    month(7, { turnoverSoFar: '1350.25', income: '5.00', result: '5.00' }),
    ...[8, 9, 10, 11, 12].map((one) => month(one, { turnoverSoFar: '1350.25' })),
    // Income: 1000 - 150 + 500.25 + 70 + 5. Expenses: 400 + 8.
    month(null, {
      turnover: '1350.25',
      wages: '400.00',
      withheld: '40.00',
      paidOver: '40.00',
      income: '1425.25',
      expenses: '408.00',
      result: '1017.25',
    }),
  ])
  expect(costsOf(seen)).toEqual([
    ['turnover', [['4000', '1350.25']], '1350.25'],
    ['wages', [['5200', '400.00']], '400.00'],
    ['taxCredit', [['1210', '12.00'], ['5100', '8.00']], '20.00'], // prettier-ignore
  ])
  // The archived one with movement is listed; the one without is not counted. 4100, 4200, 4300 and 5000.
  expect(byCode(seen.file.unassigned.rows)).toEqual([['4200', '70.00'], ['4300', '5.00']]) // prettier-ignore
  expect(seen.file.unassigned.count).toBe(4)
  const about = (code: string) => {
    const found = seen.accounts.find(({ account }) => account.code === code)
    return found && [found.moved, found.stands, found.isUnassigned]
  }
  expect(about('4300')).toEqual(['5.00', false, true])
  expect(about('4400')).toEqual([null, false, true])
  expect(about('1210')).toEqual(['12.00', true, false])
  // Withheld and paid over: it moved, and nothing is left.
  expect(about('2100')).toEqual(['0.00', false, false])
  expect(about('3000')).toBeUndefined()

  // 390 + 1000 - 150 - 360 - 40 + 500.25 + 70 - 20 + 5
  expect(assetsOf(seen)).toEqual([['cash 1000', '1395.25', '1395.25'], ['rest 1210', '12.00', '12.00']]) // prettier-ignore
  expect(seen.file.assets.total).toBe('1407.25')
  // What was withheld is paid over.
  expect(seen.file.debts).toEqual({ rows: [], total: '0.00' })
})

test('a year without entries has zeros and no costs, and the assets and debts of before', async () => {
  await enter(taxpayer, '2024-03-01', [['1000', 100], ['2500', -60], ['2000', -40]]) // prettier-ignore
  const seen = await of('2026')
  expect(seen.file.months).toEqual([...Array(12).keys()].map((index) => month(index + 1)).concat(month(null)))
  expect([seen.file.costs, seen.file.unassigned.rows, seen.left]).toEqual([[], [], []])
  expect(seen.file.assets.total).toBe('100.00')
  expect(seen.file.debts.rows.map(({ account, amount }) => [account.code, amount])).toEqual([['2000', '40.00'], ['2500', '60.00']]) // prettier-ignore
  expect(seen.file.debts.total).toBe('100.00')
})

test('an account whose lines add up to zero has movement, and a line that does not fit counts as none', async () => {
  await choose(taxpayer, keeper, { '4000': 'turnover', '5000': 'lineOfAnotherCountry', '1200': 'withheld' })
  await enter(taxpayer, '2026-01-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await enter(taxpayer, '2026-01-02', [['1000', -5], ['4000', 5]]) // prettier-ignore
  await enter(taxpayer, '2026-01-03', [['5000', 3], ['1200', -3]]) // prettier-ignore
  const seen = await of('2026')
  expect(costsOf(seen)).toEqual([['turnover', [['4000', '0.00']], '0.00']])
  expect(byCode(seen.file.unassigned.rows)).toEqual([['5000', '3.00']])
  expect(assetsOf(seen)).toEqual([['rest 1200', '-3.00', '-3.00']])
})

test('accounts that do not count are in no figure, and are named with their totals, by whom and when', async () => {
  await choose(taxpayer, owner, { '1100': 'notForTax' })
  await choose(taxpayer, keeper, {
    '1600': 'notForTax',
    '2500': 'notForTax',
    '4000': 'notForTax',
    '5000': 'notForTax',
  })
  // The next day in Jakarta.
  await db.updateTable('books_accounts').set({ tax_line_at: new Date('2026-03-01T18:00:00Z') }).where('tax_line', '=', 'notForTax').execute() // prettier-ignore
  await enter(taxpayer, '2025-05-05', [['1600', 7], ['5000', 3], ['1100', -10]]) // prettier-ignore
  await enter(taxpayer, '2026-02-01', [['1100', 200], ['4000', -200]]) // prettier-ignore
  await enter(taxpayer, '2026-02-02', [['5000', 30], ['1100', -30]]) // prettier-ignore
  await enter(taxpayer, '2026-02-03', [['1600', 50], ['1100', -50]]) // prettier-ignore
  await enter(taxpayer, '2026-02-04', [['1100', 80], ['2500', -80]]) // prettier-ignore
  await enter(taxpayer, '2026-03-01', [['1000', 11], ['4100', -11]]) // prettier-ignore

  const { file, left } = await of('2026')
  const [siti, budi] = ['Siti Contoh', 'Budi Contoh'].map((by) => ({ by, on: '2026-03-02' }))
  expect(left.map(({ code, type, by, on, total }) => ({ code, type, by, on, total }))).toEqual([
    // -10 + 200 - 30 - 50 + 80, up to the end of the year
    { code: '1100', type: 'asset', ...siti, total: '190.00' },
    // 7 + 50
    { code: '1600', type: 'asset', ...budi, total: '57.00' },
    { code: '2500', type: 'liability', ...budi, total: '80.00' },
    { code: '4000', type: 'income', ...budi, total: '200.00' },
    // Within the year alone, so without the 3.
    { code: '5000', type: 'expense', ...budi, total: '30.00' },
  ])
  const only = { income: '11.00', result: '11.00' }
  expect(file.months).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, null].map((one) => month(one, one === 3 || !one ? only : {}))) // prettier-ignore
  expect(file.costs).toEqual([])
  expect(byCode(file.unassigned.rows)).toEqual([['4100', '11.00']])
  // 4100 and 5100
  expect(file.unassigned.count).toBe(2)
  expect(file.assets.rows).toMatchObject([{ of: 'cash', account: { code: '1000' }, amount: '11.00' }])
  expect(file.assets.total).toBe('11.00')
  expect(file.debts).toEqual({ rows: [], total: '0.00' })
  for (const code of ['1100', '1600', '2500', '4000', '5000']) expect(JSON.stringify(file)).not.toContain(`"${code}"`)

  // Without an entry the total is zero, and the account is named all the same.
  expect((await of('2024')).left.map(({ total }) => total)).toEqual(['0.00', '0.00', '0.00', '0.00', '0.00'])
})

test('an asset follows its account, and the assets add up to the balance sheet without what is left out', async () => {
  const names = ['Rumah', 'Kebun', 'Mobil', 'Kapal', 'Motor', 'Perahu', 'Sawah']
  const [house, garden, car, ship, bike, boat, field] = await Promise.all(
    names.map((name) => makeAsset(taxpayer, keeper, { name }))
  )
  const post = (date: string, ...lines: Lines) => enterWith(taxpayer, date, lines)
  await choose(taxpayer, keeper, { '1600': 'notForTax' })
  await post('2024-01-01', ['1000', 1000], ['3000', -1000])
  await post('2024-02-01', ['1500', 100, house], ['1000', -100])
  // Bought on the account left out.
  await post('2024-02-02', ['1600', 20, garden], ['1000', -20])
  // Moved there in 2026.
  await post('2024-02-03', ['1500', 30, car], ['1000', -30])
  await post('2026-03-01', ['1600', 30, car], ['1500', -30, car])
  // Partly on each.
  await post('2024-02-04', ['1500', 40, ship], ['1600', 5, ship], ['1000', -45])
  // Moved there and sold in the same year.
  await post('2024-02-05', ['1500', 60, bike], ['1000', -60])
  await post('2026-04-01', ['1600', 60, bike], ['1500', -60, bike])
  await post('2026-05-01', ['1000', 60], ['1600', -60, bike])
  // Sold in 2026, and never there.
  await post('2024-02-06', ['1500', 25, boat], ['1000', -25])
  await post('2026-06-01', ['1000', 25], ['1500', -25, boat])
  // Moved there after the year.
  await post('2024-02-07', ['1500', 9, field], ['1000', -9])
  await post('2027-01-01', ['1600', 9, field], ['1500', -9, field])
  // Without an asset: on an account that is there for assets, and a receivable.
  await post('2024-03-01', ['1500', 3], ['1200', 14], ['1000', -17])
  // A payment on an account left out does not leave the asset out.
  await choose(taxpayer, keeper, { '5000': 'notForTax' })
  await post('2024-03-02', ['5000', 1, house], ['2000', -1])

  const of2025 = await of('2025')
  // 1000 - 100 - 20 - 30 - 45 - 60 - 25 - 9 - 17
  expect(assetsOf(of2025)).toEqual([
    ['cash 1000', '694.00', '694.00'],
    ['Mobil', '30.00', '30.00'],
    ['Motor', '60.00', '60.00'],
    ['Perahu', '25.00', '25.00'],
    ['Rumah', '100.00', '100.00'],
    ['Sawah', '9.00', '9.00'],
    ['rest 1200', '14.00', '14.00'],
    // 3 without an asset, and the 40 of the ship, which does not count
    ['rest 1500', '43.00', '43.00'],
  ])
  const of2026 = await of('2026')
  expect(assetsOf(of2026)).toEqual([
    // 694 + 60 + 25
    ['cash 1000', '779.00', '779.00'],
    ['Perahu', '25.00', '0.00'],
    ['Rumah', '100.00', '100.00'],
    ['Sawah', '9.00', '9.00'],
    ['rest 1200', '14.00', '14.00'],
    ['rest 1500', '43.00', '43.00'],
  ])
  expect(of2026.file.assets.rows[1]).toMatchObject({ sold: '2026' })
  const of2027 = await of('2027')
  expect(assetsOf(of2027)).toEqual([
    ['cash 1000', '779.00', '779.00'],
    ['Rumah', '100.00', '100.00'],
    ['rest 1200', '14.00', '14.00'],
    ['rest 1500', '43.00', '43.00'],
  ])

  // All assets are 1000 in each year; left out are 20 + 5, then 30 more, then 9 more.
  for (const [year, seen, total, out] of [
    ['2025', of2025, '975.00', '25.00'],
    ['2026', of2026, '945.00', '55.00'],
    ['2027', of2027, '936.00', '64.00'],
  ] as const) {
    expect(seen.file.assets.total).toBe(total)
    expect(seen.left.find(({ code }) => code === '1600')!.total).toBe(out)
    expect((await balanceSheet(taxpayer, `${year}-12-31`))!.asset.total).toBe('1000.00')
  }
})

test('the assets come by group, those without one later, and what cannot be read last', async () => {
  const names = ['Zebra', 'Mobil', 'Tanah', 'Rusak']
  const groups = ['B', undefined, 'A', 'A']
  const ids: string[] = []
  for (const [index, name] of names.entries()) {
    const id = await makeAsset(taxpayer, keeper, { name, group: groups[index] })
    ids.push(id)
    await enterWith(taxpayer, '2026-05-01', [['1500', 10, id], ['2000', -10]]) // prettier-ignore
  }
  await tamper(sql`update asset_versions set data = 'x' where asset_id = ${ids[3]}`)
  expect(assetsOf(await of('2026')).map(([name]) => name)).toEqual(['Tanah', 'Zebra', 'Mobil', 'unreadable'])
})

test('what rests on an account the user may not see is left out and counted', async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  await choose(taxpayer, keeper, { '1600': 'notForTax' })
  const asset = await makeAsset(taxpayer, keeper)
  await enterWith(taxpayer, '2026-02-01', [['1500', 50, asset], ['1000', -50]]) // prettier-ignore
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'assets.asset.view',
    'books.account.post',
    'books.account.view',
    'books.entry.create',
    'books.report.view',
  ])
  await signInAs(owner)
  await enterWith(taxpayer, '2026-03-01', [['1600', 10, asset], ['1900', -10]]) // prettier-ignore
  await enter(taxpayer, '2027-03-01', [['1900', 4], ['4000', -4]]) // prettier-ignore

  // The owner sees that a line of the asset is on the account left out.
  const own = await of('2026')
  expect(own.file.hidden).toBe(0)
  expect(assetsOf(own)).toEqual([
    ['cash 1000', '-50.00', '-50.00'],
    ['cash 1900', '-10.00', '-10.00'],
    ['rest 1500', '50.00', '50.00'],
  ])
  expect(own.left[0].total).toBe('10.00')

  await signInAs(keeper)
  const seen = await of('2026')
  // The entry of 2027 is not among those up to the end of the year.
  expect(seen.file.hidden).toBe(1)
  expect(assetsOf(seen)).toEqual([['cash 1000', '-50.00', '-50.00'], ['Tanah Contoh', '50.00', '50.00']]) // prettier-ignore
  expect(seen.left[0].total).toBe('0.00')
  for (const secret of ['Kas Siti', '"1900"', cash, '"10.00"']) expect(JSON.stringify(seen)).not.toContain(secret)
  expect((await of('2027')).file.hidden).toBe(2)

  // Left out, a private account is named to its owner alone.
  await choose(taxpayer, owner, { '1900': 'notForTax' })
  expect((await of('2026')).left.map(({ code }) => code)).toEqual(['1600'])
  await signInAs(owner)
  expect((await of('2026')).left.map(({ code }) => code)).toEqual(['1600', '1900'])
})

test('nobody gets figures without both rights, without open books, or in a country without lines', async () => {
  const closed = await addTaxpayerOf(keeper, household)
  expect(await figures(closed, '2026')).toBeNull()
  expect(await figures('x', '2026')).toBeNull()

  await signInAs(other)
  expect(await figures(taxpayer, '2026')).toBeNull()
  const give = (action: string) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [action])
  await give('books.report.view')
  expect(await figures(taxpayer, '2026')).toBeNull()
  await db.deleteFrom('access_grant_actions').execute()
  await give('assets.asset.view')
  expect(await figures(taxpayer, '2026')).toBeNull()
  await give('books.report.view')
  // No account is given, so none is named.
  expect(await figures(taxpayer, '2026')).toMatchObject({ accounts: [], left: [] })

  await signInAs(keeper)
  await db.updateTable('households').set({ country: 'AU' }).execute()
  expect(await figures(taxpayer, '2026')).toBeNull()
})
````

- [ ] **Step 2: Work the numbers out by hand**

Before running anything, take each entry of `figures.test.ts` and work out from the rules in the Global Constraints and the spec's §4 what every expected number must be. Write the sums into the report: the turnover since January, the totals of income and expenses, and for the test of the assets the cash, each row, and the balance sheet less what is left out, for 2025, 2026 and 2027. A number that you cannot reach is a finding.

- [ ] **Step 3: Check and commit**

Run at the same time: `npm test -- src/modules/tax`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

`git add src && git commit -m "feat: the figures of a year for the tax reports (#8)"`

- [ ] **Step 4: Prove the tests**

| Break in `figures.ts` | Test that must fail (`src/modules/tax/figures.test.ts`) |
|---|---|
| `monthsOf`: `counts` without the condition on `NOT_FOR_TAX` | accounts that do not count are in no figure |
| `monthsOf`: `turnoverSoFar` without its `case`, so that the total has one | the months, and the income and costs |
| `monthsOf`: `turnoverSoFar` as the plain sum of the month | the months, and the income and costs |
| `monthsOf`: `wages` and `withheld` swapped | the months, and the income and costs |
| `linesUpTo`: without `v.cancelled` | the months, and the income and costs |
| `linesUpTo`: without `isVisible` | what rests on an account the user may not see |
| `sumsOf`: `rest` without its filter | an asset follows its account |
| `assetsAt`: `isLeftOut` without `date <= day` | an asset follows its account |
| `assetsAt`: `isLeftOut` without `type === 'asset'` | an asset follows its account |
| `leftOutOf`: the balance for every type | accounts that do not count are in no figure |
| `figures`: the count without the condition on `archived_at` | the months, and the income and costs |
| `maySeeTax`: one of the two rights is enough | nobody gets figures without both rights |

### Task 4: Choosing the lines

**Files:**
- Create: `src/modules/tax/actions.ts`
- Test: `src/modules/tax/actions.test.ts`
- Create: `src/modules/tax/components/lines-form.tsx`

**Interfaces:**
- Depends: 1, 2, 3
- Model: standard
- Consumes: from Task 1 `setTaxLine`, `booksOf().kind` and `booksOf().country`; from Task 2 `linesOf` and `linesFor`; from Task 3 `maySeeTax`.
- Produces: `setTaxLines(_: Answer | null, form: FormData): Promise<Answer>`, which reads `taxpayer` and, side by side, `account` and `line`; `LinesForm({ action, taxpayer, unassigned, others })` and its `LineRow = { id, account, type, amount?, line, choices: { value, text }[], mayEdit }`.

- [ ] **Step 1: Take over the code**

`python3 <take.py> <brief>`.

File `src/modules/tax/actions.ts`:

````ts
'use server'

import { db } from '@/db/client'
import { can, requireUser } from '@/modules/access/check'
import { guarded } from '@/modules/access/guard'
import { setTaxLine } from '@/modules/books/accounts'
import { booksOf, lockBooks, refused, type Answer } from '@/modules/books/ledger'
import { resourceOf, viewableAccounts } from '@/modules/books/visible'
import { refresh } from 'next/cache'
import { maySeeTax } from './figures'
import { linesFor, linesOf } from './lines'

/** Stores the lines chosen for some accounts of one taxpayer, all of them or none. An empty line is none. */
export async function setTaxLines(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await requireUser()
    const taxpayer = String(form.get('taxpayer') ?? '')
    if (!(await maySeeTax(taxpayer))) return refused('denied')
    const books = await booksOf(taxpayer)
    const lines = books && linesOf(books.country)
    if (!lines || books.kind !== 'person') return refused('denied')
    if (!books.currency) return refused('notOpened')

    const accounts = new Map((await viewableAccounts(taxpayer)).map((account) => [account.id, account]))
    const ids = form.getAll('account').map(String)
    // They stand in the same order as their accounts.
    const typed = form.getAll('line').map(String)
    if (typed.length !== ids.length) return refused('denied')
    for (const [index, id] of ids.entries()) {
      const account = accounts.get(id)
      const choices = account ? linesFor(lines, account) : []
      // Only an account of the equity has no choice at all.
      if (!account || choices.length === 0) return refused('denied')
      if (typed[index] && !choices.some(({ key }) => key === typed[index])) return refused('denied')
      if (!(await can('books.account.edit', resourceOf(account)))) return refused('denied')
    }

    await db.transaction().execute(async (trx) => {
      await lockBooks(trx, taxpayer)
      for (const [index, id] of ids.entries()) await setTaxLine(id, typed[index] || null, user.id, trx)
    })
    refresh()
    return { ok: true }
  })
}
````

File `src/modules/tax/actions.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, connectionsWait, signInAs } from '@/modules/access/test-support'
import { accountId, addPrivateCash, openBooksOfKeeper } from '@/modules/books/test-support'
import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { setTaxLines } from './actions'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  vi.mocked(refresh).mockClear()
})

const denied = { ok: false, error: 'denied' }
const send = (choices: [account: string, line: string][], of = taxpayer) => {
  const form = new FormData()
  form.set('taxpayer', of)
  for (const [account, line] of choices) {
    form.append('account', account)
    form.append('line', line)
  }
  return setTaxLines(null, form)
}
const id = (code: string) => accountId(taxpayer, code)
const stored = async () => {
  const rows = await db
    .selectFrom('books_accounts')
    .select(['code', 'tax_line', 'tax_line_by', 'tax_line_at'])
    .where((where) =>
      where.or([
        where('tax_line', 'is not', null),
        where('tax_line_by', 'is not', null),
        where('tax_line_at', 'is not', null),
      ])
    ) // prettier-ignore
    .orderBy('code')
    .execute()
  return rows.map(({ code, tax_line, tax_line_by, tax_line_at }) => [code, tax_line, tax_line_by, tax_line_at !== null])
}

test('lines are given, changed and taken away again, and only a line that leaves out says who and when', async () => {
  const [cash, turnover, costs] = [await id('1000'), await id('4000'), await id('5000')]
  expect(await send([[cash, 'notForTax'], [turnover, 'turnover'], [costs, 'notForTax']])).toEqual({ ok: true }) // prettier-ignore
  expect(await stored()).toEqual([
    ['1000', 'notForTax', keeper, true],
    ['4000', 'turnover', null, false],
    ['5000', 'notForTax', keeper, true],
  ])
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(await send([[cash, ''], [costs, 'wages']])).toEqual({ ok: true }) // prettier-ignore
  expect(await stored()).toEqual([
    ['4000', 'turnover', null, false],
    ['5000', 'wages', null, false],
  ])
  expect(await send([])).toEqual({ ok: true })
})

test('a choice that is not allowed stores nothing, not even the ones beside it', async () => {
  const good: [string, string] = [await id('4000'), 'turnover']
  const theirs = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const foreign = (
    await db
      .insertInto('books_accounts')
      .values({ taxpayer_id: theirs, code: '4000', name: 'Lain', type: 'income', flow: 'operating' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
  for (const bad of [
    [await id('4000'), 'wages'],
    [await id('4000'), 'nonsense'],
    [await id('1000'), 'taxCredit'],
    [await id('3000'), 'notForTax'],
    [await id('3000'), ''],
    [foreign, 'turnover'],
    [randomUUID(), 'turnover'],
    ['x', 'turnover'],
  ] as [string, string][])
    expect([bad, await send([good, bad])]).toEqual([bad, denied])

  // A line without its account, or the other way round.
  const form = new FormData()
  form.set('taxpayer', taxpayer)
  form.append('account', good[0])
  expect(await setTaxLines(null, form)).toEqual(denied)
  expect(await stored()).toEqual([])
  expect(refresh).not.toHaveBeenCalled()
})

test('an account that is removed meanwhile takes the choices beside it with it', async () => {
  const [turnover, gone] = [await id('4000'), await id('4100')]
  // The books are locked by another change until the account is gone.
  let done!: () => void
  const until = new Promise<void>((resolve) => (done = resolve))
  const lock = db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', '=', taxpayer).forUpdate().execute()
    await until
    await trx.deleteFrom('books_accounts').where('id', '=', gone).execute()
  })
  const answer = send([[turnover, 'turnover'], [gone, 'employment']]) // prettier-ignore
  await connectionsWait(1)
  done()
  await lock
  expect(await answer).toEqual(denied)
  expect(await stored()).toEqual([])
})

test('books that are not open, a business, and a country without lines', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await send([], closed)).toEqual({ ok: false, error: 'notOpened' })
  const choice: [string, string][] = [[await id('4000'), 'turnover']]
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', taxpayer).execute()
  expect(await send(choice)).toEqual(denied)
  await db.updateTable('taxpayers').set({ kind: 'person' }).where('id', '=', taxpayer).execute()
  await db.updateTable('households').set({ country: 'AU' }).execute()
  expect(await send(choice)).toEqual(denied)
  expect(await stored()).toEqual([])
  for (const of of ['x', randomUUID(), '']) expect(await send([], of)).toEqual(denied)
})

test('only whoever may see the page and change the account chooses its line', async () => {
  const [income, costs] = [await id('4000'), await id('5000')]
  const choice: [string, string][] = [[income, 'turnover']]
  const give = (actions: string[], record_id?: string) =>
    addGrant(
      { to_user_id: other, given_by: keeper, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) }, // prettier-ignore
      actions
    )
  await signInAs(other)
  expect(await send(choice)).toEqual(denied)
  await give(['books.account.edit', 'books.account.view'], income)
  await give(['books.report.view'])
  expect(await send(choice)).toEqual(denied)
  await give(['assets.asset.view', 'books.account.view'])
  expect(await send(choice)).toEqual({ ok: true })
  expect(await send([[income, ''], [costs, 'wages']])).toEqual(denied) // prettier-ignore
  expect(await stored()).toEqual([['4000', 'turnover', null, false]])
})

test("nobody but its owner chooses for somebody's private account", async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  expect(await send([[cash, 'notForTax']])).toEqual(denied)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'assets.asset.view',
    'books.report.view',
  ])
  await signInAs(owner)
  expect(await send([[cash, 'notForTax']])).toEqual({ ok: true })
  expect(await stored()).toEqual([['1900', 'notForTax', owner, true]])
})
````

File `src/modules/tax/components/lines-form.tsx`:

````tsx
'use client'

import { Select } from '@/components/catalyst/select'
import { Strong, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import type { Answer } from '@/modules/books/ledger'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

type Choice = { value: string; text: string }
/** An account with its line, which is empty for none. `amount` is what an unassigned one moved in the year. */
export type LineRow = {
  id: string
  account: string
  type: string
  amount?: string
  line: string
  choices: Choice[]
  mayEdit: boolean
}

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  taxpayer: string
  unassigned: LineRow[]
  others: LineRow[]
}

/** Chooses the tax line of each account. Only the accounts whose choice was changed here are sent. */
export function LinesForm({ action, taxpayer, unassigned, others }: Props) {
  const t = useTranslations('tax')
  const tBooks = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => tBooks(error))
  const rows = [...unassigned, ...others]
  const [changed, setChanged] = useState<Record<string, string>>({})
  const [stored, setStored] = useState(rows)
  // A choice is over once another line is stored for its account, by this form or by somebody else.
  if (stored.some(({ id, line }) => rows.find((row) => row.id === id)?.line !== line)) {
    const before = new Map(stored.map(({ id, line }) => [id, line]))
    const still = rows.filter(({ id, line }) => id in changed && before.get(id) === line)
    setChanged(Object.fromEntries(still.map(({ id }) => [id, changed[id]])))
    setStored(rows)
  }

  const listOf = (rows: LineRow[]) => (
    <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
      {rows.map(({ id, account, type, amount, line, choices, mayEdit }) => {
        const chosen = changed[id] ?? line
        const isChanged = chosen !== line
        return (
          <li key={id} className="grid items-center gap-2 py-3 sm:grid-cols-[1fr_20rem]">
            <Text>
              <Strong>{account}</Strong> · {type}
              {amount && <span className="tabular-nums"> · {amount}</span>}
            </Text>
            {mayEdit ? (
              <>
                {isChanged && <input type="hidden" name="account" value={id} />}
                <Select
                  name={isChanged ? 'line' : undefined}
                  aria-label={account}
                  value={chosen}
                  onChange={(event) => setChanged({ ...changed, [id]: event.target.value })}
                >
                  {choices.map(({ value, text }) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              <Text>{choices.find(({ value }) => value === line)?.text}</Text>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <form {...form} aria-label={t('accounts')} className="max-w-4xl space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      {unassigned.length > 0 && (
        <div className="space-y-2">
          <Text>{t('unassigned', { count: unassigned.length })}</Text>
          {listOf(unassigned)}
        </div>
      )}
      {others.length > 0 && listOf(others)}
      <FormError text={refusal} />
      {rows.some(({ mayEdit }) => mayEdit) && <PendingButton pending={pending}>{t('save')}</PendingButton>}
    </form>
  )
}
````

- [ ] **Step 2: Check and commit**

Run at the same time: `npm test -- src/modules/tax/actions.test.ts`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass. The form itself is tested in a browser, in Task 6.

`git add src && git commit -m "feat: the tax line of each account is chosen once (#8)"`

- [ ] **Step 3: Prove the tests**

| Break in `actions.ts` | Test that must fail (`src/modules/tax/actions.test.ts`) |
|---|---|
| each account is stored in the loop that checks it | a choice that is not allowed stores nothing |
| without `can('books.account.edit', …)` | only whoever may see the page and change the account |
| without `maySeeTax` | only whoever may see the page and change the account |
| without the check of `kind` | books that are not open, a business |
| without the check that both lists are as long | a choice that is not allowed stores nothing |

### Task 5: The spreadsheet

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/modules/tax/workbook.ts`
- Test: `src/modules/tax/workbook.test.ts`

**Interfaces:**
- Depends: 2, 3
- Model: standard
- Consumes: from Task 2 `linesOf`; from Task 3 the types `Figures`, `Month` and `AssetRow`.
- Produces: `workbook(file: Figures['file'], books: { name, country, currency, zone }, year: string): Promise<{ name: string; bytes: Buffer }>`.

- [ ] **Step 1: The two libraries**

`npm install --save-exact write-excel-file@4.1.24 && npm install --save-exact --save-dev read-excel-file@9.3.33`. Expected in `package.json`: the first under `dependencies`, the second under `devDependencies`, both without `^`, and no other line changed. `npm audit --omit=dev` finds nothing.

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief>`.

File `src/modules/tax/workbook.ts`:

````ts
import { numberFormat } from '@/modules/assets/assets'
import { today } from '@/modules/books/today'
import { getLocale, getTranslations } from 'next-intl/server'
import 'server-only'
import writeExcelFile, { type CellObject } from 'write-excel-file/node'
import type { AssetRow, Figures, Month } from './figures'
import { linesOf } from './lines'

type Cell = CellObject | null
type Books = { name: string; country: string; currency: string; zone: string }

/** Always a text, so a name that starts with `=` is never run as a formula. */
const text = (value: string | null | undefined): Cell => (value ? { value, type: String } : null)
const head = (value: string): Cell => ({ value, type: String, fontWeight: 'bold' })

/** A number that can be added up when a spreadsheet program keeps every digit of it, else a text. */
function amount(value: string): Cell {
  const isExact = Number(value).toFixed(2) === value && value.replace(/\D/g, '').length <= 15
  return isExact ? { value: Number(value), type: Number, format: '#,##0.00' } : text(value)
}

const grouped = new Intl.NumberFormat('en', { minimumFractionDigits: 2 })

/** How many characters wide a cell is shown. A Chinese character takes the place of two. */
function widthOf(cell: Cell) {
  if (cell?.value === undefined) return 0
  const shown = typeof cell.value === 'number' && cell.format ? grouped.format(cell.value) : String(cell.value)
  return Math.max(...shown.split('\n').map((line) => line.length + (line.match(/[\u2e80-\uffef]/g)?.length ?? 0)))
}

/** The widest a column can be in a spreadsheet file. */
const WIDEST = 255

const columnsOf = (table: Cell[][]) =>
  table[0].map((_, index) => ({ width: Math.min(WIDEST, Math.max(...table.map((row) => widthOf(row[index]))) + 2) }))

/** The spreadsheet of a year: its name and its bytes. */
export async function workbook(file: Figures['file'], { name, country, currency, zone }: Books, year: string) {
  const locale = await getLocale()
  const t = await getTranslations('tax')
  const tBooks = await getTranslations('books')
  const tAssets = await getTranslations('assets')
  const formOf = (line: string) => text(linesOf(country)?.find(({ key }) => key === line)?.form)

  const top = [
    name,
    year,
    currency,
    t('madeOn', { date: today(zone) }),
    t('notTax'),
    ...(file.hidden ? [tBooks('hidden', { count: file.hidden })] : []),
    ...(file.unassigned.count ? [t('unassigned', { count: file.unassigned.count })] : []),
  ].map((line) => [text(line)])
  /** A sheet from its table, whose first row is the head. */
  const sheet = (name: string, table: Cell[][]) => ({
    sheet: t(`sheet.${name}`),
    data: [...top, [], ...table],
    columns: columnsOf(table),
  })

  const monthName = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' })
  const figures: (keyof Omit<Month, 'month'>)[] = [
    'turnover',
    'turnoverSoFar',
    'wages',
    'withheld',
    'paidOver',
    'income',
    'expenses',
    'result',
  ]
  const months = [
    ['month', ...figures].map((column) => head(t(`column.${column}`))),
    [null, ...figures.map((line) => (['turnover', 'wages', 'withheld'].includes(line) ? formOf(line) : null))],
    ...file.months.map(({ month, ...row }) => [
      text(month ? monthName.format(new Date(Date.UTC(Number(year), month - 1))) : t('total')),
      ...figures.map((key) => (row[key] === null ? null : amount(row[key]))),
    ]),
  ]

  const costRow = (line: string, form: string | null, row: Figures['file']['unassigned']['rows'][number]) => [
    text(line),
    text(form),
    text(tBooks(`type.${row.type}`)),
    text(row.code),
    text(row.name),
    amount(row.amount),
  ]
  const costs = [
    ['line', 'form', 'type', 'code', 'name', 'amount'].map((column) => head(t(`column.${column}`))),
    ...file.costs.flatMap(({ line, form, rows, total }) => [
      ...rows.map((row) => costRow(t(`line.${line}`), form, row)),
      [text(t(`line.${line}`)), null, null, null, text(t('total')), amount(total)],
    ]),
    ...file.unassigned.rows.map((row) => costRow(t('unassignedTitle'), null, row)),
  ]

  const inLocale = numberFormat(locale)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const nameOf = (row: AssetRow) => {
    if (row.of === 'asset') return row.record?.name ?? tAssets('unreadable', { id: row.id })
    const account = `${row.account.code} ${row.account.name}`
    return row.of === 'cash' ? account : tAssets('unnamed', { account })
  }
  const assetRow = (row: AssetRow) => {
    const record = row.of === 'asset' ? row.record : null
    const assessed = record?.assessed[year]
    return [
      text(nameOf(row)),
      text(record?.group),
      text(record?.year),
      amount(row.cost),
      assessed ? amount(assessed) : null,
      amount(row.amount),
      row.of === 'asset' && row.sold ? { value: Number(row.sold), type: Number } : null,
      text(record?.documentType),
      text(record?.documentNumber),
      text(record?.quantity && inLocale(record.quantity)),
      text(record?.unit),
      text(record?.country && countries.of(record.country)),
      text(record?.notes),
    ]
  }
  const assets = [
    [
      ...['field.name', 'field.group', 'field.year', 'cost', 'assessed', 'amount'].map((key) => tAssets(key)),
      t('column.sold'),
      ...['documentType', 'documentNumber', 'quantity', 'unit', 'country', 'notes'].map((key) =>
        tAssets(`field.${key}`)
      ),
    ].map(head),
    ...file.assets.rows.map(assetRow),
    [text(t('total')), null, null, null, null, amount(file.assets.total)],
  ]
  const assetSheet = sheet('assets', assets)

  const debts = [
    ['code', 'name', 'amount'].map((column) => head(t(`column.${column}`))),
    ...file.debts.rows.map((row) => [text(row.account.code), text(row.account.name), amount(row.amount)]),
    [null, text(t('total')), amount(file.debts.total)],
  ]

  const bytes = await writeExcelFile([
    sheet('months', months),
    sheet('income', costs),
    { ...assetSheet, data: [...assetSheet.data, [], [text(tAssets('asToday'))]] },
    sheet('debts', debts),
  ]).toBuffer()
  // What no file name may hold on one system or another.
  return { name: `${year} ${name}.xlsx`.replace(/[/\\:*?"<>|\p{Cc}]/gu, ''), bytes }
}
````

File `src/modules/tax/workbook.test.ts`:

````ts
import readExcelFile from 'read-excel-file/node'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import writeExcelFile, { type CellObject } from 'write-excel-file/node'
import type { Figures, Month } from './figures'
import { workbook } from './workbook'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// The real one, watched: what it is given says more than what can be read back.
vi.mock('write-excel-file/node', async (original) => {
  const real = await original<typeof import('write-excel-file/node')>()
  return { ...real, default: vi.fn(real.default) }
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T18:00:00Z') })
  vi.mocked(writeExcelFile).mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

type File = Figures['file']
const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, null].map((month): Month => ({
  month,
  turnover: '0.00',
  turnoverSoFar: month === null ? null : '0.00',
  wages: '0.00',
  withheld: '0.00',
  paidOver: '0.00',
  income: '0.00',
  expenses: '0.00',
  result: '0.00',
}))
const empty: File = {
  months,
  costs: [],
  unassigned: { count: 0, rows: [] },
  assets: { rows: [], total: '0.00' },
  debts: { rows: [], total: '0.00' },
  hidden: 0,
}
const account = (code: string, name: string, type: 'asset' | 'income' | 'expense' | 'liability') => ({
  id: code,
  code,
  name,
  type,
})
const books = { name: 'Budi Contoh', country: 'ID', currency: 'IDR', zone: 'Asia/Jakarta' }
const TOP = [
  'Budi Contoh',
  '2026',
  'IDR',
  // The day in Jakarta.
  'Made on 2026-03-02',
  'These figures come from the books. Treasury does not work out the tax.',
]

/** The rows of each sheet as they are read back from the file, without the empty cells at the end of a row. */
async function sheetsOf(file: Partial<File>, of = books) {
  const { bytes } = await workbook({ ...empty, ...file }, of, '2026')
  const sheets = await readExcelFile(bytes)
  const trimmed = (row: unknown[]) => row.slice(0, row.findLastIndex((cell) => cell !== null) + 1)
  return Object.fromEntries(sheets.map(({ sheet, data }) => [sheet, data.map(trimmed)]))
}
/** What the library was given last: the rows of a sheet and the widths of its columns. */
const given = (index: number) => {
  const sheet = (vi.mocked(writeExcelFile).mock.lastCall![0] as unknown[])[index]
  return sheet as { data: (CellObject | null)[][]; columns: { width: number }[] }
}

test('a year with nothing in it has four sheets with their tops, heads and zeros', async () => {
  const sheets = await sheetsOf({})
  expect(Object.keys(sheets)).toEqual(['Months', 'Income and costs', 'Assets', 'Debts'])
  for (const rows of Object.values(sheets)) expect(rows.slice(0, 6)).toEqual([...TOP.map((line) => [line]), []])
  const zeros = Array(8).fill(0)
  expect(sheets.Months.slice(6)).toEqual([
    [
      'Month',
      'Turnover',
      'Turnover since January',
      'Gross wages',
      'Tax withheld',
      'Tax paid over',
      'Income',
      'Expenses',
      'Difference',
    ],
    [
      null,
      'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)',
      null,
      'SPT Masa PPh Pasal 21/26: penghasilan bruto',
      'SPT Masa PPh Pasal 21/26: PPh yang dipotong',
    ],
    ['January', ...zeros],
    ['February', ...zeros],
    ['March', ...zeros],
    ['April', ...zeros],
    ['May', ...zeros],
    ['June', ...zeros],
    ['July', ...zeros],
    ['August', ...zeros],
    ['September', ...zeros],
    ['October', ...zeros],
    ['November', ...zeros],
    ['December', ...zeros],
    ['Total', 0, null, 0, 0, 0, 0, 0, 0],
  ])
  expect(sheets['Income and costs'].slice(6)).toEqual([
    ['Tax line', 'Part of the form', 'Type', 'Code', 'Name', 'Amount'],
  ])
  expect(sheets.Assets.slice(6)).toEqual([
    [
      'What it is',
      'Group',
      'Year acquired',
      'Cost',
      'Assessed value',
      'Amount at the end of the year',
      'Sold in',
      'Kind of document',
      'Document number',
      'Quantity',
      'Unit',
      'Country',
      'Notes',
    ],
    ['Total', null, null, null, null, 0],
    [],
    ['Each asset is described as it is today.'],
  ])
  expect(sheets.Debts.slice(6)).toEqual([
    ['Code', 'Name', 'Amount'],
    [null, 'Total', 0],
  ])
  expect(given(0).data[6]!.every((cell) => cell!.fontWeight === 'bold')).toBe(true)
  expect(given(0).data[7]!.some((cell) => cell?.fontWeight)).toBe(false)
})

test('what is hidden and what has no line yet is said on every sheet', async () => {
  const sheets = await sheetsOf({ hidden: 1, unassigned: { count: 2, rows: [] } })
  for (const rows of Object.values(sheets))
    expect(rows.slice(5, 8)).toEqual([
      ['1 entry is not shown because of an account you may not see.'],
      ['2 accounts have no tax line yet.'],
      [],
    ])
})

test('income and costs stand under their line with its sum, the unassigned ones last and without one', async () => {
  const sheets = await sheetsOf({
    costs: [
      { line: 'turnover', form: 'Lampiran', rows: [{ ...account('4000', '=1+1', 'income'), amount: '5.50' }], total: '5.50' }, // prettier-ignore
      { line: 'businessCost', form: null, rows: [{ ...account('5000', 'Sewa', 'expense'), amount: '-2.00' }], total: '-2.00' }, // prettier-ignore
    ],
    unassigned: { count: 1, rows: [{ ...account('4100', 'Lain', 'income'), amount: '1.00' }] },
  })
  expect(sheets['Income and costs'].slice(8)).toEqual([
    ['Business turnover', 'Lampiran', 'Income', '4000', '=1+1', 5.5],
    ['Business turnover', null, null, null, 'Total', 5.5],
    ['Business costs', null, 'Expenses', '5000', 'Sewa', -2],
    ['Business costs', null, null, null, 'Total', -2],
    ['Not assigned', null, 'Income', '4100', 'Lain', 1],
  ])
  // A text, and no formula.
  expect(given(1).data[8][4]).toEqual({ value: '=1+1', type: String })
})

test('assets of each kind, and debts', async () => {
  const text = { group: 'Tanah', status: null, documentPlace: null, place: null, checkedOn: null, checkedBy: null }
  const tax = { taxNumber: null, taxName: null, taxAddress: null }
  const record = {
    ...text,
    ...tax,
    name: 'Rumah',
    year: '2020',
    documentType: 'Sertifikat',
    documentNumber: '007',
    quantity: '1.5',
    unit: 'are',
    country: 'ID',
    notes: 'satu\ndua',
    assessed: { '2025': '9.00', '2026': '1500000.50' },
  }
  const sheets = await sheetsOf({
    assets: {
      rows: [
        { of: 'cash', account: account('1000', 'Kas', 'asset'), cost: '7.00', amount: '7.00' },
        { of: 'asset', id: 'a', record, cost: '100.00', amount: '0.00', sold: '2026' },
        { of: 'asset', id: 'b', record: null, cost: '3.00', amount: '3.00' },
        { of: 'rest', account: account('1200', 'Piutang', 'asset'), cost: '4.00', amount: '4.00' },
      ],
      total: '14.00',
    },
    debts: { rows: [{ account: account('2000', 'Utang', 'liability'), amount: '6.00' }], total: '6.00' },
  })
  expect(sheets.Assets.slice(7, 12)).toEqual([
    ['1000 Kas', null, null, 7, null, 7],
    // The assessed value of 2026. The year, the number of the document and the quantity are texts.
    ['Rumah', 'Tanah', '2020', 100, 1500000.5, 0, 2026, 'Sertifikat', '007', '1.5', 'are', 'Indonesia', 'satu\ndua'],
    ['The record of this asset cannot be read: b', null, null, 3, null, 3],
    ['Not given to an asset: 1200 Piutang', null, null, 4, null, 4],
    ['Total', null, null, null, null, 14],
  ])
  expect(sheets.Debts.slice(7)).toEqual([
    ['2000', 'Utang', 6],
    [null, 'Total', 6],
  ])
})

test('an amount is a number while a spreadsheet keeps all of its digits, and else a text', async () => {
  const amounts = ['0.00', '-0.01', '1500000.50', '9999999999999.99', '12345678901234.56', '99999999999999.99']
  const rows = amounts.map((amount) => ({ account: account('2000', 'Utang', 'liability'), amount }))
  const sheets = await sheetsOf({ debts: { rows, total: '-12345678901234.56' } })
  expect(sheets.Debts.slice(7).map(([, , amount]) => amount)).toEqual([
    0,
    -0.01,
    1500000.5,
    9999999999999.99,
    '12345678901234.56',
    '99999999999999.99',
    '-12345678901234.56',
  ])
  const cells = given(3)
    .data.slice(7)
    .map((row) => row[2]!)
  expect(cells[3]).toEqual({ value: 9999999999999.99, type: Number, format: '#,##0.00' })
  expect(cells[4]).toEqual({ value: '12345678901234.56', type: String })
  // 9,999,999,999,999.99 and two more
  expect(given(3).columns[2].width).toBe(22)
})

test('every column is as wide as the longest cell of the table, up to what a file can say', async () => {
  const rows = [
    { account: account('2000', '长期借款', 'liability'), amount: '6.00' },
    { account: account('2100', 'x'.repeat(300), 'liability'), amount: '6.00' },
  ]
  await sheetsOf({ debts: { rows: rows.slice(0, 1), total: '6.00' } })
  // `2000` or `Code`, four characters that take two places each, and `Amount`
  expect(given(3).columns).toEqual([{ width: 6 }, { width: 10 }, { width: 8 }])
  for (const index of [0, 1, 2, 3])
    expect(given(index).columns).toHaveLength(Math.max(...given(index).data.map((row) => row.length)))
  await sheetsOf({ debts: { rows, total: '12.00' } })
  expect(given(3).columns[1].width).toBe(255)
})

test('the file is a spreadsheet, and its name holds nothing a system refuses', async () => {
  const { name, bytes } = await workbook(empty, { ...books, name: 'A/B\\C:D*E?F"G<H>I|J\n K.' }, '2026')
  expect(name).toBe('2026 ABCDEFGHIJ K..xlsx')
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
})
````

- [ ] **Step 3: Check and commit**

Run at the same time: `npm test -- src/modules/tax/workbook.test.ts`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

`git add package.json package-lock.json src && git commit -m "feat: the figures as a spreadsheet of four sheets (#8)"`

- [ ] **Step 4: Prove the tests**

| Break in `workbook.ts` | Test that must fail (`src/modules/tax/workbook.test.ts`) |
|---|---|
| `amount` always gives a number | an amount is a number while a spreadsheet keeps all of its digits |
| `amount` always gives a text | a year with nothing in it |
| `text` gives the bare value instead of a cell with a type | income and costs stand under their line |
| `widthOf` counts a Chinese character once | every column is as wide |
| `record?.assessed[year]` takes the first year there is | assets of each kind, and debts |
| `file.hidden` is left out of `top` | what is hidden and what has no line yet |

### Task 6: The pages

**Files:**
- Modify: `src/app/(app)/tax/page.tsx`
- Create: `src/app/(app)/tax/[taxpayer]/page.tsx`
- Test: `src/app/(app)/tax/tax.test.tsx`
- Create: `src/modules/tax/components/download-button.tsx`
- Test: `tests/e2e/tax.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4, 5
- Model: standard
- Consumes: from Task 1 `Hidden`, `NotOpened` and `booksOf`; from Task 2 `linesOf` and `linesFor`; from Task 3 `figures`, `maySeeTax` and the tests' helpers; from Task 4 `setTaxLines`, `LinesForm` and `LineRow`; from Task 5 `workbook`.
- Produces: the pages `/tax` and `/tax/[taxpayer]`.

- [ ] **Step 1: Take over the code**

`python3 <take.py> <brief>`.

File `src/app/(app)/tax/page.tsx`:

````tsx
import { Text, TextLink } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { booksOf, taxpayersInReach } from '@/modules/books/ledger'
import { maySeeTax } from '@/modules/tax/figures'
import { getTranslations } from 'next-intl/server'

export default async function TaxPage() {
  await requireUser()
  const t = await getTranslations('tax')
  const found = await Promise.all(
    (await taxpayersInReach()).map(async (id) => ((await maySeeTax(id)) ? booksOf(id) : null))
  )
  const persons = found.flatMap((one) => (one?.kind === 'person' ? [one] : []))

  return (
    <>
      <PageHeader title={t('title')} />
      {persons.length === 0 && <EmptyState>{t('none')}</EmptyState>}
      <ul className="mt-8 space-y-4">
        {persons.map(({ id, name, household }) => (
          <li key={id}>
            <Text>
              <TextLink href={`/tax/${id}`}>{name}</TextLink> · {household}
            </Text>
          </li>
        ))}
      </ul>
    </>
  )
}
````

File `src/app/(app)/tax/[taxpayer]/page.tsx`:

````tsx
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Subheading } from '@/components/catalyst/heading'
import { Input } from '@/components/catalyst/input'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { EmptyState } from '@/components/ui/empty-state'
import { Hidden, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { resourceOf } from '@/modules/books/visible'
import { setTaxLines } from '@/modules/tax/actions'
import { DownloadButton } from '@/modules/tax/components/download-button'
import { LinesForm, type LineRow } from '@/modules/tax/components/lines-form'
import { figures, maySeeTax, type Figures } from '@/modules/tax/figures'
import { linesFor, linesOf, type TaxLine } from '@/modules/tax/lines'
import { workbook } from '@/modules/tax/workbook'
import { getLocale, getTranslations } from 'next-intl/server'

type Props = {
  params: Promise<{ taxpayer: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** The file, or null when making it threw: the page says so and shows the rest. */
async function fileOf(...of: Parameters<typeof workbook>) {
  try {
    const { name, bytes } = await workbook(...of)
    return { name, file: bytes.toString('base64') }
  } catch (error) {
    console.error('the tax spreadsheet could not be made', error)
    return null
  }
}

/** The accounts as the form shows them, with the lines each may be given. */
async function rowsOf(accounts: Figures['accounts'], lines: TaxLine[], show: (amount: string) => string) {
  const t = await getTranslations('tax')
  const tBooks = await getTranslations('books')
  return Promise.all(
    accounts.map(async ({ account, line, isUnassigned, moved }): Promise<LineRow> => {
      // Without a line an account of assets or debts is in the file; an income or expense waits for one.
      const none = account.type === 'asset' || account.type === 'liability' ? t('inFile') : t('unassignedTitle')
      return {
        id: account.id,
        account: `${account.code} ${account.name}`,
        type: tBooks(`type.${account.type}`),
        ...(isUnassigned && moved !== null && { amount: show(moved) }),
        line: line ?? '',
        choices: [
          { value: '', text: none },
          ...linesFor(lines, account).map(({ key }) => ({ value: key, text: t(`line.${key}`) })),
        ],
        mayEdit: await can('books.account.edit', resourceOf(account)),
      }
    })
  )
}

export default async function TaxpayerTaxPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const books = (await maySeeTax(taxpayer)) ? await booksOf(taxpayer) : null
  if (!books) return <Denied />
  const { name, kind, country, currency, zone } = books
  const t = await getTranslations('tax')
  if (kind !== 'person') return <EmptyState>{t('personsOnly')}</EmptyState>
  const lines = linesOf(country)
  if (!lines) return <EmptyState>{t('noCountry')}</EmptyState>
  if (!currency) return <NotOpened />

  const current = today(zone).slice(0, 4)
  const asked = (await searchParams).year
  const isYear = typeof asked === 'string' && /^\d{4}$/.test(asked) && asked >= '1900' && asked <= current
  const year = isYear ? asked : current
  const { file, left, accounts: all } = (await figures(taxpayer, year))!
  // An archived one only while there is something to say about it.
  const accounts = all.filter(
    ({ account, line, moved, stands }) => !account.archived_at || line !== null || moved !== null || stands
  )
  const download = await fileOf(file, { name, country, currency, zone }, year)
  const show = amountFormat(await getLocale(), currency)
  const tBooks = await getTranslations('books')
  const unassigned = accounts.filter(({ isUnassigned }) => isUnassigned)
  const others = accounts.filter(({ isUnassigned }) => !isUnassigned)

  return (
    <>
      <PageHeader title={`${t('title')}: ${name}`} />
      <div className="mt-8 space-y-10">
        {/* The key puts the year of a new address into the field. */}
        <form key={year} className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{t('year')}</Label>
            <Input name="year" type="number" min={1900} max={Number(current)} defaultValue={year} />
          </Field>
          <Button type="submit" outline>
            {tBooks('list.show')}
          </Button>
        </form>
        <div className="space-y-4">
          <Text>{t('notTax')}</Text>
          <Hidden count={file.hidden} />
          {download ? <DownloadButton {...download}>{t('download')}</DownloadButton> : <Text>{t('failed')}</Text>}
        </div>
        {left.length > 0 && (
          <section className="space-y-2">
            <Subheading>{t('leftOut')}</Subheading>
            <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
              {left.map(({ id, code, name, total, by, on }) => (
                <li key={id} className="py-3">
                  <Text>
                    <Strong>{`${code} ${name}`}</Strong> · <span className="tabular-nums">{show(total)}</span>
                  </Text>
                  <Text>{t('setBy', { name: by, date: on })}</Text>
                </li>
              ))}
            </ul>
          </section>
        )}
        {accounts.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('accounts')}</Subheading>
            <LinesForm
              action={setTaxLines}
              taxpayer={taxpayer}
              unassigned={await rowsOf(unassigned, lines, show)}
              others={await rowsOf(others, lines, show)}
            />
          </section>
        )}
      </div>
    </>
  )
}
````

File `src/modules/tax/components/download-button.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Saves a spreadsheet that the page holds already: `file` is its bytes as base64. */
export function DownloadButton({ name, file, children }: { name: string; file: string; children: React.ReactNode }) {
  const save = () => {
    const bytes = Uint8Array.from(atob(file), (character) => character.charCodeAt(0))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], { type: XLSX }))
    link.download = name
    link.click()
    // Not at once: the browser of a phone may still be reading it.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }

  return (
    <Button type="button" onClick={save}>
      {children}
    </Button>
  )
}
````

File `src/app/(app)/tax/tax.test.tsx`:

````tsx
import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addGrant, addHousehold, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { accountId, addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { today } from '@/modules/books/today'
import { addAccountOf, archive, choose } from '@/modules/tax/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import readExcelFile from 'read-excel-file/node'
import { beforeEach, expect, test, vi } from 'vitest'
import writeExcelFile from 'write-excel-file/node'
import TaxpayerTaxPage from './[taxpayer]/page'
import TaxPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// The real button holds the file where a text of the page does not show it.
vi.mock('@/modules/tax/components/download-button', () => ({
  DownloadButton: ({ name, file }: { name: string; file: string }) => <a download={name} href={file} />,
}))
vi.mock('write-excel-file/node', async (original) => {
  const real = await original<typeof import('write-excel-file/node')>()
  return { ...real, default: vi.fn(real.default) }
})

const DENIED = 'You do not have access.'
const YEAR = today('Asia/Jakarta').slice(0, 4)

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

async function render(page: Promise<ReactNode>) {
  const content = await page
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
}
/** The text between the tags. */
const textOf = (html: string) => [...html.matchAll(/>([^<]+)/g)].map(([, text]) => text).join('')
const list = () => render(TaxPage())
const page = (of = taxpayer, address: Record<string, string | string[]> = {}) =>
  render(TaxpayerTaxPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const give = (to_user_id: string, ...actions: string[]) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)

/** The spreadsheet on a page: its name, and all that is in it as one text. */
async function fileOn(html: string) {
  const [, name, file] = /<a download="([^"]*)" href="([^"]*)"/.exec(html)!
  return { name, content: JSON.stringify(await readExcelFile(Buffer.from(file, 'base64'))) }
}
/** The accounts of the form in their order, each with its texts and the line chosen, and `null` for one shown as text. */
const accountsOn = (html: string) =>
  [...html.slice(html.indexOf('aria-label="Accounts and tax lines"')).matchAll(/<li.*?<\/li>/g)].map(([item]) => {
    const text = textOf(/<p[^>]*>.*?<\/p>/.exec(item)![0])
    const chosen = /<option[^>]*selected=""[^>]*>([^<]*)/.exec(item)
    return [text, chosen && chosen[1]]
  })

test('the list has each person whose reports and assets the user may both see', async () => {
  const business = await addTaxpayerOf(keeper, household, 'Usaha Contoh')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', business).execute()
  const html = await list()
  expect(html).toContain(`href="/tax/${taxpayer}">Toko Contoh</a> · Rumah Contoh`)
  expect(html).not.toContain('Usaha Contoh')

  await signInAs(other)
  const none = 'There is no taxpayer whose reports you may see.'
  expect(await list()).toContain(none)
  await give(other, 'books.report.view')
  expect(await list()).toContain(none)
  await give(other, 'assets.asset.view')
  expect(await list()).toContain(`href="/tax/${taxpayer}"`)
})

test('without both rights, and for an id that is none, the page is denied and holds no name', async () => {
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain(DENIED)
  await signInAs(other)
  for (const action of [undefined, 'assets.asset.view']) {
    if (action) await give(other, action)
    const html = await page()
    expect(html).toContain(DENIED)
    expect(html).not.toContain('Contoh')
  }
  await db.deleteFrom('access_grant_actions').execute()
  await give(other, 'books.report.view')
  expect(await page()).toContain(DENIED)
  expect(vi.mocked(writeExcelFile)).not.toHaveBeenCalled()
})

test('a business, a country without lines and books that are not open say why there is nothing', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await page(closed)).toContain('The books are not open yet.')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', closed).execute()
  expect(await page(closed)).toContain('Tax reports for a business are not available yet.')
  const abroad = await addHousehold()
  await db.updateTable('households').set({ country: 'AU' }).where('id', '=', abroad).execute()
  expect(await page(await addTaxpayerOf(keeper, abroad))).toContain(
    'Tax reports for this country are not available yet.'
  )
})

test('the year of an address is taken from 1900 to the current one, and else the current one', async () => {
  for (const [asked, year] of [
    ['1900', '1900'],
    ['2020', '2020'],
    [YEAR, YEAR],
    [undefined, YEAR],
    ['1899', YEAR],
    [String(Number(YEAR) + 1), YEAR],
    ['x', YEAR],
    [['2020', '2021'], YEAR],
  ] as const) {
    const html = await page(taxpayer, asked === undefined ? {} : { year: asked as string })
    expect(html).toMatch(new RegExp(`<input[^>]* name="year"[^>]* value="${year}"`))
    expect((await fileOn(html)).name).toBe(`${year} Toko Contoh.xlsx`)
  }
})

test('the accounts come by code, the ones without a line first with their amount, and an idle archived one not', async () => {
  await addAccountOf(taxpayer, '4200', 'income', 'Sewa')
  await addAccountOf(taxpayer, '4300', 'income', 'Lama')
  await addAccountOf(taxpayer, '1300', 'asset', 'Titipan')
  await addAccountOf(taxpayer, '1400', 'asset', 'Habis')
  await addAccountOf(taxpayer, '2100', 'liability', 'Cicilan')
  await choose(taxpayer, keeper, { '4000': 'turnover', '5100': 'taxCredit' })
  await enter(taxpayer, '2025-03-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
  await enter(taxpayer, '2025-03-02', [['1000', 5], ['4000', -5]]) // prettier-ignore
  // In 2025 the archived 1300 and 2100 still have a balance, 1400 has none, and 4300 did not move.
  await enter(taxpayer, '2024-03-02', [['1300', 5], ['4300', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-03-03', [['1400', 6], ['2100', -6]]) // prettier-ignore
  await enter(taxpayer, '2024-03-04', [['1000', 6], ['1400', -6]]) // prettier-ignore
  for (const code of ['1300', '1400', '2100', '4200', '4300', '5100']) await archive(taxpayer, code)

  const html = await page(taxpayer, { year: '2025' })
  // 4100, 4200 and 5000
  expect(html).toContain('3 accounts have no tax line yet.')
  expect(html).toContain('These figures come from the books.')
  expect(accountsOn(html)).toEqual([
    ['4100 Other income · Income', 'Not assigned'],
    ['4200 Sewa · Income · IDR 70.00', 'Not assigned'],
    ['5000 Expenses · Expenses', 'Not assigned'],
    ['1000 Cash · Assets', 'In the tax file'],
    ['1100 Bank · Assets', 'In the tax file'],
    ['1200 Receivables · Assets', 'In the tax file'],
    ['1300 Titipan · Assets', 'In the tax file'],
    ['1500 Fixed assets · Assets', 'In the tax file'],
    ['1600 Investments · Assets', 'In the tax file'],
    ['2000 Payables · Liabilities', 'In the tax file'],
    ['2100 Cicilan · Liabilities', 'In the tax file'],
    ['2500 Loans · Liabilities', 'In the tax file'],
    ['4000 Income · Income', 'Business turnover'],
    ['5100 Taxes · Expenses', 'Tax already withheld or paid'],
  ])
  const choices = (label: string) => {
    const select = new RegExp(`<select[^>]*aria-label="${label}"[^>]*>(.*?)</select>`).exec(html)![1]
    return [...select.matchAll(/<option[^>]*>([^<]*)/g)].map(([, text]) => text)
  }
  expect(choices('1000 Cash')).toEqual(['In the tax file', 'Not for tax'])
  expect(choices('1200 Receivables')).toEqual(['In the tax file', 'Tax already withheld or paid', 'Not for tax'])
  expect(html).not.toContain('Not in the tax file')
})

test('the accounts left out are on the page with total, name and day, and in no sheet of the file', async () => {
  await choose(taxpayer, owner, { '1100': 'notForTax', '4000': 'notForTax' })
  await db.updateTable('books_accounts').set({ tax_line_at: new Date('2026-03-01T18:00:00Z') }).where('tax_line', '=', 'notForTax').execute() // prettier-ignore
  await enter(taxpayer, '2025-03-01', [['1100', 1234], ['4000', -1234]]) // prettier-ignore
  await enter(taxpayer, '2025-03-02', [['1000', 5], ['4100', -5]]) // prettier-ignore
  const html = await page(taxpayer, { year: '2025' })
  expect(html).toContain('Not in the tax file')
  const text = textOf(html)
  for (const account of ['1100 Bank', '4000 Income'])
    expect(text).toContain(`${account} · IDR 1,234.00Set by Siti Contoh on 2026-03-02`)
  const { content } = await fileOn(html)
  for (const left of ['1100', 'Bank', '1234', '4000', 'Siti']) expect(content).not.toContain(left)
  expect(content).toContain('1000 Cash')
})

test('a user sees and changes only what they may, and is told what is hidden', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, 'books.entry.create', 'books.account.post')
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [['1900', 7654321], ['4000', -7654321]]) // prettier-ignore
  await signInAs(keeper)
  const seen = await page(taxpayer, { year: '2025' })
  const HIDDEN = '1 entry is not shown because of an account you may not see.'
  expect(seen).toContain(HIDDEN)
  const { content } = await fileOn(seen)
  expect(content).toContain(HIDDEN)
  for (const secret of ['Kas Siti', '1900 ', '7654321', '7,654,321']) {
    expect(seen).not.toContain(secret)
    expect(content).not.toContain(secret)
  }

  await signInAs(other)
  await give(other, 'books.report.view', 'assets.asset.view', 'books.account.view')
  const read = await page()
  // Shown as text, so there is nothing to choose and nothing to save.
  expect(read).toContain('Not assigned')
  expect(read).not.toContain('<select')
  expect(read).not.toContain('>Save<')
  await addGrant(
    {
      to_user_id: other,
      given_by: keeper,
      taxpayer_id: taxpayer,
      record_kind: 'books.account',
      record_id: await accountId(taxpayer, '4000'),
    },
    ['books.account.edit']
  )
  const edit = await page()
  expect(edit.match(/<select/g)).toHaveLength(1)
  expect(edit).toContain('aria-label="4000 Income"')
  expect(edit).toContain('>Save<')
})

test('when the file cannot be made the page says so and shows the rest', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(writeExcelFile).mockImplementationOnce(() => {
    throw new Error('no file')
  })
  const html = await page()
  expect(html).toContain('The file could not be made. Try again.')
  expect(html).not.toContain('<a download')
  expect(html).toContain('Accounts and tax lines')
  expect(log).toHaveBeenCalledOnce()
  log.mockRestore()
})
````

File `tests/e2e/tax.spec.ts`:

````ts
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import readExcelFile from 'read-excel-file/node'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

/** Presses the button and reads the file the browser saves: its name, and the rows of the sheet of income and costs. */
async function download(page: Page) {
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh lembar kerja' }).click()
  const file = await saved
  const sheets = await readExcelFile(await readFile(await file.path()))
  expect(sheets.map(({ sheet }) => sheet)).toEqual(['Bulanan', 'Penghasilan dan biaya', 'Harta', 'Utang'])
  return { name: file.suggestedFilename(), rows: sheets[1].data.map((row) => row.filter((cell) => cell !== null)) }
}

test('a user gives accounts their tax lines, and each file holds what is stored by then', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Budi Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Budi Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Jurnal baru' }).click()
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  await entry.getByLabel('Tanggal').fill('2026-03-01')
  await entry.getByLabel('Keterangan').fill('Penjualan')
  await entry.getByLabel('Akun').nth(0).selectOption({ label: '1000 Kas' })
  await entry.getByLabel('Debit').nth(0).fill('1500000,50')
  await entry.getByLabel('Akun').nth(1).selectOption({ label: '4000 Pendapatan' })
  await entry.getByLabel('Kredit').nth(1).fill('1500000,50')
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)

  await page.goto('/tax')
  await page.getByRole('link', { name: 'Budi Contoh' }).click()
  await page.getByLabel('Tahun').fill('2026')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  await expect(page).toHaveURL(/\?year=2026$/)
  const lines = page.getByRole('form', { name: 'Akun dan pos pajak' })
  const save = lines.getByRole('button', { name: 'Simpan' })
  await expect(lines.getByText('4 akun belum memiliki pos pajak.')).toBeVisible()
  await lines.getByLabel('4100 Pendapatan lain').selectOption({ label: 'Penghasilan luar negeri' })
  await lines.getByLabel('5000 Beban').selectOption({ label: 'Tidak untuk pajak' })
  await save.click()
  await expect(lines.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
  await expect(lines.getByLabel('5000 Beban').locator('option:checked')).toHaveText('Tidak untuk pajak')
  await expect(page.getByText(/^Ditentukan oleh .* pada \d{4}-\d{2}-\d{2}$/)).toBeVisible()
  await expect(save).toBeFocused()

  const first = await download(page)
  expect(first.name).toBe('2026 Budi Contoh.xlsx')
  expect(first.rows).toContainEqual(['Belum ditentukan', 'Pendapatan', '4000', 'Pendapatan', 1500000.5])

  await lines.getByLabel('4000 Pendapatan').selectOption({ label: 'Omzet usaha' })
  await save.click()
  await expect(lines.getByText('1 akun belum memiliki pos pajak.')).toBeVisible()
  const second = await download(page)
  const form = 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)'
  expect(second.rows).toContainEqual(['Omzet usaha', form, 'Pendapatan', '4000', 'Pendapatan', 1500000.5])
  expect(second.rows.flat()).not.toContain('Belum ditentukan')

  // On a phone nothing is wider than the screen.
  await page.setViewportSize({ width: 375, height: 812 })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(wide).toBeLessThanOrEqual(0)
})
````

- [ ] **Step 2: Check and commit**

Run at the same time: `npm test -- "src/app/(app)"`, `npm run lint`, and, one after the other, `npx next typegen && npx tsc --noEmit` and `npm run test:e2e -- tests/e2e/tax.spec.ts`. Expected: all pass.

`git add src tests && git commit -m "feat: the tax page with the file, the accounts left out and the choice of the lines (#8)"`

- [ ] **Step 3: Prove the tests**

| Break | Test that must fail |
|---|---|
| the page without the list of `left` | `tax.test.tsx`: the accounts left out are on the page |
| the page's accounts without `stands` | `tax.test.tsx`: the accounts come by code |
| `fileOf` does not catch | `tax.test.tsx`: when the file cannot be made |
| `mayEdit: true` for every account | `tax.test.tsx`: a user sees and changes only what they may |
| the year taken without the check against the current one | `tax.test.tsx`: the year of an address |
| `/tax` without the check of `kind` | `tax.test.tsx`: the list has each person |
| `lines-form.tsx` sends every account's `line`, changed or not, with `account` only for the changed | `tests/e2e/tax.spec.ts` |
| `actions.ts` without `refresh()` | `tests/e2e/tax.spec.ts` |

## Sweep

The ten items that review #1 (at 11255e5) routed `sweep`, all approved in amendment 3. No figure, screen text or rule changes.

### Task 7: The cases no test held

**Files:**
- Test: `src/modules/tax/lines.test.ts`
- Test: `src/modules/tax/figures.test.ts`
- Test: `src/modules/tax/actions.test.ts`
- Test: `src/app/(app)/tax/tax.test.tsx`

**Interfaces:**
- Depends: 6
- Model: standard
- Consumes: from Task 6 the pages, with everything they rest on.
- Produces: nothing for another task.

The code is right today, so each new expectation passes at once; step 3 proves that it can fail. These tests are changed, not only added to: the totals of the first test of the figures move because two entries are added to it.

- [ ] **Step 1: Take over the tests**

`python3 <take.py> <brief>`.

Patch `src/modules/tax/lines.test.ts`:

````diff
diff --git a/src/modules/tax/lines.test.ts b/src/modules/tax/lines.test.ts
index d344d94..5bace02 100644
--- a/src/modules/tax/lines.test.ts
+++ b/src/modules/tax/lines.test.ts
@@ -19,6 +19,23 @@ test('each type of account has its lines, and a cash account only the one that l
   expect(keysFor('asset', true)).toEqual(['notForTax'])
 })
 
+test('each line names its part of the form, in the words of the form', () => {
+  expect(Object.fromEntries(lines.map(({ key, form }) => [key, form]))).toEqual({
+    employment: 'Lampiran 1: Penghasilan neto dalam negeri dari pekerjaan',
+    turnover: 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)',
+    otherIncome: 'Lampiran 3A-4: Penghasilan neto dalam negeri lainnya',
+    finalIncome: 'Lampiran 2: Penghasilan yang dikenakan PPh bersifat final',
+    exemptIncome: 'Lampiran 2: Penghasilan yang tidak termasuk objek pajak',
+    foreignIncome: 'Lampiran 2: Penghasilan neto luar negeri',
+    wages: 'SPT Masa PPh Pasal 21/26: penghasilan bruto',
+    businessCost: null,
+    deduction: 'Lampiran 5: Pengurang penghasilan neto',
+    taxCredit: 'Lampiran 1: Daftar bukti pemotongan/pemungutan PPh',
+    withheld: 'SPT Masa PPh Pasal 21/26: PPh yang dipotong',
+    notForTax: null,
+  })
+})
+
 test('a stored line that does not fit the account counts as none', () => {
   const line = (type: (typeof types)[number], tax_line: string | null, is_cash = false) =>
     lineOf(lines, { type, tax_line, is_cash })
````

Patch `src/modules/tax/figures.test.ts`:

````diff
diff --git a/src/modules/tax/figures.test.ts b/src/modules/tax/figures.test.ts
index 1f307fe..b5af05d 100644
--- a/src/modules/tax/figures.test.ts
+++ b/src/modules/tax/figures.test.ts
@@ -80,6 +80,10 @@ test('the months, and the income and costs of the year', async () => {
   await enter(taxpayer, '2026-06-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
   await enter(taxpayer, '2026-06-02', [['1210', 12], ['5100', 8], ['1000', -20]]) // prettier-ignore
   await enter(taxpayer, '2026-07-01', [['1000', 5], ['4300', -5]]) // prettier-ignore
+  // A part of the wages taken back, in a month without other wages.
+  await enter(taxpayer, '2026-08-05', [['1000', 30], ['5200', -30]]) // prettier-ignore
+  // The last day of the year.
+  await enter(taxpayer, '2026-12-31', [['1000', 2], ['4000', -2]]) // prettier-ignore
   await archive(taxpayer, '4300')
   await archive(taxpayer, '4400')
 
@@ -95,21 +99,24 @@ test('the months, and the income and costs of the year', async () => {
     // 70 without a tax line, less the 8 on an expense; the 12 on an asset account are no expense
     month(6, { turnoverSoFar: '1350.25', income: '70.00', expenses: '8.00', result: '62.00' }),
     month(7, { turnoverSoFar: '1350.25', income: '5.00', result: '5.00' }),
-    ...[8, 9, 10, 11, 12].map((one) => month(one, { turnoverSoFar: '1350.25' })),
-    // Income: 1000 - 150 + 500.25 + 70 + 5. Expenses: 400 + 8.
+    month(8, { turnoverSoFar: '1350.25', wages: '-30.00', expenses: '-30.00', result: '30.00' }),
+    ...[9, 10, 11].map((one) => month(one, { turnoverSoFar: '1350.25' })),
+    // 1350.25 + 2
+    month(12, { turnover: '2.00', turnoverSoFar: '1352.25', income: '2.00', result: '2.00' }),
+    // Turnover: 1000 - 150 + 500.25 + 2. Income: 70 + 5 more. Wages: 400 - 30. Expenses: 8 more.
     month(null, {
-      turnover: '1350.25',
-      wages: '400.00',
+      turnover: '1352.25',
+      wages: '370.00',
       withheld: '40.00',
       paidOver: '40.00',
-      income: '1425.25',
-      expenses: '408.00',
-      result: '1017.25',
+      income: '1427.25',
+      expenses: '378.00',
+      result: '1049.25',
     }),
   ])
   expect(costsOf(seen)).toEqual([
-    ['turnover', [['4000', '1350.25']], '1350.25'],
-    ['wages', [['5200', '400.00']], '400.00'],
+    ['turnover', [['4000', '1352.25']], '1352.25'],
+    ['wages', [['5200', '370.00']], '370.00'],
     ['taxCredit', [['1210', '12.00'], ['5100', '8.00']], '20.00'], // prettier-ignore
   ])
   // The archived one with movement is listed; the one without is not counted. 4100, 4200, 4300 and 5000.
@@ -126,9 +133,9 @@ test('the months, and the income and costs of the year', async () => {
   expect(about('2100')).toEqual(['0.00', false, false])
   expect(about('3000')).toBeUndefined()
 
-  // 390 + 1000 - 150 - 360 - 40 + 500.25 + 70 - 20 + 5
-  expect(assetsOf(seen)).toEqual([['cash 1000', '1395.25', '1395.25'], ['rest 1210', '12.00', '12.00']]) // prettier-ignore
-  expect(seen.file.assets.total).toBe('1407.25')
+  // 390 + 1000 - 150 - 360 - 40 + 500.25 + 70 - 20 + 5 + 30 + 2
+  expect(assetsOf(seen)).toEqual([['cash 1000', '1427.25', '1427.25'], ['rest 1210', '12.00', '12.00']]) // prettier-ignore
+  expect(seen.file.assets.total).toBe('1439.25')
   // What was withheld is paid over.
   expect(seen.file.debts).toEqual({ rows: [], total: '0.00' })
 })
@@ -170,6 +177,8 @@ test('accounts that do not count are in no figure, and are named with their tota
   await enter(taxpayer, '2026-02-03', [['1600', 50], ['1100', -50]]) // prettier-ignore
   await enter(taxpayer, '2026-02-04', [['1100', 80], ['2500', -80]]) // prettier-ignore
   await enter(taxpayer, '2026-03-01', [['1000', 11], ['4100', -11]]) // prettier-ignore
+  // A debt that counts, beside the one left out.
+  await enter(taxpayer, '2026-03-02', [['1000', 4], ['2000', -4]]) // prettier-ignore
 
   const { file, left } = await of('2026')
   const [siti, budi] = ['Siti Contoh', 'Budi Contoh'].map((by) => ({ by, on: '2026-03-02' }))
@@ -189,9 +198,9 @@ test('accounts that do not count are in no figure, and are named with their tota
   expect(byCode(file.unassigned.rows)).toEqual([['4100', '11.00']])
   // 4100 and 5100
   expect(file.unassigned.count).toBe(2)
-  expect(file.assets.rows).toMatchObject([{ of: 'cash', account: { code: '1000' }, amount: '11.00' }])
-  expect(file.assets.total).toBe('11.00')
-  expect(file.debts).toEqual({ rows: [], total: '0.00' })
+  expect(file.assets.rows).toMatchObject([{ of: 'cash', account: { code: '1000' }, amount: '15.00' }])
+  expect(file.assets.total).toBe('15.00')
+  expect(file.debts).toMatchObject({ rows: [{ account: { code: '2000' }, amount: '4.00' }], total: '4.00' })
   for (const code of ['1100', '1600', '2500', '4000', '5000']) expect(JSON.stringify(file)).not.toContain(`"${code}"`)
 
   // Without an entry the total is zero, and the account is named all the same.
````

Patch `src/modules/tax/actions.test.ts`:

````diff
diff --git a/src/modules/tax/actions.test.ts b/src/modules/tax/actions.test.ts
index 9722e5c..2994e9e 100644
--- a/src/modules/tax/actions.test.ts
+++ b/src/modules/tax/actions.test.ts
@@ -89,10 +89,15 @@ test('a choice that is not allowed stores nothing, not even the ones beside it',
     expect([bad, await send([good, bad])]).toEqual([bad, denied])
 
   // A line without its account, or the other way round.
-  const form = new FormData()
-  form.set('taxpayer', taxpayer)
-  form.append('account', good[0])
-  expect(await setTaxLines(null, form)).toEqual(denied)
+  for (const [name, value] of [
+    ['account', good[0]],
+    ['line', good[1]],
+  ]) {
+    const form = new FormData()
+    form.set('taxpayer', taxpayer)
+    form.append(name, value)
+    expect(await setTaxLines(null, form)).toEqual(denied)
+  }
   expect(await stored()).toEqual([])
   expect(refresh).not.toHaveBeenCalled()
 })
````

Patch `src/app/(app)/tax/tax.test.tsx`:

````diff
diff --git a/src/app/(app)/tax/tax.test.tsx b/src/app/(app)/tax/tax.test.tsx
index 496e08a..2c33173 100644
--- a/src/app/(app)/tax/tax.test.tsx
+++ b/src/app/(app)/tax/tax.test.tsx
@@ -84,7 +84,11 @@ test('the list has each person whose reports and assets the user may both see',
   expect(await list()).toContain(none)
   await give(other, 'books.report.view')
   expect(await list()).toContain(none)
-  await give(other, 'assets.asset.view')
+  await db.deleteFrom('access_grant_actions').execute()
+  // The second one opens the books and shows no report.
+  await give(other, 'assets.asset.view', 'books.entry.view')
+  expect(await list()).toContain(none)
+  await give(other, 'books.report.view')
   expect(await list()).toContain(`href="/tax/${taxpayer}"`)
 })
 
@@ -138,7 +142,8 @@ test('the accounts come by code, the ones without a line first with their amount
   await addAccountOf(taxpayer, '1300', 'asset', 'Titipan')
   await addAccountOf(taxpayer, '1400', 'asset', 'Habis')
   await addAccountOf(taxpayer, '2100', 'liability', 'Cicilan')
-  await choose(taxpayer, keeper, { '4000': 'turnover', '5100': 'taxCredit' })
+  // The line of 5000 does not fit, so the account has none.
+  await choose(taxpayer, keeper, { '4000': 'turnover', '5000': 'lineOfAnotherCountry', '5100': 'taxCredit' })
   await enter(taxpayer, '2025-03-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
   await enter(taxpayer, '2025-03-02', [['1000', 5], ['4000', -5]]) // prettier-ignore
   // In 2025 the archived 1300 and 2100 still have a balance, 1400 has none, and 4300 did not move.
````

- [ ] **Step 2: Work the changed numbers out by hand, check and commit**

Before running anything, work out from the entries of the first test: the months 8 and 12 and the total of the year, the turnover and the wages by line, the cash and the total of the assets; and from the test of the accounts left out the cash, the debts and their total. Write the sums into the report. Then run at the same time `npm test -- src/modules/tax "src/app/(app)/tax"`, `npx next typegen && npx tsc --noEmit` and `npm run lint`. Expected: all pass.

`git add src && git commit -m "test: the cases of the tax figures that no test held (#8)"`

- [ ] **Step 3: Prove the tests**

| Break | Test that must fail |
|---|---|
| `lines.ts`: the `form` of `employment` and of `otherIncome` swapped | `lines.test.ts`: each line names its part of the form |
| `figures.ts`, `sumsOf`: `is_debt` without the condition on `NOT_FOR_TAX` | `figures.test.ts`: accounts that do not count are in no figure (the total of the debts) |
| `figures.ts`, `linesUpTo`: `<` in place of `<=` on the last day | `figures.test.ts`: the months, and the income and costs |
| `figures.ts`, `monthsOf`: `sum(debit)` for the wages | the same test |
| `figures.ts`, `monthsOf`: `sum(debit)` for the expenses | the same test |
| `actions.ts`: `typed.length < ids.length` in place of `!==` | `actions.test.ts`: a choice that is not allowed stores nothing |
| `tax/[taxpayer]/page.tsx`, `rowsOf`: `account.tax_line` in place of the line that counts | `tax.test.tsx`: the accounts come by code |
| `figures.ts`, `maySeeTax`: the right to the assets is enough without the one to the reports | `tax.test.tsx`: the list has each person |

### Task 8: The rows that come later, and the lines of a note

**Files:**
- Modify: `src/modules/tax/components/lines-form.tsx`
- Test: `tests/e2e/tax.spec.ts`
- Modify: `src/modules/tax/workbook.ts`
- Test: `src/modules/tax/workbook.test.ts`

**Interfaces:**
- Depends: 6
- Model: standard
- Consumes: from Task 6 the page and its browser test.
- Produces: nothing for another task.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> tests/e2e/tax.spec.ts src/modules/tax/workbook.test.ts`, then `npm test -- src/modules/tax/workbook.test.ts` and `npm run test:e2e -- tests/e2e/tax.spec.ts`. Expected: "assets of each kind, and debts" fails because the cell of the note has no `wrap`; the browser test fails at the last look at `4200 Sewa`, which shows `Omzet usaha`, the choice made before, in place of `Belum ditentukan`, which is stored. "each figure of a month stands under its own head" passes at once; step 4 proves it.

Patch `tests/e2e/tax.spec.ts`:

````diff
diff --git a/tests/e2e/tax.spec.ts b/tests/e2e/tax.spec.ts
index ce6fbfc..7f483bb 100644
--- a/tests/e2e/tax.spec.ts
+++ b/tests/e2e/tax.spec.ts
@@ -64,6 +64,29 @@ test('a user gives accounts their tax lines, and each file holds what is stored
   expect(second.rows).toContainEqual(['Omzet usaha', form, 'Pendapatan', '4000', 'Pendapatan', 1500000.5])
   expect(second.rows.flat()).not.toContain('Belum ditentukan')
 
+  // An account that is added on another page is in the form after the next save, which changes no line.
+  const elsewhere = await page.context().newPage()
+  await elsewhere.goto(new URL(page.url()).pathname.replace('/tax/', '/books/') + '/accounts')
+  const added = elsewhere.getByRole('form', { name: 'Tambah akun' })
+  await added.getByLabel('Kode').fill('4200')
+  await added.getByLabel('Nama').fill('Sewa')
+  await added.getByLabel('Jenis').selectOption({ label: 'Pendapatan' })
+  await added.getByRole('button').click()
+  await expect(elsewhere.getByRole('link', { name: 'Sewa' })).toBeVisible()
+  await save.click()
+  const rent = lines.getByLabel('4200 Sewa')
+  await rent.selectOption({ label: 'Omzet usaha' })
+  await save.click()
+  await expect(lines.getByText('1 akun belum memiliki pos pajak.')).toBeVisible()
+  // What is stored for it on the other page is shown, and not the choice made here before.
+  await elsewhere.goto(page.url())
+  await elsewhere.getByLabel('4200 Sewa').selectOption({ label: 'Belum ditentukan' })
+  await elsewhere.getByRole('button', { name: 'Simpan' }).click()
+  await expect(elsewhere.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
+  await save.click()
+  await expect(lines.getByText('2 akun belum memiliki pos pajak.')).toBeVisible()
+  await expect(rent.locator('option:checked')).toHaveText('Belum ditentukan')
+
   // On a phone nothing is wider than the screen.
   await page.setViewportSize({ width: 375, height: 812 })
   const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
````

Patch `src/modules/tax/workbook.test.ts`:

````diff
diff --git a/src/modules/tax/workbook.test.ts b/src/modules/tax/workbook.test.ts
index 6681f78..9da218e 100644
--- a/src/modules/tax/workbook.test.ts
+++ b/src/modules/tax/workbook.test.ts
@@ -139,6 +139,23 @@ test('a year with nothing in it has four sheets with their tops, heads and zeros
   expect(given(0).data[7]!.some((cell) => cell?.fontWeight)).toBe(false)
 })
 
+test('each figure of a month stands under its own head', async () => {
+  const march: Month = {
+    month: 3,
+    turnover: '1.00',
+    turnoverSoFar: '2.00',
+    wages: '3.00',
+    withheld: '4.00',
+    paidOver: '5.00',
+    income: '6.00',
+    expenses: '7.00',
+    result: '8.00',
+  }
+  const sheets = await sheetsOf({ months: months.map((row) => (row.month === 3 ? march : row)) })
+  // In the order of the heads: turnover, since January, wages, withheld, paid over, income, expenses, difference.
+  expect(sheets.Months[10]).toEqual(['March', 1, 2, 3, 4, 5, 6, 7, 8])
+})
+
 test('what is hidden and what has no line yet is said on every sheet', async () => {
   const sheets = await sheetsOf({ hidden: 1, unassigned: { count: 2, rows: [] } })
   for (const rows of Object.values(sheets))
@@ -204,6 +221,8 @@ test('assets of each kind, and debts', async () => {
     ['Not given to an asset: 1200 Piutang', null, null, 4, null, 4],
     ['Total', null, null, null, null, 14],
   ])
+  // Each line of a note stands on a line of its own.
+  expect(given(2).data[8][12]).toEqual({ value: 'satu\ndua', type: String, wrap: true })
   expect(sheets.Debts.slice(7)).toEqual([
     ['2000', 'Utang', 6],
     [null, 'Total', 6],
````

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief> src/modules/tax/components/lines-form.tsx src/modules/tax/workbook.ts`.

Patch `src/modules/tax/components/lines-form.tsx`:

````diff
diff --git a/src/modules/tax/components/lines-form.tsx b/src/modules/tax/components/lines-form.tsx
index 2f56f30..e8e78b8 100644
--- a/src/modules/tax/components/lines-form.tsx
+++ b/src/modules/tax/components/lines-form.tsx
@@ -36,9 +36,10 @@ export function LinesForm({ action, taxpayer, unassigned, others }: Props) {
   const rows = [...unassigned, ...others]
   const [changed, setChanged] = useState<Record<string, string>>({})
   const [stored, setStored] = useState(rows)
-  // A choice is over once another line is stored for its account, by this form or by somebody else.
-  if (stored.some(({ id, line }) => rows.find((row) => row.id === id)?.line !== line)) {
-    const before = new Map(stored.map(({ id, line }) => [id, line]))
+  const before = new Map(stored.map(({ id, line }) => [id, line]))
+  // A choice is over once another line is stored for its account, by this form or by somebody else. An account that has
+  // come or gone since is noticed too, or a choice on it would never be over.
+  if (rows.length !== stored.length || rows.some(({ id, line }) => before.get(id) !== line)) {
     const still = rows.filter(({ id, line }) => id in changed && before.get(id) === line)
     setChanged(Object.fromEntries(still.map(({ id }) => [id, changed[id]])))
     setStored(rows)
````

Patch `src/modules/tax/workbook.ts`:

````diff
diff --git a/src/modules/tax/workbook.ts b/src/modules/tax/workbook.ts
index 7c727a0..ca50b90 100644
--- a/src/modules/tax/workbook.ts
+++ b/src/modules/tax/workbook.ts
@@ -105,6 +105,7 @@ export async function workbook(file: Figures['file'], { name, country, currency,
   const assetRow = (row: AssetRow) => {
     const record = row.of === 'asset' ? row.record : null
     const assessed = record?.assessed[year]
+    const notes = text(record?.notes)
     return [
       text(nameOf(row)),
       text(record?.group),
@@ -118,7 +119,7 @@ export async function workbook(file: Figures['file'], { name, country, currency,
       text(record?.quantity && inLocale(record.quantity)),
       text(record?.unit),
       text(record?.country && countries.of(record.country)),
-      text(record?.notes),
+      notes && { ...notes, wrap: true },
     ]
   }
   const assets = [
````

- [ ] **Step 3: Check and commit**

Run at the same time `npm test -- src/modules/tax/workbook.test.ts` and `npm run lint`, and after them, one after the other, `npx next typegen && npx tsc --noEmit` and `npm run test:e2e -- tests/e2e/tax.spec.ts`. Expected: all pass.

`git add src tests && git commit -m "fix: a line chosen for an account that came later does not stay over a newer one, and a note keeps its lines (#8)"`

- [ ] **Step 4: Prove the test that passed at once**

| Break in `workbook.ts` | Test that must fail (`src/modules/tax/workbook.test.ts`) |
|---|---|
| the values of the months come in the order of `figures.toReversed()`, the heads as they are | each figure of a month stands under its own head |
