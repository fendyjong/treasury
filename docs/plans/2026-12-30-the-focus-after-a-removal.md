# After a removal the focus and the refusal are where they belong: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a file is removed in its dialog the focus is on the heading of the files, and a refused removal of a document is not shown again after Cancel.

**Architecture:** `FileList` remembers for which file an answer to a removal came, and an effect on the list of files moves the focus once its row is gone, after the dialog's own hand-back. The part of `RemoveDocumentForm` that is shown while asking becomes an inner component, so its answer leaves with it.

**Tech Stack:** Next.js 16, React 19, Headless UI, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/44#issuecomment-8212005939 (version 4, Amendments 1 and 2 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 1 decisions, at efe3567
- Spec decision: the spec says that after a refused removal nothing changes and the dialog stays with its text, but `deleteFile` refreshes the page after a refusal too (`refreshing` in `src/modules/files/file-actions.ts`), so when somebody else has already removed the file its row and the dialog leave with the refusal, and the spec does not say where the focus goes then — decided: whenever the row leaves the page with the answer, also with a refusal, the focus goes to the heading of the files; the refusal's text going with the dialog is accepted; while the row stays, a refusal changes nothing; Amendment 1, v3 (brainstormer, from the circuit's sector `platform`, #31)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The heading of the files has `tabIndex={-1}`. Files under `src/components/catalyst/` are not edited.
- After a removal, whether it succeeded or was refused because somebody else had removed the file, the focus is on that heading once the row is gone and the dialog has closed, however the dialog closed, unless the focus is then on a control outside that row, which keeps it. This holds after the last file too.
- After a removal that is refused while the row and its button stay, the dialog stays with its text. When the refusal takes the button away and leaves the row, the focus goes to the heading too (Amendment 2).
- On a document's page the question, the refusal, Cancel and the form with its `useActionState` are one inner component of the same file. The first button takes the focus back after Cancel as before, and a press still asks the server.
- No text is added or changed. No line is added to the circuit.
- In `tests/e2e/assets.spec.ts` only the test that begins with `files: a wrong one` changes; #43 edits the others.
- Two users in one browser test need two browser contexts.

**How a task gives its code:** a line ``Patch `<path>`:`` is followed by a diff for `git apply`. Copy the diff out of the brief by a script, not by retyping. The code was run once as a whole before the plan was written: types, lint, the unit tests and the browser tests of both files passed, and each break below failed as described.

**How a task proves its tests:** commit first, make one break, run the named test, see it fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. After the last one `git status --short` is empty.

**While a lap runs:** run only the commands a task names. Nobody runs `npm run check`. A build writes to `.next`, so two runs of `npm run test:e2e` in one checkout go one after the other. A new worktree needs `npm ci` and `npm run db:types` first.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | disjoint files; neither depends on anything |
| 2 | 3 | the sweep of review #1 |

### Task 1: The focus after a file was removed

**Files:**
- Modify: `src/components/ui/file-list.tsx`
- Test: `src/components/ui/file-list.test.tsx`
- Test: `tests/e2e/assets.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: nothing another task uses; the props of `FileList` stay as they are.

- [ ] **Step 1: Write the tests**

Patch `src/components/ui/file-list.test.tsx`:

````diff
diff --git a/src/components/ui/file-list.test.tsx b/src/components/ui/file-list.test.tsx
index 2ffaaf7..8505247 100644
--- a/src/components/ui/file-list.test.tsx
+++ b/src/components/ui/file-list.test.tsx
@@ -28,6 +28,8 @@ test('shows a file with its links, its size, who added it and the day in the zon
   expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}" target="_blank"[^>]*>nota.pdf</a>`))
   expect(html).toMatch(new RegExp(`<a href="/direct/files/${file.id}\\?download"[^>]*>Download</a>`))
   expect(html).toContain('1 kB · Budi Contoh, Dec 24, 2026')
