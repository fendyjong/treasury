# Assistant 1, the key, the model and what was spent: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A household switches the assistant on with its own OpenRouter key, picks a model that keeps nothing, and sees what each of its users spent.

**Architecture:** A new part `assistant` with two tables. One file calls OpenRouter, one keeps its list of models for ten minutes, one reads and writes the tables, and three server actions stand behind the forms of `/assistant`. The key is sealed with `SECRET_KEY` and is opened on the server only.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/48#issuecomment-8208263480 (version 5, Amendment 1 included)

## Global Constraints

- Spec check: 5 mismatches the code settles, 3 decisions, at 46754cb
- Spec mismatch: the spec says the button `key.remove` asks "as `FileList` asks before it removes a file"; the code has the dialog of `FileList` give the focus back to a button that has left the page with the answer (src/components/ui/pending-button.tsx:33 leaves a dialog out), which `FileList` mends for itself from its list, which stays (src/components/ui/file-list.tsx:49), while here the button and its dialog go as a whole; the circuit says that the focus passes to the heading above (docs/circuit/sectors/platform.md, #31); the plan follows the code: `RemoveKeyForm` puts the focus on the page's heading itself.
- Spec mismatch: the spec says the forms are sent with `useFormAction` and nothing about the field afterwards; the code has it keep what was typed after a success too (src/components/ui/use-form-action.ts:9), so the key would stay in the page; the plan follows the code and makes the form anew after each stored key, as `AddAccountForm` does (src/modules/books/components/account-form.tsx:105).
- Spec mismatch: the spec says the page asks `can('assistant.settings.view', …)` and names no check in `settingsOf` and `ready`, which give the opened key; the code has the rule that every function that reads data asks itself (docs/development.md, "Where things go"); the plan follows the code: `settingsOf`, `ready` and `spentIn` throw `AccessDenied` for a household that is not the user's own.
- Spec mismatch: the spec says which files are edited and leaves out `docs/development.md`; the code has there, in the comment of `.env.example` and in the box at the top of `docs/operations.md` what `SECRET_KEY` protects (docs/development.md:18); the plan follows the code and adds the households' keys to all three, to the comment in `ops/settings.example` and to the line of the sector `access` on `SECRET_KEY`, and how the tests stand in for OpenRouter to `docs/development.md`.
- Spec mismatch: the spec says (§2) that whoever set a key is already held by the event; the code has `access_events` without any reference (db/migrations/20261223220000_access_users_households.sql:69); the plan follows the code: the tables stay as the spec gives them, and what holds the user is `key_set_by`, so somebody whose key is stored can be switched off but not deleted until the key is replaced or removed.
- Spec decision: the spec limits a request to the tags of the fitting endpoints with `provider.only`. OpenRouter's documentation (guide "Provider selection", "Base Slug Matching") says that a slug there also matches every endpoint whose slug goes on from it: `google-vertex` matches `google-vertex/us-east5`. So a fitting endpoint with the tag `x` lets the request also go to an endpoint `x/y`, or another `x`, of the same model with `safety_retention`, which `zdr: true` does not stop. The code below leaves such an `x` out, so a model that has nothing else is not listed; the other way is to accept it and rely on the account's "ZDR only". — decided: such a tag is left out, and a model with no other fitting tag is not listed (brainstormer, from the owner's ruling that only providers that keep nothing are used, 2026-12-23, #9)
- Spec decision: the spec has `saveModel` answer `model.gone`, a text that names the model, also when nothing was picked, so the text would name nothing. The code below keeps the answer, with an empty `model`, and the form then shows `model.pick`. — decided: the answer names no model, its `model` is empty, and the form shows `model.pick` (brainstormer, from the spec's text table, which has both texts)
- Spec decision: the spec says that `zdrEndpoints` gives `null` when the answer is not 200, and leaves open what an answer of 200 does whose items are not of the documented form, such as one without `safety_retention`. The code below gives `null` for the whole list, so the page says `model.listFailed` and nothing is sent; the other way is to leave out only the items that are not understood. — decided: the whole list counts as not fetched: `null`, `model.listFailed`, and nothing is sent (brainstormer, from the same ruling of 2026-12-23, #9)
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`. Never use, ask for or print a real OpenRouter key.
- No test and nobody who works on this calls openrouter.ai. A test's key is plainly invented text, not key-shaped.
- A household's key never comes back to a browser, into a log, an error text, an event or a component. Only its last four characters are shown.
- Every request to OpenRouter goes through `src/modules/assistant/openrouter.ts`, with the key as bearer token and nothing else that says who is asking. A chat request always has `provider: { only: <the fitting tags>, zdr: true, data_collection: "deny", allow_fallbacks: false }`, and without a fitting tag nothing is sent.
- No household comes from the address or a form: an action acts on the signed-in user's own.
- The names of the spec's §3 and §4 are exact, and the screen text of its §6 is unchanged. No component holds a literal text.
- A button that waits for an answer is `PendingButton`, never a `disabled` one.
- A date is shown in the zone of the household.
- No route and no new library.
- `assistant_settings` goes with its household: the one reference to a household that cascades, as the spec's §2 says. Task 3 corrects the line of the circuit that lists what cascades.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names, not by retyping. The code was run once as a whole before the plan was written: types, lint, all unit tests and the browser tests of `assistant.spec.ts` and `shell.spec.ts`.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks. Make each one, run the test it names, quote the failure in one or two lines of the report, and put the file back as it was. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names. Commands that do not depend on each other may run side by side. Nobody runs `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2, 3 | the tables with their texts, the calls to OpenRouter, and the documents: disjoint files, none needs another |
| 2 | 4 | the settings and their actions need the tables and the calls |
| 3 | 5 | the page needs the settings and the actions |
| 4 | 6 | the browser test needs the page |
| 5 | 7, 8 | the sweep: the server's side and the page, disjoint files, neither needs the other |

### Task 1: The tables, the two actions and the screen text

**Files:**
- Create: `db/migrations/20261230150000_assistant_settings.sql`
- Modify: `src/db/types.ts`
- Create: `messages/en/assistant.json`
- Create: `messages/id/assistant.json`
- Create: `messages/zh/assistant.json`
- Modify: `src/modules/access/events.ts`
- Modify: `src/modules/access/decide.ts`
- Test: `src/modules/access/action-text.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: the tables `assistant_settings` and `assistant_usage`; the actions `assistant.settings.view` and `assistant.settings.edit` of the scope `household`, which every user has in their own household; the event kinds `assistant_key_set`, `assistant_key_removed` and `assistant_model_set`; the namespace `assistant` of the screen text.

`npm run db:types` writes `src/db/types.ts`; the result must be what the patch gives.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

File `db/migrations/20261230150000_assistant_settings.sql`:

````sql
-- One row per household that ever saved a key or a model. It goes with its household.
create table assistant_settings (
  household_id uuid primary key references households on delete cascade,
  -- The household's OpenRouter key, encrypted with SECRET_KEY. Null: no assistant.
  key_sealed bytea null,
  -- Its last four characters, so that two keys can be told apart.
  key_end text null,
  key_set_by uuid null references users,
  key_set_at timestamptz null,
  -- OpenRouter's id of the model. Null: not picked yet.
  model text null,
  constraint assistant_settings_key_whole check (num_nulls(key_sealed, key_end, key_set_by, key_set_at) in (0, 4))
);

-- One row per request to a model, with what OpenRouter charged for it, in dollars.
create table assistant_usage (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households,
  user_id uuid not null references users,
  at timestamptz not null default now(),
  model text not null,
  cost numeric(12, 6) not null check (cost >= 0)
);

create index assistant_usage_month on assistant_usage (household_id, at);

insert into access_actions (name, scope) values
  ('assistant.settings.view', 'household'),
  ('assistant.settings.edit', 'household');
````

Patch `src/db/types.ts`:

````diff
diff --git a/src/db/types.ts b/src/db/types.ts
index 8548c7f..ce91e93 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -106,6 +106,24 @@ export interface AssetVersions {
   version: number
 }
 
+export interface AssistantSettings {
+  household_id: string
+  key_end: string | null
+  key_sealed: Buffer | null
+  key_set_at: Timestamp | null
+  key_set_by: string | null
+  model: string | null
+}
+
+export interface AssistantUsage {
+  at: Generated<Timestamp>
+  cost: Numeric
+  household_id: string
+  id: Generated<string>
+  model: string
+  user_id: string
+}
+
 export interface BooksAccounts {
   archived_at: Timestamp | null
   code: string
@@ -251,6 +269,8 @@ export interface DB {
   access_resets: AccessResets
   asset_versions: AssetVersions
   assets: Assets
+  assistant_settings: AssistantSettings
+  assistant_usage: AssistantUsage
   books_accounts: BooksAccounts
   books_entries: BooksEntries
   books_entry_versions: BooksEntryVersions
````

File `messages/en/assistant.json`:

````json
{
  "title": "Assistant",
  "privacy": "Only providers that keep nothing and train on nothing are used. What you ask leaves the home server; everything else stays here.",
  "noKey": "This household has no assistant yet. Enter an OpenRouter key to switch it on.",
  "key": {
    "label": "OpenRouter key",
    "save": "Save the key",
    "replace": "Replace the key",
    "remove": "Remove the key",
    "removeConfirm": "Remove the key? The assistant stops working for the whole household.",
    "set": "A key ending in {end} was set by {name} on {date}.",
    "empty": "Enter a key.",
    "invalid": "OpenRouter does not accept this key.",
    "unreachable": "OpenRouter could not be reached. Try again.",
    "unreadable": "The stored key can no longer be read. Enter it again."
  },
  "cancel": "Cancel",
  "model": {
    "label": "Model",
    "save": "Save the model",
    "pick": "Pick a model to use the assistant.",
    "price": "${prompt} in · ${completion} out, per million tokens",
    "gone": "The model {model} is no longer offered by a provider that keeps nothing. Pick another.",
    "listFailed": "The list of models could not be fetched from OpenRouter. Try again later."
  },
  "spent": {
    "title": "What was spent",
    "none": "Nothing was spent yet.",
    "total": "Total"
  }
}
````

File `messages/id/assistant.json`:

````json
{
  "title": "Asisten",
  "privacy": "Asisten memakai penyedia yang tidak menyimpan data dan tidak memakainya untuk mengembangkan model. Pertanyaan Anda keluar dari server rumah; semua yang lain tetap di sini.",
  "noKey": "Rumah tangga ini belum punya asisten. Masukkan kunci OpenRouter untuk menyalakannya.",
  "key": {
    "label": "Kunci OpenRouter",
    "save": "Simpan kunci",
    "replace": "Ganti kunci",
    "remove": "Hapus kunci",
    "removeConfirm": "Hapus kunci? Asisten berhenti bekerja untuk seluruh rumah tangga.",
    "set": "Kunci yang berakhiran {end} dipasang oleh {name} pada {date}.",
    "empty": "Masukkan kunci.",
    "invalid": "OpenRouter tidak menerima kunci ini.",
    "unreachable": "OpenRouter tidak dapat dihubungi. Coba lagi.",
    "unreadable": "Kunci yang tersimpan tidak dapat dibaca lagi. Masukkan kembali."
  },
  "cancel": "Batal",
  "model": {
    "label": "Model",
    "save": "Simpan model",
    "pick": "Pilih model untuk memakai asisten.",
    "price": "${prompt} masuk · ${completion} keluar, per sejuta token",
    "gone": "Model {model} tidak lagi tersedia dari penyedia yang tidak menyimpan data. Pilih yang lain.",
    "listFailed": "Daftar model tidak dapat diambil dari OpenRouter. Coba lagi nanti."
  },
  "spent": {
    "title": "Yang dipakai",
    "none": "Belum ada yang dipakai.",
    "total": "Jumlah"
  }
}
````

File `messages/zh/assistant.json`:

````json
{
  "title": "助手",
  "privacy": "仅使用不保留数据、也不用数据训练的服务商。您提出的问题会离开家庭服务器，其余内容都留在这里。",
  "noKey": "本家庭尚未启用助手。请输入 OpenRouter 密钥以启用。",
  "key": {
    "label": "OpenRouter 密钥",
    "save": "保存密钥",
    "replace": "更换密钥",
    "remove": "删除密钥",
    "removeConfirm": "删除密钥？整个家庭的助手将停止工作。",
    "set": "以 {end} 结尾的密钥由 {name} 于 {date} 设置。",
    "empty": "请输入密钥。",
    "invalid": "OpenRouter 不接受此密钥。",
    "unreachable": "无法连接 OpenRouter，请重试。",
    "unreadable": "已保存的密钥无法读取，请重新输入。"
  },
  "cancel": "取消",
  "model": {
    "label": "模型",
    "save": "保存模型",
    "pick": "请选择模型以使用助手。",
    "price": "输入 ${prompt} · 输出 ${completion}，每百万词元",
    "gone": "模型 {model} 已不再由不保留数据的服务商提供，请另选。",
    "listFailed": "无法从 OpenRouter 获取模型列表，请稍后重试。"
  },
  "spent": {
    "title": "已用金额",
    "none": "尚无支出。",
    "total": "合计"
  }
}
````

Patch `src/modules/access/events.ts`:

````diff
diff --git a/src/modules/access/events.ts b/src/modules/access/events.ts
index c2d6b94..927e51a 100644
--- a/src/modules/access/events.ts
+++ b/src/modules/access/events.ts
@@ -25,6 +25,9 @@ type Event = {
     | 'document_added'
     | 'document_changed'
     | 'document_removed'
+    | 'assistant_key_set'
+    | 'assistant_key_removed'
+    | 'assistant_model_set'
   actor?: string
   subject?: string
   detail?: JsonObject
````

Patch `src/modules/access/decide.ts`:

````diff
diff --git a/src/modules/access/decide.ts b/src/modules/access/decide.ts
index 188d0c2..e2352be 100644
--- a/src/modules/access/decide.ts
+++ b/src/modules/access/decide.ts
@@ -13,6 +13,8 @@ const IN_OWN_HOUSEHOLD = [
   'documents.household.create',
   'documents.household.edit',
   'documents.household.delete',
+  'assistant.settings.view',
+  'assistant.settings.edit',
 ]
 
 // React keeps the answers of the next two for one render, so a page that lists many records of one taxpayer asks the
````

Patch `src/modules/access/action-text.test.ts`:

````diff
diff --git a/src/modules/access/action-text.test.ts b/src/modules/access/action-text.test.ts
index 2a4ad6c..624bb72 100644
--- a/src/modules/access/action-text.test.ts
+++ b/src/modules/access/action-text.test.ts
@@ -6,9 +6,9 @@ import { actionTextKey } from './action-text'
 
 test('every action that can be given has its title and its label in every language', async () => {
   const actions = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
-  // Of a household only a record that is there can be given; those of the part `access` are about the household itself.
+  // Of a household only a record that is there can be given; those of these two parts are about the household itself.
   const names = actions
-    .filter(({ name, scope }) => scope === 'taxpayer' || !(name.startsWith('access.') || name.endsWith('.create')))
+    .filter(({ name, scope }) => scope === 'taxpayer' || !/^(access|assistant)\.|\.create$/.test(name))
     .map(({ name }) => name)
   expect(names).toEqual(expect.arrayContaining(['access.taxpayer.view', 'documents.household.view']))
 
````

- [ ] **Step 2: Run the checks**

```bash
npm run db:types && git diff --exit-code src/db/types.ts || git diff --stat
bash scripts/with-env.sh npx vitest run src/modules/access/action-text.test.ts src/modules/access/decide.test.ts src/modules/access/schema.test.ts src/i18n scripts/migrate.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the file back.

- `src/modules/access/action-text.test.ts`: take `assistant` out of the pattern ("every action that can be given has its title and its label in every language" fails)
- `messages/zh/assistant.json`: take out `cancel` ("the languages hold the same namespaces with the same keys" fails)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the tables, the actions and the texts of the assistant's settings (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 2: The calls to OpenRouter and the list of models

**Files:**
- Create: `src/modules/assistant/openrouter.ts`
- Test: `src/modules/assistant/openrouter.test.ts`
- Create: `src/modules/assistant/models.ts`
- Test: `src/modules/assistant/models.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `checkKey(key: string): Promise<'ok' | 'invalid' | 'unreachable'>`, `zdrEndpoints(key: string): Promise<Endpoint[] | null>` and `ask(key, model, body, { timeoutMs })` in `openrouter.ts`; the type `Model` (`id`, `name`, `tags`, `prompt`, `completion`), `modelsFor(key: string): Promise<Model[] | null>` and `fitting(key: string, model: string): Promise<string[]>` in `models.ts`.

The two files import each other, as the spec has it: each uses the other inside a function only.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

File `src/modules/assistant/openrouter.ts`:

````ts
import 'server-only'
import { fitting } from './models'

// The only file that calls OpenRouter.

/** One provider's offer of one model, from OpenRouter's list of those that keep nothing by default. */
export type Endpoint = {
  model_id: string
  model_name: string
  /** The provider's slug, with its variant and region. */
  tag: string
  /** Dollars per token. */
  pricing: { prompt: string; completion: string }
  supported_parameters: string[]
  /** The provider may keep the prompts that its safety classifiers flag. */
  safety_retention: boolean
}

export type AskError = 'keyInvalid' | 'noCredits' | 'busy' | 'noProvider' | 'failed'

const errorOf: Record<number, AskError> = {
  401: 'keyInvalid',
  403: 'keyInvalid',
  402: 'noCredits',
  429: 'busy',
  503: 'noProvider',
  404: 'noProvider',
}

/** Null when no answer came in time. The error is dropped, because the text of a failed fetch can hold the key. */
async function call(key: string, path: string, timeoutMs: number, body?: object) {
  try {
    const response = await fetch(`${process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1'}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      cache: 'no-store',
      // A redirect would take the request somewhere else.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    return { status: response.status, answer: (await response.json().catch(() => null)) as unknown }
  } catch {
    return null
  }
}

export async function checkKey(key: string): Promise<'ok' | 'invalid' | 'unreachable'> {
  const status = (await call(key, '/key', 10_000))?.status
  if (status === 200) return 'ok'
  return status === 401 || status === 403 ? 'invalid' : 'unreachable'
}

function isEndpoint(item: Partial<Endpoint> | null): item is Endpoint {
  const texts = [item?.model_id, item?.model_name, item?.tag, item?.pricing?.prompt, item?.pricing?.completion]
  return (
    texts.every((text) => typeof text === 'string') &&
    Array.isArray(item?.supported_parameters) &&
    typeof item.safety_retention === 'boolean'
  )
}

/** Null when the list does not come, or is not of the form that is known: then nobody can tell what is kept. */
export async function zdrEndpoints(key: string): Promise<Endpoint[] | null> {
  const got = await call(key, '/endpoints/zdr', 10_000)
  const data = got?.status === 200 && (got.answer as { data?: unknown } | null)?.data
  return Array.isArray(data) && data.every(isEndpoint) ? data : null
}

/**
 * Sends a chat request, only to the endpoints of the model that keep nothing: `model` and `provider` of the body are
 * overwritten, and `models`, which names others to fall back on, is dropped.
 * Without such an endpoint nothing is sent.
 */
export async function ask(
  key: string,
  model: string,
  body: Record<string, unknown>,
  { timeoutMs = 120_000 } = {}
): Promise<{ ok: Record<string, unknown> } | { error: AskError }> {
  const only = await fitting(key, model)
  if (only.length === 0) return { error: 'noProvider' }
  const provider = { only, zdr: true, data_collection: 'deny', allow_fallbacks: false }
  const got = await call(key, '/chat/completions', timeoutMs, { ...body, models: undefined, model, provider })
  const answer = got?.status === 200 && (got.answer as Record<string, unknown> | null)
  if (answer && !answer.error) return { ok: answer }
  return { error: errorOf[got?.status ?? 0] ?? 'failed' }
}
````

File `src/modules/assistant/openrouter.test.ts`:

````ts
import { inspect } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fitting } from './models'
import { ask, checkKey, zdrEndpoints } from './openrouter'

vi.mock('./models', () => ({ fitting: vi.fn() }))

const KEY = 'kunci contoh'
const API = 'https://openrouter.ai/api/v1'
const answer = (status: number, body: unknown = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

const fetched = vi.fn<typeof fetch>()
const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name))

beforeEach(() => {
  // A test that forgot to say what is answered must not reach the real one.
  fetched.mockReset().mockRejectedValue(new Error(`nobody answers ${KEY}`))
  vi.stubGlobal('fetch', fetched)
  vi.stubEnv('OPENROUTER_URL', '')
  vi.mocked(fitting).mockReset().mockResolvedValue(['satu', 'dua/cepat'])
  for (const log of logs) log.mockClear()
})

afterEach(() => {
  // `inspect` shows the text of an error too, which JSON leaves out.
  expect(
    inspect(
      logs.map((log) => log.mock.calls),
      { depth: null }
    )
  ).not.toContain(KEY)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** Answers nothing until the time limit of the request is over. */
const never: typeof fetch = (_, init) =>
  new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)))

