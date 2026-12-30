# The lines of the journal form as a table: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Whoever enters a journal entry sees its lines as a table: a header row, one line per row, and a row of totals at the bottom.

**Architecture:** The list of lines in `EntryForm` becomes the kit's `Table`, with each field in a cell; the fields for an asset stand in a second row under their line. What the form sends does not change. The table of a saved version takes the same order of columns.

**Tech Stack:** Next.js 16, React 19, the Catalyst kit, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/43#issuecomment-8208230466 (version 5, Amendments 1 and 2 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 1 decisions, at 1b42353
- Spec decision: the spec adds its line to the sector `books` "under its rulings", but the commit de0f52f put it at the end of "How it is built" (docs/circuit/sectors/books.md:31), while its form, "(ruled 2026-12-30, #43)", is that of the section "Rulings"; either it stays there, or this branch moves it, unchanged, to the end of "Rulings" — decided: move it, unchanged, to the end of "Rulings"; Amendment 1, v4 (brainstormer, from the spec's section "Circuit")
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- In `src`, only `src/modules/books/components/entry-form.tsx` and the `Version` table of `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx` change, with their tests. Files under `src/components/catalyst/` are not edited. No text is added to or removed from `books.json`.
- The table has `dense` and `grid`. Header: `entry.account`, `entry.memo`, `entry.debit`, `entry.credit` (the last two right-aligned), and a last header cell with `entry.removeLine` as `sr-only` text only.
- One `TableRow` per line, keyed as before; each field keeps its `aria-label`. The cells of account and memo carry `min-w-48`, those of debit and credit `min-w-32`. The placeholders of debit, credit and memo go. Amounts are right-aligned with `tabular-nums`, by a class that reaches the kit's inner field.
- The hidden fields `position` and `asset` stay inside the line's first cell, in that order, because the action reads them by position. `asset` is sent only when `choice` is given.
- The block for the asset, unchanged inside, is the one cell, over all columns, of a second row directly below its line. This layout is the owner's choice. On a narrow screen a wrapper keeps the block as wide as the visible part of the table and in view while the table scrolls sideways (Amendment 2, the owner's choice).
- The last row of the body has `entry.total` in the memo's column and the two totals, in `Strong`, under their columns.
- Below the table the button that adds a line, and after it, only while the totals differ, one element that holds `entry.difference` and the amount.
- The `Version` table: account, memo, debit, credit, and last the asset where the page shows it. `grid` is not added there.
- A narrow screen scrolls the table sideways, never the page. Everything can be done with the keyboard.
- Buttons that wait use `PendingButton`, never `disabled={pending}`.
- The circuit line in `docs/circuit/sectors/books.md` moves, unchanged, to the end of "Rulings"; nobody rewords it.

**While a lap runs:** run only the commands the task names. Nobody runs `npm run check`. The tests of one checkout share a database and `.next`, so runs of `npm test` and `npm run test:e2e` go one after the other; lint may run beside them.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one change: the tests that find a line by its list item break the moment the list goes |
| 2 | 2 | the sweep of review #1: both items are small and belong to the same table |

### Task 1: The table

**Files:**
- Modify: `src/modules/books/components/entry-form.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Create: `src/modules/books/components/entry-form.test.tsx`
- Modify: `docs/circuit/sectors/books.md`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `tests/e2e/books.spec.ts`
- Test: `tests/e2e/assets.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `EntryForm` with the same props as before.

The code below was run as a whole before this plan was written: types, lint, the unit tests and both browser specs passed, and at 375 pixels only the table scrolled.

- [ ] **Step 1: Write the new test**

File `src/modules/books/components/entry-form.test.tsx`:

````tsx
import { loadMessages } from '@/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { EntryForm } from './entry-form'

const account = (id: string, code: string, name: string) => ({ id, code, name, archived: false })
const choice = {
  accounts: ['land'],
  assets: [{ id: 'plot', label: 'Tanah Contoh (2020)', readable: true }],
  mayCreate: true,
  country: 'ID',
}

