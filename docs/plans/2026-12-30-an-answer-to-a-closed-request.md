# An answer that came too late for a request is said so: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Somebody who approves, refuses, objects to or withdraws a request that was closed a moment before is told that it was closed already.

**Architecture:** A client component `ClosedNotice` wraps the sections of the requests page and holds one `FormError` above them, outside every form. Through a context it gives the four forms a function `say(closed)`, which they call from a new third function of `usePeopleForm` that gets every answer.

**Tech Stack:** Next.js 16, React 19, next-intl, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/41#issuecomment-8208244148 (version 5, Amendment 1 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at e62ac0d
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The text is `requests.closed` of the screen text `people`, shown by the house component `FormError`. No text is added or changed, and no new look is made.
- The place is on the page from the start, empty, before the first section and outside every form.
- `say(true)` empties the place and fills it in the next frame (`requestAnimationFrame`), so a second such answer in a row is read out again. `say(false)` empties it. Outside a `ClosedNotice` the hook `useToldClosed()` returns a function that does nothing.
- `usePeopleForm(action, after?, told?)`: `told` is called inside the action with every answer, a refusal too, before `after`. `after` is unchanged.
- `AnswerForm`, `ObjectForm`, `WithdrawForm` and `ResetAnswerForm` pass `told`; `SetupCodeForm` and `StopForm` do not.
- `requireUser()` stays the first statement of the requests page.
- The focus is that of `PendingButton` (#31): on the heading of the list. `PendingButton` is not edited.
- `src/modules/access/people-actions.test.ts` is unchanged. No line is added to the circuit.
- Two users in one browser test need two browser contexts.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one deliverable: the notice does nothing without its forms, and the browser test covers both |
| 2 | 2 | the sweep of review #1 |

### Task 1: The notice above the lists, and the four forms that use it

**Files:**
- Create: `src/modules/access/closed-notice.tsx`
- Modify: `src/modules/access/people-form.tsx`
- Modify: `src/modules/access/reset-forms.tsx`
- Modify: `src/app/(app)/households/requests/request-forms.tsx`
- Modify: `src/app/(app)/households/requests/page.tsx`
- Modify: `docs/development.md`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing from another task.
- Produces: `ClosedNotice`, `useToldClosed(): (closed: boolean) => void`, `isClosed(answer: PeopleAnswer): boolean`, and the third parameter `told?: (answer: PeopleAnswer) => void` of `usePeopleForm`.

The code was run as a whole before this plan was written: lint, types, the unit tests and the browser tests of people, reset and focus passed. Copy the diff out of this brief by a script, not by retyping.

`flushSync` empties the place on the page at once. Without it React could join the emptying and the filling into one change, the text would never leave the page, and a screen reader would stay silent the second time. The browser test sees with a `MutationObserver` that the text leaves and comes back; it does not prove that `flushSync` is needed, because React usually puts the emptying on the page before the next frame anyway.

Run only the commands named here, never `npm run check`. A build writes to `.next`, so two runs of `npm run test:e2e` go one after the other.

- [ ] **Step 1: Apply the tests only**

Write the diff below to a file outside the checkout, then:

```bash
git apply --include='tests/e2e/people.spec.ts' --include='src/modules/access/people-pages.test.tsx' <the file>
```

- [ ] **Step 2: See both new tests fail on their own assertions**

Run: `npm test -- people-pages`
Expected: FAIL, "the requests page has an empty place for a refusal above its lists and outside every form": the part before the first section does not match the empty paragraph.

Run: `npm run test:e2e -- people -g "just closed"`
Expected: FAIL. The first paragraph with the role `alert` is still one inside a form, so `toBeEmpty` may pass; the test then fails where the text is awaited.

- [ ] **Step 3: Apply the rest**

```bash
git apply --exclude='tests/e2e/people.spec.ts' --exclude='src/modules/access/people-pages.test.tsx' <the file>
```

- [ ] **Step 4: See everything pass**

Run: `npm run lint && npm run typecheck && npm test -- people-pages reset-pages people-actions`
Expected: PASS

Run: `npm run test:e2e -- people reset focus`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/access/closed-notice.tsx src/modules/access/people-form.tsx src/modules/access/reset-forms.tsx 'src/app/(app)/households/requests/request-forms.tsx' 'src/app/(app)/households/requests/page.tsx' docs/development.md src/modules/access/people-pages.test.tsx tests/e2e/people.spec.ts
git commit -m "fix: an answer to a request that was just closed says so above the lists (#41)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

- [ ] **Step 6: Prove the tests**

After the commit make one break at a time, run the test named, see it fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. At the end `git status --short` is empty.

| Break | Test that fails |
|---|---|
| In `closed-notice.tsx`, put `<FormError …/>` below `{children}` | `npm test -- people-pages`, the new test |
| In `closed-notice.tsx`, delete the line with `flushSync(…)` and its import | `npm run test:e2e -- people -g "just closed"`, at the list of texts |
| In `closed-notice.tsx`, make `if (!closed) return` the first line of `say` | the same, at the last `toBeEmpty` |
| In `reset-forms.tsx`, call `usePeopleForm(answerReset)` without the other two arguments | the same, at the list of texts |
| In `request-forms.tsx`, the same for `withdrawRequest`, then for `objectToRequest` | the same, at the text on the proposer's page, then on the page of the one to be switched off |

The test also leaves the page by a link and steps back: the text is gone then, because the state goes with the page. That needs no break.

Patch:

```diff
diff --git a/docs/development.md b/docs/development.md
index 65ea4c0..9460ebf 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -99,7 +99,8 @@ How to run treasury for real is in [operations.md](operations.md).
   by itself goes into a function without React.
 - Browser tests run at the same time against one app and one database. Each makes its own users and records, asserts only
   on those, and never empties a table or counts on one being empty. `createUser` and `setUpAndSignIn` of
-  `tests/e2e/helpers.ts` make a user and sign them in.
+  `tests/e2e/helpers.ts` make a user and sign them in. Two users in one test need two browser contexts: clearing the
+  cookies does not sign a user out reliably, because pages fetched ahead put the session cookie back.
 - A date or time is always shown with an explicit time zone, which the server component picks and hands to a client
   component; neither the server's nor the browser's own is relied on. A calendar day without a time stays the text
   `YYYY-MM-DD`, also when it is read from the database.
diff --git a/src/app/(app)/households/requests/page.tsx b/src/app/(app)/households/requests/page.tsx
index 11aae77..f2cdb75 100644
--- a/src/app/(app)/households/requests/page.tsx
+++ b/src/app/(app)/households/requests/page.tsx
@@ -2,6 +2,7 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Strong, Text } from '@/components/catalyst/text'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
+import { ClosedNotice } from '@/modules/access/closed-notice'
 import { resetsToAnswer } from '@/modules/access/people-data'
 import { newUsers } from '@/modules/access/request-kinds'
 import { openRequests, type OpenRequest } from '@/modules/access/requests'
@@ -66,74 +67,76 @@ export default async function RequestsPage() {
     <>
       <PageHeader title={t('requests.title')} />
       <div className="mt-8 space-y-10">
-        <section aria-label={t('requests.waiting')}>
-          <Subheading>{t('requests.waiting')}</Subheading>
-          {resets.length > 0 && (
-            <ul className="mt-4 max-w-xl space-y-6">
-              {resets.map(({ user, person, username }) => {
-                const about = account('resetRequest', { person, username })
-                return (
-                  <li key={user} className="space-y-2">
+        <ClosedNotice>
+          <section aria-label={t('requests.waiting')}>
+            <Subheading>{t('requests.waiting')}</Subheading>
+            {resets.length > 0 && (
+              <ul className="mt-4 max-w-xl space-y-6">
+                {resets.map(({ user, person, username }) => {
+                  const about = account('resetRequest', { person, username })
+                  return (
+                    <li key={user} className="space-y-2">
+                      <Text>
+                        <Strong>{about}</Strong>
+                      </Text>
+                      <ResetAnswerForm user={user} about={about} />
+                    </li>
+                  )
+                })}
+              </ul>
+            )}
+            {list(
+              'asked',
+              ({ id }, about) => (
+                <AnswerForm id={id} about={about} />
+              ),
+              resets.length > 0
+            )}
+          </section>
+
+          <section aria-label={t('requests.aboutYou')}>
+            <Subheading>{t('requests.aboutYou')}</Subheading>
+            {isReset && (
+              <div className="mt-4 max-w-xl space-y-2">
+                <Text>
+                  <Strong>{account('reset.aboutYou')}</Strong>
+                </Text>
+                <StopForm about={account('reset.aboutYou')} />
+              </div>
+            )}
+            {list(
+              'subject',
+              ({ id, kind, objected, anybodyAsked }, about) =>
+                kind === 'user_off' &&
+                !objected && (
+                  <>
+                    <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
+                    <ObjectForm id={id} about={about} />
+                  </>
+                ),
+              isReset
+            )}
+          </section>
+
+          <section aria-label={t('requests.yours')}>
+            <Subheading>{t('requests.yours')}</Subheading>
+            {list('proposer', ({ id }, about) => (
+              <WithdrawForm id={id} about={about} />
+            ))}
+            {added.length > 0 && (
+              <ul className="mt-6 max-w-xl space-y-6">
+                {added.map(({ id, name, username }) => (
+                  <li key={id} className="space-y-2">
                     <Text>
-                      <Strong>{about}</Strong>
+                      <Strong>{name}</Strong> ({username})
                     </Text>
-                    <ResetAnswerForm user={user} about={about} />
+                    <SetupCodeForm id={id} name={name} />
                   </li>
-                )
-              })}
-            </ul>
-          )}
-          {list(
-            'asked',
-            ({ id }, about) => (
-              <AnswerForm id={id} about={about} />
-            ),
-            resets.length > 0
-          )}
-        </section>
-
-        <section aria-label={t('requests.aboutYou')}>
-          <Subheading>{t('requests.aboutYou')}</Subheading>
-          {isReset && (
-            <div className="mt-4 max-w-xl space-y-2">
-              <Text>
-                <Strong>{account('reset.aboutYou')}</Strong>
-              </Text>
-              <StopForm about={account('reset.aboutYou')} />
-            </div>
-          )}
-          {list(
-            'subject',
-            ({ id, kind, objected, anybodyAsked }, about) =>
-              kind === 'user_off' &&
-              !objected && (
-                <>
-                  <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
-                  <ObjectForm id={id} about={about} />
-                </>
-              ),
-            isReset
-          )}
-        </section>
-
-        <section aria-label={t('requests.yours')}>
-          <Subheading>{t('requests.yours')}</Subheading>
-          {list('proposer', ({ id }, about) => (
-            <WithdrawForm id={id} about={about} />
-          ))}
-          {added.length > 0 && (
-            <ul className="mt-6 max-w-xl space-y-6">
-              {added.map(({ id, name, username }) => (
-                <li key={id} className="space-y-2">
-                  <Text>
-                    <Strong>{name}</Strong> ({username})
-                  </Text>
-                  <SetupCodeForm id={id} name={name} />
-                </li>
-              ))}
-            </ul>
-          )}
-        </section>
+                ))}
+              </ul>
+            )}
+          </section>
+        </ClosedNotice>
       </div>
     </>
   )
diff --git a/src/app/(app)/households/requests/request-forms.tsx b/src/app/(app)/households/requests/request-forms.tsx
index ce9db95..8a116ea 100644
--- a/src/app/(app)/households/requests/request-forms.tsx
+++ b/src/app/(app)/households/requests/request-forms.tsx
@@ -2,8 +2,9 @@
 
 import { Text } from '@/components/catalyst/text'
 import { PendingButton } from '@/components/ui/pending-button'
+import { useToldClosed } from '@/modules/access/closed-notice'
 import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
-import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
+import { isClosed, PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
 import { useTranslations } from 'next-intl'
 
 /** `about` is the request's sentence, which tells one form from another. */
@@ -11,7 +12,8 @@ type Props = { id: string; about: string }
 
 export function AnswerForm({ id, about }: Props) {
   const t = useTranslations('people.requests')
-  const { answer, submit, pending } = usePeopleForm(answerRequest)
+  const say = useToldClosed()
+  const { answer, submit, pending } = usePeopleForm(answerRequest, undefined, (answer) => say(isClosed(answer)))
 
   return (
     <form action={submit} aria-label={about} className="space-y-2">
@@ -31,7 +33,8 @@ export function AnswerForm({ id, about }: Props) {
 
 export function ObjectForm({ id, about }: Props) {
   const t = useTranslations('people.requests')
-  const { answer, submit, pending } = usePeopleForm(objectToRequest)
+  const say = useToldClosed()
+  const { answer, submit, pending } = usePeopleForm(objectToRequest, undefined, (answer) => say(isClosed(answer)))
 
   return (
     <form action={submit} aria-label={about} className="space-y-2">
@@ -44,7 +47,8 @@ export function ObjectForm({ id, about }: Props) {
 
 export function WithdrawForm({ id, about }: Props) {
   const t = useTranslations('people.requests')
-  const { answer, submit, pending } = usePeopleForm(withdrawRequest)
+  const say = useToldClosed()
+  const { answer, submit, pending } = usePeopleForm(withdrawRequest, undefined, (answer) => say(isClosed(answer)))
 
   return (
     <form action={submit} aria-label={about} className="space-y-2">
diff --git a/src/modules/access/closed-notice.tsx b/src/modules/access/closed-notice.tsx
new file mode 100644
index 0000000..782d374
--- /dev/null
+++ b/src/modules/access/closed-notice.tsx
@@ -0,0 +1,32 @@
+'use client'
+
+import { FormError } from '@/components/ui/form-error'
+import { useTranslations } from 'next-intl'
+import { createContext, useContext, useRef, useState } from 'react'
+import { flushSync } from 'react-dom'
+
+const Told = createContext<(closed: boolean) => void>(() => {})
+
+/** Says whether the answer to a form was that its request is closed already. Outside a `ClosedNotice` it does nothing. */
+export const useToldClosed = () => useContext(Told)
+
+/** Says above the lists that a request was closed already, because its form leaves the page together with the refusal. */
+export function ClosedNotice({ children }: { children: React.ReactNode }) {
+  const t = useTranslations('people')
+  const [isClosed, setIsClosed] = useState(false)
+  const frame = useRef(0)
+
+  const say = (closed: boolean) => {
+    cancelAnimationFrame(frame.current)
+    // Emptied on the page before the next frame fills it, so a second such answer is read out again.
+    flushSync(() => setIsClosed(false))
+    if (closed) frame.current = requestAnimationFrame(() => setIsClosed(true))
+  }
+
+  return (
+    <Told value={say}>
+      <FormError text={isClosed ? t('requests.closed') : undefined} />
+      {children}
+    </Told>
+  )
+}
diff --git a/src/modules/access/people-form.tsx b/src/modules/access/people-form.tsx
index 2d260c2..049fcfd 100644
--- a/src/modules/access/people-form.tsx
+++ b/src/modules/access/people-form.tsx
@@ -12,11 +12,16 @@ type State = { answer: PeopleAnswer; typed: Record<string, string> } | null
 /**
  * The state of a form of the pages about people. `typed` keeps what was filled in when the form is refused, because React
  * empties a form after every answer. `after` runs as soon as the action has succeeded and not in an effect: the page is
- * made anew at the same moment and may no longer hold the form.
+ * made anew at the same moment and may no longer hold the form. `told` gets every answer, a refusal too, before `after`.
  */
-export function usePeopleForm(action: PeopleAction, after?: (answer: PeopleAnswer & { ok: true }) => void) {
+export function usePeopleForm(
+  action: PeopleAction,
+  after?: (answer: PeopleAnswer & { ok: true }) => void,
+  told?: (answer: PeopleAnswer) => void
+) {
   const [state, submit, pending] = useActionState(async (_: State, form: FormData): Promise<State> => {
     const answer = await action(null, form)
+    told?.(answer)
     if (!answer.ok)
       return { answer, typed: Object.fromEntries([...form].map(([name, value]) => [name, String(value)])) }
     after?.(answer)
@@ -25,6 +30,9 @@ export function usePeopleForm(action: PeopleAction, after?: (answer: PeopleAnswe
   return { answer: state?.answer ?? null, typed: state?.typed ?? {}, submit, pending }
 }
 
+/** Whether the form was refused because its request was closed already. */
+export const isClosed = (answer: PeopleAnswer) => !answer.ok && answer.error === 'requests.closed'
+
 /** Why the form was refused, or for a proposal whether it has taken effect. */
 export function PeopleAnswerText({ answer }: { answer: PeopleAnswer | null }) {
   const t = useTranslations('people')
diff --git a/src/modules/access/people-pages.test.tsx b/src/modules/access/people-pages.test.tsx
index c517891..6b70fd7 100644
--- a/src/modules/access/people-pages.test.tsx
+++ b/src/modules/access/people-pages.test.tsx
@@ -149,6 +149,15 @@ test('switching somebody off, as the proposer, the person and the people asked r
   expect(await requestsAs(budi)).not.toContain('objects')
 })
 
+test('the requests page has an empty place for a refusal above its lists and outside every form', async () => {
+  await proposeSwitch('siti', 'off')
+  const page = await html(RequestsPage())
+  expect(page).toContain('<form')
+  const above = page.split('<section')[0]
+  expect(above).toMatch(/<p role="alert"[^>]*><\/p>$/)
+  expect(above).not.toContain('<form')
+})
+
 test('without anybody to ask, and after 14 days of silence, it tells the 60th day', async () => {
   await proposeSwitch('siti', 'off')
   const alone = await requestsAs(siti)
diff --git a/src/modules/access/reset-forms.tsx b/src/modules/access/reset-forms.tsx
index eed0bfa..198f5d2 100644
--- a/src/modules/access/reset-forms.tsx
+++ b/src/modules/access/reset-forms.tsx
@@ -6,7 +6,8 @@ import { FormError } from '@/components/ui/form-error'
 import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
 import { useActionState } from 'react'
-import { PeopleAnswerText, usePeopleForm, type PeopleAction } from './people-form'
+import { useToldClosed } from './closed-notice'
+import { isClosed, PeopleAnswerText, usePeopleForm, type PeopleAction } from './people-form'
 import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
 import { SetupLastStep, type NewKey } from './setup-form'
 
@@ -65,7 +66,8 @@ const answerReset: PeopleAction = (previous, form) =>
 export function ResetAnswerForm({ user, about }: { user: string; about: string }) {
   const t = useTranslations('account.reset')
   const people = useTranslations('people.requests')
-  const { answer, typed, submit, pending } = usePeopleForm(answerReset)
+  const say = useToldClosed()
+  const { answer, typed, submit, pending } = usePeopleForm(answerReset, undefined, (answer) => say(isClosed(answer)))
   const isWrong = answer?.ok === false && answer.error === 'reset.codeWrong'
 
   return (
diff --git a/tests/e2e/people.spec.ts b/tests/e2e/people.spec.ts
index fff6472..59729e5 100644
--- a/tests/e2e/people.spec.ts
+++ b/tests/e2e/people.spec.ts
@@ -213,3 +213,76 @@ test('whoever is due to be switched off opens the sign-in page, with nothing of
   await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Masuk')
   await others.close()
 })
+
+test('an answer to a request that was just closed is told so above the lists, until the next answer', async ({
+  page,
+  browser,
+}) => {
+  const user = await createUser()
+  const { household } = user
+  const second = await createUser({ household })
+  const newPage = async () => (await browser.newContext()).newPage()
+  const [siti, joko, locked] = [await newPage(), await newPage(), await newPage()]
+  await setUpAndSignIn(page, user)
+  await setUpAndSignIn(siti, second)
+  await setUpAndSignIn(joko, await createUser({ household }))
+
+  // Three requests: a new user, switching Siti off, and a reset of the sign-in of the one who made the other two.
+  await proposeOff(page, second.username)
+  const add = page.getByRole('form', { name: 'Tambah pengguna' })
+  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
+  await add.getByLabel('Nama pengguna').fill(`${user.username}-b`)
+  await add.getByRole('button', { name: 'Ajukan' }).click()
+  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
+  await locked.goto('/sign-in/reset')
+  await locked.getByLabel('Nama pengguna').fill(user.username)
+  await locked.getByRole('button', { name: 'Minta', exact: true }).click()
+  await expect(locked.getByText('sebutkan kode ini:')).toBeVisible()
+  for (const person of [page, siti, joko]) await person.goto('/households/requests')
+
+  const closed = 'Permintaan ini sudah selesai.'
+  const told = (person: Page) => person.locator('main p[role=alert]').first()
+  const press = async (person: Page, list: string, name: string, button: string) => {
+    const region = person.getByRole('region', { name: list })
+    const form = region.getByRole('form', { name })
+    await form.getByRole('button', { name: button }).press('Space')
+    await expect(form).toHaveCount(0)
+    await expect(region.getByRole('heading')).toBeFocused()
+  }
+  for (const person of [page, siti, joko]) await expect(told(person)).toBeEmpty()
+
+  await press(siti, 'Menunggu', 'Ari Contoh', 'Tolak')
+  await expect(told(siti)).toBeEmpty()
+  await press(joko, 'Menunggu', 'Ari Contoh', 'Setujui')
+  await expect(told(joko)).toHaveText(closed)
+  await press(page, 'Permintaan Anda', 'Ari Contoh', 'Batalkan')
+  await expect(told(page)).toHaveText(closed)
+
+  // The same text a second time is a change of the page again, or a screen reader would not read it out.
+  await told(joko).evaluate((place) => {
+    const texts: string[] = []
+    Object.assign(window, { texts })
+    new MutationObserver(() => texts.push(place.textContent)).observe(place, {
+      childList: true,
+      characterData: true,
+      subtree: true,
+    })
+  })
+  await press(siti, 'Menunggu', 'tidak bisa masuk', 'Tolak')
+  await joko.getByLabel('Kode yang disebutkan orang itu').fill('ABCD-EFGH')
+  await press(joko, 'Menunggu', 'tidak bisa masuk', 'Setujui')
+  await expect.poll(() => joko.evaluate(() => (window as unknown as { texts: string[] }).texts)).toEqual(['', closed])
+
+  await press(joko, 'Menunggu', second.username, 'Tolak')
+  await expect(told(joko)).toBeEmpty()
+  await press(siti, 'Tentang Anda', second.username, 'Saya keberatan')
+  await expect(told(siti)).toHaveText(closed)
+
+  // The text belongs to the visit: it is gone after a move by links and a step back.
+  await toMenu(siti, 'Beranda')
+  await expect(siti).toHaveURL('/')
+  await siti.goBack()
+  await expect(siti).toHaveURL('/households/requests')
+  await expect(siti.getByRole('region', { name: 'Tentang Anda' })).toBeVisible()
+  await expect(told(siti)).toBeEmpty()
+})
```

## Sweep

### Task 2: The new browser test closes the contexts it opens

**Files:**
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: the test "an answer to a request that was just closed is told so above the lists, until the next answer" of Task 1.
- Produces: nothing for another task.

Amendment 1 of the spec. Playwright does not close a context made with `browser.newContext()` when a test ends, so the three signed-in pages stay open for the tests after it. Only that one test changes. Run only the commands named here, never `npm run check`.

- [ ] **Step 1: Write the failing check**

At the very end of that test, after `await expect(told(siti)).toBeEmpty()`, add for this task only:

```ts
  expect(browser.contexts()).toHaveLength(1)
```

The one that stays is that of the fixture `page`.

- [ ] **Step 2: See it fail**

Run: `npm run test:e2e -- people -g "just closed"`
Expected: FAIL on that line: 4 contexts, not 1.

- [ ] **Step 3: Close them**

Before the line of Step 1 add:

```ts
  for (const person of [siti, joko, locked]) await person.context().close()
```

- [ ] **Step 4: See it pass, and take the check out**

Run: `npm run test:e2e -- people -g "just closed"`
Expected: PASS

Delete the line of Step 1. Only the line of Step 3 stays. Then run `npm run lint`, `npm run typecheck` and `npm run test:e2e -- people`.
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/people.spec.ts
git commit -m "test: the test of a request that was just closed closes its browser contexts (#41)" -m "Co-Authored-By: <the model that did the work> <noreply@anthropic.com>"
```
