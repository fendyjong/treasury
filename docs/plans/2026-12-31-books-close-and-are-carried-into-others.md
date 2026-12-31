# Books close at the end of a year and are carried into another taxpayer's books Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One taxpayer's books close on a 31 December that has passed, what they hold goes into another taxpayer's books as one entry of 1 January, and closed books stay readable and refuse every booking.

**Architecture:** `src/modules/books/closing.ts` holds the whole step (`toCarry`, `carryOver`); it asks for no permission and works on the connection it is given. `lockBooks` answers under the lock whether books are closed, and whoever writes looks at it. `booksOf` tells the pages, which show one line and leave the forms out.

**Tech Stack:** Next.js 16, React 19, Kysely, Postgres, next-intl, Vitest.

**Spec:** https://github.com/fendyjong/treasury/issues/94#issuecomment-8224264899 (version 6)

## Global Constraints

- The migration is `db/migrations/20261231010000_books_closing.sql`. An applied migration is never changed.
- `toCarry` and `carryOver` ask for no permission and say so in their comments. Nothing that a browser can reach calls them: #95 adds the caller.
- Nothing inside `toCarry` or `carryOver` may use `db`, `can`, `requireUser`, `booksOf`, `mayEnter`, `viewableAccounts`, `assetsOf` or `getTranslations`: each may take a second connection while the books are locked, and that waits for ever. Every read goes through the connection given.
- The two entries, the passes of the assets and the closing are one transaction, the caller's. A refusal comes before the first write.
- Both books are locked, the lower taxpayer id first; assets are locked after the books.
- An amount is text or whole hundredths, never a number.
- The lines of an entry are stored in one place, `storeVersion` in `src/modules/books/entries.ts`, because #111 adds columns to a line.
- Closed books refuse with `closed`; an entry marked `carried` refuses with `entry.carried`, also in open books; an account that took over a balance refuses to be made private with `accounts.carried`.
- What stays possible in closed books: choosing tax lines, giving and taking back access, opening an account that is private, and a successor who takes over an account.
- A private account of the old books with a balance stops the closing, whoever owns it; a private account of the new books cannot be picked.
- The name of the other taxpayer is shown to everybody who may see the books, as a link only for a user who may open those books, and plain text otherwise.
- Income and expenses are never taken out and never carried.
- No button and no page for the closing itself.
- `npm run lint` includes `prettier --check`: run `npx prettier --write` on the files you changed before it. Stage only the files of the task.
- Texts come in id, en and zh, exactly as Task 1 has them. The spec quotes three of them in English and leaves the others and the translations to the plan.
- `docs/circuit/` has its lines for this issue on the branch already. Nothing there changes unless what is built differs.
- The repository is public: invented examples only, no real names or figures.
- An example worked by hand (whole amounts). Old books on 31 December: cash 1580, land 300, a loan of 400, equity 1000, result so far 480: 1580 + 300 = 400 + 1000 + 480. Closing entry there: credit cash 1580, credit land 300, debit loan 400, debit equity 1000, debit equity 480: 1880 on each side; afterwards equity stands at -480 and the result at 480, together zero. Entry in the new books, which held cash 200 and equity 200: debit cash 1580, debit land 300, credit loan 400, credit equity 1000, credit equity 480; afterwards 1780 + 300 = 400 + 1680. Both books together: assets 2080 before and after. Cash flow of the new year: old 1580 - 1580 = 0 (investing 300, financing -1880), new 200 + 1580 = 1780 (investing -300, financing 1880), together no movement. A loss: cash 70, equity 100, result -30; closing: credit cash 70, debit equity 100, credit equity 30.
- Spec check: 2 mismatches the code settles, 0 decisions, at 2a9e56e
- Spec mismatch: the spec has `assets.ts` give out each asset that is in the books now, and has a line of the new books name an asset that "was in the new books before"; the code lets a line name an asset that is or was in the books, also one that has left them again (src/modules/assets/assets.ts:377, src/modules/books/entries.ts:258, docs/circuit/sectors/books.md "is, or was"); the plan follows the code: `assetsIn` gives both kinds and says which are there now.
- Spec mismatch: the spec puts the tests of `setTaxLines` and of a successor under `accounts.test.ts`, `entries.test.ts` and `ledger.test.ts`; the code has them in src/modules/tax/actions.test.ts:52 and src/modules/books/visible.test.ts:239; the plan follows the code.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | what is stored, the texts, and the functions that the closing calls |
| 2 | 2 | the closing and the test helper that every later task uses |
| 3 | 3, 4, 5 | refusals, tax figures and pages: disjoint files, all on Tasks 1 and 2 |
| 4 | 6 | the sweep of review #1 |

---

### Task 1: What is stored, the texts, and what the closing builds on

**Files:**
- Create: `db/migrations/20261231010000_books_closing.sql`
- Modify: `src/db/types.ts`
- Modify: `messages/en/books.json`
- Modify: `messages/id/books.json`
- Modify: `messages/zh/books.json`
- Modify: `src/modules/books/ledger.ts`
- Modify: `src/modules/books/visible.ts`
- Modify: `src/modules/books/entries.ts`
- Modify: `src/modules/assets/assets.ts`
- Test: `src/modules/books/schema.test.ts`
- Test: `src/modules/books/ledger.test.ts`
- Test: `src/modules/assets/assets.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `lockBooks(trx, taxpayer): Promise<{ isClosed: boolean }>`; `booksOf(...)` with `closed: { on: string; into: { id: string; name: string; mayEnter: boolean } } | null`; `accountsOf(taxpayer, on?)` and `currentEntries(taxpayer, on?)`; from `entries.ts` `type Line = { account_id: string; debit: string; credit: string; memo: string | null; asset_id: string | null }` and `storeEntry(trx, { taxpayer, by, description, date, lines, carried? }): Promise<string>` (the id of the entry); from `assets.ts` `assetsIn(on, taxpayer): Promise<{ id: string; isIn: boolean; lastPass: string | null }[]>`; the columns `books_ledgers.closed_on`, `books_ledgers.carried_into`, `books_entries.carried`.

- [ ] **Step 1: Write the migration and the types**

`db/migrations/20261231010000_books_closing.sql`:

```sql
-- The last day of books that were carried into another taxpayer's; both columns are null while the books are open.
alter table books_ledgers
  add column closed_on date null,
  add column carried_into uuid null references taxpayers,
  add constraint books_ledgers_closed_into check ((closed_on is null) = (carried_into is null)),
  add constraint books_ledgers_closed_at_year_end
    check (extract(month from closed_on) = 12 and extract(day from closed_on) = 31),
  add constraint books_ledgers_into_another check (carried_into <> taxpayer_id);

-- Made by a closing and by nobody's form.
alter table books_entries add column carried boolean not null default false;
```

Run: `npm run db:types`, which uses a throwaway database; the shared development database is not migrated from here. Expected: `src/db/types.ts` gains `carried: Generated<boolean>` in `BooksEntries` and `closed_on: Timestamp | null` and `carried_into: string | null` in `BooksLedgers`.

- [ ] **Step 2: Write the failing tests**

Append to `src/modules/books/schema.test.ts` (add `addTaxpayerOf` from `@/modules/access/test-support` and `household` from `openBooksOfKeeper()` to its set-up):

```ts
test('closed books have a 31 December and the books of another taxpayer, or neither', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const close = (closed_on: string | null, carried_into: string | null) =>
    db.updateTable('books_ledgers').set({ closed_on, carried_into }).where('taxpayer_id', '=', taxpayer).execute()
  await expect(close('2025-12-31', null)).rejects.toThrow('closed_into')
  await expect(close(null, into)).rejects.toThrow('closed_into')
  await expect(close('2025-12-30', into)).rejects.toThrow('closed_at_year_end')
  await expect(close('2025-10-31', into)).rejects.toThrow('closed_at_year_end')
  await expect(close('2025-12-31', taxpayer)).rejects.toThrow('into_another')
  await close('2025-12-31', into)
  await close(null, null)
})
```

Append to `src/modules/books/ledger.test.ts` (import `lockBooks` and `mayOpen` from `./ledger`):

```ts
/** Closes books in the table alone: nothing is carried. */
const closeRow = (carried_into: string) =>
  db
    .updateTable('books_ledgers')
    .set({ closed_on: '2025-12-31', carried_into })
    .where('taxpayer_id', '=', taxpayer)
    .execute()

test('closed books say when they closed and into whose, and whether the user may open those', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(taxpayer, 'IDR')
  expect(await booksOf(taxpayer)).toMatchObject({ closed: null })
  await closeRow(into)
  const closed = (mayEnter: boolean) => ({
    closed: { on: '2025-12-31', into: { id: into, name: 'Warung Contoh', mayEnter } },
  })
  expect(await booksOf(taxpayer)).toMatchObject(closed(true))
  await give(['access.taxpayer.view'])
  await signInAs(member)
  expect(await booksOf(taxpayer)).toMatchObject(closed(false))
})

test('closed books without an entry are not opened again, and their currency stays', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(taxpayer, 'IDR')
  expect(await mayOpen(taxpayer)).toBe(true)
  await closeRow(into)
  expect(await mayOpen(taxpayer)).toBe(false)
  expect(await openBooks(taxpayer, 'AUD')).toEqual(refused('closed'))
  expect(await ledgers()).toMatchObject([{ currency: 'IDR' }])
})

test('the lock says whether the books are closed', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const answer = (of = taxpayer) => db.transaction().execute((trx) => lockBooks(trx, of))
  expect(await answer()).toEqual({ isClosed: false })
  await openBooks(taxpayer, 'IDR')
  expect(await answer()).toEqual({ isClosed: false })
  await closeRow(into)
  expect(await answer()).toEqual({ isClosed: true })
  expect(await answer(into)).toEqual({ isClosed: false })
})
```

Append to `src/modules/assets/assets.test.ts` (import `assetsIn` from `./assets`; `newBooks`, `pass`, `asset` and `keeper` are there already):

```ts
test('of all assets that are or were in some books, which are there now, and the day of their last pass', async () => {
  const [second, third] = [await newBooks(), await newBooks('Kios Contoh')]
  const inBooks = (of: string) => assetsIn(db, of)
  expect(await inBooks(taxpayer)).toEqual([{ id: asset, isIn: true, lastPass: null }])
  expect(await inBooks(second)).toEqual([])
  await pass(asset, taxpayer, second, '2025-01-01', keeper)
  await pass(asset, second, third, '2026-01-01', keeper)
  for (const of of [taxpayer, second])
    expect(await inBooks(of)).toEqual([{ id: asset, isIn: false, lastPass: '2026-01-01' }])
  expect(await inBooks(third)).toEqual([{ id: asset, isIn: true, lastPass: '2026-01-01' }])
  // Whoever is signed in makes no difference: the caller has asked.
  newBrowser()
  expect(await inBooks(third)).toHaveLength(1)
})
```

(Import `newBrowser` from `@/modules/access/test-support` when the file does not yet.)

- [ ] **Step 3: Run them to see them fail**

Run: `npm test -- src/modules/books/schema.test.ts src/modules/books/ledger.test.ts src/modules/assets/assets.test.ts`
Expected: the schema test passes with the migration; the others FAIL (`assetsIn` is not a function, `closed` is undefined, `lockBooks` answers undefined).

- [ ] **Step 4: Give the reads a connection**

In `src/modules/books/visible.ts`, import `type { DB } from '@/db/types'` and `sql, type Transaction` from `kysely`, and:

```ts
/** What a read needs of a connection: the pool, or the transaction of whoever holds a lock. */
export type Reader = Pick<Transaction<DB>, 'selectFrom'>
```

`accountsOf(taxpayer: string, on: Reader = db)` reads `on.selectFrom(...)`, and `currentEntries = (taxpayer: string, on: Reader = db) => on.selectFrom(...)`. Callers stay as they are. A call like `.map(accountsOf)` would pass the index: there is none.

- [ ] **Step 5: `ledger.ts`**

```ts
/**
 * Locks the books of a taxpayer until the transaction ends, and says whether they are closed: whoever changes entries or
 * accounts looks at it before writing. Whoever holds the lock uses the transaction alone: the permission check has a
 * connection of its own, and waiting for one while others wait for the lock never ends.
 */
