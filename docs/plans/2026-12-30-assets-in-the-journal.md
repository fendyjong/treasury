# Assets in the journal and the yearly asset list: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A journal line can say which asset it is about, and from that treasury shows each asset's cost, sale and payments, a record with a sealed history, the yearly list for the tax report, and the files of entries and assets.

**Architecture:** Two migrations add the assets, their versions and one column on the journal lines. `src/modules/assets/` holds the rules: `assets.ts` the record and its chain of fingerprints, `amounts.ts` what the visible entries say about an asset, `asset-list.ts` the yearly list. The books' `saveEntry` makes and keeps the assets of lines in its own transaction. The pages are server components with two client forms.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, Postgres, node:crypto, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/19#issuecomment-8005343867 (version 13)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at b652143
- Spec mismatch: the spec lists the files of #5 it edits (§1) without the hook that sends every form of the books; the code has that hook give a refusal only words from the namespace `books` (src/modules/books/components/use-form-action.ts:22), and the asset form needs the hook with its own words; the plan follows the code's rule that what a second part needs moves to `src/components/ui/` and is not copied (docs/circuit/sectors/platform.md:23): the hook moves there, and the books keep a small one that adds their words, so no form of the books changes.
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- An amount is `numeric(18,2)` in the database, text in the code, and added as `BigInt` hundredths; never a floating-point number. The one exception: an assessed value is text in the database too, inside `data`. The compiler's target has no BigInt literals, so it is `BigInt(0)` and not `0n`.
- `fingerprint` is the HMAC-SHA-256, with the key `keyFor('asset-history')`, of these lines, joined with a line feed: the previous fingerprint in hex or an empty line, the asset's id, the version, `saved_by`, `saved_at` as an ISO time in UTC with milliseconds, and `data`. `assets.seal` is the same HMAC of the word `seal`, the asset's id, its `taxpayer_id`, `current_version` and that version's fingerprint in hex. `keyFor(purpose)` is 32 bytes of HKDF-SHA-256 from the 32 bytes of `SECRET_KEY`, with an empty salt and `purpose` as the info.
- A save never covers up a fault: when the chain does not fit, or a version has `broken`, the new version carries the lower number in `broken`.
- One field that breaks its rule makes a whole stored version unreadable, so nothing half-read is ever shown; the newest version that can be read is shown.
- Every amount, and whether an asset is owned or sold, comes from the entries the user may see, not cancelled, in their current version; the page says how many were left out.
- Somebody who may not view assets is told nothing about them, on entries either: no name, no id, no field, neither on the page nor in what a client component is given.
- A form with the field sends `asset` for every line; a form without it sends no `asset` at all, and the server then takes the asset from the line's `position`. A position that the version does not have, or that two lines send, is `denied`, asked after `entry.stale`.
- `saveAsset` and the file actions take the taxpayer from the asset's row, never from the browser.
- Every permission is asked before a lock is taken. Inside a transaction nothing uses the global `db`, `can` or `requireUser`: each would wait for a second connection.
- The server sends nothing to Google, and no map is drawn inside treasury. The map link has `target="_blank"` and `rel="noopener noreferrer"`.
- Every button that waits for an answer is `PendingButton`; none has `disabled={pending}`.
- No REST or JSON endpoint, no route file. No component holds a literal screen text. The screen text is the table of the spec's §7, unchanged. Every page calls `requireUser` as its first statement.
- The files under `docs/circuit/` are not edited: they already say what this plan builds.
- Nobody weakens, excludes or lowers a security check. No migration on `main` is edited.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`; quote a path that holds brackets), not by retyping. The code was run once as a whole before the plan was written: types after each task, lint, all unit tests and the browser tests of assets and books passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks: make one, run the named test file, see it fail, undo it with `git checkout -- <file>` (so commit before the first break). A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names, and run those that do not depend on each other at the same time. Nobody runs `npm run check`, nor `npm run test:e2e` unless the task says so. `npm ci` when there is no `node_modules`.

**Commits:** end each commit message with the line the dispatch names.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | tables, texts and the key that everything reads; the documents share no file with them |
| 2 | 3 | the record and its history; the journal, the forms and the figures all call it |
| 3 | 4, 5 | what the journal stores, and the two forms' parts; neither uses the other |
| 4 | 6, 7 | the figures, and the entry's screens with the files; both need Task 4, and no file is in common |
| 5 | 8 | the pages join everything; the browser test needs all of it |
| 6 | 9 | the sweep after review #1: one task, all its files belong together |

---

### Task 1: The tables, the screen text and the key

**Files:**
- Create: `db/migrations/20261230130000_assets_tables.sql`
- Create: `db/migrations/20261230130100_books_line_asset.sql`
- Create: `messages/en/assets.json`
- Modify: `messages/en/books.json`
- Create: `messages/id/assets.json`
- Modify: `messages/id/books.json`
- Create: `messages/zh/assets.json`
- Modify: `messages/zh/books.json`
- Modify: `src/db/types.ts`
- Test: `src/modules/access/secret-box.test.ts`
- Modify: `src/modules/access/secret-box.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the tables `assets`, `asset_versions` and the column `books_lines.asset_id`, with their types; the actions `assets.asset.view`, `assets.asset.create`, `assets.asset.edit`; the namespace `assets` and four texts in `books`; `keyFor(purpose: string): Buffer` in `secret-box.ts`.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/modules/access/secret-box.test.ts db/migrations/20261230130000_assets_tables.sql db/migrations/20261230130100_books_line_asset.sql`

Run: `npm test -- src/modules/access/secret-box.test.ts src/modules/access/action-text.test.ts`
Expected: the first fails because `keyFor` is no function; the second names the missing texts of `assets.asset.*`.

- [ ] **Step 2: Take over the rest and make the types**

`python3 <take.py> <brief> src/modules/access/secret-box.ts messages/en/assets.json messages/id/assets.json messages/zh/assets.json messages/en/books.json messages/id/books.json messages/zh/books.json`, then `npm run db:types`, which writes `src/db/types.ts`.

Run the command of step 1 again, with `src/i18n/messages.test.ts src/modules/books/schema.test.ts` added. Expected: all pass.

- [ ] **Step 3: Types and lint**

Run at the same time: `npx next typegen && npx tsc --noEmit`, and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

`git add db messages src && git commit -m "feat: tables, texts and the key for assets (#19)"`

- [ ] **Step 5: The breaks**

In `secret-box.ts`: another info than `purpose`; `sha512` in place of `sha256` (`secret-box.test.ts` fails for each).

File `db/migrations/20261230130000_assets_tables.sql`:

`````sql
create table assets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  current_version integer not null,
  -- Shows when the last versions were taken out and the number set back.
  seal bytea not null
);

create index assets_taxpayer on assets (taxpayer_id);

create table asset_versions (
  asset_id uuid not null references assets,
  version integer not null,
  -- The record as a JSON object, exactly as it was sealed.
  data text not null,
  saved_by uuid not null references users,
  saved_at timestamptz not null,
  -- The fingerprint of the version before; null for the first one.
  previous bytea null,
  fingerprint bytea not null,
  primary key (asset_id, version)
);

create trigger asset_versions_kept before update or delete on asset_versions
  for each row execute function books_keep_history();

insert into access_actions (name) values
  ('assets.asset.view'),
  ('assets.asset.create'),
  ('assets.asset.edit');
`````

File `db/migrations/20261230130100_books_line_asset.sql`:

`````sql
alter table books_lines add column asset_id uuid null references assets;

create index books_lines_asset on books_lines (asset_id);
`````

File `messages/en/assets.json`:

`````json
{
  "title": "Assets",
  "none": "No assets yet.",
  "year": "End of the year",
  "field": {
    "name": "What it is",
    "year": "Year acquired",
    "group": "Group",
    "status": "Status",
    "documentType": "Kind of document",
    "documentNumber": "Document number",
    "documentPlace": "Where the original is kept",
    "quantity": "Quantity",
    "unit": "Unit",
    "country": "Country",
    "place": "Place on the map (latitude, longitude)",
    "checkedOn": "Last checked",
    "checkedBy": "Checked by",
    "taxNumber": "Tax object number",
    "taxName": "Name on the tax notice",
    "taxAddress": "Address on the tax notice",
    "notes": "Notes"
  },
  "openMap": "Open in Google Maps",
  "cost": "Cost",
  "amount": "Amount at the end of the year",
  "assessed": "Assessed value",
  "assessedYear": "Year",
  "paid": "Amount",
  "addYear": "Add a year",
  "sold": "Sold in {year}",
  "payments": "Payments",
  "noPayments": "No payments yet.",
  "history": "History of changes",
  "chainGood": "This history is intact.",
  "chainBroken": "This history was changed outside the app, from version {version} on.",
  "unnamed": "Not given to an asset: {account}",
  "asToday": "Each asset is described as it is today.",
  "others": "Other assets",
  "more": "More about it",
  "unreadable": "The record of this asset cannot be read: {id}",
  "amountsHidden": "You do not have access to the amounts.",
  "save": "Save",
  "asset": {
    "invalid": "A field is not valid: {field}.",
    "stale": "Someone else changed this asset. Reload the page."
  },
  "actions": {
    "asset": {
      "title": "Assets",
      "view": "View assets",
      "create": "Add assets",
      "edit": "Change assets"
    }
  }
}
`````

Patch `messages/en/books.json`:

`````diff
diff --git a/messages/en/books.json b/messages/en/books.json
index 99a3495..48a4788 100644
--- a/messages/en/books.json
+++ b/messages/en/books.json
@@ -46,7 +46,8 @@
     "lineInvalid": "Each line needs an account and one amount, debit or credit.",
     "amountInvalid": "The amount is not valid. Type it without thousands separators and with at most two decimals, for example 1500000 or 1500000.50.",
     "unbalanced": "Debits and credits differ.",
-    "stale": "Someone else changed this entry. Reload the page."
+    "stale": "Someone else changed this entry. Reload the page.",
+    "assetInvalid": "What was typed about the asset is not valid, or this account cannot have an asset."
   },
   "save": "Save",
   "accounts": {
@@ -134,5 +135,10 @@
       "create": "Add accounts",
       "delete": "Remove accounts"
     }
+  },
+  "line": {
+    "asset": "Asset",
+    "noAsset": "No asset",
+    "newAsset": "A new asset"
   }
 }
`````

File `messages/id/assets.json`:

`````json
{
  "title": "Aset",
  "none": "Belum ada aset.",
  "year": "Akhir tahun",
  "field": {
    "name": "Nama aset",
    "year": "Tahun perolehan",
    "group": "Kelompok",
    "status": "Status",
    "documentType": "Jenis dokumen",
    "documentNumber": "Nomor dokumen",
    "documentPlace": "Tempat dokumen asli",
    "quantity": "Jumlah",
    "unit": "Satuan",
    "country": "Negara",
    "place": "Letak di peta (lintang, bujur)",
    "checkedOn": "Terakhir diperiksa",
    "checkedBy": "Diperiksa oleh",
    "taxNumber": "Nomor objek pajak",
    "taxName": "Nama pada tagihan pajak",
    "taxAddress": "Alamat pada tagihan pajak",
    "notes": "Catatan"
  },
  "openMap": "Buka di Google Maps",
  "cost": "Harga perolehan",
  "amount": "Nilai akhir tahun",
  "assessed": "Nilai menurut kantor pajak",
  "assessedYear": "Tahun",
  "paid": "Jumlah",
  "addYear": "Tambah tahun",
  "sold": "Dijual pada {year}",
  "payments": "Pembayaran",
  "noPayments": "Belum ada pembayaran.",
  "history": "Riwayat perubahan",
  "chainGood": "Riwayat ini utuh.",
  "chainBroken": "Riwayat ini telah diubah di luar aplikasi, mulai versi {version}.",
  "unnamed": "Belum dikaitkan dengan aset: {account}",
  "asToday": "Keterangan tiap aset adalah keterangan saat ini.",
  "others": "Aset lainnya",
  "more": "Keterangan lain",
  "unreadable": "Catatan aset ini tidak dapat dibaca: {id}",
  "amountsHidden": "Anda tidak memiliki akses ke angka-angkanya.",
  "save": "Simpan",
  "asset": {
    "invalid": "Ada isian yang tidak sah: {field}.",
    "stale": "Aset ini sudah diubah orang lain. Muat ulang halaman."
  },
  "actions": {
    "asset": {
      "title": "Aset",
      "view": "Lihat aset",
      "create": "Tambah aset",
      "edit": "Ubah aset"
    }
  }
}
`````

Patch `messages/id/books.json`:

`````diff
diff --git a/messages/id/books.json b/messages/id/books.json
index 0d58618..61c3042 100644
--- a/messages/id/books.json
+++ b/messages/id/books.json
@@ -46,7 +46,8 @@
     "lineInvalid": "Setiap baris memerlukan akun dan satu jumlah, debit atau kredit.",
     "amountInvalid": "Jumlah tidak sah. Ketik tanpa pemisah ribuan dan paling banyak dua desimal, misalnya 1500000 atau 1500000,50.",
     "unbalanced": "Debit dan kredit tidak sama.",
-    "stale": "Jurnal ini sudah diubah orang lain. Muat ulang halaman."
+    "stale": "Jurnal ini sudah diubah orang lain. Muat ulang halaman.",
+    "assetInvalid": "Isian aset tidak sah, atau akun ini tidak dapat memiliki aset."
   },
   "save": "Simpan",
   "accounts": {
@@ -134,5 +135,10 @@
       "create": "Tambah akun",
       "delete": "Hapus akun"
     }
+  },
+  "line": {
+    "asset": "Aset",
+    "noAsset": "Tanpa aset",
+    "newAsset": "Aset baru"
   }
 }
`````

File `messages/zh/assets.json`:

`````json
{
  "title": "资产",
  "none": "尚无资产。",
  "year": "年末",
  "field": {
    "name": "资产名称",
    "year": "取得年份",
    "group": "类别",
    "status": "状态",
    "documentType": "文件类型",
    "documentNumber": "文件编号",
    "documentPlace": "原件存放处",
    "quantity": "数量",
    "unit": "单位",
    "country": "国家",
    "place": "地图位置（纬度，经度）",
    "checkedOn": "上次检查",
    "checkedBy": "检查人",
    "taxNumber": "税务标的编号",
    "taxName": "税单上的姓名",
    "taxAddress": "税单上的地址",
    "notes": "备注"
  },
  "openMap": "在 Google 地图中打开",
  "cost": "取得成本",
  "amount": "年末金额",
  "assessed": "税务评估价值",
  "assessedYear": "年份",
  "paid": "金额",
  "addYear": "添加年份",
  "sold": "于 {year} 年售出",
  "payments": "付款记录",
  "noPayments": "尚无付款记录。",
  "history": "变更历史",
  "chainGood": "该历史记录完整。",
  "chainBroken": "该历史记录自第 {version} 版起在应用之外被改动。",
  "unnamed": "未关联资产：{account}",
  "asToday": "各项资产的说明以当前记录为准。",
  "others": "其他资产",
  "more": "更多信息",
  "unreadable": "无法读取该资产的记录：{id}",
  "amountsHidden": "您无权查看金额。",
  "save": "保存",
  "asset": {
    "invalid": "字段无效：{field}。",
    "stale": "该资产已被他人修改，请刷新页面。"
  },
  "actions": {
    "asset": {
      "title": "资产",
      "view": "查看资产",
      "create": "添加资产",
      "edit": "修改资产"
    }
  }
}
`````

Patch `messages/zh/books.json`:

`````diff
diff --git a/messages/zh/books.json b/messages/zh/books.json
index 266e641..aebe928 100644
--- a/messages/zh/books.json
+++ b/messages/zh/books.json
@@ -46,7 +46,8 @@
     "lineInvalid": "每行须有科目及借方或贷方之一的金额。",
     "amountInvalid": "金额无效。请勿使用千位分隔符，最多两位小数，例如 1500000 或 1500000.50。",
     "unbalanced": "借贷不平衡。",
-    "stale": "该分录已被他人修改，请刷新页面。"
+    "stale": "该分录已被他人修改，请刷新页面。",
+    "assetInvalid": "资产信息无效，或该科目不能关联资产。"
   },
   "save": "保存",
   "accounts": {
@@ -134,5 +135,10 @@
       "create": "添加科目",
       "delete": "删除科目"
     }
+  },
+  "line": {
+    "asset": "资产",
+    "noAsset": "无资产",
+    "newAsset": "新资产"
   }
 }
`````

Patch `src/modules/access/secret-box.test.ts`:

`````diff
diff --git a/src/modules/access/secret-box.test.ts b/src/modules/access/secret-box.test.ts
index 09f0b0d..5075a8e 100644
--- a/src/modules/access/secret-box.test.ts
+++ b/src/modules/access/secret-box.test.ts
@@ -1,6 +1,6 @@
 import { createDecipheriv, randomBytes } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
-import { seal, unseal } from './secret-box'
+import { keyFor, seal, unseal } from './secret-box'
 
 const anyKey = () => randomBytes(32).toString('hex')
 const plain = Buffer.from('an example of twenty')
