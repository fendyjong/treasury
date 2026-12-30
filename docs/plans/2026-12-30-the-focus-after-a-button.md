# The focus stays where it was after a button was pressed: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Whoever presses a button that waits for an answer keeps the focus on it, or finds it on the heading above when the answer took the button away.

**Architecture:** One client component, `PendingButton`, wraps the kit's `Button` with `aria-disabled` in place of `disabled` and moves the focus in the clean-up of a layout effect. Every button with `disabled={pending}` becomes one.

**Tech Stack:** Next.js 16, React 19, Headless UI, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/31#issuecomment-8205497987 (version 5, Amendment 1 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 1 decision, at 521bc95
- Spec decision: the spec's rule moved the focus only when the button itself has it, but a form is also sent by the Enter key in a field, and the setup's first step then lost the focus — decided: the focus is passed on while the button, or anything in its form, has it, `(button.form ?? button).contains(document.activeElement)`, with one browser test for Enter in the field of the setup's code; Amendment 1, v5 (brainstormer, from the spec's Goal and its error path for the setup)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- `PendingButton` renders the kit's `Button`, with `type="submit"` unless another is given, `aria-disabled` when `pending`, and `aria-disabled:opacity-50`. It never sets `disabled`.
- While `pending`, a click calls `preventDefault()` and nothing else: no form is sent and a given `onClick` is not called.
- When the button is taken from the page while it, or anything in its form, has the focus, and it is not inside a dialog (`closest('[role="dialog"]')`), the focus goes to the first `h1`, `h2` or `h3` of the nearest `section` around it that is still on the page and has one, looking outward, and at last to the first inside the `main` that is on the page after the change. With none the focus stays where the browser puts it. The heading gets `tabindex="-1"`.
- `pending` is passed in; `useFormStatus` is not used. No new text, no message of success.
- After Task 2, `git grep -n "disabled={pending}" -- src` prints nothing, and `git grep -nE "(^|[^-])disabled=" -- src` prints only the button that removes a line in `entry-form.tsx`. The hidden, disabled first button of the form that switches a user off or on stays, and so do the ready-made choices of the grant form.
- Files under `src/components/catalyst/` are not edited. `period-form.tsx` is not touched.
- The circuit line is already in `docs/circuit/sectors/platform.md`; nobody writes it again.
- No DOM library, no new library. What needs a key or an effect is tested in `tests/e2e/`.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`), not by retyping. The code was run once as a whole before the plan was written: types, lint, the unit test and every browser test passed.

**How a task proves its tests:** each task lists breaks. Commit first, make one break, run the named test file, see the named test fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. After the last one `git status --short` is empty.

**While a lap runs:** run only the commands a task names. Nobody runs `npm run check`. A build writes to `.next`, so two runs of `npm run test:e2e` in one checkout go one after the other.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the button; the places need it |
| 2 | 2 | the same small change in every place, with the browser test that proves it |

### Task 1: The button

**Files:**
- Create: `src/components/ui/pending-button.tsx`
- Test: `src/components/ui/pending-button.test.tsx`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `PendingButton({ pending, ...props })` from `@/components/ui/pending-button`, where `props` are those of the kit's `Button` as a button, without `disabled`; it is a submit button unless `type` says otherwise.

- [ ] **Step 1: Write the test**

File `src/components/ui/pending-button.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PendingButton } from './pending-button'

// The kit's classes name `disabled` too, so the attributes are looked for without them.
const attributes = (html: string) => html.match(/<button[^>]*>/)![0].replace(/ class="[^"]*"/, '')

test('a button that waits says so and is not disabled', () => {
  const html = renderToStaticMarkup(<PendingButton pending>Save</PendingButton>)
  expect(attributes(html)).toContain(' aria-disabled="true"')
  expect(attributes(html)).not.toContain(' disabled')
})

test('a button that does not wait has neither', () => {
  const html = renderToStaticMarkup(<PendingButton pending={false}>Save</PendingButton>)
  expect(attributes(html)).not.toContain('disabled')
})

