# Both keepers and an admin agree to combine two sets of books: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The keeper of the books that go on proposes to combine another person's books into them, both keepers and an admin of the household agree, and with the last agreement the old books close and what they hold is carried over.

**Architecture:** `src/modules/books/combining.ts` holds every step. It stores a proposal with the picks and a text of what the old books held, and runs `carryOver` of `closing.ts` inside its own transaction, first as a trial that is taken back and at the end for good. `decidersOf` of `access/households.ts` says who decides, looked up anew at each step. Two pages, a line on the page of the books and a bar in `@notices` show it.

**Tech Stack:** Next.js server components and actions, Kysely on Postgres, next-intl, Vitest, Playwright.

**Spec:** issue #95, the comment that starts with `# Spec:` (version 3) and the clarification below it, https://github.com/fendyjong/treasury/issues/95#issuecomment-8245203160

## Global Constraints

- The server refuses; the page hiding a button is not the check. Nobody but the two keepers and the able admins of the household (`decidersOf`), and whoever made the proposal, learns anything of it: `combiningOf` gives them null and every step answers `denied`.
- The amounts and the number of assets leave the server only for somebody who may agree first, and for the other deciders once such a one is in `agreed_by`. No answer of `toPick` has an amount. Not in a page, an action's answer, a notice or an error.
- `held`, with the purchases of foreign money (days, rates, values), never leaves `combining.ts`. A page gets an account's balance and `foreign`, its foreign amount, and nothing of the purchases.
- A proposer who is no decider gets the title, the state and the button to end it, and nothing of the books.
- The first to agree is the keeper of the books that close, or any admin when that keeper is switched off. It is complete when the keeper of `from`, the keeper of `to` and at least one admin are in `agreed_by`, as these people are at that moment; a keeper who is null does not have to be.
- `can`, `requireUser`, `combinable` and the texts are asked before the transaction begins, because the check has a connection of its own. Inside, everything goes through `trx`. The household is checked again inside, by `decidersOf(trx, …)`.
- Locks: the books of both taxpayers first, in the order of their ids, with `lockBooks`; then the proposal's row, `for no key update`. In `proposeCombining` they are taken before the savepoint.
- What is thrown inside a transaction is logged with `logFailure` and answered with `combine.failed`, and nothing of it stays.
- The `detail` of the four events is `{ from, to, day, combining }`: ids and the day only.
- Only books of persons, in the same currency and the same household, both open.
- The screen texts are exactly those in Task 4, which are the table of the spec.
- The last year that is over changes tonight in Jakarta. A test of the default year fixes `Date`; every other test names the year 2025 and dates its entries in 2025.
- Permissions stay simple: server admin, household admin, household member. A way that only a dishonest person with a role could use is a note, not a finding to fix; outsiders, leaks, broken checks and lost data are held to strictly.
- No new dependency, no API route. The repository is public: invented names and figures only.
- CodeQL refuses taking tags out with `replace`, in tests too: use `.split(/<[^>]*>/).join('')`.
- A comment says only why, in the plain words the code around it uses. Prettier has no semicolons, single quotes, 120 columns: run `npx prettier --write` and `npx eslint` on the files of the task.
- The circuit's lines for this issue are on the branch already (`docs/circuit/sectors/access.md`, `books.md`).
- Spec check: 0 mismatches the code settles, 0 decisions, at 0955ed0

A task in a worktree of its own starts with `npm ci`. A driver runs the test files its task names and never `npm run check` or the whole suite: one full check runs at a time, and the controller runs it.

---

### Task 1: What is stored

**Files:**
- Create: `db/migrations/20261231150000_books_combining.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/events.ts`
- Modify: `src/modules/books/ledger.ts`
- Test: `src/modules/books/schema.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the table `books_combinings`; the event kinds `combining_proposed`, `combining_agreed`, `combining_ended`, `books_combined`; `booksOf(...)` with `householdId: string`; `bookTexts(): Promise<translator of 'books'>` of `ledger.ts`.

- [ ] **Step 1: Write the failing test.** Append to `src/modules/books/schema.test.ts` (`randomUUID` is not needed; `addTaxpayerOf`, `db` and `sql` are imported there already):

```ts
test('one proposal to combine is open for each old books, and an ended one says how, when and by whom', async () => {
  const [one, other] = [
    await addTaxpayerOf(keeper, household, 'Warung Contoh'),
    await addTaxpayerOf(keeper, household, 'Kios Contoh'),
  ]
  const propose = (more: object = {}) =>
    db
      .insertInto('books_combinings')
      .values({
        from_taxpayer_id: taxpayer,
        to_taxpayer_id: one,
        day: '2025-12-31',
        accounts: '{}',
        held: '{}',
        proposed_by: keeper,
        ...more,
      })
      .execute()
  const ended = { ended_as: 'refused', ended_at: new Date(), ended_by: keeper }
  await expect(propose({ to_taxpayer_id: taxpayer })).rejects.toThrow('violates check constraint')
  await expect(propose({ ...ended, ended_by: null })).rejects.toThrow('violates check constraint')
  await expect(propose({ ...ended, ended_as: 'lapsed' })).rejects.toThrow('violates check constraint')
  await propose(ended)
  await propose()
  await expect(propose({ to_taxpayer_id: other })).rejects.toThrow('books_combinings_open_once')
  await propose({ from_taxpayer_id: other })
})
```

- [ ] **Step 2: Run it.** `bash scripts/with-env.sh npx vitest run src/modules/books/schema.test.ts`. Expected: FAIL, the relation `books_combinings` does not exist.

- [ ] **Step 3: Write the migration** `db/migrations/20261231150000_books_combining.sql`:

```sql
-- A proposal to carry one taxpayer's books into another's, with the accounts picked and who has agreed.
create table books_combinings (
  id uuid primary key default gen_random_uuid(),
  from_taxpayer_id uuid not null references taxpayers,
  to_taxpayer_id uuid not null references taxpayers,
  -- The last day of the old books.
  day date not null,
  -- The account of the new books for each account of the old ones, by id.
  accounts jsonb not null,
  result_account_id uuid null,
  -- What the old books held when it was proposed. An agreement counts for exactly that.
  held text not null,
  proposed_by uuid not null references users,
  created_at timestamptz not null default now(),
  agreed_by uuid[] not null default '{}',
  ended_as text null check (ended_as in ('done', 'refused', 'replaced')),
  ended_at timestamptz null,
  ended_by uuid null references users,
  check (from_taxpayer_id <> to_taxpayer_id),
  check ((ended_as is null) = (ended_at is null) and (ended_as is null) = (ended_by is null))
);
create unique index books_combinings_open_once on books_combinings (from_taxpayer_id) where ended_as is null;
```

Run `npm run db:types`, which writes `src/db/types.ts`. Never edit that file by hand.

- [ ] **Step 4: The events and the ledger.** In `src/modules/access/events.ts` add below `| 'account_given'`:

```ts
    | 'combining_proposed'
    | 'combining_agreed'
    | 'combining_ended'
    | 'books_combined'