@@ -43,4 +43,14 @@ test('another key fails', () => {
 test.each(['', 'abc', '0'.repeat(63), 'g'.repeat(64)])('SECRET_KEY %j counts as not set', (value) => {
   vi.stubEnv('SECRET_KEY', value)
   expect(() => seal(plain)).toThrow('SECRET_KEY is not set')
+  expect(() => keyFor('x')).toThrow('SECRET_KEY is not set')
+})
+
+test('the key for a purpose is HKDF-SHA-256 of SECRET_KEY, without a salt', () => {
+  vi.stubEnv('SECRET_KEY', '00'.repeat(32))
+  // Made with: openssl kdf -keylen 32 -kdfopt digest:SHA256 -kdfopt hexkey:<SECRET_KEY> -kdfopt info:asset-history HKDF
+  expect(keyFor('asset-history').toString('hex')).toBe(
+    '2b14679e17e48c3450cf06b79ebf0432c8c3c57ab5581534fcc2db6176152f8e'
+  )
+  expect(keyFor('another')).not.toEqual(keyFor('asset-history'))
 })
`````

Patch `src/modules/access/secret-box.ts`:

`````diff
diff --git a/src/modules/access/secret-box.ts b/src/modules/access/secret-box.ts
index d8201e1..1ec8cd7 100644
--- a/src/modules/access/secret-box.ts
+++ b/src/modules/access/secret-box.ts
@@ -1,4 +1,4 @@
-import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
+import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
 import 'server-only'
 
 const ALGORITHM = 'aes-256-gcm'
@@ -11,6 +11,9 @@ function secretKey() {
   return Buffer.from(hex, 'hex')
 }
 
+/** A key of 32 bytes for one purpose, made from SECRET_KEY. The same purpose always gives the same key. */
+export const keyFor = (purpose: string) => Buffer.from(hkdfSync('sha256', secretKey(), '', purpose, 32))
+
 /** Encrypts with SECRET_KEY: the nonce, the tag and the ciphertext, in that order. */
 export function seal(plain: Buffer) {
   const nonce = randomBytes(NONCE)
`````

### Task 2: The documents

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/development.md`
- Modify: `docs/operations.md`
- Modify: `ops/settings.example`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: nothing that code reads.

- [ ] **Step 1: Take over the patches**

`python3 <take.py> <brief>`

- [ ] **Step 2: Read the README's paragraph "Where the data lives"**

It says "in three ways only", names the backup, the assistant and the map link, and the sentences before and after are as they were. In `ops/settings.example` no line that does not start with `#` changed: `git diff ops/settings.example | grep '^[+-][^#+-]'` prints nothing.

- [ ] **Step 3: Commit**

`git add README.md .env.example ops/settings.example docs/development.md docs/operations.md && git commit -m "docs: the third way data leaves, and what SECRET_KEY seals (#19)"`

Patch `.env.example`:

`````diff
diff --git a/.env.example b/.env.example
index 348b726..25dbc14 100644
--- a/.env.example
+++ b/.env.example
@@ -2,7 +2,8 @@
 DB_PORT=
 # The database password, letters and digits only: openssl rand -hex 16
 POSTGRES_PASSWORD=
-# The key that encrypts the authenticator keys in the database, 64 hex characters: openssl rand -hex 32
+# The key that encrypts the authenticator keys in the database and seals the histories of assets, 64 hex characters:
+# openssl rand -hex 32
 SECRET_KEY=
 # The folder that the files users add are kept in: an absolute path outside every checkout.
 FILES_DIR=
`````

Patch `README.md`:

`````diff
diff --git a/README.md b/README.md
index 590c786..60bce3b 100644
--- a/README.md
+++ b/README.md
@@ -18,7 +18,7 @@ Treasury is being built part by part; the [issues](../../issues) show what is do
 
 ## Where the data lives
 
-Everything is stored at home, and treasury is reached on a private network only, never from the internet. Data leaves the home in two ways only: an encrypted backup is kept with a cloud company, which cannot read it, and when a user asks the assistant something, what that request needs is sent to an outside AI service. This repository holds code and invented examples only, never real names, figures or documents.
+Everything is stored at home, and treasury is reached on a private network only, never from the internet. Data leaves the home in three ways only: an encrypted backup is kept with a cloud company, which cannot read it; when a user asks the assistant something, what that request needs is sent to an outside AI service; and when a user opens the map link of an asset, the browser shows that place to Google Maps. This repository holds code and invented examples only, never real names, figures or documents.
 
 ## Running it at home
 
`````

Patch `docs/development.md`:

`````diff
diff --git a/docs/development.md b/docs/development.md
index bfb9579..c460e16 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -15,9 +15,9 @@ nothing and say nothing.
    ```
 
    Fill in `DB_PORT`, a free port on your machine, `POSTGRES_PASSWORD`, letters and digits only
-   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys (`openssl rand -hex 32`), and
-   `FILES_DIR`, the folder for the files users add, an absolute path outside every checkout. With `XDG_CONFIG_HOME` set,
-   the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
+   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys and seals the histories of assets
+   (`openssl rand -hex 32`), and `FILES_DIR`, the folder for the files users add, an absolute path outside every
+   checkout. With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
 2. `bash scripts/db-up.sh` starts the development database.
 3. `npm run check` installs the libraries and runs every check.
 4. `npm run db:migrate` brings the development database up to date.
`````

Patch `docs/operations.md`:

`````diff
diff --git a/docs/operations.md b/docs/operations.md
index af7b610..dbd05d6 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -7,7 +7,8 @@
 > 2. On paper: the values of `RESTIC_PASSWORD` and `SECRET_KEY` from the file `settings.env` in that folder.
 >
 > Never put either on Google Drive. Whoever has `RESTIC_PASSWORD` can read every backup. **Without it nobody can read any
-> backup, ever.** Without `SECRET_KEY` everything can be restored, but no authenticator app works any more.
+> backup, ever.** Without `SECRET_KEY` everything can be restored, but no authenticator app works any more,
+> and the history of every asset shows as changed.
 
 Treasury runs in containers on one server at home. Nobody reaches it from the internet: each user's device joins a private
 network, made with Tailscale, on which there is nothing but treasury's page. Every night an encrypted backup goes to a
`````

Patch `ops/settings.example`:

`````diff
diff --git a/ops/settings.example b/ops/settings.example
index 488b95b..e942ff0 100644
--- a/ops/settings.example
+++ b/ops/settings.example
@@ -1,7 +1,8 @@
 # The settings of the server. ops/install.sh copies this file to ~/.config/treasury/prod/settings.env; fill it in there.
 # The database's password. ops/install.sh fills it in.
 POSTGRES_PASSWORD=
-# Protects every authenticator key. ops/install.sh fills it in. Keep it on paper too: without it nobody can sign in.
+# Protects every authenticator key and seals the histories of assets. ops/install.sh fills it in. Keep it on paper too:
+# without it nobody can sign in.
 SECRET_KEY=
 # The backups' password. ops/install.sh fills it in. Keep it on paper too: without it no backup can be read.
 RESTIC_PASSWORD=
`````

### Task 3: The record and its history

**Files:**
- Create: `src/i18n/test-support.ts`
- Test: `src/modules/assets/assets.test.ts`
- Create: `src/modules/assets/assets.ts`
- Create: `src/modules/assets/test-support.ts`
- Modify: `src/modules/books/test-support.ts`
- Modify: `src/modules/books/ledger.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: the tables, actions and `keyFor` of Task 1.
- Produces: in `assets.ts` the types `AssetRecord`, `AssetField`, `TextField`, `NamedAsset = { id: string; record: AssetRecord | null }`, `AssetAnswer`; `textFields`; `readRecord(raw, day?)`; `checkChain(id)`; `addAsset(trx, taxpayer, savedBy, record): Promise<string>`; `saveAsset(id, basedOn, fields): Promise<AssetAnswer>`; `taxpayerOf(id)`; `ownerOf(taxpayer)` with `name`, `household`, `country`, `currency`, `zone`; `ownersToView()`; `assetsOf(taxpayer): Promise<NamedAsset[]>`; `assetOf(taxpayer, id)`; `labelOf(asset, t)`; `numberFormat(locale)`. In the tests' helpers `makeAsset(taxpayer, user, more?)` and `tamper(...statements)`; `src/i18n/test-support.ts` with `getLocale` and `getTranslations`.

- [ ] **Step 1: Take over the tests and their helpers, and see them fail**

`python3 <take.py> <brief> src/modules/assets/assets.test.ts src/modules/assets/test-support.ts src/i18n/test-support.ts src/modules/books/test-support.ts`

Run: `npm test -- src/modules/assets/assets.test.ts`
Expected: FAIL, `./assets` is missing.

- [ ] **Step 2: Take over `assets.ts` and run**

`python3 <take.py> <brief> src/modules/assets/assets.ts`

Run at the same time: `npm test -- src/modules/assets src/modules/books/entries.test.ts src/modules/books/reports.test.ts`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

- [ ] **Step 3: Commit**

`git add src && git commit -m "feat: the record of an asset and its sealed history (#19)"`

- [ ] **Step 4: Amended after the review of this task**

These hold in place of the code below. `src/modules/books/ledger.ts` exports `taxpayersInReach(): Promise<string[]>`, the ids, by name, of the taxpayers that `booksToEnter` asks about; `booksToEnter` and `ownersToView` both use it, and the query stands once. `assetOf` gives an unreadable version `record: null` with a type that says so (`?? null`, not `!`). The test of two saves at once holds both up at the lock. The test of the right to change drops the assertion on what the helper returned.

- [ ] **Step 5: The breaks**

In `assets.ts`, one at a time, each making `assets.test.ts` fail: leave `saved_by` out of `fingerprintOf`; leave `taxpayer_id` out of `sealOf`; let `isWhole` ignore the seal; drop `next <= asset.current_version`; drop `broken` from what `saveAsset` stores; use `asset.current_version + 1` as the next version; ask `assets.asset.view` in `saveAsset`; drop `forUpdate()`; compare `year` without `day`.

File `src/i18n/test-support.ts`:

`````ts
// Only for tests. Outside a server component next-intl exports stand-ins that throw, so a test file stands this in:
//   vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// It must import nothing that imports next-intl/server.
import { createTranslator } from 'next-intl'
import { loadMessages } from './messages'

export const getLocale = async () => 'en'
export const getTranslations = async (namespace?: string) =>
  createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace })
`````

File `src/modules/assets/assets.test.ts`:

`````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { openBooksOfKeeper } from '@/modules/books/test-support'
import { today } from '@/modules/books/today'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  assetOf,
  assetsOf,
  checkChain,
  labelOf,
  numberFormat,
  ownerOf,
  ownersToView,
  readRecord,
  saveAsset,
  textFields,
} from './assets'
import { makeAsset, tamper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const denied = { ok: false, error: 'denied' }
const base = { name: 'Tanah Contoh', year: '2020' }
const day = today('Asia/Jakarta')
const nextYear = String(Number(day.slice(0, 4)) + 1)
const tomorrow = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

const save = (basedOn: number, more: Record<string, unknown> = {}) => saveAsset(asset, basedOn, { ...base, ...more })
const rows = () =>
  db.selectFrom('asset_versions').selectAll().where('asset_id', '=', asset).orderBy('version').execute()
const current = async () =>
  (await db.selectFrom('assets').select('current_version').where('id', '=', asset).executeTakeFirstOrThrow())
    .current_version
/** Three versions with the notes a, b and c. */
async function saveThree() {
  asset = await makeAsset(taxpayer, keeper, { notes: 'a' })
  expect(await save(1, { notes: 'b' })).toEqual({ ok: true })
  expect(await save(2, { notes: 'c' })).toEqual({ ok: true })
}

test.each<[string, string, string | undefined]>([
  ['name', 'x'.repeat(200), 'x'.repeat(200)],
  ['name', 'x'.repeat(201), undefined],
  ['name', '  ', undefined],
  ['year', '1900', '1900'],
  ['year', '1899', undefined],
  ['year', day.slice(0, 4), day.slice(0, 4)],
  ['year', nextYear, undefined],
  ['year', '20', undefined],
  ['group', ' Tanah ', 'Tanah'],
  ['group', 'x'.repeat(101), undefined],
  ['status', 'x'.repeat(101), undefined],
  ['documentType', 'x'.repeat(201), undefined],
  ['documentNumber', 'x'.repeat(201), undefined],
  ['documentPlace', 'x'.repeat(201), undefined],
  ['quantity', '2', '2'],
  ['quantity', '10,00', '10'],
  ['quantity', '100.50', '100.5'],
  ['quantity', '1,5', '1.5'],
  ['quantity', '1.500', undefined],
  ['quantity', '0', undefined],
  ['quantity', '-1', undefined],
  ['unit', 'x'.repeat(51), undefined],
  ['country', 'id', 'ID'],
  ['country', 'IDN', undefined],
  ['country', 'I1', undefined],
  ['place', '-6.1234567 , 106.8', '-6.1234567,106.8'],
  ['place', '90,-180', '90,-180'],
  ['place', '90.1,0', undefined],
  ['place', '0,180.1', undefined],
  ['place', '+6,106', undefined],
  ['place', '1e1,106', undefined],
  ['place', '6.12345678,106', undefined],
  ['place', '6', undefined],
  ['checkedOn', day, day],
  ['checkedOn', tomorrow, undefined],
  ['checkedOn', '2025-02-30', undefined],
  ['checkedBy', 'x'.repeat(101), undefined],
  ['taxNumber', 'x'.repeat(101), undefined],
  ['taxName', 'x'.repeat(201), undefined],
  ['taxAddress', 'x'.repeat(501), undefined],
  ['notes', 'x'.repeat(5000), 'x'.repeat(5000)],
  ['notes', 'x'.repeat(5001), undefined],
])('the field %s takes %j as %j', (field, typed, kept) => {
  const read = readRecord({ ...base, [field]: typed }, day)
  expect(read).toEqual(
    kept === undefined
      ? { ok: false, field }
      : { ok: true, record: expect.objectContaining({ ...base, [field]: kept }) as object }
  )
})

test('assessed values are amounts by year; an empty one takes its year out', () => {
  const read = (assessed: unknown) => readRecord({ ...base, assessed }, day)
  expect(read({ 2024: '1500000,5', 2023: ' ' })).toMatchObject({
    ok: true,
    record: { assessed: { 2024: '1500000.50' } },
  })
  const wrong = [{ 1899: '1' }, { [nextYear]: '1' }, { 2024: '1.500' }, { 2024: 'x' }, { 2024: 5 }, { x: '1' }, [], 'x']
  for (const assessed of wrong) expect(read(assessed)).toEqual({ ok: false, field: 'assessed' })
})

test('a refusal names the first field in order, and fields without a rule are left out', () => {
  expect(readRecord({ name: '', year: 'x' })).toEqual({ ok: false, field: 'name' })
  expect(readRecord({ ...base, notes: {}, unit: 5 })).toEqual({ ok: false, field: 'unit' })
  const read = readRecord({ ...base, later: 'x', broken: 1 })
  expect(read.ok && Object.keys(read.record)).toEqual([...textFields, 'assessed'])
})

test('what is stored is read without the check against today', () => {
  const later = { ...base, year: nextYear, checkedOn: tomorrow, assessed: { [nextYear]: '1.00' } }
  expect(readRecord(later)).toMatchObject({ ok: true })
})

test('a save stores the next version, whole, with who saved it', async () => {
  await signInAs(keeper)
  expect(await save(1, { quantity: '1,5', unit: ' ha ' })).toEqual({ ok: true })
  const stored = await rows()
  expect(stored.map(({ version }) => version)).toEqual([1, 2])
  expect(JSON.parse(stored[1].data)).toEqual({
    ...Object.fromEntries(textFields.map((field) => [field, null])),
    ...base,
    quantity: '1.5',
    unit: 'ha',
    assessed: {},
  })
  expect(stored[1]).toMatchObject({ saved_by: keeper, previous: stored[0].fingerprint })
  expect(await current()).toBe(2)
  expect(await checkChain(asset)).toBeNull()
})

test('a save without a change stores nothing, also when a number is typed in another way', async () => {
  await save(1, { quantity: '1.5', assessed: { 2024: '7' } })
  expect(await save(2, { quantity: '1,5', assessed: { 2024: '7,00', 2023: '' } })).toEqual({ ok: true })
  expect(await rows()).toHaveLength(2)
})

test('a stale save and one with a wrong field store nothing', async () => {
  await save(1, { notes: 'b' })
  expect(await save(1, { notes: 'c' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(await save(Number.NaN, { notes: 'c' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(await save(2, { quantity: '1.500' })).toEqual({ ok: false, error: 'asset.invalid', field: 'quantity' })
  expect(await rows()).toHaveLength(2)
})

test('two saves at once: the second is stale', async () => {
  const answers = await Promise.all([save(1, { notes: 'b' }), save(1, { notes: 'c' })])
  expect(answers).toContainEqual({ ok: true })
  expect(answers).toContainEqual({ ok: false, error: 'asset.stale' })
  expect(await checkChain(asset)).toBeNull()
})

test('only the right to change assets of its own taxpayer saves one', async () => {
  await signInAs(other)
  const theirs = await addTaxpayerOf(other, household)
  expect(theirs).toBeTruthy()
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.edit'])
  expect(await save(1, { notes: 'b' })).toEqual({ ok: true })
  for (const id of ['x', randomUUID()]) expect(await saveAsset(id, 1, base)).toEqual(denied)
})

test('the database refuses to change or delete a version, and to delete an asset that has one', async () => {
  await expect(sql`update asset_versions set data = '{}'`.execute(db)).rejects.toThrow('is never changed or deleted')
  await expect(sql`delete from asset_versions`.execute(db)).rejects.toThrow('is never changed or deleted')
  await expect(sql`delete from assets`.execute(db)).rejects.toThrow('violates foreign key constraint')
})

test('three versions fit', async () => {
  await saveThree()
  expect(await checkChain(asset)).toBeNull()
})

const of = (version: number) => sql`asset_id = ${asset} and version = ${version}`
const setCurrent = (version: number) => sql`update assets set current_version = ${version} where id = ${asset}`
/** Each way to touch the history from outside, with the first version that no longer fits. */
const faults: [string, () => ReturnType<typeof sql>[], number][] = [
  ['a changed record', () => [sql`update asset_versions set data = replace(data, '"b"', '"x"') where ${of(2)}`], 2],
  ['another user', () => [sql`update asset_versions set saved_by = ${other} where ${of(2)}`], 2],
  ['another time', () => [sql`update asset_versions set saved_at = saved_at + interval '1 ms' where ${of(1)}`], 1],
  ['a middle version gone', () => [sql`delete from asset_versions where ${of(2)}`], 2],
  ['the first version gone', () => [sql`delete from asset_versions where ${of(1)}`], 1],
  ['the last version gone', () => [sql`delete from asset_versions where ${of(3)}`], 3],
  [
    'the last one gone and the number set back',
    () => [sql`delete from asset_versions where ${of(3)}`, setCurrent(2)],
    3,
  ],
  ['the number set back alone', () => [setCurrent(2)], 3],
  [
    'the last one changed with a fingerprint made without the key',
    () => [sql`update asset_versions set data = replace(data, '"c"', '"x"'), fingerprint = sha256('x') where ${of(3)}`],
    3,
  ],
  ['another seal', () => [sql`update assets set seal = sha256('x') where id = ${asset}`], 4],
  ['another taxpayer', () => [sql`update assets set taxpayer_id = ${taxpayerOfOther} where id = ${asset}`], 4],
]
let taxpayerOfOther: string

test.each(faults)('%s is found', async (_, statements, fault) => {
  taxpayerOfOther = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await saveThree()
  await tamper(...statements())
  expect(await checkChain(asset)).toBe(fault)
})

test.each(faults)('after %s a save is stored and does not cover it up', async (_, statements, fault) => {
  taxpayerOfOther = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await saveThree()
  await tamper(...statements())
  expect(await save(await current(), { notes: 'd' })).toEqual({ ok: true })
  const stored = await rows()
  expect(JSON.parse(stored.at(-1)!.data)).toMatchObject({ notes: 'd', broken: fault })
  expect(await current()).toBe(stored.at(-1)!.version)
  expect(await checkChain(asset)).toBe(fault)
  // Nor does the one after it.
  expect(await save(await current(), { notes: 'e' })).toEqual({ ok: true })
  expect(await checkChain(asset)).toBe(fault)
  const own = await db.selectFrom('assets').select('taxpayer_id').where('id', '=', asset).executeTakeFirstOrThrow()
  expect(await assetOf(own.taxpayer_id, asset)).toMatchObject({ broken: fault, record: { notes: 'e' } })
})

test('a fault already noted is not a change', async () => {
  await saveThree()
  await tamper(sql`delete from asset_versions where ${of(3)}`)
  await save(3, { notes: 'd' })
  const before = (await rows()).length
  expect(await save(await current(), { notes: 'd' })).toEqual({ ok: true })
  expect(await rows()).toHaveLength(before)
})

test('with another SECRET_KEY every history shows as changed, until the old key is back', async () => {
  const key = process.env.SECRET_KEY!
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect(await checkChain(asset)).toBe(1)
  vi.stubEnv('SECRET_KEY', key)
  expect(await checkChain(asset)).toBeNull()
})

test.each([
  ['no JSON', 'x'],
  ['an empty object', '{}'],
  ['an object as its notes', JSON.stringify({ ...base, notes: {} })],
  ['a word as an assessed value', JSON.stringify({ ...base, assessed: { 2024: 'x' } })],
  ['a word as the fault', JSON.stringify({ ...base, broken: 'x' })],
])('when the current version holds %s, the one before it is shown', async (_, data) => {
  await saveThree()
  await tamper(sql`update asset_versions set data = ${data} where ${of(3)}`)
  const found = (await assetOf(taxpayer, asset))!
  expect(found).toMatchObject({ version: 3, broken: 3, record: { notes: 'b' } })
  expect(found.versions.map(({ version, record }) => [version, record?.notes])).toEqual([
    [3, undefined],
    [2, 'b'],
    [1, 'a'],
  ])
  expect((await assetsOf(taxpayer)).find(({ id }) => id === asset)?.record?.notes).toBe('b')
})

test('a stored record may lack a field and have one more', async () => {
  await tamper(sql`update asset_versions set data = ${JSON.stringify({ ...base, later: 'x' })} where ${of(1)}`)
  expect((await assetOf(taxpayer, asset))!.record).toMatchObject({ ...base, notes: null, assessed: {} })
})

test('an asset without a version that can be read is shown last, by its id, and cannot be changed', async () => {
  const good = await makeAsset(taxpayer, keeper, { name: 'Zebra' })
  await tamper(sql`update asset_versions set data = 'x' where ${of(1)}`)
  expect(await assetsOf(taxpayer)).toEqual([
    { id: good, record: expect.objectContaining({ name: 'Zebra' }) as object },
    { id: asset, record: null },
  ])
  expect(await save(1, { notes: 'b' })).toEqual(denied)
  await tamper(sql`delete from asset_versions where ${of(1)}`)
  expect(await assetOf(taxpayer, asset)).toMatchObject({ record: null, versions: [], broken: 1 })
  expect(await save(1, { notes: 'b' })).toEqual(denied)
})

test('assets come by name and then by year, each named with its year and its document number', async () => {
  await makeAsset(taxpayer, keeper, { name: 'Tanah Contoh', year: '2010', documentNumber: 'A-1' })
  await makeAsset(taxpayer, keeper, { name: 'Mobil', year: '2022' })
  const t = (_: 'unreadable', { id }: { id: string }) => `unreadable ${id}`
  expect((await assetsOf(taxpayer)).map((one) => labelOf(one, t))).toEqual([
    'Mobil (2022)',
    'Tanah Contoh (2010, A-1)',
    'Tanah Contoh (2020)',
  ])
  expect(labelOf({ id: 'the-id', record: null }, t)).toBe('unreadable the-id')
})

test('nobody sees assets without the right, and an asset only under its own taxpayer', async () => {
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await assetOf(taxpayer, asset)).not.toBeNull()
  for (const [of, id] of [
    [second, asset],
    [taxpayer, randomUUID()],
    [taxpayer, 'x'],
    ['x', asset],
    [taxpayer.toUpperCase(), asset],
  ])
    expect(await assetOf(of, id)).toBeNull()
  await signInAs(other)
  expect(await assetOf(taxpayer, asset)).toBeNull()
  expect(await assetsOf(taxpayer)).toEqual([])
  expect(await ownerOf(taxpayer)).toBeNull()
})

test('the taxpayers whose assets a user may view are found in their household, by keeper and by grant', async () => {
  const names = async () => (await ownersToView()).map(({ name }) => name)
  await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await names()).toEqual(['Toko Contoh', 'Warung Contoh'])
  await signInAs(other)
  expect(await names()).toEqual([])
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.view'])
  expect(await names()).toEqual([])
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await ownersToView()).toEqual([
    {
      id: taxpayer,
      name: 'Toko Contoh',
      household: 'Rumah Contoh',
      country: 'ID',
      currency: 'IDR',
      zone: 'Asia/Jakarta',
    },
  ])
})

test('a stored number is written as it can be typed', () => {
  expect(numberFormat('id')('1500000.50')).toBe('1500000,50')
  expect(numberFormat('en')('1500000.50')).toBe('1500000.50')
  expect(numberFormat('zh')('1.5')).toBe('1.5')
  expect(numberFormat('id')('')).toBe('')
})
`````

File `src/modules/assets/assets.ts`:

`````ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, requireUser } from '@/modules/access/check'
import { grantsToMe } from '@/modules/access/grants'
import { keyFor } from '@/modules/access/secret-box'
import { cleanText } from '@/modules/access/username'
import { parseAmount } from '@/modules/books/money'
import { isDay, settingsOf, today } from '@/modules/books/today'
import { isId } from '@/modules/books/visible'
import type { Transaction } from 'kysely'
import { createHmac, randomUUID } from 'node:crypto'
import 'server-only'

type Read = (text: string, day?: string) => string | undefined

const upTo =
  (most: number): Read =>
  (text) =>
    [...text].length <= most ? text : undefined

const readYear: Read = (text, day) =>
  /^\d{4}$/.test(text) && text >= '1900' && (!day || text <= day.slice(0, 4)) ? text : undefined

function readPlace(text: string) {
  const found = /^(-?\d{1,3}(?:\.\d{1,7})?) *, *(-?\d{1,3}(?:\.\d{1,7})?)$/.exec(text)
  if (!found || Math.abs(Number(found[1])) > 90 || Math.abs(Number(found[2])) > 180) return undefined
  return `${found[1]},${found[2]}`
}

/**
 * The rule of each field that is a text, in the order in which a refusal names them. A rule gets the trimmed text, and
 * the current day when it is saved and not only read; it gives what is stored, or undefined for a text it refuses.
 */
const rules = {
  name: upTo(200),
  year: readYear,
  group: upTo(100),
  status: upTo(100),
  documentType: upTo(200),
  documentNumber: upTo(200),
  documentPlace: upTo(200),
  quantity: (text) => parseAmount(text)?.replace(/\.?0+$/, ''),
  unit: upTo(50),
  country: (text) => (/^[A-Za-z]{2}$/.test(text) ? text.toUpperCase() : undefined),
  place: readPlace,
  checkedOn: (text, day) => (isDay(text) && (!day || text <= day) ? text : undefined),
  checkedBy: upTo(100),
  taxNumber: upTo(100),
  taxName: upTo(200),
  taxAddress: upTo(500),
  notes: upTo(5000),
} satisfies Record<string, Read>

export type TextField = keyof typeof rules
export type AssetField = TextField | 'assessed'
export const textFields = Object.keys(rules) as TextField[]

/** What describes an asset. `assessed` holds an amount for each year that has one. */
export type AssetRecord = { name: string; year: string } & Record<
  Exclude<TextField, 'name' | 'year'>,
  string | null
> & {
    assessed: Record<string, string>
  }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Undefined for anything but an object from a year to an amount. An empty amount takes its year out. */
function readAssessed(value: unknown, day?: string) {
  if (!isObject(value)) return undefined
  const assessed: Record<string, string> = {}
  for (const [year, typed] of Object.entries(value)) {
    if (typeof typed !== 'string' || !readYear(year, day)) return undefined
    if (!typed.trim()) continue
    const amount = parseAmount(typed)
    if (!amount) return undefined
    assessed[year] = amount
  }
  return assessed
}

/**
 * A record from what a browser sent, with the current day, or from what is stored, without it. A field that is missing
 * is empty, and one that has no rule is left out. A refusal names the first field that breaks its rule.
 */
export function readRecord(
  raw: Record<string, unknown>,
  day?: string
): { ok: true; record: AssetRecord } | { ok: false; field: AssetField } {
  const texts: Partial<Record<TextField, string | null>> = {}
  for (const field of textFields) {
    const value = raw[field] ?? ''
    if (typeof value !== 'string') return { ok: false, field }
    const text = cleanText(value)
    const kept = text ? rules[field](text, day) : field === 'name' || field === 'year' ? undefined : null
    if (kept === undefined) return { ok: false, field }
    texts[field] = kept
  }
  const assessed = readAssessed(raw.assessed ?? {}, day)
  if (!assessed) return { ok: false, field: 'assessed' }
  return { ok: true, record: { ...texts, assessed } as AssetRecord }
}

function parsed(data: string) {
  try {
    const value: unknown = JSON.parse(data)
    return isObject(value) ? value : null
  } catch {
    return null
  }
}

/** The record of a stored version, or null when it is not one that a save could have written. */
function recordOf(data: string): AssetRecord | null {
  const raw = parsed(data)
  if (!raw || (raw.broken !== undefined && !isVersion(raw.broken))) return null
  const read = readRecord(raw)
  return read.ok ? read.record : null
}

const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

type Version = {
  version: number
  data: string
  saved_by: string
  saved_at: Date
  previous: Buffer | null
  fingerprint: Buffer
}
type Asset = { id: string; taxpayer_id: string; current_version: number; seal: Buffer }

const hmac = (...lines: (string | number)[]) =>
  createHmac('sha256', keyFor('asset-history')).update(lines.join('\n')).digest()

const fingerprintOf = (asset: string, { previous, version, saved_by, saved_at, data }: Omit<Version, 'fingerprint'>) =>
  hmac(previous?.toString('hex') ?? '', asset, version, saved_by, saved_at.toISOString(), data)

const sealOf = ({ id, taxpayer_id, current_version }: Omit<Asset, 'seal'>, fingerprint: Buffer) =>
  hmac('seal', id, taxpayer_id, current_version, fingerprint.toString('hex'))

/** An asset with all its versions, oldest first, in one query: a save at the same moment is there whole or not at all. */
async function stored(on: Pick<Transaction<DB>, 'selectFrom'>, id: string) {
  const rows = await on
    .selectFrom('assets')
    .leftJoin('asset_versions', 'asset_id', 'assets.id')
    .leftJoin('users', 'users.id', 'saved_by')
    .select(['assets.id', 'taxpayer_id', 'current_version', 'seal'])
    .select(['version', 'data', 'saved_by', 'saved_at', 'previous', 'fingerprint', 'display_name as savedBy'])
    .where('assets.id', '=', id)
    .orderBy('version')
    .execute()
  if (rows.length === 0) return null
  const [{ taxpayer_id, current_version, seal }] = rows
  const asset: Asset = { id, taxpayer_id, current_version, seal }
  // An asset without any version has one row, whose columns of a version are null.
  const versions = rows.filter((row) => row.version !== null) as (Version & { savedBy: string })[]
  return { asset, versions }
}

/** The first version that does not fit the history, or null when all of it does. */
function faultOf({ asset, versions }: { asset: Asset; versions: Version[] }): number | null {
  let last: Buffer | null = null
  let next = 1
  for (const row of versions) {
    const fits =
      row.version === next &&
      next <= asset.current_version &&
      (last ? row.previous?.equals(last) : row.previous === null) &&
      row.fingerprint.equals(fingerprintOf(asset.id, row))
    if (!fits) break
    last = row.fingerprint
    next += 1
  }
  const isWhole =
    last && next > versions.length && next > asset.current_version && asset.seal.equals(sealOf(asset, last))
  const known = versions.map(({ data }) => parsed(data)?.broken).filter(isVersion)
  return isWhole && known.length === 0 ? null : Math.min(...(isWhole ? [] : [next]), ...known)
}

/** For this part's own code: it asks for no permission. */
export async function checkChain(id: string): Promise<number | null> {
  const found = await stored(db, id)
  return found && faultOf(found)
}

const newest = (versions: { data: string }[]) =>
  versions.map(({ data }) => recordOf(data)).findLast((one) => one) ?? null

async function addVersion(trx: Transaction<DB>, asset: Omit<Asset, 'seal'>, row: Omit<Version, 'fingerprint'>) {
  const fingerprint = fingerprintOf(asset.id, row)
  const seal = sealOf(asset, fingerprint)
  await trx
    .insertInto('assets')
    .values({ ...asset, seal })
    .onConflict((conflict) => conflict.column('id').doUpdateSet({ current_version: asset.current_version, seal }))
    .execute()
  await trx
    .insertInto('asset_versions')
    .values({ asset_id: asset.id, ...row, fingerprint })
    .execute()
}

/** Makes an asset inside the transaction of the entry that names it. The caller has asked for `assets.asset.create`. */
export async function addAsset(trx: Transaction<DB>, taxpayer_id: string, saved_by: string, record: AssetRecord) {
  const id = randomUUID()
  const row = { version: 1, data: JSON.stringify(record), saved_by, saved_at: new Date(), previous: null }
  await addVersion(trx, { id, taxpayer_id, current_version: 1 }, row)
  return id
}

export type AssetAnswer =
  { ok: true } | { ok: false; error: 'denied' | 'asset.stale' | 'asset.invalid'; field?: AssetField }

/** Stores the next version of an asset; nothing when the fields say what is shown already. */
export async function saveAsset(id: string, basedOn: number, fields: Record<string, unknown>): Promise<AssetAnswer> {
  const user = await requireUser()
  const taxpayer = await taxpayerOf(id)
  if (!taxpayer || !(await can('assets.asset.edit', { taxpayer }))) return { ok: false, error: 'denied' }
  const day = today((await householdOf(taxpayer)).zone)

  return db.transaction().execute(async (trx) => {
    await trx.selectFrom('assets').select('id').where('id', '=', id).forUpdate().execute()
    const found = (await stored(trx, id))!
    const { asset, versions } = found
    const shown = newest(versions)
    if (!shown) return { ok: false, error: 'denied' }
    if (asset.current_version !== basedOn) return { ok: false, error: 'asset.stale' }
    const read = readRecord(fields, day)
    if (!read.ok) return { ok: false, error: 'asset.invalid', field: read.field }
    if (JSON.stringify(read.record) === JSON.stringify(shown)) return { ok: true }

    const last = versions.at(-1)!
    const version = Math.max(asset.current_version, last.version) + 1
    // A save must not cover up what does not fit.
    const broken = faultOf(found)
    const data = JSON.stringify({ ...read.record, ...(broken !== null && { broken }) })
    const row = { version, data, saved_by: user.id, saved_at: new Date(), previous: last.fingerprint }
    await addVersion(trx, { id, taxpayer_id: asset.taxpayer_id, current_version: version }, row)
    return { ok: true }
  })
}

/** The taxpayer stored on an asset, or null. It asks for no permission: the caller asks with what it gives. */
export async function taxpayerOf(id: string) {
  if (!isId(id)) return null
  const found = await db.selectFrom('assets').select('taxpayer_id').where('id', '=', id).executeTakeFirst()
  return found?.taxpayer_id ?? null
}

async function householdOf(taxpayer: string) {
  const { country, ...found } = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'household_id')
    .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    // The currency is null while the books are not open.
    .select(['taxpayers.name', 'households.name as household', 'country', 'currency'])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  return { ...found, country, zone: settingsOf(country).zone }
}

const mayView = async (taxpayer: string) => isId(taxpayer) && can('assets.asset.view', { taxpayer })

/** What the pages need to know of a taxpayer; null for a user who may not view its assets. */
export const ownerOf = async (taxpayer: string) => ((await mayView(taxpayer)) ? householdOf(taxpayer) : null)

/** Every taxpayer whose assets the signed-in user may view, looked for where `/books` looks. */
export async function ownersToView() {
  const { id, householdId } = await requireUser()
  const given = (await grantsToMe()).map(({ taxpayer }) => taxpayer.id)
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select('id')
    .where((where) =>
      where.or([
        where('household_id', '=', householdId),
        where('keeper_user_id', '=', id),
        where(
          'id',
          'in',
          where.selectFrom('books_accounts').select('books_accounts.taxpayer_id').where('owner_user_id', '=', id)
        ),
        ...(given.length > 0 ? [where('id', 'in', given)] : []),
      ])
    )
    .orderBy('name')
    .orderBy('id')
    .execute()
  const owners = await Promise.all(taxpayers.map(async ({ id }) => ({ id, owner: await ownerOf(id) })))
  return owners.flatMap(({ id, owner }) => (owner ? [{ id, ...owner }] : []))
}

export type NamedAsset = { id: string; record: AssetRecord | null }

/** The assets of a taxpayer by name and year, those that cannot be read last; none for a user who may not view them. */
export async function assetsOf(taxpayer: string): Promise<NamedAsset[]> {
  if (!(await mayView(taxpayer))) return []
  const rows = await db
    .selectFrom('assets')
    .leftJoin('asset_versions', 'asset_id', 'assets.id')
    .select(['assets.id', 'data'])
    .where('taxpayer_id', '=', taxpayer)
    .orderBy('version')
    .execute()
  return [...Map.groupBy(rows, ({ id }) => id)]
    .map(([id, own]) => ({ id, record: newest(own.flatMap(({ data }) => (data === null ? [] : [{ data }]))) }))
    .sort(({ id, record }, { id: otherId, record: other }) => {
      if (!record || !other) return Number(!record) - Number(!other) || id.localeCompare(otherId)
      return record.name.localeCompare(other.name) || record.year.localeCompare(other.year) || id.localeCompare(otherId)
    })
}

/** An asset with its history, newest version first; null when it is not this taxpayer's or the user may not view it. */
export async function assetOf(taxpayer: string, id: string) {
  if (!isId(id) || !(await mayView(taxpayer))) return null
  const found = await stored(db, id)
  if (!found || found.asset.taxpayer_id !== taxpayer) return null
  const { asset, versions } = found
  const records = new Map(versions.map(({ version, data }) => [version, recordOf(data)]))
  return {
    id,
    version: asset.current_version,
    record: newest(versions),
    /** The first version that does not fit, or null. */
    broken: faultOf(found),
    versions: versions
      .map(({ version, savedBy, saved_at }) => ({
        version,
        savedBy,
        at: saved_at,
        record: records.get(version)!,
        before: records.get(version - 1) ?? null,
      }))
      .reverse(),
  }
}

/** How an asset is named where nothing else tells it from another one. `t` is the screen text `assets`. */
export function labelOf({ id, record }: NamedAsset, t: (key: 'unreadable', values: { id: string }) => string) {
  if (!record) return t('unreadable', { id })
  return `${record.name} (${[record.year, record.documentNumber].filter(Boolean).join(', ')})`
}

/** Writes a stored number as it can be typed: with the decimal mark of the language and nothing between thousands. */
export function numberFormat(locale: string) {
  const mark = new Intl.NumberFormat(locale).formatToParts(1.5).find(({ type }) => type === 'decimal')!.value
  return (stored: string) => stored.replace('.', mark)
}
`````

File `src/modules/assets/test-support.ts`:

`````ts
// Only for tests, beside the ones of `access` and `books`.
import { db } from '@/db/client'
import { sql } from 'kysely'
import { addAsset, readRecord } from './assets'

/** Stores an asset without asking and without an entry. */
export async function makeAsset(taxpayer: string, user: string, more: Record<string, unknown> = {}) {
  const read = readRecord({ name: 'Tanah Contoh', year: '2020', ...more })
  if (!read.ok) throw new Error(`invalid: ${read.field}`)
  return db.transaction().execute((trx) => addAsset(trx, taxpayer, user, read.record))
}

/** Runs statements on the history as somebody could who has the database: the trigger is off meanwhile. */
export async function tamper(...statements: ReturnType<typeof sql>[]) {
  await sql`alter table asset_versions disable trigger asset_versions_kept`.execute(db)
  try {
    for (const statement of statements) await statement.execute(db)
  } finally {
    await sql`alter table asset_versions enable trigger asset_versions_kept`.execute(db)
  }
}
`````

Patch `src/modules/books/test-support.ts`:

`````diff
diff --git a/src/modules/books/test-support.ts b/src/modules/books/test-support.ts
index 20e0bbf..a1357b2 100644
--- a/src/modules/books/test-support.ts
+++ b/src/modules/books/test-support.ts
@@ -1,16 +1,12 @@
 // Only for tests, like the one of `access`, which stands in for Next.js.
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
-import { loadMessages } from '@/i18n/messages'
 import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
-import { createTranslator } from 'next-intl'
 import { saveEntry, type EntryFields, type LineFields } from './entries'
 import { openBooks } from './ledger'
 
-/** For `vi.mock('next-intl/server', …)`: outside a server component next-intl exports stand-ins that throw. */
-export const getLocale = async () => 'en'
-export const getTranslations = async (namespace?: string) =>
-  createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace })
+// For `vi.mock('next-intl/server', …)`.
+export { getLocale, getTranslations } from '@/i18n/test-support'
 
 /** A household with a keeper, who is signed in, two more users, and a taxpayer with open books in rupiah. */
 export async function openBooksOfKeeper() {
`````

### Task 4: The journal keeps the asset of a line

**Files:**
- Modify: `src/modules/books/actions.ts`
- Modify: `src/modules/books/entries.ts`
- Test: `src/modules/books/entry-assets.test.ts`
- Modify: `src/modules/books/test-support.ts`

**Interfaces:**
- Depends: 3
- Model: most-capable
- Consumes: `addAsset`, `assetsOf`, `labelOf`, `ownerOf`, `readRecord` and `makeAsset` from Task 3.
- Produces: `LineFields` with `position?: number | null` and `asset?: string | Record<string, unknown> | null`; `assetChoice(taxpayer, t)` giving `{ accounts: string[]; assets: { id; label; readable }[]; mayCreate: boolean; country: string } | undefined`; the lines of `entryOf` with `position`, and with `asset: string | null` only for a user who may view assets; the form fields `position` and `asset` of the server action `saveEntry`, one of each for every line, `asset` being an id, a JSON object or empty. In the tests' helpers `Lines`, `fieldsWith` and `enterWith`.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/modules/books/entry-assets.test.ts src/modules/books/test-support.ts`

Run: `npm test -- src/modules/books/entry-assets.test.ts`
Expected: FAIL, the lines hold no asset.

- [ ] **Step 2: Take over the rest and run**

`python3 <take.py> <brief> src/modules/books/entries.ts src/modules/books/actions.ts`

Run at the same time: `npm test -- src/modules/books`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

- [ ] **Step 3: Commit**

`git add src && git commit -m "feat: a journal line may name an asset (#19)"`

- [ ] **Step 4: The breaks**

In `entries.ts`, one at a time, each making `entry-assets.test.ts` fail: `sent` keeps what a user without the right sent; `entryOf` gives `asset` to everybody; drop the check on `positions`; ask it before `entry.stale`; drop the check `known.has`; keep the asset on an account that takes none; drop `made`; `takesAsset` true for a cash account.

Patch `src/modules/books/actions.ts`:

`````diff
diff --git a/src/modules/books/actions.ts b/src/modules/books/actions.ts
index 44dfb8f..cb9fa29 100644
--- a/src/modules/books/actions.ts
+++ b/src/modules/books/actions.ts
@@ -24,6 +24,18 @@ export async function openBooks(_: Answer | null, form: FormData): Promise<Answe
   return guarded(async () => shown(await open(text(form, 'taxpayer'), text(form, 'currency'))))
 }
 
+/** The asset of a line: an id, a new one's fields as a JSON object, or empty for none; undefined without the field. */
+function assetIn(typed: string | undefined) {
+  if (!typed) return typed === undefined ? undefined : null
+  if (!typed.startsWith('{')) return typed
+  try {
+    return JSON.parse(typed) as Record<string, unknown>
+  } catch {
+    // No id either, so it is refused.
+    return typed
+  }
+}
+
 /** To the page of the entry, or to the books when the user may not see it there. An entry's own page stays open. */
 async function afterSaving(taxpayer: string, entry: string, isNew: boolean): Promise<Answer> {
   const mayOpen = await entries.maySeeEntry(taxpayer, entry)
@@ -37,7 +49,9 @@ export async function saveEntry(_: Answer | null, form: FormData): Promise<Answe
     const taxpayer = text(form, 'taxpayer')
     const isNew = !form.has('entry')
     // The fields of a line stand in the same order under each name.
-    const [debit, credit, memo] = ['debit', 'credit', 'memo'].map((name) => texts(form, name))
+    const [debit, credit, memo, position, asset] = ['debit', 'credit', 'memo', 'position', 'asset'].map((name) =>
+      texts(form, name)
+    )
     const answer = await entries.saveEntry({
       taxpayer,
       ...(!isNew && { entry: text(form, 'entry'), version: Number(text(form, 'version')) }),
@@ -48,6 +62,8 @@ export async function saveEntry(_: Answer | null, form: FormData): Promise<Answe
         debit: debit[index] ?? '',
         credit: credit[index] ?? '',
         memo: memo[index] ?? '',
+        position: position[index] ? Number(position[index]) : null,
+        asset: assetIn(asset[index]),
       })),
     })
     return answer.ok ? afterSaving(taxpayer, answer.entry, isNew) : answer
`````

Patch `src/modules/books/entries.ts`:

`````diff
diff --git a/src/modules/books/entries.ts b/src/modules/books/entries.ts
index 1ab9128..ce9c8d3 100644
--- a/src/modules/books/entries.ts
+++ b/src/modules/books/entries.ts
@@ -2,16 +2,26 @@ import { db } from '@/db/client'
 import type { DB } from '@/db/types'
 import { can, filterAllowed, requireUser } from '@/modules/access/check'
 import { cleanText } from '@/modules/access/username'
+import { addAsset, assetsOf, labelOf, ownerOf, readRecord, type AssetRecord } from '@/modules/assets/assets'
 import { sql, type Transaction } from 'kysely'
 import 'server-only'
 import { closed, lockBooks, refused } from './ledger'
 import { parseAmount, sumOf } from './money'
-import { isDay, type Period } from './today'
+import { isDay, today, type Period } from './today'
 import { accountsOf, currentEntries, isId, isVisible, resourceOf, viewableAccounts, type Account } from './visible'
 
 export const ENTRIES_PER_PAGE = 50
 
-export type LineFields = { account: string; debit: string; credit: string; memo: string }
+export type LineFields = {
+  account: string
+  debit: string
+  credit: string
+  memo: string
+  /** The place the line has in the version the change is based on; none for a new line. */
+  position?: number | null
+  /** An asset's id, the fields of a new one, or null for none. Absent when the form has no such field. */
+  asset?: string | Record<string, unknown> | null
+}
 export type EntryFields = {
   taxpayer: string
   /** The entry, and the version the change was based on. Both are absent for a new entry. */
@@ -47,6 +57,26 @@ export const postableAccounts = async (taxpayer: string) => mayPost(await accoun
 
 const postableIds = async (taxpayer: string) => new Set((await postableAccounts(taxpayer)).map(({ id }) => id))
 
+/** Whether a line on the account may name an asset. */
+const takesAsset = ({ type, is_cash }: Account) => type === 'expense' || (type === 'asset' && !is_cash)
+
+/**
+ * What the journal form needs to ask for the asset of a line; undefined for a user who may not view assets. `t` is the
+ * screen text `assets`.
+ */
+export async function assetChoice(taxpayer: string, t: Parameters<typeof labelOf>[1]) {
+  const owner = await ownerOf(taxpayer)
+  if (!owner) return undefined
+  const assets = await assetsOf(taxpayer)
+  return {
+    /** The accounts whose lines may name one. */
+    accounts: (await postableAccounts(taxpayer)).filter(takesAsset).map(({ id }) => id),
+    assets: assets.map((asset) => ({ id: asset.id, label: labelOf(asset, t), readable: asset.record !== null })),
+    mayCreate: await can('assets.asset.create', { taxpayer }),
+    country: owner.country,
+  }
+}
+
 /** The number and the current version of an entry of this taxpayer that is visible to the signed-in user, or null. */
 async function visibleEntry(taxpayer: string, entry: string) {
   if (!isId(taxpayer) || !isId(entry)) return null
@@ -67,7 +97,7 @@ const linesOf = (entry: string) =>
     .selectFrom('books_lines')
     .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
     .innerJoin('books_accounts', 'books_accounts.id', 'account_id')
-    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo'])
+    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo', 'position', 'asset_id'])
     .where('entry_id', '=', entry)
     .orderBy('position')
     .execute()
@@ -79,7 +109,12 @@ export async function entryOf(taxpayer: string, id: string) {
   if (!entry) return null
 
   const viewable = new Set((await viewableAccounts(taxpayer)).map((account) => account.id))
-  const lines = Map.groupBy(await linesOf(id), ({ version }) => version)
+  const seesAssets = await can('assets.asset.view', { taxpayer })
+  const lines = Map.groupBy(
+    // The asset of a line leaves this function only for a user who may view assets.
+    (await linesOf(id)).map(({ asset_id, ...line }) => ({ ...line, ...(seesAssets && { asset: asset_id }) })),
+    ({ version }) => version
+  )
   const stored = await db
     .selectFrom('books_entry_versions')
     .innerJoin('users', 'users.id', 'saved_by')
@@ -132,7 +167,7 @@ function readFields({ date, description: typed, lines }: EntryFields) {
 }
 
 type Version = { entry: string; version: number; description: string; cancelled: boolean; saved_by: string }
-type Line = { account_id: string; debit: string; credit: string; memo: string | null }
+type Line = { account_id: string; debit: string; credit: string; memo: string | null; asset_id: string | null }
 
 async function storeVersion(trx: Transaction<DB>, { entry, ...version }: Version, date: string, lines: Line[]) {
   const { id: version_id } = await trx
@@ -142,7 +177,7 @@ async function storeVersion(trx: Transaction<DB>, { entry, ...version }: Version
     .executeTakeFirstOrThrow()
   await trx
     .insertInto('books_lines')
-    .values(lines.map((line, position) => ({ version_id, position, ...line })))
+    .values(lines.map((line, position) => ({ ...line, version_id, position })))
     .execute()
 }
 
@@ -160,7 +195,7 @@ const currentOf = (trx: Transaction<DB>, entry: string) =>
 const currentLinesOf = (trx: Transaction<DB>, version: string) =>
   trx
     .selectFrom('books_lines')
-    .select(['account_id', 'debit', 'credit', 'memo'])
+    .select(['account_id', 'debit', 'credit', 'memo', 'position', 'asset_id'])
     .where('version_id', '=', version)
     .orderBy('position')
     .execute()
@@ -169,6 +204,41 @@ const currentLinesOf = (trx: Transaction<DB>, version: string) =>
 const accountsOn = async (entry: string, version: number) =>
   (await linesOf(entry)).filter((line) => line.version === version).map(({ account }) => account)
 
+/** A line's asset as it is asked for: absent when nobody asked, and then the one the line had is kept. */
+type AskedAsset = string | AssetRecord | null | undefined
+
+/** The asset asked for on each line, or a refusal. `accounts` holds every account named on a line. */
+async function readAssets({ taxpayer, lines }: EntryFields, accounts: Map<string, Account>) {
+  const isNew = (asset: LineFields['asset']) => typeof asset === 'object' && asset !== null
+  const seesAssets = await can('assets.asset.view', { taxpayer })
+  const makesOne = lines.some(({ asset }) => isNew(asset))
+  if (makesOne && !(seesAssets && (await can('assets.asset.create', { taxpayer })))) return refused('denied')
+
+  // Access may have been taken back while the form was open: what it holds then counts as not sent.
+  const sent = lines.map(({ asset }) => (seesAssets ? asset : undefined))
+  const known = new Set(sent.some(Boolean) ? (await assetsOf(taxpayer)).map(({ id }) => id) : [])
+  if (sent.some((asset) => typeof asset === 'string' && !known.has(asset))) return refused('denied')
+
+  const day = makesOne ? today((await ownerOf(taxpayer))!.zone) : ''
+  const asked: AskedAsset[] = []
+  for (const [index, asset] of sent.entries()) {
+    if (asset === null || asset === undefined) {
+      asked.push(asset)
+      continue
+    }
+    const account = accounts.get(lines[index].account)
+    if (account && !takesAsset(account)) return refused('entry.assetInvalid')
+    if (typeof asset === 'string') {
+      asked.push(asset)
+      continue
+    }
+    const read = readRecord(asset, day)
+    if (!read.ok) return refused('entry.assetInvalid')
+    asked.push(read.record)
+  }
+  return { ok: true as const, asked }
+}
+
 /** Stores a new entry, or a new version of one. A cancelled entry that is saved again counts again. */
 export async function saveEntry(fields: EntryFields): Promise<Saved> {
   const { taxpayer, entry } = fields
@@ -182,20 +252,28 @@ export async function saveEntry(fields: EntryFields): Promise<Saved> {
   const based = entry === undefined ? undefined : await visibleEntry(taxpayer, entry)
   if (based === null) return refused('denied')
   const replaced = based ? await accountsOn(based.id, based.version) : []
-  const postable = await postableIds(taxpayer)
+  const postable = new Map((await postableAccounts(taxpayer)).map((account) => [account.id, account]))
   const named = fields.lines.map(({ account }) => account).filter(Boolean)
   if (![...named, ...replaced].every((id) => postable.has(id))) return refused('denied')
+  const assets = await readAssets(fields, postable)
+  if (!assets.ok && assets.error === 'denied') return assets
 
   const read = readFields(fields)
   if (!read.ok) return read
-  const { date, description, lines } = read
+  if (!assets.ok) return assets
+  const { date, description } = read
 
   return db.transaction().execute(async (trx) => {
     await lockBooks(trx, taxpayer)
+    const before = new Map<number, string | null>()
     // The permissions were asked for the accounts of `based.version`, so that one must still be the current one.
     if (based) {
-      const { version } = await currentOf(trx, based.id)
+      const { id, version } = await currentOf(trx, based.id)
       if (version !== based.version || version !== fields.version) return refused('entry.stale')
+      for (const { position, asset_id } of await currentLinesOf(trx, id)) before.set(position, asset_id)
+      const positions = fields.lines.flatMap(({ position }) => position ?? [])
+      if (new Set(positions).size < positions.length || !positions.every((position) => before.has(position)))
+        return refused('denied')
     }
     const accounts = await trx
       .selectFrom('books_accounts')
@@ -206,6 +284,24 @@ export async function saveEntry(fields: EntryFields): Promise<Saved> {
     if (accounts.some(({ id, archived_at }) => archived_at && !replaced.includes(id)))
       return refused('account.archived')
 
+    // Lines that hold the same new asset make it once.
+    const made = new Map<string, string>()
+    const lines: Line[] = []
+    for (const [index, line] of read.lines.entries()) {
+      let asset = assets.asked[index]
+      if (asset === undefined) {
+        const kept = before.get(fields.lines[index].position ?? -1) ?? null
+        asset = takesAsset(postable.get(line.account_id)!) ? kept : null
+      }
+      if (asset !== null && typeof asset === 'object') {
+        const key = JSON.stringify(asset)
+        const id = made.get(key) ?? (await addAsset(trx, taxpayer, user.id, asset))
+        made.set(key, id)
+        asset = id
+      }
+      lines.push({ ...line, asset_id: asset })
+    }
+
     if (based) {
       const version = based.version + 1
       await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', based.id).execute()
`````

File `src/modules/books/entry-assets.test.ts`:

`````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { assetsOf, saveAsset } from '@/modules/assets/assets'
import { makeAsset } from '@/modules/assets/test-support'
import { refresh } from 'next/cache'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { cancelEntry, entryOf, saveEntry, type EntryFields } from './entries'
import { accountId, enterWith, fieldsWith, openBooksOfKeeper, type Lines } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  vi.mocked(refresh).mockClear()
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const refused = (error: string) => ({ ok: false, error })
const denied = refused('denied')
const fresh = { name: 'Mobil Contoh', year: '2022', quantity: '1,5', country: 'au', documentNumber: ' B-1 ' }
const purchase = (named: Lines[number][2], account = '1500'): Lines => [
  [account, 5, named],
  ['1000', -5],
]
const save = async (lines: Lines, more: Partial<EntryFields> = {}) =>
  saveEntry(await fieldsWith(taxpayer, '2026-03-01', lines, more))
const names = async () => (await assetsOf(taxpayer)).map(({ record }) => record?.name)
/** The asset of each line of the current version, as it is stored. */
const kept = async (entry: string) =>
  (
    await db
      .selectFrom('books_lines')
      .innerJoin('books_entry_versions as v', 'v.id', 'version_id')
      .innerJoin('books_entries as e', (join) =>
        join.onRef('e.id', '=', 'v.entry_id').onRef('e.current_version', '=', 'v.version')
      )
      .select('asset_id')
      .where('e.id', '=', entry)
      .orderBy('position')
      .execute()
  ).map(({ asset_id }) => asset_id)
const BOOKKEEPER = [
  'books.entry.view',
  'books.entry.create',
  'books.entry.edit',
  'books.account.view',
  'books.account.post',
]
const give = (...given: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, given)

test('a new asset is made with the entry, as its version 1, by the rules of its fields', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(fresh))
  const [id, none] = await kept(entry)
  expect(none).toBeNull()
  const made = (await assetsOf(taxpayer)).find((one) => one.id === id)!
  expect(made.record).toMatchObject({
    name: 'Mobil Contoh',
    year: '2022',
    quantity: '1.5',
    country: 'AU',
    documentNumber: 'B-1',
  })
  const versions = await db
    .selectFrom('asset_versions')
    .select(['version', 'saved_by'])
    .where('asset_id', '=', id)
    .execute()
  expect(versions).toEqual([{ version: 1, saved_by: keeper }])
})

test('the same new asset on two lines is made once, and another one beside it', async () => {
  const lines: Lines = [
    ['1500', 5, fresh],
    ['5000', 1, { ...fresh, country: 'AU', notes: ' ' }],
    ['1600', 2, { ...fresh, year: '2023' }],
    ['1000', -8],
  ]
  const [one, same, another] = await kept(await enterWith(taxpayer, '2026-03-01', lines))
  expect(same).toBe(one)
  expect(another).not.toBe(one)
  expect(await names()).toHaveLength(3)
})

test('an entry that is refused makes no asset', async () => {
  expect(await save([['1500', 5, fresh], ['1000', -4]])).toEqual(refused('entry.unbalanced')) // prettier-ignore
  expect(await names()).toEqual(['Tanah Contoh'])
})

test.each([
  { ...fresh, name: ' ' },
  { ...fresh, year: '' },
  { ...fresh, year: '2999' },
  { ...fresh, quantity: '1.500' },
  { ...fresh, notes: 5 },
])('a new asset with a field that breaks its rule is refused: %j', async (wrong) => {
  expect(await save(purchase(wrong))).toEqual(refused('entry.assetInvalid'))
  expect(await names()).toEqual(['Tanah Contoh'])
})

test('only a line on an expense account, or on an asset account that is not cash, takes an asset', async () => {
  for (const code of ['1200', '1500', '5100']) expect(await save(purchase(asset, code))).toMatchObject({ ok: true })
  for (const code of ['1100', '2000', '3000', '4000'])
    for (const named of [asset, fresh]) expect(await save(purchase(named, code))).toEqual(refused('entry.assetInvalid'))
})

test('an asset of another taxpayer, an id that is none and one that matches nothing are denied', async () => {
  const theirs = await makeAsset(await addTaxpayerOf(keeper, household, 'Warung Contoh'), keeper)
  for (const id of [theirs, 'x', '{', randomUUID()]) expect(await save(purchase(id))).toEqual(denied)
})

test('cancelling and restoring keep the asset', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  expect(await cancelEntry(taxpayer, entry, 1)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
})

test('a user who may not view assets keeps those of the lines, wherever the lines go, and is told nothing', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  await give(...BOOKKEEPER)
  await signInAs(other)
  const seen = JSON.stringify(await entryOf(taxpayer, entry))
  for (const sign of ['"asset', asset]) expect(seen).not.toContain(sign)

  const fields = await fieldsWith(taxpayer, '2026-03-01', [['5000', 1], ['1500', 5], ['1000', -6]], { entry, version: 1 }) // prettier-ignore
  fields.lines = fields.lines.map((line, index) => ({ ...line, asset: undefined, position: [null, 0, 1][index] }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, asset, null])

  // To a cash account, which can have none.
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  fields.lines[1].account = await accountId(taxpayer, '1100')
  expect(await saveEntry({ ...fields, version: 2 })).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, null, null])
})

test('a place the version does not have, and one sent twice, are denied, but a stale form is told so', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  const at = async (positions: (number | null)[], version = 1) => {
    const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version })
    return saveEntry({ ...fields, lines: fields.lines.map((line, index) => ({ ...line, position: positions[index] })) })
  }
  for (const wrong of [[2, 1], [-1, 1], [Number.NaN, 1], [0.5, 1], [1, 1]]) expect(await at(wrong)).toEqual(denied) // prettier-ignore
  expect(await at([1, 1], 2)).toEqual(refused('entry.stale'))
  expect(await at([1, 0])).toMatchObject({ ok: true })
  // The line on the fixed assets now claims the place of the cash line, which had no asset.
  expect(await kept(entry)).toEqual([null, null])
})

test('a form opened without the field keeps the assets after the user was given the right', async () => {
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version: 1 })
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
  // A form with the field that says none takes it away.
  fields.lines[0].asset = null
  expect(await saveEntry({ ...fields, version: 2 })).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([null, null])
})

test('a form opened with the field keeps the assets after the right was taken back, and makes no new one', async () => {
  const second = await makeAsset(taxpayer, keeper, { name: 'Mobil' })
  const entry = await enterWith(taxpayer, '2026-03-01', purchase(asset))
  await give(...BOOKKEEPER, 'assets.asset.create')
  await signInAs(other)
  for (const [index, sent] of [second, null, 'x'].entries()) {
    const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(sent), { entry, version: index + 1 })
    fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
    expect(await saveEntry(fields)).toMatchObject({ ok: true })
    expect(await kept(entry)).toEqual([asset, null])
  }
  expect(await save(purchase(fresh))).toEqual(denied)
})

test('whoever may view assets but not make them names one and makes none', async () => {
  await give(...BOOKKEEPER, 'assets.asset.view')
  await signInAs(other)
  expect(await save(purchase(asset))).toMatchObject({ ok: true })
  expect(await save(purchase(fresh))).toEqual(denied)
  expect(await saveAsset(asset, 1, fresh)).toEqual(denied)
})

test('the form of the browser says it with one field for each line', async () => {
  const [fixed, cash] = await Promise.all(['1500', '1000'].map((code) => accountId(taxpayer, code)))
  const send = (more: Record<string, string[]>) => {
    const form = new FormData()
    const fields = { taxpayer: [taxpayer], date: ['2026-03-01'], description: ['Contoh'], account: [fixed, cash] }
    const amounts = { debit: ['5', ''], credit: ['', '5'], memo: ['', ''] }
    for (const [name, values] of Object.entries({ ...fields, ...amounts, ...more }))
      for (const value of values) form.append(name, value)
    return actions.saveEntry(null, form)
  }
  await expect(send({ asset: [JSON.stringify(fresh), ''], position: ['', ''] })).rejects.toThrow('redirect to')
  const { id: entry } = await db.selectFrom('books_entries').select('id').executeTakeFirstOrThrow()
  const [made] = await kept(entry)
  expect(made).not.toBeNull()

  expect(await send({ entry: [entry], version: ['1'], position: ['0', '1'] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([made, null])
  expect(await send({ entry: [entry], version: ['2'], position: ['0', '1'], asset: [asset, ''] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
  expect(await send({ entry: [entry], version: ['3'], position: ['x', '1'] })).toEqual(denied)
  expect(await send({ entry: [entry], version: ['3'], position: ['0', '1'], asset: ['{', ''] })).toEqual(denied)
  expect(await send({ entry: [entry], version: ['3'], position: ['0', '1'], asset: ['', ''] })).toEqual({ ok: true })
  expect(await kept(entry)).toEqual([null, null])
})
`````

Patch `src/modules/books/test-support.ts`:

`````diff
diff --git a/src/modules/books/test-support.ts b/src/modules/books/test-support.ts
index a1357b2..dc208c2 100644
--- a/src/modules/books/test-support.ts
+++ b/src/modules/books/test-support.ts
@@ -64,3 +64,19 @@ export async function enter(...fields: Parameters<typeof fieldsOf>) {
   if (!saved.ok) throw new Error(saved.error)
   return saved.entry
 }
+
+export type Lines = [code: string, amount: number, asset?: LineFields['asset']][]
+
+/** The fields of an entry whose lines may name an asset; a line without one says nothing about it. */
+export async function fieldsWith(taxpayer: string, date: string, lines: Lines, more: Partial<EntryFields> = {}) {
+  const amounts = lines.map(([code, amount]): [string, number] => [code, amount])
+  const fields = await fieldsOf(taxpayer, date, amounts, more)
+  return { ...fields, lines: fields.lines.map((line, index) => ({ ...line, asset: lines[index][2] })) }
+}
+
+/** Saves such an entry as the signed-in user and returns its id. */
+export async function enterWith(...fields: Parameters<typeof fieldsWith>) {
+  const saved = await saveEntry(await fieldsWith(...fields))
+  if (!saved.ok) throw new Error(saved.error)
+  return saved.entry
+}
`````

### Task 5: The fields and the form of an asset

**Files:**
- Create: `src/components/ui/asset-fields.tsx`
- Create: `src/components/ui/use-form-action.ts`
- Test: `src/modules/assets/actions.test.ts`
- Create: `src/modules/assets/actions.ts`
- Create: `src/modules/assets/components/asset-form.tsx`
- Modify: `src/modules/books/components/use-form-action.ts`

**Interfaces:**
- Depends: 3
- Model: standard
- Consumes: `saveAsset`, `AssetAnswer` and `TextField` from Task 3.
- Produces: `AssetFields` and its type `AssetFieldValues` (`name`, `year`, `documentType`, `documentNumber`, `quantity`, `unit`, `country`, `notes`) in `src/components/ui/asset-fields.tsx`; `AssetForm` with `action`, `asset`, `version`, `values`, `groups`, `statuses`, `currentYear`; the server action `saveAsset(previous, form)`; `useFormAction(action, textOf)` in `src/components/ui/use-form-action.ts`, which `src/modules/books/components/use-form-action.ts` wraps with the words of the books, its own `useFormAction(action)` and `FormAction` unchanged for its forms.

- [ ] **Step 1: Take over the test and see it fail**

`python3 <take.py> <brief> src/modules/assets/actions.test.ts`

Run: `npm test -- src/modules/assets/actions.test.ts`
Expected: FAIL, `./actions` is missing.

- [ ] **Step 2: Take over the rest and run**

`python3 <take.py> <brief> src/modules/assets/actions.ts src/modules/assets/components/asset-form.tsx src/components/ui/asset-fields.tsx src/components/ui/use-form-action.ts src/modules/books/components/use-form-action.ts`

Run at the same time: `npm test -- src/modules/assets/actions.test.ts src/i18n "src/app/(app)/books"`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass. The forms themselves are tested on their pages, in Tasks 7 and 8.

- [ ] **Step 3: Commit**

`git add src && git commit -m "feat: the fields and the form of an asset (#19)"`

- [ ] **Step 4: The breaks**

In `actions.ts`: call `refresh()` after a refusal too; hand on fields that are no object (`actions.test.ts` fails for each).

File `src/components/ui/asset-fields.tsx`:

`````tsx
'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Textarea } from '@/components/catalyst/textarea'
import { useTranslations } from 'next-intl'

const more = ['documentType', 'documentNumber', 'quantity', 'unit', 'country'] as const

/** What the journal form asks about a new asset, as it is typed. */
export type AssetFieldValues = Record<'name' | 'year' | 'notes' | (typeof more)[number], string>

type Props = {
  values: AssetFieldValues
  onChange: (changed: Partial<AssetFieldValues>) => void
  /** Whether the fields that can wait are unfolded from the start. */
  open?: boolean
}

/** The first fields of an asset. They have no names: the form around them sends their values. */
export function AssetFields({ values, onChange, open }: Props) {
  const t = useTranslations('assets')

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field>
          <Label>{t('field.name')}</Label>
          <Input value={values.name} onChange={(event) => onChange({ name: event.target.value })} required />
        </Field>
        <Field>
          <Label>{t('field.year')}</Label>
          <Input
            inputMode="numeric"
            autoComplete="off"
            value={values.year}
            onChange={(event) => onChange({ year: event.target.value })}
            required
          />
        </Field>
      </div>
      <details open={open} className="space-y-4">
        <summary className="cursor-pointer text-base/6 text-zinc-950 sm:text-sm/6 dark:text-white">{t('more')}</summary>
        <div className="grid gap-4 sm:grid-cols-2">
          {more.map((field) => (
            <Field key={field}>
              <Label>{t(`field.${field}`)}</Label>
              <Input
                inputMode={field === 'quantity' ? 'decimal' : undefined}
                maxLength={field === 'country' ? 2 : undefined}
                value={values[field]}
                onChange={(event) => onChange({ [field]: event.target.value })}
              />
            </Field>
          ))}
        </div>
        <Field>
          <Label>{t('field.notes')}</Label>
          <Textarea value={values.notes} onChange={(event) => onChange({ notes: event.target.value })} />
        </Field>
      </details>
    </div>
  )
}
`````

File `src/components/ui/use-form-action.ts`:

`````ts
'use client'

import { useTranslations } from 'next-intl'
import { startTransition, useActionState, type FormEvent } from 'react'

type Refusal = { ok: false; error: string }

/**
 * A form's action with its refusal in words, which `textOf` gives for every refusal but `denied`. The form is sent from
 * `onSubmit`, because React empties a form after each action it runs itself, a refused one too, and what was typed has to
 * stay.
 */
export function useFormAction<T extends { ok: true } | Refusal>(
  action: (previous: T | null, form: FormData) => Promise<T>,
  textOf: (refusal: Extract<T, Refusal>) => string
) {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState<T | null, FormData>(action, null)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refused = answer && !answer.ok ? (answer as Extract<T, Refusal>) : undefined
  const refusal = refused && (refused.error === 'denied' ? t('denied') : textOf(refused))
  return { form: { action: submit, onSubmit }, pending, refusal }
}
`````

File `src/modules/assets/actions.test.ts`:

`````ts
import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import { saveAsset } from './actions'
import * as assets from './assets'

vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('./assets', () => ({ saveAsset: vi.fn() }))

const save = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return saveAsset(null, form)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(assets.saveAsset).mockResolvedValue({ ok: true })
})

test('hands the fields on and shows the page again when they are stored', async () => {
  expect(await save({ asset: 'the-id', version: '3', fields: '{"name":"x"}' })).toEqual({ ok: true })
  expect(assets.saveAsset).toHaveBeenCalledExactlyOnceWith('the-id', 3, { name: 'x' })
  expect(refresh).toHaveBeenCalledOnce()
})

test('a refusal shows nothing again', async () => {
  vi.mocked(assets.saveAsset).mockResolvedValue({ ok: false, error: 'asset.stale' })
  expect(await save({ asset: 'the-id', version: '3', fields: '{}' })).toEqual({ ok: false, error: 'asset.stale' })
  expect(refresh).not.toHaveBeenCalled()
})

test.each([undefined, 'x', '5', 'null'])('fields that are %j are refused', async (fields) => {
  expect(await save({ asset: 'the-id', version: '3', ...(fields && { fields }) })).toEqual({
    ok: false,
    error: 'denied',
  })
  expect(assets.saveAsset).not.toHaveBeenCalled()
})
`````

File `src/modules/assets/actions.ts`:

`````ts
'use server'

import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import * as assets from './assets'

/** Reads the form of an asset: its id, the version it rests on, and its fields as one JSON object. */
export async function saveAsset(_: assets.AssetAnswer | null, form: FormData): Promise<assets.AssetAnswer> {
  return guarded(async () => {
    const [asset, version, typed] = ['asset', 'version', 'fields'].map((name) => String(form.get(name) ?? ''))
    let fields: unknown
    try {
      fields = JSON.parse(typed)
    } catch {
      return { ok: false, error: 'denied' }
    }
    if (typeof fields !== 'object' || fields === null) return { ok: false, error: 'denied' }
    const answer = await assets.saveAsset(asset, Number(version), fields as Record<string, unknown>)
    if (answer.ok) refresh()
    return answer
  })
}
`````

File `src/modules/assets/components/asset-form.tsx`:

`````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Textarea } from '@/components/catalyst/textarea'
import { AssetFields } from '@/components/ui/asset-fields'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useFormAction } from '@/components/ui/use-form-action'
import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import type { AssetAnswer, TextField } from '../assets'

type Values = Record<TextField, string> & { assessed: Record<string, string> }

type Props = {
  action: (previous: AssetAnswer | null, form: FormData) => Promise<AssetAnswer>
  asset: string
  /** The version the form rests on. */
  version: number
  /** The record, its numbers as they can be typed. */
  values: Values
  /** What the other assets of the taxpayer have, to choose from. */
  groups: string[]
  statuses: string[]
  /** The newest year that an assessed value can have. */
  currentYear: number
}

const rest = [
  'documentPlace',
  'place',
  'checkedOn',
  'checkedBy',
  'taxNumber',
  'taxName',
] as const satisfies readonly TextField[]

/** Changes the record of an asset. A page gives it the version as its `key`, so that it starts again from each one. */
export function AssetForm({ action, asset, version, values, groups, statuses, currentYear }: Props) {
  const t = useTranslations('assets')
  const { form, pending, refusal } = useFormAction(action, ({ error, field }) =>
    error === 'asset.invalid' && field
      ? t(error, { field: t(field === 'assessed' ? field : `field.${field}`) })
      : t('asset.stale')
  )
  const [typed, setTyped] = useState(values)
  const [year, setYear] = useState('')
  const lists = useId()
  const change = (changed: Partial<Values>) => setTyped((before) => ({ ...before, ...changed }))
  const assess = (year: string, amount: string) =>
    setTyped((before) => ({ ...before, assessed: { ...before.assessed, [year]: amount } }))
  const free = Array.from({ length: currentYear - 1899 }, (_, back) => String(currentYear - back)).filter(
    (one) => !(one in typed.assessed)
  )
  const chosen = free.includes(year) ? year : free[0]

  return (
    <form {...form} aria-label={t('title')} className="max-w-2xl space-y-6">
      <input type="hidden" name="asset" value={asset} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="fields" value={JSON.stringify(typed)} />
      <AssetFields values={typed} onChange={change} open />
      <div className="grid gap-4 sm:grid-cols-2">
        {(['group', 'status'] as const).map((field) => (
          <Field key={field}>
            <Label>{t(`field.${field}`)}</Label>
            <Input
              list={`${lists}-${field}`}
              value={typed[field]}
              onChange={(event) => change({ [field]: event.target.value })}
            />
            <datalist id={`${lists}-${field}`}>
              {(field === 'group' ? groups : statuses).map((one) => (
                <option key={one} value={one} />
              ))}
            </datalist>
          </Field>
        ))}
        {rest.map((field) => (
          <Field key={field}>
            <Label>{t(`field.${field}`)}</Label>
            <Input
              type={field === 'checkedOn' ? 'date' : 'text'}
              value={typed[field]}
              onChange={(event) => change({ [field]: event.target.value })}
            />
          </Field>
        ))}
      </div>
      <Field>
        <Label>{t('field.taxAddress')}</Label>
        <Textarea value={typed.taxAddress} onChange={(event) => change({ taxAddress: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.keys(typed.assessed).map((year) => (
          <Field key={year}>
            <Label>{`${t('assessed')} ${year}`}</Label>
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={typed.assessed[year]}
              onChange={(event) => assess(year, event.target.value)}
            />
          </Field>
        ))}
      </div>
      {chosen && (
        <div className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{`${t('assessed')}: ${t('assessedYear')}`}</Label>
            <Select value={chosen} onChange={(event) => setYear(event.target.value)}>
              {free.map((one) => (
                <option key={one}>{one}</option>
              ))}
            </Select>
          </Field>
          <Button type="button" outline onClick={() => assess(chosen, '')}>
            {t('addYear')}
          </Button>
        </div>
      )}
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
    </form>
  )
}
`````

Patch `src/modules/books/components/use-form-action.ts`:

`````diff
diff --git a/src/modules/books/components/use-form-action.ts b/src/modules/books/components/use-form-action.ts
index 0e40ccb..b92cbe0 100644
--- a/src/modules/books/components/use-form-action.ts
+++ b/src/modules/books/components/use-form-action.ts
@@ -1,24 +1,13 @@
 'use client'
 
+import { useFormAction as useForm } from '@/components/ui/use-form-action'
 import { useTranslations } from 'next-intl'
-import { startTransition, useActionState, type FormEvent } from 'react'
 import type { Answer } from '../ledger'
 
 export type FormAction = (previous: Answer | null, form: FormData) => Promise<Answer>
 
-/**
- * A form's action with its refusal in words. The form is sent from `onSubmit`, because React empties a form after each
- * action it runs itself, a refused one too, and what was typed has to stay.
- */
+/** The action of a form of the books, with its refusal in the words of the books. */
 export function useFormAction(action: FormAction) {
-  const t = useTranslations()
-  const [answer, submit, pending] = useActionState(action, null)
-  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
-    event.preventDefault()
-    const form = new FormData(event.currentTarget)
-    startTransition(() => submit(form))
-  }
-  const refusal =
-    answer && !answer.ok ? t(answer.error === 'denied' ? 'access.denied' : `books.${answer.error}`) : undefined
-  return { form: { action: submit, onSubmit }, pending, refusal }
+  const t = useTranslations('books')
+  return useForm(action, ({ error }) => t(error))
 }
`````

### Task 6: What the journal says, and the yearly list

**Files:**
- Test: `src/modules/assets/amounts.test.ts`
- Create: `src/modules/assets/amounts.ts`
- Test: `src/modules/assets/asset-list.test.ts`
- Create: `src/modules/assets/asset-list.ts`

**Interfaces:**
- Depends: 3, 4
- Model: most-capable
- Consumes: `assetsOf`, `NamedAsset`, `makeAsset` and `tamper` from Task 3; `enterWith`, `fieldsWith` and `Lines` from Task 4.
- Produces: `assetLines(taxpayer): Promise<AssetLine[] | null>`, `standingAt(lines, day): Standing`, `paymentsAmong(lines)`, `unnamedAt(taxpayer, day)`, `hiddenAmong(taxpayer, { asset } | { day })` in `amounts.ts`; `listYear(asked, day)` and `assetList(taxpayer, year)` giving `{ amounts: { rows, unnamed, total, hidden } | null; others }` in `asset-list.ts`.

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/modules/assets/amounts.test.ts src/modules/assets/asset-list.test.ts`

Run: `npm test -- src/modules/assets/amounts.test.ts src/modules/assets/asset-list.test.ts`
Expected: FAIL, both modules are missing.

- [ ] **Step 2: Take over the rest and run**

`python3 <take.py> <brief> src/modules/assets/amounts.ts src/modules/assets/asset-list.ts`

Run at the same time: the command of step 1, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

- [ ] **Step 3: Commit**

`git add src && git commit -m "feat: cost, sale and payments from the journal, and the yearly list (#19)"`

- [ ] **Step 4: The breaks**

One at a time, each making one of the two test files fail. In `amounts.ts`: drop the filter of zero changes; drop the order within a day; take the cost before the sale in place of the highest of the year; leave out `costs[first - 1]`; drop `isVisible` from `visibleLines`; drop `v.cancelled`; drop `not a.is_cash` (no test may notice this one, because a cash account is always `operating`: say so and go on); count for the list without the day. In `asset-list.ts`: give a sold asset its cost as amount; drop `unnamed` from the total; drop `byGroup`.

File `src/modules/assets/amounts.test.ts`:

`````ts
import { addGrant, signInAs } from '@/modules/access/test-support'
import { cancelEntry, saveEntry } from '@/modules/books/entries'
import {
  addPrivateCash,
  enter,
  enterWith,
  fieldsWith,
  openBooksOfKeeper,
  type Lines,
} from '@/modules/books/test-support'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { assetLines, hiddenAmong, paymentsAmong, standingAt, unnamedAt, type AssetLine } from './amounts'
import { makeAsset } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

describe('what the lines of an asset say', () => {
  let number = 0
  /** Each step is an entry: its day and the amounts of its lines on the asset's cost. */
  const at = (day: string, ...steps: [string, ...number[]][]) =>
    standingAt(
      steps.flatMap(([date, ...amounts]) => {
        number += 1
        const line = {
          asset: 'a',
          entry: `${number}`,
          number,
          date,
          description: '',
          memo: null,
          type: 'asset' as const,
        }
        return amounts.map((amount): AssetLine => ({ ...line, amount: amount.toFixed(2) }))
      }),
      day
    )
  const owned = (cost: string) => ({ is: 'owned', cost })
  const sold = (year: string, cost: string) => ({ is: 'sold', year, cost })
  const LATER = '2030-12-31'

  test.each<[string, object, [string, ...number[]][]]>([
    ['nothing', { is: 'none' }, []],
    ['bought', owned('100.00'), [['2020-01-01', 100]]],
    ['bought in two entries', owned('150.00'), [['2020-01-01', 100], ['2021-01-01', 50]]], // prettier-ignore
    ['sold whole', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -100]]], // prettier-ignore
    ['sold in part', owned('60.00'), [['2020-01-01', 100], ['2022-05-01', -40]]], // prettier-ignore
    ['sold in two steps in one year', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -40], ['2022-06-01', -60]]], // prettier-ignore
    ['sold in two steps in two years', sold('2023', '60.00'), [['2020-01-01', 100], ['2022-05-01', -40], ['2023-06-01', -60]]], // prettier-ignore
    ['bought and sold in two steps in one year', sold('2022', '100.00'), [['2022-01-01', 100], ['2022-05-01', -40], ['2022-06-01', -60]]], // prettier-ignore
    ['moved in the year of its sale', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', 100, -100], ['2022-06-01', -100]]], // prettier-ignore
    ['moved after the sale', sold('2022', '100.00'), [['2020-01-01', 100], ['2022-05-01', -100], ['2024-06-01', 100, -100]]], // prettier-ignore
    ['only moved', { is: 'none' }, [['2020-01-01', 100, -100]]],
    ['bought and sold on one day', sold('2022', '100.00'), [['2022-05-01', 100], ['2022-05-01', -100]]], // prettier-ignore
    ['the same with the sale typed first', sold('2022', '100.00'), [['2022-05-01', -100], ['2022-05-01', 100]]], // prettier-ignore
    ['sold and bought back', owned('70.00'), [['2020-01-01', 100], ['2022-05-01', -100], ['2023-01-01', 70]]], // prettier-ignore
    ['more taken off than it cost', owned('-50.00'), [['2020-01-01', 100], ['2022-05-01', -150]]], // prettier-ignore
    ['and put right a year later', sold('2023', '0.00'), [['2020-01-01', 100], ['2022-05-01', -150], ['2023-01-01', 50]]], // prettier-ignore
    ['typed in another order than dated', sold('2022', '100.00'), [['2022-05-01', -100], ['2020-01-01', 100]]], // prettier-ignore
  ])('%s', (_, expected, steps) => {
    expect(at(LATER, ...steps)).toEqual(expected)
  })

  test('only what is dated up to the day counts', () => {
    const steps: [string, number][] = [
      ['2020-12-31', 100],
      ['2022-01-01', -100],
    ]
    expect(at('2020-12-30', ...steps)).toEqual({ is: 'none' })
    expect(at('2020-12-31', ...steps)).toEqual(owned('100.00'))
    expect(at('2021-12-31', ...steps)).toEqual(owned('100.00'))
    expect(at('2022-01-01', ...steps)).toEqual(sold('2022', '100.00'))
  })
})

