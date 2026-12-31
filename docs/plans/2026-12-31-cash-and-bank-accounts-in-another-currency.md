# Cash and bank accounts in another currency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cash or bank account can hold money in another currency; each purchase keeps its amount, its rate and its day, what goes out goes out from the oldest purchase, and the tax file lists every purchase that is still held.

**Architecture:** A line on such an account stores its foreign amount and, for a purchase, the rate and the day. Nothing else is stored: the pure function `replay` in `src/modules/books/purchases.ts` works out from the lines what each line took and what is still held. `checkMoves` runs it twice under the lock on the books before anything is written, and refuses what would change the money another entry used. The journal form gets the values from a server action that stores nothing, and a pure function `fillIn` puts them into the lines.

**Tech Stack:** Next.js 16, React 19, Kysely, Postgres 19, next-intl, Vitest, Playwright.

**Spec:** https://github.com/fendyjong/treasury/issues/111#issuecomment-8244205957 (version 4)

## Global Constraints

- This is money. Whole numbers only (`bigint` hundredths, text outside), never a floating-point number; a rate is text with at most sixteen decimals.
- Four places where it goes wrong if it is built otherwise: `checkMoves` compares the parts AND the values of every other entry; the rest of a purchase is never worth more than the purchase was; `replay` goes on after a shortage; the button "Work out foreign money" is `type="button"` and never submits the form.
- What goes out goes out from the oldest purchase by day bought, and on one day in the order in which the money came into that account.
- The migration is `db/migrations/20261231053000_books_foreign_money.sql` and only adds columns that may be empty. An applied migration is never changed.
- `storeVersion` in `src/modules/books/entries.ts` is the one place that stores lines; `lineOf` in `src/modules/books/closing.ts` builds the lines of a closing.
- Under the lock everything is read through the transaction: `checkMoves`, `movesOf` and `accountsOf` get `trx`. `can`, `viewableAccounts`, `booksOf`, `heldOn` and `getTranslations` are never called inside a transaction: each may take a second connection, and that waits for ever.
- `heldOn` asks `books.account.view`; the closing never uses it.
- Ruling 9: of money that came from a private account others see the day and the rate of each purchase, never the account, its id, its name or its other money.
- A refusal comes before the first write.
- Every query gives a rate as `trim_scale(rate)::text` and a day as `::text`.
- Books, reports and totals stay in the currency of the books. No total in a foreign currency in the tax file.
- A line on a cash account, foreign or not, is never the button's own: `fillIn` does not take it back, fill it in or remove it, whatever filled it before its account was changed. (Ruled after the review of Task 4, whose code below lacked it.)
- Nothing in `src/modules/access` changes: #114 races there.
- No API: reads in server components, writes through server actions. `workOutEntry` stores nothing and only the form sends to it.
- Texts come in id, en and zh, exactly as Task 1 has them. No component holds a literal text.
- Reuse the components of `src/components/ui` and `src/components/catalyst`. A button that waits is a `PendingButton`.
- No amount in a test of today changes.
- `npm run lint` includes `prettier --check`: run `npx prettier --write` on the files you changed. Stage only the files of the task.
- A driver runs the test files its task names, `npm run typecheck` and `npx eslint <changed files>`; never `npm run check` and never the whole suite. One test run at a time in a worktree. A new worktree first needs `npm ci`; `npm run db:types` only where the task says so.
- The code in this plan was tried only in part. Where the compiler asks for a cast or an import, add it; never change what a function answers.
- The repository is public: invented examples only, no real names or figures.
- Reviewers do the arithmetic again on examples of their own.
- Spec check: 3 mismatches the code settles, 2 decisions, at bf4f5bd
- Spec mismatch: the spec says the expectations of three test files change; the code has more places that name the changed shapes: `addAccount` takes one more field in src/modules/books/accounts.test.ts:59, src/modules/books/ledger.test.ts:114 and src/modules/books/lock.test.ts:99, and the accounts of the form gain fields in src/modules/books/components/entry-form.test.tsx:8; the plan follows the code.
- Spec mismatch: the spec shows the button only while a line is moved in or goes out; the code of `PendingButton` moves the focus to a heading when such a button leaves the page while the focus is in its form (src/components/ui/pending-button.tsx:31), which would take it from the field being changed; the plan keeps the button on the page and hides it with `hidden`, so what is seen is what the spec says.
- Spec mismatch: the spec has the accounts read before the lock; the code lets `openBooks` correct the currency of the books, and so empty that of an account, before the lock is held (src/modules/books/ledger.ts:178); the plan reads the currency again under the lock and refuses a difference with `entry.foreignInvalid`, the spec's own answer for a line whose account and `foreign` do not fit.
- Spec decision: §6 rule 1 does not say what holds when several lines stand on 4900 and 5900 in an entry that is opened again — decided: none of them counts as the button's and no expense either; the difference goes where rules 2 to 4 put it (brainstormer, from rule 1 itself; amendment 1, v4)
- Spec decision: §8 lists purchases from entries the user may not open and leaves `stands` as it is, so an archived account with only those would be in the file and not on the tax page — decided: `stands` is also true for an account in another currency that gives a row of the file (brainstormer, from src/modules/tax/figures.ts:209; amendment 1, v4)

Worked by hand, used in several tests:

- Sale: 100 bought at 14,000 on 5 January (1,400,000) and 100 at 16,000 on 10 February (1,600,000). 150 go out: 100 × 14,000 + 50 × 16,000 = 2,200,000. 50 at 16,000 stay = 800,000. Sold for 2,400,000 the gain is 200,000.
- Move: 60 at 14,000 and 60 at 16,000; 100 go out = 840,000 + 640,000 = 1,480,000. 99 are moved in = 840,000 + 39 × 16,000 = 1,464,000. One unit of the youngest, 16,000, was spent.
- Thirds: 1,000,000 at 0.0000613497 = 61.3497 → 61.35. First third 333,333.33: the rest 666,666.67 × 0.0000613497 = 40.8998 → 40.90, so 20.45. Second: the rest 333,333.34 → 20.4499 → 20.45, so 20.45. Last: 20.45. Together 61.35.
- Rounding: 100 at 14,123.4567 = 1,412,345.67. 33.33 go out: the rest 66.67 = 941,610.858… → 941,610.86, so 470,734.81. With 100.08 bought (1,413,475.546… → 1,413,475.55) the rest 66.75 = 942,740.734… → 942,740.73, so 470,734.82: another value from the same parts.
- The cap: 0.08 at 0.3 = 0.024 → 0.02. 0.03 go out: the rest 0.05 = 0.015 → 0.02, so the 0.03 are worth 0.00. Of these 0.03, 0.01 go on: the rest 0.02 = 0.006 would round to 0.01, more than the 0.00 the part was worth; it stays 0.00.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | what is stored, the texts and the amounts, which everything uses |
| 2 | 2, 3, 4 | the replay, the accounts and the filling of the form: disjoint files, all on Task 1 |
| 3 | 5 | saving and cancelling, the check and the helpers for tests |
| 4 | 6, 7, 8, 9, 10 | closing, pages, tax, assistant and form: disjoint files, all on Task 5 |
| 5 | 11 | the browser test and the circuit |
| 6 | 12, 13, 14, 15 | sweep: the form and its rate, the button's rules, the tax page, the assistant: disjoint files |
| 7 | 16 | sweep: the narrow pages, seen in a browser with the form of Task 12 |

---

### Task 1: What is stored, the texts and the amounts

**Files:**
- Create: `db/migrations/20261231053000_books_foreign_money.sql`
- Modify: `src/db/types.ts`
- Modify: `messages/en/books.json`
- Modify: `messages/id/books.json`
- Modify: `messages/zh/books.json`
- Modify: `messages/en/tax.json`
- Modify: `messages/id/tax.json`
- Modify: `messages/zh/tax.json`
- Modify: `src/modules/books/money.ts`
- Modify: `src/modules/books/ledger.ts`
- Modify: `src/modules/books/visible.ts`
- Modify: `src/modules/books/standard-chart.ts`
- Modify: `src/modules/books/components/use-form-action.ts`
- Test: `src/modules/books/money.test.ts`
- Test: `src/modules/books/schema.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `parseRate(typed: string): string | null`, `valueAt(amount: string, rate: string): string | null` and `type What = 'bought' | 'moved' | 'out'` in `money.ts`; `Account.currency: string | null`; `refused(error: string, values?: Record<string, string>)` and `Answer = { ok: true } | { ok: false; error: string; values?: Record<string, string> }` in `ledger.ts`; `exchangeAccounts` in `standard-chart.ts`; the columns `books_accounts.currency`, `books_lines.foreign_amount`, `books_lines.rate`, `books_lines.bought_on`.

- [ ] **Step 1: Write the migration**

```sql
-- The currency of a cash account when it is not that of the books.
alter table books_accounts
  add column currency text null check (currency ~ '^[A-Z]{3}$'),
  add constraint books_accounts_currency_is_cash check (is_cash or currency is null);

-- On such an account a line has its amount in that currency. A debit with a rate was bought, a debit without one was moved
-- in from another account, and a credit goes out. The rate is what one unit of the currency costs in that of the books.
alter table books_lines
  add column foreign_amount numeric(18, 2) null check (foreign_amount > 0),
  add column rate numeric(26, 16) null check (rate > 0),
  add column bought_on date null,
  add constraint books_lines_rate_has_day check ((rate is null) = (bought_on is null)),
  add constraint books_lines_bought_is_debit check (rate is null or (foreign_amount is not null and debit > 0));
```

Run `npm run db:types`. Expected: `src/db/types.ts` gains `currency: string | null` in `BooksAccounts` and `foreign_amount`, `rate` and `bought_on` in `BooksLines`.

- [ ] **Step 2: Write the failing tests**

Append to `src/modules/books/money.test.ts` (import `parseRate` and `valueAt`):

```ts
test.each([
  ['14000', '14000'],
  [' 0014000,50 ', '14000.5'],
  ['14000.0', '14000'],
  ['0.0000000000000001', '0.0000000000000001'],
  ['9999999999.9999999999999999', '9999999999.9999999999999999'],
])('takes %j as a rate, as the database writes it', (typed, rate) => {
  expect(parseRate(typed)).toBe(rate)
})

test.each(['', ' ', '0', '0,000', '-1', '+1', '1.', '.5', '1e3', '1,000.5', '12345678901', '1.12345678901234567', 'x'])(
  '%j is no rate',
  (typed) => {
    expect(parseRate(typed)).toBeNull()
  }
)

test.each([
  ['100.00', '14000', '1400000.00'],
  ['1000000000.00', '0.00009615385', '96153.85'],
  ['1000000.00', '0.0000613497', '61.35'],
  ['33.33', '14123.4567', '470734.81'],
  // Half a hundredth goes up, and a little less than half is nothing.
  ['0.01', '0.5', '0.01'],
  ['0.01', '0.4999999999999999', null],
  // The largest amount keeps every digit; one above it is none.
  ['9999999999999.99', '1', '9999999999999.99'],
  ['9999999999999.99', '1.01', null],
])('%s at %s is worth %s', (amount, rate, value) => {
  expect(valueAt(amount, rate)).toBe(value)
})
```

Append to `src/modules/books/schema.test.ts`:

```ts
test('only a cash account is in another currency, and a rate has its day, its amount and a debit', async () => {
  const set = (code: string, currency: string) =>
    db.updateTable('books_accounts').set({ currency }).where('code', '=', code).execute()
  await expect(set('1200', 'USD')).rejects.toThrow('books_accounts_currency_is_cash')
  await expect(set('1000', 'usd')).rejects.toThrow('books_accounts_currency_check')
  await set('1000', 'USD')

  const account_id = await addPrivateCash(taxpayer, keeper)
  await enter(taxpayer, '2026-03-01', [
    ['1100', 5],
    ['4000', -5],
  ])
  const { id: version_id } = await db.selectFrom('books_entry_versions').select('id').executeTakeFirstOrThrow()
  let position = 9
  const add = (more: object) =>
    db
      .insertInto('books_lines')
      .values({ version_id, position: position++, account_id, debit: 5, credit: 0, ...more })
      .execute()
  const bought = { foreign_amount: '1', rate: '5', bought_on: '2026-03-01' }
  await add(bought)
  await add({ foreign_amount: '1' })
  await add({ foreign_amount: '1', debit: 0, credit: 5 })
  await expect(add({ ...bought, bought_on: null })).rejects.toThrow('rate_has_day')
  await expect(add({ ...bought, rate: null })).rejects.toThrow('rate_has_day')
  await expect(add({ ...bought, foreign_amount: null })).rejects.toThrow('bought_is_debit')
  await expect(add({ ...bought, debit: 0, credit: 5 })).rejects.toThrow('bought_is_debit')
  await expect(add({ foreign_amount: '0' })).rejects.toThrow('foreign_amount_check')
  await expect(add({ ...bought, rate: '0' })).rejects.toThrow('rate_check')
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npm test -- src/modules/books/money.test.ts src/modules/books/schema.test.ts`
Expected: FAIL, `parseRate is not a function`; the test of the schema passes once the migration is there.

- [ ] **Step 4: Write the code**

Append to `src/modules/books/money.ts`:

```ts
/** What a line on an account in another currency does: money is bought, moved in from another account, or goes out. */
export type What = 'bought' | 'moved' | 'out'

/** How many decimals a rate has at most, as the database keeps it. */
const RATE_DECIMALS = 16

/** What a user typed as a rate, as the database writes it: with a dot and without needless zeros. Null when it is none. */
export function parseRate(typed: string): string | null {
  const [, whole, decimals = ''] = /^(\d{1,10})(?:[.,](\d{1,16}))?$/.exec(typed.trim()) ?? []
  if (whole === undefined) return null
  const kept = decimals.replace(/0+$/, '')
  const rate = `${BigInt(whole)}${kept && `.${kept}`}`
  return rate === '0' ? null : rate
}

/**
 * What an amount of a foreign currency is worth at a rate, rounded half up to hundredths; null when that is zero or more
 * than an amount can be.
 */
export function valueAt(amount: string, rate: string): string | null {
  const [whole, decimals = ''] = rate.split('.')
  const unit = BigInt(10) ** BigInt(RATE_DECIMALS)
  const exact = toHundredths(amount) * BigInt(whole + decimals.padEnd(RATE_DECIMALS, '0'))
  const hundredths = (BigInt(2) * exact + unit) / (BigInt(2) * unit)
  return hundredths > ZERO && hundredths <= LARGEST ? fromHundredths(hundredths) : null
}
```

In `src/modules/books/ledger.ts` replace `Answer` and `refused`:

```ts
/** `error` is a key of the screen text `books`, or `denied`; `values` is what that text names. */
export type Answer = { ok: true } | { ok: false; error: string; values?: Record<string, string> }

export const refused = (error: string, values?: Record<string, string>) => ({
  ok: false as const,
  error,
  ...(values && { values }),
})
```

In `accountsOf` of `src/modules/books/visible.ts` add `'currency'` to the first `select`.

In `src/modules/books/components/use-form-action.ts` return `useForm(action, ({ error, values }) => t(error, values))`.

Append to `src/modules/books/standard-chart.ts`:

```ts
/** What the first account in another currency brings along: where a gain and a loss from its rates go. */
export const exchangeAccounts = [
  { code: '4900', name: 'exchangeGain', type: 'income', flow: 'operating' },
  { code: '5900', name: 'exchangeLoss', type: 'expense', flow: 'operating' },
] as const
```

- [ ] **Step 5: Write the texts**

Add these keys to `messages/<language>/books.json`, each inside the object its first word names, after the keys that are there:

| Key | en | id | zh |
|---|---|---|---|
| `entry.workOut` | Work out foreign money | Hitung valuta asing | 计算外币 |
| `entry.foreignInvalid` | Money in another currency needs its amount in that currency. What is bought or received also needs a rate, with at most sixteen decimals, a value of at least 0.01, and a day that is not after the date of the entry. | Uang dalam mata uang lain memerlukan jumlah dalam mata uang itu. Yang dibeli atau diterima juga memerlukan kurs, paling banyak enam belas desimal, nilai paling sedikit 0,01, dan tanggal yang tidak melewati tanggal jurnal. | 外币须填写该币种的金额。买入或收到的外币还须填写汇率（最多十六位小数）、价值不低于 0.01，并填写不晚于分录日期的日期。 |
| `entry.foreignValue` | The value of the money in another currency is not worked out yet, or it has changed. Press "Work out foreign money". | Nilai uang dalam mata uang lain belum dihitung atau sudah berubah. Tekan "Hitung valuta asing". | 外币的价值尚未计算，或已发生变化。请按“计算外币”。 |
| `entry.foreignShort` | Before this entry the account does not hold that much in its currency, or what goes out is worth less than 0.01, or more is moved in than goes out. | Sebelum jurnal ini akun tidak memiliki sebanyak itu dalam mata uangnya, atau yang keluar bernilai kurang dari 0,01, atau yang dipindahkan masuk lebih banyak daripada yang keluar. | 在此分录之前该科目没有这么多外币，或转出的金额价值低于 0.01，或转入的金额多于转出的金额。 |
| `entry.foreignUsed` | This would change the money that entry no. {number} took out. Change or cancel that entry first. | Ini akan mengubah uang yang dikeluarkan jurnal no. {number}. Ubah atau batalkan jurnal itu dahulu. | 这会改变第 {number} 号分录转出的资金。请先更改或作废该分录。 |
| `entry.foreignUsedHidden` | This would change money that already went out of an account you may not see. Ask the owner of the account it was moved to. | Ini akan mengubah uang yang sudah keluar dari akun yang tidak dapat Anda lihat. Tanyakan kepada pemilik akun tujuan pemindahan uang itu. | 这会改变已从您无权查看的科目转出的资金。请询问该资金所转入科目的所有者。 |
| `line.foreign` | Money in {currency} | Uang dalam {currency} | {currency} 资金 |
| `line.bought` | Bought or received | Dibeli atau diterima | 买入或收到 |
| `line.moved` | Moved in from another account | Dipindahkan dari akun lain | 从其他科目转入 |
| `line.out` | Goes out | Keluar | 转出或支出 |
| `line.foreignAmount` | Amount in {currency} | Jumlah dalam {currency} | {currency} 金额 |
| `line.rate` | Rate, {books} for 1 {currency} | Kurs, {books} untuk 1 {currency} | 汇率（1 {currency} 兑 {books}） |
| `line.boughtOn` | Day bought, empty for the date of the entry | Tanggal dibeli, kosong untuk tanggal jurnal | 买入日期，留空则为分录日期 |
| `accounts.held` | Still held, each purchase at its own rate | Masih dimiliki, setiap pembelian dengan kursnya sendiri | 仍持有的外币，每笔按各自的汇率 |
| `accounts.boughtOn` | Bought on | Dibeli pada | 买入日期 |
| `accounts.rate` | Rate | Kurs | 汇率 |
| `accounts.value` | Value | Nilai | 价值 |
| `chart.exchangeGain` | Gain from currency exchange | Laba selisih kurs | 汇兑收益 |
| `chart.exchangeLoss` | Loss from currency exchange | Rugi selisih kurs | 汇兑损失 |
| `closing.purchases` | Entries of the new books after that day already took money out of the account in another currency that was picked. Add another account in that currency there and pick it. | Jurnal di pembukuan baru setelah hari itu sudah mengeluarkan uang dari akun mata uang lain yang dipilih. Tambah akun lain dalam mata uang itu di sana dan pilih akun itu. | 新账簿中该日之后的分录已从所选的外币科目转出资金。请在新账簿中另建一个该币种的科目并选择它。 |

`closing.picked` changes its first sentence: en "Pick an account of the same kind and currency in the new books for every balance."; id "Pilih akun dengan jenis dan mata uang yang sama di pembukuan baru untuk setiap saldo."; zh "请为每笔余额在新账簿中选择类别和币种相同的科目。" The rest of it stays.

In `messages/<language>/tax.json`, inside `column`: `boughtOn`: `Bought on` / `Dibeli pada` / `买入日期`; `rate`: `Rate` / `Kurs` / `汇率` (en / id / zh).

- [ ] **Step 6: Run the tests, the types and the linter**

Run: `npm test -- src/modules/books/money.test.ts src/modules/books/schema.test.ts src/i18n && npm run typecheck && npx prettier --check db messages src/modules/books`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add db src/db/types.ts messages src/modules/books
git commit -m "feat: an account and a line can hold another currency (#111)"
```

---

### Task 2: What each line takes and what is still held

**Files:**
- Create: `src/modules/books/purchases.ts`
- Test: `src/modules/books/purchases.test.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: `valueAt`, `toHundredths`, `fromHundredths` and `What` of `money.ts` from Task 1.
- Produces: `type Move = { account: string; what: What; amount: string; value: string; rate: string | null; day: string | null }`; `type Moves = { entry: string; number: number | null; date: string; lines: Move[] }`; `type Purchase = { day: string; amount: string; rate: string; value: string }`; `type Taken = { value: string; parts: { day: string; rate: string; amount: string }[] }`; `replay(entries: Moves[]): { taken: Map<string, (Taken | null | undefined)[]>; held: Map<string, Purchase[]> }`, where `taken` has the entries in the order they were counted; `inOrder(one: Moves, other: Moves): number`.

- [ ] **Step 1: Write the failing test**

`src/modules/books/purchases.test.ts`:

```ts
import { expect, test } from 'vitest'
import { sumOf, valueAt } from './money'
import { replay, type Move, type Moves } from './purchases'

const none = { value: '0.00', rate: null, day: null }
const buy = (account: string, amount: string, rate: string, day: string | null = null): Move => ({
  account,
  what: 'bought',
  amount,
  rate,
  day,
  value: valueAt(amount, rate)!,
})
const out = (account: string, amount: string): Move => ({ ...none, account, what: 'out', amount })
const moved = (account: string, amount: string): Move => ({ ...none, account, what: 'moved', amount })
const entry = (number: number, date: string, ...lines: Move[]): Moves => ({ entry: `e${number}`, number, date, lines })
/** Each part as its day, its amount and its rate. */
const taken = (entries: Moves[], number: number) =>
  replay(entries)
    .taken.get(`e${number}`)!
    .map((line) => line && [line.value, ...line.parts.map(({ day, amount, rate }) => `${day} ${amount} at ${rate}`)])
const held = (entries: Moves[], account: string) =>
  (replay(entries).held.get(account) ?? []).map(({ day, amount, rate, value }) => `${day} ${amount} at ${rate}: ${value}`)

const twoPurchases = [
  entry(1, '2026-01-05', buy('A', '100.00', '14000')),
  entry(2, '2026-02-10', buy('A', '100.00', '16000')),
]

test('what goes out goes out from the oldest purchase, and the rest stays at its rate', () => {
  const entries = [...twoPurchases, entry(3, '2026-03-01', out('A', '150.00'))]
  expect(taken(entries, 3)).toEqual([
    ['2200000.00', '2026-01-05 100.00 at 14000', '2026-02-10 50.00 at 16000'],
  ])
  expect(held(entries, 'A')).toEqual(['2026-02-10 50.00 at 16000: 800000.00'])
  // A purchase takes nothing.
  expect(replay(entries).taken.get('e1')).toEqual([undefined])
})

test('the oldest is the one bought first, also when it was entered later', () => {
  const entries = [
    ...twoPurchases,
    entry(3, '2026-02-20', buy('A', '50.00', '13000', '2026-01-01')),
    entry(4, '2026-03-01', out('A', '60.00')),
  ]
  expect(taken(entries, 4)).toEqual([['790000.00', '2026-01-01 50.00 at 13000', '2026-01-05 10.00 at 14000']])
})

test('several purchases of one day go in the order they came in, whatever the order the entries are given in', () => {
  const entries = [
    entry(3, '2026-01-06', out('A', '25.00')),
    entry(2, '2026-01-05', buy('A', '10.00', '13000')),
    entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('A', '10.00', '15000')),
  ]
  const parts = ['2026-01-05 10.00 at 14000', '2026-01-05 10.00 at 15000', '2026-01-05 5.00 at 13000']
  expect(taken(entries, 3)).toEqual([['355000.00', ...parts]])
  expect([...replay(entries).taken.keys()]).toEqual(['e1', 'e2', 'e3'])
})

test('an entry without a number comes last on its day', () => {
  const first: Moves = { entry: 'new', number: null, date: '2026-01-05', lines: [out('A', '10.00')] }
  const { taken } = replay([first, entry(9, '2026-01-05', buy('A', '10.00', '2'))])
  expect(taken.get('new')).toMatchObject([{ value: '20.00' }])
})

test('the parts add up to the purchase', () => {
  const third = ['333333.33', '333333.33', '333333.34']
  const entries = [
    entry(1, '2026-01-05', buy('A', '1000000.00', '0.0000613497')),
    ...third.map((amount, index) => entry(index + 2, `2026-02-0${index + 1}`, out('A', amount))),
  ]
  const values = [2, 3, 4].map((number) => taken(entries, number)[0]![0])
  expect(values).toEqual(['20.45', '20.45', '20.45'])
  expect(sumOf(values)).toBe('61.35')
  expect(held(entries, 'A')).toEqual([])
})

test('what is moved in keeps its days and rates, and what nobody takes was spent', () => {
  const entries = [
    entry(1, '2026-01-05', buy('A', '60.00', '14000')),
    entry(2, '2026-02-10', buy('A', '60.00', '16000')),
    entry(3, '2026-03-01', moved('B', '99.00'), out('A', '100.00')),
  ]
  expect(taken(entries, 3)).toEqual([
    ['1464000.00', '2026-01-05 60.00 at 14000', '2026-02-10 39.00 at 16000'],
    ['1480000.00', '2026-01-05 60.00 at 14000', '2026-02-10 40.00 at 16000'],
  ])
  expect(held(entries, 'A')).toEqual(['2026-02-10 20.00 at 16000: 320000.00'])
  expect(held(entries, 'B')).toEqual(['2026-01-05 60.00 at 14000: 840000.00', '2026-02-10 39.00 at 16000: 624000.00'])
})

test('a move and a sale in one entry', () => {
  // 20 moved to B and 30 sold: what is moved in takes the older money.
  const entries = [...twoPurchases, entry(3, '2026-03-01', out('A', '120.00'), moved('B', '20.00'), moved('C', '90.00'))]
  expect(taken(entries, 3)).toEqual([
    ['1720000.00', '2026-01-05 100.00 at 14000', '2026-02-10 20.00 at 16000'],
    ['280000.00', '2026-01-05 20.00 at 14000'],
    ['1280000.00', '2026-01-05 80.00 at 14000', '2026-02-10 10.00 at 16000'],
  ])
})

test('from two accounts, money of one day is taken in the order in which it went out', () => {
  const start = entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('C', '10.00', '15000'))
  const both = (first: string, second: string) => [
    start,
    entry(2, '2026-01-07', out(first, '10.00'), out(second, '10.00'), moved('B', '10.00'), moved('D', '10.00')),
  ]
  expect(held(both('C', 'A'), 'B')).toEqual(['2026-01-05 10.00 at 15000: 150000.00'])
  expect(held(both('A', 'C'), 'B')).toEqual(['2026-01-05 10.00 at 14000: 140000.00'])
})