test('it sends its form unless told otherwise, and keeps the classes it is given', () => {
  const own = renderToStaticMarkup(<PendingButton pending={false}>Save</PendingButton>)
  expect(attributes(own)).toContain(' type="submit"')
  const other = renderToStaticMarkup(
    <PendingButton type="button" className="w-full" pending={false}>
      Add
    </PendingButton>
  )
  expect(attributes(other)).toContain(' type="button"')
  expect(other).toMatch(/class="[^"]*\bw-full\b[^"]*\baria-disabled:opacity-50\b/)
})
````

- [ ] **Step 2: See it fail**

Run: `npm test -- src/components/ui/pending-button.test.tsx`
Expected: FAIL, `./pending-button` cannot be found. The breaks of Step 6 show that the assertions tell right from wrong.

- [ ] **Step 3: Write the component**

File `src/components/ui/pending-button.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import clsx from 'clsx'
import { useLayoutEffect, useRef, type ComponentProps } from 'react'

type ButtonProps = Extract<ComponentProps<typeof Button>, { href?: never }>
type Props = { pending: boolean; disabled?: never } & ButtonProps

/** Moves the focus to the first heading of the nearest section that is still there and has one, else of the page. */
function focusHeading(sections: Element[]) {
  const places = [...sections.filter((section) => section.isConnected), document.querySelector('main')]
  const heading = places.map((place) => place?.querySelector<HTMLElement>('h1, h2, h3')).find((heading) => heading)
  heading?.setAttribute('tabindex', '-1')
  heading?.focus()
}

/**
 * A button that waits for an answer. It is never `disabled`, because the browser takes the focus from a disabled button;
 * a press while it waits does nothing. When the answer takes it from the page, the focus goes to the heading above it.
 */
export function PendingButton({ pending, onClick, ...props }: Props) {
  const ref = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const button = ref.current
    return () => {
      // A dialog gives the focus back itself.
      if (!button || button.closest('[role="dialog"]')) return
      // Enter in a field sends the form too, so the focus may be in any field of it.
      if (!(button.form ?? button).contains(document.activeElement)) return
      const sections: Element[] = []
      for (let at = button.closest('section'); at; at = at.parentElement?.closest('section') ?? null) sections.push(at)
      // The page still stands as it was; the change is done when this runs.
      queueMicrotask(() => focusHeading(sections))
    }
  }, [])

  return (
    <Button
      type="submit"
      {...props}
      ref={ref}
      aria-disabled={pending || undefined}
      className={clsx(props.className, 'aria-disabled:opacity-50')}
      onClick={(event) => (pending ? event.preventDefault() : onClick?.(event))}
    />
  )
}
````

- [ ] **Step 4: The guide**

In `docs/development.md`, under "Where things go", put this line directly after the item that begins "Before writing a component, look in `src/components/ui/`" and ends "says when a file there may be edited.":

```markdown
- A button that waits for an answer is `PendingButton` of `src/components/ui/`, never a `disabled` one: the browser takes
  the focus from a disabled button.
```

- [ ] **Step 5: See it pass, and commit**

Run at the same time: `npm test -- src/components/ui/pending-button.test.tsx`, `npm run typecheck`, `npx eslint src/components/ui`, `npx prettier --check src/components/ui/pending-button.tsx src/components/ui/pending-button.test.tsx`
Expected: 3 tests pass, and no complaint from the others.

```bash
git add src/components/ui/pending-button.tsx src/components/ui/pending-button.test.tsx docs/development.md
git commit -m "feat: a button that waits for an answer and keeps the focus (#31)"
```

- [ ] **Step 6: Breaks**, in `pending-button.tsx`, each run with `npm test -- src/components/ui/pending-button.test.tsx`

1. `aria-disabled={pending || undefined}` becomes `disabled={pending}` (and `disabled?: never` leaves the type, if the compiler matters to the run): "a button that waits says so and is not disabled" fails.
2. `type="submit"` is removed: "it sends its form unless told otherwise, and keeps the classes it is given" fails.
3. `props.className` is removed from the `clsx` call: the same test fails.

What the component does with the focus and with a second press needs a browser, and Task 2 tests it there.

### Task 2: Every place, and the browser test

**Files:**
- Modify: `src/app/(app)/households/new/household-forms.tsx`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Modify: `src/app/(app)/households/requests/request-forms.tsx`
- Modify: `src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx`
- Modify: `src/components/ui/file-list.tsx`
- Modify: `src/components/ui/grant-form.tsx`
- Modify: `src/components/ui/take-back-button.tsx`
- Modify: `src/modules/access/setup-form.tsx`
- Modify: `src/modules/access/sign-in-form.tsx`
- Modify: `src/modules/access/taxpayer-forms.tsx`
- Modify: `src/modules/books/components/account-form.tsx`
- Modify: `src/modules/books/components/cancel-entry-form.tsx`
- Modify: `src/modules/books/components/entry-form.tsx`
- Modify: `src/modules/books/components/open-form.tsx`
- Modify: `src/modules/books/components/private-form.tsx`
- Modify: `src/modules/books/components/remove-account-form.tsx`
- Test: `tests/e2e/focus.spec.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `PendingButton` from Task 1.

- [ ] **Step 1: Write the browser test**

File `tests/e2e/focus.spec.ts`:

````ts
import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

async function addTaxpayer(page: Page) {
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').press('Space')
  await expect(page.getByRole('link', { name: 'Akses: Toko Contoh' })).toBeVisible()
}

test('after the first step of the setup, and after the last, the focus is on the heading of the page', async ({
  page,
}) => {
  const user = await createUser()
  const heading = page.getByRole('heading', { level: 1 })
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').press('Space')
  await expect(page.locator('input[name=key]')).toBeAttached()
  await expect(heading).toBeFocused()

  await setUpAndSignIn(page, user)
  await expect(heading).toHaveText('Treasury')
  await expect(heading).toBeFocused()
})

test('Enter in a field of the first step of the setup leaves the focus on the heading too', async ({ page }) => {
  const user = await createUser()
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('input[name=setupCode]').press('Enter')
  await expect(page.locator('input[name=key]')).toBeAttached()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('giving access keeps the focus on the button, is sent once, and taking it back moves the focus to the heading', async ({
  page,
}) => {
  const user = await createUser()
  const friend = await createUser()
  await setUpAndSignIn(page, user)
  await addTaxpayer(page)
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()

  const form = page.getByRole('form', { name: 'Beri akses' })
  const name = form.getByLabel('Nama pengguna')
  const save = form.getByRole('button', { name: 'Simpan' })
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await name.fill(`${friend.username}-x`)
  await save.press('Space')
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
  await expect(save).toBeFocused()

  let sent = 0
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/access', async (route) => {
    if (route.request().method() === 'POST') {
      sent += 1
      await held
    }
    await route.continue()
  })
  await name.fill(friend.username)
  await save.press('Space')
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await expect(save).toBeFocused()
  await page.keyboard.press('Space')
  await name.press('Enter')
  await save.focus()
  answer()
  const back = page.getByRole('button', { name: `Cabut: ${friend.username}` })
  await expect(back).toBeVisible()
  await expect(save).not.toHaveAttribute('aria-disabled')
  await expect(save).toBeFocused()
  // React would send a second press only after the first answer, so what was sent is counted here.
  expect(sent).toBe(1)

  await back.press('Space')
  await expect(back).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('after a request is refused the focus is on the heading of its list', async ({ page, browser }) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  await theirs.goto('/households/people')
  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(`${siti.username}-b`)
  await add.getByRole('button', { name: 'Ajukan' }).press('Space')
  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await others.close()

  await page.goto('/households/requests')
  const refuse = page.getByRole('button', { name: 'Tolak' })
  await refuse.press('Space')
  await expect(refuse).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Menunggu' }).getByRole('heading')).toBeFocused()
})

test('a form that is made anew, and a move to another page, leave the focus on the heading above', async ({ page }) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  await setUpAndSignIn(page, siti)
  await page.context().clearCookies()
  await setUpAndSignIn(page, user)
  await addTaxpayer(page)
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).press('Space')
  await page.getByRole('link', { name: 'Daftar akun' }).click()

  const form = page.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('1910')
  await form.getByLabel('Nama').fill('Kas Kecil')
  await form.getByRole('button').press('Space')
  await expect(form.getByLabel('Kode')).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Tambah akun' })).toBeFocused()

  await page.getByRole('link', { name: 'Kas Kecil' }).click()
  await page.getByRole('button', { name: 'Hapus' }).press('Space')
  await expect(page).toHaveURL(/\/accounts$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Daftar akun: Toko Contoh')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await page.goto('/households/people')
  await page.getByRole('link', { name: 'Serahkan wajib pajak: Toko Contoh' }).click()
  const over = page.getByRole('form', { name: 'Serahkan wajib pajak' })
  await over.getByLabel('Kepada (nama pengguna)').fill(siti.username)
  await over.getByRole('checkbox', { name: 'Saya mengerti' }).click()
  await over.getByRole('button', { name: 'Serahkan' }).press('Space')
  await expect(page).toHaveURL('/households/people')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Orang dan perubahan')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})
````

- [ ] **Step 2: See it fail on the old buttons**

Run: `npm run test:e2e -- focus.spec`
Expected: FAIL, each of the tests on a `toBeFocused` or on `aria-disabled`. Quote one line for each. A test that passes here proves nothing: report it.

- [ ] **Step 3: Change every place**

Patch `src/app/(app)/households/new/household-forms.tsx`:

````diff
diff --git a/src/app/(app)/households/new/household-forms.tsx b/src/app/(app)/households/new/household-forms.tsx
index 8000fe2..62c4488 100644
--- a/src/app/(app)/households/new/household-forms.tsx
+++ b/src/app/(app)/households/new/household-forms.tsx
@@ -1,10 +1,10 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
+import { PendingButton } from '@/components/ui/pending-button'
 import { joinHousehold, startOwnHousehold } from '@/modules/access/people-actions'
 import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
@@ -38,9 +38,7 @@ export function StartHouseholdForm({ countries }: { countries: { code: string; n
         <Label>{t('confirm')}</Label>
       </CheckboxField>
       <PeopleAnswerText answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('start')}
-      </Button>
+      <PendingButton pending={pending}>{t('start')}</PendingButton>
     </form>
   )
 }
@@ -60,9 +58,7 @@ export function JoinHouseholdForm() {
         <Label>{t('confirm')}</Label>
       </CheckboxField>
       <PeopleAnswerText answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('join')}
-      </Button>
+      <PendingButton pending={pending}>{t('join')}</PendingButton>
     </form>
   )
 }
````

Patch `src/app/(app)/households/people/people-forms.tsx`:

````diff
diff --git a/src/app/(app)/households/people/people-forms.tsx b/src/app/(app)/households/people/people-forms.tsx
index 8c74b5d..199a0f2 100644
--- a/src/app/(app)/households/people/people-forms.tsx
+++ b/src/app/(app)/households/people/people-forms.tsx
@@ -1,8 +1,8 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
+import { PendingButton } from '@/components/ui/pending-button'
 import { addUser, deleteHousehold, saveSuccessor, switchUser } from '@/modules/access/people-actions'
 import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
@@ -23,9 +23,7 @@ export function AddUserForm() {
         <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
       </Field>
       <PeopleAnswerText answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('propose')}
-      </Button>
+      <PendingButton pending={pending}>{t('propose')}</PendingButton>
     </form>
   )
 }