```

In `booksOf` of `src/modules/books/ledger.ts` the line `.select(['taxpayers.kind', 'taxpayers.is_self'])` becomes `.select(['taxpayers.kind', 'taxpayers.is_self', 'taxpayers.household_id as householdId'])`. Below `chartNames` add:

```ts
/** The texts of the entries a closing makes, for `combining.ts`. Fetched here for the same reason as `chartNames`. */
export const bookTexts = () => getTranslations('books')
```

- [ ] **Step 5: Run** `bash scripts/with-env.sh npx vitest run src/modules/books/schema.test.ts src/modules/books/ledger.test.ts` and `npm run typecheck`. Expected: PASS. A test that compares the whole answer of `booksOf` gets `householdId`; if one stands in an undeclared file, report NEEDS_CONTEXT.

- [ ] **Step 6: Commit** `feat: a proposal to combine two sets of books has a table (#95)`.

---

### Task 2: The check of a picked account is given out

**Files:**
- Modify: `src/modules/books/closing.ts`
- Test: `src/modules/books/closing.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `takes(account: Account | undefined, old: Kind): account is Account` and `resultKind: Kind`, where `type Kind = Pick<Account, 'type' | 'is_cash' | 'currency'>`, all from `closing.ts`. `Account` is the one of `./visible`.

- [ ] **Step 1: Write the failing test.** In `closing.test.ts` import `resultKind, takes, toCarry` from `./closing` and `accountsOf` from `./visible`, and append:

```ts
test('an account takes over one of its own kind and currency, and none that is archived or private', async () => {
  const all = new Map((await accountsOf(next)).map((account) => [account.code, account]))
  const [cash, bank, assets, loans, equity] = ['1000', '1100', '1500', '2500', '3000'].map((code) => all.get(code)!)
  expect(takes(bank, cash)).toBe(true)
  expect(takes(undefined, cash)).toBe(false)
  expect(takes(assets, cash)).toBe(false)
  expect(takes(cash, assets)).toBe(false)
  expect(takes(loans, assets)).toBe(false)
  expect(takes({ ...bank, currency: 'USD' }, cash)).toBe(false)
  expect(takes({ ...bank, currency: 'USD' }, { ...cash, currency: 'USD' })).toBe(true)
  expect(takes({ ...bank, archived_at: new Date() }, cash)).toBe(false)
  expect(takes({ ...bank, private: true }, cash)).toBe(false)
  expect(takes(equity, resultKind)).toBe(true)
  expect(takes(loans, resultKind)).toBe(false)
})
```

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run src/modules/books/closing.test.ts`. First add `takes` as a stub that returns `false`, so that the test fails on its own assertion.

- [ ] **Step 3: Implement.** In `closing.ts`, above `lineOf`:

```ts
type Kind = Pick<Account, 'type' | 'is_cash' | 'currency'>

/** What the result of all years asks of the account that takes it. */
export const resultKind: Kind = { type: 'equity', is_cash: false, currency: null }

/** Whether an account of the new books can take over one of this kind. */
export const takes = (account: Account | undefined, { type, is_cash, currency }: Kind): account is Account =>
  account !== undefined &&
  !account.archived_at &&
  !account.private &&
  account.type === type &&
  account.is_cash === is_cash &&
  account.currency === currency
```

In `carryOver` the function `taking` becomes:

```ts
  /** The account picked, when it can take over one of this kind. */
  const taking = (picked: string | null | undefined, old: Kind) => {
    const account = theirs.get(picked ?? '')
    return takes(account, old) ? account.id : null
  }
```

and `taking(closing.result, { type: 'equity', is_cash: false, currency: null })` becomes `taking(closing.result, resultKind)`.

- [ ] **Step 4: Run** `bash scripts/with-env.sh npx vitest run src/modules/books/closing.test.ts src/modules/books/closing-foreign.test.ts` and `npm run typecheck`. Expected: PASS, the old tests unchanged.

- [ ] **Step 5: Commit** `refactor: what a picked account can take over is asked in one place (#95)`.

---

### Task 3: Who decides

**Files:**
- Modify: `src/modules/access/households.ts`
- Test: `src/modules/access/households.test.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: `decidersOf(on: Pick<Kysely<DB>, 'selectFrom'>, from: string, to: string): Promise<Deciders | null>`, with `export type Person = { id: string; name: string }` and `export type Deciders = { closing: Person | null; staying: Person | null; admins: Person[] }`.

- [ ] **Step 1: Write the failing test.** In `households.test.tsx` import `decidersOf` from `./households` and `addAbleUser` from `./test-support`, and append:

```tsx
test('who decides about two taxpayers: their keepers and the admins who can sign in, in one household only', async () => {
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  await addUser(household, { display_name: 'Tanpa Sandi' })
  await addAbleUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await addAbleUser(household, { display_name: 'Joko Contoh', role: 'manager' })
  const elsewhere = await addHousehold()
  await addAbleUser(elsewhere, { display_name: 'Orang Lain' })
  const [from, to] = [await addTaxpayerOf(siti, household), await addTaxpayerOf(ani, household)]
  const person = (id: string, name: string) => ({ id, name })
  // Siti has no password: like somebody whose sign-in was reset, she is waited for.
  expect(await decidersOf(db, from, to)).toEqual({
    closing: person(siti, 'Siti Contoh'),
    staying: person(ani, 'Ani Contoh'),
    admins: [person(ani, 'Ani Contoh')],
  })

  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
  expect(await decidersOf(db, from, to)).toMatchObject({ closing: null, staying: person(ani, 'Ani Contoh') })
  expect(await decidersOf(db, to, from)).toMatchObject({ closing: person(ani, 'Ani Contoh'), staying: null })

  await db.updateTable('taxpayers').set({ household_id: elsewhere }).where('id', '=', from).execute()
  expect(await decidersOf(db, from, to)).toBeNull()
  expect(await decidersOf(db, randomUUID(), to)).toBeNull()
})
```

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run src/modules/access/households.test.tsx` with a stub `decidersOf` that returns null. Expected: FAIL on the first `toEqual`.

- [ ] **Step 3: Implement.** In `households.ts` import `type { DB } from '@/db/types'`, `sql, type Kysely` from `kysely` and `isAble` from `./requests`, and append:

```ts
export type Person = { id: string; name: string }
/** Whose agreement combining two sets of books needs. A keeper is null when switched off. */
export type Deciders = { closing: Person | null; staying: Person | null; admins: Person[] }

/**
 * The keepers of two taxpayers of one household and its admins who can sign in; null when it is not one household. A
 * keeper without a password at the moment, because their sign-in was reset, is named too. It asks for no permission and
 * reads through the connection it is given: the caller compares the signed-in user with the answer.
 */
export async function decidersOf(
  on: Pick<Kysely<DB>, 'selectFrom'>,
  from: string,
  to: string
): Promise<Deciders | null> {
  const kept = await on
    .selectFrom('taxpayers')
    .innerJoin('users', 'users.id', 'keeper_user_id')
    .select(['taxpayers.id as taxpayer', 'taxpayers.household_id as household'])
    .select(['users.id', 'display_name as name', 'switched_off_at'])
    .where('taxpayers.id', 'in', [from, to])
    .execute()
  const [closing, staying] = [from, to].map((id) => kept.find(({ taxpayer }) => taxpayer === id))
  if (!closing || !staying || closing.household !== staying.household) return null
  const admins = await on
    .selectFrom('users')
    .select(['id', 'display_name as name'])
    .where('household_id', '=', closing.household)
    .where('role', '=', 'admin')
    .where(isAble)
    .orderBy('display_name')
    .orderBy('id')
    .execute()
  const keeperOf = ({ id, name, switched_off_at }: typeof closing) => (switched_off_at ? null : { id, name })
  return { closing: keeperOf(closing), staying: keeperOf(staying), admins }
}
```

- [ ] **Step 4: Run** the same test file, `src/modules/access/requests.test.ts` (the modules import each other) and `npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: who decides when two sets of books are combined (#95)`.

---

### Task 4: The texts

**Files:**
- Modify: `messages/en/books.json`
- Modify: `messages/id/books.json`
- Modify: `messages/zh/books.json`
- Test: `src/i18n/messages.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: the keys `combine.*` of the screen text `books`.

- [ ] **Step 1:** Put this block, exactly as it is, into `messages/en/books.json` directly before the line `  "open": {`:

```json
  "combine": {
    "link": "Combine other books into these",
    "from": "Books that close",
    "year": "Their last year",
    "show": "Continue",
    "hint": "Pick the account that takes over each balance. If none fits, add one to the chart of accounts of these books first.",
    "takenBy": "Goes to",
    "result": "Result of all years",
    "propose": "Propose",
    "into": "{from} into {to}",
    "explain": "The books of {from} close on {date} and stay readable. What they hold goes into the books of {to} on the next day, with their assets. This cannot be taken back.",
    "sum": "The list counts every entry, hidden ones too. If money was spent from a private account that is empty now, others can work out the sum, not what it was for.",
    "amountsLater": "The amounts show once the keeper of {name}, or an admin in their place, has agreed.",
    "assets": "{count, plural, =0 {No asset goes along.} one {# asset goes along.} other {# assets go along.}}",
    "keeperOf": "Keeper of {name}",
    "admin": "Admin of the household",
    "byAdmin": "switched off; an admin agrees for them",
    "agreed": "agreed",
    "notYet": "not yet",
    "agree": "Agree",
    "end": "End the proposal",
    "proposed": "It is proposed to combine {from} into {to}.",
    "endedBy": "{by} ended the proposal to combine {from} into {to} on {date}.",
    "replaced": "A newer proposal has taken the place of this one.",
    "done": "Combined on {date}.",
    "notice": "{from} is to be combined into {to}. Your agreement is asked.",
    "first": "The keeper of the books that close, or an admin in their place, agrees first.",
    "changed": "The books have changed since this was proposed. It has to be proposed again.",
    "over": "This proposal is over.",
    "failed": "That did not work. Nothing was changed."
  },
```

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run src/i18n/messages.test.ts`. Expected: FAIL, naming the `books.combine` keys that `id` and `zh` lack.

- [ ] **Step 3:** The same place in `messages/id/books.json`:

```json
  "combine": {
    "link": "Gabungkan pembukuan lain ke sini",
    "from": "Pembukuan yang ditutup",
    "year": "Tahun terakhirnya",
    "show": "Lanjutkan",
    "hint": "Pilih akun yang mengambil alih tiap saldo. Jika tidak ada yang cocok, tambahkan dulu akun di daftar akun pembukuan ini.",
    "takenBy": "Masuk ke",
    "result": "Hasil semua tahun",
    "propose": "Ajukan",
    "into": "{from} ke {to}",
    "explain": "Pembukuan {from} ditutup pada {date} dan tetap dapat dibaca. Isinya masuk ke pembukuan {to} pada hari berikutnya, beserta asetnya. Ini tidak dapat dibatalkan.",
    "sum": "Daftar ini menghitung semua jurnal, termasuk yang tersembunyi. Jika uang pernah dibelanjakan dari akun pribadi yang kini kosong, orang lain dapat menghitung jumlahnya, bukan untuk apa.",
    "amountsLater": "Jumlahnya tampil setelah pengelola {name}, atau admin sebagai penggantinya, setuju.",
    "assets": "{count, plural, =0 {Tidak ada aset yang ikut pindah.} other {# aset ikut pindah.}}",
    "keeperOf": "Pengelola {name}",
    "admin": "Admin rumah tangga",
    "byAdmin": "dinonaktifkan; admin menyetujui untuknya",
    "agreed": "sudah setuju",
    "notYet": "belum",
    "agree": "Setuju",
    "end": "Akhiri usulan",
    "proposed": "Diusulkan untuk menggabungkan {from} ke {to}.",
    "endedBy": "{by} mengakhiri usulan untuk menggabungkan {from} ke {to} pada {date}.",
    "replaced": "Usulan yang lebih baru telah menggantikan usulan ini.",
    "done": "Digabungkan pada {date}.",
    "notice": "{from} akan digabungkan ke {to}. Persetujuan Anda diminta.",
    "first": "Pengelola pembukuan yang ditutup, atau admin sebagai penggantinya, harus setuju lebih dulu.",
    "changed": "Pembukuan sudah berubah sejak ini diusulkan. Usulan harus diajukan lagi.",
    "over": "Usulan ini sudah berakhir.",
    "failed": "Itu tidak berhasil. Tidak ada yang diubah."
  },
```

and in `messages/zh/books.json`:

```json
  "combine": {
    "link": "将其他账簿并入此账簿",
    "from": "要结清的账簿",
    "year": "其最后年度",
    "show": "继续",
    "hint": "请为每笔余额选择接收科目。如无合适科目，请先在本账簿的会计科目表中添加。",
    "takenBy": "转入",
    "result": "历年累计结果",
    "propose": "提出",
    "into": "{from} 并入 {to}",
    "explain": "{from} 的账簿将于 {date} 结清，之后仍可查阅。其全部余额连同资产于次日转入 {to} 的账簿。此操作无法撤销。",
    "sum": "此列表包含所有分录，包括未显示的分录。如曾从现已清空的私密科目中支出款项，他人可推算出总额，但无法得知用途。",
    "amountsLater": "{name} 的管理者（或代其同意的管理员）同意后才会显示金额。",
    "assets": "{count, plural, =0 {没有资产随同转移。} other {# 项资产随同转移。}}",
    "keeperOf": "{name} 的管理者",
    "admin": "家庭管理员",
    "byAdmin": "已停用；由管理员代为同意",
    "agreed": "已同意",
    "notYet": "尚未同意",
    "agree": "同意",
    "end": "结束此提议",
    "proposed": "已提议将 {from} 并入 {to}。",
    "endedBy": "{by} 已于 {date} 结束将 {from} 并入 {to} 的提议。",
    "replaced": "此提议已被更新的提议取代。",
    "done": "已于 {date} 合并。",
    "notice": "{from} 将并入 {to}，请您确认是否同意。",
    "first": "须由要结清账簿的管理者（或代其同意的管理员）先同意。",
    "changed": "提议之后账簿已有变动，须重新提出。",
    "over": "此提议已结束。",
    "failed": "操作未成功，未作任何更改。"
  },
```

- [ ] **Step 4: Run** the test again and `npx prettier --check messages`. Expected: PASS. `messages.test.ts` itself is not changed.

- [ ] **Step 5: Commit** `feat: the texts for combining two sets of books (#95)`.

---

### Task 5: Pick and propose

**Files:**
- Create: `src/modules/books/combining.ts`
- Test: `src/modules/books/combining.test.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4
- Model: most-capable
- Consumes: `books_combinings`, `bookTexts`, `booksOf().householdId` and the event kinds from Task 1; `takes` and `resultKind` from Task 2; `decidersOf` from Task 3; `combine.*` texts from Task 4.
- Produces, all from `combining.ts`: `type AccountShown = Pick<Account, 'code' | 'name' | 'type' | 'is_cash' | 'flow' | 'tax_line' | 'currency'>`; `combinable(to: string): Promise<{ id: string; name: string }[]>`; `toPick(to: string, from: string, year: string): Promise<Refusal | { ok: true; accounts: (AccountShown & { id: string; options: Option[] })[]; equity: Option[] | null }>` where `Option` stands for `AccountShown & { id: string }` and is not exported; `proposeCombining({ to, from, year, accounts: ReadonlyMap<string, string>, result: string | null }): Promise<Refusal | { ok: true; id: string }>`; and, inside the file for Task 6, `shownOf`, `heldIn`, `Held`, `lockBoth`, `inOneGo`, `NOTHING`.

- [ ] **Step 1: Write the failing tests** in `src/modules/books/combining.test.ts`:

```ts
import { db } from '@/db/client'
import {
  addAbleUser,
  addTaxpayerOf,
  addUser,
  newBrowser,
  signInAs,
} from '@/modules/access/test-support'
import { makeAsset } from '@/modules/assets/test-support'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { combinable, proposeCombining, toPick } from './combining'
import { openBooks } from './ledger'
import { accountId, carry, enter, openBooksOfKeeper, openSecond } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
/** The keeper of the books that close, the keeper of those that go on, and an admin who keeps neither. */
let budi: string
let citra: string
let ani: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper: budi, taxpayer: old } = await openBooksOfKeeper())
  ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  citra = await addAbleUser(household, { display_name: 'Citra Contoh', role: 'manager' })
  await db.updateTable('users').set({ role: 'manager', password_hash: 'set' }).where('id', '=', budi).execute()
  // Cash 7,765,543.42, equity 7,654,321.09 and a result of 111,222.33.
  await move(old, '2025-01-01', '1000', '3000', 7654321.09)
  await move(old, '2025-02-01', '1000', '4000', 111222.33)
  await signInAs(citra)
  next = await openSecond(citra, household)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const refused = (error: string) => ({ ok: false, error })
const denied = refused('denied')
const move = (of: string, date: string, debit: string, credit: string, amount: number) =>
  enter(of, date, [
    [debit, amount],
    [credit, -amount],
  ])
/** The figures above as they could stand in an answer. */
const FIGURES = /7654321|7765543|111222/

/** Each account of the old books to the one with its code. */
async function sameCodes(from = old, to = next) {
  const { rows } = await sql<{ from: string; to: string }>`
    select one.id as from, other.id as to from books_accounts one join books_accounts other using (code)
    where one.taxpayer_id = ${from} and other.taxpayer_id = ${to}`.execute(db)
  return new Map(rows.map(({ from, to }) => [from, to]))
}
/** Proposes as the signed-in user. */
const propose = async (more: Partial<Parameters<typeof proposeCombining>[0]> = {}) =>
  proposeCombining({
    from: old,
    to: next,
    year: '2025',
    accounts: await sameCodes(),
    result: await accountId(next, '3000'),
    ...more,
  })
/** Everything a proposal or a closing could write. */
async function everything() {
  const tables = ['books_combinings', 'books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines', 'assets', 'asset_versions', 'access_events'] // prettier-ignore
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
const combinings = () =>
  db
    .selectFrom('books_combinings')
    .select(['id', 'proposed_by', 'agreed_by', 'ended_as', 'ended_by', 'accounts', 'result_account_id', 'held'])
    .select(sql<string>`day::text`.as('day'))
    .orderBy('created_at')
    .execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id as actor', 'detail']).orderBy('id').execute()

test('books to combine: open ones of other persons in the household and the currency, for the keeper alone', async () => {
  const business = await addTaxpayerOf(budi, household, 'Usaha Contoh')
  await openBooks(business, 'IDR')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', business).execute()
  await openBooks(await addTaxpayerOf(budi, household, 'Dolar Contoh'), 'AUD')
  await addTaxpayerOf(budi, household, 'Belum Contoh')
  const gone = await openSecond(budi, household, 'Tutup Contoh')
  expect(await carry(gone, old, budi)).toEqual({ ok: true })
  expect(await combinable(next)).toEqual([{ id: old, name: 'Toko Contoh' }])
  for (const none of [old, business, gone, 'x', randomUUID()]) expect(await combinable(none)).toEqual([])

  // Neither an admin nor a reader keeps these books, and nobody of another household does.
  const reader = await addAbleUser(household, { role: 'reader' })
  for (const user of [ani, budi, reader]) {
    await signInAs(user)
    expect(await combinable(next)).toEqual([])
    expect(await toPick(next, old, '2025')).toEqual(denied)
    expect(await propose()).toEqual(denied)
  }
  // The keeper of a business is offered nothing for it either.
  await signInAs(budi)
  expect(await combinable(business)).toEqual([])
})

test('a keeper outside the household is offered nothing they may not read, and nobody signed in is sent away', async () => {
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  const far = await addUser(household_id)
  await db.updateTable('taxpayers').set({ keeper_user_id: far }).where('id', '=', next).execute()
  await signInAs(far)
  expect(await combinable(next)).toEqual([])
  expect(await propose()).toEqual(denied)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', far).execute()
  await expect(propose()).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const step of [() => combinable(next), () => toPick(next, old, '2025'), () => propose()])
    await expect(step()).rejects.toThrow('redirect to /sign-in')
  expect(await combinings()).toEqual([])
})