let keeper: string
let owner: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const bought = (date = '2024-01-01', amount = 100, cash = '1000') =>
  enterWith(taxpayer, date, [
    ['1500', amount, asset],
    [cash, -amount],
  ])
const paid = (date: string, amount: number, more = {}, cash = '1000') =>
  enterWith(taxpayer, date, [['5100', amount, asset], [cash, -amount]], more) // prettier-ignore
const linesNow = async () => (await assetLines(taxpayer))!
const standing = async (day = '2030-12-31') => standingAt(await linesNow(), day)

test('cost counts the lines on asset accounts and payments those on expense accounts, newest first', async () => {
  await bought()
  const first = await paid('2024-03-01', 7, { description: 'Pajak 2024' })
  const refund = await paid('2025-03-01', -2)
  await enter(taxpayer, '2025-04-01', [['5100', 9], ['1000', -9]]) // prettier-ignore
  expect(await standing()).toEqual({ is: 'owned', cost: '100.00' })
  expect(paymentsAmong(await linesNow())).toMatchObject([
    { entry: refund, date: '2025-03-01', amount: '-2.00' },
    { entry: first, date: '2024-03-01', amount: '7.00', description: 'Pajak 2024', memo: null },
  ])
})

test('a cancelled entry does not count until it is restored, and only the current version does', async () => {
  const entry = await bought()
  await cancelEntry(taxpayer, entry, 1)
  expect(await standing()).toEqual({ is: 'none' })
  const lines: Lines = [
    ['1500', 80, asset],
    ['1000', -80],
  ]
  expect(await saveEntry(await fieldsWith(taxpayer, '2024-01-01', lines, { entry, version: 2 }))).toMatchObject({
    ok: true,
  })
  expect(await standing()).toEqual({ is: 'owned', cost: '80.00' })
})