@@ -59,12 +57,12 @@ export function SwitchUserForm({ others }: { others: { username: string; name: s
       </datalist>
       <PeopleAnswerText answer={answer} />
       <div className="flex gap-2">
-        <Button type="submit" name="to" value="off" outline disabled={pending}>
+        <PendingButton name="to" value="off" outline pending={pending}>
           {t('off')}
-        </Button>
-        <Button type="submit" name="to" value="on" outline disabled={pending}>
+        </PendingButton>
+        <PendingButton name="to" value="on" outline pending={pending}>
           {t('on')}
-        </Button>
+        </PendingButton>
       </div>
     </form>
   )
@@ -81,9 +79,7 @@ export function SuccessorForm() {
         <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
       </Field>
       <PeopleAnswerText answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('successor.save')}
-      </Button>
+      <PendingButton pending={pending}>{t('successor.save')}</PendingButton>
     </form>
   )
 }
@@ -95,9 +91,9 @@ export function DeleteHouseholdForm({ id, label }: { id: string; label: string }
   return (
     <form action={submit} aria-label={label} className="space-y-2">
       <input type="hidden" name="household" value={id} />
-      <Button type="submit" outline disabled={pending}>
+      <PendingButton outline pending={pending}>
         {t('delete')}
-      </Button>
+      </PendingButton>
       <PeopleAnswerText answer={answer} />
     </form>
   )
````

Patch `src/app/(app)/households/requests/request-forms.tsx`:

````diff
diff --git a/src/app/(app)/households/requests/request-forms.tsx b/src/app/(app)/households/requests/request-forms.tsx
index d8f831a..ce9db95 100644
--- a/src/app/(app)/households/requests/request-forms.tsx
+++ b/src/app/(app)/households/requests/request-forms.tsx
@@ -1,7 +1,7 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Text } from '@/components/catalyst/text'
+import { PendingButton } from '@/components/ui/pending-button'
 import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
 import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