test('money bought in an entry can go out in the same one', () => {
  const entries = [entry(1, '2026-01-05', out('A', '4.00'), buy('A', '10.00', '3'))]
  expect(taken(entries, 1)).toEqual([['12.00', '2026-01-05 4.00 at 3'], undefined])
})

test('a line for which there is not that much takes what there is, and the counting goes on', () => {
  const entries = [
    entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('C', '10.00', '15000')),
    entry(2, '2026-01-07', out('A', '15.00')),
    entry(3, '2026-01-08', out('C', '4.00')),
    entry(4, '2026-01-09', buy('A', '1.00', '2')),
    entry(5, '2026-01-10', out('A', '1.00')),
  ]
  expect([2, 3, 5].map((number) => taken(entries, number))).toEqual([
    [null],
    [['60000.00', '2026-01-05 4.00 at 15000']],
    [['2.00', '2026-01-09 1.00 at 2']],
  ])
  const more = [entries[0], entry(2, '2026-01-07', out('A', '5.00'), moved('B', '6.00'))]
  expect(taken(more, 2)).toEqual([['70000.00', '2026-01-05 5.00 at 14000'], null])
})

test('a rest that is worth nothing stays, and does not go out by itself', () => {
  // 1,000 at 0.0001 are 0.10; of the 40 that stay the value is 0.004.
  const entries = [entry(1, '2026-01-05', buy('A', '1000.00', '0.0001')), entry(2, '2026-01-06', out('A', '960.00'))]
  expect(taken(entries, 2)[0]![0]).toBe('0.10')
  expect(held(entries, 'A')).toEqual(['2026-01-05 40.00 at 0.0001: 0.00'])
  expect(taken([...entries, entry(3, '2026-01-07', out('A', '40.00'))], 3)).toEqual([null])
})

test('a rest is never worth more than the part was', () => {
  const entries = [
    entry(1, '2026-01-01', buy('A', '1.00', '1')),
    entry(2, '2026-01-02', buy('A', '0.08', '0.3')),
    entry(3, '2026-01-03', out('A', '1.03'), moved('B', '1.03')),
  ]
  // 0.05 of the 0.08 stay and are worth 0.02, all that there was.
  expect(held(entries, 'A')).toEqual(['2026-01-02 0.05 at 0.3: 0.02'])
  expect(held(entries, 'B')).toEqual(['2026-01-01 1.00 at 1: 1.00', '2026-01-02 0.03 at 0.3: 0.00'])
  const more = [...entries, entry(4, '2026-01-04', out('B', '1.01'))]
  expect(taken(more, 4)[0]![0]).toBe('1.00')
  expect(held(more, 'B')).toEqual(['2026-01-02 0.02 at 0.3: 0.00'])
})

test('no digit of a rate with sixteen decimals is lost', () => {
  const rate = '0.0000961538461538'
  // 1,000,000,000 × the rate = 96,153.8461538 → 96,153.85; the rest 400,000,000 = 38,461.53846152 → 38,461.54.
  const entries = [entry(1, '2026-01-05', buy('A', '1000000000.00', rate)), entry(2, '2026-02-01', out('A', '600000000.00'))]
  expect(taken(entries, 2)).toEqual([['57692.31', `2026-01-05 600000000.00 at ${rate}`]])
  expect(held(entries, 'A')).toEqual([`2026-01-05 400000000.00 at ${rate}: 38461.54`])
})