test('a hidden purchase and a hidden sale are left out and counted', async () => {
  await addPrivateCash(taxpayer, owner)
  const all = [
    'assets.asset.view',
    'books.report.view',
    'books.entry.create',
    'books.account.post',
    'books.account.view',
  ]
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, all)
  await bought()
  await signInAs(owner)
  await bought('2025-01-01', -100, '1900')
  const second = asset
  asset = await makeAsset(taxpayer, keeper)
  await bought('2025-02-01', 30, '1900')
  const hiddenOne = asset
  asset = second

  expect(await standing()).toMatchObject({ is: 'owned' })
  const own = async (id: string) =>
    standingAt(
      (await linesNow()).filter((line) => line.asset === id),
      '2030-12-31'
    )
  expect(await own(second)).toEqual({ is: 'sold', year: '2025', cost: '100.00' })
  expect(await hiddenAmong(taxpayer, { asset: second })).toBe(0)
  await signInAs(keeper)
  expect(await own(second)).toEqual({ is: 'owned', cost: '100.00' })
  expect(await own(hiddenOne)).toEqual({ is: 'none' })
  expect(await hiddenAmong(taxpayer, { asset: second })).toBe(1)
  expect(await hiddenAmong(taxpayer, { asset: hiddenOne })).toBe(1)
  expect(await hiddenAmong(taxpayer, { day: '2024-12-31' })).toBe(0)
  expect(await hiddenAmong(taxpayer, { day: '2025-01-31' })).toBe(1)
  expect(await hiddenAmong(taxpayer, { day: '2025-12-31' })).toBe(2)
})