test('the page to pick on gets each account once and what can take it over, and no amount', async () => {
  const asset = await makeAsset(old, budi)
  const [fixed, cash] = [await accountId(old, '1500'), await accountId(old, '1000')]
  // Two lines on one account: one names an asset.
  await signInAs(budi)
  await move(old, '2025-03-01', '1500', '1000', 5)
  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: old, number: 90, current_version: 1, created_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const version = await trx
      .insertInto('books_entry_versions')
      .values({ entry_id: id, version: 1, entry_date: '2025-03-02', description: 'Contoh', saved_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const line = { version_id: version.id, memo: null }
    await trx
      .insertInto('books_lines')
      .values([
        { ...line, position: 1, account_id: fixed, debit: '7.00', credit: '0.00', asset_id: asset },
        { ...line, position: 2, account_id: cash, debit: '0.00', credit: '7.00' },
      ])
      .execute()
  })
  await db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('id', '=', await accountId(next, '1600'))
    .execute()

  await signInAs(citra)
  const picks = await toPick(next, old, '2025')
  if (!picks.ok) throw new Error(picks.error)
  const codes = (some: { code: string }[] | null) => some?.map(({ code }) => code)
  expect(picks.accounts.map(({ code, options }) => [code, codes(options)])).toEqual([
    ['1000', ['1000', '1100']],
    ['1500', ['1200', '1500']],
    ['3000', ['3000']],
  ])
  expect(codes(picks.equity)).toEqual(['3000'])
  const { options, ...first } = picks.accounts[0]
  const shown = { type: 'asset', is_cash: true, flow: 'operating', tax_line: null, currency: null }
  expect(first).toEqual({ id: cash, code: '1000', name: 'Cash', ...shown })
  expect(options[0]).toEqual({ id: await accountId(next, '1000'), code: '1000', name: 'Cash', ...shown })
  expect(JSON.stringify(picks)).not.toMatch(FIGURES)
})

test('without a result there is nothing to pick for it, and a refusal of the closing is the answer', async () => {
  await signInAs(budi)
  await move(old, '2025-04-01', '4000', '3000', 111222.33)
  await signInAs(citra)
  expect(await toPick(next, old, '2025')).toMatchObject({ ok: true, equity: null })
  expect(await toPick(next, old, '2024')).toEqual(refused('closing.later'))
  for (const year of ['2999', '', 'x', '2025-12-31']) expect(await toPick(next, old, year)).toEqual(refused('closing.day'))
})

test('a proposal is stored with the picks that are needed, and the books stay as they were', async () => {
  await makeAsset(old, budi)
  const books = async () => JSON.parse(await everything()).slice(1, -1)
  const before = await books()
  const answer = await propose({ accounts: new Map([...(await sameCodes()), ['x', 'y']]) })
  if (!answer.ok) throw new Error(answer.error)
  expect(await books()).toEqual(before)
  const [cash, equity] = [await accountId(old, '1000'), await accountId(old, '3000')]
  const [{ held, ...stored }, ...others] = await combinings()
  expect(others).toEqual([])
  expect(stored).toEqual({
    id: answer.id,
    day: '2025-12-31',
    proposed_by: citra,
    agreed_by: [],
    ended_as: null,
    ended_by: null,
    accounts: { [cash]: await accountId(next, '1000'), [equity]: await accountId(next, '3000') },
    result_account_id: await accountId(next, '3000'),
  })
  expect(JSON.parse(held)).toEqual({
    lines: [
      { account: cash, asset: null, amount: '7765543.42' },
      { account: equity, asset: null, amount: '-7654321.09' },
    ].sort((one, other) => (one.account < other.account ? -1 : 1)),
    result: '111222.33',
    assets: [expect.any(String)],
  })
  expect(await events()).toEqual([
    {
      kind: 'combining_proposed',
      actor: citra,
      detail: { from: old, to: next, day: '2025-12-31', combining: answer.id },
    },
  ])
})

test('what the closing would refuse is refused at the proposal, and nothing is stored', async () => {
  const refuses = async (error: string, more: Parameters<typeof propose>[0] = {}) => {
    await signInAs(citra)
    const before = await everything()
    expect(await propose(more)).toEqual(refused(error))
    expect(await everything()).toBe(before)
  }
  const cash = await accountId(old, '1000')
  const picks = await sameCodes()
  await refuses('closing.picked', { accounts: new Map([...picks].filter(([from]) => from !== cash)) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, 'x']]) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, await accountId(next, '1500')]]) })
  await refuses('closing.picked', { result: null })
  await refuses('closing.day', { year: '2999' })
  await refuses('closing.later', { year: '2024' })
  await db.updateTable('books_accounts').set({ private: true }).where('id', '=', cash).execute()
  await refuses('closing.private')
})

test('a trial that fails half-way changes nothing, and the log says why', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    expect(await propose()).toEqual(refused('combine.failed'))
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(logged.mock.calls.flat().join(' ')).toContain('never_closed')
})

test('a new proposal for the same old books takes the place of the open one', async () => {
  expect(await propose()).toMatchObject({ ok: true })
  expect(await propose()).toMatchObject({ ok: true })
  expect((await combinings()).map(({ ended_as, ended_by }) => [ended_as, ended_by])).toEqual([
    ['replaced', citra],
    [null, null],
  ])
})

test('two proposals at one moment leave one open', async () => {
  const both = await Promise.all([propose(), propose()])
  expect(both).toMatchObject([{ ok: true }, { ok: true }])
  expect((await combinings()).filter(({ ended_as }) => ended_as === null)).toHaveLength(1)
})

test('a household that changes while the proposal waits for the books is seen under the lock', async () => {
  const accounts = await sameCodes()
  const result = await accountId(next, '3000')
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  let waiting: ReturnType<typeof propose> | undefined
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
    waiting = propose({ accounts, result })
    await connectionsWait(1)
    await trx.updateTable('taxpayers').set({ household_id }).where('id', '=', old).execute()
  })
  expect(await waiting).toEqual(denied)
  expect(await combinings()).toEqual([])
})
```

Import `connectionsWait` from `@/modules/access/test-support` too.

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run src/modules/books/combining.test.ts` with stubs that return `[]` and `refused('denied')`. Expected: FAIL on assertions.

- [ ] **Step 3: Implement** `src/modules/books/combining.ts`:

```ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { filterAllowed, requireUser } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { decidersOf } from '@/modules/access/households'
import { logFailure } from '@/modules/access/requests'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { carryOver, resultKind, takes, toCarry } from './closing'
import { booksOf, bookTexts, lockBooks, refused } from './ledger'
import type { Purchase } from './purchases'
import { accountsOf, type Account } from './visible'

// Combining asks for agreements and not for a permission: who may agree is what `decidersOf` says at that moment. The
// signed-in user, the permissions and the texts are fetched before a transaction begins, because the check uses a
// connection of its own.

type Refusal = ReturnType<typeof refused>

const NOTHING = '0.00'

const shownOf = ({ code, name, type, is_cash, flow, tax_line, currency }: Account) => ({
  code,
  name,
  type,
  is_cash,
  flow,
  tax_line,
  currency,
})
/** What the pages show of an account. */
export type AccountShown = ReturnType<typeof shownOf>

type Holdings = Extract<Awaited<ReturnType<typeof toCarry>>, { ok: true }>
type Held = {
  lines: { account: string; asset: string | null; amount: string; purchases?: Purchase[] }[]
  result: string
  assets: string[]
}

/** What the old books hold, as one text that is the same as long as they hold the same. */
function heldIn({ lines, result, assets }: Holdings): string {
  const keyOf = ({ account, asset }: Held['lines'][number]) => `${account} ${asset ?? ''}`
  const held: Held = {
    lines: lines
      .map(({ account, asset, amount, purchases }) => ({
        account: account.id,
        asset,
        amount,
        ...(purchases && { purchases: purchases.map(({ day, amount, rate, value }) => ({ day, amount, rate, value })) }),
      }))
      .sort((one, other) => (keyOf(one) < keyOf(other) ? -1 : 1)),
    result,
    assets: [...assets].sort(),
  }
  return JSON.stringify(held)
}

/** Locks both books, always in the same order, as `carryOver` does. */
async function lockBoth(trx: Transaction<DB>, one: string, other: string) {
  for (const taxpayer of [one, other].sort()) await lockBooks(trx, taxpayer)
}

/** Runs a step, all of it or nothing. `what` names it in the server's log. */
async function inOneGo<T>(what: string, run: (trx: Transaction<DB>) => Promise<T>): Promise<T | Refusal> {
  try {
    return await db.transaction().execute(run)
  } catch (error) {
    logFailure(what, error)
    return refused('combine.failed')
  }
}

/** The books that can be combined into these, by name: none for anybody but the keeper of these. */
export async function combinable(to: string): Promise<{ id: string; name: string }[]> {
  const user = await requireUser()
  const books = await booksOf(to)
  if (!books?.currency || books.closed || books.keeperId !== user.id || books.kind !== 'person') return []
  const others = await db
    .selectFrom('taxpayers')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .select(['taxpayers.id', 'taxpayers.name'])
    .where('household_id', '=', books.householdId)
    .where('kind', '=', 'person')
    .where('currency', '=', books.currency)
    .where('closed_on', 'is', null)
    .where('taxpayers.id', '!=', to)
    .orderBy('taxpayers.name')
    .orderBy('taxpayers.id')
    .execute()
  const resourceOf = ({ id }: { id: string }) => ({ taxpayer: id })
  return filterAllowed('books.account.view', await filterAllowed('books.report.view', others, resourceOf), resourceOf)
}

/**
 * The accounts of the old books that need a pick, each with those that can take it over; `equity` are those for the
 * result, or null when there is none. It names no amount, because the keeper of the old books has not agreed yet.
 */
export async function toPick(to: string, from: string, year: string) {
  if (!(await combinable(to)).some(({ id }) => id === from)) return refused('denied')
  const holds = await toCarry(db, from, `${year}-12-31`)
  if (!holds.ok) return holds
  const theirs = await accountsOf(to)
  const optionsFor = (old: Parameters<typeof takes>[1]) =>
    theirs.filter((account) => takes(account, old)).map((account) => ({ id: account.id, ...shownOf(account) }))
  // An account that names several assets has several lines.
  const accounts = new Map(holds.lines.map(({ account }) => [account.id, account]))
  return {
    ok: true as const,
    accounts: [...accounts.values()].map((account) => ({
      id: account.id,
      ...shownOf(account),
      options: optionsFor(account),
    })),
    equity: holds.result === NOTHING ? null : optionsFor(resultKind),
  }
}

type Picks = {
  to: string
  from: string
  /** The last year of the old books. */
  year: string
  /** The account of the new books picked for each account of the old ones, by id, as the browser sent them. */
  accounts: ReadonlyMap<string, string>
  result: string | null
}

/**
 * Stores a proposal, in the place of one that is open for the same old books. The whole closing is run first and taken
 * back, so that what it would refuse at the end is refused now.
 */
export async function proposeCombining({ to, from, year, accounts, result }: Picks) {
  const user = await requireUser()
  if (!(await combinable(to)).some(({ id }) => id === from)) return refused('denied')
  const t = await bookTexts()
  const day = `${year}-12-31`

  return inOneGo('proposing to combine books', async (trx) => {
    // Before the savepoint: going back to it gives up every lock taken after it.
    await lockBoth(trx, from, to)
    const people = await decidersOf(trx, from, to)
    if (people?.staying?.id !== user.id) return refused('denied')
    const holds = await toCarry(trx, from, day)
    if (!holds.ok) return holds
    const needed = holds.lines.flatMap(({ account: { id } }) => {
      const into = accounts.get(id)
      return into === undefined ? [] : [[id, into] as const]
    })
    const into = { accounts: new Map(needed), result: holds.result === NOTHING ? null : result }

    await sql`savepoint trial`.execute(trx)
    const trial = await carryOver(trx, { from, to, day, by: user.id, t, ...into })
    await sql`rollback to savepoint trial`.execute(trx)
    if (!trial.ok) return trial

    await trx
      .updateTable('books_combinings')
      .set({ ended_as: 'replaced', ended_at: sql`now()`, ended_by: user.id })
      .where('from_taxpayer_id', '=', from)
      .where('ended_as', 'is', null)
      .execute()
    const { id } = await trx
      .insertInto('books_combinings')
      .values({
        from_taxpayer_id: from,
        to_taxpayer_id: to,
        day,
        accounts: JSON.stringify(Object.fromEntries(into.accounts)),
        result_account_id: into.result,
        held: heldIn(holds),
        proposed_by: user.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
    await writeEvent(trx, { kind: 'combining_proposed', actor: user.id, detail: { from, to, day, combining: id } })
    return { ok: true as const, id }
  })
}
```

