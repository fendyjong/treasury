# An Overview of Boxes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Above each report and each list that has amounts stand two to four boxes with its key figures, each beside last year's figure for the same period and the change in percent.

**Architecture:** One component without state, `StatBoxes`, draws boxes whose strings come in ready. `compare.ts` moves a period one year back and turns two figures into a box. Each page asks its own function a second time with the moved period and hands both answers over.

**Tech Stack:** Next.js server components, Tailwind, next-intl, Kysely on Postgres, Vitest, Playwright. No new dependency.

**Spec:** https://github.com/fendyjong/treasury/issues/46#issuecomment-8217177784 (version 4, amendments 1 and 2 included)

## Global Constraints

- Spec check: 3 mismatches the code settles, 3 decisions, at 6eccb1f
- Spec mismatch: the spec says `* 1000000n`; the code has the target ES2017, which refuses a BigInt literal, and writes `BigInt(100)` (tsconfig.json:21, src/modules/books/money.ts:10); the plan follows the code.
- Spec mismatch: the spec says net worth is `asset.total` less `liability.total` and lists no edit of `reports.ts`; the code has that subtraction, `minus`, unexported there (src/modules/books/reports.ts:35); the plan follows the code and exports it.
- Spec mismatch: the spec has the note `stat.hiddenBefore` on every page and lists no edit of `notes.tsx`; the code has the same kind of note, `Hidden`, there (src/components/ui/notes.tsx:14); the plan follows the code and puts `HiddenBefore` beside it.
- Spec decision: the columns. The spec fixes `lg:grid-cols-3` and `lg:grid-cols-4`. At 1024 px the frame leaves 680 px beside the sidebar, so one of four boxes is about 158 px wide, about 124 px inside its padding, and one of three about 216 px, 182 px inside. `Rp 286.000.000,00` at 20 px semibold is 175 to 213 px wide, by the font of the device, and it has no place to break: it runs out of the box, or breaks inside the number. Options: (a) as many columns as fit, each at least 15rem, `grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]`, which gives one column on a phone, two at 1024 px, and three or four at full width; (b) the spec's classes, with the value small enough to fit, about 12 px; (c) the spec's classes, with four columns only from `xl`, which still leaves three too narrow at 1024 px. The racer recommends (a). — decided: (a); the value keeps its size; the browser test also looks at 1024 px (brainstormer, from the spec's "nothing runs off the page"; amendment 1, v3)
- Spec decision: the shade of the change. The spec fixes `text-emerald-600` and `text-rose-600` on white. There emerald 600 has a contrast of 3.67 to 1, below the 4.5 to 1 that small text needs; rose 600 has 4.51; the kit's own badge uses the shade 700 of both. Options: (a) `text-emerald-700 dark:text-emerald-500` and `text-rose-700 dark:text-rose-500`; (b) the spec's shades. The racer recommends (a). — decided: (a) (brainstormer, from the owner's choice of jade and rose, whose shade is technical; amendment 1, v3)
- Spec decision: the columns once more. Amendment 1 says a long amount never runs out of its box or breaks inside the number. Measured in Chromium with its classes, the value at 20 px and 16 px of padding, that does not hold at full width: a report is 768 px wide (`max-w-3xl`), three boxes of 245 px have 211 px inside, and there `Rp 286.000.000,00` breaks with a wide system font, `-Rp 9.999.999.999.999,99` with any; four boxes on an account's page break from `Rp 1.286.000.000,00` on. Options: (a) boxes that wrap by their content, `flex flex-wrap gap-4` with each box `max-w-full flex-[1_1_15rem]`: still at least 15rem each and as many as fit, but never narrower than its own amount, so a wide amount moves the last box to the next row, where it fills the row; the look at 375 px and at 1024 px is that of amendment 1, and small amounts stand three or four in a row at full width; (b) amendment 1's grid with a minimum of 20rem, which always gives a report two boxes and one below, and an account's page three and one; (c) amendment 1's grid with a smaller value. The racer recommends (a), measured the same way: no amount up to `Rp 1.286.000.000,00` breaks at any of the widths. — decided: (a) (brainstormer, from amendment 1's own reason; amendment 2, v4)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports. No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- These boxes show figures of money. The expected numbers in the tests are worked out by hand from the spec's rules, never taken from what the code returns. When a test and the code differ, work the number out again from the spec; never change the number to what came out.
- An amount is text with a dot, compared as whole hundredths (`toHundredths`), never as a floating-point number. A percent is a number, made only for showing.
- Figures rest only on what the signed-in user may see. A new function that reads figures asks the permission itself and answers `null` without it.
- Better is jade (`emerald`), worse is rose, never by colour alone: a hidden word follows for screen readers. A figure that is neither has no colour.
- Boxes stand directly under the period form (the year form on the asset list), `HiddenBefore` directly under the boxes, then what the page has today. They show whenever the user may see the list, also when it is empty. Nobody else gets a box.
- Last year is the same days one year earlier; 29 February becomes 28 February. Without a first or a last day, or when a moved day is no day, there is no comparison.
- No API and no route. No component holds a literal screen text. No hex colour. No new dependency.
- The files under `docs/circuit/` and `prototype/` are not edited: they already say what this plan builds.
- Comments say only why, in one line, in the plain English of the files around them.

**While a lap runs:** a driver runs only the commands its task names, never `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`. `npx prettier --write <file>` puts imports and classes in the project's order.

**How a task proves its tests:** where a test passes at its first run, break the code as the task says, quote the failure, and undo the break with `git checkout -- <file>` after committing.

**For the racer, not for a driver** (the director's orders): push early and open a draft pull request; look at every one of the six pages at 375, 1024 and 1440 px, with amounts of hundreds of millions and of billions, before review #1; ask the director for the landing order before the last full review; when `main` moves, merge it in, never rebase, and keep both sides of the tests that #63 changes; run `scan-public.sh` before every push and every public text.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | disjoint files; neither depends on anything |
| 2 | 3, 4 | both use tasks 1 and 2; disjoint pages and tests |
| 3 | 5 | the sweep after review #1 |

---

### Task 1: The boxes, the comparison and the screen text

**Files:**
- Create: `src/components/ui/stat-boxes.tsx`
- Create: `src/modules/books/compare.ts`
- Modify: `src/components/ui/notes.tsx`
- Modify: `src/modules/books/today.ts`
- Modify: `messages/id/books.json`
- Modify: `messages/en/books.json`
- Modify: `messages/zh/books.json`
- Modify: `.prettierignore`
- Test: `src/components/ui/stat-boxes.test.tsx`
- Test: `src/modules/books/compare.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing from another task.
- Produces: `StatBoxes({ stats: Stat[] })` and `type Stat` in `@/components/ui/stat-boxes`; `HiddenBefore({ count: number })` in `@/components/ui/notes`; `yearBefore(day: string): string` in `today.ts`; in `compare.ts` `type Figure = { label: string; now: string; before?: string; good?: 'up' | 'down' }`, `periodBefore(period: Period): { from: string; to: string } | null`, `ratioOf(now: string, before: string): number | null`, `statOf(figure: Figure, show: (amount: string) => string, percent: (ratio: number) => string): Stat`, `percentFormat(locale: string): (ratio: number) => string`, `countFormat(locale: string): (count: string) => string`; the texts `books.stat.*`.

- [ ] **Step 1: Add the screen text**

In each `messages/<language>/books.json` add a last top-level key `stat`, after `line`:

`messages/id/books.json`:

```json
  "stat": {
    "before": "Tahun lalu {amount}",
    "better": "lebih baik",
    "worse": "lebih buruk",
    "hiddenBefore": "{count} entri pada periode tahun lalu tidak ditampilkan karena akun yang tidak boleh Anda lihat.",
    "owned": "Yang dimiliki",
    "owed": "Yang terutang",
    "netWorth": "Kekayaan bersih",
    "entries": "Jumlah entri",
    "entered": "Total yang dicatat",
    "balanceStart": "Saldo awal",
    "added": "Bertambah",
    "takenOff": "Berkurang",
    "balanceEnd": "Saldo akhir",
    "assets": "Jumlah aset",
    "atCost": "Harga perolehan"
  }
```

`messages/en/books.json`:

```json
  "stat": {
    "before": "Last year {amount}",
    "better": "better",
    "worse": "worse",
    "hiddenBefore": "{count, plural, one {# entry} other {# entries}} of last year's period {count, plural, one {is} other {are}} not shown because of an account you may not see.",
    "owned": "Owned",
    "owed": "Owed",
    "netWorth": "Net worth",
    "entries": "Entries",
    "entered": "Total entered",
    "balanceStart": "Balance at the start",
    "added": "Added",
    "takenOff": "Taken off",
    "balanceEnd": "Balance at the end",
    "assets": "Assets",
    "atCost": "At cost"
  }
```

`messages/zh/books.json`:

```json
  "stat": {
    "before": "去年 {amount}",
    "better": "好转",
    "worse": "变差",
    "hiddenBefore": "去年同期有 {count} 笔分录因涉及您无权查看的科目而未显示。",
    "owned": "拥有",
    "owed": "欠款",
    "netWorth": "净资产",
    "entries": "分录数",
    "entered": "入账合计",
    "balanceStart": "期初余额",
    "added": "增加",
    "takenOff": "减少",
    "balanceEnd": "期末余额",
    "assets": "资产数",
    "atCost": "取得成本"
  }
```

- [ ] **Step 2: Write the failing tests**

`src/modules/books/compare.test.ts`:

```ts
import { expect, test } from 'vitest'
import { countFormat, percentFormat, periodBefore, ratioOf, statOf } from './compare'
import { yearBefore } from './today'

test.each([
  ['2026-03-01', '2025-03-01'],
  ['2028-02-29', '2027-02-28'],
  ['2029-02-28', '2028-02-28'],
  ['1000-01-01', '0999-01-01'],
])('a year before %s is %s', (day, before) => {
  expect(yearBefore(day)).toBe(before)
})

test('a period moves as a whole, and not without a first or a last day or before the year 1', () => {
  expect(periodBefore({ from: '2026-01-01', to: '2026-11-30' })).toEqual({ from: '2025-01-01', to: '2025-11-30' })
  expect(periodBefore({ from: '2026-01-01' })).toBeNull()
  expect(periodBefore({ to: '2026-01-01' })).toBeNull()
  expect(periodBefore({ from: '0001-01-01', to: '2026-01-01' })).toBeNull()
})

test.each([
  ['a rise', '250.00', '200.00', 0.25],
  ['a fall', '60.00', '100.00', -0.4],
  ['no change', '5.00', '5.00', 0],
  ['nothing before', '5.00', '0.00', null],
  ['less of a loss', '-50.00', '-100.00', 0.5],
  ['from a loss to a gain', '100.00', '-100.00', 2],
  ['amounts whose hundredths no number holds', '180143985094819.86', '90071992547409.93', 1],
  ['a count', '3', '2', 0.5],
])('the ratio of %s', (_, now, before, ratio) => {
  expect(ratioOf(now, before)).toBe(ratio)
})

const show = (amount: string) => `<${amount}>`
const percent = percentFormat('en')
const toneOf = (now: string, before: string, good?: 'up' | 'down') =>
  statOf({ label: 'A', now, before, good }, show, percent).tone

test('a box has both figures, the change, and whether it is for the better', () => {
  const figure = { label: 'Income', now: '250.00', before: '200.00', good: 'up' } as const
  expect(statOf(figure, show, percent)).toEqual({
    label: 'Income',
    value: '<250.00>',
    before: '<200.00>',
    change: '+25.0%',
    tone: 'better',
  })
  expect(toneOf('60.00', '100.00', 'up')).toBe('worse')
  expect(toneOf('250.00', '200.00', 'down')).toBe('worse')
  expect(toneOf('60.00', '100.00', 'down')).toBe('better')
  expect(toneOf('250.00', '200.00')).toBeUndefined()
})

test('a change that shows as zero has no tone, and the smallest that shows has one', () => {
  for (const now of ['10004.00', '9996.00', '10000.00']) {
    const stat = statOf({ label: 'A', now, before: '10000.00', good: 'up' }, show, percent)
    expect([stat.change, stat.tone]).toEqual(['0.0%', undefined])
  }
  expect(toneOf('10005.00', '10000.00', 'up')).toBe('better')
})

test('without a figure of last year there is no second line, and after a zero no change', () => {
  const alone = statOf({ label: 'A', now: '5.00', good: 'up' }, show, percent)
  expect([alone.value, alone.before, alone.change, alone.tone]).toEqual(['<5.00>', undefined, undefined, undefined])
  const first = statOf({ label: 'A', now: '5.00', before: '0.00', good: 'up' }, show, percent)
  expect([first.before, first.change, first.tone]).toEqual(['<0.00>', undefined, undefined])
})

test('a percent and a count are written as the language does', () => {
  expect(percentFormat('en')(0.092)).toBe('+9.2%')
  expect(percentFormat('en')(-0.4)).toBe('-40.0%')
  expect(percentFormat('id')(0.092)).toBe('+9,2%')
  expect(countFormat('en')('1234')).toBe('1,234')
  expect(countFormat('id')('1234')).toBe('1.234')
})
```

`src/components/ui/stat-boxes.test.tsx`:

```tsx
import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { StatBoxes, type Stat } from './stat-boxes'

const messages = await loadMessages('en')
const draw = (stats: Stat[]) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <StatBoxes stats={stats} />
    </NextIntlClientProvider>
  )
const stat = (label: string, more: Partial<Stat> = {}): Stat => ({ label, value: '5.00', ...more })

test.each([2, 3, 4])('draws %i boxes, each with its label and its figure', (count) => {
  const html = draw(Array.from({ length: count }, (_, index) => stat(`Box ${index}`)))
  expect(html.match(/<dt/g)).toHaveLength(count)
  expect(html.match(/<dd/g)).toHaveLength(count)
  expect(html).toContain('Box 1')
})

test('last year stands on a second line, with the change after a dot when there is one', () => {
  expect(draw([stat('A')])).not.toContain('Last year')
  const first = draw([stat('A', { before: '0.00' })])
  expect(first).toContain('Last year 0.00')
  expect(first).not.toContain('·')
  expect(draw([stat('A', { before: '4.00', change: '+25.0%' })])).toMatch(/Last year 4\.00 · .*\+25\.0%/)
})

test('better and worse have a colour and a hidden word, and any other change has neither', () => {
  const change = { before: '4.00', change: '+25.0%' }
  const better = draw([stat('A', { ...change, tone: 'better' })])
  expect(better).toMatch(/class="text-emerald-700 dark:text-emerald-500">\+25\.0%<span class="sr-only"> better</)
  const worse = draw([stat('A', { ...change, tone: 'worse' })])
  expect(worse).toMatch(/class="text-rose-700 dark:text-rose-500">\+25\.0%<span class="sr-only"> worse</)
  expect(draw([stat('A', change)])).not.toMatch(/emerald|rose|sr-only/)
})
```

- [ ] **Step 3: Run them to see them fail on their assertions**

First write stubs that compile and answer wrongly (`yearBefore` returns `day`, `ratioOf` returns `null`, `StatBoxes` an empty `<dl>`, and so on). Run: `npm test -- src/modules/books/compare.test.ts src/components/ui/stat-boxes.test.tsx`. Expected: FAIL on assertions, not on imports.

- [ ] **Step 4: Write the code**

In `src/modules/books/today.ts`, after `yearOf`:

```ts
/** The same day one year earlier; 28 February for 29 February. In the year 1 the answer is no day (`isDay`). */
export function yearBefore(day: string): string {
  const year = String(Number(day.slice(0, 4)) - 1).padStart(4, '0')
  return `${year}${day.slice(4).replace('-02-29', '-02-28')}`
}
```

`src/modules/books/compare.ts`:

```ts
import type { Stat } from '@/components/ui/stat-boxes'
import { toHundredths } from './money'
import { isDay, yearBefore, type Period } from './today'

/** A figure of a box, as text with a dot. `good` says which way is for the better; without it neither is. */
export type Figure = { label: string; now: string; before?: string; good?: 'up' | 'down' }

const ZERO = BigInt(0)
/** The smallest change that `percentFormat` does not write as zero. */
const SHOWN = 0.0005

/** The same days one year earlier, or null when the period has no first or no last day to move. */
export function periodBefore({ from, to }: Period): { from: string; to: string } | null {
  if (!from || !to) return null
  const moved = { from: yearBefore(from), to: yearBefore(to) }
  return isDay(moved.from) && isDay(moved.to) ? moved : null
}

/** The change against the size of the figure before, 0.25 for a quarter more; null when that was zero. */
export function ratioOf(now: string, before: string): number | null {
  const base = toHundredths(before)
  if (base === ZERO) return null
  // Divided as whole numbers, so that no hundredth of a large amount is lost.
  return Number(((toHundredths(now) - base) * BigInt(1000000)) / (base < ZERO ? -base : base)) / 1000000
}

/** A figure as a box shows it. */
export function statOf(
  { label, now, before, good }: Figure,
  show: (amount: string) => string,
  percent: (ratio: number) => string
): Stat {
  const value = show(now)
  if (before === undefined) return { label, value }
  const ratio = ratioOf(now, before)
  if (ratio === null) return { label, value, before: show(before) }
  const isNeither = !good || Math.abs(ratio) < SHOWN
  const tone = isNeither ? undefined : ratio > 0 === (good === 'up') ? 'better' : 'worse'
  return { label, value, before: show(before), change: percent(ratio), tone }
}

/** Shows a ratio as a percent with its sign, in one language. */
export function percentFormat(locale: string): (ratio: number) => string {
  const format = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  })
  return (ratio) => format.format(ratio)
}

/** Shows a whole number in one language. */
export function countFormat(locale: string): (count: string) => string {
  const format = new Intl.NumberFormat(locale)
  return (count) => format.format(Number(count))
}
```

`src/components/ui/stat-boxes.tsx`:

```tsx
import { Text } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'

/** One box, its texts ready to show. `before` is last year's figure, `change` how far this one is from it. */
export type Stat = { label: string; value: string; before?: string; change?: string; tone?: 'better' | 'worse' }

const colours = {
  better: 'text-emerald-700 dark:text-emerald-500',
  worse: 'text-rose-700 dark:text-rose-500',
}

/** The key figures above a report or a list, each beside last year's: as many next to each other as fit, none narrower than its figure. */
export function StatBoxes({ stats }: { stats: Stat[] }) {
  const t = useTranslations('books')

  return (
    <dl className="flex flex-wrap gap-4">
      {stats.map(({ label, value, before, change, tone }) => (
        <div
          key={label}
          className="max-w-full flex-[1_1_15rem] rounded-lg border border-zinc-950/10 p-4 dark:border-white/10"
        >
          <dt>
            <Text>{label}</Text>
          </dt>
          <dd className="mt-1 text-xl/8 font-semibold wrap-break-word text-zinc-950 tabular-nums dark:text-white">
            {value}
          </dd>
          {before !== undefined && (
            <dd className="mt-1">
              <Text className="tabular-nums">
                {t('stat.before', { amount: before })}
                {change !== undefined && (
                  <>
                    {' · '}
                    <span className={tone && colours[tone]}>
                      {change}
                      {tone && <span className="sr-only"> {t(`stat.${tone}`)}</span>}
                    </span>
                  </>
                )}
              </Text>
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
```

`wrap-break-word` stays as it is: `wrap-anywhere` would let a box become narrower than its figure.

In `src/components/ui/notes.tsx`, after `Hidden`:

```tsx
/** The same for last year's period, which the boxes above a list compare with. */
export function HiddenBefore({ count }: { count: number }) {
  const t = useTranslations('books')

  return count > 0 && <Text>{t('stat.hiddenBefore', { count })}</Text>
}
```

In `.prettierignore` add the line `prototype/` after `docs/`: the drawings are kept as they were shown to the owner, and `npm run lint` refuses their format otherwise.

- [ ] **Step 5: Run the tests, the types and the lint**

Run: `npm test -- src/modules/books/compare.test.ts src/modules/books/today.test.ts src/components/ui/stat-boxes.test.tsx src/i18n/messages.test.ts`, then `npm run typecheck` and `npm run lint`. Expected: all pass.

- [ ] **Step 6: Commit**

`git add src messages && git commit -m "feat: boxes with key figures, and the comparison with last year (#46)"`

---

### Task 2: The totals of the journal and of one account

**Files:**
- Modify: `src/modules/books/entries.ts`
- Modify: `src/modules/books/accounts.ts`
- Modify: `src/modules/books/reports.ts`
- Test: `src/modules/books/entries.test.ts`
- Test: `src/modules/books/accounts.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing from another task.
- Produces: `journalTotals(taxpayer: string, period: Period): Promise<{ count: number; total: string } | null>` in `entries.ts`; `ledgerTotals(account: Account, period: Period): Promise<{ start: string; added: string; takenOff: string; end: string } | null>` in `accounts.ts`; `minus(one: string, other: string): string` exported from `reports.ts`.

- [ ] **Step 1: Write the failing tests**

In `src/modules/books/entries.test.ts` import `journalTotals` beside `journalOf`, and add at the end:

```ts
test('the totals of the journal are those of all its pages, without what is cancelled or hidden', async () => {
  for (let one = 0; one < 51; one++) await save()
  await enter(taxpayer, '2025-03-01', sale(3))
  await cancelEntry(taxpayer, await enter(taxpayer, '2026-03-02', sale(7)), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-03', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)

  const year = { from: '2026-01-01', to: '2026-12-31' }
  // 51 entries of 5; the one of 7 is cancelled and the one of 9 is on somebody's private account.
  expect(await journalTotals(taxpayer, year)).toEqual({ count: 51, total: '255.00' })
  expect(await journalTotals(taxpayer, {})).toEqual({ count: 52, total: '258.00' })
  expect(await journalTotals(taxpayer, { from: '2024-01-01', to: '2024-12-31' })).toEqual({ count: 0, total: '0.00' })

  const pages = [await journalOf(taxpayer, year, 1), await journalOf(taxpayer, year, 2)]
  expect(pages.map(({ more }) => more)).toEqual([true, false])
  const counted = pages.flatMap(({ entries }) => entries).filter(({ cancelled }) => !cancelled)
  expect([counted.length, sumOf(counted.map(({ total }) => total))]).toEqual([51, '255.00'])

  await signInAs(other)
  expect(await journalTotals(taxpayer, year)).toBeNull()
})
```

`sumOf` comes from `./money`. In `src/modules/books/accounts.test.ts` import `ledgerTotals` beside `ledgerOf`, and add after the test of the ledger's pages:

```ts
test('the totals of an account: its balance before, what raised and what lowered it, and its balance after', async () => {
  const at = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await at('2025-03-01', '1000', '4000', 3)
  await at('2026-03-01', '1000', '4000', 5)
  await at('2026-06-01', '4000', '1000', 1)
  await cancelEntry(taxpayer, await at('2026-04-01', '1000', '4000', 99), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await at('2026-03-02', '1000', '1900', 9)
  await at('2026-03-03', '1900', '4000', 4)
  await signInAs(keeper)

  const totals = async (code: string, period = {}) => {
    const found = (await ledgerTotals((await stored(code))!, period))!
    return [found.start, found.added, found.takenOff, found.end]
  }
  const year = { from: '2026-01-01', to: '2026-12-31' }
  // Cash counts the 9 of the entry the keeper may not see; the income account leaves its 4 out.
  expect(await totals('1000', year)).toEqual(['3.00', '14.00', '1.00', '16.00'])
  expect(await totals('4000', year)).toEqual(['3.00', '5.00', '1.00', '7.00'])
  expect(await totals('1000', { to: year.to })).toEqual(['0.00', '17.00', '1.00', '16.00'])
  expect(await totals('4000')).toEqual(['0.00', '8.00', '1.00', '7.00'])
  // Without a line in the period the balance stays, and without any line there is none.
  expect(await totals('1000', { from: '2027-01-01' })).toEqual(['16.00', '0.00', '0.00', '16.00'])
  expect(await totals('1100', year)).toEqual(['0.00', '0.00', '0.00', '0.00'])

  for (const code of ['1000', '4000'])
    for (const period of [year, {}])
      expect((await ledgerOf((await stored(code))!, period, 1)).lines.at(-1)!.balance).toBe(
        (await totals(code, period))[3]
      )

  const cash = (await stored('1000'))!
  await signInAs(other)
  expect(await ledgerTotals(cash, year)).toBeNull()
})
```

and in the existing test `the ledger has 100 lines to a page, …` add as its last line, because there the last line stands on the second page:

```ts
  expect((await ledgerTotals(cash, {}))!.end).toBe(second.lines.at(-1)!.balance)
```

- [ ] **Step 2: Run them to see them fail on their assertions**

Write stubs that answer `null`, then run: `npm test -- src/modules/books/entries.test.ts src/modules/books/accounts.test.ts`. Expected: the new tests FAIL on their assertions, the others pass.

- [ ] **Step 3: Write the code**

`entries.ts`: the query both functions rest on is taken out of `journalOf`. A Kysely query must not be returned from an async function, so the accounts are handed in.

```ts
/** In a period, the entries of a taxpayer that touch no account but the ones given. */
function entriesIn(taxpayer: string, accounts: Account[], { from, to }: Period) {
  let visible = currentEntries(taxpayer).where(isVisible(accounts))
  if (from) visible = visible.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) visible = visible.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  return visible
}

const entryTotal = sql<string>`(select sum(debit) from books_lines where version_id = v.id)`
```

`journalOf` becomes the same as today with `const entries = await entriesIn(taxpayer, await viewableAccounts(taxpayer), period)` followed by its unchanged selects, order, limit and offset, and `entryTotal.as('total')`; its second parameter is `period: Period`. After it:

```ts
/** The number and the sum of the entries on all pages that are not cancelled; null for a user who may not see entries. */
export async function journalTotals(taxpayer: string, period: Period) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  return entriesIn(taxpayer, await viewableAccounts(taxpayer), period)
    .where('v.cancelled', '=', false)
    .select([sql<number>`count(*)::int`.as('count'), sql<string>`coalesce(sum(${entryTotal}), 0.00)`.as('total')])
    .executeTakeFirstOrThrow()
}
```

`accounts.ts`: the lines both functions rest on are taken out of `ledgerOf`.

```ts
const isDebitSide = ({ type }: Account) => type === 'asset' || type === 'expense'

/** The lines on an account that count, up to a day: all of a cash account, else those of entries on the accounts given. */
function linesOn(account: Account, viewable: Account[], to?: string) {
  let lines = currentEntries(account.taxpayer_id)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('l.account_id', '=', account.id)
    .where('v.cancelled', '=', false)
  if (!account.is_cash) lines = lines.where(isVisible(viewable))
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  return lines
}
```

`ledgerOf` keeps its behaviour, its comment and its result: it asks `can`, reads `viewableAccounts`, builds `all` as `linesOn(account, viewable, to)` with the selects it has today (`isVisible(viewable).as('visible')` among them), and goes on unchanged. After it:

```ts
/**
 * Over the same lines: the balance before the period, what raised and what lowered it within, and the balance after;
 * null for a user who may not see the account.
 */
export async function ledgerTotals(account: Account, { from, to }: Period) {
  if (!(await can('books.account.view', resourceOf(account)))) return null
  const [raises, lowers] = isDebitSide(account) ? [sql`l.debit`, sql`l.credit`] : [sql`l.credit`, sql`l.debit`]
  const isBefore = from ? sql`v.entry_date < ${from}::date` : sql`false`
  const sum = (amount: typeof raises, which: typeof raises) =>
    sql<string>`coalesce(sum(${amount}) filter (where ${which}), 0.00)`
  return linesOn(account, await viewableAccounts(account.taxpayer_id), to)
    .select([
      sum(sql`${raises} - ${lowers}`, isBefore).as('start'),
      sum(raises, sql`not (${isBefore})`).as('added'),
      sum(lowers, sql`not (${isBefore})`).as('takenOff'),
      sum(sql`${raises} - ${lowers}`, sql`true`).as('end'),
    ])
    .executeTakeFirstOrThrow()
}
```

`reports.ts`: `const minus` becomes `export const minus`, nothing else.

- [ ] **Step 4: Run the tests, the types and the lint**

Run: `npm test -- src/modules/books src/modules/tax src/modules/assets`, then `npm run typecheck` and `npm run lint`. Expected: all pass.

- [ ] **Step 5: Commit, then prove two filters**

`git add src && git commit -m "feat: the totals of the journal and of one account (#46)"`

Break one at a time, run the file's tests, quote the failure, undo it: leave out `.where('v.cancelled', '=', false)` of `journalTotals`; leave out the `is_cash` condition of `linesOn`, so that `isVisible` always applies.

---

### Task 3: Boxes on the reports, the journal and the page of one account

**Files:**
- Modify: `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `tests/e2e/books.spec.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `StatBoxes` (`@/components/ui/stat-boxes`), `HiddenBefore` (`@/components/ui/notes`), `yearBefore`, `isDay` (`@/modules/books/today`), and from `@/modules/books/compare` `type Figure = { label: string; now: string; before?: string; good?: 'up' | 'down' }`, `periodBefore(period): { from: string; to: string } | null`, `statOf(figure, show, percent)`, `percentFormat(locale)`, `countFormat(locale)` (takes the count as text). From Task 2 `journalTotals(taxpayer, period)` → `{ count: number; total: string } | null`, `ledgerTotals(account, period)` → `{ start, added, takenOff, end } | null` (text), `minus(one, other)` of `reports.ts`.
- Produces: nothing a later task uses.

- [ ] **Step 1: Write the failing page tests**

In `src/app/(app)/books/books.test.tsx`, after `contains`:

```tsx
/** The text of each box above a list. The page has no other `<dl>`. */
const boxesOf = (html: string) =>
  (html.match(/<dl.*?<\/dl>/)?.[0].match(/<dt.*?(?=<dt|<\/dl>)/g) ?? []).map((box) =>
    [...box.matchAll(/>([^<]+)</g)]
      .map(([, text]) => text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
const YEAR = { from: '2026-01-01', to: '2026-12-31', asOf: '2026-12-31' }
/**
 * Two years: income 200 and 250, expenses 50 and 60, a loan of 100 of which 40 are paid back in two parts. So cash
 * ends at 200 - 50 + 100 = 250 and at 250 + 250 - 60 - 40 = 400.
 */
async function twoYears() {
  const move = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await move('2025-03-01', '1000', '4000', 200)
  await move('2025-04-01', '5000', '1000', 50)
  await move('2025-05-01', '1000', '2500', 100)
  await move('2026-03-01', '1000', '4000', 250)
  await move('2026-04-01', '5000', '1000', 60)
  await move('2026-05-01', '2500', '1000', 30)
  await move('2026-06-01', '2500', '1000', 10)
}
```

and at the end of the file:

```tsx
test('each report has boxes with its key figures beside those of last year', async () => {
  await twoYears()
  expect(boxesOf(await report('profit-loss', YEAR))).toEqual([
    'Income IDR 250.00 Last year IDR 200.00 · +25.0% better',
    'Expenses IDR 60.00 Last year IDR 50.00 · +20.0% worse',
    // 190 after 150: 40 / 150.
    'Result IDR 190.00 Last year IDR 150.00 · +26.7% better',
  ])
  expect(boxesOf(await report('balance-sheet', YEAR))).toEqual([
    'Owned IDR 400.00 Last year IDR 250.00 · +60.0% better',
    'Owed IDR 60.00 Last year IDR 100.00 · -40.0% better',
    // 340 after 150: 190 / 150.
    'Net worth IDR 340.00 Last year IDR 150.00 · +126.7% better',
  ])
  expect(boxesOf(await report('cash-flow', YEAR))).toEqual([
    'Cash at the start IDR 250.00 Last year IDR 0.00',
    'Net change IDR 150.00 Last year IDR 250.00 · -40.0% worse',
    'Cash at the end IDR 400.00 Last year IDR 250.00 · +60.0% better',
  ])
})

test('the journal and the page of an account have boxes without a colour', async () => {
  await twoYears()
  const cash = await accountId(taxpayer, '1000')
  const journal = await books(taxpayer, YEAR)
  // Four entries, 250 + 60 + 30 + 10, after three, 200 + 50 + 100.
  expect(boxesOf(journal)).toEqual([
    'Entries 4 Last year 3 · +33.3%',
    'Total entered IDR 350.00 Last year IDR 350.00 · 0.0%',
  ])
  const ledger = await account(cash, YEAR)
  expect(boxesOf(ledger)).toEqual([
    'Balance at the start IDR 250.00 Last year IDR 0.00',
    'Added IDR 250.00 Last year IDR 300.00 · -16.7%',
    'Taken off IDR 100.00 Last year IDR 50.00 · +100.0%',
    'Balance at the end IDR 400.00 Last year IDR 250.00 · +60.0%',
  ])
  for (const html of [journal, ledger]) expect(html.match(/<dl.*?<\/dl>/)![0]).not.toMatch(/emerald|rose/)

  // An empty period still has its boxes.
  expect(boxesOf(await account(cash, { from: '2028-01-01', to: '2028-12-31' }))[0]).toBe(
    'Balance at the start IDR 400.00 Last year IDR 400.00 · 0.0%'
  )
  expect(boxesOf(await books(taxpayer, { from: '2028-01-01', to: '2028-12-31' }))).toEqual([
    'Entries 0 Last year 0',
    'Total entered IDR 0.00 Last year IDR 0.00',
  ])
})

test('without a first or a last day the boxes compare with nothing', async () => {
  await twoYears()
  const cash = await accountId(taxpayer, '1000')
  const all = ['Entries 7', 'Total entered IDR 700.00']
  expect(boxesOf(await books())).toEqual(all)
  expect(boxesOf(await books(taxpayer, { from: '2025-01-01' }))).toEqual(all)
  for (const period of [{ to: YEAR.to }, { from: '2025-01-01' }])
    expect(boxesOf(await account(cash, period))).toEqual([
      'Balance at the start IDR 0.00',
      'Added IDR 550.00',
      'Taken off IDR 150.00',
      'Balance at the end IDR 400.00',
    ])
  // The year before the year 1 is none.
  expect(boxesOf(await report('profit-loss', { from: '0001-01-01', to: YEAR.to }))[0]).toBe('Income IDR 450.00')
  expect(boxesOf(await report('balance-sheet', { from: '0001-01-01', to: YEAR.to, asOf: YEAR.asOf }))[0]).toBe(
    'Owned IDR 400.00 Last year IDR 250.00 · +60.0% better'
  )
})

test('what last year hides is counted under the boxes, and who is denied gets no box', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)
  const income = await accountId(taxpayer, '4000')
  const cash = await accountId(taxpayer, '1000')
  const BEFORE = '1 entry of last year'
  const pages = [books(taxpayer, YEAR), account(income, YEAR), ...['profit-loss', 'balance-sheet', 'cash-flow'].map((name) => report(name, YEAR))] // prettier-ignore
  for (const html of await Promise.all(pages)) {
    expect(html).toContain(BEFORE)
    expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf(BEFORE))
  }
  // Nothing was asked of last year, and a cash account hides nothing.
  for (const html of [await books(), await account(income), await account(cash, YEAR)])
    expect(html).not.toContain(BEFORE)

  await give(other, ['access.taxpayer.view'])
  await signInAs(other)
  for (const html of [await books(taxpayer, YEAR), await account(cash, YEAR), await report('profit-loss', YEAR)])
    expect(html).not.toContain('<dl')
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- "src/app/(app)/books/books.test.tsx"`. Expected: the new tests FAIL on `boxesOf(...)` being `[]`, the others pass.

- [ ] **Step 3: The report page**

`Content` gets its figures, and `contentOf` fills them; its `lines` and `parts` do not change:

```tsx
type Content = { figures: Figure[]; before?: Line; parts: Part[]; after: Line[] }
```

```tsx
    const figures: Figure[] = [
      { label: t('stat.owned'), now: asset.total, good: 'up' },
      { label: t('stat.owed'), now: liability.total, good: 'down' },
      { label: t('stat.netWorth'), now: minus(asset.total, liability.total), good: 'up' },
    ]
    return { figures, parts, after: [] }
```

```tsx
    const figures: Figure[] = [
      { label: t('type.income'), now: income.total, good: 'up' },
      { label: t('type.expense'), now: expense.total, good: 'down' },
      { label: t('report.result'), now: result, good: 'up' },
    ]
    return { figures, parts, after: [{ text: t('report.result'), amount: result }] }
```

```tsx
    figures: [
      { label: t('report.cashStart'), now: found.start },
      { label: t('report.netChange'), now: found.netChange, good: 'up' },
      { label: t('report.cashEnd'), now: found.end, good: 'up' },
    ],
```

Above the page, and inside it:

```tsx
/** The same dates one year earlier, or null when one that the report uses is no day. */
function datesBefore(report: Report, dates: ReportDates): ReportDates | null {
  const moved = { asOf: yearBefore(dates.asOf), from: yearBefore(dates.from), to: yearBefore(dates.to) }
  return (report === 'balance-sheet' ? [moved.asOf] : [moved.from, moved.to]).every(isDay) ? moved : null
}
```

```tsx
  const locale = await getLocale()
  const show = amountFormat(locale, books.currency)
  const percent = percentFormat(locale)
  const lastDates = datesBefore(report, dates)
  const last = lastDates && (await contentOf(report, taxpayer, lastDates))
  const stats = content.figures.map((figure, index) =>
    statOf({ ...figure, before: last?.figures[index].now }, show, percent)
  )
```

Directly after `<PeriodForm …/>` and before `<Hidden …/>`:

```tsx
        <StatBoxes stats={stats} />
        <HiddenBefore count={lastDates ? await hiddenFrom(report, taxpayer, lastDates) : 0} />
```

- [ ] **Step 4: The journal page**

After `journalOf` is read, in place of the line `const show = …`:

```tsx
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const totals = await journalTotals(taxpayer, period)
  const lastPeriod = periodBefore(period)
  const last = lastPeriod && (await journalTotals(taxpayer, lastPeriod))
  const percent = percentFormat(locale)
  const stats = totals && [
    statOf(
      { label: t('stat.entries'), now: String(totals.count), before: last ? String(last.count) : undefined },
      countFormat(locale),
      percent
    ),
    statOf({ label: t('stat.entered'), now: totals.total, before: last?.total }, show, percent),
  ]
```

In the section, directly after `<PeriodForm {...period} />`:

```tsx
            {stats && <StatBoxes stats={stats} />}
            <HiddenBefore count={lastPeriod ? await hiddenCount({ taxpayer, ...lastPeriod }) : 0} />
```

- [ ] **Step 5: The page of one account**

After `ledgerOf` is read, in place of the line `const show = …` (`maySeeEntries` stays):

```tsx
  const locale = await getLocale()
  const show = amountFormat(locale, books.currency)
  const percent = percentFormat(locale)
  const totals = await ledgerTotals(account, period)
  const lastPeriod = periodBefore(period)
  const last = lastPeriod && (await ledgerTotals(account, lastPeriod))
  const stats =
    totals &&
    (
      [
        ['stat.balanceStart', 'start'],
        ['stat.added', 'added'],
        ['stat.takenOff', 'takenOff'],
        ['stat.balanceEnd', 'end'],
      ] as const
    ).map(([label, key]) => statOf({ label: t(label), now: totals[key], before: last?.[key] }, show, percent))
```

Directly after `<PeriodForm {...period} />`, before the comment on what is hidden:

```tsx
          {stats && <StatBoxes stats={stats} />}
          {!is_cash && lastPeriod && (
            <HiddenBefore count={await hiddenCount({ taxpayer, account: id, to: lastPeriod.to })} />
          )}
```

- [ ] **Step 6: The browser test**

In `tests/e2e/books.spec.ts`, at the end of the first test, whose books then hold one entry of 2.000.000 in 2026:

```ts
  // Amounts as long as a household has them, so that a box too narrow for its figure shows. With the 2.000.000 of above
  // this year has 1.286.000.000, a quarter more than the year before.
  const books = its.replace(/\/entries.*/, '')
  for (const [day, amount] of [
    ['2025-03-01', '1028800000'],
    ['2026-04-01', '1284000000'],
  ]) {
    await page.goto(`${books}/entries/new`)
    await entry.getByLabel('Tanggal').fill(day)
    await entry.getByLabel('Keterangan').fill('Penjualan besar')
    await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
    await line(0).getByLabel('Debit').fill(amount)
    await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
    await line(1).getByLabel('Kredit').fill(amount)
    await entry.getByRole('button', { name: 'Simpan' }).click()
    await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  }

  const profitLoss = (year: number) => `${books}/reports/profit-loss?from=${year}-01-01&to=${year}-12-31`
  await page.goto(profitLoss(2026))
  const boxes = page.locator('dl > div')
  await expect(boxes).toHaveCount(3)
  await expect(boxes.nth(2)).toContainText('Hasil')
  await expect(boxes.nth(2)).toContainText('1.286.000.000,00')
  await expect(boxes.nth(2)).toContainText(/Tahun lalu Rp\s1\.028\.800\.000,00 · \+25,0% lebih baik/)

  /** How many boxes stand in the first row, after a look that nothing is too wide and no figure takes a second line. */
  const inFirstRow = async (width: number) => {
    await page.setViewportSize({ width, height: 800 })
    const seen = await page.evaluate(() => {
      const fits = (one: Element) => one.scrollWidth <= one.clientWidth
      const isOneLine = (one: Element) => one.clientHeight <= parseFloat(getComputedStyle(one).lineHeight) + 1
      return {
        page: fits(document.documentElement),
        boxes: [...document.querySelectorAll('dl, dl > div')].every(fits),
        figures: [...document.querySelectorAll('dl dt + dd')].every(isOneLine),
        tops: [...document.querySelectorAll('dl > div')].map((one) => one.getBoundingClientRect().top),
      }
    })
    expect(seen).toMatchObject({ page: true, boxes: true, figures: true })
    return seen.tops.filter((top) => top === seen.tops[0]).length
  }
  expect(await inFirstRow(375)).toBe(1)
  expect(await inFirstRow(1024)).toBe(2)
  // By the font of the machine these amounts leave place for two or for three; short ones always for three.
  expect(await inFirstRow(1440)).toBeGreaterThan(1)
  await page.goto(profitLoss(2020))
  await expect(boxes).toHaveCount(3)
  expect(await inFirstRow(1440)).toBe(3)
```

- [ ] **Step 7: Run everything this task touches**

Run: `npm test -- "src/app/(app)"`, `npm run typecheck`, `npm run lint`, then `npm run test:e2e -- tests/e2e/books.spec.ts tests/e2e/focus.spec.ts tests/e2e/people.spec.ts tests/e2e/tax.spec.ts`, which open these pages too. Expected: all pass. An existing test that now finds a text twice is diagnosed as the dispatch says, not loosened.

- [ ] **Step 8: Commit**

`git add src tests && git commit -m "feat: boxes above the reports, the journal and the page of an account (#46)"`

---

### Task 4: Boxes on the asset list

**Files:**
- Modify: `src/app/(app)/books/[taxpayer]/assets/page.tsx`
- Test: `src/app/(app)/assets/assets.test.tsx`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: from Task 1 `StatBoxes` (`@/components/ui/stat-boxes`), `HiddenBefore` (`@/components/ui/notes`), and from `@/modules/books/compare` `statOf(figure: { label: string; now: string; before?: string; good?: 'up' | 'down' }, show, percent)`, `percentFormat(locale)`, `countFormat(locale)` (takes the count as text); the texts `books.stat.assets` and `books.stat.atCost`.
- Produces: nothing a later task uses.

- [ ] **Step 1: Write the failing tests**

In `src/app/(app)/assets/assets.test.tsx`, after `count`:

```tsx
/** The text of each box above the list. The page has no other `<dl>`. */
const boxesOf = (html: string) =>
  (html.match(/<dl.*?<\/dl>/)?.[0].match(/<dt.*?(?=<dt|<\/dl>)/g) ?? []).map((box) =>
    [...box.matchAll(/>([^<]+)</g)]
      .map(([, text]) => text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
```

and at the end:

```tsx
test('the list has boxes with the number of assets and their cost, beside those of the year before', async () => {
  await bought()
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await bought('2023-05-01', 60)
  // Nothing was owned in 2021. What no asset was named for counts in the cost, not in the number.
  expect(boxesOf(await list({ year: '2022' }))).toEqual(['Assets 1 Last year 0', 'At cost IDR 105.00 Last year IDR 0.00'])
  // 165 after 105: 60 / 105.
  const html = await list({ year: '2023' })
  expect(boxesOf(html)).toEqual(['Assets 1 Last year 1 · 0.0%', 'At cost IDR 165.00 Last year IDR 105.00 · +57.1%'])
  expect(html.match(/<dl.*?<\/dl>/)![0]).not.toMatch(/emerald|rose/)
  expect(html.indexOf('</form>')).toBeLessThan(html.indexOf('<dl'))
  expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf('<table'))
  // The first year an address may ask for still has one before it.
  expect(boxesOf(await list({ year: '1900' }))).toEqual(['Assets 0 Last year 0', 'At cost IDR 0.00 Last year IDR 0.00'])
})

test('what the year before hides is counted under the boxes, and without the amounts there is no box', async () => {
  await bought()
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore
  await signInAs(keeper)
  const BEFORE = '1 entry of last year'
  expect(await list({ year: '2024' })).not.toContain(BEFORE)
  const html = await list({ year: '2025' })
  expect(count(html, BEFORE)).toBe(1)
  expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf(BEFORE))
  expect(html.indexOf(BEFORE)).toBeLessThan(html.indexOf('<table'))

  await give('assets.asset.view', 'books.account.view')
  await signInAs(other)
  const theirs = await list({ year: '2025' })
  expect(theirs).toContain(NO_AMOUNTS)
  for (const sign of ['<dl', BEFORE]) expect(theirs).not.toContain(sign)
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- "src/app/(app)/assets/assets.test.tsx"`. Expected: the two new tests FAIL, on `[]` and on the count 0; the others pass.

- [ ] **Step 3: Write the code**

In `src/app/(app)/books/[taxpayer]/assets/page.tsx`, above the page:

```tsx
/** The boxes above the list. `last` is the list of the year before. */
async function Overview({ now, last, currency }: { now: Amounts; last: Amounts | null; currency: string }) {
  const t = await getTranslations('books')
  const locale = await getLocale()
  const percent = percentFormat(locale)
  const stats = [
    // The named assets: what no asset was named for is in the cost and not in the number.
    statOf(
      { label: t('stat.assets'), now: String(now.rows.length), before: last ? String(last.rows.length) : undefined },
      countFormat(locale),
      percent
    ),
    statOf(
      { label: t('stat.atCost'), now: now.total.cost, before: last?.total.cost },
      amountFormat(locale, currency),
      percent
    ),
  ]

  return (
    <>
      <StatBoxes stats={stats} />
      <HiddenBefore count={last?.hidden ?? 0} />
    </>
  )
}
```

in the page, after `assetList` is read:

```tsx
  // Not through `listYear`, which would answer another year than the one before 1900.
  const last = amounts && (await assetList(taxpayer, String(Number(year) - 1))).amounts
```

and as the first thing in the fragment that holds `<AssetTable …/>`:

```tsx
            <Overview now={amounts} last={last} currency={currency} />
```

- [ ] **Step 4: Run the tests, the types and the lint**

Run: `npm test -- "src/app/(app)/assets/assets.test.tsx" src/modules/assets`, `npm run typecheck`, `npm run lint`, then `npm run test:e2e -- tests/e2e/assets.spec.ts`. Expected: all pass. An existing test that now finds a text twice is diagnosed as the dispatch says, not loosened.

- [ ] **Step 5: Commit**

`git add src && git commit -m "feat: boxes above the asset list (#46)"`

## Sweep

### Task 5: What the tests miss, and the dot that stays behind

**Files:**
- Modify: `src/components/ui/stat-boxes.tsx`
- Test: `src/components/ui/stat-boxes.test.tsx`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `src/app/(app)/assets/assets.test.tsx`

**Interfaces:**
- Depends: 3, 4
- Model: standard
- Consumes: `StatBoxes` and `HiddenBefore` of Task 1, `ledgerTotals` of Task 2, the pages of Task 3 and Task 4, all merged.
- Produces: nothing a later task uses.

- [ ] **Step 1: The failing test of the dot**

When the change does not fit beside last year's figure, the middle dot stays alone at the end of the first line. In `src/components/ui/stat-boxes.test.tsx`, the last line of the test `last year stands on a second line, …` becomes:

```tsx
  // The dot goes to the next line together with the change.
  expect(draw([stat('A', { before: '4.00', change: '+25.0%' })])).toContain(
    'Last year 4.00 <span class="whitespace-nowrap">· <span>+25.0%</span></span>'
  )
```

Run: `npm test -- src/components/ui/stat-boxes.test.tsx`. Expected: this test FAILS on its assertion.

- [ ] **Step 2: Keep the dot with the change**

In `src/components/ui/stat-boxes.tsx` the part for `change` becomes:

```tsx
                {change !== undefined && (
                  <>
                    {' '}
                    <span className="whitespace-nowrap">
                      {'· '}
                      <span className={tone && colours[tone]}>
                        {change}
                        {tone && <span className="sr-only"> {t(`stat.${tone}`)}</span>}
                      </span>
                    </span>
                  </>
                )}
```

Run the same test. Expected: PASS.

- [ ] **Step 3: The first and the last day, an expense and a liability**

In `src/modules/books/accounts.test.ts`, after the test `the totals of an account: …`:

```ts
test('the totals of an expense and of a liability hold the first and the last day of the period', async () => {
  const at = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await at('2025-12-31', '5000', '2500', 100)
  await at('2026-01-01', '5000', '2500', 20)
  await at('2026-12-31', '2500', '5000', 3)
  await at('2027-01-01', '5000', '2500', 400)
  const year = { from: '2026-01-01', to: '2026-12-31' }
  for (const code of ['5000', '2500']) {
    const account = (await stored(code))!
    // 100 before, 20 on the first day, 3 off on the last; the 400 come a day later.
    expect(await ledgerTotals(account, year)).toEqual({ start: '100.00', added: '20.00', takenOff: '3.00', end: '117.00' })
    expect((await ledgerOf(account, year, 1)).lines.at(-1)!.balance).toBe('117.00')
  }
})
```

- [ ] **Step 4: The note on last year's hidden entries**

In `src/app/(app)/books/books.test.tsx`, in the test `what last year hides is counted under the boxes, …`, the owner enters two more entries after the one of 2025-03-01:

```tsx
  // One on the keeper's cash, and one of this year, which last year's note must not count.
  await enter(taxpayer, '2025-04-01', [
    ['1000', 7],
    ['1900', -7],
  ])
  await enter(taxpayer, '2026-03-01', [
    ['1900', 3],
    ['4000', -3],
  ])
```

`BEFORE` and the first loop become:

```tsx
  const BEFORE = 'of last year'
  const ONE = '1 entry of last year&#x27;s period is not shown because of an account you may not see.'
  const TWO = '2 entries of last year&#x27;s period are not shown because of an account you may not see.'
  const reportPages = ['profit-loss', 'balance-sheet', 'cash-flow'].map((name) => report(name, YEAR))
  for (const html of await Promise.all([books(taxpayer, YEAR), ...reportPages])) {
    expect(html).toContain(TWO)
    expect(html.indexOf('</dl>')).toBeLessThan(html.indexOf(TWO))
  }
  // Of the two only one is on the income account.
  const its = await account(income, YEAR)
  expect(its).toContain(ONE)
  expect(its.indexOf('</dl>')).toBeLessThan(its.indexOf(ONE))
```

The rest of the test stays and uses the new, shorter `BEFORE`, which a plural note would hold too: no page without a period and no cash account has the note.

- [ ] **Step 5: An asset sold in the year**

In `src/app/(app)/assets/assets.test.tsx`, at the end of the test `the list has boxes with the number of assets …`:

```tsx
  // Sold in 2024: it is still a row of that year's list, with its cost, and gone a year later. 160 / 165 went.
  await bought('2024-05-01', -160)
  expect(boxesOf(await list({ year: '2024' }))).toEqual([
    'Assets 1 Last year 1 · 0.0%',
    'At cost IDR 165.00 Last year IDR 165.00 · 0.0%',
  ])
  expect(boxesOf(await list({ year: '2025' }))).toEqual([
    'Assets 0 Last year 1 · -100.0%',
    'At cost IDR 5.00 Last year IDR 165.00 · -97.0%',
  ])
```

- [ ] **Step 6: What the boxes must not prove**

Older assertions on amounts can be met by the boxes alone. In both page test files add, after `boxesOf`:

```tsx
/** The page below its boxes, so that they cannot stand in for the table. */
const belowBoxes = (html: string) => html.slice(html.indexOf('</dl>'))
```

In `books.test.tsx` these assertions look only there; what stands above the boxes (a title, a field of the period form) stays an assertion on the whole page:

- the journal: `IDR 5.00` and the link to the entry in the first page, `IDR 7.00` in the narrowed one;
- the page of an account: every `IDR …` that is expected (`own`, `seen`, `IDR 9.00` of the private account, `IDR 7.00` of `ledger`);
- `each report shows its figures, …`: on the balance sheet `1000 Cash`, `IDR 8.00`, `Result so far`; on profit and loss `4000 Income`, `IDR 5.00`, `>Result<`; on the cash flow `Cash at the start`, `IDR 3.00`, `Net change`, `IDR 5.00`, `Cash at the end`, `IDR 8.00`.

In `assets.test.tsx`, in `the list of a year has the asset …`, the texts expected of the list of 2022 are looked for below the boxes. Every `not.toContain` stays on the whole page.

- [ ] **Step 7: Check and commit**

Run at the same time `npm test -- src/components/ui src/modules/books/accounts.test.ts "src/app/(app)/books" "src/app/(app)/assets"`, `npm run typecheck` and `npm run lint`; after them `npm run test:e2e -- tests/e2e/books.spec.ts`. Expected: all pass.

`git add src && git commit -m "test: the edges of the totals, hidden entries and sold assets, and a dot that stays with its percent (#46)"`

- [ ] **Step 8: Prove the tests that passed at once**

Break one at a time, run the named file, quote the failure in one or two lines, and undo it with `git checkout -- <file>`:

| Break | File that must fail |
|---|---|
| `v.entry_date < ${from}` becomes `<=` in `accounts.ts` | `accounts.test.ts` |
| `isDebitSide` in `accounts.ts` without `type === 'expense'` | `accounts.test.ts` |
| `isDebitSide` in `accounts.ts` with `\|\| type === 'liability'` | `accounts.test.ts` |
| the account page without `!is_cash &&` before `HiddenBefore` | `books.test.tsx` |
| the account page counts to `period.to` in place of `lastPeriod.to` | `books.test.tsx` |
| the report page without the rows of `content.after` | `books.test.tsx` |
| the report page without the row of `content.before` | `books.test.tsx` |
| the count of the asset list without its sold rows (`rows.filter(({ sold }) => !sold).length`) | `assets.test.tsx` |

A break that no test notices is a finding: say so.
