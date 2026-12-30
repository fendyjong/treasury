# "No entries yet." Only When There Is None Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reader from whom every entry is hidden reads the note that entries are hidden, and no sentence under it that says there are none.

**Architecture:** Three pages show `journal.empty` when their list is empty. Each now also looks at the count its note `Hidden` shows, read once, and leaves the sentence out when that count is above 0.

**Tech Stack:** Next.js server components, next-intl, Kysely on Postgres, Vitest. No new dependency.

**Spec:** https://github.com/fendyjong/treasury/issues/75#issuecomment-8221431283 (version 3)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 897ce2a
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports. No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- What is hidden stays hidden: a page tells no more than the count of `hiddenCount`, which already asks what the signed-in user may see.
- When entries are hidden and none is shown: the note, no table and no `journal.empty`; the heading, the link `allEntries` and the pager stay.
- On the home page the block of the latest entries shows `Hidden` with the count of all hidden entries when it has no entry to show, for every reader, since the dashboard's own note counts only up to the end of its period. With entries to show, the note in the block is as today.
- A cash account hides nothing: its count stays 0 without a query.
- No text changes; `HiddenBefore`, the boxes and the pager stay as they are. The wording of the note, the reports and the asset list are not in this issue.
- No API, no new component, no new dependency, no literal screen text in a component.
- Comments say only why, in one line, in the plain English of the files around them.

A driver runs only the commands its task names, never `npm run check` or `npm run test:e2e`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one small change of the same shape in three pages |

---

### Task 1: The sentence looks at what is hidden

**Files:**
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Test: `src/app/(app)/home.test.tsx`
- Test: `src/app/(app)/books/books.test.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: `hiddenCount({ taxpayer, account?, from?, to? }): Promise<number>` of `@/modules/books/visible`, and `Hidden({ count })` of `@/components/ui/notes`, both imported in all three pages already.
- Produces: nothing for another task.

- [ ] **Step 1: Write the failing tests**

In `src/app/(app)/home.test.tsx`, the test `without the reports the latest entries say how many are left out` ends with these lines:

```tsx
  expect(latest).toContain('2 entries are not shown')
  expect(latest).not.toContain('IDR')
  // With the reports the note stands above the charts, once.
  await signInAs(keeper)
  const html = await home()
  expect(html.split('2 entries are not shown')).toHaveLength(2)
  expect(block(html, 'Latest entries')).not.toContain('not shown')
})
```

Replace them with these lines and the new test after them:

```tsx
  expect(latest).toContain('2 entries are not shown')
  expect(latest).not.toContain('IDR')
  expect(latest).not.toContain('No entries yet.')
  expect(latest).toContain('See all entries')
  // With the reports the note stands above the charts, and in the block while it has no entry to show.
  await signInAs(keeper)
  const html = await home()
  expect(html.split('2 entries are not shown')).toHaveLength(3)
  expect(block(html, 'Latest entries')).toContain('2 entries are not shown')
  expect(html).not.toContain('No entries yet.')
  await move('2026-01-05', '1000', '4000', 150)
  const shown = await home()
  expect(shown.split('2 entries are not shown')).toHaveLength(2)
  expect(block(shown, 'Latest entries')).not.toContain('not shown')
})