`bookTexts()` gives a translator whose keys next-intl types; if TypeScript does not take it as `Closing['t']`, say so in the report and do not cast before trying `t: (key, values) => t(key, values)`.

- [ ] **Step 4: Run** the test file and `npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: the keeper of the books that go on proposes to combine others into them (#95)`.

---

### Task 6: Agree, end and look

**Files:**
- Modify: `src/modules/books/combining.ts`
- Test: `src/modules/books/combining.test.ts`
- Test: `src/modules/books/lock.test.ts`

**Interfaces:**
- Depends: 1, 2, 3, 5
- Model: most-capable
- Consumes: from Task 5 in the same file `shownOf`, `heldIn`, `Held`, `lockBoth`, `inOneGo`, `NOTHING`, `AccountShown`, and in the test file `propose`, `sameCodes`, `everything`, `combinings`, `events`, `move`, `FIGURES` and the people `budi` (keeper of the closing books `old`, manager), `citra` (keeper of `next`, manager), `ani` (admin); `takes`, `resultKind`, `carryOver`, `toCarry` from Task 2; `Deciders`, `decidersOf` from Task 3; the table and event kinds from Task 1.
- Produces: `agreeToCombining(id: string): Promise<Answer>`, `endCombining(id: string): Promise<Answer>`, `combiningOf(id: string): Promise<Combining | null>`, `combiningOn(taxpayer: string): Promise<Combining | null>`, `combiningsWaiting(): Promise<{ id: string; from: string; to: string }[]>` (names), and `export type Combining`, all from `combining.ts`.

- [ ] **Step 1: Write the failing tests.** Append to `combining.test.ts`, with these imports added to the ones there: `agreeToCombining, combiningOf, combiningOn, combiningsWaiting, endCombining` from `./combining`, `heldOn` from `./purchases`, `storedAccount` from `./accounts`, `addForeignCash, buy, enterForeign, out` from `./test-support`.

```ts
/** Signs somebody in and answers for them. */
const as = async <T>(user: string, step: () => Promise<T>) => {
  await signInAs(user)
  return step()
}
const ok = { ok: true }
/** A proposal of the keeper of the books that go on. */
async function proposed() {
  const answer = await as(citra, propose)
  if (!answer.ok) throw new Error(answer.error)
  return answer.id
}
const agreeAs = (user: string, id: string) => as(user, () => agreeToCombining(id))
const lookAs = (user: string, id: string) => as(user, () => combiningOf(id))
const setUser = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
const keep = (taxpayer: string, keeper_user_id: string) =>
  db.updateTable('taxpayers').set({ keeper_user_id }).where('id', '=', taxpayer).execute()
const closedInto = async (taxpayer = old) =>
  (
    await db
      .selectFrom('books_ledgers')
      .select('carried_into')
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
  ).carried_into
const carriedEntries = () =>
  db.selectFrom('books_entries').select(['taxpayer_id', 'created_by']).where('carried', '=', true).execute()
const stateOf = async (id: string) => {
  const { ended_as, ended_by, agreed_by } = (await combinings()).find((one) => one.id === id)!
  return { ended_as, ended_by, agreed_by }
}

test('three people: the closing keeper agrees first, and with the last agreement the books close', async () => {
  const id = await proposed()
  const before = await everything()
  for (const user of [citra, ani]) expect(await agreeAs(user, id)).toEqual(refused('combine.first'))
  expect(await everything()).toBe(before)

  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  // Once more changes nothing.
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await stateOf(id)).toEqual({ ended_as: null, ended_by: null, agreed_by: [budi, citra] })
  expect(await closedInto()).toBeNull()

  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await stateOf(id)).toEqual({ ended_as: 'done', ended_by: ani, agreed_by: [budi, citra, ani] })
  expect(await closedInto()).toBe(next)
  expect(await carriedEntries()).toEqual(expect.arrayContaining([old, next].map((taxpayer_id) => ({ taxpayer_id, created_by: ani })))) // prettier-ignore
  const detail = { from: old, to: next, day: '2025-12-31', combining: id }
  expect((await events()).slice(-5)).toEqual([
    { kind: 'combining_proposed', actor: citra, detail },
    { kind: 'combining_agreed', actor: budi, detail },
    { kind: 'combining_agreed', actor: citra, detail },
    { kind: 'combining_agreed', actor: ani, detail },
    { kind: 'books_combined', actor: ani, detail },
  ])
  expect(await agreeAs(ani, id)).toEqual(refused('combine.over'))
  expect(await as(ani, () => endCombining(id))).toEqual(refused('combine.over'))
})

test('one person who keeps both books and is an admin agrees once', async () => {
  await setUser(citra, { role: 'admin' })
  await keep(old, citra)
  const id = await proposed()
  expect(await lookAs(citra, id)).toMatchObject({ details: { canAgree: true, result: { amount: '111222.33' } } })
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('one person with two roles agrees once for both', async () => {
  // Both keepers in one, and the admin is somebody else.
  await keep(old, citra)
  let id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  // The keeper of the closing books as an admin: only the other keeper is missing.
  await keep(old, budi)
  await setUser(budi, { role: 'admin' })
  id = await proposed()
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('the keeper of the books that go on as an admin still waits for the other keeper', async () => {
  await setUser(citra, { role: 'admin' })
  const id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin stands in for a closing keeper who is switched off, and goes first', async () => {
  await setUser(budi, { switched_off_at: new Date() })
  const id = await proposed()
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect((await lookAs(citra, id))!.details).toMatchObject({ canAgree: false, people: { closing: null } })
  expect(JSON.stringify(await lookAs(citra, id))).not.toMatch(FIGURES)
  expect((await lookAs(ani, id))!.details).toMatchObject({ canAgree: true, result: { amount: '111222.33' } })
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('the agreement of an admin stands in only while the keeper is switched off', async () => {
  await setUser(budi, { switched_off_at: new Date() })
  const id = await proposed()
  expect(await agreeAs(ani, id)).toEqual(ok)
  await setUser(budi, { switched_off_at: null })
  expect(await agreeAs(citra, id)).toEqual(refused('combine.first'))
  expect(JSON.stringify(await lookAs(citra, id))).not.toMatch(FIGURES)
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(citra, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin agrees for a keeper of the books that go on who was switched off after proposing', async () => {
  const id = await proposed()
  await setUser(citra, { switched_off_at: new Date() })
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an agreement counts only while its giver has the role, and a change can leave the closing to a press', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await setUser(citra, { role: 'admin' })
  await agreeAs(ani, id)
  // Citra is still missing; when Budi keeps those books too, everybody needed has agreed.
  await keep(next, budi)
  expect(await closedInto()).toBeNull()
  expect((await lookAs(ani, id))!.details).toMatchObject({ canAgree: true })
  expect(await as(ani, combiningsWaiting)).toEqual([{ id, from: 'Toko Contoh', to: 'Warung Contoh' }])
  // An admin whose role went counts no more.
  await setUser(ani, { role: 'manager' })
  expect((await lookAs(budi, id))!.details).toMatchObject({ canAgree: false })
  expect(await agreeAs(ani, id)).toEqual(denied)
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBeNull()
  await setUser(ani, { role: 'admin' })
  expect(await agreeAs(budi, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('an admin who comes after both keepers have agreed confirms in the place of the one who went', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const joko = await addAbleUser(household, { display_name: 'Joko Contoh' })
  await setUser(ani, { role: 'manager' })
  expect(await agreeAs(ani, id)).toEqual(denied)
  expect(await as(joko, combiningsWaiting)).toEqual([{ id, from: 'Toko Contoh', to: 'Warung Contoh' }])
  expect(await agreeAs(joko, id)).toEqual(ok)
  expect(await closedInto()).toBe(next)
})

test('whoever has no role learns nothing and changes nothing', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  const elsewhere = await addHousehold()
  const nobodies = [
    await addAbleUser(household, { role: 'manager' }),
    await addAbleUser(household, { role: 'reader' }),
    await addAbleUser(elsewhere),
    await addAbleUser(elsewhere, { server_admin: true }),
  ]
  const before = await combinings()
  for (const user of nobodies) {
    await signInAs(user)
    expect(await combiningOf(id)).toBeNull()
    expect(await combiningOn(old)).toBeNull()
    expect(await combiningOn(next)).toBeNull()
    expect(await combiningsWaiting()).toEqual([])
    expect(await agreeToCombining(id)).toEqual(denied)
    expect(await endCombining(id)).toEqual(denied)
  }
  await signInAs(ani)
  for (const none of ['', 'x', id.toUpperCase(), randomUUID()]) {
    expect(await combiningOf(none)).toBeNull()
    expect(await agreeToCombining(none)).toEqual(denied)
    expect(await endCombining(none)).toEqual(denied)
  }
  const steps: ((id: string) => Promise<unknown>)[] = [
    combiningOf,
    agreeToCombining,
    endCombining,
    combiningOn,
    combiningsWaiting,
  ]
  // Switched off with a session left, and signed out.
  await setUser(ani, { switched_off_at: new Date() })
  for (const step of steps) await expect(step(id)).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const step of steps) await expect(step(id)).rejects.toThrow('redirect to /sign-in')
  expect(await combinings()).toEqual(before)
})

test('the amounts are in no answer for the others until the closing keeper has agreed', async () => {
  await makeAsset(old, budi)
  const id = await proposed()
  const cash = { code: '1000', name: 'Cash', type: 'asset', is_cash: true, flow: 'operating', tax_line: null, currency: null } // prettier-ignore
  const equity = { ...cash, code: '3000', name: 'Equity', type: 'equity', is_cash: false, flow: 'financing' }
  const common = {
    id,
    from: 'Toko Contoh',
    to: 'Warung Contoh',
    day: '2025-12-31',
    endedAs: null,
    endedOn: null,
    endedBy: null,
  }
  const details = {
    country: 'ID',
    currency: 'IDR',
    changed: false,
    canAgree: false,
    hasAmounts: false,
    lines: [
      { old: cash, into: cash },
      { old: equity, into: equity },
    ],
    result: { into: equity },
    assets: null,
    people: {
      closing: { name: 'Budi Contoh', agreed: false },
      staying: { name: 'Citra Contoh', agreed: false },
      admins: { names: ['Ani Contoh'], agreed: false },
    },
  }
  for (const user of [citra, ani]) {
    expect(await lookAs(user, id)).toEqual({ ...common, details })
    expect(JSON.stringify([await combiningOn(old), await combiningOn(next), await combiningsWaiting()])).not.toMatch(FIGURES) // prettier-ignore
  }
  const withAmounts = {
    ...details,
    hasAmounts: true,
    lines: [
      { old: cash, into: cash, amount: '7765543.42' },
      { old: equity, into: equity, amount: '7654321.09' },
    ],
    result: { into: equity, amount: '111222.33' },
    assets: 1,
  }
  expect(await lookAs(budi, id)).toEqual({ ...common, details: { ...withAmounts, canAgree: true } })
  await agreeAs(budi, id)
  const people = { ...details.people, closing: { name: 'Budi Contoh', agreed: true } }
  for (const user of [citra, ani])
    expect(await lookAs(user, id)).toEqual({ ...common, details: { ...withAmounts, canAgree: true, people } })
  // They stay after the closing.
  await agreeAs(citra, id)
  await agreeAs(ani, id)
  expect(await lookAs(citra, id)).toMatchObject({ endedAs: 'done', endedBy: 'Ani Contoh', details: { lines: withAmounts.lines, canAgree: false, changed: false } }) // prettier-ignore
})

test('a proposer who has no role any more sees the title, may end it, and gets nothing of the books', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await keep(next, ani)
  const seen = await lookAs(citra, id)
  expect(seen).toMatchObject({ from: 'Toko Contoh', to: 'Warung Contoh', details: null })
  expect(JSON.stringify(seen)).not.toMatch(FIGURES)
  expect(await combiningsWaiting()).toEqual([])
  expect(await agreeToCombining(id)).toEqual(denied)
  expect(await endCombining(id)).toEqual(ok)
  expect(await stateOf(id)).toMatchObject({ ended_as: 'refused', ended_by: citra })
})

test('when one of the two moves to another household only the proposer is left, to end it', async () => {
  const id = await proposed()
  await db
    .updateTable('taxpayers')
    .set({ household_id: await addHousehold() })
    .where('id', '=', old)
    .execute()
  for (const user of [budi, ani]) {
    expect(await lookAs(user, id)).toBeNull()
    expect(await agreeToCombining(id)).toEqual(denied)
    expect(await endCombining(id)).toEqual(denied)
  }
  expect(await lookAs(citra, id)).toMatchObject({ details: null })
  expect(await as(citra, () => endCombining(id))).toEqual(ok)
})

test('a change of what the old books hold ends the agreeing, and one that carries the same does not', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await as(budi, () => move(old, '2025-05-01', '4000', '4100', 5))
  expect((await lookAs(citra, id))!.details!.changed).toBe(false)
  expect(await agreeAs(citra, id)).toEqual(ok)

  await as(budi, () => move(old, '2025-06-01', '1100', '1000', 5))
  expect((await lookAs(ani, id))!.details!.changed).toBe(true)
  expect(await combiningsWaiting()).toEqual([])
  expect(await agreeAs(ani, id)).toEqual(refused('combine.changed'))
  expect(await closedInto()).toBeNull()

  const again = await proposed()
  await as(budi, () => move(old, '2026-01-01', '1000', '4000', 5))
  expect(await agreeAs(budi, again)).toEqual(refused('combine.changed'))
  expect(await stateOf(again)).toMatchObject({ agreed_by: [] })
})

test('a pick that can no longer take its balance shows, and the closing refuses it with the agreement', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const picked = await accountId(next, '1000')
  const setPicked = (values: object) => db.updateTable('books_accounts').set(values).where('id', '=', picked).execute()
  await setPicked({ archived_at: new Date() })
  expect((await lookAs(ani, id))!.details).toMatchObject({ changed: true })
  const before = await everything()
  expect(await agreeAs(ani, id)).toEqual(refused('closing.picked'))
  expect(await everything()).toBe(before)
  await setPicked({ archived_at: null })
  await db.deleteFrom('books_accounts').where('id', '=', picked).execute()
  expect((await lookAs(ani, id))!.details).toMatchObject({ changed: true, lines: [{ into: null }, {}] })
})

test('new books that closed meanwhile take over nothing', async () => {
  const id = await proposed()
  const third = await as(citra, () => openSecond(citra, household, 'Kios Contoh'))
  expect(await carry(next, third, citra, { accounts: new Map(), result: null })).toEqual(ok)
  expect((await lookAs(budi, id))!.details).toMatchObject({ changed: true })
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  expect(await agreeAs(ani, id)).toEqual(refused('closed'))
  expect(await closedInto()).toBeNull()
})

test('a closing that fails half-way leaves both books and the agreements as they were', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    expect(await agreeAs(ani, id)).toEqual(refused('combine.failed'))
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(logged.mock.calls.flat().join(' ')).toContain('never_closed')
  expect(await agreeAs(ani, id)).toEqual(ok)
})

/** Starts the steps one after the other while the books are locked, each as its user, and lets them go together. */
async function atOnce(...steps: [user: string, step: () => Promise<unknown>][]) {
  const answers: Promise<unknown>[] = []
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
    for (const [user, step] of steps) {
      await signInAs(user)
      answers.push(step())
      // It has read who is signed in once it waits for the books.
      await connectionsWait(answers.length)
    }
  })
  return Promise.all(answers)
}

test('the last two agreements at one moment close the books once', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  const agree = () => agreeToCombining(id)
  expect(await atOnce([citra, agree], [ani, agree])).toEqual([ok, ok])
  expect(await stateOf(id)).toMatchObject({ ended_as: 'done', agreed_by: [budi, citra, ani] })
  expect(await carriedEntries()).toHaveLength(2)
  expect((await events()).filter(({ kind }) => kind === 'books_combined')).toHaveLength(1)
})

test('the last agreement pressed twice closes the books once', async () => {
  const id = await proposed()
  await agreeAs(budi, id)
  await agreeAs(citra, id)
  const agree = () => agreeToCombining(id)
  expect(await atOnce([ani, agree], [ani, agree])).toEqual([ok, refused('combine.over')])
  expect(await carriedEntries()).toHaveLength(2)
})

test('a proposal that is ended or replaced while somebody agrees is over for them', async () => {
  const ended = await proposed()
  await agreeAs(budi, ended)
  await agreeAs(citra, ended)
  expect(await atOnce([citra, () => endCombining(ended)], [ani, () => agreeToCombining(ended)])).toEqual([
    ok,
    refused('combine.over'),
  ])
  const replaced = await proposed()
  await agreeAs(budi, replaced)
  await agreeAs(citra, replaced)
  const picks = { accounts: await sameCodes(), result: await accountId(next, '3000') }
  expect(await atOnce([citra, () => propose(picks)], [ani, () => agreeToCombining(replaced)])).toEqual([
    { ok: true, id: expect.any(String) },
    refused('combine.over'),
  ])
  expect(await closedInto()).toBeNull()
})

test('foreign money arrives with its own days and rates, and no page gets them', async () => {
  await addForeignCash(old, budi)
  await addForeignCash(next, citra)
  await signInAs(budi)
  await enterForeign(old, '2025-01-05', [buy('1010', '100', '14321'), ['3000', -1432100]])
  await enterForeign(old, '2025-02-10', [buy('1010', '100', '16789'), ['3000', -1678900]])
  await enterForeign(old, '2025-03-01', [out('1010', '150', '2271550'), ['5000', 2271550]])
  const heldBy = async (of: string) => heldOn((await storedAccount(of, await accountId(of, '1010')))!)
  const before = await heldBy(old)
  expect(before).toMatchObject([{ day: '2025-02-10', amount: '50.00', rate: '16789', value: '839450.00' }])

  const picks = await as(citra, () => toPick(next, old, '2025'))
  const id = await proposed()
  // An agreement counts for these days and rates too.
  const { held } = await db.selectFrom('books_combinings').select('held').executeTakeFirstOrThrow()
  const [{ day, amount, rate, value }] = before
  expect(held).toMatchObject({
    lines: expect.arrayContaining([expect.objectContaining({ purchases: [{ day, amount, rate, value }] })]),
  })
  for (const user of [citra, ani]) expect(JSON.stringify(await lookAs(user, id))).not.toMatch(/839450|50\.00/)
  await agreeAs(budi, id)
  const seen = await lookAs(citra, id)
  expect(seen!.details!.lines.find(({ old }) => old.code === '1010')).toMatchObject({ amount: '839450.00', foreign: '50.00' }) // prettier-ignore
  const given = JSON.stringify([picks, seen, await combiningOn(old), await combiningsWaiting()])
  expect(given).not.toMatch(/16789|2025-02-10|purchases/)

  await agreeAs(citra, id)
  expect(await agreeAs(ani, id)).toEqual(ok)
  expect(await heldBy(next)).toEqual(before)
  expect(await heldBy(old)).toEqual([])
})

test('the line on the page of either books: what is open, or who ended it in the last 30 days', async () => {
  const id = await proposed()
  for (const user of [budi, citra, ani])
    for (const books of [old, next]) expect(await as(user, () => combiningOn(books))).toMatchObject({ id, endedAs: null })
  expect(await combiningOn('x')).toBeNull()
  expect(await as(ani, () => endCombining(id))).toEqual(ok)
  expect((await events()).at(-1)).toMatchObject({ kind: 'combining_ended', actor: ani, detail: { combining: id } })
  expect(await as(budi, () => combiningOn(next))).toMatchObject({ id, endedAs: 'refused', endedBy: 'Ani Contoh' })
  await sql`update books_combinings set ended_at = ended_at - interval '31 days'`.execute(db)
  expect(await combiningOn(next)).toBeNull()

  await sql`update books_combinings set ended_at = now()`.execute(db)
  const done = await proposed()
  for (const user of [budi, citra, ani]) await agreeAs(user, done)
  // The newest one is done, and the page says so itself.
  expect(await combiningOn(old)).toBeNull()
})

test('the bars: only for whoever can agree now', async () => {
  const id = await proposed()
  const waiting = [{ id, from: 'Toko Contoh', to: 'Warung Contoh' }]
  expect(await as(budi, combiningsWaiting)).toEqual(waiting)
  for (const user of [citra, ani]) expect(await as(user, combiningsWaiting)).toEqual([])
  await agreeAs(budi, id)
  expect(await combiningsWaiting()).toEqual([])
  for (const user of [citra, ani]) expect(await as(user, combiningsWaiting)).toEqual(waiting)
  await as(citra, () => endCombining(id))
  expect(await as(ani, combiningsWaiting)).toEqual([])
})
```