@@ -17,12 +17,12 @@ export function AnswerForm({ id, about }: Props) {
     <form action={submit} aria-label={about} className="space-y-2">
       <input type="hidden" name="request" value={id} />
       <div className="flex gap-2">
-        <Button type="submit" name="answer" value="approve" disabled={pending}>
+        <PendingButton name="answer" value="approve" pending={pending}>
           {t('approve')}
-        </Button>
-        <Button type="submit" name="answer" value="refuse" outline disabled={pending}>
+        </PendingButton>
+        <PendingButton name="answer" value="refuse" outline pending={pending}>
           {t('refuse')}
-        </Button>
+        </PendingButton>
       </div>
       <PeopleAnswerText answer={answer} />
     </form>
@@ -36,9 +36,7 @@ export function ObjectForm({ id, about }: Props) {
   return (
     <form action={submit} aria-label={about} className="space-y-2">
       <input type="hidden" name="request" value={id} />
-      <Button type="submit" disabled={pending}>
-        {t('object')}
-      </Button>
+      <PendingButton pending={pending}>{t('object')}</PendingButton>
       <PeopleAnswerText answer={answer} />
     </form>
   )
@@ -51,9 +49,9 @@ export function WithdrawForm({ id, about }: Props) {
   return (
     <form action={submit} aria-label={about} className="space-y-2">
       <input type="hidden" name="request" value={id} />
-      <Button type="submit" outline disabled={pending}>
+      <PendingButton outline pending={pending}>
         {t('withdraw')}
-      </Button>
+      </PendingButton>
       <PeopleAnswerText answer={answer} />
     </form>
   )
@@ -66,9 +64,9 @@ export function SetupCodeForm({ id, name }: { id: string; name: string }) {
   return (
     <form action={submit} aria-label={name} className="space-y-2">
       <input type="hidden" name="user" value={id} />
-      <Button type="submit" outline disabled={pending}>
+      <PendingButton outline pending={pending}>
         {t('makeCode')}
-      </Button>
+      </PendingButton>
       <div role="status" className="empty:hidden">
         {answer?.ok && answer.code && <Text>{t('codeOnce', { name, code: answer.code })}</Text>}
       </div>
````

Patch `src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx`:

````diff
diff --git a/src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx b/src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx
index 20b5f8c..7c67a6a 100644
--- a/src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx
@@ -1,10 +1,10 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Text } from '@/components/catalyst/text'
+import { PendingButton } from '@/components/ui/pending-button'
 import { handTaxpayerOver } from '@/modules/access/people-actions'
 import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
@@ -36,9 +36,7 @@ export function HandOverForm({ taxpayer, offerOwn }: { taxpayer: string; offerOw
         <Label>{t('confirm')}</Label>
       </CheckboxField>
       <PeopleAnswerText answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('submit')}
-      </Button>
+      <PendingButton pending={pending}>{t('submit')}</PendingButton>
     </form>
   )
 }
````

Patch `src/components/ui/file-list.tsx`:

````diff
diff --git a/src/components/ui/file-list.tsx b/src/components/ui/file-list.tsx
index bf53ec1..d37e68b 100644
--- a/src/components/ui/file-list.tsx
+++ b/src/components/ui/file-list.tsx
@@ -9,6 +9,7 @@ import { useFormatter, useTranslations } from 'next-intl'
 import { useId, useRef, useState, type ChangeEvent } from 'react'
 import { fileTypes, maxFileSize } from './file-limits'
 import { FormError } from './form-error'
+import { PendingButton } from './pending-button'
 
 type Action = (previous: FileResult | null, form: FormData) => Promise<FileResult>
 
@@ -128,9 +129,9 @@ function RemoveFile({ file, remove }: { file: FileRow; remove: Action }) {
           <Button type="button" plain onClick={() => setAsking(false)}>
             {t('cancel')}
           </Button>
-          <Button type="button" color="red" disabled={pending} onClick={send}>
+          <PendingButton type="button" color="red" pending={pending} onClick={send}>
             {t('remove')}
-          </Button>
+          </PendingButton>
         </AlertActions>
       </Alert>
     </>
@@ -183,9 +184,9 @@ function AddFiles({ kind, record, upload }: { kind: string; record: string; uplo
         aria-label={t('add')}
         className="hidden"
       />
-      <Button type="button" outline disabled={sending !== undefined} onClick={() => field.current?.click()}>
+      <PendingButton type="button" outline pending={sending !== undefined} onClick={() => field.current?.click()}>
         {t('add')}
-      </Button>
+      </PendingButton>
       <p role="status" className="text-base/6 text-zinc-500 sm:text-sm/6 dark:text-zinc-400">
         {sending !== undefined && t('sending', { name: sending })}
       </p>
````

Patch `src/components/ui/grant-form.tsx`:

````diff
diff --git a/src/components/ui/grant-form.tsx b/src/components/ui/grant-form.tsx
index b895738..8683071 100644
--- a/src/components/ui/grant-form.tsx
+++ b/src/components/ui/grant-form.tsx
@@ -9,6 +9,7 @@ import { useTranslations } from 'next-intl'
 import { useActionState, useId, useState } from 'react'
 import { FormError } from './form-error'
 import { presetActions, presets } from './grant-presets'
+import { PendingButton } from './pending-button'
 
 type Props = {
   /** The people suggested. Any other user name can be typed. */
@@ -104,9 +105,7 @@ export function GrantForm({ users, groups, action, hidden }: Props) {
       </Field>
 
       <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
-      <Button type="submit" disabled={pending}>
-        {t('grants.save')}
-      </Button>
+      <PendingButton pending={pending}>{t('grants.save')}</PendingButton>
     </form>
   )
 }
````

Patch `src/components/ui/take-back-button.tsx`:

````diff
diff --git a/src/components/ui/take-back-button.tsx b/src/components/ui/take-back-button.tsx
index 70e75e7..9b1eac7 100644
--- a/src/components/ui/take-back-button.tsx
+++ b/src/components/ui/take-back-button.tsx
@@ -1,10 +1,10 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import type { Result } from '@/modules/access/grants'
 import { useTranslations } from 'next-intl'
 import { useActionState } from 'react'
 import { FormError } from './form-error'
+import { PendingButton } from './pending-button'
 
 type Props = {
   grantId: string
@@ -25,9 +25,9 @@ export function TakeBackButton({ grantId, action, hidden, label }: Props) {
       {Object.entries({ ...hidden, grantId }).map(([name, value]) => (
         <input key={name} type="hidden" name={name} value={value} />
       ))}
-      <Button type="submit" outline disabled={pending} aria-label={label}>
+      <PendingButton outline pending={pending} aria-label={label}>
         {t('grants.takeBack')}
-      </Button>
+      </PendingButton>
       <FormError text={answer && !answer.ok ? t(answer.error) : undefined} />
     </form>
   )
````

Patch `src/modules/access/setup-form.tsx`:

````diff
diff --git a/src/modules/access/setup-form.tsx b/src/modules/access/setup-form.tsx
index c9cc6d6..eed99f1 100644
--- a/src/modules/access/setup-form.tsx
+++ b/src/modules/access/setup-form.tsx
@@ -1,10 +1,10 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Code, Text } from '@/components/catalyst/text'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useActionState } from 'react'
 import { finishSetup, startSetup, type SetupStart } from './sign-in'
@@ -25,9 +25,9 @@ export function SetupForm() {
         <Input name="setupCode" autoComplete="off" required />
       </Field>
       <FormError text={answer ? t('setup.invalid') : undefined} />
-      <Button type="submit" className="w-full" disabled={pending}>
+      <PendingButton className="w-full" pending={pending}>
         {t('setup.continue')}
-      </Button>
+      </PendingButton>
     </form>
   )
 }
@@ -62,9 +62,9 @@ function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> })
         <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
       </Field>
       <FormError text={answer ? t(answer.error) : undefined} />
-      <Button type="submit" className="w-full" disabled={pending}>
+      <PendingButton className="w-full" pending={pending}>
         {t('finish')}
-      </Button>
+      </PendingButton>
     </form>
   )
 }
