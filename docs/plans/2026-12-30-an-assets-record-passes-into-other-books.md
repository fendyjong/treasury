# An asset's record passes into another taxpayer's books Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An asset passes from the books of one taxpayer into those of another with its history and its files; the old books keep the record as it was, read-only, and list it for the years before.

**Architecture:** A pass is one more version of the record that names both taxpayers and the day; `assets.taxpayer_id` says whose books the asset is in now. `partOf` in `src/modules/assets/assets.ts` is the one place that decides what the old books still have. The lists and the tax file ask `isHeldAt` who held the asset on 31 December.

**Tech Stack:** Next.js 16, React 19, Kysely, Postgres, next-intl, Vitest.

**Spec:** https://github.com/fendyjong/treasury/issues/93#issuecomment-8224210072 (version 5)

## Global Constraints

- The migration is `db/migrations/20261230210000_assets_passes.sql`. An applied migration is never changed.
- `passAsset` asks for no permission and says so in its comment. It has no caller but `src/modules/assets/test-support.ts`: #94 adds one.
- The old books learn nothing of what came after the pass: no later record, no later version number, no later fault, no file.
- A user sees the asset in books only with `assets.asset.view` on that taxpayer, and changes it only with `assets.asset.edit` on the taxpayer it is in now.
- The name of a taxpayer is a link only for a user who may view the assets of that taxpayer, and plain text otherwise.
- For each year an asset is listed by the books that held it on 31 December, by no others, and a pass is never shown as a sale.
- Texts come in id, en and zh, exactly as the spec has them.
- No button, and no amount is written.
- `docs/circuit/` has its lines for this issue; Task 2 corrects two of them, as amendment 2 says, and nothing else there.
- By amendment 2 an asset that the books did not hold at the end of the year is left out for every user, and what its lines hold stands under `unnamed` of the list, on every account that a cost can be on. Its types may stay as this plan narrows them.
- The repository is public: invented examples only, no real names or figures.
- The spec leaves to #88 whether the journal form of the old books still offers an asset that left. With this change it does, because `assetChoice` and `readAssets` (`src/modules/books/entries.ts`) read `assetsOf`; the sector `books` says that a line may name such an asset.
- Answered by the owner on the issue (2026-12-31): the name of the other taxpayer is shown, on both sides, to everybody who may see the asset there, and the old copy goes up to the day the pass is carried out. Both are as the spec has them.
- Spec check: 3 mismatches the code settles, 1 decisions, at fe70834
- Spec mismatch: the spec does not say when a list says "No assets yet."; the code says it when the taxpayer "has no asset at all" (src/app/(app)/books/[taxpayer]/assets/page.tsx:24), which it works out from the lists of one year (line 150), and those now leave an asset out that other books held; the plan follows the code: `assetList` gives `isEmpty` from all assets of the books.
- Spec mismatch: the spec names no change in `src/modules/assistant/tools.ts`; the code calls `nameOf` with an id and a record typed as `NamedAsset` (src/modules/assistant/tools.ts:118), which gains `passes`; the plan follows the code and narrows that type. What the assistant is sent stays the same.
- Spec mismatch: the spec names no other test of `asToday` and of asset rows; the code has both in src/modules/tax/workbook.test.ts:132 and 208; the plan follows the code.
- Spec decision: the spec has `passAsset` throw in three cases, and none is a day before the one on which the asset came into these books. An asset that came on 2025-06-01 and passed on with the day 2024-01-01 would be listed at the end of 2024 by the first books and by the third. The code below throws for such a day as well; the same day is allowed. — decided: it throws for such a day, and the same day is allowed (brainstormer, from amendment 1)

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the record and its passes, which the lists and the page read |
| 2 | 2 | the lists, the tax file and the page need `isHeldAt` and `assetOf` of Task 1 |
| 3 | 3 | the sweep of review #1, from amendment 3 |

---

### Task 1: The pass and what each of the books has of an asset

