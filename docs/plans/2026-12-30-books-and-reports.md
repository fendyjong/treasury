# Books and reports: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each taxpayer gets a set of books kept through one journal form, with a chart of accounts, entries whose every version is kept, a ledger per account, three reports, and a combined view for the household.

**Architecture:** One migration adds five tables whose triggers keep every version. `src/modules/books/` holds the rules: `visible.ts` decides what a user sees, `ledger.ts`, `accounts.ts` and `entries.ts` write under one lock per set of books, `reports.ts` adds up visible entries. Server actions only read their form and call these; the pages under `/books` are server components with small client forms.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/5#issuecomment-8001975167 (version 9, Amendments 1 and 2 included; the sweep: version 12)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at b1d3852
- Spec mismatch: the spec says which tests of other parts change, and names only #3's browser test; the code has three more that list every declared action and fail when a part adds one (src/modules/access/schema.test.ts:146, src/modules/access/grants.test.ts:115, src/modules/access/grant-form-data.test.ts:67); the plan follows the code.
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- An amount is `numeric(18,2)` in the database, text in the code, and added in SQL or as `BigInt` hundredths; never a floating-point number. The compiler's target has no BigInt literals, so it is `BigInt(100)` and not `100n`.
- An entry is visible when the user may view every account on its current version. The journal and the reports are made from visible entries only and say how many were left out. The ledger of a cash account shows every line on it, without the other accounts.
- Saving asks `books.entry.create` or `books.entry.edit` and `books.account.post` for every account on the new and on the current version; cancelling `books.entry.delete` and `books.account.post` for the current one.
- Every permission is asked before the lock on the taxpayer's `books_ledgers` row is taken. Inside the transaction nothing uses the global `db`, `can`, `requireUser`, `mayGive` or `filterAllowed`: each would wait for a second connection.
- A cash account whose owner is not the keeper starts private. Only its owner changes "private".
- A refusal's `error` is a key of the namespace `books`, or `denied`, whose text is `access.denied`.
- Nothing a browser says about a record is trusted: the account is loaded, and its stored `taxpayer_id` goes to the grant functions.
- The total of equity holds the result so far, because the spec has assets equal liabilities plus equity; the combined view shows the result on a line before that total.
- Forms are sent from `onSubmit` through `useFormAction`, because React empties a form, a chosen option included, after each action it runs itself. Submit buttons use `disabled` while the action runs, as on `main`; #31 changes that later.
- No REST or JSON endpoint, no route file. No component holds a literal screen text. The screen text is the spec's §9, unchanged. `messages/*/common.json`, `messages/*/access.json`, `src/app/(app)/layout.tsx`, `src/db/client.ts`, `src/modules/access/events.ts` and `src/modules/access/test-support.ts` are not touched.
- Every page calls `requireUser` as its first statement.
- The files under `docs/circuit/` are not edited: they already say what this plan builds. One exception, from review #1: the sentence in `sectors/access.md` that Task 8 gives.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`; quote a path that holds brackets), not by retyping. The code was run once as a whole before the plan was written: types, lint, all unit tests and all browser tests passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks. A break that no test notices is a finding: say so.

**While a lap runs:** run only the commands a task names, and run those that do not depend on each other at the same time. Nobody runs `npm run check`, nor `npm run test:e2e` unless the task says so.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | the tables and texts everything reads; #32 and the move share no file with them |
| 2 | 3 | the rules and what is written; reports and actions both call it |
| 3 | 4, 5 | reports and actions use Task 3 and not each other |
| 4 | 6 | the pages join everything; the browser test needs all of it |
| 5 | 7, 8 | the sweep of review #1: rules and their tests, and pages with the documents; no file in common |

---

### Task 1: The tables, the screen text, amounts and dates

**Files:**
- Create: `db/migrations/20261229172000_books_ledger.sql`
- Modify: `src/db/types.ts`
- Create: `messages/id/books.json`
- Create: `messages/en/books.json`
- Create: `messages/zh/books.json`
- Create: `src/modules/books/money.ts`
- Create: `src/modules/books/today.ts`
- Create: `src/modules/books/standard-chart.ts`
- Test: `src/modules/access/schema.test.ts`
- Test: `src/modules/access/grants.test.ts`
- Test: `src/modules/access/grant-form-data.test.ts`
- Test: `src/modules/books/money.test.ts`
- Test: `src/modules/books/today.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the tables `books_ledgers`, `books_accounts`, `books_entries`, `books_entry_versions`, `books_lines` with their types; the eleven `books.*` actions; the namespace `books`; `parseAmount`, `sumOf`, `toHundredths`, `fromHundredths`, `amountFormat(locale, currency)` in `money.ts`; `settingsOf(country)`, `today(zone, now?)`, `isDay`, `periodOf`, `yearOf`, type `Period` in `today.ts`; `types`, `flows`, `flowOfType`, `standardChart`, types `AccountType` and `Flow` in `standard-chart.ts`.

- [ ] **Step 1: Take over the migration and the tests, and see them fail**

`npm ci` when there is no `node_modules`. `python3 <take.py> <brief> db/migrations/20261229172000_books_ledger.sql src/modules/books/money.test.ts src/modules/books/today.test.ts`, then `npm run db:types`, which writes `src/db/types.ts`.

Run: `npm test -- src/modules/books/money.test.ts src/modules/books/today.test.ts src/modules/access/schema.test.ts src/modules/access/grants.test.ts src/modules/access/grant-form-data.test.ts src/modules/access/action-text.test.ts`
Expected: the two new files fail because `./money` and `./today` are missing; `action-text.test.ts` names the missing texts of `books`; the three others fail because they list every declared action. That is why this task makes them look at their own actions only.

- [ ] **Step 2: Take over the rest**

`python3 <take.py> <brief>` without paths would try the migration again, which is harmless: it writes the same file. Run it.

Run the command of step 1 again. Expected: all pass. The screen text is the table of the spec's §9, made by a script; compare ten keys with the spec by eye.

- [ ] **Step 3: Types and lint**

Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "feat: the tables, screen text, amounts and dates of the books (#5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

Commit first. Then make each break listed below, run its test, quote the failing test and its assertion in one or two lines of the report, and put the file back. After the last one `git status --short` is empty.


**The breaks of this task**, after its commit, one at a time, each put back with `git checkout -- <file>`:

- `src/modules/books/money.ts`: replace ``<= LARGEST`` by ``< LARGEST``; run `npm test -- src/modules/books/money.test.ts`
- `src/modules/books/money.ts`: replace ``[.,]`` by ``[.]``; run `npm test -- src/modules/books/money.test.ts`
- `src/modules/books/money.ts`: replace ``minimumFractionDigits: 2,`` by nothing; run `npm test -- src/modules/books/money.test.ts`
- `src/modules/books/today.ts`: replace ``from > to ? defaults`` by ``from > to ? { ...defaults, from, to: defaults.to }``; run `npm test -- src/modules/books/today.test.ts`
- `src/modules/books/today.ts`: replace ``AU: {`` by ``NZ: {``; run `npm test -- src/modules/books/today.test.ts`

**The code of this task:**

File `db/migrations/20261229172000_books_ledger.sql`:

````sql
-- One taxpayer's books. This row is also what is locked while an entry or an account is changed.
create table books_ledgers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null unique references taxpayers,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  opened_by uuid not null references users
);

create table books_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  code text not null check (code ~ '^[0-9A-Za-z.-]{1,10}$'),
  name text not null check (char_length(name) between 1 and 100),
  type text not null check (type in ('asset', 'liability', 'equity', 'income', 'expense')),
  -- Cash or bank.
  is_cash boolean not null default false,
  -- Its group in the cash-flow report; never used for a cash account.
  flow text not null check (flow in ('operating', 'investing', 'financing')),
  owner_user_id uuid null references users,
  private boolean not null default false,
  archived_at timestamptz null,
  constraint books_accounts_code_once unique (taxpayer_id, code),
  constraint books_accounts_cash_is_asset check (type = 'asset' or not is_cash),
  constraint books_accounts_cash_has_owner check (is_cash = (owner_user_id is not null)),
  constraint books_accounts_private_is_cash check (is_cash or not private)
);

create table books_entries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  number integer not null,
  current_version integer not null,
  created_by uuid not null references users,
  unique (taxpayer_id, number)
);

create table books_entry_versions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  entry_id uuid not null references books_entries,
  version integer not null,
  entry_date date not null,
  description text not null check (char_length(description) between 1 and 500),
  cancelled boolean not null default false,
  saved_by uuid not null references users,
  unique (entry_id, version)
);

create table books_lines (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references books_entry_versions,
  position integer not null,
  account_id uuid not null references books_accounts,
  debit numeric(18, 2) not null default 0,
  credit numeric(18, 2) not null default 0,
  memo text null check (char_length(memo) <= 200),
  unique (version_id, position),
  constraint books_lines_one_side check (debit >= 0 and credit >= 0 and (debit > 0) <> (credit > 0))
);

create index books_lines_account on books_lines (account_id);

create function books_keep_history() returns trigger
language plpgsql
as $$
begin
  raise exception 'a saved row of % is never changed or deleted', tg_table_name;
end
$$;

create trigger books_entry_versions_kept before update or delete on books_entry_versions
  for each row execute function books_keep_history();
create trigger books_lines_kept before update or delete on books_lines
  for each row execute function books_keep_history();

insert into access_actions (name) values
  ('books.ledger.open'),
  ('books.entry.view'),
  ('books.entry.create'),
  ('books.entry.edit'),
  ('books.entry.delete'),
  ('books.report.view'),
  ('books.account.view'),
  ('books.account.post'),
  ('books.account.edit'),
  ('books.account.create'),
  ('books.account.delete');
````

`src/db/types.ts` is written by `npm run db:types`; it is not given here.

File `messages/id/books.json`:

````json
{
  "title": "Pembukuan",
  "notOpened": "Pembukuan belum dibuka.",
  "open": {
    "title": "Buka pembukuan",
    "currency": "Mata uang",
    "currencyInvalid": "Mata uang tidak dikenal.",
    "submit": "Buka"
  },
  "hidden": "{count} jurnal tidak ditampilkan karena menyangkut akun yang tidak boleh Anda lihat.",
  "journal": {
    "title": "Jurnal",
    "new": "Jurnal baru",
    "empty": "Belum ada jurnal.",
    "from": "Dari",
    "to": "Sampai"
  },
  "list": {
    "empty": "Belum ada pembukuan yang dapat ditampilkan.",
    "previous": "Sebelumnya",
    "next": "Berikutnya",
    "show": "Tampilkan"
  },
  "entry": {
    "number": "No.",
    "date": "Tanggal",
    "description": "Keterangan",
    "account": "Akun",
    "debit": "Debit",
    "credit": "Kredit",
    "memo": "Catatan",
    "addLine": "Tambah baris",
    "removeLine": "Hapus baris",
    "total": "Jumlah",
    "difference": "Selisih",
    "cancel": "Batalkan jurnal",
    "cancelled": "Dibatalkan",
    "restore": "Pulihkan dan simpan",
    "versionHidden": "Versi ini menyangkut akun yang tidak boleh Anda lihat.",
    "memoLength": "Catatan paling banyak 200 karakter.",
    "timeline": "Riwayat",
    "version": "Versi {version}, {name}, {when}",
    "dateInvalid": "Tanggal tidak sah.",
    "descriptionLength": "Keterangan harus 1 sampai 500 karakter.",
    "lineCount": "Jurnal memerlukan 2 sampai 100 baris.",
    "lineInvalid": "Setiap baris memerlukan akun dan satu jumlah, debit atau kredit.",
    "amountInvalid": "Jumlah tidak sah. Ketik tanpa pemisah ribuan dan paling banyak dua desimal, misalnya 1500000 atau 1500000,50.",
    "unbalanced": "Debit dan kredit tidak sama.",
    "stale": "Jurnal ini sudah diubah orang lain. Muat ulang halaman."
  },
  "save": "Simpan",
  "accounts": {
    "title": "Daftar akun",
    "add": "Tambah akun",
    "code": "Kode",
    "name": "Nama",
    "type": "Jenis",
    "isCash": "Kas atau bank",
    "flow": "Kelompok arus kas",
    "private": "Pribadi",
    "privateHint": "Jika tidak pribadi, semua orang yang memiliki akses ke pembukuan ini dapat melihatnya.",
    "owner": "Pemilik",
    "remove": "Hapus",
    "unarchive": "Pakai lagi",
    "archived": "Diarsipkan",
    "balance": "Saldo",
    "codeTaken": "Kode sudah dipakai.",
    "invalid": "Kode atau nama tidak sah."
  },
  "account": {
    "archived": "Akun yang diarsipkan tidak dapat dipakai."
  },
  "type": {
    "asset": "Aset",
    "liability": "Kewajiban",
    "equity": "Modal",
    "income": "Pendapatan",
    "expense": "Beban"
  },
  "flow": {
    "operating": "Operasi",
    "investing": "Investasi",
    "financing": "Pendanaan"
  },
  "report": {
    "balanceSheet": "Neraca",
    "profitLoss": "Laba rugi",
    "cashFlow": "Arus kas",
    "household": "Gabungan rumah tangga",
    "choose": "Laporan",
    "asOf": "Per tanggal",
    "result": "Hasil",
    "resultSoFar": "Hasil berjalan",
    "cashStart": "Kas awal",
    "cashEnd": "Kas akhir",
    "netChange": "Perubahan bersih",
    "total": "Jumlah"
  },
  "chart": {
    "cash": "Kas",
    "bank": "Bank",
    "receivables": "Piutang",
    "fixedAssets": "Aset tetap",
    "investments": "Investasi",
    "payables": "Utang",
    "loans": "Pinjaman",
    "equity": "Modal",
    "income": "Pendapatan",
    "otherIncome": "Pendapatan lain",
    "expenses": "Beban",
    "taxes": "Pajak"
  },
  "actions": {
    "ledger": {
      "title": "Pembukuan",
      "open": "Membuka pembukuan"
    },
    "entry": {
      "title": "Jurnal",
      "view": "Lihat jurnal",
      "create": "Tambah jurnal",
      "edit": "Ubah jurnal",
      "delete": "Batalkan jurnal"
    },
    "report": {
      "title": "Laporan",
      "view": "Lihat laporan"
    },
    "account": {
      "title": "Akun",
      "view": "Lihat akun",
      "post": "Menjurnal ke akun",
      "edit": "Ubah akun",
      "create": "Tambah akun",
      "delete": "Hapus akun"
    }
  }
}
````

File `messages/en/books.json`:

````json
{
  "title": "Books",
  "notOpened": "The books are not open yet.",
  "open": {
    "title": "Open the books",
    "currency": "Currency",
    "currencyInvalid": "Unknown currency.",
    "submit": "Open"
  },
  "hidden": "{count, plural, one {# entry is} other {# entries are}} not shown because of an account you may not see.",
  "journal": {
    "title": "Journal",
    "new": "New entry",
    "empty": "No entries yet.",
    "from": "From",
    "to": "To"
  },
  "list": {
    "empty": "There are no books to show yet.",
    "previous": "Previous",
    "next": "Next",
    "show": "Show"
  },
  "entry": {
    "number": "No.",
    "date": "Date",
    "description": "Description",
    "account": "Account",
    "debit": "Debit",
    "credit": "Credit",
    "memo": "Memo",
    "addLine": "Add line",
    "removeLine": "Remove line",
    "total": "Total",
    "difference": "Difference",
    "cancel": "Cancel entry",
    "cancelled": "Cancelled",
    "restore": "Restore and save",
    "versionHidden": "This version touches an account you may not see.",
    "memoLength": "A memo has at most 200 characters.",
    "timeline": "History",
    "version": "Version {version}, {name}, {when}",
    "dateInvalid": "The date is not valid.",
    "descriptionLength": "The description needs 1 to 500 characters.",
    "lineCount": "An entry needs 2 to 100 lines.",
    "lineInvalid": "Each line needs an account and one amount, debit or credit.",
    "amountInvalid": "The amount is not valid. Type it without thousands separators and with at most two decimals, for example 1500000 or 1500000.50.",
    "unbalanced": "Debits and credits differ.",
    "stale": "Someone else changed this entry. Reload the page."
  },
  "save": "Save",
  "accounts": {
    "title": "Chart of accounts",
    "add": "Add account",
    "code": "Code",
    "name": "Name",
    "type": "Type",
    "isCash": "Cash or bank",
    "flow": "Cash-flow group",
    "private": "Private",
    "privateHint": "When it is not private, everyone with access to these books can see it.",
    "owner": "Owner",
    "remove": "Remove",
    "unarchive": "Use again",
    "archived": "Archived",
    "balance": "Balance",
    "codeTaken": "The code is already used.",
    "invalid": "The code or the name is not valid."
  },
  "account": {
    "archived": "An archived account cannot be used."
  },
  "type": {
    "asset": "Assets",
    "liability": "Liabilities",
    "equity": "Equity",
    "income": "Income",
    "expense": "Expenses"
  },
  "flow": {
    "operating": "Operating",
    "investing": "Investing",
    "financing": "Financing"
  },
  "report": {
    "balanceSheet": "Balance sheet",
    "profitLoss": "Profit and loss",
    "cashFlow": "Cash flow",
    "household": "Household, combined",
    "choose": "Report",
    "asOf": "As of",
    "result": "Result",
    "resultSoFar": "Result so far",
    "cashStart": "Cash at the start",
    "cashEnd": "Cash at the end",
    "netChange": "Net change",
    "total": "Total"
  },
  "chart": {
    "cash": "Cash",
    "bank": "Bank",
    "receivables": "Receivables",
    "fixedAssets": "Fixed assets",
    "investments": "Investments",
    "payables": "Payables",
    "loans": "Loans",
    "equity": "Equity",
    "income": "Income",
    "otherIncome": "Other income",
    "expenses": "Expenses",
    "taxes": "Taxes"
  },
  "actions": {
    "ledger": {
      "title": "Books",
      "open": "Open the books"
    },
    "entry": {
      "title": "Entries",
      "view": "View entries",
      "create": "Add entries",
      "edit": "Change entries",
      "delete": "Cancel entries"
    },
    "report": {
      "title": "Reports",
      "view": "View reports"
    },
    "account": {
      "title": "Accounts",
      "view": "View accounts",
      "post": "Post to accounts",
      "edit": "Change accounts",
      "create": "Add accounts",
      "delete": "Remove accounts"
    }
  }
}
````

File `messages/zh/books.json`:

````json
{
  "title": "账簿",
  "notOpened": "账簿尚未开立。",
  "open": {
    "title": "开立账簿",
    "currency": "币种",
    "currencyInvalid": "未知币种。",
    "submit": "开立"
  },
  "hidden": "有 {count} 笔分录因涉及您无权查看的科目而未显示。",
  "journal": {
    "title": "日记账",
    "new": "新建分录",
    "empty": "暂无分录。",
    "from": "起始日期",
    "to": "截止日期"
  },
  "list": {
    "empty": "暂无可显示的账簿。",
    "previous": "上一页",
    "next": "下一页",
    "show": "显示"
  },
  "entry": {
    "number": "编号",
    "date": "日期",
    "description": "摘要",
    "account": "科目",
    "debit": "借方",
    "credit": "贷方",
    "memo": "备注",
    "addLine": "添加行",
    "removeLine": "删除行",
    "total": "合计",
    "difference": "差额",
    "cancel": "作废分录",
    "cancelled": "已作废",
    "restore": "恢复并保存",
    "versionHidden": "此版本涉及您无权查看的科目。",
    "memoLength": "备注最多 200 个字符。",
    "timeline": "历史记录",
    "version": "版本 {version}，{name}，{when}",
    "dateInvalid": "日期无效。",
    "descriptionLength": "摘要长度须为 1 至 500 个字符。",
    "lineCount": "分录须有 2 至 100 行。",
    "lineInvalid": "每行须有科目及借方或贷方之一的金额。",
    "amountInvalid": "金额无效。请勿使用千位分隔符，最多两位小数，例如 1500000 或 1500000.50。",
    "unbalanced": "借贷不平衡。",
    "stale": "该分录已被他人修改，请刷新页面。"
  },
  "save": "保存",
  "accounts": {
    "title": "会计科目表",
    "add": "添加科目",
    "code": "代码",
    "name": "名称",
    "type": "类型",
    "isCash": "现金或银行",
    "flow": "现金流类别",
    "private": "私密",
    "privateHint": "若不设为私密，所有有权访问此账簿的人都能看到。",
    "owner": "所有人",
    "remove": "删除",
    "unarchive": "重新启用",
    "archived": "已归档",
    "balance": "余额",
    "codeTaken": "代码已被使用。",
    "invalid": "代码或名称无效。"
  },
  "account": {
    "archived": "已归档的科目不能使用。"
  },
  "type": {
    "asset": "资产",
    "liability": "负债",
    "equity": "权益",
    "income": "收入",
    "expense": "费用"
  },
  "flow": {
    "operating": "经营活动",
    "investing": "投资活动",
    "financing": "筹资活动"
  },
  "report": {
    "balanceSheet": "资产负债表",
    "profitLoss": "损益表",
    "cashFlow": "现金流量表",
    "household": "家庭合并",
    "choose": "报表",
    "asOf": "截至",
    "result": "结果",
    "resultSoFar": "本期累计结果",
    "cashStart": "期初现金",
    "cashEnd": "期末现金",
    "netChange": "净变动",
    "total": "合计"
  },
  "chart": {
    "cash": "现金",
    "bank": "银行存款",
    "receivables": "应收款",
    "fixedAssets": "固定资产",
    "investments": "投资",
    "payables": "应付款",
    "loans": "借款",
    "equity": "权益",
    "income": "收入",
    "otherIncome": "其他收入",
    "expenses": "费用",
    "taxes": "税费"
  },
  "actions": {
    "ledger": {
      "title": "账簿",
      "open": "开立账簿"
    },
    "entry": {
      "title": "分录",
      "view": "查看分录",
      "create": "新建分录",
      "edit": "修改分录",
      "delete": "作废分录"
    },
    "report": {
      "title": "报表",
      "view": "查看报表"
    },
    "account": {
      "title": "科目",
      "view": "查看科目",
      "post": "向科目记账",
      "edit": "修改科目",
      "create": "添加科目",
      "delete": "删除科目"
    }
  }
}
````

File `src/modules/books/money.ts`:

````ts
// Amounts are text with a dot, as the database gives them. They are added as whole hundredths, never as numbers.

/** 9,999,999,999,999.99 in hundredths. */
const LARGEST = BigInt('999999999999999')
const ZERO = BigInt(0)

/** An amount as the database writes it, with a minus or without decimals too, in hundredths. */
export function toHundredths(amount: string): bigint {
  const [whole, decimals = ''] = amount.replace('-', '').split('.')
  const hundredths = BigInt(whole) * BigInt(100) + BigInt(decimals.padEnd(2, '0'))
  return amount.startsWith('-') ? -hundredths : hundredths
}

export function fromHundredths(hundredths: bigint): string {
  const digits = String(hundredths < ZERO ? -hundredths : hundredths).padStart(3, '0')
  return `${hundredths < ZERO ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}

/** What a user typed as an amount. Null for a grouping mark, a sign, zero, or anything else that is not taken. */
export function parseAmount(typed: string): string | null {
  const text = typed.trim()
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null
  const hundredths = toHundredths(text.replace(',', '.'))
  return hundredths > ZERO && hundredths <= LARGEST ? fromHundredths(hundredths) : null
}

export function sumOf(amounts: string[]): string {
  return fromHundredths(amounts.reduce((sum, amount) => sum + toHundredths(amount), ZERO))
}

/** Shows amounts in one language and currency. Always two decimals, so that a column adds up as it is shown. */
export function amountFormat(locale: string, currency: string): (amount: string) => string {
  const format = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  // As text, so that no digit is lost.
  return (amount) => format.format(amount as `${number}`)
}
````

File `src/modules/books/today.ts`:

````ts
/** What the books take from the country of the household. A country in `countries.ts` needs its line here. */
const ofCountry: Record<string, { zone: string; currency: string }> = {
  ID: { zone: 'Asia/Jakarta', currency: 'IDR' },
  AU: { zone: 'Australia/Sydney', currency: 'AUD' },
}

/** The time zone and the suggested currency of a country. */
export function settingsOf(country: string) {
  const settings = ofCountry[country]
  if (!settings) throw new Error(`today.ts has no time zone and currency for the country ${country}`)
  return settings
}

/** The date in a time zone, YYYY-MM-DD. */
export function today(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
    .map(({ type, value }) => [type, value])
  const { year, month, day } = Object.fromEntries(parts)
  return `${year}-${month}-${day}`
}

/** Whether the text is a day that exists, YYYY-MM-DD. */
export function isDay(text: unknown): text is string {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text) || text.startsWith('0000')) return false
  const day = new Date(`${text}T00:00:00Z`)
  // JavaScript moves a day like 2026-02-30 into the next month.
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}

export type Period = { from?: string; to?: string }

/** `from` and `to` of an address. A wrong one takes its default; when they are in the wrong order, both do. */
export function periodOf<T extends Period = Period>(address: { from?: unknown; to?: unknown }, defaults = {} as T): T {
  const from = isDay(address.from) ? address.from : defaults.from
  const to = isDay(address.to) ? address.to : defaults.to
  return from && to && from > to ? defaults : { ...defaults, from, to }
}

/** 1 January to 31 December of the year of a day. */
export function yearOf(day: string) {
  const year = day.slice(0, 4)
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}
````

File `src/modules/books/standard-chart.ts`:

````ts
export const types = ['asset', 'liability', 'equity', 'income', 'expense'] as const
export const flows = ['operating', 'investing', 'financing'] as const
export type AccountType = (typeof types)[number]
export type Flow = (typeof flows)[number]

/** The cash-flow group an account gets from its type. */
export const flowOfType: Record<AccountType, Flow> = {
  asset: 'investing',
  liability: 'financing',
  equity: 'financing',
  income: 'operating',
  expense: 'operating',
}

/** What new books start with. `name` is a key of the screen text `books.chart`. */
export const standardChart: { code: string; name: string; type: AccountType; isCash?: boolean; flow: Flow }[] = [
  // The group of a cash account is never used.
  { code: '1000', name: 'cash', type: 'asset', isCash: true, flow: 'operating' },
  { code: '1100', name: 'bank', type: 'asset', isCash: true, flow: 'operating' },
  { code: '1200', name: 'receivables', type: 'asset', flow: 'operating' },
  { code: '1500', name: 'fixedAssets', type: 'asset', flow: 'investing' },
  { code: '1600', name: 'investments', type: 'asset', flow: 'investing' },
  { code: '2000', name: 'payables', type: 'liability', flow: 'operating' },
  { code: '2500', name: 'loans', type: 'liability', flow: 'financing' },
  { code: '3000', name: 'equity', type: 'equity', flow: 'financing' },
  { code: '4000', name: 'income', type: 'income', flow: 'operating' },
  { code: '4100', name: 'otherIncome', type: 'income', flow: 'operating' },
  { code: '5000', name: 'expenses', type: 'expense', flow: 'operating' },
  { code: '5100', name: 'taxes', type: 'expense', flow: 'operating' },
]
````

Patch `src/modules/access/schema.test.ts`:

````diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index ce74be5..154af6d 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -143,8 +143,9 @@ test('a grant that was taken back still keeps its holder, giver and taxpayer, an
 })
 
 test('the reset keeps the declared actions', async () => {
-  const actions = await db.selectFrom('access_actions').selectAll().orderBy('name').execute()
-  expect(actions).toEqual([
+  // Other parts declare their own beside these.
+  const own = db.selectFrom('access_actions').selectAll().where('name', 'like', 'access.%').orderBy('name')
+  expect(await own.execute()).toEqual([
     { name: 'access.household.view', scope: 'household' },
     { name: 'access.taxpayer.create', scope: 'household' },
     { name: 'access.taxpayer.edit', scope: 'taxpayer' },
````

Patch `src/modules/access/grants.test.ts`:

````diff
diff --git a/src/modules/access/grants.test.ts b/src/modules/access/grants.test.ts
index 5feee91..bf1fab0 100644
--- a/src/modules/access/grants.test.ts
+++ b/src/modules/access/grants.test.ts
@@ -112,7 +112,9 @@ test('nobody may give access to what is no taxpayer', async () => {
 
 test('offers the taxpayer actions, and for a record those of its kind that need no new record', async () => {
   await as('member')
-  expect(await offeredActions()).toEqual([EDIT, VIEW, ...invented])
+  // Other parts declare their own beside these.
+  const offered = (await offeredActions()).filter((name) => /^(access|test)\./.test(name))
+  expect(offered).toEqual([EDIT, VIEW, ...invented])
   expect(await offeredActions(account())).toEqual(['test.account.post', 'test.account.view'])
 })
 
````

Patch `src/modules/access/grant-form-data.test.ts`:

````diff
diff --git a/src/modules/access/grant-form-data.test.ts b/src/modules/access/grant-form-data.test.ts
index 91d6f6c..e972915 100644
--- a/src/modules/access/grant-form-data.test.ts
+++ b/src/modules/access/grant-form-data.test.ts
@@ -59,13 +59,13 @@ const accountGroup = {
 }
 
 test('suggests the others of the household who are switched on, and has one group for each kind of record', async () => {
-  expect(await grantFormData()).toEqual({
-    users: [
-      { username: 'siti', displayName: 'Siti Contoh' },
-      { username: 'wati', displayName: 'Wati Contoh' },
-    ],
-    groups: [taxpayerGroup, accountGroup],
-  })
+  const { users, groups } = await grantFormData()
+  expect(users).toEqual([
+    { username: 'siti', displayName: 'Siti Contoh' },
+    { username: 'wati', displayName: 'Wati Contoh' },
+  ])
+  // Other parts have their own groups beside these.
+  expect(groups.filter(({ boxes }) => /^(access|test)\./.test(boxes[0].name))).toEqual([taxpayerGroup, accountGroup])
 })
 
 test('for one record it has the group of its kind alone', async () => {
````

File `src/modules/books/money.test.ts`:

````ts
import { expect, test } from 'vitest'
import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from './money'

test.each([
  ['1500000', '1500000.00'],
  ['1500000,50', '1500000.50'],
  [' 0.5 ', '0.50'],
  ['007', '7.00'],
  ['9999999999999.99', '9999999999999.99'],
])('takes %j as an amount', (typed, amount) => {
  expect(parseAmount(typed)).toBe(amount)
})

test.each([
  '',
  ' ',
  '0',
  '0,00',
  '-5',
  '+5',
  '1.234',
  '1.500.000',
  '1,500.00',
  '1 500',
  '1.',
  '.5',
  '1e3',
  'lima',
  '10000000000000',
])('refuses %j', (typed) => {
  expect(parseAmount(typed)).toBeNull()
})

test('adds without a floating-point error', () => {
  expect(sumOf(['0.10', '0.20'])).toBe('0.30')
  expect(sumOf(['9999999999999999.99', '0.01'])).toBe('10000000000000000.00')
  expect(sumOf([])).toBe('0.00')
})

test.each(['-0.05', '-12.30', '0.00', '7.00'])('%s stays the same through hundredths', (amount) => {
  expect(fromHundredths(toHundredths(amount))).toBe(amount)
})

test('shows two decimals and every digit, whatever is usual for the currency', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ')
  expect(plain(amountFormat('en', 'JPY')('1234.50'))).toBe('¥1,234.50')
  expect(plain(amountFormat('id', 'IDR')('9999999999999999.99'))).toBe('Rp 9.999.999.999.999.999,99')
  expect(plain(amountFormat('en', 'IDR')('-5.00'))).toBe('-IDR 5.00')
})
````

File `src/modules/books/today.test.ts`:

````ts
import { countries } from '@/modules/access/countries'
import { expect, test } from 'vitest'
import { isDay, periodOf, settingsOf, today, yearOf } from './today'

test('the date follows the country, also over the end of a year', () => {
  const now = new Date('2026-12-31T23:00:00Z')
  expect(today(settingsOf('ID').zone, now)).toBe('2027-01-01')
  expect(today(settingsOf('AU').zone, now)).toBe('2027-01-01')
  expect(today('UTC', now)).toBe('2026-12-31')
})

test('every country offered has a zone and a currency', () => {
  const missing = countries.filter((country) => {
    try {
      const { zone, currency } = settingsOf(country)
      return !today(zone) || !Intl.supportedValuesOf('currency').includes(currency)
    } catch {
      return true
    }
  })
  expect(missing).toEqual([])
  expect(() => settingsOf('ZZ')).toThrow('ZZ')
})

test.each([
  ['2026-02-28', true],
  ['2028-02-29', true],
  ['2026-02-30', false],
  ['2026-13-01', false],
  ['0000-01-01', false],
  ['2026-1-1', false],
  ['', false],
  [undefined, false],
  [['2026-01-01'], false],
])('%j is a day: %s', (text, answer) => {
  expect(isDay(text)).toBe(answer)
})

test('a wrong date takes its own default, and dates in the wrong order take both', () => {
  const defaults = yearOf('2026-05-17')
  expect(defaults).toEqual({ from: '2026-01-01', to: '2026-12-31' })
  expect(periodOf({}, defaults)).toEqual(defaults)
  expect(periodOf({ from: 'x', to: '2026-06-30' }, defaults)).toEqual({ from: '2026-01-01', to: '2026-06-30' })
  expect(periodOf({ from: '2026-07-01', to: '2026-06-30' }, defaults)).toEqual(defaults)
  expect(periodOf({ from: '2027-07-01' }, defaults)).toEqual(defaults)
  expect(periodOf({ from: '2026-07-01' })).toEqual({ from: '2026-07-01' })
  expect(periodOf({ from: '2026-07-01', to: '2026-06-30' })).toEqual({})
})
````

### Task 2: What #32 asks, and `GrantLines` among the shared components

**Files:**
- Modify: `src/modules/access/check.ts`
- Modify: `docs/development.md`
- Delete: `src/modules/access/grant-lines.tsx`
- Create: `src/components/ui/grant-lines.tsx`
- Modify: `src/app/(app)/households/page.tsx`
- Modify: `src/app/(app)/households/taxpayers/[id]/access/page.tsx`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `GrantLines` from `@/components/ui/grant-lines`, with the props it had.

- [ ] **Step 1: See the tests that cover the move pass before it**

`npm ci` when there is no `node_modules`. Run: `npm test -- src/modules/access/households.test.tsx "src/app/(app)/households"`
Expected: pass. They render both pages that show `GrantLines`. The rest of the task is comments and documentation, which no test can cover.

- [ ] **Step 2: Take over the change**

`python3 <take.py> <brief>`. The patches delete `src/modules/access/grant-lines.tsx` and the new file takes its place. Read the comment on `Resource` and the changed sentences of `docs/development.md` against `src/modules/access/check.ts`, `grants.ts` and `src/components/ui/take-back-button.tsx`: every sentence must be true of the code.

- [ ] **Step 3: Run the tests, types and lint**

Run the tests of step 1 again; expected: pass. Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "docs: what a caller takes from the stored row; GrantLines is shared (#5, #32)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

In `src/components/ui/grant-lines.tsx` replace ``.join(', ')`` by ``.join(' / ')``, run the tests of step 1, quote the failure, and put the file back with `git checkout --`.


**The code of this task:**

Patch `src/modules/access/check.ts`:

````diff
diff --git a/src/modules/access/check.ts b/src/modules/access/check.ts
index f666219..f56aa16 100644
--- a/src/modules/access/check.ts
+++ b/src/modules/access/check.ts
@@ -9,7 +9,8 @@ export { currentUser, type User }
 /**
  * What a question is about: a household as a whole, or what is kept under a taxpayer. `owner` is the user who owns the
  * record, `private` is true when they keep it private, and `id` is the record's own. The caller loads the record itself
- * and takes `owner` and `private` from the stored row, never from a form or an address.
+ * and takes all four from the stored row, never from a form or an address. Only when the taxpayer itself is the subject
+ * may its id come from there, because it is the thing checked.
  */
 export type Resource = { household: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }
 
````

Patch `docs/development.md`:

````diff
diff --git a/docs/development.md b/docs/development.md
index 63ba142..c2dc73f 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -61,11 +61,14 @@ How to run treasury for real is in [operations.md](operations.md).
   takes `taxpayer`, `owner`, `private` and `id` from the stored row, never from a form or an address. A part declares its
   actions in `access_actions`, by its own migration.
 - An action with the scope `taxpayer` can be given to another user, so it needs its texts in the part's screen text:
-  `actions.<kind>.title`, the heading of its kind, and `actions.<kind>.<verb>`. A test names a missing one.
+  `actions.<word>.title`, the heading of its kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word:
+  `account` for `books.account.post`. A test names a missing one. The `kind` of a record in the functions below is the
+  first two words, `books.account`.
 - A record's own screen lets a user give access to that record when `mayGive` of `src/modules/access/grants.ts` is true:
-  `GrantForm`, filled from `grantFormData(record)`, the list from `grantsOf`, and a `TakeBackButton` for each. The part's
-  own server actions load the record and pass it, with the taxpayer stored on it, to `giveAccess` and `takeBack`. A part
-  that deletes a record calls `removeRecordGrants` in the same transaction.
+  `GrantForm`, filled from `grantFormData(record)`, and the list from `grantsOf`, each grant with `GrantLines` and a
+  `TakeBackButton`, whose `label` says whose access it ends. The part's own server actions load the record and pass it to
+  `giveAccess` and `takeBack`. `mayGive`, `giveAccess` and `grantsOf` also get the taxpayer stored on the record;
+  `takeBack` gets the grant's id instead. A part that deletes a record calls `removeRecordGrants` in the same transaction.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
````

Patch `src/modules/access/grant-lines.tsx`:

````diff
diff --git a/src/modules/access/grant-lines.tsx b/src/modules/access/grant-lines.tsx
deleted file mode 100644
index ea258c1..0000000
--- a/src/modules/access/grant-lines.tsx
+++ /dev/null
@@ -1,19 +0,0 @@
-import { Text } from '@/components/catalyst/text'
-import { useTranslations } from 'next-intl'
-import { actionTextKey } from './action-text'
-import type { GrantRow } from './grants'
-
-/** What a grant opens, what it allows there, and until when. */
-export function GrantLines({ grant: { record, actions, endsOn } }: { grant: GrantRow }) {
-  const t = useTranslations()
-
-  return (
-    <>
-      <Text>{record ? record.label : t('access.grants.scopeAll')}</Text>
-      <Text>
-        {actions.map((name) => t(actionTextKey(name))).join(', ')}
-        {endsOn && ` · ${t('access.grants.until', { date: endsOn })}`}
-      </Text>
-    </>
-  )
-}
````

File `src/components/ui/grant-lines.tsx`:

````tsx
import { Text } from '@/components/catalyst/text'
import { actionTextKey } from '@/modules/access/action-text'
import type { GrantRow } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'

/** What a grant opens, what it allows there, and until when. */
export function GrantLines({ grant: { record, actions, endsOn } }: { grant: GrantRow }) {
  const t = useTranslations()

  return (
    <>
      <Text>{record ? record.label : t('access.grants.scopeAll')}</Text>
      <Text>
        {actions.map((name) => t(actionTextKey(name))).join(', ')}
        {endsOn && ` · ${t('access.grants.until', { date: endsOn })}`}
      </Text>
    </>
  )
}
````

Patch `src/app/(app)/households/page.tsx`:

````diff
diff --git a/src/app/(app)/households/page.tsx b/src/app/(app)/households/page.tsx
index b7e42d9..0075648 100644
--- a/src/app/(app)/households/page.tsx
+++ b/src/app/(app)/households/page.tsx
@@ -1,9 +1,9 @@
 import { Subheading } from '@/components/catalyst/heading'
 import { Strong, Text, TextLink } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
+import { GrantLines } from '@/components/ui/grant-lines'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
-import { GrantLines } from '@/modules/access/grant-lines'
 import { grantsToMe } from '@/modules/access/grants'
 import { addTaxpayer, ownHousehold, renameTaxpayer } from '@/modules/access/households'
 import { AddTaxpayerForm, RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
````

Patch `src/app/(app)/households/taxpayers/[id]/access/page.tsx`:

````diff
diff --git a/src/app/(app)/households/taxpayers/[id]/access/page.tsx b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
index 5bdbbc2..5a1e070 100644
--- a/src/app/(app)/households/taxpayers/[id]/access/page.tsx
+++ b/src/app/(app)/households/taxpayers/[id]/access/page.tsx
@@ -2,12 +2,12 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Strong, Text } from '@/components/catalyst/text'
 import { Denied } from '@/components/ui/denied'
 import { GrantForm } from '@/components/ui/grant-form'
+import { GrantLines } from '@/components/ui/grant-lines'
 import { PageHeader } from '@/components/ui/page-header'
 import { TakeBackButton } from '@/components/ui/take-back-button'
 import { requireUser } from '@/modules/access/check'
 import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
 import { grantFormData } from '@/modules/access/grant-form-data'
-import { GrantLines } from '@/modules/access/grant-lines'
 import { grantsOf, mayGive } from '@/modules/access/grants'
 import { taxpayerName } from '@/modules/access/households'
 import { getTranslations } from 'next-intl/server'
````

### Task 3: Opening the books, accounts and entries

**Files:**
- Create: `src/modules/books/visible.ts`
- Create: `src/modules/books/ledger.ts`
- Create: `src/modules/books/accounts.ts`
- Create: `src/modules/books/entries.ts`
- Create: `src/modules/books/test-support.ts`
- Test: `src/modules/books/schema.test.ts`
- Test: `src/modules/books/ledger.test.ts`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/modules/books/entries.test.ts`
- Test: `src/modules/books/lock.test.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: the tables, `money.ts`, `today.ts` and `standard-chart.ts` of Task 1.
- Produces: `visible.ts`: `isId`, `accountsOf` (asks nothing), `resourceOf`, `viewableAccounts`, `mayEnter`, `currentEntries`, `isVisible`, `hiddenCount`, type `Account`. `ledger.ts`: type `Answer`, `refused`, `booksOf(taxpayer)` (null when the user may not enter; `currency` null while not open), `booksToEnter()`, `closed`, `lockBooks`, `mayOpen`, `openBooks(taxpayer, currency)`. `accounts.ts`: `accountOf`, `storedAccount`, `recordOf`, `ledgerOf(account, period, page)`, `addAccount`, `changeAccount`, `setPrivate`, `removeAccount`, `unarchiveAccount`. `entries.ts`: `journalOf(taxpayer, period, page)`, `postableAccounts`, `maySeeEntry`, `entryOf`, `saveEntry(fields)`, `cancelEntry(taxpayer, entry, version)`. `test-support.ts`: `getLocale`, `getTranslations`, `openBooksOfKeeper`, `accountId`, `addPrivateCash`, `fieldsOf`, `enter`.

- [ ] **Step 1: Take over the tests and see them fail**

`npm ci` when there is no `node_modules`. `python3 <take.py> <brief> src/modules/books/test-support.ts src/modules/books/schema.test.ts src/modules/books/ledger.test.ts src/modules/books/accounts.test.ts src/modules/books/entries.test.ts src/modules/books/lock.test.ts`

Run: `npm test -- src/modules/books/schema src/modules/books/ledger src/modules/books/accounts src/modules/books/entries src/modules/books/lock`
Expected: every file fails because `./entries`, `./ledger`, `./accounts` are missing.

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief>`, then read `ledger.ts`, `accounts.ts` and `entries.ts` against the spec's §4 to §6. The order in every function that writes: permissions, then the lock, then the checks on what is stored. Inside `db.transaction()` nothing but `trx` reads or writes.

Run the command of step 1. Expected: all pass.

- [ ] **Step 3: Types and lint**

Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "feat: opening the books, accounts and entries (#5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

Commit first. Then make each break listed below, run its test, quote the failing test and its assertion in one or two lines of the report, and put the file back. After the last one `git status --short` is empty. Two breaks in `entries.ts` belong to `lock.test.ts`: the second one makes the tests wait for a connection that never comes, so it ends in timeouts of ten seconds each.


**The breaks of this task**, after its commit, one at a time, each put back with `git checkout -- <file>`:

- `src/modules/books/ledger.ts`: replace ``if (await hasEntry(trx, taxpayer)) return refused('denied')`` by nothing; run `npm test -- src/modules/books/ledger.test.ts`
- `src/modules/books/ledger.ts`: replace ``books.keeperId : null`` by ``user.id : null``; run `npm test -- src/modules/books/ledger.test.ts`
- `src/modules/books/ledger.ts`: replace ``.doNothing()`` by ``.doUpdateSet({ currency })``; run `npm test -- src/modules/books/ledger.test.ts`
- `src/modules/books/accounts.ts`: replace ``private: is_cash && owner !== keeperId`` by ``private: false``; run `npm test -- src/modules/books/accounts.test.ts`
- `src/modules/books/accounts.ts`: replace ``owner_user_id === user.id`` by ``Boolean(owner_user_id)``; run `npm test -- src/modules/books/accounts.test.ts`
- `src/modules/books/accounts.ts`: replace ``await removeRecordGrants('books.account', id, user, trx)`` by nothing; run `npm test -- src/modules/books/accounts.test.ts`
- `src/modules/books/accounts.ts`: replace ``if (from) shown = shown.where`` by ``if (from) all = all.where``; run `npm test -- src/modules/books/accounts.test.ts`
- `src/modules/books/accounts.ts`: replace ``type === 'asset' || type === 'expense'`` by ``true``; run `npm test -- src/modules/books/accounts.test.ts`
- `src/modules/books/entries.ts`: replace ``await lockBooks(trx, taxpayer)`` by nothing; run `npm test -- src/modules/books/lock.test.ts`
- `src/modules/books/entries.ts`: replace ``if (accounts.length < new Set(named).size) return refused('denied')`` by ``if (!(await can('books.entry.create', { taxpayer }))) return refused('denied')``; run `npm test -- src/modules/books/lock.test.ts`
- `src/modules/books/entries.ts`: replace ``[...named, ...replaced]`` by ``named``; run `npm test -- src/modules/books/entries.test.ts`
- `src/modules/books/entries.ts`: replace ``version !== based.version || version !== fields.version`` by ``version !== based.version``; run `npm test -- src/modules/books/entries.test.ts`
- `src/modules/books/entries.ts`: replace ``archived_at && !replaced.includes(id)`` by ``archived_at``; run `npm test -- src/modules/books/entries.test.ts`
- `src/modules/books/entries.ts`: replace ``if (current.cancelled) return { ok: true, entry }`` by nothing; run `npm test -- src/modules/books/entries.test.ts`
- `src/modules/books/entries.ts`: replace ``mayPostAll && (await can('books.entry.delete'`` by ``(await can('books.entry.delete'``; run `npm test -- src/modules/books/entries.test.ts`
- `db/migrations/20261229172000_books_ledger.sql`: replace ``create trigger books_lines_kept before update or delete`` by ``create trigger books_lines_kept before update``; run `npm test -- src/modules/books/schema.test.ts`

**The code of this task:**

File `src/modules/books/visible.ts`:

````ts
import { db } from '@/db/client'
import { can, filterAllowed, type Resource } from '@/modules/access/check'
import { sql } from 'kysely'
import { cache } from 'react'
import 'server-only'
import type { AccountType, Flow } from './standard-chart'
import type { Period } from './today'

/** Whether a text from an address or a form can be an id at all. The database refuses to compare any other text. */
export const isId = (text: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(text)

/** Every account of a taxpayer by code, for this part's own code only: it asks for no permission. */
export async function accountsOf(taxpayer: string) {
  if (!isId(taxpayer)) return []
  return db
    .selectFrom('books_accounts')
    .select(['id', 'taxpayer_id', 'code', 'name', 'is_cash', 'owner_user_id', 'private', 'archived_at'])
    .select([sql<AccountType>`type`.as('type'), sql<Flow>`flow`.as('flow')])
    .where('taxpayer_id', '=', taxpayer)
    .orderBy(sql`code collate "C"`)
    .execute()
}

export type Account = Awaited<ReturnType<typeof accountsOf>>[number]

/** What the check is asked about an account. Only a cash account has an owner. */
export const resourceOf = ({ id, taxpayer_id, is_cash, owner_user_id, private: isPrivate }: Account): Resource => ({
  taxpayer: taxpayer_id,
  id,
  ...(is_cash && { owner: owner_user_id!, private: isPrivate }),
})

/** The accounts the signed-in user may see. React keeps the answer for one render. */
export const viewableAccounts = cache(async (taxpayer: string) =>
  filterAllowed('books.account.view', await accountsOf(taxpayer), resourceOf)
)

const OPENING = [
  'access.taxpayer.view',
  'books.ledger.open',
  'books.entry.view',
  'books.entry.create',
  'books.entry.edit',
  'books.entry.delete',
  'books.report.view',
  'books.account.create',
]

/** Whether the signed-in user may open `/books/[taxpayer]` at all. */
export const mayEnter = cache(async (taxpayer: string) => {
  if (!isId(taxpayer)) return false
  for (const action of OPENING) if (await can(action, { taxpayer })) return true
  return (await viewableAccounts(taxpayer)).length > 0
})

/** The entries of a taxpayer, `e`, each with its current version, `v`. */
export const currentEntries = (taxpayer: string) =>
  db
    .selectFrom('books_entries as e')
    .innerJoin('books_entry_versions as v', (join) =>
      join.onRef('v.entry_id', '=', 'e.id').onRef('v.version', '=', 'e.current_version')
    )
    .where('e.taxpayer_id', '=', taxpayer)

/** In a query on `currentEntries`: every account on the entry is among the ones given. */
export const isVisible = (accounts: Account[]) => sql<boolean>`not exists (
  select from books_lines where version_id = v.id and account_id <> all(${accounts.map(({ id }) => id)}::uuid[])
)`

/** How many entries that count, in a period, the signed-in user is not shown. */
export async function hiddenCount(
  asked: Period & { taxpayer: string; account?: string; cashOnly?: boolean }
): Promise<number> {
  const { taxpayer, from, to, account, cashOnly } = asked
  if (!(await mayEnter(taxpayer))) return 0
  let hidden = currentEntries(taxpayer)
    .where('v.cancelled', '=', false)
    .where(sql<boolean>`not ${isVisible(await viewableAccounts(taxpayer))}`)
  if (from) hidden = hidden.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) hidden = hidden.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  if (account)
    hidden = hidden.where(
      sql<boolean>`exists (select from books_lines where version_id = v.id and account_id = ${account})`
    )
  if (cashOnly)
    hidden = hidden.where(
      sql<boolean>`exists (
        select from books_lines join books_accounts on books_accounts.id = account_id where version_id = v.id and is_cash
      )`
    )
  const { count } = await hidden.select(sql<number>`count(*)::int`.as('count')).executeTakeFirstOrThrow()
  return count
}
````

File `src/modules/books/ledger.ts`:

````ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, requireUser } from '@/modules/access/check'
import { grantsToMe } from '@/modules/access/grants'
import type { Transaction } from 'kysely'
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { standardChart } from './standard-chart'
import { settingsOf } from './today'
import { mayEnter } from './visible'

/** `error` is a key of the screen text `books`, or `denied`. */
export type Answer = { ok: true } | { ok: false; error: string }

export const refused = (error: string) => ({ ok: false as const, error })

/** A taxpayer with its household and its books; null when the signed-in user may not open them. */
export async function booksOf(taxpayer: string) {
  if (!(await mayEnter(taxpayer))) return null
  const { country, ...found } = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .innerJoin('users as keeper', 'keeper.id', 'taxpayers.keeper_user_id')
    .select(['taxpayers.id', 'taxpayers.name', 'households.name as household', 'country'])
    // Null while the books are not open.
    .select(['currency', 'keeper.id as keeperId', 'keeper.display_name as keeperName'])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  const { zone, currency: suggestedCurrency } = settingsOf(country)
  return { ...found, zone, suggestedCurrency }
}

/** Every taxpayer whose books the signed-in user may open: of their household, given to them, or with their account. */
export async function booksToEnter() {
  const { id, householdId } = await requireUser()
  const given = (await grantsToMe()).map(({ taxpayer }) => taxpayer.id)
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select('id')
    .where((where) =>
      where.or([
        where('household_id', '=', householdId),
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
  const books = await Promise.all(taxpayers.map((taxpayer) => booksOf(taxpayer.id)))
  return books.filter((one) => one !== null)
}

/** Why nothing can be done with the books yet; null when they are open and the signed-in user may enter. */
export async function closed(taxpayer: string) {
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  return books.currency ? null : refused('notOpened')
}

/**
 * Locks the books of a taxpayer until the transaction ends. Whoever holds the lock uses the transaction alone: the
 * permission check has a connection of its own, and waiting for one while others wait for the lock never ends.
 */
export async function lockBooks(trx: Transaction<DB>, taxpayer: string) {
  await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', '=', taxpayer).forUpdate().executeTakeFirst()
}

const hasEntry = async (on: Pick<Transaction<DB>, 'selectFrom'>, taxpayer: string) =>
  (await on.selectFrom('books_entries').select('id').where('taxpayer_id', '=', taxpayer).executeTakeFirst()) !==
  undefined

/** Whether the signed-in user may open the books, or correct their currency while there is no entry. */
export async function mayOpen(taxpayer: string) {
  return (await can('books.ledger.open', { taxpayer })) && !(await hasEntry(db, taxpayer))
}

/** Opens the books with the standard chart. While there is no entry, doing it again corrects the currency. */
export async function openBooks(taxpayer: string, typed: string): Promise<Answer> {
  const user = await requireUser()
  if (!(await can('books.ledger.open', { taxpayer }))) return refused('denied')
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  const currency = typed.trim().toUpperCase()
  if (!Intl.supportedValuesOf('currency').includes(currency)) return refused('open.currencyInvalid')

  const t = await getTranslations('books.chart')
  return db.transaction().execute(async (trx) => {
    const opened = await trx
      .insertInto('books_ledgers')
      .values({ taxpayer_id: taxpayer, currency, opened_by: user.id })
      .onConflict((conflict) => conflict.column('taxpayer_id').doNothing())
      .returning('id')
      .executeTakeFirst()
    if (!opened) {
      await lockBooks(trx, taxpayer)
      if (await hasEntry(trx, taxpayer)) return refused('denied')
      await trx.updateTable('books_ledgers').set({ currency }).where('taxpayer_id', '=', taxpayer).execute()
      return { ok: true }
    }
    await trx
      .insertInto('books_accounts')
      .values(
        standardChart.map(({ code, name, type, isCash = false, flow }) => ({
          taxpayer_id: taxpayer,
          code,
          name: t(name),
          type,
          is_cash: isCash,
          flow,
          owner_user_id: isCash ? books.keeperId : null,
        }))
      )
      .execute()
    return { ok: true }
  })
}
````

File `src/modules/books/accounts.ts`:

````ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, requireUser, type User } from '@/modules/access/check'
import { removeRecordGrants, type RecordRef } from '@/modules/access/grants'
import { cleanName } from '@/modules/access/username'
import { sql, type Transaction } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { booksOf, closed, lockBooks, refused, type Answer } from './ledger'
import { flows, types, type Flow } from './standard-chart'
import type { Period } from './today'
import { accountsOf, currentEntries, isVisible, resourceOf, viewableAccounts, type Account } from './visible'

export const LINES_PER_PAGE = 100

/** An account of the taxpayer that the signed-in user may see, or null. */
export async function accountOf(taxpayer: string, id: string) {
  return (await viewableAccounts(taxpayer)).find((account) => account.id === id) ?? null
}

/** An account of the taxpayer as it is stored, for this part's own code only: it asks for no permission. */
export async function storedAccount(taxpayer: string, id: string) {
  return (await accountsOf(taxpayer)).find((account) => account.id === id) ?? null
}

/** An account as the grants of `access` know it. */
export const recordOf = ({ id, code, name, is_cash, owner_user_id, private: isPrivate }: Account): RecordRef => ({
  kind: 'books.account',
  id,
  label: `${code} ${name}`,
  ...(is_cash && { owner: owner_user_id!, private: isPrivate }),
})

/**
 * The lines on an account that count, oldest first, with the balance after each. A cash account shows all of its lines,
 * like a bank statement; any other account those of visible entries.
 */
export async function ledgerOf(account: Account, { from, to }: Period, page: number) {
  const { id, taxpayer_id, type, is_cash } = account
  if (!(await can('books.account.view', resourceOf(account)))) return { lines: [], more: false }
  const visible = isVisible(await viewableAccounts(taxpayer_id))
  const change = type === 'asset' || type === 'expense' ? sql`l.debit - l.credit` : sql`l.credit - l.debit`
  let all = currentEntries(taxpayer_id)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('l.account_id', '=', id)
    .where('v.cancelled', '=', false)
    .select(['l.id', 'l.position', 'l.memo', 'l.debit', 'l.credit', 'e.id as entry', 'e.number', 'v.description'])
    .select([
      sql<string>`v.entry_date::text`.as('date'),
      visible.as('visible'),
      // Over every line, also those before `from` and on earlier pages.
      sql<string>`sum(${change}) over (order by v.entry_date, e.number, l.position)`.as('balance'),
    ])
  if (!is_cash) all = all.where(visible)
  if (to) all = all.where('v.entry_date', '<=', sql<Date>`${to}::date`)

  let shown = db.selectFrom(all.as('line')).selectAll()
  if (from) shown = shown.where('date', '>=', from)
  const lines = await shown
    .orderBy('date')
    .orderBy('number')
    .orderBy('position')
    .limit(LINES_PER_PAGE + 1)
    .offset((page - 1) * LINES_PER_PAGE)
    .execute()
  return { lines: lines.slice(0, LINES_PER_PAGE), more: lines.length > LINES_PER_PAGE }
}

export type AccountFields = { code: string; name: string; flow: string }

function cleanFields(fields: AccountFields) {
  const code = fields.code.trim()
  const name = cleanName(fields.name)
  return name && /^[0-9A-Za-z.-]{1,10}$/.test(code) ? { code, name } : null
}

const isFlow = (flow: string): flow is Flow => flows.some((one) => one === flow)

/** Runs a change while the books are locked. A code that another account has makes it a refusal. */
async function underLock(taxpayer: string, run: (trx: Transaction<DB>) => Promise<Answer>): Promise<Answer> {
  try {
    return await db.transaction().execute(async (trx) => {
      await lockBooks(trx, taxpayer)
      return run(trx)
    })
  } catch (error) {
    if (error instanceof DatabaseError && error.constraint === 'books_accounts_code_once')
      return refused('accounts.codeTaken')
    throw error
  }
}

/** `owner` is empty when the form does not ask for it, and then the keeper. */
export async function addAccount(
  taxpayer: string,
  fields: AccountFields & { type: string; isCash: boolean; owner: string }
): Promise<Answer> {
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  const { keeperId } = (await booksOf(taxpayer))!
  if (!(await can('books.account.create', { taxpayer }))) return refused('denied')

  const type = types.find((one) => one === fields.type)
  if (!type) return refused('denied')
  const is_cash = type === 'asset' && fields.isCash
  const owner = fields.owner || keeperId
  if (is_cash ? owner !== keeperId && owner !== user.id : !isFlow(fields.flow)) return refused('denied')
  const clean = cleanFields(fields)
  if (!clean) return refused('accounts.invalid')

  return underLock(taxpayer, async (trx) => {
    await trx
      .insertInto('books_accounts')
      .values({
        ...clean,
        taxpayer_id: taxpayer,
        type,
        is_cash,
        flow: is_cash ? 'operating' : fields.flow,
        owner_user_id: is_cash ? owner : null,
        // The keeper's grants would open it otherwise, and only its owner may do that.
        private: is_cash && owner !== keeperId,
      })
      .execute()
    return { ok: true }
  })
}

/** Loads the account, asks whether the signed-in user may, and runs the change while the books are locked. */
async function onAccount(
  taxpayer: string,
  id: string,
  may: (account: Account, user: User) => Promise<boolean> | boolean,
  run: (trx: Transaction<DB>, account: Account, user: User) => Promise<Answer>
): Promise<Answer> {
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  const account = await storedAccount(taxpayer, id)
  if (!account || !(await may(account, user))) return refused('denied')
  return underLock(taxpayer, (trx) => run(trx, account, user))
}

const change = async (trx: Transaction<DB>, id: string, set: Partial<Omit<Account, 'id'>>): Promise<Answer> => {
  const { numUpdatedRows } = await trx.updateTable('books_accounts').set(set).where('id', '=', id).executeTakeFirst()
  // Somebody removed it in the meantime.
  return numUpdatedRows ? { ok: true } : refused('denied')
}

export async function changeAccount(taxpayer: string, id: string, fields: AccountFields): Promise<Answer> {
  const mayEdit = (account: Account) => can('books.account.edit', resourceOf(account))
  return onAccount(taxpayer, id, mayEdit, async (trx, { is_cash }) => {
    if (!is_cash && !isFlow(fields.flow)) return refused('denied')
    const clean = cleanFields(fields)
    if (!clean) return refused('accounts.invalid')
    return change(trx, id, is_cash ? clean : { ...clean, flow: fields.flow as Flow })
  })
}

/** Only the owner of a cash account decides whether it is private. */
export async function setPrivate(taxpayer: string, id: string, isPrivate: boolean): Promise<Answer> {
  const isOwner = ({ owner_user_id }: Account, user: User) => owner_user_id === user.id
  return onAccount(taxpayer, id, isOwner, (trx) => change(trx, id, { private: isPrivate }))
}

const mayRemove = (account: Account) => can('books.account.delete', resourceOf(account))

/** Deletes an account, or archives it when any version of an entry has a line on it. */
export async function removeAccount(taxpayer: string, id: string): Promise<Answer> {
  return onAccount(taxpayer, id, mayRemove, async (trx, _, user) => {
    const line = await trx.selectFrom('books_lines').select('id').where('account_id', '=', id).executeTakeFirst()
    if (line) return change(trx, id, { archived_at: new Date() })
    await removeRecordGrants('books.account', id, user, trx)
    await trx.deleteFrom('books_accounts').where('id', '=', id).execute()
    return { ok: true }
  })
}

export async function unarchiveAccount(taxpayer: string, id: string): Promise<Answer> {
  return onAccount(taxpayer, id, mayRemove, (trx) => change(trx, id, { archived_at: null }))
}
````

File `src/modules/books/entries.ts`:

````ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, requireUser } from '@/modules/access/check'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { closed, lockBooks, refused } from './ledger'
import { parseAmount, sumOf } from './money'
import { isDay, type Period } from './today'
import { accountsOf, currentEntries, isId, isVisible, resourceOf, viewableAccounts, type Account } from './visible'

export const ENTRIES_PER_PAGE = 50

export type LineFields = { account: string; debit: string; credit: string; memo: string }
export type EntryFields = {
  taxpayer: string
  /** The entry, and the version the change was based on. Both are absent for a new entry. */
  entry?: string
  version?: number
  date: string
  description: string
  lines: LineFields[]
}
export type Saved = { ok: true; entry: string } | { ok: false; error: string }

/** The visible entries of a taxpayer, newest first; none for a user who may not see entries. */
export async function journalOf(taxpayer: string, { from, to }: Period, page: number) {
  if (!(await can('books.entry.view', { taxpayer }))) return { entries: [], more: false }
  let visible = currentEntries(taxpayer).where(isVisible(await viewableAccounts(taxpayer)))
  if (from) visible = visible.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) visible = visible.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  const entries = await visible
    .select(['e.id', 'e.number', 'v.description', 'v.cancelled', sql<string>`v.entry_date::text`.as('date')])
    .select(sql<string>`(select sum(debit) from books_lines where version_id = v.id)`.as('total'))
    .orderBy('v.entry_date', 'desc')
    .orderBy('e.number', 'desc')
    .limit(ENTRIES_PER_PAGE + 1)
    .offset((page - 1) * ENTRIES_PER_PAGE)
    .execute()
  return { entries: entries.slice(0, ENTRIES_PER_PAGE), more: entries.length > ENTRIES_PER_PAGE }
}

const mayPost = (accounts: Account[]) => filterAllowed('books.account.post', accounts, resourceOf)

/** The accounts the signed-in user may put on an entry, archived ones included. */
export const postableAccounts = async (taxpayer: string) => mayPost(await accountsOf(taxpayer))

/** The number and the current version of an entry of this taxpayer that is visible to the signed-in user, or null. */
async function visibleEntry(taxpayer: string, entry: string) {
  if (!isId(taxpayer) || !isId(entry)) return null
  const found = await currentEntries(taxpayer)
    .select(['e.id', 'e.number', 'e.current_version as version'])
    .where('e.id', '=', entry)
    .where(isVisible(await viewableAccounts(taxpayer)))
    .executeTakeFirst()
  return found ?? null
}

/** Whether the signed-in user may open the page of an entry. */
export const maySeeEntry = async (taxpayer: string, entry: string) =>
  (await can('books.entry.view', { taxpayer })) && (await visibleEntry(taxpayer, entry)) !== null

const linesOf = (entry: string) =>
  db
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_accounts', 'books_accounts.id', 'account_id')
    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo'])
    .where('entry_id', '=', entry)
    .orderBy('position')
    .execute()

/** An entry with its versions, newest first, and what the signed-in user may do with it; null when they may not see it. */
export async function entryOf(taxpayer: string, id: string) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  const entry = await visibleEntry(taxpayer, id)
  if (!entry) return null

  const viewable = new Set((await viewableAccounts(taxpayer)).map((account) => account.id))
  const lines = Map.groupBy(await linesOf(id), ({ version }) => version)
  const stored = await db
    .selectFrom('books_entry_versions')
    .innerJoin('users', 'users.id', 'saved_by')
    .select(['version', 'description', 'cancelled', 'display_name as savedBy', 'books_entry_versions.created_at as at'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('entry_id', '=', id)
    // One saved while this page is read belongs to the next one.
    .where('version', '<=', entry.version)
    .orderBy('version', 'desc')
    .execute()
  const versions = stored.map(({ version, savedBy, at, ...rest }) => {
    const its = lines.get(version)!
    // What is hidden leaves this function in no form.
    const content = its.every(({ account }) => viewable.has(account)) ? { ...rest, lines: its } : null
    return { version, savedBy, at, content }
  })

  const postable = new Set((await postableAccounts(taxpayer)).map((account) => account.id))
  const mayPostAll = lines.get(entry.version)!.every(({ account }) => postable.has(account))
  return {
    ...entry,
    current: versions[0].content!,
    versions,
    mayEdit: mayPostAll && (await can('books.entry.edit', { taxpayer })),
    mayCancel: mayPostAll && (await can('books.entry.delete', { taxpayer })),
  }
}

/** The checks that need nothing stored, in the order of their texts. */
function readFields({ date, description: typed, lines }: EntryFields) {
  if (!isDay(date)) return refused('entry.dateInvalid')
  const description = typed.trim()
  if (!description || [...description].length > 500) return refused('entry.descriptionLength')
  if (lines.length < 2 || lines.length > 100) return refused('entry.lineCount')

  const isWhole = ({ account, debit, credit }: LineFields) => account && !debit.trim() !== !credit.trim()
  if (!lines.every(isWhole)) return refused('entry.lineInvalid')
  const read = lines.map(({ account, debit, credit, memo }) => ({
    account_id: account,
    debit: debit.trim() ? parseAmount(debit) : '0.00',
    credit: credit.trim() ? parseAmount(credit) : '0.00',
    memo: memo.trim() || null,
  }))
  const amounts = read.flatMap(({ debit, credit, ...rest }) => (debit && credit ? [{ debit, credit, ...rest }] : []))
  if (amounts.length < read.length) return refused('entry.amountInvalid')
  if (sumOf(amounts.map(({ debit }) => debit)) !== sumOf(amounts.map(({ credit }) => credit)))
    return refused('entry.unbalanced')
  if (amounts.some(({ memo }) => memo && [...memo].length > 200)) return refused('entry.memoLength')
  return { ok: true as const, date, description, lines: amounts }
}

type Version = { entry: string; version: number; description: string; cancelled: boolean; saved_by: string }
type Line = { account_id: string; debit: string; credit: string; memo: string | null }

async function storeVersion(trx: Transaction<DB>, { entry, ...version }: Version, date: string, lines: Line[]) {
  const { id: version_id } = await trx
    .insertInto('books_entry_versions')
    .values({ entry_id: entry, entry_date: date, ...version })
    .returning('id')
    .executeTakeFirstOrThrow()
  await trx
    .insertInto('books_lines')
    .values(lines.map((line, position) => ({ version_id, position, ...line })))
    .execute()
}

const currentOf = (trx: Transaction<DB>, entry: string) =>
  trx
    .selectFrom('books_entries')
    .innerJoin('books_entry_versions', (join) =>
      join.onRef('entry_id', '=', 'books_entries.id').onRef('version', '=', 'current_version')
    )
    .select(['books_entry_versions.id', 'version', 'description', 'cancelled'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('books_entries.id', '=', entry)
    .executeTakeFirstOrThrow()

const currentLinesOf = (trx: Transaction<DB>, version: string) =>
  trx
    .selectFrom('books_lines')
    .select(['account_id', 'debit', 'credit', 'memo'])
    .where('version_id', '=', version)
    .orderBy('position')
    .execute()

/** The accounts on the version the signed-in user is about to replace. */
const accountsOn = async (entry: string, version: number) =>
  (await linesOf(entry)).filter((line) => line.version === version).map(({ account }) => account)

/** Stores a new entry, or a new version of one. A cancelled entry that is saved again counts again. */
export async function saveEntry(fields: EntryFields): Promise<Saved> {
  const { taxpayer, entry } = fields
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal

  // Every permission is asked before the lock: the check uses a connection of its own.
  if (!(await can(entry === undefined ? 'books.entry.create' : 'books.entry.edit', { taxpayer })))
    return refused('denied')
  const based = entry === undefined ? undefined : await visibleEntry(taxpayer, entry)
  if (based === null) return refused('denied')
  const replaced = based ? await accountsOn(based.id, based.version) : []
  const postable = new Set((await postableAccounts(taxpayer)).map(({ id }) => id))
  const named = fields.lines.map(({ account }) => account).filter(Boolean)
  if (![...named, ...replaced].every((id) => postable.has(id))) return refused('denied')

  const read = readFields(fields)
  if (!read.ok) return read
  const { date, description, lines } = read

  return db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    // The permissions were asked for the accounts of `based.version`, so that one must still be the current one.
    if (based) {
      const { version } = await currentOf(trx, based.id)
      if (version !== based.version || version !== fields.version) return refused('entry.stale')
    }
    const accounts = await trx
      .selectFrom('books_accounts')
      .select(['id', 'archived_at'])
      .where('id', 'in', named)
      .execute()
    if (accounts.length < new Set(named).size) return refused('denied')
    if (accounts.some(({ id, archived_at }) => archived_at && !replaced.includes(id)))
      return refused('account.archived')

    if (based) {
      const version = based.version + 1
      await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', based.id).execute()
      await storeVersion(
        trx,
        { entry: based.id, version, description, cancelled: false, saved_by: user.id },
        date,
        lines
      )
      return { ok: true, entry: based.id }
    }
    const { number } = await trx
      .selectFrom('books_entries')
      .select(sql<number>`coalesce(max(number), 0) + 1`.as('number'))
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
    const { id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: taxpayer, number, current_version: 1, created_by: user.id })
      .returning('id')
      .executeTakeFirstOrThrow()
    await storeVersion(trx, { entry: id, version: 1, description, cancelled: false, saved_by: user.id }, date, lines)
    return { ok: true, entry: id }
  })
}

/** Stores a version that copies the current one and is marked cancelled. Cancelling twice changes nothing. */
export async function cancelEntry(taxpayer: string, entry: string, opened: number): Promise<Saved> {
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  if (!(await can('books.entry.delete', { taxpayer }))) return refused('denied')
  const based = await visibleEntry(taxpayer, entry)
  if (!based) return refused('denied')
  const postable = new Set((await postableAccounts(taxpayer)).map(({ id }) => id))
  if (!(await accountsOn(entry, based.version)).every((id) => postable.has(id))) return refused('denied')

  return db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const current = await currentOf(trx, entry)
    if (current.cancelled) return { ok: true, entry }
    if (current.version !== based.version || current.version !== opened) return refused('entry.stale')
    const { description, date } = current
    const version = current.version + 1
    const lines = await currentLinesOf(trx, current.id)
    await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', entry).execute()
    await storeVersion(trx, { entry, version, description, cancelled: true, saved_by: user.id }, date, lines)
    return { ok: true, entry }
  })
}
````

File `src/modules/books/test-support.ts`:

````ts
// Only for tests, like the one of `access`, which stands in for Next.js.
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { createTranslator } from 'next-intl'
import { saveEntry, type EntryFields, type LineFields } from './entries'
import { openBooks } from './ledger'

/** For `vi.mock('next-intl/server', …)`: outside a server component next-intl exports stand-ins that throw. */
export const getLocale = async () => 'en'
export const getTranslations = async (namespace?: string) =>
  createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace })

/** A household with a keeper, who is signed in, two more users, and a taxpayer with open books in rupiah. */
export async function openBooksOfKeeper() {
  await resetDatabase()
  newBrowser()
  const household = await addHousehold()
  const keeper = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  const owner = await addUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  const other = await addUser(household, { username: 'wati', display_name: 'Wati Contoh' })
  const taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
  await signInAs(keeper)
  await openBooks(taxpayer, 'IDR')
  return { household, keeper, owner, other, taxpayer }
}

/** The id of an account by its code. */
export async function accountId(taxpayer: string, code: string) {
  const found = db
    .selectFrom('books_accounts')
    .select('id')
    .where('taxpayer_id', '=', taxpayer)
    .where('code', '=', code)
  return (await found.executeTakeFirstOrThrow()).id
}

/** A cash account that is the owner's own and private, stored without asking. */
export async function addPrivateCash(taxpayer: string, owner_user_id: string, code = '1900') {
  const account = { taxpayer_id: taxpayer, code, name: 'Kas Siti', type: 'asset', flow: 'operating', is_cash: true }
  return (
    await db
      .insertInto('books_accounts')
      .values({ ...account, owner_user_id, private: true })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
}

/** The fields of an entry from lines like `['1000', 50]`: a code and a debit, or a credit when it is below zero. */
export async function fieldsOf(
  taxpayer: string,
  date: string,
  lines: [code: string, amount: number][],
  more: Partial<EntryFields> = {}
): Promise<EntryFields> {
  const typed = lines.map(async ([code, amount]): Promise<LineFields> => {
    const account = await accountId(taxpayer, code)
    return { account, debit: amount > 0 ? `${amount}` : '', credit: amount < 0 ? `${-amount}` : '', memo: '' }
  })
  return { taxpayer, date, description: 'Contoh', lines: await Promise.all(typed), ...more }
}

/** Saves an entry as the signed-in user and returns its id. */
export async function enter(...fields: Parameters<typeof fieldsOf>) {
  const saved = await saveEntry(await fieldsOf(...fields))
  if (!saved.ok) throw new Error(saved.error)
  return saved.entry
}
````

File `src/modules/books/schema.test.ts`:

````ts
import { db } from '@/db/client'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { addPrivateCash, enter, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let taxpayer: string
let keeper: string

beforeEach(async () => {
  ;({ taxpayer, keeper } = await openBooksOfKeeper())
})

test.each([
  ['a version', sql`update books_entry_versions set description = 'x'`],
  ['a version', sql`delete from books_entry_versions`],
  ['a line', sql`update books_lines set memo = 'x'`],
  ['a line', sql`delete from books_lines`],
])('%s is never changed or deleted', async (_, statement) => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await expect(statement.execute(db)).rejects.toThrow('is never changed or deleted')
})

test('a line has one amount above zero, on one side', async () => {
  const account_id = await addPrivateCash(taxpayer, keeper)
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  const { id: version_id } = await db.selectFrom('books_entry_versions').select('id').executeTakeFirstOrThrow()
  for (const [debit, credit] of [
    [0, 0],
    [1, 1],
    [-1, 0],
    [2, -1],
  ])
    await expect(
      db.insertInto('books_lines').values({ version_id, position: 9, account_id, debit, credit }).execute()
    ).rejects.toThrow('"books_lines_one_side"')
})

test('only an asset is cash, only cash has an owner, and only cash is private', async () => {
  const account = { taxpayer_id: taxpayer, code: 'X', name: 'Contoh', type: 'asset', flow: 'operating' }
  const add = (more: object) =>
    db
      .insertInto('books_accounts')
      .values({ ...account, ...more })
      .execute()
  await expect(add({ type: 'liability', is_cash: true, owner_user_id: keeper })).rejects.toThrow('cash_is_asset')
  await expect(add({ is_cash: true })).rejects.toThrow('cash_has_owner')
  await expect(add({ owner_user_id: keeper })).rejects.toThrow('cash_has_owner')
  await expect(add({ private: true })).rejects.toThrow('private_is_cash')
  await expect(add({ code: '1000' })).rejects.toThrow('code_once')
})
````

File `src/modules/books/ledger.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { addAccount } from './accounts'
import { cancelEntry, saveEntry } from './entries'
import { booksOf, booksToEnter, openBooks } from './ledger'
import { addPrivateCash, enter } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let member: string
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  keeper = await addUser(household)
  member = await addUser(household)
  taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
  await signInAs(keeper)
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const give = (actions: string[], to_user_id = member) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)
const ledgers = () => db.selectFrom('books_ledgers').select(['taxpayer_id', 'currency', 'opened_by']).execute()
const accounts = () =>
  db
    .selectFrom('books_accounts')
    .select(['code', 'name', 'type', 'is_cash', 'flow', 'owner_user_id', 'private'])
    .orderBy('code')
    .execute()

test('opens the books with the twelve accounts, named in the language of the moment', async () => {
  expect(await booksOf(taxpayer)).toMatchObject({ currency: null, suggestedCurrency: 'IDR', zone: 'Asia/Jakarta' })
  expect(await openBooks(taxpayer, ' idr ')).toEqual(ok)
  expect(await ledgers()).toEqual([{ taxpayer_id: taxpayer, currency: 'IDR', opened_by: keeper }])
  const cash = { type: 'asset', is_cash: true, flow: 'operating', owner_user_id: keeper, private: false }
  const plain = { is_cash: false, owner_user_id: null, private: false }
  expect(await accounts()).toEqual([
    { code: '1000', name: 'Cash', ...cash },
    { code: '1100', name: 'Bank', ...cash },
    { code: '1200', name: 'Receivables', type: 'asset', flow: 'operating', ...plain },
    { code: '1500', name: 'Fixed assets', type: 'asset', flow: 'investing', ...plain },
    { code: '1600', name: 'Investments', type: 'asset', flow: 'investing', ...plain },
    { code: '2000', name: 'Payables', type: 'liability', flow: 'operating', ...plain },
    { code: '2500', name: 'Loans', type: 'liability', flow: 'financing', ...plain },
    { code: '3000', name: 'Equity', type: 'equity', flow: 'financing', ...plain },
    { code: '4000', name: 'Income', type: 'income', flow: 'operating', ...plain },
    { code: '4100', name: 'Other income', type: 'income', flow: 'operating', ...plain },
    { code: '5000', name: 'Expenses', type: 'expense', flow: 'operating', ...plain },
    { code: '5100', name: 'Taxes', type: 'expense', flow: 'operating', ...plain },
  ])
})

test('opening twice changes nothing, also at once', async () => {
  expect(await Promise.all([openBooks(taxpayer, 'IDR'), openBooks(taxpayer, 'IDR')])).toEqual([ok, ok])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
  expect(await ledgers()).toHaveLength(1)
  expect(await accounts()).toHaveLength(12)
})

test('another currency is taken before the first entry and refused after it', async () => {
  await openBooks(taxpayer, 'IDR')
  expect(await openBooks(taxpayer, 'AUD')).toEqual(ok)
  expect(await ledgers()).toMatchObject([{ currency: 'AUD' }])
  expect(await accounts()).toHaveLength(12)

  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  expect(await ledgers()).toMatchObject([{ currency: 'AUD' }])
})

test('an unknown currency, and a user who may not, open nothing', async () => {
  for (const currency of ['', 'XYZ', 'RUPIAH'])
    expect(await openBooks(taxpayer, currency)).toEqual(refused('open.currencyInvalid'))
  expect(await openBooks('x', 'IDR')).toEqual(refused('denied'))
  expect(await openBooks(randomUUID(), 'IDR')).toEqual(refused('denied'))
  await signInAs(member)
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  await give(['access.taxpayer.view'])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  expect(await ledgers()).toEqual([])
})

test('a bookkeeper who opens the books does not become the owner of the cash accounts', async () => {
  await give(['books.ledger.open'])
  await signInAs(member)
  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
  expect(await ledgers()).toMatchObject([{ opened_by: member }])
  const owners = (await accounts()).filter(({ is_cash }) => is_cash).map(({ owner_user_id }) => owner_user_id)
  expect(owners).toEqual([keeper, keeper])
})

test('while the books are not open nothing is stored, and who may not enter hears no more than that', async () => {
  const account = { code: '1300', name: 'Contoh', flow: 'operating', type: 'asset', isCash: false, owner: '' }
  const entry = { taxpayer, date: '2026-03-01', description: 'Contoh', lines: [] }
  const answers = async () => [
    await addAccount(taxpayer, account),
    await saveEntry(entry),
    await cancelEntry(taxpayer, randomUUID(), 1),
  ]
  expect(await answers()).toEqual(Array(3).fill(refused('notOpened')))
  await signInAs(member)
  expect(await answers()).toEqual(Array(3).fill(refused('denied')))
  expect(await accounts()).toEqual([])
})

test('lists the taxpayers whose books the user may open, wherever they are', async () => {
  const elsewhere = await addHousehold()
  const stranger = await addUser(elsewhere)
  const theirs = await addTaxpayerOf(stranger, elsewhere, 'Bengkel Contoh')
  await addTaxpayerOf(stranger, elsewhere, 'Rahasia Contoh')
  await openBooks(taxpayer, 'IDR')
  const names = async () => (await booksToEnter()).map(({ name }) => name)
  expect(await names()).toEqual(['Toko Contoh'])

  await signInAs(member)
  expect(await names()).toEqual([])
  // Under the taxpayer of another household, with one action that opens it.
  await addGrant({ to_user_id: member, given_by: stranger, taxpayer_id: theirs }, ['books.report.view'])
  await addPrivateCash(taxpayer, member)
  expect(await names()).toEqual(['Bengkel Contoh', 'Toko Contoh'])
  expect(await booksOf(theirs)).toMatchObject({ household: 'Rumah Contoh', currency: null })
  expect(await booksOf('x')).toBeNull()

  await signInAs(stranger)
  expect(await names()).toEqual(['Bengkel Contoh', 'Rahasia Contoh'])
})
````

File `src/modules/books/accounts.test.ts`:

````ts
import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  accountOf,
  addAccount,
  changeAccount,
  ledgerOf,
  removeAccount,
  setPrivate,
  storedAccount,
  unarchiveAccount,
} from './accounts'
import { cancelEntry, saveEntry } from './entries'
import { openBooks } from './ledger'
import { accountId, addPrivateCash, enter, fieldsOf, openBooksOfKeeper } from './test-support'
import { resourceOf } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const BOOKKEEPING = [
  'books.account.create',
  'books.account.edit',
  'books.account.post',
  'books.account.view',
  'books.entry.create',
  'books.entry.edit',
  'books.entry.view',
  'books.report.view',
]

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
const fresh = { code: '1300', name: 'Piutang Lain', flow: 'operating', type: 'asset', isCash: false, owner: '' }
const add = (more: Partial<typeof fresh> = {}) => addAccount(taxpayer, { ...fresh, ...more })
const stored = async (code: string) => storedAccount(taxpayer, await accountId(taxpayer, code))

test('adds an account, trimmed', async () => {
  expect(await add({ code: ' 1300 ', name: ' Piutang Lain ' })).toEqual(ok)
  expect(await stored('1300')).toMatchObject({ name: 'Piutang Lain', type: 'asset', is_cash: false, flow: 'operating' })
  expect(await add({ code: 'A.1-b', type: 'liability', isCash: true, flow: 'financing' })).toEqual(ok)
  expect(await stored('A.1-b')).toMatchObject({ type: 'liability', is_cash: false, owner_user_id: null })
})

test('refuses a code or a name that breaks its rule, a code in use, and what the form does not offer', async () => {
  for (const code of ['', '  ', '12345678901', 'a b', 'é'])
    expect(await add({ code })).toEqual(refused('accounts.invalid'))
  for (const name of ['', '   ', 'x'.repeat(101)]) expect(await add({ name })).toEqual(refused('accounts.invalid'))
  expect(await add({ code: '1000' })).toEqual(refused('accounts.codeTaken'))
  expect(await add({ type: 'cash' })).toEqual(refused('denied'))
  expect(await add({ flow: 'other' })).toEqual(refused('denied'))
  expect(await add({ isCash: true, owner })).toEqual(refused('denied'))

  const id = await accountId(taxpayer, '1200')
  const change = (more: object) => changeAccount(taxpayer, id, { code: '1200', name: 'A', flow: 'operating', ...more })
  expect(await change({ code: '1000' })).toEqual(refused('accounts.codeTaken'))
  expect(await change({ name: ' ' })).toEqual(refused('accounts.invalid'))
  expect(await change({ flow: 'other' })).toEqual(refused('denied'))
  expect(await stored('1200')).toMatchObject({ name: 'Receivables' })
  expect(await db.selectFrom('books_accounts').select('id').execute()).toHaveLength(12)
})

test("a cash account is the keeper's or, from the start private, the adder's", async () => {
  await give(other, BOOKKEEPING)
  await signInAs(other)
  expect(await add({ code: '1101', isCash: true })).toEqual(ok)
  expect(await stored('1101')).toMatchObject({ is_cash: true, owner_user_id: keeper, private: false })
  expect(await add({ code: '1102', isCash: true, owner: other })).toEqual(ok)
  expect(await stored('1102')).toMatchObject({ owner_user_id: other, private: true })
  expect(await add({ code: '1103', isCash: true, owner })).toEqual(refused('denied'))
})

test('changes code, name and group, and never the group of a cash account', async () => {
  const id = await accountId(taxpayer, '1200')
  expect(await changeAccount(taxpayer, id, { code: '1250', name: ' Tagihan ', flow: 'investing' })).toEqual(ok)
  expect(await stored('1250')).toMatchObject({ id, name: 'Tagihan', flow: 'investing' })
  const cash = await accountId(taxpayer, '1000')
  expect(await changeAccount(taxpayer, cash, { code: '1000', name: 'Kas', flow: 'financing' })).toEqual(ok)
  expect(await stored('1000')).toMatchObject({ name: 'Kas', flow: 'operating' })
})

test('without the permission, or under another taxpayer, nothing changes', async () => {
  const id = await accountId(taxpayer, '1200')
  const theirs = await addTaxpayerOf(other, household)
  const all = (of: string) => [
    changeAccount(of, id, { code: '1', name: 'A', flow: 'operating' }),
    setPrivate(of, id, true),
    removeAccount(of, id),
    unarchiveAccount(of, id),
  ]
  await signInAs(other)
  await openBooks(theirs, 'IDR')
  for (const of of [taxpayer, theirs]) expect(await Promise.all(all(of))).toEqual(Array(4).fill(refused('denied')))
  await give(other, ['books.account.view'])
  expect(await Promise.all(all(taxpayer))).toEqual(Array(4).fill(refused('denied')))
  expect(await add()).toEqual(refused('denied'))
  expect(await stored('1200')).toMatchObject({ name: 'Receivables', archived_at: null })
})

test('an account without lines is deleted with the grants on it, one with a line is archived and used again', async () => {
  const id = await accountId(taxpayer, '1200')
  await give(other, ['books.account.view'], id)
  expect(await removeAccount(taxpayer, id)).toEqual(ok)
  expect(await storedAccount(taxpayer, id)).toBeNull()
  expect(await db.selectFrom('access_grants').select('id').execute()).toEqual([])
  expect(await db.selectFrom('access_events').select('kind').execute()).toEqual([{ kind: 'grants_removed' }])

  const entry = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  // A line of an older version keeps the account too.
  const elsewhere: [string, number][] = [
    ['1000', 5],
    ['4100', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-01', elsewhere, { entry, version: 1 }))
  const income = await accountId(taxpayer, '4000')
  expect(await removeAccount(taxpayer, income)).toEqual(ok)
  expect((await stored('4000'))!.archived_at).not.toBeNull()
  expect(await unarchiveAccount(taxpayer, income)).toEqual(ok)
  expect((await stored('4000'))!.archived_at).toBeNull()
})

test('only the owner of a cash account says whether it is private', async () => {
  const bank = await accountId(taxpayer, '1100')
  const theirs = await addPrivateCash(taxpayer, owner)
  expect(await setPrivate(taxpayer, bank, true)).toEqual(ok)
  expect(await stored('1100')).toMatchObject({ private: true })
  expect(await setPrivate(taxpayer, theirs, false)).toEqual(refused('denied'))
  expect(await setPrivate(taxpayer, await accountId(taxpayer, '1200'), true)).toEqual(refused('denied'))
  await give(owner, [...BOOKKEEPING, 'books.account.delete'])
  await signInAs(owner)
  expect(await setPrivate(taxpayer, bank, false)).toEqual(refused('denied'))
  expect(await setPrivate(taxpayer, theirs, false)).toEqual(ok)
})

test("the keeper's bookkeeping does not open another's cash account until its owner does", async () => {
  const theirs = await addPrivateCash(taxpayer, owner)
  await give(other, BOOKKEEPING)
  const answers = async () => {
    const account = (await storedAccount(taxpayer, theirs))!
    return [(await accountOf(taxpayer, theirs)) !== null, await can('books.account.post', resourceOf(account))]
  }
  await signInAs(other)
  expect(await answers()).toEqual([false, false])

  const grant = await give(other, ['books.account.view', 'books.account.post'], theirs, owner)
  expect(await answers()).toEqual([true, true])
  await db.deleteFrom('access_grants').where('id', '=', grant).execute()
  expect(await answers()).toEqual([false, false])
  await signInAs(owner)
  await setPrivate(taxpayer, theirs, false)
  await signInAs(other)
  expect(await answers()).toEqual([true, true])
})

test('the ledger runs its balance over everything before, on the side of the type', async () => {
  const at = (date: string, amount: number) =>
    enter(taxpayer, date, [
      ['1000', amount],
      ['4000', -amount],
    ])
  await at('2026-03-02', 20)
  await at('2026-03-01', 10)
  await at('2026-03-03', 40)
  await at('2026-03-03', 80)
  await cancelEntry(taxpayer, await at('2026-03-01', 99), 1)

  const ledger = async (code: string, period = {}, page = 1) => {
    const { lines, more } = await ledgerOf((await stored(code))!, period, page)
    return { more, lines: lines.map(({ date, number, balance }) => [date, number, balance]) }
  }
  const all = [
    ['2026-03-01', 2, '10.00'],
    ['2026-03-02', 1, '30.00'],
    ['2026-03-03', 3, '70.00'],
    ['2026-03-03', 4, '150.00'],
  ]
  expect(await ledger('1000')).toEqual({ more: false, lines: all })
  expect(await ledger('4000')).toEqual({ more: false, lines: all })
  expect(await ledger('1000', { from: '2026-03-02', to: '2026-03-02' })).toEqual({ more: false, lines: [all[1]] })
  expect(await ledger('1000', {}, 2)).toEqual({ more: false, lines: [] })
  expect(await ledger('1100')).toEqual({ more: false, lines: [] })
})

test('the ledger has 100 lines to a page, and the balance goes on over the pages', async () => {
  for (let one = 0; one < 2; one++) {
    const lines = Array.from({ length: 51 }, (): [string, number] => ['1000', 1])
    await enter(taxpayer, '2026-03-01', [...lines, ['4000', -51]])
  }
  const cash = (await stored('1000'))!
  const first = await ledgerOf(cash, {}, 1)
  expect([first.lines.length, first.more, first.lines[99].balance]).toEqual([100, true, '100.00'])
  const second = await ledgerOf(cash, {}, 2)
  expect([second.more, second.lines.map(({ balance }) => balance)]).toEqual([false, ['101.00', '102.00']])
})

test('an id that is none finds nothing', async () => {
  for (const id of ['x', '', randomUUID()]) {
    expect(await accountOf(taxpayer, id)).toBeNull()
    expect(await removeAccount(taxpayer, id)).toEqual(refused('denied'))
  }
})
````

File `src/modules/books/entries.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { removeAccount } from './accounts'
import { cancelEntry, entryOf, journalOf, saveEntry, type EntryFields } from './entries'
import { openBooks } from './ledger'
import { accountId, addPrivateCash, enter, fieldsOf, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

const refused = (error: string) => ({ ok: false, error })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
type Lines = [string, number][]
const sale = (amount = 5): Lines => [
  ['1000', amount],
  ['4000', -amount],
]
const save = async (more: Partial<EntryFields> = {}, lines = sale()) =>
  saveEntry(await fieldsOf(taxpayer, '2026-03-01', lines, more))
const versions = () =>
  db
    .selectFrom('books_entry_versions as v')
    .innerJoin('books_entries as e', 'e.id', 'entry_id')
    .select(['number', 'version', 'current_version as current', 'description', 'cancelled', 'saved_by'])
    .select(sql<string>`(select sum(debit) from books_lines where version_id = v.id)`.as('total'))
    .orderBy('number')
    .orderBy('version')
    .execute()

test('a new entry gets the next number, its texts trimmed and an empty memo as none', async () => {
  const fields = await fieldsOf(taxpayer, '2026-03-01', sale(), { description: ' Penjualan ' })
  fields.lines[0] = { ...fields.lines[0], debit: ' 1500000,5 ', memo: ' tunai ' }
  fields.lines[1] = { ...fields.lines[1], credit: '1500000.50', memo: '   ' }
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  await save()

  expect(await versions()).toEqual([
    {
      number: 1,
      version: 1,
      current: 1,
      description: 'Penjualan',
      cancelled: false,
      saved_by: keeper,
      total: '1500000.50',
    },
    { number: 2, version: 1, current: 1, description: 'Contoh', cancelled: false, saved_by: keeper, total: '5.00' },
  ])
  const lines = await db
    .selectFrom('books_lines')
    .select(['position', 'debit', 'credit', 'memo'])
    .where('debit', '<>', '5')
    .where('credit', '<>', '5')
    .orderBy('position')
    .execute()
  expect(lines).toEqual([
    { position: 0, debit: '1500000.50', credit: '0.00', memo: 'tunai' },
    { position: 1, debit: '0.00', credit: '1500000.50', memo: null },
  ])
})

test('each taxpayer has numbers of their own', async () => {
  await save()
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  await enter(second, '2026-03-01', sale())
  expect((await versions()).map(({ number }) => number)).toEqual([1, 1])
})

test('every rule of the form is refused with its own text, and nothing is stored', async () => {
  const good = await fieldsOf(taxpayer, '2026-03-01', sale())
  const [debit, credit] = good.lines
  const refusal = async (more: Partial<EntryFields>) => {
    const answer = await saveEntry({ ...good, ...more })
    return answer.ok ? 'saved' : answer.error
  }
  for (const date of ['', '2026-02-30', '1 March']) expect(await refusal({ date })).toBe('entry.dateInvalid')
  for (const description of ['', '   ', 'x'.repeat(501)])
    expect(await refusal({ description })).toBe('entry.descriptionLength')
  expect(await refusal({ lines: [debit] })).toBe('entry.lineCount')
  expect(await refusal({ lines: Array(101).fill(debit) })).toBe('entry.lineCount')
  for (const wrong of [{ account: '' }, { debit: '' }, { credit: '5' }])
    expect(await refusal({ lines: [{ ...debit, ...wrong }, credit] })).toBe('entry.lineInvalid')
  for (const wrong of ['0', '-5', '1.500.000', '1,500.00', '5.001', 'lima', '10000000000000'])
    expect(await refusal({ lines: [{ ...debit, debit: wrong }, credit] })).toBe('entry.amountInvalid')
  expect(await refusal({ lines: [{ ...debit, debit: '5.01' }, credit] })).toBe('entry.unbalanced')
  expect(await refusal({ lines: [{ ...debit, memo: 'x'.repeat(201) }, credit] })).toBe('entry.memoLength')
  expect(await versions()).toEqual([])
})

test('an entry needs the permission, and accounts of this taxpayer that the user may post to', async () => {
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  const elsewhere = await accountId(second, '1000')
  const theirs = await addPrivateCash(taxpayer, owner)
  const good = await fieldsOf(taxpayer, '2026-03-01', sale())
  for (const account of [elsewhere, theirs, randomUUID(), 'x'])
    expect(await saveEntry({ ...good, lines: [{ ...good.lines[0], account }, good.lines[1]] })).toEqual(
      refused('denied')
    )

  await give(other, ['books.entry.create', 'books.account.view'])
  await signInAs(other)
  expect(await saveEntry(good)).toEqual(refused('denied'))
  await give(other, ['books.account.post'])
  expect(await saveEntry(good)).toMatchObject({ ok: true })
  expect(await versions()).toMatchObject([{ saved_by: other }])
})

test('a change adds a version and leaves the one before it untouched', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  expect(await save({ entry, version: 1, description: 'Diubah' }, sale(7))).toEqual({ ok: true, entry })
  expect(await versions()).toMatchObject([
    { number: 1, version: 1, current: 2, description: 'Contoh', total: '5.00' },
    { number: 1, version: 2, current: 2, description: 'Diubah', total: '7.00' },
  ])
})

test('a change of what somebody else changed is refused, also at once', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  await save({ entry, version: 1 }, sale(7))
  for (const version of [1, 3, NaN, undefined]) expect(await save({ entry, version })).toEqual(refused('entry.stale'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('entry.stale'))

  const both = await Promise.all([save({ entry, version: 2 }), save({ entry, version: 2 })])
  expect(both.map(({ ok }) => ok).sort()).toEqual([false, true])
  expect(both).toContainEqual(refused('entry.stale'))
  expect(await versions()).toHaveLength(3)
})

test('cancels, does nothing the second time, and restores by saving again', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual({ ok: true, entry })
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual({ ok: true, entry })
  expect(await cancelEntry(taxpayer, entry, 2)).toEqual({ ok: true, entry })
  expect(await versions()).toMatchObject([
    { version: 1, current: 2, cancelled: false },
    { version: 2, current: 2, cancelled: true, description: 'Contoh', total: '5.00' },
  ])
  expect(await save({ entry, version: 2 })).toEqual({ ok: true, entry })
  expect((await versions())[2]).toMatchObject({ version: 3, current: 3, cancelled: false })
})

test('nobody takes a line off an account they may not post to', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  // Every other account, but not the bank.
  await give(other, ['books.entry.edit', 'books.entry.delete', 'books.entry.view', 'books.account.view'])
  for (const code of ['4000', '1100']) await give(other, ['books.account.post'], await accountId(taxpayer, code))
  await signInAs(other)
  const moved: Lines = [
    ['1100', 5],
    ['4000', -5],
  ]
  expect(await save({ entry, version: 1 }, moved)).toEqual(refused('denied'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: false, mayCancel: false })
  await give(other, ['books.account.post'], await accountId(taxpayer, '1000'))
  expect(await entryOf(taxpayer, entry)).toMatchObject({ mayEdit: true, mayCancel: true })
  expect(await save({ entry, version: 1 }, moved)).toEqual({ ok: true, entry })
})

test('changing and cancelling need their own permissions', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  await give(other, ['books.entry.create', 'books.entry.view', 'books.account.view', 'books.account.post'])
  await signInAs(other)
  expect(await save({ entry, version: 1 })).toEqual(refused('denied'))
  expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
  expect(await versions()).toHaveLength(1)
})

test('an entry of another taxpayer, or one that is hidden, cannot be changed or cancelled', async () => {
  const second = await addTaxpayerOf(keeper, household)
  await openBooks(second, 'IDR')
  const elsewhere = await enter(second, '2026-03-01', sale())
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  const hidden = await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  await signInAs(keeper)
  for (const entry of [elsewhere, hidden, randomUUID(), 'x', '']) {
    expect(await save({ entry, version: 1 })).toEqual(refused('denied'))
    expect(await cancelEntry(taxpayer, entry, 1)).toEqual(refused('denied'))
    expect(await entryOf(taxpayer, entry)).toBeNull()
  }
})

test('an archived account stays on the entry that has it and goes on no other', async () => {
  const entry = await enter(taxpayer, '2026-03-01', sale())
  const without = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4100', -5],
  ])
  await removeAccount(taxpayer, await accountId(taxpayer, '4000'))
  expect(await save()).toEqual(refused('account.archived'))
  expect(await save({ entry: without, version: 1 })).toEqual(refused('account.archived'))
  expect(await save({ entry, version: 1 }, sale(6))).toMatchObject({ ok: true })
  expect(await cancelEntry(taxpayer, entry, 2)).toMatchObject({ ok: true })
  expect(await save({ entry, version: 3 })).toMatchObject({ ok: true })
})

test('the journal is newest first, narrowed by dates, 50 to a page, for whoever may see entries', async () => {
  const days = ['2026-03-01', '2026-03-03', '2026-03-02', '2026-03-03']
  for (const date of days) await enter(taxpayer, date, sale())
  const journal = async (period = {}, page = 1) => {
    const { entries, more } = await journalOf(taxpayer, period, page)
    return { numbers: entries.map(({ number }) => number), more }
  }
  expect(await journal()).toEqual({ numbers: [4, 2, 3, 1], more: false })
  expect(await journal({ from: '2026-03-02' })).toEqual({ numbers: [4, 2, 3], more: false })
  expect(await journal({ from: '2026-03-02', to: '2026-03-02' })).toEqual({ numbers: [3], more: false })

  for (let one = 0; one < 47; one++) await enter(taxpayer, '2026-01-01', sale())
  const first = await journal()
  expect([first.numbers.length, first.more]).toEqual([50, true])
  expect(await journal({}, 2)).toEqual({ numbers: [5], more: false })

  await give(other, ['books.report.view', 'books.account.view'])
  await signInAs(other)
  expect(await journal()).toEqual({ numbers: [], more: false })
})
````

File `src/modules/books/lock.test.ts`:

````ts
import type { DB } from '@/db/types'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { beforeEach, expect, test, vi } from 'vitest'
import { addAccount, removeAccount } from './accounts'
import { saveEntry } from './entries'
import { openBooks } from './ledger'
import { accountId, fieldsOf, openBooksOfKeeper } from './test-support'

// Two connections: a permission asked while the books are locked would wait for one that never comes free.
vi.mock('@/db/client', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
  return { db: new Kysely<DB>({ dialect: new PostgresDialect({ pool }) }) }
})
vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

// A connection that never comes free shows as a timeout, so it is not waited for long.
vi.setConfig({ testTimeout: 10_000, hookTimeout: 10_000 })

let taxpayer: string

beforeEach(async () => {
  ;({ taxpayer } = await openBooksOfKeeper())
})

const sale = (code = '4000') =>
  fieldsOf(taxpayer, '2026-03-01', [
    ['1000', 5],
    [code, -5],
  ])
const { db } = await import('@/db/client')
const numbers = async () =>
  (await db.selectFrom('books_entries').select('number').orderBy('number').execute()).map(({ number }) => number)

test('ten entries saved at once are all stored, each with its own number', async () => {
  const fields = await sale()
  const answers = await Promise.all(Array.from({ length: 10 }, () => saveEntry(fields)))
  expect(answers.every(({ ok }) => ok)).toBe(true)
  expect(await numbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('an account removed while entries are saved on it is archived, or the entries are refused', async () => {
  const [fields, id] = [await sale('4100'), await accountId(taxpayer, '4100')]
  const [removed, ...saved] = await Promise.all([
    removeAccount(taxpayer, id),
    ...Array.from({ length: 6 }, () => saveEntry(fields)),
  ])
  expect(removed).toEqual({ ok: true })
  const stored = saved.filter(({ ok }) => ok).length
  for (const answer of saved) if (!answer.ok) expect(['denied', 'account.archived']).toContain(answer.error)
  expect(await numbers()).toHaveLength(stored)
  const left = await db.selectFrom('books_accounts').select('archived_at').where('id', '=', id).execute()
  if (stored > 0) expect(left[0].archived_at).not.toBeNull()
  else expect(left).toEqual([])
})

test('a currency corrected together with the first entry is made before it, or refused', async () => {
  const fields = await sale()
  const [opened, saved] = await Promise.all([openBooks(taxpayer, 'AUD'), saveEntry(fields)])
  expect(saved.ok).toBe(true)
  const { currency } = await db.selectFrom('books_ledgers').select('currency').executeTakeFirstOrThrow()
  expect([opened, currency]).toEqual(opened.ok ? [{ ok: true }, 'AUD'] : [{ ok: false, error: 'denied' }, 'IDR'])
})

test('two accounts added at once with one code: one is told that it is used', async () => {
  const account = { code: '1300', name: 'Contoh', flow: 'operating', type: 'asset', isCash: false, owner: '' }
  const answers = await Promise.all([addAccount(taxpayer, account), addAccount(taxpayer, account)])
  expect(answers).toContainEqual({ ok: true })
  expect(answers).toContainEqual({ ok: false, error: 'accounts.codeTaken' })
})
````

### Task 4: The three reports and the combined view

**Files:**
- Create: `src/modules/books/reports.ts`
- Test: `src/modules/books/reports.test.ts`
- Test: `src/modules/books/visible.test.ts`

**Interfaces:**
- Depends: 1, 3
- Model: standard
- Consumes: `money.ts`, `today.ts` and `standard-chart.ts` of Task 1; `booksOf`, `currentEntries`, `isVisible`, `viewableAccounts`, `hiddenCount`, `mayEnter`, `ledgerOf`, `entryOf`, `journalOf`, `openBooks`, `saveEntry`, `cancelEntry`, `storedAccount` and `test-support.ts` of Task 3.
- Produces: `reports`, `isReport`, `reportTitle`, `reportDates(address, zone)`, `balanceSheet(taxpayer, asOf)`, `profitLoss(taxpayer, period)`, `cashFlow(taxpayer, period)`, each null for a user without `books.report.view`, `hiddenFrom(report, taxpayer, dates)`, `ownZone()`, `combined(report, dates)`, types `Report`, `ReportDates`, `Section`.

- [ ] **Step 1: Take over the tests and see them fail**

`npm ci` when there is no `node_modules`. `python3 <take.py> <brief> src/modules/books/reports.test.ts src/modules/books/visible.test.ts`

Run: `npm test -- src/modules/books/reports.test.ts src/modules/books/visible.test.ts`
Expected: both fail because `./reports` is missing.

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief> src/modules/books/reports.ts`, then run the command of step 1. Expected: all pass. Work out by hand one figure of each report in `reports.test.ts` and say in the report that it agrees.

- [ ] **Step 3: Types and lint**

Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "feat: balance sheet, profit and loss, cash flow and the combined view (#5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

Commit first. Then make each break listed below, run its test, quote the failing test and its assertion in one or two lines of the report, and put the file back. After the last one `git status --short` is empty. Three of them are in files of Task 3: change them only for the break.


**The breaks of this task**, after its commit, one at a time, each put back with `git checkout -- <file>`:

- `src/modules/books/visible.ts`: replace ``'books.entry.edit',`` by nothing; run `npm test -- src/modules/books/visible.test.ts`
- `src/modules/books/reports.ts`: replace ``.where(isVisible(accounts))`` by nothing; run `npm test -- src/modules/books/visible.test.ts src/modules/books/reports.test.ts`
- `src/modules/books/reports.ts`: replace ``hiddenCount({ taxpayer, to, cashOnly: true })`` by ``hiddenCount({ taxpayer, from, to, cashOnly: true })``; run `npm test -- src/modules/books/visible.test.ts`
- `src/modules/books/visible.ts`: replace ``if (cashOnly)`` by ``if (!cashOnly && cashOnly)``; run `npm test -- src/modules/books/visible.test.ts`
- `src/modules/books/entries.ts`: replace ``its.every(({ account }) => viewable.has(account))`` by ``true``; run `npm test -- src/modules/books/visible.test.ts`
- `src/modules/books/reports.ts`: replace ``.where('v.cancelled', '=', false)`` by nothing; run `npm test -- src/modules/books/reports.test.ts`
- `src/modules/books/reports.ts`: replace ``sumOf([equity.total, resultSoFar])`` by ``equity.total``; run `npm test -- src/modules/books/reports.test.ts`
- `src/modules/books/reports.ts`: replace ``'v.entry_date', '<', sql<Date>`${before}`` by ``'v.entry_date', '<=', sql<Date>`${before}``; run `npm test -- src/modules/books/reports.test.ts`
- `src/modules/books/reports.ts`: replace ``{ from, to, withCash: true }`` by ``{ from, to }``; run `npm test -- src/modules/books/reports.test.ts`
- `src/modules/books/reports.ts`: replace ``if (!(await can('books.report.view', { taxpayer: id }))) continue`` by nothing; run `npm test -- src/modules/books/reports.test.ts`

**The code of this task:**

File `src/modules/books/reports.ts`:

````ts
import { db } from '@/db/client'
import { can, requireUser } from '@/modules/access/check'
import { sql } from 'kysely'
import 'server-only'
import { booksOf } from './ledger'
import { fromHundredths, sumOf, toHundredths } from './money'
import { flows, type AccountType, type Flow } from './standard-chart'
import { isDay, periodOf, settingsOf, today, yearOf, type Period } from './today'
import { currentEntries, hiddenCount, isVisible, viewableAccounts, type Account } from './visible'

export const reports = ['balance-sheet', 'profit-loss', 'cash-flow'] as const
export type Report = (typeof reports)[number]
export const isReport = (text: unknown): text is Report => reports.some((report) => report === text)

/** The screen text `books.report` of each report's name. */
export const reportTitle = {
  'balance-sheet': 'balanceSheet',
  'profit-loss': 'profitLoss',
  'cash-flow': 'cashFlow',
} as const

/** The dates of a report: `asOf` alone for the balance sheet, else `from` and `to`. */
export type ReportDates = { asOf: string; from: string; to: string }

/** What an address asks for. A date that is missing or wrong takes its default: today, or the current year. */
export function reportDates(address: { asOf?: unknown; from?: unknown; to?: unknown }, zone: string): ReportDates {
  const day = today(zone)
  const { from, to } = periodOf(address, yearOf(day))
  return { asOf: isDay(address.asOf) ? address.asOf : day, from, to }
}

type Row = { account: Account; amount: string }
export type Section<Of> = { of: Of; rows: Row[]; total: string }

const minus = (one: string, other: string) => fromHundredths(toHundredths(one) - toHundredths(other))
const isDebitSide = (type: AccountType) => type === 'asset' || type === 'expense'

/**
 * Debits less credits of each viewable account that has a line in the period, by code: from visible entries that are
 * not cancelled. `Before` leaves out the day itself.
 */
async function movements(
  taxpayer: string,
  { from, to, before, withCash }: Period & { before?: string; withCash?: boolean }
) {
  const accounts = await viewableAccounts(taxpayer)
  let lines = currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('v.cancelled', '=', false)
    .where(isVisible(accounts))
  if (from) lines = lines.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  if (before) lines = lines.where('v.entry_date', '<', sql<Date>`${before}::date`)
  if (withCash) {
    const cash = accounts.filter(({ is_cash }) => is_cash).map(({ id }) => id)
    lines = lines.where(
      sql<boolean>`exists (select from books_lines where version_id = v.id and account_id = any(${cash}::uuid[]))`
    )
  }
  const sums = await lines
    .select(['l.account_id', sql<string>`sum(l.debit - l.credit)`.as('sum')])
    .groupBy('l.account_id')
    .execute()
  const sumOfAccount = new Map(sums.map(({ account_id, sum }) => [account_id, sum]))
  return accounts.flatMap((account) => {
    const sum = sumOfAccount.get(account.id)
    return sum === undefined ? [] : [{ account, sum }]
  })
}

type Movements = Awaited<ReturnType<typeof movements>>

/** The accounts of one type, each on its own side: an income of 5 is 5 and not -5. */
function sectionOf(type: AccountType, moved: Movements): Section<AccountType> {
  const rows = moved
    .filter(({ account }) => account.type === type)
    .map(({ account, sum }) => ({ account, amount: isDebitSide(type) ? sum : minus('0', sum) }))
  return { of: type, rows, total: sumOf(rows.map(({ amount }) => amount)) }
}

/** Income less expenses. */
const resultOf = (moved: Movements) => minus(sectionOf('income', moved).total, sectionOf('expense', moved).total)

/** The total of equity holds the result so far, so assets equal liabilities plus equity. */
export async function balanceSheet(taxpayer: string, asOf: string) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const moved = await movements(taxpayer, { to: asOf })
  const standing = moved.filter(({ sum }) => toHundredths(sum) !== BigInt(0))
  const resultSoFar = resultOf(moved)
  const equity = sectionOf('equity', standing)
  return {
    asset: sectionOf('asset', standing),
    liability: sectionOf('liability', standing),
    equity: { ...equity, total: sumOf([equity.total, resultSoFar]) },
    resultSoFar,
  }
}

export async function profitLoss(taxpayer: string, { from, to }: Period) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const moved = await movements(taxpayer, { from, to })
  return { income: sectionOf('income', moved), expense: sectionOf('expense', moved), result: resultOf(moved) }
}

/** The movements on cash accounts, grouped by what the other side of the entry was. */
export async function cashFlow(taxpayer: string, { from, to }: { from: string; to: string }) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const start = sumOf(
    (await movements(taxpayer, { before: from })).filter(({ account }) => account.is_cash).map(({ sum }) => sum)
  )
  const others = (await movements(taxpayer, { from, to, withCash: true })).filter(({ account }) => !account.is_cash)
  const groups = flows.map((flow): Section<Flow> => {
    const rows = others
      .filter(({ account }) => account.flow === flow)
      .map(({ account, sum }) => ({ account, amount: minus('0', sum) }))
    return { of: flow, rows, total: sumOf(rows.map(({ amount }) => amount)) }
  })
  const netChange = sumOf(groups.map(({ total }) => total))
  return { start, groups, netChange, end: sumOf([start, netChange]) }
}

/** What a report leaves out, counted over the time its figures rest on. */
export function hiddenFrom(report: Report, taxpayer: string, { asOf, from, to }: ReportDates) {
  if (report === 'balance-sheet') return hiddenCount({ taxpayer, to: asOf })
  if (report === 'profit-loss') return hiddenCount({ taxpayer, from, to })
  return hiddenCount({ taxpayer, to, cashOnly: true })
}

/** The combined view's figures of one taxpayer, by the key of their screen text. */
async function figuresOf(report: Report, taxpayer: string, dates: ReportDates): Promise<Record<string, string>> {
  if (report === 'balance-sheet') {
    const { asset, liability, equity, resultSoFar } = (await balanceSheet(taxpayer, dates.asOf))!
    // The result is a part of equity, so it stands before that total, as on the taxpayer's own balance sheet.
    return {
      'type.asset': asset.total,
      'type.liability': liability.total,
      'report.resultSoFar': resultSoFar,
      'type.equity': equity.total,
    }
  }
  if (report === 'profit-loss') {
    const { income, expense, result } = (await profitLoss(taxpayer, dates))!
    return { 'type.income': income.total, 'type.expense': expense.total, 'report.result': result }
  }
  const { start, groups, end } = (await cashFlow(taxpayer, dates))!
  return {
    'report.cashStart': start,
    ...Object.fromEntries(groups.map(({ of, total }) => [`flow.${of}`, total])),
    'report.cashEnd': end,
  }
}

/** The time zone of the signed-in user's own household. */
export async function ownZone() {
  const { householdId } = await requireUser()
  const { country } = await db
    .selectFrom('households')
    .select('country')
    .where('id', '=', householdId)
    .executeTakeFirstOrThrow()
  return settingsOf(country).zone
}

/** The open books of the household whose reports the signed-in user may see, side by side: one table per currency. */
export async function combined(report: Report, dates: ReportDates) {
  const { householdId } = await requireUser()
  const taxpayers = await db
    .selectFrom('taxpayers')
    .innerJoin('books_ledgers', 'taxpayer_id', 'taxpayers.id')
    .select('taxpayers.id')
    .where('household_id', '=', householdId)
    .orderBy('name')
    .orderBy('taxpayers.id')
    .execute()
  const columns = []
  for (const { id } of taxpayers) {
    if (!(await can('books.report.view', { taxpayer: id }))) continue
    const { name, currency } = (await booksOf(id))!
    const figures = await figuresOf(report, id, dates)
    columns.push({ id, name, currency: currency!, figures, hidden: await hiddenFrom(report, id, dates) })
  }
  return [...Map.groupBy(columns, ({ currency }) => currency)].map(([currency, own]) => ({
    currency,
    columns: own,
    rows: Object.keys(own[0].figures).map((key) => ({
      key,
      amounts: own.map(({ figures }) => figures[key]),
      total: sumOf(own.map(({ figures }) => figures[key])),
    })),
  }))
}
````

File `src/modules/books/reports.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { beforeEach, expect, test, vi } from 'vitest'
import { cancelEntry } from './entries'
import { openBooks } from './ledger'
import { balanceSheet, cashFlow, combined, ownZone, profitLoss, reportDates, type Section } from './reports'
import { enter, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
})

const year = { from: '2026-01-01', to: '2026-12-31' }
const rowsOf = ({ rows, total }: Section<unknown>) => ({
  rows: Object.fromEntries(rows.map(({ account, amount }) => [account.code, amount])),
  total,
})

async function inventedYear() {
  const entries: [date: string, lines: [string, number][]][] = [
    // Last year: the start of this one.
    [
      '2025-12-31',
      [
        ['1000', 1000],
        ['3000', -1000],
      ],
    ],
    [
      '2026-01-01',
      [
        ['1000', 500],
        ['4000', -500],
      ],
    ],
    [
      '2026-02-01',
      [
        ['1500', 300],
        ['1000', -300],
      ],
    ],
    [
      '2026-03-01',
      [
        ['1100', 200],
        ['2500', -200],
      ],
    ],
    // Cash and a payable on one expense.
    [
      '2026-04-01',
      [
        ['5000', 90.5],
        ['1000', -40.25],
        ['2000', -50.25],
      ],
    ],
    // Between two cash accounts.
    [
      '2026-05-01',
      [
        ['1100', 60],
        ['1000', -60],
      ],
    ],
    // No cash at all.
    [
      '2026-06-01',
      [
        ['1200', 25],
        ['4100', -25],
      ],
    ],
    [
      '2027-01-01',
      [
        ['1000', 9],
        ['4000', -9],
      ],
    ],
  ]
  for (const [date, lines] of entries) await enter(taxpayer, date, lines)
  await cancelEntry(
    taxpayer,
    await enter(taxpayer, '2026-07-01', [
      ['1000', 77],
      ['4000', -77],
    ]),
    1
  )
}

test('the balance sheet balances and shows the result so far under equity', async () => {
  await inventedYear()
  const { asset, liability, equity, resultSoFar } = (await balanceSheet(taxpayer, year.to))!
  expect(rowsOf(asset)).toEqual({
    rows: { '1000': '1099.75', '1100': '260.00', '1200': '25.00', '1500': '300.00' },
    total: '1684.75',
  })
  expect(rowsOf(liability)).toEqual({ rows: { '2000': '50.25', '2500': '200.00' }, total: '250.25' })
  expect(resultSoFar).toBe('434.50')
  expect(rowsOf(equity)).toEqual({ rows: { '3000': '1000.00' }, total: '1434.50' })
})

test('an account that stands at zero is left off the balance sheet', async () => {
  await enter(taxpayer, '2026-01-01', [
    ['1000', 5],
    ['2000', -5],
  ])
  await enter(taxpayer, '2026-01-02', [
    ['2000', 5],
    ['1100', -5],
  ])
  const { asset, liability } = (await balanceSheet(taxpayer, year.to))!
  expect(rowsOf(asset)).toEqual({ rows: { '1000': '5.00', '1100': '-5.00' }, total: '0.00' })
  expect(rowsOf(liability)).toEqual({ rows: {}, total: '0.00' })
})

test('profit and loss has the movement of the period alone', async () => {
  await inventedYear()
  const { income, expense, result } = (await profitLoss(taxpayer, year))!
  expect(rowsOf(income)).toEqual({ rows: { '4000': '500.00', '4100': '25.00' }, total: '525.00' })
  expect(rowsOf(expense)).toEqual({ rows: { '5000': '90.50' }, total: '90.50' })
  expect(result).toBe('434.50')
})

test('the cash flow groups the other side, and start plus net change is the cash at the end', async () => {
  await inventedYear()
  const { start, groups, netChange, end } = (await cashFlow(taxpayer, year))!
  expect(start).toBe('1000.00')
  expect(groups.map((group) => [group.of, rowsOf(group)])).toEqual([
    ['operating', { rows: { '2000': '50.25', '4000': '500.00', '5000': '-90.50' }, total: '459.75' }],
    ['investing', { rows: { '1500': '-300.00' }, total: '-300.00' }],
    ['financing', { rows: { '2500': '200.00' }, total: '200.00' }],
  ])
  expect(netChange).toBe('359.75')
  // What the two cash accounts hold on the balance sheet of that day: 1099.75 and 260.00.
  expect(end).toBe('1359.75')
})

test('the dates of a report have their defaults, each by itself', () => {
  const zone = 'Asia/Jakarta'
  vi.useFakeTimers({ now: new Date('2026-12-31T23:00:00Z') })
  try {
    const defaults = { asOf: '2027-01-01', from: '2027-01-01', to: '2027-12-31' }
    expect(reportDates({}, zone)).toEqual(defaults)
    expect(reportDates({ asOf: '2026-02-30', from: '2026-07-01', to: 'x' }, zone)).toEqual({
      ...defaults,
      from: '2026-07-01',
    })
    expect(reportDates({ asOf: '2020-01-01', from: '2028-01-01' }, zone)).toEqual({ ...defaults, asOf: '2020-01-01' })
  } finally {
    vi.useRealTimers()
  }
})

test('the combined view adds up one currency, and gives another its own table', async () => {
  const [warung, bengkel] = [
    await addTaxpayerOf(keeper, household, 'Warung Contoh'),
    await addTaxpayerOf(keeper, household, 'Bengkel Contoh'),
  ]
  // Open to nobody else, and not open at all.
  const hidden = await addTaxpayerOf(other, household, 'Rahasia Contoh')
  await addTaxpayerOf(keeper, household, 'Belum Contoh')
  await openBooks(warung, 'IDR')
  await openBooks(bengkel, 'AUD')
  await enter(taxpayer, '2026-03-01', [
    ['1000', 100],
    ['4000', -100],
  ])
  await enter(warung, '2026-03-01', [
    ['1000', 0.1],
    ['2500', -0.1],
  ])
  await enter(warung, '2026-03-02', [
    ['5000', 0.2],
    ['1000', -0.2],
  ])
  await enter(bengkel, '2026-03-01', [
    ['1000', 9],
    ['3000', -9],
  ])
  await signInAs(other)
  await openBooks(hidden, 'IDR')
  await enter(hidden, '2026-03-01', [
    ['1000', 1],
    ['4000', -1],
  ])
  await signInAs(keeper)

  const dates = { ...year, asOf: year.to }
  const tables = async (report: Parameters<typeof combined>[0]) =>
    (await combined(report, dates)).map(({ currency, columns, rows }) => ({
      currency,
      names: columns.map(({ name }) => name),
      rows: Object.fromEntries(rows.map(({ key, amounts, total }) => [key, [...amounts, total]])),
    }))
  expect(await tables('balance-sheet')).toEqual([
    {
      currency: 'AUD',
      names: ['Bengkel Contoh'],
      rows: {
        'type.asset': ['9.00', '9.00'],
        'type.liability': ['0.00', '0.00'],
        'report.resultSoFar': ['0.00', '0.00'],
        'type.equity': ['9.00', '9.00'],
      },
    },
    {
      currency: 'IDR',
      names: ['Toko Contoh', 'Warung Contoh'],
      rows: {
        'type.asset': ['100.00', '-0.10', '99.90'],
        'type.liability': ['0.00', '0.10', '0.10'],
        'report.resultSoFar': ['100.00', '-0.20', '99.80'],
        'type.equity': ['100.00', '-0.20', '99.80'],
      },
    },
  ])
  expect((await tables('profit-loss'))[1].rows).toEqual({
    'type.income': ['100.00', '0.00', '100.00'],
    'type.expense': ['0.00', '0.20', '0.20'],
    'report.result': ['100.00', '-0.20', '99.80'],
  })
  expect((await tables('cash-flow'))[1].rows).toEqual({
    'report.cashStart': ['0.00', '0.00', '0.00'],
    'flow.operating': ['100.00', '-0.20', '99.80'],
    'flow.investing': ['0.00', '0.00', '0.00'],
    'flow.financing': ['0.00', '0.10', '0.10'],
    'report.cashEnd': ['100.00', '-0.10', '99.90'],
  })

  // Seeing the books is not seeing the reports.
  await signInAs(other)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: warung }, ['books.entry.view'])
  expect(await tables('profit-loss')).toMatchObject([{ names: ['Rahasia Contoh'] }])
})

test('the combined view uses the time of the household itself', async () => {
  expect(await ownZone()).toBe('Asia/Jakarta')
  await db.updateTable('households').set({ country: 'AU' }).where('id', '=', household).execute()
  expect(await ownZone()).toBe('Australia/Sydney')
})
````

File `src/modules/books/visible.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, signInAs } from '@/modules/access/test-support'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { ledgerOf, storedAccount } from './accounts'
import { entryOf, journalOf, saveEntry } from './entries'
import { balanceSheet, cashFlow, hiddenFrom, profitLoss } from './reports'
import { accountId, addPrivateCash, enter, fieldsOf, openBooksOfKeeper } from './test-support'
import { hiddenCount, mayEnter, viewableAccounts } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const EVERYTHING = [
  'books.account.post',
  'books.account.view',
  'books.entry.create',
  'books.entry.edit',
  'books.entry.view',
  'books.report.view',
]

let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  await addPrivateCash(taxpayer, owner)
  for (const user of [owner, other])
    await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id: taxpayer }, EVERYTHING)
  await signInAs(owner)
})

const numbers = async () => (await journalOf(taxpayer, {}, 1)).entries.map(({ number }) => number)
const ledger = async (code: string) => {
  const account = (await storedAccount(taxpayer, await accountId(taxpayer, code)))!
  return (await ledgerOf(account, {}, 1)).lines.map(({ number, balance, visible }) => [number, balance, visible])
}
const year = { from: '2026-01-01', to: '2026-12-31' }

test('an entry on a private account is seen by its owner alone, and the reports of the others still balance', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 100],
    ['4000', -100],
  ])
  await enter(taxpayer, '2026-03-02', [
    ['1900', 7],
    ['4000', -7],
  ])
  expect(await numbers()).toEqual([2, 1])
  expect(await hiddenCount({ taxpayer })).toBe(0)
  expect((await balanceSheet(taxpayer, year.to))!.asset.total).toBe('107.00')

  for (const user of [keeper, other]) {
    await signInAs(user)
    expect(await numbers()).toEqual([1])
    expect(await ledger('4000')).toEqual([[1, '100.00', true]])
    expect(await hiddenCount({ taxpayer })).toBe(1)
    const sheet = (await balanceSheet(taxpayer, year.to))!
    expect([sheet.asset.total, sheet.liability.total, sheet.equity.total]).toEqual(['100.00', '0.00', '100.00'])
    expect((await profitLoss(taxpayer, year))!.result).toBe('100.00')
    expect(await cashFlow(taxpayer, year)).toMatchObject({ start: '0.00', netChange: '100.00', end: '100.00' })
  }
})