+  // The focus can be put on the heading after a removal.
+  expect(html).toMatch(/<h2[^>]* tabindex="-1"[^>]*>Files<\/h2>/)
 })
 
 test.each([
````

Patch `tests/e2e/assets.spec.ts`:

````diff
diff --git a/tests/e2e/assets.spec.ts b/tests/e2e/assets.spec.ts
index ee7ed6c..a0d26c6 100644
--- a/tests/e2e/assets.spec.ts
+++ b/tests/e2e/assets.spec.ts
@@ -179,12 +179,49 @@ test('files: a wrong one does not stop the others, a removal asks first, and who
   await expect(dialog).toHaveCount(0)
   expect(sent).toBe(0)
 
+  const heading = files(page).getByRole('heading')
+  const add = files(page).getByRole('button', { name: 'Tambah foto atau berkas' })
+  const hold = () => {
+    let answer = () => {}
+    held = new Promise<void>((resolve) => (answer = resolve))
+    return () => answer()
+  }
+  await field.setInputFiles([sample('lima.pdf', '%PDF-1.7'), sample('enam.pdf', '%PDF-1.7')])
+  await expect(files(page).getByRole('listitem')).toHaveCount(4)
+  sent = 0
+
+  // Confirmed in the dialog, which would give the focus back to the button that had it before.
+  await add.focus()
+  await remove('lima.pdf').press('Enter')
+  const first = hold()
+  const confirmed = dialog.getByRole('button', { name: 'Hapus' })
+  await confirmed.press('Enter')
+  await expect(confirmed).toHaveAttribute('aria-disabled', 'true')
+  await confirmed.press('Enter')
+  first()
+  await expect(remove('lima.pdf')).toHaveCount(0)
+  await expect(dialog).toHaveCount(0)
+  await expect(heading).toBeFocused()
+  expect(sent).toBe(1)
+
+  // A control outside the row keeps the focus.
+  const second = hold()
+  await remove('enam.pdf').click()
+  await dialog.getByRole('button', { name: 'Hapus' }).click()
+  await page.keyboard.press('Escape')
+  await expect(dialog).toHaveCount(0)
+  await add.focus()
+  second()
+  await expect(remove('enam.pdf')).toHaveCount(0)
+  await expect(add).toBeFocused()
+  expect(sent).toBe(2)
+
+  // Closed while the answer was awaited; the second one is the last file.
   for (const [name, close] of [
     ['satu.pdf', () => dialog.getByRole('button', { name: 'Batal' }).click()],
     ['tiga.png', () => page.keyboard.press('Escape')],
   ] as const) {
-    let answer = () => {}
-    held = new Promise<void>((resolve) => (answer = resolve))
+    const answer = hold()
     await remove(name).click()
     const confirm = dialog.getByRole('button', { name: 'Hapus' })
     await confirm.click()
@@ -193,12 +230,30 @@ test('files: a wrong one does not stop the others, a removal asks first, and who
     await expect(dialog).toHaveCount(0)
     answer()
     await expect(remove(name)).toHaveCount(0)
+    await expect(heading).toBeFocused()
   }
-  expect(sent).toBe(2)
+  await expect(files(page).getByRole('listitem')).toHaveCount(0)
+  expect(sent).toBe(4)
 
   held = undefined
   await field.setInputFiles(sample('empat.pdf', '%PDF-1.7'))
   await expect(files(page).getByRole('link', { name: 'empat.pdf', exact: true })).toBeVisible()
+
+  // Somebody else removed the file while the dialog was open: the refusal takes the row away.
+  await field.setInputFiles(sample('tujuh.pdf', '%PDF-1.7'))
+  await add.focus()
+  await remove('tujuh.pdf').click()
+  const tab = await page.context().newPage()
+  await tab.goto(entry)
+  await files(tab).getByRole('button', { name: 'Hapus: tujuh.pdf' }).click()
+  await tab.getByRole('dialog').getByRole('button', { name: 'Hapus' }).click()
+  await expect(files(tab).getByRole('listitem')).toHaveCount(1)
+  await tab.close()
+  await dialog.getByRole('button', { name: 'Hapus' }).click()
+  await expect(remove('tujuh.pdf')).toHaveCount(0)
+  await expect(dialog).toHaveCount(0)
+  await expect(heading).toBeFocused()
+
   await page.goto('/households')
   await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
   const access = page.getByRole('form', { name: 'Beri akses' })
````

- [ ] **Step 2: Run them to see them fail**

Run: `npm test -- src/components/ui/file-list.test.tsx`
Expected: FAIL, no `tabindex="-1"` on the heading.

Run: `npm run test:e2e -- assets.spec -g "files: a wrong"`
Expected: FAIL on the first `await expect(heading).toBeFocused()`.

- [ ] **Step 3: Write the code**

Patch `src/components/ui/file-list.tsx`:

````diff
diff --git a/src/components/ui/file-list.tsx b/src/components/ui/file-list.tsx
index d37e68b..902e786 100644
--- a/src/components/ui/file-list.tsx
+++ b/src/components/ui/file-list.tsx
@@ -6,7 +6,7 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Text } from '@/components/catalyst/text'
 import type { FileResult, FileRow } from '@/modules/files/files'
 import { useFormatter, useTranslations } from 'next-intl'
-import { useId, useRef, useState, type ChangeEvent } from 'react'
+import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
 import { fileTypes, maxFileSize } from './file-limits'
 import { FormError } from './form-error'
 import { PendingButton } from './pending-button'
@@ -40,6 +40,18 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
   const t = useTranslations('files')
   const format = useFormatter()
   const title = useId()
+  const answered = useRef<string>(undefined)
+
+  // Once the row of a file is gone with the answer to its removal, the focus that was in it or in its dialog goes to the
+  // heading. A refusal takes the row away too, when somebody else has removed the file.
+  useEffect(() => {
+    if (!answered.current || files.some(({ id }) => id === answered.current)) return
+    answered.current = undefined
+    // A control outside the row keeps the focus.
+    if (document.activeElement !== document.body) return
+    // The dialog has just queued its own hand-back, to whatever had the focus before; this one comes after it.
+    queueMicrotask(() => document.getElementById(title)?.focus())
+  }, [files, title])
 
   function sizeText(size: number) {
     const kB = Math.ceil(size / 1024)
@@ -50,7 +62,9 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
 
   return (
     <section aria-labelledby={title} className="space-y-4">
-      <Subheading id={title}>{t('title')}</Subheading>
+      <Subheading id={title} tabIndex={-1}>
+        {t('title')}
+      </Subheading>
       {files.length === 0 ? (
         <Text>{t('none')}</Text>
       ) : (
@@ -79,7 +93,7 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
                 >
                   {t('download')}
                 </a>
-                {remove && <RemoveFile file={file} remove={remove} />}
+                {remove && <RemoveFile file={file} remove={remove} onAnswer={() => (answered.current = file.id)} />}
               </div>
             </li>
           ))}
@@ -90,7 +104,9 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
   )
 }
 
-function RemoveFile({ file, remove }: { file: FileRow; remove: Action }) {
+type RemoveProps = { file: FileRow; remove: Action; onAnswer: () => void }
+
+function RemoveFile({ file, remove, onAnswer }: RemoveProps) {
   const t = useTranslations('files')
   const errorText = useErrorText()
   const [asking, setAsking] = useState(false)
@@ -109,6 +125,7 @@ function RemoveFile({ file, remove }: { file: FileRow; remove: Action }) {
     form.set('id', file.id)
     try {
       const answer = await remove(null, form)
+      onAnswer()
       if (answer.ok) setAsking(false)
       else setError(answer.error)
     } catch {
````

- [ ] **Step 4: See everything pass, and commit**

Run: `npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`, `npm test -- src/components/ui`, then `npm run test:e2e -- assets.spec`
Expected: everything passes.

```bash
git add src/components/ui/file-list.tsx src/components/ui/file-list.test.tsx tests/e2e/assets.spec.ts
git commit -m "fix: after a file is removed the focus is on the heading of the files (#44)"
```

- [ ] **Step 5: Breaks**, each run with `npm run test:e2e -- assets.spec -g "files: a wrong"`

1. In `file-list.tsx`, `queueMicrotask(() => document.getElementById(title)?.focus())` becomes `document.getElementById(title)?.focus()`: the test fails on the first `expect(heading).toBeFocused()`, because the dialog gives the focus back to the button that adds files.
2. In `file-list.tsx`, the line `if (document.activeElement !== document.body) return` is removed: the test fails on `expect(add).toBeFocused()`.
3. In `file-list.tsx`, `      onAnswer()` becomes `      if (answer.ok) onAnswer()`: the test fails on the last `expect(heading).toBeFocused()`, the one after the removal in a second tab.

### Task 2: The refusal goes with Cancel

**Files:**
- Modify: `src/modules/documents/components/remove-document-form.tsx`
- Test: `tests/e2e/documents.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: nothing another task uses; the props of `RemoveDocumentForm` stay as they are.

- [ ] **Step 1: Write the test**

Patch `tests/e2e/documents.spec.ts`:

````diff
diff --git a/tests/e2e/documents.spec.ts b/tests/e2e/documents.spec.ts
index e998365..ddd8dc7 100644
--- a/tests/e2e/documents.spec.ts
+++ b/tests/e2e/documents.spec.ts
@@ -147,3 +147,44 @@ test('whoever was given a look at one document sees its files and cannot change
   await expect(theirs.getByText('Anda tidak memiliki akses.')).toBeVisible()
   await other.close()
 })
+
+test('a refusal of the removal goes with Cancel and is not shown again before anything was sent anew', async ({
+  page,
+  browser,
+}) => {
+  const [user, friend] = [await createUser(), await createUser()]
+  await setUpAndSignIn(page, user)
+  await addToHousehold(page, '88')
+  const form = page.getByRole('form', { name: 'Beri akses' })
+  await form.getByRole('button', { name: 'Semua' }).click()
+  await form.getByLabel('Nama pengguna').fill(friend.username)
+  await form.getByRole('button', { name: 'Simpan' }).click()
+  const takeBack = page.getByRole('button', { name: `Cabut: ${friend.username}` })
+  await expect(takeBack).toBeVisible()
+
+  const other = await browser.newContext()
+  const theirs = await other.newPage()
+  await setUpAndSignIn(theirs, friend)
+  await theirs.goto(new URL(page.url()).pathname)
+  const remove = theirs.getByRole('button', { name: 'Hapus dokumen' })
+  const question = theirs.getByText('Ini tidak dapat dibatalkan.')
+  const refusal = theirs.getByText('Anda tidak memiliki akses.')
+  await expect(remove).toBeVisible()
+  await takeBack.click()
+  await expect(takeBack).toHaveCount(0)
+
+  await remove.click()
+  await expect(question).toBeVisible()
+  await expect(refusal).toHaveCount(0)
+  await remove.click()
+  await expect(refusal).toBeVisible()
+  await theirs.getByRole('button', { name: 'Batal' }).click()
+  await expect(question).toHaveCount(0)
+  await expect(remove).toBeFocused()
+  await remove.click()
+  await expect(question).toBeVisible()
+  await expect(refusal).toHaveCount(0)
+  await remove.click()
+  await expect(refusal).toBeVisible()
+  await other.close()
+})
````

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:e2e -- documents.spec -g "a refusal of the removal"`
Expected: FAIL on `await expect(refusal).toHaveCount(0)` after Cancel, with 1 received.

- [ ] **Step 3: Write the code**

Patch `src/modules/documents/components/remove-document-form.tsx`:

````diff
diff --git a/src/modules/documents/components/remove-document-form.tsx b/src/modules/documents/components/remove-document-form.tsx
index 3ed5427..bf36ade 100644
--- a/src/modules/documents/components/remove-document-form.tsx
+++ b/src/modules/documents/components/remove-document-form.tsx
@@ -15,38 +15,38 @@ type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answ
  * Removes a document after asking once more, and goes back to the list. It asks on the page and not in a dialog: a dialog
  * gives the focus back to the button that opened it, which is gone with the page.
  */
-export function RemoveDocumentForm({ action, document }: Props) {
+export function RemoveDocumentForm(props: Props) {
+  const t = useTranslations('documents')
+  // Null until it was first asked: only then does the button take the focus back.
+  const [asking, setAsking] = useState<boolean | null>(null)
+
+  if (asking) return <Asking {...props} onCancel={() => setAsking(false)} />
+  return (
+    <Button type="button" outline autoFocus={asking === false} onClick={() => setAsking(true)}>
+      {t('remove')}
+    </Button>
+  )
+}
+
+/** One asking. A refusal belongs to it, and goes with it after Cancel. */
+function Asking({ action, document, onCancel }: Props & { onCancel: () => void }) {
   const t = useTranslations('documents')
   const files = useTranslations('files')
   const access = useTranslations('access')
   const router = useRouter()
-  // Null until it was first asked: only then does the button take the focus back.
-  const [asking, setAsking] = useState<boolean | null>(null)
   const [answer, submit, pending] = useActionState(async (previous: Answer | null, form: FormData) => {
     const answer = await action(previous, form)
     if (answer.ok) router.push('/documents')
     return answer
   }, null)
 
-  if (!asking)
-    return (
-      <Button type="button" outline autoFocus={asking === false} onClick={() => setAsking(true)}>
-        {t('remove')}
-      </Button>
-    )
   return (
     <div className="space-y-4">
       <Text role="alert">{t('removeSure')}</Text>
       <FormError text={answer && !answer.ok ? access('denied') : undefined} />
       <div className="flex gap-2">
         {/* Hidden while the answer is awaited, and not taken away: it would take the focus when it comes back. */}
-        <Button
-          type="button"
-          outline
-          autoFocus
-          className={pending ? 'invisible' : undefined}
-          onClick={() => setAsking(false)}
-        >
+        <Button type="button" outline autoFocus className={pending ? 'invisible' : undefined} onClick={onCancel}>
           {files('cancel')}
         </Button>
         {/* Without the other button: when that one takes this form away, the focus must not go to the heading. */}
````

- [ ] **Step 4: See everything pass, and commit**

Run: `npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`, then `npm run test:e2e -- documents.spec`
Expected: everything passes. Step 2 was the break: the old code fails the new test.

```bash
git add src/modules/documents/components/remove-document-form.tsx tests/e2e/documents.spec.ts
git commit -m "fix: a refused removal of a document is not shown again after Cancel (#44)"
```

## Sweep

What review #1 found and Amendment 2 takes in.

### Task 3: The focus when a refusal takes the button and leaves the file

**Files:**
- Modify: `src/components/ui/file-list.tsx`
- Test: `tests/e2e/documents.spec.ts`

**Interfaces:**
- Depends: 1, 2
- Model: cheapest
- Consumes: the effect of `FileList` from Task 1 and the browser tests of documents from Task 2.
- Produces: nothing another task uses; the props of `FileList` stay as they are.

- [ ] **Step 1: Write the test**

Patch `tests/e2e/documents.spec.ts`:

````diff
diff --git a/tests/e2e/documents.spec.ts b/tests/e2e/documents.spec.ts
index ddd8dc7..08bd505 100644
--- a/tests/e2e/documents.spec.ts
+++ b/tests/e2e/documents.spec.ts
@@ -188,3 +188,46 @@ test('a refusal of the removal goes with Cancel and is not shown again before an
   await expect(refusal).toBeVisible()
   await other.close()
 })
+
+test('a refused removal of a file that takes the button away and leaves the file puts the focus on the heading', async ({
+  page,
+  browser,
+}) => {
+  const [user, friend] = [await createUser(), await createUser()]
+  await setUpAndSignIn(page, user)
+  await addToHousehold(page, '99')
+  await addFiles(page, sample('kk.pdf'))
+  await expect(files(page).getByRole('listitem')).toHaveCount(1)
+  const form = page.getByRole('form', { name: 'Beri akses' })
+  const takeBack = page.getByRole('button', { name: `Cabut: ${friend.username}` })
+  const give = async (preset: string) => {
+    await form.getByRole('button', { name: preset }).click()
+    await form.getByLabel('Nama pengguna').fill(friend.username)
+    await form.getByRole('button', { name: 'Simpan' }).click()
+    await expect(takeBack).toBeVisible()
+  }
+  await give('Semua')
+
+  const other = await browser.newContext()
+  const theirs = await other.newPage()
+  await setUpAndSignIn(theirs, friend)
+  await theirs.goto(new URL(page.url()).pathname)
+  const file = files(theirs).getByRole('link', { name: 'kk.pdf', exact: true })
+  const remove = files(theirs).getByRole('button', { name: 'Hapus: kk.pdf' })
+  const dialog = theirs.getByRole('dialog')
+  // The dialog would give the focus back to the link.
+  await file.focus()
+  await remove.press('Enter')
+  await expect(dialog).toContainText('kk.pdf')
+
+  await takeBack.click()
+  await expect(takeBack).toHaveCount(0)
+  await give('Hanya lihat')
+
+  await dialog.getByRole('button', { name: 'Hapus' }).click()
+  await expect(remove).toHaveCount(0)
+  await expect(dialog).toHaveCount(0)
+  await expect(file).toBeVisible()
+  await expect(files(theirs).getByRole('heading')).toBeFocused()
+  await other.close()
+})
````

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:e2e -- documents.spec -g "takes the button away"`
Expected: FAIL on the last `toBeFocused()`, the heading is inactive.

- [ ] **Step 3: Write the code**

Patch `src/components/ui/file-list.tsx`:

````diff
diff --git a/src/components/ui/file-list.tsx b/src/components/ui/file-list.tsx
index 902e786..5966e2c 100644
--- a/src/components/ui/file-list.tsx
+++ b/src/components/ui/file-list.tsx
@@ -43,15 +43,16 @@ export function FileList({ files, kind, record, timeZone, upload, remove }: Prop
   const answered = useRef<string>(undefined)
 
   // Once the row of a file is gone with the answer to its removal, the focus that was in it or in its dialog goes to the
-  // heading. A refusal takes the row away too, when somebody else has removed the file.
+  // heading. A refusal takes the row away too, when somebody else has removed the file, or only the button and its dialog,
+  // when the user may no longer remove files.
   useEffect(() => {
-    if (!answered.current || files.some(({ id }) => id === answered.current)) return
+    if (!answered.current || (remove && files.some(({ id }) => id === answered.current))) return
     answered.current = undefined
     // A control outside the row keeps the focus.
     if (document.activeElement !== document.body) return
     // The dialog has just queued its own hand-back, to whatever had the focus before; this one comes after it.
     queueMicrotask(() => document.getElementById(title)?.focus())
-  }, [files, title])
+  }, [files, remove, title])
 
   function sizeText(size: number) {
     const kB = Math.ceil(size / 1024)
````

- [ ] **Step 4: See everything pass, and commit**

Run: `npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`, `npm test -- src/components/ui`, then `npm run test:e2e -- assets.spec documents.spec`
Expected: everything passes. Step 2 was the break: the code without the change fails the new test.

```bash
git add src/components/ui/file-list.tsx tests/e2e/documents.spec.ts
git commit -m "fix: a refusal that takes the remove button away puts the focus on the heading of the files (#44)"
```