const question = { messages: [{ role: 'user', content: 'Halo' }] }

test.each([
  [200, 'ok'],
  [401, 'invalid'],
  [403, 'invalid'],
  [402, 'unreachable'],
  [500, 'unreachable'],
])('a key that is answered with %i is %s', async (status, expected) => {
  fetched.mockResolvedValue(answer(status, 'no JSON'))
  expect(await checkKey(KEY)).toBe(expected)
  const [address, init] = fetched.mock.calls[0]
  expect(address).toBe(`${API}/key`)
  // Nothing else says who is asking.
  expect(init).toMatchObject({ method: 'GET', body: undefined, cache: 'no-store', redirect: 'error' })
  expect(init!.headers).toEqual({ Authorization: `Bearer ${KEY}` })
})

test('no answer, and a key that no request can carry, are unreachable', async () => {
  expect(await checkKey(KEY)).toBe('unreachable')
  // The real one, which refuses the header before it opens a connection, with the key in the text of the error.
  vi.unstubAllGlobals()
  vi.stubEnv('OPENROUTER_URL', 'http://127.0.0.1:9')
  expect(await checkKey(`${KEY}\nbaris kedua`)).toBe('unreachable')
})

test('the address is that of OPENROUTER_URL when it is set', async () => {
  vi.stubEnv('OPENROUTER_URL', 'http://127.0.0.1:1234/tiruan')
  fetched.mockImplementation(async () => answer(200, { data: [] }))
  await checkKey(KEY)
  await zdrEndpoints(KEY)
  await ask(KEY, 'contoh/satu', question)
  expect(fetched.mock.calls.map(([address]) => address)).toEqual([
    'http://127.0.0.1:1234/tiruan/key',
    'http://127.0.0.1:1234/tiruan/endpoints/zdr',
    'http://127.0.0.1:1234/tiruan/chat/completions',
  ])
})

const endpoint = {
  model_id: 'contoh/satu',
  model_name: 'Satu',
  tag: 'satu',
  pricing: { prompt: '0.1', completion: '0.2' },
  supported_parameters: ['tools'],
  safety_retention: false,
}

test('the list is what OpenRouter answers, or null when it is not of the known form', async () => {
  fetched.mockResolvedValue(answer(200, { data: [endpoint] }))
  expect(await zdrEndpoints(KEY)).toEqual([endpoint])
  expect(fetched.mock.calls[0][0]).toBe(`${API}/endpoints/zdr`)
  expect(await zdrEndpoints(KEY)).toBeNull()

  const { safety_retention: _, ...without } = endpoint
  const wrong = [
    answer(403, { data: [endpoint] }),
    answer(200, 'no JSON'),
    answer(200, null),
    answer(200, { data: {} }),
    answer(200, { data: [endpoint, without] }),
    answer(200, { data: [{ ...endpoint, pricing: null }] }),
    answer(200, { data: [null] }),
  ]
  for (const one of wrong) {
    fetched.mockResolvedValue(one)
    expect(await zdrEndpoints(KEY)).toBeNull()
  }
})

test('a question goes to the fitting endpoints only, whatever its body says', async () => {
  const said = { id: 'x', choices: [], usage: { cost: 0.01 } }
  fetched.mockResolvedValue(answer(200, said))
  const provider = { only: ['lain'], zdr: false, data_collection: 'allow', allow_fallbacks: true, order: ['lain'] }
  expect(
    await ask(KEY, 'contoh/satu', { ...question, model: 'contoh/lain', models: ['contoh/lain'], provider })
  ).toEqual({ ok: said })

  expect(fitting).toHaveBeenCalledWith(KEY, 'contoh/satu')
  const [address, init] = fetched.mock.calls[0]
  expect(address).toBe(`${API}/chat/completions`)
  expect(init).toMatchObject({ method: 'POST', cache: 'no-store', redirect: 'error' })
  expect(init!.headers).toEqual({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' })
  expect(JSON.parse(init!.body as string)).toEqual({
    ...question,
    model: 'contoh/satu',
    provider: { only: ['satu', 'dua/cepat'], zdr: true, data_collection: 'deny', allow_fallbacks: false },
  })
})

test('without a fitting endpoint nothing is sent', async () => {
  vi.mocked(fitting).mockResolvedValue([])
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error: 'noProvider' })
  expect(fetched).not.toHaveBeenCalled()
})

test.each([
  [401, {}, 'keyInvalid'],
  [403, {}, 'keyInvalid'],
  [402, {}, 'noCredits'],
  [429, 'no JSON', 'busy'],
  [503, {}, 'noProvider'],
  [404, {}, 'noProvider'],
  [500, {}, 'failed'],
  [200, 'no JSON', 'failed'],
  [200, { error: { code: 502, message: KEY } }, 'failed'],
])('a question that is answered with %i %j is %s', async (status, body, error) => {
  fetched.mockResolvedValue(answer(status, body))
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error })
})

test('a question without an answer in time has failed', async () => {
  expect(await ask(KEY, 'contoh/satu', question)).toEqual({ error: 'failed' })
  fetched.mockImplementation(never)
  expect(await ask(KEY, 'contoh/satu', question, { timeoutMs: 20 })).toEqual({ error: 'failed' })
})
````

File `src/modules/assistant/models.ts`:

````ts
import 'server-only'
import { zdrEndpoints, type Endpoint } from './openrouter'

export type Model = {
  id: string
  name: string
  /** What `provider.only` of a request allows. */
  tags: string[]
  /** Dollars per token, of the cheapest of these endpoints. */
  prompt: string
  completion: string
}

const KEPT_MS = 10 * 60 * 1000

/** One list for all households: it says nothing about any of them. */
let copy: { at: number; models: Model[] } | undefined

/** To OpenRouter a slug also stands for every endpoint whose slug goes on from it: `a/b` for `a/b/c`. */
const covers = (slug: string, other: string) => other === slug || other.startsWith(`${slug}/`)

const cheapestFirst = ({ pricing: a }: Endpoint, { pricing: b }: Endpoint) =>
  Number(a.prompt) - Number(b.prompt) || Number(a.completion) - Number(b.completion)