/** The form for an entry that has 5.00 on a fixed asset and `credit` on cash, as text. */
async function render(credit: string, withChoice = true) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      <EntryForm
        action={async () => ({ ok: true })}
        taxpayer="the-taxpayer"
        currency="IDR"
        accounts={[account('land', '1500', 'Fixed assets'), account('cash', '1000', 'Cash')]}
        choice={withChoice ? choice : undefined}
        date="2026-03-01"
        entry={{
          id: 'the-entry',
          version: 1,
          cancelled: false,
          description: 'Contoh',
          lines: [
            { account: 'land', debit: '5.00', credit: '', memo: '', position: 1, asset: 'plot' },
            { account: 'cash', debit: '', credit, memo: '', position: 2 },
          ],
        }}
      />
    </NextIntlClientProvider>
  )
  return html.replaceAll('\u00a0', ' ')
}
const rowsOf = (html: string) => html.match(/<tbody.*<\/tbody>/)![0].match(/<tr.*?<\/tr>/g)!

test('the difference is shown only while the totals differ', async () => {
  const equal = await render('5.00')
  expect(rowsOf(equal).at(-1)).toMatch(/>Total<.*IDR 5\.00.*IDR 5\.00/)
  expect(equal).not.toContain('Difference')

  const unequal = await render('3.00')
  expect(rowsOf(unequal).at(-1)).toMatch(/>Total<.*IDR 5\.00.*IDR 3\.00/)
  expect(unequal).toMatch(/Difference <strong[^>]*>IDR 2\.00</)
})

test('a line whose account takes an asset has a second row for it, over all columns', async () => {
  const [land, asset, cash, total, ...more] = rowsOf(await render('5.00'))
  expect(more).toEqual([])
  expect(land).toMatch(/name="position" value="1".*name="asset" value="plot".*name="account"/)
  expect(asset).toMatch(/^<tr[^>]*><td colSpan="5"[^>]*>.*aria-label="Asset"/)
  expect(asset.match(/<td/g)).toHaveLength(1)
  expect(cash).toMatch(/name="position" value="2".*name="asset" value="".*name="account"/)
  expect(total).toContain('>Total<')
})

test('without a choice of assets no line has a second row or sends an asset', async () => {
  const html = await render('5.00', false)
  expect(rowsOf(html)).toHaveLength(3)
  expect(html).not.toContain('name="asset"')
})