test('a transfer from the private account shows on the other cash account, without naming the private one', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['1900', -5],
  ])
  await signInAs(other)
  expect(await numbers()).toEqual([])
  expect(await ledger('1000')).toEqual([[1, '5.00', false]])
  const cash = (await storedAccount(taxpayer, await accountId(taxpayer, '1000')))!
  expect(JSON.stringify(await ledgerOf(cash, {}, 1))).not.toContain('Kas Siti')
  expect(await ledger('1900')).toEqual([])
})

test('an entry that left the private account hides the version that was on it', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  const moved: [string, number][] = [
    ['1000', 5],
    ['4000', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-01', moved, { entry, version: 1, description: 'Pindah' }))
  expect((await entryOf(taxpayer, entry))!.versions.map(({ content }) => content?.description)).toEqual([
    'Pindah',
    'Contoh',
  ])
  await signInAs(other)
  const seen = (await entryOf(taxpayer, entry))!
  expect(seen.versions).toMatchObject([
    { version: 2, savedBy: 'Siti Contoh', content: { description: 'Pindah' } },
    { version: 1, savedBy: 'Siti Contoh', content: null },
  ])
  expect(JSON.stringify(seen)).not.toContain('Kas Siti')
})

test('hidden entries are counted by period, by account, with cash, and for each report', async () => {
  await enter(taxpayer, '2025-06-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  const cancelled = await enter(taxpayer, '2026-06-01', [
    ['1900', 6],
    ['4100', -6],
  ])
  await signInAs(other)
  const count = (more: object) => hiddenCount({ taxpayer, ...more })
  expect(await count({})).toBe(2)
  expect(await count({ from: '2026-01-01' })).toBe(1)
  expect(await count({ to: '2025-06-01' })).toBe(1)
  expect(await count({ to: '2025-05-31' })).toBe(0)
  expect(await count({ account: await accountId(taxpayer, '4100') })).toBe(1)
  expect(await count({ cashOnly: true })).toBe(2)

  const dates = { ...year, asOf: '2025-12-31' }
  expect(await hiddenFrom('balance-sheet', taxpayer, dates)).toBe(1)
  expect(await hiddenFrom('profit-loss', taxpayer, dates)).toBe(1)
  // The cash at the start rests on last year's entry.
  expect(await hiddenFrom('cash-flow', taxpayer, dates)).toBe(2)

  await db.updateTable('books_entries').set({ current_version: 2 }).where('id', '=', cancelled).execute()
  const { id } = await db
    .insertInto('books_entry_versions')
    .values({
      entry_id: cancelled,
      version: 2,
      entry_date: '2026-06-01',
      description: 'x',
      cancelled: true,
      saved_by: owner,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
  const account_id = await accountId(taxpayer, '1900')
  await db.insertInto('books_lines').values({ version_id: id, position: 0, account_id, debit: 1 }).execute()
  expect(await count({})).toBe(1)
})

test('a hidden entry without cash is not counted under the cash flow', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['5000', 5],
    ['2000', -5],
  ])
  const viewer = other
  await db.deleteFrom('access_grants').where('to_user_id', '=', viewer).execute()
  await addGrant({ to_user_id: viewer, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  await signInAs(viewer)
  expect(await hiddenCount({ taxpayer })).toBe(1)
  expect(await hiddenCount({ taxpayer, cashOnly: true })).toBe(0)
})

test('reports without the journal: neither stands in for the other', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.report.view',
    'books.account.view',
  ])
  await signInAs(other)
  expect((await profitLoss(taxpayer, year))!.result).toBe('5.00')
  expect(await numbers()).toEqual([])
  expect(await entryOf(taxpayer, entry)).toBeNull()

  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.view'])
  expect(await profitLoss(taxpayer, year)).toBeNull()
  expect(await balanceSheet(taxpayer, year.to)).toBeNull()
  expect(await cashFlow(taxpayer, year)).toBeNull()
})

