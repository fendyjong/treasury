# The assistant's page reads its settings without the opened key: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A hardening: no server component waits for a promise that holds a household's opened key.

**Architecture:** `settingsOf` gives only what the page shows. A new `householdModels` opens the key and hands it straight to `modelsFor`. `ready`, which gives the key to the chat's action, reads the row itself. `ready`, `householdModels` and `lacking` share one private reader of the stored row.

**Tech Stack:** Next.js 16, React 19, Kysely, Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/76#issuecomment-8221473438 (version 3)

## Global Constraints

- Spec check: 0 mismatches the code settles, 1 decisions, at e301d03
- Spec decision: whether anything beyond the values that the page waits for and the pages it sends is asked of the sealed key, which the spec does not mention — decided: no, the spec stands; one browser test also looks for it in the answers of the page (director, 2026-12-30)
- The repository is public: invented examples only. No real name or figure in code, tests, commits or reports. Public text calls this a hardening and says no more about the state before it.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- No test calls openrouter.ai: unit tests mock `modelsFor` and `checkKey`, and browser tests use the stand-in with its invented key.
- `settingsOf`'s state `set` is `{ state: 'set', model, end, by, at }`, without `key`.
- `householdModels(household)` asks `assistant.settings.view`; it gives `modelsFor(key)`'s answer, and `null` without a key or with one that cannot be opened. No promise in it resolves to the opened key. A helper shared with `ready` that gives the opened key is synchronous.
- `saveModel` keeps its order: `editor()`; `settingsOf` not `set` gives `denied` and `householdModels` is not called; `null` gives `model.listFailed`; an id not in the list gives `model.gone`; then `storeModel`.
- No file under `src/app/` or `src/modules/assistant/components/` matches `/\bready\(|settings\.key\b/`.
- Not in this issue: how the key is sealed; the chat's own use of the key; React's settings for development. The circuit's line is already on the branch.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one change of three small files with its tests, one review |

### Task 1: The settings without the key, and the list of the household