````

Patch `src/modules/access/sign-in-form.tsx`:

````diff
diff --git a/src/modules/access/sign-in-form.tsx b/src/modules/access/sign-in-form.tsx
index f6f37be..c31373f 100644
--- a/src/modules/access/sign-in-form.tsx
+++ b/src/modules/access/sign-in-form.tsx
@@ -1,9 +1,9 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useActionState } from 'react'
 import { signIn } from './sign-in'
@@ -27,9 +27,9 @@ export function SignInForm() {
         <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
       </Field>
       <FormError text={answer ? t(answer.error) : undefined} />
-      <Button type="submit" className="w-full" disabled={pending}>
+      <PendingButton className="w-full" pending={pending}>
         {t('submit')}
-      </Button>
+      </PendingButton>
     </form>
   )
 }
````

Patch `src/modules/access/taxpayer-forms.tsx`:

````diff
diff --git a/src/modules/access/taxpayer-forms.tsx b/src/modules/access/taxpayer-forms.tsx
index 28f0fc3..7486350 100644
--- a/src/modules/access/taxpayer-forms.tsx
+++ b/src/modules/access/taxpayer-forms.tsx
@@ -1,11 +1,11 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useActionState } from 'react'
 import type { TaxpayerAnswer } from './households'
@@ -42,9 +42,7 @@ export function AddTaxpayerForm({ action, offerSelf }: { action: Action; offerSe
         </CheckboxField>
       )}
       <Refusal answer={answer} />