Import `addHousehold` from `@/modules/access/test-support` too.

In `src/modules/books/lock.test.ts`, where the pool has two connections, append (it imports `db` and the helpers of `access` with `await import`; import the functions of `./combining` at the top of the file):

```ts
test('nothing of combining asks for another connection while the books are locked', async () => {
  const other = await openSecond(keeper, household)
  await enterForeign(taxpayer, '2025-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  const accounts = new Map([[await accountId(taxpayer, '1000'), await accountId(other, '1000')]])
  const picks = { to: other, from: taxpayer, year: '2025', accounts, result: await accountId(other, '3000') }
  const proposals = await Promise.all([1, 2, 3].map(() => proposeCombining(picks)))
  expect(proposals.every(({ ok }) => ok)).toBe(true)
  const { id } = await db
    .selectFrom('books_combinings')
    .select('id')
    .where('ended_as', 'is', null)
    .executeTakeFirstOrThrow()
  const answers = await Promise.all([1, 2, 3].map(() => agreeToCombining(id)))
  expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
  expect(await endCombining(id)).toEqual({ ok: false, error: 'combine.over' })
})
```

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run src/modules/books/combining.test.ts src/modules/books/lock.test.ts` with stubs (`refused('denied')`, null, `[]`). Expected: FAIL on assertions.

- [ ] **Step 3: Implement.** Append to `combining.ts`; `type Answer` comes from `./ledger`, `minus` from `./reports`, `sumOf` from `./money`, `settingsOf, today` from `./today`, `isId, type Reader` from `./visible`, `type Deciders` from `@/modules/access/households`.

```ts
/** Whose agreement comes first: they see the amounts before anybody else does. */
const firstOf = ({ closing, admins }: Deciders) => (closing ? [closing] : admins)

const isAmong = (people: ({ id: string } | null)[], user: string) => people.some((person) => person?.id === user)

const isDecider = ({ closing, staying, admins }: Deciders, user: string) => isAmong([closing, staying, ...admins], user)

/** For a keeper who is switched off the agreement of the admin stands. */
const isComplete = ({ closing, staying, admins }: Deciders, agreed: string[]) =>
  [closing, staying].every((keeper) => !keeper || agreed.includes(keeper.id)) &&
  admins.some(({ id }) => agreed.includes(id))

/** Whether one of those who go first is the user or has agreed. */
const isPastFirst = (people: Deciders, agreed: string[], user: string) =>
  [user, ...agreed].some((one) => isAmong(firstOf(people), one))

const stored = (on: Reader, id: string) =>
  on
    .selectFrom('books_combinings')
    .select(['id', 'from_taxpayer_id as from', 'to_taxpayer_id as to', 'result_account_id as result', 'held'])
    .select(['proposed_by as proposer', 'agreed_by as agreed', 'ended_at as endedAt', 'ended_by as endedBy'])
    .select(sql<'done' | 'refused' | 'replaced' | null>`ended_as`.as('endedAs'))
    .select(sql<Record<string, string>>`accounts`.as('accounts'))
    .select(sql<string>`day::text`.as('day'))
    .where('id', '=', id)

/** The proposal with both books and its own row locked, and who decides now; null when there is none. */
async function locked(trx: Transaction<DB>, id: string) {
  const found = await stored(trx, id).executeTakeFirst()
  if (!found) return null
  await lockBoth(trx, found.from, found.to)
  const one = await stored(trx, id).forNoKeyUpdate().executeTakeFirstOrThrow()
  return { one, people: await decidersOf(trx, one.from, one.to) }
}

/** The signed-in user agrees, in every role they have. The last agreement that is needed closes the books. */
export async function agreeToCombining(id: string): Promise<Answer> {
  const user = await requireUser()
  if (!isId(id)) return refused('denied')
  const t = await bookTexts()

  return inOneGo<Answer>(`agreeing to the proposal ${id}`, async (trx) => {
    const found = await locked(trx, id)
    if (!found?.people || !isDecider(found.people, user.id)) return refused('denied')
    const { one, people } = found
    const { from, to, day } = one
    if (one.endedAs) return refused('combine.over')
    if (!isPastFirst(people, one.agreed, user.id)) return refused('combine.first')
    const holds = await toCarry(trx, from, day)
    if (!holds.ok || heldIn(holds) !== one.held) return refused('combine.changed')

    const isNew = !one.agreed.includes(user.id)
    const agreed_by = isNew ? [...one.agreed, user.id] : one.agreed
    const isDone = isComplete(people, agreed_by)
    if (isDone) {
      // Before the agreement is stored, so that a refusal leaves nothing of it.
      const accounts = new Map(Object.entries(one.accounts))
      const closing = await carryOver(trx, { from, to, day, accounts, result: one.result, by: user.id, t })
      if (!closing.ok) return closing
    }
    await trx
      .updateTable('books_combinings')
      .set({ agreed_by, ...(isDone && { ended_as: 'done', ended_at: sql`now()`, ended_by: user.id }) })
      .where('id', '=', id)
      .execute()
    const event = { actor: user.id, detail: { from, to, day, combining: id } }
    if (isNew) await writeEvent(trx, { kind: 'combining_agreed', ...event })
    if (isDone) await writeEvent(trx, { kind: 'books_combined', ...event })
    return { ok: true }
  })
}

/** Ends an open proposal, for whoever decides about it or made it. */
export async function endCombining(id: string): Promise<Answer> {
  const user = await requireUser()
  if (!isId(id)) return refused('denied')

  return inOneGo<Answer>(`ending the proposal ${id}`, async (trx) => {
    const found = await locked(trx, id)
    if (!found) return refused('denied')
    const { one, people } = found
    if (one.proposer !== user.id && !(people && isDecider(people, user.id))) return refused('denied')
    if (one.endedAs) return refused('combine.over')
    await trx
      .updateTable('books_combinings')
      .set({ ended_as: 'refused', ended_at: sql`now()`, ended_by: user.id })
      .where('id', '=', id)
      .execute()
    const { from, to, day } = one
    await writeEvent(trx, { kind: 'combining_ended', actor: user.id, detail: { from, to, day, combining: id } })
    return { ok: true }
  })
}