test('hidden entries of days to come are counted in the block, which the note above the charts leaves out', async () => {
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('2026-04-01', '1900', '4000', 9)
  await signInAs(keeper)
  const html = await home()
  expect(html.split('1 entry is not shown')).toHaveLength(2)
  expect(block(html, 'Latest entries')).toContain('1 entry is not shown')
  expect(html).not.toContain('No entries yet.')
})
```

In `src/app/(app)/books/books.test.tsx`, add after the test `pages of the journal keep their dates`:

```tsx
test('the journal and the page of an account say that there is no entry only where none is hidden', async () => {
  const EMPTY = 'No entries yet.'
  const income = await accountId(taxpayer, '4000')
  for (const html of [await books(), await books(taxpayer, { page: '2' }), await account(income)]) {
    expect(html).toContain(EMPTY)
    expect(html).not.toContain('not shown')
  }

  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)
  for (const html of [await books(), await account(income)]) {
    expect(html).toContain('1 entry is not shown')
    expect(html).not.toContain(EMPTY)
    expect(html).not.toContain('<table')
  }
  // Before its day nothing is hidden, and a cash account hides nothing.
  const before = { to: '2026-02-28' }
  const cash = await accountId(taxpayer, '1000')
  for (const html of [await books(taxpayer, before), await account(income, before), await account(cash)]) {
    expect(html).toContain(EMPTY)
    expect(html).not.toContain('not shown')
  }
})
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test -- 'src/app/(app)/home.test.tsx' 'src/app/(app)/books/books.test.tsx'`
Expected: FAIL in exactly the three tests above, each because the page has `No entries yet.` or lacks the note in the block; every other test passes.

- [ ] **Step 3: Change the three pages**

In `src/app/(app)/page.tsx` replace

```tsx
  // With the dashboard the note stands above the charts.
  const hidden = seesEntries && !dashboard ? await hiddenCount({ taxpayer }) : 0
```

with

```tsx
  // With the dashboard the note stands above the charts, but it counts only up to the end of the period.
  const hidden = seesEntries && (!dashboard || latest.length === 0) ? await hiddenCount({ taxpayer }) : 0
```

and in its block of the latest entries replace

```tsx
            {latest.length === 0 ? (
              <Text className="mt-4">{tBooks('journal.empty')}</Text>
            ) : (
              <div className="mt-2">
                <EntriesTable taxpayer={taxpayer} entries={latest} show={show} />
              </div>
            )}
```

with

```tsx
            {latest.length === 0 && hidden === 0 && <Text className="mt-4">{tBooks('journal.empty')}</Text>}
            {latest.length > 0 && (
              <div className="mt-2">
                <EntriesTable taxpayer={taxpayer} entries={latest} show={show} />
              </div>
            )}
```

In `src/app/(app)/books/[taxpayer]/page.tsx` replace

```tsx
  const { entries, more } = await journalOf(taxpayer, period, page)
```

with

```tsx
  const { entries, more } = await journalOf(taxpayer, period, page)
  const hidden = await hiddenCount({ taxpayer, ...period })
```

and replace

```tsx
            <Hidden count={await hiddenCount({ taxpayer, ...period })} />
            {entries.length === 0 && <Text>{t('journal.empty')}</Text>}
```

with

```tsx
            <Hidden count={hidden} />
            {entries.length === 0 && hidden === 0 && <Text>{t('journal.empty')}</Text>}
```

In `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx` replace

```tsx
  const { code, name, type, is_cash, flow, owner_user_id, archived_at } = account
  const archived = archived_at !== null
```

with

```tsx
  const { code, name, type, is_cash, flow, owner_user_id, archived_at } = account
  const archived = archived_at !== null
  // The balance rests on everything before, so what is hidden is counted from the beginning.
  const hidden = is_cash ? 0 : await hiddenCount({ taxpayer, account: id, to: period.to })
```

and replace

```tsx
          {/* Its balance rests on everything before, so what is hidden is counted from the beginning. */}
          {!is_cash && <Hidden count={await hiddenCount({ taxpayer, account: id, to: period.to })} />}
          {lines.length === 0 && <Text>{t('journal.empty')}</Text>}
```

with

```tsx
          <Hidden count={hidden} />
          {lines.length === 0 && hidden === 0 && <Text>{t('journal.empty')}</Text>}
```

- [ ] **Step 4: Run the tests to see them pass**

Run both at once, they do not touch each other:

```bash
npm test -- 'src/app/(app)/home.test.tsx' 'src/app/(app)/books/books.test.tsx' & npm run typecheck & wait
npx eslint 'src/app/(app)' && npx prettier --check 'src/app/(app)'
```

Expected: every test passes, and no error of types, lint or format. The exit status of `wait` hides a failure: read what both commands print.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/(app)'
git commit -m "fix: \"No entries yet.\" stands only where no entry is hidden (#75)"
```