test('a hidden entry on an account for assets counts for the list, and one that has nothing to do with it does not', async () => {
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.post',
  ])
  await signInAs(owner)
  await enter(taxpayer, '2024-01-01', [['1600', 5], ['1900', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-01-01', [['1200', 5], ['1900', -5]]) // prettier-ignore
  await enter(taxpayer, '2024-01-01', [['5000', 5], ['1900', -5]]) // prettier-ignore
  await signInAs(keeper)
  expect(await hiddenAmong(taxpayer, { day: '2024-12-31' })).toBe(1)
})

test('what no line gave to an asset stands by account, without zero, cash and the other groups', async () => {
  await bought()
  await enter(taxpayer, '2024-02-01', [['1500', 7], ['1000', -7]]) // prettier-ignore
  await enter(taxpayer, '2024-02-01', [['1200', 3], ['1000', -3]]) // prettier-ignore
  await enter(taxpayer, '2025-02-01', [['1600', 9], ['1000', -9]]) // prettier-ignore
  await enter(taxpayer, '2025-03-01', [['1500', -7], ['1000', 7]]) // prettier-ignore
  expect(await unnamedAt(taxpayer, '2023-12-31')).toEqual([])
  expect(await unnamedAt(taxpayer, '2024-12-31')).toMatchObject([
    { code: '1500', name: 'Fixed assets', amount: '7.00' },
  ])
  expect(await unnamedAt(taxpayer, '2025-12-31')).toMatchObject([{ code: '1600', amount: '9.00' }])
})

test('nothing leaves for a user without the rights', async () => {
  await bought()
  await signInAs(other)
  const give = (action: string) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [action])
  await give('books.account.view')
  expect(await assetLines(taxpayer)).toBeNull()
  await give('assets.asset.view')
  expect(await assetLines(taxpayer)).toBeNull()
  expect(await unnamedAt(taxpayer, '2030-12-31')).toEqual([])
  await give('books.report.view')
  expect(await assetLines(taxpayer)).toHaveLength(1)
})
`````

File `src/modules/assets/amounts.ts`:

`````ts
import { can } from '@/modules/access/check'
import { fromHundredths, toHundredths } from '@/modules/books/money'
import type { AccountType } from '@/modules/books/standard-chart'
import { currentEntries, isVisible, viewableAccounts } from '@/modules/books/visible'
import { sql } from 'kysely'
import 'server-only'

// Like a report of the books, everything here is made from the entries the signed-in user may see, in their current
// version and without the cancelled ones.

export type AssetLine = {
  asset: string
  entry: string
  number: number
  date: string
  description: string
  memo: string | null
  type: AccountType
  /** Debit less credit. */
  amount: string
}

const visibleLines = async (taxpayer: string) =>
  currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .where('v.cancelled', '=', false)
    .where(isVisible(await viewableAccounts(taxpayer)))

/** The lines that name an asset, oldest first; null for a user who may do neither of the two things they are for. */
export async function assetLines(taxpayer: string): Promise<AssetLine[] | null> {
  if (!(await can('assets.asset.view', { taxpayer }))) return null
  if (!(await can('books.report.view', { taxpayer })) && !(await can('books.entry.view', { taxpayer }))) return null
  return (await visibleLines(taxpayer))
    .select(['e.id as entry', 'e.number', 'v.description', 'l.memo'])
    .select([
      sql<string>`l.asset_id`.as('asset'),
      sql<string>`v.entry_date::text`.as('date'),
      sql<AccountType>`a.type`.as('type'),
      sql<string>`l.debit - l.credit`.as('amount'),
    ])
    .where('l.asset_id', 'is not', null)
    .orderBy('v.entry_date')
    .orderBy('e.number')
    .orderBy('l.position')
    .execute()
}

const ZERO = BigInt(0)

/**
 * What the lines of one asset say about it at the end of a day. A sold one has the year of its sale and the highest cost
 * it had in that year; `none` is an asset that has no cost and never lost one.
 */
export type Standing = { is: 'none' } | { is: 'owned'; cost: string } | { is: 'sold'; year: string; cost: string }

export function standingAt(lines: AssetLine[], day: string): Standing {
  const onCost = lines.filter(({ type, date }) => type === 'asset' && date <= day)
  const steps = [...Map.groupBy(onCost, ({ entry }) => entry).values()]
    .map((own) => ({
      date: own[0].date,
      number: own[0].number,
      change: own.reduce((sum, { amount }) => sum + toHundredths(amount), ZERO),
    }))
    // An entry that moves the asset between accounts changes nothing.
    .filter(({ change }) => change !== ZERO)
    // Within a day, what adds comes before what takes off, whichever was typed first.
    .sort(
      (one, other) =>
        one.date.localeCompare(other.date) ||
        Number(one.change < ZERO) - Number(other.change < ZERO) ||
        one.number - other.number
    )
  const costs = steps.reduce<bigint[]>((costs, { change }) => [...costs, (costs.at(-1) ?? ZERO) + change], [])
  const cost = costs.at(-1) ?? ZERO
  if (cost !== ZERO) return { is: 'owned', cost: fromHundredths(cost) }
  if (!steps.some(({ change }) => change < ZERO)) return { is: 'none' }

  const year = steps.at(-1)!.date.slice(0, 4)
  const first = steps.findIndex(({ date }) => date.startsWith(year))
  const inYear = [costs[first - 1] ?? ZERO, ...costs.slice(first)]
  return { is: 'sold', year, cost: fromHundredths(inYear.reduce((most, one) => (one > most ? one : most))) }
}

/** The payments among the lines of one asset, newest first. */
export const paymentsAmong = (lines: AssetLine[]) => lines.filter(({ type }) => type === 'expense').reverse()

/** The accounts of the yearly list whose lines should name an asset. Only for a query that has `books_accounts` as `a`. */
const isForAssets = sql<boolean>`a.type = 'asset' and a.flow = 'investing' and not a.is_cash`

/** For each account that is there for assets, what no line gave to one at the end of a day, by code; not zero ones. */
export async function unnamedAt(taxpayer: string, day: string) {
  if (!(await can('books.report.view', { taxpayer }))) return []
  return (await visibleLines(taxpayer))
    .select(['a.id', 'a.code', 'a.name', sql<string>`sum(l.debit - l.credit)`.as('amount')])
    .where('l.asset_id', 'is', null)
    .where(isForAssets)
    .where('v.entry_date', '<=', sql<Date>`${day}::date`)
    .groupBy(['a.id', 'a.code', 'a.name'])
    .having(sql<boolean>`sum(l.debit - l.credit) <> 0`)
    .orderBy(sql`a.code collate "C"`)
    .execute()
}