type Stored = NonNullable<Awaited<ReturnType<ReturnType<typeof stored>['executeTakeFirst']>>>

const booksNamed = (taxpayer: string) =>
  db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .select(['taxpayers.name', 'country', 'currency', 'closed_on'])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()

/** What a decider sees of the books. The amounts are left out until one who goes first has agreed. */
async function detailsOf(one: Stored, people: Deciders, user: string) {
  const { closing, staying, admins } = people
  const [from, to] = [await booksNamed(one.from), await booksNamed(one.to)]
  const [ours, theirs] = [await accountsOf(one.from), await accountsOf(one.to)]
  const held = JSON.parse(one.held) as Held
  const hasAmounts = isPastFirst(people, one.agreed, user)
  const hasResult = held.result !== NOTHING
  const picked = (id: string | null | undefined) => theirs.find((account) => account.id === id)
  const isOpen = one.endedAs === null

  const rows = ours.flatMap((account) => {
    const lines = held.lines.filter((line) => line.account === account.id)
    return lines.length > 0 ? [{ account, lines, into: picked(one.accounts[account.id]) }] : []
  })
  const forResult = picked(one.result)
  const isChanged = async () => {
    if (to.closed_on || rows.some(({ account, into }) => !takes(into, account))) return true
    if (hasResult && !takes(forResult, resultKind)) return true
    const holds = await toCarry(db, one.from, one.day)
    return !holds.ok || heldIn(holds) !== one.held
  }
  const agreedOf = (keeper: Deciders['closing']) =>
    keeper && { name: keeper.name, agreed: one.agreed.includes(keeper.id) }
  const willing = admins.filter(({ id }) => one.agreed.includes(id))

  return {
    country: from.country,
    currency: from.currency,
    /** The proposal no longer fits the books, so nobody can agree. */
    changed: isOpen && (await isChanged()),
    canAgree:
      isOpen && (one.agreed.includes(user) ? isComplete(people, one.agreed) : isPastFirst(people, one.agreed, user)),
    hasAmounts,
    /** By code. `into` is null when the account picked was removed. An amount is on the side its account grows on. */
    lines: rows.map(({ account, lines, into }) => {
      const sum = sumOf(lines.map(({ amount }) => amount))
      const foreign = lines.flatMap(({ purchases }) => purchases ?? []).map(({ amount }) => amount)
      return {
        old: shownOf(account),
        into: into ? shownOf(into) : null,
        ...(hasAmounts && {
          amount: account.type === 'asset' ? sum : minus('0', sum),
          ...(account.currency && { foreign: sumOf(foreign) }),
        }),
      }
    }),
    /** Null when there is no result to carry. */
    result: hasResult
      ? { into: forResult ? shownOf(forResult) : null, ...(hasAmounts && { amount: held.result }) }
      : null,
    /** How many go along. */
    assets: hasAmounts ? held.assets.length : null,
    /** A keeper is null when an admin agrees for them; the admins are those who agreed, or all of them. */
    people: {
      closing: agreedOf(closing),
      staying: agreedOf(staying),
      admins: { names: (willing.length > 0 ? willing : admins).map(({ name }) => name), agreed: willing.length > 0 },
    },
  }
}

/**
 * What the page of a proposal shows the signed-in user; null for whoever neither decides about it nor made it. `details`
 * is null for whoever made it and has no role any more.
 */
export async function combiningOf(id: string) {
  const user = await requireUser()
  if (!isId(id)) return null
  const one = await stored(db, id).executeTakeFirst()
  if (!one) return null
  const people = await decidersOf(db, one.from, one.to)
  const decides = people !== null && isDecider(people, user.id)
  if (!decides && one.proposer !== user.id) return null
  const [from, to] = [await booksNamed(one.from), await booksNamed(one.to)]
  const by =
    one.endedBy &&
    (await db
      .selectFrom('users')
      .select('display_name as name')
      .where('id', '=', one.endedBy)
      .executeTakeFirstOrThrow())
  return {
    id,
    from: from.name,
    to: to.name,
    day: one.day,
    endedAs: one.endedAs,
    /** The day in the country of the old books, and the name of who ended it; null while it is open. */
    endedOn: one.endedAt && today(settingsOf(from.country).zone, one.endedAt),
    endedBy: by ? by.name : null,
    details: decides ? await detailsOf(one, people, user.id) : null,
  }
}

export type Combining = NonNullable<Awaited<ReturnType<typeof combiningOf>>>

/**
 * The newest open proposal from or into these books, else the newest one when somebody ended it in the last 30 days;
 * among those the signed-in user may see.
 */
export async function combiningOn(taxpayer: string): Promise<Combining | null> {
  await requireUser()
  if (!isId(taxpayer)) return null
  const all = await db
    .selectFrom('books_combinings')
    .select(['id', 'ended_as'])
    .select(sql<boolean>`coalesce(ended_as = 'refused' and ended_at > now() - interval '30 days', true)`.as('counts'))
    .where((where) => where.or([where('from_taxpayer_id', '=', taxpayer), where('to_taxpayer_id', '=', taxpayer)]))
    .orderBy(sql`ended_as is null`, 'desc')
    .orderBy('created_at', 'desc')
    .execute()
  for (const { id, counts } of all) {
    const one = await combiningOf(id)
    if (one) return counts ? one : null
  }
  return null
}

/** The proposals on which the signed-in user can agree now, with the names of both books. */
export async function combiningsWaiting() {
  const user = await requireUser()
  const open = await db
    .selectFrom('books_combinings')
    .innerJoin('taxpayers as old', 'old.id', 'from_taxpayer_id')
    .innerJoin('taxpayers as next', 'next.id', 'to_taxpayer_id')
    .select('books_combinings.id')
    .where('ended_as', 'is', null)
    // Nobody else decides about it; `combiningOf` says whether they do.
    .where((where) =>
      where.or([
        where('old.household_id', '=', user.householdId),
        where('old.keeper_user_id', '=', user.id),
        where('next.keeper_user_id', '=', user.id),
      ])
    )
    .orderBy('books_combinings.created_at')
    .execute()
  const all = []
  for (const { id } of open) all.push(await combiningOf(id))
  return all.flatMap((one) =>
    one?.details?.canAgree && !one.details.changed ? [{ id: one.id, from: one.from, to: one.to }] : []
  )
}
```

`coalesce(…, true)` is for an open one, whose `ended_as` is null. `purchases` and `held` go into no answer.

- [ ] **Step 4: Run** both test files, `src/modules/books/closing.test.ts` and `npm run typecheck`. Expected: PASS.

- [ ] **Step 5: Commit** `feat: both keepers and an admin agree, and the last agreement combines the books (#95)`.

---

### Task 7: The two pages, the line and the bar

**Files:**
- Modify: `src/modules/books/actions.ts`
- Create: `src/modules/books/components/account-words.ts`
- Create: `src/modules/books/components/combine-form.tsx`
- Create: `src/modules/books/components/combining-forms.tsx`
- Create: `src/app/(app)/books/[taxpayer]/combine/page.tsx`
- Create: `src/app/(app)/books/combining/[combining]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Test: `src/app/(app)/books/books.test.tsx`

**Interfaces:**
- Depends: 4, 5, 6
- Model: standard
- Consumes: from Task 5 `combinable`, `toPick`, `proposeCombining`, `AccountShown`; from Task 6 `agreeToCombining`, `endCombining`, `combiningOf`, `combiningOn`, `combiningsWaiting`; from Task 4 the texts `books.combine.*`.
- Produces: the server actions `proposeCombining`, `agreeToCombining`, `endCombining` of `actions.ts`; the pages `/books/[taxpayer]/combine` and `/books/combining/[combining]`.

- [ ] **Step 1: Write the failing tests.** In `books.test.tsx` import the two pages (`CombinePage from './[taxpayer]/combine/page'`, `CombiningPage from './combining/[combining]/page'`), `Notices from '../@notices/notices'`, `agreeToCombining, endCombining, proposeCombining` from `@/modules/books/actions`, `openSecond` from the books' `test-support`, `sql` from `kysely`, and append:

```tsx
const combinePage = (of: string, address: Address = {}) =>
  render(CombinePage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const combiningPage = (combining: string) => render(CombiningPage({ params: Promise.resolve({ combining }) }))
const bars = () => render(Notices())
const formOf = (fields: [name: string, value: string][]) => {
  const form = new FormData()
  for (const [name, value] of fields) form.append(name, value)
  return form
}
/** The text of a page without its tags. */
const textOf = (html: string) =>
  html
    .split(/<[^>]*>/)
    .join(' ')
    .replace(/\s+/g, ' ')
const AMOUNT = /7[.,]?654[.,]?321/

/** The books of Budi, with money, those of Citra, which go on, and Ani, the admin. Citra is signed in. */
async function threePeople() {
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  const citra = await addAbleUser(household, { display_name: 'Citra Contoh', role: 'manager' })
  await db.updateTable('users').set({ role: 'manager', password_hash: 'set' }).where('id', '=', keeper).execute()
  await sale('2025-03-01', 7654321.09)
  await signInAs(citra)
  const next = await openSecond(citra, household)
  return { ani, citra, next }
}
/** Sends the form of the page to pick on, as the signed-in user. */
async function sendPicks(next: string, cash = '1000') {
  return proposeCombining(
    null,
    formOf([
      ['to', next],
      ['from', taxpayer],
      ['year', '2025'],
      ['account', await accountId(taxpayer, '1000')],
      ['into', await accountId(next, cash)],
      ['result', await accountId(next, '3000')],
    ])
  )
}
async function proposedBy(next: string) {
  await expect(sendPicks(next)).rejects.toThrow(/^redirect to \/books\/combining\/[0-9a-f-]{36}$/)
  const open = db.selectFrom('books_combinings').select('id').where('ended_as', 'is', null)
  return (await open.executeTakeFirstOrThrow()).id
}

test('the link and the page to combine are for the keeper of the books that go on', async () => {
  const { ani, citra, next } = await threePeople()
  const link = `href="/books/${next}/combine"`
  expect(await books(next)).toContain(link)
  for (const user of [keeper, ani, await addUser(household, { role: 'reader' })]) {
    await signInAs(user)
    expect(await books(next)).not.toContain(link)
    expect(await combinePage(next)).toContain(DENIED)
  }
  await signInAs(citra)
  expect(await combinePage(taxpayer)).toContain(DENIED)
  expect(await combinePage('x')).toContain(DENIED)
})

test('the page to pick on asks for each account and shows no amount', async () => {
  const { next } = await threePeople()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T16:59:59Z') })
  try {
    let html = await combinePage(next)
    // One set of books to choose from is chosen already, and the years go back to its first entry.
    expect(html).toMatch(new RegExp(`<option[^>]* value="${taxpayer}"[^>]*>Toko Contoh</option>`))
    const years = () => [...html.matchAll(/<option[^>]* value="(\d{4})"/g)].map(([, year]) => year)
    expect(years()).toEqual(['2025'])
    vi.setSystemTime(new Date('2026-12-31T17:00:00Z'))
    html = await combinePage(next)
    expect(years()).toEqual(['2026', '2025'])
  } finally {
    vi.useRealTimers()
  }

  const html = await combinePage(next, { from: taxpayer, year: '2025' })
  contains(html, ['Pick the account that takes over each balance.', 'Goes to', '1000 Cash', 'Result of all years', 'Propose']) // prettier-ignore
  expect(headersOf(html)).toEqual(['Account', 'Type', 'Cash-flow group', 'Tax line', 'Goes to'])
  const selects = [...html.matchAll(/<select[^>]* name="(into|result)".*?<\/select>/g)]
  expect(selects.map(([, name]) => name)).toEqual(['into', 'result'])
  for (const [select] of selects) {
    expect(select).toMatch(/^<select[^>]* required=""/)
    expect(select).toMatch(/<option value=""[^>]*><\/option>/)
  }
  expect(selects[1][0]).toContain('3000 Equity · Financing')
  expect(html).not.toMatch(AMOUNT)

  await db.updateTable('books_accounts').set({ private: true }).where('id', '=', await accountId(taxpayer, '1000')).execute() // prettier-ignore
  const refused = await combinePage(next, { from: taxpayer, year: '2025' })
  expect(refused).toContain('A private account still has a balance.')
  expect(refused).not.toContain('Propose')
})

test('a refused proposal says why and holds no amount', async () => {
  const { next } = await threePeople()
  const answer = await sendPicks(next, '1500')
  expect(answer).toEqual({ ok: false, error: 'closing.picked' })
  await signInAs(keeper)
  expect(await sendPicks(next)).toEqual({ ok: false, error: 'denied' })
})

test('the page of a proposal: who sees it, when the amounts come, and which buttons there are', async () => {
  const { ani, citra, next } = await threePeople()
  const id = await proposedBy(next)
  const later = 'The amounts show once the keeper of Toko Contoh, or an admin in their place, has agreed.'
  const [agree, end] = [/>Agree</, />End the proposal</]
  for (const user of [citra, ani]) {
    await signInAs(user)
    const html = await combiningPage(id)
    contains(html, [
      'Toko Contoh into Warung Contoh',
      'close on 2025-12-31',
      'The list counts every entry',
      later,
      'Keeper of Toko Contoh',
      'Keeper of Warung Contoh',
      'Admin of the household',
      'not yet',
    ])
    expect(html).not.toMatch(AMOUNT)
    expect(html).not.toMatch(agree)
    expect(html).toMatch(end)
    expect(headersOf(html)).toEqual(['Account', 'Goes to'])
    expect(await bars()).not.toContain('combining')
    const line = await books(next)
    contains(line, ['It is proposed to combine Toko Contoh into Warung Contoh.', `href="/books/combining/${id}"`])
    expect(line).not.toMatch(AMOUNT)
  }
  await signInAs(keeper)
  let html = await combiningPage(id)
  expect(html).toMatch(AMOUNT)
  expect(html).toMatch(agree)
  expect(html).not.toContain(later)
  expect(html).toContain('No asset goes along.')
  expect(headersOf(html)).toEqual(['Account', 'Balance', 'Goes to'])
  expect(await bars()).toContain(`href="/books/combining/${id}"`)
  expect(textOf(await bars())).toContain('Toko Contoh is to be combined into Warung Contoh. Your agreement is asked.')

  const answer = await agreeToCombining(null, formOf([['combining', id]]))
  expect(answer).toEqual({ ok: true })
  expect(textOf(await combiningPage(id))).toMatch(/Keeper of Toko Contoh: Budi Contoh · agreed/)
  await signInAs(ani)
  html = await combiningPage(id)
  expect(html).toMatch(AMOUNT)
  expect(html).toMatch(agree)
  await agreeToCombining(null, formOf([['combining', id]]))
  await signInAs(citra)
  expect(await agreeToCombining(null, formOf([['combining', id]]))).toEqual({ ok: true })
  html = await combiningPage(id)
  expect(html).toContain('Combined on ')
  for (const button of [agree, end]) expect(html).not.toMatch(button)
  contains(await books(), ['were carried into the books of'])
  expect(await books()).not.toContain('It is proposed')

  // Of another household, or without a role in this one.
  for (const user of [other, await addUser(household, { role: 'reader' })]) {
    await signInAs(user)
    const refused = await combiningPage(id)
    expect(refused).toContain(DENIED)
    expect(refused).not.toContain('Toko Contoh')
  }
  expect(await combiningPage('x')).toContain(DENIED)
})

test('a proposal that no longer fits offers only to end it, and then says who did', async () => {
  const { ani, next } = await threePeople()
  const id = await proposedBy(next)
  await signInAs(keeper)
  await sale('2025-04-01')
  let html = await combiningPage(id)
  expect(html).toContain('The books have changed since this was proposed.')
  expect(html).not.toMatch(/>Agree</)
  expect(await bars()).not.toContain('combining')
  await signInAs(ani)
  expect(await endCombining(null, formOf([['combining', id]]))).toEqual({ ok: true })
  html = await combiningPage(id)
  expect(html).toContain('Ani Contoh ended the proposal to combine Toko Contoh into Warung Contoh on ')
  expect(html).not.toMatch(/>End the proposal</)
  expect(await books()).toContain('Ani Contoh ended the proposal')
  await sql`update books_combinings set ended_at = ended_at - interval '31 days'`.execute(db)
  expect(await books()).not.toContain('Ani Contoh ended the proposal')
})

test('a keeper who is switched off, and a proposer without a role', async () => {
  const { ani, citra, next } = await threePeople()
  const id = await proposedBy(next)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', keeper).execute()
  await signInAs(ani)
  const html = await combiningPage(id)
  expect(textOf(html)).toContain('Keeper of Toko Contoh: switched off; an admin agrees for them')
  expect(html).not.toContain('Budi Contoh')
  await db.updateTable('taxpayers').set({ keeper_user_id: ani }).where('id', '=', next).execute()
  await signInAs(citra)
  const bare = await combiningPage(id)
  contains(bare, ['Toko Contoh into Warung Contoh', 'End the proposal'])
  for (const none of ['Cash', 'close on', 'Keeper of', 'Goes to', 'Budi Contoh']) expect(bare).not.toContain(none)
  expect(bare).not.toMatch(AMOUNT)
})

test('foreign money stands with its balance on the page of a proposal, without its rates', async () => {
  const { citra, next } = await threePeople()
  await addForeignCash(taxpayer, keeper)
  await addForeignCash(next, citra)
  await signInAs(keeper)
  await enterForeign(taxpayer, '2025-05-10', [buy('1010', '50', '16789'), ['1000', -839450]])
  await signInAs(citra)
  const pick = await combinePage(next, { from: taxpayer, year: '2025' })
  expect(pick).toContain('1010 Kas USD · USD')
  expect(pick).not.toMatch(/839[.,]450|50\.00/)
  const id = await (async () => {
    const pairs = await Promise.all(
      ['1000', '1010'].map(async (code): Promise<[string, string][]> => [
        ['account', await accountId(taxpayer, code)],
        ['into', await accountId(next, code)],
      ])
    )
    const fields: [string, string][] = [['to', next], ['from', taxpayer], ['year', '2025'], ...pairs.flat()] // prettier-ignore
    await expect(proposeCombining(null, formOf([...fields, ['result', await accountId(next, '3000')]]))).rejects.toThrow('redirect') // prettier-ignore
    return (await db.selectFrom('books_combinings').select('id').executeTakeFirstOrThrow()).id
  })()
  await signInAs(keeper)
  const html = await combiningPage(id)
  contains(html, ['IDR 839,450.00', '$50.00'])
  expect(html).not.toMatch(/16[.,]?789|2025-05-10/)
})
```

- [ ] **Step 2: Run** `bash scripts/with-env.sh npx vitest run 'src/app/(app)/books/books.test.tsx'`. With stub pages that return null and stub actions the new tests fail on assertions.

- [ ] **Step 3: The actions.** In `src/modules/books/actions.ts` import `* as combining from './combining'` and append:

```ts
export async function proposeCombining(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    // Each pick stands in the same order as its account.
    const into = texts(form, 'into')
    const answer = await combining.proposeCombining({
      to: text(form, 'to'),
      from: text(form, 'from'),
      year: text(form, 'year'),
      accounts: new Map(texts(form, 'account').map((account, index) => [account, into[index] ?? ''])),
      result: text(form, 'result') || null,
    })
    if (answer.ok) redirect(`/books/combining/${answer.id}`)
    return answer
  })
}