test('who may enter: any action on the books, or one account to see', async () => {
  const stands = async (actions: string[], record_id?: string) => {
    await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
    const record = record_id && { record_kind: 'books.account', record_id }
    if (actions.length)
      await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer, ...record }, actions)
    return mayEnter(taxpayer)
  }
  await signInAs(other)
  expect(await stands([])).toBe(false)
  expect(await hiddenCount({ taxpayer })).toBe(0)
  for (const action of [
    'access.taxpayer.view',
    'books.ledger.open',
    'books.entry.view',
    'books.entry.create',
    'books.entry.edit',
    'books.entry.delete',
    'books.report.view',
    'books.account.create',
  ])
    expect([action, await stands([action])]).toEqual([action, true])
  expect(await stands(['access.taxpayer.edit'])).toBe(false)
  const bank = await accountId(taxpayer, '1100')
  expect(await stands(['books.account.view'], bank)).toBe(true)
  expect((await viewableAccounts(taxpayer)).map(({ id }) => id)).toEqual([bank])
  expect(await stands(['books.account.post'], bank)).toBe(false)

  for (const id of ['', 'x', randomUUID()]) expect(await mayEnter(id)).toBe(false)
})
````

### Task 5: The server actions and the forms

**Files:**
- Create: `src/modules/books/actions.ts`
- Test: `src/modules/books/actions.test.ts`
- Create: `src/modules/books/components/use-form-action.ts`
- Create: `src/modules/books/components/open-form.tsx`
- Create: `src/modules/books/components/account-form.tsx`
- Create: `src/modules/books/components/private-form.tsx`
- Create: `src/modules/books/components/remove-account-form.tsx`
- Create: `src/modules/books/components/cancel-entry-form.tsx`
- Create: `src/modules/books/components/entry-form.tsx`
- Create: `src/modules/books/components/period-form.tsx`
- Create: `src/modules/books/components/notes.tsx`