/** The models with an endpoint that keeps nothing at all and takes tools. */
function modelsOf(endpoints: Endpoint[]): Model[] {
  return [...Map.groupBy(endpoints, ({ model_id }) => model_id)]
    .flatMap(([id, own]) => {
      const keeping = own.filter(({ safety_retention }) => safety_retention)
      const fit = own
        .filter(({ safety_retention, supported_parameters, tag }) => {
          if (safety_retention || !supported_parameters.includes('tools')) return false
          return !keeping.some((other) => covers(tag, other.tag))
        })
        .sort(cheapestFirst)
      if (fit.length === 0) return []
      const { model_name: name, pricing } = fit[0]
      const { prompt, completion } = pricing
      return [{ id, name, tags: fit.map(({ tag }) => tag), prompt, completion }]
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

/** The list to pick from, at most ten minutes old; null when it cannot be fetched. */
export async function modelsFor(key: string): Promise<Model[] | null> {
  const now = Date.now()
  if (copy && now - copy.at < KEPT_MS) return copy.models
  const endpoints = await zdrEndpoints(key)
  if (!endpoints) return null
  copy = { at: now, models: modelsOf(endpoints) }
  return copy.models
}

/** The tags of one model; none when it is not in the list or the list cannot be fetched. */
export async function fitting(key: string, model: string): Promise<string[]> {
  return (await modelsFor(key))?.find(({ id }) => id === model)?.tags ?? []
}
````

File `src/modules/assistant/models.test.ts`:

````ts
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Endpoint } from './openrouter'
import { zdrEndpoints } from './openrouter'

vi.mock('./openrouter', () => ({ zdrEndpoints: vi.fn() }))

const KEY = 'kunci contoh'
let models: typeof import('./models')

beforeEach(async () => {
  // Without the list that an earlier test left in memory.
  vi.resetModules()
  models = await import('./models')
  vi.mocked(zdrEndpoints).mockReset()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T10:00:00Z') })
})
afterEach(() => vi.useRealTimers())

const endpoint = (model: string, tag: string, more: Partial<Endpoint> = {}): Endpoint => ({
  model_id: `contoh/${model}`,
  model_name: model,
  tag,
  pricing: { prompt: '0.000001', completion: '0.000002' },
  supported_parameters: ['tools'],
  safety_retention: false,
  ...more,
})
const listed = (...endpoints: Endpoint[]) => vi.mocked(zdrEndpoints).mockResolvedValue(endpoints)

test('leaves out an endpoint that may keep prompts or takes no tools, and a model that has no other', async () => {
  listed(
    endpoint('Jambu', 'satu'),
    endpoint('Jambu', 'dua', { safety_retention: true }),
    endpoint('Jambu', 'tiga', { supported_parameters: ['max_tokens'] }),
    endpoint('Jambu', 'empat/cepat'),
    endpoint('Mawar', 'dua', { safety_retention: true }),
    endpoint('Anggrek', 'tiga', { supported_parameters: [] }),
    endpoint('Dahlia', 'dua')
  )
  expect((await models.modelsFor(KEY))!.map(({ name, tags }) => [name, tags])).toEqual([
    ['Dahlia', ['dua']],
    ['Jambu', ['satu', 'empat/cepat']],
  ])
  expect(await models.fitting(KEY, 'contoh/Jambu')).toEqual(['satu', 'empat/cepat'])
  expect(await models.fitting(KEY, 'contoh/Mawar')).toEqual([])
})

test('leaves out an endpoint whose tag also stands for one that may keep prompts', async () => {
  const keeps = { safety_retention: true }
  listed(
    endpoint('Jambu', 'satu'),
    endpoint('Jambu', 'satu/timur', keeps),
    endpoint('Jambu', 'satu/barat'),
    endpoint('Jambu', 'satu-lain'),
    endpoint('Mawar', 'dua'),
    endpoint('Mawar', 'dua', keeps),
    endpoint('Dahlia', 'tiga/timur'),
    endpoint('Dahlia', 'tiga', keeps)
  )
  expect(await models.fitting(KEY, 'contoh/Jambu')).toEqual(['satu/barat', 'satu-lain'])
  expect(await models.fitting(KEY, 'contoh/Mawar')).toEqual([])
  expect(await models.fitting(KEY, 'contoh/Dahlia')).toEqual(['tiga/timur'])
})

test('the prices are those of the fitting endpoint with the lowest price for what goes in, then for what comes out', async () => {
  const at = (prompt: string, completion: string) => ({ pricing: { prompt, completion } })
  listed(
    endpoint('Jambu', 'mahal', at('0.00001', '0.00001')),
    endpoint('Jambu', 'seri', at('0.000002', '0.00009')),
    endpoint('Jambu', 'murah', at('0.000002', '0.00008')),
    endpoint('Jambu', 'menyimpan', { ...at('0', '0'), safety_retention: true })
  )
  const [{ prompt, completion }] = (await models.modelsFor(KEY))!
  expect({ prompt, completion }).toEqual({ prompt: '0.000002', completion: '0.00008' })
})

test('keeps the list for ten minutes, for every key, and never a failed fetch', async () => {
  vi.mocked(zdrEndpoints).mockResolvedValue(null)
  expect(await models.modelsFor(KEY)).toBeNull()
  expect(await models.fitting(KEY, 'contoh/Jambu')).toEqual([])
  listed(endpoint('Jambu', 'satu'))
  expect(await models.modelsFor(KEY)).toHaveLength(1)
  expect(zdrEndpoints).toHaveBeenCalledTimes(3)

  listed()
  vi.setSystemTime(new Date('2026-12-30T10:09:59Z'))
  expect(await models.modelsFor('kunci lain')).toHaveLength(1)
  expect(zdrEndpoints).toHaveBeenCalledTimes(3)
  vi.setSystemTime(new Date('2026-12-30T10:10:00Z'))
  expect(await models.modelsFor(KEY)).toEqual([])
  expect(zdrEndpoints).toHaveBeenLastCalledWith(KEY)
})
````

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/assistant/openrouter.test.ts src/modules/assistant/models.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the file back.

- `openrouter.ts`, `ask`: put `...body` after `provider` ("a question goes to the fitting endpoints only, whatever its body says" fails)
- `openrouter.ts`, `ask`: take out the line that returns `noProvider` ("without a fitting endpoint nothing is sent" fails)
- `openrouter.ts`, `call`: write the error to `console.error` in the `catch` (the check after each test fails, for "no answer, and a key that no request can carry, are unreachable" and "a question without an answer in time has failed")
- `openrouter.ts`, `ask`: take out `models: undefined` ("a question goes to the fitting endpoints only, whatever its body says" fails)
- `openrouter.ts`, `isEndpoint`: take out the check of `safety_retention` ("the list is what OpenRouter answers, or null when it is not of the known form" fails)
- `models.ts`, `modelsOf`: take out the line with `covers` ("leaves out an endpoint whose tag also stands for one that may keep prompts" fails)
- `models.ts`, `modelsFor`: store the copy before the look at `null` as an empty list ("keeps the list for ten minutes, for every key, and never a failed fetch" fails)
- `models.ts`, `cheapestFirst`: drop the part after `||` ("the prices are those of the fitting endpoint …" fails)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: OpenRouter is asked in one place, and only endpoints that keep nothing (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 3: The documents

**Files:**
- Modify: `docs/operations.md`
- Modify: `docs/development.md`
- Modify: `docs/circuit/sectors/access.md`
- Modify: `docs/circuit/sectors/assistant.md`
- Modify: `ops/settings.example`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: nothing that another task uses.

The sector `assistant` and its row in the index are already there; only the lines of the patch change.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

Patch `docs/operations.md`:

````diff
diff --git a/docs/operations.md b/docs/operations.md
index 6dca01e..0f37e68 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -8,7 +8,7 @@
 >
 > Never put either on Google Drive. Whoever has `RESTIC_PASSWORD` can read every backup. **Without it nobody can read any
 > backup, ever.** Without `SECRET_KEY` everything can be restored, but no authenticator app works any more,
-> and the history of every asset shows as changed.
+> the history of every asset shows as changed, and each household has to enter its OpenRouter key again.
 
 Treasury runs in containers on one server at home. Nobody reaches it from the internet: each user's device joins a private
 network, made with Tailscale, on which there is nothing but treasury's page. Every night an encrypted backup goes to a
@@ -70,6 +70,25 @@ were too many attempts; this ends by itself after 15 minutes. On another device
 When that one is locked too, Tailscale does not pass on who is asking, and anybody on the network could lock everybody out:
 report it before you enter anything real.
 
+### The assistant
+
+It is off until a household enters an OpenRouter key of its own on the page `/assistant`, and it needs no setting. The
+server must be able to reach `openrouter.ai` on port 443, and nothing else that is new.
+
+The key is stored in the database, so it is in every backup too, sealed with `SECRET_KEY`. After a restore with another
+`SECRET_KEY` nobody can open it: the page says so, and each household enters its key again. The setting `OPENROUTER_URL`
+that the code knows is for tests, and it is not one of the server's settings.
+
+**With the first key:**
+
+1. In the privacy settings of the OpenRouter account, choose "ZDR only". Treasury asks only for providers that keep
+   nothing; this is a second wall behind it.
+2. Enter the key on `/assistant` and pick a model.
+3. Tell the maintainer when the page says that the list of models could not be fetched, or when the first question to the
+   assistant is answered with the text that no provider is there. OpenRouter's documentation leaves two points open that
+   only a real key can settle: whether an ordinary key may fetch the list, and whether the names of the providers in it
+   are the ones that a question may be limited to. Until it is mended nothing is sent to any other provider.
+
 ## The private network
 
 Done once, in the [admin console of Tailscale](https://login.tailscale.com/admin). If you use Tailscale for something else
````

Patch `docs/development.md`:

````diff
diff --git a/docs/development.md b/docs/development.md
index 65ea4c0..bc3ae20 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -15,9 +15,9 @@ nothing and say nothing.
    ```
 
    Fill in `DB_PORT`, a free port on your machine, `POSTGRES_PASSWORD`, letters and digits only
-   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys and seals the histories of assets
-   (`openssl rand -hex 32`), and `FILES_DIR`, the folder for the files users add, an absolute path outside every
-   checkout. With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
+   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys and the households' OpenRouter
+   keys and seals the histories of assets (`openssl rand -hex 32`), and `FILES_DIR`, the folder for the files users add,
+   an absolute path outside every checkout. With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
 2. `bash scripts/db-up.sh` starts the development database.
 3. `npm run check` installs the libraries and runs every check.
 4. `npm run db:migrate` brings the development database up to date.
@@ -97,6 +97,8 @@ How to run treasury for real is in [operations.md](operations.md).
   first. A page with async components inside is rendered with `prerenderToNodeStream` of `react-dom/static`, which
   waits for them. What needs a click, typing or an effect is tested in a browser, in `tests/e2e/`. A rule worth testing
   by itself goes into a function without React.
+- No test calls OpenRouter. A unit test stands in for `fetch` or for `src/modules/assistant/openrouter.ts`; for the
+  browser tests `scripts/e2e.mjs` starts `tests/e2e/openrouter-stand-in.mjs` and names it in `OPENROUTER_URL`.
 - Browser tests run at the same time against one app and one database. Each makes its own users and records, asserts only
   on those, and never empties a table or counts on one being empty. `createUser` and `setUpAndSignIn` of
   `tests/e2e/helpers.ts` make a user and sign them in.
````

Patch `docs/circuit/sectors/access.md`:

````diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
index ee4f976..1171eba 100644
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -24,10 +24,10 @@ Users, sign-in, households, taxpayers, and who may do what.
 ## How it is built
 
 - Every other part asks the permission check in `src/modules/access/check.ts` and never decides access itself. One exception: only the owner of a cash account says whether it is private, which `books` compares itself, because no grant can give that away. Every page under the sidebar calls `requireUser` first, because a layout is not rendered again between pages. (#5, #11)
-- The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. The histories of assets are sealed with a key made from it. (#11, #19)
+- The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. The histories of assets are sealed with a key made from it, and the households' keys of the assistant are sealed with it. (#11, #19, #48)
 - Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. An action that can be given has its title and its label in the three languages. (#11, #12)
 - A record kept under a taxpayer stores the taxpayer, never the household, so it moves with the taxpayer. (#11)
-- A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. Only `sessions`, `sign_in_attempts` and the actions of a grant cascade. (#11, #12)
+- A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. Only `sessions`, `sign_in_attempts`, the actions of a grant and a household's settings of the assistant cascade. (#11, #12, #48)
 - Wrong passwords lock a user only at the network address they came from, because a lock on the user would let one person shut another out. It relies on a proxy that writes `x-forwarded-for`. (#11)
 - Only a user who has a password and is not switched off counts as able to approve. (#11, #17)
 - Every step that waits for approval is a request in `src/modules/access/requests.ts`; a new kind of step is one more entry in `request-kinds.ts`. (#17)
````

Patch `docs/circuit/sectors/assistant.md`:

````diff
diff --git a/docs/circuit/sectors/assistant.md b/docs/circuit/sectors/assistant.md
index 8b9e89c..a180ea0 100644
--- a/docs/circuit/sectors/assistant.md
+++ b/docs/circuit/sectors/assistant.md
@@ -13,5 +13,6 @@ The AI agent: a household's own key for an outside AI service, the model, what w
 ## How it is built
 
 - Every request to OpenRouter goes through `src/modules/assistant/openrouter.ts`, which limits it to endpoints that keep nothing and fails when there is none; it is never sent elsewhere. (#48)
+- OpenRouter takes a provider's name for all of its variants and regions. An endpoint whose name also covers one that may keep prompts is therefore left out, like that one. (#48)
 - A household's key is sealed with `SECRET_KEY` and never shown again; only its last four characters are. (#48)
 - No test calls OpenRouter: a stand-in plays it, and CI needs no key. (#48)
````

Patch `ops/settings.example`:

````diff
diff --git a/ops/settings.example b/ops/settings.example
index e942ff0..b4e101d 100644
--- a/ops/settings.example
+++ b/ops/settings.example
@@ -1,8 +1,8 @@
 # The settings of the server. ops/install.sh copies this file to ~/.config/treasury/prod/settings.env; fill it in there.
 # The database's password. ops/install.sh fills it in.
 POSTGRES_PASSWORD=
-# Protects every authenticator key and seals the histories of assets. ops/install.sh fills it in. Keep it on paper too:
-# without it nobody can sign in.
+# Protects every authenticator key and the households' OpenRouter keys, and seals the histories of assets. ops/install.sh
+# fills it in. Keep it on paper too: without it nobody can sign in.
 SECRET_KEY=
 # The backups' password. ops/install.sh fills it in. Keep it on paper too: without it no backup can be read.
 RESTIC_PASSWORD=
````

- [ ] **Step 2: Run the checks**

```bash
npx prettier --check docs
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Nothing here has a test of its own.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: what the assistant needs of the server, and how its tests stand in for OpenRouter (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 4: The settings and the three actions

**Files:**
- Create: `src/modules/assistant/settings.ts`
- Create: `src/modules/assistant/actions.ts`
- Test: `src/modules/assistant/settings.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: the tables, actions and event kinds of Task 1; `checkKey`, `modelsFor` of Task 2.
- Produces: `settingsOf(household)`, `ready(household)`, `storeKey`, `dropKey`, `storeModel` and `spentIn(household, zone, now?)` in `settings.ts`; the type `Answer` and the server actions `saveKey`, `removeKey`, `saveModel` in `actions.ts`.

A key is opened in `settingsOf` only.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

File `src/modules/assistant/settings.ts`:

````ts
import { db } from '@/db/client'
import { authorize, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { seal, unseal } from '@/modules/access/secret-box'
import { today } from '@/modules/books/today'
import { sql } from 'kysely'
import 'server-only'

type KeySet = { end: string; by: string; at: Date }
/** `key` is the opened key: it never goes into a component, a log, an error or an event. */
type Settings = { model: string | null } & (
  { state: 'noKey' } | ({ state: 'unreadable' } & KeySet) | ({ state: 'set'; key: string } & KeySet)
)

function opened(sealed: Buffer) {
  try {
    return unseal(sealed).toString()
  } catch {
    return null
  }
}

/** The settings of a household whose settings the signed-in user may see. Throws `AccessDenied` for any other. */
export async function settingsOf(household: string): Promise<Settings> {
  await authorize('assistant.settings.view', { household })
  const row = await db
    .selectFrom('assistant_settings')
    .leftJoin('users', 'users.id', 'key_set_by')
    .select(['key_sealed', 'key_end', 'key_set_at', 'model', 'display_name'])
    .where('assistant_settings.household_id', '=', household)
    .executeTakeFirst()
  if (!row?.key_sealed) return { state: 'noKey', model: row?.model ?? null }

  // The table keeps the four columns of the key together.
  const about = { model: row.model, end: row.key_end!, by: row.display_name!, at: row.key_set_at! }
  const key = opened(row.key_sealed)
  return key === null ? { state: 'unreadable', ...about } : { state: 'set', key, ...about }
}

/** Whether a question can be asked: the key and the model, or what is missing. */
export async function ready(household: string) {
  const settings = await settingsOf(household)
  if (settings.state !== 'set') return settings.state
  const { key, model } = settings
  return model === null ? 'noModel' : { key, model }
}

// The next three change the user's own household. The action that calls them has asked whether the user may.

export async function storeKey({ id: actor, householdId: household_id }: User, key: string) {
  const values = {
    key_sealed: seal(Buffer.from(key)),
    key_end: key.slice(-4),
    key_set_by: actor,
    key_set_at: sql<Date>`now()`,
  }
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('assistant_settings')
      .values({ household_id, ...values })
      .onConflict((conflict) => conflict.column('household_id').doUpdateSet(values))
      .execute()
    await writeEvent(trx, { kind: 'assistant_key_set', actor, detail: { household: household_id } })
  })
}

export async function dropKey({ id: actor, householdId: household }: User) {
  await db.transaction().execute(async (trx) => {
    const dropped = await trx
      .updateTable('assistant_settings')
      .set({ key_sealed: null, key_end: null, key_set_by: null, key_set_at: null })
      .where('household_id', '=', household)
      .where('key_sealed', 'is not', null)
      .returning('household_id')
      .executeTakeFirst()
    if (dropped) await writeEvent(trx, { kind: 'assistant_key_removed', actor, detail: { household } })
  })
}

export async function storeModel({ id: actor, householdId: household_id }: User, model: string) {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('assistant_settings')
      .values({ household_id, model })
      .onConflict((conflict) => conflict.column('household_id').doUpdateSet({ model }))
      .execute()
    await writeEvent(trx, { kind: 'assistant_model_set', actor, detail: { household: household_id, model } })
  })
}

/** The month of a day and the eleven before it, `YYYY-MM`, oldest first. */
function yearUpTo(day: string) {
  const [year, month] = day.split('-').map(Number)
  return Array.from({ length: 12 }, (_, index) =>
    new Date(Date.UTC(year, month - 12 + index, 1)).toISOString().slice(0, 7)
  )
}

/**
 * What each user of a household spent in the twelve months up to now, in dollars; null when nobody did. The months are
 * those of the zone. A month of a user without a request is absent.
 */
export async function spentIn(household: string, zone: string, now = new Date()) {
  await authorize('assistant.settings.view', { household })
  const months = yearUpTo(today(zone, now))
  // `cube` adds the sums: without a user those of a month, without a month those of a user, without both that of all.
  const { rows } = await sql<{ user: string | null; name: string | null; month: string | null; cost: string }>`
    select user_id as user, display_name as name, month, sum(cost) as cost
    from (
      select user_id, display_name, cost, to_char(at at time zone ${zone}, 'YYYY-MM') as month
      from assistant_usage join users on users.id = user_id
      where assistant_usage.household_id = ${household}
        and at >= ${`${months[0]}-01`}::timestamp at time zone ${zone}
    ) as used
    group by cube ((user_id, display_name), month)
    order by display_name, user_id`.execute(db)

  const lines = [...Map.groupBy(rows, ({ user }) => user)].map(([user, own]) => ({
    user,
    name: own[0].name,
    amounts: months.map((month) => own.find((row) => row.month === month)?.cost),
    total: own.find((row) => row.month === null)!.cost,
  }))
  const total = lines.find(({ user }) => user === null)
  // Without a row the sum of all is missing, or it is there and empty.
  if (!total?.total) return null
  return { months, users: lines.filter(({ user }) => user !== null), total }
}
````

File `src/modules/assistant/actions.ts`:

````ts
'use server'

import { authorize, requireUser } from '@/modules/access/check'
import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import { modelsFor } from './models'
import { checkKey } from './openrouter'
import { dropKey, settingsOf, storeKey, storeModel } from './settings'

/** `error` is `denied`, or a key of the screen text `assistant`; `model` is the id that `model.gone` speaks of. */
export type Answer =
  | { ok: true }
  | { ok: false; error: 'denied' | 'key.empty' | 'key.invalid' | 'key.unreachable' | 'model.listFailed' }
  | { ok: false; error: 'model.gone'; model: string }

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** The signed-in user, who may change the settings of their own household. No household comes from a form. */
async function editor() {
  const user = await requireUser()
  await authorize('assistant.settings.edit', { household: user.householdId })
  return user
}

function done(): Answer {
  refresh()
  return { ok: true }
}

export async function saveKey(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await editor()
    const key = text(form, 'key').trim()
    if (!key) return { ok: false, error: 'key.empty' }
    const checked = await checkKey(key)
    if (checked !== 'ok') return { ok: false, error: `key.${checked}` }
    await storeKey(user, key)
    return done()
  })
}

export async function removeKey(): Promise<Answer> {
  return guarded(async () => {
    await dropKey(await editor())
    return done()
  })
}

export async function saveModel(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await editor()
    const settings = await settingsOf(user.householdId)
    if (settings.state !== 'set') return { ok: false, error: 'denied' }
    const models = await modelsFor(settings.key)
    if (!models) return { ok: false, error: 'model.listFailed' }
    const model = text(form, 'model')
    if (!models.some(({ id }) => id === model)) return { ok: false, error: 'model.gone', model }
    await storeModel(user, model)
    return done()
  })
}
````

File `src/modules/assistant/settings.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { AccessDenied } from '@/modules/access/check'
import { unseal } from '@/modules/access/secret-box'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { refresh } from 'next/cache'
import { randomBytes } from 'node:crypto'
import { inspect } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { modelsFor } from './models'
import { checkKey } from './openrouter'
import { ready, settingsOf, spentIn } from './settings'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('./openrouter', () => ({ checkKey: vi.fn() }))
vi.mock('./models', () => ({ modelsFor: vi.fn() }))

const KEY = 'kunci contoh milik Budi'
const done = { ok: true }
const denied = { ok: false, error: 'denied' }
const jambu = { id: 'contoh/jambu', name: 'Jambu', tags: ['satu'], prompt: '0.1', completion: '0.2' }

let household: string
let elsewhere: string
let budi: string
let stranger: string
const errors = vi.spyOn(console, 'error')

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  household = await addHousehold()
  elsewhere = await addHousehold()
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  stranger = await addUser(elsewhere)
  vi.mocked(checkKey).mockReset().mockResolvedValue('ok')
  vi.mocked(modelsFor).mockReset().mockResolvedValue([jambu])
  vi.mocked(refresh).mockClear()
  await signInAs(budi)
})

afterEach(async () => {
  // Whatever a test did: the key is in no event, no log, and nowhere else in the clear.
  expect(inspect([await events(), errors.mock.calls], { depth: null })).not.toContain(KEY)
  const stored = (await rows()).map(({ key_sealed, ...row }) => [key_sealed?.toString('latin1'), row])
  expect(JSON.stringify(stored)).not.toContain(KEY)
  vi.unstubAllEnvs()
})

const rows = () => db.selectFrom('assistant_settings').selectAll().orderBy('household_id').execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id as actor', 'detail']).orderBy('id').execute()
function formOf(fields: Record<string, string>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const saveKey = (key: string) => actions.saveKey(null, formOf({ key, household: elsewhere }))
const saveModel = (model: string) => actions.saveModel(null, formOf({ model, household: elsewhere }))

test('a browser can call three actions and nothing else', () => {
  expect(Object.keys(actions).sort()).toEqual(['removeKey', 'saveKey', 'saveModel'])
})

test('a key is checked and stored sealed, with its end, who set it and when', async () => {
  expect(await saveKey(` ${KEY}\n`)).toEqual(done)
  expect(checkKey).toHaveBeenCalledWith(KEY)
  const [row, ...others] = await rows()
  expect(others).toEqual([])
  expect(row).toMatchObject({ household_id: household, key_end: 'Budi', key_set_by: budi, model: null })
  expect(Date.now() - row.key_set_at!.getTime()).toBeLessThan(60_000)
  expect(unseal(row.key_sealed!).toString()).toBe(KEY)
  expect(await events()).toEqual([{ kind: 'assistant_key_set', actor: budi, detail: { household } }])
  expect(refresh).toHaveBeenCalledTimes(1)

  const settings = { state: 'set', key: KEY, end: 'Budi', by: 'Budi Contoh', at: row.key_set_at, model: null }
  expect(await settingsOf(household)).toEqual(settings)
})

test('a key that is empty, not accepted or not checked is not stored, and the old one stays', async () => {
  await saveKey(KEY)
  const before = await rows()
  expect(await saveKey(' \n')).toEqual({ ok: false, error: 'key.empty' })
  expect(checkKey).toHaveBeenCalledTimes(1)
  for (const checked of ['invalid', 'unreachable'] as const) {
    vi.mocked(checkKey).mockResolvedValue(checked)
    expect(await saveKey('kunci lain')).toEqual({ ok: false, error: `key.${checked}` })
  }
  expect(await rows()).toEqual(before)
  expect(await events()).toHaveLength(1)
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('another user of the household replaces the key and removes it; the model stays', async () => {
  await saveKey(KEY)
  expect(await saveModel(jambu.id)).toEqual(done)
  const siti = await addUser(household)
  await signInAs(siti)
  expect(await saveKey('kunci milik Siti')).toEqual(done)
  expect(await rows()).toMatchObject([{ key_end: 'Siti', key_set_by: siti, model: jambu.id }])

  const without = { household_id: household, key_sealed: null, key_end: null, key_set_by: null, key_set_at: null }
  // The second time there is nothing to remove, and nothing to write down.
  for (let time = 0; time < 2; time += 1) {
    expect(await actions.removeKey()).toEqual(done)
    expect(await rows()).toEqual([{ ...without, model: jambu.id }])
  }
  expect(await settingsOf(household)).toEqual({ state: 'noKey', model: jambu.id })
  expect(await events()).toEqual([
    { kind: 'assistant_key_set', actor: budi, detail: { household } },
    { kind: 'assistant_model_set', actor: budi, detail: { household, model: jambu.id } },
    { kind: 'assistant_key_set', actor: siti, detail: { household } },
    { kind: 'assistant_key_removed', actor: siti, detail: { household } },
  ])
})

test('a model is stored only when it is in the list that the household can fetch', async () => {
  expect(await saveModel(jambu.id)).toEqual(denied)
  expect(modelsFor).not.toHaveBeenCalled()
  await saveKey(KEY)
  expect(await saveModel('contoh/mawar')).toEqual({ ok: false, error: 'model.gone', model: 'contoh/mawar' })
  expect(modelsFor).toHaveBeenCalledWith(KEY)
  expect(await saveModel('')).toEqual({ ok: false, error: 'model.gone', model: '' })
  expect(await ready(household)).toBe('noModel')
  expect(await saveModel(jambu.id)).toEqual(done)
  vi.mocked(modelsFor).mockResolvedValue(null)
  expect(await saveModel(jambu.id)).toEqual({ ok: false, error: 'model.listFailed' })
  expect(await ready(household)).toEqual({ key: KEY, model: jambu.id })
  expect((await events()).map(({ kind }) => kind)).toEqual(['assistant_key_set', 'assistant_model_set'])
})

test('a key that was sealed with another SECRET_KEY is unreadable, and can be replaced', async () => {
  await saveKey(KEY)
  await saveModel(jambu.id)
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await settingsOf(household)).toMatchObject({ state: 'unreadable', end: 'Budi', model: jambu.id })
  expect(await settingsOf(household)).not.toHaveProperty('key')
  expect(await ready(household)).toBe('unreadable')
  expect(await saveModel(jambu.id)).toEqual(denied)
  expect(await saveKey(KEY)).toEqual(done)
  expect(await ready(household)).toEqual({ key: KEY, model: jambu.id })
})

test('a household is seen and changed by its own users only', async () => {
  expect(await ready(household)).toBe('noKey')
  await saveKey(KEY)
  const [ours] = await rows()
  await signInAs(stranger)
  for (const read of [settingsOf, ready, (id: string) => spentIn(id, 'Asia/Jakarta')])
    await expect(read(household)).rejects.toThrow(AccessDenied)
  // Their own, whatever a form says.
  expect(await actions.saveKey(null, formOf({ key: 'kunci orang lain', household }))).toEqual(done)
  expect(await actions.removeKey()).toEqual(done)
  expect((await rows()).find(({ household_id }) => household_id === household)).toEqual(ours)

  newBrowser()
  for (const act of [() => saveKey(KEY), actions.removeKey, () => saveModel(jambu.id)])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('settings do not keep a household from being deleted, and what was spent does', async () => {
  await saveKey(KEY)
  await saveModel(jambu.id)
  await db.updateTable('users').set({ household_id: elsewhere }).where('id', '=', budi).execute()
  const remove = () => db.deleteFrom('households').where('id', '=', household).execute()
  const { id } = await db
    .insertInto('assistant_usage')
    .values({ household_id: household, user_id: budi, model: jambu.id, cost: '0.1' })
    .returning('id')
    .executeTakeFirstOrThrow()
  await expect(remove()).rejects.toThrow('foreign key')
  await db.deleteFrom('assistant_usage').where('id', '=', id).execute()
  await remove()
  expect(await rows()).toEqual([])
})

test('the four columns of the key are there together or not at all', async () => {
  const half = db.insertInto('assistant_settings').values({ household_id: household, key_end: 'Budi' })
  await expect(half.execute()).rejects.toThrow('"assistant_settings_key_whole"')
})
````

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/assistant
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the file back.

- `settings.ts`, `settingsOf`: take out `authorize` ("a household is seen and changed by its own users only" fails)
- `settings.ts`, `storeKey`: store `Buffer.from(key)` without `seal` ("a key is checked and stored sealed …" fails, and so does the check after each test)
- `settings.ts`, `dropKey`: also set `model` to null ("another user of the household replaces the key and removes it; the model stays" fails)
- `settings.ts`, `dropKey`: take out the condition on `key_sealed` (the same test fails: a second event)
- `settings.ts`, `opened`: let the error through ("a key that was sealed with another SECRET_KEY is unreadable, and can be replaced" fails)
- `actions.ts`: export `editor` ("a browser can call three actions and nothing else" fails)
- `actions.ts`, `saveKey`: store the key before it is checked ("a key that is empty, not accepted or not checked is not stored …" fails)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a household's key is kept sealed, and its users save it, remove it and pick the model (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 5: The page

**Files:**
- Create: `src/modules/assistant/components/key-form.tsx`
- Create: `src/modules/assistant/components/remove-key-form.tsx`
- Create: `src/modules/assistant/components/model-form.tsx`
- Modify: `src/app/(app)/assistant/page.tsx`
- Test: `src/app/(app)/assistant/assistant.test.tsx`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1, 2, 4
- Model: standard
- Consumes: the screen text of Task 1; `modelsFor` and `Model` of Task 2; `settingsOf`, `spentIn`, `Answer` and the three actions of Task 4.
- Produces: the page `/assistant`.

The test of a placeholder page moves to `/tax`, which still is one. What needs a click is tested in Task 6.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

File `src/modules/assistant/components/key-form.tsx`:

````tsx
'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import type { Answer } from '../actions'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  button: 'key.save' | 'key.replace'
}

/** Give it a new `key` after each key that was stored: what was typed stays in the field otherwise. */
export function KeyForm({ action, button }: Props) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form} aria-label={t('key.label')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('key.label')}</Label>
        <Input type="password" name="key" autoComplete="off" />
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t(button)}</PendingButton>
    </form>
  )
}
````

File `src/modules/assistant/components/remove-key-form.tsx`:

````tsx
'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import type { Answer } from '../actions'

type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answer> }

/** Removes the key after asking once more. */
export function RemoveKeyForm({ action }: Props) {
  const t = useTranslations('assistant')
  const [asking, setAsking] = useState(false)
  const removed = useRef(false)

  // The answer takes this away with its dialog, which then has no button to give the focus back to.
  useEffect(
    () => () => {
      if (!removed.current) return
      setTimeout(() => {
        // A control that is still there keeps the focus.
        if (document.activeElement !== document.body) return
        const heading = document.querySelector<HTMLElement>('main h1')
        heading?.setAttribute('tabindex', '-1')
        heading?.focus()
      })
    },
    []
  )

  const remove: Props['action'] = async (previous, form) => {
    const answer = await action(previous, form)
    removed.current = answer.ok
    return answer
  }

  return (
    <>
      <Button type="button" outline onClick={() => setAsking(true)}>
        {t('key.remove')}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question action={remove} cancel={() => setAsking(false)} />
      </Alert>
    </>
  )
}

/** Goes with the dialog, so that a refusal is not shown again at the next asking. */
function Question({ action, cancel }: Props & { cancel: () => void }) {
  const t = useTranslations('assistant')
  const { form, pending, refusal } = useFormAction(action, ({ error }) => t(error))

  return (
    <form {...form}>
      <AlertTitle>{t('key.removeConfirm')}</AlertTitle>
      <FormError text={refusal} />
      <AlertActions>
        <Button type="button" plain onClick={cancel}>
          {t('cancel')}
        </Button>
        <PendingButton color="red" pending={pending}>
          {t('key.remove')}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
````

File `src/modules/assistant/components/model-form.tsx`:

````tsx
'use client'

import { Combobox, ComboboxDescription, ComboboxLabel, ComboboxOption } from '@/components/catalyst/combobox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import type { Answer } from '../actions'

/** The prices are dollars per token. */
type Row = { id: string; name: string; prompt: string; completion: string }
type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  rows: Row[]
  /** The id of the stored model. */
  stored: string | null
}

export function ModelForm({ action, rows, stored }: Props) {
  const t = useTranslations('assistant')
  const format = useFormatter()
  const [chosen, setChosen] = useState(rows.find(({ id }) => id === stored) ?? null)
  const { form, pending, refusal } = useFormAction(action, (refused) => {
    if (refused.error !== 'model.gone') return t(refused.error)
    return refused.model ? t('model.gone', { model: refused.model }) : t('model.pick')
  })
  const perMillion = (price: string) =>
    format.number(Number(price) * 1_000_000, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  return (
    <form {...form} aria-label={t('model.label')} className="max-w-xl space-y-6">
      <input type="hidden" name="model" value={chosen?.id ?? ''} />
      <Field>
        <Label>{t('model.label')}</Label>
        <Combobox<Row | null>
          options={rows}
          by={(a, b) => a?.id === b?.id}
          value={chosen}
          onChange={setChosen}
          displayValue={(row) => row?.name}
        >
          {(row) => (
            <ComboboxOption value={row}>
              <ComboboxLabel>{row.name}</ComboboxLabel>
              <ComboboxDescription>
                {t('model.price', { prompt: perMillion(row.prompt), completion: perMillion(row.completion) })}
              </ComboboxDescription>
            </ComboboxOption>
          )}
        </Combobox>
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('model.save')}</PendingButton>
    </form>
  )
}
````

Patch `src/app/(app)/assistant/page.tsx`:

````diff
diff --git a/src/app/(app)/assistant/page.tsx b/src/app/(app)/assistant/page.tsx
index 96b5d16..ac289c2 100644
--- a/src/app/(app)/assistant/page.tsx
+++ b/src/app/(app)/assistant/page.tsx
@@ -1,16 +1,125 @@
-import { EmptyState } from '@/components/ui/empty-state'
+import { Subheading } from '@/components/catalyst/heading'
+import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
+import { Text } from '@/components/catalyst/text'
+import { Denied } from '@/components/ui/denied'
 import { PageHeader } from '@/components/ui/page-header'
-import { requireUser } from '@/modules/access/check'
-import { getTranslations } from 'next-intl/server'
+import { can, requireUser } from '@/modules/access/check'
+import { removeKey, saveKey, saveModel } from '@/modules/assistant/actions'
+import { KeyForm } from '@/modules/assistant/components/key-form'
+import { ModelForm } from '@/modules/assistant/components/model-form'
+import { RemoveKeyForm } from '@/modules/assistant/components/remove-key-form'
+import { modelsFor, type Model } from '@/modules/assistant/models'
+import { settingsOf, spentIn } from '@/modules/assistant/settings'
+import { ownZone } from '@/modules/books/reports'
+import { getLocale, getTranslations } from 'next-intl/server'
+
+/** The picker, or what is known without the list. */
+async function ModelPart({ models, stored }: { models: Model[] | null; stored: string | null }) {
+  const t = await getTranslations('assistant')
+  if (!models)
+    return (
+      <div className="space-y-2">
+        <Text>{t('model.listFailed')}</Text>
+        {stored && <Text>{stored}</Text>}
+      </div>
+    )
+  return (
+    <div className="space-y-6">
+      {stored === null && <Text>{t('model.pick')}</Text>}
+      {stored !== null && !models.some(({ id }) => id === stored) && <Text>{t('model.gone', { model: stored })}</Text>}
+      <ModelForm
+        action={saveModel}
+        rows={models.map(({ id, name, prompt, completion }) => ({ id, name, prompt, completion }))}
+        stored={stored}
+      />
+    </div>
+  )
+}
+
+async function Spent({ household, zone }: { household: string; zone: string }) {
+  const t = await getTranslations('assistant')
+  const locale = await getLocale()
+  const spent = await spentIn(household, zone)
+  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
+  // Not as a currency, which would be written US$ in two of the languages.
+  const show = (amount?: string) => amount && `$${number.format(Number(amount))}`
+  const monthName = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })
+
+  return (
+    <section aria-label={t('spent.title')} className="space-y-4">
+      <Subheading>{t('spent.title')}</Subheading>
+      {spent === null ? (
+        <Text>{t('spent.none')}</Text>
+      ) : (
+        <Table>
+          <TableHead>
+            <TableRow>
+              <TableCell />
+              {spent.months.map((month) => (
+                <TableHeader key={month} className="text-right">
+                  {monthName.format(new Date(`${month}-01T00:00:00Z`))}
+                </TableHeader>
+              ))}
+              <TableHeader className="text-right">{t('spent.total')}</TableHeader>
+            </TableRow>
+          </TableHead>
+          <TableBody>
+            {[...spent.users, { ...spent.total, name: t('spent.total') }].map(({ user, name, amounts, total }) => (
+              <TableRow key={user} className={user === null ? 'font-medium' : undefined}>
+                <TableCell>{name}</TableCell>
+                {amounts.map((amount, index) => (
+                  <TableCell key={spent.months[index]} className="text-right tabular-nums">
+                    {show(amount)}
+                  </TableCell>
+                ))}
+                <TableCell className="text-right font-medium tabular-nums">{show(total)}</TableCell>
+              </TableRow>
+            ))}
+          </TableBody>
+        </Table>
+      )}
+    </section>
+  )
+}
 
 export default async function AssistantPage() {
-  await requireUser()
-  const t = await getTranslations('common')
+  const user = await requireUser()
+  const household = user.householdId
+  const t = await getTranslations('assistant')
+  if (!(await can('assistant.settings.view', { household })))
+    return (
+      <>
+        <PageHeader title={t('title')} />
+        <Denied />
+      </>
+    )
+
+  const settings = await settingsOf(household)
+  const zone = await ownZone()
+  const day = new Intl.DateTimeFormat(await getLocale(), { dateStyle: 'medium', timeZone: zone })
 
   return (
     <>
-      <PageHeader title={t('nav.assistant')} />
-      <EmptyState>{t('notAvailableYet')}</EmptyState>
+      <PageHeader title={t('title')} />
+      <div className="mt-8 space-y-10">
+        <Text>{t('privacy')}</Text>
+        <div className="space-y-6">
+          {settings.state === 'noKey' && <Text>{t('noKey')}</Text>}
+          {settings.state === 'unreadable' && <Text>{t('key.unreadable')}</Text>}
+          {settings.state === 'set' && (
+            <Text>{t('key.set', { end: settings.end, name: settings.by, date: day.format(settings.at) })}</Text>
+          )}
+          <KeyForm
+            key={settings.state === 'noKey' ? '' : settings.at.toISOString()}
+            action={saveKey}
+            button={settings.state === 'set' ? 'key.replace' : 'key.save'}
+          />
+          {settings.state !== 'noKey' && <RemoveKeyForm action={removeKey} />}
+        </div>
+        {/* The key goes no further than this function: never into a component. */}
+        {settings.state === 'set' && <ModelPart models={await modelsFor(settings.key)} stored={settings.model} />}
+        <Spent household={household} zone={zone} />
+      </div>
     </>
   )
 }