**Files:**
- Modify: `src/modules/assistant/settings.ts`
- Modify: `src/modules/assistant/actions.ts`
- Modify: `src/app/(app)/assistant/page.tsx`
- Test: `src/modules/assistant/settings.test.ts`
- Test: `src/app/(app)/assistant/assistant.test.tsx`
- Test: `tests/e2e/assistant.spec.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing from another task.
- Produces: `householdModels(household: string): Promise<Model[] | null>` in `settings.ts`; `settingsOf` without `key`.

The code was run before this plan was written: the tests below failed without the code and passed with it, and types and ESLint were clean. The browser tests were not run. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/src/app/(app)/assistant/assistant.test.tsx b/src/app/(app)/assistant/assistant.test.tsx
index e600219..fb87b21 100644
--- a/src/app/(app)/assistant/assistant.test.tsx
+++ b/src/app/(app)/assistant/assistant.test.tsx
@@ -62,6 +62,9 @@ async function render() {
   let html = ''
   for await (const chunk of prelude) html += chunk
   expect(html).not.toContain(KEY)
+  const [stored] = await db.selectFrom('assistant_settings').select('key_sealed').execute()
+  for (const encoding of ['hex', 'base64', 'latin1'] as const)
+    if (stored) expect(html).not.toContain(stored.key_sealed!.toString(encoding))
   return html.replaceAll('<!-- -->', '')
 }
 
diff --git a/src/modules/assistant/settings.test.ts b/src/modules/assistant/settings.test.ts
index f04942b..51d57b8 100644
--- a/src/modules/assistant/settings.test.ts
+++ b/src/modules/assistant/settings.test.ts
@@ -5,12 +5,13 @@ import { unseal } from '@/modules/access/secret-box'
 import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
 import { refresh } from 'next/cache'
 import { randomBytes } from 'node:crypto'
+import { globSync, readFileSync } from 'node:fs'
 import { inspect } from 'node:util'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import * as actions from './actions'
 import { modelsFor } from './models'
 import { checkKey } from './openrouter'
-import { lacking, ready, settingsOf, spentIn } from './settings'
+import { householdModels, lacking, ready, settingsOf, spentIn } from './settings'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
 vi.mock('next/navigation', () => import('@/modules/access/test-support'))
@@ -78,7 +79,7 @@ test('a key is checked and stored sealed, with its end, who set it and when', as
   expect(await events()).toEqual([{ kind: 'assistant_key_set', actor: budi, detail: { household } }])
   expect(refresh).toHaveBeenCalledTimes(1)
 
-  const settings = { state: 'set', key: KEY, end: 'Budi', by: 'Budi Contoh', at: row.key_set_at, model: null }
+  const settings = { state: 'set', end: 'Budi', by: 'Budi Contoh', at: row.key_set_at, model: null }
   expect(await settingsOf(household)).toEqual(settings)
 })
 
@@ -142,14 +143,13 @@ test('a key that was sealed with another SECRET_KEY is unreadable, and can be re
   await saveModel(jambu.id)
   vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
   expect(await settingsOf(household)).toMatchObject({ state: 'unreadable', end: 'Budi', model: jambu.id })
-  expect(await settingsOf(household)).not.toHaveProperty('key')
   expect(await ready(household)).toBe('unreadable')
   expect(await saveModel(jambu.id)).toEqual(denied)
   expect(await saveKey(KEY)).toEqual(done)
   expect(await ready(household)).toEqual({ key: KEY, model: jambu.id })
 })
 
-test('a page learns what is missing, and never the key', async () => {
+test('a page learns what is missing', async () => {
   expect(await lacking(household)).toBe('noKey')
   await saveKey(KEY)
   expect(await lacking(household)).toBe('model.pick')
@@ -159,12 +159,45 @@ test('a page learns what is missing, and never the key', async () => {
   expect(await lacking(household)).toBe('key.unreadable')
 })
 
+test('the list of models is fetched with the key of the household, and is null without one that opens', async () => {
+  expect(await householdModels(household)).toBeNull()
+  await saveKey(KEY)
+  expect(await householdModels(household)).toEqual([jambu])
+  expect(vi.mocked(modelsFor).mock.calls).toEqual([[KEY]])
+  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
+  expect(await householdModels(household)).toBeNull()
+  expect(modelsFor).toHaveBeenCalledTimes(1)
+})
+
+test('what a page waits for holds the key neither opened nor sealed', async () => {
+  const holdsNoKey = async (state: string) => {
+    const settings = await settingsOf(household)
+    expect(settings.state).toBe(state)
+    expect(settings).not.toHaveProperty('key')
+    const seen = [settings, await lacking(household), await householdModels(household)]
+    expect(inspect(seen, { depth: null })).not.toMatch(new RegExp(`${KEY}|key_sealed|Buffer|Uint8Array`))
+  }
+  await holdsNoKey('noKey')
+  await saveKey(KEY)
+  await saveModel(jambu.id)
+  await holdsNoKey('set')
+  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
+  await holdsNoKey('unreadable')
+})
+
+test('no page and no component asks for the opened key', () => {
+  const files = globSync(['src/app/**/*.{ts,tsx}', 'src/modules/assistant/components/**/*.{ts,tsx}'])
+  for (const file of ['src/app/(app)/assistant/page.tsx', 'src/modules/assistant/components/key-form.tsx'])
+    expect(files).toContain(file)
+  expect(files.filter((file) => /\bready\(|settings\.key\b/.test(readFileSync(file, 'utf8')))).toEqual([])
+})
+
 test('a household is seen and changed by its own users only', async () => {
   expect(await ready(household)).toBe('noKey')
   await saveKey(KEY)
   const [ours] = await rows()
   await signInAs(stranger)
-  for (const read of [settingsOf, ready, lacking, (id: string) => spentIn(id, 'Asia/Jakarta')])
+  for (const read of [settingsOf, ready, lacking, householdModels, (id: string) => spentIn(id, 'Asia/Jakarta')])
     await expect(read(household)).rejects.toThrow(AccessDenied)
   // Their own, whatever a form says.
   expect(await actions.saveKey(null, formOf({ key: 'kunci orang lain', household }))).toEqual(done)
diff --git a/tests/e2e/assistant.spec.ts b/tests/e2e/assistant.spec.ts
index 81f4621..b0bc2d3 100644
--- a/tests/e2e/assistant.spec.ts
+++ b/tests/e2e/assistant.spec.ts
@@ -72,7 +72,8 @@ test('a household enters its key, picks a model, finds both again, and removes t
 
   const texts = await sent()
   expect(texts.some((text) => text.includes('rima'))).toBe(true)
-  expect(texts.filter((text) => text.includes(KEY))).toEqual([])
+  // Neither the key nor the row that holds it sealed.
+  expect(texts.filter((text) => text.includes(KEY) || text.includes('key_sealed'))).toEqual([])
 })
 
 test('the picker follows a model that was picked elsewhere', async ({ page, context }) => {
````

- [ ] **Step 2: See them fail**

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' src/modules/assistant/settings
```