**Interfaces:**
- Depends: 1, 3
- Model: standard
- Consumes: `money.ts` and `standard-chart.ts` of Task 1; the functions of `ledger.ts`, `accounts.ts` and `entries.ts` and `test-support.ts` of Task 3.
- Produces: the actions `openBooks`, `saveEntry`, `cancelEntry`, `addAccount`, `changeAccount`, `setPrivate`, `removeAccount`, `unarchiveAccount` as `(previous: Answer | null, form: FormData) => Promise<Answer>`, and `giveAccountAccess`, `takeBackAccountGrant` with the `Result` of `access`; the components `OpenForm`, `AddAccountForm`, `ChangeAccountForm`, `PrivateForm`, `RemoveAccountForm`, `CancelEntryForm`, `EntryForm`, `PeriodForm`, `Pager`, `NotOpened`, `Hidden`; `pageOf(address)` and type `Address`.

- [ ] **Step 1: Take over the test and see it fail**

`npm ci` when there is no `node_modules`. `python3 <take.py> <brief> src/modules/books/actions.test.ts`

Run: `npm test -- src/modules/books/actions.test.ts`
Expected: it fails because `./actions` is missing.

- [ ] **Step 2: Take over the code**

`python3 <take.py> <brief>`, then run the command of step 1. Expected: all pass. The forms have no test of their own here: what needs typing and a click is tested in the browser by Task 6, which also shows them on their pages.

- [ ] **Step 3: Types and lint**

Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "feat: the actions and the forms of the books (#5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

Commit first. Then make each break listed below, run its test, quote the failing test and its assertion in one or two lines of the report, and put the file back. After the last one `git status --short` is empty.


**The breaks of this task**, after its commit, one at a time, each put back with `git checkout -- <file>`:

- `src/modules/books/actions.ts`: replace ``if (!mayOpen) redirect(`/books/${taxpayer}`)`` by nothing; run `npm test -- src/modules/books/actions.test.ts`
- `src/modules/books/actions.ts`: replace ``if (answer.ok) refresh()`` by ``refresh()``; run `npm test -- src/modules/books/actions.test.ts`
- `src/modules/books/actions.ts`: replace ``accounts.storedAccount(text(form, 'taxpayer')`` by ``accounts.storedAccount(text(form, 'taxpayer')+' '``; run `npm test -- src/modules/books/actions.test.ts`
- `src/modules/books/actions.ts`: replace ``form.has('private')`` by ``true``; run `npm test -- src/modules/books/actions.test.ts`

**The code of this task:**

File `src/modules/books/actions.ts`:

````ts
'use server'

import { requireUser } from '@/modules/access/check'
import { giveAccess, takeBack, type Result } from '@/modules/access/grants'
import { guarded } from '@/modules/access/guard'
import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import * as accounts from './accounts'
import * as entries from './entries'
import { openBooks as open, type Answer } from './ledger'

// Each action reads its form and leaves every decision to the functions it calls.

const text = (form: FormData, name: string) => String(form.get(name) ?? '')
const texts = (form: FormData, name: string) => form.getAll(name).map(String)

/** Shows the page again, on what is stored now, unless the answer is a refusal. */
function shown<T extends { ok: boolean }>(answer: T): T {
  if (answer.ok) refresh()
  return answer
}

export async function openBooks(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await open(text(form, 'taxpayer'), text(form, 'currency'))))
}

/** To the page of the entry, or to the books when the user may not see it there. An entry's own page stays open. */
async function afterSaving(taxpayer: string, entry: string, isNew: boolean): Promise<Answer> {
  const mayOpen = await entries.maySeeEntry(taxpayer, entry)
  if (!mayOpen) redirect(`/books/${taxpayer}`)
  if (isNew) redirect(`/books/${taxpayer}/entries/${entry}`)
  return shown({ ok: true })
}

export async function saveEntry(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const taxpayer = text(form, 'taxpayer')
    const isNew = !form.has('entry')
    // The fields of a line stand in the same order under each name.
    const [debit, credit, memo] = ['debit', 'credit', 'memo'].map((name) => texts(form, name))
    const answer = await entries.saveEntry({
      taxpayer,
      ...(!isNew && { entry: text(form, 'entry'), version: Number(text(form, 'version')) }),
      date: text(form, 'date'),
      description: text(form, 'description'),
      lines: texts(form, 'account').map((account, index) => ({
        account,
        debit: debit[index] ?? '',
        credit: credit[index] ?? '',
        memo: memo[index] ?? '',
      })),
    })
    return answer.ok ? afterSaving(taxpayer, answer.entry, isNew) : answer
  })
}

export async function cancelEntry(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const taxpayer = text(form, 'taxpayer')
    const answer = await entries.cancelEntry(taxpayer, text(form, 'entry'), Number(text(form, 'version')))
    return answer.ok ? afterSaving(taxpayer, answer.entry, false) : answer
  })
}