export async function lockBooks(trx: Transaction<DB>, taxpayer: string) {
  const books = await trx
    .selectFrom('books_ledgers')
    .select('closed_on')
    .where('taxpayer_id', '=', taxpayer)
    .forUpdate()
    .executeTakeFirst()
  return { isClosed: !!books?.closed_on }
}
```

In `booksOf`, add to the query `.leftJoin('taxpayers as into', 'into.id', 'books_ledgers.carried_into')` and `.select(['into.id as intoId', 'into.name as intoName', sql<string | null>`closed_on::text`.as('closedOn')])`, and end with:

```ts
  const { closedOn, intoId, intoName, ...rest } = found
  const { zone, currency: suggestedCurrency } = settingsOf(rest.country)
  /** The last day of closed books and whose books they went into; null while they are open. */
  const closed =
    closedOn && intoId && intoName
      ? { on: closedOn, into: { id: intoId, name: intoName, mayEnter: await mayEnter(intoId) } }
      : null
  return { ...rest, zone, suggestedCurrency, closed }
```

`mayOpen` asks for open books too:

```ts
const isClosed = async (taxpayer: string) =>
  (await db
    .selectFrom('books_ledgers')
    .select('id')
    .where('taxpayer_id', '=', taxpayer)
    .where('closed_on', 'is not', null)
    .executeTakeFirst()) !== undefined

/** Whether the signed-in user may open the books, or correct their currency while there is no entry. */
export async function mayOpen(taxpayer: string) {
  return (
    (await can('books.ledger.open', { taxpayer })) && !(await hasEntry(db, taxpayer)) && !(await isClosed(taxpayer))
  )
}
```

In `openBooks`, the branch `if (!opened)` starts with `if ((await lockBooks(trx, taxpayer)).isClosed) return refused('closed')` in place of the bare call.

- [ ] **Step 6: `storeEntry` in `entries.ts`**

Export `type Line`. After `storeVersion`:

```ts
type NewEntry = {
  taxpayer: string
  /** The user it is stored under. */
  by: string
  description: string
  date: string
  lines: Line[]
  /** Whether a closing makes it. */
  carried?: boolean
}