export async function agreeToCombining(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await combining.agreeToCombining(text(form, 'combining'))))
}

export async function endCombining(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await combining.endCombining(text(form, 'combining'))))
}
```

- [ ] **Step 4: The words of an account**, `src/modules/books/components/account-words.ts`:

```ts
import { lineOf, linesOf } from '@/modules/tax/lines'
import { getTranslations } from 'next-intl/server'
import type { AccountShown } from '../combining'

/**
 * What tells one account from another where books are combined, in words. `line` is empty without a tax line, and
 * `hasTax` says whether the country has any. The cash-flow group of a cash account is never used, so it is left out.
 */
export async function accountWords(country: string) {
  const t = await getTranslations('books')
  const tTax = await getTranslations('tax')
  const lines = linesOf(country)
  const wordsOf = (account: AccountShown) => {
    const { code, name, type, is_cash, flow, currency } = account
    const line = lines && lineOf(lines, account)
    return {
      account: `${code} ${name}${currency ? ` · ${currency}` : ''}`,
      type: `${t(`type.${type}`)}${is_cash ? ` · ${t('accounts.isCash')}` : ''}`,
      flow: is_cash ? '' : t(`flow.${flow}`),
      line: line ? tTax(`line.${line}`) : '',
    }
  }
  return {
    hasTax: lines !== null,
    wordsOf,
    /** On one line. */
    inOne: (account: AccountShown) => {
      const words = wordsOf(account)
      return [words.account, words.flow, words.line].filter(Boolean).join(' · ')
    },
  }
}
```

- [ ] **Step 5: The forms.** `src/modules/books/components/combine-form.tsx`:

```tsx
'use client'

import { Select } from '@/components/catalyst/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Option = { id: string; text: string }
/** An account of the old books in words, with those that can take it over. */
export type PickRow = { id: string; account: string; type: string; flow: string; line: string; options: Option[] }

function Pick({ name, label, options }: { name: string; label: string; options: Option[] }) {
  return (
    <Select name={name} aria-label={label} required defaultValue="" className="min-w-56">
      <option value="" />
      {options.map(({ id, text }) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </Select>
  )
}

type Props = {
  action: FormAction
  to: string
  from: string
  year: string
  rows: PickRow[]
  /** The accounts that can take the result; null when there is none. */
  equity: Option[] | null
  hasTax: boolean
}

/** Picks the account that takes over each balance of the old books. It knows no amount. */
export function CombineForm({ action, to, from, year, rows, equity, hasTax }: Props) {
  const t = useTranslations('books')
  const tTax = useTranslations('tax')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={t('combine.link')} className="space-y-6">
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="year" value={year} />
      <Text>{t('combine.hint')}</Text>
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader>{t('entry.account')}</TableHeader>
            <TableHeader>{t('accounts.type')}</TableHeader>
            <TableHeader>{t('accounts.flow')}</TableHeader>
            {hasTax && <TableHeader>{tTax('column.line')}</TableHeader>}
            <TableHeader>{t('combine.takenBy')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ id, account, type, flow, line, options }) => (
            <TableRow key={id}>
              <TableCell className="whitespace-normal">{account}</TableCell>
              <TableCell>{type}</TableCell>
              <TableCell>{flow}</TableCell>
              {hasTax && <TableCell className="whitespace-normal">{line}</TableCell>}
              <TableCell>
                <input type="hidden" name="account" value={id} />
                <Pick name="into" label={account} options={options} />
              </TableCell>
            </TableRow>
          ))}
          {equity && (
            <TableRow>
              <TableCell colSpan={hasTax ? 4 : 3}>{t('combine.result')}</TableCell>
              <TableCell>
                <Pick name="result" label={t('combine.result')} options={equity} />
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('combine.propose')}</PendingButton>
    </form>
  )
}
```

`src/modules/books/components/combining-forms.tsx`:

```tsx
'use client'

import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; combining: string }

export function AgreeForm({ action, combining }: Props) {
  const t = useTranslations('books.combine')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="combining" value={combining} />
      <PendingButton pending={pending}>{t('agree')}</PendingButton>
      <FormError text={refusal} />
    </form>
  )
}

export function EndForm({ action, combining }: Props) {
  const t = useTranslations('books.combine')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="combining" value={combining} />
      <PendingButton plain pending={pending}>
        {t('end')}
      </PendingButton>
      <FormError text={refusal} />
    </form>
  )
}
```

- [ ] **Step 6: The page to pick on**, `src/app/(app)/books/[taxpayer]/combine/page.tsx`:

```tsx
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Select } from '@/components/catalyst/select'
import { Denied } from '@/components/ui/denied'
import { FormError } from '@/components/ui/form-error'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { proposeCombining } from '@/modules/books/actions'
import { combinable, toPick } from '@/modules/books/combining'
import { accountWords } from '@/modules/books/components/account-words'
import { CombineForm } from '@/modules/books/components/combine-form'
import type { Address } from '@/modules/books/components/period-form'
import { booksOf, firstYear } from '@/modules/books/ledger'
import { today } from '@/modules/books/today'
import { getTranslations } from 'next-intl/server'

/** The accounts to pick for one set of old books and its last year, or why they cannot close. */
async function Picks({ to, from, year, country }: { to: string; from: string; year: string; country: string }) {
  const picks = await toPick(to, from, year)
  if (!picks.ok) {
    if (picks.error === 'denied') return <Denied />
    const t = await getTranslations('books')
    return <FormError text={t(picks.error)} />
  }
  const { hasTax, wordsOf, inOne } = await accountWords(country)
  type Options = NonNullable<typeof picks.equity>
  const optionsOf = (options: Options) => options.map((account) => ({ id: account.id, text: inOne(account) }))
  return (
    <CombineForm
      action={proposeCombining}
      to={to}
      from={from}
      year={year}
      rows={picks.accounts.map((account) => ({
        id: account.id,
        ...wordsOf(account),
        options: optionsOf(account.options),
      }))}
      equity={picks.equity && optionsOf(picks.equity)}
      hasTax={hasTax}
    />
  )
}

type Props = { params: Promise<{ taxpayer: string }>; searchParams: Promise<Address> }