const accountFields = (form: FormData) => ({
  code: text(form, 'code'),
  name: text(form, 'name'),
  flow: text(form, 'flow'),
})

export async function addAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(
      await accounts.addAccount(text(form, 'taxpayer'), {
        ...accountFields(form),
        type: text(form, 'type'),
        isCash: form.has('isCash'),
        owner: text(form, 'owner'),
      })
    )
  )
}

export async function changeAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.changeAccount(text(form, 'taxpayer'), text(form, 'account'), accountFields(form)))
  )
}

export async function setPrivate(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.setPrivate(text(form, 'taxpayer'), text(form, 'account'), form.has('private')))
  )
}

export async function removeAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const taxpayer = text(form, 'taxpayer')
    const answer = await accounts.removeAccount(taxpayer, text(form, 'account'))
    if (answer.ok) redirect(`/books/${taxpayer}/accounts`)
    return answer
  })
}

export async function unarchiveAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => shown(await accounts.unarchiveAccount(text(form, 'taxpayer'), text(form, 'account'))))
}

/** The taxpayer of a grant is the one stored on the account; the page's own must be the same. */
export async function giveAccountAccess(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const account = await accounts.storedAccount(text(form, 'taxpayer'), text(form, 'account'))
    if (!account) return { ok: false, error: 'denied' }
    return shown(
      await giveAccess({
        toUsername: text(form, 'toUsername'),
        taxpayer: account.taxpayer_id,
        record: accounts.recordOf(account),
        actions: texts(form, 'action'),
        endsOn: text(form, 'endsOn'),
      })
    )
  })
}

export async function takeBackAccountGrant(_: Result | null, form: FormData): Promise<Result> {
  return guarded(async () => {
    await requireUser()
    const account = await accounts.storedAccount(text(form, 'taxpayer'), text(form, 'account'))
    if (!account) return { ok: false, error: 'denied' }
    return shown(await takeBack(text(form, 'grantId'), accounts.recordOf(account)))
  })
}
````

File `src/modules/books/actions.test.ts`:

````ts
import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { openBooks } from './ledger'
import { accountId, addPrivateCash, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string
let cash: string
let income: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  cash = await accountId(taxpayer, '1000')
  income = await accountId(taxpayer, '4000')
  vi.mocked(refresh).mockClear()
})

const denied = { ok: false, error: 'denied' }
function formOf(fields: Record<string, string | string[]>) {
  const form = new FormData()
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) form.append(name, value)
  return form
}
const save = (more: Record<string, string | string[]> = {}) =>
  actions.saveEntry(
    null,
    formOf({
      taxpayer,
      date: '2026-03-01',
      description: 'Contoh',
      account: [cash, income],
      debit: ['5', ''],
      credit: ['', '5'],
      memo: ['tunai', ''],
      ...more,
    })
  )
const entries = () => db.selectFrom('books_entries').select(['id', 'current_version as version']).execute()

test('a new entry leads to its page, and a change and a cancellation stay on it', async () => {
  await expect(save()).rejects.toThrow(`redirect to /books/${taxpayer}/entries/`)
  const [{ id }] = await entries()
  const lines = await db.selectFrom('books_lines').select(['account_id', 'debit', 'memo']).orderBy('position').execute()
  expect(lines).toEqual([
    { account_id: cash, debit: '5.00', memo: 'tunai' },
    { account_id: income, debit: '0.00', memo: null },
  ])
  expect(refresh).not.toHaveBeenCalled()

  expect(await save({ entry: id, version: '1' })).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(await actions.cancelEntry(null, formOf({ taxpayer, entry: id, version: '2' }))).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledTimes(2)
  expect(await entries()).toEqual([{ id, version: 3 }])
})

test('whoever may not see the entry afterwards is led to the books', async () => {
  const grant = { to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }
  await addGrant(grant, ['books.entry.create', 'books.entry.edit', 'books.account.post', 'books.account.view'])
  await signInAs(other)
  await expect(save()).rejects.toThrow(new Error(`redirect to /books/${taxpayer}`))
  const [{ id }] = await entries()
  await expect(save({ entry: id, version: '1' })).rejects.toThrow(new Error(`redirect to /books/${taxpayer}`))
})

test('a refusal comes back as an answer and shows nothing again', async () => {
  expect(await save({ credit: ['', '6'] })).toEqual({ ok: false, error: 'entry.unbalanced' })
  // A field that is not there is an empty one, and an empty entry is not a new one.
  expect(await actions.saveEntry(null, formOf({ taxpayer }))).toEqual({ ok: false, error: 'entry.dateInvalid' })
  expect(await save({ entry: '', version: '' })).toEqual(denied)
  expect(await actions.openBooks(null, formOf({ taxpayer, currency: 'x' }))).toMatchObject({ ok: false })
  for (const action of Object.values(actions)) expect(await action(null, new FormData())).toEqual(denied)
  expect(refresh).not.toHaveBeenCalled()
  expect(await entries()).toEqual([])
})

test('the forms of an account read their fields, and removing leads to the list', async () => {
  const stored = async () =>
    db
      .selectFrom('books_accounts')
      .select(['name', 'is_cash', 'owner_user_id', 'private', 'archived_at'])
      .where('code', '=', '1900')
      .executeTakeFirst()
  const fields = { taxpayer, code: '1900', name: 'Kas Kecil', type: 'asset', isCash: 'on', owner: keeper }
  expect(await actions.addAccount(null, formOf(fields))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ name: 'Kas Kecil', is_cash: true, owner_user_id: keeper, private: false })

  const account = await accountId(taxpayer, '1900')
  const its = { taxpayer, account }
  expect(await actions.changeAccount(null, formOf({ ...its, code: '1900', name: 'Laci' }))).toEqual({ ok: true })
  expect(await actions.setPrivate(null, formOf({ ...its, private: 'on' }))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ name: 'Laci', private: true })
  expect(await actions.setPrivate(null, formOf(its))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ private: false })
  await expect(actions.removeAccount(null, formOf(its))).rejects.toThrow(`redirect to /books/${taxpayer}/accounts`)
  expect(await stored()).toBeUndefined()
})

test('the owner gives access to a private account and takes it back; the keeper cannot', async () => {
  const account = await addPrivateCash(taxpayer, owner)
  const give = (more = {}) =>
    actions.giveAccountAccess(
      null,
      formOf({ taxpayer, account, toUsername: 'wati', action: ['books.account.view'], ...more })
    )
  const grants = () =>
    db
      .selectFrom('access_grants')
      .select(['id', 'taxpayer_id', 'record_kind', 'record_id', 'record_label', 'given_by', 'taken_back_at'])
      .execute()
  expect(await give()).toEqual(denied)

  await signInAs(owner)
  expect(await give({ action: 'books.entry.view' })).toEqual(denied)
  expect(await give()).toEqual({ ok: true })
  const [{ id, ...grant }] = await grants()
  expect(grant).toEqual({
    taxpayer_id: taxpayer,
    record_kind: 'books.account',
    record_id: account,
    record_label: '1900 Kas Siti',
    given_by: owner,
    taken_back_at: null,
  })
  const back = () => actions.takeBackAccountGrant(null, formOf({ taxpayer, account, grantId: id }))
  await signInAs(keeper)
  expect(await back()).toEqual(denied)
  await signInAs(owner)
  expect(await back()).toEqual({ ok: true })
  expect((await grants())[0].taken_back_at).not.toBeNull()
})

test("an account of somebody else's books is not given away under a taxpayer the user keeps", async () => {
  const theirs = await addTaxpayerOf(other, household)
  await signInAs(other)
  await openBooks(theirs, 'IDR')
  const fields = { account: cash, toUsername: 'siti', action: ['books.account.view'] }
  for (const named of [theirs, taxpayer])
    expect(await actions.giveAccountAccess(null, formOf({ ...fields, taxpayer: named }))).toEqual(denied)
  expect(await db.selectFrom('access_grants').select('id').execute()).toEqual([])
})
````

File `src/modules/books/components/use-form-action.ts`:

````ts
'use client'

import { useTranslations } from 'next-intl'
import { startTransition, useActionState, type FormEvent } from 'react'
import type { Answer } from '../ledger'

export type FormAction = (previous: Answer | null, form: FormData) => Promise<Answer>

/**
 * A form's action with its refusal in words. The form is sent from `onSubmit`, because React empties a form after each
 * action it runs itself, a refused one too, and what was typed has to stay.
 */
export function useFormAction(action: FormAction) {
  const t = useTranslations()
  const [answer, submit, pending] = useActionState(action, null)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    startTransition(() => submit(form))
  }
  const refusal =
    answer && !answer.ok ? t(answer.error === 'denied' ? 'access.denied' : `books.${answer.error}`) : undefined
  return { form: { action: submit, onSubmit }, pending, refusal }
}
````

File `src/modules/books/components/open-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

/** Opens the books, and corrects their currency while there is no entry. */
export function OpenForm({ action, taxpayer, currency }: { action: FormAction; taxpayer: string; currency: string }) {
  const t = useTranslations('books.open')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={t('title')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <Field>
        <Label>{t('currency')}</Label>
        <Input name="currency" defaultValue={currency} maxLength={3} autoCapitalize="characters" required />
      </Field>
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}
````

File `src/modules/books/components/account-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { flowOfType, flows, types, type AccountType, type Flow } from '../standard-chart'
import { useFormAction, type FormAction } from './use-form-action'

function CodeAndName({ code, name }: { code?: string; name?: string }) {
  const t = useTranslations('books.accounts')

  return (
    <>
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" defaultValue={code} required />
      </Field>
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" defaultValue={name} required />
      </Field>
    </>
  )
}

function FlowField({ value, onChange }: { value: Flow; onChange: (flow: Flow) => void }) {
  const t = useTranslations('books')

  return (
    <Field>
      <Label>{t('accounts.flow')}</Label>
      <Select name="flow" value={value} onChange={(event) => onChange(event.target.value as Flow)}>
        {flows.map((flow) => (
          <option key={flow} value={flow}>
            {t(`flow.${flow}`)}
          </option>
        ))}
      </Select>
    </Field>
  )
}

type AddProps = {
  action: FormAction
  taxpayer: string
  /** Who may own a cash account, the keeper first. With one there is nothing to choose. */
  owners: { id: string; name: string }[]
}

export function AddAccountForm({ action, taxpayer, owners }: AddProps) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)
  const [type, setType] = useState<AccountType>('asset')
  const [flow, setFlow] = useState<Flow>(flowOfType.asset)
  const [cash, setCash] = useState(false)
  const isCash = cash && type === 'asset'

  return (
    <form {...form} aria-label={t('accounts.add')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <CodeAndName />
      <Field>
        <Label>{t('accounts.type')}</Label>
        <Select
          name="type"
          value={type}
          onChange={(event) => {
            const chosen = event.target.value as AccountType
            setType(chosen)
            setFlow(flowOfType[chosen])
          }}
        >
          {types.map((one) => (
            <option key={one} value={one}>
              {t(`type.${one}`)}
            </option>
          ))}
        </Select>
      </Field>
      {type === 'asset' && (
        <CheckboxField>
          <Checkbox name="isCash" checked={cash} onChange={setCash} />
          <Label>{t('accounts.isCash')}</Label>
        </CheckboxField>
      )}
      {!isCash && <FlowField value={flow} onChange={setFlow} />}
      {isCash && owners.length > 1 && (
        <Field>
          <Label>{t('accounts.owner')}</Label>
          <Select name="owner">
            {owners.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t('accounts.add')}
      </Button>
    </form>
  )
}

type ChangeProps = {
  action: FormAction
  taxpayer: string
  /** `flow` is absent for a cash account, which has no group. */
  account: { id: string; code: string; name: string; flow?: Flow }
}

export function ChangeAccountForm({ action, taxpayer, account }: ChangeProps) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)
  const [flow, setFlow] = useState(account.flow)

  return (
    <form {...form} aria-label={`${account.code} ${account.name}`} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account.id} />
      <CodeAndName code={account.code} name={account.name} />
      {flow && <FlowField value={flow} onChange={setFlow} />}
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t('save')}
      </Button>
    </form>
  )
}
````

File `src/modules/books/components/private-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Description, Label } from '@/components/catalyst/fieldset'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; account: string; isPrivate: boolean }

/** For the owner of a cash account alone. */
export function PrivateForm({ action, taxpayer, account, isPrivate }: Props) {
  const t = useTranslations('books')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={t('accounts.private')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account} />
      <CheckboxField>
        <Checkbox name="private" defaultChecked={isPrivate} />
        <Label>{t('accounts.private')}</Label>
        <Description>{t('accounts.privateHint')}</Description>
      </CheckboxField>
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t('save')}
      </Button>
    </form>
  )
}
````

File `src/modules/books/components/remove-account-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; account: string; archived: boolean }

/** Removes an account, or takes it out of the archive: `action` is the one that fits `archived`. */
export function RemoveAccountForm({ action, taxpayer, account, archived }: Props) {
  const t = useTranslations('books.accounts')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account} />
      <Button type="submit" outline disabled={pending}>
        {t(archived ? 'unarchive' : 'remove')}
      </Button>
      <FormError text={refusal} />
    </form>
  )
}
````

File `src/modules/books/components/cancel-entry-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = { action: FormAction; taxpayer: string; entry: string; version: number }

export function CancelEntryForm({ action, taxpayer, entry, version }: Props) {
  const t = useTranslations('books.entry')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} className="space-y-2">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="entry" value={entry} />
      <input type="hidden" name="version" value={version} />
      <Button type="submit" outline disabled={pending}>
        {t('cancel')}
      </Button>
      <FormError text={refusal} />
    </form>
  )
}
````

File `src/modules/books/components/entry-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { Strong, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from '../money'
import { useFormAction, type FormAction } from './use-form-action'

type Line = { account: string; debit: string; credit: string; memo: string }

type Props = {
  action: FormAction
  taxpayer: string
  currency: string
  /** The accounts the user may post to, and any other on the entry now. */
  accounts: { id: string; code: string; name: string; archived: boolean }[]
  date: string
  /** The entry to change, with the version the page shows. Without it the form is for a new one. */
  entry?: { id: string; version: number; cancelled: boolean; description: string; lines: Line[] }
}

const empty: Line = { account: '', debit: '', credit: '', memo: '' }

/** The journal form. A page gives it the version as its `key`, so that it starts again from each saved version. */
export function EntryForm({ action, taxpayer, currency, accounts, date, entry }: Props) {
  const t = useTranslations('books')
  const show = amountFormat(useLocale(), currency)
  const { form, pending, refusal } = useFormAction(action)
  // `key` tells the lines apart while some are added and removed; `was` is the account the entry has there now.
  const [lines, setLines] = useState(() =>
    (entry?.lines ?? [empty, empty]).map((line, key) => ({ ...line, key, was: line.account }))
  )
  const [nextKey, setNextKey] = useState(lines.length)

  const change = (key: number, changed: Partial<Line>) =>
    setLines((lines) => lines.map((line) => (line.key === key ? { ...line, ...changed } : line)))
  const add = () => {
    setLines([...lines, { ...empty, key: nextKey, was: '' }])
    setNextKey(nextKey + 1)
  }
  // What is no amount yet counts as nothing; the server says so when it is sent.
  const total = (side: 'debit' | 'credit') => sumOf(lines.map((line) => parseAmount(line[side]) ?? '0'))
  const [debit, credit] = [total('debit'), total('credit')]

  return (
    <form {...form} aria-label={t(entry ? 'journal.title' : 'journal.new')} className="space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      {entry && (
        <>
          <input type="hidden" name="entry" value={entry.id} />
          <input type="hidden" name="version" value={entry.version} />
        </>
      )}
      <div className="grid max-w-2xl gap-4 sm:grid-cols-[12rem_1fr]">
        <Field>
          <Label>{t('entry.date')}</Label>
          <Input name="date" type="date" defaultValue={date} required />
        </Field>
        <Field>
          <Label>{t('entry.description')}</Label>
          <Input name="description" defaultValue={entry?.description} required />
        </Field>
      </div>

      <ol className="space-y-4">
        {lines.map(({ key, account, debit, credit, memo, was }) => (
          <li key={key} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
            <Select
              name="account"
              aria-label={t('entry.account')}
              value={account}
              onChange={(event) => change(key, { account: event.target.value })}
            >
              <option value="">{t('entry.account')}</option>
              {accounts
                .filter(({ id, archived }) => !archived || id === was)
                .map(({ id, code, name }) => (
                  <option key={id} value={id}>
                    {code} {name}
                  </option>
                ))}
            </Select>
            <Input
              name="debit"
              aria-label={t('entry.debit')}
              placeholder={t('entry.debit')}
              inputMode="decimal"
              autoComplete="off"
              value={debit}
              onChange={(event) => change(key, { debit: event.target.value })}
            />
            <Input
              name="credit"
              aria-label={t('entry.credit')}
              placeholder={t('entry.credit')}
              inputMode="decimal"
              autoComplete="off"
              value={credit}
              onChange={(event) => change(key, { credit: event.target.value })}
            />
            <Input
              name="memo"
              aria-label={t('entry.memo')}
              placeholder={t('entry.memo')}
              value={memo}
              onChange={(event) => change(key, { memo: event.target.value })}
            />
            <Button
              type="button"
              plain
              disabled={lines.length <= 2}
              onClick={() => setLines(lines.filter((line) => line.key !== key))}
            >
              {t('entry.removeLine')}
            </Button>
          </li>
        ))}
      </ol>
      <Button type="button" outline onClick={add}>
        {t('entry.addLine')}
      </Button>

      <Text>
        {t('entry.total')}: {t('entry.debit')} <Strong>{show(debit)}</Strong> · {t('entry.credit')}{' '}
        <Strong>{show(credit)}</Strong> · {t('entry.difference')}{' '}
        <Strong>{show(fromHundredths(toHundredths(debit) - toHundredths(credit)))}</Strong>
      </Text>
      <FormError text={refusal} />
      <Button type="submit" disabled={pending}>
        {t(entry?.cancelled ? 'entry.restore' : 'save')}
      </Button>
    </form>
  )
}
````

File `src/modules/books/components/period-form.tsx`:

````tsx
import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { TextLink } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'

export type Address = Record<string, string | string[] | undefined>

/** The page an address asks for: 1, unless it names a later one. */
export const pageOf = ({ page }: Address) =>
  typeof page === 'string' && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1

/**
 * Chooses the dates of the page it stands on, with a plain GET. `asOf` stands alone, for a balance sheet; `reports` adds
 * a choice of report, each by its value and its text, with `report` as the chosen one.
 */