test('whatever goes out, moves and is bought, the values of the parts and of the rest add up', () => {
  let seed = 7
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below
  const amount = (hundredths: number) => (hundredths / 100).toFixed(2)
  for (let round = 0; round < 300; round++) {
    const rate = `0.${String(next(9999) + 1).padStart(4, '0')}`
    const bought = 200 + next(50000)
    const went = 100 + next(bought - 100)
    const on = 1 + next(went)
    const purchase = buy('A', amount(bought), rate)
    if (purchase.value === null) continue
    const entries = [
      entry(1, '2026-01-01', purchase, buy('A', '1.00', '1', '2025-01-01')),
      entry(2, '2026-01-02', out('A', amount(went)), moved('B', amount(went))),
      entry(3, '2026-01-03', out('B', amount(on)), moved('C', amount(on))),
    ]
    const all = [...replay(entries).held.values()].flat()
    expect(all.every(({ value }) => !value.startsWith('-'))).toBe(true)
    expect(sumOf(all.map(({ value }) => value))).toBe(sumOf([purchase.value, '1.00']))
    expect(sumOf(all.map(({ amount }) => amount))).toBe(sumOf([purchase.amount, '1.00']))
  }
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/books/purchases.test.ts`
Expected: FAIL, `./purchases` cannot be found.

- [ ] **Step 3: Write `src/modules/books/purchases.ts`**

```ts
import { fromHundredths, toHundredths, valueAt, type What } from './money'

const ZERO = BigInt(0)

/** A line on such an account. `amount` is in its currency; `value`, in that of the books, counts for a purchase alone. */
export type Move = { account: string; what: What; amount: string; value: string; rate: string | null; day: string | null }
/** An entry with its lines on accounts of one currency. One that is saved for the first time has no number yet. */
export type Moves = { entry: string; number: number | null; date: string; lines: Move[] }
/** A part of a purchase that is still there: the day and the rate it was bought at, its amount and its value. */
export type Purchase = { day: string; amount: string; rate: string; value: string }
/** What a line took: its value, and the parts of purchases it is made of. */
export type Taken = { value: string; parts: Omit<Purchase, 'value'>[] }

/** A part while it is counted, in hundredths. */
type Part = { day: string; rate: string; amount: bigint; value: bigint }

/** By date and, on one day, by number; one that has none yet comes last. */
export const inOrder = (one: Moves, other: Moves) =>
  one.date === other.date
    ? (one.number ?? Infinity) - (other.number ?? Infinity)
    : one.date < other.date
      ? -1
      : 1

/** Puts a part behind those of its day and of earlier ones, so that the oldest always stands first. */
function join(parts: Part[], part: Part) {
  const later = parts.findIndex(({ day }) => day > part.day)
  parts.splice(later < 0 ? parts.length : later, 0, part)
}

/** Takes an amount from the front of the parts, or all there is, and gives what it took. */
function take(parts: Part[], amount: bigint) {
  const taken: Part[] = []
  let left = amount
  while (left > ZERO && parts.length > 0) {
    const first = parts[0]
    if (first.amount <= left) {
      taken.push(first)
      parts.shift()
      left -= first.amount
      continue
    }
    const rest = first.amount - left
    const worth = toHundredths(valueAt(fromHundredths(rest), first.rate) ?? '0')
    // Never more than the purchase was, or the part that is taken would be worth less than nothing.
    const kept = worth < first.value ? worth : first.value
    taken.push({ ...first, amount: left, value: first.value - kept })
    parts[0] = { ...first, amount: rest, value: kept }
    left = ZERO
  }
  return { taken, isWhole: left === ZERO }
}

/**
 * Follows foreign money of one currency through the entries that touch it, by date and number. What is bought joins its
 * account; what goes out is taken from the oldest purchases there; what is moved in is taken from what went out in the
 * same entry and keeps its days and rates. For each entry it gives what each of its lines took: undefined for a purchase,
 * and null when there was not that much or when it is worth nothing; the counting goes on with what there was. `held` is
 * what each account holds at the end, the oldest first.
 */
export function replay(entries: Moves[]) {
  const accounts = new Map<string, Part[]>()
  const on = (account: string) => {
    const parts = accounts.get(account) ?? []
    accounts.set(account, parts)
    return parts
  }
  const taken = new Map<string, (Taken | null | undefined)[]>()
  for (const { entry, date, lines } of entries.toSorted(inOrder)) {
    for (const { account, what, amount, value, rate, day } of lines)
      if (what === 'bought')
        join(on(account), { day: day ?? date, rate: rate!, amount: toHundredths(amount), value: toHundredths(value) })

    const answers: (Taken | null | undefined)[] = lines.map(() => undefined)
    const moving: Part[] = []
    for (const step of ['out', 'moved'] as const)
      for (const [index, { account, what, amount }] of lines.entries()) {
        if (what !== step) continue
        const from = step === 'out' ? on(account) : moving
        const { taken: parts, isWhole } = take(from, toHundredths(amount))
        for (const part of parts) join(step === 'out' ? moving : on(account), part)
        const value = parts.reduce((sum, part) => sum + part.value, ZERO)
        answers[index] =
          isWhole && value > ZERO
            ? {
                value: fromHundredths(value),
                parts: parts.map(({ day, rate, amount }) => ({ day, rate, amount: fromHundredths(amount) })),
              }
            : null
      }
    taken.set(entry, answers)
  }
  const held = new Map(
    [...accounts].map(([account, parts]): [string, Purchase[]] => [
      account,
      parts.map(({ day, rate, amount, value }) => ({
        day,
        amount: fromHundredths(amount),
        rate,
        value: fromHundredths(value),
      })),
    ])
  )
  return { taken, held }
}
```

- [ ] **Step 4: Run the test, the types and the linter**

Run: `npm test -- src/modules/books/purchases.test.ts && npm run typecheck && npx eslint src/modules/books/purchases.ts src/modules/books/purchases.test.ts`
Expected: PASS. Do each figure of the test by hand once; when code and test disagree, the hand decides.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books/purchases.ts src/modules/books/purchases.test.ts
git commit -m "feat: what goes out goes out from the oldest purchase (#111)"
```

---

### Task 3: Adding an account in another currency, and its ledger

**Files:**
- Modify: `src/modules/books/accounts.ts`
- Modify: `src/modules/books/ledger.ts`
- Modify: `src/modules/books/actions.ts`
- Modify: `src/modules/books/components/account-form.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/modules/books/ledger.test.ts`
- Test: `src/modules/books/lock.test.ts`
- Test: `src/app/(app)/books/books.test.tsx`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `exchangeAccounts`, `Account.currency` and the texts from Task 1.
- Produces: `addAccount(taxpayer, fields)` with `fields.currency: string` (empty for the books' own); `isCurrency(code: string): boolean` in `ledger.ts`; each line of `ledgerOf` with `foreign: string | null`, below zero for what goes out.

- [ ] **Step 1: Write the failing tests**

`src/modules/books/accounts.test.ts`: add `currency: ''` to `fresh`, and append:

```ts
const codes = async () =>
  (await db.selectFrom('books_accounts').select(['code', 'name', 'type', 'flow', 'currency']).orderBy('code').execute()).map(
    ({ code, name, type, flow, currency }) => [code, name, type, flow, currency]
  )

test('a cash account can be in another currency, and the first one brings the accounts for gain and loss', async () => {
  const usd = { code: '1010', name: 'Dolar', isCash: true, currency: ' usd ' }
  expect(await add(usd)).toEqual(ok)
  expect(await stored('1010')).toMatchObject({ currency: 'USD', is_cash: true })
  const all = await codes()
  expect(all).toHaveLength(15)
  expect(all).toContainEqual(['4900', 'Gain from currency exchange', 'income', 'operating', null])
  expect(all).toContainEqual(['5900', 'Loss from currency exchange', 'expense', 'operating', null])

  // They come once: whoever removed one does not get it back.
  await removeAccount(taxpayer, await accountId(taxpayer, '5900'))
  expect(await add({ ...usd, code: '1020', currency: 'AUD' })).toEqual(ok)
  expect((await codes()).map(([code]) => code)).not.toContain('5900')
})

test("the books' own currency, or none, is stored as none, and only a cash account has one", async () => {
  expect(await add({ code: '1010', isCash: true, currency: 'idr' })).toEqual(ok)
  expect(await add({ code: '1020', isCash: true, currency: ' ' })).toEqual(ok)
  expect(await add({ code: '1030', currency: 'USD' })).toEqual(ok)
  for (const code of ['1010', '1020', '1030']) expect(await stored(code)).toMatchObject({ currency: null })
  expect(await db.selectFrom('books_accounts').select('id').execute()).toHaveLength(15)
  for (const currency of ['XYZ', 'US', 'DOLLAR'])
    expect(await add({ code: '1040', isCash: true, currency })).toEqual(refused('open.currencyInvalid'))
})

test('a code for gain or loss that is taken stays as it is', async () => {
  await add({ code: '4900', name: 'Sewa', type: 'income' })
  expect(await add({ code: '5900', name: 'Dolar', isCash: true, currency: 'USD' })).toEqual(ok)
  const all = await codes()
  expect(all).toHaveLength(14)
  expect(all).toContainEqual(['4900', 'Sewa', 'income', 'operating', null])
  expect(all).toContainEqual(['5900', 'Dolar', 'asset', 'operating', 'USD'])
})
```

`src/modules/books/ledger.test.ts` and `src/modules/books/lock.test.ts`: add `currency: ''` to the object `account` they give to `addAccount`. Append to `ledger.test.ts`:

```ts
test('correcting the currency of the books empties that of an account which now has the same', async () => {
  await openBooks(taxpayer, 'IDR')
  const account = { name: 'Contoh', flow: 'operating', type: 'asset', isCash: true, owner: '' }
  await addAccount(taxpayer, { ...account, code: '1010', currency: 'USD' })
  await addAccount(taxpayer, { ...account, code: '1020', currency: 'AUD' })
  expect(await openBooks(taxpayer, 'USD')).toEqual(ok)
  const kept = db.selectFrom('books_accounts').select(['code', 'currency']).where('currency', 'is not', null)
  expect(await kept.execute()).toEqual([{ code: '1020', currency: 'AUD' }])
})
```

In `src/app/(app)/books/books.test.tsx`, in the test "the list of accounts has a form for whoever may add one", add at its start:

```ts
  await db.updateTable('books_accounts').set({ currency: 'USD' }).where('code', '=', '1100').execute()
  expect(await accounts()).toContain('Assets · Cash or bank · USD')
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/accounts.test.ts src/modules/books/ledger.test.ts src/modules/books/lock.test.ts "src/app/(app)/books/books.test.tsx"`
Expected: FAIL, the currency is null and no account is added for gain and loss.

- [ ] **Step 3: Write the code**

`src/modules/books/ledger.ts`: export `isCurrency` and use it in `openBooks`; in the branch that corrects the currency, after the update of `books_ledgers`:

```ts
export const isCurrency = (code: string) => Intl.supportedValuesOf('currency').includes(code)
```

```ts
      await trx
        .updateTable('books_accounts')
        .set({ currency: null })
        .where('taxpayer_id', '=', taxpayer)
        .where('currency', '=', currency)
        .execute()
```

`src/modules/books/accounts.ts`, `addAccount` (import `getTranslations` from `next-intl/server`, `isCurrency` and `exchangeAccounts`):

```ts
/**
 * `owner` is empty when the form does not ask for it, and then the keeper. `currency` counts for a cash account alone; an
 * empty one is that of the books. The first account in another currency brings the accounts for gain and loss along.
 */
export async function addAccount(
  taxpayer: string,
  fields: AccountFields & { type: string; isCash: boolean; owner: string; currency: string }
): Promise<Answer> {
```

After `clean` was checked:

```ts
  const asked = is_cash ? fields.currency.trim().toUpperCase() : ''
  if (asked && !isCurrency(asked)) return refused('open.currencyInvalid')

  const t = await getTranslations('books.chart')
  return underLock(taxpayer, async (trx) => {
    const { currency: own } = await trx
      .selectFrom('books_ledgers')
      .select('currency')
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
    const currency = asked && asked !== own ? asked : null
    const isFirst = currency !== null && !(await accountsOf(taxpayer, trx)).some((account) => account.currency)
```

then the insert of today with `currency` among its values, and before `return { ok: true }`:

```ts
    if (isFirst)
      await trx
        .insertInto('books_accounts')
        .values(exchangeAccounts.map(({ name, ...account }) => ({ ...account, name: t(name), taxpayer_id: taxpayer })))
        .onConflict((conflict) => conflict.constraint('books_accounts_code_once').doNothing())
        .execute()
```

`ledgerOf`: add to the second `select`

```ts
      // Of an account in another currency: its amount there, below zero for what goes out.
      sql<string | null>`case when l.debit > 0 then l.foreign_amount else -l.foreign_amount end`.as('foreign'),
```

`src/modules/books/actions.ts`, `addAccount`: pass `currency: text(form, 'currency')`.

`src/modules/books/components/account-form.tsx`, after the choice of the owner:

```tsx
      {isCash && (
        <Field>
          <Label>{t('open.currency')}</Label>
          <Input name="currency" maxLength={3} autoCapitalize="characters" />
        </Field>
      )}
```

`src/app/(app)/books/[taxpayer]/accounts/page.tsx`: take `currency` from the account and show `{currency && ` · ${currency}`}` behind "Cash or bank".

- [ ] **Step 4: Run the tests, the types and the linter**

Run the command of Step 2, then `npm test -- src/modules/books/actions.test.ts src/modules/books/visible.test.ts && npm run typecheck && npx eslint src/modules/books "src/app/(app)/books"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books "src/app/(app)/books"
git commit -m "feat: add a cash account in another currency (#111)"
```

---

### Task 4: What the button fills in

**Files:**
- Create: `src/modules/books/fill-in.ts`
- Test: `src/modules/books/fill-in.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `What`, `parseRate`, `valueAt` and `exchangeAccounts` from Task 1.
- Produces: `type FormAccount = { id; code; name: string; archived: boolean; type: AccountType; isCash: boolean; currency: string | null }`; `type ForeignFields = { what: What; amount: string; rate: string; day: string }`; `type FilledLine`; `noForeign: ForeignFields`; `needsValue(line, accounts): boolean`; `changed(line, change, accounts)`; `opened(lines, accounts)`; `fillIn(lines, values, accounts, newLine)`. All pure, usable in the browser.

- [ ] **Step 1: Write the failing test**

`src/modules/books/fill-in.test.ts`:

```ts
import { expect, test } from 'vitest'
import { changed, fillIn, needsValue, noForeign, opened, type FilledLine, type FormAccount } from './fill-in'
import type { AccountType } from './standard-chart'

const account = (id: string, type: AccountType, isCash = false, currency: string | null = null): FormAccount => ({
  id,
  code: id,
  name: id,
  archived: false,
  type,
  isCash,
  currency,
})
const accounts = [
  account('1100', 'asset', true),
  account('1010', 'asset', true, 'USD'),
  account('2000', 'liability'),
  account('4900', 'income'),
  account('5000', 'expense'),
  account('5100', 'expense'),
  account('5900', 'expense'),
]
const line = (account: string, debit = '', credit = '', more: Partial<FilledLine> = {}): FilledLine => ({
  account,
  debit,
  credit,
  memo: '',
  asset: '',
  foreign: noForeign,
  ...more,
})
const out = (amount: string, credit = '') => line('1010', '', credit, { foreign: { ...noForeign, what: 'out', amount } })
/** Presses the button when the first line goes out and is worth `value`. */
const press = (lines: FilledLine[], value: string, of = accounts) =>
  fillIn(lines, [value, ...lines.slice(1).map(() => null)], of, () => line(''))
const shown = (lines: FilledLine[]) => lines.map(({ account, debit, credit }) => [account, debit, credit])

test('a gain and a loss get a line of their own', () => {
  const sold = [out('50'), line('1100', '800000.00')]
  expect(shown(press(sold, '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '800000.00', ''],
    ['4900', '', '100000.00'],
  ])
  expect(shown(press(sold, '900000.00')).at(-1)).toEqual(['5900', '100000.00', ''])
  expect(press(sold, '800000.00')).toHaveLength(2)
})

test('the one line with an account and no amount gets the difference, and gets it anew at the next press', () => {
  const spent = press([out('20'), line('5000'), line('')], '280000.00')
  expect(shown(spent)).toEqual([
    ['1010', '', '280000.00'],
    ['5000', '280000.00', ''],
    ['', '', ''],
  ])
  expect(shown(press(spent, '280000.00'))).toEqual(shown(spent))
  const more = changed(spent[0], { foreign: { ...spent[0].foreign, amount: '25' } }, accounts)
  expect([more.debit, more.credit]).toEqual(['', ''])
  expect(shown(press([more, ...spent.slice(1)], '350000.00'))[1]).toEqual(['5000', '350000.00', ''])
})

test('two lines without an amount are left, and the difference gets a line', () => {
  const both = press([out('20'), line('5000'), line('5100')], '280000.00')
  expect(shown(both).slice(1)).toEqual([
    ['5000', '', ''],
    ['5100', '', ''],
    ['5900', '280000.00', ''],
  ])
})

test('nothing is filled in while a bank account has no amount, and what was filled in is taken back', () => {
  expect(shown(press([out('150'), line('1100'), line('5000')], '2200000.00')).slice(1)).toEqual([
    ['1100', '', ''],
    ['5000', '', ''],
  ])
  const sold = press([out('50'), line('1100', '800000.00')], '700000.00')
  expect(shown(press([sold[0], line('1100'), sold[2]], '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '', ''],
  ])
})

test('an added line keeps an account and a memo somebody changed, and goes when nothing is left over', () => {
  const [first, bank, gain] = press([out('50'), line('1100', '800000.00')], '700000.00')
  const [, , loss] = press([first, bank, { ...gain, memo: 'kurs' }], '900000.00')
  expect(loss).toMatchObject({ account: '5900', debit: '100000.00', credit: '', memo: 'kurs' })
  const [, , kept] = press([first, bank, { ...gain, account: '2000' }], '900000.00')
  expect(kept).toMatchObject({ account: '2000', debit: '100000.00', credit: '' })
  expect(press([first, bank, kept], '600000.00')[2]).toMatchObject({ account: '2000', credit: '200000.00' })
  expect(press([first, bank, gain], '800000.00')).toHaveLength(2)
})

test('an amount somebody changed stays, in an added line and in one that was filled in', () => {
  const [first, bank, gain] = press([out('50'), line('1100', '800000.00')], '700000.00')
  expect(shown(press([first, bank, { ...gain, credit: '90000' }], '700000.00')).slice(2)).toEqual([
    ['4900', '', '90000'],
    ['4900', '', '10000.00'],
  ])
  const [paid, cost] = press([out('20'), line('5000')], '280000.00')
  expect(shown(press([paid, { ...cost, debit: '270000' }], '280000.00')).slice(1)).toEqual([
    ['5000', '270000', ''],
    ['5900', '10000.00', ''],
  ])
})

test('an entry that is opened again: its one line for gain or loss, else its one expense, was filled in', () => {
  const sold = opened(
    [out('60', '840000.00'), line('1100', '800000.00'), line('5900', '40000.00', '', { memo: 'kurs' })],
    accounts
  )
  expect(shown(press(sold, '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '800000.00', ''],
    ['4900', '', '100000.00'],
  ])
  const spent = opened([out('20', '280000.00'), line('5000', '280000.00')], accounts)
  expect(shown(press(spent, '350000.00'))).toEqual([
    ['1010', '', '350000.00'],
    ['5000', '350000.00', ''],
  ])
  const two = [out('20', '280000.00'), line('5000', '200000.00'), line('5100', '80000.00')]
  expect(opened(two, accounts)).toEqual(two)
  // With several lines for gain and loss nobody knows which one the button added, so nothing is taken back.
  const both = [
    out('60', '840000.00'),
    line('1100', '820000.00'),
    line('5900', '30000.00'),
    line('4900', '', '10000.00'),
  ]
  expect(opened(both, accounts)).toEqual(both)
  expect(shown(press(opened(both, accounts), '900000.00'))).toEqual([
    ['1010', '', '900000.00'],
    ...shown(both).slice(1),
    ['5900', '60000.00', ''],
  ])
})

test('without an account for the gain the line has none, and an archived one or one of another type is not used', () => {
  const sold = [out('50'), line('1100', '800000.00')]
  const wrong = [
    accounts.filter(({ id }) => id !== '4900'),
    accounts.map((one) => (one.id === '4900' ? { ...one, archived: true } : one)),
    accounts.map((one) => (one.id === '4900' ? { ...one, type: 'liability' as const } : one)),
  ]
  for (const of of wrong) expect(shown(press(sold, '700000.00', of)).at(-1)).toEqual(['', '', '100000.00'])
})

test('a value goes to the side of its line', () => {
  const moved = line('1010', '', '', { foreign: { ...noForeign, what: 'moved', amount: '5' } })
  expect(shown(fillIn([out('5'), moved], ['70000.00', '70000.00'], accounts, () => line('')))).toEqual([
    ['1010', '', '70000.00'],
    ['1010', '70000.00', ''],
  ])
})

test('the debit of a purchase follows what is typed, and a value is empty once its line changed', () => {
  const buy = (amount: string, rate: string) =>
    changed(line('1010', '', '9'), { foreign: { ...noForeign, amount, rate } }, accounts)
  expect(buy('100', '14000,5')).toMatchObject({ debit: '1400050.00', credit: '' })
  for (const [amount, rate] of [['', '14000'], ['100', ''], ['x', '1'], ['0.01', '0.1']]) // prettier-ignore
    expect(buy(amount, rate)).toMatchObject({ debit: '', credit: '' })

  const paid = out('20', '280000.00')
  expect(changed(paid, { memo: 'x' }, accounts).credit).toBe('280000.00')
  expect(changed(paid, { foreign: { ...paid.foreign, what: 'moved' } }, accounts).credit).toBe('')
  expect(changed(paid, { account: '1100' }, accounts).credit).toBe('')
  expect(changed(line('1100', '5'), { account: '1010' }, accounts).debit).toBe('')
  expect(changed(line('1100', '5'), { account: '2000' }, accounts).debit).toBe('5')
})

test('only what is moved in or goes out needs the button', () => {
  expect([out('5'), line('1010'), line('1100')].map((one) => needsValue(one, accounts))).toEqual([true, false, false])
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/books/fill-in.test.ts`
Expected: FAIL, `./fill-in` cannot be found.

- [ ] **Step 3: Write `src/modules/books/fill-in.ts`**

```ts
import { fromHundredths, parseAmount, parseRate, sumOf, toHundredths, valueAt, type What } from './money'
import { exchangeAccounts, type AccountType } from './standard-chart'

/** An account of the journal form. `currency` is null for one in the currency of the books. */
export type FormAccount = {
  id: string
  code: string
  name: string
  archived: boolean
  type: AccountType
  isCash: boolean
  currency: string | null
}
/** What the row under a line on an account in another currency holds, as it is typed. */
export type ForeignFields = { what: What; amount: string; rate: string; day: string }
export type FilledLine = {
  account: string
  debit: string
  credit: string
  memo: string
  asset: string
  foreign: ForeignFields
  /** The amount the button put into this line. */
  put?: string
  /** Set on a line that the button added: the amount and the account it gave it. */
  added?: { amount: string; account: string }
}

export const noForeign: ForeignFields = { what: 'bought', amount: '', rate: '', day: '' }

const currencyOf = (accounts: FormAccount[], id: string) => accounts.find((one) => one.id === id)?.currency ?? null
const amountOf = ({ debit, credit }: FilledLine) => debit || credit
const isOf = (account: FormAccount | undefined, { code, type }: (typeof exchangeAccounts)[number]) =>
  account?.code === code && account.type === type

/** Whether the value of a line comes from the button: its money is moved in or goes out. */
export const needsValue = ({ account, foreign }: FilledLine, accounts: FormAccount[]) =>
  currencyOf(accounts, account) !== null && foreign.what !== 'bought'

/**
 * A line after somebody changed something in it. Debit and credit of foreign money are never typed: those of a purchase
 * follow its amount and rate, and those of any other line are empty until the button is pressed again.
 */
export function changed<L extends FilledLine>(line: L, change: Partial<L>, accounts: FormAccount[]): L {
  const next = { ...line, ...change }
  const { what, amount, rate } = next.foreign
  if (currencyOf(accounts, next.account) === null)
    return currencyOf(accounts, line.account) === null ? next : { ...next, debit: '', credit: '' }
  if (what === 'bought') {
    const [read, readRate] = [parseAmount(amount), parseRate(rate)]
    return { ...next, debit: (read && readRate && valueAt(read, readRate)) ?? '', credit: '' }
  }
  const isSame =
    next.account === line.account && what === line.foreign.what && amount === line.foreign.amount
  return isSame ? next : { ...next, debit: '', credit: '' }
}

/** Marks what the button counts as its own in an entry that is opened to be changed. */
export function opened<L extends FilledLine>(lines: L[], accounts: FormAccount[]): L[] {
  const accountOf = ({ account }: L) => accounts.find(({ id }) => id === account)
  const onExchange = lines.filter((line) => exchangeAccounts.some((one) => isOf(accountOf(line), one)))
  if (onExchange.length > 0)
    return onExchange.length > 1
      ? lines
      : lines.map((line) =>
          line === onExchange[0] ? { ...line, added: { amount: amountOf(line), account: line.account } } : line
        )
  const expenses = lines.filter((line) => accountOf(line)?.type === 'expense')
  return expenses.length === 1
    ? lines.map((line) => (line === expenses[0] ? { ...line, put: amountOf(line) } : line))
    : lines
}

/**
 * Puts the values of the button into their lines, one for each line or null, and then what debits and credits differ by:
 * into the one line that has an account and no amount, or into a line for the gain or the loss, which `newLine` begins.
 * What it filled in the last time is taken back first, unless somebody changed the amount since. A cash account without
 * an amount stops it: only the person knows what the bank received.
 */
export function fillIn<L extends FilledLine>(
  lines: L[],
  values: (string | null)[],
  accounts: FormAccount[],
  newLine: () => L
): L[] {
  const isOwn = ({ added, ...line }: L) => added !== undefined && added.amount === amountOf(line as L)
  const valued = lines.map((line, index): L => {
    const value = values[index]
    if (value) return line.foreign.what === 'moved' ? { ...line, debit: value } : { ...line, credit: value }
    const isTakenBack = isOwn(line) || (line.put !== undefined && line.put === amountOf(line))
    return isTakenBack ? { ...line, debit: '', credit: '', put: undefined } : line
  })
  // The added line leaves only when nothing goes there any more, so that its account and its memo are kept.
  const own = lines.findIndex(isOwn)
  const others = valued.filter((_, index) => index !== own)

  const total = (side: 'debit' | 'credit') => sumOf(others.map((line) => parseAmount(line[side]) ?? '0'))
  const difference = toHundredths(total('debit')) - toHundredths(total('credit'))
  const open = others.filter((line) => line.account && !line.debit.trim() && !line.credit.trim())
  const isCash = ({ account }: L) => accounts.some(({ id, isCash }) => id === account && isCash)
  if (difference === BigInt(0) || open.some(isCash)) return others

  const [side, amount] =
    difference > BigInt(0)
      ? (['credit', fromHundredths(difference)] as const)
      : (['debit', fromHundredths(-difference)] as const)
  if (open.length === 1)
    return others.map((line) => (line === open[0] ? { ...line, [side]: amount, put: amount } : line))

  const [gain, loss] = exchangeAccounts
  const found = accounts.find((account) => !account.archived && isOf(account, side === 'credit' ? gain : loss))
  const last = own < 0 ? undefined : valued[own]
  const isKept = last && last.account !== last.added!.account
  const account = isKept ? last.account : (found?.id ?? '')
  const line = {
    ...(last ?? newLine()),
    account,
    ...(last && account !== last.account && { asset: '' }),
    [side]: amount,
    added: { amount, account: isKept ? last.added!.account : account },
  }
  return own < 0 ? [...others, line] : others.toSpliced(own, 0, line)
}
```

- [ ] **Step 4: Run the test, the types and the linter**

Run: `npm test -- src/modules/books/fill-in.test.ts && npm run typecheck && npx eslint src/modules/books/fill-in.ts src/modules/books/fill-in.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books/fill-in.ts src/modules/books/fill-in.test.ts
git commit -m "feat: what the button for foreign money fills in (#111)"
```

---

### Task 5: Saving, changing and cancelling with foreign money

**Files:**
- Modify: `src/modules/books/purchases.ts`
- Modify: `src/modules/books/entries.ts`
- Modify: `src/modules/books/actions.ts`
- Modify: `src/modules/books/closing.ts`
- Modify: `src/modules/books/test-support.ts`
- Create: `src/modules/books/entries-foreign.test.ts`
- Test: `src/modules/books/purchases.test.ts`
- Test: `src/modules/books/entries.test.ts`
- Test: `src/modules/books/actions.test.ts`
- Test: `src/modules/books/lock.test.ts`

**Interfaces:**
- Depends: 1, 2, 3
- Model: most-capable
- Consumes: `replay`, `inOrder` and the types of `purchases.ts` from Task 2; `parseRate`, `valueAt`, `refused(error, values)` and `Account.currency` from Task 1; `openBooks` as Task 3 left it.
- Produces, in `purchases.ts`: `movesOf(on: Reader, taxpayer: string, currency: string, to?: string): Promise<Moves[]>`; `heldOn(account: Account, to?: string): Promise<Purchase[] | null>`; `foreignBalances(taxpayer: string, to: string): Promise<Map<string, string>>`; `checkMoves(trx: Reader, taxpayer: string, { entry?: string; date: string; lines: MoveLine[] | null; viewable: ReadonlySet<string> }): Promise<{ ok: false; error: string } | null>`; `whatOf(line: { debit: string; rate: string | null }): What`. In `entries.ts`: `LineFields.foreign?: Record<string, unknown> | string | null`; `Line` with `foreign_amount`, `rate` and `bought_on`; `workOut(fields: EntryFields): Promise<WorkedOut>` with `type WorkedOut = { ok: true; values: (string | null)[] } | Extract<Answer, { ok: false }>`; each line of `entryOf` with `foreign: { currency: string; amount: string; rate: string | null; day: string | null } | null`. In `actions.ts`: `workOutEntry(previous: Answer | null, form: FormData): Promise<WorkedOut>`. In `closing.ts`: `lineOf(account_id, amount, more?: Partial<Line>)`. In `test-support.ts`: `addForeignCash`, `buy`, `out`, `moved`, `foreignFields`, `enterForeign`.

- [ ] **Step 1: Add the helpers for tests to `src/modules/books/test-support.ts`**

```ts
/** A cash account in another currency, stored without asking. One that is private is its owner's alone. */
export async function addForeignCash(
  taxpayer_id: string,
  owner_user_id: string,
  { code = '1010', currency = 'USD', name = `Kas ${currency}`, isPrivate = false } = {}
) {
  const account = { taxpayer_id, owner_user_id, code, currency, name, private: isPrivate }
  const added = await db
    .insertInto('books_accounts')
    .values({ ...account, type: 'asset', flow: 'operating', is_cash: true })
    .returning('id')
    .executeTakeFirstOrThrow()
  return added.id
}

type ForeignLine = { code: string; debit?: string; credit?: string; foreign: Record<string, string> }
/** Money that is bought; without a day it is that of the entry. */
export const buy = (code: string, amount: string, rate: string, day = ''): ForeignLine => ({
  code,
  debit: valueAt(parseAmount(amount)!, parseRate(rate)!)!,
  foreign: { what: 'bought', amount, rate, day },
})
export const out = (code: string, amount: string, credit = ''): ForeignLine => ({
  code,
  credit,
  foreign: { what: 'out', amount },
})
export const moved = (code: string, amount: string, debit = ''): ForeignLine => ({
  code,
  debit,
  foreign: { what: 'moved', amount },
})

/** The fields of an entry with lines of `buy`, `out` and `moved` and ordinary ones like `['1000', -5]`. */
export async function foreignFields(
  taxpayer: string,
  date: string,
  lines: (ForeignLine | [code: string, amount: number])[],
  more: Partial<EntryFields> = {}
): Promise<EntryFields> {
  const typed = lines.map(async (line): Promise<LineFields> => {
    if (Array.isArray(line)) return (await fieldsOf(taxpayer, date, [line])).lines[0]
    const { code, debit = '', credit = '', foreign } = line
    return { account: await accountId(taxpayer, code), debit, credit, memo: '', foreign }
  })
  return { taxpayer, date, description: 'Contoh', lines: await Promise.all(typed), ...more }
}

/** Saves such an entry as the signed-in user and returns its id. */
export async function enterForeign(...fields: Parameters<typeof foreignFields>) {
  const saved = await saveEntry(await foreignFields(...fields))
  if (!saved.ok) throw new Error(saved.error)
  return saved.entry
}
```

- [ ] **Step 2: Write the failing tests**

`src/modules/books/entries-foreign.test.ts`:

```ts
import { db } from '@/db/client'
import { addGrant, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { ledgerOf, storedAccount } from './accounts'
import { cancelEntry, entryOf, postableAccounts, saveEntry, workOut, type EntryFields } from './entries'
import { foreignBalances, heldOn } from './purchases'
import {
  accountId,
  addForeignCash,
  buy,
  enterForeign,
  foreignFields,
  moved,
  openBooksOfKeeper,
  out,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  await addForeignCash(taxpayer, keeper)
})

const ok = (entry: string) => ({ ok: true, entry })
const refused = (error: string, values?: object) => ({ ok: false, error, ...(values && { values }) })
const used = (number: number) => refused('entry.foreignUsed', { number: String(number) })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
type Lines = Parameters<typeof foreignFields>[2]
const enter = (date: string, lines: Lines) => enterForeign(taxpayer, date, lines)
const save = async (date: string, lines: Lines, more: Partial<EntryFields> = {}) =>
  saveEntry(await foreignFields(taxpayer, date, lines, more))
const change = (entry: string, date: string, lines: Lines, version = 1) => save(date, lines, { entry, version })
const held = async (code: string, to?: string) =>
  (await heldOn((await storedAccount(taxpayer, await accountId(taxpayer, code)))!, to))!.map(
    ({ day, amount, rate, value }) => [day, amount, rate, value]
  )
const count = async () => (await db.selectFrom('books_entry_versions').select('id').execute()).length

const first: Lines = [buy('1010', '100', '14000'), ['1000', -1400000]]
const second: Lines = [buy('1010', '100', '16000'), ['1000', -1600000]]
/** 100 at 14,000 and 100 at 16,000, of which 150 are sold for 2,400,000: a gain of 200,000. */
async function sale() {
  return [
    await enter('2026-01-05', first),
    await enter('2026-02-10', second),
    await enter('2026-03-01', [out('1010', '150', '2200000'), ['1100', 2400000], ['4000', -200000]]),
  ]
}

test('a sale is stored with its value, and what stays keeps its day and rate', async () => {
  const [bought, , sold] = await sale()
  expect(await held('1010')).toEqual([['2026-02-10', '50.00', '16000', '800000.00']])
  expect(await held('1010', '2026-02-28')).toEqual([
    ['2026-01-05', '100.00', '14000', '1400000.00'],
    ['2026-02-10', '100.00', '16000', '1600000.00'],
  ])
  expect(await held('1010', '2026-01-04')).toEqual([])
  const foreign = { currency: 'USD', rate: null, day: null }
  const lines = async (entry: string) => (await entryOf(taxpayer, entry))!.current.lines.map((line) => line.foreign)
  expect(await lines(sold)).toEqual([{ ...foreign, amount: '150.00' }, null, null])
  expect(await lines(bought)).toEqual([{ ...foreign, amount: '100.00', rate: '14000', day: '2026-01-05' }, null])

  const account = (await storedAccount(taxpayer, await accountId(taxpayer, '1010')))!
  const { lines: ledger } = await ledgerOf(account, {}, 1)
  expect(ledger.map(({ foreign, balance }) => [foreign, balance])).toEqual([
    ['100.00', '1400000.00'],
    ['100.00', '3000000.00'],
    ['-150.00', '800000.00'],
  ])
  expect(await heldOn((await storedAccount(taxpayer, await accountId(taxpayer, '1000')))!)).toBeNull()
})

test('a line of foreign money that is not whole is refused, and nothing is stored', async () => {
  const [line, cash] = (await foreignFields(taxpayer, '2026-01-05', first)).lines
  const saved = async (foreign: unknown, more = {}) => {
    const lines = [{ ...line, ...more, foreign: foreign as never }, cash]
    return saveEntry({ taxpayer, date: '2026-01-05', description: 'Contoh', lines })
  }
  const good = { what: 'bought', amount: '100', rate: '14000', day: '' }
  for (const foreign of [
    undefined,
    null,
    'x',
    [],
    {},
    { ...good, what: 'sold' },
    { ...good, amount: '' },
    { ...good, amount: 100 },
    { ...good, amount: '1.001' },
    { ...good, rate: '' },
    { ...good, rate: null },
    { ...good, rate: '0' },
    { ...good, rate: '1.12345678901234567' },
    { ...good, day: '2026-01-06' },
    { ...good, day: '2026-02-30' },
    { ...good, amount: '0.01', rate: '0.1' },
    { what: 'out', amount: '0' },
  ])
    expect(await saved(foreign)).toEqual(refused('entry.foreignInvalid'))
  // On an account in the currency of the books.
  expect(await saved(good, { account: cash.account })).toEqual(refused('entry.foreignInvalid'))
  expect(await count()).toBe(0)
  expect(await saved({ ...good, day: '2025-12-31' })).toMatchObject({ ok: true })
  expect(await held('1010')).toEqual([['2025-12-31', '100.00', '14000', '1400000.00']])
})

test('a value that is not worked out, or not any more, is refused', async () => {
  await enter('2026-01-05', first)
  const spent = (credit: string): Lines => [out('1010', '50', credit), ['5000', 700000]]
  expect(await save('2026-03-01', spent(''))).toEqual(refused('entry.foreignValue'))
  expect(await save('2026-03-01', [out('1010', '50', '700001'), ['5000', 700001]])).toEqual(
    refused('entry.foreignValue')
  )
  const { debit: _, ...purchase } = buy('1010', '1', '14000')
  expect(await save('2026-03-01', [{ ...purchase, debit: '14001' }, ['1000', -14001]])).toEqual(
    refused('entry.foreignValue')
  )
  expect(await save('2026-03-01', [{ ...purchase, credit: '14000' }, ['1000', 14000]])).toEqual(
    refused('entry.foreignValue')
  )
  expect(await count()).toBe(1)
  expect(await save('2026-03-01', spent('700000'))).toMatchObject({ ok: true })
})

test('more than there is on that day does not go out, and no more is moved in than goes out', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020' })
  await enter('2026-01-05', first)
  const short = refused('entry.foreignShort')
  expect(await save('2026-03-01', [out('1010', '100.01', '1400000'), ['5000', 1400000]])).toEqual(short)
  expect(await save('2026-01-04', [out('1010', '1', '14000'), ['5000', 14000]])).toEqual(short)
  expect(await save('2026-03-01', [out('1010', '1', '14000'), moved('1020', '2', '14000')])).toEqual(short)
  expect(await save('2026-03-01', [out('1010', '1', '14000'), moved('1020', '1', '14000')])).toMatchObject({ ok: true })
  expect(await held('1020')).toEqual([['2026-01-05', '1.00', '14000', '14000.00']])
})

test('two currencies in one entry are counted apart', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020', currency: 'AUD' })
  await enter('2026-01-05', [...first, buy('1020', '10', '9000'), ['1000', -90000]])
  expect(await save('2026-03-01', [out('1010', '10', '140000'), moved('1020', '10', '140000')])).toEqual(
    refused('entry.foreignShort')
  )
  await enter('2026-03-01', [out('1010', '10', '140000'), out('1020', '10', '90000'), ['5000', 230000]])
  expect([await held('1010'), await held('1020')]).toEqual([[['2026-01-05', '90.00', '14000', '1260000.00']], []])
})

test('a purchase that a later entry used is not changed or cancelled, and the entry is named', async () => {
  const [bought, unused, sold] = await sale()
  expect(await cancelEntry(taxpayer, bought, 1)).toEqual(used(3))
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14100'), ['1000', -1410000]])).toEqual(used(3))
  expect(await change(bought, '2026-01-06', first)).toEqual(used(3))
  expect(await change(bought, '2026-03-02', first)).toEqual(used(3))
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14000', '2026-01-04'), ['1000', -1400000]])).toEqual(
    used(3)
  )
  expect(await cancelEntry(taxpayer, unused, 1)).toEqual(used(3))
  // An earlier purchase that is entered late takes the place of the one that was used.
  expect(await save('2026-02-20', [buy('1010', '1', '13000', '2026-01-01'), ['1000', -13000]])).toEqual(used(3))
  expect(await count()).toBe(3)

  // What touches no value goes through, and so does a purchase that nothing used.
  expect(await save('2026-01-05', [...first.slice(0, 1), ['1100', -1400000]], { entry: bought, version: 1 })).toEqual(
    ok(bought)
  )
  expect(await save('2026-03-02', [buy('1010', '1', '13000', '2026-01-01'), ['1000', -13000]])).toMatchObject({ ok: true })
  expect(await cancelEntry(taxpayer, sold, 1)).toEqual(ok(sold))
  expect(await cancelEntry(taxpayer, bought, 2)).toEqual(ok(bought))
})

test('a used purchase is not exchanged for another of the same rate', async () => {
  const bought = await enter('2026-01-05', first)
  await enter('2026-01-06', first)
  await enter('2026-02-01', [out('1010', '100', '1400000'), ['5000', 1400000]])
  expect(await cancelEntry(taxpayer, bought, 1)).toEqual(used(3))
})

test('of several later entries the last that is touched is named, and never one that is not', async () => {
  const bought = await enter('2026-01-05', first)
  await enter('2026-01-06', second)
  await enter('2026-02-01', [out('1010', '50', '700000'), ['5000', 700000]])
  // 50 at 14,000 and 10 at 16,000.
  const middle = await enter('2026-02-02', [out('1010', '60', '860000'), ['5000', 860000]])
  await enter('2026-02-03', [out('1010', '50', '800000'), ['5000', 800000]])
  expect(await change(bought, '2026-01-05', [buy('1010', '100', '14100'), ['1000', -1410000]])).toEqual(used(4))
  expect(await cancelEntry(taxpayer, middle, 1)).toEqual(used(5))
})

test('the values of other entries are compared and not their parts alone', async () => {
  const bought = await enter('2026-01-05', [buy('1010', '100', '14123.4567'), ['1000', -1412345.67]])
  await enter('2026-02-01', [out('1010', '33.33', '470734.81'), ['5000', 470734.81]])
  // From 100.08 the same 33.33 at the same rate would be worth 470,734.82.
  const more: Lines = [buy('1010', '100.08', '14123.4567'), ['1000', -1413475.55]]
  expect(await change(bought, '2026-01-05', more)).toEqual(used(2))
})

test('a cancelled entry comes back under its own number, unless its money went elsewhere', async () => {
  const [, , sold] = await sale()
  const lines: Lines = [out('1010', '150', '2200000'), ['1100', 2400000], ['4000', -200000]]
  await cancelEntry(taxpayer, sold, 1)
  const later = await enter('2026-04-01', lines)
  expect(await change(sold, '2026-03-01', lines, 2)).toEqual(used(4))
  expect(await change(sold, '2026-05-01', lines, 2)).toEqual(refused('entry.foreignShort'))
  await cancelEntry(taxpayer, later, 1)
  expect(await change(sold, '2026-03-01', lines, 2)).toEqual(ok(sold))
  // On the day of entry 4 it stands before it, because its number is lower.
  expect(await change(sold, '2026-04-01', lines, 3)).toEqual(ok(sold))
  expect(await change(later, '2026-04-01', lines, 2)).toEqual(refused('entry.foreignShort'))
})

test('every version keeps the amount, the rate and the day', async () => {
  const bought = await enter('2026-01-05', [buy('1010', '100', '14000,50', '2026-01-02'), ['1000', -1400050]])
  await cancelEntry(taxpayer, bought, 1)
  await change(bought, '2026-01-05', [buy('1010', '100', '14000.5', '2026-01-02'), ['1000', -1400050]], 2)
  const stored = await db
    .selectFrom('books_lines')
    .select(['foreign_amount', sql<string>`trim_scale(rate)::text`.as('rate'), sql<string>`bought_on::text`.as('day')])
    .where('foreign_amount', 'is not', null)
    .execute()
  expect(stored).toEqual(Array(3).fill({ foreign_amount: '100.00', rate: '14000.5', day: '2026-01-02' }))
})

test('whoever may post to the account and not view it does not have it', async () => {
  await enter('2026-01-05', first)
  const usd = await accountId(taxpayer, '1010')
  await give(other, ['books.entry.create', 'books.entry.view', 'books.account.post'])
  await signInAs(other)
  const codes = (await postableAccounts(taxpayer)).map(({ code }) => code)
  expect(codes).toContain('1000')
  expect(codes).not.toContain('1010')
  const spent: Lines = [out('1010', '50', '700000'), ['5000', 700000]]
  expect(await save('2026-03-01', spent)).toEqual(refused('denied'))
  expect(await workOut(await foreignFields(taxpayer, '2026-03-01', spent))).toEqual(refused('denied'))
  await give(other, ['books.account.view'], usd)
  expect(await save('2026-03-01', spent)).toMatchObject({ ok: true })
})

/** A private account of the owner in USD, `1900`, whose owner may post to the account of the keeper too. */
async function withPrivate() {
  const id = await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  await give(owner, ['books.entry.create', 'books.entry.view', 'books.entry.edit', 'books.account.post', 'books.account.view'])
  return id
}

test('money from a private account brings its days and rates along, and nothing else', async () => {
  const id = await withPrivate()
  await signInAs(owner)
  await enter('2026-01-05', [buy('1900', '100', '14000', '2025-06-01'), ['3000', -1400000]])
  const move = await enter('2026-02-01', [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  expect(await held('1010')).toEqual([['2025-06-01', '40.00', '14000', '560000.00']])
  const account = (await storedAccount(taxpayer, await accountId(taxpayer, '1010')))!
  const seen = JSON.stringify([
    await heldOn(account),
    await ledgerOf(account, {}, 1),
    await entryOf(taxpayer, move),
    await workOut(await foreignFields(taxpayer, '2026-03-01', [out('1010', '40')])),
  ])
  expect(seen).toContain('2025-06-01')
  for (const secret of [id, 'Kas Siti', '1900']) expect(seen).not.toContain(secret)
  expect(await heldOn((await storedAccount(taxpayer, id))!)).toBeNull()
  // The home page counts visible entries only, as the balance beside it does.
  expect([...(await foreignBalances(taxpayer, '2026-12-31'))]).toEqual([])
  await signInAs(owner)
  const seenByOwner = await foreignBalances(taxpayer, '2026-12-31')
  expect([...seenByOwner.values()].toSorted()).toEqual(['40.00', '60.00'])
})

test('no number is given when what is touched stands on an account the user may not see', async () => {
  await withPrivate()
  const bought = await enter('2026-01-05', first)
  await signInAs(owner)
  await enter('2026-01-06', [buy('1900', '100', '16000', '2026-01-04'), ['3000', -1600000]])
  await enter('2026-01-10', [out('1010', '100', '1400000'), moved('1900', '100', '1400000')])
  const last = await enter('2026-02-01', [out('1900', '50', '800000'), ['5000', 800000]])
  await signInAs(keeper)
  // With 3 January the money of the keeper becomes the oldest there, so entry 4 would take it.
  const earlier: Lines = [buy('1010', '100', '14000', '2026-01-03'), ['1000', -1400000]]
  expect(await change(bought, '2026-01-05', earlier)).toEqual(refused('entry.foreignUsedHidden'))
  await signInAs(owner)
  await give(owner, ['books.entry.delete'])
  expect(await cancelEntry(taxpayer, last, 1)).toEqual(ok(last))
  await signInAs(keeper)
  // Now entry 3 is the last one, and its line on the keeper's own account is touched.
  expect(await change(bought, '2026-01-05', earlier)).toEqual(used(3))
})

test('the button gives what saving accepts, and needs no description and no equal sums', async () => {
  await addForeignCash(taxpayer, keeper, { code: '1020' })
  await enter('2026-01-05', first)
  await enter('2026-02-10', second)
  const lines: Lines = [['1100', 5], out('1010', '150'), moved('1020', '100'), buy('1010', '1', '15000')]
  const fields = await foreignFields(taxpayer, '2026-03-01', lines, { description: '' })
  // One is bought in the same entry and is the youngest, so nothing of it goes out.
  expect(await workOut(fields)).toEqual({ ok: true, values: [null, '2200000.00', '1400000.00', null] })
  expect(await count()).toBe(2)
  const answer = await save('2026-03-01', [out('1010', '150', '2200000'), moved('1020', '100', '1400000'), ['5000', 800000]])
  if (!answer.ok) throw new Error(answer.error)
  // The entry that is changed does not stand in its own way.
  const again = await foreignFields(taxpayer, '2026-03-01', [out('1010', '200')], { entry: answer.entry, version: 1 })
  expect(await workOut(again)).toEqual({ ok: true, values: ['3000000.00'] })
})

test('the button says why it gives nothing', async () => {
  await enter('2026-01-05', first)
  const work = async (date: string, lines: Lines) => workOut(await foreignFields(taxpayer, date, lines))
  expect(await work('', [out('1010', '5')])).toEqual(refused('entry.dateInvalid'))
  expect(await work('2026-03-01', [out('1010', '')])).toEqual(refused('entry.foreignInvalid'))
  expect(await work('2026-03-01', [out('1010', '101')])).toEqual(refused('entry.foreignShort'))
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '5')])
  await db.updateTable('books_ledgers').set({ closed_on: '2025-12-31', carried_into: await somebody() }).execute()
  expect(await workOut(fields)).toEqual(refused('closed'))
  await signInAs(other)
  expect(await workOut(fields)).toEqual(refused('denied'))
})
```

In the last test `somebody()` stands for the id of another taxpayer: add `const somebody = () => addTaxpayerOf(keeper, household)` with `household` from `openBooksOfKeeper()` and `addTaxpayerOf` from `@/modules/access/test-support`.

Append to `src/modules/books/lock.test.ts` (import `cancelEntry` and `addForeignCash`, `buy`, `enterForeign`, `foreignFields` and `out`):

```ts
test('of two entries saved at once that use the same purchase one is stored', async () => {
  await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '60', '840000'), ['5000', 840000]])
  const answers = await Promise.all([saveEntry(fields), saveEntry(fields)])
  expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
  expect(answers).toContainEqual({ ok: false, error: 'entry.foreignShort' })
  expect(await numbers()).toEqual([1, 2])
})

test('a purchase cancelled while it is used is kept, or the entry that uses it is refused', async () => {
  await addForeignCash(taxpayer, keeper)
  const bought = await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '60', '840000'), ['5000', 840000]])
  const [cancelled, saved] = await Promise.all([cancelEntry(taxpayer, bought, 1), saveEntry(fields)])
  expect([cancelled.ok, saved.ok].toSorted()).toEqual([false, true])
  expect([cancelled, saved]).toContainEqual(
    cancelled.ok
      ? { ok: false, error: 'entry.foreignShort' }
      : { ok: false, error: 'entry.foreignUsed', values: { number: '2' } }
  )
})