test('the hidden name of the last column stays inside the table, so that a phone scrolls the table and not the page', async () => {
  expect(await render('5.00')).toMatch(/<th class="relative [^>]*><span class="sr-only">Remove line<\/span>/)
})
````

- [ ] **Step 2: See it fail**

Run: `npm test -- src/modules/books/components/entry-form.test.tsx`
Expected: FAIL, all four tests on their own assertions or on the missing `<tbody` (the form still has a list).

- [ ] **Step 3: Change the form, the page and the other tests**

Save the patch below to a file outside the checkout and apply it with `git apply <file>`. Copy it with a script from this brief, do not retype it.

````diff
diff --git a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
index 62ab97b..2613991 100644
--- a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
@@ -44,9 +44,9 @@ async function Version({ version, currency, taxpayer, assets }: VersionProps) {
         <TableHead>
           <TableRow>
             <TableHeader>{t('account')}</TableHeader>
+            <TableHeader>{t('memo')}</TableHeader>
             <TableHeader className="text-right">{t('debit')}</TableHeader>
             <TableHeader className="text-right">{t('credit')}</TableHeader>
-            <TableHeader>{t('memo')}</TableHeader>
             {hasAssets && <TableHeader>{tLine('asset')}</TableHeader>}
           </TableRow>
         </TableHead>
@@ -56,9 +56,9 @@ async function Version({ version, currency, taxpayer, assets }: VersionProps) {
               <TableCell>
                 {code} {name}
               </TableCell>
+              <TableCell className="whitespace-normal">{memo}</TableCell>
               <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
               <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
-              <TableCell className="whitespace-normal">{memo}</TableCell>
               {hasAssets && (
                 <TableCell className="whitespace-normal">
                   {asset && <TextLink href={`/books/${taxpayer}/assets/${asset}`}>{assets.get(asset)}</TextLink>}
diff --git a/src/app/(app)/books/books.test.tsx b/src/app/(app)/books/books.test.tsx
index 01b4575..21c7d7e 100644
--- a/src/app/(app)/books/books.test.tsx
+++ b/src/app/(app)/books/books.test.tsx
@@ -90,6 +90,8 @@ const sale = (date = '2026-03-01', amount = 5) =>
     ['1000', amount],
     ['4000', -amount],
   ])
+const headersOf = (html: string) =>
+  [...html.matchAll(/<th[ >].*?<\/th>/g)].map(([cell]) => cell.replace(/<[^>]*>/g, ''))
 const contains = (html: string, texts: string[]) => {
   for (const text of texts) expect(html).toContain(text)
 }
@@ -223,6 +225,18 @@ test('the form of a new entry offers the accounts to post to that are not archiv
   for (const text of ['4000 Income', 'Kas Siti']) expect(html).not.toContain(text)
 })
 
+test('the lines of the form are one table, with a row for each and one for the totals', async () => {
+  const html = await newEntry()
+  const form = html.match(/<form.*?<\/form>/)![0]
+  expect(form.match(/<table/g)).toHaveLength(1)
+  expect(headersOf(form)).toEqual(['Account', 'Memo', 'Debit', 'Credit', 'Remove line'])
+  const rows = form.match(/<tr.*?<\/tr>/g)!
+  expect(rows).toHaveLength(4)
+  expect(rows.filter((row) => row.includes('name="account"'))).toHaveLength(2)
+  expect(rows[3]).toMatch(/>Total<.*IDR 0\.00.*IDR 0\.00/)
+  expect(form).not.toContain('placeholder=')
+})
+
 test('the page of an entry shows its versions, and the form with the current one', async () => {
   const entry = await sale()
   await cancelEntry(taxpayer, entry, 1)
@@ -385,6 +399,7 @@ test('the page of an entry links the asset of a line and has the files, and tell
   ]
   const entry = await enterWith(taxpayer, '2026-03-01', lines)
   const html = await entryPage(entry)
+  expect(headersOf(html.match(/<table.*?<\/table>/)![0])).toEqual(['Account', 'Memo', 'Debit', 'Credit', 'Asset'])
   // In the current version and in the timeline.
   expect(html.split(`href="/books/${taxpayer}/assets/${asset}">Tanah Contoh (2020)</a>`)).toHaveLength(3)
   expect(html).toContain(`<input type="hidden" name="asset" value="${asset}"/>`)
diff --git a/src/modules/books/components/entry-form.tsx b/src/modules/books/components/entry-form.tsx
index 3304967..f081f3e 100644
--- a/src/modules/books/components/entry-form.tsx
+++ b/src/modules/books/components/entry-form.tsx
@@ -4,12 +4,13 @@ import { Button } from '@/components/catalyst/button'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
+import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
 import { Strong, Text } from '@/components/catalyst/text'
 import { AssetFields, type AssetFieldValues } from '@/components/ui/asset-fields'
 import { FormError } from '@/components/ui/form-error'
 import { PendingButton } from '@/components/ui/pending-button'
 import { useLocale, useTranslations } from 'next-intl'
-import { useState } from 'react'
+import { Fragment, useState } from 'react'
 import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
 import { useFormAction, type FormAction } from './use-form-action'
 
@@ -41,6 +42,8 @@ type Props = {
 const empty: Line = { account: '', debit: '', credit: '', memo: '', asset: '' }
 /** Stands for a new asset among the ids. */
 const NEW = 'new'
+/** The kit's `Input` puts its classes around the field, not on it. */
+const amountField = '[&_input]:text-right [&_input]:tabular-nums'
 
 /** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
 export function EntryForm({ action, taxpayer, currency, accounts, choice, date, entry }: Props) {
@@ -103,97 +106,139 @@ export function EntryForm({ action, taxpayer, currency, accounts, choice, date,
         </Field>
       </div>
 
-      <ol className="space-y-4">
-        {lines.map(({ key, account, debit, credit, memo, asset, position, was, named, unmade }) => (
-          <li key={key} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
-            <input type="hidden" name="position" value={position} />
-            {choice && <input type="hidden" name="asset" value={asset === NEW ? JSON.stringify(unmade) : asset} />}
-            <Select
-              name="account"
-              aria-label={t('entry.account')}
-              value={account}
-              onChange={(event) => changeAccount(key, event.target.value)}
-            >
-              <option value="">{t('entry.account')}</option>
-              {accounts
-                .filter(({ id, archived }) => !archived || id === was)
-                .map(({ id, code, name }) => (
-                  <option key={id} value={id}>
-                    {code} {name}
-                  </option>
-                ))}
-            </Select>
-            <Input
-              name="debit"
-              aria-label={t('entry.debit')}
-              placeholder={t('entry.debit')}
-              inputMode="decimal"
-              autoComplete="off"
-              value={debit}
-              onChange={(event) => change(key, { debit: event.target.value })}
-            />
-            <Input
-              name="credit"
-              aria-label={t('entry.credit')}
-              placeholder={t('entry.credit')}
-              inputMode="decimal"
-              autoComplete="off"
-              value={credit}
-              onChange={(event) => change(key, { credit: event.target.value })}
-            />
-            <Input
-              name="memo"
-              aria-label={t('entry.memo')}
-              placeholder={t('entry.memo')}
-              value={memo}
-              onChange={(event) => change(key, { memo: event.target.value })}
-            />
-            <Button
-              type="button"
-              plain
-              disabled={lines.length <= 2}
-              onClick={() => setLines(lines.filter((line) => line.key !== key))}
-            >
-              {t('entry.removeLine')}
-            </Button>
-            {choice?.accounts.includes(account) && (
-              <div className="space-y-4 sm:col-span-full">
-                <Select
-                  className="sm:max-w-md"
-                  aria-label={t('line.asset')}
-                  value={asset}
-                  onChange={(event) => change(key, { asset: event.target.value })}
-                >
-                  <option value="">{t('line.noAsset')}</option>
-                  {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
-                  {choice.assets
-                    .filter(({ id, readable }) => readable || id === named)
-                    .map(({ id, label }) => (
-                      <option key={id} value={id}>
-                        {label}
-                      </option>
-                    ))}
-                </Select>
-                {asset === NEW && (
-                  <AssetFields
-                    values={unmade}
-                    onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
+      <Table dense grid>
+        <TableHead>
+          <TableRow>
+            <TableHeader>{t('entry.account')}</TableHeader>
+            <TableHeader>{t('entry.memo')}</TableHeader>
+            <TableHeader className="text-right">{t('entry.debit')}</TableHeader>
+            <TableHeader className="text-right">{t('entry.credit')}</TableHeader>
+            {/* The hidden text is placed absolutely, so without `relative` it would widen the page and not the table. */}
+            <TableHeader className="relative">
+              <span className="sr-only">{t('entry.removeLine')}</span>
+            </TableHeader>
+          </TableRow>
+        </TableHead>
+        <TableBody>
+          {lines.map(({ key, account, debit, credit, memo, asset, position, was, named, unmade }) => (
+            <Fragment key={key}>
+              <TableRow>
+                <TableCell className="min-w-48">
+                  <input type="hidden" name="position" value={position} />
+                  {choice && (
+                    <input type="hidden" name="asset" value={asset === NEW ? JSON.stringify(unmade) : asset} />
+                  )}
+                  <Select
+                    name="account"
+                    aria-label={t('entry.account')}
+                    value={account}
+                    onChange={(event) => changeAccount(key, event.target.value)}
+                  >
+                    <option value="">{t('entry.account')}</option>
+                    {accounts
+                      .filter(({ id, archived }) => !archived || id === was)
+                      .map(({ id, code, name }) => (
+                        <option key={id} value={id}>
+                          {code} {name}
+                        </option>
+                      ))}
+                  </Select>
+                </TableCell>
+                <TableCell className="min-w-48">
+                  <Input
+                    name="memo"
+                    aria-label={t('entry.memo')}
+                    value={memo}
+                    onChange={(event) => change(key, { memo: event.target.value })}
                   />
-                )}
-              </div>
-            )}
-          </li>
-        ))}
-      </ol>
+                </TableCell>
+                <TableCell className="min-w-32">
+                  <Input
+                    className={amountField}
+                    name="debit"
+                    aria-label={t('entry.debit')}
+                    inputMode="decimal"
+                    autoComplete="off"
+                    value={debit}
+                    onChange={(event) => change(key, { debit: event.target.value })}
+                  />
+                </TableCell>
+                <TableCell className="min-w-32">
+                  <Input
+                    className={amountField}
+                    name="credit"
+                    aria-label={t('entry.credit')}
+                    inputMode="decimal"
+                    autoComplete="off"
+                    value={credit}
+                    onChange={(event) => change(key, { credit: event.target.value })}
+                  />
+                </TableCell>
+                <TableCell>
+                  <Button
+                    type="button"
+                    plain
+                    disabled={lines.length <= 2}
+                    onClick={() => setLines(lines.filter((line) => line.key !== key))}
+                  >
+                    {t('entry.removeLine')}
+                  </Button>
+                </TableCell>
+              </TableRow>
+              {choice?.accounts.includes(account) && (
+                <TableRow>
+                  <TableCell colSpan={5}>
+                    <div className="space-y-4">
+                      <Select
+                        className="sm:max-w-md"
+                        aria-label={t('line.asset')}
+                        value={asset}
+                        onChange={(event) => change(key, { asset: event.target.value })}
+                      >
+                        <option value="">{t('line.noAsset')}</option>
+                        {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
+                        {choice.assets
+                          .filter(({ id, readable }) => readable || id === named)
+                          .map(({ id, label }) => (
+                            <option key={id} value={id}>
+                              {label}
+                            </option>
+                          ))}
+                      </Select>
+                      {asset === NEW && (
+                        <AssetFields
+                          values={unmade}
+                          onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
+                        />
+                      )}
+                    </div>
+                  </TableCell>
+                </TableRow>
+              )}
+            </Fragment>
+          ))}
+          <TableRow>
+            <TableCell />
+            <TableCell>{t('entry.total')}</TableCell>
+            <TableCell className="text-right tabular-nums">
+              <Strong>{show(debit)}</Strong>
+            </TableCell>
+            <TableCell className="text-right tabular-nums">
+              <Strong>{show(credit)}</Strong>
+            </TableCell>
+            <TableCell />
+          </TableRow>
+        </TableBody>
+      </Table>
       <Button type="button" outline onClick={add}>
         {t('entry.addLine')}
       </Button>
 