The browser test's new line passes without the code too: it guards, and is not run here. Expected: 5 failed, all in `settings.test.ts`: `settingsOf` still gives `key`, `householdModels is not a function` (three tests), and the page is found by "no page and no component asks for the opened key".

- [ ] **Step 3: Apply the code**

````diff
diff --git a/src/app/(app)/assistant/page.tsx b/src/app/(app)/assistant/page.tsx
index 47f6507..78dfbc2 100644
--- a/src/app/(app)/assistant/page.tsx
+++ b/src/app/(app)/assistant/page.tsx
@@ -11,8 +11,8 @@ import { KeyForm } from '@/modules/assistant/components/key-form'
 import { ModelForm } from '@/modules/assistant/components/model-form'
 import { RemoveKeyForm } from '@/modules/assistant/components/remove-key-form'
 import { conversationsOf } from '@/modules/assistant/conversations'
-import { modelsFor, type Model } from '@/modules/assistant/models'
-import { settingsOf, spentIn } from '@/modules/assistant/settings'
+import type { Model } from '@/modules/assistant/models'
+import { householdModels, settingsOf, spentIn } from '@/modules/assistant/settings'
 import { ownZone } from '@/modules/books/reports'
 import { getLocale, getTranslations } from 'next-intl/server'
 import { Suspense } from 'react'