**Files:**
- Create: `db/migrations/20261230210000_assets_passes.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/assets/assets.ts`
- Modify: `src/modules/assets/test-support.ts`
- Modify: `src/modules/assistant/tools.ts`
- Test: `src/modules/assets/assets.test.ts`
- Test: `src/modules/books/entry-assets.test.ts`
- Test: `src/modules/tax/workbook.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `passAsset(trx, id, { from, to, on, by })`; `isHeldAt(asset, taxpayer, day)`; `NamedAsset` with `passes: Pass[]`; `assetsOf` that also gives assets that left; `assetOf` with `passed: { from, to, on } | null` on the asset and on each version, `from` and `to` as `{ id, name }`; `pass(asset, from, to, on, by)` in `src/modules/assets/test-support.ts`.

Both diffs were run before this plan was written: the files of this task pass with both.

- [ ] **Step 1: Apply the tests**

Save the diff outside the checkout and apply it with `git apply`.

````diff
diff --git a/src/modules/assets/assets.test.ts b/src/modules/assets/assets.test.ts
index f15fb02..ae02bf7 100644
--- a/src/modules/assets/assets.test.ts
+++ b/src/modules/assets/assets.test.ts
@@ -7,38 +7,45 @@ import {
   connectionsWait,
   signInAs,
 } from '@/modules/access/test-support'
+import { openBooks } from '@/modules/books/ledger'
 import { openBooksOfKeeper } from '@/modules/books/test-support'
 import { today } from '@/modules/books/today'
 import { sql } from 'kysely'
 import { randomBytes, randomUUID } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
+import { assetList } from './asset-list'
 import {
   assetOf,
   assetsOf,
   checkChain,
+  isHeldAt,
   labelOf,
   numberFormat,
   ownerOf,
   ownersToView,
+  passAsset,
   readRecord,
   saveAsset,
   textFields,
 } from './assets'
-import { makeAsset, tamper } from './test-support'
+import { assetFiles } from './files-owner'
+import { makeAsset, pass, tamper } from './test-support'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
 vi.mock('next/navigation', () => import('@/modules/access/test-support'))
 vi.mock('next-intl/server', () => import('@/i18n/test-support'))
 
 let household: string
+let elsewhere: string
 let keeper: string
+let owner: string
 let other: string
 let taxpayer: string
 let asset: string
 
 beforeEach(async () => {
   vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
-  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
+  ;({ household, elsewhere, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
   asset = await makeAsset(taxpayer, keeper)
 })
 afterEach(() => {
@@ -300,8 +307,8 @@ test('an asset without a version that can be read is shown last, by its id, and
   const good = await makeAsset(taxpayer, keeper, { name: 'Zebra' })
   await tamper(sql`update asset_versions set data = 'x' where ${of(1)}`)
   expect(await assetsOf(taxpayer)).toEqual([
-    { id: good, record: expect.objectContaining({ name: 'Zebra' }) as object },
-    { id: asset, record: null },
+    { id: good, record: expect.objectContaining({ name: 'Zebra' }) as object, passes: [] },
+    { id: asset, record: null, passes: [] },
   ])
   expect(await save(1, { notes: 'b' })).toEqual(denied)
   await tamper(sql`delete from asset_versions where ${of(1)}`)
@@ -366,3 +373,261 @@ test('a stored number is written as it can be typed', () => {
   expect(numberFormat('zh')('1.5')).toBe('1.5')
   expect(numberFormat('id')('')).toBe('')
 })
+
+const ON = '2025-01-01'
+/** The books of a taxpayer in another household, whose keeper is `owner`. */
+const newBooks = (name = 'Warung Contoh') => addTaxpayerOf(owner, elsewhere, name)
+/** Signs in a user of a third household who has only these rights on these taxpayers. */
+async function signInWith(taxpayers: string[], ...actions: string[]) {
+  const user = await addUser(await addHousehold())
+  for (const taxpayer_id of taxpayers) await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id }, actions)
+  await signInAs(user)
+  return user
+}
+/** What the signed-in user gets of the asset in the books of a taxpayer: its versions and their notes, newest first. */
+async function seenIn(of: string) {
+  const found = await assetOf(of, asset)
+  return found && found.versions.map(({ version, record, passed }) => [version, record?.notes, passed && 'pass'])
+}
+
+test('a pass is a version that repeats the record, and the history goes along whole', async () => {
+  await saveThree()
+  const to = await newBooks()
+  await pass(asset, taxpayer, to, ON, keeper)
+  const stored = await rows()
+  const { data, ...last } = stored[3]
+  expect(JSON.parse(data)).toEqual({
+    ...(JSON.parse(stored[2].data) as object),
+    passed: { from: taxpayer, to, on: ON },
+  })
+  expect(last).toMatchObject({ saved_by: keeper, previous: stored[2].fingerprint, passed_from: taxpayer })
+  expect(stored.slice(0, 3).map(({ passed_from }) => passed_from)).toEqual([null, null, null])
+  expect(await checkChain(asset)).toBeNull()
+
+  await signInWith([taxpayer, to], 'assets.asset.view', 'assets.asset.edit')
+  expect(await save(4, { notes: 'd' })).toEqual({ ok: true })
+  expect(await checkChain(asset)).toBeNull()
+  const [from, into] = [
+    { id: taxpayer, name: 'Toko Contoh' },
+    { id: to, name: 'Warung Contoh' },
+  ]
+  const live = (await assetOf(to, asset))!
+  expect(live).toMatchObject({ version: 5, broken: null, passed: null, record: { notes: 'd' } })
+  expect(live.versions[1].passed).toEqual({ from, to: into, on: ON })
+  expect(await seenIn(to)).toEqual([[5, 'd', null], [4, 'c', 'pass'], [3, 'c', null], [2, 'b', null], [1, 'a', null]]) // prettier-ignore
+
+  // The old books have what was there before, and do not tell of the version after the pass.
+  const left = (await assetOf(taxpayer, asset))!
+  expect(left).toMatchObject({ version: 3, broken: null, record: { notes: 'c' } })
+  expect(left.passed).toEqual({ from, to: into, on: ON })
+  expect(await seenIn(taxpayer)).toEqual([[3, 'c', null], [2, 'b', null], [1, 'a', null]]) // prettier-ignore
+  const passes = [{ from: taxpayer, to, on: ON }]
+  const listedThere = (await assetsOf(taxpayer)).find(({ id }) => id === asset)
+  expect(listedThere).toMatchObject({ record: { notes: 'c' }, passes })
+  expect(await assetsOf(to)).toMatchObject([{ id: asset, record: { notes: 'd' }, passes }])
+})
+
+test('of the old books, the new ones, both and none, each user sees and changes only their part', async () => {
+  await saveThree()
+  const to = await newBooks()
+  await openBooks(to, 'IDR')
+  await pass(asset, taxpayer, to, ON, keeper)
+  await signInAs(owner)
+  expect(await save(4, { name: 'Rahasia', notes: 'd' })).toEqual({ ok: true })
+  // A fault that comes after the pass is not told to the old books either.
+  await tamper(sql`update asset_versions set saved_by = ${other} where ${of(5)}`)
+  expect(await checkChain(asset)).toBe(5)
+
+  const all = ['assets.asset.view', 'assets.asset.edit', 'books.report.view', 'books.entry.view']
+  const seen = async () => ({
+    old: await seenIn(taxpayer),
+    new: (await seenIn(to))?.length ?? null,
+    listed: [await assetsOf(taxpayer), await assetsOf(to)].map((some) => some.some(({ id }) => id === asset)),
+    files: [await assetFiles.mayView(asset), await assetFiles.mayChange(asset)],
+  })
+  const before = [[3, 'c', null], [2, 'b', null], [1, 'a', null]] // prettier-ignore
+
+  await signInWith([], ...all)
+  expect(await seen()).toEqual({ old: null, new: null, listed: [false, false], files: [false, false] })
+  expect(await save(5, { notes: 'x' })).toEqual(denied)
+
+  await signInWith([taxpayer], ...all)
+  expect(await seen()).toEqual({ old: before, new: null, listed: [true, false], files: [false, false] })
+  for (const version of [3, 4, 5]) expect(await save(version, { notes: 'x' })).toEqual(denied)
+  const years = ['2024', '2025'].map((year) => assetList(taxpayer, year))
+  const told = JSON.stringify([await assetOf(taxpayer, asset), await assetsOf(taxpayer), await Promise.all(years)])
+  expect(told).toContain('"notes":"c"')
+  for (const secret of ['Rahasia', '"notes":"d"', '"version":4', '"version":5', '"broken":5'])
+    expect(told).not.toContain(secret)
+
+  await signInWith([to], ...all)
+  expect(await seen()).toEqual({ old: null, new: 5, listed: [false, true], files: [true, true] })
+  expect(await assetOf(to, asset)).toMatchObject({ broken: 5, record: { name: 'Rahasia' } })
+  expect(await save(5, { notes: 'e' })).toEqual({ ok: true })
+
+  await signInWith([taxpayer, to], ...all)
+  expect(await seen()).toEqual({ old: before, new: 6, listed: [true, true], files: [true, true] })
+})
+
+test('the right to change the old books alone saves before the pass and not after it', async () => {
+  const to = await newBooks()
+  const user = await signInWith([taxpayer], 'assets.asset.view', 'assets.asset.edit')
+  expect(await save(1, { notes: 'b' })).toEqual({ ok: true })
+  await pass(asset, taxpayer, to, ON, user)
+  expect(await save(2, { notes: 'c' })).toEqual(denied)
+  expect(await save(3, { notes: 'c' })).toEqual(denied)
+  expect(await rows()).toHaveLength(3)
+})
+
+test('a save that waited while the asset passed is denied, also to who may change both books', async () => {
+  const to = await newBooks()
+  await signInWith([taxpayer, to], 'assets.asset.view', 'assets.asset.edit')
+  const saving = await db.transaction().execute(async (trx) => {
+    await passAsset(trx, asset, { from: taxpayer, to, on: ON, by: keeper })
+    // Based on the version the pass makes, so that it is not merely stale.
+    const late = save(2, { notes: 'late' })
+    await connectionsWait(1)
+    return { late }
+  })
+  expect(await saving.late).toEqual(denied)
+  expect(await rows()).toHaveLength(2)
+  expect(await save(2, { notes: 'later' })).toEqual({ ok: true })
+})
+
+test('an asset that passes on, and one that comes back', async () => {
+  const [second, third] = [await newBooks(), await newBooks('Kios Contoh')]
+  await signInWith([taxpayer, second, third], 'assets.asset.view', 'assets.asset.edit')
+  await pass(asset, taxpayer, second, '2025-01-01', keeper)
+  await save(2, { notes: 'second' })
+  await pass(asset, second, third, '2026-01-01', owner)
+  await save(4, { notes: 'third' })
+  const goesTo = async (of: string) => (await assetOf(of, asset))!.passed?.to.name
+  expect(await Promise.all([taxpayer, second, third].map(goesTo))).toEqual(['Warung Contoh', 'Kios Contoh', undefined])
+  expect(await seenIn(taxpayer)).toEqual([[1, null, null]])
+  expect(await seenIn(second)).toEqual([[3, 'second', null], [2, null, 'pass'], [1, null, null]]) // prettier-ignore
+  expect(await seenIn(third)).toHaveLength(5)
+
+  await pass(asset, third, taxpayer, '2027-01-01', owner)
+  await save(6, { notes: 'back' })
+  expect(await checkChain(asset)).toBeNull()
+  expect(await assetOf(taxpayer, asset)).toMatchObject({ version: 7, passed: null, record: { notes: 'back' } })
+  expect(await seenIn(taxpayer)).toHaveLength(7)
+  // The others learn nothing of the way back.
+  expect(await seenIn(second)).toHaveLength(3)
+  expect(await seenIn(third)).toHaveLength(5)
+  const passesOf = async (of: string) => (await assetsOf(of)).map(({ passes }) => passes.map(({ on }) => on))
+  expect(await passesOf(taxpayer)).toEqual([['2025-01-01', '2026-01-01', '2027-01-01']])
+  expect(await passesOf(second)).toEqual([['2025-01-01', '2026-01-01']])
+  expect(await passesOf(third)).toEqual([['2025-01-01', '2026-01-01', '2027-01-01']])
+
+  // Away once more: these books keep what they had until the last time.
+  await pass(asset, taxpayer, second, '2028-01-01', keeper)
+  expect(await assetOf(taxpayer, asset)).toMatchObject({ version: 7, passed: { on: '2028-01-01' } })
+})
+
+test('an asset does not pass from books it is not in, into its own, on no day, or before it came', async () => {
+  const [second, third] = [await newBooks(), await newBooks('Kios Contoh')]
+  const refused = async (...[from, to, on]: string[]) => expect(pass(asset, from, to, on, keeper)).rejects.toThrow()
+  await refused(second, third, ON)
+  await refused(taxpayer, taxpayer, ON)
+  await refused(taxpayer, second, '2025-02-30')
+  await expect(pass(randomUUID(), taxpayer, second, ON, keeper)).rejects.toThrow('not in these books')
+  await pass(asset, taxpayer, second, ON, keeper)
+  await refused(taxpayer, second, ON)
+  await refused(second, third, '2024-12-31')
+  expect(await rows()).toHaveLength(2)
+  await pass(asset, second, third, ON, owner)
+  expect(await rows()).toHaveLength(3)
+})
+
+test('an unreadable record and an asset without a version pass too, and stay unreadable', async () => {
+  const to = await newBooks()
+  await signInWith([taxpayer, to], 'assets.asset.view', 'assets.asset.edit')
+  await tamper(sql`update asset_versions set data = 'x' where ${of(1)}`)
+  await pass(asset, taxpayer, to, ON, keeper)
+  const passed = { from: taxpayer, to, on: ON }
+  expect(JSON.parse((await rows())[1].data)).toEqual({ passed, broken: 1 })
+  expect(await assetOf(to, asset)).toMatchObject({ version: 2, record: null, broken: 1, passed: null })
+  expect(await assetOf(taxpayer, asset)).toMatchObject({ version: 1, record: null, broken: 1, passed: { on: ON } })
+
+  asset = await makeAsset(taxpayer, keeper)
+  await tamper(sql`delete from asset_versions where ${of(1)}`)
+  await pass(asset, taxpayer, to, ON, keeper)
+  const stored = await rows()
+  expect(stored).toMatchObject([{ version: 2, previous: null, passed_from: taxpayer }])
+  expect(JSON.parse(stored[0].data)).toEqual({ passed, broken: 1 })
+  expect(await assetOf(to, asset)).toMatchObject({ version: 2, record: null, broken: 1, versions: [{ version: 2 }] })
+  expect(await assetOf(taxpayer, asset)).toMatchObject({ version: 1, record: null, broken: 1, versions: [] })
+})
+
+test.each(faults)('after %s a pass goes on and does not cover it up', async (_, statements, fault) => {
+  taxpayerOfOther = await addTaxpayerOf(keeper, household, 'Kios Contoh')
+  await saveThree()
+  await tamper(...statements())
+  const { taxpayer_id } = await db.selectFrom('assets').selectAll().where('id', '=', asset).executeTakeFirstOrThrow()
+  const to = await newBooks()
+  await pass(asset, taxpayer_id, to, ON, keeper)
+  expect(await checkChain(asset)).toBe(fault)
+  await signInWith([taxpayer_id, to], 'assets.asset.view')
+  expect(await assetOf(taxpayer_id, asset)).toMatchObject({ broken: fault })
+  expect(await assetOf(to, asset)).toMatchObject({ broken: fault })
+})
+
+test('a pass that is taken out or changed in the database shows as a fault, and the old books do not list it', async () => {
+  const [to, third] = [await newBooks(), await newBooks('Kios Contoh')]
+  await signInWith([taxpayer, to, third], 'assets.asset.view')
+  // Whether the old books still list it: only the last one leaves their pass as it was.
+  const changes: [() => ReturnType<typeof sql>, number, boolean][] = [
+    [() => sql`update asset_versions set passed_from = null where ${of(2)}`, 2, false],
+    [() => sql`update asset_versions set passed_from = ${third} where ${of(2)}`, 2, false],
+    [() => sql`update asset_versions set data = replace(data, ${taxpayer}, ${third}) where ${of(2)}`, 2, false],
+    [() => sql`delete from asset_versions where ${of(2)}`, 2, false],
+    [() => sql`update asset_versions set passed_from = ${third} where ${of(1)}`, 1, true],
+  ]
+  for (const [statement, fault, isListed] of changes) {
+    asset = await makeAsset(taxpayer, keeper)
+    await pass(asset, taxpayer, to, ON, keeper)
+    expect(await assetOf(taxpayer, asset)).not.toBeNull()
+    await tamper(statement())
+    expect(await assetOf(to, asset)).toMatchObject({ broken: fault })
+    expect((await assetOf(taxpayer, asset)) !== null).toBe(isListed)
+    expect((await assetsOf(taxpayer)).some(({ id }) => id === asset)).toBe(isListed)
+    expect(await assetOf(third, asset)).toBeNull()
+    expect(await assetsOf(third)).toEqual([])
+  }
+})
+
+test('a stored pass that is not two ids and a day is no record', async () => {
+  await saveThree()
+  for (const passed of ['x', {}, { from: taxpayer, to: 'x', on: ON }, { from: taxpayer, to: taxpayer, on: 'x' }]) {
+    await tamper(sql`update asset_versions set data = ${JSON.stringify({ ...base, passed })} where ${of(3)}`)
+    expect(await assetOf(taxpayer, asset)).toMatchObject({ broken: 3, record: { notes: 'b' } })
+  }
+})
+
+test.each([
+  ['a', '2024-12-31', true],
+  ['a', '2025-01-01', false],
+  ['a', '2025-01-02', false],
+  ['b', '2024-12-31', false],
+  ['b', '2025-01-01', true],
+  ['b', '2026-05-31', true],
+  ['b', '2026-06-01', false],
+  ['a', '2026-06-01', true],
+  ['c', '2025-01-01', false],
+])('the books %s at the end of %s held an asset that went from a to b and back: %s', (books, at, isHeld) => {
+  const passes = [
+    { from: 'a', to: 'b', on: '2025-01-01' },
+    { from: 'b', to: 'a', on: '2026-06-01' },
+  ]
+  expect(isHeldAt({ passes }, books, at)).toBe(isHeld)
+})
+
+test('of two passes on one day the later one counts, and without a pass the asset was always there', () => {
+  const passes = [
+    { from: 'a', to: 'b', on: ON },
+    { from: 'b', to: 'c', on: ON },
+  ]
+  expect(['a', 'b', 'c'].map((books) => isHeldAt({ passes }, books, ON))).toEqual([false, false, true])
+  expect(isHeldAt({ passes: [] }, 'a', '1900-12-31')).toBe(true)
+})
diff --git a/src/modules/assets/test-support.ts b/src/modules/assets/test-support.ts
index f1e6272..4e7b66a 100644
--- a/src/modules/assets/test-support.ts
+++ b/src/modules/assets/test-support.ts
@@ -1,7 +1,7 @@
 // Only for tests, beside the ones of `access` and `books`.
 import { db } from '@/db/client'
 import { sql } from 'kysely'
-import { addAsset, readRecord } from './assets'
+import { addAsset, passAsset, readRecord } from './assets'
 
 /** Stores an asset without asking and without an entry. */
 export async function makeAsset(taxpayer: string, user: string, more: Record<string, unknown> = {}) {
@@ -10,6 +10,10 @@ export async function makeAsset(taxpayer: string, user: string, more: Record<str
   return db.transaction().execute((trx) => addAsset(trx, taxpayer, user, read.record))
 }
 
+/** Passes an asset without asking and without an entry. */
+export const pass = (asset: string, from: string, to: string, on: string, by: string) =>
+  db.transaction().execute((trx) => passAsset(trx, asset, { from, to, on, by }))
+
 /** Runs statements on the history as somebody could who has the database: the trigger is off meanwhile. */
 export async function tamper(...statements: ReturnType<typeof sql>[]) {
   await sql`alter table asset_versions disable trigger asset_versions_kept`.execute(db)
diff --git a/src/modules/books/entry-assets.test.ts b/src/modules/books/entry-assets.test.ts
index a9047f0..821aba2 100644
--- a/src/modules/books/entry-assets.test.ts
+++ b/src/modules/books/entry-assets.test.ts
@@ -1,13 +1,14 @@
 import { db } from '@/db/client'
 import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
 import { assetsOf, saveAsset } from '@/modules/assets/assets'
-import { makeAsset } from '@/modules/assets/test-support'
+import { makeAsset, pass } from '@/modules/assets/test-support'
 import { getTranslations } from 'next-intl/server'
 import { refresh } from 'next/cache'
 import { randomBytes, randomUUID } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import * as actions from './actions'
 import { assetChoice, cancelEntry, entryOf, saveEntry, type EntryFields } from './entries'
+import { openBooks } from './ledger'
 import { accountId, enterWith, fieldsWith, openBooksOfKeeper, type Lines } from './test-support'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
@@ -250,3 +251,14 @@ test('the form of the browser says it with one field for each line', async () =>
   expect(await send({ entry: [entry], version: ['3'], position: ['0', '1'], asset: ['', ''] })).toEqual({ ok: true })
   expect(await kept(entry)).toEqual([null, null])
 })
+
+test('a line may name an asset that left the books, and in other books only once it is there', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  await openBooks(to, 'IDR')
+  const there = async () => saveEntry(await fieldsWith(to, '2026-01-01', purchase(asset)))
+  expect(await there()).toEqual(denied)
+  await pass(asset, taxpayer, to, '2026-01-01', keeper)
+  // The line that takes its cost off.
+  expect(await save([['1000', 5], ['1500', -5, asset]])).toMatchObject({ ok: true }) // prettier-ignore
+  expect(await there()).toMatchObject({ ok: true })
+})
diff --git a/src/modules/tax/workbook.test.ts b/src/modules/tax/workbook.test.ts
index 9da218e..7f11a23 100644
--- a/src/modules/tax/workbook.test.ts
+++ b/src/modules/tax/workbook.test.ts
@@ -205,8 +205,8 @@ test('assets of each kind, and debts', async () => {
     assets: {
       rows: [
         { of: 'cash', account: account('1000', 'Kas', 'asset'), cost: '7.00', amount: '7.00' },
-        { of: 'asset', id: 'a', record, cost: '100.00', amount: '0.00', sold: '2026' },
-        { of: 'asset', id: 'b', record: null, cost: '3.00', amount: '3.00' },
+        { of: 'asset', id: 'a', record, passes: [], cost: '100.00', amount: '0.00', sold: '2026' },
+        { of: 'asset', id: 'b', record: null, passes: [], cost: '3.00', amount: '3.00' },
         { of: 'rest', account: account('1200', 'Piutang', 'asset'), cost: '4.00', amount: '4.00' },
       ],
       total: '14.00',
````

- [ ] **Step 2: See them fail**

Run: `bash scripts/with-env.sh npx vitest run src/modules/assets/assets.test.ts src/modules/books/entry-assets.test.ts`
Expected: FAIL, among others with `passAsset is not a function` and `isHeldAt is not a function`, and the comparison of `assetsOf` for want of `passes`.

- [ ] **Step 3: Apply the migration and the code**

````diff
diff --git a/db/migrations/20261230210000_assets_passes.sql b/db/migrations/20261230210000_assets_passes.sql
new file mode 100644
index 0000000..8e7787c
--- /dev/null
+++ b/db/migrations/20261230210000_assets_passes.sql
@@ -0,0 +1,4 @@
+-- Whose books the asset left with this version; null for a version that is no pass. The record itself says so too.
+alter table asset_versions add column passed_from uuid null references taxpayers;
+
+create index asset_versions_passed_from on asset_versions (passed_from) where passed_from is not null;
diff --git a/src/db/types.ts b/src/db/types.ts
index 2c01f37..4792ec0 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -101,6 +101,7 @@ export interface AssetVersions {
   asset_id: string
   data: string
   fingerprint: Buffer
+  passed_from: string | null
   previous: Buffer | null
   saved_at: Timestamp
   saved_by: string
diff --git a/src/modules/assets/assets.ts b/src/modules/assets/assets.ts
index 0d99bdc..856bd76 100644
--- a/src/modules/assets/assets.ts
+++ b/src/modules/assets/assets.ts
@@ -111,10 +111,25 @@ function parsed(data: string) {
   }
 }
 
-/** The record of a stored version, or null when it is not one that a save could have written. */
+/** An asset that went from the books of one taxpayer into those of another; `on` is its first day in the new ones. */
+export type Pass = { from: string; to: string; on: string }
+
+function readPass(raw: Record<string, unknown> | null): Pass | null {
+  if (!isObject(raw?.passed)) return null
+  const { from, to, on } = raw.passed
+  if (typeof from !== 'string' || typeof to !== 'string' || !isId(from) || !isId(to) || !isDay(on)) return null
+  return { from, to, on }
+}
+
+/** The pass that a stored version is, or null. */
+const passOf = (data: string) => readPass(parsed(data))
+const passesIn = (versions: { data: string }[]) => versions.flatMap(({ data }) => passOf(data) ?? [])
+
+/** The record of a stored version, or null when it is not one that a save or a pass could have written. */
 function recordOf(data: string): AssetRecord | null {
   const raw = parsed(data)
   if (!raw || (raw.broken !== undefined && !isVersion(raw.broken))) return null
+  if (raw.passed !== undefined && !readPass(raw)) return null
   const read = readRecord(raw)
   return read.ok ? read.record : null
 }
@@ -127,6 +142,8 @@ type Version = {
   saved_by: string
   saved_at: Date
   previous: Buffer | null
+  /** Whose books the asset left with this version; null when it is no pass. */
+  passed_from: string | null
   fingerprint: Buffer
 }
 type Asset = { id: string; taxpayer_id: string; current_version: number; seal: Buffer }
@@ -134,6 +151,7 @@ type Asset = { id: string; taxpayer_id: string; current_version: number; seal: B
 const hmac = (...lines: (string | number)[]) =>
   createHmac('sha256', keyFor('asset-history')).update(lines.join('\n')).digest()
 
+// `passed_from` is not in it, because `data` says the same: `faultOf` compares the two.
 const fingerprintOf = (asset: string, { previous, version, saved_by, saved_at, data }: Omit<Version, 'fingerprint'>) =>
   hmac(previous?.toString('hex') ?? '', asset, version, saved_by, saved_at.toISOString(), data)
 
@@ -148,6 +166,7 @@ async function stored(on: Pick<Transaction<DB>, 'selectFrom'>, id: string) {
     .leftJoin('users', 'users.id', 'saved_by')
     .select(['assets.id', 'taxpayer_id', 'current_version', 'seal'])
     .select(['version', 'data', 'saved_by', 'saved_at', 'previous', 'fingerprint', 'display_name as savedBy'])
+    .select('passed_from')
     .where('assets.id', '=', id)
     .orderBy('version')
     .execute()
@@ -168,6 +187,7 @@ function faultOf({ asset, versions }: { asset: Asset; versions: Version[] }): nu
       row.version === next &&
       next <= asset.current_version &&
       (last ? row.previous?.equals(last) : row.previous === null) &&
+      row.passed_from === (passOf(row.data)?.from ?? null) &&
       row.fingerprint.equals(fingerprintOf(asset.id, row))
     if (!fits) break
     last = row.fingerprint
@@ -194,7 +214,11 @@ async function addVersion(trx: Transaction<DB>, asset: Omit<Asset, 'seal'>, row:
   await trx
     .insertInto('assets')
     .values({ ...asset, seal })
-    .onConflict((conflict) => conflict.column('id').doUpdateSet({ current_version: asset.current_version, seal }))
+    .onConflict((conflict) =>
+      conflict
+        .column('id')
+        .doUpdateSet({ taxpayer_id: asset.taxpayer_id, current_version: asset.current_version, seal })
+    )
     .execute()
   await trx
     .insertInto('asset_versions')
@@ -202,14 +226,67 @@ async function addVersion(trx: Transaction<DB>, asset: Omit<Asset, 'seal'>, row:
     .execute()
 }
 
+type Found = NonNullable<Awaited<ReturnType<typeof stored>>>
+
+/** Waits until nobody else changes the asset, and keeps others waiting until the transaction ends. */
+async function lockAsset(trx: Transaction<DB>, id: string) {
+  await trx.selectFrom('assets').select('id').where('id', '=', id).forUpdate().execute()
+  return stored(trx, id)
+}
+
+/** Adds the version after the last one, to an asset that is locked. With a pass the asset goes into its new books. */
+async function addNext(
+  trx: Transaction<DB>,
+  found: Found,
+  saved_by: string,
+  record: AssetRecord | null,
+  passed?: Pass
+) {
+  const { asset, versions } = found
+  const last = versions.at(-1)
+  const version = Math.max(asset.current_version, last?.version ?? 0) + 1
+  // Neither a save nor a pass may cover up what does not fit.
+  const broken = faultOf(found)
+  const data = JSON.stringify({ ...record, ...(passed && { passed }), ...(broken !== null && { broken }) })
+  await addVersion(
+    trx,
+    { id: asset.id, taxpayer_id: passed?.to ?? asset.taxpayer_id, current_version: version },
+    {
+      version,
+      data,
+      saved_by,
+      saved_at: new Date(),
+      previous: last?.fingerprint ?? null,
+      passed_from: passed?.from ?? null,
+    }
+  )
+}
+
 /** Makes an asset inside the transaction of the entry that names it. The caller has asked for `assets.asset.create`. */
 export async function addAsset(trx: Transaction<DB>, taxpayer_id: string, saved_by: string, record: AssetRecord) {
   const id = randomUUID()
-  const row = { version: 1, data: JSON.stringify(record), saved_by, saved_at: new Date(), previous: null }
+  const data = JSON.stringify(record)
+  const row = { version: 1, data, saved_by, saved_at: new Date(), previous: null, passed_from: null }
   await addVersion(trx, { id, taxpayer_id, current_version: 1 }, row)
   return id
 }
 
+/**
+ * Passes an asset with its history and its files into the books of another taxpayer. It asks for no permission: the
+ * caller has asked, and in the same transaction books the lines that move the cost, dated `on` in both books and each
+ * naming the asset.
+ */
+export async function passAsset(trx: Transaction<DB>, id: string, { by, ...passed }: Pass & { by: string }) {
+  const found = await lockAsset(trx, id)
+  if (found?.asset.taxpayer_id !== passed.from) throw new Error('the asset is not in these books')
+  if (passed.to === passed.from) throw new Error('the asset is in these books already')
+  if (!isDay(passed.on)) throw new Error('no day')
+  // Otherwise two books could each hold the asset at the end of one year, or neither.
+  const last = passesIn(found.versions).at(-1)
+  if (last && passed.on < last.on) throw new Error('the asset came into these books later')
+  await addNext(trx, found, by, newest(found.versions), passed)
+}
+
 export type AssetAnswer =
   { ok: true } | { ok: false; error: 'denied' | 'asset.stale' | 'asset.invalid'; field?: AssetField }
 
@@ -221,9 +298,10 @@ export async function saveAsset(id: string, basedOn: number, fields: Record<stri
   const day = today((await householdOf(taxpayer)).zone)
 
   return db.transaction().execute(async (trx) => {
-    await trx.selectFrom('assets').select('id').where('id', '=', id).forUpdate().execute()
-    const found = (await stored(trx, id))!
+    const found = (await lockAsset(trx, id))!
     const { asset, versions } = found
+    // It passed into other books meanwhile, and nobody asked whether the user may change it there.
+    if (asset.taxpayer_id !== taxpayer) return { ok: false, error: 'denied' }
     const shown = newest(versions)
     if (!shown) return { ok: false, error: 'denied' }
     if (asset.current_version !== basedOn) return { ok: false, error: 'asset.stale' }
@@ -231,13 +309,7 @@ export async function saveAsset(id: string, basedOn: number, fields: Record<stri
     if (!read.ok) return { ok: false, error: 'asset.invalid', field: read.field }
     if (JSON.stringify(read.record) === JSON.stringify(shown)) return { ok: true }
 
-    const last = versions.at(-1)!
-    const version = Math.max(asset.current_version, last.version) + 1
-    // A save must not cover up what does not fit.
-    const broken = faultOf(found)
-    const data = JSON.stringify({ ...read.record, ...(broken !== null && { broken }) })
-    const row = { version, data, saved_by: user.id, saved_at: new Date(), previous: last.fingerprint }
-    await addVersion(trx, { id, taxpayer_id: asset.taxpayer_id, current_version: version }, row)
+    await addNext(trx, found, user.id, read.record)
     return { ok: true }
   })
 }
@@ -273,53 +345,112 @@ export async function ownersToView() {
   return owners.flatMap(({ id, owner }) => (owner ? [{ id, ...owner }] : []))
 }
 
-export type NamedAsset = { id: string; record: AssetRecord | null }
+/** `passes` are those the asset made, oldest first, up to and with the last one out of the books it is asked for. */
+export type NamedAsset = { id: string; record: AssetRecord | null; passes: Pass[] }
 
-/** The assets of a taxpayer by name and year, those that cannot be read last; none for a user who may not view them. */
+/**
+ * What the books of a taxpayer have of an asset: every version while it is in them, and else the versions before its last
+ * pass out of them, with that pass as `out`. Null when it never was in them.
+ */
+function partOf<V extends Pick<Version, 'data' | 'passed_from'>>(taxpayer: string, holder: string, versions: V[]) {
+  if (holder === taxpayer) return { own: versions, out: null }
+  const last = versions.findLastIndex(
+    ({ data, passed_from }) => passed_from === taxpayer && passOf(data)?.from === taxpayer
+  )
+  return last < 0 ? null : { own: versions.slice(0, last), out: versions[last] }
+}
+
+/** Whether an asset was in the books of a taxpayer at the end of a day. The asset comes from `assetsOf` of that one. */
+export function isHeldAt({ passes }: Pick<NamedAsset, 'passes'>, taxpayer: string, day: string) {
+  if (passes.length === 0) return true
+  return (passes.findLast(({ on }) => on <= day)?.to ?? passes[0].from) === taxpayer
+}
+
+/**
+ * The assets that are or were in the books of a taxpayer by name and year, those that cannot be read last; none for a
+ * user who may not view them. One that left is as these books last had it.
+ */
 export async function assetsOf(taxpayer: string): Promise<NamedAsset[]> {
   if (!(await mayView(taxpayer))) return []
   const rows = await db
     .selectFrom('assets')
     .leftJoin('asset_versions', 'asset_id', 'assets.id')
-    .select(['assets.id', 'data'])
-    .where('taxpayer_id', '=', taxpayer)
+    .select(['assets.id', 'taxpayer_id', 'data', 'passed_from'])
+    .where((where) =>
+      where.or([
+        where('taxpayer_id', '=', taxpayer),
+        where(
+          'assets.id',
+          'in',
+          where.selectFrom('asset_versions').select('asset_id').where('passed_from', '=', taxpayer)
+        ),
+      ])
+    )
     .orderBy('version')
     .execute()
   return [...Map.groupBy(rows, ({ id }) => id)]
-    .map(([id, own]) => ({ id, record: newest(own.flatMap(({ data }) => (data === null ? [] : [{ data }]))) }))
+    .flatMap(([id, all]) => {
+      const versions = all.flatMap(({ data, passed_from }) => (data === null ? [] : [{ data, passed_from }]))
+      const part = partOf(taxpayer, all[0].taxpayer_id, versions)
+      if (!part) return []
+      const { own, out } = part
+      return [{ id, record: newest(own), passes: passesIn(out ? [...own, out] : own) }]
+    })
     .sort(({ id, record }, { id: otherId, record: other }) => {
       if (!record || !other) return Number(!record) - Number(!other) || id.localeCompare(otherId)
       return record.name.localeCompare(other.name) || record.year.localeCompare(other.year) || id.localeCompare(otherId)
     })
 }
 
-/** An asset with its history, newest version first; null when it is not this taxpayer's or the user may not view it. */
+/**
+ * An asset with its history, newest version first; null when it never was in this taxpayer's books or the user may not
+ * view them. Of one that left, these books have what was there before, and nothing says what came after.
+ */
 export async function assetOf(taxpayer: string, id: string) {
   if (!isId(id) || !(await mayView(taxpayer))) return null
   const found = await stored(db, id)
-  if (!found || found.asset.taxpayer_id !== taxpayer) return null
-  const { asset, versions } = found
-  const records = new Map(versions.map(({ version, data }) => [version, recordOf(data)]))
+  const part = found && partOf(taxpayer, found.asset.taxpayer_id, found.versions)
+  if (!part) return null
+  const { own, out } = part
+  const records = new Map(own.map(({ version, data }) => [version, recordOf(data)]))
+  const nameOf = await namesOf(passesIn(out ? [...own, out] : own).flatMap(({ from, to }) => [from, to]))
+  const shown = (pass: Pass | null) => pass && { from: nameOf(pass.from), to: nameOf(pass.to), on: pass.on }
+  const fault = faultOf(found)
   return {
     id,
-    version: asset.current_version,
-    record: newest(versions),
+    version: out ? (own.at(-1)?.version ?? out.version - 1) : found.asset.current_version,
+    record: newest(own),
     /** The first version that does not fit, or null. */
-    broken: faultOf(found),
-    versions: versions
-      .map(({ version, savedBy, saved_at }) => ({
+    broken: fault !== null && out && fault > out.version ? null : fault,
+    /** Into whose books it went and when; null while it is in these. */
+    passed: out && shown(passOf(out.data)),
+    versions: own
+      .map(({ version, savedBy, saved_at, data }) => ({
         version,
         savedBy,
         at: saved_at,
         record: records.get(version) ?? null,
         before: records.get(version - 1) ?? null,
+        passed: shown(passOf(data)),
       }))
       .reverse(),
   }
 }
 
+/** What gives a taxpayer by its id with its name, which is the id where there is no such taxpayer. */
+async function namesOf(ids: string[]) {
+  const found = ids.length
+    ? await db.selectFrom('taxpayers').select(['id', 'name']).where('id', 'in', ids).execute()
+    : []
+  const names = new Map(found.map(({ id, name }) => [id, name]))
+  return (id: string) => ({ id, name: names.get(id) ?? id })
+}
+
 /** How an asset is named where nothing else tells it from another one. `t` is the screen text `assets`. */
-export function labelOf({ id, record }: NamedAsset, t: (key: 'unreadable', values: { id: string }) => string) {
+export function labelOf(
+  { id, record }: Pick<NamedAsset, 'id' | 'record'>,
+  t: (key: 'unreadable', values: { id: string }) => string
+) {
   if (!record) return t('unreadable', { id })
   return `${record.name} (${[record.year, record.documentNumber].filter(Boolean).join(', ')})`
 }
diff --git a/src/modules/assistant/tools.ts b/src/modules/assistant/tools.ts
index 1365131..392cf17 100644
--- a/src/modules/assistant/tools.ts
+++ b/src/modules/assistant/tools.ts
@@ -115,7 +115,7 @@ async function figuresOf(report: Report, taxpayer: string, dates: ReportDates) {
   return { from, to, start, sections: groups.map(sectionOf), netChange, end }
 }
 
-const nameOf = ({ record }: NamedAsset) => record?.name ?? null
+const nameOf = ({ record }: Pick<NamedAsset, 'id' | 'record'>) => record?.name ?? null
 
 const documentsIn = ({ name, side, documents }: Part) => ({
   name,
````

- [ ] **Step 4: Make the types anew, and see the same file**

Run: `npm run db:types && git diff --stat src/db/types.ts`
Expected: one added line, `passed_from: string | null`.

- [ ] **Step 5: See the tests pass**

Run: `bash scripts/with-env.sh npx vitest run src/modules/assets src/modules/books/entry-assets.test.ts src/modules/tax src/modules/files src/modules/assistant/tools.test.ts`, and beside it `npm run typecheck` and `npm run lint`.
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add db/migrations src/db/types.ts src/modules
git commit -m "feat: an asset's record passes into another taxpayer's books (#93)"
```