-      <Text>
-        {t('entry.total')}: {t('entry.debit')} <Strong>{show(debit)}</Strong> · {t('entry.credit')}{' '}
-        <Strong>{show(credit)}</Strong> · {t('entry.difference')}{' '}
-        <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
-      </Text>
+      {debit !== credit && (
+        <Text>
+          {t('entry.difference')} <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
+        </Text>
+      )}
       <FormError text={refusal} />
       <PendingButton pending={pending}>{t(entry?.cancelled ? 'entry.restore' : 'save')}</PendingButton>
     </form>
diff --git a/tests/e2e/assets.spec.ts b/tests/e2e/assets.spec.ts
index ee7ed6c..c93a6ac 100644
--- a/tests/e2e/assets.spec.ts
+++ b/tests/e2e/assets.spec.ts
@@ -35,8 +35,9 @@ async function fillEntry(page: Page, books: string, date: string, description: s
   const entry = page.getByRole('form', { name: 'Jurnal baru' })
   await entry.getByLabel('Tanggal').fill(date)
   await entry.getByLabel('Keterangan').fill(description)
+  const rows = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
   for (const [index, { account, debit, credit }] of lines.entries()) {
-    const line = entry.getByRole('listitem').nth(index)
+    const line = rows.nth(index)
     await line.getByLabel('Akun').selectOption({ label: account })
     if (debit) await line.getByLabel('Debit').fill(debit)
     if (credit) await line.getByLabel('Kredit').fill(credit)
@@ -90,7 +91,11 @@ test('an asset from its purchase to its sale, with its files, a payment and an a
   const paid = payment.getByLabel('Aset', { exact: true })
   await paid.selectOption({ label: 'Tanah Contoh (2023)' })
   // An account that takes no asset clears the choice, so it does not come back with the next one.
-  const account = payment.getByRole('listitem').first().getByLabel('Akun')
+  const account = payment
+    .getByRole('row')
+    .filter({ has: page.getByLabel('Akun') })
+    .first()
+    .getByLabel('Akun')
   await account.selectOption({ label: '1000 Kas' })
   await expect(paid).toHaveCount(0)
   await account.selectOption({ label: '5100 Pajak' })
diff --git a/tests/e2e/books.spec.ts b/tests/e2e/books.spec.ts
index 7fd0248..1836773 100644
--- a/tests/e2e/books.spec.ts
+++ b/tests/e2e/books.spec.ts
@@ -24,13 +24,14 @@ test('a user opens books, saves an entry, changes it and finds it on the balance
 
   await page.getByRole('link', { name: 'Jurnal baru' }).click()
   const entry = page.getByRole('form', { name: 'Jurnal baru' })
-  const line = (index: number) => entry.getByRole('listitem').nth(index)
+  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
+  const line = (index: number) => lines.nth(index)
   await entry.getByLabel('Tanggal').fill('2026-03-01')
   await entry.getByLabel('Keterangan').fill('Penjualan pertama')
   await entry.getByRole('button', { name: 'Tambah baris' }).click()
-  await expect(entry.getByRole('listitem')).toHaveCount(3)
+  await expect(lines).toHaveCount(3)
   await line(2).getByRole('button', { name: 'Hapus baris' }).click()
-  await expect(entry.getByRole('listitem')).toHaveCount(2)
+  await expect(lines).toHaveCount(2)
   await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
   await line(0).getByLabel('Debit').fill('1500000,50')
   await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
@@ -53,12 +54,13 @@ test('a user opens books, saves an entry, changes it and finds it on the balance
   await page.getByRole('link', { name: '1', exact: true }).click()
 
   const change = page.getByRole('form', { name: 'Jurnal' })
-  await change.getByRole('listitem').nth(0).getByLabel('Debit').fill('2000000')
-  await change.getByRole('listitem').nth(1).getByLabel('Kredit').fill('2000000')
+  const changed = change.getByRole('row').filter({ has: page.getByLabel('Akun') })
+  await changed.nth(0).getByLabel('Debit').fill('2000000')
+  await changed.nth(1).getByLabel('Kredit').fill('2000000')
   await change.getByRole('button', { name: 'Simpan' }).click()
   await expect(page.getByText(/^Versi 2, /)).toBeVisible()
   await expect(page.getByText(/^Versi 1, /)).toBeVisible()
-  await expect(change.getByRole('listitem').nth(0).getByLabel('Debit')).toHaveValue('2000000.00')
+  await expect(changed.nth(0).getByLabel('Debit')).toHaveValue('2000000.00')
 
   // The form rests on the version just saved, so the next step is not refused.
   await page.getByRole('button', { name: 'Batalkan jurnal' }).click()
````

Then move the last line of `docs/circuit/sectors/books.md`, the one that ends `(ruled 2026-12-30, #43)`, without any change to it, to directly below the last line of its section "Rulings" (the one on the cash-flow report). `git diff --stat docs` shows one line added and one removed.

- [ ] **Step 4: See everything pass**

Run, one after the other:

```bash
npx prettier --check src tests && npx eslint src tests && npm run typecheck
npm test -- src/modules/books/components "src/app/(app)/books/books.test.tsx" "src/app/(app)/assets/assets.test.tsx"
npm run test:e2e -- tests/e2e/books.spec.ts tests/e2e/assets.spec.ts
```

Expected: all pass (34 unit tests, 5 browser tests).

- [ ] **Step 5: Commit**

```bash
git add src tests docs/circuit
git commit -m "feat: the lines of the journal form are a table (#43)"
```

- [ ] **Step 6: Prove the tests**

For each break: make it, run the named file with `npm test --`, see the named test fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so.

| Break | File to run | Must fail |
|---|---|---|
| in `entry-form.tsx`, `{debit !== credit && (` becomes `{(debit !== credit \|\| true) && (` | `entry-form.test.tsx` | the difference is shown only while the totals differ |
| `colSpan={5}` goes | `entry-form.test.tsx` | a line whose account takes an asset has a second row |
| `name="position" value={position}` sends `{key}` | `entry-form.test.tsx` | the same test |
| `className="relative"` of the last header cell goes | `entry-form.test.tsx` | the hidden name of the last column stays inside the table |
| the header cell of the memo moves behind that of credit | `books.test.tsx` | the lines of the form are one table |
| the same in the `Version` table of `page.tsx` | `books.test.tsx` | the page of an entry links the asset of a line |

After the last one `git status --short` is empty.

## Sweep

From review #1 at 748e941, by Amendment 2 (v5): `headersOf` misses a header cell without text, and on a phone the block for an asset is as wide as the whole table.

### Task 2: The header cells are counted, and the block for an asset fits the screen

**Files:**
- Modify: `src/modules/books/components/entry-form.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `tests/e2e/assets.spec.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: the table of `EntryForm` and `headersOf` in `books.test.tsx`, both from Task 1.
- Produces: nothing another task uses.

The code below was run before this section was written: the browser tests passed, at 375 and 700 pixels the block was as wide as the visible part, and at 1280 it was as wide as before.

- [ ] **Step 1: Write the failing checks**

Apply this patch (first `diff` block of the brief) with `git apply`; copy it with a script, do not retype it.

````diff
diff --git a/src/app/(app)/books/books.test.tsx b/src/app/(app)/books/books.test.tsx
index cf10459..ae67893 100644
--- a/src/app/(app)/books/books.test.tsx
+++ b/src/app/(app)/books/books.test.tsx
@@ -90,7 +90,9 @@ const sale = (date = '2026-03-01', amount = 5) =>
     ['1000', amount],
     ['4000', -amount],
   ])
-const headersOf = (html: string) => [...html.matchAll(/<th[ >].*?>([^<>]+)<\//g)].map(([, text]) => text)
+/** The text of each header cell, empty for a cell without one. */
+const headersOf = (html: string) =>
+  [...html.matchAll(/<th(?=[ >]).*?<\/th>/g)].map(([cell]) => cell.match(/>([^<>]+)</)?.[1] ?? '')
 const contains = (html: string, texts: string[]) => {
   for (const text of texts) expect(html).toContain(text)
 }
diff --git a/tests/e2e/assets.spec.ts b/tests/e2e/assets.spec.ts
index c93a6ac..c50fc0e 100644
--- a/tests/e2e/assets.spec.ts
+++ b/tests/e2e/assets.spec.ts
@@ -139,6 +139,32 @@ test('an asset from its purchase to its sale, with its files, a payment and an a
   await expect(row).toContainText('900.000,00')
 })
 
+test('on a phone the fields of a new asset are as wide as the screen and stay in view beside the lines', async ({
+  page,
+}) => {
+  const books = await openBooks(page, await createUser())
+  await page.setViewportSize({ width: 375, height: 800 })
+  const entry = await fillEntry(page, books, '2023-03-01', 'Beli tanah', [
+    { account: '1500 Aset tetap', debit: '5' },
+    { account: '1000 Kas', credit: '5' },
+  ])
+  await entry.getByLabel('Aset', { exact: true }).selectOption({ label: 'Aset baru' })
+  const scrolled = (left: number) =>
+    entry.getByRole('table').evaluate((table, left) => {
+      const box = table.parentElement!.parentElement!
+      box.scrollLeft = left
+      return box.scrollLeft
+    }, left)
+  const name = entry.getByLabel('Nama aset')
+  for (const left of [0, 200]) {
+    expect(await scrolled(left)).toBe(left)
+    const { x, width } = (await name.boundingBox())!
+    expect(x).toBeGreaterThanOrEqual(0)
+    expect(x + width).toBeLessThanOrEqual(375)
+    expect(width).toBeGreaterThan(280)
+  }
+})
+
 test('files: a wrong one does not stop the others, a removal asks first, and who only views gets no button', async ({
   page,
   browser,
````

- [ ] **Step 2: See the browser test fail**

Run: `npm run test:e2e -- tests/e2e/assets.spec.ts`
Expected: FAIL in "on a phone the fields of a new asset are as wide as the screen and stay in view beside the lines", on `toBeLessThanOrEqual(375)`; the other two pass.

- [ ] **Step 3: Make the block fit**

Apply this patch (second `diff` block of the brief) in the same way. The wrapper is new; the block inside it is only indented.

````diff
diff --git a/src/modules/books/components/entry-form.tsx b/src/modules/books/components/entry-form.tsx
index f081f3e..da03b8a 100644
--- a/src/modules/books/components/entry-form.tsx
+++ b/src/modules/books/components/entry-form.tsx
@@ -44,6 +44,11 @@ const empty: Line = { account: '', debit: '', credit: '', memo: '', asset: '' }
 const NEW = 'new'
 /** The kit's `Input` puts its classes around the field, not on it. */
 const amountField = '[&_input]:text-right [&_input]:tabular-nums'
+/**
+ * As wide as the part of the table that is seen, and in view while the table scrolls sideways: `cqw` measures the box
+ * that scrolls, less the padding the kit gives a cell that is the first and the last of its row.
+ */
+const visiblePart = 'sticky left-2 w-[calc(100cqw-1rem)] sm:left-1 sm:w-[calc(100cqw-0.5rem)]'
 
 /** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
 export function EntryForm({ action, taxpayer, currency, accounts, choice, date, entry }: Props) {
@@ -106,7 +111,7 @@ export function EntryForm({ action, taxpayer, currency, accounts, choice, date,
         </Field>
       </div>
 
-      <Table dense grid>
+      <Table dense grid className="@container">
         <TableHead>
           <TableRow>
             <TableHeader>{t('entry.account')}</TableHeader>
@@ -188,29 +193,31 @@ export function EntryForm({ action, taxpayer, currency, accounts, choice, date,
               {choice?.accounts.includes(account) && (
                 <TableRow>
                   <TableCell colSpan={5}>
-                    <div className="space-y-4">
-                      <Select
-                        className="sm:max-w-md"
-                        aria-label={t('line.asset')}
-                        value={asset}
-                        onChange={(event) => change(key, { asset: event.target.value })}
-                      >
-                        <option value="">{t('line.noAsset')}</option>
-                        {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
-                        {choice.assets
-                          .filter(({ id, readable }) => readable || id === named)
-                          .map(({ id, label }) => (
-                            <option key={id} value={id}>
-                              {label}
-                            </option>
-                          ))}
-                      </Select>
-                      {asset === NEW && (
-                        <AssetFields
-                          values={unmade}
-                          onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
-                        />
-                      )}
+                    <div className={visiblePart}>
+                      <div className="space-y-4">
+                        <Select
+                          className="sm:max-w-md"
+                          aria-label={t('line.asset')}
+                          value={asset}
+                          onChange={(event) => change(key, { asset: event.target.value })}
+                        >
+                          <option value="">{t('line.noAsset')}</option>
+                          {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
+                          {choice.assets
+                            .filter(({ id, readable }) => readable || id === named)
+                            .map(({ id, label }) => (
+                              <option key={id} value={id}>
+                                {label}
+                              </option>
+                            ))}
+                        </Select>
+                        {asset === NEW && (
+                          <AssetFields
+                            values={unmade}
+                            onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
+                          />
+                        )}
+                      </div>
                     </div>
                   </TableCell>
                 </TableRow>
````

- [ ] **Step 4: See everything pass**

Run, one after the other (the first line may run beside the others):

```bash
npx prettier --check src tests && npx eslint src tests && npm run typecheck
npm test -- src/modules/books/components "src/app/(app)/books/books.test.tsx"
npm run test:e2e -- tests/e2e/books.spec.ts tests/e2e/assets.spec.ts
```

Expected: all pass (22 unit tests, 6 browser tests).

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "fix: the fields of an asset fit a narrow screen, and every header cell is counted (#43)"
```

- [ ] **Step 6: Prove the tests**

Make each break, see the named test fail on its own assertion, and restore with `git checkout -- <file>`. Quote each failure in one or two lines of the report.

| Break in `entry-form.tsx` | Run | Must fail |
|---|---|---|
| `<TableHeader />` added after the last header cell of the form | `npm test -- "src/app/(app)/books/books.test.tsx"` | the lines of the form are one table |
| `sticky left-2` becomes `left-2` in `visiblePart` | `npm run test:e2e -- tests/e2e/assets.spec.ts` | on a phone the fields of a new asset |

After the last one `git status --short` is empty.