@@ -149,7 +149,7 @@ export default async function AssistantPage() {
           />
           {settings.state !== 'noKey' && <RemoveKeyForm action={removeKey} />}
         </div>
-        {/* The key goes no further than this function: never into a component. The rest does not wait for OpenRouter. */}
+        {/* The rest does not wait for OpenRouter. */}
         {settings.state === 'set' && (
           <Suspense
             fallback={
@@ -158,7 +158,7 @@ export default async function AssistantPage() {
               </div>
             }
           >
-            <ModelPart list={modelsFor(settings.key)} stored={settings.model} />
+            <ModelPart list={householdModels(household)} stored={settings.model} />
           </Suspense>
         )}
         <Spent household={household} zone={zone} />
diff --git a/src/modules/assistant/actions.ts b/src/modules/assistant/actions.ts
index 1e59287..f4f5904 100644
--- a/src/modules/assistant/actions.ts
+++ b/src/modules/assistant/actions.ts
@@ -6,9 +6,8 @@ import { refresh } from 'next/cache'
 import { redirect } from 'next/navigation'
 import { askAssistant, type AskError } from './chat'
 import { remove } from './conversations'
-import { modelsFor } from './models'
 import { checkKey } from './openrouter'
-import { dropKey, settingsOf, storeKey, storeModel } from './settings'
+import { dropKey, householdModels, settingsOf, storeKey, storeModel } from './settings'
 
 /** `error` is `denied`, or a key of the screen text `assistant`; `model` is the id that `model.gone` speaks of. */
 export type Answer =
@@ -57,9 +56,8 @@ export async function removeKey(): Promise<Answer> {
 export async function saveModel(_: Answer | null, form: FormData): Promise<Answer> {
   return guarded(async () => {
     const user = await editor()
-    const settings = await settingsOf(user.householdId)
-    if (settings.state !== 'set') return { ok: false, error: 'denied' }
-    const models = await modelsFor(settings.key)
+    if ((await settingsOf(user.householdId)).state !== 'set') return { ok: false, error: 'denied' }
+    const models = await householdModels(user.householdId)
     if (!models) return { ok: false, error: 'model.listFailed' }
     const model = text(form, 'model')
     if (!models.some(({ id }) => id === model)) return { ok: false, error: 'model.gone', model }
diff --git a/src/modules/assistant/settings.ts b/src/modules/assistant/settings.ts
index ad7f2fd..f804d7f 100644
--- a/src/modules/assistant/settings.ts
+++ b/src/modules/assistant/settings.ts
@@ -5,12 +5,10 @@ import { seal, unseal } from '@/modules/access/secret-box'
 import { today } from '@/modules/books/today'
 import { sql } from 'kysely'
 import 'server-only'
+import { modelsFor } from './models'
 
 type KeySet = { end: string; by: string; at: Date }
-/** `key` is the opened key: it never goes into a component, a log, an error or an event. */
-type Settings = { model: string | null } & (
-  { state: 'noKey' } | ({ state: 'unreadable' } & KeySet) | ({ state: 'set'; key: string } & KeySet)
-)
+type Settings = { model: string | null } & ({ state: 'noKey' } | ({ state: 'unreadable' | 'set' } & KeySet))
 
 /** Null when it was sealed with another SECRET_KEY. */
 export function opened(sealed: Buffer) {
@@ -34,16 +32,36 @@ export async function settingsOf(household: string): Promise<Settings> {
 
   // The table keeps the four columns of the key together.
   const about = { model: row.model, end: row.key_end!, by: row.display_name!, at: row.key_set_at! }
-  const key = opened(row.key_sealed)
-  return key === null ? { state: 'unreadable', ...about } : { state: 'set', key, ...about }
+  return { state: opened(row.key_sealed) === null ? 'unreadable' : 'set', ...about }
+}
+
+/** The key as it is stored, sealed, and the model. Throws `AccessDenied` as `settingsOf` does. */
+async function storedOf(household: string) {
+  await authorize('assistant.settings.view', { household })
+  return db
+    .selectFrom('assistant_settings')
+    .select(['key_sealed', 'model'])
+    .where('household_id', '=', household)
+    .executeTakeFirst()
 }
 
-/** Whether a question can be asked: the key and the model, or what is missing. */
+/**
+ * Whether a question can be asked: the key and the model, or what is missing. `key` is the opened key: it never goes into
+ * a component, a log, an error or an event. Only an action may wait for this, never a page or a component.
+ */
 export async function ready(household: string) {
-  const settings = await settingsOf(household)
-  if (settings.state !== 'set') return settings.state
-  const { key, model } = settings
-  return model === null ? 'noModel' : { key, model }
+  const row = await storedOf(household)
+  if (!row?.key_sealed) return 'noKey'
+  const key = opened(row.key_sealed)
+  if (key === null) return 'unreadable'
+  return row.model === null ? 'noModel' : { key, model: row.model }
+}
+
+/** The models to pick from; null without a key that can be opened, or when the list cannot be fetched. */
+export async function householdModels(household: string) {
+  const row = await storedOf(household)
+  const key = row?.key_sealed ? opened(row.key_sealed) : null
+  return key === null ? null : modelsFor(key)
 }
 
 /**
@@ -51,12 +69,7 @@ export async function ready(household: string) {
  * in development React sends the browser what a server component waited for.
  */
 export async function lacking(household: string) {
-  await authorize('assistant.settings.view', { household })
-  const row = await db
-    .selectFrom('assistant_settings')
-    .select(['key_sealed', 'model'])
-    .where('household_id', '=', household)
-    .executeTakeFirst()
+  const row = await storedOf(household)
   if (!row?.key_sealed) return 'noKey'
   if (opened(row.key_sealed) === null) return 'key.unreadable'
   return row.model === null ? 'model.pick' : null
````

- [ ] **Step 4: Run the checks**

The unit tests, the types and the lint do not depend on each other: run them at the same time, in one call.

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' src/modules/assistant
npm run typecheck
npm run lint
```

Then, by itself:

```bash
npm run test:e2e -- assistant.spec.ts
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "fix: the assistant's page reads its settings without the opened key (#76)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqBYuKj71qjWq9VnbD"
```

- [ ] **Step 6: Prove the tests**

Only after the commit. Make each break in `src/modules/assistant/settings.ts` by itself, run `bash scripts/with-env.sh npx vitest run src/modules/assistant/settings`, see a test fail, and put the file back with `git checkout -- src/modules/assistant/settings.ts`:

- `settingsOf` also gives `key_sealed: row.key_sealed` ("what a page waits for holds the key neither opened nor sealed" fails);
- `householdModels` calls `modelsFor(key ?? '')` always ("the list of models is fetched with the key of the household, and is null without one that opens" fails);
- `storedOf` loses its `authorize` line ("a household is seen and changed by its own users only" fails).

At the end the same command passes and `git status --short` prints nothing.