export default async function CombinePage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const others = await combinable(taxpayer)
  const books = others.length > 0 ? await booksOf(taxpayer) : null
  if (!books) return <Denied />

  const t = await getTranslations('books')
  const address = await searchParams
  const asked = others.find(({ id }) => id === address.from)
  const from = asked ?? (others.length === 1 ? others[0] : undefined)
  // A year is over when its 31 December is.
  const last = Number(today(books.zone).slice(0, 4)) - 1
  const first = Number((from && (await firstYear(from.id))) ?? last)
  const years = Array.from({ length: Math.max(last - first, 0) + 1 }, (_, back) => String(last - back))
  const year = years.find((year) => year === address.year)

  return (
    <>
      <PageHeader title={t('combine.link')} />
      <div className="mt-8 space-y-10">
        {/* The key puts the choice of a new address into the fields. */}
        <form key={[from?.id, year].join()} className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{t('combine.from')}</Label>
            <Select name="from" required defaultValue={from?.id ?? ''}>
              {!from && <option value="" />}
              {others.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <Label>{t('combine.year')}</Label>
            <Select name="year" defaultValue={year ?? years[0]}>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" outline>
            {t('combine.show')}
          </Button>
        </form>
        {asked && year && (
          <Picks key={`${asked.id} ${year}`} to={taxpayer} from={asked.id} year={year} country={books.country} />
        )}
      </div>
    </>
  )
}
```

- [ ] **Step 7: The page of a proposal**, `src/app/(app)/books/combining/[combining]/page.tsx`:

```tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { agreeToCombining, endCombining } from '@/modules/books/actions'
import { combiningOf, type Combining } from '@/modules/books/combining'
import { accountWords } from '@/modules/books/components/account-words'
import { AgreeForm, EndForm } from '@/modules/books/components/combining-forms'
import { amountFormat } from '@/modules/books/money'
import { getLocale, getTranslations } from 'next-intl/server'

type Details = NonNullable<Combining['details']>

/** What goes over and into which account. The balances are left out while `hasAmounts` is false. */
async function Balances({ details }: { details: Details }) {
  const t = await getTranslations('books')
  const locale = await getLocale()
  const { currency, country, hasAmounts, lines, result } = details
  const show = amountFormat(locale, currency)
  const { inOne } = await accountWords(country)
  const figure = 'text-right tabular-nums'

  return (
    <Table dense>
      <TableHead>
        <TableRow>
          <TableHeader>{t('entry.account')}</TableHeader>
          {hasAmounts && <TableHeader className="text-right">{t('accounts.balance')}</TableHeader>}
          <TableHeader>{t('combine.takenBy')}</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {lines.map(({ old, into, amount, foreign }) => (
          <TableRow key={old.code}>
            <TableCell className="whitespace-normal">{inOne(old)}</TableCell>
            {hasAmounts && (
              <TableCell className={figure}>
                {amount && show(amount)}
                {foreign && old.currency && ` · ${amountFormat(locale, old.currency)(foreign)}`}
              </TableCell>
            )}
            <TableCell className="whitespace-normal">{into && inOne(into)}</TableCell>
          </TableRow>
        ))}
        {result && (
          <TableRow>
            <TableCell>{t('combine.result')}</TableCell>
            {hasAmounts && <TableCell className={figure}>{result.amount && show(result.amount)}</TableCell>}
            <TableCell className="whitespace-normal">{result.into && inOne(result.into)}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

/** Whose agreement is asked, and who has given it. */
async function People({ from, to, people }: { from: string; to: string; people: Details['people'] }) {
  const t = await getTranslations('books.combine')
  const stateOf = (agreed: boolean) => t(agreed ? 'agreed' : 'notYet')
  const { closing, staying, admins } = people
  const rows = [
    { role: t('keeperOf', { name: from }), keeper: closing },
    { role: t('keeperOf', { name: to }), keeper: staying },
  ].map(({ role, keeper }) => `${role}: ${keeper ? `${keeper.name} · ${stateOf(keeper.agreed)}` : t('byAdmin')}`)

  return (
    <ul className="space-y-2">
      {[...rows, `${t('admin')}: ${admins.names.join(', ')} · ${stateOf(admins.agreed)}`].map((row, index) => (
        <li key={index}>
          <Text>{row}</Text>
        </li>
      ))}
    </ul>
  )
}

export default async function CombiningPage({ params }: { params: Promise<{ combining: string }> }) {
  await requireUser()
  const combining = await combiningOf((await params).combining)
  if (!combining) return <Denied />

  const t = await getTranslations('books.combine')
  const { id, from, to, day, endedAs, endedOn, endedBy, details } = combining

  return (
    <>
      <PageHeader title={t('into', { from, to })} />
      <div className="mt-8 space-y-8">
        {details && (
          <>
            <Text>{t('explain', { from, to, date: day })}</Text>
            <Text>{t('sum')}</Text>
            {!details.hasAmounts && <Text>{t('amountsLater', { name: from })}</Text>}
            <Balances details={details} />
            {details.assets !== null && <Text>{t('assets', { count: details.assets })}</Text>}
            <People from={from} to={to} people={details.people} />
          </>
        )}
        {endedAs === null && (
          <div className="space-y-4">
            {details?.changed && <Text>{t('changed')}</Text>}
            {details?.canAgree && !details.changed && <AgreeForm action={agreeToCombining} combining={id} />}
            <EndForm action={endCombining} combining={id} />
          </div>
        )}
        {endedAs === 'done' && <Text>{t('done', { date: endedOn! })}</Text>}
        {endedAs === 'refused' && <Text>{t('endedBy', { by: endedBy!, from, to, date: endedOn! })}</Text>}
        {endedAs === 'replaced' && <Text>{t('replaced')}</Text>}
      </div>
    </>
  )
}
```

- [ ] **Step 8: The page of the books and the bar.** In `src/app/(app)/books/[taxpayer]/page.tsx` import `combinable, combiningOn` from `@/modules/books/combining`; add as the last of `links`:

```tsx
    (await combinable(taxpayer)).length > 0 && { to: 'combine', text: t('combine.link') },
```

above `return (` of the last part:

```tsx
  const proposal = await combiningOn(taxpayer)
```

and directly below `<ClosedInto closed={closed} />`:

```tsx
        {proposal && (
          <Text>
            <TextLink href={`/books/combining/${proposal.id}`}>
              {proposal.endedAs === null
                ? t('combine.proposed', { from: proposal.from, to: proposal.to })
                : t('combine.endedBy', {
                    by: proposal.endedBy!,
                    from: proposal.from,
                    to: proposal.to,
                    date: proposal.endedOn!,
                  })}
            </TextLink>
          </Text>
        )}
```

In `src/app/(app)/@notices/notices.tsx` import `combiningsWaiting` from `@/modules/books/combining`. After `const ending = await runningOut()`:

```tsx
  const books = await getTranslations('books')
  const combinings = await combiningsWaiting()
```

The line that returns null also asks for `combinings.length === 0`:

```tsx
  const isAnyRed = isReset || served.length > 0
  const isAnyElse = count > 0 || admins.length > 0 || given.length > 0 || combinings.length > 0 || ending > 0
  if (!isAnyRed && !isAnyElse && !isReminded) return null
```

and below the bar `requests.notice`:

```tsx
      {combinings.map(({ id, from, to }) => (
        <NoticeBar key={id} href={`/books/combining/${id}`}>
          {books('combine.notice', { from, to })}
        </NoticeBar>
      ))}
```

- [ ] **Step 9: Run** `bash scripts/with-env.sh npx vitest run 'src/app/(app)/books/books.test.tsx' src/modules/access/people-pages.test.tsx src/modules/access/reset-pages.test.tsx 'src/app/(app)/documents/documents.test.tsx' src/modules/books/combining.test.ts src/modules/access/action-text.test.ts`, `npm run typecheck`, `npx eslint` and `npx prettier --check` on the files of the task. Expected: PASS. The three other test files render the bars: with `combining.ts` imported there a stand-in for `next-intl/server` may miss a file or `next/cache` may lack `refresh`. If one of them fails, do not edit it: report NEEDS_CONTEXT with the output.

- [ ] **Step 10: Commit** `feat: the pages to combine two sets of books, with a line and a bar (#95)`.

---

### Task 8: The way through it in a browser

**Files:**
- Test: `tests/e2e/books.spec.ts`

**Interfaces:**
- Depends: 4, 6, 7
- Model: standard
- Consumes: the pages and the link of Task 7, the rules of Task 6 and the Indonesian texts of Task 4.

- [ ] **Step 1: Write the test.** Append to `tests/e2e/books.spec.ts` (`pg`, `createUser` and `setUpAndSignIn` are imported there):

```ts
test('two keepers and an admin combine two sets of books, and the old ones say where they went', async ({
  page,
  browser,
}) => {
  const admin = await createUser()
  const [closing, staying] = [
    await createUser({ household: admin.household, role: 'manager' }),
    await createUser({ household: admin.household, role: 'manager' }),
  ]
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  const addBooks = async (keeper: string, name: string): Promise<string> => {
    const { rows } = await client.query(
      `insert into taxpayers (household_id, keeper_user_id, name, kind)
       select household_id, id, $2, 'person' from users where username = $1 returning id`,
      [keeper, name]
    )
    return rows[0].id
  }
  let old: string
  let next: string
  try {
    old = await addBooks(closing.username, 'Buku Lama')
    next = await addBooks(staying.username, 'Buku Bersama')
  } finally {
    await client.end()
  }
  // A context of its own for each: clearing the cookies does not sign a user out reliably.
  const [stayingPage, adminPage] = [
    await (await browser.newContext()).newPage(),
    await (await browser.newContext()).newPage(),
  ]
  await setUpAndSignIn(page, closing)
  await setUpAndSignIn(stayingPage, staying)
  await setUpAndSignIn(adminPage, admin)
  for (const [at, books] of [
    [page, old],
    [stayingPage, next],
  ] as const) {
    await at.goto(`/books/${books}`)
    await at.getByRole('button', { name: 'Buka', exact: true }).click()
    await expect(at.getByRole('link', { name: 'Daftar akun' })).toBeVisible()
  }

  await page.goto(`/books/${old}/entries/new`)
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  await entry.getByLabel('Tanggal').fill('2025-03-01')
  await entry.getByLabel('Keterangan').fill('Setoran awal')
  await lines.nth(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
  await lines.nth(0).getByLabel('Debit').fill('7654321')
  await lines.nth(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
  await lines.nth(1).getByLabel('Kredit').fill('7654321')
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)

  await stayingPage.goto(`/books/${next}`)
  await stayingPage.getByRole('link', { name: 'Gabungkan pembukuan lain ke sini' }).click()
  await expect(stayingPage.getByLabel('Pembukuan yang ditutup')).toHaveValue(old)
  await stayingPage.getByLabel('Tahun terakhirnya').selectOption('2025')
  await stayingPage.getByRole('button', { name: 'Lanjutkan' }).click()
  const picks = stayingPage.getByRole('form', { name: 'Gabungkan pembukuan lain ke sini' })
  const cash = picks.getByLabel('1000 Kas')
  await expect(cash).toHaveValue('')
  // Without a pick the browser does not send it.
  await picks.getByRole('button', { name: 'Ajukan' }).click()
  await expect(picks).toBeVisible()
  await cash.selectOption({ label: '1100 Bank' })
  await picks.getByLabel('Hasil semua tahun').selectOption({ label: '3000 Modal · Pendanaan' })
  await picks.getByRole('button', { name: 'Ajukan' }).click()
  await expect(stayingPage).toHaveURL(/\/books\/combining\/[0-9a-f-]{36}$/)
  const proposal = new URL(stayingPage.url()).pathname

  // Neither the page nor anything sent with it has the amount before the other keeper has agreed.
  const sent = async (at: typeof page) => (await (await at.goto(proposal))!.text()).replaceAll(/[.,\s]/g, '')
  for (const at of [stayingPage, adminPage]) {
    expect(await sent(at)).not.toContain('7654321')
    await expect(at.getByText('Jumlahnya tampil setelah pengelola Buku Lama')).toBeVisible()
    await expect(at.getByRole('button', { name: 'Setuju' })).toHaveCount(0)
  }

  await page.goto('/')
  await page.getByRole('link', { name: 'Buku Lama akan digabungkan ke Buku Bersama. Persetujuan Anda diminta.' }).click()
  await expect(page).toHaveURL(proposal)
  await expect(page.getByRole('row').filter({ hasText: '1000 Kas' })).toContainText('7.654.321,00')
  await page.getByRole('button', { name: 'Setuju' }).click()
  await expect(page.getByText(`Pengelola Buku Lama: ${closing.username} · sudah setuju`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Setuju' })).toHaveCount(0)

  for (const at of [stayingPage, adminPage]) {
    expect(await sent(at)).toContain('7654321')
    await at.getByRole('button', { name: 'Setuju' }).click()
    await expect(at.getByRole('button', { name: 'Setuju' })).toHaveCount(0)
  }
  await expect(adminPage.getByText(/^Digabungkan pada /)).toBeVisible()

  await page.goto(`/books/${old}`)
  await expect(page.getByText('Buku Bersama')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toHaveCount(0)
  await stayingPage.goto(`/books/${next}`)
  await expect(
    stayingPage.getByRole('row').filter({ hasText: 'Dipindahkan dari pembukuan Buku Lama' })
  ).toContainText('7.654.321,00')
})
```

Hold every Indonesian text against `messages/id/books.json` before the run: the names of accounts 1100 and 3000, `flow.financing`, and `carriedIn`. The file is right and this test follows it.

- [ ] **Step 2: Run** `npm run test:e2e -- tests/e2e/books.spec.ts`. Expected: PASS. Then show that the test can fail: change `'7654321'` in `expect(await sent(at)).toContain('7654321')` to another number, see it red, and put it back.

- [ ] **Step 3: Commit** `test: two keepers and an admin combine two sets of books in a browser (#95)`.

---

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2, 3, 4 | disjoint files; none depends on anything |
| 2 | 5 | makes `combining.ts` from all of lap 1 |
| 3 | 6 | goes on in the same file |
| 4 | 7 | the screens, on the finished functions |
| 5 | 8 | needs the screens |