- [ ] **Step 7: See that the tests hold the access rules**

Make each change alone in `src/modules/assets/assets.ts`, save `git diff` and the failing test's name and message into the report, and take the change back with `git checkout -- src/modules/assets/assets.ts` before the next one. The task is committed, so nothing else is lost. The tree is clean at the end. Each has to make a test of `assets.test.ts` fail:

1. in `partOf`, `own: versions` in place of `own: versions.slice(0, last)`;
2. in `assetOf`, `broken: fault` in place of the line that hides a later fault;
3. in `saveAsset`, without the line that compares `asset.taxpayer_id` with `taxpayer`;
4. in `faultOf`, without the line on `passed_from`.

### Task 2: The lists, the tax file and the page

**Files:**
- Modify: `docs/circuit/sectors/assets.md`
- Modify: `docs/circuit/sectors/files.md`
- Modify: `src/modules/assets/amounts.ts`
- Modify: `src/modules/assets/asset-list.ts`
- Modify: `src/modules/tax/figures.ts`
- Modify: `src/app/(app)/books/[taxpayer]/assets/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx`
- Modify: `messages/en/assets.json`
- Modify: `messages/id/assets.json`
- Modify: `messages/zh/assets.json`
- Test: `src/modules/assets/amounts.test.ts`
- Test: `src/modules/assets/asset-list.test.ts`
- Test: `src/modules/tax/figures.test.ts`
- Test: `src/modules/tax/workbook.test.ts`
- Test: `src/app/(app)/assets/assets.test.tsx`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `isHeldAt`, `assetsOf` with `passes`, `assetOf` with `passed`, and `pass` of the test support, all from Task 1.
- Produces: `assetList` with `isEmpty: boolean`; `unnamedAt(taxpayer, day, held)`; the texts `passedTo` and `passedFrom`.