/** How many entries the user is not shown that name the asset, or, with a day, that the list at that day rests on. */
export async function hiddenAmong(taxpayer: string, about: { asset: string } | { day: string }): Promise<number> {
  if (!(await can('assets.asset.view', { taxpayer }))) return 0
  const its =
    'asset' in about
      ? sql<boolean>`l.asset_id = ${about.asset}`
      : sql<boolean>`l.asset_id is not null or ${isForAssets}`
  let hidden = currentEntries(taxpayer)
    .where('v.cancelled', '=', false)
    .where(sql<boolean>`not ${isVisible(await viewableAccounts(taxpayer))}`)
    .where(
      sql<boolean>`exists (
        select from books_lines l join books_accounts a on a.id = l.account_id where l.version_id = v.id and (${its})
      )`
    )
  if ('day' in about) hidden = hidden.where('v.entry_date', '<=', sql<Date>`${about.day}::date`)
  const { count } = await hidden.select(sql<number>`count(*)::int`.as('count')).executeTakeFirstOrThrow()
  return count
}
`````

File `src/modules/assets/asset-list.test.ts`:

`````ts
import { addGrant, signInAs } from '@/modules/access/test-support'
import { enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { assetList, listYear } from './asset-list'
import { makeAsset, tamper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ keeper, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const move = (asset: string, date: string, amount: number) =>
  enterWith(taxpayer, date, [
    ['1500', amount, asset],
    ['1000', -amount],
  ])

test.each([
  ['2020', '2020'],
  ['1900', '1900'],
  ['2026', '2026'],
  ['1899', '2025'],
  ['2027', '2025'],
  ['x', '2025'],
  [undefined, '2025'],
  [['2020'], '2025'],
])('the year %j of an address is %s', (asked, year) => {
  expect(listYear(asked, '2026-05-01')).toBe(year)
})

test('the list before the purchase, of its year, between, of the year of the sale, and after', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await move(asset, '2024-05-01', -100)
  const seen = async (year: string) => {
    const { amounts, others } = await assetList(taxpayer, year)
    return [amounts!.rows.map(({ cost, amount, sold }) => [cost, amount, sold]), others.length]
  }
  expect(await seen('2021')).toEqual([[], 1])
  expect(await seen('2022')).toEqual([[['100.00', '100.00', undefined]], 0])
  expect(await seen('2023')).toEqual([[['100.00', '100.00', undefined]], 0])
  expect(await seen('2024')).toEqual([[['100.00', '0.00', '2024']], 0])
  expect(await seen('2025')).toEqual([[], 1])
})

test('rows come by group, without one later, and what cannot be read last; the total holds what no line gave', async () => {
  const names = ['Zebra', 'Mobil', 'Tanah', 'Rusak']
  const groups = ['B', undefined, 'A', 'A']
  const ids: string[] = []
  for (const [index, name] of names.entries()) {
    const id = await makeAsset(taxpayer, keeper, { name, group: groups[index] })
    ids.push(id)
    await move(id, '2022-05-01', 10)
  }
  await tamper(sql`update asset_versions set data = 'x' where asset_id = ${ids[3]}`)
  await move(ids[1], '2023-05-01', -10)
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore

  const { amounts } = await assetList(taxpayer, '2023')
  expect(amounts!.rows.map(({ id }) => id)).toEqual([ids[2], ids[0], ids[1], ids[3]])
  expect(amounts).toMatchObject({ unnamed: [{ code: '1600', amount: '5.00' }], hidden: 0 })
  expect(amounts!.total).toEqual({ cost: '45.00', amount: '35.00' })
})

test('without the right to reports there are no amounts, only the assets; without the right to assets nothing', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  await move(asset, '2022-05-01', 100)
  await signInAs(other)
  expect(await assetList(taxpayer, '2022')).toEqual({ amounts: null, others: [] })
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view'])
  expect(await assetList(taxpayer, '2022')).toMatchObject({ amounts: null, others: [{ id: asset }] })
  // Reports without the accounts: every entry is hidden, and the asset has no amount.
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  expect(await assetList(taxpayer, '2022')).toMatchObject({ amounts: { rows: [], hidden: 1 }, others: [{ id: asset }] })
})
`````

File `src/modules/assets/asset-list.ts`:

`````ts
import { can } from '@/modules/access/check'
import { sumOf } from '@/modules/books/money'
import 'server-only'
import { assetLines, hiddenAmong, standingAt, unnamedAt } from './amounts'
import { assetsOf, type NamedAsset } from './assets'

/** The year an address asks for, from 1900 to the current one; else the last full year. */
export function listYear(asked: unknown, day: string): string {
  const current = day.slice(0, 4)
  const isYear = typeof asked === 'string' && /^\d{4}$/.test(asked) && asked >= '1900' && asked <= current
  return isYear ? asked : String(Number(current) - 1)
}

export type ListRow = NamedAsset & {
  cost: string
  amount: string
  /** The year of the sale, for an asset sold in the year of the list. */
  sold?: string
}

/** Without a group last, and what cannot be read after all others. The assets come by name already. */
const byGroup = ({ record }: ListRow, { record: other }: ListRow) =>
  Number(!record) - Number(!other) ||
  Number(!record?.group) - Number(!other?.group) ||
  (record?.group ?? '').localeCompare(other?.group ?? '')

/**
 * The assets of a taxpayer at the end of a year. `amounts` is null for a user who may not see figures; then every asset
 * is among `others`, which else has those without a row.
 */
export async function assetList(taxpayer: string, year: string) {
  const assets = await assetsOf(taxpayer)
  if (!(await can('books.report.view', { taxpayer }))) return { amounts: null, others: assets }

  const day = `${year}-12-31`
  const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
  const rows = assets.flatMap((asset): ListRow[] => {
    const standing = standingAt(lines.get(asset.id) ?? [], day)
    if (standing.is === 'owned') return [{ ...asset, cost: standing.cost, amount: standing.cost }]
    if (standing.is === 'sold' && standing.year === year)
      return [{ ...asset, cost: standing.cost, amount: '0.00', sold: year }]
    return []
  })
  rows.sort(byGroup)
  const unnamed = await unnamedAt(taxpayer, day)
  const total = (figures: { cost: string; amount: string }[]) => {
    const left = unnamed.map(({ amount }) => amount)
    return {
      cost: sumOf([...figures.map(({ cost }) => cost), ...left]),
      amount: sumOf([...figures.map(({ amount }) => amount), ...left]),
    }
  }
  const listed = new Set(rows.map(({ id }) => id))
  return {
    amounts: { rows, unnamed, total: total(rows), hidden: await hiddenAmong(taxpayer, { day }) },
    others: assets.filter(({ id }) => !listed.has(id)),
  }
}
`````

### Task 7: The entry's screens and the files

**Files:**
- Modify: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Create: `src/modules/assets/files-owner.ts`
- Modify: `src/modules/books/components/entry-form.tsx`
- Create: `src/modules/books/files-owner.ts`
- Test: `src/modules/files/owners.test.ts`
- Modify: `src/modules/files/owners.ts`

**Interfaces:**
- Depends: 3, 4, 5
- Model: standard
- Consumes: `taxpayerOf` and `makeAsset` from Task 3; `assetChoice`, the lines of `entryOf`, `enterWith` and `Lines` from Task 4; `AssetFields` and `AssetFieldValues` from Task 5.
- Produces: `owners['books.entry']` and `owners['assets.asset']`; the entry page with the assets of its lines and with `FileList`; the journal form with the field "asset".

- [ ] **Step 1: Take over the tests and see them fail**

`python3 <take.py> <brief> src/modules/files/owners.test.ts "src/app/(app)/books/books.test.tsx"`

Run: `npm test -- src/modules/files/owners.test.ts "src/app/(app)/books/books.test.tsx"`
Expected: FAIL, `owners` is empty and the page of an entry has no link to an asset.

- [ ] **Step 2: Take over the rest and run**

`python3 <take.py> <brief> src/modules/files/owners.ts src/modules/assets/files-owner.ts src/modules/books/files-owner.ts src/modules/books/components/entry-form.tsx "src/app/(app)/books/[taxpayer]/entries/new/page.tsx" "src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx"`

Run at the same time: `npm test -- src/modules/files "src/app/(app)/books" src/app/direct`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

- [ ] **Step 3: Commit**

`git add src && git commit -m "feat: the asset of a line and the files of an entry on its page (#19)"`

- [ ] **Step 4: The breaks**

One at a time, each making one of the two test files fail: `mayChange` of an entry true for whoever sees it; `mayChange` of an asset asks `assets.asset.view`; the entry form without the hidden field `position`; the entry page gives `FileList` its actions always (when no test here notices it, say so: Task 8's browser test does).

Patch `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`:

`````diff
diff --git a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
index 86224b1..62ab97b 100644
--- a/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx
@@ -1,24 +1,38 @@
 import { Badge } from '@/components/catalyst/badge'
 import { Subheading } from '@/components/catalyst/heading'
 import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