export function PeriodForm(props: {
  from?: string
  to?: string
  asOf?: string
  report?: string
  reports?: { value: string; text: string }[]
}) {
  const t = useTranslations('books')
  const { from, to, asOf, report, reports } = props
  const days =
    asOf === undefined
      ? [
          { name: 'from', label: t('journal.from'), day: from },
          { name: 'to', label: t('journal.to'), day: to },
        ]
      : [{ name: 'asOf', label: t('report.asOf'), day: asOf }]

  return (
    // The key puts the days of a new address into the fields.
    <form key={[report, from, to, asOf].join()} className="flex flex-wrap items-end gap-4">
      {reports && (
        <Field>
          <Label>{t('report.choose')}</Label>
          <Select name="report" defaultValue={report}>
            {reports.map(({ value, text }) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {days.map(({ name, label, day }) => (
        <Field key={name}>
          <Label>{label}</Label>
          <Input name={name} type="date" defaultValue={day} />
        </Field>
      ))}
      <Button type="submit" outline>
        {t('list.show')}
      </Button>
    </form>
  )
}

/** The links to the page before and the page after, on the same dates. */
export function Pager({ from, to, page, more }: { from?: string; to?: string; page: number; more: boolean }) {
  const t = useTranslations('books.list')
  const to_ = (page: number) =>
    `?${new URLSearchParams({ ...(from && { from }), ...(to && { to }), page: String(page) })}`

  return (
    <p className="flex gap-4">
      {page > 1 && <TextLink href={to_(page - 1)}>{t('previous')}</TextLink>}
      {more && <TextLink href={to_(page + 1)}>{t('next')}</TextLink>}
    </p>
  )
}
````

File `src/modules/books/components/notes.tsx`:

````tsx
import { Text } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { useTranslations } from 'next-intl'

/** What a page shows while the books are not open. */
export function NotOpened() {
  const t = useTranslations('books')

  return <EmptyState>{t('notOpened')}</EmptyState>
}

/** Says how many entries a list or a report leaves out; nothing when it leaves out none. */
export function Hidden({ count }: { count: number }) {
  const t = useTranslations('books')

  return count > 0 && <Text>{t('hidden', { count })}</Text>
}
````

### Task 6: The pages and the browser test

**Files:**
- Modify: `src/app/(app)/books/page.tsx`
- Create: `src/app/(app)/books/household/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Create: `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `tests/e2e/books.spec.ts`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4, 5
- Model: standard
- Consumes: the screen text of Task 1; `GrantLines` of Task 2; the reading functions of Task 3; the reports of Task 4; the actions and components of Task 5.
- Produces: the pages under `/books`.

- [ ] **Step 1: Take over the tests and see them fail**

`npm ci` when there is no `node_modules`. `python3 <take.py> <brief> "src/app/(app)/books/books.test.tsx" tests/e2e/books.spec.ts tests/e2e/shell.spec.ts`

Run: `npm test -- "src/app/(app)/books"`
Expected: it fails because the pages are missing.

- [ ] **Step 2: Take over the pages**

`python3 <take.py> <brief>` for each page by its path (the patch of `shell.spec.ts` was applied in step 1 and does not apply twice).

Run: `npm test -- "src/app/(app)"`
Expected: all pass, `pages.test.ts` included.

- [ ] **Step 3: Types, lint and the browser tests**

Run at the same time in one command, each with its exit code: `npx tsc --noEmit` (after `npx next typegen`) and `npm run lint`. Expected: both exit 0. Then `npm run test:e2e`. Expected: 9 tests pass.

- [ ] **Step 4: Commit**

Run `git add -A`, look at `git status --short` (only the files of this task), then

```bash
git commit -m "feat: the pages of the books (#5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XXUtsqpgJaJYcVDjBmbdXd"
```

- [ ] **Step 5: Prove the tests**

Commit first. Then make each break listed below, run its test, quote the failing test and its assertion in one or two lines of the report, and put the file back. After the last one `git status --short` is empty.


**The breaks of this task**, after its commit, one at a time, each put back with `git checkout -- <file>`:

- `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`: replace ``visible && maySeeEntries`` by ``visible``; run `npm test -- "src/app/(app)/books"`
- `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`: replace ``account: id, to: period.to`` by ``account: id, ...period``; run `npm test -- "src/app/(app)/books"`
- `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`: replace ``mayCancel && !current.cancelled`` by ``mayCancel``; run `npm test -- "src/app/(app)/books"`
- `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`: replace ``.filter(({ archived_at }) => !archived_at)`` by nothing; run `npm test -- "src/app/(app)/books"`
- `src/app/(app)/books/[taxpayer]/page.tsx`: replace ``if (!books) return <Denied />`` by ``if (!books) return <NotOpened />``; run `npm test -- "src/app/(app)/books"`
- `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`: replace ``<Hidden count={await hiddenFrom(report, taxpayer, dates)} />`` by nothing; run `npm test -- "src/app/(app)/books"`

**The code of this task:**

Patch `src/app/(app)/books/page.tsx`:

````diff
diff --git a/src/app/(app)/books/page.tsx b/src/app/(app)/books/page.tsx
index 13f79ea..e0be306 100644
--- a/src/app/(app)/books/page.tsx
+++ b/src/app/(app)/books/page.tsx
@@ -1,16 +1,33 @@
+import { Text, TextLink } from '@/components/catalyst/text'
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
+import { booksToEnter } from '@/modules/books/ledger'
 import { getTranslations } from 'next-intl/server'
 
 export default async function BooksPage() {
   await requireUser()
-  const t = await getTranslations('common')
+  const t = await getTranslations('books')
+  const books = await booksToEnter()
 
   return (
     <>
-      <PageHeader title={t('nav.books')} />
-      <EmptyState>{t('notAvailableYet')}</EmptyState>
+      <PageHeader title={t('title')} />
+      <div className="mt-8 space-y-8">
+        <Text>
+          <TextLink href="/books/household">{t('report.household')}</TextLink>
+        </Text>
+        {books.length === 0 && <EmptyState>{t('list.empty')}</EmptyState>}
+        <ul className="space-y-4">
+          {books.map(({ id, name, household, currency }) => (
+            <li key={id}>
+              <Text>
+                <TextLink href={`/books/${id}`}>{name}</TextLink> · {household} · {currency ?? t('notOpened')}
+              </Text>
+            </li>
+          ))}
+        </ul>
+      </div>
     </>
   )
 }
````

File `src/app/(app)/books/household/page.tsx`:

````tsx
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { Hidden } from '@/modules/books/components/notes'
import { PeriodForm, type Address } from '@/modules/books/components/period-form'
import { amountFormat } from '@/modules/books/money'
import { combined, isReport, ownZone, reportDates, reports, reportTitle } from '@/modules/books/reports'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function HouseholdBooksPage({ searchParams }: { searchParams: Promise<Address> }) {
  await requireUser()
  const address = await searchParams
  const report = isReport(address.report) ? address.report : 'balance-sheet'
  const dates = reportDates(address, await ownZone())
  const tables = await combined(report, dates)
  const t = await getTranslations('books')
  const locale = await getLocale()
  const { asOf, from, to } = dates

  return (
    <>
      <PageHeader title={t('report.household')} />
      <div className="mt-8 space-y-10">
        <PeriodForm
          {...(report === 'balance-sheet' ? { asOf } : { from, to })}
          report={report}
          reports={reports.map((value) => ({ value, text: t(`report.${reportTitle[value]}`) }))}
        />
        {tables.length === 0 && <EmptyState>{t('list.empty')}</EmptyState>}
        {tables.map(({ currency, columns, rows }) => {
          const show = amountFormat(locale, currency)
          return (
            <section key={currency} className="space-y-4" aria-label={currency}>
              <Subheading>{currency}</Subheading>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>{t(`report.${reportTitle[report]}`)}</TableHeader>
                    {columns.map(({ id, name }) => (
                      <TableHeader key={id} className="text-right">
                        {name}
                      </TableHeader>
                    ))}
                    <TableHeader className="text-right">{t('report.total')}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(({ key, amounts, total }) => (
                    <TableRow key={key}>
                      <TableCell>{t(key)}</TableCell>
                      {amounts.map((amount, index) => (
                        <TableCell key={columns[index].id} className="text-right tabular-nums">
                          {show(amount)}
                        </TableCell>
                      ))}
                      <TableCell className="text-right font-medium tabular-nums">{show(total)}</TableCell>
                    </TableRow>
                  ))}
                  {columns.some(({ hidden }) => hidden > 0) && (
                    <TableRow>
                      <TableCell />
                      {columns.map(({ id, hidden }) => (
                        <TableCell key={id} className="text-right whitespace-normal">
                          <Hidden count={hidden} />
                        </TableCell>
                      ))}
                      <TableCell />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </section>
          )
        })}
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/page.tsx`:

````tsx
import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { openBooks } from '@/modules/books/actions'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import { OpenForm } from '@/modules/books/components/open-form'
import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
import { journalOf } from '@/modules/books/entries'
import { booksOf, mayOpen } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { reports, reportTitle } from '@/modules/books/reports'
import { periodOf } from '@/modules/books/today'
import { hiddenCount, viewableAccounts } from '@/modules/books/visible'
import { getLocale, getTranslations } from 'next-intl/server'

type Props = { params: Promise<{ taxpayer: string }>; searchParams: Promise<Address> }

export default async function TaxpayerBooksPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />

  const t = await getTranslations('books')
  const { name, currency, suggestedCurrency } = books
  const form = (await mayOpen(taxpayer)) && (
    <section className="space-y-4">
      <Subheading>{t('open.title')}</Subheading>
      <OpenForm action={openBooks} taxpayer={taxpayer} currency={currency ?? suggestedCurrency} />
    </section>
  )
  if (!currency)
    return (
      <>
        <PageHeader title={name} />
        <div className="mt-8">{form || <NotOpened />}</div>
      </>
    )

  const address = await searchParams
  const period = periodOf(address)
  const page = pageOf(address)
  const maySee = await can('books.entry.view', { taxpayer })
  const { entries, more } = await journalOf(taxpayer, period, page)
  const show = amountFormat(await getLocale(), currency)
  const links = [
    (await can('books.entry.create', { taxpayer })) && { to: 'entries/new', text: t('journal.new') },
    ((await viewableAccounts(taxpayer)).length > 0 || (await can('books.account.create', { taxpayer }))) && {
      to: 'accounts',
      text: t('accounts.title'),
    },
    ...((await can('books.report.view', { taxpayer }))
      ? reports.map((report) => ({ to: `reports/${report}`, text: t(`report.${reportTitle[report]}`) }))
      : []),
  ].filter((link) => link !== false)

  return (
    <>
      <PageHeader title={name} />
      <div className="mt-8 space-y-10">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map(({ to, text }) => (
            <li key={to}>
              <Text>
                <TextLink href={`/books/${taxpayer}/${to}`}>{text}</TextLink>
              </Text>
            </li>
          ))}
        </ul>
        {form}
        {maySee && (
          <section className="space-y-6">
            <Subheading>{t('journal.title')}</Subheading>
            <PeriodForm {...period} />
            <Hidden count={await hiddenCount({ taxpayer, ...period })} />
            {entries.length === 0 && <Text>{t('journal.empty')}</Text>}
            {entries.length > 0 && (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>{t('entry.number')}</TableHeader>
                    <TableHeader>{t('entry.date')}</TableHeader>
                    <TableHeader>{t('entry.description')}</TableHeader>
                    <TableHeader className="text-right">{t('entry.total')}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {entries.map(({ id, number, date, description, total, cancelled }) => (
                    <TableRow key={id}>
                      <TableCell>
                        <TextLink href={`/books/${taxpayer}/entries/${id}`}>{number}</TextLink>
                      </TableCell>
                      <TableCell>{date}</TableCell>
                      <TableCell className="whitespace-normal">
                        {description} {cancelled && <Badge>{t('entry.cancelled')}</Badge>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{show(total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <Pager {...period} page={page} more={more} />
          </section>
        )}
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/entries/new/page.tsx`:

````tsx
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { saveEntry } from '@/modules/books/actions'
import { EntryForm } from '@/modules/books/components/entry-form'
import { NotOpened } from '@/modules/books/components/notes'
import { postableAccounts } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { today } from '@/modules/books/today'
import { getTranslations } from 'next-intl/server'

export default async function NewEntryPage({ params }: { params: Promise<{ taxpayer: string }> }) {
  await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  if (!(await can('books.entry.create', { taxpayer }))) return <Denied />

  const t = await getTranslations('books')
  const accounts = (await postableAccounts(taxpayer)).filter(({ archived_at }) => !archived_at)

  return (
    <>
      <PageHeader title={`${t('journal.new')}: ${books.name}`} />
      <div className="mt-8">
        <EntryForm
          action={saveEntry}
          taxpayer={taxpayer}
          currency={books.currency}
          accounts={accounts.map(({ id, code, name }) => ({ id, code, name, archived: false }))}
          date={today(books.zone)}
        />
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`:

````tsx
import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { cancelEntry, saveEntry } from '@/modules/books/actions'
import { CancelEntryForm } from '@/modules/books/components/cancel-entry-form'
import { EntryForm } from '@/modules/books/components/entry-form'
import { NotOpened } from '@/modules/books/components/notes'
import { entryOf, postableAccounts } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { getLocale, getTranslations } from 'next-intl/server'

type Content = NonNullable<NonNullable<Awaited<ReturnType<typeof entryOf>>>['versions'][number]['content']>

/** One version of an entry in full. */
async function Version({ version, currency }: { version: Content; currency: string }) {
  const t = await getTranslations('books.entry')
  const show = amountFormat(await getLocale(), currency)

  return (
    <div className="space-y-2">
      <Text>
        {version.date} · {version.description} {version.cancelled && <Badge>{t('cancelled')}</Badge>}
      </Text>
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader>{t('account')}</TableHeader>
            <TableHeader className="text-right">{t('debit')}</TableHeader>
            <TableHeader className="text-right">{t('credit')}</TableHeader>
            <TableHeader>{t('memo')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {version.lines.map(({ code, name, debit, credit, memo }, position) => (
            <TableRow key={position}>
              <TableCell>
                {code} {name}
              </TableCell>
              <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
              <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
              <TableCell className="whitespace-normal">{memo}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export default async function EntryPage({ params }: { params: Promise<{ taxpayer: string; entry: string }> }) {
  await requireUser()
  const { taxpayer, entry: id } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  const { currency, zone } = books
  if (!currency) return <NotOpened />
  const entry = await entryOf(taxpayer, id)
  if (!entry) return <Denied />

  const t = await getTranslations('books')
  const time = new Intl.DateTimeFormat(await getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
  const { number, version, current, versions, mayEdit, mayCancel } = entry
  const typed = (amount: string) => (amount === '0.00' ? '' : amount)

  return (
    <>
      <PageHeader title={`${t('entry.number')} ${number}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Version version={current} currency={currency} />
        </section>

        <section className="space-y-4">
          <Subheading>{t('entry.timeline')}</Subheading>
          <ol className="space-y-6">
            {versions.map(({ version, savedBy, at, content }) => (
              <li key={version} className="space-y-2">
                <Text>{t('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
                {content ? <Version version={content} currency={currency} /> : <Text>{t('entry.versionHidden')}</Text>}
              </li>
            ))}
          </ol>
        </section>

        {mayEdit && (
          <EntryForm
            key={version}
            action={saveEntry}
            taxpayer={taxpayer}
            currency={currency}
            accounts={(await postableAccounts(taxpayer)).map(({ id, code, name, archived_at }) => ({
              id,
              code,
              name,
              archived: archived_at !== null,
            }))}
            date={current.date}
            entry={{
              id,
              version,
              cancelled: current.cancelled,
              description: current.description,
              lines: current.lines.map(({ account, debit, credit, memo }) => ({
                account,
                debit: typed(debit),
                credit: typed(credit),
                memo: memo ?? '',
              })),
            }}
          />
        )}
        {mayCancel && !current.cancelled && (
          <CancelEntryForm action={cancelEntry} taxpayer={taxpayer} entry={id} version={version} />
        )}
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/accounts/page.tsx`:

````tsx
import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { addAccount } from '@/modules/books/actions'
import { AddAccountForm } from '@/modules/books/components/account-form'
import { NotOpened } from '@/modules/books/components/notes'
import { booksOf } from '@/modules/books/ledger'
import { viewableAccounts } from '@/modules/books/visible'
import { getTranslations } from 'next-intl/server'

export default async function AccountsPage({ params }: { params: Promise<{ taxpayer: string }> }) {
  const user = await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  const accounts = await viewableAccounts(taxpayer)
  const mayAdd = await can('books.account.create', { taxpayer })
  if (accounts.length === 0 && !mayAdd) return <Denied />

  const t = await getTranslations('books')
  const { keeperId, keeperName } = books
  const owners = [
    { id: keeperId, name: keeperName },
    ...(user.id === keeperId ? [] : [{ id: user.id, name: user.displayName }]),
  ]

  return (
    <>
      <PageHeader title={`${t('accounts.title')}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        {accounts.length > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('accounts.code')}</TableHeader>
                <TableHeader>{t('accounts.name')}</TableHeader>
                <TableHeader>{t('accounts.type')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {accounts.map(({ id, code, name, type, is_cash, archived_at, ...account }) => (
                <TableRow key={id}>
                  <TableCell>{code}</TableCell>
                  <TableCell className="whitespace-normal">
                    <TextLink href={`/books/${taxpayer}/accounts/${id}`}>{name}</TextLink>{' '}
                    {account.private && <Badge>{t('accounts.private')}</Badge>}{' '}
                    {archived_at && <Badge>{t('accounts.archived')}</Badge>}
                  </TableCell>
                  <TableCell>
                    {t(`type.${type}`)}
                    {is_cash && ` · ${t('accounts.isCash')}`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {mayAdd && (
          <section className="space-y-4">
            <Subheading>{t('accounts.add')}</Subheading>
            {/* The key empties the form once the account is among the others. */}
            <AddAccountForm key={accounts.length} action={addAccount} taxpayer={taxpayer} owners={owners} />
          </section>
        )}
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`:

````tsx
import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { GrantForm } from '@/components/ui/grant-form'
import { GrantLines } from '@/components/ui/grant-lines'
import { PageHeader } from '@/components/ui/page-header'
import { TakeBackButton } from '@/components/ui/take-back-button'
import { can, requireUser } from '@/modules/access/check'
import { grantFormData } from '@/modules/access/grant-form-data'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { accountOf, ledgerOf, recordOf } from '@/modules/books/accounts'
import {
  changeAccount,
  giveAccountAccess,
  removeAccount,
  setPrivate,
  takeBackAccountGrant,
  unarchiveAccount,
} from '@/modules/books/actions'
import { ChangeAccountForm } from '@/modules/books/components/account-form'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
import { PrivateForm } from '@/modules/books/components/private-form'
import { RemoveAccountForm } from '@/modules/books/components/remove-account-form'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { periodOf } from '@/modules/books/today'
import { hiddenCount, resourceOf, type Account } from '@/modules/books/visible'
import { getLocale, getTranslations } from 'next-intl/server'

/** Who else may use the account, for a user who gives access to it. */
async function Access({ account }: { account: Account }) {
  const record = recordOf(account)
  // The taxpayer stored on the account, which the grants cannot check.
  if (!(await mayGive(account.taxpayer_id, record))) return null
  const t = await getTranslations('access.grants')
  const grants = await grantsOf(account.taxpayer_id, record)
  const { users, groups } = await grantFormData(record)
  const hidden = { taxpayer: account.taxpayer_id, account: account.id }

  return (
    <section className="space-y-6">
      <Subheading>{t('title')}</Subheading>
      {grants.length === 0 && <Text>{t('none')}</Text>}
      <ul className="max-w-md space-y-6">
        {grants.map((grant) => (
          <li key={grant.id} className="space-y-2">
            <Text>
              <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
            </Text>
            <GrantLines grant={grant} />
            <TakeBackButton
              grantId={grant.id}
              action={takeBackAccountGrant}
              hidden={hidden}
              label={`${t('takeBack')}: ${grant.holder.displayName}`}
            />
          </li>
        ))}
      </ul>
      <Subheading>{t('give')}</Subheading>
      <GrantForm users={users} groups={groups} action={giveAccountAccess} hidden={hidden} />
    </section>
  )
}

type Props = { params: Promise<{ taxpayer: string; account: string }>; searchParams: Promise<Address> }

export default async function AccountPage({ params, searchParams }: Props) {
  const user = await requireUser()
  const { taxpayer, account: id } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  const account = await accountOf(taxpayer, id)
  if (!account) return <Denied />

  const t = await getTranslations('books')
  const address = await searchParams
  const period = periodOf(address)
  const page = pageOf(address)
  const { lines, more } = await ledgerOf(account, period, page)
  const maySeeEntries = await can('books.entry.view', { taxpayer })
  const show = amountFormat(await getLocale(), books.currency)
  const { code, name, type, is_cash, flow, owner_user_id, archived_at } = account
  const archived = archived_at !== null

  return (
    <>
      <PageHeader title={`${code} ${name}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        <Text>
          {t('accounts.type')}: {t(`type.${type}`)}
          {is_cash && ` · ${t('accounts.isCash')}`} {archived && <Badge>{t('accounts.archived')}</Badge>}
        </Text>

        <section className="space-y-6">
          <PeriodForm {...period} />
          {/* Its balance rests on everything before, so what is hidden is counted from the beginning. */}
          {!is_cash && <Hidden count={await hiddenCount({ taxpayer, account: id, to: period.to })} />}
          {lines.length === 0 && <Text>{t('journal.empty')}</Text>}
          {lines.length > 0 && (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>{t('entry.number')}</TableHeader>
                  <TableHeader>{t('entry.date')}</TableHeader>
                  <TableHeader>{t('entry.description')}</TableHeader>
                  <TableHeader>{t('entry.memo')}</TableHeader>
                  <TableHeader className="text-right">{t('entry.debit')}</TableHeader>
                  <TableHeader className="text-right">{t('entry.credit')}</TableHeader>
                  <TableHeader className="text-right">{t('accounts.balance')}</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.map(({ id, entry, number, date, description, memo, debit, credit, balance, visible }) => (
                  <TableRow key={id}>
                    <TableCell>
                      {visible && maySeeEntries ? (
                        <TextLink href={`/books/${taxpayer}/entries/${entry}`}>{number}</TextLink>
                      ) : (
                        number
                      )}
                    </TableCell>
                    <TableCell>{date}</TableCell>
                    <TableCell className="whitespace-normal">{description}</TableCell>
                    <TableCell className="whitespace-normal">{memo}</TableCell>
                    <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{show(balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Pager {...period} page={page} more={more} />
        </section>

        {(await can('books.account.edit', resourceOf(account))) && (
          <ChangeAccountForm
            action={changeAccount}
            taxpayer={taxpayer}
            account={{ id, code, name, ...(!is_cash && { flow }) }}
          />
        )}
        {owner_user_id === user.id && (
          <PrivateForm action={setPrivate} taxpayer={taxpayer} account={id} isPrivate={account.private} />
        )}
        {(await can('books.account.delete', resourceOf(account))) && (
          <RemoveAccountForm
            action={archived ? unarchiveAccount : removeAccount}
            taxpayer={taxpayer}
            account={id}
            archived={archived}
          />
        )}
        <Access account={account} />
      </div>
    </>
  )
}
````

File `src/app/(app)/books/[taxpayer]/reports/[report]/page.tsx`:

````tsx
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableRow } from '@/components/catalyst/table'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import { PeriodForm, type Address } from '@/modules/books/components/period-form'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import {
  balanceSheet,
  cashFlow,
  hiddenFrom,
  isReport,
  profitLoss,
  reportDates,
  reportTitle,
  type Report,
  type ReportDates,
  type Section,
} from '@/modules/books/reports'
import { getLocale, getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

type Line = { text: string; amount: string }
/** A part of a report: its accounts, any lines of its own, and its total. */
type Part = { title: string; lines: Line[]; total: string }
type Content = { before?: Line; parts: Part[]; after: Line[] }

/** The report in words and amounts, or null for a user who may not see it. */
async function contentOf(report: Report, taxpayer: string, dates: ReportDates): Promise<Content | null> {
  const t = await getTranslations('books')
  const partOf = (title: string, { rows, total }: Section<unknown>, more: Line[] = []): Part => ({
    title,
    lines: [...rows.map(({ account: { code, name }, amount }) => ({ text: `${code} ${name}`, amount })), ...more],
    total,
  })

  if (report === 'balance-sheet') {
    const found = await balanceSheet(taxpayer, dates.asOf)
    if (!found) return null
    const { asset, liability, equity, resultSoFar } = found
    const result = { text: t('report.resultSoFar'), amount: resultSoFar }
    const parts = [
      partOf(t('type.asset'), asset),
      partOf(t('type.liability'), liability),
      partOf(t('type.equity'), equity, [result]),
    ]
    return { parts, after: [] }
  }
  if (report === 'profit-loss') {
    const found = await profitLoss(taxpayer, dates)
    if (!found) return null
    const { income, expense, result } = found
    const parts = [partOf(t('type.income'), income), partOf(t('type.expense'), expense)]
    return { parts, after: [{ text: t('report.result'), amount: result }] }
  }
  const found = await cashFlow(taxpayer, dates)
  if (!found) return null
  return {
    before: { text: t('report.cashStart'), amount: found.start },
    parts: found.groups.map((group) => partOf(t(`flow.${group.of}`), group)),
    after: [
      { text: t('report.netChange'), amount: found.netChange },
      { text: t('report.cashEnd'), amount: found.end },
    ],
  }
}

function Amounts({ lines, show }: { lines: Line[]; show: (amount: string) => string }) {
  return (
    <Table dense>
      <TableBody>
        {lines.map(({ text, amount }, position) => (
          <TableRow key={position}>
            <TableCell className="whitespace-normal">{text}</TableCell>
            <TableCell className="text-right tabular-nums">{show(amount)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

type Props = { params: Promise<{ taxpayer: string; report: string }>; searchParams: Promise<Address> }

export default async function ReportPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer, report } = await params
  if (!isReport(report)) notFound()
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  if (!(await can('books.report.view', { taxpayer }))) return <Denied />

  const dates = reportDates(await searchParams, books.zone)
  const content = await contentOf(report, taxpayer, dates)
  if (!content) return <Denied />
  const t = await getTranslations('books')
  const show = amountFormat(await getLocale(), books.currency)
  const { asOf, from, to } = dates

  return (
    <>
      <PageHeader title={`${t(`report.${reportTitle[report]}`)}: ${books.name}`} />
      <div className="mt-8 max-w-3xl space-y-8">
        <PeriodForm {...(report === 'balance-sheet' ? { asOf } : { from, to })} />
        <Hidden count={await hiddenFrom(report, taxpayer, dates)} />
        {content.before && <Amounts lines={[content.before]} show={show} />}
        {content.parts.map(({ title, lines, total }) => (
          <section key={title} className="space-y-2" aria-label={title}>
            <Subheading>{title}</Subheading>
            <Amounts lines={[...lines, { text: t('report.total'), amount: total }]} show={show} />
          </section>
        ))}
        {content.after.length > 0 && <Amounts lines={content.after} show={show} />}
      </div>
    </>
  )
}
````

File `src/app/(app)/books/books.test.tsx`:

````tsx
import { loadMessages } from '@/i18n/messages'
import { addGrant, addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { removeAccount } from '@/modules/books/accounts'
import { cancelEntry } from '@/modules/books/entries'
import { accountId, addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { beforeEach, expect, test, vi } from 'vitest'
import AccountPage from './[taxpayer]/accounts/[account]/page'
import AccountsPage from './[taxpayer]/accounts/page'
import EntryPage from './[taxpayer]/entries/[entry]/page'
import NewEntryPage from './[taxpayer]/entries/new/page'
import TaxpayerBooksPage from './[taxpayer]/page'
import ReportPage from './[taxpayer]/reports/[report]/page'
import HouseholdBooksPage from './household/page'
import BooksPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', async () => ({
  ...(await import('@/modules/access/test-support')),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

const DENIED = 'You do not have access.'
const CLOSED = 'The books are not open yet.'

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

/** The page as text: some of its components are async, which `renderToStaticMarkup` cannot wait for. */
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

type Address = Record<string, string>
const list = () => render(BooksPage())
const books = (of = taxpayer, address: Address = {}) =>
  render(TaxpayerBooksPage({ params: Promise.resolve({ taxpayer: of }), searchParams: Promise.resolve(address) }))
const newEntry = (of = taxpayer) => render(NewEntryPage({ params: Promise.resolve({ taxpayer: of }) }))
const entryPage = (entry: string, of = taxpayer) =>
  render(EntryPage({ params: Promise.resolve({ taxpayer: of, entry }) }))
const accounts = (of = taxpayer) => render(AccountsPage({ params: Promise.resolve({ taxpayer: of }) }))
const account = (id: string, address: Address = {}, of = taxpayer) =>
  render(
    AccountPage({ params: Promise.resolve({ taxpayer: of, account: id }), searchParams: Promise.resolve(address) })
  )
const report = (name: string, address: Address = {}, of = taxpayer) =>
  render(
    ReportPage({ params: Promise.resolve({ taxpayer: of, report: name }), searchParams: Promise.resolve(address) })
  )
const combined = (address: Address = {}) => render(HouseholdBooksPage({ searchParams: Promise.resolve(address) }))

const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
const sale = (date = '2026-03-01', amount = 5) =>
  enter(taxpayer, date, [
    ['1000', amount],
    ['4000', -amount],
  ])
const contains = (html: string, texts: string[]) => {
  for (const text of texts) expect(html).toContain(text)
}

test('the list has each taxpayer with household and currency, or says that there are none', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  contains(await list(), [
    `href="/books/${taxpayer}">Toko Contoh</a> · Rumah Contoh · IDR`,
    `href="/books/${closed}">Warung Contoh</a> · Rumah Contoh · ${CLOSED}`,
    'href="/books/household"',
  ])
  await signInAs(other)
  expect(await list()).toContain('There are no books to show yet.')
  expect(await combined()).toContain('There are no books to show yet.')
})

test('books that are not open offer the form to whoever may open them, with the currency of the country', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const html = await books(closed)
  expect(html).toMatch(/<input[^>]* name="currency"[^>]* value="IDR"/)
  const others = () => [
    newEntry(closed),
    entryPage(randomUUID(), closed),
    accounts(closed),
    account(randomUUID(), {}, closed),
    report('cash-flow', {}, closed),
  ]
  for (const page of await Promise.all(others())) expect(page).toContain(CLOSED)

  await signInAs(other)
  for (const page of await Promise.all([books(closed), ...others()])) expect(page).toContain(DENIED)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: closed }, ['access.taxpayer.view'])
  const seen = await books(closed)
  expect(seen).toContain(CLOSED)
  expect(seen).not.toContain('name="currency"')
})

test('the currency can be corrected until there is an entry', async () => {
  expect(await books()).toContain('name="currency"')
  await sale()
  expect(await books()).not.toContain('name="currency"')
})

test('a taxpayer, entry, account or report the user may not see, and an id that is none, are denied', async () => {
  const entry = await sale()
  const cash = await accountId(taxpayer, '1000')
  for (const id of ['x', randomUUID()])
    for (const page of [books(id), newEntry(id), accounts(id), report('cash-flow', {}, id), entryPage(id), account(id)])
      expect(await page).toContain(DENIED)
  await signInAs(other)
  const all = () => [books(), newEntry(), accounts(), entryPage(entry), account(cash), report('balance-sheet')]
  for (const page of await Promise.all(all())) {
    expect(page).toContain(DENIED)
    expect(page).not.toContain('Contoh')
  }
  // The books alone open, and nothing in them.
  await give(other, ['access.taxpayer.view'])
  const [own, ...rest] = await Promise.all(all())
  expect(own).toContain('Toko Contoh')
  expect(own).not.toMatch(/href="\/books\//)
  expect(own).not.toContain('No entries yet.')
  for (const page of rest) expect(page).toContain(DENIED)
  await expect(report('trial-balance')).rejects.toThrow('not found')
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  const id = randomUUID()
  for (const page of [
    () => list(),
    () => books(),
    () => newEntry(),
    () => entryPage(id),
    () => accounts(),
    () => account(id),
    () => report('x'),
    () => combined(),
  ])
    await expect(page()).rejects.toThrow('redirect to /sign-in')
})

test('the journal lists entries, marks a cancelled one, counts what is hidden and links to the pages', async () => {
  const entry = await sale()
  await cancelEntry(taxpayer, await sale('2026-03-02', 7), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-03', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)

  const html = await books()
  contains(html, [
    `href="/books/${taxpayer}/entries/${entry}">1</a>`,
    'IDR 5.00',
    '1 entry is not shown because of an account you may not see.',
    `href="/books/${taxpayer}/entries/new"`,
    `href="/books/${taxpayer}/accounts"`,
    `href="/books/${taxpayer}/reports/balance-sheet"`,
    `href="/books/${taxpayer}/reports/profit-loss"`,
    `href="/books/${taxpayer}/reports/cash-flow"`,
  ])
  expect(html.match(/>Cancelled</g)).toHaveLength(1)
  expect(html).not.toContain('IDR 9.00')
  const narrowed = await books(taxpayer, { from: '2026-03-02', to: '2026-03-02' })
  expect(narrowed).toContain('IDR 7.00')
  expect(narrowed).not.toContain('IDR 5.00')
  expect(narrowed).not.toContain('not shown')
})

test('pages of the journal keep their dates', async () => {
  for (let one = 0; one < 51; one++) await sale()
  const first = await books(taxpayer, { from: '2026-01-01' })
  expect(first).toContain('href="?from=2026-01-01&amp;page=2">Next</a>')
  expect(first).not.toContain('>Previous</a>')
  const second = await books(taxpayer, { from: '2026-01-01', page: '2' })
  expect(second).toContain('href="?from=2026-01-01&amp;page=1">Previous</a>')
  expect(second).not.toContain('>Next</a>')
})

test('the form of a new entry offers the accounts to post to that are not archived', async () => {
  await sale()
  await removeAccount(taxpayer, await accountId(taxpayer, '4000'))
  await addPrivateCash(taxpayer, owner)
  const html = await newEntry()
  expect(html).toMatch(/<input[^>]* type="date"[^>]* name="date"[^>]* value="\d{4}-\d{2}-\d{2}"/)
  expect(html.match(/<select/g)).toHaveLength(2)
  expect(html).toContain('>1000 Cash</option>')
  for (const text of ['4000 Income', 'Kas Siti']) expect(html).not.toContain(text)
})

test('the page of an entry shows its versions, and the form with the current one', async () => {
  const entry = await sale()
  await cancelEntry(taxpayer, entry, 1)
  const cancelled = await entryPage(entry)
  contains(cancelled, ['Version 2, Budi Contoh', 'Version 1, Budi Contoh', 'Restore and save', '1000 Cash'])
  expect(cancelled).not.toContain('Cancel entry')
  expect(cancelled.indexOf('Version 2')).toBeLessThan(cancelled.indexOf('Version 1'))
  expect(cancelled).toContain('name="version" value="2"')

  const second = await entryPage(await sale('2026-03-01', 1500000))
  contains(second, ['>Save<', 'Cancel entry', 'value="1500000.00"', 'IDR 1,500,000.00'])
  await give(other, ['books.entry.view', 'books.account.view'])
  await signInAs(other)
  const seen = await entryPage(entry)
  expect(seen).toContain('Version 1, Budi Contoh')
  expect(seen).not.toContain('<form')
})

test('the list of accounts has a form for whoever may add one, which asks for an owner when there is a choice', async () => {
  contains(await accounts(), ['>Cash</a>', 'Assets · Cash or bank', 'aria-label="Add account"'])
  await give(other, ['books.account.view'], await accountId(taxpayer, '1100'))
  await signInAs(other)
  const html = await accounts()
  expect(html).toContain('>Bank</a>')
  expect(html).not.toContain('>Cash</a>')
  expect(html).not.toContain('<form')
})

test('an account page has the forms its user may use, and links to entries they may open', async () => {
  const cash = await accountId(taxpayer, '1000')
  const entry = await sale()
  const own = await account(cash)
  contains(own, [`/entries/${entry}">1</a>`, 'IDR 5.00', 'aria-label="Private"', '>Remove<', 'Give access'])
  expect(own).toContain('aria-label="1000 Cash"')
  expect(own).not.toContain('name="flow"')
  const income = await account(await accountId(taxpayer, '4000'))
  expect(income).toContain('name="flow"')
  expect(income).not.toContain('aria-label="Private"')

  await give(other, ['books.account.view'], cash)
  expect(await account(cash)).toMatch(/<button[^>]* aria-label="Take back: Wati Contoh"/)
  await signInAs(other)
  const seen = await account(cash)
  expect(seen).toContain('IDR 5.00')
  for (const text of [`/entries/${entry}`, 'aria-label="Private"', '>Remove<', 'Give access', 'name="code"'])
    expect(seen).not.toContain(text)
  expect(await account(await accountId(taxpayer, '4000'))).toContain(DENIED)
  // Seeing every account on an entry is not yet seeing entries.
  await give(other, ['books.account.view'])
  expect(await account(cash)).not.toContain(`/entries/${entry}`)
})

test('an archived account can be used again, and the hidden count of a ledger goes back to the beginning', async () => {
  const income = await accountId(taxpayer, '4000')
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2025-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await signInAs(keeper)
  await sale()
  const html = await account(income, { from: '2026-01-01' })
  contains(html, ['1 entry is not shown', '>Remove<'])
  await removeAccount(taxpayer, income)
  const archived = await account(income)
  contains(archived, ['>Archived<', '>Use again<'])
  expect(archived).not.toContain('>Remove<')
})

test('somebody with one private account sees it and its ledger, and no journal and no reports', async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 9],
    ['4000', -9],
  ])
  await give(other, ['books.account.view'], cash, owner)
  await signInAs(other)
  expect(await list()).toContain('Toko Contoh')
  expect(await account(cash)).toContain('IDR 9.00')
  const own = await books()
  expect(own).toContain(`href="/books/${taxpayer}/accounts"`)
  for (const text of ['/entries', '/reports', 'IDR 9.00']) expect(own).not.toContain(text)
  expect(await report('balance-sheet')).toContain(DENIED)
})

test('each report shows its figures, its dates and what is hidden', async () => {
  await sale('2025-03-01', 3)
  await sale()
  const dates = { from: '2026-01-01', to: '2026-12-31', asOf: '2026-12-31' }
  const sheet = await report('balance-sheet', dates)
  contains(sheet, ['Balance sheet: Toko Contoh', '1000 Cash', 'IDR 8.00', 'Result so far', 'name="asOf"'])
  expect(sheet).not.toContain('name="from"')
  const result = await report('profit-loss', dates)
  contains(result, ['4000 Income', 'IDR 5.00', '>Result<', 'name="from"', 'value="2026-12-31"'])
  expect(result).not.toContain('IDR 8.00')
  contains(await report('cash-flow', dates), ['Cash at the start', 'IDR 3.00', 'Net change', 'IDR 5.00', 'IDR 8.00'])

  const cash = await accountId(taxpayer, '1000')
  await give(other, ['books.report.view'])
  await signInAs(other)
  await give(other, ['books.account.view'], cash)
  contains(await report('cash-flow', dates), ['2 entries are not shown'])
  contains(await report('profit-loss', dates), ['1 entry is not shown'])
})

test('the combined view has a column for each taxpayer and the report that was chosen', async () => {
  await sale()
  const html = await combined({ asOf: '2026-12-31' })
  contains(html, ['>Toko Contoh</th>', '>Total</th>', '>Assets</td>', '>Result so far</td>', 'IDR 5.00', 'name="asOf"'])
  const flow = await combined({ report: 'cash-flow', from: '2026-01-01', to: '2026-12-31' })
  contains(flow, ['>Operating</td>', '>Cash at the end</td>', 'name="from"'])
  expect(flow).toMatch(/<option value="cash-flow" selected="">/)
  expect(await combined({ report: 'x', asOf: '2026-12-31' })).toBe(html)
})
````

File `tests/e2e/books.spec.ts`:

````ts
import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('a user opens books, saves an entry, changes it and finds it on the balance sheet', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')

  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  const open = page.getByRole('form', { name: 'Buka pembukuan' })
  await expect(open.getByLabel('Mata uang')).toHaveValue('IDR')
  await open.getByLabel('Mata uang').fill('XYZ')
  await open.getByRole('button', { name: 'Buka' }).click()
  await expect(open.getByText('Mata uang tidak dikenal.')).toBeVisible()
  await expect(open.getByLabel('Mata uang')).toHaveValue('XYZ')
  await open.getByLabel('Mata uang').fill('IDR')
  await open.getByRole('button', { name: 'Buka' }).click()

  await page.getByRole('link', { name: 'Jurnal baru' }).click()
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const line = (index: number) => entry.getByRole('listitem').nth(index)
  await entry.getByLabel('Tanggal').fill('2026-03-01')
  await entry.getByLabel('Keterangan').fill('Penjualan pertama')
  await entry.getByRole('button', { name: 'Tambah baris' }).click()
  await expect(entry.getByRole('listitem')).toHaveCount(3)
  await line(2).getByRole('button', { name: 'Hapus baris' }).click()
  await expect(entry.getByRole('listitem')).toHaveCount(2)
  await line(0).getByLabel('Akun').selectOption({ label: '1000 Kas' })
  await line(0).getByLabel('Debit').fill('1500000,50')
  await line(1).getByLabel('Akun').selectOption({ label: '4000 Pendapatan' })
  await line(1).getByLabel('Kredit').fill('1500000')
  await expect(entry.getByText('Selisih')).toContainText('0,50')

  // A refusal keeps everything that was typed and chosen.
  await entry.getByRole('button', { name: 'Simpan' }).click()
  await expect(entry.getByText('Debit dan kredit tidak sama.')).toBeVisible()
  await expect(entry.getByLabel('Tanggal')).toHaveValue('2026-03-01')
  await expect(entry.getByLabel('Keterangan')).toHaveValue('Penjualan pertama')
  await expect(line(0).getByLabel('Akun').locator('option:checked')).toHaveText('1000 Kas')
  await line(1).getByLabel('Kredit').fill('1500000,50')
  await entry.getByRole('button', { name: 'Simpan' }).click()

  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  const its = new URL(page.url()).pathname
  await page.goto(its.replace(/\/entries.*/, ''))
  await expect(page.getByRole('row').filter({ hasText: 'Penjualan pertama' })).toContainText('1.500.000,50')
  await page.getByRole('link', { name: '1', exact: true }).click()

  const change = page.getByRole('form', { name: 'Jurnal' })
  await change.getByRole('listitem').nth(0).getByLabel('Debit').fill('2000000')
  await change.getByRole('listitem').nth(1).getByLabel('Kredit').fill('2000000')
  await change.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(/^Versi 2, /)).toBeVisible()
  await expect(page.getByText(/^Versi 1, /)).toBeVisible()
  await expect(change.getByRole('listitem').nth(0).getByLabel('Debit')).toHaveValue('2000000.00')

  // The form rests on the version just saved, so the next step is not refused.
  await page.getByRole('button', { name: 'Batalkan jurnal' }).click()
  await change.getByRole('button', { name: 'Pulihkan dan simpan' }).click()
  await expect(page.getByText(/^Versi 4, /)).toBeVisible()

  await page.goto(`${its.replace(/\/entries.*/, '')}/reports/balance-sheet?asOf=2026-12-31`)
  await expect(page.getByRole('region', { name: 'Aset' })).toContainText('2.000.000,00')
  await expect(page.getByRole('region', { name: 'Modal' })).toContainText('Hasil berjalan')
})

test('a user adds an account, makes it private and gives access to it', async ({ page }) => {
  const user = await createUser()
  const friend = await createUser({ household: user.household })
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await page.getByRole('link', { name: 'Daftar akun' }).click()

  const form = page.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('1000')
  await form.getByLabel('Nama').fill('Kas Kecil')
  // The group follows the type, and a cash account has none.
  await form.getByLabel('Jenis').selectOption({ label: 'Kewajiban' })
  await expect(form.getByLabel('Kelompok arus kas').locator('option:checked')).toHaveText('Pendanaan')
  await expect(form.getByRole('checkbox')).toHaveCount(0)
  await form.getByLabel('Jenis').selectOption({ label: 'Aset' })
  await form.getByRole('checkbox', { name: 'Kas atau bank' }).click()
  await expect(form.getByLabel('Kelompok arus kas')).toHaveCount(0)
  await form.getByRole('button').click()
  await expect(form.getByText('Kode sudah dipakai.')).toBeVisible()
  await expect(form.getByRole('checkbox')).toBeChecked()
  await form.getByLabel('Kode').fill('1010')
  await form.getByRole('button').click()
  await page.getByRole('link', { name: 'Kas Kecil' }).click()

  const own = page.getByRole('form', { name: 'Pribadi' })
  await own.getByRole('checkbox').click()
  await own.getByRole('button').click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('button', { name: 'Hanya lihat' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByRole('button', { name: `Cabut: ${friend.username}` })).toBeVisible()
  await page.reload()
  await expect(own.getByRole('checkbox')).toBeChecked()

  await page.getByRole('button', { name: 'Hapus' }).click()
  await expect(page).toHaveURL(/\/accounts$/)
  await expect(page.getByRole('link', { name: 'Kas Kecil' })).toHaveCount(0)
})
````

Patch `tests/e2e/shell.spec.ts`:

````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index a765c66..105dc93 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -25,10 +25,10 @@ test('starts in Indonesian and follows the language a member picks', async ({ pa
 })
 
 test('a placeholder page says it is not available yet and marks its entry', async ({ page }) => {
-  await page.goto('/books')
-  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pembukuan')
+  await page.goto('/assistant')
+  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Asisten')
   await expect(page.getByText('Belum tersedia')).toBeVisible()
-  await expect(page.locator('nav [aria-current=page]')).toHaveText('Pembukuan')
+  await expect(page.locator('nav [aria-current=page]')).toHaveText('Asisten')
 })
 
 test('on a phone the menu button opens the navigation', async ({ page }) => {
````

## Sweep

The findings of review #1, from amendment 4 (version 12 of the spec). The code below is given in full; every task writes its test first, sees it fail on its own assertion, and then changes the code. Tests of code that is already right prove themselves by the breaks listed. Each task runs in a worktree of its own: `npm ci` first. Every test run makes a database of its own, so test files may run at the same time in separate commands. No screen text changes. The buttons with `disabled={pending}` stay as they are (#31).

### Task 7: Sweep of the rules and their tests

**Files:**
- Modify: `src/modules/access/username.ts`
- Modify: `src/modules/books/entries.ts`
- Modify: `src/modules/books/accounts.ts`
- Test: `src/modules/access/username.test.ts`
- Test: `src/modules/books/entries.test.ts`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/modules/books/reports.test.ts`
- Test: `src/modules/books/visible.test.ts`
- Test: `src/modules/books/actions.test.ts`

**Interfaces:**
- Depends: 3, 4, 5
- Model: standard
- Produces: `cleanText(typed: string): string` in `src/modules/access/username.ts`; no other name another file sees.

- [ ] **Step 1: Write the failing tests**

`username.test.ts`, two more rows in the table of `cleanName`:

```ts
  ['\0 Contoh\0 Dua \0', 'Contoh Dua'],
  ['\0', null],
```

`entries.test.ts`, after the test "a new entry gets the next number …":

```ts
test('a NUL character is taken out of a description and a memo', async () => {
  const fields = await fieldsOf(taxpayer, '2026-03-01', sale(), { description: '\0 Con\0toh \0' })
  fields.lines[0].memo = '\0 tu\0nai'
  fields.lines[1].memo = '\0'
  expect(await saveEntry(fields)).toMatchObject({ ok: true })
  expect(await versions()).toMatchObject([{ description: 'Contoh' }])
  const memos = await db.selectFrom('books_lines').select('memo').orderBy('position').execute()
  expect(memos).toEqual([{ memo: 'tunai' }, { memo: null }])
})
```

`accounts.test.ts`: beside the other `vi.mock` lines

```ts
vi.mock('./ledger', async (original) => {
  const ledger = await original<typeof import('./ledger')>()
  return { ...ledger, booksOf: vi.fn(ledger.booksOf) }
})
```

with `booksOf` added to the import from `./ledger`, and after the test "adds an account, trimmed":

```ts
test('the name of an account is stored without a NUL character', async () => {
  expect(await add({ name: '\0Piutang\0 Lain' })).toEqual(ok)
  expect(await stored('1300')).toMatchObject({ name: 'Piutang Lain' })
})

test('access that ends while an account is added is a refusal', async () => {
  vi.mocked(booksOf).mockResolvedValueOnce(null)
  expect(await add()).toEqual(refused('denied'))
})
```

Run: `npm test -- src/modules/access/username.test.ts src/modules/books/entries.test.ts src/modules/books/accounts.test.ts`
Expected: FAIL. The rows of `cleanName` fail on their assertion; the NUL tests of the entry and the account throw `invalid byte sequence for encoding "UTF8": 0x00`; the last one throws on destructuring null. Those throws are the defects themselves.

- [ ] **Step 2: Change the code**

`username.ts`:

```ts
/** A text a user typed, trimmed and without NUL characters, which the database refuses. */
export const cleanText = (typed: string) => typed.replaceAll('\0', '').trim()

/** The name of a user, a household or a taxpayer, trimmed; null when it has not 1 to 100 characters. */
export function cleanName(typed: string) {
  const name = cleanText(typed)
  const length = [...name].length
  return length >= 1 && length <= 100 ? name : null
}
```

`entries.ts`: import `cleanText` from `@/modules/access/username`; in `readFields` the description is `const description = cleanText(typed)` and the memo `memo: cleanText(memo) || null`. After `postableAccounts`:

```ts
const postableIds = async (taxpayer: string) => new Set((await postableAccounts(taxpayer)).map(({ id }) => id))
```

and the three places that build that set (`entryOf`, `saveEntry`, `cancelEntry`) become `const postable = await postableIds(taxpayer)`. Nothing else in them changes, the order of the checks included.

`accounts.ts`, the start of `addAccount`, in place of `closed` and the second `booksOf`:

```ts
  const user = await requireUser()
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  if (!books.currency) return refused('notOpened')
  const { keeperId } = books
  if (!(await can('books.account.create', { taxpayer }))) return refused('denied')
```

`closed` stays imported: `onAccount` uses it.

Run the command of step 1 again. Expected: PASS.

- [ ] **Step 3: The tests of code that is already right**

`reports.test.ts`: declare `let owner: string` and take `owner` from `openBooksOfKeeper()` too, import `addPrivateCash`, and add before the test on the time of the household:

```ts
test('each column of the combined view says how many entries its report leaves out', async () => {
  await openBooks(await addTaxpayerOf(keeper, household, 'Warung Contoh'), 'IDR')
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.account.post',
    'books.account.view',
    'books.entry.create',
  ])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  await signInAs(keeper)
  const [{ columns }] = await combined('profit-loss', { ...year, asOf: year.to })
  expect(columns.map(({ name, hidden }) => [name, hidden])).toEqual([
    ['Toko Contoh', 1],
    ['Warung Contoh', 0],
  ])
})
```

`visible.test.ts`, after "a hidden entry without cash is not counted under the cash flow":

```ts
test('a report counts what is hidden up to its last day, and the cash flow only what has cash', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await enter(taxpayer, '2026-03-02', [
    ['5000', 5],
    ['2000', -5],
  ])
  await enter(taxpayer, '2027-01-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  await signInAs(other)
  const dates = { ...year, asOf: year.to }
  expect(await hiddenFrom('cash-flow', taxpayer, dates)).toBe(1)
  expect(await hiddenFrom('profit-loss', taxpayer, dates)).toBe(2)
  expect(await hiddenFrom('balance-sheet', taxpayer, dates)).toBe(2)
})
```

`actions.test.ts`:

- the line on `currency: 'x'` expects `.toEqual({ ok: false, error: 'open.currencyInvalid' })`;
- in "the owner gives access to a private account …" the `give()` that succeeds is `give({ endsOn: '2999-12-31' })`, `grants` also selects ``sql<string>`ends_on::text`.as('ends_on')`` (import `sql` from `kysely`), and the expected grant has `ends_on: '2999-12-31'`;
- a new test after "the forms of an account read their fields …":

```ts
test('an account that is not cash has the group its form names, and an archived one is used again', async () => {
  const stored = () =>
    db
      .selectFrom('books_accounts')
      .select(['is_cash', 'flow', 'archived_at'])
      .where('code', '=', '1300')
      .executeTakeFirstOrThrow()
  const fields = { taxpayer, code: '1300', name: 'Piutang Lain', type: 'asset', flow: 'financing' }
  expect(await actions.addAccount(null, formOf(fields))).toEqual({ ok: true })
  expect(await stored()).toEqual({ is_cash: false, flow: 'financing', archived_at: null })
  const account = await accountId(taxpayer, '1300')
  const changed = { taxpayer, account, code: '1300', name: 'Piutang Lain', flow: 'investing' }
  expect(await actions.changeAccount(null, formOf(changed))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ flow: 'investing' })

  await expect(save({ account: [cash, account] })).rejects.toThrow('redirect to')
  await expect(actions.removeAccount(null, formOf({ taxpayer, account }))).rejects.toThrow('redirect to')
  expect((await stored()).archived_at).not.toBeNull()
  vi.mocked(refresh).mockClear()
  expect(await actions.unarchiveAccount(null, formOf({ taxpayer, account }))).toEqual({ ok: true })
  expect((await stored()).archived_at).toBeNull()
  expect(refresh).toHaveBeenCalledTimes(1)
})
```

Run: `npm test -- src/modules/books/reports.test.ts src/modules/books/visible.test.ts src/modules/books/actions.test.ts`
Expected: PASS.

- [ ] **Step 4: Types, lint, all tests of the two modules, commit**

At the same time, each with its exit code: `npx next typegen && npx tsc --noEmit`, `npm run lint`, `npm test -- src/modules/books`, `npm test -- src/modules/access`. Expected: all pass. Commit the files of this task with the subject `fix: the sweep of the rules of the books (#5)`.

- [ ] **Step 5: Prove the tests of step 3**

After the commit, one at a time, each put back with `git checkout -- <file>`; each must fail on an assertion:

- `src/modules/books/reports.ts`: `hidden: await hiddenFrom(report, id, dates)` becomes `hidden: 0`; run `reports.test.ts`
- `src/modules/books/reports.ts`: `hiddenCount({ taxpayer, to, cashOnly: true })` becomes `hiddenCount({ taxpayer, to })`, then `hiddenCount({ taxpayer, cashOnly: true })`; run `visible.test.ts`
- `src/modules/books/reports.ts`: `hiddenCount({ taxpayer, from, to })` becomes `hiddenCount({ taxpayer, from })`; run `visible.test.ts`
- `src/modules/books/ledger.ts`: `refused('open.currencyInvalid')` becomes `refused('denied')`; run `actions.test.ts`
- `src/modules/books/actions.ts`: `endsOn: text(form, 'endsOn')` becomes `endsOn: ''`; `flow: text(form, 'flow')` becomes `flow: 'operating'`; the body of `unarchiveAccount` calls `accounts.removeAccount`; run `actions.test.ts` after each

### Task 8: Sweep of the pages, the forms and the documents

**Files:**
- Create: `src/components/ui/grant-list.tsx`
- Modify: `src/app/(app)/households/taxpayers/[id]/access/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Modify: `src/modules/books/components/account-form.tsx`
- Modify: `src/modules/books/components/period-form.tsx`
- Modify: `src/modules/access/check.ts`
- Modify: `docs/development.md`
- Modify: `docs/circuit/sectors/access.md`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `src/app/(app)/households/taxpayers/[id]/access/page.test.tsx`
- Test: `tests/e2e/books.spec.ts`

**Interfaces:**
- Depends: 2, 5, 6
- Model: standard
- Produces: `GrantList({ grants, action, hidden })` in `src/components/ui/grant-list.tsx`. `AddAccountForm` keeps its props.

- [ ] **Step 1: Write the failing browser test**

At the end of `tests/e2e/books.spec.ts`. The choice of an owner shows only after a click, so it is tested here and not in the page test.

```ts
test('a user who may only add accounts gets an empty form after each, and may own a cash account', async ({
  page,
  browser,
}) => {
  const keeper = await createUser()
  const friend = await createUser({ household: keeper.household })
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(page, keeper)
  await setUpAndSignIn(theirs, friend)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await page.getByRole('link', { name: 'Akses: Toko Contoh' }).click()
  const access = page.getByRole('form', { name: 'Beri akses' })
  await access.getByLabel('Nama pengguna').fill(friend.username)
  await access.getByRole('checkbox', { name: 'Tambah akun' }).click()
  await access.getByRole('button', { name: 'Simpan' }).click()
  const given = page.getByRole('listitem').filter({ hasText: `(${friend.username})` })
  await expect(given).toContainText('Tambah akun')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Daftar akun' })).toBeVisible()

  await theirs.goto('/books')
  await theirs.getByRole('link', { name: 'Toko Contoh' }).click()
  await theirs.getByRole('link', { name: 'Daftar akun' }).click()
  const form = theirs.getByRole('form', { name: 'Tambah akun' })
  await form.getByLabel('Kode').fill('2100')
  await form.getByLabel('Nama').fill('Utang Lain')
  await form.getByLabel('Jenis').selectOption({ label: 'Kewajiban' })
  await form.getByRole('button').click()
  // They may not see the new account, so the empty form is the only sign that it was added.
  await expect(form.getByLabel('Kode')).toHaveValue('')
  await expect(form.getByLabel('Nama')).toHaveValue('')
  await expect(form.getByLabel('Jenis').locator('option:checked')).toHaveText('Aset')

  await form.getByLabel('Kode').fill('1910')
  await form.getByLabel('Nama').fill('Kas Titipan')
  await form.getByRole('checkbox', { name: 'Kas atau bank' }).click()
  await expect(form.getByLabel('Pemilik').locator('option')).toHaveText([keeper.username, friend.username])
  await form.getByLabel('Pemilik').selectOption({ label: friend.username })
  await form.getByRole('button').click()
  await expect(theirs.getByRole('row').filter({ hasText: 'Kas Titipan' })).toContainText('Pribadi')
  await other.close()
})
```

Run: `npm run test:e2e -- tests/e2e/books.spec.ts`
Expected: the new test FAILS at the first `toHaveValue('')`, which still holds `2100`.

- [ ] **Step 2: The form empties itself**

`account-form.tsx`: the present `AddAccountForm` is renamed `AddAccountFields`, is not exported and loses nothing else; above `type AddProps` nothing changes. After it:

```tsx
/** Adds an account. The form starts again, empty, after each one it adds; a refusal keeps what was typed. */
export function AddAccountForm({ action, ...props }: AddProps) {
  const [added, setAdded] = useState(0)
  const adding: FormAction = async (previous, form) => {
    const answer = await action(previous, form)
    if (answer.ok) setAdded((count) => count + 1)
    return answer
  }

  return <AddAccountFields key={added} action={adding} {...props} />
}
```

`accounts/page.tsx`: the comment about the key and the `key` go: `<AddAccountForm action={addAccount} taxpayer={taxpayer} owners={owners} />`.

Run the command of step 1 again. Expected: 3 tests pass.

- [ ] **Step 3: One list of grants**

`src/components/ui/grant-list.tsx`:

```tsx
import { Strong, Text } from '@/components/catalyst/text'
import type { GrantRow } from '@/modules/access/grants'
import { useTranslations } from 'next-intl'
import type { ComponentProps } from 'react'
import { GrantLines } from './grant-lines'
import { TakeBackButton } from './take-back-button'

type Props = { grants: GrantRow[] } & Pick<ComponentProps<typeof TakeBackButton>, 'action' | 'hidden'>

/** Who has access, what each grant allows, and a button to take it back. */
export function GrantList({ grants, action, hidden }: Props) {
  const t = useTranslations('access.grants')
  if (grants.length === 0) return <Text>{t('none')}</Text>

  return (
    <ul className="max-w-md space-y-6">
      {grants.map((grant) => (
        <li key={grant.id} className="space-y-2">
          <Text>
            <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
          </Text>
          <GrantLines grant={grant} />
          <TakeBackButton
            grantId={grant.id}
            action={action}
            hidden={hidden}
            label={`${t('takeBack')}: ${grant.holder.displayName}`}
          />
        </li>
      ))}
    </ul>
  )
}
```

The account's page renders `<GrantList grants={grants} action={takeBackAccountGrant} hidden={hidden} />` and the access page `<GrantList grants={grants} action={takeBackTaxpayerGrant} hidden={{}} />`, each in place of its "none" text and its `<ul>`. Imports that are no longer used go. The test files of both pages already pin the text for none, the holder, what a grant allows and the button's label; change `page.test.tsx` only if it cannot pass otherwise, and then say why.

- [ ] **Step 4: The page tests and the name**

`books.test.tsx`: import `saveEntry` from `@/modules/books/entries` and `fieldsOf` from `@/modules/books/test-support`. The title "the list of accounts has a form for whoever may add one, which asks for an owner when there is a choice" becomes "the list of accounts has a form for whoever may add one": the second half is tested in the browser. Add:

```ts
test('what touches a private account is counted, named hidden, and linked for nobody else', async () => {
  const cash = await accountId(taxpayer, '1000')
  await addPrivateCash(taxpayer, owner)
  await give(owner, [
    'books.account.post',
    'books.account.view',
    'books.entry.create',
    'books.entry.edit',
    'books.entry.view',
  ])
  await signInAs(owner)
  const transfer = await enter(taxpayer, '2026-03-01', [
    ['1000', 7],
    ['1900', -7],
  ])
  const moved = await enter(taxpayer, '2026-03-02', [
    ['1900', 5],
    ['4000', -5],
  ])
  const lines: [string, number][] = [
    ['1000', 5],
    ['4000', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-02', lines, { entry: moved, version: 1 }))
  await signInAs(keeper)

  expect(await combined({ asOf: '2026-12-31' })).toContain('1 entry is not shown')
  const page = await entryPage(moved)
  expect(page).toContain('This version touches an account you may not see.')
  expect(page).not.toContain('Kas Siti')
  const ledger = await account(cash)
  contains(ledger, ['IDR 7.00', `/entries/${moved}`])
  expect(ledger).not.toContain(`/entries/${transfer}`)
})
```

`period-form.tsx`: `to_` becomes `linkTo`, in its three places.

Run: `npm test -- "src/app/(app)"`. Expected: PASS.

- [ ] **Step 5: The documents**

`src/modules/access/check.ts`, the end of the comment on `Resource`: "Only when the taxpayer itself is the subject may the taxpayer's id come from there, because it is the thing checked." Wrapped at 120 characters.

`docs/circuit/sectors/access.md`, the first line of "How it is built": after "never decides access itself." comes "One exception: only the owner of a cash account says whether it is private, which `books` compares itself, because no grant can give that away." and the line ends `(#5, #11)`.

`docs/development.md`, wrapped at 120 characters:
- in the sentence on a record's own screen, "and the list from `grantsOf`, each grant with `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends." becomes "and `GrantList`, filled from `grantsOf`, which shows each grant with `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends."
- after "an async server component is called and awaited first." comes "A page with async components inside is rendered with `prerenderToNodeStream` of `react-dom/static`, which waits for them."

Run: `python3 <plugin>/scripts/circuit.py check` with the path the dispatch names. Expected: ok.

- [ ] **Step 6: Types, lint, tests, commit**

At the same time, each with its exit code: `npx next typegen && npx tsc --noEmit`, `npm run lint`, `npm test -- "src/app/(app)"`, `npm test -- src/components`. Then `npm run test:e2e`. Expected: all pass, 10 browser tests. Commit the files of this task with the subject `fix: the sweep of the pages of the books (#5, #32)`.

- [ ] **Step 7: Prove the page tests**

After the commit, one at a time, each put back with `git checkout -- <file>`; each must fail on an assertion of the new page test, with `npm test -- "src/app/(app)/books"`:

- `src/app/(app)/books/household/page.tsx`: `<Hidden count={hidden} />` removed
- `src/app/(app)/books/[taxpayer]/entries/[entry]/page.tsx`: `<Text>{t('entry.versionHidden')}</Text>` becomes `null`
- `src/app/(app)/books/[taxpayer]/accounts/[account]/page.tsx`: `visible && maySeeEntries` becomes `maySeeEntries`

And in the browser test, once: `owners.length > 1` in `account-form.tsx` becomes `owners.length > 2`; `npm run test:e2e -- tests/e2e/books.spec.ts` fails at `Pemilik`.
