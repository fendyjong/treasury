# Documents of members and households: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Treasury keeps the papers of a person and of a household, each with its scan, its number and its dates, shows them to whoever may see them, and reminds of one before it runs out.

**Architecture:** One table holds the documents; each belongs to a taxpayer or to a household. The part `documents` asks the permission check for everything, and its files go through the part `files`. The grants of `access` learn to cover one record of a household, and nothing wider.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/20#issuecomment-8006335812 (version 9, Amendments 1 to 4 included)

## Global Constraints

- Spec check: 2 mismatches the code settles, 0 decisions, at eb55237
- Spec mismatch: the spec says (amendment 2) that the actions of the scope `household` that can be given are those `offeredActions` offers; the code has `offeredActions` choose by the kind of a record, and `access.household.view` and `access.user.view` have the scope `household` too while being about the household itself, for its own users only (src/modules/access/decide.ts:8); the plan follows the code: the test takes every action of the scope `household` but those of the part `access` and those that end in `.create`.
- Spec mismatch: the spec says in §1 which files are edited and leaves out `docs/development.md`; the code has there how a record is passed to the grants, by its taxpayer only, and that the first part that deletes a record with files adds the function for it (docs/development.md:64); the plan follows the code and corrects these lines.
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- A personal document is its keeper's, and whoever's the keeper gives access to. A household's document is seen, added, corrected and removed by every user of that household, each of whom also gives and takes back access to it for somebody outside.
- A grant covers one taxpayer, one record of a taxpayer, or one record of a household. Never a household as a whole: the database refuses it and `giveAccess` answers `denied`.
- Nothing that is not named here becomes visible to anybody who did not see it before.
- Adding needs the three rights to view, add and change, everywhere it is offered or done.
- The part that owns a record loads it and passes the taxpayer or the household stored on it. Nothing a browser says about a record is trusted.
- The permission is asked before the transaction, never while a lock is held. A document that is gone by the time it is locked is `denied`, nothing is changed and no event is written.
- Events hold ids and the kind, never a name or a number.
- A reminder runs from 60 days before the last day, by the day where the household is, until the document is changed or marked as old. The keeper is told of a person's, every user of the household of a household's, and nobody else.
- The names and types of the spec's §3 and §4 are exact, and the screen text of its §6 is unchanged. No component holds a literal text.
- A calendar day stays the text `YYYY-MM-DD`, also when it is read from the database and shown.
- A button that waits for an answer is `PendingButton`, never a `disabled` one.
- No API and no route. No new library.
- The files under `docs/circuit/` are not edited: they already say what this plan builds.
- #54 (the same access stored twice) is not fixed here.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names, not by retyping. The code was run once as a whole before the plan was written: types, lint, all unit tests and the new browser tests.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks. Make each one, run the test it names, quote the failure in one or two lines of the report, and put the file back as it was. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names. Commands that do not depend on each other may run side by side. Nobody runs `npm run check` or the whole of `npm run test:e2e`. A worktree without `node_modules` gets it from `npm ci`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 3 | the table with its texts, and the files of a record: disjoint files, neither needs the other |
| 2 | 2 | the grants for a household's record need the declared actions, and the generated types have one owner in each lap |
| 3 | 4 | the part itself joins the three |
| 4 | 5 | the pages show what the part gives |
| 5 | 6 | the browser tests need the pages |
| 6 | 7, 8 | the sweep: disjoint files, neither needs the other |

### Task 1: The table, its actions and their texts

**Files:**
- Create: `db/migrations/20261230035600_documents_table.sql`
- Modify: `src/db/types.ts`
- Create: `messages/en/documents.json`
- Create: `messages/id/documents.json`
- Create: `messages/zh/documents.json`
- Modify: `src/modules/access/events.ts`
- Test: `src/modules/access/action-text.test.ts`
- Modify: `src/components/ui/grant-presets.ts`
- Test: `src/components/ui/grant-presets.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: the table `documents`, the eight actions `documents.personal.*` (scope `taxpayer`) and `documents.household.*` (scope `household`), the namespace `documents` of the screen text, the event kinds `document_added`, `document_changed` and `document_removed`.

`npm run db:types` writes `src/db/types.ts`; the result must be what the patch gives. The migration has a later time than the one of Task 2, which lands after it: the runner applies whatever a database has not recorded, so that is allowed.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `db/migrations/20261230035600_documents_table.sql`:

```sql
-- The papers of a person or a business, and those of a household. Their scans are files of `documents.personal` and
-- `documents.household`.
create table documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid null references taxpayers,
  household_id uuid null references households,
  -- One of `src/modules/documents/kinds.ts`.
  kind text not null,
  name text null check (char_length(name) between 1 and 100),
  number text null check (char_length(number) between 1 and 100),
  issued_on date null,
  expires_on date null,
  notes text null check (char_length(notes) between 1 and 1000),
  -- A renewed card is a new document, and the one before is old: nobody is reminded of it.
  is_old boolean not null default false,
  added_by uuid not null references users,
  constraint documents_one_side check (num_nonnulls(taxpayer_id, household_id) = 1),
  constraint documents_other_named check (kind <> 'other' or name is not null),
  constraint documents_issued_first check (issued_on <= expires_on)
);

create index documents_taxpayer on documents (taxpayer_id);
create index documents_household on documents (household_id);

insert into access_actions (name, scope) values
  ('documents.personal.view', 'taxpayer'),
  ('documents.personal.create', 'taxpayer'),
  ('documents.personal.edit', 'taxpayer'),
  ('documents.personal.delete', 'taxpayer'),
  ('documents.household.view', 'household'),
  ('documents.household.create', 'household'),
  ('documents.household.edit', 'household'),
  ('documents.household.delete', 'household');
```

Patch `src/db/types.ts`:

```diff
diff --git a/src/db/types.ts b/src/db/types.ts
index e532ecd..6180c0c 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -131,6 +132,21 @@ export interface BooksLines {
   version_id: string
 }
 