-      <Button type="submit" disabled={pending}>
-        {t('add')}
-      </Button>
+      <PendingButton pending={pending}>{t('add')}</PendingButton>
     </form>
   )
 }
@@ -58,9 +56,9 @@ export function RenameTaxpayerForm({ action, id, name }: { action: Action; id: s
       <input type="hidden" name="taxpayer" value={id} />
       <div className="flex gap-2">
         <Input name="name" aria-label={t('name')} defaultValue={name} required />
-        <Button type="submit" outline disabled={pending}>
+        <PendingButton outline pending={pending}>
           {t('save')}
-        </Button>
+        </PendingButton>
       </div>
       <Refusal answer={answer} />
     </form>
````

Patch `src/modules/books/components/account-form.tsx`:

````diff
diff --git a/src/modules/books/components/account-form.tsx b/src/modules/books/components/account-form.tsx
index a780346..fa1987b 100644
--- a/src/modules/books/components/account-form.tsx
+++ b/src/modules/books/components/account-form.tsx
@@ -1,11 +1,11 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useState } from 'react'
 import { flowOfType, flows, types, type AccountType, type Flow } from '../standard-chart'
@@ -102,9 +102,7 @@ function AddAccountFields({ action, taxpayer, owners }: AddProps) {
         </Field>
       )}
       <FormError text={refusal} />