````

File `src/app/(app)/assistant/assistant.test.tsx`:

````tsx
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { seal } from '@/modules/access/secret-box'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { modelsFor, type Model } from '@/modules/assistant/models'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes } from 'node:crypto'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AssistantPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
vi.mock('@/modules/assistant/models', () => ({ modelsFor: vi.fn() }))

const KEY = 'kunci contoh milik Budi'
const NO_KEY = 'This household has no assistant yet.'
const UNREADABLE = 'The stored key can no longer be read.'
const PICK = 'Pick a model to use the assistant.'
const LIST_FAILED = 'The list of models could not be fetched from OpenRouter.'
const jambu: Model = {
  id: 'contoh/jambu',
  name: 'Jambu',
  tags: ['satu'],
  prompt: '0.0000015',
  completion: '0.00001',
}

let household: string
let budi: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  // Already 2027 in Jakarta, and still 2026 in UTC.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:00:00Z') })
  household = await addHousehold()
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  vi.mocked(modelsFor).mockReset().mockResolvedValue([jambu])
  await signInAs(budi)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function render() {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {await AssistantPage()}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  expect(html).not.toContain(KEY)
  return html.replaceAll('<!-- -->', '')
}

const store = (model: string | null = null) =>
  db
    .insertInto('assistant_settings')
    .values({
      household_id: household,
      key_sealed: seal(Buffer.from(KEY)),
      key_end: 'Budi',
      key_set_by: budi,
      // The day after, where the household is.
      key_set_at: new Date('2026-12-30T20:00:00Z'),
      model,
    })
    .execute()
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)]
    .map(([, inside]) => inside.replace(/<[^>]*>/g, ''))
    .filter(Boolean)