-import { Text } from '@/components/catalyst/text'
+import { Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
+import { FileList } from '@/components/ui/file-list'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
 import { cancelEntry, saveEntry } from '@/modules/books/actions'
 import { CancelEntryForm } from '@/modules/books/components/cancel-entry-form'
 import { EntryForm } from '@/modules/books/components/entry-form'
 import { NotOpened } from '@/modules/books/components/notes'
-import { entryOf, postableAccounts } from '@/modules/books/entries'
+import { assetChoice, entryOf, postableAccounts } from '@/modules/books/entries'
 import { booksOf } from '@/modules/books/ledger'
 import { amountFormat } from '@/modules/books/money'
+import { deleteFile, uploadFile } from '@/modules/files/file-actions'
+import { filesOf } from '@/modules/files/files'
 import { getLocale, getTranslations } from 'next-intl/server'
 
 type Content = NonNullable<NonNullable<Awaited<ReturnType<typeof entryOf>>>['versions'][number]['content']>
 
+type VersionProps = {
+  version: Content
+  currency: string
+  taxpayer: string
+  /** The name of each asset by its id. */
+  assets: Map<string, string>
+}
+
 /** One version of an entry in full. */
-async function Version({ version, currency }: { version: Content; currency: string }) {
+async function Version({ version, currency, taxpayer, assets }: VersionProps) {
   const t = await getTranslations('books.entry')
+  const tLine = await getTranslations('books.line')
+  // The lines name none to a user who may not view assets.
+  const hasAssets = version.lines.some(({ asset }) => asset)
   const show = amountFormat(await getLocale(), currency)
 
   return (
@@ -33,10 +47,11 @@ async function Version({ version, currency }: { version: Content; currency: stri
             <TableHeader className="text-right">{t('debit')}</TableHeader>
             <TableHeader className="text-right">{t('credit')}</TableHeader>
             <TableHeader>{t('memo')}</TableHeader>
+            {hasAssets && <TableHeader>{tLine('asset')}</TableHeader>}
           </TableRow>
         </TableHead>
         <TableBody>
-          {version.lines.map(({ code, name, debit, credit, memo }, position) => (
+          {version.lines.map(({ code, name, debit, credit, memo, asset }, position) => (
             <TableRow key={position}>
               <TableCell>
                 {code} {name}
@@ -44,6 +59,11 @@ async function Version({ version, currency }: { version: Content; currency: stri
               <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
               <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
               <TableCell className="whitespace-normal">{memo}</TableCell>
+              {hasAssets && (
+                <TableCell className="whitespace-normal">
+                  {asset && <TextLink href={`/books/${taxpayer}/assets/${asset}`}>{assets.get(asset)}</TextLink>}
+                </TableCell>
+              )}
             </TableRow>
           ))}
         </TableBody>
@@ -66,13 +86,15 @@ export default async function EntryPage({ params }: { params: Promise<{ taxpayer
   const time = new Intl.DateTimeFormat(await getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
   const { number, version, current, versions, mayEdit, mayCancel } = entry
   const typed = (amount: string) => (amount === '0.00' ? '' : amount)
+  const choice = await assetChoice(taxpayer, await getTranslations('assets'))
+  const shown = { currency, taxpayer, assets: new Map(choice?.assets.map(({ id, label }) => [id, label])) }
 
   return (
     <>
       <PageHeader title={`${t('entry.number')} ${number}: ${books.name}`} />
       <div className="mt-8 space-y-10">
         <section className="space-y-4">
-          <Version version={current} currency={currency} />
+          <Version version={current} {...shown} />
         </section>
 
         <section className="space-y-4">
@@ -81,7 +103,7 @@ export default async function EntryPage({ params }: { params: Promise<{ taxpayer
             {versions.map(({ version, savedBy, at, content }) => (
               <li key={version} className="space-y-2">
                 <Text>{t('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
-                {content ? <Version version={content} currency={currency} /> : <Text>{t('entry.versionHidden')}</Text>}
+                {content ? <Version version={content} {...shown} /> : <Text>{t('entry.versionHidden')}</Text>}
               </li>
             ))}
           </ol>
@@ -99,17 +121,20 @@ export default async function EntryPage({ params }: { params: Promise<{ taxpayer
               name,
               archived: archived_at !== null,
             }))}
+            choice={choice}
             date={current.date}
             entry={{
               id,
               version,
               cancelled: current.cancelled,
               description: current.description,
-              lines: current.lines.map(({ account, debit, credit, memo }) => ({
+              lines: current.lines.map(({ account, debit, credit, memo, position, asset }) => ({
                 account,
                 debit: typed(debit),
                 credit: typed(credit),
                 memo: memo ?? '',
+                position,
+                asset,
               })),
             }}
           />
@@ -117,6 +142,13 @@ export default async function EntryPage({ params }: { params: Promise<{ taxpayer
         {mayCancel && !current.cancelled && (
           <CancelEntryForm action={cancelEntry} taxpayer={taxpayer} entry={id} version={version} />
         )}
+        <FileList
+          files={await filesOf('books.entry', id)}
+          kind="books.entry"
+          record={id}
+          timeZone={zone}
+          {...((mayEdit || mayCancel) && { upload: uploadFile, remove: deleteFile })}
+        />
       </div>
     </>
   )
`````

Patch `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`:

`````diff
diff --git a/src/app/(app)/books/[taxpayer]/entries/new/page.tsx b/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
index de9ad72..3fd9108 100644
--- a/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/entries/new/page.tsx
@@ -4,7 +4,7 @@ import { can, requireUser } from '@/modules/access/check'
 import { saveEntry } from '@/modules/books/actions'
 import { EntryForm } from '@/modules/books/components/entry-form'
 import { NotOpened } from '@/modules/books/components/notes'
-import { postableAccounts } from '@/modules/books/entries'
+import { assetChoice, postableAccounts } from '@/modules/books/entries'
 import { booksOf } from '@/modules/books/ledger'
 import { today } from '@/modules/books/today'
 import { getTranslations } from 'next-intl/server'
@@ -29,6 +29,7 @@ export default async function NewEntryPage({ params }: { params: Promise<{ taxpa
           taxpayer={taxpayer}
           currency={books.currency}
           accounts={accounts.map(({ id, code, name }) => ({ id, code, name, archived: false }))}
+          choice={await assetChoice(taxpayer, await getTranslations('assets'))}
           date={today(books.zone)}
         />
       </div>
`````

Patch `src/app/(app)/books/books.test.tsx`:

`````diff
diff --git a/src/app/(app)/books/books.test.tsx b/src/app/(app)/books/books.test.tsx
index 79752f0..5969db9 100644
--- a/src/app/(app)/books/books.test.tsx
+++ b/src/app/(app)/books/books.test.tsx
@@ -1,8 +1,17 @@
 import { loadMessages } from '@/i18n/messages'
 import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
+import { makeAsset } from '@/modules/assets/test-support'
 import { removeAccount } from '@/modules/books/accounts'
 import { cancelEntry, saveEntry } from '@/modules/books/entries'
-import { accountId, addPrivateCash, enter, fieldsOf, openBooksOfKeeper } from '@/modules/books/test-support'
+import {
+  accountId,
+  addPrivateCash,
+  enter,
+  enterWith,
+  fieldsOf,
+  openBooksOfKeeper,
+  type Lines,
+} from '@/modules/books/test-support'
 import { NextIntlClientProvider } from 'next-intl'
 import { randomUUID } from 'node:crypto'
 import type { ReactNode } from 'react'
@@ -367,3 +376,32 @@ test('what touches a private account is counted, named hidden, and linked for no
   contains(ledger, ['IDR 7.00', `/entries/${moved}`])
   expect(ledger).not.toContain(`/entries/${transfer}`)
 })
+
+test('the page of an entry links the asset of a line and has the files, and tells nobody else', async () => {
+  const asset = await makeAsset(taxpayer, keeper)
+  const lines: Lines = [
+    ['1500', 5, asset],
+    ['1000', -5],
+  ]
+  const entry = await enterWith(taxpayer, '2026-03-01', lines)
+  const html = await entryPage(entry)
+  // In the current version and in the timeline.
+  expect(html.split(`href="/books/${taxpayer}/assets/${asset}">Tanah Contoh (2020)</a>`)).toHaveLength(3)
+  expect(html).toContain(`<input type="hidden" name="asset" value="${asset}"/>`)
+  expect(html).toContain('Add a photo or a file')
+
+  expect(await newEntry()).toContain('name="asset"')
+
+  await give(other, [
+    'books.entry.view',
+    'books.entry.create',
+    'books.entry.edit',
+    'books.account.view',
+    'books.account.post',
+  ])
+  await signInAs(other)
+  const theirs = await entryPage(entry)
+  expect(theirs).toContain('name="position"')
+  for (const sign of [asset, 'Tanah Contoh', 'name="asset"', '>Asset<']) expect(theirs).not.toContain(sign)
+  expect(await newEntry()).not.toContain('name="asset"')
+})
`````

File `src/modules/assets/files-owner.ts`:

`````ts
import { can } from '@/modules/access/check'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'
import { taxpayerOf } from './assets'

const may = async (action: string, asset: string) => {
  const taxpayer = await taxpayerOf(asset)
  return taxpayer !== null && can(action, { taxpayer })
}

/** Who may see and who may change the files of an asset. */
export const assetFiles: FileOwner = {
  mayView: (asset) => may('assets.asset.view', asset),
  mayChange: (asset) => may('assets.asset.edit', asset),
}
`````

Patch `src/modules/books/components/entry-form.tsx`:

`````diff
diff --git a/src/modules/books/components/entry-form.tsx b/src/modules/books/components/entry-form.tsx
index f826b87..3304967 100644
--- a/src/modules/books/components/entry-form.tsx
+++ b/src/modules/books/components/entry-form.tsx
@@ -5,6 +5,7 @@ import { Field, Label } from '@/components/catalyst/fieldset'
 import { Input } from '@/components/catalyst/input'
 import { Select } from '@/components/catalyst/select'
 import { Strong, Text } from '@/components/catalyst/text'
+import { AssetFields, type AssetFieldValues } from '@/components/ui/asset-fields'
 import { FormError } from '@/components/ui/form-error'
 import { PendingButton } from '@/components/ui/pending-button'
 import { useLocale, useTranslations } from 'next-intl'
@@ -12,7 +13,9 @@ import { useState } from 'react'
 import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
 import { useFormAction, type FormAction } from './use-form-action'
 
-type Line = { account: string; debit: string; credit: string; memo: string }
+type Line = { account: string; debit: string; credit: string; memo: string; asset: string }
+/** A line of the entry to change, with its place there. */
+type StoredLine = Omit<Line, 'asset'> & { position: number; asset?: string | null }
 
 type Props = {
   action: FormAction
@@ -20,30 +23,62 @@ type Props = {
   currency: string
   /** The accounts the user may post to, and any other on the entry now. */
   accounts: { id: string; code: string; name: string; archived: boolean }[]
+  /** What a line may say about an asset; absent for a user who may not view assets. */
+  choice?: {
+    /** The accounts whose lines may name one. */
+    accounts: string[]
+    /** One that is not readable is offered only on a line that names it already. */
+    assets: { id: string; label: string; readable: boolean }[]
+    mayCreate: boolean
+    /** What the country of a new one starts with. */
+    country: string
+  }
   date: string
   /** The entry to change, with the version the page shows. Without it the form is for a new one. */
-  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: Line[] }
+  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: StoredLine[] }
 }
 
-const empty: Line = { account: '', debit: '', credit: '', memo: '' }
+const empty: Line = { account: '', debit: '', credit: '', memo: '', asset: '' }
+/** Stands for a new asset among the ids. */
+const NEW = 'new'
 
 /** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
-export function EntryForm({ action, taxpayer, currency, accounts, date, entry }: Props) {
+export function EntryForm({ action, taxpayer, currency, accounts, choice, date, entry }: Props) {
   const t = useTranslations('books')
   const show = amountFormat(useLocale(), currency)
   const { form, pending, refusal } = useFormAction(action)
-  // `key` tells the lines apart while some are added and removed; `was` is the account the entry has there now.
+  const unmade: AssetFieldValues = {
+    name: '',
+    year: '',
+    documentType: '',
+    documentNumber: '',
+    quantity: '',
+    unit: '',
+    country: choice?.country ?? '',
+    notes: '',
+  }
+  const newLine = (key: number) => ({ ...empty, key, position: '', was: '', named: '', unmade })
+  // `key` tells the lines apart while some are added and removed; `was` and `named` are the account and the asset the
+  // entry has there now, and `unmade` is what was typed about a new asset.
   const [lines, setLines] = useState(() =>
-    (entry?.lines ?? [empty, empty]).map((line, key) => ({ ...line, key, was: line.account }))
+    entry
+      ? entry.lines.map(({ position, ...line }, key) => {
+          const asset = line.asset ?? ''
+          return { ...line, asset, key, position: String(position), was: line.account, named: asset, unmade }
+        })
+      : [newLine(0), newLine(1)]
   )
   const [nextKey, setNextKey] = useState(lines.length)
 
-  const change = (key: number, changed: Partial<Line>) =>
+  const change = (key: number, changed: Partial<Line & { unmade: AssetFieldValues }>) =>
     setLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...changed } : line)))
   const add = () => {
-    setLines([...lines, { ...empty, key: nextKey, was: '' }])
+    setLines([...lines, newLine(nextKey)])
     setNextKey(nextKey + 1)
   }
+  // The asset goes with an account that cannot have one.
+  const changeAccount = (key: number, account: string) =>
+    change(key, { account, ...(!choice?.accounts.includes(account) && { asset: '', unmade }) })
   // What is no amount yet counts as nothing; the server says so when it is sent.
   const total = (side: 'debit' | 'credit') => sumOf(lines.map((line) => parseAmount(line[side]) ?? '0'))
   const [debit, credit] = [total('debit'), total('credit')]
@@ -69,13 +104,15 @@ export function EntryForm({ action, taxpayer, currency, accounts, date, entry }:
       </div>
 
       <ol className="space-y-4">
-        {lines.map(({ key, account, debit, credit, memo, was }) => (
+        {lines.map(({ key, account, debit, credit, memo, asset, position, was, named, unmade }) => (
           <li key={key} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
+            <input type="hidden" name="position" value={position} />
+            {choice && <input type="hidden" name="asset" value={asset === NEW ? JSON.stringify(unmade) : asset} />}
             <Select
               name="account"
               aria-label={t('entry.account')}
               value={account}
-              onChange={(event) => change(key, { account: event.target.value })}
+              onChange={(event) => changeAccount(key, event.target.value)}
             >
               <option value="">{t('entry.account')}</option>
               {accounts
@@ -119,6 +156,32 @@ export function EntryForm({ action, taxpayer, currency, accounts, date, entry }:
             >
               {t('entry.removeLine')}
             </Button>
+            {choice?.accounts.includes(account) && (
+              <div className="space-y-4 sm:col-span-full">
+                <Select
+                  className="sm:max-w-md"
+                  aria-label={t('line.asset')}
+                  value={asset}
+                  onChange={(event) => change(key, { asset: event.target.value })}
+                >
+                  <option value="">{t('line.noAsset')}</option>
+                  {choice.mayCreate && <option value={NEW}>{t('line.newAsset')}</option>}
+                  {choice.assets
+                    .filter(({ id, readable }) => readable || id === named)
+                    .map(({ id, label }) => (
+                      <option key={id} value={id}>
+                        {label}
+                      </option>
+                    ))}
+                </Select>
+                {asset === NEW && (
+                  <AssetFields
+                    values={unmade}
+                    onChange={(changed) => change(key, { unmade: { ...unmade, ...changed } })}
+                  />
+                )}
+              </div>
+            )}
           </li>
         ))}
       </ol>
`````

File `src/modules/books/files-owner.ts`:

`````ts
import { db } from '@/db/client'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'
import { entryOf, maySeeEntry } from './entries'
import { isId } from './visible'

async function taxpayerOf(entry: string) {
  if (!isId(entry)) return null
  const found = await db.selectFrom('books_entries').select('taxpayer_id').where('id', '=', entry).executeTakeFirst()
  return found?.taxpayer_id ?? null
}

/** Whoever sees an entry sees its files, and whoever could change or cancel it adds and removes them. */
export const entryFiles: FileOwner = {
  async mayView(id) {
    const taxpayer = await taxpayerOf(id)
    return taxpayer !== null && maySeeEntry(taxpayer, id)
  },
  async mayChange(id) {
    const taxpayer = await taxpayerOf(id)
    const entry = taxpayer && (await entryOf(taxpayer, id))
    return !!entry && (entry.mayEdit || entry.mayCancel)
  },
}
`````

File `src/modules/files/owners.test.ts`:

`````ts
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { makeAsset } from '@/modules/assets/test-support'
import { cancelEntry } from '@/modules/books/entries'
import { addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { owners } from './owners'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const give = (...actions: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, actions)
/** Whether the signed-in user sees the files of a record, and whether they add and remove them. */
const may = async (kind: string, id: string) => [await owners[kind].mayView(id), await owners[kind].mayChange(id)]
const NOTHING = [false, false]

test('the files of an asset go by the rights on the assets of its own taxpayer', async () => {
  const asset = await makeAsset(taxpayer, keeper)
  expect(await may('assets.asset', asset)).toEqual([true, true])
  await signInAs(other)
  await addTaxpayerOf(other, household)
  expect(await may('assets.asset', asset)).toEqual(NOTHING)
  await give('assets.asset.view')
  expect(await may('assets.asset', asset)).toEqual([true, false])
  await give('assets.asset.edit')
  expect(await may('assets.asset', asset)).toEqual([true, true])
  for (const id of ['x', randomUUID()]) expect(await may('assets.asset', id)).toEqual(NOTHING)
})

test('the files of an entry go to whoever sees it, and are changed by whoever could change or cancel it', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  expect(await may('books.entry', entry)).toEqual([true, true])
  await signInAs(other)
  expect(await may('books.entry', entry)).toEqual(NOTHING)
  await give('books.entry.view')
  expect(await may('books.entry', entry)).toEqual(NOTHING)
  await give('books.account.view')
  expect(await may('books.entry', entry)).toEqual([true, false])
  await give('books.entry.delete')
  expect(await may('books.entry', entry)).toEqual([true, false])
  await give('books.account.post')
  expect(await may('books.entry', entry)).toEqual([true, true])
  for (const id of ['x', randomUUID()]) expect(await may('books.entry', id)).toEqual(NOTHING)
})

test('a cancelled entry keeps its files, and one on a private account hides them', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await cancelEntry(taxpayer, entry, 1)
  expect(await may('books.entry', entry)).toEqual([true, true])

  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.post',
  ])
  await signInAs(owner)
  const hidden = await enter(taxpayer, '2026-03-01', [['1900', 5], ['4000', -5]]) // prettier-ignore
  await signInAs(keeper)
  expect(await may('books.entry', hidden)).toEqual(NOTHING)
})
`````

Patch `src/modules/files/owners.ts`:

`````diff
diff --git a/src/modules/files/owners.ts b/src/modules/files/owners.ts
index 2dd1b4d..91f82a4 100644
--- a/src/modules/files/owners.ts
+++ b/src/modules/files/owners.ts
@@ -1,3 +1,6 @@
+import { assetFiles } from '@/modules/assets/files-owner'
+import { entryFiles } from '@/modules/books/files-owner'
+
 export type FileOwner = {
   /** Whether the signed-in user may see the record. False for a record that does not exist. */
   mayView(recordId: string): Promise<boolean>
@@ -10,4 +13,7 @@ export type FileOwner = {
  * actions, and an object from a file of its own that does not import `files.ts`, or the two would load each other. It
  * loads the record itself and asks the permission check.
  */
-export const owners: Record<string, FileOwner> = {}
+export const owners: Record<string, FileOwner> = {
+  'assets.asset': assetFiles,
+  'books.entry': entryFiles,
+}
`````

### Task 8: The pages of the assets and the browser test

**Files:**
- Test: `src/app/(app)/assets/assets.test.tsx`
- Modify: `src/app/(app)/assets/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/assets/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/page.tsx`
- Test: `tests/e2e/assets.spec.ts`

**Interfaces:**
- Depends: 3, 4, 5, 6, 7
- Model: standard
- Consumes: `ownerOf`, `ownersToView`, `assetOf`, `assetsOf`, `labelOf`, `numberFormat`, `textFields`, `makeAsset`, `tamper` from Task 3; `enterWith` from Task 4; `AssetForm` and the action `saveAsset` from Task 5; `assetList`, `listYear`, `assetLines`, `standingAt`, `paymentsAmong`, `hiddenAmong` from Task 6; the entry's screens and `owners` from Task 7.
- Produces: `/assets`, `/books/[taxpayer]/assets`, `/books/[taxpayer]/assets/[asset]`.

- [ ] **Step 1: Take over the page tests and see them fail**

`python3 <take.py> <brief> "src/app/(app)/assets/assets.test.tsx" tests/e2e/assets.spec.ts`

Run: `npm test -- "src/app/(app)/assets"`
Expected: FAIL, the pages are missing.

- [ ] **Step 2: Take over the pages and run**

`python3 <take.py> <brief> "src/app/(app)/assets/page.tsx" "src/app/(app)/books/[taxpayer]/assets/page.tsx" "src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx" "src/app/(app)/books/[taxpayer]/page.tsx"`

Run at the same time: `npm test -- "src/app/(app)"`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass.

- [ ] **Step 3: Commit, then the browser tests**

`git add src tests && git commit -m "feat: the list and the page of assets (#19)"`

Run: `npm run test:e2e -- assets.spec.ts books.spec.ts focus.spec.ts shell.spec.ts` (builds the app, takes about two minutes). Expected: all pass.

- [ ] **Step 4: The breaks**

One at a time, each making `assets.test.tsx` fail: the map link without `noopener`; `hidden` under both parts; `amountsHidden` twice when both rights are missing; the list without `ownerOf`'s answer (it shows for everybody); the asset page takes any asset, whatever the taxpayer in the address; the version's changes against nothing.

File `src/app/(app)/assets/assets.test.tsx`:

`````tsx
import { loadMessages } from '@/i18n/messages'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { saveAsset } from '@/modules/assets/assets'
import { makeAsset, tamper } from '@/modules/assets/test-support'
import { openBooks } from '@/modules/books/ledger'
import { addPrivateCash, enter, enterWith, openBooksOfKeeper } from '@/modules/books/test-support'
import { sql } from 'kysely'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes, randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AssetPage from '../books/[taxpayer]/assets/[asset]/page'
import AssetListPage from '../books/[taxpayer]/assets/page'
import EntryPage from '../books/[taxpayer]/entries/[entry]/page'
import NewEntryPage from '../books/[taxpayer]/entries/new/page'
import TaxpayerBooksPage from '../books/[taxpayer]/page'
import AssetsPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

const DENIED = 'You do not have access.'
const NO_AMOUNTS = 'You do not have access to the amounts.'

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string
let asset: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  asset = await makeAsset(taxpayer, keeper, { quantity: '1.5', unit: 'ha', country: 'ID' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

async function render(page: Promise<ReactNode>) {
  const content = await page
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
}
const assets = () => render(AssetsPage())
const list = (address = {}, of = taxpayer) =>
  render(AssetListPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const page = (id = asset, of = taxpayer) => render(AssetPage({ params: Promise.resolve({ taxpayer: of, asset: id }) }))
const entryPage = (entry: string) => render(EntryPage({ params: Promise.resolve({ taxpayer, entry }) }))
const books = () =>
  render(TaxpayerBooksPage({ params: Promise.resolve({ taxpayer }), searchParams: Promise.resolve({}) }))

const give = (...actions: string[]) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, actions)
const bought = (date = '2022-05-01', amount = 100) =>
  enterWith(taxpayer, date, [
    ['1500', amount, asset],
    ['1000', -amount],
  ])
const paid = () =>
  enterWith(taxpayer, '2023-05-01', [['5100', 7, asset], ['1000', -7]], { description: 'Pajak Contoh' }) // prettier-ignore
const count = (html: string, text: string) => html.split(text).length - 1

test('the first page links to the list of each taxpayer whose assets the user may view', async () => {
  expect(await assets()).toContain(`href="/books/${taxpayer}/assets">Toko Contoh</a> · Rumah Contoh`)
  expect(await books()).toContain(`href="/books/${taxpayer}/assets"`)
  await signInAs(other)
  expect(await assets()).toContain('There are no books to show yet.')
  await give('books.entry.view')
  expect(await books()).not.toContain('/assets"')
})

test('the list of a year has the asset with what describes it, its amounts and the total', async () => {
  await bought()
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', quantity: '1.5', unit: 'ha', country: 'ID', assessed: { 2022: '90' } }) // prettier-ignore
  const html = await list({ year: '2022' })
  for (const text of [
    'Tanah Contoh</a>',
    '1.5 ha',
    'Indonesia',
    'IDR 100.00',
    'IDR 90.00',
    'IDR 105.00',
    'Not given to an asset: 1600 Investments',
    'Each asset is described as it is today.',
  ])
    // prettier-ignore
    expect(html).toContain(text)
  expect(html).not.toContain('Other assets')
  expect(await list({ year: '2023' })).not.toContain('IDR 90.00')

  await bought('2024-05-01', -100)
  const sold = await list({ year: '2024' })
  expect(sold).toContain('Sold in 2024')
  expect(sold).toMatch(/Sold in 2024<\/span> IDR 0\.00/)
  const after = await list({ year: '2025' })
  expect(after).not.toContain('Sold in')
  expect(after).toMatch(/Other assets.*Tanah Contoh \(2020\)<\/a>/)
})

test('a taxpayer without an asset sees so, one without open books that they are not open', async () => {
  const empty = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await list({}, empty)).toContain('The books are not open yet.')
  expect(await page(asset, empty)).toContain('The books are not open yet.')
  await openBooks(empty, 'IDR')
  expect(await list({}, empty)).toContain('No assets yet.')
})

test('an asset under another taxpayer, one the user may not view, and an id that is none are denied', async () => {
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(second, 'IDR')
  expect(await page()).not.toContain(DENIED)
  expect(await page(asset, second)).toContain(DENIED)
  for (const id of ['x', randomUUID()]) expect(await page(id)).toContain(DENIED)
  await signInAs(other)
  expect(await page()).toContain(DENIED)
  expect(await list()).toContain(DENIED)
})

test('the page of an asset has its cost, its payments, its history and a form', async () => {
  await bought()
  const payment = await paid()
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', country: 'ID', assessed: { 2022: '90' } })
  const html = await page()
  for (const text of [
    'IDR 100.00',
    'IDR 7.00',
    `/entries/${payment}">Pajak Contoh</a>`,
    'This history is intact.',
    'Version 2, Budi Contoh, ',
    '1.5 → –',
    '– → IDR 90.00',
    'Add a photo or a file',
  ])
    // prettier-ignore
    expect(html).toContain(text)
  expect(html).toMatch(/<form[^>]*aria-label="Assets"/)
  await bought('2024-05-01', -100)
  expect(await page()).toContain('Sold in 2024')
})

test('what a user sees goes by their rights to reports and to entries', async () => {
  await bought()
  await paid()
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore

  await signInAs(other)
  await give('assets.asset.view', 'books.account.view')
  const HIDDEN = '1 entry is not shown'
  let html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 0])
  expect(html).not.toContain('<form')
  expect(html).not.toContain('<button')
  expect(html).not.toContain('IDR')
  let table = await list({ year: '2024' })
  expect(table).toMatch(/Other assets.*Tanah Contoh \(2020\)/)
  expect([count(table, NO_AMOUNTS), count(table, HIDDEN)]).toEqual([1, 0])
  expect(table).not.toContain('IDR')

  await give('books.report.view')
  html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 1])
  expect(html.indexOf(HIDDEN)).toBeLessThan(html.indexOf(NO_AMOUNTS))
  expect(html).toContain('IDR 100.00')
  expect(html).not.toContain('Pajak Contoh')
  table = await list({ year: '2024' })
  expect(count(table, HIDDEN)).toBe(1)
  // The sale is on somebody's private account: it is counted, and not told.
  expect(table).not.toContain('Sold in')

  await give('books.entry.view')
  html = await page()
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([0, 1])
  expect(html).toContain('Pajak Contoh')
})

test('with entries and without reports the payments stand there and the cost does not', async () => {
  await bought()
  await paid()
  await give('assets.asset.view', 'books.account.view', 'books.entry.view')
  await signInAs(other)
  const html = await page()
  expect(count(html, NO_AMOUNTS)).toBe(1)
  expect(html).toContain('IDR 7.00')
  expect(html).not.toContain('IDR 100.00')
})

test('the map link is a plain link with the stored place, for whoever may view; without a place there is none', async () => {
  expect(await page()).not.toContain('google')
  await saveAsset(asset, 1, { name: 'Tanah Contoh', year: '2020', place: '-6.1 , 106.8' })
  const link =
    '<a href="https://www.google.com/maps/search/?api=1&amp;query=-6.1,106.8" target="_blank" rel="noopener noreferrer"'
  expect(count(await page(), link)).toBe(1)
  await give('assets.asset.view')
  await signInAs(other)
  expect(count(await page(), link)).toBe(1)
})

test.each([
  ['gone', sql`delete from asset_versions where version = 2`],
  ['no JSON', sql`update asset_versions set data = 'x' where version = 2`],
  ['an empty object', sql`update asset_versions set data = '{}' where version = 2`],
])('when the current version is %s, page, history and list are shown', async (_, statement) => {
  await bought()
  await saveAsset(asset, 1, { name: 'Tanah Lain', year: '2020' })
  await tamper(statement)
  const html = await page()
  expect(html).toContain('This history was changed outside the app, from version 2 on.')
  expect(html).toContain('Version 1, Budi Contoh, ')
  expect(html).toContain('Tanah Contoh</h1>')
  expect(await list({ year: '2022' })).toContain('Tanah Contoh</a>')
})

test('an asset that cannot be read is named by its id everywhere, and offered only where a line names it', async () => {
  const entry = await bought()
  await tamper(sql`update asset_versions set data = 'x'`)
  const text = `The record of this asset cannot be read: ${asset}`
  const html = await page()
  expect(html).toContain(text)
  expect(html).not.toMatch(/<form[^>]*aria-label="Assets"/)
  expect(await list({ year: '2022' })).toContain(text)
  const its = await entryPage(entry)
  expect(its).toContain(`>${text}</a>`)
  expect(its).toMatch(new RegExp(`<option value="${asset}"[^>]*>${text}`))
  expect(await render(NewEntryPage({ params: Promise.resolve({ taxpayer }) }))).not.toContain(text)
})
`````

Patch `src/app/(app)/assets/page.tsx`:

`````diff
diff --git a/src/app/(app)/assets/page.tsx b/src/app/(app)/assets/page.tsx
index 76a98aa..8289136 100644
--- a/src/app/(app)/assets/page.tsx
+++ b/src/app/(app)/assets/page.tsx
@@ -1,16 +1,29 @@
+import { Text, TextLink } from '@/components/catalyst/text'
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
+import { ownersToView } from '@/modules/assets/assets'
 import { getTranslations } from 'next-intl/server'
 
 export default async function AssetsPage() {
   await requireUser()
-  const t = await getTranslations('common')
+  const t = await getTranslations('assets')
+  const tBooks = await getTranslations('books')
+  const owners = await ownersToView()
 
   return (
     <>
-      <PageHeader title={t('nav.assets')} />
-      <EmptyState>{t('notAvailableYet')}</EmptyState>
+      <PageHeader title={t('title')} />
+      {owners.length === 0 && <EmptyState>{tBooks('list.empty')}</EmptyState>}
+      <ul className="mt-8 space-y-4">
+        {owners.map(({ id, name, household }) => (
+          <li key={id}>
+            <Text>
+              <TextLink href={`/books/${id}/assets`}>{name}</TextLink> · {household}
+            </Text>
+          </li>
+        ))}
+      </ul>
     </>
   )
 }
`````

File `src/app/(app)/books/[taxpayer]/assets/[asset]/page.tsx`:

`````tsx
import { Badge } from '@/components/catalyst/badge'
import { DescriptionDetails, DescriptionList, DescriptionTerm } from '@/components/catalyst/description-list'
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { FileList } from '@/components/ui/file-list'
import { FormError } from '@/components/ui/form-error'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { saveAsset } from '@/modules/assets/actions'
import { assetLines, hiddenAmong, paymentsAmong, standingAt, type AssetLine } from '@/modules/assets/amounts'
import {
  assetOf,
  assetsOf,
  numberFormat,
  ownerOf,
  textFields,
  type AssetRecord,
  type TextField,
} from '@/modules/assets/assets'
import { AssetForm } from '@/modules/assets/components/asset-form'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { deleteFile, uploadFile } from '@/modules/files/file-actions'
import { filesOf } from '@/modules/files/files'
import { getLocale, getTranslations } from 'next-intl/server'

/** The filled fields of a record, each under its label and as it is read, assessed values by year. */
async function shownFields(record: AssetRecord | null, currency: string) {
  const t = await getTranslations('assets')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const textOf = (field: TextField, value: string) => {
    if (field === 'quantity') return numberFormat(locale)(value)
    return field === 'country' ? countries.of(value)! : value
  }
  if (!record) return new Map<string, string>()
  return new Map([
    ...textFields.flatMap((field): [string, string][] => {
      const value = record[field]
      return value === null ? [] : [[t(`field.${field}`), textOf(field, value)]]
    }),
    ...Object.entries(record.assessed).map(([year, amount]): [string, string] => [
      `${t('assessed')} ${year}`,
      show(amount),
    ]),
  ])
}

type VersionProps = { record: AssetRecord | null; before: AssetRecord | null; currency: string }

/** What a version changed, or all it says when the version before it cannot be read. */
async function Changes({ record, before, currency }: VersionProps) {
  if (!record) return null
  const now = await shownFields(record, currency)
  const then = await shownFields(before, currency)
  const labels = [...new Set([...then.keys(), ...now.keys()])].filter((label) => now.get(label) !== then.get(label))

  return (
    <DescriptionList>
      {labels.map((label) => (
        <div key={label} className="contents">
          <DescriptionTerm>{label}</DescriptionTerm>
          <DescriptionDetails className="whitespace-pre-line">
            {before && `${then.get(label) ?? '–'} → `}
            {now.get(label) ?? '–'}
          </DescriptionDetails>
        </div>
      ))}
    </DescriptionList>
  )
}

type PaymentsProps = { payments: AssetLine[]; taxpayer: string; currency: string; zone: string }

async function Payments({ payments, taxpayer, currency, zone }: PaymentsProps) {
  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books.entry')
  const show = amountFormat(await getLocale(), currency)
  if (payments.length === 0) return <Text>{t('noPayments')}</Text>
  const withFiles = await Promise.all(
    payments.map(async (payment) => ({ ...payment, files: await filesOf('books.entry', payment.entry) }))
  )

  return (
    <ul className="space-y-6">
      {withFiles.map(({ entry, date, amount, description, memo, files }, position) => (
        <li key={position} className="space-y-2">
          <DescriptionList>
            <DescriptionTerm>{tBooks('date')}</DescriptionTerm>
            <DescriptionDetails>{date}</DescriptionDetails>
            <DescriptionTerm>{t('paid')}</DescriptionTerm>
            <DescriptionDetails className="tabular-nums">{show(amount)}</DescriptionDetails>
            <DescriptionTerm>{tBooks('description')}</DescriptionTerm>
            <DescriptionDetails>
              <TextLink href={`/books/${taxpayer}/entries/${entry}`}>{description}</TextLink>
            </DescriptionDetails>
            {memo && (
              <>
                <DescriptionTerm>{tBooks('memo')}</DescriptionTerm>
                <DescriptionDetails>{memo}</DescriptionDetails>
              </>
            )}
          </DescriptionList>
          {files.length > 0 && <FileList files={files} kind="books.entry" record={entry} timeZone={zone} />}
        </li>
      ))}
    </ul>
  )
}

/** The record as the form takes it: a text for each field, with the numbers as they can be typed. */
function typedValues({ assessed, ...texts }: AssetRecord, inLocale: (stored: string) => string) {
  const values = Object.fromEntries(textFields.map((field) => [field, texts[field] ?? ''])) as Record<TextField, string>
  return {
    ...values,
    quantity: inLocale(values.quantity),
    assessed: Object.fromEntries(Object.entries(assessed).map(([year, amount]) => [year, inLocale(amount)])),
  }
}

export default async function AssetPage({ params }: { params: Promise<{ taxpayer: string; asset: string }> }) {
  await requireUser()
  const { taxpayer, asset: id } = await params
  const owner = await ownerOf(taxpayer)
  if (!owner) return <Denied />
  const { currency, zone } = owner
  if (!currency) return <NotOpened />
  const asset = await assetOf(taxpayer, id)
  if (!asset) return <Denied />

  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
  const day = today(zone)
  const { record, version, versions, broken } = asset
  const mayEdit = await can('assets.asset.edit', { taxpayer })
  const others = (await assetsOf(taxpayer)).filter((other) => other.id !== id)
  const valuesOf = (field: 'group' | 'status') => [...new Set(others.flatMap(({ record }) => record?.[field] ?? []))]

  const seesCost = await can('books.report.view', { taxpayer })
  const seesPayments = await can('books.entry.view', { taxpayer })
  const lines = ((await assetLines(taxpayer)) ?? []).filter(({ asset }) => asset === id)
  const standing = standingAt(lines, day)
  const hidden = <Hidden count={await hiddenAmong(taxpayer, { asset: id })} />
  // The rule of the field lets through nothing that an address would need to escape.
  const map = record?.place && (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${record.place}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-zinc-950 underline dark:text-white"
    >
      {t('openMap')}
    </a>
  )

  return (
    <>
      <PageHeader title={record?.name ?? t('unreadable', { id })} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Subheading>{t('title')}</Subheading>
          {record && mayEdit && (
            <AssetForm
              key={version}
              action={saveAsset}
              asset={id}
              version={version}
              values={typedValues(record, numberFormat(locale))}
              groups={valuesOf('group')}
              statuses={valuesOf('status')}
              currentYear={Number(day.slice(0, 4))}
            />
          )}
          {mayEdit && map && (
            <Text>
              {record?.place} {map}
            </Text>
          )}
          {record && !mayEdit && (
            <DescriptionList>
              {[...(await shownFields(record, currency))].map(([label, value]) => (
                <div key={label} className="contents">
                  <DescriptionTerm>{label}</DescriptionTerm>
                  <DescriptionDetails className="whitespace-pre-line">
                    {value} {label === t('field.place') && map}
                  </DescriptionDetails>
                </div>
              ))}
            </DescriptionList>
          )}
        </section>

        {!seesCost && !seesPayments && <Text>{t('amountsHidden')}</Text>}
        {(seesCost || seesPayments) && (
          <>
            <section className="space-y-4">
              {seesCost ? (
                <>
                  <Subheading>{t('cost')}</Subheading>
                  <Text>
                    <Strong>{show(standing.is === 'none' ? '0.00' : standing.cost)}</Strong>{' '}
                    {standing.is === 'sold' && <Badge>{t('sold', { year: standing.year })}</Badge>}
                  </Text>
                </>
              ) : (
                <Text>{t('amountsHidden')}</Text>
              )}
              {!seesPayments && hidden}
            </section>
            <section className="space-y-4">
              {seesPayments ? (
                <>
                  <Subheading>{t('payments')}</Subheading>
                  <Payments payments={paymentsAmong(lines)} taxpayer={taxpayer} currency={currency} zone={zone} />
                </>
              ) : (
                <Text>{t('amountsHidden')}</Text>
              )}
              {seesPayments && hidden}
            </section>
          </>
        )}

        <FileList
          files={await filesOf('assets.asset', id)}
          kind="assets.asset"
          record={id}
          timeZone={zone}
          {...(mayEdit && { upload: uploadFile, remove: deleteFile })}
        />

        <section className="space-y-4">
          <Subheading>{t('history')}</Subheading>
          {broken === null ? <Text>{t('chainGood')}</Text> : <FormError text={t('chainBroken', { version: broken })} />}
          <ol className="space-y-6">
            {versions.map(({ version, savedBy, at, record, before }) => (
              <li key={version} className="space-y-2">
                <Text>{tBooks('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
                <Changes record={record} before={before} currency={currency} />
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  )
}
`````

File `src/app/(app)/books/[taxpayer]/assets/page.tsx`:

`````tsx
import { Badge } from '@/components/catalyst/badge'
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Subheading } from '@/components/catalyst/heading'
import { Input } from '@/components/catalyst/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { assetList, listYear } from '@/modules/assets/asset-list'
import { labelOf, numberFormat, ownerOf } from '@/modules/assets/assets'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import type { Address } from '@/modules/books/components/period-form'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { getLocale, getTranslations } from 'next-intl/server'

type Amounts = NonNullable<Awaited<ReturnType<typeof assetList>>['amounts']>
type ListProps = Omit<Amounts, 'hidden'> & { taxpayer: string; year: string; currency: string; isEmpty: boolean }

/** The rows of the list. `isEmpty` says that the taxpayer has no asset at all. */
async function AssetTable({ rows, unnamed, total, taxpayer, year, currency, isEmpty }: ListProps) {
  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const inLocale = numberFormat(locale)
  const countries = new Intl.DisplayNames(locale, { type: 'region' })
  const between = 'whitespace-normal'
  const figure = 'text-right tabular-nums'

  return (
    <Table dense>
      <TableHead>
        <TableRow>
          <TableHeader>{t('field.name')}</TableHeader>
          <TableHeader>{t('field.group')}</TableHeader>
          <TableHeader>{t('field.year')}</TableHeader>
          <TableHeader className="text-right">{t('cost')}</TableHeader>
          <TableHeader className="text-right">{t('assessed')}</TableHeader>
          <TableHeader>{t('field.documentType')}</TableHeader>
          <TableHeader>{t('field.documentNumber')}</TableHeader>
          <TableHeader>{t('field.quantity')}</TableHeader>
          <TableHeader>{t('field.country')}</TableHeader>
          <TableHeader>{t('field.notes')}</TableHeader>
          <TableHeader className="text-right">{t('amount')}</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {isEmpty && (
          <TableRow>
            <TableCell colSpan={11}>{t('none')}</TableCell>
          </TableRow>
        )}
        {rows.map(({ id, record, cost, amount, sold }) => (
          <TableRow key={id}>
            <TableCell className={between}>
              <TextLink href={`/books/${taxpayer}/assets/${id}`}>{record?.name ?? t('unreadable', { id })}</TextLink>
            </TableCell>
            <TableCell className={between}>{record?.group}</TableCell>
            <TableCell>{record?.year}</TableCell>
            <TableCell className={figure}>{show(cost)}</TableCell>
            <TableCell className={figure}>{record?.assessed[year] && show(record.assessed[year])}</TableCell>
            <TableCell className={between}>{record?.documentType}</TableCell>
            <TableCell className={between}>{record?.documentNumber}</TableCell>
            <TableCell>
              {record?.quantity && inLocale(record.quantity)} {record?.unit}
            </TableCell>
            <TableCell>{record?.country && countries.of(record.country)}</TableCell>
            <TableCell className={between}>{record?.notes}</TableCell>
            <TableCell className={figure}>
              {sold && <Badge>{t('sold', { year: sold })}</Badge>} {show(amount)}
            </TableCell>
          </TableRow>
        ))}
        {unnamed.map(({ id, code, name, amount }) => (
          <TableRow key={id}>
            <TableCell colSpan={3} className={between}>
              {t('unnamed', { account: `${code} ${name}` })}
            </TableCell>
            <TableCell className={figure}>{show(amount)}</TableCell>
            <TableCell colSpan={6} />
            <TableCell className={figure}>{show(amount)}</TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell colSpan={3}>
            <Strong>{tBooks('report.total')}</Strong>
          </TableCell>
          <TableCell className={figure}>
            <Strong>{show(total.cost)}</Strong>
          </TableCell>
          <TableCell colSpan={6} />
          <TableCell className={figure}>
            <Strong>{show(total.amount)}</Strong>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

type Props = { params: Promise<{ taxpayer: string }>; searchParams: Promise<Address> }

export default async function AssetListPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const owner = await ownerOf(taxpayer)
  if (!owner) return <Denied />
  const { name, currency, zone } = owner
  if (!currency) return <NotOpened />

  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const day = today(zone)
  const year = listYear((await searchParams).year, day)
  const { amounts, others } = await assetList(taxpayer, year)
  const isEmpty = others.length === 0 && !amounts?.rows.length

  return (
    <>
      <PageHeader title={`${t('title')}: ${name}`} />
      <div className="mt-8 space-y-8">
        {/* The key puts the year of a new address into the field. */}
        <form key={year} className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{t('year')}</Label>
            <Input name="year" type="number" min={1900} max={Number(day.slice(0, 4))} defaultValue={year} />
          </Field>
          <Button type="submit" outline>
            {tBooks('list.show')}
          </Button>
        </form>
        {amounts ? (
          <>
            <AssetTable {...amounts} taxpayer={taxpayer} year={year} currency={currency} isEmpty={isEmpty} />
            <Hidden count={amounts.hidden} />
          </>
        ) : (
          <Text>{t('amountsHidden')}</Text>
        )}
        {!amounts && isEmpty && <Text>{t('none')}</Text>}
        <Text>{t('asToday')}</Text>
        {others.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('others')}</Subheading>
            <ul className="space-y-2">
              {others.map((asset) => (
                <li key={asset.id}>
                  <Text>
                    <TextLink href={`/books/${taxpayer}/assets/${asset.id}`}>{labelOf(asset, t)}</TextLink>
                  </Text>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
`````

Patch `src/app/(app)/books/[taxpayer]/page.tsx`:

`````diff
diff --git a/src/app/(app)/books/[taxpayer]/page.tsx b/src/app/(app)/books/[taxpayer]/page.tsx
index 81a93a1..0639a61 100644
--- a/src/app/(app)/books/[taxpayer]/page.tsx
+++ b/src/app/(app)/books/[taxpayer]/page.tsx
@@ -26,6 +26,7 @@ export default async function TaxpayerBooksPage({ params, searchParams }: Props)
   if (!books) return <Denied />
 
   const t = await getTranslations('books')
+  const tAssets = await getTranslations('assets')
   const { name, currency, suggestedCurrency } = books
   const form = (await mayOpen(taxpayer)) && (
     <section className="space-y-4">
@@ -56,6 +57,7 @@ export default async function TaxpayerBooksPage({ params, searchParams }: Props)
     ...((await can('books.report.view', { taxpayer }))
       ? reports.map((report) => ({ to: `reports/${report}`, text: t(`report.${reportTitle[report]}`) }))
       : []),
+    (await can('assets.asset.view', { taxpayer })) && { to: 'assets', text: tAssets('title') },
   ].filter((link) => link !== false)
 
   return (
`````

File `tests/e2e/assets.spec.ts`:

`````ts
import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn, type NewUser } from './helpers'

test.setTimeout(180_000)

const MB = 1024 * 1024
/** A sample of one kind: its first bytes tell the kind, and the rest is filled up. */
const sample = (name: string, start: string | number[], size = 1024) => {
  const buffer = Buffer.alloc(size, 'x')
  Buffer.from(start as string).copy(buffer)
  return { name, mimeType: 'application/octet-stream', buffer }
}
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Signs the user in and gives them a taxpayer with open books; the address of those. */
async function openBooks(page: Page, user: NewUser) {
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('link', { name: 'Akses: Toko Contoh' })).toBeVisible()
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
  return new URL(page.url()).pathname
}

type Line = { account: string; debit?: string; credit?: string }

/** Fills in a new entry of two lines and leaves it unsent. */
async function fillEntry(page: Page, books: string, date: string, description: string, lines: [Line, Line]) {
  await page.goto(`${books}/entries/new`)
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  await entry.getByLabel('Tanggal').fill(date)
  await entry.getByLabel('Keterangan').fill(description)
  for (const [index, { account, debit, credit }] of lines.entries()) {
    const line = entry.getByRole('listitem').nth(index)
    await line.getByLabel('Akun').selectOption({ label: account })
    if (debit) await line.getByLabel('Debit').fill(debit)
    if (credit) await line.getByLabel('Kredit').fill(credit)
  }
  return entry
}

async function saveEntry(page: Page) {
  await page.getByRole('form', { name: 'Jurnal baru' }).getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
}

const files = (page: Page) => page.getByRole('region', { name: 'Berkas' })

test('an asset from its purchase to its sale, with its files, a payment and an assessed value', async ({ page }) => {
  const books = await openBooks(page, await createUser())
  const purchase = await fillEntry(page, books, '2023-03-01', 'Beli tanah', [
    { account: '1500 Aset tetap', debit: '1500000' },
    { account: '1000 Kas', credit: '1500000' },
  ])
  // Only the line on the fixed assets asks for an asset, and the field goes with the account.
  const asset = purchase.getByLabel('Aset', { exact: true })
  await expect(asset).toHaveCount(1)
  await asset.selectOption({ label: 'Aset baru' })
  await purchase.getByLabel('Nama aset').fill('Tanah Contoh')
  await purchase.getByLabel('Tahun perolehan').fill('2023')
  await purchase.getByText('Keterangan lain').click()
  await expect(purchase.getByLabel('Negara')).toHaveValue('ID')
  await purchase.getByLabel('Jumlah').fill('1,5')
  await purchase.getByLabel('Satuan').fill('ha')
  await saveEntry(page)

  await files(page)
    .locator('input[type=file]')
    .setInputFiles([sample('foto.png', PNG), sample('akta.pdf', '%PDF-1.7', 15 * MB)])
  for (const [name, type, size] of [
    ['foto.png', 'image/png', 1024],
    ['akta.pdf', 'application/pdf', 15 * MB],
  ] as const) {
    const link = files(page).getByRole('link', { name, exact: true })
    await expect(link).toBeVisible()
    const answer = await page.request.get((await link.getAttribute('href'))!)
    expect(answer.headers()['content-type']).toBe(type)
    expect(await answer.body()).toHaveLength(size)
  }

  const payment = await fillEntry(page, books, '2024-04-01', 'Pajak tanah', [
    { account: '5100 Pajak', debit: '7000' },
    { account: '1000 Kas', credit: '7000' },
  ])
  const paid = payment.getByLabel('Aset', { exact: true })
  await paid.selectOption({ label: 'Tanah Contoh (2023)' })
  // An account that takes no asset clears the choice, so it does not come back with the next one.
  const account = payment.getByRole('listitem').first().getByLabel('Akun')
  await account.selectOption({ label: '1000 Kas' })
  await expect(paid).toHaveCount(0)
  await account.selectOption({ label: '5100 Pajak' })
  await expect(paid).toHaveValue('')
  await paid.selectOption({ label: 'Tanah Contoh (2023)' })
  await saveEntry(page)
  await files(page).locator('input[type=file]').setInputFiles(sample('kuitansi.pdf', '%PDF-1.7'))
  await expect(files(page).getByRole('link', { name: 'kuitansi.pdf', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Tanah Contoh (2023)' }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tanah Contoh')
  await expect(page.getByRole('link', { name: 'Pajak tanah' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'kuitansi.pdf', exact: true })).toBeVisible()
  const form = page.getByRole('form', { name: 'Aset' })
  await expect(form.getByLabel('Jumlah')).toHaveValue('1,5')
  await form.getByLabel('Nilai menurut kantor pajak: Tahun').selectOption('2024')
  await form.getByRole('button', { name: 'Tambah tahun' }).click()
  await form.getByLabel('Nilai menurut kantor pajak 2024').fill('1.500')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Ada isian yang tidak sah: Nilai menurut kantor pajak.')).toBeVisible()
  await form.getByLabel('Nilai menurut kantor pajak 2024').fill('900000')
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(/^Versi 2, /)).toBeVisible()
  await expect(form.getByLabel('Nilai menurut kantor pajak 2024')).toHaveValue('900000,00')
  await expect(page.getByText('Riwayat ini utuh.')).toBeVisible()

  const sale = await fillEntry(page, books, '2024-09-01', 'Jual tanah', [
    { account: '1000 Kas', debit: '1500000' },
    { account: '1500 Aset tetap', credit: '1500000' },
  ])
  await sale.getByLabel('Aset', { exact: true }).selectOption({ label: 'Tanah Contoh (2023)' })
  await saveEntry(page)

  await page.goto('/assets')
  await page.getByRole('main').getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByLabel('Akhir tahun').fill('2024')
  await page.getByRole('button', { name: 'Tampilkan' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Tanah Contoh' })
  await expect(row).toContainText('Dijual pada 2024')
  await expect(row).toContainText('1.500.000,00')
  await expect(row).toContainText('900.000,00')
})

test('files: a wrong one does not stop the others, a removal asks first, and who only views gets no button', async ({
  page,
  browser,
}) => {
  const keeper = await createUser()
  const friend = await createUser({ household: keeper.household })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(theirs, friend)
  const books = await openBooks(page, keeper)
  await fillEntry(page, books, '2024-03-01', 'Belanja', [
    { account: '5000 Beban', debit: '5' },
    { account: '1000 Kas', credit: '5' },
  ])
  await saveEntry(page)
  const entry = new URL(page.url()).pathname

  const field = files(page).locator('input[type=file]')
  await field.setInputFiles([sample('satu.pdf', '%PDF-1.7'), sample('dua.txt', 'tulisan'), sample('tiga.png', PNG)])
  await expect(files(page).getByRole('link', { name: 'satu.pdf', exact: true })).toBeVisible()
  await expect(files(page).getByRole('link', { name: 'tiga.png', exact: true })).toBeVisible()
  await expect(files(page).getByRole('alert')).toHaveText('dua.txt: Hanya PDF, JPEG, PNG, dan WebP.')
  await expect(files(page).getByRole('listitem')).toHaveCount(2)

  let sent = 0
  let held: Promise<void> | undefined
  await page.route(`**${entry}`, async (route) => {
    if (route.request().method() === 'POST') {
      sent += 1
      await held
    }
    await route.continue()
  })
  await field.setInputFiles(sample('besar.pdf', '%PDF-1.7', 20 * MB + 1))
  await expect(files(page).getByRole('alert')).toContainText('besar.pdf: ')
  expect(sent).toBe(0)

  const dialog = page.getByRole('dialog')
  const remove = (name: string) => files(page).getByRole('button', { name: `Hapus: ${name}` })
  await remove('satu.pdf').click()
  await expect(dialog).toContainText('satu.pdf')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent).toBe(0)

  for (const [name, close] of [
    ['satu.pdf', () => dialog.getByRole('button', { name: 'Batal' }).click()],
    ['tiga.png', () => page.keyboard.press('Escape')],
  ] as const) {
    let answer = () => {}
    held = new Promise<void>((resolve) => (answer = resolve))
    await remove(name).click()
    const confirm = dialog.getByRole('button', { name: 'Hapus' })
    await confirm.click()
    await expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await close()
    await expect(dialog).toHaveCount(0)
    answer()
    await expect(remove(name)).toHaveCount(0)
  }
  expect(sent).toBe(2)

  held = undefined
  await field.setInputFiles(sample('empat.pdf', '%PDF-1.7'))
  await expect(files(page).getByRole('link', { name: 'empat.pdf', exact: true })).toBeVisible()
  await page.goto('/households')
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('button', { name: 'Hanya lihat' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()

  await theirs.goto(entry)
  await expect(files(theirs).getByRole('link', { name: 'empat.pdf', exact: true })).toBeVisible()
  await expect(files(theirs).locator('input[type=file]')).toHaveCount(0)
  await expect(files(theirs).getByRole('button')).toHaveCount(0)
  await others.close()
})
`````

## Sweep

### Task 9: What review #1 left open

**Files:**
- Modify: `src/modules/assets/amounts.ts`
- Modify: `src/modules/assets/asset-list.ts`
- Test: `src/modules/assets/amounts.test.ts`
- Test: `src/modules/assets/asset-list.test.ts`
- Test: `src/modules/books/entry-assets.test.ts`
- Test: `src/app/(app)/assets/assets.test.tsx`

**Interfaces:**
- Depends: 4, 6, 8
- Model: standard
- Produces: `unnamedAt` gives nothing to a user who may not view assets; no signature changes.

This task has no code to take over with the script: make the changes by hand, as they stand here. It is amendment 2 of the spec.

- [ ] **Step 1: The failing test of `unnamedAt`**

In `amounts.test.ts`, test `nothing leaves for a user without the rights`, add right after `await give(owner, 'books.report.view')`:

```ts
  expect(await unnamedAt(taxpayer, day)).toEqual([])
```

In `asset-list.test.ts`, add:

```ts
test('the right to reports without the one to assets shows nothing, not even what no line gave to one', async () => {
  await enter(taxpayer, '2022-06-01', [['1600', 5], ['1000', -5]]) // prettier-ignore
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.report.view',
    'books.account.view',
  ])
  await signInAs(other)
  expect(await assetList(taxpayer, '2022')).toEqual({
    amounts: { rows: [], unnamed: [], total: { cost: '0.00', amount: '0.00' }, hidden: 0 },
    others: [],
  })
})
```

Run: `npm test -- src/modules/assets/amounts.test.ts src/modules/assets/asset-list.test.ts`
Expected: both tests FAIL, with the line of account 1600 or 1500 where nothing is expected.

- [ ] **Step 2: The permission**

In `amounts.ts`, make this the first line of `unnamedAt`:

```ts
  if (!(await can('assets.asset.view', { taxpayer }))) return []
```

Run the command of step 1. Expected: PASS.

- [ ] **Step 3: The line that changes nothing**

In `asset-list.ts`, `byGroup` with its comment becomes:

```ts
/** Without a group last. The assets come by name already, and those that cannot be read, which have no group, last. */
const byGroup = ({ record }: ListRow, { record: other }: ListRow) =>
  Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')
```

Run the command of step 1. Expected: PASS, the test `rows come by group, without one later, and what cannot be read last` too. Commit now, before the first break:

`git add src && git commit -m "fix: the right to assets is asked for what no line gave to one (#19)"`

- [ ] **Step 4: The order of two lines of one entry**

In `amounts.test.ts`, add:

```ts
test('two lines of one entry on one asset stand in the order of the entry', async () => {
  const lines: Lines = [
    ['5100', 7, asset],
    ['5000', 3, asset],
    ['1000', -10],
  ]
  await enterWith(taxpayer, '2024-01-01', lines)
  expect((await assetLines(taxpayer))!.map(({ amount }) => amount)).toEqual(['7.00', '3.00'])
})
```

Run: `npm test -- src/modules/assets/amounts.test.ts`. Expected: PASS. Then break it: `.orderBy('l.position', 'desc')` in `assetLines` makes it FAIL. Undo.

- [ ] **Step 5: Restoring keeps the asset**

In `entry-assets.test.ts`, test `cancelling and restoring keep the asset`, add at its end:

```ts
  const fields = await fieldsWith(taxpayer, '2026-03-01', purchase(undefined), { entry, version: 2 })
  fields.lines = fields.lines.map((line, position) => ({ ...line, position }))
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await kept(entry)).toEqual([asset, null])
```

Run: `npm test -- src/modules/books/entry-assets.test.ts`. Expected: PASS. Then break it: let `saveEntry` in `src/modules/books/entries.ts` ignore `position` when it looks for the asset of a line; this test FAILS on its last line. Undo; that file is not yours to change.

- [ ] **Step 6: The note of hidden entries without the right to reports**

In `assets.test.tsx`, move `const HIDDEN = '1 entry is not shown'` out of its test, beside `NO_AMOUNTS`. In the test `with entries and without reports the payments stand there and the cost does not`, hide one entry as the test above it does, after `await paid()`:

```ts
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, ['assets.asset.view', 'books.entry.create', 'books.account.post']) // prettier-ignore
  await signInAs(owner)
  await enterWith(taxpayer, '2024-05-01', [['1500', -100, asset], ['1900', 100]]) // prettier-ignore
```

and give `expect(count(html, NO_AMOUNTS)).toBe(1)` this form:

```ts
  expect([count(html, NO_AMOUNTS), count(html, HIDDEN)]).toEqual([1, 1])
```

Run: `npm test -- "src/app/(app)/assets"`. Expected: PASS. Then break it: the asset page without the note under the payments makes it FAIL. Undo; the page is not yours to change.

- [ ] **Step 7: Everything, then commit**

Run at the same time: `npm test -- src/modules/assets src/modules/books "src/app/(app)"`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: all pass, and the commits of this task touch only the six files.

`git add src && git commit -m "test: what the first review of the assets found untested (#19)"`
