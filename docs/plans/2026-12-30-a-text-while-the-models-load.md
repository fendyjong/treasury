# A text while the models load, and a negative price: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/assistant` says that the list of models is loading, and a list with a negative price counts as not fetched.

**Architecture:** The `Suspense` around `ModelPart` gets a `fallback` with a new text in an element with `role="status"`. `isEndpoint` asks one thing more of a price, so `zdrEndpoints` gives `null` for the whole list.

**Tech Stack:** Next.js 16, React 19, next-intl, Vitest. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/69#issuecomment-8217902157 (version 1)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at 0a7e2af
- Spec mismatch: the spec says the text stands "under the same heading" as the part it stands for; the code has no heading for that part, only the page's own (src/app/(app)/assistant/page.tsx:105, 123); the plan follows the code.
- The repository is public: invented examples only. No real name or figure in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The household's key goes no further than the function `AssistantPage`: never into a component, a promise that a component awaits, a log or an error text.
- No test calls openrouter.ai. No test strips tags with a replace; it matches the text.
- The text `model.loading` is, exactly: id `Memuat daftar model…`, en `Loading the list of models…`, zh `正在加载模型列表…`.
- The fallback is the kit's `Text` in a `<div>` with `role="status"`, in the place of `ModelPart`.
- A price is taken only when it is a number of zero or more. An item with another price makes the whole list `null`.
- Not in this issue: keeping a fetched list for longer; a skeleton in the picker's shape. No line is added to the circuit.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | two one-line changes with their tests, small enough for one review |

### Task 1: The text while the list loads, and the negative price

**Files:**
- Modify: `src/app/(app)/assistant/page.tsx`
- Modify: `src/modules/assistant/openrouter.ts`
- Modify: `messages/id/assistant.json`
- Modify: `messages/en/assistant.json`
- Modify: `messages/zh/assistant.json`
- Test: `src/app/(app)/assistant/assistant.test.tsx`
- Test: `src/modules/assistant/openrouter.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing from another task.
- Produces: the text `model.loading` of `assistant`. No signature changes.

The code was run before this plan was written: the unit tests below failed without the code and passed with it, and the types were clean. The browser test and the whole lint were not run. Copy each patch out of this brief by a script, not by retyping, and apply it with `git apply`.

- [ ] **Step 1: Apply the tests only**

````diff
diff --git a/src/app/(app)/assistant/assistant.test.tsx b/src/app/(app)/assistant/assistant.test.tsx
index 097f4cd..26f29f4 100644
--- a/src/app/(app)/assistant/assistant.test.tsx
+++ b/src/app/(app)/assistant/assistant.test.tsx
@@ -20,6 +20,7 @@ vi.mock('@/modules/assistant/models', () => ({ modelsFor: vi.fn() }))
 const KEY = 'kunci contoh milik Budi'
 const NO_KEY = 'This household has no assistant yet.'
 const UNREADABLE = 'The stored key can no longer be read.'
+const LOADING = 'Loading the list of models…'
 const PICK = 'Pick a model to use the assistant.'
 const LIST_FAILED = 'The list of models could not be fetched from OpenRouter.'
 const jambu: Model = {
@@ -97,7 +98,7 @@ test('with a key there is its end, who set it and the day, and the models to pic
   expect(html).toContain('A key ending in Budi was set by Budi Contoh on Dec 31, 2026.')
   expect(html).toContain(PICK)
   expect(buttons(html)).toEqual(['Replace the key', 'Remove the key', 'Save the model'])
-  expect(html).not.toContain(NO_KEY)
+  for (const text of [NO_KEY, LOADING]) expect(html).not.toContain(text)
   expect(modelsFor).toHaveBeenCalledWith(KEY)
 })
 
@@ -113,11 +114,13 @@ test('the key and what was spent are there before OpenRouter answers', async ()
     first += value
   }
   expect(buttons(first)).toEqual(['Replace the key', 'Remove the key'])
+  expect(first).toMatch(new RegExp(`<div role="status"><p[^>]*>${LOADING}</p></div>`))
 
   resolve([jambu])
   let rest = ''
   for (let part = await parts.read(); !part.done; part = await parts.read()) rest += part.value
   expect(buttons(rest)).toEqual(['Save the model'])
+  expect(rest).not.toContain(LOADING)
 })
 
 test('the stored model is picked, or is said to be gone', async () => {
diff --git a/src/modules/assistant/openrouter.test.ts b/src/modules/assistant/openrouter.test.ts
index 7539875..9a5c8c4 100644
--- a/src/modules/assistant/openrouter.test.ts
+++ b/src/modules/assistant/openrouter.test.ts
@@ -92,6 +92,10 @@ test('the list is what OpenRouter answers, or null when it is not of the known f
   expect(fetched.mock.calls[0][0]).toBe(`${API}/endpoints/zdr`)
   expect(await zdrEndpoints(KEY)).toBeNull()
 
+  const free = { ...endpoint, pricing: { prompt: '0', completion: '0' } }
+  fetched.mockResolvedValue(answer(200, { data: [free] }))
+  expect(await zdrEndpoints(KEY)).toEqual([free])
+
   const { safety_retention: _, ...without } = endpoint
   const wrong = [
     answer(403, { data: [endpoint] }),
@@ -102,6 +106,8 @@ test('the list is what OpenRouter answers, or null when it is not of the known f
     answer(200, { data: [{ ...endpoint, pricing: null }] }),
     answer(200, { data: [{ ...endpoint, pricing: { prompt: 'gratis', completion: '0.2' } }] }),
     answer(200, { data: [{ ...endpoint, pricing: { prompt: '0.1', completion: '' } }] }),
+    answer(200, { data: [endpoint, { ...endpoint, pricing: { prompt: '-0.000001', completion: '0.2' } }] }),
+    answer(200, { data: [endpoint, { ...endpoint, pricing: { prompt: '0.1', completion: '-0.000001' } }] }),
     answer(200, { data: [{ ...endpoint, tag: '' }] }),
     answer(200, { data: [{ ...endpoint, model_id: ' ' }] }),
     answer(200, { data: [null] }),
````

- [ ] **Step 2: See them fail**

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' src/modules/assistant/openrouter
```