test('without a key there is the form for one, and nothing about a model', async () => {
  const html = await render()
  for (const text of [NO_KEY, 'Only providers that keep nothing', 'Nothing was spent yet.', 'type="password"'])
    expect(html).toContain(text)
  expect(html).toMatch(/<input[^>]*autoComplete="off"/i)
  expect(buttons(html)).toEqual(['Save the key'])
  expect(html).not.toContain(PICK)
  expect(modelsFor).not.toHaveBeenCalled()
})

test('with a key there is its end, who set it and the day, and the models to pick from', async () => {
  await store()
  const html = await render()
  expect(html).toContain('A key ending in Budi was set by Budi Contoh on Dec 31, 2026.')
  expect(html).toContain(PICK)
  expect(buttons(html)).toEqual(['Replace the key', 'Remove the key', 'Save the model'])
  expect(html).not.toContain(NO_KEY)
  expect(modelsFor).toHaveBeenCalledWith(KEY)
})

test('the stored model is picked, or is said to be gone', async () => {
  await store(jambu.id)
  const html = await render()
  expect(html).toContain('<input type="hidden" name="model" value="contoh/jambu"/>')
  for (const text of [PICK, 'no longer offered']) expect(html).not.toContain(text)

  vi.mocked(modelsFor).mockResolvedValue([])
  const later = await render()
  expect(later).toContain('The model contoh/jambu is no longer offered by a provider that keeps nothing.')
  expect(later).toContain('<input type="hidden" name="model" value=""/>')
})