-      <Button type="submit" disabled={pending}>
-        {t('accounts.add')}
-      </Button>
+      <PendingButton pending={pending}>{t('accounts.add')}</PendingButton>
     </form>
   )
 }
@@ -140,9 +138,7 @@ export function ChangeAccountForm({ action, taxpayer, account }: ChangeProps) {
       <CodeAndName code={account.code} name={account.name} />
       {flow && <FlowField value={flow} onChange={setFlow} />}
       <FormError text={refusal} />
-      <Button type="submit" disabled={pending}>
-        {t('save')}
-      </Button>
+      <PendingButton pending={pending}>{t('save')}</PendingButton>
     </form>
   )
 }
````

Patch `src/modules/books/components/cancel-entry-form.tsx`:

````diff
diff --git a/src/modules/books/components/cancel-entry-form.tsx b/src/modules/books/components/cancel-entry-form.tsx
index 7fec457..1138bc9 100644
--- a/src/modules/books/components/cancel-entry-form.tsx
+++ b/src/modules/books/components/cancel-entry-form.tsx
@@ -1,7 +1,7 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useFormAction, type FormAction } from './use-form-action'
 
@@ -16,9 +16,9 @@ export function CancelEntryForm({ action, taxpayer, entry, version }: Props) {
       <input type="hidden" name="taxpayer" value={taxpayer} />
       <input type="hidden" name="entry" value={entry} />
       <input type="hidden" name="version" value={version} />
-      <Button type="submit" outline disabled={pending}>
+      <PendingButton outline pending={pending}>
         {t('cancel')}
-      </Button>
+      </PendingButton>
       <FormError text={refusal} />
     </form>
   )
````

Patch `src/modules/books/components/entry-form.tsx`:

````diff
diff --git a/src/modules/books/components/entry-form.tsx b/src/modules/books/components/entry-form.tsx
index 8c5079e..f826b87 100644
--- a/src/modules/books/components/entry-form.tsx
+++ b/src/modules/books/components/entry-form.tsx
@@ -6,6 +6,7 @@ import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
 import { Strong, Text } from '@/components/catalyst/text'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useLocale, useTranslations } from 'next-intl'
 import { useState } from 'react'
 import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
@@ -131,9 +132,7 @@ export function EntryForm({ action, taxpayer, currency, accounts, date, entry }:
         <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
       </Text>
       <FormError text={refusal} />
-      <Button type="submit" disabled={pending}>
-        {t(entry?.cancelled ? 'entry.restore' : 'save')}
-      </Button>
+      <PendingButton pending={pending}>{t(entry?.cancelled ? 'entry.restore' : 'save')}</PendingButton>
     </form>
   )
 }