Both diffs were run before this plan was written, on top of Task 1.

- [ ] **Step 1: Apply the tests**

````diff
diff --git a/src/app/(app)/assets/assets.test.tsx b/src/app/(app)/assets/assets.test.tsx
index c0af933..86e28e1 100644
--- a/src/app/(app)/assets/assets.test.tsx
+++ b/src/app/(app)/assets/assets.test.tsx
@@ -1,7 +1,8 @@
+import { db } from '@/db/client'
 import { loadMessages } from '@/i18n/messages'
-import { addGrant, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
+import { addGrant, addHousehold, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
 import { saveAsset } from '@/modules/assets/assets'
-import { makeAsset, tamper } from '@/modules/assets/test-support'
+import { makeAsset, pass, tamper } from '@/modules/assets/test-support'
 import { openBooks } from '@/modules/books/ledger'
 import { addPrivateCash, enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
 import { sql } from 'kysely'
@@ -104,7 +105,7 @@ test('the list of a year has the asset with what describes it, its amounts and t
     'IDR 90.00',
     'IDR 105.00',
     'Not given to an asset: 1600 Investments',
-    'Each asset is described as it is today.',
+    'Each asset is described as it is today, and one that went into other books as it was then.',
   ])
     // prettier-ignore
     expect(belowBoxes(html)).toContain(text)
@@ -315,3 +316,74 @@ test('what the year before hides is counted under the boxes, and without the amo
   expect(theirs).toContain(NO_AMOUNTS)
   for (const sign of ['<dl', BEFORE]) expect(theirs).not.toContain(sign)
 })
+
+test('an asset that went into other books is shown there whole, and here as it was, without form and files', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  await openBooks(to, 'IDR')
+  await bought()
+  const payment = await paid()
+  await pass(asset, taxpayer, to, '2024-01-01', keeper)
+  const file = { id: randomUUID(), record_kind: 'assets.asset', record_id: asset, name: 'surat-contoh.pdf' }
+  const content = { type: 'application/pdf', size: 1, sha256: randomBytes(32), uploaded_by: keeper }
+  await db
+    .insertInto('files')
+    .values({ ...file, ...content })
+    .execute()
+  await bought('2024-01-01', -100)
+  await enterWith(to, '2024-01-01', [['1500', 100, asset], ['1000', -100]]) // prettier-ignore
+  await saveAsset(asset, 2, { name: 'Tanah Baru', year: '2020', place: '-6.1,106.8' })
+
+  const TO = 'This asset went into the books of '
+  const REST = ' on 2024-01-01. Shown here is its record as these books last had it.'
+  const FILES = /type="file"|Add a photo or a file|No files yet|surat-contoh/
+  const there = (of: string, name: string) => new RegExp(`<a [^>]*href="/books/${of}/assets/${asset}"[^>]*>${name}</a>`)
+
+  const reader = async (...taxpayers: string[]) => {
+    const user = await addUser(await addHousehold())
+    for (const taxpayer_id of taxpayers)
+      await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id }, ['assets.asset.view', 'assets.asset.edit', 'books.report.view', 'books.entry.view', 'books.account.view']) // prettier-ignore
+    await signInAs(user)
+  }
+
+  await reader(taxpayer)
+  const old = await page()
+  expect(old).toContain(`${TO}Warung Contoh${REST}`)
+  for (const text of [
+    'Tanah Contoh</h1>',
+    '1.5',
+    'IDR 100.00',
+    `/entries/${payment}">Pajak Contoh</a>`,
+    'This history is intact.',
+  ])
+    // prettier-ignore
+    expect(old).toContain(text)
+  for (const absent of ['Tanah Baru', '<form', 'Sold in', 'Version 2', 'google', `/books/${to}`])
+    expect(old).not.toContain(absent)
+  expect(old).not.toMatch(FILES)
+  expect(await page(asset, to)).toContain(DENIED)
+  expect(await list({ year: '2023' })).toContain('Tanah Contoh</a>')
+  const later = await list({ year: '2024' })
+  for (const absent of ['Tanah', 'Sold in', 'No assets yet.']) expect(later).not.toContain(absent)
+
+  await reader(to)
+  const now = await page(asset, to)
+  for (const text of ['Tanah Baru</h1>', 'IDR 100.00', 'Version 1, ', 'Version 3, ', '<form', 'google'])
+    expect(now).toContain(text)
+  for (const text of ['type="file"', 'surat-contoh.pdf']) expect(now).toContain(text)
+  expect(now).toContain('Went from the books of Toko Contoh into those of ')
+  expect(now).toMatch(there(to, 'Warung Contoh'))
+  for (const absent of [TO, 'Pajak Contoh', `/books/${taxpayer}`]) expect(now).not.toContain(absent)
+  expect(await page()).toContain(DENIED)
+
+  await reader(taxpayer, to)
+  const both = await page()
+  expect(both).toMatch(there(to, 'Warung Contoh'))
+  expect(both).not.toMatch(FILES)
+  expect(await page(asset, to)).toMatch(there(taxpayer, 'Toko Contoh'))
+
+  await reader()
+  for (const html of [await page(), await page(asset, to)]) {
+    expect(html).toContain(DENIED)
+    expect(html).not.toContain('Contoh')
+  }
+})
diff --git a/src/modules/assets/amounts.test.ts b/src/modules/assets/amounts.test.ts
index 21b1dff..ed5ce46 100644
--- a/src/modules/assets/amounts.test.ts
+++ b/src/modules/assets/amounts.test.ts
@@ -202,11 +202,11 @@ test('what no line gave to an asset stands by account, without zero, cash and th
   await enter(taxpayer, '2024-02-01', [['1200', 3], ['1000', -3]]) // prettier-ignore
   await enter(taxpayer, '2025-02-01', [['1600', 9], ['1000', -9]]) // prettier-ignore
   await enter(taxpayer, '2025-03-01', [['1500', -7], ['1000', 7]]) // prettier-ignore
-  expect(await unnamedAt(taxpayer, '2023-12-31')).toEqual([])
-  expect(await unnamedAt(taxpayer, '2024-12-31')).toMatchObject([
+  expect(await unnamedAt(taxpayer, '2023-12-31', [asset])).toEqual([])
+  expect(await unnamedAt(taxpayer, '2024-12-31', [asset])).toMatchObject([
     { code: '1500', name: 'Fixed assets', amount: '7.00' },
   ])
-  expect(await unnamedAt(taxpayer, '2025-12-31')).toMatchObject([{ code: '1600', amount: '9.00' }])
+  expect(await unnamedAt(taxpayer, '2025-12-31', [asset])).toMatchObject([{ code: '1600', amount: '9.00' }])
 })
 
 test('nothing leaves for a user without the rights', async () => {
@@ -223,14 +223,14 @@ test('nothing leaves for a user without the rights', async () => {
   expect(await assetLines(taxpayer)).toBeNull()
   await give(other, 'books.entry.view')
   expect(await assetLines(taxpayer)).toHaveLength(1)
-  expect(await unnamedAt(taxpayer, day)).toEqual([])
+  expect(await unnamedAt(taxpayer, day, [asset])).toEqual([])
   await give(other, 'books.report.view')
-  expect(await unnamedAt(taxpayer, day)).toHaveLength(1)
+  expect(await unnamedAt(taxpayer, day, [asset])).toHaveLength(1)
 
   await signInAs(owner)
   await give(owner, 'books.account.view')
   await give(owner, 'books.report.view')
-  expect(await unnamedAt(taxpayer, day)).toEqual([])
+  expect(await unnamedAt(taxpayer, day, [asset])).toEqual([])
   expect(await assetLines(taxpayer)).toBeNull()
   await give(owner, 'assets.asset.view')
   expect(await assetLines(taxpayer)).toHaveLength(1)
diff --git a/src/modules/assets/asset-list.test.ts b/src/modules/assets/asset-list.test.ts
index d6b6f85..ec7a692 100644
--- a/src/modules/assets/asset-list.test.ts
+++ b/src/modules/assets/asset-list.test.ts
@@ -1,29 +1,32 @@
-import { addGrant, signInAs } from '@/modules/access/test-support'
+import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
+import { openBooks } from '@/modules/books/ledger'
 import { enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
 import { sql } from 'kysely'
 import { randomBytes } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import { assetList, listYear } from './asset-list'
-import { makeAsset, tamper } from './test-support'
+import { assetOf } from './assets'
+import { makeAsset, pass, tamper } from './test-support'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
 vi.mock('next/navigation', () => import('@/modules/access/test-support'))
 vi.mock('next-intl/server', () => import('@/i18n/test-support'))
 
+let household: string
 let keeper: string
 let other: string
 let taxpayer: string
 
 beforeEach(async () => {
   vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
-  ;({ keeper, other, taxpayer } = await openBooksOfKeeper())
+  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
 })
 afterEach(() => {
   vi.unstubAllEnvs()
 })
 
-const move = (asset: string, date: string, amount: number) =>
-  enterWith(taxpayer, date, [
+const move = (asset: string, date: string, amount: number, of = taxpayer) =>
+  enterWith(of, date, [
     ['1500', amount, asset],
     ['1000', -amount],
   ])
@@ -79,7 +82,7 @@ test('without the right to reports there are no amounts, only the assets; withou
   const asset = await makeAsset(taxpayer, keeper)
   await move(asset, '2022-05-01', 100)
   await signInAs(other)
-  expect(await assetList(taxpayer, '2022')).toEqual({ amounts: null, others: [] })
+  expect(await assetList(taxpayer, '2022')).toEqual({ amounts: null, others: [], isEmpty: true })
   await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
   expect(await assetList(taxpayer, '2022')).toMatchObject({ amounts: null, others: [{ id: asset }] })
   // Reports without the accounts: every entry is hidden, and the asset has no amount.
@@ -97,5 +100,92 @@ test('the right to reports without the one to assets shows nothing, not even wha
   expect(await assetList(taxpayer, '2022')).toEqual({
     amounts: { rows: [], unnamed: [], total: { cost: '0.00', amount: '0.00' }, hidden: 0 },
     others: [],
+    isEmpty: true,
   })
 })
+
+/** For each year the rows of the list of some books, or `other` for an asset without a row. */
+async function listed(of: string, ...years: string[]) {
+  const lists = await Promise.all(years.map((year) => assetList(of, year)))
+  return lists.map(({ amounts, others }) => [
+    ...amounts!.rows.map(({ cost, amount, sold }) => [cost, amount, sold]),
+    ...others.map(() => 'other'),
+  ])
+}
+
+test('each year an asset is listed by the books that held it at the end of the year, and is nowhere sold', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  await openBooks(to, 'IDR')
+  const asset = await makeAsset(taxpayer, keeper)
+  await move(asset, '2022-05-01', 100)
+  await pass(asset, taxpayer, to, '2024-01-01', keeper)
+  await move(asset, '2024-01-01', -100)
+  await move(asset, '2024-01-01', 100, to)
+  const held = [['100.00', '100.00', undefined]]
+  const years = ['2021', '2022', '2023', '2024', '2025', '2026']
+  expect(await listed(taxpayer, ...years)).toEqual([['other'], held, held, [], [], []])
+  expect(await listed(to, ...years)).toEqual([[], [], [], held, held, held])
+  // The books had an asset, so they are not said to have none.
+  expect(await assetList(taxpayer, '2025')).toMatchObject({ amounts: { total: { cost: '0.00' } }, isEmpty: false })
+
+  // Back in the middle of 2025.
+  await pass(asset, to, taxpayer, '2025-07-01', keeper)
+  await move(asset, '2025-07-01', -100, to)
+  await move(asset, '2025-07-01', 100)
+  expect(await listed(taxpayer, ...years)).toEqual([['other'], held, held, [], held, held])
+  expect(await listed(to, ...years)).toEqual([[], [], [], held, [], []])
+})
+
+test('without the right to amounts the years are kept apart all the same', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  const asset = await makeAsset(taxpayer, keeper)
+  await pass(asset, taxpayer, to, '2024-01-01', keeper)
+  for (const taxpayer_id of [taxpayer, to])
+    await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id }, ['assets.asset.view'])
+  await signInAs(other)
+  const others = async (of: string, year: string) => (await assetList(of, year)).others.length
+  expect([await others(taxpayer, '2023'), await others(taxpayer, '2024')]).toEqual([1, 0])
+  expect([await others(to, '2023'), await others(to, '2024')]).toEqual([0, 1])
+})
+
+test('what a line gives to an asset that other books held stands under its account', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  await openBooks(to, 'IDR')
+  const asset = await makeAsset(taxpayer, keeper)
+  await move(asset, '2022-05-01', 100)
+  await pass(asset, taxpayer, to, '2024-01-01', keeper)
+  // Repairs that the new books entered on the asset before it was theirs.
+  await move(asset, '2023-06-01', 50, to)
+  const seen = async (of: string, year: string) => {
+    const { rows, unnamed, total } = (await assetList(of, year)).amounts!
+    return [rows.map(({ cost }) => cost), unnamed.map(({ code, amount }) => [code, amount]), total]
+  }
+  expect(await seen(to, '2023')).toEqual([[], [['1500', '50.00']], { cost: '50.00', amount: '50.00' }])
+  expect(await seen(to, '2024')).toEqual([['50.00'], [], { cost: '50.00', amount: '50.00' }])
+  // Nobody took the cost off the old books yet.
+  expect(await seen(taxpayer, '2023')).toEqual([['100.00'], [], { cost: '100.00', amount: '100.00' }])
+  expect(await seen(taxpayer, '2024')).toEqual([[], [['1500', '100.00']], { cost: '100.00', amount: '100.00' }])
+
+  // A receivable is no account that is there for assets, but the cost of one may be on it.
+  await enterWith(to, '2023-07-01', [['1200', 7, asset], ['1000', -7]]) // prettier-ignore
+  expect(await seen(to, '2023')).toMatchObject([[], [['1200', '7.00'], ['1500', '50.00']], {}]) // prettier-ignore
+  expect(await seen(to, '2024')).toMatchObject([['57.00'], [], {}])
+})
+
+test('when somebody changes only whose the asset is, no books list it from the pass on, and its cost still stands', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  const third = await addTaxpayerOf(keeper, household, 'Kios Contoh')
+  await openBooks(to, 'IDR')
+  await openBooks(third, 'IDR')
+  const asset = await makeAsset(taxpayer, keeper)
+  await move(asset, '2022-05-01', 100)
+  await pass(asset, taxpayer, to, '2024-01-01', keeper)
+  await move(asset, '2024-01-01', -100)
+  await move(asset, '2024-01-01', 100, to)
+  await tamper(sql`update assets set taxpayer_id = ${third} where id = ${asset}`)
+  expect(await listed(taxpayer, '2023', '2024')).toEqual([[['100.00', '100.00', undefined]], []])
+  expect(await listed(to, '2023', '2024')).toEqual([[], []])
+  expect(await listed(third, '2023', '2024')).toEqual([[], []])
+  expect((await assetList(to, '2024')).amounts!.unnamed).toMatchObject([{ code: '1500', amount: '100.00' }])
+  expect(await assetOf(third, asset)).toMatchObject({ broken: 3 })
+})
diff --git a/src/modules/tax/figures.test.ts b/src/modules/tax/figures.test.ts
index b5af05d..c2cd57f 100644
--- a/src/modules/tax/figures.test.ts
+++ b/src/modules/tax/figures.test.ts
@@ -1,7 +1,8 @@
 import { db } from '@/db/client'
 import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
-import { makeAsset, tamper } from '@/modules/assets/test-support'
+import { makeAsset, pass, tamper } from '@/modules/assets/test-support'
 import { cancelEntry } from '@/modules/books/entries'
+import { openBooks } from '@/modules/books/ledger'
 import { balanceSheet } from '@/modules/books/reports'
 import { addPrivateCash, enter, enterWith, openBooksOfKeeper, type Lines } from '@/modules/books/test-support'
 import { sql } from 'kysely'
@@ -359,3 +360,30 @@ test('nobody gets figures without both rights, without open books, or in a count
   await db.updateTable('households').set({ country: 'AU' }).execute()
   expect(await figures(taxpayer, '2026')).toBeNull()
 })
+
+test('an asset that went into other books is in the file of who held it at the end of the year', async () => {
+  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
+  await openBooks(to, 'IDR')
+  const asset = await makeAsset(taxpayer, keeper)
+  await enterWith(taxpayer, '2024-05-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore
+  await pass(asset, taxpayer, to, '2026-01-01', keeper)
+  // Before the cost is taken off it is still an amount of the old books, which no asset of theirs has.
+  expect(assetsOf(await of('2026'))).toEqual([['rest 1500', '100.00', '100.00']])
+  await enterWith(taxpayer, '2026-01-01', [['1500', -100, asset], ['2000', 100]]) // prettier-ignore
+  await enterWith(to, '2026-01-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore
+
+  const inFile = async (books: string, year: string) => assetsOf((await figures(books, year))!)
+  const held = [['Tanah Contoh', '100.00', '100.00']]
+  expect(await inFile(taxpayer, '2025')).toEqual(held)
+  expect(await inFile(taxpayer, '2026')).toEqual([])
+  expect(await inFile(to, '2025')).toEqual([])
+  expect(await inFile(to, '2026')).toEqual(held)
+
+  await pass(asset, to, taxpayer, '2027-03-01', keeper)
+  await enterWith(to, '2027-03-01', [['1500', -100, asset], ['2000', 100]]) // prettier-ignore
+  await enterWith(taxpayer, '2027-03-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore
+  expect(await inFile(taxpayer, '2026')).toEqual([])
+  expect(await inFile(taxpayer, '2027')).toEqual(held)
+  expect(await inFile(to, '2026')).toEqual(held)
+  expect(await inFile(to, '2027')).toEqual([])
+})
diff --git a/src/modules/tax/workbook.test.ts b/src/modules/tax/workbook.test.ts
index 7f11a23..29524fe 100644
--- a/src/modules/tax/workbook.test.ts
+++ b/src/modules/tax/workbook.test.ts
@@ -129,7 +129,7 @@ test('a year with nothing in it has four sheets with their tops, heads and zeros
     ],
     ['Total', null, null, null, null, 0],
     [],
-    ['Each asset is described as it is today.'],
+    ['Each asset is described as it is today, and one that went into other books as it was then.'],
   ])
   expect(sheets.Debts.slice(6)).toEqual([
     ['Code', 'Name', 'Amount'],
````

- [ ] **Step 2: See them fail**

Run: `bash scripts/with-env.sh npx vitest run src/modules/assets/asset-list.test.ts src/modules/tax 'src/app/(app)/assets/assets.test.tsx'`
Expected: FAIL: the new tests of the lists and the page, the two that compare `isEmpty`, and the two that look for the new `asToday`.

- [ ] **Step 3: Apply the code and the texts**

````diff
diff --git a/docs/circuit/sectors/assets.md b/docs/circuit/sectors/assets.md
index 0a21e1d..6e40761 100644
--- a/docs/circuit/sectors/assets.md
+++ b/docs/circuit/sectors/assets.md
@@ -11,7 +11,7 @@ What a taxpayer owns: the record that describes each asset, what the journal say
 - Every change to an asset's record is kept as a version, and each version carries a fingerprint of the one before it. Nothing is overwritten or deleted. (ruled 2026-12-24, #19)
 - The payments made for an asset are recorded, and the receipt can be kept with the payment. (ruled 2026-12-24, #19)
 - The place of an asset is shown as two numbers, with a link that opens Google Maps in the user's own browser. The server sends nothing to Google and no map is drawn inside treasury. (ruled 2026-12-30, #19)
-- An asset's record passes into another taxpayer's books with its history and its files. The old books keep a read-only state of the record from before that day, marked with whose books it went to, and for each year it is listed by the books that held it at the end of that year. (ruled 2026-12-30, #21, #88, #93)
+- An asset's record passes into another taxpayer's books with its history and its files. The old books keep a read-only copy of the record as it was when it passed, marked with whose books it went to, and for each year it is listed by the books that held it at the end of that year. (ruled 2026-12-30, #21, #88, #93)
 
 ## How it is built
 
diff --git a/docs/circuit/sectors/files.md b/docs/circuit/sectors/files.md
index d900843..0976df3 100644
--- a/docs/circuit/sectors/files.md
+++ b/docs/circuit/sectors/files.md
@@ -9,7 +9,7 @@ The files that belong to records of other parts: where they are kept, and who se
 
 ## How it is built
 
-- A file has no rights of its own: whoever may see its record sees it, and whoever may change the record adds and removes files. The record's own part answers both, by asking the permission check, through its line in `src/modules/files/owners.ts`. (#7)
+- A file has no rights of its own: whoever may see its record sees it, and whoever may change the record adds and removes files. Books that an asset has left show its record without its files. The record's own part answers both, by asking the permission check, through its line in `src/modules/files/owners.ts`. (#7, #93)
 - A file belongs to one record and stores that record's kind and id, not a taxpayer. It goes wherever its record goes. (#7)
 - A file is stored on the disk before the database names it, and the database forgets it before the disk does. So a row never leads to nothing in the running system, and a backup that takes the database first and the files second is whole, but for a file removed while it runs. (#7, #13, #35)
 - A file's type is read from its first bytes, never from its name or from what the browser says. (#7)
diff --git a/messages/en/assets.json b/messages/en/assets.json
index e785cab..5e74901 100644
--- a/messages/en/assets.json
+++ b/messages/en/assets.json
@@ -35,7 +35,9 @@
   "chainGood": "This history is intact.",
   "chainBroken": "This history was changed outside the app, from version {version} on.",
   "unnamed": "Not given to an asset: {account}",
-  "asToday": "Each asset is described as it is today.",
+  "asToday": "Each asset is described as it is today, and one that went into other books as it was then.",
+  "passedTo": "This asset went into the books of <books>{name}</books> on {date}. Shown here is its record as these books last had it.",
+  "passedFrom": "Went from the books of <old>{from}</old> into those of <new>{to}</new> on {date}.",
   "others": "Other assets",
   "more": "More about it",
   "unreadable": "The record of this asset cannot be read: {id}",
diff --git a/messages/id/assets.json b/messages/id/assets.json
index 8f5bcbc..e6930ee 100644
--- a/messages/id/assets.json
+++ b/messages/id/assets.json
@@ -35,7 +35,9 @@
   "chainGood": "Riwayat ini utuh.",
   "chainBroken": "Riwayat ini telah diubah di luar aplikasi, mulai versi {version}.",
   "unnamed": "Belum dikaitkan dengan aset: {account}",
-  "asToday": "Keterangan tiap aset adalah keterangan saat ini.",
+  "asToday": "Setiap aset digambarkan seperti keadaannya hari ini, dan yang masuk ke pembukuan lain seperti keadaannya saat itu.",
+  "passedTo": "Aset ini masuk ke pembukuan <books>{name}</books> pada {date}. Yang tampil di sini adalah catatan terakhir pembukuan ini.",
+  "passedFrom": "Berpindah dari pembukuan <old>{from}</old> ke pembukuan <new>{to}</new> pada {date}.",
   "others": "Aset lainnya",
   "more": "Keterangan lain",
   "unreadable": "Catatan aset ini tidak dapat dibaca: {id}",
diff --git a/messages/zh/assets.json b/messages/zh/assets.json
index fb0f20a..08caea4 100644
--- a/messages/zh/assets.json
+++ b/messages/zh/assets.json
@@ -35,7 +35,9 @@
   "chainGood": "该历史记录完整。",
   "chainBroken": "该历史记录自第 {version} 版起在应用之外被改动。",
   "unnamed": "未关联资产：{account}",
-  "asToday": "各项资产的说明以当前记录为准。",
+  "asToday": "每项资产均按其今日状况描述；已转入其他账簿的，则按当时状况描述。",
+  "passedTo": "此资产已于 {date} 转入 <books>{name}</books> 的账簿。此处显示的是本账簿最后持有的记录。",
+  "passedFrom": "于 {date} 从 <old>{from}</old> 的账簿转入 <new>{to}</new> 的账簿。",
   "others": "其他资产",
   "more": "更多信息",
   "unreadable": "无法读取该资产的记录：{id}",
diff --git a/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx b/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
index e5e31b0..9de8c8c 100644
--- a/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx
@@ -25,6 +25,7 @@ import { today } from '@/modules/books/today'
 import { deleteFile, uploadFile } from '@/modules/files/file-actions'
 import { filesOf } from '@/modules/files/files'
 import { getLocale, getTranslations } from 'next-intl/server'
+import type { ReactNode } from 'react'
 
 /** The filled fields of a record, each under its label and as it is read, assessed values by year. */
 async function shownFields(record: AssetRecord | null, currency: string) {
@@ -73,6 +74,39 @@ async function Changes({ record, before, currency }: VersionProps) {
   )
 }
 
+type Books = { id: string; name: string }
+
+/** The name of whose books an asset was or is in, as a link to its page there for whoever may view it. */
+async function BooksLink({ books, asset, children }: { books: Books; asset: string; children: ReactNode }) {
+  if (!(await can('assets.asset.view', { taxpayer: books.id }))) return children
+  return <TextLink href={`/books/${books.id}/assets/${asset}`}>{children}</TextLink>
+}
+
+/** What a version that is a pass says in place of changes. */
+async function Passed({ asset, passed }: { asset: string; passed: { from: Books; to: Books; on: string } }) {
+  const t = await getTranslations('assets')
+  const { from, to, on } = passed
+  return (
+    <Text>
+      {t.rich('passedFrom', {
+        from: from.name,
+        to: to.name,
+        date: on,
+        old: (name) => (
+          <BooksLink books={from} asset={asset}>
+            {name}
+          </BooksLink>
+        ),
+        new: (name) => (
+          <BooksLink books={to} asset={asset}>
+            {name}
+          </BooksLink>
+        ),
+      })}
+    </Text>
+  )
+}
+
 type PaymentsProps = { payments: AssetLine[]; taxpayer: string; currency: string; zone: string }
 
 async function Payments({ payments, taxpayer, currency, zone }: PaymentsProps) {
@@ -137,15 +171,16 @@ export default async function AssetPage({ params }: { params: Promise<{ taxpayer
   const show = amountFormat(locale, currency)
   const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
   const day = today(zone)
-  const { record, version, versions, broken } = asset
-  const mayEdit = await can('assets.asset.edit', { taxpayer })
+  const { record, version, versions, broken, passed } = asset
+  const mayEdit = !passed && (await can('assets.asset.edit', { taxpayer }))
   const others = (await assetsOf(taxpayer)).filter((other) => other.id !== id)
   const valuesOf = (field: 'group' | 'status') => [...new Set(others.flatMap(({ record }) => record?.[field] ?? []))]
 
   const seesCost = await can('books.report.view', { taxpayer })
   const seesPayments = await can('books.entry.view', { taxpayer })
   const lines = ((await assetLines(taxpayer)) ?? []).filter(({ asset }) => asset === id)
-  const standing = standingAt(lines, day)
+  // The lines of the day it went take the cost off, which is no sale.
+  const standing = standingAt(passed ? lines.filter(({ date }) => date < passed.on) : lines, day)
   const hidden = <Hidden count={await hiddenAmong(taxpayer, { asset: id })} />
   // The rule of the field lets through nothing that an address would need to escape.
   const map = record?.place && (
@@ -163,6 +198,19 @@ export default async function AssetPage({ params }: { params: Promise<{ taxpayer
     <>
       <PageHeader title={record?.name ?? t('unreadable', { id })} />
       <div className="mt-8 space-y-10">
+        {passed && (
+          <Text>
+            {t.rich('passedTo', {
+              name: passed.to.name,
+              date: passed.on,
+              books: (name) => (
+                <BooksLink books={passed.to} asset={id}>
+                  {name}
+                </BooksLink>
+              ),
+            })}
+          </Text>
+        )}
         <section className="space-y-4">
           <Subheading>{t('title')}</Subheading>
           {record && mayEdit && (
@@ -227,22 +275,29 @@ export default async function AssetPage({ params }: { params: Promise<{ taxpayer
           </>
         )}
 
-        <FileList
-          files={await filesOf('assets.asset', id)}
-          kind="assets.asset"
-          record={id}
-          timeZone={zone}
-          {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
-        />
+        {/* The files went along. Whoever may view the assets of the new books finds them there. */}
+        {!passed && (
+          <FileList
+            files={await filesOf('assets.asset', id)}
+            kind="assets.asset"
+            record={id}
+            timeZone={zone}
+            {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
+          />
+        )}
 
         <section className="space-y-4">
           <Subheading>{t('history')}</Subheading>
           {broken === null ? <Text>{t('chainGood')}</Text> : <FormError text={t('chainBroken', { version: broken })} />}
           <ol className="space-y-6">
-            {versions.map(({ version, savedBy, at, record, before }) => (
+            {versions.map(({ version, savedBy, at, record, before, passed }) => (
               <li key={version} className="space-y-2">
                 <Text>{tBooks('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
-                <Changes record={record} before={before} currency={currency} />
+                {passed ? (
+                  <Passed asset={id} passed={passed} />
+                ) : (
+                  <Changes record={record} before={before} currency={currency} />
+                )}
               </li>
             ))}
           </ol>
diff --git a/src/app/(app)/books/[taxpayer]/assets/page.tsx b/src/app/(app)/books/[taxpayer]/assets/page.tsx
index 481be0e..f0453fa 100644
--- a/src/app/(app)/books/[taxpayer]/assets/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/assets/page.tsx
@@ -21,7 +21,7 @@ import { getLocale, getTranslations } from 'next-intl/server'
 type Amounts = NonNullable<Awaited<ReturnType<typeof assetList>>['amounts']>
 type ListProps = Omit<Amounts, 'hidden'> & { taxpayer: string; year: string; currency: string; isEmpty: boolean }
 
-/** The rows of the list. `isEmpty` says that the taxpayer has no asset at all. */
+/** The rows of the list. `isEmpty` says that these books never had an asset. */
 async function AssetTable({ rows, unnamed, total, taxpayer, year, currency, isEmpty }: ListProps) {
   const t = await getTranslations('assets')
   const tBooks = await getTranslations('books')
@@ -144,10 +144,9 @@ export default async function AssetListPage({ params, searchParams }: Props) {
   const tBooks = await getTranslations('books')
   const day = today(zone)
   const year = listYear((await searchParams).year, day)
-  const { amounts, others } = await assetList(taxpayer, year)
+  const { amounts, others, isEmpty } = await assetList(taxpayer, year)
   // Not through `listYear`, which would answer another year than the one before 1900.
   const last = amounts && (await assetList(taxpayer, String(Number(year) - 1))).amounts
-  const isEmpty = others.length === 0 && !amounts?.rows.length
 
   return (
     <>
diff --git a/src/modules/assets/amounts.ts b/src/modules/assets/amounts.ts
index 5aa29de..68aa562 100644
--- a/src/modules/assets/amounts.ts
+++ b/src/modules/assets/amounts.ts
@@ -90,14 +90,20 @@ export const paymentsAmong = (lines: AssetLine[]) => lines.filter(({ type }) =>
 /** The accounts of the yearly list whose lines should name an asset. Only for a query that has `books_accounts` as `a`. */
 const isForAssets = sql<boolean>`a.type = 'asset' and a.flow = 'investing' and not a.is_cash`
 
-/** For each account that is there for assets, what no line gave to one at the end of a day, by code; not zero ones. */
-export async function unnamedAt(taxpayer: string, day: string) {
+/**
+ * By account code, what no asset of the list at the end of a day stands for; not zero ones. `held` are the ids of the
+ * assets that may be on it. A line without an asset counts on an account that is there for assets, a line that names
+ * another asset on every account that a cost can be on.
+ */
+export async function unnamedAt(taxpayer: string, day: string, held: string[]) {
   if (!(await can('assets.asset.view', { taxpayer }))) return []
   if (!(await can('books.report.view', { taxpayer }))) return []
   return (await visibleLines(taxpayer))
     .select(['a.id', 'a.code', 'a.name', sql<string>`sum(l.debit - l.credit)`.as('amount')])
-    .where('l.asset_id', 'is', null)
-    .where(isForAssets)
+    .where(
+      sql<boolean>`case when l.asset_id is null then ${isForAssets}
+        else a.type = 'asset' and l.asset_id <> all(${held}::uuid[]) end`
+    )
     .where('v.entry_date', '<=', sql<Date>`${day}::date`)
     .groupBy(['a.id', 'a.code', 'a.name'])
     .having(sql<boolean>`sum(l.debit - l.credit) <> 0`)
diff --git a/src/modules/assets/asset-list.ts b/src/modules/assets/asset-list.ts
index b8713b2..81cb6dc 100644
--- a/src/modules/assets/asset-list.ts
+++ b/src/modules/assets/asset-list.ts
@@ -2,7 +2,7 @@ import { can } from '@/modules/access/check'
 import { sumOf } from '@/modules/books/money'
 import 'server-only'
 import { assetLines, hiddenAmong, standingAt, unnamedAt } from './amounts'
-import { assetsOf, type NamedAsset } from './assets'
+import { assetsOf, isHeldAt, type NamedAsset } from './assets'
 
 /** The year an address asks for, from 1900 to the current one; else the last full year. */
 export function listYear(asked: unknown, day: string): string {
@@ -23,14 +23,17 @@ const byGroup = ({ record }: ListRow, { record: other }: ListRow) =>
   Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')
 
 /**
- * The assets of a taxpayer at the end of a year. `amounts` is null for a user who may not see figures; then every asset
- * is among `others`, which else has those without a row.
+ * The assets that the books of a taxpayer held at the end of a year. `amounts` is null for a user who may not see
+ * figures; then every asset is among `others`, which else has those without a row. `isEmpty` says that these books never
+ * had an asset.
  */
 export async function assetList(taxpayer: string, year: string) {
-  const assets = await assetsOf(taxpayer)
-  if (!(await can('books.report.view', { taxpayer }))) return { amounts: null, others: assets }
-
   const day = `${year}-12-31`
+  const all = await assetsOf(taxpayer)
+  const isEmpty = all.length === 0
+  const assets = all.filter((asset) => isHeldAt(asset, taxpayer, day))
+  if (!(await can('books.report.view', { taxpayer }))) return { amounts: null, others: assets, isEmpty }
+
   const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
   const rows = assets.flatMap((asset): ListRow[] => {
     const standing = standingAt(lines.get(asset.id) ?? [], day)
@@ -40,7 +43,8 @@ export async function assetList(taxpayer: string, year: string) {
     return []
   })
   rows.sort(byGroup)
-  const unnamed = await unnamedAt(taxpayer, day)
+  const held = assets.map(({ id }) => id)
+  const unnamed = await unnamedAt(taxpayer, day, held)
   const total = (figures: { cost: string; amount: string }[]) => {
     const left = unnamed.map(({ amount }) => amount)
     return {
@@ -52,5 +56,6 @@ export async function assetList(taxpayer: string, year: string) {
   return {
     amounts: { rows, unnamed, total: total(rows), hidden: await hiddenAmong(taxpayer, { day }) },
     others: assets.filter(({ id }) => !listed.has(id)),
+    isEmpty,
   }
 }
diff --git a/src/modules/tax/figures.ts b/src/modules/tax/figures.ts
index 4c8ad85..c1d1183 100644
--- a/src/modules/tax/figures.ts
+++ b/src/modules/tax/figures.ts
@@ -1,7 +1,7 @@
 import { db } from '@/db/client'
 import { can } from '@/modules/access/check'
 import { assetLines, standingAt, type AssetLine } from '@/modules/assets/amounts'
-import { assetsOf, type NamedAsset } from '@/modules/assets/assets'
+import { assetsOf, isHeldAt, type NamedAsset } from '@/modules/assets/assets'
 import { booksOf } from '@/modules/books/ledger'
 import { sumOf } from '@/modules/books/money'
 import type { AccountType } from '@/modules/books/standard-chart'
@@ -128,13 +128,14 @@ async function sumsOf(lines: Lines, accounts: Counted[], listed: string[]) {
 const byGroup = ({ record }: NamedAsset, { record: other }: NamedAsset) =>
   Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')
 
-/** The assets that count at the end of the year. One follows its account: a single line on one left out leaves it out. */
+/** The assets that count at the end of the year, of those these books held then. One follows its account: a single line on one left out leaves it out. */
 async function assetsAt(taxpayer: string, year: string, accounts: Counted[]) {
   const day = `${year}-12-31`
   const leftOut = new Set(accounts.filter(({ line }) => line === NOT_FOR_TAX).map(({ id }) => id))
   const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
   const isLeftOut = ({ type, date, account }: AssetLine) => type === 'asset' && date <= day && leftOut.has(account)
-  const counting = (await assetsOf(taxpayer)).filter(({ id }) => !lines.get(id)?.some(isLeftOut))
+  const held = (await assetsOf(taxpayer)).filter((asset) => isHeldAt(asset, taxpayer, day))
+  const counting = held.filter(({ id }) => !lines.get(id)?.some(isLeftOut))
   const rows = counting.sort(byGroup).flatMap((asset): AssetRow[] => {
     const standing = standingAt(lines.get(asset.id) ?? [], day)
     if (standing.is === 'owned') return [{ of: 'asset', ...asset, cost: standing.cost, amount: standing.cost }]
````

- [ ] **Step 4: See the tests pass**

Run: `bash scripts/with-env.sh npx vitest run src/modules/assets src/modules/tax src/modules/assistant/tools.test.ts src/i18n 'src/app/(app)/assets' 'src/app/(app)/tax'`, and beside it `npm run typecheck` and `npm run lint`.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src messages docs/circuit
git commit -m "feat: the lists, the tax file and the page of an asset that passed (#93)"
```

- [ ] **Step 6: See that the tests hold the rules**

Make each change alone, save its `git diff` and the failing test's name and message into the report, and take it back with `git checkout -- <file>` before the next one. The task is committed, so nothing else is lost. The tree is clean at the end. Each has to make a test fail:

1. in `asset-list.ts`, `const assets = all`;
2. in `figures.ts`, `const held = await assetsOf(taxpayer)`;
3. on the page of the asset, `FileList` without `!passed &&`;
4. on the page of the asset, `mayEdit` without `!passed &&`;
5. on the page of the asset, `BooksLink` without the line that asks `can`;
6. on the page of the asset, `standingAt(lines, day)`;
7. in `amounts.ts`, in `unnamedAt`, `else false end` in place of the `else` line.

### Task 3: The sweep, a file under way during a pass and one comment

**Files:**
- Modify: `docs/circuit/sectors/files.md`
- Modify: `src/modules/assets/assets.ts`
- Modify: `src/modules/assets/files-owner.ts`
- Modify: `src/modules/files/files.ts`
- Modify: `src/modules/files/owners.ts`
- Modify: `src/modules/tax/figures.ts`
- Test: `src/modules/files/owners.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: `passAsset` and `taxpayerOf` from Task 1; the comment above `assetsAt` from Task 2.
- Produces: `booksOf?(recordId, trx?)` on `FileOwner`, which only `assetFiles` has.

Both diffs were run before this task was written. No right is asked while the row is locked: `booksOf` only reads whose books the record is in.

- [ ] **Step 1: Apply the test**

````diff
diff --git a/src/modules/files/owners.test.ts b/src/modules/files/owners.test.ts
index 5a24e55..f50ccf0 100644
--- a/src/modules/files/owners.test.ts
+++ b/src/modules/files/owners.test.ts
@@ -1,9 +1,15 @@
-import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
+import { db } from '@/db/client'
+import { addGrant, addTaxpayerOf, connectionsWait, signInAs } from '@/modules/access/test-support'
+import { passAsset } from '@/modules/assets/assets'
 import { makeAsset } from '@/modules/assets/test-support'
 import { cancelEntry } from '@/modules/books/entries'
 import { addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
 import { randomBytes, randomUUID } from 'node:crypto'
+import { mkdtemp, readdir, rm } from 'node:fs/promises'
+import { tmpdir } from 'node:os'
+import path from 'node:path'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
+import { addFile, filesOf, removeFile } from './files'
 import { owners } from './owners'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
@@ -73,3 +79,43 @@ test('a cancelled entry keeps its files, and one on a private account hides them
   await signInAs(keeper)
   expect(await may('books.entry', hidden)).toEqual(NOTHING)
 })
+
+test('a file that is added or removed while its asset passes is refused, also to who may change both books', async () => {
+  const folder = await mkdtemp(path.join(tmpdir(), 'treasury-owners-test-'))
+  vi.stubEnv('FILES_DIR', folder)
+  try {
+    const to = await addTaxpayerOf(owner, household, 'Warung Contoh')
+    const asset = await makeAsset(taxpayer, keeper)
+    const pdf = (name: string) => new File(['%PDF-1.7 invented'], name)
+    expect(await addFile('assets.asset', asset, pdf('lama.pdf'))).toEqual({ ok: true })
+    const [{ id }] = await filesOf('assets.asset', asset)
+    const stored = async () => ({
+      rows: await db.selectFrom('files').selectAll().execute(),
+      events: await db.selectFrom('access_events').selectAll().orderBy('id').execute(),
+      disk: await readdir(folder, { recursive: true, withFileTypes: true }).then((all) =>
+        all.filter((one) => one.isFile()).map(({ name }) => name)
+      ),
+    })
+
+    for (const taxpayer_id of [taxpayer, to])
+      await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id }, ['assets.asset.view', 'assets.asset.edit'])
+    await signInAs(other)
+    const before = await stored()
+    const requests = [() => addFile('assets.asset', asset, pdf('baru.pdf')), () => removeFile(id)]
+    const passing = await db.transaction().execute(async (trx) => {
+      await passAsset(trx, asset, { from: taxpayer, to, on: '2026-01-01', by: keeper })
+      const late = Promise.all(requests.map((request) => request()))
+      await connectionsWait(2)
+      // In an object, or the transaction would wait for the answers that wait for the transaction.
+      return { late }
+    })
+    const denied = { ok: false, error: 'denied' }
+    expect(await passing.late).toEqual([denied, denied])
+    expect(await stored()).toEqual(before)
+
+    expect(await Promise.all(requests.map((request) => request()))).toEqual([{ ok: true }, { ok: true }])
+    expect((await filesOf('assets.asset', asset)).map(({ name }) => name)).toEqual(['baru.pdf'])
+  } finally {
+    await rm(folder, { recursive: true, force: true })
+  }
+})
````

- [ ] **Step 2: See it fail**

Run: `bash scripts/with-env.sh npx vitest run src/modules/files/owners.test.ts`
Expected: FAIL in the new test: without the check nothing waits for the lock, or both requests answer `ok: true`.

- [ ] **Step 3: Apply the code**

````diff
diff --git a/docs/circuit/sectors/files.md b/docs/circuit/sectors/files.md
index 0976df3..afe7fb4 100644
--- a/docs/circuit/sectors/files.md
+++ b/docs/circuit/sectors/files.md
@@ -9,7 +9,7 @@ The files that belong to records of other parts: where they are kept, and who se
 
 ## How it is built
 
-- A file has no rights of its own: whoever may see its record sees it, and whoever may change the record adds and removes files. Books that an asset has left show its record without its files. The record's own part answers both, by asking the permission check, through its line in `src/modules/files/owners.ts`. (#7, #93)
+- A file has no rights of its own: whoever may see its record sees it, and whoever may change the record adds and removes files. Books that an asset has left show its record without its files. A file that is being added or removed while the record passes is refused. The record's own part answers both, by asking the permission check, through its line in `src/modules/files/owners.ts`. (#7, #93)
 - A file belongs to one record and stores that record's kind and id, not a taxpayer. It goes wherever its record goes. (#7)
 - A file is stored on the disk before the database names it, and the database forgets it before the disk does. So a row never leads to nothing in the running system, and a backup that takes the database first and the files second is whole, but for a file removed while it runs. (#7, #13, #35)
 - A file's type is read from its first bytes, never from its name or from what the browser says. (#7)
diff --git a/src/modules/assets/assets.ts b/src/modules/assets/assets.ts
index 856bd76..c613dae 100644
--- a/src/modules/assets/assets.ts
+++ b/src/modules/assets/assets.ts
@@ -314,10 +314,14 @@ export async function saveAsset(id: string, basedOn: number, fields: Record<stri
   })
 }
 
-/** The taxpayer stored on an asset, or null. It asks for no permission: the caller asks with what it gives. */
-export async function taxpayerOf(id: string) {
+/**
+ * The taxpayer stored on an asset, or null. It asks for no permission: the caller asks with what it gives. With a
+ * transaction the asset cannot pass into other books before that ends.
+ */
+export async function taxpayerOf(id: string, trx?: Transaction<DB>) {
   if (!isId(id)) return null
-  const found = await db.selectFrom('assets').select('taxpayer_id').where('id', '=', id).executeTakeFirst()
+  const its = (trx ?? db).selectFrom('assets').select('taxpayer_id').where('id', '=', id)
+  const found = await (trx ? its.forShare() : its).executeTakeFirst()
   return found?.taxpayer_id ?? null
 }
 
diff --git a/src/modules/assets/files-owner.ts b/src/modules/assets/files-owner.ts
index a1a54f6..e3fabfa 100644
--- a/src/modules/assets/files-owner.ts
+++ b/src/modules/assets/files-owner.ts
@@ -12,4 +12,5 @@ const may = async (action: string, asset: string) => {
 export const assetFiles: FileOwner = {
   mayView: (asset) => may('assets.asset.view', asset),
   mayChange: (asset) => may('assets.asset.edit', asset),
+  booksOf: taxpayerOf,
 }
diff --git a/src/modules/files/files.ts b/src/modules/files/files.ts
index 247d89a..19711fb 100644
--- a/src/modules/files/files.ts
+++ b/src/modules/files/files.ts
@@ -7,7 +7,7 @@ import type { Transaction } from 'kysely'
 import { createHash, randomUUID } from 'node:crypto'
 import 'server-only'
 import { kindOf } from './kind-of'
-import { owners, type FileOwner } from './owners'
+import { owners } from './owners'
 import { isId, open, put, remove } from './store'
 
 export type FileRow = { id: string; name: string; type: string; size: number; addedBy: string; addedAt: Date }
@@ -17,10 +17,17 @@ export type FileResult = { ok: true } | { ok: false; error: string }
 const refused = (error: string): FileResult => ({ ok: false, error })
 
 /** Asks the part that owns the record. The kind may come from a form, so `constructor` must not count as one. */
-async function may(question: keyof FileOwner, kind: string, recordId: string) {
+async function may(question: 'mayView' | 'mayChange', kind: string, recordId: string) {
   return Object.hasOwn(owners, kind) && isId(recordId) && owners[kind][question](recordId)
 }
 
+/**
+ * Whose books the record is in; undefined for a kind that never passes into others. Ask it before `may`, and again in the
+ * transaction that writes: when the answer changed, the right was asked for books that the record has left.
+ */
+const booksOf = async (kind: string, recordId: string, trx?: Transaction<DB>) =>
+  Object.hasOwn(owners, kind) && isId(recordId) ? owners[kind].booksOf?.(recordId, trx) : undefined
+
 /** The name for showing: without the folders before it and without control characters, 1 to 200 characters. */
 function shownName(name: string) {
   const plain = name
@@ -55,6 +62,7 @@ export async function filesOf(kind: string, recordId: string): Promise<FileRow[]
 
 export async function addFile(kind: string, recordId: string, file: File): Promise<FileResult> {
   const user = await currentUser()
+  const books = await booksOf(kind, recordId)
   if (!user || !(await may('mayChange', kind, recordId))) return refused('denied')
   if (file.size > maxFileSize) return refused('tooBig')
   const bytes = Buffer.from(await file.arrayBuffer())
@@ -63,8 +71,10 @@ export async function addFile(kind: string, recordId: string, file: File): Promi
 
   const id = randomUUID()
   await put(id, bytes)
+  let added: boolean
   try {
-    await db.transaction().execute(async (trx) => {
+    added = await db.transaction().execute(async (trx) => {
+      if ((await booksOf(kind, recordId, trx)) !== books) return false
       const { record_id } = await trx
         .insertInto('files')
         .values({
@@ -80,6 +90,7 @@ export async function addFile(kind: string, recordId: string, file: File): Promi
         .returning('record_id')
         .executeTakeFirstOrThrow()
       await writeEvent(trx, { kind: 'file_added', actor: user.id, detail: { file: id, record_kind: kind, record_id } })
+      return true
     })
   } catch (error) {
     // A commit whose answer was lost has stored the row, and then the file must stay. So it must when nobody can tell.
@@ -95,7 +106,9 @@ export async function addFile(kind: string, recordId: string, file: File): Promi
     if (hasNoRow) await discard(id)
     throw error
   }
-  return { ok: true }
+  if (added) return { ok: true }
+  await discard(id)
+  return refused('denied')
 }
 
 export async function removeFile(id: string): Promise<FileResult> {
@@ -106,9 +119,12 @@ export async function removeFile(id: string): Promise<FileResult> {
     .select(['id', 'record_kind', 'record_id'])
     .where('id', '=', id)
     .executeTakeFirst()
-  if (!file || !(await may('mayChange', file.record_kind, file.record_id))) return refused('denied')
+  if (!file) return refused('denied')
+  const books = await booksOf(file.record_kind, file.record_id)
+  if (!(await may('mayChange', file.record_kind, file.record_id))) return refused('denied')
 
   const removed = await db.transaction().execute(async (trx) => {
+    if ((await booksOf(file.record_kind, file.record_id, trx)) !== books) return false
     const { numDeletedRows } = await trx.deleteFrom('files').where('id', '=', file.id).executeTakeFirstOrThrow()
     // Somebody else removed it in the meantime.
     if (numDeletedRows === BigInt(0)) return false
diff --git a/src/modules/files/owners.ts b/src/modules/files/owners.ts
index c5d3240..f2a4937 100644
--- a/src/modules/files/owners.ts
+++ b/src/modules/files/owners.ts
@@ -1,12 +1,19 @@
+import type { DB } from '@/db/types'
 import { assetFiles } from '@/modules/assets/files-owner'
 import { entryFiles } from '@/modules/books/files-owner'
 import { householdDocuments, personalDocuments } from '@/modules/documents/files-owner'
+import type { Transaction } from 'kysely'
 
 export type FileOwner = {
   /** Whether the signed-in user may see the record. False for a record that does not exist. */
   mayView(recordId: string): Promise<boolean>
   /** Whether the signed-in user may change the record. False for a record that does not exist. */
   mayChange(recordId: string): Promise<boolean>
+  /**
+   * For a kind of record that can pass into other books: the taxpayer whose books it is in. With a transaction it is read
+   * there, and the record cannot pass before the transaction ends.
+   */
+  booksOf?(recordId: string, trx?: Transaction<DB>): Promise<string | null>
 }
 
 /**
diff --git a/src/modules/tax/figures.ts b/src/modules/tax/figures.ts
index c1d1183..bac1a1f 100644
--- a/src/modules/tax/figures.ts
+++ b/src/modules/tax/figures.ts
@@ -128,7 +128,10 @@ async function sumsOf(lines: Lines, accounts: Counted[], listed: string[]) {
 const byGroup = ({ record }: NamedAsset, { record: other }: NamedAsset) =>
   Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')
 
-/** The assets that count at the end of the year, of those these books held then. One follows its account: a single line on one left out leaves it out. */
+/**
+ * The assets that count at the end of the year, of those these books held then. One follows its account: a single line on
+ * one left out leaves it out.
+ */
 async function assetsAt(taxpayer: string, year: string, accounts: Counted[]) {
   const day = `${year}-12-31`
   const leftOut = new Set(accounts.filter(({ line }) => line === NOT_FOR_TAX).map(({ id }) => id))
````

- [ ] **Step 4: See the tests pass**

Run: `bash scripts/with-env.sh npx vitest run src/modules/files src/modules/assets src/modules/tax/figures.test.ts src/modules/documents src/app/direct`, and beside it `npm run typecheck` and `npm run lint`. Then `awk 'length>120' src/modules/tax/figures.ts`.
Expected: PASS, and `awk` prints nothing.

- [ ] **Step 5: Commit**

```bash
git add src docs/circuit
git commit -m "fix: a file under way while its asset passes is refused (#93)"
```

- [ ] **Step 6: See that the test holds the rule**

Make each change alone in `src/modules/files/files.ts`, save its `git diff` and the failing test's name and message into the report, and take it back with `git checkout -- src/modules/files/files.ts` before the next one. The task is committed, so nothing else is lost. The tree is clean at the end. Each has to make the new test fail:

1. in `addFile`, without the line that asks `booksOf` in the transaction;
2. in `removeFile`, without the line that asks `booksOf` in the transaction;
3. in `addFile`, without `await discard(id)` before the last `return refused('denied')`.