test('without the list the stored model is named, and none can be picked', async () => {
  await store(jambu.id)
  vi.mocked(modelsFor).mockResolvedValue(null)
  const html = await render()
  for (const text of [LIST_FAILED, jambu.id]) expect(html).toContain(text)
  expect(buttons(html)).toEqual(['Replace the key', 'Remove the key'])
})

test('a key that cannot be opened is entered again or removed, and no model is shown', async () => {
  await store(jambu.id)
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  const html = await render()
  expect(html).toContain(UNREADABLE)
  expect(buttons(html)).toEqual(['Save the key', 'Remove the key'])
  expect(html).not.toContain(jambu.id)
  expect(modelsFor).not.toHaveBeenCalled()
})

test('what was spent is added up by user and month, where the household is', async () => {
  const elsewhere = await addHousehold()
  const ari = await addUser(elsewhere, { display_name: 'Ari Contoh' })
  const cici = await addUser(household, { display_name: 'Cici Contoh' })
  const spend = (user_id: string, at: string, cost: string, household_id = household) =>
    db
      .insertInto('assistant_usage')
      .values({ household_id, user_id, at: new Date(at), cost, model: jambu.id })
      .execute()
  await spend(budi, '2026-11-30T16:59:59Z', '1.25')
  // December in Jakarta.
  await spend(budi, '2026-11-30T23:30:00Z', '0.004')
  await spend(budi, '2026-12-10T00:00:00Z', '1000.004')
  // Ari has moved away, and spends there now.
  await spend(ari, '2026-12-31T17:30:00Z', '3')
  await spend(ari, '2026-12-31T17:30:00Z', '77', elsewhere)
  // The first moment of the twelve months, and the last one before them, which is Cici's only one.
  await spend(budi, '2026-01-31T17:00:00Z', '2')
  await spend(cici, '2026-01-31T16:59:59Z', '55')

  const html = await render()
  const table = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row]) =>
    [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, cell]) => cell)
  )
  const none = (count: number) => Array.from({ length: count }, () => '')
  const months = ['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  expect(table).toEqual([
    ['', ...months.map((month) => `${month} 2026`), 'Jan 2027', 'Total'],
    ['Ari Contoh', ...none(11), '$3.00', '$3.00'],
    ['Budi Contoh', '$2.00', ...none(8), '$1.25', '$1,000.01', '', '$1,003.26'],
    ['Total', '$2.00', ...none(8), '$1.25', '$1,000.01', '$3.00', '$1,006.26'],
  ])
})
````

Patch `tests/e2e/shell.spec.ts`:

````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 7e08ef1..4089a60 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -34,10 +34,10 @@ test('starts in Indonesian and follows the language a member picks', async ({ pa
 })
 
 test('a placeholder page says it is not available yet and marks its entry', async ({ page }) => {
-  await page.goto('/assistant')
-  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Asisten')
+  await page.goto('/tax')
+  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pajak')
   await expect(page.getByText('Belum tersedia')).toBeVisible()
-  await expect(page.locator('nav [aria-current=page]')).toHaveText('Asisten')
+  await expect(page.locator('nav [aria-current=page]')).toHaveText('Pajak')
 })
 
 test('on a phone the menu button opens the navigation', async ({ page }) => {
````

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' 'src/app/(app)/pages.test.ts' src/i18n
npm run test:e2e -- shell.spec.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the file back.

- `src/modules/assistant/settings.ts`, `spentIn`: use `'UTC'` in place of the zone in `to_char` ("what was spent is added up by user and month, where the household is" fails)
- `src/modules/assistant/settings.ts`, `spentIn`: take out the condition on `household_id` (the same test fails)
- `page.tsx`: pass `settings.key` in place of `settings.end` to `key.set` (the tests with a key that can be opened fail)
- `page.tsx`: show the model also in the state `unreadable`, with `models={null}` ("a key that cannot be opened is entered again or removed, and no model is shown" fails)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a household enters its key, picks the model and sees what was spent on /assistant (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 6: The browser test, with a stand-in for OpenRouter

**Files:**
- Create: `tests/e2e/openrouter-stand-in.mjs`
- Create: `tests/e2e/assistant.spec.ts`
- Modify: `scripts/e2e.mjs`
- Modify: `.env.example`

**Interfaces:**
- Depends: 5
- Model: standard
- Consumes: the page of Task 5; its forms `src/modules/assistant/components/remove-key-form.tsx` and `src/app/(app)/assistant/page.tsx` are broken in Step 3.
- Produces: `OPENROUTER_URL` for every browser test.

Nothing may be left running after the browser tests: see with `pgrep -f openrouter-stand-in` that the stand-in of your own run is gone. Another worktree may run one of its own; never stop that one.

- [ ] **Step 1: Take the code over**

The script that the dispatch names writes the files and applies the patches below.

File `tests/e2e/openrouter-stand-in.mjs`:

````js
// Plays OpenRouter for the browser tests: node openrouter-stand-in.mjs <port>. It says one line once it listens.
import { createServer } from 'node:http'

const acceptedKey = 'kunci contoh yang diterima'

/** @param {string} model_id @param {string} model_name @param {object} more */
const endpoint = (model_id, model_name, more = {}) => ({
  model_id,
  model_name,
  provider_name: 'Contoh',
  tag: 'contoh',
  pricing: { prompt: '0.0000015', completion: '0.000006' },
  supported_parameters: ['tools', 'max_tokens'],
  safety_retention: false,
  ...more,
})

const zdr = [
  endpoint('contoh/jambu', 'Contoh: Jambu'),
  endpoint('contoh/mawar', 'Contoh: Mawar'),
  endpoint('contoh/anggrek', 'Contoh: Anggrek', { safety_retention: true }),
]

/** @type {Record<string, unknown>} */
const answers = { '/key': { label: 'contoh' }, '/endpoints/zdr': zdr }

createServer((request, response) => {
  const accepted = request.headers.authorization === `Bearer ${acceptedKey}`
  const data = answers[request.url ?? '']
  const status = accepted ? (data ? 200 : 404) : 401
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(status === 200 ? { data } : { error: { code: status, message: 'refused' } }))
}).listen(Number(process.argv[2]), '127.0.0.1', () => console.log('listening'))
````

File `tests/e2e/assistant.spec.ts`:

````ts
import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

// The one that `openrouter-stand-in.mjs` accepts.
const KEY = 'kunci contoh yang diterima'

/** Every text that the server sends to the page, whole answers included. */
function textsSentTo(page: Page) {
  const texts: Promise<string>[] = []
  page.on('response', (response) => {
    // A redirect has no body, and one of a page that was left cannot be read any more.
    if (response.url().includes('/assistant')) texts.push(response.text().catch(() => ''))
  })
  return () => Promise.all(texts)
}

test('a household enters its key, picks a model, finds both again, and removes the key', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  const sent = textsSentTo(page)
  await page.goto('/assistant')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(page.getByText('Belum ada yang dipakai.')).toBeVisible()

  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
  await field.fill('kunci yang salah')
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await expect(page.getByText('OpenRouter tidak menerima kunci ini.')).toBeVisible()
  await expect(field).toHaveValue('kunci yang salah')

  await field.fill(` ${KEY} `)
  await page.getByRole('button', { name: 'Simpan kunci' }).press('Space')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  // What was typed is gone from the page.
  await expect(field).toHaveValue('')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await expect(page.getByText('Pilih model untuk memakai asisten.')).toBeVisible()
  const save = page.getByRole('button', { name: 'Simpan model' })
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Pilih model untuk memakai asisten.' })).toBeVisible()
  const model = page.getByRole('combobox', { name: 'Model' })
  // The third one may keep prompts, so it is not offered.
  await model.fill('Contoh')
  await expect(page.getByRole('option')).toHaveCount(2)
  await model.fill('awar')
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option')).toContainText('$1,50 masuk · $6,00 keluar, per sejuta token')
  await page.getByRole('option', { name: 'Contoh: Mawar' }).click()
  // A clicked option focuses the input again a frame later, which would take the Space; the list is gone only after that.
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await save.press('Space')
  await expect(page.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)

  await page.reload()
  await expect(model).toHaveValue('Contoh: Mawar')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ganti kunci' })).toBeVisible()

  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  await dialog.getByRole('button', { name: 'Hapus kunci' }).press('Space')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(model).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  const texts = await sent()
  expect(texts.some((text) => text.includes('rima'))).toBe(true)
  expect(texts.filter((text) => text.includes(KEY))).toEqual([])
})
````

Patch `scripts/e2e.mjs`:

````diff
diff --git a/scripts/e2e.mjs b/scripts/e2e.mjs
index ff86eac..82e0780 100644
--- a/scripts/e2e.mjs
+++ b/scripts/e2e.mjs
@@ -1,6 +1,6 @@
 // Builds the app and runs the browser tests against it, on a database, a folder for files and a port of their own.
 // Run it as `npm run test:e2e`; arguments go to Playwright.
-import { spawnSync } from 'node:child_process'
+import { spawn, spawnSync } from 'node:child_process'
 import { once } from 'node:events'
 import { mkdtemp, rm } from 'node:fs/promises'
 import { createServer } from 'node:net'
@@ -25,6 +25,21 @@ function run(env, command, ...args) {
   if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed`)
 }
 
+/** Starts what plays OpenRouter, in a process of its own because `run` blocks this one, and waits until it listens. */
+async function startOpenRouter() {
+  const port = await freePort()
+  const child = spawn(process.execPath, ['tests/e2e/openrouter-stand-in.mjs', port], {
+    stdio: ['ignore', 'pipe', 'inherit'],
+  })
+  const ended = once(child, 'exit').then(() => {
+    throw new Error('the stand-in for OpenRouter did not start')
+  })
+  await Promise.race([once(child.stdout, 'data'), ended])
+  // It ends when it is killed, too.
+  ended.catch(() => {})
+  return { child, address: `http://127.0.0.1:${port}` }
+}
+
 try {
   const address = await createDatabase('treasury_test')
   try {
@@ -33,7 +48,13 @@ try {
       await migrate(address)
       const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
       run(env, 'npm', 'run', 'build')
-      run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
+      const openRouter = await startOpenRouter()
+      try {
+        const settings = { ...env, OPENROUTER_URL: openRouter.address, PORT: await freePort() }
+        run(settings, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
+      } finally {
+        openRouter.child.kill()
+      }
     } finally {
       await rm(files, { recursive: true, force: true })
     }
````

Patch `.env.example`:

````diff
diff --git a/.env.example b/.env.example
index 25dbc14..72a942e 100644
--- a/.env.example
+++ b/.env.example
@@ -2,8 +2,10 @@
 DB_PORT=
 # The database password, letters and digits only: openssl rand -hex 16
 POSTGRES_PASSWORD=
-# The key that encrypts the authenticator keys in the database and seals the histories of assets, 64 hex characters:
-# openssl rand -hex 32
+# The key that encrypts the authenticator keys and the households' OpenRouter keys in the database and seals the histories
+# of assets, 64 hex characters: openssl rand -hex 32
 SECRET_KEY=
 # The folder that the files users add are kept in: an absolute path outside every checkout.
 FILES_DIR=
+# Where OpenRouter is. Only the browser tests set it, to a stand-in.
+# OPENROUTER_URL=https://openrouter.ai/api/v1
````

- [ ] **Step 2: Run the checks**

```bash
npm run test:e2e -- assistant.spec.ts
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the file back.

- `src/modules/assistant/components/remove-key-form.tsx`: take out the `useEffect` (the last look at the focused heading fails)
- `src/app/(app)/assistant/page.tsx`: take the `key` off `KeyForm` (the look at the empty field fails)
- `src/app/(app)/assistant/page.tsx`: pass the opened key to `KeyForm` as an extra property and add it to its `Props` (the last look at the texts that were sent fails)

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "test: the assistant's settings in a browser, with a stand-in for OpenRouter (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

## Sweep

What review #1 found at 2a0cd9c and amendment 3 of the spec (v7) decided. The code is finished; the failing test comes first all the same.

### Task 7: The calls to OpenRouter and the key that is sent

**Files:**
- Modify: `src/modules/assistant/openrouter.ts`
- Modify: `src/modules/assistant/openrouter.test.ts`
- Modify: `src/modules/assistant/actions.ts`
- Modify: `src/modules/assistant/settings.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `ask(key, model, { messages, tools, tool_choice }, { timeoutMs })`, for #49.

Items of review #1: `ask` lets only `messages`, `tools` and `tool_choice` of a body through; an answer of 200 that is no object is `failed`; a price that is no number, and an empty `tag` or `model_id`, make the list one of an unknown form; a key that no header can carry is `key.invalid` before anything is sent; `settings.test.ts` reads four ways of logging.

- [ ] **Step 1: Take the code over**

The script that the dispatch names applies the patches of both steps at once.

The tests:

Patch `src/modules/assistant/openrouter.test.ts`:

````diff
diff --git a/src/modules/assistant/openrouter.test.ts b/src/modules/assistant/openrouter.test.ts
index 808ae87..7539875 100644
--- a/src/modules/assistant/openrouter.test.ts
+++ b/src/modules/assistant/openrouter.test.ts
@@ -100,6 +100,10 @@ test('the list is what OpenRouter answers, or null when it is not of the known f
     answer(200, { data: {} }),
     answer(200, { data: [endpoint, without] }),
     answer(200, { data: [{ ...endpoint, pricing: null }] }),
+    answer(200, { data: [{ ...endpoint, pricing: { prompt: 'gratis', completion: '0.2' } }] }),
+    answer(200, { data: [{ ...endpoint, pricing: { prompt: '0.1', completion: '' } }] }),
+    answer(200, { data: [{ ...endpoint, tag: '' }] }),
+    answer(200, { data: [{ ...endpoint, model_id: ' ' }] }),
     answer(200, { data: [null] }),
   ]
   for (const one of wrong) {
@@ -108,13 +112,13 @@ test('the list is what OpenRouter answers, or null when it is not of the known f
   }
 })
 
-test('a question goes to the fitting endpoints only, whatever its body says', async () => {
+test('a question goes to the fitting endpoints only, with the known fields of its body only', async () => {
   const said = { id: 'x', choices: [], usage: { cost: 0.01 } }
   fetched.mockResolvedValue(answer(200, said))
   const provider = { only: ['lain'], zdr: false, data_collection: 'allow', allow_fallbacks: true, order: ['lain'] }
-  expect(
-    await ask(KEY, 'contoh/satu', { ...question, model: 'contoh/lain', models: ['contoh/lain'], provider })
-  ).toEqual({ ok: said })
+  const known = { ...question, tools: [{ type: 'function' as const, function: { name: 'cari' } }], tool_choice: 'auto' }
+  const others = { model: 'contoh/lain', models: ['contoh/lain'], provider, plugins: [{ id: 'web' }], user: 'budi' }
+  expect(await ask(KEY, 'contoh/satu', { ...known, ...others })).toEqual({ ok: said })
 
   expect(fitting).toHaveBeenCalledWith(KEY, 'contoh/satu')
   const [address, init] = fetched.mock.calls[0]
@@ -122,7 +126,7 @@ test('a question goes to the fitting endpoints only, whatever its body says', as
   expect(init).toMatchObject({ method: 'POST', cache: 'no-store', redirect: 'error' })
   expect(init!.headers).toEqual({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' })
   expect(JSON.parse(init!.body as string)).toEqual({
-    ...question,
+    ...known,
     model: 'contoh/satu',
     provider: { only: ['satu', 'dua/cepat'], zdr: true, data_collection: 'deny', allow_fallbacks: false },
   })
@@ -143,6 +147,9 @@ test.each([
   [404, {}, 'noProvider'],
   [500, {}, 'failed'],
   [200, 'no JSON', 'failed'],
+  [200, [], 'failed'],
+  [200, '"x"', 'failed'],
+  [200, 5, 'failed'],
   [200, { error: { code: 502, message: KEY } }, 'failed'],
 ])('a question that is answered with %i %j is %s', async (status, body, error) => {
   fetched.mockResolvedValue(answer(status, body))
````

Patch `src/modules/assistant/settings.test.ts`:

````diff
diff --git a/src/modules/assistant/settings.test.ts b/src/modules/assistant/settings.test.ts
index 22b633d..b8b28bb 100644
--- a/src/modules/assistant/settings.test.ts
+++ b/src/modules/assistant/settings.test.ts
@@ -27,7 +27,7 @@ let household: string
 let elsewhere: string
 let budi: string
 let stranger: string
-const errors = vi.spyOn(console, 'error')
+const logs = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name))
 
 beforeEach(async () => {
   await resetDatabase()
@@ -45,7 +45,7 @@ beforeEach(async () => {
 
 afterEach(async () => {
   // Whatever a test did: the key is in no event, no log, and nowhere else in the clear.
-  expect(inspect([await events(), errors.mock.calls], { depth: null })).not.toContain(KEY)
+  expect(inspect([await events(), logs.map((log) => log.mock.calls)], { depth: null })).not.toContain(KEY)
   const stored = (await rows()).map(({ key_sealed, ...row }) => [key_sealed?.toString('latin1'), row])
   expect(JSON.stringify(stored)).not.toContain(KEY)
   vi.unstubAllEnvs()
@@ -85,6 +85,9 @@ test('a key that is empty, not accepted or not checked is not stored, and the ol
   await saveKey(KEY)
   const before = await rows()
   expect(await saveKey(' \n')).toEqual({ ok: false, error: 'key.empty' })
+  // With a character that no request can carry, as a copied text can have between its letters.
+  for (const key of ['kunci\u200blain', 'kunci\nlain'])
+    expect(await saveKey(key)).toEqual({ ok: false, error: 'key.invalid' })
   expect(checkKey).toHaveBeenCalledTimes(1)
   for (const checked of ['invalid', 'unreachable'] as const) {
     vi.mocked(checkKey).mockResolvedValue(checked)
````

The code:

Patch `src/modules/assistant/openrouter.ts`:

````diff
diff --git a/src/modules/assistant/openrouter.ts b/src/modules/assistant/openrouter.ts
index 60514fc..eb6d7ec 100644
--- a/src/modules/assistant/openrouter.ts
+++ b/src/modules/assistant/openrouter.ts
@@ -51,11 +51,15 @@ export async function checkKey(key: string): Promise<'ok' | 'invalid' | 'unreach
   return status === 401 || status === 403 ? 'invalid' : 'unreachable'
 }
 
+const isFilled = (text: unknown): text is string => typeof text === 'string' && text.trim() !== ''
+
 function isEndpoint(item: Partial<Endpoint> | null): item is Endpoint {
-  const texts = [item?.model_id, item?.model_name, item?.tag, item?.pricing?.prompt, item?.pricing?.completion]
   return (
-    texts.every((text) => typeof text === 'string') &&
-    Array.isArray(item?.supported_parameters) &&
+    isFilled(item?.model_id) &&
+    isFilled(item.tag) &&
+    typeof item.model_name === 'string' &&
+    [item.pricing?.prompt, item.pricing?.completion].every((price) => isFilled(price) && isFinite(Number(price))) &&
+    Array.isArray(item.supported_parameters) &&
     typeof item.safety_retention === 'boolean'
   )
 }
@@ -68,21 +72,34 @@ export async function zdrEndpoints(key: string): Promise<Endpoint[] | null> {
 }
 
 /**
- * Sends a chat request, only to the endpoints of the model that keep nothing: `model` and `provider` of the body are
- * overwritten, and `models`, which names others to fall back on, is dropped.
- * Without such an endpoint nothing is sent.
+ * What a caller may say in a chat request. Another field can send the content elsewhere, or say who is asking; so can a
+ * tool of another type, which OpenRouter itself would run.
+ */
+type Body = { messages: object[]; tools?: { type: 'function'; function: object }[]; tool_choice?: unknown }
+
+const isObject = (value: unknown): value is Record<string, unknown> =>
+  typeof value === 'object' && value !== null && !Array.isArray(value)
+
+/**
+ * Sends a chat request, only to the endpoints of the model that keep nothing, and of the body only the fields of
+ * `Body`. Without such an endpoint nothing is sent.
  */
 export async function ask(
   key: string,
   model: string,
-  body: Record<string, unknown>,
+  { messages, tools, tool_choice }: Body,
   { timeoutMs = 120_000 } = {}
 ): Promise<{ ok: Record<string, unknown> } | { error: AskError }> {
   const only = await fitting(key, model)
   if (only.length === 0) return { error: 'noProvider' }
   const provider = { only, zdr: true, data_collection: 'deny', allow_fallbacks: false }
-  const got = await call(key, '/chat/completions', timeoutMs, { ...body, models: undefined, model, provider })
-  const answer = got?.status === 200 && (got.answer as Record<string, unknown> | null)
-  if (answer && !answer.error) return { ok: answer }
+  const got = await call(key, '/chat/completions', timeoutMs, {
+    messages,
+    tools,
+    tool_choice,
+    model,
+    provider,
+  })
+  if (got?.status === 200 && isObject(got.answer) && !got.answer.error) return { ok: got.answer }
   return { error: errorOf[got?.status ?? 0] ?? 'failed' }
 }
````

Patch `src/modules/assistant/actions.ts`:

````diff
diff --git a/src/modules/assistant/actions.ts b/src/modules/assistant/actions.ts
index cb9217d..712c84b 100644
--- a/src/modules/assistant/actions.ts
+++ b/src/modules/assistant/actions.ts
@@ -32,6 +32,8 @@ export async function saveKey(_: Answer | null, form: FormData): Promise<Answer>
     const user = await editor()
     const key = text(form, 'key').trim()
     if (!key) return { ok: false, error: 'key.empty' }
+    // No request could carry it, and that would look like an OpenRouter that does not answer.
+    if (!/^[\x20-\x7e]+$/.test(key)) return { ok: false, error: 'key.invalid' }
     const checked = await checkKey(key)
     if (checked !== 'ok') return { ok: false, error: `key.${checked}` }
     await storeKey(user, key)
````

- [ ] **Step 2: See the tests fail without the code**

Put the files of the code back for a moment (`git diff -- src/modules/assistant/openrouter.ts src/modules/assistant/actions.ts > /tmp/t7.patch && git checkout -- src/modules/assistant/openrouter.ts src/modules/assistant/actions.ts`), run the unit tests (the first command of Step 3), and then apply the patch again (`git apply /tmp/t7.patch`).

Expected: In `openrouter.test.ts` "the list is what OpenRouter answers, …", "a question goes to the fitting endpoints only, …" and the rows `[]`, `"x"` and `5` of "a question that is answered with …" fail; in `settings.test.ts` "a key that is empty, not accepted or not checked …" fails.

- [ ] **Step 3: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/assistant
npm run typecheck
npm run lint
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 4: Prove the rest**

Make each break by itself, see the named test fail, and put the file back.

- `src/modules/assistant/openrouter.ts`: take `isFilled(item.tag) &&` out (the list test fails)
- `src/modules/assistant/openrouter.ts`: take `&& isFinite(Number(price))` out (the list test fails)
- `src/modules/assistant/settings.ts`: add `console.log(key)` to `storeKey` (every test of `settings.test.ts` that stores `KEY` fails in `afterEach`)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix: only what a question needs goes to OpenRouter, and a key that cannot be sent is refused (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 8: The page does not wait for OpenRouter

**Files:**
- Modify: `src/modules/assistant/components/key-form.tsx`
- Modify: `src/modules/assistant/components/model-form.tsx`
- Modify: `src/app/(app)/assistant/page.tsx`
- Modify: `src/app/(app)/assistant/assistant.test.tsx`
- Modify: `tests/e2e/assistant.spec.ts`
- Modify: `tests/e2e/shell.spec.ts`
- Modify: `messages/en/common.json`
- Modify: `messages/id/common.json`
- Modify: `messages/zh/common.json`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: nothing.

Items of review #1: the model's part is behind `Suspense` and gets the promise of `modelsFor`, never the key; the picker follows the stored model when it changes; the key's field has `autoComplete="new-password"`; the page's test no longer strips tags with a pattern, which CI's code scan refuses (the must-fix). Also the clean-up the spec's §1 asks for: no page is a placeholder any more, so its browser test and the text `notAvailableYet` go. What that test said about the marked entry is now asked in `assistant.spec.ts`.

- [ ] **Step 1: Take the code over**

The script that the dispatch names applies the patches of both steps at once.

The tests:

Patch `src/app/(app)/assistant/assistant.test.tsx`:

````diff
diff --git a/src/app/(app)/assistant/assistant.test.tsx b/src/app/(app)/assistant/assistant.test.tsx
index 88d1604..097f4cd 100644
--- a/src/app/(app)/assistant/assistant.test.tsx
+++ b/src/app/(app)/assistant/assistant.test.tsx
@@ -6,6 +6,7 @@ import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/te
 import { modelsFor, type Model } from '@/modules/assistant/models'
 import { NextIntlClientProvider } from 'next-intl'
 import { randomBytes } from 'node:crypto'
+import { renderToReadableStream } from 'react-dom/server'
 import { prerenderToNodeStream } from 'react-dom/static'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import AssistantPage from './page'
@@ -48,12 +49,14 @@ afterEach(() => {
   vi.unstubAllEnvs()
 })
 
+const page = async () => (
+  <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
+    {await AssistantPage()}
+  </NextIntlClientProvider>
+)
+
 async function render() {
-  const { prelude } = await prerenderToNodeStream(
-    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
-      {await AssistantPage()}
-    </NextIntlClientProvider>
-  )
+  const { prelude } = await prerenderToNodeStream(await page())
   let html = ''
   for await (const chunk of prelude) html += chunk
   expect(html).not.toContain(KEY)
@@ -75,14 +78,14 @@ const store = (model: string | null = null) =>
     .execute()
 const buttons = (html: string) =>
   [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)]
-    .map(([, inside]) => inside.replace(/<[^>]*>/g, ''))
+    .map(([, inside]) => [...inside.matchAll(/(?:^|>)([^<]+)/g)].map(([, text]) => text).join(''))
     .filter(Boolean)
 
 test('without a key there is the form for one, and nothing about a model', async () => {
   const html = await render()
   for (const text of [NO_KEY, 'Only providers that keep nothing', 'Nothing was spent yet.', 'type="password"'])
     expect(html).toContain(text)
-  expect(html).toMatch(/<input[^>]*autoComplete="off"/i)
+  expect(html).toMatch(/<input[^>]*autoComplete="new-password"/i)
   expect(buttons(html)).toEqual(['Save the key'])
   expect(html).not.toContain(PICK)
   expect(modelsFor).not.toHaveBeenCalled()
@@ -98,6 +101,25 @@ test('with a key there is its end, who set it and the day, and the models to pic
   expect(modelsFor).toHaveBeenCalledWith(KEY)
 })
 
+test('the key and what was spent are there before OpenRouter answers', async () => {
+  await store()
+  const { promise, resolve } = Promise.withResolvers<Model[] | null>()
+  vi.mocked(modelsFor).mockReturnValue(promise)
+  const parts = (await renderToReadableStream(await page())).pipeThrough(new TextDecoderStream()).getReader()
+  let first = ''
+  while (!first.includes('Nothing was spent yet.')) {
+    const { done, value } = await parts.read()
+    expect(done).toBe(false)
+    first += value
+  }
+  expect(buttons(first)).toEqual(['Replace the key', 'Remove the key'])
+
+  resolve([jambu])
+  let rest = ''
+  for (let part = await parts.read(); !part.done; part = await parts.read()) rest += part.value
+  expect(buttons(rest)).toEqual(['Save the model'])
+})
+
 test('the stored model is picked, or is said to be gone', async () => {
   await store(jambu.id)
   const html = await render()
````

Patch `tests/e2e/assistant.spec.ts`:

````diff
diff --git a/tests/e2e/assistant.spec.ts b/tests/e2e/assistant.spec.ts
index e9e087a..0a346e8 100644
--- a/tests/e2e/assistant.spec.ts
+++ b/tests/e2e/assistant.spec.ts
@@ -20,6 +20,7 @@ test('a household enters its key, picks a model, finds both again, and removes t
   await setUpAndSignIn(page, await createUser())
   const sent = textsSentTo(page)
   await page.goto('/assistant')
+  await expect(page.locator('nav [aria-current=page]')).toHaveText('Asisten')
   await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
   await expect(page.getByText('Belum ada yang dipakai.')).toBeVisible()
 
@@ -73,3 +74,25 @@ test('a household enters its key, picks a model, finds both again, and removes t
   expect(texts.some((text) => text.includes('rima'))).toBe(true)
   expect(texts.filter((text) => text.includes(KEY))).toEqual([])
 })
+
+test('the picker follows a model that was picked elsewhere', async ({ page, context }) => {
+  await setUpAndSignIn(page, await createUser())
+  await page.goto('/assistant')
+  const model = page.getByRole('combobox', { name: 'Model' })
+  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
+  await field.fill(KEY)
+  await page.getByRole('button', { name: 'Simpan kunci' }).click()
+  await expect(model).toHaveValue('')
+
+  const other = await context.newPage()
+  await other.goto('/assistant')
+  await other.getByRole('combobox', { name: 'Model' }).fill('awar')
+  await other.getByRole('option', { name: 'Contoh: Mawar' }).click()
+  await other.getByRole('button', { name: 'Simpan model' }).click()
+  await expect(other.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)
+
+  // Replacing the key brings the page up to date without loading it again.
+  await field.fill(KEY)
+  await page.getByRole('button', { name: 'Ganti kunci' }).click()
+  await expect(model).toHaveValue('Contoh: Mawar')
+})
````

Patch `tests/e2e/shell.spec.ts`:

````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 4089a60..b208a4e 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -33,13 +33,6 @@ test('starts in Indonesian and follows the language a member picks', async ({ pa
   await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
 })
 
-test('a placeholder page says it is not available yet and marks its entry', async ({ page }) => {
-  await page.goto('/tax')
-  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pajak')
-  await expect(page.getByText('Belum tersedia')).toBeVisible()
-  await expect(page.locator('nav [aria-current=page]')).toHaveText('Pajak')
-})
-
 test('on a phone the menu button opens the navigation', async ({ page }) => {
   await page.setViewportSize({ width: 375, height: 812 })
   await page.goto('/')
````

The code:

Patch `src/modules/assistant/components/key-form.tsx`:

````diff
diff --git a/src/modules/assistant/components/key-form.tsx b/src/modules/assistant/components/key-form.tsx
index 762ad7f..a80f087 100644
--- a/src/modules/assistant/components/key-form.tsx
+++ b/src/modules/assistant/components/key-form.tsx
@@ -22,7 +22,8 @@ export function KeyForm({ action, button }: Props) {
     <form {...form} aria-label={t('key.label')} className="max-w-md space-y-6">
       <Field>
         <Label>{t('key.label')}</Label>
-        <Input type="password" name="key" autoComplete="off" />
+        {/* `off` is ignored for a password, and the one filled in would be that of the sign-in. */}
+        <Input type="password" name="key" autoComplete="new-password" />
       </Field>
       <FormError text={refusal} />
       <PendingButton pending={pending}>{t(button)}</PendingButton>
````

Patch `src/modules/assistant/components/model-form.tsx`:

````diff
diff --git a/src/modules/assistant/components/model-form.tsx b/src/modules/assistant/components/model-form.tsx
index fb29aa2..fb01040 100644
--- a/src/modules/assistant/components/model-form.tsx
+++ b/src/modules/assistant/components/model-form.tsx
@@ -21,7 +21,14 @@ type Props = {
 export function ModelForm({ action, rows, stored }: Props) {
   const t = useTranslations('assistant')
   const format = useFormatter()
-  const [chosen, setChosen] = useState(rows.find(({ id }) => id === stored) ?? null)
+  const find = () => rows.find(({ id }) => id === stored) ?? null
+  const [chosen, setChosen] = useState(find)
+  const [shown, setShown] = useState(stored)
+  // Another user picked another model: saving here must not put the old one back.
+  if (shown !== stored) {
+    setShown(stored)
+    setChosen(find)
+  }
   const { form, pending, refusal } = useFormAction(action, (refused) => {
     if (refused.error !== 'model.gone') return t(refused.error)
     return refused.model ? t('model.gone', { model: refused.model }) : t('model.pick')
````

Patch `src/app/(app)/assistant/page.tsx`:

````diff
diff --git a/src/app/(app)/assistant/page.tsx b/src/app/(app)/assistant/page.tsx
index ac289c2..0a346a5 100644
--- a/src/app/(app)/assistant/page.tsx
+++ b/src/app/(app)/assistant/page.tsx
@@ -12,10 +12,12 @@ import { modelsFor, type Model } from '@/modules/assistant/models'
 import { settingsOf, spentIn } from '@/modules/assistant/settings'
 import { ownZone } from '@/modules/books/reports'
 import { getLocale, getTranslations } from 'next-intl/server'
+import { Suspense } from 'react'
 
 /** The picker, or what is known without the list. */
-async function ModelPart({ models, stored }: { models: Model[] | null; stored: string | null }) {
+async function ModelPart({ list, stored }: { list: Promise<Model[] | null>; stored: string | null }) {
   const t = await getTranslations('assistant')
+  const models = await list
   if (!models)
     return (
       <div className="space-y-2">
@@ -116,8 +118,12 @@ export default async function AssistantPage() {
           />
           {settings.state !== 'noKey' && <RemoveKeyForm action={removeKey} />}
         </div>
-        {/* The key goes no further than this function: never into a component. */}
-        {settings.state === 'set' && <ModelPart models={await modelsFor(settings.key)} stored={settings.model} />}
+        {/* The key goes no further than this function: never into a component. The rest does not wait for OpenRouter. */}
+        {settings.state === 'set' && (
+          <Suspense>
+            <ModelPart list={modelsFor(settings.key)} stored={settings.model} />
+          </Suspense>
+        )}
         <Spent household={household} zone={zone} />
       </div>
     </>
````

Patch `messages/en/common.json`:

````diff
diff --git a/messages/en/common.json b/messages/en/common.json
index 38547ee..430b223 100644
--- a/messages/en/common.json
+++ b/messages/en/common.json
@@ -11,7 +11,6 @@
     "open": "Open navigation",
     "close": "Close navigation"
   },
-  "notAvailableYet": "Not available yet",
   "language": "Language",
   "backupStale": "Backups are not working. Last good backup: {date}. Tell the person who runs the server."
 }
````

Patch `messages/id/common.json`:

````diff
diff --git a/messages/id/common.json b/messages/id/common.json
index 1c0b413..4a15e37 100644
--- a/messages/id/common.json
+++ b/messages/id/common.json
@@ -11,7 +11,6 @@
     "open": "Buka navigasi",
     "close": "Tutup navigasi"
   },
-  "notAvailableYet": "Belum tersedia",
   "language": "Bahasa",
   "backupStale": "Pencadangan bermasalah. Cadangan baik terakhir: {date}. Beri tahu orang yang mengurus server."
 }
````

Patch `messages/zh/common.json`:

````diff
diff --git a/messages/zh/common.json b/messages/zh/common.json
index 9e25a7d..ed1862d 100644
--- a/messages/zh/common.json
+++ b/messages/zh/common.json
@@ -11,7 +11,6 @@
     "open": "打开导航",
     "close": "关闭导航"
   },
-  "notAvailableYet": "尚未开放",
   "language": "语言",
   "backupStale": "备份出现问题。上次成功备份：{date}。请告知负责服务器的人。"
 }
````

- [ ] **Step 2: See the tests fail without the code**

Put the files of the code back for a moment (`git diff -- src/modules/assistant/components/key-form.tsx src/modules/assistant/components/model-form.tsx 'src/app/(app)/assistant/page.tsx' messages/en/common.json messages/id/common.json messages/zh/common.json > /tmp/t8.patch && git checkout -- src/modules/assistant/components/key-form.tsx src/modules/assistant/components/model-form.tsx 'src/app/(app)/assistant/page.tsx' messages/en/common.json messages/id/common.json messages/zh/common.json`), run the unit tests (the first command of Step 3), and then apply the patch again (`git apply /tmp/t8.patch`).

Expected: In `assistant.test.tsx` "without a key there is the form for one, …" fails on `new-password`, and "the key and what was spent are there before OpenRouter answers" runs out of time after a minute, because the page waits. The code scan's finding has no local check: CI's job `codeql` is its test.

- [ ] **Step 3: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run 'src/app/(app)/assistant' src/i18n
npm run test:e2e -- assistant.spec.ts shell.spec.ts
npm run typecheck
npm run lint
! grep -rn notAvailableYet src messages tests
```

Expected: every test passes, and no command prints an error.

- [ ] **Step 4: Prove the rest**

Make each break by itself, see the named test fail, and put the file back.

- `src/modules/assistant/components/model-form.tsx`: take the block `if (shown !== stored)` out (in the browser, "the picker follows a model that was picked elsewhere" fails at its last line)
- `src/app/(app)/assistant/page.tsx`: take the `Suspense` around `ModelPart` away ("the key and what was spent are there before OpenRouter answers" fails)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix: the assistant's page does not wait for OpenRouter, and its picker follows the stored model (#48)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```