````

Patch `src/modules/books/components/open-form.tsx`:

````diff
diff --git a/src/modules/books/components/open-form.tsx b/src/modules/books/components/open-form.tsx
index 890ea8b..9b03b6f 100644
--- a/src/modules/books/components/open-form.tsx
+++ b/src/modules/books/components/open-form.tsx
@@ -1,9 +1,9 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useFormAction, type FormAction } from './use-form-action'
 
@@ -20,9 +20,7 @@ export function OpenForm({ action, taxpayer, currency }: { action: FormAction; t
         <Input name="currency" defaultValue={currency} maxLength={3} autoCapitalize="characters" required />
       </Field>
       <FormError text={refusal} />
-      <Button type="submit" disabled={pending}>
-        {t('submit')}
-      </Button>
+      <PendingButton pending={pending}>{t('submit')}</PendingButton>
     </form>
   )
 }
````

Patch `src/modules/books/components/private-form.tsx`:

````diff
diff --git a/src/modules/books/components/private-form.tsx b/src/modules/books/components/private-form.tsx
index 97bc44e..2b6b5b6 100644
--- a/src/modules/books/components/private-form.tsx
+++ b/src/modules/books/components/private-form.tsx
@@ -1,9 +1,9 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
 import { Description, Label } from '@/components/catalyst/fieldset'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useFormAction, type FormAction } from './use-form-action'
 
@@ -24,9 +24,7 @@ export function PrivateForm({ action, taxpayer, account, isPrivate }: Props) {
         <Description>{t('accounts.privateHint')}</Description>
       </CheckboxField>
       <FormError text={refusal} />
-      <Button type="submit" disabled={pending}>
-        {t('save')}
-      </Button>
+      <PendingButton pending={pending}>{t('save')}</PendingButton>
     </form>
   )
 }
````

Patch `src/modules/books/components/remove-account-form.tsx`:

````diff
diff --git a/src/modules/books/components/remove-account-form.tsx b/src/modules/books/components/remove-account-form.tsx
index b44930d..3741570 100644
--- a/src/modules/books/components/remove-account-form.tsx
+++ b/src/modules/books/components/remove-account-form.tsx
@@ -1,7 +1,7 @@
 'use client'
 
-import { Button } from '@/components/catalyst/button'
 import { FormError } from '@/components/ui/form-error'
+import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useFormAction, type FormAction } from './use-form-action'
 
@@ -16,9 +16,9 @@ export function RemoveAccountForm({ action, taxpayer, account, archived }: Props
     <form {...form} className="space-y-2">
       <input type="hidden" name="taxpayer" value={taxpayer} />
       <input type="hidden" name="account" value={account} />
-      <Button type="submit" outline disabled={pending}>
+      <PendingButton outline pending={pending}>
         {t(archived ? 'unarchive' : 'remove')}
-      </Button>
+      </PendingButton>
       <FormError text={refusal} />
     </form>
   )
````

Then `git grep -nE "(^|[^-])disabled=" -- src` prints one line, the button that removes a line in `entry-form.tsx`.

- [ ] **Step 4: See everything pass, and commit**

Run at the same time: `npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`, `npm test -- src/components/ui`; then `npm run test:e2e` (all browser tests, about a minute).
Expected: everything passes.

```bash
git add src tests/e2e/focus.spec.ts
git commit -m "feat: every button that waits keeps the focus (#31)"
```

- [ ] **Step 5: Breaks**, each run with `npm run test:e2e -- focus.spec`

1. In `pending-button.tsx`, `onClick={(event) => (pending ? event.preventDefault() : onClick?.(event))}` becomes `onClick={onClick}` and `aria-disabled` is given as `data-waits={pending || undefined}`, because the kit's button itself holds back a press while `aria-disabled` is set: the test of giving access fails. If it fails on the attribute `aria-disabled` first, change that expectation to `data-waits` for this run, so that the number of requests sent is what fails.
2. In `pending-button.tsx`, `sections.filter((section) => section.isConnected)` becomes `[]`: the test of a refused request fails on the heading of its list.
3. In `pending-button.tsx`, the `queueMicrotask` line is removed: the test of the setup fails.
4. In `pending-button.tsx`, `!(button.form ?? button).contains(document.activeElement)` becomes `button !== document.activeElement`: the test of Enter in a field fails.