/** Stores a new entry with the next number and returns its id. The caller has checked it and holds the lock. */
export async function storeEntry(trx: Transaction<DB>, entry: NewEntry) {
  const { taxpayer, by, description, date, lines, carried = false } = entry
  const { number } = await trx
    .selectFrom('books_entries')
    .select(sql<number>`coalesce(max(number), 0) + 1`.as('number'))
    .where('taxpayer_id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  const { id } = await trx
    .insertInto('books_entries')
    .values({ taxpayer_id: taxpayer, number, current_version: 1, created_by: by, carried })
    .returning('id')
    .executeTakeFirstOrThrow()
  await storeVersion(trx, { entry: id, version: 1, description, cancelled: false, saved_by: by }, date, lines)
  return id
}
```

The end of `saveEntry` becomes `return { ok: true, entry: await storeEntry(trx, { taxpayer, by: user.id, description, date, lines }) }`. Nothing else in `saveEntry` changes in this task.

- [ ] **Step 7: `assetsIn` in `assets.ts`**

Take the query of `assetsOf` out, so that both use it, and add the new function beside it:

```ts
/** Every version, oldest first, of each asset that is or was in the books of a taxpayer. */
const versionsOf = (on: Reader, taxpayer: string) =>
  on
    .selectFrom('assets')
    .leftJoin('asset_versions', 'asset_id', 'assets.id')
    .select(['assets.id', 'taxpayer_id', 'data', 'passed_from'])
    .where((where) =>
      where.or([
        where('taxpayer_id', '=', taxpayer),
        where(
          'assets.id',
          'in',
          where.selectFrom('asset_versions').select('asset_id').where('passed_from', '=', taxpayer)
        ),
      ])
    )
    .orderBy('version')
    .execute()

/**
 * The id of each asset that is or was in the books of a taxpayer, whether it is there now, and the day of its last pass
 * or null. It asks for no permission: the caller has asked.
 */
export async function assetsIn(on: Reader, taxpayer: string) {
  return [...Map.groupBy(await versionsOf(on, taxpayer), ({ id }) => id)].map(([id, all]) => ({
    id,
    isIn: all[0].taxpayer_id === taxpayer,
    lastPass: all.flatMap(({ data }) => (data === null ? [] : (passOf(data) ?? []))).at(-1)?.on ?? null,
  }))
}
```

`Reader` comes from `@/modules/books/visible`. `assetsOf` starts with `const rows = await versionsOf(db, taxpayer)` and is otherwise unchanged. Use `Reader` for the parameter of `stored` too.

- [ ] **Step 8: The texts**

`messages/en/books.json`: `"closed"` after `"notOpened"`, `"closedInto"`, `"carriedOut"`, `"carriedIn"` and the object `"closing"` after it, `"carried"` at the end of `"entry"` and at the end of `"accounts"`. The other two files the same, key by key.

```json
"closed": "These books are closed. Nothing is booked in them any more.",
"closedInto": "These books closed on {date} and were carried into the books of <books>{name}</books>.",
"carriedOut": "Closed and carried into other books",
"carriedIn": "Carried over from the books of {name}",
"closing": {
  "day": "Books close only on a 31 December that has passed.",
  "currency": "The two books have different currencies.",
  "later": "There is an entry or a passed asset after that day. Move or cancel the entry, enter it in the other books, or take a later year.",
  "private": "A private account still has a balance. Its owner opens it to the others, or empties it with an entry dated on the last day of the year or before.",
  "equity": "The old books have no equity account for the result so far.",
  "picked": "Pick an account of the same kind in the new books for every balance. It may not be archived or private."
}
```

`entry.carried`: `"This entry was made when books closed, and it is never changed or cancelled. Put a mistake right with an ordinary entry."`
`accounts.carried`: `"This account took over a balance when books closed, so it is not made private. Open a new account for a private one."`

Indonesian:

```json
"closed": "Pembukuan ini sudah ditutup. Tidak ada lagi yang dicatat di dalamnya.",
"closedInto": "Pembukuan ini ditutup pada {date} dan dipindahkan ke pembukuan <books>{name}</books>.",
"carriedOut": "Ditutup dan dipindahkan ke pembukuan lain",
"carriedIn": "Dipindahkan dari pembukuan {name}",
"closing": {
  "day": "Pembukuan hanya ditutup pada 31 Desember yang sudah lewat.",
  "currency": "Mata uang kedua pembukuan berbeda.",
  "later": "Ada jurnal atau aset yang berpindah setelah hari itu. Pindahkan atau batalkan jurnalnya, catat di pembukuan yang lain, atau pilih tahun yang lebih baru.",
  "private": "Akun pribadi masih memiliki saldo. Pemiliknya membuka akun itu untuk yang lain, atau mengosongkannya dengan jurnal bertanggal paling lambat hari terakhir tahun itu.",
  "equity": "Pembukuan lama tidak memiliki akun modal untuk hasil berjalan.",
  "picked": "Pilih akun yang sejenis di pembukuan baru untuk setiap saldo. Akun itu tidak boleh diarsipkan atau pribadi."
}
```

`entry.carried`: `"Jurnal ini dibuat saat pembukuan ditutup dan tidak pernah diubah atau dibatalkan. Perbaiki kesalahan dengan jurnal biasa."`
`accounts.carried`: `"Akun ini menerima saldo saat pembukuan ditutup, jadi tidak dijadikan pribadi. Buka akun baru untuk akun pribadi."`

Chinese:

```json
"closed": "该账簿已结清，不再记账。",
"closedInto": "该账簿已于 {date} 结清，并转入 <books>{name}</books> 的账簿。",
"carriedOut": "结清并转入其他账簿",
"carriedIn": "从 {name} 的账簿转入",
"closing": {
  "day": "账簿只能在已过去的 12 月 31 日结清。",
  "currency": "两本账簿的币种不同。",
  "later": "该日之后仍有分录或转移的资产。请移动或作废该分录，将其记入另一账簿，或选择更晚的年份。",
  "private": "有私密科目仍有余额。请由其所有者向他人开放该科目，或用日期不晚于当年最后一天的分录将其清空。",
  "equity": "旧账簿没有可记录累计结果的权益科目。",
  "picked": "请为每笔余额在新账簿中选择同类科目。该科目不能已归档或设为私密。"
}
```

`entry.carried`: `"该分录在账簿结清时生成，不能更改或作废。如有错误，请用普通分录更正。"`
`accounts.carried`: `"该科目在账簿结清时接收了余额，因此不能设为私密。如需私密科目，请新建一个。"`

- [ ] **Step 9: Run the tests, the types and the lint**

Run: `npm test -- src/modules/books src/modules/assets src/i18n && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add db/migrations src/db/types.ts messages src/modules/books src/modules/assets
git commit -m "feat: books can be stored as closed, and the lock says so (#94)"
```

---

### Task 2: The closing

**Files:**
- Create: `src/modules/books/closing.ts`
- Modify: `src/modules/books/test-support.ts`
- Test: `src/modules/books/closing.test.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: from Task 1 `lockBooks`, `accountsOf(taxpayer, on)`, `currentEntries(taxpayer, on)`, `Reader`, `storeEntry`, `Line`, `assetsIn`; `passAsset` as it is.
- Produces: `toCarry(on, taxpayer, day)` → `{ ok: true, lines: { account: Account; asset: string | null; amount: string }[], result: string, assets: string[] }` or a refusal; `carryOver(trx, closing): Promise<Answer>`; in `test-support.ts` `openSecond(keeper, household, name?)`, `carry(from, to, by, more?)` and `closeIntoOther(taxpayer, household, keeper)`, which returns the id of the second taxpayer.

- [ ] **Step 1: The test helpers**

Append to `src/modules/books/test-support.ts` (import `carryOver, type Closing` from `./closing`; the file exports `getTranslations` with `export … from`, so also import it for use here: `import { getTranslations } from '@/i18n/test-support'`):

```ts
/** A second taxpayer of the same keeper and household, with open books in rupiah. The keeper is signed in. */
export async function openSecond(keeper: string, household: string, name = 'Warung Contoh') {
  const taxpayer = await addTaxpayerOf(keeper, household, name)
  await openBooks(taxpayer, 'IDR')
  return taxpayer
}

/**
 * Closes books into others without asking, on 31 December 2025 unless `more` says else. Each account goes to the one
 * with its code, and the result so far to 3000. `picks` changes that: a code of the old books to one of the new, or to
 * null for no pick.
 */
export async function carry(
  from: string,
  to: string,
  by: string,
  { picks = {}, ...more }: Partial<Closing> & { picks?: Record<string, string | null> } = {}
) {
  const codes = await db
    .selectFrom('books_accounts')
    .select(['id', 'code', 'taxpayer_id'])
    .where('taxpayer_id', 'in', [from, to])
    .execute()
  const idOf = (code: string | null) =>
    codes.find((account) => account.taxpayer_id === to && account.code === code)?.id ?? null
  const accounts = new Map<string, string>()
  for (const { id, code, taxpayer_id } of codes) {
    const pick = taxpayer_id === from ? idOf(code in picks ? picks[code] : code) : null
    if (pick) accounts.set(id, pick)
  }
  // The stand-in of the tests knows no keys; the real one fits as it is.
  const t = (await getTranslations('books')) as unknown as Closing['t']
  return db
    .transaction()
    .execute((trx) => carryOver(trx, { from, to, day: '2025-12-31', accounts, result: idOf('3000'), by, t, ...more }))
}

/** Opens a second taxpayer's books in the same household and closes the first into them. The keeper is signed in. */
export async function closeIntoOther(taxpayer: string, household: string, keeper: string) {
  const into = await openSecond(keeper, household)
  const answer = await carry(taxpayer, into, keeper)
  if (!answer.ok) throw new Error(answer.error)
  return into
}
```

- [ ] **Step 2: Write the failing test**

`src/modules/books/closing.test.ts`. The figures are the example of the Global Constraints, worked by hand.

```ts
import { db } from '@/db/client'
import { addGrant, addUser, signInAs } from '@/modules/access/test-support'
import { assetList } from '@/modules/assets/asset-list'
import { makeAsset, pass } from '@/modules/assets/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { setPrivate } from './accounts'
import { toCarry } from './closing'
import { cancelEntry } from './entries'
import { openBooks } from './ledger'
import { balanceSheet, cashFlow, combined, hiddenFrom, profitLoss, type Report, type Section } from './reports'
import {
  accountId,
  addPrivateCash,
  carry,
  enter,
  enterWith,
  openBooksOfKeeper,
  openSecond,
  type Lines,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, taxpayer: old } = await openBooksOfKeeper())
  next = await openSecond(keeper, household)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const YEAR = { from: '2025-01-01', to: '2025-12-31' }
const AFTER = { from: '2026-01-01', to: '2026-12-31' }
const move = (of: string, date: string, debit: string, credit: string, amount: number) =>
  enter(of, date, [
    [debit, amount],
    [credit, -amount],
  ])

const section = ({ rows, total }: Section<unknown>) => ({
  ...Object.fromEntries(rows.map(({ account, amount }) => [account.code, amount])),
  total,
})
async function sheet(of: string, asOf: string) {
  const { asset, liability, equity, resultSoFar } = (await balanceSheet(of, asOf))!
  return { asset: section(asset), liability: section(liability), equity: section(equity), resultSoFar }
}
async function flow(of: string, period: { from: string; to: string }) {
  const { start, groups, netChange, end } = (await cashFlow(of, period))!
  return [start, ...groups.map(({ total }) => total), netChange, end]
}
/** The figures of a report over both books, by their key. */
async function together(report: Report, { from, to }: { from: string; to: string }) {
  const [{ rows }, ...others] = await combined(report, { asOf: to, from, to })
  expect(others).toEqual([])
  return Object.fromEntries(rows.map(({ key, total }) => [key, total]))
}
/** Everything a closing could write. */
async function everything() {
  const tables = ['books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines', 'assets', 'asset_versions']
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
/** The lines of the entry a closing made: code, debit, credit, memo and asset. */
async function carriedIn(of: string) {
  const lines = await db
    .selectFrom('books_entries as e')
    .innerJoin('books_entry_versions as v', 'v.entry_id', 'e.id')
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .select(['a.code', 'l.debit', 'l.credit', 'l.memo', 'l.asset_id'])
    .where('e.taxpayer_id', '=', of)
    .where('e.carried', '=', true)
    .orderBy('l.position')
    .execute()
  return lines.map(({ code, debit, credit, memo, asset_id }) => [code, debit, credit, memo, asset_id])
}

/** Two years with cash, a loan, equity, income, expenses, land with a cost, a motor that was sold, and a bicycle. */
async function twoYears() {
  const [land, motor, bicycle] = [
    await makeAsset(old, keeper, { name: 'Tanah Contoh' }),
    await makeAsset(old, keeper, { name: 'Motor Contoh' }),
    await makeAsset(old, keeper, { name: 'Sepeda Contoh' }),
  ]
  await move(old, '2024-01-01', '1000', '3000', 1000)
  await move(old, '2024-03-01', '1000', '4000', 500)
  await move(old, '2024-04-01', '5000', '1000', 200)
  await enterWith(old, '2024-05-01', [['1500', 300, land], ['1000', -300]]) // prettier-ignore
  await move(old, '2024-06-01', '1000', '2500', 400)
  await enterWith(old, '2024-07-01', [['1500', 120, motor], ['1000', -120]]) // prettier-ignore
  await enterWith(old, '2025-02-01', [['1000', 150], ['1500', -120, motor], ['4100', -30]]) // prettier-ignore
  await move(old, '2025-03-01', '1000', '4000', 250)
  await move(old, '2025-04-01', '5000', '1000', 100)
  await move(next, '2025-01-01', '1000', '3000', 200)
  return { land, motor, bicycle }
}

test('every balance goes over to the last cent, and the reports of the old year stay', async () => {
  const { land } = await twoYears()
  const reports = async () => ({
    sheets: [await sheet(old, YEAR.to), await sheet(next, YEAR.to), await sheet(old, '2024-12-31')],
    results: [await profitLoss(old, YEAR), await profitLoss(next, YEAR)],
    flows: [await flow(old, YEAR), await flow(next, YEAR)],
    household: [await together('balance-sheet', YEAR), await together('cash-flow', YEAR)],
  })
  const before = await reports()
  expect(before.sheets[0]).toEqual({
    asset: { '1000': '1580.00', '1500': '300.00', total: '1880.00' },
    liability: { '2500': '400.00', total: '400.00' },
    equity: { '3000': '1000.00', total: '1480.00' },
    resultSoFar: '480.00',
  })

  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await reports()).toEqual(before)

  expect(await carriedIn(old)).toEqual([
    ['1000', '0.00', '1580.00', null, null],
    ['1500', '0.00', '300.00', null, land],
    ['2500', '400.00', '0.00', null, null],
    ['3000', '1000.00', '0.00', null, null],
    ['3000', '480.00', '0.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1000', '1580.00', '0.00', '1000 Cash', null],
    ['1500', '300.00', '0.00', '1500 Fixed assets', land],
    ['2500', '0.00', '400.00', '2500 Loans', null],
    ['3000', '0.00', '1000.00', '3000 Equity', null],
    ['3000', '0.00', '480.00', null, null],
  ])
  const made = await db
    .selectFrom('books_entries')
    .innerJoin('books_entry_versions', 'entry_id', 'books_entries.id')
    .select(['taxpayer_id', 'number', 'description', 'created_by', 'saved_by'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('carried', '=', true)
    .orderBy('number', 'desc')
    .execute()
  const by = { created_by: keeper, saved_by: keeper, date: '2026-01-01' }
  expect(made).toEqual([
    { taxpayer_id: old, number: 10, description: 'Closed and carried into other books', ...by },
    { taxpayer_id: next, number: 2, description: 'Carried over from the books of Toko Contoh', ...by },
  ])

  // The new year: nothing is left in the old books, and the household has its money once.
  expect(await sheet(old, AFTER.to)).toEqual({
    asset: { total: '0.00' },
    liability: { total: '0.00' },
    equity: { '3000': '-480.00', total: '0.00' },
    resultSoFar: '480.00',
  })
  expect(await sheet(next, AFTER.to)).toEqual({
    asset: { '1000': '1780.00', '1500': '300.00', total: '2080.00' },
    liability: { '2500': '400.00', total: '400.00' },
    equity: { '3000': '1680.00', total: '1680.00' },
    resultSoFar: '0.00',
  })
  // The start, operating, investing, financing, the change and the end.
  expect(await flow(old, AFTER)).toEqual(['1580.00', '0.00', '300.00', '-1880.00', '-1580.00', '0.00'])
  expect(await flow(next, AFTER)).toEqual(['200.00', '0.00', '-300.00', '1880.00', '1580.00', '1780.00'])
  for (const of of [old, next]) expect((await profitLoss(of, AFTER))!.result).toBe('0.00')
  expect(await together('balance-sheet', AFTER)).toMatchObject({
    'type.asset': '2080.00',
    'type.liability': '400.00',
    'type.equity': '1680.00',
  })
  expect(await together('balance-sheet', YEAR)).toMatchObject({
    'type.asset': '2080.00',
    'type.liability': '400.00',
    'type.equity': '1680.00',
  })
  expect(await together('cash-flow', AFTER)).toEqual({
    'report.cashStart': '1780.00',
    'flow.operating': '0.00',
    'flow.investing': '0.00',
    'flow.financing': '0.00',
    'report.cashEnd': '1780.00',
  })
  const closed = db.selectFrom('books_ledgers').select(['carried_into', sql<string>`closed_on::text`.as('on')])
  expect(await closed.where('taxpayer_id', '=', old).execute()).toEqual([{ carried_into: next, on: '2025-12-31' }])
})

test('every asset goes along, and each year is listed by the books that held it', async () => {
  const { land, motor, bicycle } = await twoYears()
  await carry(old, next, keeper)
  const holders = await db.selectFrom('assets').select('taxpayer_id').execute()
  expect(holders).toEqual(Array(3).fill({ taxpayer_id: next }))
  const listed = async (of: string, year: string) => {
    const { amounts, others } = await assetList(of, year)
    const { rows, unnamed, total } = amounts!
    return {
      rows: rows.map(({ id, cost, amount, sold }) => [id, cost, amount, sold]),
      unnamed,
      total: total.amount,
      others: others.map(({ id }) => id),
    }
  }
  expect(await listed(old, '2025')).toEqual({
    rows: [[motor, '120.00', '0.00', '2025'], [land, '300.00', '300.00', undefined]], // prettier-ignore
    unnamed: [],
    total: '300.00',
    others: [bicycle],
  })
  const none = { rows: [], unnamed: [], total: '0.00', others: [] }
  expect(await listed(old, '2026')).toEqual(none)
  expect(await listed(next, '2025')).toEqual(none)
  expect(await listed(next, '2026')).toEqual({
    rows: [[land, '300.00', '300.00', undefined]],
    unnamed: [],
    total: '300.00',
    others: [motor, bicycle],
  })
})

test('a loss is carried on the other side, over the first equity account although it is archived', async () => {
  await db
    .insertInto('books_accounts')
    .values({
      taxpayer_id: old,
      code: '2999',
      name: 'Modal Lama',
      type: 'equity',
      flow: 'financing',
      archived_at: new Date(),
    })
    .execute()
  await move(old, '2025-01-01', '1000', '3000', 100)
  await move(old, '2025-02-01', '5000', '1000', 30)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await carriedIn(old)).toEqual([
    ['1000', '0.00', '70.00', null, null],
    ['3000', '100.00', '0.00', null, null],
    ['2999', '0.00', '30.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1000', '70.00', '0.00', '1000 Cash', null],
    ['3000', '0.00', '100.00', '3000 Equity', null],
    ['3000', '30.00', '0.00', null, null],
  ])
  const { asset, equity } = await sheet(old, AFTER.to)
  expect([asset.total, equity.total]).toEqual(['0.00', '0.00'])
})

test('two old accounts go into one, and an entry may have more than 100 lines', async () => {
  const lines: Lines = []
  for (let one = 0; one < 101; one++) lines.push(['1500', 1, await makeAsset(old, keeper)])
  await enterWith(old, '2025-01-01', [...lines.slice(0, 60), ['1000', -60]])
  await enterWith(old, '2025-01-02', [...lines.slice(60), ['1100', -41]])
  await move(old, '2025-01-03', '1000', '3000', 100)
  await move(old, '2025-01-03', '1100', '3000', 50.25)
  expect(await carry(old, next, keeper, { picks: { '1100': '1000' } })).toEqual(ok)
  const made = await carriedIn(next)
  expect(made).toHaveLength(104)
  expect(made.slice(0, 2)).toEqual([
    ['1000', '40.00', '0.00', '1000 Cash', null],
    ['1000', '9.25', '0.00', '1100 Bank', null],
  ])
  expect((await sheet(next, AFTER.to)).asset).toEqual({ '1000': '49.25', '1500': '101.00', total: '150.25' })
})

test('without anything to carry the books close, no entry is made and the assets go along', async () => {
  const asset = await makeAsset(old, keeper)
  await cancelEntry(old, await move(old, '2025-01-01', '1000', '3000', 5), 1)
  // Emptied again, and one that is cancelled in the new year.
  await move(old, '2025-02-01', '1000', '4000', 5)
  await move(old, '2025-02-02', '4000', '1000', 5)
  await cancelEntry(old, await move(old, '2026-02-01', '1000', '3000', 5), 1)
  expect(await toCarry(db, old, '2025-12-31')).toEqual({ ok: true, lines: [], result: '0.00', assets: [asset] })
  expect(await carry(old, next, keeper, { accounts: new Map(), result: null })).toEqual(ok)
  expect(await db.selectFrom('books_entries').select('id').where('carried', '=', true).execute()).toEqual([])
  expect(await db.selectFrom('assets').select('taxpayer_id').execute()).toEqual([{ taxpayer_id: next }])
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closed'))
})

test('an account whose lines add up to zero but name an asset needs a pick, and both lines go over', async () => {
  const asset = await makeAsset(old, keeper)
  await enterWith(old, '2025-01-01', [['1600', 50, asset], ['1600', -50, null]]) // prettier-ignore
  expect(await carry(old, next, keeper, { picks: { '1600': null } })).toEqual(refused('closing.picked'))
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await carriedIn(old)).toEqual([
    ['1600', '0.00', '50.00', null, asset],
    ['1600', '50.00', '0.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1600', '50.00', '0.00', '1600 Investments', asset],
    ['1600', '0.00', '50.00', '1600 Investments', null],
  ])
})

test('a line names an asset of the new books, now or once, and not one that went elsewhere', async () => {
  const third = await openSecond(keeper, household, 'Kios Contoh')
  const [there, once, elsewhere] = [await makeAsset(old, keeper), await makeAsset(old, keeper), await makeAsset(old, keeper)] // prettier-ignore
  await enterWith(old, '2024-01-01', [['1500', 1, there], ['1500', 2, once], ['1500', 4, elsewhere], ['1000', -7]]) // prettier-ignore
  await pass(there, old, next, '2025-01-01', keeper)
  await pass(once, old, next, '2025-01-01', keeper)
  await pass(once, next, third, '2025-02-01', keeper)
  await pass(elsewhere, old, third, '2025-01-01', keeper)
  expect(await carry(old, next, keeper)).toEqual(ok)
  const named = (await carriedIn(next)).flatMap(([code, debit, , , asset]) => (code === '1500' ? [[debit, asset]] : []))
  expect(named).toHaveLength(3)
  expect(named).toEqual(expect.arrayContaining([['1.00', there], ['2.00', once], ['4.00', null]])) // prettier-ignore
  expect((await carriedIn(old)).map(([, , , , asset]) => asset)).toEqual(
    expect.arrayContaining([there, once, elsewhere])
  )
})

test('each refusal, with nothing written', async () => {
  const third = await openSecond(keeper, household, 'Kios Contoh')
  await openBooks(third, 'AUD')
  const { land } = await twoYears()
  const refuses = async (error: string, more: Parameters<typeof carry>[3] = {}, [from, to] = [old, next]) => {
    const before = await everything()
    expect(await carry(from, to, keeper, more)).toEqual(refused(error))
    expect(await everything()).toBe(before)
  }
  await refuses('denied', {}, [old, old])
  for (const day of ['2025-12-30', '2025-11-31', 'x', '', '2999-12-31']) await refuses('closing.day', { day })
  await refuses('closing.currency', {}, [old, third])
  await refuses('closing.later', { day: '2024-12-31' })

  const set = (code: string, values: object, of = next) => async () =>
    db
      .updateTable('books_accounts')
      .set(values)
      .where('id', '=', await accountId(of, code))
      .execute()
  await refuses('closing.picked', { picks: { '1000': null } })
  await refuses('closing.picked', { picks: { '1000': '1200' } })
  await refuses('closing.picked', { picks: { '1500': '1000' } })
  await refuses('closing.picked', { picks: { '1500': '2500' } })
  await refuses('closing.picked', { result: null })
  await refuses('closing.picked', { result: await accountId(next, '2500') })
  await refuses('closing.picked', { result: await accountId(old, '3000') })
  await refuses('closing.picked', { accounts: new Map([[await accountId(old, '1000'), await accountId(old, '1000')]]) })
  for (const values of [{ archived_at: new Date() }, { private: true }]) {
    await set('1000', values)()
    await refuses('closing.picked')
    await set('1000', { archived_at: null, private: false })()
  }

  // An entry of the first day after, and an asset that came later than the entries would be.
  const late = await move(old, '2026-01-01', '1000', '4000', 5)
  await refuses('closing.later')
  await cancelEntry(old, late, 1)
  const passing = await makeAsset(next, keeper)
  await pass(passing, next, old, '2026-01-02', keeper)
  await refuses('closing.later')
  await pass(passing, old, next, '2026-01-02', keeper)

  // The private account of anybody, the keeper too.
  await set('1000', { private: true }, old)()
  await refuses('closing.private')
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closing.private'))
  await set('1000', { private: false }, old)()

  // A pick for an account that is not carried is not looked at.
  const accounts = await toCarry(db, old, '2025-12-31')
  expect(accounts.ok && accounts.lines.map(({ account, asset, amount }) => [account.code, asset, amount])).toEqual([
    ['1000', null, '1580.00'],
    ['1500', land, '300.00'],
    ['2500', null, '-400.00'],
    ['3000', null, '-1000.00'],
  ])
  expect(accounts.ok && accounts.result).toBe('480.00')
  expect(await carry(old, next, keeper, { picks: { '1600': '2500' } })).toEqual(ok)

  await refuses('closed')
  await refuses('closed', {}, [next, old])
  // What a closing of that day made stands after the day.
  await refuses('closing.later', {}, [next, await openSecond(keeper, household, 'Bengkel Contoh')])
  expect(await toCarry(db, next, '2025-12-31')).toEqual(refused('closing.later'))
})

test('books that are not open, and a result without an account of the equity', async () => {
  const never = (
    await db
      .insertInto('taxpayers')
      .values({ keeper_user_id: keeper, household_id: household, name: 'Belum Contoh', kind: 'person' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
  let before = await everything()
  expect(await carry(never, next, keeper)).toEqual(refused('notOpened'))
  expect(await carry(old, never, keeper)).toEqual(refused('notOpened'))
  expect(await everything()).toBe(before)
  expect(await toCarry(db, never, '2025-12-31')).toEqual(refused('notOpened'))
  await move(old, '2025-01-01', '1000', '4000', 5)
  await db.deleteFrom('books_accounts').where('taxpayer_id', '=', old).where('type', '=', 'equity').execute()
  before = await everything()
  expect(await carry(old, next, keeper)).toEqual(refused('closing.equity'))
  expect(await everything()).toBe(before)
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closing.equity'))
})

test('the year has ended when it has in the country of the household', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2025-12-31T16:59:59Z') })
  expect(await carry(old, next, keeper)).toEqual(refused('closing.day'))
  vi.setSystemTime(new Date('2025-12-31T17:00:00Z'))
  expect(await carry(old, next, keeper)).toEqual(ok)
})

test('a private account that is empty does not stop the closing, and one with a balance waits for its owner', async () => {
  const cash = await addPrivateCash(old, owner)
  await addPrivateCash(next, owner)
  await move(old, '2025-01-01', '1000', '3000', 100)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: old }, [
    'books.entry.create',
    'books.account.view',
    'books.account.post',
  ])
  await signInAs(owner)
  await move(old, '2025-02-01', '1900', '4000', 9)
  expect(await carry(old, next, keeper)).toEqual(refused('closing.private'))
  await move(old, '2025-03-01', '1000', '1900', 9)
  expect(await carry(old, next, keeper)).toEqual(ok)

  // Whoever does not see the two entries: the money of the household is right for what they see.
  const otherKeeper = await addUser(household, { role: 'manager' })
  await db.updateTable('taxpayers').set({ keeper_user_id: otherKeeper }).where('id', '=', next).execute()
  for (const user of [keeper, otherKeeper, await addUser(household, { role: 'reader' })]) {
    await signInAs(user)
    expect((await sheet(old, YEAR.to)).asset.total).toBe('100.00')
    // Cash: 100 - 109. Equity: 100 - 109 too, the 100 of its own and the 9 of the result. The new books have the 109.
    expect(await sheet(old, AFTER.to)).toEqual({
      asset: { '1000': '-9.00', total: '-9.00' },
      liability: { total: '0.00' },
      equity: { '3000': '-9.00', total: '-9.00' },
      resultSoFar: '0.00',
    })
    expect((await sheet(next, AFTER.to)).asset.total).toBe('109.00')
    expect(await together('balance-sheet', AFTER)).toMatchObject({ 'type.asset': '100.00', 'type.equity': '100.00' })
    expect(await hiddenFrom('balance-sheet', old, { asOf: AFTER.to, ...AFTER })).toBe(2)
  }
  // Its owner may still open it.
  await signInAs(owner)
  expect(await setPrivate(old, cash, false)).toEqual(ok)
})

test('an account that its owner opened is carried like any other', async () => {
  const cash = await addPrivateCash(old, keeper)
  await db.insertInto('books_accounts').values({ taxpayer_id: next, code: '1900', name: 'Kas Lain', type: 'asset', flow: 'operating', is_cash: true, owner_user_id: keeper }).execute() // prettier-ignore
  await move(old, '2025-02-01', '1900', '3000', 9)
  expect(await carry(old, next, keeper)).toEqual(refused('closing.private'))
  await setPrivate(old, cash, false)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect((await sheet(next, AFTER.to)).asset).toEqual({ '1900': '9.00', total: '9.00' })
})

test('of two closings at one moment one closes and the other is refused', async () => {
  await move(old, '2025-01-01', '1000', '3000', 5)
  await move(next, '2025-01-01', '1000', '3000', 7)
  const both = await Promise.all([carry(old, next, keeper), carry(next, old, keeper)])
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('closed'))
  expect(await together('balance-sheet', AFTER)).toMatchObject({ 'type.asset': '12.00', 'type.equity': '12.00' })
  expect(await db.selectFrom('books_entries').select('id').where('carried', '=', true).execute()).toHaveLength(2)
})

test('the same closing twice at one moment is made once', async () => {
  await move(old, '2025-01-01', '1000', '3000', 5)
  const both = await Promise.all([carry(old, next, keeper), carry(old, next, keeper)])
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('closed'))
  expect(await carriedIn(next)).toHaveLength(2)
})

test('books that took over others are carried on a year later', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T00:00:00Z') })
  const { land } = await twoYears()
  expect(await carry(old, next, keeper)).toEqual(ok)
  const third = await openSecond(keeper, household, 'Kios Contoh')
  expect(await carry(next, third, keeper, { day: '2026-12-31' })).toEqual(ok)
  expect((await sheet(next, '2027-12-31')).asset).toEqual({ total: '0.00' })
  expect((await sheet(third, '2027-12-31')).asset).toEqual({ '1000': '1780.00', '1500': '300.00', total: '2080.00' })
  expect((await assetList(third, '2027')).amounts!.rows.map(({ id }) => id)).toEqual([land])
  expect((await assetList(next, '2026')).amounts!.rows.map(({ id }) => id)).toEqual([land])
  expect(await together('balance-sheet', { from: '2027-01-01', to: '2027-12-31' })).toMatchObject({
    'type.asset': '2080.00',
    'type.equity': '1680.00',
  })
})

test('a failure at the last step takes everything back, the assets too', async () => {
  await twoYears()
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    await expect(carry(old, next, keeper)).rejects.toThrow('never_closed')
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(await carry(old, next, keeper)).toEqual(ok)
})
```

- [ ] **Step 3: Run it to see it fail**

Run: `npm test -- src/modules/books/closing.test.ts`
Expected: FAIL, `./closing` does not exist.

- [ ] **Step 4: Write `src/modules/books/closing.ts`**

```ts
import type { DB } from '@/db/types'
import { assetsIn, passAsset } from '@/modules/assets/assets'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { storeEntry, type Line } from './entries'
import { lockBooks, refused, type Answer } from './ledger'
import { sumOf, toHundredths } from './money'
import { minus } from './reports'
import { isDay, settingsOf, today } from './today'
import { accountsOf, currentEntries, type Account, type Reader } from './visible'

// Nothing here asks for a permission: the caller asks for every one before its transaction begins, because the check
// uses a connection of its own. For the same reason everything is read through the connection that is given.

const ZERO = BigInt(0)
const isZero = (amount: string) => toHundredths(amount) === ZERO

const booksIn = (on: Reader, taxpayer: string) =>
  on
    .selectFrom('books_ledgers')
    .innerJoin('taxpayers', 'taxpayers.id', 'books_ledgers.taxpayer_id')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .select(['taxpayers.name', 'country', 'currency', 'closed_on'])
    .where('books_ledgers.taxpayer_id', '=', taxpayer)
    .executeTakeFirst()

/** Whether the day is a 31 December that is over in the country. */
const isYearOver = (day: string, country: string) =>
  isDay(day) && day.endsWith('-12-31') && day < today(settingsOf(country).zone)

/** The 1 January after a 31 December. */
const dayAfter = (day: string) => `${String(Number(day.slice(0, 4)) + 1).padStart(4, '0')}-01-01`

/** What open books hold at the end of a day that `isYearOver` has let through, or why they cannot close on it. */
async function holdingsOf(on: Reader, taxpayer: string, day: string) {
  const later = await currentEntries(taxpayer, on)
    .select('e.id')
    .where('v.cancelled', '=', false)
    .where('v.entry_date', '>', sql<Date>`${day}::date`)
    .limit(1)
    .executeTakeFirst()
  const own = (await assetsIn(on, taxpayer)).filter(({ isIn }) => isIn)
  // `passAsset` would refuse such an asset.
  const cameLater = own.some(({ lastPass }) => lastPass !== null && lastPass > dayAfter(day))
  if (later || cameLater) return refused('closing.later')

  const sums = await currentEntries(taxpayer, on)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .select(['l.account_id', 'l.asset_id', sql<string>`sum(l.debit - l.credit)`.as('amount')])
    .where('v.cancelled', '=', false)
    .where('v.entry_date', '<=', sql<Date>`${day}::date`)
    .groupBy(['l.account_id', 'l.asset_id'])
    .orderBy('l.asset_id')
    .execute()
  const accounts = await accountsOf(taxpayer, on)
  const ofAccount = Map.groupBy(sums, ({ account_id }) => account_id)
  const isOfResult = ({ type }: Account) => type === 'income' || type === 'expense'
  const sumsOn = (some: Account[]) =>
    some.flatMap((account) =>
      (ofAccount.get(account.id) ?? []).map(({ asset_id, amount }) => ({ account, asset: asset_id, amount }))
    )
  const lines = sumsOn(accounts.filter((account) => !isOfResult(account))).filter(({ amount }) => !isZero(amount))
  const result = minus('0', sumOf(sumsOn(accounts.filter(isOfResult)).map(({ amount }) => amount)))

  if (lines.some(({ account }) => account.private)) return refused('closing.private')
  if (!isZero(result) && !accounts.some(({ type }) => type === 'equity')) return refused('closing.equity')
  return {
    ok: true as const,
    /** By code: each balance of an account and an asset named on it, or none; debit less credit. */
    lines,
    /** Income less expenses since the beginning. */
    result,
    /** The assets that are in these books now. */
    assets: own.map(({ id }) => id),
  }
}

/**
 * What the books of a taxpayer hold at the end of a day, hidden entries included, or why they cannot close on it. It
 * asks for no permission: the caller has asked.
 */
export async function toCarry(on: Reader, taxpayer: string, day: string) {
  const books = await booksIn(on, taxpayer)
  if (!books) return refused('notOpened')
  if (books.closed_on) return refused('closed')
  if (!isYearOver(day, books.country)) return refused('closing.day')
  return holdingsOf(on, taxpayer, day)
}

/** A line of an amount that is a debit, or a credit when it is below zero. */
const lineOf = (account_id: string, amount: string, asset_id: string | null = null, memo: string | null = null): Line =>
  amount.startsWith('-')
    ? { account_id, debit: '0.00', credit: amount.slice(1), memo, asset_id }
    : { account_id, debit: amount, credit: '0.00', memo, asset_id }

export type Closing = {
  from: string
  to: string
  /** The last day of the books `from`. */
  day: string
  /** The account of the new books that takes over each account of the old ones, by id. */
  accounts: ReadonlyMap<string, string>
  /** The account of the equity that takes the result so far, or null when there is none to take. */
  result: string | null
  /** The user the entries are stored under. */
  by: string
  /** The screen text `books`, which the caller gets before its transaction begins. */
  t: (key: 'carriedOut' | 'carriedIn', values?: { name: string }) => string
}

/**
 * Closes the books `from` and carries what they hold, their assets too, into the books `to`. A refusal comes before
 * anything is written; anything else that goes wrong is thrown, and the caller's transaction takes all of it back. It
 * asks for no permission: the caller has asked, and holds no `for update` lock on a taxpayer.
 */
export async function carryOver(trx: Transaction<DB>, closing: Closing): Promise<Answer> {
  const { from, to, day, by, t } = closing
  if (from === to) return refused('denied')
  // Always in the same order, so that two closings never wait for each other.
  for (const taxpayer of [from, to].sort()) await lockBooks(trx, taxpayer)
  const [old, next] = [await booksIn(trx, from), await booksIn(trx, to)]
  if (!old || !next) return refused('notOpened')
  if (old.closed_on || next.closed_on) return refused('closed')
  if (!isYearOver(day, old.country)) return refused('closing.day')
  if (old.currency !== next.currency) return refused('closing.currency')
  const held = await holdingsOf(trx, from, day)
  if (!held.ok) return held

  const theirs = new Map((await accountsOf(to, trx)).map((account) => [account.id, account]))
  /** The account picked, when it can take over one of this kind. */
  const taking = (picked: string | null | undefined, { type, is_cash }: Pick<Account, 'type' | 'is_cash'>) => {
    const account = theirs.get(picked ?? '')
    const isFit = account && !account.archived_at && !account.private
    return isFit && account.type === type && account.is_cash === is_cash ? account.id : null
  }
  const taken = held.lines.flatMap((line) => {
    const into = taking(closing.accounts.get(line.account.id), line.account)
    return into ? [{ ...line, into }] : []
  })
  if (taken.length < held.lines.length) return refused('closing.picked')
  const hasResult = !isZero(held.result)
  const forResult = hasResult ? taking(closing.result, { type: 'equity', is_cash: false }) : null
  if (hasResult && !forResult) return refused('closing.picked')

  const on = dayAfter(day)
  if (taken.length > 0) {
    const equity = (await accountsOf(from, trx)).find(({ type }) => type === 'equity')
    await storeEntry(trx, {
      taxpayer: from,
      by,
      date: on,
      description: t('carriedOut'),
      carried: true,
      lines: [
        ...taken.map(({ account, amount, asset }) => lineOf(account.id, minus('0', amount), asset)),
        // A profit stands on the credit side, so it is taken out as a debit.
        ...(hasResult ? [lineOf(equity!.id, held.result)] : []),
      ],
    })
    const known = new Set([...held.assets, ...(await assetsIn(trx, to)).map(({ id }) => id)])
    await storeEntry(trx, {
      taxpayer: to,
      by,
      date: on,
      description: t('carriedIn', { name: old.name }),
      carried: true,
      lines: [
        ...taken.map(({ account: { code, name }, into, amount, asset }) =>
          lineOf(into, amount, asset && known.has(asset) ? asset : null, `${code} ${name}`)
        ),
        ...(forResult ? [lineOf(forResult, minus('0', held.result))] : []),
      ],
    })
  }
  for (const id of held.assets) await passAsset(trx, id, { from, to, on, by })
  await trx
    .updateTable('books_ledgers')
    .set({ closed_on: day, carried_into: to })
    .where('taxpayer_id', '=', from)
    .execute()
  return { ok: true }
}
```

- [ ] **Step 5: Run the test to see it pass**

Run: `npm test -- src/modules/books/closing.test.ts`
Expected: PASS. When a figure differs, work it out by hand from the Global Constraints before touching the expectation: an expectation is changed only when the hand calculation says that the test is wrong, and the report says so.

- [ ] **Step 6: The rest of the books, the types and the lint**

Run: `npm test -- src/modules/books src/modules/assets && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/books
git commit -m "feat: books close and are carried into another taxpayer's (#94)"
```

---

### Task 3: Closed books and carried entries refuse

**Files:**
- Modify: `src/modules/books/accounts.ts`
- Modify: `src/modules/books/entries.ts`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/modules/books/entries.test.ts`
- Test: `src/modules/books/lock.test.ts`
- Test: `src/modules/books/visible.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `lockBooks(...): { isClosed }`, `booksOf(...).closed` and `books_entries.carried`; from Task 2 `closeIntoOther(taxpayer, household, keeper): Promise<string>`, `openSecond(keeper, household)` and `carry(from, to, by)` in `./test-support`.
- Produces: the refusals `closed`, `entry.carried` and `accounts.carried`; `entryOf(...)` with `mayEdit` and `mayCancel` false for closed books and carried entries.

- [ ] **Step 1: Write the failing tests**

`accounts.test.ts` (import `closeIntoOther` from `./test-support`):

```ts
test('closed books take no account, change none and make none private; a private one is still opened', async () => {
  const [bank, unused] = [await accountId(taxpayer, '1100'), await accountId(taxpayer, '1200')]
  expect(await setPrivate(taxpayer, bank, true)).toEqual(ok)
  await closeIntoOther(taxpayer, household, keeper)
  const before = await db.selectFrom('books_accounts').selectAll().orderBy('id').execute()
  const answers = [
    await add(),
    await changeAccount(taxpayer, unused, { code: '1250', name: 'Tagihan', flow: 'operating' }),
    await removeAccount(taxpayer, unused),
    await unarchiveAccount(taxpayer, unused),
    await setPrivate(taxpayer, await accountId(taxpayer, '1000'), true),
  ]
  expect(answers).toEqual(Array(5).fill(refused('closed')))
  expect(await db.selectFrom('books_accounts').selectAll().orderBy('id').execute()).toEqual(before)

  expect(await setPrivate(taxpayer, bank, false)).toEqual(ok)
  expect(await stored('1100')).toMatchObject({ private: false })
  // Whoever may not hears no more than before.
  await signInAs(other)
  expect(await add()).toEqual(refused('denied'))
})

test('an account that took over a balance is not made private, and the others are', async () => {
  await enter(taxpayer, '2025-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  const into = await closeIntoOther(taxpayer, household, keeper)
  const [cash, bank] = [await accountId(into, '1000'), await accountId(into, '1100')]
  expect(await setPrivate(into, cash, true)).toEqual(refused('accounts.carried'))
  expect(await storedAccount(into, cash)).toMatchObject({ private: false })
  expect(await setPrivate(into, cash, false)).toEqual(ok)
  expect(await setPrivate(into, bank, true)).toEqual(ok)
})
```

`entries.test.ts` (import `closeIntoOther` from `./test-support`, `entryFiles` from `./files-owner` and `addUser` from `@/modules/access/test-support`):

```ts
test('closed books take no entry, change none and cancel none, and their entries stay readable', async () => {
  const entry = await enter(taxpayer, '2025-03-01', sale())
  await closeIntoOther(taxpayer, household, keeper)
  const before = await versions()
  const change = () => save({ entry, version: 1 })
  // Dated into the closed year, on its last day and after it.
  const answers = [
    await save({ date: '2025-06-01' }),
    await save({ date: '2025-12-31' }),
    await save(),
    await change(),
    await cancelEntry(taxpayer, entry, 1),
  ]
  expect(answers).toEqual(Array(5).fill(refused('closed')))
  expect(await versions()).toEqual(before)
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: false, mayCancel: false, number: 1 })
  expect([await entryFiles.mayView(entry), await entryFiles.mayChange(entry)]).toEqual([true, false])

  await signInAs(await addUser(household, { role: 'manager' }))
  expect(await change()).toEqual(refused('closed'))
  await signInAs(await addUser(household, { role: 'reader' }))
  expect([await save(), await change(), await cancelEntry(taxpayer, entry, 1)]).toEqual(
    Array(3).fill(refused('denied'))
  )
  expect(await versions()).toEqual(before)
})

test('an entry that a closing made is neither changed nor cancelled in the open books, and the others are', async () => {
  await enter(taxpayer, '2025-03-01', sale())
  const into = await closeIntoOther(taxpayer, household, keeper)
  const { id } = await db
    .selectFrom('books_entries')
    .select('id')
    .where('taxpayer_id', '=', into)
    .where('carried', '=', true)
    .executeTakeFirstOrThrow()
  const change = async (entry: string) =>
    saveEntry(await fieldsOf(into, '2026-01-01', [['1000', 6], ['3000', -6]], { entry, version: 1 })) // prettier-ignore
  expect(await change(id)).toEqual(refused('entry.carried'))
  expect(await cancelEntry(into, id, 1)).toEqual(refused('entry.carried'))
  expect(await entryOf(into, id)).toMatchObject({ mayEdit: false, mayCancel: false, version: 1 })
  expect([await entryFiles.mayView(id), await entryFiles.mayChange(id)]).toEqual([true, false])

  const ordinary = await enter(into, '2026-02-01', [['1000', 1], ['3000', -1]]) // prettier-ignore
  expect(await entryOf(into, ordinary)).toMatchObject({ mayEdit: true, mayCancel: true })
  expect(await change(ordinary)).toMatchObject({ ok: true })
  expect(await cancelEntry(into, ordinary, 2)).toMatchObject({ ok: true })
})
```

`lock.test.ts` (import `openSecond` and `carry` from `./test-support`, `household` from `openBooksOfKeeper()`):

```ts
test('entries saved while the books close are carried, or refused; none is left behind', async () => {
  const into = await openSecond(keeper, household)
  const fields = { ...(await sale()), date: '2025-03-01' }
  const save = () => saveEntry(fields)
  const [first, second, closing, ...rest] = await Promise.all([
    save(),
    save(),
    carry(taxpayer, into, keeper),
    ...Array.from({ length: 6 }, save),
  ])
  expect(closing).toEqual({ ok: true })
  const saved = [first, second, ...rest]
  for (const answer of saved) if (!answer.ok) expect(answer.error).toBe('closed')
  const stored = saved.filter(({ ok }) => ok).length
  const cashOf = async (of: string) => {
    const { sum } = await db
      .selectFrom('books_lines')
      .select(({ fn }) => fn.coalesce(fn.sum<string>(sql`debit - credit`), sql<string>`0.00`).as('sum'))
      .where('account_id', '=', await accountId(of, '1000'))
      .executeTakeFirstOrThrow()
    return Number(sum)
  }
  expect([await cashOf(taxpayer), await cashOf(into)]).toEqual([0, 5 * stored])
})

test('an entry that waited while the books closed is refused', async () => {
  const into = await openSecond(keeper, household)
  const fields = { ...(await sale()), date: '2025-03-01' }
  const { saving } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const saving = saveEntry(fields)
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => (await isWaiting.execute(trx)).rows.length > 0, 5000)
    await trx
      .updateTable('books_ledgers')
      .set({ closed_on: '2025-12-31', carried_into: into })
      .where('taxpayer_id', '=', taxpayer)
      .execute()
    return { saving }
  })
  expect(await saving).toEqual({ ok: false, error: 'closed' })
  expect(await numbers()).toEqual([])
})
```

`visible.test.ts`: in the test `a private account passes to the successor of its owner, who finds the books`, the closing is not wanted. Add after it (import `closeIntoOther` from `./test-support`):

```ts
test('a private account of closed books passes to the successor of its owner too', async () => {
  const account = await accountId(taxpayer, '1900')
  await signInAs(keeper)
  await closeIntoOther(taxpayer, household, keeper)
  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
  const heir = await addAbleUser(await addHousehold())
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
  await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
  await passDays(60)
  await settle()
  expect(await storedAccount(taxpayer, account)).toMatchObject({ owner_user_id: heir, private: true })
  await signInAs(heir)
  expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/accounts.test.ts src/modules/books/entries.test.ts src/modules/books/lock.test.ts src/modules/books/visible.test.ts`
Expected: the refusals FAIL (the answers are `{ ok: true }` or another error); the successor's test passes already.

- [ ] **Step 3: `accounts.ts`**

```ts
/**
 * Runs a change while the books are locked, and refuses it when they are closed, unless it is one of the few that go on.
 * A code that another account has makes it a refusal.
 */
async function underLock(
  taxpayer: string,
  run: (trx: Transaction<DB>) => Promise<Answer>,
  goesOn = false
): Promise<Answer> {
  try {
    return await db.transaction().execute(async (trx) => {
      const { isClosed } = await lockBooks(trx, taxpayer)
      return isClosed && !goesOn ? refused('closed') : run(trx)
    })
  } catch (error) {
    if (error instanceof DatabaseError && error.constraint === 'books_accounts_code_once')
      return refused('accounts.codeTaken')
    throw error
  }
}
```

`onAccount` gets a last parameter `goesOn = false` and passes it to `underLock`. `setPrivate`:

```ts
/** Whether a closing carried a balance into or out of the account. */
const tookOver = async (trx: Transaction<DB>, account: string) =>
  (await trx
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_entries', 'books_entries.id', 'entry_id')
    .select('books_lines.id')
    .where('account_id', '=', account)
    .where('carried', '=', true)
    .limit(1)
    .executeTakeFirst()) !== undefined

/**
 * Only the owner of a cash account decides whether it is private. One that took over a balance is not made private: the
 * others would then see the money in the closed books and not here. Closed books only let one be opened.
 */
export async function setPrivate(taxpayer: string, id: string, isPrivate: boolean): Promise<Answer> {
  const isOwner = ({ owner_user_id }: Account, user: User) => owner_user_id === user.id
  return onAccount(
    taxpayer,
    id,
    isOwner,
    async (trx) => {
      if (isPrivate && (await tookOver(trx, id))) return refused('accounts.carried')
      return change(trx, id, { private: isPrivate })
    },
    !isPrivate
  )
}
```

- [ ] **Step 4: `entries.ts`**

- `currentOf` also selects `carried`.
- `saveEntry`: the transaction starts with `if ((await lockBooks(trx, taxpayer)).isClosed) return refused('closed')`; in `if (based)`, `const { id, version, carried } = await currentOf(trx, based.id)` and, first, `if (carried) return refused('entry.carried')`.
- `cancelEntry`: the same first line; after `const current = …`, `if (current.carried) return refused('entry.carried')`, before the look at `current.cancelled`.
- `visibleEntry` also selects `e.carried`.
- `entryOf`: `const { carried, ...entry } = found` in place of `entry` as it is returned, and

```ts
  // Closed books stay as they are, and so does an entry that a closing made.
  const isFixed = carried || !!(await booksOf(taxpayer))?.closed
  const mayPostAll = !isFixed && lines.get(entry.version)!.every(({ account }) => postable.has(account))
```

with `booksOf` imported from `./ledger`. `mayEdit` and `mayCancel` rest on `mayPostAll` already.

- [ ] **Step 5: Run the tests to see them pass**

Run: `npm test -- src/modules/books && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/books
git commit -m "feat: closed books and carried entries refuse every change (#94)"
```

---

### Task 4: The tax figures leave a carried line out of the months

**Files:**
- Modify: `src/modules/tax/figures.ts`
- Test: `src/modules/tax/figures.test.ts`
- Test: `src/modules/tax/actions.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `books_entries.carried`; from Task 2 `openSecond(keeper, household)`, `carry(from, to, by)` and `closeIntoOther(taxpayer, household, keeper)` in `@/modules/books/test-support`.
- Produces: nothing.

- [ ] **Step 1: Write the failing tests**

`figures.test.ts` (import `carry` and `openSecond` from `@/modules/books/test-support`):

```ts
test('what is carried over counts in the balances of one of the books, and in no month', async () => {
  const into = await openSecond(keeper, household)
  for (const books of [taxpayer, into]) {
    await addAccountOf(books, '1210', 'asset')
    await addAccountOf(books, '2100', 'liability')
    await addAccountOf(books, '5200', 'expense')
    await choose(books, keeper, { '1210': 'taxCredit', '2100': 'withheld', '4000': 'turnover', '5200': 'wages' })
  }
  await enter(taxpayer, '2025-11-01', [['1000', 1000], ['4000', -1000]]) // prettier-ignore
  await enter(taxpayer, '2025-12-25', [['5200', 400], ['2100', -40], ['1000', -360]]) // prettier-ignore
  await enter(taxpayer, '2025-12-26', [['1210', 12], ['1000', -12]]) // prettier-ignore
  const old = await of('2025')
  expect(costsOf(old)).toContainEqual(['taxCredit', [['1210', '12.00']], '12.00'])
  expect(old.file.months[11]).toEqual(
    month(12, { turnoverSoFar: '1000.00', wages: '400.00', withheld: '40.00', expenses: '400.00', result: '-400.00' })
  )
  expect(await carry(taxpayer, into, keeper)).toEqual({ ok: true })
  // Paid over in January, from the new books.
  await enter(into, '2026-01-10', [['2100', 40], ['1000', -40]]) // prettier-ignore

  expect(await of('2025')).toEqual(old)
  const nothing = [...Array.from({ length: 12 }, (_, index) => month(index + 1)), month(null)]
  const empty = async (books: string, year: string) => {
    const seen = (await figures(books, year))!
    expect(seen.file.months).toEqual(nothing)
    expect(costsOf(seen)).toEqual([])
    expect(assetsOf(seen)).toEqual([])
    expect([seen.file.assets.total, seen.file.debts]).toEqual(['0.00', { rows: [], total: '0.00' }])
  }
  // The old books in the new year, and the new books in the old one.
  await empty(taxpayer, '2026')
  await empty(into, '2025')

  const seen = (await figures(into, '2026'))!
  // The 40 carried over are not withheld in January; they are paid over there.
  const [january, ...others] = nothing
  expect(seen.file.months).toEqual([
    { ...january, paidOver: '40.00' },
    ...others.slice(0, -1),
    { ...others.at(-1)!, paidOver: '40.00' },
  ])
  // The 12 paid in advance stand among the assets and are not paid again.
  expect(costsOf(seen)).toEqual([])
  // 1000 - 360 - 12 - 40
  expect(assetsOf(seen)).toEqual([
    ['cash 1000', '588.00', '588.00'],
    ['rest 1210', '12.00', '12.00'],
  ])
  expect(seen.file.debts).toEqual({ rows: [], total: '0.00' })
})

test('an asset that went along is in the file of one of the books each year', async () => {
  const into = await openSecond(keeper, household)
  const land = await makeAsset(taxpayer, keeper)
  await enterWith(taxpayer, '2025-05-01', [['1500', 300, land], ['3000', -300]]) // prettier-ignore
  await carry(taxpayer, into, keeper)
  const listed = async (books: string, year: string) => assetsOf((await figures(books, year))!)
  const row = [['Tanah Contoh', '300.00', '300.00']]
  expect([await listed(taxpayer, '2025'), await listed(into, '2025')]).toEqual([row, []])
  expect([await listed(taxpayer, '2026'), await listed(into, '2026')]).toEqual([[], row])
})
```

`actions.test.ts` (import `closeIntoOther` from `@/modules/books/test-support`):

```ts
test('the lines of closed books are still chosen: the report of their last year is made afterwards', async () => {
  await closeIntoOther(taxpayer, household, keeper)
  expect(await send([[await id('4000'), 'turnover']])).toEqual({ ok: true })
  expect(await stored()).toEqual([['4000', 'turnover', null, false]])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/tax/figures.test.ts src/modules/tax/actions.test.ts`
Expected: the first test FAILS at the old books of 2026 (`paidOver` 40.00 in January); the other two pass already and hold what must stay.

- [ ] **Step 3: Change `linesUpTo`**

```ts
/**
 * The visible lines that count, up to the end of the year. `month` is null for those of an earlier year, and for those a
 * closing made: they carry a balance over, and nothing was earned, withheld or paid with them.
 */
```

and in its last `select`:

```ts
      sql`case when not e.carried and v.entry_date >= ${`${year}-01-01`}::date
        then extract(month from v.entry_date)::int end`.as('month')
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npm test -- src/modules/tax && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/tax
git commit -m "feat: the months of the tax report leave out what is only carried over (#94)"
```

---

### Task 5: What the pages show

**Files:**
- Modify: `src/components/ui/notes.tsx`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `src/app/(app)/home.test.tsx`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `booksOf(...).closed: { on: string; into: { id: string; name: string; mayEnter: boolean } } | null`, which `booksToEnter()` gives too, and the text `books.closedInto` with the tag `<books>`; from Task 2 `closeIntoOther(taxpayer, household, keeper): Promise<string>` and `openSecond(keeper, household, name?)`, `carry(from, to, by)` in `@/modules/books/test-support`.
- Produces: `ClosedInto` in `src/components/ui/notes.tsx`.

- [ ] **Step 1: Write the failing tests**

`books.test.tsx` (import `closeIntoOther` from `@/modules/books/test-support` and `setPrivate` from `@/modules/books/accounts`):

```ts
test('closed books say into whose they went, and have no form and no link to book', async () => {
  await sale('2025-03-01')
  const bank = await accountId(taxpayer, '1100')
  await setPrivate(taxpayer, bank, true)
  const into = await closeIntoOther(taxpayer, household, keeper)
  const line = `These books closed on 2025-12-31 and were carried into the books of <a`
  const cash = await accountId(taxpayer, '1000')
  const pages = {
    books: await books(),
    accounts: await accounts(),
    cash: await account(cash),
    bank: await account(bank),
    newEntry: await newEntry(),
    sheet: await report('balance-sheet', YEAR),
    result: await report('profit-loss', YEAR),
    flow: await report('cash-flow', YEAR),
  }
  for (const page of Object.values(pages)) {
    expect(page).toContain(line)
    expect(page).toMatch(new RegExp(`href="/books/${into}"[^>]*>Warung Contoh</a>`))
  }
  expect(pages.books).not.toContain('/entries/new')
  expect(pages.books).toContain(`href="/books/${taxpayer}/accounts"`)
  expect(pages.newEntry).not.toContain('name="description"')
  expect(pages.accounts).not.toContain('Add account')
  for (const page of [pages.cash, pages.bank]) {
    for (const gone of ['name="code"', '>Remove<', '>Use again<']) expect(page).not.toContain(gone)
    // Who may use the account is still decided.
    expect(page).toContain('name="toUsername"')
  }
  // The form that opens a private account is left, and only there.
  expect(pages.cash).not.toContain('aria-label="Private"')
  expect(pages.bank).toContain('aria-label="Private"')

  // The books they went into are open and say nothing of it.
  const open = await books(into)
  expect(open).toContain('/entries/new')
  expect(open).not.toContain('These books closed')
})

test('the other name is plain text for whoever may not open those books', async () => {
  await sale('2025-03-01')
  const cash = await accountId(taxpayer, '1000')
  await give(other, ['books.account.view'], cash)
  const into = await closeIntoOther(taxpayer, household, keeper)
  await signInAs(other)
  for (const page of [await books(), await account(cash)]) {
    expect(page).toContain('were carried into the books of Warung Contoh.')
    expect(page).not.toContain(into)
  }
  expect(await books(into)).toContain(DENIED)
})
```

`home.test.tsx` (import `carry`, `closeIntoOther` and `openSecond` from `@/modules/books/test-support`; the fake date of that file is 15 March 2026):

```ts
test('for somebody whose own books are closed the page starts with the ones they went into', async () => {
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  await openSecond(keeper, household, 'Aneka Contoh')
  await move('2025-01-10', '1000', '3000', 100)
  const into = await closeIntoOther(taxpayer, household, keeper)
  const html = await home()
  expect(chosen(html, 'taxpayer')).toBe('Warung Contoh')
  expect(html).not.toContain('These books closed')
  expect(block(html, 'Quick links')).toContain('Add a journal entry Add an asset')
  // The money stands there once: 100 now, and last year's was in the old books.
  expect(block(html, 'Cash and bank balances')).toContain('1000 Cash IDR 100.00 IDR 0.00')

  const old = await home({ taxpayer })
  expect(chosen(old, 'taxpayer')).toBe('Toko Contoh')
  expect(old).toContain('These books closed on 2025-12-31 and were carried into the books of <a')
  expect(old).toMatch(new RegExp(`href="/books/${into}"[^>]*>Warung Contoh</a>`))
  expect(old).not.toContain('Add a journal entry')
  expect(old).not.toContain('Add an asset')
  expect(old).toContain('Add a document')
  expect(block(old, 'Cash and bank balances')).toContain('1000 Cash IDR 0.00 IDR 100.00')
})

test('it goes on through books that closed too, and stops at the last ones the user may open', async () => {
  vi.setSystemTime(new Date('2027-03-14T18:00:00Z'))
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  const into = await closeIntoOther(taxpayer, household, keeper)
  const last = await openSecond(keeper, household, 'Kios Contoh')
  expect(await carry(into, last, keeper, { day: '2026-12-31' })).toEqual({ ok: true })
  expect(chosen(await home(), 'taxpayer')).toBe('Kios Contoh')

  // The books belong to other people now, and the person keeps only their own.
  const away = await addUser(elsewhere)
  await db.updateTable('taxpayers').set({ keeper_user_id: away }).where('id', '=', taxpayer).execute()
  await signInAs(away)
  const html = await home()
  expect(html).toContain('These books closed on 2025-12-31 and were carried into the books of Warung Contoh.')
  expect(html).not.toContain(into)
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- "src/app/(app)/books/books.test.tsx" "src/app/(app)/home.test.tsx"`
Expected: FAIL, no page has the line.

- [ ] **Step 3: The component**

In `src/components/ui/notes.tsx` (import `TextLink` beside `Text`):

```tsx
type Closed = { on: string; into: { id: string; name: string; mayEnter: boolean } }

/** Says when closed books closed and into whose they went; nothing while they are open. */
export function ClosedInto({ closed }: { closed: Closed | null }) {
  const t = useTranslations('books')
  if (!closed) return null
  const { on, into } = closed

  return (
    <Text>
      {t.rich('closedInto', {
        date: on,
        name: into.name,
        books: (name) => (into.mayEnter ? <TextLink href={`/books/${into.id}`}>{name}</TextLink> : name),
      })}
    </Text>
  )
}
```

- [ ] **Step 4: The pages of the books**

- `/books/[taxpayer]`: `const { name, currency, suggestedCurrency, closed } = books`; the link to a new entry is `!closed && (await can('books.entry.create', { taxpayer })) && {…}`; the link to the accounts asks `(await viewableAccounts(taxpayer)).length > 0 || (!closed && (await can('books.account.create', { taxpayer })))`; `<ClosedInto closed={closed} />` is the first element of the `<div className="mt-8 space-y-10">`.
- `accounts/page.tsx`: `const mayAdd = !books.closed && (await can('books.account.create', { taxpayer }))`; `<ClosedInto closed={books.closed} />` first in its `div`.
- `accounts/[account]/page.tsx`: `<ClosedInto closed={books.closed} />` first in its `div`; the forms ask `!books.closed && (await can('books.account.edit', …))` and `!books.closed && (await can('books.account.delete', …))`; the private one `owner_user_id === user.id && (!books.closed || account.private)`. `<Access …>` stays.
- `reports/[report]/page.tsx`: `<ClosedInto closed={books.closed} />` first in its `div`.
- `entries/new/page.tsx`: after the look at `books.entry.create`, which stays first, and after `const t = …`:

```tsx
  if (books.closed)
    return (
      <>
        <PageHeader title={`${t('journal.new')}: ${books.name}`} />
        <div className="mt-8">
          <ClosedInto closed={books.closed} />
        </div>
      </>
    )
```

- [ ] **Step 5: The home page**

Above `type Props`:

```tsx
type Books = Awaited<ReturnType<typeof booksToEnter>>

/** The user's own books or, when those are closed, the ones they went into, as far as the user may open them. */
function ownAmong(books: Books, user: string) {
  let own = books.find(({ is_self, keeperId }) => is_self && keeperId === user)
  for (;;) {
    const into = own?.closed?.into.id
    const next = books.find(({ id }) => id === into)
    if (!next) return own
    own = next
  }
}
```

`chosen` is `books.find(({ id }) => id === address.taxpayer) ?? ownAmong(books, user.id) ?? books[0]`; take `closed` from it. `const mayEnterNew = !closed && (await can('books.entry.create', { taxpayer }))`, on which `mayAddAsset` rests already. `<ClosedInto closed={closed} />` is the first element of the `<div className="mt-8 space-y-6">` of the page with figures, before the pickers.

- [ ] **Step 6: Run the tests to see them pass**

Run: `npm test -- "src/app/(app)" && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui/notes.tsx "src/app/(app)"
git commit -m "feat: closed books say into whose they went and take no entry (#94)"
```

## Sweep

What review #1 found, as amendment 1 (version 7) of the spec decides it.

### Task 6: What review #1 found

**Files:**
- Create: `src/modules/books/files-owner.test.ts`
- Modify: `src/modules/books/files-owner.ts`
- Modify: `src/modules/files/owners.ts`
- Modify: `src/modules/files/files.ts`
- Modify: `src/modules/books/ledger.ts`
- Modify: `docs/circuit/sectors/files.md`
- Modify: `messages/en/books.json`
- Modify: `messages/id/books.json`
- Modify: `messages/zh/books.json`
- Test: `src/modules/books/lock.test.ts`
- Test: `src/modules/books/closing.test.ts`
- Test: `src/app/(app)/books/books.test.tsx`

**Interfaces:**
- Depends: 1, 2, 3, 5
- Model: standard
- Consumes: from Task 1 `lockBooks`; from Task 2 `carry`, `openSecond` and `closeIntoOther` in `src/modules/books/test-support.ts`; from Task 3 `src/modules/books/lock.test.ts` as it stands; from Task 5 the pages of closed books.
- Produces: `entryFiles.booksOf(id, trx?)`: the taxpayer while the books are open, null once they are closed.

- [ ] **Step 1: Write the failing tests**

`src/modules/books/files-owner.test.ts`:

```ts
import { db } from '@/db/client'
import { connectionsWait } from '@/modules/access/test-support'
import { addFile, removeFile } from '@/modules/files/files'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { lockBooks } from './ledger'
import { enter, openBooksOfKeeper, openSecond } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const denied = { ok: false, error: 'denied' }
let folder: string
let taxpayer: string
let into: string
let entry: string

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-entry-files-test-'))
  vi.stubEnv('FILES_DIR', folder)
  const { household, keeper, taxpayer: old } = await openBooksOfKeeper()
  taxpayer = old
  into = await openSecond(keeper, household)
  entry = await enter(taxpayer, '2025-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

/** Closes the books in the table alone. */
const close = (on: Pick<typeof db, 'updateTable'> = db) =>
  on
    .updateTable('books_ledgers')
    .set({ closed_on: '2025-12-31', carried_into: into })
    .where('taxpayer_id', '=', taxpayer)
    .execute()
const receipt = () => new File(['%PDF-1.7 invented'], 'nota.pdf')
const files = async () => (await db.selectFrom('files').select('id').execute()).map(({ id }) => id)

test('a file that is being added while the books close is refused', async () => {
  expect(await addFile('books.entry', entry, receipt())).toEqual({ ok: true })
  const [first] = await files()
  // The right to change the entry has been asked by the time the bytes are read.
  const late = Object.assign(receipt(), {
    arrayBuffer: async () => {
      await close()
      return receipt().arrayBuffer()
    },
  })
  expect(await addFile('books.entry', entry, late)).toEqual(denied)
  expect(await files()).toEqual([first])
})

test('a file that is being removed while the books close stays', async () => {
  expect(await addFile('books.entry', entry, receipt())).toEqual({ ok: true })
  const [file] = await files()
  const { removing } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const removing = removeFile(file)
    await Promise.race([removing, connectionsWait(1)])
    await close(trx)
    return { removing }
  })
  expect(await removing).toEqual(denied)
  expect(await files()).toEqual([file])
})
```

`src/modules/books/lock.test.ts`: in the test `entries saved while the books close are carried, or refused; none is left behind`, first add `expect(stored).toBeGreaterThan(0)` before the last line and see it fail. Then store one entry before the others: `const before = await save()` before the `Promise.all`, `const saved = [before, first, second, ...rest]`, and in place of the check just added `expect(before).toMatchObject({ ok: true })` right after the save. At the end of the file add:

```ts
test('the lock keeps a second holder out, and not a look at whether the books name a user', async () => {
  const lock = (mode: string) =>
    sql`select from books_ledgers where taxpayer_id = ${taxpayer} for ${sql.raw(mode)} nowait`.execute(db)
  await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    // The database asks for this when a user who opened the books is removed.
    await lock('key share')
    await expect(lock('no key update')).rejects.toThrow('could not obtain lock')
    await expect(lock('share')).rejects.toThrow('could not obtain lock')
  })
})
```

`src/modules/books/closing.test.ts`:

```ts
test('an asset that came on the very day of the two entries goes along', async () => {
  const asset = await makeAsset(next, keeper)
  await pass(asset, next, old, '2026-01-01', keeper)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await db.selectFrom('assets').select('taxpayer_id').execute()).toEqual([{ taxpayer_id: next }])
})
```

`src/app/(app)/books/books.test.tsx`:

```ts
test('who may create accounts and see none finds no way to the accounts of closed books', async () => {
  await give(other, ['books.account.create'])
  await signInAs(other)
  expect(await books()).toContain(`href="/books/${taxpayer}/accounts"`)
  expect(await accounts()).toContain('Add account')
  await signInAs(keeper)
  await closeIntoOther(taxpayer, household, keeper)
  await signInAs(other)
  expect(await books()).not.toContain(`href="/books/${taxpayer}/accounts"`)
  expect(await accounts()).toContain(DENIED)
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/files-owner.test.ts src/modules/books/lock.test.ts src/modules/books/closing.test.ts "src/app/(app)/books/books.test.tsx"`
Expected: both tests of files FAIL (the answers are `{ ok: true }`); the test of the lock FAILS at `key share`; the test of entries FAILS at `toBeGreaterThan(0)` before its first save is awaited. The tests of the asset and of the accounts pass, because the code is right: show each red once with a change that is taken back, `>=` in place of `>` in `holdingsOf` (`src/modules/books/closing.ts`), and the accounts link without `!closed &&` in `src/app/(app)/books/[taxpayer]/page.tsx`. Neither file stays changed.

- [ ] **Step 3: `entryFiles.booksOf`**

In `src/modules/books/files-owner.ts`, as the last member of `entryFiles`:

```ts
  /** Null once the books are closed, so that a file on its way meanwhile is refused. */
  async booksOf(id, trx) {
    const query = (trx ?? db)
      .selectFrom('books_entries')
      .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'books_entries.taxpayer_id')
      .select('books_entries.taxpayer_id')
      .where('books_entries.id', '=', id)
      .where('closed_on', 'is', null)
    const found = await (trx ? query.forShare('books_ledgers') : query).executeTakeFirst()
    return found?.taxpayer_id ?? null
  },
```

The comment of `booksOf` in `src/modules/files/owners.ts` becomes:

```ts
  /**
   * For a kind of record whose files stay as they are once it passes into other books or its books close: the taxpayer
   * whose books it is in, or null when they are closed. With a transaction it is read there, and neither can happen
   * before the transaction ends.
   */
```

and the one of `booksOf` in `src/modules/files/files.ts`:

```ts
/**
 * Whose books the record is in; undefined for a kind that does not say. Ask it before `may`, and again in the
 * transaction that writes: when the answer changed, the record has left those books or they have closed.
 */
```

In `docs/circuit/sectors/files.md` the sentence `A file that is being added or removed while the record passes is refused.` becomes `A file that is being added or removed while the record passes, or while the books of its entry close, is refused.`, and the line ends with `(#7, #93, #94)`.

- [ ] **Step 4: The lock**

In `lockBooks` (`src/modules/books/ledger.ts`) `.forUpdate()` becomes `.forNoKeyUpdate()`, and its comment gets a last sentence: `It is a lock for no key update: with a full one, the removal of a user who opened the books and an entry stored under that user would wait for each other.`

- [ ] **Step 5: The text `closing.later`**

Only the first sentence changes; the rest stays.

- en: `There is an entry, or an asset that changed books, after that day.`
- id: `Ada jurnal, atau aset yang berpindah pembukuan, setelah hari itu.`
- zh: `该日之后仍有分录，或有资产换了账簿。`

- [ ] **Step 6: Run the tests to see them pass**

Run: `npm test -- src/modules/books src/modules/files src/modules/assets src/modules/tax src/modules/access "src/app/(app)/books" src/i18n && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/books src/modules/files docs/circuit/sectors/files.md messages "src/app/(app)/books/books.test.tsx"
git commit -m "fix: a file is not added or removed while the books of its entry close (#94)"
```