+export interface Documents {
+  added_by: string
+  created_at: Generated<Timestamp>
+  expires_on: Timestamp | null
+  household_id: string | null
+  id: Generated<string>
+  is_old: Generated<boolean>
+  issued_on: Timestamp | null
+  kind: string
+  name: string | null
+  notes: string | null
+  number: string | null
+  taxpayer_id: string | null
+}
+
 export interface Files {
   created_at: Generated<Timestamp>
   id: string
@@ -210,6 +226,7 @@ export interface DB {
   books_entry_versions: BooksEntryVersions
   books_ledgers: BooksLedgers
   books_lines: BooksLines
+  documents: Documents
   files: Files
   households: Households
   schema_migrations: SchemaMigrations
```

File `messages/en/documents.json`:

```json
{
  "title": "Documents",
  "ofHousehold": "Documents of the household",
  "none": "No documents yet.",
  "noRecord": "To keep your own documents here, first add yourself as a taxpayer on the household page. If somebody else already keeps your record, ask them to hand it over to you.",
  "add": "Add a document",
  "field": {
    "kind": "Kind",
    "name": "Name",
    "number": "Number",
    "issuedOn": "Issued on",
    "expiresOn": "Valid until",
    "notes": "Notes",
    "old": "An old document, no reminder"
  },
  "old": "Old",
  "runsOut": "Runs out on {date}",
  "ranOut": "Ran out on {date}",
  "notice": "{count, plural, one {# document is} other {# documents are}} running out or out of date.",
  "save": "Save",
  "remove": "Remove the document",
  "removeSure": "This document and its files are removed. This cannot be undone.",
  "invalid": "Not valid: {field}.",
  "kind": {
    "identity_card": "Identity card",
    "birth_certificate": "Birth certificate",
    "household_register": "Household register",
    "passport": "Passport",
    "driving_licence": "Driving licence",
    "tax_card": "Tax number card",
    "marriage_certificate": "Marriage certificate",
    "diploma": "Diploma",
    "insurance": "Insurance policy",
    "residence_permit": "Residence permit",
    "other": "Other"
  },
  "actions": {
    "personal": {
      "title": "Personal documents",
      "view": "View documents",
      "create": "Add documents",
      "edit": "Change documents",
      "delete": "Remove documents"
    },
    "household": {
      "title": "Household documents",
      "view": "View the document",
      "edit": "Change the document",
      "delete": "Remove the document"
    }
  }
}
```

File `messages/id/documents.json`:

```json
{
  "title": "Dokumen",
  "ofHousehold": "Dokumen rumah tangga",
  "none": "Belum ada dokumen.",
  "noRecord": "Untuk menyimpan dokumen pribadi Anda, tambahkan dahulu diri Anda sebagai wajib pajak di halaman rumah tangga. Jika orang lain sudah mengurus catatan Anda, mintalah agar diserahkan kepada Anda.",
  "add": "Tambah dokumen",
  "field": {
    "kind": "Jenis",
    "name": "Nama",
    "number": "Nomor",
    "issuedOn": "Tanggal terbit",
    "expiresOn": "Berlaku sampai",
    "notes": "Catatan",
    "old": "Dokumen lama, tidak perlu diingatkan"
  },
  "old": "Lama",
  "runsOut": "Berakhir pada {date}",
  "ranOut": "Sudah berakhir pada {date}",
  "notice": "{count} dokumen akan atau sudah berakhir.",
  "save": "Simpan",
  "remove": "Hapus dokumen",
  "removeSure": "Dokumen ini dan berkasnya dihapus. Ini tidak dapat dibatalkan.",
  "invalid": "Isian tidak sah: {field}.",
  "kind": {
    "identity_card": "KTP",
    "birth_certificate": "Akta kelahiran",
    "household_register": "KK",
    "passport": "Paspor",
    "driving_licence": "SIM",
    "tax_card": "NPWP",
    "marriage_certificate": "Akta perkawinan",
    "diploma": "Ijazah",
    "insurance": "Polis asuransi",
    "residence_permit": "Izin tinggal",
    "other": "Lainnya"
  },
  "actions": {
    "personal": {
      "title": "Dokumen pribadi",
      "view": "Lihat dokumen",
      "create": "Tambah dokumen",
      "edit": "Ubah dokumen",
      "delete": "Hapus dokumen"
    },
    "household": {
      "title": "Dokumen rumah tangga",
      "view": "Lihat dokumen",
      "edit": "Ubah dokumen",
      "delete": "Hapus dokumen"
    }
  }
}
```

File `messages/zh/documents.json`:

```json
{
  "title": "证件",
  "ofHousehold": "家庭证件",
  "none": "尚无证件。",
  "noRecord": "如需在此保存您本人的证件，请先在家庭页面将自己添加为纳税人。如果您的记录已由他人管理，请让对方移交给您。",
  "add": "添加证件",
  "field": {
    "kind": "类型",
    "name": "名称",
    "number": "号码",
    "issuedOn": "签发日期",
    "expiresOn": "有效期至",
    "notes": "备注",
    "old": "旧证件，无需提醒"
  },
  "old": "旧",
  "runsOut": "将于 {date} 到期",
  "ranOut": "已于 {date} 到期",
  "notice": "有 {count} 份证件即将到期或已过期。",
  "save": "保存",
  "remove": "删除证件",
  "removeSure": "将删除该证件及其文件，且无法撤销。",
  "invalid": "填写无效：{field}。",
  "kind": {
    "identity_card": "身份证",
    "birth_certificate": "出生证明",
    "household_register": "户口簿",
    "passport": "护照",
    "driving_licence": "驾驶证",
    "tax_card": "税号卡",
    "marriage_certificate": "结婚证",
    "diploma": "学历证书",
    "insurance": "保险单",
    "residence_permit": "居留许可",
    "other": "其他"
  },
  "actions": {
    "personal": {
      "title": "个人证件",
      "view": "查看证件",
      "create": "添加证件",
      "edit": "修改证件",
      "delete": "删除证件"
    },
    "household": {
      "title": "家庭证件",
      "view": "查看证件",
      "edit": "修改证件",
      "delete": "删除证件"
    }
  }
}
```

Patch `src/modules/access/events.ts`:

```diff
diff --git a/src/modules/access/events.ts b/src/modules/access/events.ts
index 120fcd7..d064ff2 100644
--- a/src/modules/access/events.ts
+++ b/src/modules/access/events.ts
@@ -16,6 +16,9 @@ type Event = {
     | 'grants_removed'
     | 'file_added'
     | 'file_removed'
+    | 'document_added'
+    | 'document_changed'
+    | 'document_removed'
   actor?: string
   subject?: string
   detail?: JsonObject
```

Patch `src/modules/access/action-text.test.ts`:

```diff
diff --git a/src/modules/access/action-text.test.ts b/src/modules/access/action-text.test.ts
index 967055b..2a4ad6c 100644
--- a/src/modules/access/action-text.test.ts
+++ b/src/modules/access/action-text.test.ts
@@ -5,9 +5,12 @@ import { expect, test } from 'vitest'
 import { actionTextKey } from './action-text'
 
 test('every action that can be given has its title and its label in every language', async () => {
-  const actions = await db.selectFrom('access_actions').select('name').where('scope', '=', 'taxpayer').execute()
-  const names = actions.map(({ name }) => name)
-  expect(names).toContain('access.taxpayer.view')
+  const actions = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
+  // Of a household only a record that is there can be given; those of the part `access` are about the household itself.
+  const names = actions
+    .filter(({ name, scope }) => scope === 'taxpayer' || !(name.startsWith('access.') || name.endsWith('.create')))
+    .map(({ name }) => name)
+  expect(names).toEqual(expect.arrayContaining(['access.taxpayer.view', 'documents.household.view']))
 
   const missing = []
   for (const locale of locales) {
```

Patch `src/components/ui/grant-presets.ts`:

```diff
diff --git a/src/components/ui/grant-presets.ts b/src/components/ui/grant-presets.ts
index 1d17d7a..5f21895 100644
--- a/src/components/ui/grant-presets.ts
+++ b/src/components/ui/grant-presets.ts
@@ -1,8 +1,12 @@
 export const presets = ['view', 'bookkeeping', 'everything'] as const
 
-/** The actions that a preset ticks: it goes by the last word of an action's name. */
+/**
+ * The actions that a preset ticks: it goes by the last word of an action's name. Papers of identity are not given along
+ * with other things by one click, except by "Everything".
+ */
 export function presetActions(preset: (typeof presets)[number], names: string[]): string[] {
-  if (preset === 'view') return names.filter((name) => name.endsWith('.view'))
-  if (preset === 'bookkeeping') return names.filter((name) => !name.endsWith('.delete'))
-  return names
+  if (preset === 'everything') return names
+  const others = names.filter((name) => !name.startsWith('documents.personal.'))
+  const offered = others.length > 0 ? others : names
+  return offered.filter((name) => (preset === 'view' ? name.endsWith('.view') : !name.endsWith('.delete')))
 }
```

Patch `src/components/ui/grant-presets.test.ts`:

```diff
diff --git a/src/components/ui/grant-presets.test.ts b/src/components/ui/grant-presets.test.ts
index ba70374..5b81ffb 100644
--- a/src/components/ui/grant-presets.test.ts
+++ b/src/components/ui/grant-presets.test.ts
@@ -16,3 +16,19 @@ test.each([
 ] as const)('%s ticks by the last word of the name', (preset, ticked) => {
   expect(presetActions(preset, names)).toEqual(ticked)
 })
+
+const papers = ['view', 'create', 'edit', 'delete'].map((verb) => `documents.personal.${verb}`)
+
+test('papers of identity are ticked along with other things by "everything" alone', () => {
+  const all = [...names, ...papers]
+  expect(presetActions('view', all)).toEqual(['books.account.view'])
+  expect(presetActions('bookkeeping', all)).toEqual(presetActions('bookkeeping', names))
+  expect(presetActions('everything', all)).toEqual(all)
+})
+
+test('for one personal document alone the presets tick as for anything else', () => {
+  const one = papers.filter((name) => !name.endsWith('.create'))
+  expect(presetActions('view', one)).toEqual(['documents.personal.view'])
+  expect(presetActions('bookkeeping', one)).toEqual(['documents.personal.view', 'documents.personal.edit'])
+  expect(presetActions('everything', one)).toEqual(one)
+})
```

- [ ] **Step 2: Run the checks**

```bash
npm run db:types && git status --short src/db/types.ts
bash scripts/with-env.sh npx vitest run src/modules/access/action-text.test.ts src/components/ui/grant-presets.test.ts src/i18n
bash scripts/with-env.sh npx vitest run src/modules/access/schema.test.ts src/modules/access/grants.test.ts src/modules/access/grant-form-data.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error, and git shows `src/db/types.ts` as changed only by the patch.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- remove `actions.household.view` from `messages/zh/documents.json` (the test of the action texts)
- remove `actions.personal.title` from `messages/id/documents.json` (the same test)
- in `presetActions` use `names` in place of `offered` (the presets)
- in `presetActions` always use `others`, also when it is empty (the presets, for one personal document alone)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the table of documents, its actions and its texts (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 2: Access to one record of a household

**Files:**
- Create: `db/migrations/20261230035500_access_household_grants.sql`
- Modify: `src/db/types.ts`
- Modify: `src/modules/access/check.ts`
- Test: `src/modules/access/check.test.ts`
- Modify: `src/modules/access/decide.ts`
- Test: `src/modules/access/decide.test.ts`
- Modify: `src/modules/access/grants.ts`
- Test: `src/modules/access/grants.test.ts`
- Modify: `src/modules/access/grant-form-data.ts`
- Test: `src/modules/access/grant-form-data.test.ts`
- Test: `src/modules/access/schema.test.ts`
- Test: `src/modules/access/households.test.tsx`
- Modify: `messages/en/access.json`
- Modify: `messages/id/access.json`
- Modify: `messages/zh/access.json`
- Modify: `src/app/(app)/households/page.tsx`
- Modify: `src/modules/books/ledger.ts`
- Test: `src/modules/books/ledger.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: the actions `documents.household.*` and their texts from Task 1.
- Produces: `Resource` with `{ household: string; id?: string }`; `Giving = string | { household: string }`, which `mayGive(of, record?)`, `grantsOf(of, record?)` and the field `taxpayer` of `giveAccess` take; `GrantRow` with `taxpayer` null and `household: { id, name }` for a grant on a household's record; the refusal `grants.hasAlready`; `grantFormData(record)` with no `users` for such a record.

This task decides who sees what in the whole app. Nothing but the four actions of a household's own documents, and one record of a household under a grant, may become reachable that was not before. The existing tests change only where the spec's §4 names it: a record now offers the actions of its kind of either scope (`test.account.close`), and a row of `grantsOf` has the field `household`.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `db/migrations/20261230035500_access_household_grants.sql`:

```sql
-- A grant can also be for one record of a household, such as one of its documents, and never for the household itself.
alter table access_grants
  alter column taxpayer_id drop not null,
  add column household_id uuid null references households,
  add constraint access_grants_one_side check (num_nonnulls(taxpayer_id, household_id) = 1),
  add constraint access_grants_household_record check (household_id is null or record_id is not null);
```

Patch `src/db/types.ts`:

```diff
diff --git a/src/db/types.ts b/src/db/types.ts
index e532ecd..6180c0c 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -49,12 +49,13 @@ export interface AccessGrants {
   created_at: Generated<Timestamp>
   ends_on: Timestamp | null
   given_by: string
+  household_id: string | null
   id: Generated<string>
   record_id: string | null
   record_kind: string | null
   record_label: string | null
   taken_back_at: Timestamp | null
-  taxpayer_id: string
+  taxpayer_id: string | null
   to_user_id: string
 }
 
```

Patch `src/modules/access/check.ts`:

```diff
diff --git a/src/modules/access/check.ts b/src/modules/access/check.ts
index e7c2f1a..6fe4086 100644
--- a/src/modules/access/check.ts
+++ b/src/modules/access/check.ts
@@ -7,12 +7,13 @@ import { currentUser, type User } from './session'
 export { currentUser, type User }
 
 /**
- * What a question is about: a household as a whole, or what is kept under a taxpayer. `owner` is the user who owns the
- * record, `private` is true when they keep it private, and `id` is the record's own. The caller loads the record itself
- * and takes all four from the stored row, never from a form or an address. Only when the taxpayer itself is the subject
- * may the taxpayer's id come from there, because it is the thing checked.
+ * What a question is about: a household as a whole or one record of it, or what is kept under a taxpayer. `owner` is the
+ * user who owns the record, `private` is true when they keep it private, and `id` is the record's own. The caller loads the record itself
+ * and takes them all from the stored row, never from a form or an address. Only when the taxpayer or the household itself is
+ * the subject may its id come from there, because it is the thing checked.
  */
-export type Resource = { household: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }
+export type Resource =
+  { household: string; id?: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }
 
 export class AccessDenied extends Error {}
 export type Refused = { ok: false; error: 'denied' }
@@ -44,12 +45,13 @@ export async function can(action: string, resource: Resource): Promise<boolean>
 
   const user = await currentUser()
   if (!user) return false
-  const ids = 'household' in resource ? [resource.household] : [resource.taxpayer, resource.owner, resource.id]
+  const ids =
+    'household' in resource ? [resource.household, resource.id] : [resource.taxpayer, resource.owner, resource.id]
   if (!ids.every((id) => id === undefined || UUID.test(id))) return false
   // Ids are compared as texts, and the database writes them in lower case.
   const stored =
     'household' in resource
-      ? { household: resource.household.toLowerCase() }
+      ? { household: resource.household.toLowerCase(), id: resource.id?.toLowerCase() }
       : {
           ...resource,
           taxpayer: resource.taxpayer.toLowerCase(),
```

Patch `src/modules/access/check.test.ts`:

```diff
diff --git a/src/modules/access/check.test.ts b/src/modules/access/check.test.ts
index 52b1054..23bf7cf 100644
--- a/src/modules/access/check.test.ts
+++ b/src/modules/access/check.test.ts
@@ -72,6 +72,7 @@ test('an id that is no UUID, or matches nothing, is refused', async () => {
     expect(await can('access.taxpayer.view', { taxpayer, id })).toBe(false)
     expect(await can('access.taxpayer.view', { taxpayer, owner: id })).toBe(false)
     expect(await can('access.household.view', { household: id })).toBe(false)
+    expect(await can('documents.household.view', { household, id })).toBe(false)
   }
   expect(await can('access.taxpayer.view', { taxpayer: randomUUID() })).toBe(false)
 })
```

Patch `src/modules/access/decide.ts`:

```diff
diff --git a/src/modules/access/decide.ts b/src/modules/access/decide.ts
index 8a122b3..188d0c2 100644
--- a/src/modules/access/decide.ts
+++ b/src/modules/access/decide.ts
@@ -5,7 +5,15 @@ import type { Resource } from './check'
 import { isLive, itsActions } from './grant-sql'
 import type { User } from './session'
 
-const IN_OWN_HOUSEHOLD = ['access.household.view', 'access.user.view', 'access.taxpayer.create']
+const IN_OWN_HOUSEHOLD = [
+  'access.household.view',
+  'access.user.view',
+  'access.taxpayer.create',
+  'documents.household.view',
+  'documents.household.create',
+  'documents.household.edit',
+  'documents.household.delete',
+]
 
 // React keeps the answers of the next two for one render, so a page that lists many records of one taxpayer asks the
 // database once. A server action asks again at each call.
@@ -24,15 +32,23 @@ export const keeps = cache(async (user: string, taxpayer: string) => {
 const liveGrants = cache((user: string) =>
   db
     .selectFrom('access_grants')
-    .select(['taxpayer_id', 'record_id', 'given_by', itsActions.as('actions')])
+    .select(['taxpayer_id', 'household_id', 'record_id', 'given_by', itsActions.as('actions')])
     .where('to_user_id', '=', user)
     .where(isLive)
     .execute()
 )
 
-/** The rule: a user acts on what is their own, and on what a live grant gives them. */
+/** The rule: a user acts on what is their own or their household's, and on what a live grant gives them. */
 export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
-  if ('household' in resource) return resource.household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)
+  if ('household' in resource) {
+    const { household, id } = resource
+    if (household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)) return true
+    // A grant opens one record of a household, never the household.
+    if (id === undefined) return false
+    return (await liveGrants(user.id)).some(
+      (grant) => grant.household_id === household && grant.record_id === id && grant.actions.includes(action)
+    )
+  }
 
   const { taxpayer, owner, id } = resource
   if (owner === user.id) return true
```

Patch `src/modules/access/decide.test.ts`:

```diff
diff --git a/src/modules/access/decide.test.ts b/src/modules/access/decide.test.ts
index 09f874a..99ecd9b 100644
--- a/src/modules/access/decide.test.ts
+++ b/src/modules/access/decide.test.ts
@@ -2,7 +2,7 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
-import { beforeEach, expect, test, vi } from 'vitest'
+import { beforeEach, describe, expect, test, vi } from 'vitest'
 import { can, type Resource } from './check'
 import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
 
@@ -113,3 +113,77 @@ test('a grant opens nothing of the household itself', async () => {
   expect(await asks('stranger', 'access.household.view', { household })).toBe(false)
   expect(await asks('stranger', 'access.user.view', { household })).toBe(false)
 })
+
+describe('a record of a household', () => {
+  const DOCUMENT = 'documents.household.view'
+  const verbs = ['view', 'create', 'edit', 'delete'].map((verb) => `documents.household.${verb}`)
+  const document = randomUUID()
+  const onDocument = { record_kind: 'documents.household', record_id: document }
+  const giveDocument = (actions = [DOCUMENT], more: object = {}) =>
+    addGrant(
+      { to_user_id: users.stranger, given_by: users.member, household_id: household, ...onDocument, ...more },
+      actions
+    )
+
+  test('is open to every user of that household, for each of the four actions, and to nobody else', async () => {
+    for (const action of verbs)
+      for (const resource of [{ household }, { household, id: document }]) {
+        for (const who of ['keeper', 'owner', 'member'] as const) expect(await asks(who, action, resource)).toBe(true)
+        expect(await asks('stranger', action, resource)).toBe(false)
+      }
+  })
+
+  test('a grant opens that one record to somebody outside, for the actions it lists', async () => {
+    await giveDocument()
+    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(true)
+    // Ids are compared as texts, and an address may hold capital letters.
+    expect(await asks('stranger', DOCUMENT, { household: household.toUpperCase(), id: document.toUpperCase() })).toBe(
+      true
+    )
+    for (const action of verbs.filter((name) => name !== DOCUMENT))
+      expect(await asks('stranger', action, { household, id: document })).toBe(false)
+  })
+
+  test('the grant opens nothing wider', async () => {
+    const actions = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
+    // Every declared action, to show that where it counts is what holds it back.
+    await giveDocument(actions.map(({ name }) => name))
+    const elsewhere = await addHousehold()
+    const under = await addTaxpayerOf(users.keeper, household)
+    for (const { name, scope } of actions) {
+      const others: Resource[] =
+        scope === 'household'
+          ? [{ household }, { household, id: randomUUID() }, { household: elsewhere, id: document }]
+          : [{ taxpayer }, { taxpayer: under, id: document }, { taxpayer: household, id: document }]
+      for (const resource of others) expect([name, await asks('stranger', name, resource)]).toEqual([name, false])
+    }
+  })
+
+  test('a grant under a taxpayer opens nothing of a household, whatever its record is called', async () => {
+    await give('stranger', 'keeper', {}, [DOCUMENT])
+    await give('stranger', 'keeper', onDocument, [DOCUMENT])
+    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(false)
+    expect(await asks('stranger', DOCUMENT, { household })).toBe(false)
+  })
+
+  test('the grant ends when it is taken back, and stays when its holder moves', async () => {
+    const id = await giveDocument()
+    await db
+      .updateTable('users')
+      .set({ household_id: await addHousehold() })
+      .where('id', '=', users.stranger)
+      .execute()
+    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(true)
+    await db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', id).execute()
+    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(false)
+  })
+
+  test('whoever leaves the household loses what they had as its user', async () => {
+    await db
+      .updateTable('users')
+      .set({ household_id: await addHousehold() })
+      .where('id', '=', users.member)
+      .execute()
+    for (const action of verbs) expect(await asks('member', action, { household, id: document })).toBe(false)
+  })
+})
```

Patch `src/modules/access/grants.ts`:

```diff
diff --git a/src/modules/access/grants.ts b/src/modules/access/grants.ts
index b89b178..89b0c28 100644
--- a/src/modules/access/grants.ts
+++ b/src/modules/access/grants.ts
@@ -12,17 +12,23 @@ import { cleanUsername } from './username'
  * One record that access is given to. The part that owns the record builds it from its own table; nothing in it comes
  * from a browser. `kind` is the first two words of the record's actions, for example `books.account`.
  *
- * It has no taxpayer, so nothing here can check that the two belong together: whoever calls `mayGive`, `giveAccess` or
- * `grantsOf` with a record passes the taxpayer stored on that record's row, never one from a form or an address.
+ * It does not say whose it is, so nothing here can check that the two belong together: whoever calls `mayGive`,
+ * `giveAccess` or `grantsOf` with a record passes the taxpayer or the household stored on that record's row, never one from
+ * a form or an address.
  */
 export type RecordRef = { kind: string; id: string; label: string; owner?: string; private?: boolean }
 
+/** The id of a taxpayer; or a household, of which access is given to one record at a time and never to the whole. */
+export type Giving = string | { household: string }
+
 export type GrantRow = {
   id: string
   holder: { username: string; displayName: string }
   giver: { username: string; displayName: string }
-  /** `household` is its name. */
-  taxpayer: { id: string; name: string; household: string }
+  /** `household` is its name. Null when the grant is for a record of a household. */
+  taxpayer: { id: string; name: string; household: string } | null
+  /** Null when the grant is for a taxpayer. */
+  household: { id: string; name: string } | null
   /** Null when the grant is for everything under the taxpayer. */
   record: { kind: string; id: string; label: string } | null
   actions: string[]
@@ -38,22 +44,32 @@ const refused = (error: string): Result => ({ ok: false, error })
 
 const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
 
+/** Whose record or taxpayer a grant is for, as an event names it. */
+const sideOf = (grant: { taxpayer_id: string | null; household_id: string | null }) =>
+  grant.taxpayer_id !== null ? { taxpayer: grant.taxpayer_id } : { household: grant.household_id }
+
 /** Read as text: `pg` would make a date a time in the server's zone. */
 const endsOnText = sql<string | null>`access_grants.ends_on::text`
 
-/** Whether the signed-in user gives and takes back access: a private record's owner, and else the taxpayer's keeper. */
-export async function mayGive(taxpayer: string, record?: RecordRef): Promise<boolean> {
+/**
+ * Whether the signed-in user gives and takes back access: for a record of a household each of its users, for a private
+ * record its owner, and else the taxpayer's keeper.
+ */
+export async function mayGive(of: Giving, record?: RecordRef): Promise<boolean> {
   const user = await requireUser()
+  if (typeof of !== 'string') return record !== undefined && of.household.toLowerCase() === user.householdId
   if (record?.private && record.owner) return record.owner === user.id
-  return UUID.test(taxpayer) && keeps(user.id, taxpayer.toLowerCase())
+  return UUID.test(of) && keeps(user.id, of.toLowerCase())
 }
 
 /** The actions that can be given: for a taxpayer, or for one record that exists. */
 export async function offeredActions(record?: RecordRef): Promise<string[]> {
   await requireUser()
-  const rows = await db.selectFrom('access_actions').select('name').where('scope', '=', 'taxpayer').execute()
-  const names = rows.map(({ name }) => name).sort()
-  return record ? names.filter((name) => name.startsWith(`${record.kind}.`) && !name.endsWith('.create')) : names
+  const rows = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
+  const offered = record
+    ? rows.filter(({ name }) => name.startsWith(`${record.kind}.`) && !name.endsWith('.create'))
+    : rows.filter(({ scope }) => scope === 'taxpayer')
+  return offered.map(({ name }) => name).sort()
 }
 
 /** Whether the text is a day, YYYY-MM-DD, that has not passed in UTC. */
@@ -66,27 +82,28 @@ function isDayToCome(text: string) {
 
 export async function giveAccess(input: {
   toUsername: string
-  taxpayer: string
+  taxpayer: Giving
   record?: RecordRef
   actions: string[]
   /** A day, YYYY-MM-DD. Empty means no end. */
   endsOn?: string
 }): Promise<Result> {
-  const { record } = input
+  const { taxpayer: of, record } = input
   const giver = await requireUser()
-  if (!(await mayGive(input.taxpayer, record))) return refused('denied')
+  if (!(await mayGive(of, record))) return refused('denied')
 
   const username = cleanUsername(input.toUsername)
   const holder =
     username &&
     (await db
       .selectFrom('users')
-      .select('id')
+      .select(['id', 'household_id'])
       .where('username', '=', username)
       .where('switched_off_at', 'is', null)
       .executeTakeFirst())
   if (!holder) return refused('grants.userNotFound')
   if (holder.id === giver.id) return refused('grants.self')
+  if (typeof of !== 'string' && holder.household_id === giver.householdId) return refused('grants.hasAlready')
 
   const actions = [...new Set(input.actions)]
   if (actions.length === 0) return refused('grants.noActions')
@@ -100,25 +117,25 @@ export async function giveAccess(input: {
       .insertInto('access_grants')
       .values({
         to_user_id: holder.id,
-        taxpayer_id: input.taxpayer,
+        ...(typeof of === 'string' ? { taxpayer_id: of } : { household_id: of.household }),
         record_kind: record?.kind,
         record_id: record?.id,
         record_label: record?.label,
         given_by: giver.id,
         ends_on,
       })
-      .returning(['id', 'taxpayer_id', 'record_kind', 'record_id'])
+      .returning(['id', 'taxpayer_id', 'household_id', 'record_kind', 'record_id'])
       .executeTakeFirstOrThrow()
     await trx
       .insertInto('access_grant_actions')
       .values(actions.map((action) => ({ grant_id: grant.id, action })))
       .execute()
-    const { id, taxpayer_id: taxpayer, record_kind, record_id } = grant
+    const { id, record_kind, record_id } = grant
     await writeEvent(trx, {
       kind: 'grant_given',
       actor: giver.id,
       subject: holder.id,
-      detail: { grant: id, taxpayer, record_kind, record_id, actions, ends_on },
+      detail: { grant: id, ...sideOf(grant), record_kind, record_id, actions, ends_on },
     })
   })
   return { ok: true }
@@ -130,13 +147,13 @@ export async function takeBack(grantId: string, record?: RecordRef): Promise<Res
   if (!UUID.test(grantId)) return refused('denied')
   const grant = await db
     .selectFrom('access_grants')
-    .select(['id', 'to_user_id', 'taxpayer_id', 'record_kind', 'record_id'])
+    .select(['id', 'to_user_id', 'taxpayer_id', 'household_id', 'record_kind', 'record_id'])
     .select([itsActions.as('actions'), endsOnText.as('ends_on')])
     .where('id', '=', grantId)
     .executeTakeFirst()
   if (!grant) return refused('denied')
   if (grant.record_kind !== (record?.kind ?? null) || grant.record_id !== (record?.id ?? null)) return refused('denied')
-  if (!(await mayGive(grant.taxpayer_id, record))) return refused('denied')
+  if (!(await mayGive(grant.taxpayer_id ?? { household: grant.household_id! }, record))) return refused('denied')
 
   await db.transaction().execute(async (trx) => {
     const taken = await trx
@@ -147,12 +164,12 @@ export async function takeBack(grantId: string, record?: RecordRef): Promise<Res
       .returning('id')
       .executeTakeFirst()
     if (!taken) return
-    const { id, to_user_id: subject, taxpayer_id: taxpayer, record_kind, record_id, actions, ends_on } = grant
+    const { id, to_user_id: subject, record_kind, record_id, actions, ends_on } = grant
     await writeEvent(trx, {
       kind: 'grant_taken_back',
       actor: user.id,
       subject,
-      detail: { grant: id, taxpayer, record_kind, record_id, actions, ends_on },
+      detail: { grant: id, ...sideOf(grant), record_kind, record_id, actions, ends_on },
     })
   })
   return { ok: true }
@@ -164,12 +181,15 @@ const liveGrants = () =>
     .selectFrom('access_grants')
     .innerJoin('users as holder', 'holder.id', 'access_grants.to_user_id')
     .innerJoin('users as giver', 'giver.id', 'access_grants.given_by')
-    .innerJoin('taxpayers', 'taxpayers.id', 'access_grants.taxpayer_id')
-    .innerJoin('households', 'households.id', 'taxpayers.household_id')
+    .leftJoin('taxpayers', 'taxpayers.id', 'access_grants.taxpayer_id')
+    .innerJoin('households', (join) =>
+      join.on('households.id', '=', (eb) => eb.fn.coalesce('taxpayers.household_id', 'access_grants.household_id'))
+    )
     .select(['access_grants.id', 'record_kind', 'record_id', 'record_label', 'access_grants.created_at'])
     .select(['holder.username as holder_username', 'holder.display_name as holder_name'])
     .select(['giver.username as giver_username', 'giver.display_name as giver_name'])
-    .select(['taxpayers.id as taxpayer_id', 'taxpayers.name as taxpayer_name', 'households.name as household_name'])
+    .select(['taxpayers.id as taxpayer_id', 'taxpayers.name as taxpayer_name'])
+    .select(['households.id as household_id', 'households.name as household_name'])
     .select([itsActions.as('actions'), endsOnText.as('ends_on')])
     .where(isLive)
     .orderBy('access_grants.created_at', 'desc')
@@ -178,7 +198,9 @@ const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>
   id: row.id,
   holder: { username: row.holder_username, displayName: row.holder_name },
   giver: { username: row.giver_username, displayName: row.giver_name },
-  taxpayer: { id: row.taxpayer_id, name: row.taxpayer_name, household: row.household_name },
+  ...(row.taxpayer_id !== null
+    ? { taxpayer: { id: row.taxpayer_id, name: row.taxpayer_name!, household: row.household_name }, household: null }
+    : { taxpayer: null, household: { id: row.household_id, name: row.household_name } }),
   // The table keeps the three together.
   record: row.record_id ? { kind: row.record_kind!, id: row.record_id, label: row.record_label! } : null,
   actions: row.actions,
@@ -187,9 +209,12 @@ const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>
 })
 
 /** The live grants on the whole taxpayer, or on the one record; none for a user who may not give access there. */
-export async function grantsOf(taxpayer: string, record?: RecordRef): Promise<GrantRow[]> {
-  if (!(await mayGive(taxpayer, record))) return []
-  const grants = liveGrants().where('access_grants.taxpayer_id', '=', taxpayer)
+export async function grantsOf(of: Giving, record?: RecordRef): Promise<GrantRow[]> {
+  if (!(await mayGive(of, record))) return []
+  const grants =
+    typeof of === 'string'
+      ? liveGrants().where('access_grants.taxpayer_id', '=', of)
+      : liveGrants().where('access_grants.household_id', '=', of.household)
   const narrowed = record
     ? grants.where('record_kind', '=', record.kind).where('record_id', '=', record.id)
     : grants.where('record_id', 'is', null)
```

Patch `src/modules/access/grants.test.ts`:

```diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index bf1fab0..a205051 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -2,7 +2,7 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
-import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
+import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
 import { can, requireUser } from './check'
 import { writeEvent } from './events'
 import {
@@ -110,12 +110,12 @@ test('nobody may give access to what is no taxpayer', async () => {
   }
 })
 
-test('offers the taxpayer actions, and for a record those of its kind that need no new record', async () => {
+test('offers the taxpayer actions, and for a record those of its kind that need no new record, of either scope', async () => {
   await as('member')
   // Other parts declare their own beside these.
   const offered = (await offeredActions()).filter((name) => /^(access|test)\./.test(name))
   expect(offered).toEqual([EDIT, VIEW, ...invented])
-  expect(await offeredActions(account())).toEqual(['test.account.post', 'test.account.view'])
+  expect(await offeredActions(account())).toEqual(['test.account.close', 'test.account.post', 'test.account.view'])
 })
 
 test('gives access: the grant, its actions and the event', async () => {
@@ -278,6 +278,7 @@ test('lists live grants only, newest first, to whoever may give them and to thei
     holder: { username: 'joko', displayName: 'Joko Contoh' },
     giver: { username: 'budi', displayName: 'Budi Contoh' },
     taxpayer: { id: taxpayer, name: 'Toko Contoh', household: 'Rumah Contoh' },
+    household: null,
     record: null,
     actions: [EDIT, VIEW],
     endsOn: utcDay(0),
@@ -356,3 +357,83 @@ test('nobody signed in is sent to the sign-in page', async () => {
   ])
     await expect(ask()).rejects.toThrow('redirect to /sign-in')
 })
+
+describe('a record of a household', () => {
+  const VIEW_DOCUMENT = 'documents.household.view'
+  const document = () => ({ kind: 'documents.household', id: randomUUID(), label: 'Household register' })
+  const of = () => ({ household })
+
+  test('each user of the household gives access, for one record only', async () => {
+    const record = document()
+    for (const who of ['keeper', 'owner', 'member'] as const) {
+      await as(who)
+      expect(await mayGive(of(), record)).toBe(true)
+      expect(await mayGive({ household: household.toUpperCase() }, record)).toBe(true)
+      expect(await mayGive(of())).toBe(false)
+      expect(await grantsOf(of())).toEqual([])
+    }
+    await as('stranger')
+    expect(await mayGive(of(), record)).toBe(false)
+    await as('member')
+    expect(await mayGive({ household: 'x' }, record)).toBe(false)
+    expect(await giveAccess({ toUsername: 'joko', taxpayer: of(), actions: [VIEW_DOCUMENT] })).toEqual(
+      refused('denied')
+    )
+    expect(await stored()).toEqual([])
+  })
+
+  test('gives access and takes it back, and the events name the household', async () => {
+    const record = document()
+    await as('member')
+    const given = { toUsername: 'joko', taxpayer: of(), record, actions: [VIEW_DOCUMENT] }
+    expect(await giveAccess(given)).toEqual(done)
+    const [grant] = await grantsOf(of(), record)
+    expect(grant).toMatchObject({
+      holder: { username: 'joko' },
+      giver: { username: 'wati' },
+      taxpayer: null,
+      household: { id: household, name: 'Rumah Contoh' },
+      record,
+      actions: [VIEW_DOCUMENT],
+    })
+    expect(await grantsOf(of(), document())).toEqual([])
+
+    await as('stranger')
+    expect(await grantsToMe()).toEqual([grant])
+    expect(await can(VIEW_DOCUMENT, { household, id: record.id })).toBe(true)
+    expect(await takeBack(grant.id, record)).toEqual(refused('denied'))
+    expect(await grantsOf(of(), record)).toEqual([])
+    // Another user of the household than the one who gave it.
+    await as('owner')
+    expect(await takeBack(grant.id)).toEqual(refused('denied'))
+    expect(await takeBack(grant.id, document())).toEqual(refused('denied'))
+    expect(await takeBack(grant.id, record)).toEqual(done)
+
+    const detail = { grant: grant.id, household, record_kind: record.kind, record_id: record.id, ends_on: null }
+    expect(await events()).toEqual([
+      {
+        kind: 'grant_given',
+        actor: users.member,
+        subject: users.stranger,
+        detail: { ...detail, actions: [VIEW_DOCUMENT] },
+      },
+      {
+        kind: 'grant_taken_back',
+        actor: users.owner,
+        subject: users.stranger,
+        detail: { ...detail, actions: [VIEW_DOCUMENT] },
+      },
+    ])
+  })
+
+  test('refuses a user of the same household, who has every right already, and any other action', async () => {
+    await as('member')
+    const give = (toUsername: string, action: string) =>
+      giveAccess({ toUsername, taxpayer: of(), record: document(), actions: [action] })
+    expect(await give('siti', VIEW_DOCUMENT)).toEqual(refused('grants.hasAlready'))
+    expect(await give('wati', VIEW_DOCUMENT)).toEqual(refused('grants.self'))
+    for (const action of ['documents.household.create', 'documents.personal.view', 'access.household.view', VIEW])
+      expect(await give('joko', action)).toEqual(refused('denied'))
+    expect(await stored()).toEqual([])
+  })
+})
```

Patch `src/modules/access/grant-form-data.ts`:

```diff
diff --git a/src/modules/access/grant-form-data.ts b/src/modules/access/grant-form-data.ts
index 840a5cd..0f267b7 100644
--- a/src/modules/access/grant-form-data.ts
+++ b/src/modules/access/grant-form-data.ts
@@ -1,3 +1,4 @@
+import { db } from '@/db/client'
 import { getTranslations } from 'next-intl/server'
 import 'server-only'
 import { actionTextKey } from './action-text'
@@ -5,12 +6,25 @@ import { requireUser } from './check'
 import { offeredActions, type RecordRef } from './grants'
 import { ownHouseholdUsers } from './households'
 
-/** What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. */
+/**
+ * What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. For a
+ * record of a household it suggests nobody: its own users need no access, and those of other households are never listed.
+ */
 export async function grantFormData(record?: RecordRef) {
   const { id: self } = await requireUser()
-  const users = (await ownHouseholdUsers())
-    .filter(({ id }) => id !== self)
-    .map(({ username, name }) => ({ username, displayName: name }))
+  const ofHousehold =
+    record &&
+    (await db
+      .selectFrom('access_actions')
+      .select('name')
+      .where('name', 'like', `${record.kind}.%`)
+      .where('scope', '=', 'household')
+      .executeTakeFirst())
+  const users = ofHousehold
+    ? []
+    : (await ownHouseholdUsers())
+        .filter(({ id }) => id !== self)
+        .map(({ username, name }) => ({ username, displayName: name }))
 
   // `<part>.<second>.<verb>`: the part's own screen text names the kind and the action.
   const t = await getTranslations()
```

Patch `src/modules/access/grant-form-data.test.ts`:

```diff
diff --git a/src/modules/access/grant-form-data.test.ts b/src/modules/access/grant-form-data.test.ts
index e972915..c2011cb 100644
--- a/src/modules/access/grant-form-data.test.ts
+++ b/src/modules/access/grant-form-data.test.ts
@@ -69,8 +69,24 @@ test('suggests the others of the household who are switched on, and has one grou
 })
 
 test('for one record it has the group of its kind alone', async () => {
-  const { groups } = await grantFormData({ kind: 'test.account', id: randomUUID(), label: 'Kas Contoh' })
+  const { users, groups } = await grantFormData({ kind: 'test.account', id: randomUUID(), label: 'Kas Contoh' })
   expect(groups).toEqual([accountGroup])
+  expect(users).toHaveLength(2)
+})
+
+test('for a record of a household it suggests nobody', async () => {
+  const { users, groups } = await grantFormData({ kind: 'documents.household', id: randomUUID(), label: 'Paspor' })
+  expect(users).toEqual([])
+  expect(groups).toEqual([
+    {
+      heading: 'Household documents',
+      boxes: [
+        { name: 'documents.household.delete', label: 'Remove the document' },
+        { name: 'documents.household.edit', label: 'Change the document' },
+        { name: 'documents.household.view', label: 'View the document' },
+      ],
+    },
+  ])
 })
 
 test('nobody signed in is sent to the sign-in page', async () => {
```

Patch `src/modules/access/schema.test.ts`:

```diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index c1cb62d..0bee823 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -173,6 +173,37 @@ test('a grant is for another user, and names a record whole or not at all', asyn
     await expect(add(part)).rejects.toThrow('"access_grants_record_whole"')
 })
 
+test('a grant is under a taxpayer or a household, and under a household for one record only', async () => {
+  const { id: household_id } = await household('A')
+  const { id: given_by } = await user('budi', household_id)
+  const { id: to_user_id } = await user('siti', (await household('B')).id)
+  const { id: taxpayer_id } = await db
+    .insertInto('taxpayers')
+    .values({ household_id, keeper_user_id: given_by, name: 'Contoh', kind: 'person' })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  const record = { record_kind: 'documents.household', record_id: taxpayer_id, record_label: 'Paspor' }
+  const add = (more: object) =>
+    db
+      .insertInto('access_grants')
+      .values({ to_user_id, given_by, ...more })
+      .execute()
+
+  await add({ household_id, ...record })
+  await expect(add({ household_id })).rejects.toThrow('"access_grants_household_record"')
+  for (const sides of [{}, { taxpayer_id, household_id }])
+    await expect(add({ ...record, ...sides })).rejects.toThrow('"access_grants_one_side"')
+
+  // The grant keeps the household, also after it was taken back.
+  await db.updateTable('access_grants').set({ taken_back_at: new Date() }).execute()
+  await db.deleteFrom('taxpayers').execute()
+  await db
+    .updateTable('users')
+    .set({ household_id: (await household('C')).id })
+    .execute()
+  await expect(db.deleteFrom('households').where('id', '=', household_id).execute()).rejects.toThrow('foreign key')
+})
+
 test('a grant that was taken back still keeps its holder, giver and taxpayer, and its actions go with it', async () => {
   const { id: household_id } = await household('A')
   const { id: keeper_user_id } = await user('budi', household_id)
```

Patch `src/modules/access/households.test.tsx`:

```diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index 2a3c6c5..aec1e11 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -163,6 +163,16 @@ test('shows what was given in another household, and renames the taxpayer there
   expect(await page()).toContain('Toko Baru')
 })
 
+test('shows what was given of a household with its name and the record', async () => {
+  const elsewhere = await addHousehold()
+  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
+  const joko = await addUser(elsewhere)
+  const record = { record_kind: 'documents.household', record_id: randomUUID() }
+  await addGrant({ to_user_id: budi, given_by: joko, household_id: elsewhere, ...record }, ['documents.household.view'])
+  const html = await page()
+  for (const text of ['Given to you', 'Rumah Jauh', 'Kas Contoh', 'View the document']) expect(html).toContain(text)
+})
+
 test('adds a person and a business, kept by the user, and writes the events', async () => {
   expect(await add({ name: ' Budi Contoh ', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
   // The box is ignored for a business.
```

Patch `messages/en/access.json`:

```diff
diff --git a/messages/en/access.json b/messages/en/access.json
index 1948a75..9f5f426 100644
--- a/messages/en/access.json
+++ b/messages/en/access.json
@@ -64,6 +64,7 @@
     "givenToYou": "Given to you",
     "userNotFound": "No such user.",
     "self": "You cannot give access to yourself.",
+    "hasAlready": "This user already has access as a member of the household.",
     "noActions": "Choose at least one action.",
     "endInPast": "The end date is not valid or is in the past."
   },
```

Patch `messages/id/access.json`:

```diff
diff --git a/messages/id/access.json b/messages/id/access.json
index 7017f31..4a6a190 100644
--- a/messages/id/access.json
+++ b/messages/id/access.json
@@ -64,6 +64,7 @@
     "givenToYou": "Diberikan kepada Anda",
     "userNotFound": "Pengguna tidak ditemukan.",
     "self": "Anda tidak dapat memberi akses kepada diri sendiri.",
+    "hasAlready": "Pengguna ini sudah memiliki akses sebagai anggota rumah tangga.",
     "noActions": "Pilih setidaknya satu tindakan.",
     "endInPast": "Tanggal berakhir tidak sah atau sudah lewat."
   },
```

Patch `messages/zh/access.json`:

```diff
diff --git a/messages/zh/access.json b/messages/zh/access.json
index 2250d5c..6dacbd0 100644
--- a/messages/zh/access.json
+++ b/messages/zh/access.json
@@ -64,6 +64,7 @@
     "givenToYou": "授予您的访问权限",
     "userNotFound": "找不到该用户。",
     "self": "不能向自己授予访问权限。",
+    "hasAlready": "该用户作为家庭成员已拥有访问权限。",
     "noActions": "请至少选择一项操作。",
     "endInPast": "截止日期无效或已过。"
   },
```

Patch `src/app/(app)/households/page.tsx`:

```diff
diff --git a/src/app/(app)/households/page.tsx b/src/app/(app)/households/page.tsx
index efddd01..086a9fb 100644
--- a/src/app/(app)/households/page.tsx
+++ b/src/app/(app)/households/page.tsx
@@ -74,10 +74,16 @@ export default async function HouseholdsPage() {
               {given.map((grant) => (
                 <li key={grant.id} className="space-y-2">
                   <Text>
-                    <Strong>{grant.taxpayer.name}</Strong> · {grant.taxpayer.household}
+                    {grant.taxpayer ? (
+                      <>
+                        <Strong>{grant.taxpayer.name}</Strong> · {grant.taxpayer.household}
+                      </>
+                    ) : (
+                      <Strong>{grant.household?.name}</Strong>
+                    )}
                   </Text>
                   <GrantLines grant={grant} />
-                  {!grant.record && grant.actions.includes('access.taxpayer.edit') && (
+                  {grant.taxpayer && !grant.record && grant.actions.includes('access.taxpayer.edit') && (
                     <RenameTaxpayerForm action={renameTaxpayer} id={grant.taxpayer.id} name={grant.taxpayer.name} />
                   )}
                 </li>
```

Patch `src/modules/books/ledger.ts`:

```diff
diff --git a/src/modules/books/ledger.ts b/src/modules/books/ledger.ts
index 411cef1..9db99da 100644
--- a/src/modules/books/ledger.ts
+++ b/src/modules/books/ledger.ts
@@ -37,7 +37,7 @@ export async function booksOf(taxpayer: string) {
  */
 export async function booksToEnter() {
   const { id, householdId } = await requireUser()
-  const given = (await grantsToMe()).map(({ taxpayer }) => taxpayer.id)
+  const given = (await grantsToMe()).flatMap(({ taxpayer }) => (taxpayer ? [taxpayer.id] : []))
   const taxpayers = await db
     .selectFrom('taxpayers')
     .select('id')
```

Patch `src/modules/books/ledger.test.ts`:

```diff
diff --git a/src/modules/books/ledger.test.ts b/src/modules/books/ledger.test.ts
index 493ece6..c39ac61 100644
--- a/src/modules/books/ledger.test.ts
+++ b/src/modules/books/ledger.test.ts
@@ -130,6 +130,11 @@ test('lists the taxpayers whose books the user may open, wherever they are', asy
   expect(await names()).toEqual([])
   // Under the taxpayer of another household, with one action that opens it.
   await addGrant({ to_user_id: member, given_by: stranger, taxpayer_id: theirs }, ['books.report.view'])
+  // A grant on a household's document has no taxpayer.
+  const document = { record_kind: 'documents.household', record_id: taxpayer }
+  await addGrant({ to_user_id: member, given_by: stranger, household_id: elsewhere, ...document }, [
+    'documents.household.view',
+  ])
   await addPrivateCash(taxpayer, member)
   expect(await names()).toEqual(['Bengkel Contoh', 'Toko Contoh'])
   expect(await booksOf(theirs)).toMatchObject({ household: 'Rumah Contoh', currency: null })
```

- [ ] **Step 2: Run the checks**

```bash
npm run db:types && git status --short src/db/types.ts
bash scripts/with-env.sh npx vitest run src/modules/access/check.test.ts src/modules/access/decide.test.ts src/modules/access/decide-cache.test.ts src/modules/access/schema.test.ts src/modules/access/households.test.tsx
bash scripts/with-env.sh npx vitest run src/modules/access/grants.test.ts src/modules/access/grant-form-data.test.ts src/modules/access/action-text.test.ts src/modules/books/ledger.test.ts "src/app/(app)/households"
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error, and git shows `src/db/types.ts` as changed only by the patch.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `check.ts`: leave `resource.id` out of the `ids` of a household (check)
- `check.ts`: leave `id` out of what is passed on for a household (decide)
- `decide.ts`: drop `grant.household_id === household` (decide, "opens nothing wider")
- `decide.ts`: drop `grant.record_id === id` (decide)
- `decide.ts`: drop `grant.actions.includes(action)` for a household (decide)
- `decide.ts`: drop the comparison with `user.householdId` (check and decide)
- `grants.ts`: let `mayGive` for a household answer true without a record (grants)
- `grants.ts`: let `mayGive` for a household answer true for everybody (grants)
- `grants.ts`: drop the line with `grants.hasAlready` (grants)
- `grants.ts`: make the join of `taxpayers` in `liveGrants` an inner one (grants)
- `grants.ts`: drop `!name.endsWith('.create')` (grants)
- `grant-form-data.ts`: always suggest the users of the household (grant-form-data)
- the migration: drop the check `access_grants_household_record` (schema)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a grant can be for one record of a household (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 3: Forgetting the files of a record

**Files:**
- Modify: `src/modules/files/files.ts`
- Test: `src/modules/files/files.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `removeFilesOf(kind: string, recordId: string, user: User, trx: Transaction<DB>): Promise<() => Promise<void>>` in `files.ts`. What it returns takes the files off the disk and never throws.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

Patch `src/modules/files/files.ts`:

```diff
diff --git a/src/modules/files/files.ts b/src/modules/files/files.ts
index 79dbd15..247d89a 100644
--- a/src/modules/files/files.ts
+++ b/src/modules/files/files.ts
@@ -1,7 +1,9 @@
 import { maxFileSize } from '@/components/ui/file-limits'
 import { db } from '@/db/client'
-import { currentUser } from '@/modules/access/check'
+import type { DB } from '@/db/types'
+import { currentUser, type User } from '@/modules/access/check'
 import { writeEvent } from '@/modules/access/events'
+import type { Transaction } from 'kysely'
 import { createHash, randomUUID } from 'node:crypto'
 import 'server-only'
 import { kindOf } from './kind-of'
@@ -119,6 +121,30 @@ export async function removeFile(id: string): Promise<FileResult> {
   return { ok: true }
 }
 
+/**
+ * Forgets every file of a record that is being deleted. The part that owns the record has authorised that, and calls this
+ * in the same transaction; it uses no other connection, because the caller may hold a lock. What it returns takes the
+ * files off the disk: call it once the transaction is committed. That never throws.
+ */
+export async function removeFilesOf(
+  kind: string,
+  recordId: string,
+  user: User,
+  trx: Transaction<DB>
+): Promise<() => Promise<void>> {
+  const removed = await trx
+    .deleteFrom('files')
+    .where('record_kind', '=', kind)
+    .where('record_id', '=', recordId)
+    .returning(['id', 'record_kind', 'record_id'])
+    .execute()
+  for (const { id, record_kind, record_id } of removed)
+    await writeEvent(trx, { kind: 'file_removed', actor: user.id, detail: { file: id, record_kind, record_id } })
+  return async () => {
+    for (const { id } of removed) await discard(id)
+  }
+}
+
 /** A file to send; null when there is none that the signed-in user may see. */
 export async function openFile(id: string) {
   if (!(await currentUser()) || !isId(id)) return null
```

Patch `src/modules/files/files.test.ts`:

```diff
diff --git a/src/modules/files/files.test.ts b/src/modules/files/files.test.ts
index 4cc1468..6721858 100644
--- a/src/modules/files/files.test.ts
+++ b/src/modules/files/files.test.ts
@@ -1,5 +1,6 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
+import { requireUser } from '@/modules/access/check'
 import { writeEvent } from '@/modules/access/events'
 import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
 import { createHash, randomUUID } from 'node:crypto'
@@ -9,7 +10,7 @@ import path from 'node:path'
 import { text } from 'node:stream/consumers'
 import type { ReadableStream } from 'node:stream/web'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
-import { addFile, filesOf, openFile, removeFile } from './files'
+import { addFile, filesOf, openFile, removeFile, removeFilesOf } from './files'
 import { put, remove } from './store'
 
 vi.mock('next/headers', () => import('@/modules/access/test-support'))
@@ -252,6 +253,51 @@ test('a disk that refuses the removal is only logged, with the id', async () =>
   expect(console.error).toHaveBeenCalledWith(expect.stringContaining(id), expect.any(Error))
 })
 
+test('forgets every file of a record in the transaction it is given, and clears the disk only afterwards', async () => {
+  const mine = [await added('satu.pdf'), await added('dua.pdf')]
+  const other = randomUUID()
+  await addFile(KIND, other, pdf('lain.pdf'))
+  const signedIn = await requireUser()
+  const before = (await events()).length
+
+  const undone = db.transaction().execute(async (trx) => {
+    await removeFilesOf(KIND, record, signedIn, trx)
+    throw new Error('undone')
+  })
+  await expect(undone).rejects.toThrow('undone')
+  expect(await rows()).toHaveLength(3)
+  expect(await onDisk()).toHaveLength(3)
+  expect(await events()).toHaveLength(before)
+
+  const clearDisk = await db.transaction().execute(async (trx) => {
+    const spies = (['selectFrom', 'insertInto', 'deleteFrom', 'transaction'] as const).map((start) =>
+      vi.spyOn(db, start)
+    )
+    const clearDisk = await removeFilesOf(KIND, record, signedIn, trx)
+    for (const spy of spies) {
+      expect(spy).not.toHaveBeenCalled()
+      spy.mockRestore()
+    }
+    return clearDisk
+  })
+  expect((await rows()).map(({ record_id }) => record_id)).toEqual([other])
+  expect(await onDisk()).toHaveLength(3)
+  const removed = (await events()).slice(before)
+  expect(removed).toHaveLength(2)
+  for (const file of mine)
+    expect(removed).toContainEqual({
+      kind: 'file_removed',
+      actor_user_id: user,
+      detail: { file, record_kind: KIND, record_id: record },
+    })
+
+  // A disk that refuses one file is only logged, and the others still go.
+  vi.mocked(remove).mockRejectedValueOnce(new Error('the disk refuses'))
+  await clearDisk()
+  expect(await onDisk()).toHaveLength(2)
+  expect(console.error).toHaveBeenCalledTimes(1)
+})
+
 test('opens a file for a user who may see the record, and for nobody else', async () => {
   const id = await added()
   const file = await openFile(id)
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/files
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- drop the condition on `record_id`
- drop the event
- call `discard` inside `removeFilesOf`, before it returns
- in the returned function use `remove` in place of `discard`

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a part can remove the files of a record it deletes (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 4: The documents: reading, writing, reminding

**Files:**
- Create: `src/modules/documents/kinds.ts`
- Create: `src/modules/documents/files-owner.ts`
- Create: `src/modules/documents/documents.ts`
- Create: `src/modules/documents/actions.ts`
- Create: `src/modules/documents/test-support.ts`
- Test: `src/modules/documents/documents.test.ts`
- Test: `src/modules/documents/actions.test.ts`
- Modify: `src/modules/files/owners.ts`

**Interfaces:**
- Depends: 1, 2, 3
- Model: standard
- Consumes: the table, the texts and the event kinds from Task 1; `Giving`, `mayGive`, `giveAccess`, `takeBack`, `grantsToMe` and `removeRecordGrants` as Task 2 left them; `removeFilesOf` from Task 3.
- Produces: in `documents.ts`: the types `Side`, `Answer`, `Fields`, `Document` and `Part`, and `documentOf`, `documentsOf`, `documentParts`, `nameToAddTo`, `givingOf`, `recordOf`, `runningOut`; in `actions.ts`: `saveDocument`, `removeDocument`, `giveDocumentAccess`, `takeBackDocumentGrant`; in `kinds.ts`: `kinds` and `labelOf(t, document)`; in `test-support.ts`: `twoHouseholds`, `putDocument`, `open`, `dayFromNow`, `fieldsOf`.

The permission is asked before a transaction begins and never while a lock is held. Whose a document is comes from its row, never from a form.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `src/modules/documents/kinds.ts`:

```ts
/** What a document can be, in the order they are listed. Any of them can be a person's or a household's. */
export const kinds = [
  'identity_card',
  'birth_certificate',
  'household_register',
  'passport',
  'driving_licence',
  'tax_card',
  'marriage_certificate',
  'diploma',
  'insurance',
  'residence_permit',
  'other',
] as const

/** What a document is called on the screen: its kind, and its name when it has one. `t` reads the texts of `documents`. */
export const labelOf = (t: (key: string) => string, { kind, name }: { kind: string; name: string | null }) =>
  name ? `${t(`kind.${kind}`)} · ${name}` : t(`kind.${kind}`)
```

File `src/modules/documents/files-owner.ts`:

```ts
import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'

/** Whether the signed-in user may do that to the document; false for one that is not of this kind, and for none. */
async function may(kind: 'personal' | 'household', verb: 'view' | 'edit', id: string) {
  const document = await db
    .selectFrom('documents')
    .select(['taxpayer_id', 'household_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (kind === 'personal') {
    const taxpayer = document?.taxpayer_id
    return !!taxpayer && can(`documents.personal.${verb}`, { taxpayer, id })
  }
  const household = document?.household_id
  return !!household && can(`documents.household.${verb}`, { household, id })
}

export const personalDocuments: FileOwner = {
  mayView: (id) => may('personal', 'view', id),
  mayChange: (id) => may('personal', 'edit', id),
}

export const householdDocuments: FileOwner = {
  mayView: (id) => may('household', 'view', id),
  mayChange: (id) => may('household', 'edit', id),
}
```

File `src/modules/documents/documents.ts`:

```ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, requireUser, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { grantsToMe, removeRecordGrants, type Giving, type RecordRef } from '@/modules/access/grants'
import { isId } from '@/modules/access/requests'
import { cleanText } from '@/modules/access/username'
import { isDay, settingsOf, today } from '@/modules/books/today'
import { removeFilesOf } from '@/modules/files/files'
import { sql, type Transaction } from 'kysely'
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { kinds, labelOf } from './kinds'

/** Whose documents: those of a taxpayer or those of a household. */
export type Side = { taxpayer: string } | { household: string }
/** `error` is `denied`, or `invalid` with the name of the field. A new document's answer has its id. */
export type Answer = { ok: true; id?: string } | { ok: false; error: 'denied' | 'invalid'; field?: string }
/** As they were typed. */
export type Fields = Record<'kind' | 'name' | 'number' | 'issuedOn' | 'expiresOn' | 'notes', string> & { old: boolean }

const denied = { ok: false, error: 'denied' } as const

const kindOf = (side: Side) => ('taxpayer' in side ? 'documents.personal' : 'documents.household')
const may = (verb: 'view' | 'create' | 'edit' | 'delete', side: Side & { id?: string }) =>
  can(`${kindOf(side)}.${verb}`, side)

/** Read as text: `pg` would make a date a time in the server's zone. */
const issuedOn = sql<string | null>`issued_on::text`
const expiresOn = sql<string | null>`expires_on::text`

/** Every document with whose it is, for this file only: it asks for no permission. */
const stored = () =>
  db
    .selectFrom('documents')
    .leftJoin('taxpayers', 'taxpayers.id', 'documents.taxpayer_id')
    .innerJoin('households', (join) =>
      join.on('households.id', '=', (eb) => eb.fn.coalesce('taxpayers.household_id', 'documents.household_id'))
    )
    .select(['documents.id', 'documents.taxpayer_id', 'documents.household_id', 'documents.kind', 'documents.name'])
    .select(['number', 'notes', 'is_old as old', issuedOn.as('issuedOn'), expiresOn.as('expiresOn')])
    .select((eb) => ['country', eb.fn.coalesce('taxpayers.name', 'households.name').as('whose')])

/** Tells of a document from 60 days before its last day, and that it is over from the day after it. */
export function reminderOf(expiresOn: string | null, today: string) {
  const ahead = new Date(`${today}T00:00:00Z`)
  ahead.setUTCDate(ahead.getUTCDate() + 60)
  if (!expiresOn || expiresOn > ahead.toISOString().slice(0, 10)) return null
  return expiresOn < today ? 'ranOut' : 'runsOut'
}

type Row = Awaited<ReturnType<ReturnType<typeof stored>['execute']>>[number]

function asDocument({ taxpayer_id, household_id, country, ...row }: Row) {
  const { zone } = settingsOf(country)
  // The table keeps exactly one of the two.
  const side: Side = taxpayer_id !== null ? { taxpayer: taxpayer_id } : { household: household_id! }
  return { ...row, side, zone, reminder: row.old ? null : reminderOf(row.expiresOn, today(zone)) }
}

export type Document = ReturnType<typeof asDocument>

/** What the check is asked about a document. */
const resourceOf = ({ side, id }: Document) => ({ ...side, id })

/** A document whether the signed-in user may see it or not; null when there is none. Whoever calls it asks what they may. */
export async function storedDocument(id: string) {
  const row = isId(id) ? await stored().where('documents.id', '=', id).executeTakeFirst() : undefined
  return row ? asDocument(row) : null
}

/** A document with what the signed-in user may do; null when they may not see it. */
export async function documentOf(id: string) {
  const document = await storedDocument(id)
  if (!document || !(await may('view', resourceOf(document)))) return null
  return {
    ...document,
    mayEdit: await may('edit', resourceOf(document)),
    mayDelete: await may('delete', resourceOf(document)),
  }
}

/** The document as a record that access is given to. */
export async function recordOf(document: Document): Promise<RecordRef> {
  return { kind: kindOf(document.side), id: document.id, label: labelOf(await getTranslations('documents'), document) }
}

/** Whose the document is, as the grants take it. */
export const givingOf = ({ side }: Document): Giving => ('taxpayer' in side ? side.taxpayer : side)

/** Whether the signed-in user may add a document. Its scan is added on its page, so they must see and change it too. */
export async function mayAdd(side: Side) {
  return (await may('create', side)) && (await may('view', side)) && (await may('edit', side))
}

/** The name of a taxpayer or a household that the signed-in user may add documents to, or null. */
export async function nameToAddTo(side: Side) {
  if (!(await mayAdd(side))) return null
  const found =
    'taxpayer' in side
      ? await db.selectFrom('taxpayers').select('name').where('id', '=', side.taxpayer).executeTakeFirst()
      : await db.selectFrom('households').select('name').where('id', '=', side.household).executeTakeFirst()
  return found?.name ?? null
}

const place = (kind: string) => (kinds as readonly string[]).indexOf(kind)

/** The documents the signed-in user may see: old ones last, then by kind, then the newest first. */
export async function documentsOf(side: Side): Promise<Document[]> {
  const rows = await stored()
    .where((eb) =>
      'taxpayer' in side
        ? eb('documents.taxpayer_id', '=', side.taxpayer)
        : eb('documents.household_id', '=', side.household)
    )
    .orderBy('is_old')
    .orderBy('issued_on', (order) => order.desc().nullsLast())
    .orderBy('documents.created_at', 'desc')
    .execute()
  const seen = await filterAllowed(`${kindOf(side)}.view`, rows.map(asDocument), resourceOf)
  return seen.sort((a, b) => Number(a.old) - Number(b.old) || place(a.kind) - place(b.kind))
}

export type Part = { side: Side; name: string; documents: Document[]; mayAdd: boolean }

/** What `/documents` shows the signed-in user. */
export async function documentParts() {
  const { id, householdId } = await requireUser()
  const given = await grantsToMe()
  const partOf = async (side: Side, name: string): Promise<Part> => ({
    side,
    name,
    documents: await documentsOf(side),
    mayAdd: await mayAdd(side),
  })

  const { name } = await db
    .selectFrom('households')
    .select('name')
    .where('id', '=', householdId)
    .executeTakeFirstOrThrow()
  const ids = given.flatMap(({ taxpayer }) => (taxpayer ? [taxpayer.id] : []))
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'keeper_user_id', 'is_self'])
    .where((where) =>
      where.or([
        where('household_id', '=', householdId),
        where('keeper_user_id', '=', id),
        ...(ids.length > 0 ? [where('id', 'in', ids)] : []),
      ])
    )
    .orderBy((order) => order('keeper_user_id', '=', id), 'desc')
    .orderBy('name')
    .orderBy('id')
    .execute()
  const others = new Map(given.flatMap(({ household }) => (household ? [[household.id, household.name]] : [])))
  others.delete(householdId)

  const ofTaxpayers = await Promise.all(taxpayers.map((taxpayer) => partOf({ taxpayer: taxpayer.id }, taxpayer.name)))
  const ofOthers = await Promise.all([...others].map(([household, name]) => partOf({ household }, name)))
  return {
    ofHousehold: await partOf({ household: householdId }, name),
    ofTaxpayers: ofTaxpayers.filter(({ documents, mayAdd }) => documents.length > 0 || mayAdd),
    ofOthers: ofOthers.filter(({ documents }) => documents.length > 0),
    hasOwnRecord: taxpayers.some(({ keeper_user_id, is_self }) => keeper_user_id === id && is_self),
  }
}

/** Of how many documents the signed-in user is reminded: a person's keeper, and every user of a household for its own. */
export async function runningOut() {
  const { id, householdId } = await requireUser()
  const rows = await stored()
    .where((where) => where.or([where('keeper_user_id', '=', id), where('documents.household_id', '=', householdId)]))
    .where('is_old', '=', false)
    .where('expires_on', 'is not', null)
    .execute()
  return rows.map(asDocument).filter(({ reminder }) => reminder !== null).length
}

/** The values to store, or the name of the first field that breaks its rule. */
function checked(fields: Fields) {
  const [name, number, issued_on, expires_on, notes] = (
    ['name', 'number', 'issuedOn', 'expiresOn', 'notes'] as const
  ).map((field) => cleanText(fields[field]) || null)
  const tooLong = (text: string | null, most: number) => text !== null && [...text].length > most

  if (place(fields.kind) < 0) return 'kind'
  if (tooLong(name, 100) || (fields.kind === 'other' && !name)) return 'name'
  if (tooLong(number, 100)) return 'number'
  if (issued_on && !isDay(issued_on)) return 'issuedOn'
  if (expires_on && (!isDay(expires_on) || (issued_on && issued_on > expires_on))) return 'expiresOn'
  if (tooLong(notes, 1000)) return 'notes'
  return { kind: fields.kind, name, number, issued_on, expires_on, notes, is_old: fields.old }
}

const invalid = (field: string) => ({ ok: false, error: 'invalid', field }) as const

type Logged = { id: string; kind: string; taxpayer_id: string | null; household_id: string | null }
/** Never with a name or a number. */
const log = (trx: Transaction<DB>, kind: `document_${'added' | 'changed' | 'removed'}`, user: User, row: Logged) =>
  writeEvent(trx, {
    kind,
    actor: user.id,
    detail: {
      document: row.id,
      ...(row.taxpayer_id !== null ? { taxpayer: row.taxpayer_id } : { household: row.household_id }),
      kind: row.kind,
    },
  })
const logged = ['id', 'kind', 'taxpayer_id', 'household_id'] as const

/** Holds the document until the transaction ends; false when somebody has removed it. */
const lock = async (trx: Transaction<DB>, id: string) =>
  (await trx.selectFrom('documents').select('id').where('id', '=', id).forUpdate().executeTakeFirst()) !== undefined

export async function addDocument(side: Side, fields: Fields): Promise<Answer> {
  const user = await requireUser()
  if (!(await mayAdd(side))) return denied
  const values = checked(fields)
  if (typeof values === 'string') return invalid(values)

  return db.transaction().execute(async (trx) => {
    const row = await trx
      .insertInto('documents')
      .values({
        ...values,
        ...('taxpayer' in side ? { taxpayer_id: side.taxpayer } : { household_id: side.household }),
        added_by: user.id,
      })
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_added', user, row)
    return { ok: true, id: row.id }
  })
}

/** Changes what is known of a document. Whose it is stays as it is. */
export async function changeDocument(id: string, fields: Fields): Promise<Answer> {
  const user = await requireUser()
  const document = await storedDocument(id)
  if (!document || !(await may('edit', resourceOf(document)))) return denied
  const values = checked(fields)
  if (typeof values === 'string') return invalid(values)

  return db.transaction().execute(async (trx) => {
    if (!(await lock(trx, document.id))) return denied
    const row = await trx
      .updateTable('documents')
      .set(values)
      .where('id', '=', document.id)
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_changed', user, row)
    return { ok: true }
  })
}

/** Removes a document with its files and the access given to it. */
export async function removeDocument(id: string): Promise<Answer> {
  const user = await requireUser()
  const document = await storedDocument(id)
  if (!document || !(await may('delete', resourceOf(document)))) return denied

  const kind = kindOf(document.side)
  const clearDisk = await db.transaction().execute(async (trx) => {
    if (!(await lock(trx, document.id))) return null
    await removeRecordGrants(kind, document.id, user, trx)
    const clearDisk = await removeFilesOf(kind, document.id, user, trx)
    const row = await trx
      .deleteFrom('documents')
      .where('id', '=', document.id)
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_removed', user, row)
    return clearDisk
  })
  if (!clearDisk) return denied
  await clearDisk()
  return { ok: true }
}

/**
 * Whether a document to which access has just been given is still there. When it was removed meanwhile, the grants go too:
 * nobody could take them back, and they would keep the household from ever being deleted.
 */
export async function keepsGrants(document: Document): Promise<boolean> {
  const user = await requireUser()
  return db.transaction().execute(async (trx) => {
    if (await lock(trx, document.id)) return true
    await removeRecordGrants(kindOf(document.side), document.id, user, trx)
    return false
  })
}
```

File `src/modules/documents/actions.ts`:

```ts
'use server'

import { requireUser } from '@/modules/access/check'
import { giveAccess, takeBack, type Result } from '@/modules/access/grants'
import { guarded } from '@/modules/access/guard'
import { revalidatePath } from 'next/cache'
import type { Answer } from './documents'
import * as documents from './documents'

// Each action reads its form and leaves every decision to the functions it calls.

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Makes the page and the bars above it anew, unless the answer is a refusal. */
function shown<T extends { ok: boolean }>(answer: T): T {
  if (answer.ok) revalidatePath('/', 'layout')
  return answer
}

/** Changes the document of the form, or adds one to its taxpayer or household. */
export async function saveDocument(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const fields = {
      kind: text(form, 'kind'),
      name: text(form, 'name'),
      number: text(form, 'number'),
      issuedOn: text(form, 'issuedOn'),
      expiresOn: text(form, 'expiresOn'),
      notes: text(form, 'notes'),
      old: form.has('old'),
    }
    if (form.has('document')) return shown(await documents.changeDocument(text(form, 'document'), fields))
    const side = form.has('taxpayer') ? { taxpayer: text(form, 'taxpayer') } : { household: text(form, 'household') }
    return shown(await documents.addDocument(side, fields))
  })
}

export async function removeDocument(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await documents.removeDocument(text(form, 'document'))))
}

/** Whose the document is comes from what is stored, never from the form. */
export async function giveDocumentAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const document = await documents.storedDocument(text(form, 'document'))
    if (!document) return { ok: false, error: 'denied' }
    const answer = await giveAccess({
      toUsername: text(form, 'toUsername'),
      taxpayer: documents.givingOf(document),
      record: await documents.recordOf(document),
      actions: form.getAll('action').map(String),
      endsOn: text(form, 'endsOn'),
    })
    if (answer.ok && !(await documents.keepsGrants(document))) return { ok: false, error: 'denied' }
    return shown(answer)
  })
}

export async function takeBackDocumentGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const document = await documents.storedDocument(text(form, 'document'))
    if (!document) return { ok: false, error: 'denied' }
    return shown(await takeBack(text(form, 'grantId'), await documents.recordOf(document)))
  })
}
```

File `src/modules/documents/test-support.ts`:

```ts
// Only for tests, like the one of `access`, which stands in for Next.js.
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import type { Documents } from '@/db/types'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser } from '@/modules/access/test-support'
import { today } from '@/modules/books/today'
import type { Insertable } from 'kysely'
import type { Fields, Side } from './documents'

/** Two households: `keeper` and `member` in one, with the keeper's own taxpayer, and `stranger` in the other. */
export async function twoHouseholds() {
  await resetDatabase()
  newBrowser()
  const household = await addHousehold()
  const elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
  const users = {
    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh' }),
    member: await addUser(household, { username: 'siti', display_name: 'Siti Contoh' }),
    stranger: await addUser(elsewhere, { username: 'joko', display_name: 'Joko Contoh' }),
  }
  const taxpayer = await addTaxpayerOf(users.keeper, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  return { household, elsewhere, users, taxpayer }
}

/** The day so many days from today in Jakarta, where the invented households live. */
export function dayFromNow(days: number) {
  const day = new Date(`${today('Asia/Jakarta')}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/** Stores a document as it is, without asking who may add it. */
export async function putDocument(side: Side, added_by: string, more: Partial<Insertable<Documents>> = {}) {
  const whose = 'taxpayer' in side ? { taxpayer_id: side.taxpayer } : { household_id: side.household }
  const document = { ...whose, kind: 'passport', added_by, ...more }
  return (await db.insertInto('documents').values(document).returning('id').executeTakeFirstOrThrow()).id
}

/** Gives access to one document, or to everything under a taxpayer, without asking who may. */
export function open(side: Side, id: string | null, given_by: string, to_user_id: string, actions: string[]) {
  const [whose, record_kind] =
    'taxpayer' in side
      ? [{ taxpayer_id: side.taxpayer }, 'documents.personal']
      : [{ household_id: side.household }, 'documents.household']
  return addGrant({ to_user_id, given_by, ...whose, ...(id && { record_kind, record_id: id }) }, actions)
}

export const fieldsOf = (more: Partial<Fields> = {}): Fields => ({
  kind: 'identity_card',
  name: '',
  number: '',
  issuedOn: '',
  expiresOn: '',
  notes: '',
  old: false,
  ...more,
})
```

File `src/modules/documents/documents.test.ts`:

```ts
import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { signInAs } from '@/modules/access/test-support'
import { addFile } from '@/modules/files/files'
import { owners } from '@/modules/files/owners'
import { remove } from '@/modules/files/store'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  addDocument,
  changeDocument,
  documentOf,
  documentsOf,
  mayAdd,
  reminderOf,
  removeDocument,
  runningOut,
  type Fields,
  type Side,
} from './documents'
import { dayFromNow, fieldsOf, open, putDocument, twoHouseholds } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))
vi.mock('@/modules/access/events', { spy: true })
vi.mock('@/modules/files/store', { spy: true })

const denied = { ok: false, error: 'denied' }
const done = { ok: true }

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string
let folder: string

beforeEach(async () => {
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-documents-test-'))
  vi.stubEnv('FILES_DIR', folder)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.mocked(writeEvent).mockReset()
  vi.mocked(remove).mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

const as = (who: keyof typeof users) => signInAs(users[who])
const ofPerson = (): Side => ({ taxpayer })
const ofHousehold = (): Side => ({ household })
const rows = () => db.selectFrom('documents').selectAll().orderBy('created_at').execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
const kindsOfEvents = async () => (await events()).map(({ kind }) => kind)
const onDisk = async () => (await readdir(folder, { recursive: true })).filter((name) => name.includes('/'))
const pdf = () => new File(['%PDF-1.7 invented'], 'paspor.pdf')

/** What the signed-in user can do with a document: see it, change it, remove it. */
async function rights(id: string) {
  const document = await documentOf(id)
  return document && [document.mayEdit, document.mayDelete]
}

describe('who sees and does what', () => {
  test('a personal document is its keeper’s alone', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    await as('keeper')
    expect(await rights(id)).toEqual([true, true])
    expect(await documentsOf(ofPerson())).toHaveLength(1)
    expect(await mayAdd(ofPerson())).toBe(true)
    for (const who of ['member', 'stranger'] as const) {
      await as(who)
      expect(await rights(id)).toBeNull()
      expect(await documentsOf(ofPerson())).toEqual([])
      expect(await mayAdd(ofPerson())).toBe(false)
      expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
      expect(await changeDocument(id, fieldsOf())).toEqual(denied)
      expect(await removeDocument(id)).toEqual(denied)
    }
    expect(await rows()).toMatchObject([{ id, kind: 'passport' }])
    expect(await events()).toEqual([])
  })

  test('a document of a household belongs to every user of it, and to nobody outside', async () => {
    const id = await putDocument(ofHousehold(), users.keeper)
    for (const who of ['keeper', 'member'] as const) {
      await as(who)
      expect(await rights(id)).toEqual([true, true])
      expect(await mayAdd(ofHousehold())).toBe(true)
    }
    await as('stranger')
    expect(await rights(id)).toBeNull()
    expect(await documentsOf(ofHousehold())).toEqual([])
    expect(await addDocument(ofHousehold(), fieldsOf())).toEqual(denied)
    expect(await changeDocument(id, fieldsOf())).toEqual(denied)
    expect(await removeDocument(id)).toEqual(denied)
  })

  test('access to one document opens that one, for what it lists', async () => {
    for (const [side, kind] of [
      [ofPerson(), 'personal'],
      [ofHousehold(), 'household'],
    ] as const) {
      const [one, other] = [await putDocument(side, users.keeper), await putDocument(side, users.keeper)]
      await open(side, one, users.keeper, users.stranger, [`documents.${kind}.view`])
      await as('stranger')
      expect(await rights(one)).toEqual([false, false])
      expect(await rights(other)).toBeNull()
      expect((await documentsOf(side)).map(({ id }) => id)).toEqual([one])
      expect(await mayAdd(side)).toBe(false)
      expect(await changeDocument(one, fieldsOf())).toEqual(denied)
      expect(await removeDocument(one)).toEqual(denied)

      await open(side, one, users.keeper, users.stranger, [`documents.${kind}.edit`, `documents.${kind}.delete`])
      expect(await rights(one)).toEqual([true, true])
      expect(await changeDocument(one, fieldsOf({ number: 'A 1' }))).toEqual(done)
      expect(await removeDocument(one)).toEqual(done)
    }
  })

  test('access to everything under the taxpayer opens documents only when it lists them', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    const books = await db.selectFrom('access_actions').select('name').where('name', 'like', 'books.%').execute()
    await open(
      ofPerson(),
      null,
      users.keeper,
      users.stranger,
      books.map(({ name }) => name)
    )
    await as('stranger')
    expect(await rights(id)).toBeNull()
    await open(ofPerson(), null, users.keeper, users.stranger, ['documents.personal.view'])
    expect(await rights(id)).toEqual([false, false])
  })

  test('adding needs the rights to add, to see and to change', async () => {
    const [view, create, edit] = ['view', 'create', 'edit'].map((verb) => `documents.personal.${verb}`)
    for (const actions of [[create], [create, edit], [create, view], [view, edit]]) {
      await db.deleteFrom('access_grants').execute()
      await open(ofPerson(), null, users.keeper, users.member, actions)
      await as('member')
      expect(await mayAdd(ofPerson())).toBe(false)
      expect(await addDocument(ofPerson(), fieldsOf())).toEqual(denied)
    }
    await open(ofPerson(), null, users.keeper, users.member, [view, create, edit])
    expect(await addDocument(ofPerson(), fieldsOf())).toMatchObject(done)
  })

  test('the new keeper of a taxpayer sees its documents, and the one before no longer', async () => {
    const id = await putDocument(ofPerson(), users.keeper)
    await db.updateTable('taxpayers').set({ keeper_user_id: users.stranger, is_self: false }).execute()
    await as('stranger')
    expect(await rights(id)).toEqual([true, true])
    await as('keeper')
    expect(await rights(id)).toBeNull()
  })

  test('a malformed id and one that matches nothing are nothing', async () => {
    await as('keeper')
    for (const id of ['', 'x', randomUUID()]) {
      expect(await documentOf(id)).toBeNull()
      expect(await changeDocument(id, fieldsOf())).toEqual(denied)
      expect(await removeDocument(id)).toEqual(denied)
      expect(await addDocument({ taxpayer: id }, fieldsOf())).toEqual(denied)
      expect(await addDocument({ household: id }, fieldsOf())).toEqual(denied)
    }
  })
})

describe('the files of a document', () => {
  test('are seen by whoever sees it and changed by whoever changes it, under its own kind only', async () => {
    const person = await putDocument(ofPerson(), users.keeper)
    const shared = await putDocument(ofHousehold(), users.keeper)
    const { 'documents.personal': personal, 'documents.household': ofHome } = owners
    const answers = async (owner: typeof personal, id: string) => [await owner.mayView(id), await owner.mayChange(id)]

    await as('keeper')
    expect(await answers(personal, person)).toEqual([true, true])
    expect(await answers(ofHome, shared)).toEqual([true, true])
    for (const id of [shared, randomUUID()]) expect(await answers(personal, id)).toEqual([false, false])
    for (const id of [person, randomUUID()]) expect(await answers(ofHome, id)).toEqual([false, false])
    expect(await addFile('documents.personal', shared, pdf())).toEqual(denied)
    expect(await addFile('documents.household', person, pdf())).toEqual(denied)
    expect(await onDisk()).toEqual([])

    await as('member')
    expect(await answers(personal, person)).toEqual([false, false])
    expect(await answers(ofHome, shared)).toEqual([true, true])
    await open(ofPerson(), person, users.keeper, users.stranger, ['documents.personal.view'])
    await as('stranger')
    expect(await answers(personal, person)).toEqual([true, false])
    expect(await answers(ofHome, shared)).toEqual([false, false])
  })
})

describe('saving', () => {
  test('stores what was typed, trimmed, with an event that holds neither name nor number', async () => {
    await as('keeper')
    const typed = {
      kind: 'other',
      name: ' Kartu Contoh ',
      number: ' 12 34 ',
      issuedOn: '2024-02-29',
      expiresOn: '2024-02-29',
      notes: ' satu\ndua ',
      old: true,
    }
    const answer = await addDocument(ofPerson(), typed)
    const [{ id, created_at, issued_on, expires_on, ...row }] = await rows()
    expect(answer).toEqual({ ok: true, id })
    expect(created_at).toBeInstanceOf(Date)
    expect([issued_on, expires_on]).not.toContain(null)
    expect(row).toEqual({
      taxpayer_id: taxpayer,
      household_id: null,
      kind: 'other',
      name: 'Kartu Contoh',
      number: '12 34',
      notes: 'satu\ndua',
      is_old: true,
      added_by: users.keeper,
    })
    expect(await documentOf(id)).toMatchObject({
      issuedOn: '2024-02-29',
      expiresOn: '2024-02-29',
      whose: 'Budi Contoh',
    })

    expect(await changeDocument(id, fieldsOf({ name: '  ' }))).toEqual(done)
    expect(await rows()).toMatchObject([
      {
        kind: 'identity_card',
        name: null,
        number: null,
        issued_on: null,
        expires_on: null,
        notes: null,
        is_old: false,
      },
    ])
    expect(await events()).toEqual([
      { kind: 'document_added', actor_user_id: users.keeper, detail: { document: id, taxpayer, kind: 'other' } },
      {
        kind: 'document_changed',
        actor_user_id: users.keeper,
        detail: { document: id, taxpayer, kind: 'identity_card' },
      },
    ])

    await as('member')
    const shared = await addDocument(ofHousehold(), fieldsOf({ kind: 'household_register' }))
    expect((await events()).at(-1)).toEqual({
      kind: 'document_added',
      actor_user_id: users.member,
      detail: { document: shared.ok && shared.id, household, kind: 'household_register' },
    })
  })

  test.each<[string, Partial<Fields>]>([
    ['kind', { kind: '' }],
    ['kind', { kind: 'constructor' }],
    ['name', { name: 'x'.repeat(101) }],
    ['name', { kind: 'other' }],
    ['name', { kind: 'other', name: '  ' }],
    ['number', { number: 'x'.repeat(101) }],
    ['issuedOn', { issuedOn: '2026-02-30' }],
    ['issuedOn', { issuedOn: 'today' }],
    ['expiresOn', { expiresOn: '2026-13-01' }],
    ['expiresOn', { issuedOn: '2026-01-02', expiresOn: '2026-01-01' }],
    ['notes', { notes: 'x'.repeat(1001) }],
  ])('a wrong %s is named, and nothing is stored: %j', async (field, wrong) => {
    const id = await putDocument(ofPerson(), users.keeper)
    const before = await rows()
    await as('keeper')
    const refusal = { ok: false, error: 'invalid', field }
    expect(await addDocument(ofPerson(), fieldsOf(wrong))).toEqual(refusal)
    expect(await changeDocument(id, fieldsOf(wrong))).toEqual(refusal)
    expect(await rows()).toEqual(before)
    expect(await events()).toEqual([])
  })

  test('takes the longest texts, counted in characters', async () => {
    await as('keeper')
    const longest = { name: '😀'.repeat(100), number: '证'.repeat(100), notes: '😀'.repeat(1000) }
    expect(await addDocument(ofPerson(), fieldsOf(longest))).toMatchObject(done)
    expect(await rows()).toMatchObject([longest])
  })

  test('the table refuses what the rules forbid', async () => {
    const put = (more: object, side = ofPerson()) => putDocument(side, users.keeper, more)
    await expect(put({ kind: 'other' })).rejects.toThrow('"documents_other_named"')
    await expect(put({ household_id: household })).rejects.toThrow('"documents_one_side"')
    await expect(put({ taxpayer_id: null })).rejects.toThrow('"documents_one_side"')
    const dates = { issued_on: '2026-01-02', expires_on: '2026-01-01' }
    await expect(put(dates)).rejects.toThrow('"documents_issued_first"')
    for (const column of ['name', 'number', 'notes'])
      for (const text of ['', 'x'.repeat(1001)])
        await expect(put({ [column]: text })).rejects.toThrow('check constraint')
  })

  test('a household and a taxpayer with documents cannot be deleted', async () => {
    await putDocument(ofPerson(), users.keeper)
    await putDocument({ household: elsewhere }, users.keeper)
    await db.updateTable('users').set({ household_id: household }).execute()
    await expect(db.deleteFrom('taxpayers').execute()).rejects.toThrow('foreign key')
    await expect(db.deleteFrom('households').where('id', '=', elsewhere).execute()).rejects.toThrow('foreign key')
  })
})

test('lists the old ones last, then by kind, then the newest first, and those without a date last', async () => {
  const put = (name: string, more: object) => putDocument(ofPerson(), users.keeper, { name, ...more })
  await put('old', { kind: 'identity_card', is_old: true, issued_on: '2026-01-01' })
  await put('other', { kind: 'other', issued_on: '2026-01-01' })
  await put('undated', { kind: 'passport' })
  await put('earlier', { kind: 'passport', issued_on: '2020-01-01' })
  await put('later', { kind: 'passport', issued_on: '2025-01-01' })
  await put('card', { kind: 'identity_card' })
  await as('keeper')
  const names = (await documentsOf(ofPerson())).map(({ name }) => name)
  expect(names).toEqual(['card', 'later', 'earlier', 'undated', 'other', 'old'])
})

describe('the reminder', () => {
  test.each([
    ['2026-03-02', null],
    ['2026-03-01', 'runsOut'],
    ['2025-12-31', 'runsOut'],
    ['2025-12-30', 'ranOut'],
    [null, null],
  ])('a document until %s, on 2025-12-31: %s', (expiresOn, reminder) => {
    expect(reminderOf(expiresOn, '2025-12-31')).toBe(reminder)
  })

  test('counts from 60 days before the end, and on after it, but no old document', async () => {
    await as('keeper')
    const id = await putDocument(ofPerson(), users.keeper)
    const change = (values: object) => db.updateTable('documents').set(values).where('id', '=', id).execute()
    expect(await runningOut()).toBe(0)
    for (const [days, count] of [
      [61, 0],
      [60, 1],
      [0, 1],
      [-1, 1],
    ]) {
      await change({ expires_on: dayFromNow(days) })
      expect([days, await runningOut()]).toEqual([days, count])
    }
    await change({ is_old: true })
    expect(await runningOut()).toBe(0)
    expect(await documentOf(id)).toMatchObject({ reminder: null })
  })

  test('goes to the keeper and to the users of the household, and not to whoever was given access', async () => {
    const soon = { expires_on: dayFromNow(1) }
    const person = await putDocument(ofPerson(), users.keeper, soon)
    const shared = await putDocument(ofHousehold(), users.keeper, soon)
    await open(ofPerson(), person, users.keeper, users.stranger, ['documents.personal.view', 'documents.personal.edit'])
    await open(ofHousehold(), shared, users.keeper, users.stranger, ['documents.household.view'])
    const counts = []
    for (const who of ['keeper', 'member', 'stranger'] as const) {
      await as(who)
      counts.push(await runningOut())
    }
    expect(counts).toEqual([2, 1, 0])
  })

  test('goes by the day where the household is', async () => {
    // It is still 1 March in Jakarta, and 2 March has begun in Sydney.
    vi.useFakeTimers({ now: new Date('2026-03-01T13:00:00Z'), toFake: ['Date'] })
    try {
      await putDocument(ofPerson(), users.keeper, { expires_on: '2026-05-01' })
      await as('keeper')
      expect(await runningOut()).toBe(0)
      await db.updateTable('households').set({ country: 'AU' }).where('id', '=', household).execute()
      expect(await runningOut()).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('removing', () => {
  /** A document of the household with two files and access given to somebody outside. */
  async function whole() {
    await as('keeper')
    const id = await putDocument(ofHousehold(), users.keeper)
    for (let count = 0; count < 2; count++) expect(await addFile('documents.household', id, pdf())).toEqual(done)
    await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
    await db.deleteFrom('access_events').execute()
    return id
  }
  const left = async () => [
    (await rows()).length,
    (await db.selectFrom('files').select('id').execute()).length,
    (await db.selectFrom('access_grants').select('id').execute()).length,
    (await onDisk()).length,
  ]

  test('takes the document, its files and the access to it', async () => {
    const id = await whole()
    const other = await putDocument(ofHousehold(), users.keeper)
    await addFile('documents.household', other, pdf())
    await db.deleteFrom('access_events').execute()
    expect(await removeDocument(id)).toEqual(done)
    expect(await left()).toEqual([1, 1, 0, 1])
    expect(await kindsOfEvents()).toEqual(['grants_removed', 'file_removed', 'file_removed', 'document_removed'])
    expect((await events()).at(-1)).toEqual({
      kind: 'document_removed',
      actor_user_id: users.keeper,
      detail: { document: id, household, kind: 'passport' },
    })
    await as('stranger')
    expect(await can('documents.household.view', { household, id })).toBe(false)
  })

  test('leaves everything when it cannot be stored', async () => {
    const id = await whole()
    const write = vi.mocked(writeEvent).getMockImplementation()
    vi.mocked(writeEvent).mockImplementation(async (on, event) => {
      if (event.kind === 'document_removed') throw new Error('the database is away')
      return write?.(on, event)
    })
    await expect(removeDocument(id)).rejects.toThrow('the database is away')
    expect(await left()).toEqual([1, 2, 1, 2])
  })

  test('a disk that refuses is only logged, with the file’s id', async () => {
    const id = await whole()
    const files = (await db.selectFrom('files').select('id').execute()).map((file) => file.id)
    vi.mocked(remove).mockRejectedValue(new Error('the disk refuses'))
    expect(await removeDocument(id)).toEqual(done)
    expect(await left()).toEqual([0, 0, 0, 2])
    for (const file of files)
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining(file), expect.any(Error))
  })

  /** Runs both while the document is locked, so that each has asked for permission before either can write. */
  async function atOnce(id: string, one: () => Promise<unknown>, two: () => Promise<unknown>) {
    const locked = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const holding = db.transaction().execute(async (trx) => {
      await trx.selectFrom('documents').select('id').where('id', '=', id).forUpdate().execute()
      locked.resolve()
      await release.promise
    })
    await locked.promise
    const first = one()
    await waiting(1)
    const second = two()
    await waiting(2)
    release.resolve()
    await holding
    return Promise.all([first, second])
  }
  const waiting = (count: number) =>
    vi.waitFor(async () => {
      const { rows } = await sql`select from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
      expect(rows).toHaveLength(count)
    })

  test('of two who remove it at once one is refused, and there is one event', async () => {
    const id = await whole()
    const remove = () => removeDocument(id)
    const answers = await atOnce(id, remove, remove)
    expect(answers).toContainEqual(done)
    expect(answers).toContainEqual(denied)
    expect((await kindsOfEvents()).filter((kind) => kind === 'document_removed')).toHaveLength(1)
  })

  test('whoever saves it after it was removed is refused, without an event', async () => {
    const id = await whole()
    const answers = await atOnce(
      id,
      () => removeDocument(id),
      () => changeDocument(id, fieldsOf())
    )
    expect(answers).toEqual([done, denied])
    expect(await kindsOfEvents()).not.toContain('document_changed')
    expect(await rows()).toEqual([])
  })

  test('of two who change it at once the later stands, and both are in the log', async () => {
    const id = await whole()
    const save = (number: string) => () => changeDocument(id, fieldsOf({ number }))
    expect(await atOnce(id, save('1'), save('2'))).toEqual([done, done])
    expect(await rows()).toMatchObject([{ number: '2' }])
    expect(await kindsOfEvents()).toEqual(['document_changed', 'document_changed'])
  })
})
```

File `src/modules/documents/actions.test.ts`:

```ts
import { db } from '@/db/client'
import { giveAccess } from '@/modules/access/grants'
import { addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { giveDocumentAccess, removeDocument, saveDocument, takeBackDocumentGrant } from './actions'
import type { Side } from './documents'
import * as documents from './documents'
import { fieldsOf, putDocument, twoHouseholds } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))
vi.mock('@/modules/access/grants', { spy: true })

const denied = { ok: false, error: 'denied' }
const done = { ok: true }

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  vi.mocked(revalidatePath).mockClear()
  await signInAs(users.keeper)
})

function formOf(fields: Record<string, string>) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const { old: _, ...typed } = fieldsOf({ kind: 'passport', number: 'A 1' })
const rows = () =>
  db.selectFrom('documents').select(['id', 'taxpayer_id', 'household_id', 'number', 'is_old']).execute()
const grants = () =>
  db
    .selectFrom('access_grants')
    .select(['taxpayer_id', 'household_id', 'record_kind', 'record_id', 'record_label', 'taken_back_at', 'id'])
    .execute()
const give = (document: string, action: string, more: Record<string, string> = {}) =>
  giveDocumentAccess(null, formOf({ toUsername: 'joko', document, action, ...more }))

test('adds a document, changes it and removes it, and makes the pages and the bars anew each time', async () => {
  const added = await saveDocument(null, formOf({ ...typed, taxpayer, old: 'on' }))
  const [{ id, ...row }] = await rows()
  expect(added).toEqual({ ok: true, id })
  expect(row).toEqual({ taxpayer_id: taxpayer, household_id: null, number: 'A 1', is_old: true })
  // Whose it is stays as it is, whatever the form says.
  expect(await saveDocument(null, formOf({ ...typed, number: 'B 2', document: id, household }))).toEqual(done)
  expect(await rows()).toEqual([{ id, taxpayer_id: taxpayer, household_id: null, number: 'B 2', is_old: false }])
  expect(await removeDocument(null, formOf({ document: id }))).toEqual(done)
  expect(await rows()).toEqual([])
  expect(vi.mocked(revalidatePath).mock.calls).toEqual([
    ['/', 'layout'],
    ['/', 'layout'],
    ['/', 'layout'],
  ])
})

test('a refusal is an answer, and changes nothing', async () => {
  const wrong = formOf({ ...typed, issuedOn: 'x', household })
  expect(await saveDocument(null, wrong)).toEqual({ ok: false, error: 'invalid', field: 'issuedOn' })
  for (const action of [saveDocument, removeDocument, giveDocumentAccess, takeBackDocumentGrant])
    expect(await action(null, new FormData())).toEqual(denied)
  expect(await saveDocument(null, formOf({ ...typed, household: elsewhere }))).toEqual(denied)
  expect(await rows()).toEqual([])
  expect(revalidatePath).not.toHaveBeenCalled()
  newBrowser()
  for (const action of [saveDocument, removeDocument, giveDocumentAccess, takeBackDocumentGrant])
    await expect(action(null, formOf({ ...typed, household }))).rejects.toThrow('redirect to /sign-in')
})

test.each([
  ['a person', 'personal'],
  ['a household', 'household'],
])('gives access to a document of %s and takes it back', async (_, kind) => {
  const side: Side = kind === 'personal' ? { taxpayer } : { household }
  const id = await putDocument(side, users.keeper, { name: 'Lama' })
  expect(await give(id, `documents.${kind}.view`)).toEqual(done)
  const [{ id: grantId, ...grant }] = await grants()
  expect(grant).toEqual({
    taxpayer_id: kind === 'personal' ? taxpayer : null,
    household_id: kind === 'personal' ? null : household,
    record_kind: `documents.${kind}`,
    record_id: id,
    record_label: 'Passport · Lama',
    taken_back_at: null,
  })
  const other = await putDocument(side, users.keeper)
  expect(await takeBackDocumentGrant(null, formOf({ document: other, grantId }))).toEqual(denied)
  expect(await takeBackDocumentGrant(null, formOf({ document: id, grantId }))).toEqual(done)
  expect((await grants())[0].taken_back_at).not.toBeNull()
})

test('nobody gives access to a document of somebody else, whatever the form says', async () => {
  const theirs = await putDocument({ taxpayer }, users.keeper)
  const shared = await putDocument({ household }, users.keeper)
  // The member keeps a taxpayer too, and the stranger has a household.
  const own = await addTaxpayerOf(users.member, household)
  await signInAs(users.member)
  expect(await give(theirs, 'documents.personal.view', { taxpayer: own })).toEqual(denied)
  await signInAs(users.stranger)
  expect(await give(shared, 'documents.household.view', { toUsername: 'siti', household: elsewhere })).toEqual(denied)
  for (const id of ['x', randomUUID()]) expect(await give(id, 'documents.personal.view')).toEqual(denied)
  expect(await grants()).toEqual([])
})

test('no access is left on a document that is removed while access is given, whichever comes first', async () => {
  const VIEW = 'documents.household.view'
  const { giveAccess: real } =
    await vi.importActual<typeof import('@/modules/access/grants')>('@/modules/access/grants')

  // Removed after the document was read and before the grant is stored.
  const first = await putDocument({ household }, users.keeper)
  vi.mocked(giveAccess).mockImplementationOnce(async (input) => {
    expect(await documents.removeDocument(first)).toEqual(done)
    return real(input)
  })
  expect(await give(first, VIEW)).toEqual(denied)
  expect(await grants()).toEqual([])

  // Removed after the grant is stored.
  const second = await putDocument({ household }, users.keeper)
  vi.mocked(giveAccess).mockImplementationOnce(async (input) => {
    const answer = await real(input)
    expect(await documents.removeDocument(second)).toEqual(done)
    return answer
  })
  expect(await give(second, VIEW)).toEqual(denied)
  expect(await grants()).toEqual([])

  const kept = await putDocument({ household }, users.keeper)
  expect(await give(kept, VIEW)).toEqual(done)
  expect(await documents.removeDocument(kept)).toEqual(done)
  expect(await grants()).toEqual([])
})
```

Patch `src/modules/files/owners.ts`:

```diff
diff --git a/src/modules/files/owners.ts b/src/modules/files/owners.ts
index 2dd1b4d..0643e26 100644
--- a/src/modules/files/owners.ts
+++ b/src/modules/files/owners.ts
@@ -1,3 +1,5 @@
+import { householdDocuments, personalDocuments } from '@/modules/documents/files-owner'
+
 export type FileOwner = {
   /** Whether the signed-in user may see the record. False for a record that does not exist. */
   mayView(recordId: string): Promise<boolean>
@@ -10,4 +12,7 @@ export type FileOwner = {
  * actions, and an object from a file of its own that does not import `files.ts`, or the two would load each other. It
  * loads the record itself and asks the permission check.
  */
-export const owners: Record<string, FileOwner> = {}
+export const owners: Record<string, FileOwner> = {
+  'documents.personal': personalDocuments,
+  'documents.household': householdDocuments,
+}
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run src/modules/documents/documents.test.ts
bash scripts/with-env.sh npx vitest run src/modules/documents/actions.test.ts src/modules/files
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `files-owner.ts`: answer for a household's document under the kind `personal` too, by reading `taxpayer_id ?? household_id` (documents, the files)
- `mayAdd`: ask `create` only (documents)
- `reminderOf`: 59 days in place of 60 (documents)
- `runningOut`: drop the condition on `is_old`; the filter on `reminder` still holds it back, so change `asDocument` as well (documents)
- `stored`: read the zone as `Asia/Jakarta` always (documents, the day where the household is)
- `checked`: compare `issued_on >= expires_on` (documents)
- `checked`: count with `text.length` (documents)
- `changeDocument`: drop the line that locks and answers `denied` (documents)
- `removeDocument`: call `clearDisk` inside the transaction, before the event (documents)
- `removeDocument`: drop `removeRecordGrants` (documents)
- `keepsGrants`: always answer true (actions)
- `log`: add the name to the detail (documents)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: documents of people and households (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 5: The pages, the entry and the bar

**Files:**
- Create: `src/modules/documents/components/document-form.tsx`
- Create: `src/modules/documents/components/remove-document-form.tsx`
- Create: `src/modules/documents/components/reminder-badge.tsx`
- Create: `src/app/(app)/documents/page.tsx`
- Create: `src/app/(app)/documents/new/page.tsx`
- Create: `src/app/(app)/documents/[document]/page.tsx`
- Test: `src/app/(app)/documents/documents.test.tsx`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `messages/en/common.json`
- Modify: `messages/id/common.json`
- Modify: `messages/zh/common.json`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1, 2, 4
- Model: standard
- Consumes: everything Task 4 produces; `mayGive(of, record)`, `grantsOf(of, record)` and `grantFormData(record)` as Task 2 left them; the namespace `documents` of the screen text from Task 1.
- Produces: `/documents`, `/documents/new`, `/documents/[document]`, the entry in the sidebar and the bar.

The document is removed after a question on the page itself and not in a dialog: a dialog gives the focus back to the button that opened it, and that one is gone with the page, so the focus would be lost. `PendingButton` passes it to the heading of the list instead (#31). Task 6 tests it in a browser.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `src/modules/documents/components/document-form.tsx`:

```tsx
'use client'

import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Textarea } from '@/components/catalyst/textarea'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, type FormEvent } from 'react'
import type { Answer, Document } from '../documents'
import { kinds } from '../kinds'

type Props = {
  action: (previous: Answer | null, form: FormData) => Promise<Answer>
  /** The document to change; or the taxpayer or the household to add one to. */
  hidden: { document: string } | { taxpayer: string } | { household: string }
  label: string
  document?: Pick<Document, 'kind' | 'name' | 'number' | 'issuedOn' | 'expiresOn' | 'notes' | 'old'>
}

/** Adds a document and goes on to its page, or changes one. */
export function DocumentForm({ action, hidden, label, document }: Props) {
  const t = useTranslations('documents')
  const access = useTranslations('access')
  const router = useRouter()
  const [answer, submit, pending] = useActionState(async (previous: Answer | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok && answer.id) router.push(`/documents/${answer.id}`)
    return answer
  }, null)
  // Sent from here, because React empties a form after each action it runs itself, and a refusal keeps what was typed.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refusal =
    answer && !answer.ok
      ? answer.field
        ? t('invalid', { field: t(`field.${answer.field}`) })
        : access('denied')
      : undefined

  return (
    <form action={submit} onSubmit={onSubmit} aria-label={label} className="max-w-md space-y-6">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field>
        <Label>{t('field.kind')}</Label>
        <Select name="kind" defaultValue={document?.kind}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(`kind.${kind}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field>
        <Label>{t('field.name')}</Label>
        <Input name="name" defaultValue={document?.name ?? ''} autoComplete="off" />
      </Field>
      <Field>
        <Label>{t('field.number')}</Label>
        <Input name="number" defaultValue={document?.number ?? ''} autoComplete="off" />
      </Field>
      <Field>
        <Label>{t('field.issuedOn')}</Label>
        <Input name="issuedOn" type="date" defaultValue={document?.issuedOn ?? ''} />
      </Field>
      <Field>
        <Label>{t('field.expiresOn')}</Label>
        <Input name="expiresOn" type="date" defaultValue={document?.expiresOn ?? ''} />
      </Field>
      <Field>
        <Label>{t('field.notes')}</Label>
        <Textarea name="notes" defaultValue={document?.notes ?? ''} />
      </Field>
      <CheckboxField>
        <Checkbox name="old" defaultChecked={document?.old} />
        <Label>{t('field.old')}</Label>
      </CheckboxField>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}
```

File `src/modules/documents/components/remove-document-form.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useActionState, useState } from 'react'
import type { Answer } from '../documents'

type Props = { action: (previous: Answer | null, form: FormData) => Promise<Answer>; document: string }

/**
 * Removes a document after asking once more, and goes back to the list. It asks on the page and not in a dialog: a dialog
 * gives the focus back to the button that opened it, which is gone with the page.
 */
export function RemoveDocumentForm({ action, document }: Props) {
  const t = useTranslations('documents')
  const files = useTranslations('files')
  const access = useTranslations('access')
  const router = useRouter()
  // Null until it was first asked: only then does the button take the focus back.
  const [asking, setAsking] = useState<boolean | null>(null)
  const [answer, submit, pending] = useActionState(async (previous: Answer | null, form: FormData) => {
    const answer = await action(previous, form)
    if (answer.ok) router.push('/documents')
    return answer
  }, null)

  if (!asking)
    return (
      <Button type="button" outline autoFocus={asking === false} onClick={() => setAsking(true)}>
        {t('remove')}
      </Button>
    )
  return (
    <div className="space-y-4">
      <Text role="alert">{t('removeSure')}</Text>
      <FormError text={answer && !answer.ok ? access('denied') : undefined} />
      <div className="flex gap-2">
        <Button type="button" outline autoFocus onClick={() => setAsking(false)}>
          {files('cancel')}
        </Button>
        {/* Without the other button: when that one takes this form away, the focus must not go to the heading. */}
        <form action={submit}>
          <input type="hidden" name="document" value={document} />
          <PendingButton color="red" pending={pending}>
            {t('remove')}
          </PendingButton>
        </form>
      </div>
    </div>
  )
}
```

File `src/modules/documents/components/reminder-badge.tsx`:

```tsx
import { Badge } from '@/components/catalyst/badge'
import { useTranslations } from 'next-intl'
import type { Document } from '../documents'

/** Marks a document that runs out soon, or has run out; nothing for any other. */
export function ReminderBadge({ document: { reminder, expiresOn } }: { document: Document }) {
  const t = useTranslations('documents')

  return (
    reminder &&
    expiresOn && <Badge color={reminder === 'ranOut' ? 'red' : 'amber'}>{t(reminder, { date: expiresOn })}</Badge>
  )
}
```

File `src/app/(app)/documents/page.tsx`:

```tsx
import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { ReminderBadge } from '@/modules/documents/components/reminder-badge'
import { documentParts, type Part } from '@/modules/documents/documents'
import { labelOf } from '@/modules/documents/kinds'
import { getTranslations } from 'next-intl/server'

/** The documents of one taxpayer or one household. */
async function Documents({ title, part }: { title: string; part: Part }) {
  const t = await getTranslations('documents')
  const { documents, mayAdd, side } = part

  return (
    <section aria-label={title} className="space-y-4">
      <Subheading>{title}</Subheading>
      {documents.length === 0 ? (
        <Text>{t('none')}</Text>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('field.kind')}</TableHeader>
              <TableHeader>{t('field.number')}</TableHeader>
              <TableHeader>{t('field.issuedOn')}</TableHeader>
              <TableHeader>{t('field.expiresOn')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {documents.map((document) => (
              <TableRow key={document.id}>
                <TableCell className="whitespace-normal">
                  <TextLink href={`/documents/${document.id}`}>{labelOf(t, document)}</TextLink>{' '}
                  {document.old && <Badge>{t('old')}</Badge>}
                  <ReminderBadge document={document} />
                </TableCell>
                <TableCell>{document.number}</TableCell>
                <TableCell>{document.issuedOn}</TableCell>
                <TableCell>{document.expiresOn}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {mayAdd && (
        <Text>
          <TextLink href={`/documents/new?${new URLSearchParams(side)}`} aria-label={`${t('add')}: ${title}`}>
            {t('add')}
          </TextLink>
        </Text>
      )}
    </section>
  )
}

export default async function DocumentsPage() {
  await requireUser()
  const { ofHousehold, ofTaxpayers, ofOthers, hasOwnRecord } = await documentParts()
  const t = await getTranslations('documents')
  const access = await getTranslations('access')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <Documents title={t('ofHousehold')} part={ofHousehold} />
        {!hasOwnRecord && (
          <Text>
            {t('noRecord')} <TextLink href="/households">{access('taxpayers.add')}</TextLink>
          </Text>
        )}
        {ofTaxpayers.map((part) => (
          <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} />
        ))}
        {ofOthers.length > 0 && (
          <section aria-label={access('grants.givenToYou')} className="space-y-6">
            <Subheading>{access('grants.givenToYou')}</Subheading>
            {ofOthers.map((part) => (
              <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} />
            ))}
          </section>
        )}
      </div>
    </>
  )
}
```

File `src/app/(app)/documents/new/page.tsx`:

```tsx
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { saveDocument } from '@/modules/documents/actions'
import { DocumentForm } from '@/modules/documents/components/document-form'
import { nameToAddTo } from '@/modules/documents/documents'
import { getTranslations } from 'next-intl/server'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function NewDocumentPage({ searchParams }: Props) {
  await requireUser()
  const { taxpayer, household } = await searchParams
  const side = taxpayer !== undefined ? { taxpayer: String(taxpayer) } : { household: String(household) }
  const name = await nameToAddTo(side)
  if (name === null) return <Denied />
  const t = await getTranslations('documents')

  return (
    <>
      <PageHeader title={`${t('add')}: ${name}`} />
      <div className="mt-8">
        <DocumentForm action={saveDocument} hidden={side} label={t('add')} />
      </div>
    </>
  )
}
```

File `src/app/(app)/documents/[document]/page.tsx`:

```tsx
import { Badge } from '@/components/catalyst/badge'
import { DescriptionDetails, DescriptionList, DescriptionTerm } from '@/components/catalyst/description-list'
import { Subheading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { FileList } from '@/components/ui/file-list'
import { GrantForm } from '@/components/ui/grant-form'
import { GrantList } from '@/components/ui/grant-list'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { grantFormData } from '@/modules/access/grant-form-data'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { giveDocumentAccess, removeDocument, saveDocument, takeBackDocumentGrant } from '@/modules/documents/actions'
import { DocumentForm } from '@/modules/documents/components/document-form'
import { ReminderBadge } from '@/modules/documents/components/reminder-badge'
import { RemoveDocumentForm } from '@/modules/documents/components/remove-document-form'
import { documentOf, givingOf, recordOf, type Document } from '@/modules/documents/documents'
import { deleteFile, uploadFile } from '@/modules/files/file-actions'
import { filesOf } from '@/modules/files/files'
import { getTranslations } from 'next-intl/server'
import { Fragment } from 'react'

/** Who else may use the document, for a user who gives access to it. */
async function Access({ document }: { document: Document }) {
  const record = await recordOf(document)
  // Whose it is comes from the stored document, which the grants cannot check.
  const of = givingOf(document)
  if (!(await mayGive(of, record))) return null
  const t = await getTranslations('access.grants')
  const grants = await grantsOf(of, record)
  const { users, groups } = await grantFormData(record)
  const hidden = { document: document.id }

  return (
    <section className="space-y-6">
      <Subheading>{t('title')}</Subheading>
      <GrantList grants={grants} action={takeBackDocumentGrant} hidden={hidden} />
      <Subheading>{t('give')}</Subheading>
      <GrantForm users={users} groups={groups} action={giveDocumentAccess} hidden={hidden} />
    </section>
  )
}

export default async function DocumentPage({ params }: { params: Promise<{ document: string }> }) {
  await requireUser()
  const document = await documentOf((await params).document)
  if (!document) return <Denied />

  const t = await getTranslations('documents')
  const { id, whose, number, issuedOn, expiresOn, notes, old, zone, mayEdit, mayDelete } = document
  const { kind, label } = await recordOf(document)
  const known = Object.entries({ number, issuedOn, expiresOn, notes }).filter(([, value]) => value !== null)

  return (
    <>
      <PageHeader title={`${label}: ${whose}`} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Text className="empty:hidden">
            {old && <Badge>{t('old')}</Badge>}
            <ReminderBadge document={document} />
          </Text>
          <DescriptionList>
            {known.map(([field, value]) => (
              <Fragment key={field}>
                <DescriptionTerm>{t(`field.${field}`)}</DescriptionTerm>
                <DescriptionDetails className="whitespace-pre-line">{value}</DescriptionDetails>
              </Fragment>
            ))}
          </DescriptionList>
        </section>
        {mayEdit && <DocumentForm action={saveDocument} hidden={{ document: id }} label={label} document={document} />}
        <FileList
          files={await filesOf(kind, id)}
          kind={kind}
          record={id}
          timeZone={zone}
          {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
        />
        {mayDelete && <RemoveDocumentForm action={removeDocument} document={id} />}
        <Access document={document} />
      </div>
    </>
  )
}
```

File `src/app/(app)/documents/documents.test.tsx`:

```tsx
import { Notices } from '@/app/(app)/@notices/notices'
import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { booksToEnter } from '@/modules/books/ledger'
import type { Side } from '@/modules/documents/documents'
import { dayFromNow, open, putDocument, twoHouseholds } from '@/modules/documents/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { beforeEach, expect, test, vi } from 'vitest'
import DocumentPage from './[document]/page'
import NewDocumentPage from './new/page'
import DocumentsPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

const DENIED = 'You do not have access.'
const NO_RECORD = 'first add yourself as a taxpayer'

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  await signInAs(users.keeper)
})

/** The page as text: some of its components are async, which `renderToStaticMarkup` cannot wait for. */
async function render(content: ReactNode) {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '')
}
const list = async () => render(await DocumentsPage())
const page = async (document: string) => render(await DocumentPage({ params: Promise.resolve({ document }) }))
const adding = async (address: Record<string, string>) =>
  render(await NewDocumentPage({ searchParams: Promise.resolve(address) }))
/** The headings, in their order. */
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map(([, text]) => text)
const ofPerson = (): Side => ({ taxpayer })
const ofHousehold = (): Side => ({ household })

test('the list has the household first, then the taxpayers, those the user keeps before the others', async () => {
  const theirs = await addTaxpayerOf(users.member, household, 'Ari Contoh')
  const hidden = await addTaxpayerOf(users.member, household, 'Rahasia Contoh')
  await putDocument({ taxpayer: hidden }, users.member, { name: 'Tersembunyi' })
  const shown = await putDocument({ taxpayer: theirs }, users.member, { name: 'Terbuka' })
  await putDocument({ taxpayer: theirs }, users.member, { name: 'Tertutup' })
  await open({ taxpayer: theirs }, shown, users.member, users.keeper, ['documents.personal.view'])
  const passport = { number: 'X 123', issued_on: '2020-01-02', expires_on: '2999-01-02' }
  const own = await putDocument(ofPerson(), users.keeper, passport)

  const html = await list()
  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Ari Contoh'])
  expect(html).toContain(`href="/documents/${own}">Passport</a>`)
  for (const text of ['X 123', '2020-01-02', '2999-01-02', 'No documents yet.']) expect(html).toContain(text)
  expect(html).toContain(`href="/documents/${shown}">Passport · Terbuka</a>`)
  for (const text of ['Tertutup', 'Tersembunyi', 'Rahasia', NO_RECORD]) expect(html).not.toContain(text)
  // Only where the user may add.
  expect(html.match(/href="\/documents\/new[^"]*"/g)).toEqual([
    `href="/documents/new?household=${household}"`,
    `href="/documents/new?taxpayer=${taxpayer}"`,
  ])
})

test('what another household opened stands apart, with its name', async () => {
  const theirs: Side = { household: elsewhere }
  const shown = await putDocument(theirs, users.stranger, { kind: 'household_register' })
  await putDocument(theirs, users.stranger, { name: 'Tertutup' })
  expect(await list()).not.toContain('Given to you')
  await open(theirs, shown, users.stranger, users.keeper, ['documents.household.view'])
  const html = await list()
  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Given to you', 'Rumah Jauh'])
  expect(html).toContain(`href="/documents/${shown}">Household register</a>`)
  expect(html).not.toContain('Tertutup')
  expect(html).not.toContain(`household=${elsewhere}`)
  // The page of the books reads the same grants and leaves this one out.
  expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
})

test('a user without a record of their own reads where to add it', async () => {
  await signInAs(users.member)
  // One they keep for somebody else does not count.
  await addTaxpayerOf(users.member, household, 'Ari Contoh')
  const html = await list()
  expect(html).toContain(NO_RECORD)
  expect(html).toContain('href="/households"')
})

test('marks what runs out soon, what has run out and what is old', async () => {
  const [soon, over] = [dayFromNow(60), dayFromNow(-1)]
  const ids = [
    await putDocument(ofPerson(), users.keeper, { expires_on: soon }),
    await putDocument(ofPerson(), users.keeper, { expires_on: over }),
    await putDocument(ofPerson(), users.keeper, { expires_on: over, is_old: true }),
    await putDocument(ofPerson(), users.keeper, { expires_on: dayFromNow(61) }),
  ]
  const html = await list()
  expect(html.match(/Runs out on [\d-]+/g)).toEqual([`Runs out on ${soon}`])
  expect(html.match(/Ran out on [\d-]+/g)).toEqual([`Ran out on ${over}`])
  expect(html.match(/>Old</g)).toHaveLength(1)
  const marks = ['Runs out on', 'Ran out on', '>Old<']
  const pages = await Promise.all(ids.map(page))
  expect(pages.map((html) => marks.filter((mark) => html.includes(mark)))).toEqual([
    ['Runs out on'],
    ['Ran out on'],
    ['>Old<'],
    [],
  ])
})

test('the page to add one is there for whoever may add, and for nobody else', async () => {
  const html = await adding({ taxpayer })
  expect(html).toContain('Add a document: Budi Contoh')
  expect(html).toContain(`name="taxpayer" value="${taxpayer}"`)
  expect(html.match(/<option/g)).toHaveLength(11)
  expect(await adding({ household })).toContain('Add a document: Rumah Contoh')
  const refused: Record<string, string>[] = [
    {},
    { taxpayer: 'x' },
    { household: elsewhere },
    { taxpayer: randomUUID() },
  ]
  for (const address of refused) expect(await adding(address)).toContain(DENIED)
  await open(ofPerson(), null, users.keeper, users.member, ['documents.personal.create', 'documents.personal.view'])
  await signInAs(users.member)
  expect(await adding({ taxpayer })).toContain(DENIED)
  expect(await list()).not.toContain('new?taxpayer=')
})

test('the page of a document shows what is known, and offers what the user may do', async () => {
  const known = { number: 'X 123', issued_on: '2020-01-02', notes: 'Di lemari' }
  const id = await putDocument(ofPerson(), users.keeper, known)
  const own = await page(id)
  for (const text of ['Passport: Budi Contoh', 'X 123', '2020-01-02', 'Di lemari', 'No files yet.', 'Give access'])
    expect(own).toContain(text)
  for (const control of ['type="file"', 'name="issuedOn"', 'Remove the document']) expect(own).toContain(control)
  expect(own).toContain('<option value="siti">Siti Contoh</option>')
  // The files are a form of their own, below the one of the document.
  expect(own.indexOf('type="file"')).toBeGreaterThan(own.indexOf('</form>'))

  await open(ofPerson(), id, users.keeper, users.stranger, ['documents.personal.view'])
  await signInAs(users.stranger)
  const seen = await page(id)
  expect(seen).toContain('X 123')
  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(seen).not.toContain(absent)
})

test('any user of the household gives access to its document, and nobody is suggested', async () => {
  const id = await putDocument(ofHousehold(), users.keeper)
  await signInAs(users.member)
  const html = await page(id)
  expect(html).toContain('Passport: Rumah Contoh')
  expect(html).toContain('No access given yet.')
  expect(html).not.toContain('<option value="budi"')
  await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
  expect(await page(id)).toContain('Joko Contoh')
})

test('what the user may not see, a malformed id and one that matches nothing are the same refusal', async () => {
  const id = await putDocument(ofPerson(), users.keeper)
  await signInAs(users.member)
  for (const document of [id, 'x', randomUUID()]) {
    const html = await page(document)
    expect(html).toContain(DENIED)
    expect(html).not.toContain('Budi')
  }
  newBrowser()
  for (const open of [list, () => page(id), () => adding({ household })])
    await expect(open()).rejects.toThrow('redirect to /sign-in')
})

test('the bar says how many run out, and stands after the others', async () => {
  const bars = async () => render(await Notices())
  expect(await bars()).not.toContain('/documents')
  await putDocument(ofPerson(), users.keeper, { expires_on: dayFromNow(30) })
  const html = await bars()
  expect(html).toContain('1 document is running out or out of date.')
  expect(html.indexOf('href="/documents"')).toBeGreaterThan(html.indexOf('href="/households/people"'))

  // Also when there is nothing else to tell.
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', users.member).execute()
  await db.updateTable('users').set({ successor_user_id: users.member }).where('id', '=', users.keeper).execute()
  expect((await bars()).match(/href="[^"]*"/g)).toEqual(['href="/documents"'])
})
```

Patch `src/app/(app)/@notices/notices.tsx`:

```diff
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
index 4a6efe8..bf3d0ea 100644
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -1,6 +1,7 @@
 import { NoticeBar } from '@/components/ui/notice-bar'
 import { lacksSuccessor } from '@/modules/access/people-data'
 import { openRequests } from '@/modules/access/requests'
+import { runningOut } from '@/modules/documents/documents'
 import { getTranslations } from 'next-intl/server'
 
 /** The bars above every page. A part that has something to tell adds its own here. */
@@ -10,7 +11,9 @@ export async function Notices() {
   const count = requests.filter(({ role }) => role === 'asked').length
   const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
   const isReminded = await lacksSuccessor()
-  if (!isToGo && count === 0 && !isReminded) return null
+  const documents = await getTranslations('documents')
+  const ending = await runningOut()
+  if (!isToGo && count === 0 && !isReminded && ending === 0) return null
 
   return (
     <div className="mb-8 space-y-2">
@@ -21,6 +24,7 @@ export async function Notices() {
       )}
       {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
       {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
+      {ending > 0 && <NoticeBar href="/documents">{documents('notice', { count: ending })}</NoticeBar>}
     </div>
   )
 }
```

Patch `src/app/(app)/layout.tsx`:

```diff
diff --git a/src/app/(app)/layout.tsx b/src/app/(app)/layout.tsx
index c4ee5f1..a3e65ea 100644
--- a/src/app/(app)/layout.tsx
+++ b/src/app/(app)/layout.tsx
@@ -19,6 +19,7 @@ export default async function AppLayout({ children, notices }: Props) {
         { href: '/households', label: t('nav.households') },
         { href: '/books', label: t('nav.books') },
         { href: '/assets', label: t('nav.assets') },
+        { href: '/documents', label: t('nav.documents') },
         { href: '/tax', label: t('nav.tax') },
         { href: '/assistant', label: t('nav.assistant') },
       ]}
```

Patch `messages/en/common.json`:

```diff
diff --git a/messages/en/common.json b/messages/en/common.json
index a4d90fb..38547ee 100644
--- a/messages/en/common.json
+++ b/messages/en/common.json
@@ -5,6 +5,7 @@
     "households": "Households",
     "books": "Books",
     "assets": "Assets",
+    "documents": "Documents",
     "tax": "Tax",
     "assistant": "Assistant",
     "open": "Open navigation",
```

Patch `messages/id/common.json`:

```diff
diff --git a/messages/id/common.json b/messages/id/common.json
index 0fe7219..1c0b413 100644
--- a/messages/id/common.json
+++ b/messages/id/common.json
@@ -5,6 +5,7 @@
     "households": "Rumah tangga",
     "books": "Pembukuan",
     "assets": "Aset",
+    "documents": "Dokumen",
     "tax": "Pajak",
     "assistant": "Asisten",
     "open": "Buka navigasi",
```

Patch `messages/zh/common.json`:

```diff
diff --git a/messages/zh/common.json b/messages/zh/common.json
index 4e402fa..9e25a7d 100644
--- a/messages/zh/common.json
+++ b/messages/zh/common.json
@@ -5,6 +5,7 @@
     "households": "家庭",
     "books": "账簿",
     "assets": "资产",
+    "documents": "证件",
     "tax": "税务",
     "assistant": "助手",
     "open": "打开导航",
```

Patch `tests/e2e/shell.spec.ts`:

```diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 105dc93..a97d551 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -12,12 +12,20 @@ test.beforeEach(async ({ page }) => {
 test('starts in Indonesian and follows the language a member picks', async ({ page }) => {
   await page.goto('/')
   await expect(page.locator('html')).toHaveAttribute('lang', 'id')
-  await expect(entries(page)).toHaveText(['Beranda', 'Rumah tangga', 'Pembukuan', 'Aset', 'Pajak', 'Asisten'])
+  await expect(entries(page)).toHaveText([
+    'Beranda',
+    'Rumah tangga',
+    'Pembukuan',
+    'Aset',
+    'Dokumen',
+    'Pajak',
+    'Asisten',
+  ])
   await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treasury')
 
   await page.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
   await expect(page.locator('html')).toHaveAttribute('lang', 'en')
-  await expect(entries(page)).toHaveText(['Home', 'Households', 'Books', 'Assets', 'Tax', 'Assistant'])
+  await expect(entries(page)).toHaveText(['Home', 'Households', 'Books', 'Assets', 'Documents', 'Tax', 'Assistant'])
 
   await page.reload()
   await expect(page.locator('html')).toHaveAttribute('lang', 'en')
```

- [ ] **Step 2: Run the checks**

```bash
bash scripts/with-env.sh npx vitest run "src/app/(app)/documents" "src/app/(app)/pages.test.ts" src/i18n
npm run typecheck
npm run lint
npm run test:e2e -- shell.spec.ts
```

Expected: every test passes, the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `notices.tsx`: leave `ending` out of the line that returns null (the bar, when there is nothing else to tell)
- `[document]/page.tsx`: pass the two file actions to everybody (the page of a document)
- `documentParts` used without the filter on `mayAdd` and the number of documents (the list) — break it in `src/modules/documents/documents.ts` and put it back
- `page.tsx`: show `noRecord` never (a user without a record)
- `new/page.tsx`: do not return `Denied` when the name is null, but show an empty one (the page to add one)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the pages of the documents and the bar for those that run out (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

### Task 6: The browser tests and the conventions

**Files:**
- Test: `tests/e2e/documents.spec.ts`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: 5
- Model: standard
- Consumes: the pages from Task 5.
- Produces: nothing another task uses.

These are also the first browser tests of #7's `FileList`. Should #19 land first with its own, both stay.

- [ ] **Step 1: Take the code over**

`python3 <take.py> <brief>` in the worktree writes the files and applies the patches below.

File `tests/e2e/documents.spec.ts`:

```ts
import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

const MB = 1024 * 1024

/** A file of that size whose first bytes are those of a JPEG photograph or a PDF. */
function sample(name: string, size = 1000) {
  const buffer = Buffer.alloc(size)
  const isPhoto = name.endsWith('.jpg')
  buffer.write(isPhoto ? '\xff\xd8\xff\xe0' : '%PDF-1.7', 'latin1')
  return { name, mimeType: isPhoto ? 'image/jpeg' : 'application/pdf', buffer }
}

/** The day so many days from today in Jakarta, where the invented household lives. */
const dayFromNow = (days: number) => new Date(Date.now() + (days * 24 + 7) * 3_600_000).toISOString().slice(0, 10)

/** Adds a document to the household of the user and leaves the browser on its page. */
async function addToHousehold(page: Page, number: string) {
  await page.goto('/documents')
  await page.getByRole('link', { name: 'Tambah dokumen: Dokumen rumah tangga' }).click()
  const form = page.getByRole('form', { name: 'Tambah dokumen' })
  await form.getByLabel('Jenis').selectOption({ label: 'KK' })
  await form.getByLabel('Nomor').fill(number)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('KK: Rumah Contoh')
}

const files = (page: Page) => page.getByRole('region', { name: 'Berkas' })
const addFiles = (page: Page, ...samples: ReturnType<typeof sample>[]) =>
  page.locator('input[type=file]').setInputFiles(samples)

test('a user keeps an identity card with its photograph and is reminded of it until it is marked as old', async ({
  page,
}) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/documents')
  await expect(page.getByText('Untuk menyimpan dokumen pribadi Anda')).toBeVisible()
  await page.getByRole('link', { name: 'Tambah wajib pajak' }).click()
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('checkbox').click()
  await add.getByRole('button').click()
  await expect(page.getByRole('link', { name: 'Akses: Budi Contoh' })).toBeVisible()

  await page.getByRole('navigation').getByRole('link', { name: 'Dokumen' }).click()
  await expect(page.getByText('Untuk menyimpan dokumen pribadi Anda')).toHaveCount(0)
  await page.getByRole('link', { name: 'Tambah dokumen: Budi Contoh' }).click()
  const form = page.getByRole('form', { name: 'Tambah dokumen' })
  await form.getByLabel('Jenis').selectOption({ label: 'KTP' })
  await form.getByLabel('Nomor').fill('00 11 22')
  await form.getByLabel('Tanggal terbit').fill('2999-01-01')
  await form.getByLabel('Berlaku sampai').fill(dayFromNow(30))
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Isian tidak sah: Berlaku sampai.')).toBeVisible()
  await expect(form.getByLabel('Nomor')).toHaveValue('00 11 22')
  await form.getByLabel('Tanggal terbit').fill('2020-01-01')
  await form.getByRole('button', { name: 'Simpan' }).click()

  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('KTP: Budi Contoh')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const bar = page.getByRole('link', { name: '1 dokumen akan atau sudah berakhir.' })
  await expect(bar).toBeVisible()
  await addFiles(page, sample('ktp.jpg'))
  await expect(files(page).getByRole('link', { name: 'ktp.jpg', exact: true })).toBeVisible()

  await page.getByRole('checkbox', { name: 'Dokumen lama, tidak perlu diingatkan' }).click()
  await page.getByRole('button', { name: 'Simpan' }).first().click()
  await expect(bar).toHaveCount(0)
  await expect(page.getByText('Lama', { exact: true })).toBeVisible()
})

test('a document of the household is opened by another of its users, and leaves the list when it is removed', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  await setUpAndSignIn(page, user)
  await addToHousehold(page, '33 44')

  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, await createUser({ household: user.household }))
  await theirs.goto('/documents')
  await theirs.getByRole('link', { name: 'KK', exact: true }).click()
  await expect(theirs.getByRole('definition').filter({ hasText: '33 44' })).toBeVisible()

  const remove = theirs.getByRole('button', { name: 'Hapus dokumen' })
  const cancel = theirs.getByRole('button', { name: 'Batal' })
  await remove.press('Enter')
  await expect(theirs.getByText('Ini tidak dapat dibatalkan.')).toBeVisible()
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  await expect(cancel).toHaveCount(0)
  await expect(remove).toBeFocused()
  await remove.press('Enter')
  await expect(cancel).toBeFocused()
  await remove.press('Enter')
  await expect(theirs).toHaveURL('/documents')
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Dokumen')
  await expect(theirs.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(theirs.getByText('Belum ada dokumen.')).toBeVisible()
  await expect(theirs.getByText('Anda tidak memiliki akses.')).toHaveCount(0)
  await other.close()

  // The one who still has its page open is refused.
  await page.getByRole('button', { name: 'Simpan' }).first().click()
  await expect(page.getByText('Anda tidak memiliki akses.')).toBeVisible()
})

test('of several files the wrong one is refused and the others arrive, a large one too', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await addToHousehold(page, '55')
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url())
  })

  const text = { ...sample('catatan.pdf'), buffer: Buffer.from('only a text') }
  await addFiles(page, sample('satu.pdf'), text, sample('besar.jpg', 15 * MB))
  await expect(files(page).getByRole('listitem')).toHaveCount(2)
  await expect(files(page).getByRole('link', { name: 'besar.jpg', exact: true })).toBeVisible()
  await expect(files(page)).toContainText('15,0 MB')
  await expect(files(page).getByRole('alert').filter({ hasText: 'catatan.pdf: ' })).toHaveText(
    'catatan.pdf: Hanya PDF, JPEG, PNG, dan WebP.'
  )
  expect(sent).toHaveLength(3)

  await addFiles(page, sample('raksasa.pdf', 20 * MB + 1))
  await expect(files(page).getByRole('alert').filter({ hasText: 'raksasa.pdf: ' })).toBeVisible()
  expect(sent).toHaveLength(3)
})

test('a file is removed after a question, which closes while the removal runs', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await addToHousehold(page, '66')
  await addFiles(page, sample('satu.pdf'), sample('dua.pdf'))
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  const removing = (name: string) => files(page).getByRole('button', { name: `Hapus: ${name}` })
  const dialog = page.getByRole('dialog')
  await removing('satu.pdf').click()
  await expect(dialog).toContainText('satu.pdf')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  for (const [name, left] of [
    ['satu.pdf', 1],
    ['dua.pdf', 0],
  ] as const) {
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/documents/*', async (route) => {
      if (route.request().method() === 'POST') await held
      await route.continue()
    })
    await removing(name).click()
    const remove = dialog.getByRole('button', { name: 'Hapus' })
    await remove.click()
    await expect(remove).toHaveAttribute('aria-disabled', 'true')
    if (left === 1) await dialog.getByRole('button', { name: 'Batal' }).click()
    else await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(removing(name)).toBeVisible()
    answer()
    await expect(files(page).getByRole('listitem')).toHaveCount(left)
    await page.unroute('**/documents/*')
  }
})

test('whoever was given a look at one document sees its files and cannot change them', async ({ page, browser }) => {
  const [user, friend] = [await createUser(), await createUser()]
  await setUpAndSignIn(page, user)
  await addToHousehold(page, '77')
  await addFiles(page, sample('kk.pdf'))
  await expect(files(page).getByRole('listitem')).toHaveCount(1)
  const form = page.getByRole('form', { name: 'Beri akses' })
  await form.getByRole('button', { name: 'Hanya lihat' }).click()
  await form.getByLabel('Nama pengguna').fill(friend.username)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()

  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, friend)
  await theirs.goto('/documents')
  await theirs.getByRole('region', { name: 'Diberikan kepada Anda' }).getByRole('link', { name: 'KK' }).click()
  await expect(files(theirs).getByRole('link', { name: 'kk.pdf', exact: true })).toBeVisible()
  await expect(theirs.locator('input[type=file]')).toHaveCount(0)
  await expect(files(theirs).getByRole('button')).toHaveCount(0)
  await expect(theirs.getByRole('button', { name: 'Hapus dokumen' })).toHaveCount(0)

  await page.getByRole('button', { name: `Cabut: ${friend.username}` }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toHaveCount(0)
  await theirs.reload()
  await expect(theirs.getByText('Anda tidak memiliki akses.')).toBeVisible()
  await other.close()
})
```

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index bfb9579..42267d4 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -61,21 +61,21 @@ How to run treasury for real is in [operations.md](operations.md).
   wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
   takes `taxpayer`, `owner`, `private` and `id` from the stored row, never from a form or an address. A part declares its
   actions in `access_actions`, by its own migration.
-- An action with the scope `taxpayer` can be given to another user, so it needs its texts in the part's screen text:
-  `actions.<word>.title`, the heading of its kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word:
-  `account` for `books.account.post`. A test names a missing one. The `kind` of a record in the functions below is the
-  first two words, `books.account`.
+- An action with the scope `taxpayer` can be given to another user, and so can one with the scope `household` that is about
+  one record of a household. Each needs its texts in the part's screen text: `actions.<word>.title`, the heading of its
+  kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word: `account` for `books.account.post`. A
+  test names a missing one. The `kind` of a record in the functions below is the first two words, `books.account`.
 - A record's own screen lets a user give access to that record when `mayGive` of `src/modules/access/grants.ts` is true:
   `GrantForm`, filled from `grantFormData(record)`, and `GrantList`, filled from `grantsOf`, which shows each grant with
   `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends. The part's own server actions load the
   record and pass it to `giveAccess` and `takeBack`. `mayGive`, `giveAccess` and `grantsOf` also get the taxpayer stored
-  on the record; `takeBack` gets the grant's id instead. A part that deletes a record calls `removeRecordGrants` in the
-  same transaction.
+  on the record, or `{ household }` for a record of a household; `takeBack` gets the grant's id instead. A part that
+  deletes a record calls `removeRecordGrants` in the same transaction.
 - A part whose records have files adds a line to `src/modules/files/owners.ts`: its record kind, and who may see and who
   may change such a record. The object comes from the part's own module, from a file that does not import
   `src/modules/files/files.ts`. The page shows `FileList` with `filesOf`, `uploadFile` and `deleteFile`, outside any other
-  form and with a time zone. A part that deletes such a record deletes its files too; the first one that does adds the
-  function for it to `files.ts`.
+  form and with a time zone. A part that deletes such a record calls `removeFilesOf` in the same transaction, and after
+  the commit it calls what that returned, which takes the files off the disk.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
```

- [ ] **Step 2: Run the checks**

```bash
npm run test:e2e -- documents.spec.ts
npm run lint
npm run typecheck
```

Expected: every test passes, the compiler and the linter print no error.

- [ ] **Step 3: Prove the tests**

Make each break by itself, see the named test fail, and put the code back:

- `src/modules/documents/actions.ts`: drop `revalidatePath` from `shown` (the bar stays)
- `src/modules/documents/components/remove-document-form.tsx`: drop `router.push` (the list after a removal)
- `src/components/ui/file-list.tsx`: drop the check of `maxFileSize` in `send` (nothing above 20 MB is sent)
- `src/components/ui/file-list.tsx`: give the `Alert` an `onClose` that does nothing while `pending` (Escape while a removal runs)

`git status --short` afterwards shows only the files of this task.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "test: the documents and the list of files in a browser (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

## Sweep

What review #1 found, as amendment 4 of the spec (version 9) decides it. Each task shows its tests failing first, then brings the code. `take.py <brief> tests` takes over the patches of the test files only, `take.py <brief> code` the others.

### Task 7: Line breaks in the notes, and the tests and words that were missing

**Files:**
- Test: `src/modules/documents/documents.test.ts`
- Test: `src/modules/files/files.test.ts`
- Modify: `src/modules/documents/documents.ts`
- Modify: `src/modules/access/check.ts`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: 3, 4
- Model: cheapest
- Consumes: nothing another task made in this sweep.
- Produces: nothing another task uses.

- [ ] **Step 1: The tests, seen failing**

`python3 <take.py> <brief> tests` in the worktree applies these patches:

Patch `src/modules/documents/documents.test.ts`:

```diff
diff --git a/src/modules/documents/documents.test.ts b/src/modules/documents/documents.test.ts
index e9dd7ab..c81576b 100644
--- a/src/modules/documents/documents.test.ts
+++ b/src/modules/documents/documents.test.ts
@@ -1,11 +1,10 @@
 import { db } from '@/db/client'
 import { can } from '@/modules/access/check'
 import { writeEvent } from '@/modules/access/events'
-import { signInAs } from '@/modules/access/test-support'
+import { connectionsWait, signInAs } from '@/modules/access/test-support'
 import { addFile } from '@/modules/files/files'
 import { owners } from '@/modules/files/owners'
 import { remove } from '@/modules/files/store'
-import { sql } from 'kysely'
 import { randomUUID } from 'node:crypto'
 import { mkdtemp, readdir, rm } from 'node:fs/promises'
 import { tmpdir } from 'node:os'
@@ -295,6 +294,13 @@ describe('saving', () => {
     expect(await rows()).toMatchObject([longest])
   })
 
+  test('counts a line break in the notes as one character, though a browser sends it as two', async () => {
+    await as('keeper')
+    const rest = 'x'.repeat(998)
+    expect(await addDocument(ofPerson(), fieldsOf({ notes: `a\r\n${rest}` }))).toMatchObject(done)
+    expect(await rows()).toMatchObject([{ notes: `a\n${rest}` }])
+  })
+
   test('the table refuses what the rules forbid', async () => {
     const put = (more: object, side = ofPerson()) => putDocument(side, users.keeper, more)
     await expect(put({ kind: 'other' })).rejects.toThrow('"documents_other_named"')
@@ -454,19 +460,13 @@ describe('removing', () => {
     })
     await locked.promise
     const first = one()
-    await waiting(1)
+    await connectionsWait(1)
     const second = two()
-    await waiting(2)
+    await connectionsWait(2)
     release.resolve()
     await holding
     return Promise.all([first, second])
   }
-  const waiting = (count: number) =>
-    vi.waitFor(async () => {
-      const { rows } = await sql`select from pg_stat_activity
-        where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
-      expect(rows).toHaveLength(count)
-    })
 
   test('of two who remove it at once one is refused, and there is one event', async () => {
     const id = await whole()
```

Patch `src/modules/files/files.test.ts`:

```diff
diff --git a/src/modules/files/files.test.ts b/src/modules/files/files.test.ts
index 6721858..5ae112e 100644
--- a/src/modules/files/files.test.ts
+++ b/src/modules/files/files.test.ts
@@ -18,7 +18,7 @@ vi.mock('next/navigation', () => import('@/modules/access/test-support'))
 vi.mock('@/modules/access/events', { spy: true })
 vi.mock('./store', { spy: true })
 const answers = vi.hoisted(() => ({ mayView: vi.fn(), mayChange: vi.fn() }))
-vi.mock('./owners', () => ({ owners: { 'test.record': answers } }))
+vi.mock('./owners', () => ({ owners: { 'test.record': answers, 'test.another': answers } }))
 
 const KIND = 'test.record'
 const record = randomUUID()
@@ -257,6 +257,8 @@ test('forgets every file of a record in the transaction it is given, and clears
   const mine = [await added('satu.pdf'), await added('dua.pdf')]
   const other = randomUUID()
   await addFile(KIND, other, pdf('lain.pdf'))
+  // Another part's record may have the same id.
+  await addFile('test.another', record, pdf('asing.pdf'))
   const signedIn = await requireUser()
   const before = (await events()).length
 
@@ -265,8 +267,8 @@ test('forgets every file of a record in the transaction it is given, and clears
     throw new Error('undone')
   })
   await expect(undone).rejects.toThrow('undone')
-  expect(await rows()).toHaveLength(3)
-  expect(await onDisk()).toHaveLength(3)
+  expect(await rows()).toHaveLength(4)
+  expect(await onDisk()).toHaveLength(4)
   expect(await events()).toHaveLength(before)
 
   const clearDisk = await db.transaction().execute(async (trx) => {
@@ -280,8 +282,8 @@ test('forgets every file of a record in the transaction it is given, and clears
     }
     return clearDisk
   })
-  expect((await rows()).map(({ record_id }) => record_id)).toEqual([other])
-  expect(await onDisk()).toHaveLength(3)
+  expect((await rows()).map(({ name }) => name).sort()).toEqual(['asing.pdf', 'lain.pdf'])
+  expect(await onDisk()).toHaveLength(4)
   const removed = (await events()).slice(before)
   expect(removed).toHaveLength(2)
   for (const file of mine)
@@ -294,7 +296,7 @@ test('forgets every file of a record in the transaction it is given, and clears
   // A disk that refuses one file is only logged, and the others still go.
   vi.mocked(remove).mockRejectedValueOnce(new Error('the disk refuses'))
   await clearDisk()
-  expect(await onDisk()).toHaveLength(2)
+  expect(await onDisk()).toHaveLength(3)
   expect(console.error).toHaveBeenCalledTimes(1)
 })
 
```

```bash
bash scripts/with-env.sh npx vitest run src/modules/documents src/modules/files src/modules/access/check.test.ts
```

Expected: `counts a line break in the notes as one character, though a browser sends it as two` fails with `{ ok: false, error: 'invalid', field: 'notes' }`; every other test passes. The test of `removeFilesOf` passes already, because the condition it holds is there: Step 4 shows that it can fail.

- [ ] **Step 2: The code**

`python3 <take.py> <brief> code` applies these patches:

Patch `src/modules/documents/documents.ts`:

```diff
diff --git a/src/modules/documents/documents.ts b/src/modules/documents/documents.ts
index cfaa3a5..fe20006 100644
--- a/src/modules/documents/documents.ts
+++ b/src/modules/documents/documents.ts
@@ -180,9 +180,9 @@ export async function runningOut() {
 
 /** The values to store, or the name of the first field that breaks its rule. */
 function checked(fields: Fields) {
-  const [name, number, issued_on, expires_on, notes] = (
-    ['name', 'number', 'issuedOn', 'expiresOn', 'notes'] as const
-  ).map((field) => cleanText(fields[field]) || null)
+  const [name, number, issued_on, expires_on, notes] = (['name', 'number', 'issuedOn', 'expiresOn', 'notes'] as const)
+    // A browser sends a line break as two characters.
+    .map((field) => cleanText(fields[field]).replaceAll('\r\n', '\n') || null)
   const tooLong = (text: string | null, most: number) => text !== null && [...text].length > most
 
   if (place(fields.kind) < 0) return 'kind'
```

Patch `src/modules/access/check.ts`:

```diff
diff --git a/src/modules/access/check.ts b/src/modules/access/check.ts
index 6fe4086..f081183 100644
--- a/src/modules/access/check.ts
+++ b/src/modules/access/check.ts
@@ -8,9 +8,9 @@ export { currentUser, type User }
 
 /**
  * What a question is about: a household as a whole or one record of it, or what is kept under a taxpayer. `owner` is the
- * user who owns the record, `private` is true when they keep it private, and `id` is the record's own. The caller loads the record itself
- * and takes them all from the stored row, never from a form or an address. Only when the taxpayer or the household itself is
- * the subject may its id come from there, because it is the thing checked.
+ * user who owns the record, `private` is true when they keep it private, and `id` is the record's own. The caller loads
+ * the record itself and takes them all from the stored row, never from a form or an address. Only when the taxpayer or
+ * the household itself is the subject may its id come from there, because it is the thing checked.
  */
 export type Resource =
   { household: string; id?: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }
```

Patch `docs/development.md`:

```diff
diff --git a/docs/development.md b/docs/development.md
index 42267d4..1b6642b 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -59,8 +59,8 @@ How to run treasury for real is in [operations.md](operations.md).
 - Every page under `src/app/(app)/` calls `requireUser` first; a layout protects nothing. Every server action and every
   function that reads data asks `can`, `authorize` or `requireUser` of `src/modules/access/check.ts` itself. An action
   wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
-  takes `taxpayer`, `owner`, `private` and `id` from the stored row, never from a form or an address. A part declares its
-  actions in `access_actions`, by its own migration.
+  takes `taxpayer` or `household`, `owner`, `private` and `id` from the stored row, never from a form or an address. A
+  part declares its actions in `access_actions`, by its own migration.
 - An action with the scope `taxpayer` can be given to another user, and so can one with the scope `household` that is about
   one record of a household. Each needs its texts in the part's screen text: `actions.<word>.title`, the heading of its
   kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word: `account` for `books.account.post`. A
```

- [ ] **Step 3: Run the checks and commit**

```bash
bash scripts/with-env.sh npx vitest run src/modules/documents src/modules/files src/modules/access/check.test.ts
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error.

```bash
git add -A
git commit -m "fix: a line break in the notes counts once, and tests for what none held (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

- [ ] **Step 4: Prove the tests that passed at once**

Make each break by itself, see the named test fail, and put the file back with `git checkout --`. The files broken here are not in the list above: they are changed for the break only.

- `src/modules/files/files.ts`: drop the condition on `record_kind` in `removeFilesOf` ("forgets every file of a record…" fails)
- `src/modules/documents/documents.ts`: in `changeDocument` drop the line that locks and answers `denied` ("whoever saves it after it was removed…" fails, now that the test waits with `connectionsWait`)

### Task 8: The question before a removal, the headings, and the tests of the pages

**Files:**
- Test: `src/app/(app)/documents/documents.test.tsx`
- Test: `tests/e2e/documents.spec.ts`
- Modify: `src/app/(app)/documents/page.tsx`
- Modify: `src/modules/documents/components/remove-document-form.tsx`

**Interfaces:**
- Depends: 5, 6
- Model: standard
- Consumes: nothing another task made in this sweep.
- Produces: nothing another task uses.

- [ ] **Step 1: The tests, seen failing**

`python3 <take.py> <brief> tests` in the worktree applies these patches:

Patch `src/app/(app)/documents/documents.test.tsx`:

```diff
diff --git a/src/app/(app)/documents/documents.test.tsx b/src/app/(app)/documents/documents.test.tsx
index 9455293..7199930 100644
--- a/src/app/(app)/documents/documents.test.tsx
+++ b/src/app/(app)/documents/documents.test.tsx
@@ -82,7 +82,8 @@ test('what another household opened stands apart, with its name', async () => {
   expect(await list()).not.toContain('Given to you')
   await open(theirs, shown, users.stranger, users.keeper, ['documents.household.view'])
   const html = await list()
-  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Given to you', 'Rumah Jauh'])
+  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Given to you'])
+  expect(html).toMatch(/<h3[^>]*>Rumah Jauh<\/h3>/)
   expect(html).toContain(`href="/documents/${shown}">Household register</a>`)
   expect(html).not.toContain('Tertutup')
   expect(html).not.toContain(`household=${elsewhere}`)
@@ -90,6 +91,16 @@ test('what another household opened stands apart, with its name', async () => {
   expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
 })
 
+test('a document given to somebody who then moved into its household is listed once', async () => {
+  const id = await putDocument(ofHousehold(), users.keeper)
+  await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
+  await db.updateTable('users').set({ household_id: household }).where('id', '=', users.stranger).execute()
+  await signInAs(users.stranger)
+  const html = await list()
+  expect(html.split(`href="/documents/${id}"`)).toHaveLength(2)
+  expect(html).not.toContain('Given to you')
+})
+
 test('a user without a record of their own reads where to add it', async () => {
   await signInAs(users.member)
   // One they keep for somebody else does not count.
@@ -188,7 +199,7 @@ test('the bar says how many run out, and stands after the others', async () => {
   await putDocument(ofPerson(), users.keeper, { expires_on: dayFromNow(30) })
   const html = await bars()
   expect(html).toContain('1 document is running out or out of date.')
-  expect(html.indexOf('href="/documents"')).toBeGreaterThan(html.indexOf('href="/households/people"'))
+  expect(html.match(/href="[^"]*"/g)).toEqual(['href="/households/people"', 'href="/documents"'])
 
   // Also when there is nothing else to tell.
   await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', users.member).execute()
```

Patch `tests/e2e/documents.spec.ts`:

```diff
diff --git a/tests/e2e/documents.spec.ts b/tests/e2e/documents.spec.ts
index 1bb5386..8d6b365 100644
--- a/tests/e2e/documents.spec.ts
+++ b/tests/e2e/documents.spec.ts
@@ -98,7 +98,17 @@ test('a document of the household is opened by another of its users, and leaves
   await expect(remove).toBeFocused()
   await remove.press('Enter')
   await expect(cancel).toBeFocused()
+  let answer = () => {}
+  const held = new Promise<void>((resolve) => (answer = resolve))
+  await theirs.route('**/documents/*', async (route) => {
+    if (route.request().method() === 'POST') await held
+    await route.continue()
+  })
   await remove.press('Enter')
+  await expect(remove).toHaveAttribute('aria-disabled', 'true')
+  await expect(cancel).toHaveCount(0)
+  await expect(remove).toBeFocused()
+  answer()
   await expect(theirs).toHaveURL('/documents')
   await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Dokumen')
   await expect(theirs.getByRole('heading', { level: 1 })).toBeFocused()
```

```bash
bash scripts/with-env.sh npx vitest run "src/app/(app)/documents"
npm run test:e2e -- documents.spec.ts -g "another of its users"
```

Expected: the unit test `what another household opened stands apart, with its name` fails on the list of headings, and the browser test fails on `expect(cancel).toHaveCount(0)` with 1 received. The two other changed unit tests pass already, because the code they hold is there: Step 4 shows that they can fail.

- [ ] **Step 2: The code**

`python3 <take.py> <brief> code` applies these patches:

Patch `src/app/(app)/documents/page.tsx`:

```diff
diff --git a/src/app/(app)/documents/page.tsx b/src/app/(app)/documents/page.tsx
index a3d8cd4..539472f 100644
--- a/src/app/(app)/documents/page.tsx
+++ b/src/app/(app)/documents/page.tsx
@@ -10,13 +10,13 @@ import { labelOf } from '@/modules/documents/kinds'
 import { getTranslations } from 'next-intl/server'
 
 /** The documents of one taxpayer or one household. */
-async function Documents({ title, part }: { title: string; part: Part }) {
+async function Documents({ title, part, level }: { title: string; part: Part; level?: 3 }) {
   const t = await getTranslations('documents')
   const { documents, mayAdd, side } = part
 
   return (
     <section aria-label={title} className="space-y-4">
-      <Subheading>{title}</Subheading>
+      <Subheading level={level}>{title}</Subheading>
       {documents.length === 0 ? (
         <Text>{t('none')}</Text>
       ) : (
@@ -79,7 +79,7 @@ export default async function DocumentsPage() {
           <section aria-label={access('grants.givenToYou')} className="space-y-6">
             <Subheading>{access('grants.givenToYou')}</Subheading>
             {ofOthers.map((part) => (
-              <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} />
+              <Documents key={new URLSearchParams(part.side).toString()} title={part.name} part={part} level={3} />
             ))}
           </section>
         )}
```

Patch `src/modules/documents/components/remove-document-form.tsx`:

```diff
diff --git a/src/modules/documents/components/remove-document-form.tsx b/src/modules/documents/components/remove-document-form.tsx
index 3bc8b37..3ed5427 100644
--- a/src/modules/documents/components/remove-document-form.tsx
+++ b/src/modules/documents/components/remove-document-form.tsx
@@ -39,7 +39,14 @@ export function RemoveDocumentForm({ action, document }: Props) {
       <Text role="alert">{t('removeSure')}</Text>
       <FormError text={answer && !answer.ok ? access('denied') : undefined} />
       <div className="flex gap-2">
-        <Button type="button" outline autoFocus onClick={() => setAsking(false)}>
+        {/* Hidden while the answer is awaited, and not taken away: it would take the focus when it comes back. */}
+        <Button
+          type="button"
+          outline
+          autoFocus
+          className={pending ? 'invisible' : undefined}
+          onClick={() => setAsking(false)}
+        >
           {files('cancel')}
         </Button>
         {/* Without the other button: when that one takes this form away, the focus must not go to the heading. */}
```

- [ ] **Step 3: Run the checks and commit**

```bash
bash scripts/with-env.sh npx vitest run "src/app/(app)/documents"
npm run test:e2e -- documents.spec.ts
npm run typecheck
npm run lint
```

Expected: every test passes, the compiler and the linter print no error.

```bash
git add -A
git commit -m "fix: no Cancel while a document is removed, and headings in their order (#20)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"
```

- [ ] **Step 4: Prove the tests that passed at once**

Make each break by itself, see the named test fail, and put the file back with `git checkout --`. The files broken here are not in the list above: they are changed for the break only.

- `src/modules/documents/documents.ts`: drop `others.delete(...)` in `documentParts` ("a document given to somebody who then moved into its household is listed once" fails)
- `src/app/(app)/@notices/notices.tsx`: take out the bar that leads to `/households/people` ("the bar says how many run out, and stands after the others" fails)