Expected: 2 failed, 28 passed. "the key and what was spent are there before OpenRouter answers" finds no `role="status"`, and "the list is what OpenRouter answers, or null when it is not of the known form" gets a list and not `null`.

- [ ] **Step 3: Apply the code**

````diff
diff --git a/messages/en/assistant.json b/messages/en/assistant.json
index 4119acd..f28d63b 100644
--- a/messages/en/assistant.json
+++ b/messages/en/assistant.json
@@ -18,6 +18,7 @@
   "model": {
     "label": "Model",
     "save": "Save the model",
+    "loading": "Loading the list of models…",
     "pick": "Pick a model to use the assistant.",
     "price": "${prompt} in · ${completion} out, per million tokens",
     "gone": "The model {model} is no longer offered by a provider that keeps nothing. Pick another.",
diff --git a/messages/id/assistant.json b/messages/id/assistant.json
index 29950c2..ea77a0b 100644
--- a/messages/id/assistant.json
+++ b/messages/id/assistant.json
@@ -18,6 +18,7 @@
   "model": {
     "label": "Model",
     "save": "Simpan model",
+    "loading": "Memuat daftar model…",
     "pick": "Pilih model untuk memakai asisten.",
     "price": "${prompt} masuk · ${completion} keluar, per sejuta token",
     "gone": "Model {model} tidak lagi tersedia dari penyedia yang tidak menyimpan data. Pilih yang lain.",
diff --git a/messages/zh/assistant.json b/messages/zh/assistant.json
index 943f43a..835811a 100644
--- a/messages/zh/assistant.json
+++ b/messages/zh/assistant.json
@@ -18,6 +18,7 @@
   "model": {
     "label": "模型",
     "save": "保存模型",
+    "loading": "正在加载模型列表…",
     "pick": "请选择模型以使用助手。",
     "price": "输入 ${prompt} · 输出 ${completion}，每百万词元",
     "gone": "模型 {model} 已不再由不保留数据的服务商提供，请另选。",
diff --git a/src/app/(app)/assistant/page.tsx b/src/app/(app)/assistant/page.tsx
index 0a346a5..b249cf8 100644
--- a/src/app/(app)/assistant/page.tsx
+++ b/src/app/(app)/assistant/page.tsx
@@ -120,7 +120,13 @@ export default async function AssistantPage() {
         </div>
         {/* The key goes no further than this function: never into a component. The rest does not wait for OpenRouter. */}
         {settings.state === 'set' && (
-          <Suspense>
+          <Suspense
+            fallback={
+              <div role="status">
+                <Text>{t('model.loading')}</Text>
+              </div>
+            }
+          >
             <ModelPart list={modelsFor(settings.key)} stored={settings.model} />
           </Suspense>
         )}
diff --git a/src/modules/assistant/openrouter.ts b/src/modules/assistant/openrouter.ts
index eb6d7ec..a03a8a8 100644
--- a/src/modules/assistant/openrouter.ts
+++ b/src/modules/assistant/openrouter.ts
@@ -58,7 +58,9 @@ function isEndpoint(item: Partial<Endpoint> | null): item is Endpoint {
     isFilled(item?.model_id) &&
     isFilled(item.tag) &&
     typeof item.model_name === 'string' &&
-    [item.pricing?.prompt, item.pricing?.completion].every((price) => isFilled(price) && isFinite(Number(price))) &&
+    [item.pricing?.prompt, item.pricing?.completion].every(
+      (price) => isFilled(price) && isFinite(Number(price)) && Number(price) >= 0
+    ) &&
     Array.isArray(item.supported_parameters) &&
     typeof item.safety_retention === 'boolean'
   )
````

- [ ] **Step 4: Run the checks**

The first three do not depend on each other: run them at the same time.

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' src/modules/assistant src/i18n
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
git add src messages
git commit -m "fix: the assistant's page says that the models load, and a negative price makes the list count as not fetched (#69)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsnwZxmfeb1BsrWowVw"
```

- [ ] **Step 6: Prove each half of the price**

Only after the commit, so that putting the file back keeps the change. Make each break in `src/modules/assistant/openrouter.ts` by itself, run `bash scripts/with-env.sh npx vitest run src/modules/assistant/openrouter`, see "the list is what OpenRouter answers, or null when it is not of the known form" fail, and put the file back with `git checkout -- src/modules/assistant/openrouter.ts`:

- write `> 0` for `>= 0` (a price of 0 is refused);
- take `item.pricing?.prompt, ` out of the list;
- take `, item.pricing?.completion` out of the list.

At the end the same command passes and `git status --short` prints nothing.