test('an account that loses its currency while foreign money is saved on it takes none', async () => {
  const id = await addForeignCash(taxpayer, keeper)
  const fields = await foreignFields(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const { saving } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const saving = saveEntry(fields)
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => (await isWaiting.execute(trx)).rows.length > 0, 5000)
    await trx.updateTable('books_accounts').set({ currency: null }).where('id', '=', id).execute()
    return { saving }
  })
  expect(await saving).toEqual({ ok: false, error: 'entry.foreignInvalid' })
  expect(await numbers()).toEqual([])
})
```

Append to `src/modules/books/actions.test.ts` (import `addForeignCash`):

```ts
test('the form sends foreign money as JSON, for saving and for the button', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const bought = { what: 'bought', amount: '100', rate: '14000', day: '' }
  const lines = (foreign: string[], more = {}) => ({ account: [usd, cash], foreign, ...more })
  const purchase = { debit: ['1400000', ''], credit: ['', '1400000'] }
  for (const broken of ['x', '{', '[]', '{"what":1}', ''])
    expect(await save(lines([broken, ''], purchase))).toEqual({ ok: false, error: 'entry.foreignInvalid' })
  await expect(save(lines([JSON.stringify(bought), ''], purchase))).rejects.toThrow('redirect to')

  const form = formOf({
    taxpayer,
    date: '2026-03-02',
    description: '',
    ...lines([JSON.stringify({ what: 'out', amount: '50', rate: '', day: '' }), '']),
    debit: ['', ''],
    credit: ['', ''],
    memo: ['', ''],
  })
  expect(await actions.workOutEntry(null, form)).toEqual({ ok: true, values: ['700000.00', null] })
  expect(refresh).not.toHaveBeenCalled()
  expect(await entries()).toHaveLength(1)
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `npm test -- src/modules/books/entries-foreign.test.ts src/modules/books/lock.test.ts src/modules/books/actions.test.ts`
Expected: FAIL, `workOut` and `heldOn` are no functions.

- [ ] **Step 4: Add what reads and checks to `src/modules/books/purchases.ts`**

The file now starts with the imports below and `import 'server-only'`. `replay` stays as Task 2 wrote it.

```ts
import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { sql } from 'kysely'
import 'server-only'
import { refused } from './ledger'
import { fromHundredths, toHundredths, valueAt, type What } from './money'
import { accountsOf, currentEntries, isVisible, resourceOf, viewableAccounts, type Account, type Reader } from './visible'
```

```ts
/** A line as it is stored, or about to be. */
type MoveLine = {
  account_id: string
  debit: string
  credit: string
  foreign_amount: string | null
  rate: string | null
  bought_on: string | null
}

/** What a stored line on an account in another currency does. */
export const whatOf = ({ debit, rate }: Pick<MoveLine, 'debit' | 'rate'>): What =>
  rate !== null ? 'bought' : debit !== '0.00' ? 'moved' : 'out'

const moveOf = (line: MoveLine): Move => {
  const { account_id: account, debit, credit, foreign_amount, rate, bought_on: day } = line
  return { account, what: whatOf(line), amount: foreign_amount!, value: debit !== '0.00' ? debit : credit, rate, day }
}

/** The entries that count, up to a day, with their lines on accounts of one currency. It asks for no permission. */
export async function movesOf(on: Reader, taxpayer: string, currency: string, to?: string): Promise<Moves[]> {
  let lines = currentEntries(taxpayer, on)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .select(['e.id', 'e.number', 'l.account_id', 'l.debit', 'l.credit', 'l.foreign_amount'])
    .select([sql<string>`v.entry_date::text`.as('date'), sql<string | null>`l.bought_on::text`.as('bought_on')])
    .select(sql<string | null>`trim_scale(l.rate)::text`.as('rate'))
    .where('v.cancelled', '=', false)
    .where('a.currency', '=', currency)
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  const rows = await lines.orderBy('e.number').orderBy('l.position').execute()
  return [...Map.groupBy(rows, ({ id }) => id)].map(([entry, its]) => ({
    entry,
    number: its[0].number,
    date: its[0].date,
    lines: its.map(moveOf),
  }))
}

/**
 * What an account in another currency holds at the end of a day, or now, the oldest first; null for one in the currency
 * of the books and for a user who may not see it.
 */
export async function heldOn(account: Account, to?: string): Promise<Purchase[] | null> {
  if (!account.currency || !(await can('books.account.view', resourceOf(account)))) return null
  const moves = await movesOf(db, account.taxpayer_id, account.currency, to)
  return replay(moves).held.get(account.id) ?? []
}

/**
 * The foreign amount on each account in another currency at the end of a day, by the account's id, from the entries the
 * signed-in user may see, as the balances of the reports are. One without such an entry is not in it.
 */
export async function foreignBalances(taxpayer: string, to: string) {
  const accounts = await viewableAccounts(taxpayer)
  const sums = await currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .select('l.account_id')
    .select(sql<string>`sum(case when l.debit > 0 then l.foreign_amount else -l.foreign_amount end)`.as('amount'))
    .where('v.cancelled', '=', false)
    .where('l.foreign_amount', 'is not', null)
    .where('v.entry_date', '<=', sql<Date>`${to}::date`)
    .where(isVisible(accounts))
    .groupBy('l.account_id')
    .execute()
  return new Map(sums.map(({ account_id, amount }) => [account_id, amount]))
}

/** Stands for the id of an entry that has none yet. */
const NEW = 'new'

/** An entry as it is about to be stored. `moves` has one for each of its lines, null for a line of no foreign money. */
type Planned = { entry?: string; date: string; moves: (Move | null)[] | null }

/**
 * For each currency that an entry touches, before or after: every entry that counts as it is stored now, and the same with
 * the entry as it is about to be, or without it when it has no moves. It keeps the number it has, also when it was
 * cancelled and comes back.
 */
async function bothWays(on: Reader, taxpayer: string, { entry, date, moves }: Planned) {
  const currencies = new Map((await accountsOf(taxpayer, on)).map(({ id, currency }) => [id, currency]))
  const stored = entry
    ? await currentEntries(taxpayer, on)
        .innerJoin('books_lines as l', 'l.version_id', 'v.id')
        .select(['e.number', 'l.account_id'])
        .where('e.id', '=', entry)
        .execute()
    : []
  const planned = (moves ?? []).filter((move) => move !== null)
  const touched = new Set([...stored.map((line) => line.account_id), ...planned.map((move) => move.account)])
  const ways = []
  for (const currency of new Set([...touched].flatMap((id) => currencies.get(id) ?? []))) {
    const now = await movesOf(on, taxpayer, currency)
    const lines = planned.filter(({ account }) => currencies.get(account) === currency)
    const own = { entry: entry ?? NEW, number: stored[0]?.number ?? null, date, lines }
    ways.push({ now, own, after: [...now.filter((one) => one.entry !== entry), ...(lines.length > 0 ? [own] : [])] })
  }
  return ways
}

/** The value of each move that is moved in or goes out, null for any other; null as a whole when there is not that much. */
export async function valuesOf(on: Reader, taxpayer: string, planned: Planned & { moves: (Move | null)[] }) {
  const values = new Map<Move, string>()
  for (const { own, after } of await bothWays(on, taxpayer, planned))
    for (const [index, taken] of (replay(after).taken.get(own.entry) ?? []).entries()) {
      if (taken === null) return null
      if (taken) values.set(own.lines[index], taken.value)
    }
  return planned.moves.map((move) => (move && values.get(move)) ?? null)
}

/**
 * Why an entry may not be stored as it is about to be, or not be cancelled, which `lines` as null stands for; null when it
 * may. Whoever stores lines on an account in another currency calls it under the lock and before writing. For the entry
 * itself: there is not that much, or a value is not the one that was sent. For any other: the parts or the values it took
 * would change, and then the last such entry is named, by its number when a line that changes is on an account in
 * `viewable`.
 */
export async function checkMoves(
  trx: Reader,
  taxpayer: string,
  planned: { entry?: string; date: string; lines: MoveLine[] | null; viewable: ReadonlySet<string> }
) {
  const { entry, date, lines, viewable } = planned
  const moves = lines && lines.map((line) => (line.foreign_amount === null ? null : moveOf(line)))
  let isShort = false
  let isOther = false
  let last: (Moves & { isSeen: boolean }) | undefined
  for (const { now, own, after } of await bothWays(trx, taxpayer, { entry, date, moves })) {
    const [before, then] = [replay(now).taken, replay(after).taken]
    let isShortBefore = false
    for (const [id, taken] of then) {
      if (id === own.entry) {
        // When an earlier entry is short, that one is the reason.
        if (isShortBefore) continue
        isShort ||= taken.includes(null)
        isOther ||= taken.some((one, index) => one && one.value !== own.lines[index].value)
        continue
      }
      if (taken.includes(null)) isShortBefore = true
      const other = now.find((one) => one.entry === id)!
      const wasTaken = before.get(id)!
      const changed = other.lines.filter(
        (_, index) => taken[index] === null || JSON.stringify(taken[index]) !== JSON.stringify(wasTaken[index])
      )
      if (changed.length === 0) continue
      const isSeen = changed.some(({ account }) => viewable.has(account))
      if (last?.entry === id) last.isSeen ||= isSeen
      else if (!last || inOrder(other, last) > 0) last = { ...other, isSeen }
    }
  }
  if (isShort) return refused('entry.foreignShort')
  if (isOther) return refused('entry.foreignValue')
  if (!last) return null
  return last.isSeen
    ? refused('entry.foreignUsed', { number: String(last.number) })
    : refused('entry.foreignUsedHidden')
}
```

`purchases.test.ts` now imports a file that reaches the database: add the three `vi.mock` lines of `entries.test.ts` to it if it needs them.

- [ ] **Step 5: Change `src/modules/books/entries.ts`**

`LineFields` gains

```ts
  /**
   * What a line on an account in another currency says: `what`, `amount`, and for a purchase `rate` and `day`; null or
   * absent for any other line. It comes from the browser, so it may be anything; a text is what could not be read.
   */
  foreign?: Record<string, unknown> | string | null
```

`Saved` becomes `{ ok: true; entry: string } | Extract<Answer, { ok: false }>`.

`mayPost`:

```ts
/** On an account in another currency the value of a line comes from what the account holds, so it takes viewing too. */
async function mayPost(accounts: Account[]) {
  const postable = await filterAllowed('books.account.post', accounts, resourceOf)
  const viewable = new Set(await filterAllowed('books.account.view', postable, resourceOf))
  return postable.filter((account) => !account.currency || viewable.has(account))
}
```

`linesOf` gives `foreign` in place of the columns:

```ts
async function linesOf(entry: string) {
  const lines = await db
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_accounts', 'books_accounts.id', 'account_id')
    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo', 'position', 'asset_id'])
    .select(['currency', 'foreign_amount', sql<string | null>`trim_scale(rate)::text`.as('rate')])
    .select(sql<string | null>`bought_on::text`.as('day'))
    .where('entry_id', '=', entry)
    .orderBy('position')
    .execute()
  return lines.map(({ currency, foreign_amount: amount, rate, day, ...line }) => ({
    ...line,
    foreign: currency && amount ? { currency, amount, rate, day } : null,
  }))
}
```

The checks (`parseRate`, `valueAt` and `type What` from `./money`; `checkMoves`, `valuesOf` and `type Move` from `./purchases`):

```ts
/** What a line on an account in another currency says, read: a rate and a day only for a purchase. */
type Foreign = { what: What; amount: string; rate: string | null; day: string | null }

function foreignOf(typed: LineFields['foreign'], date: string): Foreign | null {
  if (typeof typed !== 'object' || typed === null || Array.isArray(typed)) return null
  if (!Object.values(typed).every((value) => typeof value === 'string')) return null
  const { what, amount: typedAmount = '', rate: typedRate = '', day: typedDay = '' } = typed as Record<string, string>
  const amount = parseAmount(typedAmount)
  if (!amount) return null
  if (what === 'moved' || what === 'out') return { what, amount, rate: null, day: null }
  const rate = parseRate(typedRate)
  const day = typedDay.trim() || date
  if (what !== 'bought' || !rate || !valueAt(amount, rate) || !isDay(day) || day > date) return null
  return { what, amount, rate, day }
}

/** The foreign money of each line, null for a line without; refused when an account and its line do not fit. */
function readForeign({ lines, date }: EntryFields, accounts: ReadonlyMap<string, Account>) {
  const read: (Foreign | null)[] = []
  for (const { account, foreign } of lines) {
    const isForeign = !!accounts.get(account)?.currency
    const one = isForeign ? foreignOf(foreign, date) : null
    if (!one && (isForeign || foreign)) return refused('entry.foreignInvalid')
    read.push(one)
  }
  return { ok: true as const, foreign: read }
}

/** Whether a line of foreign money has its value, on its own side alone. That of a purchase is its amount at its rate. */
function hasValue({ what, amount, rate }: Foreign, { debit, credit }: LineFields) {
  const [own, other] = what === 'out' ? [credit, debit] : [debit, credit]
  if (!own.trim() || other.trim()) return false
  return what !== 'bought' || parseAmount(own) === valueAt(amount, rate!)
}
```

`readFields(fields, accounts)` calls `readForeign` right after the check of `entry.lineCount` and returns its refusal; then `if (read.foreign.some((one, index) => one && !hasValue(one, lines[index]))) return refused('entry.foreignValue')`; the checks of today follow. Each line it gives also has `foreign_amount: one?.amount ?? null`, `rate: one?.rate ?? null` and `bought_on: one?.day ?? null`.

`Line` gains `foreign_amount: string | null`, `rate: string | null` and `bought_on: string | null`; `storeVersion` stays as it is. `currentLinesOf` selects `foreign_amount`, ``sql<string | null>`trim_scale(rate)::text`.as('rate')`` and ``sql<string | null>`bought_on::text`.as('bought_on')`` too.

The permissions of `saveEntry`, from `closed(taxpayer)` to the refusal of the assets, move into one function that `workOut` shares; every one is still asked before the lock:

```ts
/** What saving needs to know before the lock, or why the signed-in user may not save these fields. */
async function maySave(fields: EntryFields) {
  const { taxpayer, entry } = fields
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  // Every permission is asked before the lock: the check uses a connection of its own.
  if (!(await can(entry === undefined ? 'books.entry.create' : 'books.entry.edit', { taxpayer })))
    return refused('denied')
  const based = entry === undefined ? undefined : await visibleEntry(taxpayer, entry)
  if (based === null) return refused('denied')
  const replaced = based ? await accountsOn(based.id, based.version) : []
  const postable = new Map((await postableAccounts(taxpayer)).map((account) => [account.id, account]))
  const named = fields.lines.map(({ account }) => account).filter(Boolean)
  if (![...named, ...replaced].every((id) => postable.has(id))) return refused('denied')
  const assets = await readAssets(fields, postable)
  if (!assets.ok && assets.error === 'denied') return assets
  return { ok: true as const, based, replaced, postable, named, assets }
}

const viewableIds = async (taxpayer: string) => new Set((await viewableAccounts(taxpayer)).map(({ id }) => id))
```

`saveEntry` starts with `requireUser()`, `maySave`, `readFields(fields, postable)`, the refusal of the assets, and `const viewable = await viewableIds(taxpayer)`. Under the lock the query of the accounts also selects `currency`; after the check for archived ones, and before the first new asset is made:

```ts
    // The currency of the books may have been corrected since, and that of the account with it.
    if (accounts.some(({ id, currency }) => currency !== postable.get(id)!.currency))
      return refused('entry.foreignInvalid')
    const refusal = await checkMoves(trx, taxpayer, { entry: based?.id, date, lines: read.lines, viewable })
    if (refusal) return refusal
```

`cancelEntry` asks `viewableIds` before the lock and, after it read `lines` and before it writes:

```ts
    const refusal = await checkMoves(trx, taxpayer, { entry, date, lines: null, viewable })
    if (refusal) return refusal
```

The button:

```ts
export type WorkedOut = { ok: true; values: (string | null)[] } | Extract<Answer, { ok: false }>

/**
 * The value of each line that is moved in or goes out, as saving would accept it now, and null for any other line. It
 * stores nothing, and who may not save the entry is refused.
 */
export async function workOut(fields: EntryFields): Promise<WorkedOut> {
  await requireUser()
  const { taxpayer, date } = fields
  const may = await maySave(fields)
  if (!may.ok) return may
  if ((await booksOf(taxpayer))?.closed) return refused('closed')
  if (!isDay(date)) return refused('entry.dateInvalid')
  const read = readForeign(fields, may.postable)
  if (!read.ok) return read
  const moves = read.foreign.map((one, index): Move | null => {
    if (!one) return null
    const value = one.what === 'bought' ? valueAt(one.amount, one.rate!)! : '0.00'
    return { ...one, account: fields.lines[index].account, value }
  })
  const values = await valuesOf(db, taxpayer, { entry: may.based?.id, date, moves })
  return values ? { ok: true, values } : refused('entry.foreignShort')
}
```

- [ ] **Step 6: Change `src/modules/books/actions.ts` and `lineOf` of `src/modules/books/closing.ts`**

`assetIn` becomes `fieldIn`, used for both hidden fields; its comment: `/** A hidden field of a line: a text such as an id, a JSON object, or empty for none; undefined without the field. */`. The reading of the form moves out of `saveEntry`:

```ts
/** The entry that the journal form holds. */
function entryFields(form: FormData): entries.EntryFields {
  // The fields of a line stand in the same order under each name.
  const [debit, credit, memo, position, asset, foreign] = [
    'debit',
    'credit',
    'memo',
    'position',
    'asset',
    'foreign',
  ].map((name) => texts(form, name))
  return {
    taxpayer: text(form, 'taxpayer'),
    ...(form.has('entry') && { entry: text(form, 'entry'), version: Number(text(form, 'version')) }),
    date: text(form, 'date'),
    description: text(form, 'description'),
    lines: texts(form, 'account').map((account, index) => ({
      account,
      debit: debit[index] ?? '',
      credit: credit[index] ?? '',
      memo: memo[index] ?? '',
      position: position[index] ? Number(position[index]) : null,
      asset: fieldIn(asset[index]),
      foreign: fieldIn(foreign[index]),
    })),
  }
}

export async function saveEntry(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const fields = entryFields(form)
    const answer = await entries.saveEntry(fields)
    return answer.ok ? afterSaving(fields.taxpayer, answer.entry, fields.entry === undefined) : answer
  })
}

/** What the money in another currency on the form is worth. It stores nothing; only the button of the form sends to it. */
export async function workOutEntry(_: Answer | null, form: FormData): Promise<entries.WorkedOut> {
  return guarded(() => entries.workOut(entryFields(form)))
}
```

`closing.ts`, so that the types hold; Task 6 gives it foreign money:

```ts
/** A line of an amount that is a debit, or a credit when it is below zero. */
const lineOf = (account_id: string, amount: string, more: Partial<Omit<Line, 'account_id' | 'debit' | 'credit'>> = {}): Line => ({
  account_id,
  debit: amount.startsWith('-') ? '0.00' : amount,
  credit: amount.startsWith('-') ? amount.slice(1) : '0.00',
  memo: null,
  asset_id: null,
  foreign_amount: null,
  rate: null,
  bought_on: null,
  ...more,
})
```

Its callers pass `{ asset_id: asset }` and `{ asset_id: …, memo: … }`.

- [ ] **Step 7: Run the tests, the types and the linter**

Run: `npm test -- src/modules/books && npm run typecheck && npx eslint src/modules/books`
Expected: PASS, every test of today with its amounts unchanged. The loop at the end of "a refusal comes back as an answer and shows nothing again" now calls `workOutEntry` too and expects `denied`.

- [ ] **Step 8: Commit**

```bash
git add src/modules/books
git commit -m "feat: save, change and cancel entries with foreign money (#111)"
```

---

### Task 6: Closing books that hold foreign money

**Files:**
- Modify: `src/modules/books/closing.ts`
- Create: `src/modules/books/closing-foreign.test.ts`

**Interfaces:**
- Depends: 1, 2, 5
- Model: most-capable
- Consumes: `replay` and `Purchase` from Task 2; `movesOf`, `checkMoves`, `lineOf(account_id, amount, more)` and the helpers for tests from Task 5.
- Produces: each line of `toCarry` on an account in another currency also has `purchases: Purchase[]`, what it holds, and `foreign: string`, their amounts together.

- [ ] **Step 1: Write the failing test**

`src/modules/books/closing-foreign.test.ts`:

```ts
import { db } from '@/db/client'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { storedAccount } from './accounts'
import { toCarry } from './closing'
import { heldOn } from './purchases'
import { balanceSheet } from './reports'
import {
  accountId,
  addForeignCash,
  buy,
  carry,
  enterForeign,
  moved,
  openBooksOfKeeper,
  openSecond,
  out,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, taxpayer: old } = await openBooksOfKeeper())
  next = await openSecond(keeper, household)
  await addForeignCash(old, keeper)
  await addForeignCash(next, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const held = async (of: string, code = '1010', to?: string) =>
  (await heldOn((await storedAccount(of, await accountId(of, code)))!, to))!.map(({ day, amount, rate, value }) => [
    day,
    amount,
    rate,
    value,
  ])
const everything = async () => {
  const tables = ['books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines']
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
/** The lines a closing made: code, debit, credit, foreign amount, rate, day and memo. */
const carried = async (of: string) => {
  const { rows } = await sql<Record<string, string | null>>`
    select a.code, l.debit, l.credit, l.foreign_amount, trim_scale(l.rate)::text as rate, l.bought_on::text as day, l.memo
    from books_entries e join books_entry_versions v on v.entry_id = e.id join books_lines l on l.version_id = v.id
      join books_accounts a on a.id = l.account_id
    where e.taxpayer_id = ${of} and e.carried order by l.position`.execute(db)
  return rows.map((row) => Object.values(row))
}

/** 100 at 14,000 and 100 at 16,000, of which 150 are spent: 50 at 16,000 stay. Then 20 more are bought at 15,000. */
async function twoPurchases() {
  await enterForeign(old, '2025-01-05', [buy('1010', '100', '14000'), ['3000', -1400000]])
  await enterForeign(old, '2025-02-10', [buy('1010', '100', '16000'), ['3000', -1600000]])
  await enterForeign(old, '2025-03-01', [out('1010', '150', '2200000'), ['5000', 2200000]])
  await enterForeign(old, '2025-04-01', [buy('1010', '20', '15000', '2025-03-31'), ['3000', -300000]])
}

test('each purchase goes along with its own day and rate, and the old account is at zero in both currencies', async () => {
  await twoPurchases()
  const before = await held(old)
  expect(before).toEqual([
    ['2025-02-10', '50.00', '16000', '800000.00'],
    ['2025-03-31', '20.00', '15000', '300000.00'],
  ])
  const holds = await toCarry(db, old, '2025-12-31')
  expect(holds.ok && holds.lines[0]).toMatchObject({ amount: '1100000.00', foreign: '70.00' })

  expect(await carry(old, next, keeper)).toEqual(ok)
  // Equity 3,300,000 and a result of -2,200,000.
  expect(await carried(old)).toEqual([
    ['1010', '0.00', '1100000.00', '70.00', null, null, null],
    ['3000', '3300000.00', '0.00', null, null, null, null],
    ['3000', '0.00', '2200000.00', null, null, null, null],
  ])
  expect(await carried(next)).toEqual([
    ['1010', '800000.00', '0.00', '50.00', '16000', '2025-02-10', '1010 Kas USD'],
    ['1010', '300000.00', '0.00', '20.00', '15000', '2025-03-31', '1010 Kas USD'],
    ['3000', '0.00', '3300000.00', null, null, null, '3000 Equity'],
    ['3000', '2200000.00', '0.00', null, null, null, null],
  ])
  expect(await held(old)).toEqual([])
  expect(await held(old, '1010', '2025-12-31')).toEqual(before)
  expect(await held(next)).toEqual(before)
  expect((await balanceSheet(next, '2026-01-01'))!.asset.total).toBe('1100000.00')
  expect((await balanceSheet(old, '2026-01-01'))!.asset.total).toBe('0.00')
})

test('a part keeps the value it has, also where its rate gives another', async () => {
  await addForeignCash(old, keeper, { code: '1020' })
  await addForeignCash(next, keeper, { code: '1020' })
  await enterForeign(old, '2025-01-05', [buy('1010', '100.08', '14123.4567'), ['3000', -1413475.55]])
  // 1,413,475.55 less the 942,740.73 that stay; 33.33 at the rate would be 470,734.81.
  await enterForeign(old, '2025-02-01', [out('1010', '33.33', '470734.82'), moved('1020', '33.33', '470734.82')])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await held(next, '1020')).toEqual([['2025-01-05', '33.33', '14123.4567', '470734.82']])
  expect(await held(next)).toEqual([['2025-01-05', '66.75', '14123.4567', '942740.73']])
})

test('a rest that is worth nothing leaves the old books and does not come into the new ones', async () => {
  await enterForeign(old, '2025-01-05', [buy('1010', '1000', '0.0001'), ['3000', -0.1]])
  await enterForeign(old, '2025-01-06', [out('1010', '960', '0.10'), ['5000', 0.1]])
  await enterForeign(old, '2025-02-01', [buy('1010', '1000000', '0.0002'), ['3000', -200]])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect((await carried(old))[0]).toEqual(['1010', '0.00', '200.00', '1000040.00', null, null, null])
  expect(await held(old)).toEqual([])
  expect(await held(next)).toEqual([['2025-02-01', '1000000.00', '0.0002', '200.00']])
})

test('an account takes over only one of the same currency', async () => {
  await twoPurchases()
  await addForeignCash(next, keeper, { code: '1020', currency: 'AUD' })
  const before = await everything()
  for (const code of ['1000', '1020'])
    expect(await carry(old, next, keeper, { picks: { '1010': code } })).toEqual(refused('closing.picked'))
  expect(await everything()).toBe(before)
  // And foreign money takes over none of the books' own.
  await enterForeign(old, '2025-05-01', [['1000', 5], ['3000', -5]]) // prettier-ignore
  expect(await carry(old, next, keeper, { picks: { '1000': '1010' } })).toEqual(refused('closing.picked'))
})

test('what a later entry of the new books already took out stays as it is, or the books do not close', async () => {
  await twoPurchases()
  await enterForeign(next, '2025-06-01', [buy('1010', '100', '14500'), ['3000', -1450000]])
  await enterForeign(next, '2026-02-01', [out('1010', '50', '725000'), ['5000', 725000]])
  const before = await everything()
  // What comes in was bought before June, so it would have gone out first.
  expect(await carry(old, next, keeper)).toEqual(refused('closing.purchases'))
  expect(await everything()).toBe(before)
  await addForeignCash(next, keeper, { code: '1020' })
  expect(await carry(old, next, keeper, { picks: { '1010': '1020' } })).toEqual(ok)
  expect(await held(next, '1020')).toHaveLength(2)
  expect(await held(next)).toEqual([['2025-06-01', '50.00', '14500', '725000.00']])
})

test('younger money than what a later entry took out comes in', async () => {
  await twoPurchases()
  await enterForeign(next, '2025-01-01', [buy('1010', '100', '14500'), ['3000', -1450000]])
  await enterForeign(next, '2026-02-01', [out('1010', '50', '725000'), ['5000', 725000]])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await held(next)).toEqual([
    ['2025-01-01', '50.00', '14500', '725000.00'],
    ['2025-02-10', '50.00', '16000', '800000.00'],
    ['2025-03-31', '20.00', '15000', '300000.00'],
  ])
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/books/closing-foreign.test.ts`
Expected: FAIL, the balance is carried as one line without foreign money.

- [ ] **Step 3: Change `src/modules/books/closing.ts`**

In `holdingsOf`, after `accounts` was read; the comment at the head of the file, that nothing here asks for a permission, is why this is not `heldOn`:

```ts
  /** What each account in another currency holds. */
  const purchases = new Map<string, Purchase[]>()
  for (const currency of new Set(accounts.flatMap(({ currency }) => currency ?? [])))
    for (const [id, held] of replay(await movesOf(on, taxpayer, currency, day)).held) purchases.set(id, held)
```

and `sumsOn` gives for an account in another currency its purchases too:

```ts
      (ofAccount.get(account.id) ?? []).map(({ asset_id, amount }) => {
        const held = account.currency ? (purchases.get(account.id) ?? []) : null
        return {
          account,
          asset: asset_id,
          amount,
          // An account in another currency has one sum, because a cash account names no asset.
          ...(held && { purchases: held, foreign: sumOf(held.map((purchase) => purchase.amount)) }),
        }
      })
```

`taking` also takes and compares `currency`: `Pick<Account, 'type' | 'is_cash' | 'currency'>`; for the result `{ type: 'equity', is_cash: false, currency: null }`.

In `carryOver`, inside `if (taken.length > 0)`, the lines of the new books are made and checked before the first `storeEntry`:

```ts
    const known = new Set([...held.assets, ...(await assetsIn(trx, to)).map(({ id }) => id)])
    const carriedIn = [
      ...taken.flatMap(({ account: { code, name }, into, amount, asset, purchases }) => {
        const memo = `${code} ${name}`
        if (!purchases) return [lineOf(into, amount, { asset_id: asset && known.has(asset) ? asset : null, memo })]
        // Each purchase keeps its own day, rate and value. One that is worth nothing has no line.
        return purchases
          .filter(({ value }) => !isZero(value))
          .map(({ day, amount, rate, value }) =>
            lineOf(into, value, { memo, foreign_amount: amount, rate, bought_on: day })
          )
      }),
      ...(forResult ? [lineOf(forResult, minus('0', held.result))] : []),
    ]
    // The entry only adds money, so whatever is refused is about another entry of the new books.
    if (await checkMoves(trx, to, { date: on, lines: carriedIn, viewable: new Set() }))
      return refused('closing.purchases')
```

In the old books the line of such an account is `lineOf(account.id, minus('0', amount), { asset_id: asset, foreign_amount: foreign ?? null })`.

- [ ] **Step 4: Run the tests, the types and the linter**

Run: `npm test -- src/modules/books/closing-foreign.test.ts src/modules/books/closing.test.ts src/modules/books/lock.test.ts && npm run typecheck && npx eslint src/modules/books`
Expected: PASS, `closing.test.ts` unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books/closing.ts src/modules/books/closing-foreign.test.ts
git commit -m "feat: foreign money goes along purchase by purchase when books close (#111)"
```

---

### Task 7: The page of an account and the home page

**Files:**
- Modify: `src/modules/books/dashboard.ts`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Test: `src/modules/books/dashboard.test.ts`
- Test: `src/app/(app)/home.test.tsx`
- Test: `src/app/(app)/books/books.test.tsx`

**Interfaces:**
- Depends: 1, 3, 5
- Model: standard
- Consumes: `heldOn`, `foreignBalances`, `addForeignCash`, `buy`, `out` and `enterForeign` from Task 5; `foreign` of `ledgerOf` from Task 3; the texts from Task 1.
- Produces: each account of `dashboardOf(...).cash.accounts` with `foreign: { currency: string; amount: string } | null`.

- [ ] **Step 1: Write the failing tests**

Append to `src/modules/books/dashboard.test.ts` (import the helpers):

```ts
test('an account in another currency shows its foreign amount at the end of the period', async () => {
  await addForeignCash(taxpayer, keeper)
  await addForeignCash(taxpayer, keeper, { code: '1020', currency: 'AUD' })
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  await enterForeign(taxpayer, '2026-03-01', [out('1010', '40', '560000'), ['5000', 560000]])
  // After the 15 March of `TODAY`.
  await enterForeign(taxpayer, '2026-03-20', [out('1010', '10', '140000'), ['5000', 140000]])
  const { cash } = await dashboard()
  expect(cash.accounts.map(({ code, now, foreign }) => [code, now, foreign])).toEqual([
    ['1000', '-1400000.00', null],
    ['1010', '840000.00', { currency: 'USD', amount: '60.00' }],
    ['1020', '0.00', { currency: 'AUD', amount: '0.00' }],
    ['1100', '0.00', null],
  ])
})
```

Append to `src/app/(app)/home.test.tsx`:

```ts
test('the foreign amount stands under the name of its account', async () => {
  await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  expect(block(await home(), 'Cash and bank balances')).toContain('1010 Kas USD $100.00 IDR 1,400,000.00')
})
```

Append to `src/app/(app)/books/books.test.tsx`:

```ts
test('the page of an account in another currency lists its foreign amounts and every purchase still held', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  await enterForeign(taxpayer, '2026-02-10', [buy('1010', '100', '16000.5'), ['1000', -1600050]])
  await enterForeign(taxpayer, '2026-03-01', [out('1010', '150', '2200025'), ['5000', 2200025]])
  const textOf = (html: string) =>
    html
      .split(/<[^>]*>/)
      .join(' ')
      .replace(/\s+/g, ' ')
  const html = await account(usd)
  expect(html).toContain('Assets · Cash or bank · USD')
  const text = textOf(html)
  // 50 at 16,000.5 are 800,025.
  expect(text).toContain('Still held, each purchase at its own rate Bought on USD Rate Value')
  expect(text).toContain('2026-02-10 $50.00 16000.5 IDR 800,025.00 Total $50.00 IDR 800,025.00')
  expect(html.indexOf('Still held')).toBeLessThan(html.lastIndexOf('<table'))
  expect(text).toContain('-$150.00')
  const january = textOf(await account(usd, { to: '2026-01-31' }))
  expect(january).toContain('2026-01-05 $100.00 14000 IDR 1,400,000.00 Total $100.00 IDR 1,400,000.00')
  const cash = await account(await accountId(taxpayer, '1000'))
  for (const words of ['Still held', '· USD']) expect(cash).not.toContain(words)
  // An amount in dollars; a script of React holds a `$` of its own.
  expect(cash).not.toMatch(/\$\d/)
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/dashboard.test.ts "src/app/(app)/home.test.tsx" "src/app/(app)/books/books.test.tsx"`
Expected: FAIL, `foreign` is undefined and "Still held" is not on the page.

- [ ] **Step 3: Write the code**

`dashboard.ts`: before `accounts`, `const foreign = await foreignBalances(taxpayer, period.to)`; each account takes `currency` and gives

```ts
      /** What it holds in its own currency; null for one in the currency of the books. */
      foreign: currency ? { currency, amount: foreign.get(id) ?? '0.00' } : null,
```

`src/app/(app)/page.tsx`, `Balances`: `const locale = await getLocale()`, and in the cell of the name, after the link:

```tsx
              {foreign && (
                <div className="text-zinc-500 tabular-nums dark:text-zinc-400">
                  {amountFormat(locale, foreign.currency)(foreign.amount)}
                </div>
              )}
```

`accounts/[account]/page.tsx`: take `currency` from the account, `const purchases = await heldOn(account, period.to)`, `const showForeign = currency ? amountFormat(locale, currency) : null` and `const rateOf = numberFormat(locale)` (from `@/modules/assets/assets`). Behind "Cash or bank" show `{currency && ` · ${currency}`}`. The table of lines gets, after the credit, a column headed `{currency}` with `{showForeign && foreign && showForeign(foreign)}`, only when `showForeign` is set. Between the boxes and that table, in a component `Held` of the same file:

```tsx
/** What an account in another currency still holds, purchase by purchase, with its foreign balance. */
async function Held({ purchases, currency, show }: { purchases: Purchase[]; currency: string; show: Show }) {
  const t = await getTranslations('books')
  const locale = await getLocale()
  const showForeign = amountFormat(locale, currency)
  const rateOf = numberFormat(locale)

  return (
    <div className="space-y-2">
      <Subheading>{t('accounts.held')}</Subheading>
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader>{t('accounts.boughtOn')}</TableHeader>
            <TableHeader className="text-right">{currency}</TableHeader>
            <TableHeader className="text-right">{t('accounts.rate')}</TableHeader>
            <TableHeader className="text-right">{t('accounts.value')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {purchases.map(({ day, amount, rate, value }, index) => (
            <TableRow key={index}>
              <TableCell>{day}</TableCell>
              <TableCell className="text-right tabular-nums">{showForeign(amount)}</TableCell>
              <TableCell className="text-right tabular-nums">{rateOf(rate)}</TableCell>
              <TableCell className="text-right tabular-nums">{show(value)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="font-semibold">
            <TableCell>{t('report.total')}</TableCell>
            <TableCell className="text-right tabular-nums">
              {showForeign(sumOf(purchases.map(({ amount }) => amount)))}
            </TableCell>
            <TableCell />
            <TableCell className="text-right tabular-nums">
              {show(sumOf(purchases.map(({ value }) => value)))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  )
}
```

with `type Show = (amount: string) => string`. The page shows `{purchases && currency && <Held purchases={purchases} currency={currency} show={show} />}`.

- [ ] **Step 4: Run the tests, the types and the linter**

Run the command of Step 2, then `npm run typecheck && npx eslint "src/app/(app)" src/modules/books`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books/dashboard.ts src/modules/books/dashboard.test.ts "src/app/(app)"
git commit -m "feat: show foreign amounts and what is still held (#111)"
```

---

### Task 8: Each purchase on a row of its own in the tax file

**Files:**
- Modify: `src/modules/tax/figures.ts`
- Modify: `src/modules/tax/workbook.ts`
- Test: `src/modules/tax/figures.test.ts`
- Test: `src/modules/tax/workbook.test.ts`
- Test: `src/app/(app)/tax/tax.test.tsx`

**Interfaces:**
- Depends: 1, 5
- Model: standard
- Consumes: `heldOn` and the helpers for tests from Task 5; `column.boughtOn` and `column.rate` from Task 1.
- Produces: `AssetRow` of `of: 'cash'` with `purchase?: { day: string; amount: string; rate: string; currency: string }`.

- [ ] **Step 1: Write the failing tests**

Append to `src/modules/tax/figures.test.ts`:

```ts
const purchasesOf = ({ file }: Figures) =>
  file.assets.rows.flatMap((row) =>
    row.of !== 'asset' && row.purchase
      ? [[row.account.code, row.purchase.day, row.purchase.amount, row.purchase.rate, row.cost, row.amount]]
      : []
  )

test('foreign money is listed purchase by purchase at its own rate, as held at the end of the year', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2025-01-05', [buy('1010', '100', '14000'), ['3000', -1400000]])
  await enterForeign(taxpayer, '2025-02-10', [buy('1010', '100', '16000'), ['3000', -1600000]])
  await enterForeign(taxpayer, '2025-03-01', [out('1010', '100', '1400000'), ['5000', 1400000]])
  await enterForeign(taxpayer, '2025-04-01', [buy('1010', '5', '15000'), ['3000', -75000]])
  await enterForeign(taxpayer, '2026-01-10', [buy('1010', '1', '17000'), ['3000', -17000]])
  await enterForeign(taxpayer, '2026-01-11', [out('1010', '100', '1600000'), ['5000', 1600000]])
  const year = await of('2025')
  expect(purchasesOf(year)).toEqual([
    ['1010', '2025-02-10', '100.00', '16000', '1600000.00', '1600000.00'],
    ['1010', '2025-04-01', '5.00', '15000', '75000.00', '75000.00'],
  ])
  expect(year.file.assets.rows).toHaveLength(2)
  expect(year.file.assets.rows[0]).toMatchObject({ of: 'cash', purchase: { currency: 'USD' } })
  expect(year.file.assets.total).toBe('1675000.00')
  expect(purchasesOf(await of('2026')).map(([, day]) => day)).toEqual(['2025-04-01', '2026-01-10'])

  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const without = await of('2025')
  expect(without.file.assets.rows).toEqual([])
  expect(without.left).toMatchObject([{ id: usd, total: '1675000.00' }])
})

test('foreign money from a private account is listed with its day and rate, and nothing else of that account', async () => {
  const secret = await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  await addForeignCash(taxpayer, keeper)
  const actions = ['books.entry.create', 'books.entry.view', 'books.account.post', 'books.account.view']
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, actions)
  await signInAs(owner)
  await enterForeign(taxpayer, '2025-06-01', [buy('1900', '100', '14000', '2025-05-31'), ['3000', -1400000]])
  await enterForeign(taxpayer, '2025-07-01', [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  const { file } = await of('2025')
  expect(file.assets.rows).toMatchObject([
    { amount: '560000.00', purchase: { day: '2025-05-31', amount: '40.00', rate: '14000', currency: 'USD' } },
  ])
  expect(file.hidden).toBe(2)
  for (const word of [secret, 'Kas Siti', '1900']) expect(JSON.stringify(file)).not.toContain(word)
})
```

Append to `src/app/(app)/tax/tax.test.tsx`:

```ts
test('an archived account whose foreign money came from an entry the user may not open is on the page', async () => {
  await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  await addForeignCash(taxpayer, keeper)
  await give(owner, 'books.entry.create', 'books.entry.view', 'books.account.post', 'books.account.view')
  await signInAs(owner)
  await enterForeign(taxpayer, `${YEAR}-01-01`, [buy('1900', '100', '14000'), ['3000', -1400000]])
  await enterForeign(taxpayer, `${YEAR}-01-01`, [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  await archive(taxpayer, '1010')
  const html = await page()
  expect(accountsOn(html).map(([text]) => text)).toContainEqual(expect.stringContaining('1010 Kas USD'))
  expect((await fileOn(html)).content).toContain('1010 Kas USD')

  // Marked as not for tax it leaves the file, and stays on the page because of its line.
  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const marked = await page()
  expect(accountsOn(marked).map(([text]) => text)).toContainEqual(expect.stringContaining('1010 Kas USD'))
  expect((await fileOn(marked)).content).not.toContain('1010 Kas USD')
  expect(textOf(marked)).not.toContain('Kas Siti')
})
```

`src/modules/tax/workbook.test.ts`: the head of the sheet of assets has `'Bought on'` and `'Rate'` after `'Unit'`; in the row of the house two `null` stand after `'are'`; the note is `given(2).data[8][14]`. Add to the rows of "assets of each kind, and debts", after the first,

```ts
        {
          of: 'cash',
          account: account('1010', 'Kas USD', 'asset'),
          cost: '800000.00',
          amount: '800000.00',
          purchase: { day: '2025-02-10', amount: '50.00', rate: '16000.5', currency: 'USD' },
        },
```

which is read back as

```ts
    // The foreign amount is a number and has no total; the rate is a text, as other quantities are.
    ['1010 Kas USD', null, '2025', 800000, null, 800000, null, null, null, 50, 'USD', '2025-02-10', '16000.5'],
```

The slice and the index of the note move by one row; the total given to the test stays what the test says.

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/tax/figures.test.ts src/modules/tax/workbook.test.ts "src/app/(app)/tax/tax.test.tsx"`
Expected: FAIL, one row for the account and no new columns.

- [ ] **Step 3: Write the code**

`figures.ts`: 

```ts
/** A part of a purchase of foreign money that is still held. */
type HeldPurchase = { day: string; amount: string; rate: string; currency: string }
/**
 * A row of the assets: a cash account, or a purchase it still holds when it is in another currency; an asset; or what the
 * lines of an account give to no asset that is listed.
 */
export type AssetRow = { cost: string; amount: string } & (
  | { of: 'cash' | 'rest'; account: Named; purchase?: HeldPurchase }
  | ({ of: 'asset'; sold?: string } & NamedAsset)
)
```

In `figures`, before `rows`, and in place of the rows of `'cash'` there:

```ts
  const cash: AssetRow[] = []
  for (const account of onAssets.filter(({ is_cash }) => is_cash)) {
    const purchases = await heldOn(account, `${year}-12-31`)
    cash.push(
      ...(purchases
        ? purchases.map(({ value, ...purchase }) => ({
            of: 'cash' as const,
            account: named(account),
            cost: value,
            amount: value,
            purchase: { ...purchase, currency: account.currency! },
          }))
        : asRows('cash', standing([account], 'balance')))
    )
  }
```

`stands` moves below `cash` and is also true for an account that gives a purchase:

```ts
  /**
   * Whether an account of assets or debts still has a balance at the end of the year, or foreign money that is still held,
   * so that it is in the file.
   */
  const stands = ({ id, type }: Counted) =>
    ((type === 'asset' || type === 'liability') && (sums.get(id)?.balance ?? '0.00') !== '0.00') ||
    cash.some((row) => row.of === 'cash' && row.account.id === id)
```

The comment at `figures` gains: "What is still held of foreign money comes from every line on its account, as the page of the account shows it, also from entries the user may not open."

`workbook.ts`: the head has `tAssets('field.quantity')`, `tAssets('field.unit')`, `t('column.boughtOn')`, `t('column.rate')`, then country and notes. In `assetRow`:

```ts
    const purchase = row.of === 'asset' ? undefined : row.purchase
```

with `text(record?.year ?? purchase?.day.slice(0, 4))` for the year, `purchase ? amount(purchase.amount) : text(record?.quantity && inLocale(record.quantity))` for the quantity, `text(record?.unit ?? purchase?.currency)` for the unit, and `text(purchase?.day)` and `text(purchase && inLocale(purchase.rate))` after it.

- [ ] **Step 4: Run the tests, the types and the linter**

Run: `npm test -- src/modules/tax "src/app/(app)/tax" && npm run typecheck && npx eslint src/modules/tax "src/app/(app)/tax"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/tax "src/app/(app)/tax"
git commit -m "feat: the tax file lists every purchase of foreign money still held (#111)"
```

---

### Task 9: What the assistant is told and proposes

**Files:**
- Modify: `src/modules/assistant/tools.ts`
- Modify: `src/modules/assistant/proposals.ts`
- Modify: `src/modules/assistant/chat.ts`
- Test: `src/modules/assistant/tools.test.ts`
- Test: `src/modules/assistant/proposals.test.ts`

**Interfaces:**
- Depends: 1, 3, 5
- Model: standard
- Consumes: `Account.currency` from Task 1; `foreign` of `ledgerOf` from Task 3; `addForeignCash`, `buy`, `out` and `enterForeign` from Task 5.
- Produces: `currency` with each account of `list_accounts`, `foreign` with each line of `ledger`.

- [ ] **Step 1: Write the failing tests**

`tools.test.ts`: `kas` in "list_accounts leaves out…" gains `currency: null`; `line` in "ledger of a cash account…" gains `foreign: null`, and so does each line that another test of `ledger` compares whole. Append:

```ts
test('the currency of an account and the foreign amounts of its ledger are told, and nothing of a private account', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const secret = await addForeignCash(taxpayer, owner, { code: '1910', name: 'Kas Rahasia', isPrivate: true })
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  await enterForeign(taxpayer, '2026-03-01', [out('1010', '40', '560000'), ['5000', 560000]])
  const { accounts } = (await sentBy('list_accounts', { taxpayer })) as { accounts: { id: string }[] }
  expect(accounts.find(({ id }) => id === usd)).toMatchObject({ code: '1010', currency: 'USD' })
  const ledger = (await sentBy('ledger', { taxpayer, account: usd })) as { lines: object[] }
  expect(ledger.lines).toMatchObject([
    { debit: '1400000.00', foreign: '100.00', balance: '1400000.00' },
    { credit: '560000.00', foreign: '-40.00', balance: '840000.00' },
  ])
  for (const word of [secret, 'Kas Rahasia']) expect(JSON.stringify([accounts, ledger])).not.toContain(word)
})
```

`proposals.test.ts`:

```ts
test('an entry with an account in another currency is proposed without any amount', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const lines = [
    { account_code: ' 1010 ', credit: '50', memo: 'USD 50' },
    { account_code: '5000', debit: '50' },
    { account_code: '1000', debit: '0' },
  ]
  expect(await entry({ lines })).toMatchObject({
    sent: sent(2),
    proposal: {
      lines: [
        { ...blank, account: usd, memo: 'USD 50' },
        { ...blank, account: await accountId(taxpayer, '5000') },
        { ...blank, account: await accountId(taxpayer, '1000') },
      ],
      empty: true,
    },
  })

  // Seeing the account is enough, also without the right to post to it.
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.create', 'books.account.view'])
  await signInAs(other)
  expect(await entry({ lines: lines.slice(0, 1) })).toMatchObject({ sent: sent(2), proposal: { lines: [{ ...blank, memo: 'USD 50' }] } })
})

test('an account in another currency that the user may not see changes nothing', async () => {
  await addForeignCash(taxpayer, owner, { code: '1910', isPrivate: true })
  const answer = await entry({ lines: [{ account_code: '1910', credit: '50' }] })
  expect(answer).toMatchObject({ sent: sent(1), proposal: { lines: [{ ...blank, credit: '50.00' }] } })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/assistant/tools.test.ts src/modules/assistant/proposals.test.ts`
Expected: FAIL.

- [ ] **Step 3: Write the code**

`tools.ts`: `list_accounts` sends `currency` with each account, and `ledger` sends `foreign` with each line. The descriptions, each still one sentence that ends with its only full stop:

- `list_accounts`: `Lists the accounts of one taxpayer, each with its id, code, name, type and currency, which is null for the currency of the books; the input is the taxpayer.`
- `ledger`: `Lists the lines on one account, oldest first and 100 on a page, with the balance after each and how many entries are hidden from the user; debit, credit and balance are in the currency of the books, and foreign is the amount in the currency of the account, below zero for what goes out, or null; the input is the taxpayer, the account and, when wanted, the first and last day and the page.`
- `propose_entry`: `Shows the user the form of a new journal entry, filled in for them to check and save, and saves nothing itself; the input is the taxpayer, the lines and, when known, the date and the description; when a line is on an account in another currency, leave debit and credit out of every line and put the foreign amount into the memo.`

`proposals.ts`, `proposeEntry`:

```ts
  const foreign = new Set((await viewableAccounts(taxpayer)).flatMap(({ code, currency }) => (currency ? [code] : [])))
  // Its amounts would be taken for amounts in the currency of the books.
  const isForeign = lines.some(({ account_code }) => foreign.has(account_code?.trim() ?? ''))
  const readAmount = isForeign ? () => null : parseAmount
```

and `readAmount` in place of `parseAmount` for debit and credit (`viewableAccounts` from `@/modules/books/visible`).

`chat.ts`, after the line about files: `'In an entry with an account in another currency than the books, leave debit and credit out of every line and put the foreign amount into the memo, for a bank statement and a receipt too: the user fills in the rate.',`

- [ ] **Step 4: Run the tests, the types and the linter**

Run: `npm test -- src/modules/assistant && npm run typecheck && npx eslint src/modules/assistant`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/assistant
git commit -m "feat: the assistant knows accounts in another currency and fills in no amount there (#111)"
```

---

### Task 10: Foreign money in the journal form and on the page of an entry

**Files:**
- Modify: `src/modules/books/components/entry-form.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Create: `src/app/(app)/books/foreign-entry.test.tsx`
- Test: `src/modules/books/components/entry-form.test.tsx`

**Interfaces:**
- Depends: 1, 4, 5
- Model: most-capable
- Consumes: `fillIn`, `opened`, `changed`, `needsValue`, `noForeign`, `FormAccount` and `ForeignFields` from Task 4; `workOutEntry`, `WorkedOut`, `whatOf` and `foreign` of `entryOf` from Task 5; the texts from Task 1.
- Produces: `EntryForm` with `workOut: (previous: Answer | null, form: FormData) => Promise<WorkedOut>` and `accounts: FormAccount[]`; a stored line may have `foreign?: ForeignFields`.

- [ ] **Step 1: Write the failing tests**

`entry-form.test.tsx`: `account` becomes

```ts
const account = (id: string, code: string, name: string, currency: string | null = null) => ({
  id,
  code,
  name,
  archived: false,
  type: 'asset' as const,
  isCash: id !== 'land',
  currency,
})
```

both forms get `workOut={async () => ({ ok: true, values: [] })}`, and `render` and `renderNew` offer `account('usd', '1010', 'Dollars', 'USD')` too. Append:

```ts
/** The form for an entry with one line of foreign money, as its rows. */
async function renderForeign(foreign: ForeignFields, debit: string, credit: string) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <EntryForm
        action={async () => ({ ok: true })}
        workOut={async () => ({ ok: true, values: [] })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[account('usd', '1010', 'Dollars', 'USD'), account('cash', '1000', 'Cash')]}
        date="2026-03-01"
        entry={{
          id: 'the-entry',
          version: 1,
          cancelled: false,
          description: 'Contoh',
          lines: [
            { account: 'usd', debit, credit, memo: '', position: 0, foreign },
            { account: 'cash', debit: credit, credit: debit, memo: '', position: 1 },
          ],
        }}
      />
    </NextIntlClientProvider>
  )
  return html.replaceAll('\u00a0', ' ')
}
const sentForeign = (html: string) =>
  [...html.matchAll(/name="foreign" value="([^"]*)"/g)].map(([, value]) => value.replaceAll('&quot;', '"'))
const button = /<div([^>]*)><button[^>]*type="button"[^>]*>(?:<span[^>]*><\/span>)?Work out foreign money/

test('a purchase has a second row with its amount, its rate and its day, and its value is not typed', async () => {
  const foreign = { what: 'bought' as const, amount: '100.00', rate: '14000', day: '' }
  const html = await renderForeign(foreign, '1400000.00', '')
  const [line, more, cash, total, ...others] = rowsOf(html)
  expect(others).toEqual([])
  expect(line.match(/readOnly=""/g)).toHaveLength(2)
  expect(more).toMatch(/^<tr[^>]*><td colSpan="5"/)
  for (const text of ['Money in USD', 'Bought or received', 'Moved in from another account', 'Goes out'])
    expect(more).toContain(text)
  for (const label of ['Amount in USD', 'Rate, IDR for 1 USD', 'Day bought, empty for the date of the entry'])
    expect(more).toContain(label)
  expect(more).toContain('value="14000"')
  expect(cash).not.toContain('readOnly')
  expect(total).toContain('>Total<')
  expect(sentForeign(html)).toEqual([JSON.stringify(foreign), ''])
  // On the page and hidden: a button that left it would take the focus along.
  expect(html.match(button)![1]).toContain('hidden=""')
})

test.each(['moved', 'out'] as const)('money that is %s asks for its amount alone and shows the button', async (what) => {
  const foreign = { what, amount: '50.00', rate: '', day: '' }
  const html = await (what === 'out' ? renderForeign(foreign, '', '700000.00') : renderForeign(foreign, '700000.00', ''))
  const [line, more] = rowsOf(html)
  expect(line.match(/readOnly=""/g)).toHaveLength(2)
  expect(more).toContain('Amount in USD')
  for (const label of ['Rate, IDR', 'Day bought']) expect(more).not.toContain(label)
  expect(html.match(button)![1]).not.toContain('hidden')
})
```

`src/app/(app)/books/foreign-entry.test.tsx`, with the mocks, `beforeEach`, `render`, `newEntry` and `entryPage` as in `books.test.tsx`:

```tsx
const textOf = (html: string) =>
  html
    .split(/<[^>]*>/)
    .join(' ')
    .replace(/\s+/g, ' ')

test('the page of an entry shows the foreign amount, and of a purchase its rate and day, in every version', async () => {
  await addForeignCash(taxpayer, keeper)
  const bought = await enterForeign(taxpayer, '2026-01-05', [
    buy('1010', '100', '14000.5', '2026-01-02'),
    ['1000', -1400050],
  ])
  await cancelEntry(taxpayer, bought, 1)
  const html = await entryPage(bought)
  // The current version, and both in the history.
  expect(textOf(html).match(/1010 Kas USD \$100\.00 · Rate 14000\.5 · Bought on 2026-01-02/g)).toHaveLength(3)
  expect(html).toContain('value="2026-01-02"')

  const again = await enterForeign(taxpayer, '2026-02-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const sold = await enterForeign(taxpayer, '2026-03-05', [out('1010', '40', '560000'), ['5000', 560000]])
  expect(textOf(await entryPage(sold))).toContain('1010 Kas USD $40.00 ')
  expect(textOf(await entryPage(sold))).not.toContain('$40.00 · Rate')
  // Bought on the day of the entry: the field is empty, so that it follows a change of the date.
  const sent = (await entryPage(again)).match(/name="foreign" value="([^"]*)"/)![1].replaceAll('&quot;', '"')
  expect(JSON.parse(sent)).toEqual({ what: 'bought', amount: '100.00', rate: '14000', day: '' })
})

test('the form of a new entry offers the account to whoever may see it', async () => {
  await addForeignCash(taxpayer, keeper)
  expect(await newEntry()).toContain('>1010 Kas USD</option>')
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.create', 'books.account.post'])
  await signInAs(other)
  const html = await newEntry()
  expect(html).toContain('>1000 Cash</option>')
  expect(html).not.toContain('>1010 ')
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/components/entry-form.test.tsx "src/app/(app)/books/foreign-entry.test.tsx"`
Expected: FAIL, there is no second row and no button.

- [ ] **Step 3: Change `entry-form.tsx`**

Types: `accounts: FormAccount[]`; `workOut` beside `action`; `Line` gains `foreign: ForeignFields`, and `StoredLine` and the lines of `start` leave it out or have it optional. `newLine` gives `foreign: noForeign`. The lines of an entry start as `opened(<the lines of today, with foreign: line.foreign ?? noForeign>, accounts)`.

`change` goes through `changed`, so that a value follows what it rests on; `changeAccount` stays and calls `change`:

```ts
  const change = (key: number, change: Partial<Line & { unmade: AssetFieldValues }>) =>
    setLines((lines) => lines.map((line) => (line.key === key ? changed(line, change, accounts) : line)))
```

Both buttons send through the one `useFormAction`, so that the refusal of the last press is shown and an older one goes:

```ts
  /** Saves, or for the button of foreign money asks what it is worth and fills that in. */
  const send: FormAction = async (previous, sent) => {
    if (!sent.has(WORK_OUT)) return action(previous, sent)
    const answer = await workOut(previous, sent)
    if (answer.ok) {
      // What was changed while it worked is not written over: the button is pressed again.
      setLines((now) => (now === lines ? fillIn(now, answer.values, accounts, () => newLine(nextKey)) : now))
      setNextKey((key) => key + 1)
    }
    return answer
  }
  const { form, pending, refusal } = useFormAction(send)
```

with `/** Marks a form that the button for foreign money sent. */ const WORK_OUT = 'workOut'` beside `NEW`. `useFormAction` is called after `lines` is there.

A hidden field in the first cell of each line, beside the one for the asset; `currencyOf(account)` is the currency of the account with that id, or null:

```tsx
                  <input type="hidden" name="foreign" value={currencyOf(account) ? JSON.stringify(foreign) : ''} />
```

Debit and credit get `readOnly={currencyOf(account) !== null}`. After the row for the asset, for a line whose account has a currency (`own`):

```tsx
              {own && (
                <TableRow>
                  <TableCell colSpan={5}>
                    <div className={visiblePart}>
                      <div className="grid gap-4 sm:max-w-3xl sm:grid-cols-2">
                        <Field>
                          <Label>{t('line.foreign', { currency: own })}</Label>
                          <Select
                            value={foreign.what}
                            onChange={(event) => changeForeign({ what: event.target.value as What })}
                          >
                            {(['bought', 'moved', 'out'] as const).map((what) => (
                              <option key={what} value={what}>
                                {t(`line.${what}`)}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field>
                          <Label>{t('line.foreignAmount', { currency: own })}</Label>
                          <Input
                            inputMode="decimal"
                            autoComplete="off"
                            value={foreign.amount}
                            onChange={(event) => changeForeign({ amount: event.target.value })}
                          />
                        </Field>
                        {foreign.what === 'bought' && (
                          <>
                            <Field>
                              <Label>{t('line.rate', { books: currency, currency: own })}</Label>
                              <Input
                                inputMode="decimal"
                                autoComplete="off"
                                value={foreign.rate}
                                onChange={(event) => changeForeign({ rate: event.target.value })}
                              />
                            </Field>
                            <Field>
                              <Label>{t('line.boughtOn')}</Label>
                              <Input
                                type="date"
                                value={foreign.day}
                                onChange={(event) => changeForeign({ day: event.target.value })}
                              />
                            </Field>
                          </>
                        )}
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              )}
```

where `changeForeign = (typed: Partial<ForeignFields>) => change(key, { foreign: { ...foreign, ...typed } })`. These fields have no `name`: the hidden field sends them.

The buttons under the table:

```tsx
      <div className="flex flex-wrap gap-4">
        <Button type="button" outline onClick={add}>
          {t('entry.addLine')}
        </Button>
        {/* Hidden and not left out: a `PendingButton` that goes takes the focus from the field that is being changed. */}
        <div hidden={!lines.some((line) => needsValue(line, accounts))}>
          <PendingButton type="button" outline pending={pending} onClick={work}>
            {t('entry.workOut')}
          </PendingButton>
        </div>
      </div>
```

```ts
  // As `useFormAction` sends the form, but without asking the browser whether every field is filled in.
  const work = (event: MouseEvent<HTMLElement>) => {
    const sent = new FormData(event.currentTarget.closest('form')!)
    sent.set(WORK_OUT, '1')
    startTransition(() => form.action(sent))
  }
```

- [ ] **Step 4: Change the two pages**

Both give `workOut={workOutEntry}` and accounts with `type`, `isCash: is_cash` and `currency`. The page of an entry gives each line

```ts
                foreign: foreign
                  ? {
                      what: whatOf({ debit, rate: foreign.rate }),
                      amount: foreign.amount,
                      rate: foreign.rate ?? '',
                      // Empty, so that it follows a change of the date.
                      day: foreign.day === null || foreign.day === current.date ? '' : foreign.day,
                    }
                  : undefined,
```

and `Version` shows under the account of such a line (`rateOf = numberFormat(locale)` from `@/modules/assets/assets`, `tAccounts = await getTranslations('books.accounts')`):

```tsx
                {foreign && (
                  <div className="text-zinc-500 tabular-nums dark:text-zinc-400">
                    {[
                      amountFormat(locale, foreign.currency)(foreign.amount),
                      foreign.rate && `${tAccounts('rate')} ${rateOf(foreign.rate)}`,
                      foreign.day && `${tAccounts('boughtOn')} ${foreign.day}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
```

- [ ] **Step 5: Run the tests, the types and the linter**

Run the command of Step 2, then `npm test -- "src/app/(app)/books" src/modules/books/components && npm run typecheck && npx eslint src/modules/books "src/app/(app)/books"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/books/components "src/app/(app)/books"
git commit -m "feat: enter foreign money in the journal form (#111)"
```

---

### Task 11: The whole way in a browser, and the circuit

**Files:**
- Create: `tests/e2e/foreign-money.spec.ts`
- Modify: `docs/circuit/sectors/books.md`

**Interfaces:**
- Depends: 3, 5, 6, 7, 10
- Model: standard
- Consumes: the pages and the form as Task 3, Task 7 and Task 10 left them, and the closing of Task 6.
- Produces: nothing.

- [ ] **Step 1: Write the test**

`tests/e2e/foreign-money.spec.ts`. The texts are the Indonesian ones, as in `books.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user buys dollars twice, sells a part with the button and finds the gain and what is held', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Valuta')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Valuta')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Valuta' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Daftar akun' }).click()
  const books = new URL(page.url()).pathname.replace(/\/accounts.*/, '')

  const account = page.getByRole('form', { name: 'Tambah akun' })
  await account.getByLabel('Kode').fill('1010')
  await account.getByLabel('Nama').fill('Kas Dolar')
  await expect(account.getByLabel('Mata uang')).toHaveCount(0)
  await account.getByLabel('Kas atau bank').click()
  await account.getByLabel('Mata uang').fill('usd')
  await account.getByRole('button', { name: 'Tambah akun' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Kas Dolar' })).toContainText('USD')
  await expect(page.getByRole('row').filter({ hasText: '4900' })).toContainText('Laba selisih kurs')

  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  const button = entry.getByRole('button', { name: 'Hitung valuta asing' })
  const start = async (day: string, description: string) => {
    await page.goto(`${books}/entries/new`)
    await entry.getByLabel('Tanggal', { exact: true }).fill(day)
    await entry.getByLabel('Keterangan').fill(description)
    await lines.nth(0).getByLabel('Akun').selectOption({ label: '1010 Kas Dolar' })
  }
  const save = async () => {
    await entry.getByRole('button', { name: 'Simpan' }).click()
    await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  }

  for (const [day, rate, value] of [
    ['2026-01-05', '14000', '1400000.00'],
    ['2026-02-10', '16000', '1600000.00'],
  ]) {
    await start(day, 'Beli dolar')
    await entry.getByLabel('Jumlah dalam USD').fill('100')
    await entry.getByLabel('Kurs, IDR untuk 1 USD').fill(rate)
    await expect(lines.nth(0).getByLabel('Debit')).toHaveValue(value)
    await expect(button).toBeHidden()
    await lines.nth(1).getByLabel('Akun').selectOption({ label: '1000 Kas' })
    await lines.nth(1).getByLabel('Kredit').fill(value)
    await save()
  }

  await start('2026-03-01', 'Jual dolar')
  const what = entry.getByLabel('Uang dalam USD')
  await what.focus()
  await what.selectOption({ label: 'Keluar' })
  await expect(button).toBeVisible()
  // The button goes again, and the focus stays where the user works.
  await what.selectOption({ label: 'Dibeli atau diterima' })
  await expect(button).toBeHidden()
  await expect(what).toBeFocused()
  await what.selectOption({ label: 'Keluar' })
  await entry.getByLabel('Jumlah dalam USD').fill('150')
  await lines.nth(1).getByLabel('Akun').selectOption({ label: '1100 Bank' })
  await lines.nth(1).getByLabel('Debit').fill('2400000')

  // Saving without the button is refused, and pressing it takes the refusal away and saves nothing.
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(entry.getByText('Tekan "Hitung valuta asing".')).toBeVisible()
  await button.click()
  await expect(lines.nth(0).getByLabel('Kredit')).toHaveValue('2200000.00')
  await expect(entry.getByText('Tekan "Hitung valuta asing".')).toBeHidden()
  await expect(lines).toHaveCount(3)
  await expect(lines.nth(2).getByLabel('Akun').locator('option:checked')).toHaveText('4900 Laba selisih kurs')
  await expect(lines.nth(2).getByLabel('Kredit')).toHaveValue('200000.00')
  await expect(page).toHaveURL(/\/entries\/new$/)
  await save()

  await page.goto(`${books}/accounts`)
  await page.getByRole('link', { name: 'Kas Dolar' }).click()
  const held = page.getByRole('row').filter({ hasText: '2026-02-10' }).first()
  await expect(held).toContainText('16000')
  await expect(held).toContainText('50,00')
  await expect(held).toContainText('800.000,00')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Saldo kas dan bank' })).toContainText('50,00')
})
```

Look up the label of the block of balances in `messages/id/home.json` (`balances`), and correct the name of the region if it differs.

- [ ] **Step 2: Run it**

Run: `npm run test:e2e -- foreign-money.spec.ts books.spec.ts`
Expected: PASS. A failure is a defect of the form or of this test: say which, with the page's own text. The test may be corrected; a file outside this task is reported as NEEDS_CONTEXT.

- [ ] **Step 3: Correct the circuit**

In `docs/circuit/sectors/books.md` the line on `checkMoves` says that whoever stores lines calls it; a closing calls it for the new books alone. Write it as: "What is still held of foreign money is worked out from the lines by `purchases.ts` each time and stored nowhere. Whoever stores lines on such an account calls `checkMoves` under the lock before writing; a closing does so for the new books only, because it takes out of the old ones everything they hold. (#111)"

Run: `npx prettier --check docs tests/e2e`
Expected: no complaint. Whoever leads the race runs the check of the circuit after this task.

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/foreign-money.spec.ts docs/circuit/sectors/books.md
git commit -m "test: foreign money from the purchase to the home page (#111)"
```

---

## Sweep

What full-branch review #1 found and Amendment 2 of the spec (version 5) decided. Its text binds; every item was held against the code at d3695e4 and fits it.

### Task 12: A rate with a mark for thousands, and the value under the line

**Files:**
- Modify: `src/modules/books/money.ts`
- Modify: `src/modules/books/components/entry-form.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Modify: `messages/en/books.json`
- Modify: `messages/id/books.json`
- Modify: `messages/zh/books.json`
- Modify: `docs/circuit/sectors/books.md`
- Test: `src/modules/books/money.test.ts`
- Test: `src/modules/books/components/entry-form.test.tsx`
- Test: `src/app/(app)/books/foreign-entry.test.tsx`

**Interfaces:**
- Depends: 1, 5, 10
- Model: standard
- Consumes: `parseRate` of Task 1, the form of Task 10, `buy` and `enterForeign` of Task 5.
- Produces: `isUnclearRate(typed: string): boolean` and `rateField(rate: string): string` in `money.ts`; the row under a line of foreign money shows `accounts.value` and the value, which Task 16 looks for.

- [ ] **Step 1: Write the failing tests**

In `money.test.ts` (import `isUnclearRate` and `rateField` too):

```ts
test.each(['14.000', '14,000', ' 1.085 ', '1.000', '010.500', '999,999'])(
  '%j could have a mark for thousands and is no rate',
  (typed) => {
    expect(isUnclearRate(typed)).toBe(true)
    expect(parseRate(typed)).toBeNull()
  }
)

test.each([
  ['14000', '14000'],
  ['14000.5', '14000.5'],
  ['14000.125', '14000.125'],
  ['15.25', '15.25'],
  ['0.065', '0.065'],
  ['1.0850', '1.085'],
  ['14.0000', '14'],
])('%j can be read in one way only', (typed, rate) => {
  expect(isUnclearRate(typed)).toBe(false)
  expect(parseRate(typed)).toBe(rate)
})

test.each(['1.085', '14000', '14000.5', '0.065', '1.0855', '123.456'])(
  'the stored rate %s stands in a field so that it is read as the same',
  (rate) => {
    expect(parseRate(rateField(rate))).toBe(rate)
  }
)
test('only an unclear rate gets one more zero', () => {
  expect(['1.085', '14000.5', '0.065'].map(rateField)).toEqual(['1.0850', '14000.5', '0.065'])
})
```

In `entry-form.test.tsx`, after the test of `moved` and `out`:

```tsx
test('a rate that could have a mark for thousands is answered at once with how to write it', async () => {
  const foreign = { what: 'bought' as const, amount: '100.00', day: '' }
  const says = async (rate: string) => rowsOf(await renderForeign({ ...foreign, rate }, '', ''))[1]
  expect(await says('14.000')).toContain(
    'Write 14000, without a mark for thousands. If you mean decimals, write 14.0000.'
  )
  expect(await says('1,085')).toContain('write 1,0850.')
  for (const clear of ['14000', '14.0000', '']) expect(await says(clear)).not.toContain('mark for thousands')
})

test('the value of a line of foreign money stands in the row under it as soon as there is one', async () => {
  const rowUnder = async (...line: Parameters<typeof renderForeign>) =>
    rowsOf(await renderForeign(...line))[1].replace(/<[^>]*>/g, '')
  const bought = { what: 'bought' as const, amount: '100.00', rate: '14000', day: '' }
  expect(await rowUnder(bought, '1400000.00', '')).toContain('Value IDR 1,400,000.00')
  const out = { what: 'out' as const, amount: '50.00', rate: '', day: '' }
  expect(await rowUnder(out, '', '700000.00')).toContain('Value IDR 700,000.00')
  expect(await rowUnder(out, '', '')).not.toContain('Value')
})
```

In `foreign-entry.test.tsx` (import `saveEntry` and `foreignFields` too):

```tsx
test('an entry whose rate has three decimals is opened and saved unchanged', async () => {
  await addForeignCash(taxpayer, keeper)
  const lines = [buy('1010', '100', '1.0850'), ['1000', -108.5]] as Parameters<typeof foreignFields>[2]
  const entry = await enterForeign(taxpayer, '2026-01-05', lines)
  const sent = (await entryPage(entry)).match(/name="foreign" value="([^"]*)"/)![1].replaceAll('&quot;', '"')
  expect(JSON.parse(sent)).toMatchObject({ rate: '1.0850' })
  const fields = await foreignFields(taxpayer, '2026-01-05', lines, { entry, version: 1 })
  const save = (foreign: Record<string, unknown>, version: number) =>
    saveEntry({ ...fields, version, lines: [{ ...fields.lines[0], foreign }, fields.lines[1]] })
  expect(await save(JSON.parse(sent), 1)).toMatchObject({ ok: true })
  expect(await save({ ...JSON.parse(sent), rate: '1.085' }, 2)).toEqual({ ok: false, error: 'entry.foreignInvalid' })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/money.test.ts src/modules/books/components/entry-form.test.tsx "src/app/(app)/books/foreign-entry.test.tsx"`
Expected: FAIL, `isUnclearRate` is not exported; the texts are missing; the field holds `1.085`.

- [ ] **Step 3: Read the rate**

In `money.ts`, before `parseRate`:

```ts
/** Whether a rate could be meant with a mark for thousands: 14.000 is fourteen thousand to one and fourteen to another. */
export function isUnclearRate(typed: string): boolean {
  const [, whole] = /^(\d{1,3})[.,]\d{3}$/.exec(typed.trim()) ?? []
  return whole !== undefined && /[1-9]/.test(whole)
}

/** A stored rate for a field: it comes without zeros at its end, so one that would not be read again gets one. */
export const rateField = (rate: string) => (isUnclearRate(rate) ? `${rate}0` : rate)
```

`parseRate` answers null first when `isUnclearRate(typed)`; say so in its comment: "Null when it is none, or when it could be meant with a mark for thousands."

- [ ] **Step 4: Show it in the form**

In `books.json`, in `line` after `rate`, the key `rateUnclear`:

- en: `Write {whole}, without a mark for thousands. If you mean decimals, write {decimals}.`
- id: `Tulis {whole}, tanpa tanda ribuan. Jika yang dimaksud desimal, tulis {decimals}.`
- zh: `请写 {whole}，不加千位分隔符。如为小数，请写 {decimals}。`

In `entry-form.tsx` import `ErrorMessage` from the fieldset of the kit and `isUnclearRate` from `../money`. The field of the rate:

```tsx
<Field>
  <Label>{t('line.rate', { books: currency, currency: own })}</Label>
  <Input
    inputMode="decimal"
    autoComplete="off"
    invalid={isUnclearRate(foreign.rate)}
    value={foreign.rate}
    onChange={(event) => changeForeign({ rate: event.target.value })}
  />
  {isUnclearRate(foreign.rate) && (
    <ErrorMessage>
      {t('line.rateUnclear', {
        whole: foreign.rate.trim().replace(/[.,]/, ''),
        decimals: `${foreign.rate.trim()}0`,
      })}
    </ErrorMessage>
  )}
</Field>
```

After the grid of these fields, inside the same `visiblePart` box:

```tsx
{/* Debit and credit are out of sight on a phone, and there this is all that shows that the button worked. */}
{(debit || credit) && (
  <Text className="mt-4">
    {t('accounts.value')} <Strong>{show(debit || credit)}</Strong>
  </Text>
)}
```

In the page of an entry the form gets `rate: foreign.rate ? rateField(foreign.rate) : ''`. The versions above it go on showing the stored rate.

- [ ] **Step 5: The circuit**

In the rulings of `docs/circuit/sectors/books.md`, after the line "Foreign money keeps the rate of the day":

`- A rate that could be read with a mark for thousands, like 14.000, is refused, and the form says how to write it: 14000, or 14.0000. (ruled 2026-12-31, #111)`

- [ ] **Step 6: Run the tests**

Run: `npm test -- src/modules/books "src/app/(app)/books" src/i18n`
Expected: PASS. Then `npm run typecheck`, `npx eslint` and `npx prettier --check` on the changed files.

- [ ] **Step 7: Commit**

```bash
git add src/modules/books messages docs/circuit "src/app/(app)/books"
git commit -m "fix: a rate like 14.000 is refused with how to write it, and the value stands under its line (#111)"
```

### Task 13: What the button counts as its own, and an amount that cannot be read

**Files:**
- Modify: `src/modules/books/fill-in.ts`
- Test: `src/modules/books/fill-in.test.ts`

**Interfaces:**
- Depends: 4
- Model: standard
- Consumes: `opened`, `fillIn` and `needsValue` of Task 4.
- Produces: the same functions, with two rules corrected.

- [ ] **Step 1: Write the failing tests**

In `fill-in.test.ts`:

```ts
test('a fee in an opened sale is not the button’s, and the difference is the gain', () => {
  const stored = [out('100', '1400000.00'), line('1100', '1390000.00'), line('5000', '10000.00')]
  const sale = opened(stored, accounts)
  expect(sale).toEqual(stored)
  const [usd, bank, fee] = sale
  expect(shown(press([usd, { ...bank, debit: '1450000' }, fee], '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1450000', ''],
    ['5000', '10000.00', ''],
    ['4900', '', '60000.00'],
  ])
  // The same beside a loan that is paid back.
  const loan = [out('100', '1400000.00'), line('2000', '1390000.00'), line('5000', '10000.00')]
  expect(opened(loan, accounts)).toEqual(loan)
  // With foreign money alone beside it, the expense is what the button filled in.
  const two = [out('10', '140000.00'), { ...out('5', '70000.00'), account: '1011' }, line('5000', '210000.00')]
  expect(opened(two, accounts)[2].put).toBe('210000.00')
})

test('nothing more is filled in while an amount cannot be read, and what was filled in is taken back', () => {
  const sold = [out('100'), line('1100', '1.500.000')]
  expect(shown(press(sold, '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1.500.000', ''],
  ])
  expect(shown(press([out('100'), line('5000'), line('2000', 'x')], '1400000.00'))[1]).toEqual(['5000', '', ''])
  const [usd, bank, gain] = press([out('100'), line('1100', '1500000')], '1400000.00')
  expect(gain).toMatchObject({ account: '4900', credit: '100000.00' })
  expect(shown(press([usd, { ...bank, debit: '1.500.000' }, gain], '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1.500.000', ''],
  ])
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/modules/books/fill-in.test.ts`
Expected: FAIL: the fee is marked with `put`; a line on 5900 with 1,400,000 is added.

- [ ] **Step 3: Correct the rules**

In `opened` the last statement, after `expenses`:

```ts
  // Where the person typed another amount too, a fee is a fee.
  const isFilled = expenses.length === 1 && lines.every((line) => line === expenses[0] || needsValue(line, accounts))
  return isFilled ? lines.map((line) => (line === expenses[0] ? { ...line, put: amountOf(line) } : line)) : lines
```

In `fillIn`, right after `others`:

```ts
  const isUnread = (typed: string) => typed.trim() !== '' && parseAmount(typed) === null
  if (others.some(({ debit, credit }) => isUnread(debit) || isUnread(credit))) return others
```

and in its comment: "A cash account without an amount stops it: only the person knows what the bank received; so does an amount that cannot be read, which would count as nothing." `?? '0'` in `total` stays for the empty side.

- [ ] **Step 4: Run the tests**

Run: `npm test -- src/modules/books/fill-in.test.ts src/modules/books/components/entry-form.test.tsx`
Expected: PASS, with no test of today changed. Then `npm run typecheck` and `npx eslint` on both files.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books/fill-in.ts src/modules/books/fill-in.test.ts
git commit -m "fix: the button leaves a fee alone and books nothing while an amount cannot be read (#111)"
```

### Task 14: The total of a foreign account that is not for tax

**Files:**
- Modify: `src/modules/tax/figures.ts`
- Test: `src/modules/tax/figures.test.ts`

**Interfaces:**
- Depends: 8
- Model: standard
- Consumes: `heldOn` of Task 5, the rows of Task 8.
- Produces: `left[].total` and `accounts[].stands` of an account in another currency come from what is held on 31 December.

- [ ] **Step 1: Write the failing test**

In `figures.test.ts`, at the end of the test "foreign money from a private account is listed with its day and rate, and nothing else of that account" (name the id of `1010` there: `const usd = await addForeignCash(taxpayer, keeper)`):

```ts
  // Marked as not for tax it is left out with the same value, though the user may open no entry on it.
  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const marked = await of('2025')
  expect(marked.file.assets.rows).toEqual([])
  expect(marked.left).toMatchObject([{ id: usd, total: '560000.00' }])
  expect(marked.accounts.find(({ account }) => account.id === usd)?.stands).toBe(true)
  const before = await of('2024')
  expect(before.left).toMatchObject([{ id: usd, total: '0.00' }])
  expect(before.accounts.find(({ account }) => account.id === usd)?.stands).toBe(false)
  for (const word of [secret, 'Kas Siti', '"1900"']) expect(JSON.stringify(marked)).not.toContain(word)
```

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/tax/figures.test.ts`
Expected: FAIL, the total is `0.00`.

- [ ] **Step 3: Take both from what is held**

In `figures`, before `cash` is filled, one map for every account in another currency, also one that does not count:

```ts
  /** What each account in another currency holds at the end of the year. */
  const held = new Map<string, Purchase[]>()
  for (const account of accounts.filter(({ currency }) => currency))
    held.set(account.id, (await heldOn(account, `${year}-12-31`)) ?? [])
```

`Purchase` comes as a type from `purchases.ts`. The rows of `cash` read `held.get(account.id)` in place of asking `heldOn`, and so need no loop with `await`: a `flatMap` over the cash accounts that count. `stands` becomes:

```ts
  /**
   * Whether an account of assets or debts still has a balance at the end of the year, or for one in another currency
   * whether it still holds foreign money.
   */
  const stands = ({ id, type }: Counted) =>
    held.has(id)
      ? held.get(id)!.length > 0
      : (type === 'asset' || type === 'liability') && (sums.get(id)?.balance ?? '0.00') !== '0.00'
```

`leftOutOf(accounts, sums, held, zone)` gives as `total` `sumOf(purchases.map(({ value }) => value))` for an account that is in `held`, and what it gives today for any other. Its comment and the one of `figures` say that the total of an account in another currency is what it holds on 31 December, from every line on it. The permission stays where it is: `accounts` are those the user may view, and `heldOn` asks again.

- [ ] **Step 4: Run the tests**

Run: `npm test -- src/modules/tax "src/app/(app)/tax"`
Expected: PASS, with no figure of a test of today changed. Then `npm run typecheck` and `npx eslint` on both files.

- [ ] **Step 5: Commit**

```bash
git add src/modules/tax/figures.ts src/modules/tax/figures.test.ts
git commit -m "fix: a foreign account that is not for tax is left out with the value it holds (#111)"
```

### Task 15: The assistant sees the foreign amount of a line

**Files:**
- Modify: `src/modules/assistant/tools.ts`
- Test: `src/modules/assistant/tools.test.ts`

**Interfaces:**
- Depends: 9
- Model: standard
- Consumes: the `foreign` of a line as `entryOf` gives it: `{ currency, amount, rate, day }` with the amount never below zero, or null.
- Produces: nothing.

- [ ] **Step 1: Write the failing test**

In `tools.test.ts`, in the test of the currency of an account and its ledger, before the last `for` (keep the id of the second entry as `const sold = await enterForeign(…)`):

```ts
  const entry = (await sentBy('entry', { taxpayer, entry: sold })) as { lines: object[] }
  expect(entry.lines).toEqual([
    { code: '1010', name: 'Kas USD', debit: '0.00', credit: '560000.00', foreign: '-40.00', memo: null },
    { code: '5000', name: expect.any(String), debit: '560000.00', credit: '0.00', foreign: null, memo: null },
  ])
  const purchase = (await sentBy('entry', { taxpayer, entry: bought })) as { lines: object[] }
  expect(purchase.lines[0]).toMatchObject({ debit: '1400000.00', foreign: '100.00' })
  expect(JSON.stringify(purchase)).not.toContain('14000"')
```

with the id of the first entry as `bought`. The test "entry gives the lines as they stand" gets `foreign: null` in its `line`.

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/assistant/tools.test.ts`
Expected: FAIL, `foreign` is missing.

- [ ] **Step 3: Send it**

In the tool `entry`:

```ts
          lines: lines.map(({ code, name, debit, credit, foreign, memo }) => ({
            code,
            name,
            debit,
            credit,
            // As in the ledger: below zero for what goes out.
            foreign: foreign && (debit === '0.00' ? `-${foreign.amount}` : foreign.amount),
            memo,
          })),
```

Its description: `Gives one journal entry as it stands now, with the account, debit, credit, foreign and memo of each line; debit and credit are in the currency of the books, and foreign is the amount in the currency of the account, below zero for what goes out, or null; the input is the taxpayer and the entry.`

- [ ] **Step 4: Run the tests**

Run: `npm test -- src/modules/assistant`
Expected: PASS. Then `npm run typecheck` and `npx eslint` on both files.

- [ ] **Step 5: Commit**

```bash
git add src/modules/assistant/tools.ts src/modules/assistant/tools.test.ts
git commit -m "fix: the assistant's tool for an entry tells the foreign amount of a line (#111)"
```

### Task 16: Foreign money on a phone

**Files:**
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/modules/books/components/entry-form.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `src/app/(app)/home.test.tsx`
- Test: `tests/e2e/foreign-money.spec.ts`

**Interfaces:**
- Depends: 7, 11, 12, 13
- Model: standard
- Consumes: the row under a line with `accounts.value` of Task 12.
- Produces: nothing.

- [ ] **Step 1: Write the failing tests**

In `foreign-money.spec.ts`, after the last `worked(…)` and before `save()`:

```ts
  // On a phone debit and credit are out of sight, and the value stands under the line without scrolling sideways.
  await page.setViewportSize({ width: 390, height: 844 })
  const value = entry.getByText('Rp 2.200.000,00', { exact: true })
  await value.scrollIntoViewIfNeeded()
  await expect(value).toBeInViewport({ ratio: 1 })
  const scrolled = await value.evaluate((shown) => {
    let box = shown.parentElement!
    while (getComputedStyle(box).overflowX === 'visible') box = box.parentElement!
    return box.scrollLeft
  })
  expect(scrolled).toBe(0)
  await page.setViewportSize({ width: 1280, height: 720 })
```

The list of purchases is checked with a large one too, because the small figures fit where it does not. Buy 100000 dollars at 16000 on 2026-03-02 (1600000000.00) after the sale, in the way of the two purchases, with `1000 Kas` in credit: make the body of that loop a function `buy(day, amount, rate, value)` and call it three times. `button` is hidden then, as for the others. The balance on the home page is then 100.050,00: correct its expectation. After the row `held` was checked on the page of the account:

```ts
  await page.setViewportSize({ width: 390, height: 844 })
  // Every value ends inside the box: the table has nothing to scroll to.
  const hiddenWidth = await held.evaluate((row) => {
    let box = row.parentElement!
    while (getComputedStyle(box).overflowX === 'visible') box = box.parentElement!
    return box.scrollWidth - box.clientWidth
  })
  expect(hiddenWidth).toBeLessThanOrEqual(0)
  await expect(page.getByText('Rp 1.600.000.000,00').first()).toBeInViewport({ ratio: 1 })
  await expect(held.getByText('Kurs 16000')).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(held.getByText('Kurs 16000')).toBeHidden()
```

If the large value is below the fold, scroll it into view first. In `books.test.tsx` the page is text without styles, so the day and the rate are in it twice: in their columns, and under the amount as `<day> Rate <rate>`. The expectations become `2026-02-10 $50.00 2026-02-10 Rate 16000.5 16000.5 IDR 800,025.00 Total Total $50.00 IDR 800,025.00` and `2026-01-05 $100.00 2026-01-05 Rate 14000 14000 IDR 1,400,000.00 Total Total $100.00 IDR 1,400,000.00`. In `home.test.tsx`, in the test of the foreign amount:

```ts
  expect(await home()).toMatch(/<div class="text-xs[^"]*">\$100\.00<\/div>/)
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- "src/app/(app)/books/books.test.tsx" "src/app/(app)/home.test.tsx"` and `npm run test:e2e -- foreign-money.spec.ts`
Expected: FAIL: no rate under the amount, no `text-xs`, and the box of the purchases is wider than the screen.

- [ ] **Step 3: Correct the pages**

In `Held` the columns of the day and of the rate are not shown on a narrow screen: their headers and cells, those of the total too, get `max-sm:hidden`. The rate alone is not enough: with 100,000 dollars the value would still be cut off. Both stand under the foreign amount there:

```tsx
<TableCell className="text-right tabular-nums">
  {showForeign(amount)}
  <div className="text-zinc-500 sm:hidden dark:text-zinc-400">
    <div>{day}</div>
    <div>
      {t('accounts.rate')} {rateOf(rate)}
    </div>
  </div>
</TableCell>
```

The cell of the total in the foreign currency says what it is where the first column is gone, before its amount: `<div className="sm:hidden">{t('report.total')}</div>`.

In `entry-form.tsx` the box `visiblePart` gets `whitespace-normal`: the table keeps its cells on one line, and the message about a rate would run out of sight on a phone. (Ruled during the task.)

On the home page the foreign amount under the name gets `text-xs` in its classes, first.

- [ ] **Step 4: Run the tests**

Run: `npm test -- "src/app/(app)/books" "src/app/(app)/home.test.tsx"` and `npm run test:e2e -- foreign-money.spec.ts books.spec.ts`
Expected: PASS. Then `npm run typecheck`, `npx eslint` and `npx prettier --check` on the changed files.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(app)" tests/e2e/foreign-money.spec.ts
git commit -m "fix: on a phone the value of foreign money is in sight and read as it is (#111)"
```
