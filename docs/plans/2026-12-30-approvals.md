# Approvals, and how people and households come and go: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Related people approve that users are added, switched off and on, and move between households, and when a user is gone the successor they named takes over.

**Architecture:** One migration adds two tables, two columns and a function. `request-outcome.ts` holds the rule without a database, `requests.ts` makes, answers and settles requests, `request-kinds.ts` holds who proposes each kind, whom it asks and its step, and `succession.ts` passes on and hands over. `currentUser` settles what is due before it looks anybody up. Four pages and a parallel route with the bars show it.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/17#issuecomment-8004729158 (version 13, Amendments 1 to 3 included)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 33a2b2c
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The rule of §4, in this order: the proposer is not able any more, or for `user_add` left the household: `lapsed`; a refusal, by somebody able or not: `refused`; those who count are the able ones who approved, or who have not answered while the request is younger than 14 days, and three approvals are needed or as many as count when fewer; enough approvals and at least one: `done`; somebody counts: `open`; nobody counts and `user_off`: `objected` after an objection, `done` from 60 days on, else `open`; nobody was asked, there is a proposer, and `user_add` or `user_on`: `done`; else `lapsed`. A day is 24 hours.
- The proposer and the subject are never among the people asked. The people asked are fixed when the request is made.
- Every change of a request locks its row first, does nothing more when it is closed (`requests.closed`), decides again and carries the step out in the same transaction. A step that can no longer be carried out closes the request as `lapsed` and changes nothing else. Any other failure rolls everything back, the answer included; the log names the request and the answer is `requests.failed`.
- `settle()` decides every open request of 14 days or more, the oldest first, each in its own transaction; an error in one is logged and the others go on. `currentUser()` reads the cookie, awaits `settle()`, also without a cookie, and then looks the session up.
- Each function of `requests.ts` asks `requireUser` itself, except `settle`, `openRequest`, `waitingFor` and `makeWay`, whose callers have asked.
- Whom an unrelated user types is `users.notFound`, like a name nobody has. The proposer does not see the household's name in the kinds `user_off`, `user_on`, `household_delete`, `taxpayer_hand_over` and `household_join`; the people asked and the subject do. No request names a taxpayer.
- A setup code is shown once and only its hash is stored. No event holds a name or a code. The actor of an event is the signed-in user whose act caused it, and nobody when time did.
- `events.ts`, `check.ts`, `grants.ts`, `households.ts` and `decide.ts` are not touched: other races edit some of them. `requests.ts` writes the events of this issue itself, as the spec allows.
- This issue declares no action in `access_actions`.
- `src/app/(app)/layout.tsx` keeps the backup notice.
- No REST or JSON endpoint, no route file. No component holds a literal screen text. The screen text is the spec's §8, unchanged, in the namespace `people`.
- The forms use `disabled` on their submit button, as main does. That is known and on purpose.
- No DOM library, no new library. What needs a click is tested in `tests/e2e/`.
- The files under `docs/circuit/` already say what this plan builds.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`), not by retyping. The code was run once as a whole before the plan was written: types, lint, every unit test, every browser test, and a build with a `DATABASE_URL` that no server answers passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks: commit first, make one break, run the named test file, see the named test fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. After the last one `git status --short` is empty.

**While a lap runs:** run only the commands a task names, those that do not depend on each other at the same time. Each run of the tests makes a database of its own, so they do not disturb each other. Breaks are made one after another, because they share the files. Nobody runs `npm run check`, nor `npm run test:e2e` unless the task says so.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the tables, the rule and the texts; everything else reads them |
| 2 | 2 | the three modules import each other, so they come together |
| 3 | 3 | the data and the actions use the functions of Task 2 |
| 4 | 4 | the pages join everything; the browser test needs all of it |
| 5 | 5 | the sweep after review #1: one task, because its small changes share their test files |


### Task 1: The tables, the texts, the rule and the setup

**Files:**
- Create: `db/migrations/20261230000000_access_requests.sql`
- Create: `src/modules/access/request-outcome.ts`
- Modify: `src/modules/access/password.ts`
- Modify: `src/modules/access/sign-in.ts`
- Modify: `src/modules/access/test-support.ts`
- Create: `messages/id/people.json`
- Create: `messages/en/people.json`
- Create: `messages/zh/people.json`
- Modify: `src/db/types.ts`
- Test: `src/modules/access/schema.test.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Test: `src/modules/access/sign-in.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the tables `access_requests` and `access_request_people`; `users.successor_user_id` and `users.added_by`; the function `access_household_approvers(h uuid)`; from `request-outcome.ts` the types `Outcome`, `Asked`, `RequestState`, the times `ANSWER_TIME` and `SILENCE_TIME`, `tally(createdAt, people, now)` and `outcome(request, people, now)`; `oneSpelling` exported from `password.ts`; from `test-support.ts` `useRouter`, `addAbleUser(household, more?)` and `passDays(days)`; the namespace `people`.

The migration comes first, then `npm run db:types`, which writes `src/db/types.ts`: that file is generated and not in this brief.

- [ ] **Step 1: Take over the code and its tests**

`python3 <take.py> <brief>`, then `npm run db:types`. Then `npm run typecheck`.
Expected: no error.

- [ ] **Step 2: Run the tests**

These do not depend on each other: run them at the same time, in one command, each with its own log.

```bash
npm test -- src/modules/access/schema.test.ts src/modules/access/request-outcome.test.ts src/i18n
npm test -- src/modules/access/sign-in.test.ts
```

Expected: every test passes, and nothing is printed that is not a result.

- [ ] **Step 3: Lint and commit**

```bash
npm run lint
git add 'db/migrations/20261230000000_access_requests.sql' 'src/modules/access/request-outcome.ts' 'src/modules/access/password.ts' 'src/modules/access/sign-in.ts' 'src/modules/access/test-support.ts' 'messages/id/people.json' 'messages/en/people.json' 'messages/zh/people.json' 'src/modules/access/schema.test.ts' 'src/modules/access/request-outcome.test.ts' 'src/modules/access/sign-in.test.ts' 'src/db/types.ts'
git commit -m "feat: the tables, the texts and the rule of approvals, and a setup that ends with a switch-off (#17)"
```

- [ ] **Step 4: Prove the tests**

One break at a time, as the Global Constraints say:

| Break | Test file | The test that must fail |
|---|---|---|
| `request-outcome.ts`: `NEEDED = 2` | `request-outcome.test.ts` | takes effect with three approvals |
| `request-outcome.ts`: `< ANSWER_TIME` becomes `<= ANSWER_TIME` | `request-outcome.test.ts` | one approval is enough from day 14 on |
| `request-outcome.ts`: the line with `refuse` asks `able && answer === 'refuse'` of each person | `request-outcome.test.ts` | a refusal ends |
| `request-outcome.ts`: `if (objected) return 'objected'` is deleted | `request-outcome.test.ts` | an objection decides once nobody else counts |
| `request-outcome.ts`: `people.length === 0 && proposer &&` becomes `people.length === 0 &&` | `request-outcome.test.ts` | a request without a proposer never takes effect |
| `sign-in.ts`: the `switched_off_at` condition of `signIn` is deleted | `sign-in.test.ts` | being switched off while the password is checked |
| `sign-in.ts`: the `switched_off_at` condition of the update in `finishSetup` is deleted | `sign-in.test.ts` | being switched off while the password is hashed |
| `sign-in.ts`: the two entries are compared without `oneSpelling` | `sign-in.test.ts` | one password in another spelling |
| `sign-in.ts`: `added_by: null` is deleted | `sign-in.test.ts` | nobody is named as the one who added the user |
| the migration: `or theirs.parent_id = mine.parent_id` is deleted | `schema.test.ts` | access_household_approvers gives the same people |

**The code:**

File `db/migrations/20261230000000_access_requests.sql`:

```sql
-- `successor_user_id` takes over when the user is switched off. `added_by` is set while a user who was added has never
-- been in: the first setup that is finished clears it for good.
alter table users
  add column successor_user_id uuid null references users,
  add column added_by uuid null references users,
  add constraint users_not_their_own_successor check (successor_user_id <> id);

-- A step that waits for approval. The person and the household it is about have no foreign key: a request must not keep
-- one from being deleted, and it outlives them. `detail` holds their names as they were when it was made.
create table access_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null,
  proposer_user_id uuid null references users,
  subject_user_id uuid null,
  household_id uuid null,
  detail jsonb not null default '{}',
  -- What may be asked only once at a time. Null means no limit.
  once text null,
  objected_at timestamptz null,
  closed_at timestamptz null,
  outcome text null check (outcome in ('done', 'refused', 'objected', 'withdrawn', 'lapsed')),
  constraint access_requests_outcome_when_closed check ((outcome is null) = (closed_at is null))
);

create unique index access_requests_once on access_requests (kind, once) where closed_at is null;

-- The people asked, fixed when the request is made.
create table access_request_people (
  request_id uuid not null references access_requests,
  user_id uuid not null references users,
  answer text null check (answer in ('approve', 'refuse')),
  answered_at timestamptz null,
  primary key (request_id, user_id),
  constraint access_request_people_answered check ((answer is null) = (answered_at is null))
);

-- Every user who could approve a step for the household `h`: switched on, setup finished, and in `h`, the one it comes
-- from, one that comes from it, or one that comes from the same household as it does.
create function access_household_approvers(h uuid) returns setof uuid
language sql stable
as $$
  select users.id
  from households mine
  join households theirs
    on theirs.id = mine.id
    or theirs.id = mine.parent_id
    or theirs.parent_id = mine.id
    or theirs.parent_id = mine.parent_id
  join users on users.household_id = theirs.id
  where mine.id = h and users.switched_off_at is null and users.password_hash is not null
$$;
```

File `src/modules/access/request-outcome.ts`:

```ts
/** How a request that waits for approval stands. A rule without a database: `requests.ts` reads what it needs. */
export type Outcome = 'done' | 'refused' | 'objected' | 'withdrawn' | 'lapsed'

/** One of the people asked. `able`: switched on, with a password, now. */
export type Asked = { answer: 'approve' | 'refuse' | null; able: boolean }

export type RequestState = {
  kind: string
  createdAt: Date
  objected: boolean
  /** Null for a request from somebody who is not signed in. `inHousehold`: belongs to the household of the request. */
  proposer: { able: boolean; inHousehold: boolean } | null
}

const DAY = 24 * 60 * 60 * 1000
const NEEDED = 3

/** The time given to the people asked, and the one after which a `user_off` that nobody answers takes effect. */
export const ANSWER_TIME = 14 * DAY
export const SILENCE_TIME = 60 * DAY

/** How many of the people asked count now, how many of those approved, and how many approvals are needed. */
export function tally(createdAt: Date, people: Asked[], now: Date) {
  const waits = now.getTime() - createdAt.getTime() < ANSWER_TIME
  const counting = people.filter(({ able, answer }) => able && (answer === 'approve' || (answer === null && waits)))
  return {
    counting: counting.length,
    approved: counting.filter(({ answer }) => answer === 'approve').length,
    needed: Math.min(NEEDED, counting.length),
  }
}

export function outcome(request: RequestState, people: Asked[], now: Date): 'open' | Outcome {
  const { kind, createdAt, objected, proposer } = request
  if (proposer && (!proposer.able || (kind === 'user_add' && !proposer.inHousehold))) return 'lapsed'
  if (people.some(({ answer }) => answer === 'refuse')) return 'refused'

  const { counting, approved, needed } = tally(createdAt, people, now)
  if (approved > 0 && approved >= needed) return 'done'
  if (counting > 0) return 'open'

  if (kind === 'user_off') {
    if (objected) return 'objected'
    return now.getTime() - createdAt.getTime() >= SILENCE_TIME ? 'done' : 'open'
  }
  // The proposer alone, when there was nobody to ask.
  if (people.length === 0 && proposer && (kind === 'user_add' || kind === 'user_on')) return 'done'
  return 'lapsed'
}
```

Patch `src/modules/access/password.ts`:

```diff
diff --git a/src/modules/access/password.ts b/src/modules/access/password.ts
index 5613f9e..58b071f 100644
--- a/src/modules/access/password.ts
+++ b/src/modules/access/password.ts
@@ -5,7 +5,7 @@ import 'server-only'
 const COST = { log: 17, r: 8, p: 1 }
 
 /** One letter can be typed as other characters on another device. NFKC gives them one spelling. */
-const oneSpelling = (password: string) => password.normalize('NFKC')
+export const oneSpelling = (password: string) => password.normalize('NFKC')
 
 function derive(password: string, salt: Buffer, { log, r, p }: typeof COST) {
   const N = 2 ** log
```

Patch `src/modules/access/sign-in.ts`:

```diff
diff --git a/src/modules/access/sign-in.ts b/src/modules/access/sign-in.ts
index eb7d4da..e9361d6 100644
--- a/src/modules/access/sign-in.ts
+++ b/src/modules/access/sign-in.ts
@@ -8,7 +8,7 @@ import { redirect } from 'next/navigation'
 import QRCode from 'qrcode'
 import { requireUser } from './check'
 import { writeEvent } from './events'
-import { hashPassword, isPassword, isPasswordLength } from './password'
+import { hashPassword, isPassword, isPasswordLength, oneSpelling } from './password'
 import { seal, unseal } from './secret-box'
 import { createSession, endSession, setSignedInCookies } from './session'
 import { hashSetupCode } from './setup-code'
@@ -75,6 +75,8 @@ export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAns
         .where('id', '=', id)
         // A reset in the meantime took this password away.
         .where('password_hash', '=', password_hash)
+        // So did being switched off, which can happen while the password is checked.
+        .where('switched_off_at', 'is', null)
         .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
         .executeTakeFirst()
       if (!numUpdatedRows) return false
@@ -125,7 +127,8 @@ export async function finishSetup(_: SetupAnswer, form: FormData): Promise<Setup
   if (!found) return { ok: false, error: 'invalid' }
   const password = field(form, 'password')
   if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' }
-  if (password !== field(form, 'repeatPassword')) return { ok: false, error: 'passwordMismatch' }
+  if (oneSpelling(password) !== oneSpelling(field(form, 'repeatPassword')))
+    return { ok: false, error: 'passwordMismatch' }
   const key = fromBase32(field(form, 'key'))
   const step = key && acceptedStep(key, field(form, 'code'), null)
   if (!key || step === null) return { ok: false, error: 'codeWrong' }
@@ -141,11 +144,13 @@ export async function finishSetup(_: SetupAnswer, form: FormData): Promise<Setup
         totp_last_step: step,
         setup_code_hash: null,
         setup_code_expires_at: null,
+        added_by: null,
         ...(isLocale(chosen) && { locale: chosen }),
       })
       .where('id', '=', found.id)
       // Of two sent at once the second finds the code used.
       .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
+      .where('switched_off_at', 'is', null)
       .returning(['id', 'locale'])
       .executeTakeFirst()
     if (!user) return null
```

Patch `src/modules/access/test-support.ts`:

```diff
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
index 73dbac6..0ae3253 100644
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -4,7 +4,7 @@
 // and empties the browser with `newBrowser()` before each test. It must import nothing that imports next/headers.
 import { db } from '@/db/client'
 import type { AccessGrants, Users } from '@/db/types'
-import type { Insertable } from 'kysely'
+import { sql, type Insertable } from 'kysely'
 import { createHash, randomBytes } from 'node:crypto'
 
 type Cookie = { name: string; value: string; options?: object }
@@ -34,6 +34,9 @@ export function redirect(to: string): never {
   throw new Error(`redirect to ${to}`)
 }
 
+/** For a component that moves to another page. Nothing here calls it: a click is tested in a browser. */
+export const useRouter = () => ({ push() {} })
+
 export async function addHousehold(parent_id: string | null = null) {
   const household = { name: 'Rumah Contoh', country: 'ID', parent_id }
   return (await db.insertInto('households').values(household).returning('id').executeTakeFirstOrThrow()).id
@@ -45,6 +48,18 @@ export async function addUser(household_id: string, more: Partial<Insertable<Use
   return (await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()).id
 }
 
+/** A user who has finished the setup, so they count as able to approve. */
+export const addAbleUser = (household_id: string, more: Partial<Insertable<Users>> = {}) =>
+  addUser(household_id, { password_hash: 'set', ...more })
+
+/** Makes every open request so many days older. */
+export const passDays = (days: number) =>
+  db
+    .updateTable('access_requests')
+    .set({ created_at: sql`created_at - ${days} * interval '1 day'` })
+    .where('closed_at', 'is', null)
+    .execute()
+
 export async function addTaxpayerOf(keeper_user_id: string, household_id: string, name = 'Contoh') {
   const taxpayer = { keeper_user_id, household_id, name, kind: 'person' }
   return (await db.insertInto('taxpayers').values(taxpayer).returning('id').executeTakeFirstOrThrow()).id
```

File `messages/id/people.json`:

```json
{
  "title": "Orang dan perubahan",
  "users": {
    "add": "Tambah pengguna",
    "displayName": "Nama",
    "username": "Nama pengguna",
    "usernameInvalid": "Nama pengguna harus 3 sampai 32 karakter: a-z, 0-9, titik, garis bawah, atau tanda hubung.",
    "usernameTaken": "Nama pengguna sudah dipakai.",
    "propose": "Ajukan",
    "offOn": "Nonaktifkan atau aktifkan pengguna",
    "off": "Nonaktifkan",
    "on": "Aktifkan",
    "switchedOff": "Dinonaktifkan",
    "notFound": "Pengguna tidak ditemukan.",
    "alreadySo": "Pengguna ini sudah dalam keadaan itu.",
    "self": "Anda tidak dapat memilih diri sendiri.",
    "alreadyOpen": "Permintaan yang sama masih berjalan.",
    "kept": "Wajib pajak yang Anda kelola",
    "access": "Akses",
    "makeCode": "Buat kode penyiapan",
    "codeOnce": "Kode untuk {name}: {code}. Hanya ditampilkan sekali dan berlaku 7 hari. Sampaikan langsung kepada orangnya."
  },
  "successor": {
    "title": "Penerus Anda",
    "hint": "Jika Anda dinonaktifkan, penerus Anda mengambil alih pembukuan yang Anda kelola dan rekening milik Anda.",
    "of": "Anda adalah penerus dari",
    "none": "Belum ditentukan",
    "save": "Simpan",
    "reminder": "Anda belum memiliki penerus. Tentukan sekarang."
  },
  "requests": {
    "title": "Permintaan",
    "waiting": "Menunggu jawaban Anda",
    "aboutYou": "Tentang Anda",
    "yours": "Permintaan Anda",
    "none": "Tidak ada permintaan.",
    "approve": "Setujui",
    "refuse": "Tolak",
    "withdraw": "Batalkan",
    "object": "Saya keberatan",
    "objectHint": "Keberatan Anda ditunjukkan kepada orang yang dapat menyetujui. Jika tidak ada yang menjawab, keberatan Anda menghentikan permintaan ini.",
    "objectAlone": "Tidak ada orang lain yang dapat menyetujui. Keberatan Anda langsung menghentikan permintaan ini.",
    "objected": "{name} keberatan.",
    "count": "{approved} dari {needed} persetujuan",
    "until": "Sampai {date}",
    "unanswered": "Belum ada yang menjawab. Berlaku paling lambat pada {date}, atau lebih cepat jika ada yang menyetujui, kecuali ada yang menolak atau orangnya keberatan.",
    "nobodyAsked": "Tidak ada orang lain yang dapat menyetujui. Berlaku pada {date}, kecuali orangnya keberatan.",
    "closed": "Permintaan ini sudah selesai.",
    "failed": "Terjadi kesalahan dan tidak ada yang disimpan. Coba lagi.",
    "done": "Sudah berlaku.",
    "sent": "Permintaan sudah dibuat. Kelanjutannya ada di halaman Permintaan.",
    "nobody": "Belum ada orang yang dapat menyetujui ini.",
    "notice": "{count} permintaan menunggu jawaban Anda.",
    "offNotice": "Ada permintaan untuk menonaktifkan akun Anda."
  },
  "kinds": {
    "user_add": "{proposer} ingin menambahkan {person} ({username}) ke {household}.",
    "user_off": "{proposer} ingin menonaktifkan {person} ({username}){shown, select, yes { dari {household}} other {}}.",
    "user_on": "{proposer} ingin mengaktifkan kembali {person} ({username}){shown, select, yes { dari {household}} other {}}.",
    "household_join": "{proposer} ingin pindah ke {household}.",
    "household_join_own": "Anda ingin pindah ke rumah tangga {username}.",
    "household_delete": "{proposer} ingin menghapus {shown, select, yes {rumah tangga {household}} other {sebuah rumah tangga kosong}}.",
    "taxpayer_hand_over": "{proposer} ingin menyerahkan pembukuan yang dikelolanya kepada {person} ({username}) di rumah tangga {shown, select, yes {{household}} other {lain}}."
  },
  "move": {
    "title": "Pindah rumah tangga",
    "start": "Mulai rumah tangga sendiri",
    "name": "Nama rumah tangga",
    "join": "Minta bergabung dengan rumah tangga lain",
    "joinWho": "Nama pengguna seseorang di sana",
    "alone": "Rumah tangga ini sudah milik Anda sendiri.",
    "sameHousehold": "Orang ini sudah serumah tangga dengan Anda.",
    "confirm": "Saya mengerti: catatan wajib pajak saya sendiri dan pembukuannya ikut pindah, yang lain tetap di rumah tangga lama.",
    "confirmNeeded": "Centang kotaknya terlebih dahulu.",
    "empty": "Rumah tangga kosong",
    "emptyOne": "Dibuat pada {date}",
    "delete": "Ajukan penghapusan"
  },
  "households": {
    "inUse": "Masih ada sesuatu yang disimpan untuk rumah tangga ini, sehingga belum dapat dihapus."
  },
  "handOver": {
    "title": "Serahkan wajib pajak",
    "to": "Kepada (nama pengguna)",
    "own": "Ini catatan orang itu sendiri",
    "confirm": "Saya mengerti: setelah ini pengelola baru yang memutuskan siapa yang boleh melihat pembukuan ini, dan saya sendiri tidak lagi melihatnya. Rekening yang saya miliki tetap milik saya.",
    "hint": "Kepada orang di rumah tangga Anda, ini langsung berlaku. Kepada orang di rumah tangga lain, orang-orang terkait harus menyetujuinya dahulu.",
    "waits": "Permintaan ini menunggu persetujuan.",
    "hasOwn": "Orang ini sudah memiliki catatan sendiri.",
    "submit": "Serahkan"
  }
}
```

File `messages/en/people.json`:

```json
{
  "title": "People and changes",
  "users": {
    "add": "Add a user",
    "displayName": "Name",
    "username": "User name",
    "usernameInvalid": "The user name needs 3 to 32 characters: a-z, 0-9, dot, underscore or hyphen.",
    "usernameTaken": "This user name is taken.",
    "propose": "Propose",
    "offOn": "Switch a user off or on",
    "off": "Switch off",
    "on": "Switch on",
    "switchedOff": "Switched off",
    "notFound": "No such user.",
    "alreadySo": "This user is already switched that way.",
    "self": "You cannot choose yourself.",
    "alreadyOpen": "The same request is still open.",
    "kept": "Taxpayers you keep",
    "access": "Access",
    "makeCode": "Make a setup code",
    "codeOnce": "Code for {name}: {code}. It is shown once and lasts 7 days. Tell it to the person yourself."
  },
  "successor": {
    "title": "Your successor",
    "hint": "When you are switched off, your successor takes over the books you keep and the accounts you own.",
    "of": "You are the successor of",
    "none": "None named",
    "save": "Save",
    "reminder": "You have no successor. Name one now."
  },
  "requests": {
    "title": "Requests",
    "waiting": "Waiting for your answer",
    "aboutYou": "About you",
    "yours": "Your requests",
    "none": "No requests.",
    "approve": "Approve",
    "refuse": "Refuse",
    "withdraw": "Withdraw",
    "object": "I object",
    "objectHint": "Your objection is shown to the people who can approve. When none of them answers, it stops this request.",
    "objectAlone": "There is nobody else who can approve. Your objection stops this request at once.",
    "objected": "{name} objects.",
    "count": "{approved} of {needed} approvals",
    "until": "Until {date}",
    "unanswered": "Nobody has answered. It takes effect on {date} at the latest, sooner if somebody approves, unless somebody refuses or the person objects.",
    "nobodyAsked": "There is nobody else who can approve. It takes effect on {date} unless the person objects.",
    "closed": "This request is already closed.",
    "failed": "Something went wrong and nothing was saved. Try again.",
    "done": "It has taken effect.",
    "sent": "The request is made. You can follow it on the page Requests.",
    "nobody": "There is nobody yet who can approve this.",
    "notice": "{count, plural, one {# request waits} other {# requests wait}} for your answer.",
    "offNotice": "Somebody has asked to switch your account off."
  },
  "kinds": {
    "user_add": "{proposer} wants to add {person} ({username}) to {household}.",
    "user_off": "{proposer} wants to switch off {person} ({username}){shown, select, yes { of {household}} other {}}.",
    "user_on": "{proposer} wants to switch {person} ({username}){shown, select, yes { of {household}} other {}} on again.",
    "household_join": "{proposer} wants to move into {household}.",
    "household_join_own": "You want to move into the household of {username}.",
    "household_delete": "{proposer} wants to delete {shown, select, yes {the household {household}} other {an empty household}}.",
    "taxpayer_hand_over": "{proposer} wants to hand books they keep over to {person} ({username}) in {shown, select, yes {the household {household}} other {another household}}."
  },
  "move": {
    "title": "Change household",
    "start": "Start a household of your own",
    "name": "Household name",
    "join": "Ask to join another household",
    "joinWho": "User name of somebody there",
    "alone": "You already have a household of your own.",
    "sameHousehold": "This person is already in your household.",
    "confirm": "I understand: my own taxpayer record and its books move with me, everything else stays in the old household.",
    "confirmNeeded": "Tick the box first.",
    "empty": "Empty households",
    "emptyOne": "Started on {date}",
    "delete": "Propose to delete"
  },
  "households": {
    "inUse": "Something is still kept for this household, so it cannot be deleted yet."
  },
  "handOver": {
    "title": "Hand the taxpayer over",
    "to": "To (user name)",
    "own": "This is that person's own record",
    "confirm": "I understand: from then on the new keeper decides who may see these books, and I no longer see them myself. Accounts that I own stay mine.",
    "hint": "To somebody of your household this takes effect at once. To somebody of another household, related people have to approve it first.",
    "waits": "This request waits for approval.",
    "hasOwn": "This person already has a record of their own.",
    "submit": "Hand over"
  }
}
```

File `messages/zh/people.json`:

```json
{
  "title": "成员与变更",
  "users": {
    "add": "添加用户",
    "displayName": "姓名",
    "username": "用户名",
    "usernameInvalid": "用户名须为 3 至 32 个字符：a-z、0-9、点、下划线或连字符。",
    "usernameTaken": "该用户名已被使用。",
    "propose": "提议",
    "offOn": "停用或启用用户",
    "off": "停用",
    "on": "启用",
    "switchedOff": "已停用",
    "notFound": "找不到该用户。",
    "alreadySo": "该用户已处于此状态。",
    "self": "不能选择自己。",
    "alreadyOpen": "相同的请求仍在进行中。",
    "kept": "您管理的纳税人",
    "access": "访问权限",
    "makeCode": "生成设置代码",
    "codeOnce": "{name} 的代码：{code}。仅显示一次，有效期 7 天。请当面告知本人。"
  },
  "successor": {
    "title": "您的继任者",
    "hint": "当您被停用时，继任者将接管您管理的账簿和您拥有的账户。",
    "of": "您是以下用户的继任者",
    "none": "尚未指定",
    "save": "保存",
    "reminder": "您尚未指定继任者。请立即指定。"
  },
  "requests": {
    "title": "请求",
    "waiting": "等待您的答复",
    "aboutYou": "关于您",
    "yours": "您的请求",
    "none": "没有请求。",
    "approve": "同意",
    "refuse": "拒绝",
    "withdraw": "撤回",
    "object": "我反对",
    "objectHint": "您的反对会显示给有权同意的人。如果无人答复，您的反对将终止此请求。",
    "objectAlone": "没有其他人可以批准。您的反对将立即终止此请求。",
    "objected": "{name} 表示反对。",
    "count": "已同意 {approved} / 需 {needed}",
    "until": "截至 {date}",
    "unanswered": "尚无人答复。最迟于 {date} 生效，若有人同意则提前生效；有人拒绝或本人反对则不生效。",
    "nobodyAsked": "没有其他人可以批准。将于 {date} 生效，除非本人反对。",
    "closed": "该请求已结束。",
    "failed": "出现错误，未保存任何内容。请重试。",
    "done": "已生效。",
    "sent": "请求已提交，可在“请求”页面查看进展。",
    "nobody": "目前没有人可以批准此事。",
    "notice": "有 {count} 个请求等待您的答复。",
    "offNotice": "有人请求停用您的账户。"
  },
  "kinds": {
    "user_add": "{proposer} 想将 {person}（{username}）加入 {household}。",
    "user_off": "{proposer} 想停用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
    "user_on": "{proposer} 想重新启用{shown, select, yes { {household} 的} other {}} {person}（{username}）。",
    "household_join": "{proposer} 想迁入 {household}。",
    "household_join_own": "您想迁入 {username} 的家庭。",
    "household_delete": "{proposer} 想删除{shown, select, yes {家庭 {household}} other {一个空的家庭}}。",
    "taxpayer_hand_over": "{proposer} 想将其管理的账簿移交给{shown, select, yes { {household} } other {其他家庭}}的 {person}（{username}）。"
  },
  "move": {
    "title": "更换家庭",
    "start": "建立自己的家庭",
    "name": "家庭名称",
    "join": "申请加入其他家庭",
    "joinWho": "该家庭中某人的用户名",
    "alone": "您已经拥有自己的家庭。",
    "sameHousehold": "此人已在您的家庭中。",
    "confirm": "我明白：我本人的纳税人记录及其账簿随我迁移，其余保留在原家庭。",
    "confirmNeeded": "请先勾选。",
    "empty": "空家庭",
    "emptyOne": "建立于 {date}",
    "delete": "提议删除"
  },
  "households": {
    "inUse": "该家庭名下仍有保存的内容，暂时无法删除。"
  },
  "handOver": {
    "title": "移交纳税人",
    "to": "移交给（用户名）",
    "own": "这是对方本人的记录",
    "confirm": "我明白：此后由新的管理者决定谁可以查看此账簿，我本人将无法再查看。我拥有的账户仍归我所有。",
    "hint": "移交给本家庭成员立即生效；移交给其他家庭的人须先经相关人员同意。",
    "waits": "该请求正在等待同意。",
    "hasOwn": "此人已有本人的记录。",
    "submit": "移交"
  }
}
```

Patch `src/modules/access/schema.test.ts`:

```diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index ce74be5..28badf5 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -40,6 +40,61 @@ test('access_approvers gives the users of the related households who can sign in
   expect(await approvers('never-set-up')).toEqual(['user-a', 'user-b', 'user-c'])
 })
 
+test('access_household_approvers gives the same people for a household, its own users included', async () => {
+  const a = await household('A')
+  const b = await household('B', a.id)
+  const c = await household('C', a.id)
+  const d = await household('D', b.id)
+  const alone = await household('Another tree')
+  const empty = await household('Empty', b.id)
+  for (const [name, { id }] of Object.entries({ a, b, c, d, other: alone })) await user(`user-${name}`, id)
+  await user('switched-off', a.id, { switched_off_at: new Date() })
+  await user('never-set-up', a.id, { password_hash: null })
+
+  const approvers = async ({ id }: { id: string }) => {
+    const { rows } = await sql<{ username: string }>`
+      select username from users where id in (select access_household_approvers(${id})) order by username`.execute(db)
+    return rows.map((row) => row.username)
+  }
+  expect(await approvers(a)).toEqual(['user-a', 'user-b', 'user-c'])
+  expect(await approvers(b)).toEqual(['user-a', 'user-b', 'user-c', 'user-d'])
+  expect(await approvers(d)).toEqual(['user-b', 'user-d'])
+  expect(await approvers(empty)).toEqual(['user-b', 'user-d'])
+  expect(await approvers(alone)).toEqual(['user-other'])
+})
+
+test('nobody succeeds themself, and a request is closed with its outcome and answered with its time', async () => {
+  const { id: household_id } = await household('A')
+  const { id: user_id } = await user('budi', household_id)
+  await expect(db.updateTable('users').set({ successor_user_id: user_id }).execute()).rejects.toThrow(
+    '"users_not_their_own_successor"'
+  )
+  const add = (more: object) =>
+    db
+      .insertInto('access_requests')
+      .values({ kind: 'test', ...more })
+      .returning('id')
+      .execute()
+  await expect(add({ outcome: 'done' })).rejects.toThrow('"access_requests_outcome_when_closed"')
+  await expect(add({ closed_at: new Date() })).rejects.toThrow('"access_requests_outcome_when_closed"')
+  await expect(add({ closed_at: new Date(), outcome: 'open' })).rejects.toThrow('"access_requests_outcome_check"')
+
+  // Once at a time, and again when the first is closed. Without `once` there is no limit.
+  await add({ once: 'x', closed_at: new Date(), outcome: 'lapsed' })
+  const [{ id: request_id }] = await add({ once: 'x' })
+  await expect(add({ once: 'x' })).rejects.toThrow('"access_requests_once"')
+  await add({})
+  await add({})
+
+  const ask = (more: object) =>
+    db
+      .insertInto('access_request_people')
+      .values({ request_id, user_id, ...more })
+      .execute()
+  await expect(ask({ answer: 'approve' })).rejects.toThrow('"access_request_people_answered"')
+  await expect(ask({ answer: 'yes', answered_at: new Date() })).rejects.toThrow('"access_request_people_answer_check"')
+})
+
 test('a user keeps one record of their own person, and a business is nobody', async () => {
   const { id: household_id } = await household('A')
   const { id: keeper_user_id } = await user('budi', household_id)
```

File `src/modules/access/request-outcome.test.ts`:

```ts
import { expect, test } from 'vitest'
import { outcome, tally, type Asked, type RequestState } from './request-outcome'

const start = new Date('2026-01-01T00:00:00Z')
const onDay = (days: number) => new Date(start.getTime() + days * 24 * 60 * 60 * 1000)

const yes: Asked = { answer: 'approve', able: true }
const no: Asked = { answer: 'refuse', able: true }
const silent: Asked = { answer: null, able: true }
const gone = (person: Asked): Asked => ({ ...person, able: false })

const request = (kind: string, more: Partial<RequestState> = {}): RequestState => ({
  kind,
  createdAt: start,
  objected: false,
  proposer: { able: true, inHousehold: true },
  ...more,
})
const decided = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
  outcome(request(kind, more), people, onDay(day))

const kinds = ['user_add', 'user_off', 'user_on', 'household_join', 'taxpayer_hand_over', 'household_delete']
const others = kinds.filter((kind) => kind !== 'user_off')

test.each(kinds)('%s lapses when the proposer is not able any more, also with every approval', (kind) => {
  expect(decided(kind, [yes, yes, yes], 1, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
})

test('only adding a user asks that the proposer still belongs to the household', () => {
  const moved = { proposer: { able: true, inHousehold: false } }
  expect(decided('user_add', [yes], 1, moved)).toBe('lapsed')
  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 1, moved)).toBe('done')
})

test.each(kinds)('%s takes effect with three approvals, or with all when fewer count', (kind) => {
  expect(decided(kind, [yes, yes, silent, silent, silent])).toBe('open')
  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe('done')
  expect(decided(kind, [yes, silent])).toBe('open')
  expect(decided(kind, [yes, yes])).toBe('done')
  expect(decided(kind, [silent])).toBe('open')
})

test.each(kinds)('a refusal ends %s, also after two approvals and by somebody who is switched off since', (kind) => {
  expect(decided(kind, [yes, yes, no])).toBe('refused')
  expect(decided(kind, [yes, gone(no)])).toBe('refused')
  expect(decided(kind, [silent, no], 20)).toBe('refused')
})

test.each(kinds)('of two people asked for %s, one approval is enough from day 14 on', (kind) => {
  expect(decided(kind, [yes, silent], 13.99)).toBe('open')
  expect(decided(kind, [yes, silent], 14)).toBe('done')
})

test.each(kinds)('for %s an approval by somebody who is switched off since does not count', (kind) => {
  expect(decided(kind, [gone(yes), silent])).toBe('open')
  expect(decided(kind, [gone(yes), yes])).toBe('done')
  expect(decided(kind, [yes, gone(silent)])).toBe('done')
})

test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was asked is left', (kind) => {
  expect(decided(kind, [silent, silent], 13.99)).toBe('open')
  expect(decided(kind, [silent, silent], 14)).toBe('lapsed')
  expect(decided(kind, [gone(silent)])).toBe('lapsed')
})

test('switching a user off takes effect after 60 days when nobody is there or nobody answers', () => {
  for (const people of [[], [silent, silent]]) {
    expect(decided('user_off', people, 14)).toBe('open')
    expect(decided('user_off', people, 59.99)).toBe('open')
    expect(decided('user_off', people, 60)).toBe('done')
  }
  expect(decided('user_off', [silent, yes], 20)).toBe('done')
})

test('an objection decides once nobody else counts, also when it was made earlier', () => {
  const objected = { objected: true }
  expect(decided('user_off', [silent], 5, objected)).toBe('open')
  expect(decided('user_off', [silent], 14, objected)).toBe('objected')
  expect(decided('user_off', [silent], 60, objected)).toBe('objected')
  expect(decided('user_off', [], 0, objected)).toBe('objected')
  expect(decided('user_off', [yes], 5, objected)).toBe('done')
})

test('with nobody to ask, the proposer alone adds a user or switches one on, and nothing else', () => {
  expect(others.map((kind) => decided(kind, [], 0))).toEqual(['done', 'done', 'lapsed', 'lapsed', 'lapsed'])
})

test('a request without a proposer never takes effect without an approval', () => {
  const nobody = { proposer: null }
  for (const kind of ['user_add', 'user_on', 'sign_in_reset']) {
    expect(decided(kind, [], 0, nobody)).toBe('lapsed')
    expect(decided(kind, [yes], 0, nobody)).toBe('done')
  }
})

test('counts who counts now, who approved and how many are needed', () => {
  expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1))).toEqual({
    counting: 4,
    approved: 1,
    needed: 3,
  })
  expect(tally(start, [yes, silent], onDay(14))).toEqual({ counting: 1, approved: 1, needed: 1 })
  expect(tally(start, [silent, no], onDay(14))).toEqual({ counting: 0, approved: 0, needed: 0 })
})
```

Patch `src/modules/access/sign-in.test.ts`:

```diff
diff --git a/src/modules/access/sign-in.test.ts b/src/modules/access/sign-in.test.ts
index 25695ca..74169fa 100644
--- a/src/modules/access/sign-in.test.ts
+++ b/src/modules/access/sign-in.test.ts
@@ -101,6 +101,15 @@ test('a reset while the password is checked leaves no session', async () => {
   expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
 })
 
+test('being switched off while the password is checked leaves no session', async () => {
+  vi.mocked(isPassword).mockImplementationOnce(async () => {
+    await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
+    return true
+  })
+  expect(await attempt()).toEqual(answer('failed'))
+  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
+})
+
 test('a code works once, also when it is sent twice at the same time', async () => {
   const same = code()
   const both = await Promise.allSettled([attempt({ code: same }), attempt({ code: same })])
@@ -239,6 +248,34 @@ test('a setup code sent twice at once finishes one setup', async () => {
   expect(await events()).toEqual([['setup_done', user, null, null]])
 })
 
+test('being switched off while the password is hashed leaves no session and no password', async () => {
+  const setupCode = await giveSetupCode()
+  vi.mocked(hashPassword).mockImplementationOnce(async () => {
+    await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
+    return password_hash
+  })
+  expect(await finish(setupCode)).toEqual({ ok: false, error: 'invalid' })
+  expect((await row()).password_hash).toBeNull()
+  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
+})
+
+test('two entries that are one password in another spelling finish the setup', async () => {
+  const setupCode = await giveSetupCode()
+  const typed = { password: 'caf\u00e9 long example', repeatPassword: 'cafe\u0301 long example' }
+  await expect(finish(setupCode, typed)).rejects.toThrow('redirect to /')
+})
+
+test('from the first setup on, nobody is named as the one who added the user', async () => {
+  const setupCode = await giveSetupCode()
+  await db
+    .updateTable('users')
+    .set({ added_by: await addUser(await addHousehold()) })
+    .where('id', '=', user)
+    .execute()
+  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
+  expect((await row()).added_by).toBeNull()
+})
+
 test.each([
   ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
   ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
```

### Task 2: Requests, their kinds, and succession

**Files:**
- Create: `src/modules/access/requests.ts`
- Create: `src/modules/access/request-kinds.ts`
- Create: `src/modules/access/succession.ts`
- Modify: `src/modules/access/session.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/succession.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: from Task 1 the tables, `access_household_approvers`, `outcome`, `tally`, `ANSWER_TIME`, `SILENCE_TIME`, `addAbleUser`, `passDays`, and `finishSetup`, which sets `added_by` to null.
- Produces: from `requests.ts` `Refusal` (its `key` is a screen text), `CannotCarryOut`, `isId`, `isAble`, `dayOf`, `openRequest(input, trx)`, `propose(input, trx)`, `answer(id, given)`, `object(id)`, `withdraw(id)`, `waitingFor(kind, once, proposer)`, `makeWay(kind, once, proposer, trx)`, `settle()`, `openRequests(): Promise<OpenRequest[]>` and the types `Proposed` and `OpenRequest`; from `request-kinds.ts` `steps`, `proposeUser(displayName, username)`, `proposeSwitch(username, 'off' | 'on')`, `proposeJoin(username)`, `proposeDeletion(household)`, `startHousehold(name, country)`, `newUsers()`, `makeSetupCode(user): Promise<string>`; from `succession.ts` `nameSuccessor(username)` and `handOver(taxpayer, username, own)`.

`requests.ts`, `request-kinds.ts`, `succession.ts` and `check.ts` import each other. That is on purpose (the spec's §3): none uses another while it loads, which is why `steps` wraps the two steps of `succession.ts` in arrow functions.

- [ ] **Step 1: Take over the code and its tests**

`python3 <take.py> <brief>`. Then `npm run typecheck`.
Expected: no error.

- [ ] **Step 2: Run the tests**

These do not depend on each other: run them at the same time, in one command, each with its own log.

```bash
npm test -- src/modules/access/requests.test.ts src/modules/access/session.test.ts src/modules/access/check.test.ts
npm test -- src/modules/access/request-kinds.test.ts
npm test -- src/modules/access/succession.test.ts
```

Expected: every test passes, and nothing is printed that is not a result.

- [ ] **Step 3: Lint and commit**

```bash
npm run lint
git add 'src/modules/access/requests.ts' 'src/modules/access/request-kinds.ts' 'src/modules/access/succession.ts' 'src/modules/access/session.ts' 'src/modules/access/requests.test.ts' 'src/modules/access/request-kinds.test.ts' 'src/modules/access/succession.test.ts'
git commit -m "feat: requests that wait for approval, what each kind does, and succession (#17)"
```

- [ ] **Step 4: Prove the tests**

One break at a time, as the Global Constraints say:

| Break | Test file | The test that must fail |
|---|---|---|
| `requests.ts`: `.forUpdate()` of `lock` is deleted | `requests.test.ts` | two last answers at once |
| `requests.ts`: `.where('answer', 'is', null)` of `answer` is deleted | `requests.test.ts` | an answer is given once |
| `requests.ts`: `carryOut` rethrows nothing: `if (!(error instanceof CannotCarryOut)) throw error` is deleted | `requests.test.ts` | a step that fails takes the answer back |
| `requests.ts`: the `try` of `settle` stands around the whole loop | `requests.test.ts` | a request whose step throws stays open |
| `session.ts`: `await settle()` is deleted | `requests.test.ts` | whoever is due to be switched off |
| `session.ts`: `await settle()` stands after `if (!token) return null` | `requests.test.ts` | settles for somebody who is not signed in too |
| `requests.ts`: `household` of `openRequests` is `household ?? null` for everybody | `requests.test.ts` | lists what waits for the user |
| `request-kinds.ts`: `proposeSwitch` skips the refusal of an unrelated proposer | `request-kinds.test.ts` | who may propose to switch a user off |
| `request-kinds.ts`: `added_by` in `switchOn` is always `proposer_user_id` | `request-kinds.test.ts` | switched off by their successor after 60 days |
| `request-kinds.ts`: the lock on the household in `startHousehold` is deleted | `request-kinds.test.ts` | of two who leave their household at once |
| `request-kinds.ts`: `.where('added_by', '=', actor)` of `makeSetupCode` is deleted | `request-kinds.test.ts` | nobody else makes one |
| `succession.ts`: `.forNoKeyUpdate()` of `heirOf` is deleted | `succession.test.ts` | an heir who is switched off at that moment |
| `succession.ts`: `next = one.successor_user_id` in `heirOf` becomes `next = null` | `succession.test.ts` | the chain of successors goes on |
| `succession.ts`: `householdOf(trx, to)` in `handOver` stands before `whyNot` | `succession.test.ts` | a new keeper who moves to another household at that moment |
| `succession.ts`: `asked` of `handOver` is not filtered | `succession.test.ts` | when only the new keeper is related |
| `succession.ts`: the look for `kept` in `handOver` and its refusal are deleted, with `kept.household` replaced by `there.id` | `succession.test.ts` | a hand-over is refused to anyone but the keeper |

**The code:**

File `src/modules/access/requests.ts`:

```ts
import { db } from '@/db/client'
import type { AccessRequests, DB, JsonObject } from '@/db/types'
import { sql, type Selectable, type Transaction } from 'kysely'
import { DatabaseError } from 'pg'
import { cache } from 'react'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { steps } from './request-kinds'
import { ANSWER_TIME, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'

// This module and `check.ts`, `request-kinds.ts` and `succession.ts` import each other. None uses another while it loads.

export type Trx = Transaction<DB>
export type Request = Selectable<AccessRequests>

/** The names are as they were when the request was made. `taxpayer` and `own` belong to `taxpayer_hand_over`. */
export type RequestDetail = {
  person?: string
  username?: string
  household?: string
  taxpayer?: string
  own?: boolean
}

/** A refusal with its screen text: a key of the namespace `people`, or `taxpayers.nameLength` of `access`. */
export class Refusal extends Error {
  readonly key: string

  constructor(key: string) {
    super(key)
    this.key = key
  }
}

/** Thrown by a step that can no longer be carried out. The request then ends as `lapsed`. */
export class CannotCarryOut extends Error {}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export const isId = (text: string) => UUID.test(text)

/** For a query on `users` without an alias: switched on and with a password, as `access_approvers` tells it. */
export const isAble = sql<boolean>`(users.switched_off_at is null and users.password_hash is not null)`

type PeopleEvent = {
  kind:
    | 'request_made'
    | 'request_answered'
    | 'request_objected'
    | 'request_closed'
    | 'user_added'
    | 'user_switched_off'
    | 'user_deleted'
    | 'user_switched_on'
    | 'user_moved'
    | 'household_started'
    | 'household_deleted'
    | 'successor_named'
    | 'taxpayer_handed_over'
    | 'taken_over'
    | 'setup_code_made'
  /** Null when time caused it. */
  actor: string | null
  subject?: string | null
  /** Ids only: never a name or a code. */
  detail?: JsonObject
}

export async function writePeopleEvent(trx: Trx, { kind, actor, subject, detail }: PeopleEvent) {
  await trx
    .insertInto('access_events')
    .values({ kind, actor_user_id: actor, subject_user_id: subject, detail: detail && JSON.stringify(detail) })
    .execute()
}

/** The text of a database error names the constraint, but its detail holds the values, so only the text is written. */
const logFailure = (what: string, error: unknown) =>
  console.error(`${what} failed and was rolled back:`, error instanceof Error ? error.message : error)

/** Runs a change that a person asked for, all of it or nothing. `what` names it in the server's log. */
export async function allOrNothing<T>(what: string, run: (trx: Trx) => Promise<T>): Promise<T> {
  try {
    return await db.transaction().execute(run)
  } catch (error) {
    if (error instanceof Refusal || error instanceof AccessDenied) throw error
    logFailure(what, error)
    throw new Refusal('requests.failed')
  }
}

/** Deletes a user or a household; false when something refers to it. As a trial it is put back at once. */
export async function tryDelete(trx: Trx, table: 'users' | 'households', id: string, trial = false) {
  await sql`savepoint deletion`.execute(trx)
  try {
    await sql`delete from ${sql.table(table)} where id = ${id}`.execute(trx)
  } catch (error) {
    await sql`rollback to savepoint deletion`.execute(trx)
    // foreign_key_violation, and restrict_violation for a reference with `on delete restrict`.
    if (error instanceof DatabaseError && ['23503', '23001'].includes(error.code ?? '')) return false
    throw error
  }
  await (trial ? sql`rollback to savepoint deletion` : sql`release savepoint deletion`).execute(trx)
  return true
}

const about = ({ id, kind }: Request, more: JsonObject) => ({ request: id, kind, ...more })

async function close(trx: Trx, request: Request, outcome: Outcome, actor: string | null) {
  await trx
    .updateTable('access_requests')
    .set({ closed_at: sql`now()`, outcome })
    .where('id', '=', request.id)
    .execute()
  const subject = request.subject_user_id
  await writePeopleEvent(trx, { kind: 'request_closed', actor, subject, detail: about(request, { outcome }) })
}

/** Carries the step out; false, with nothing changed, when it can no longer be. */
async function carryOut(trx: Trx, request: Request, actor: string | null) {
  await sql`savepoint step`.execute(trx)
  try {
    await steps[request.kind](request, trx, actor)
    return true
  } catch (error) {
    if (!(error instanceof CannotCarryOut)) throw error
    await sql`rollback to savepoint step`.execute(trx)
    return false
  }
}

/** Decides a locked, open request, and carries it out and closes it when its time has come. */
async function decide(trx: Trx, request: Request, actor: string | null): Promise<'open' | Outcome> {
  const people = await trx
    .selectFrom('access_request_people')
    .innerJoin('users', 'users.id', 'user_id')
    .select(['answer', isAble.as('able')])
    .where('request_id', '=', request.id)
    .execute()
  const proposer =
    request.proposer_user_id === null
      ? null
      : await trx
          .selectFrom('users')
          .select(['household_id', isAble.as('able')])
          .where('id', '=', request.proposer_user_id)
          .executeTakeFirstOrThrow()

  const state = {
    kind: request.kind,
    createdAt: request.created_at,
    objected: request.objected_at !== null,
    proposer: proposer && { able: proposer.able, inHousehold: proposer.household_id === request.household_id },
  }
  const decided = outcome(state, people as Asked[], new Date())
  if (decided === 'open') return 'open'
  const ended = decided === 'done' && !(await carryOut(trx, request, actor)) ? 'lapsed' : decided
  await close(trx, request, ended, actor)
  return ended
}

/** The request, locked: whoever comes second waits here and then sees what the first left. */
const lock = (trx: Trx, id: string) =>
  trx.selectFrom('access_requests').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()

export type NewRequest = {
  kind: string
  proposer: string | null
  subject?: string
  household?: string
  detail?: RequestDetail
  once?: string
  asked: string[]
}

/** Makes a request and decides it at once. The caller has asked who may propose it. */
export async function openRequest(input: NewRequest, trx: Trx): Promise<{ id: string; outcome: 'open' | Outcome }> {
  const { kind, proposer, subject, household, detail, once } = input
  const request = await trx
    .insertInto('access_requests')
    .values({
      kind,
      proposer_user_id: proposer,
      subject_user_id: subject,
      household_id: household,
      detail: JSON.stringify(detail ?? {}),
      once,
    })
    .returningAll()
    .executeTakeFirstOrThrow()
    .catch((error) => {
      const twice = error instanceof DatabaseError && error.constraint === 'access_requests_once'
      throw twice ? new Refusal('users.alreadyOpen') : error
    })

  const asked = [...new Set(input.asked)].filter((id) => id !== proposer && id !== subject)
  if (asked.length > 0) {
    await trx
      .insertInto('access_request_people')
      .values(asked.map((user_id) => ({ request_id: request.id, user_id })))
      .execute()
  }
  await writePeopleEvent(trx, { kind: 'request_made', actor: proposer, subject, detail: about(request, {}) })
  return { id: request.id, outcome: await decide(trx, request, proposer) }
}

/** What a form that may make a request is told. `done`: the step took effect at once. */
export type Proposed = { ok: true; done: boolean }

/** `openRequest` for a person's proposal. One that lapses at once was overtaken by another change: nothing is kept. */
export async function propose(input: NewRequest, trx: Trx): Promise<Proposed> {
  const { outcome } = await openRequest(input, trx)
  if (outcome === 'lapsed') throw new Refusal('requests.failed')
  return { ok: true, done: outcome === 'done' }
}

/** Changes an open request for the signed-in user, who is refused in `run` when they may not, and decides it again. */
async function change(id: string, run: (trx: Trx, request: Request, user: string) => Promise<void>) {
  const user = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a request')
  await allOrNothing(`the request ${id}`, async (trx) => {
    const request = await lock(trx, id)
    if (!request) throw new AccessDenied('there is no such request')
    if (request.closed_at) throw new Refusal('requests.closed')
    await run(trx, request, user.id)
  })
}

/** For one of the people asked, once. */
export function answer(id: string, given: 'approve' | 'refuse') {
  return change(id, async (trx, request, user) => {
    const { numUpdatedRows } = await trx
      .updateTable('access_request_people')
      .set({ answer: given, answered_at: sql`now()` })
      .where('request_id', '=', request.id)
      .where('user_id', '=', user)
      .where('answer', 'is', null)
      .executeTakeFirst()
    if (!numUpdatedRows) throw new AccessDenied('the user has no answer to give')
    const detail = about(request, { answer: given })
    await writePeopleEvent(trx, { kind: 'request_answered', actor: user, subject: request.subject_user_id, detail })
    await decide(trx, request, user)
  })
}

/** For the person whom a `user_off` is about. */
export function object(id: string) {
  return change(id, async (trx, request, user) => {
    if (request.kind !== 'user_off' || request.subject_user_id !== user) throw new AccessDenied('not theirs to object')
    if (request.objected_at) return
    const objected = await trx
      .updateTable('access_requests')
      .set({ objected_at: sql`now()` })
      .where('id', '=', request.id)
      .returningAll()
      .executeTakeFirstOrThrow()
    await writePeopleEvent(trx, { kind: 'request_objected', actor: user, subject: user, detail: about(request, {}) })
    await decide(trx, objected, user)
  })
}

/** For the proposer. */
export function withdraw(id: string) {
  return change(id, async (trx, request, user) => {
    if (request.proposer_user_id !== user) throw new AccessDenied('not theirs to withdraw')
    await close(trx, request, 'withdrawn', user)
  })
}

const openWith = (kind: string, once: string) =>
  db.selectFrom('access_requests').where('kind', '=', kind).where('once', '=', once).where('closed_at', 'is', null)

/** Whether the user's own request of this kind for `once` is open. The caller has asked who may know. */
export async function waitingFor(kind: string, once: string, proposer: string) {
  const open = await openWith(kind, once).select('id').where('proposer_user_id', '=', proposer).executeTakeFirst()
  return open !== undefined
}

/** Closes an open request of this kind for `once` that somebody else made. False when the user's own is in the way. */
export async function makeWay(kind: string, once: string, proposer: string, trx: Trx) {
  const open = await trx
    .selectFrom('access_requests')
    .selectAll()
    .where('kind', '=', kind)
    .where('once', '=', once)
    .where('closed_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!open) return true
  if (open.proposer_user_id === proposer) return false
  await close(trx, open, 'lapsed', proposer)
  return true
}

/**
 * Decides every request whose time is up. Nothing on the server runs by the clock, so `currentUser` calls it before it
 * looks the session up. React keeps it to once for one render.
 */
export const settle = cache(async () => {
  const due = await db
    .selectFrom('access_requests')
    .select('id')
    .where('closed_at', 'is', null)
    .where('created_at', '<=', new Date(Date.now() - ANSWER_TIME))
    .orderBy('created_at')
    .execute()
  for (const { id } of due) {
    try {
      await db.transaction().execute(async (trx) => {
        const request = await lock(trx, id)
        if (request && !request.closed_at) await decide(trx, request, null)
      })
    } catch (error) {
      // The others go on, so no request can shut people out.
      logFailure(`the request ${id}`, error)
    }
  }
})

export type OpenRequest = {
  id: string
  kind: string
  /** What the signed-in user is to it. */
  role: 'asked' | 'subject' | 'proposer'
  /** Display names; the household is null for a proposer whom it is not told. */
  proposer: string | null
  person?: string
  username?: string
  household: string | null
  /** While somebody counts, the approvals; null when nobody does any more. */
  approvals: { approved: number; needed: number } | null
  anybodyAsked: boolean
  /** The day in UTC on which the time given ends; null when nobody counts and time will not carry it out. */
  until: string | null
  objected: boolean
}

/** The day of a time, in UTC. */
export const dayOf = (time: Date) => time.toISOString().slice(0, 10)

/** The open requests that wait for the signed-in user, are about them, or were made by them, newest first. */
export async function openRequests(): Promise<OpenRequest[]> {
  const { id: user } = await requireUser()
  const rows = await db
    .selectFrom('access_requests')
    .leftJoin('users as proposer', 'proposer.id', 'proposer_user_id')
    .selectAll('access_requests')
    .select('proposer.display_name as proposer_name')
    .where('closed_at', 'is', null)
    .where((eb) =>
      eb.or([
        eb('proposer_user_id', '=', user),
        eb('subject_user_id', '=', user),
        eb.exists(
          eb
            .selectFrom('access_request_people')
            .select('user_id')
            .whereRef('request_id', '=', 'access_requests.id')
            .where('user_id', '=', user)
            .where('answer', 'is', null)
        ),
      ])
    )
    .orderBy('access_requests.created_at', 'desc')
    .execute()
  if (rows.length === 0) return []

  const people = await db
    .selectFrom('access_request_people')
    .innerJoin('users', 'users.id', 'user_id')
    .select(['request_id', 'answer', isAble.as('able')])
    .where(
      'request_id',
      'in',
      rows.map(({ id }) => id)
    )
    .execute()

  return rows.map((row) => {
    const role = row.proposer_user_id === user ? 'proposer' : row.subject_user_id === user ? 'subject' : 'asked'
    const { person, username, household } = row.detail as RequestDetail
    const asked = people.filter(({ request_id }) => request_id === row.id) as Asked[]
    const { counting, approved, needed } = tally(row.created_at, asked, new Date())
    const time = counting > 0 ? ANSWER_TIME : row.kind === 'user_off' ? SILENCE_TIME : null
    return {
      id: row.id,
      kind: row.kind,
      role,
      proposer: row.proposer_name,
      person,
      username,
      // Only the people asked and the subject are told which household it is; a new user's is the proposer's own.
      household: role === 'proposer' && row.kind !== 'user_add' ? null : (household ?? null),
      approvals: counting > 0 ? { approved, needed } : null,
      anybodyAsked: asked.length > 0,
      until: time === null ? null : dayOf(new Date(row.created_at.getTime() + time)),
      objected: row.objected_at !== null,
    }
  })
}
```

File `src/modules/access/request-kinds.ts`:

```ts
import { db } from '@/db/client'
import { sql } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { countries } from './countries'
import {
  allOrNothing,
  CannotCarryOut,
  isAble,
  isId,
  propose,
  Refusal,
  tryDelete,
  writePeopleEvent,
  type Proposed,
  type Request,
  type RequestDetail,
  type Trx,
} from './requests'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
import { carryOutHandOver, switchOff } from './succession'
import { cleanName, cleanUsername } from './username'

type Step = (request: Request, trx: Trx, actor: string | null) => Promise<void>

/** What each kind of request does when it takes effect. A new kind is one more entry here, with a function to propose it. */
export const steps: Record<string, Step> = {
  user_add: addUser,
  user_off: (...of) => switchOff(...of),
  user_on: switchOn,
  household_join: joinHousehold,
  taxpayer_hand_over: (...of) => carryOutHandOver(...of),
  household_delete: deleteHousehold,
}

/** Everybody who could approve a step for the user, without the user. */
export async function approversOf(trx: Trx, user: string) {
  const { rows } = await sql<{ id: string }>`select access_approvers(${user}) as id`.execute(trx)
  return rows.map(({ id }) => id)
}

async function householdApproversOf(trx: Trx, household: string) {
  const { rows } = await sql<{ id: string }>`select access_household_approvers(${household}) as id`.execute(trx)
  return rows.map(({ id }) => id)
}

/** Another user by the name typed in a form, switched off or not. */
export async function otherUser(trx: Trx, typed: string, self: string) {
  const username = cleanUsername(typed)
  const found =
    username &&
    (await trx
      .selectFrom('users')
      .innerJoin('households', 'households.id', 'household_id')
      .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
      .select(['successor_user_id', 'switched_off_at', isAble.as('able')])
      .where('username', '=', username)
      .executeTakeFirst())
  if (!found) throw new Refusal('users.notFound')
  if (found.id === self) throw new Refusal('users.self')
  return found
}

/** The household of a user, as it is now. */
export const householdOf = (trx: Trx, user: string) =>
  trx
    .selectFrom('users')
    .innerJoin('households', 'households.id', 'household_id')
    .select(['households.id', 'households.name'])
    .where('users.id', '=', user)
    .executeTakeFirstOrThrow()

export async function proposeUser(displayName: string, typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  const person = cleanName(displayName)
  if (!person) throw new Refusal('taxpayers.nameLength')
  const username = cleanUsername(typed)
  if (!username) throw new Refusal('users.usernameInvalid')

  return allOrNothing('adding a user', async (trx) => {
    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
    if (taken) throw new Refusal('users.usernameTaken')
    const { id: household, name } = await householdOf(trx, proposer)
    const detail = { person, username, household: name }
    const asked = await approversOf(trx, proposer)
    return propose({ kind: 'user_add', proposer, household, detail, once: username, asked }, trx)
  })
}

async function addUser({ proposer_user_id, household_id, detail }: Request, trx: Trx, actor: string | null) {
  const { person, username } = detail as RequestDetail
  const { id } = await trx
    .insertInto('users')
    .values({ username: username!, display_name: person!, household_id: household_id!, added_by: proposer_user_id })
    .returning('id')
    .executeTakeFirstOrThrow()
    .catch((error) => {
      const taken = error instanceof DatabaseError && error.constraint === 'users_username_key'
      throw taken ? new CannotCarryOut('the user name was taken meanwhile') : error
    })
  await writePeopleEvent(trx, { kind: 'user_added', actor, subject: id, detail: { household: household_id } })
}

/** Proposes to switch a user off, or on again. For a person related to them, or the successor they named. */
export async function proposeSwitch(typed: string, to: 'off' | 'on'): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('switching a user', async (trx) => {
    const { id: subject, person, username, ...user } = await otherUser(trx, typed, proposer)
    const asked = await approversOf(trx, subject)
    // Whether the name exists is not told to somebody who has nothing to do with the user.
    if (!asked.includes(proposer) && user.successor_user_id !== proposer) throw new Refusal('users.notFound')
    if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
    const detail = { person, username, household: user.household }
    const about = { subject, household: user.household_id, detail, once: subject }
    return propose({ kind: `user_${to}`, proposer, ...about, asked }, trx)
  })
}

async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx, actor: string | null) {
  const user = await trx
    .updateTable('users')
    .set({
      switched_off_at: null,
      // Somebody who has never been in needs a code, which the proposer makes. For anyone else it stays null.
      added_by: sql`case when added_by is not null then ${proposer_user_id}::uuid end`,
    })
    .where('id', '=', subject_user_id)
    .where('switched_off_at', 'is not', null)
    .returning(['id', 'household_id as household'])
    .executeTakeFirst()
  if (!user) throw new CannotCarryOut('the user is gone or switched on already')
  const { id: subject, household } = user
  await writePeopleEvent(trx, { kind: 'user_switched_on', actor, subject, detail: { household } })
}

/** The own record goes with the user, and everything under it, because that names the taxpayer only. */
async function move(trx: Trx, user: string, household: string, actor: string | null) {
  const { id: from } = await householdOf(trx, user)
  await trx.updateTable('users').set({ household_id: household }).where('id', '=', user).execute()
  await trx
    .updateTable('taxpayers')
    .set({ household_id: household })
    .where('keeper_user_id', '=', user)
    .where('is_self', '=', true)
    .execute()
  await writePeopleEvent(trx, { kind: 'user_moved', actor, subject: user, detail: { household, from } })
}

/** Starts a household that comes from the signed-in user's own, and moves the user there. */
export async function startHousehold(typed: string, country: string) {
  const { id: user } = await requireUser()
  if (!countries.includes(country)) throw new AccessDenied('a country that is not offered')
  const name = cleanName(typed)
  if (!name) throw new Refusal('taxpayers.nameLength')

  await allOrNothing('starting a household', async (trx) => {
    const { id: parent_id } = await householdOf(trx, user)
    // Of two who leave at once, the second waits here and finds themself alone.
    await trx.selectFrom('households').select('id').where('id', '=', parent_id).forNoKeyUpdate().execute()
    const other = await trx
      .selectFrom('users')
      .select('id')
      .where('household_id', '=', parent_id)
      .where('id', '<>', user)
      .where(isAble)
      .executeTakeFirst()
    if (!other) throw new Refusal('move.alone')

    const { id: household } = await trx
      .insertInto('households')
      .values({ name, country, parent_id })
      .returning('id')
      .executeTakeFirstOrThrow()
    const detail = { household, from: parent_id }
    await writePeopleEvent(trx, { kind: 'household_started', actor: user, subject: user, detail })
    await move(trx, user, household, user)
  })
}

/** Asks to join the household of the user whose name was typed. */
export async function proposeJoin(typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('joining a household', async (trx) => {
    const there = await otherUser(trx, typed, proposer)
    if (!there.able) throw new Refusal('users.notFound')
    const { id: own } = await householdOf(trx, proposer)
    if (there.household_id === own) throw new Refusal('move.sameHousehold')
    const detail = { username: there.username, household: there.household }
    const asked = await householdApproversOf(trx, there.household_id)
    const about = { household: there.household_id, detail, once: proposer }
    return propose({ kind: 'household_join', proposer, ...about, asked }, trx)
  })
}

async function joinHousehold({ proposer_user_id, household_id }: Request, trx: Trx, actor: string | null) {
  const there = await trx
    .selectFrom('households')
    .select('id')
    .where('id', '=', household_id)
    .forKeyShare()
    .executeTakeFirst()
  if (!there) throw new CannotCarryOut('the household is gone')
  await move(trx, proposer_user_id!, there.id, actor)
}

/** Proposes to delete a household to which nothing refers. For a person related to it. */
export async function proposeDeletion(id: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a household')
  return allOrNothing('deleting a household', async (trx) => {
    const approvers = await householdApproversOf(trx, id)
    if (!approvers.includes(proposer)) throw new AccessDenied('not related to the household')
    // Its users, its taxpayers and the households that come from it refer to it, like anything another part keeps.
    if (!(await tryDelete(trx, 'households', id, true))) throw new Refusal('households.inUse')
    const asked = approvers.filter((user) => user !== proposer)
    if (asked.length === 0) throw new Refusal('requests.nobody')
    const household = await trx
      .selectFrom('households')
      .select(['id', 'name'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    const about = { household: household.id, detail: { household: household.name }, once: household.id }
    return propose({ kind: 'household_delete', proposer, ...about, asked }, trx)
  })
}

async function deleteHousehold({ household_id }: Request, trx: Trx, actor: string | null) {
  const there = await trx
    .selectFrom('households')
    .select('id')
    .where('id', '=', household_id)
    .forUpdate()
    .executeTakeFirst()
  if (!there || !(await tryDelete(trx, 'households', there.id))) throw new CannotCarryOut('gone or in use')
  await writePeopleEvent(trx, { kind: 'household_deleted', actor, detail: { household: there.id } })
}

/** The users whom the signed-in user added and who have never been in. */
export async function newUsers() {
  const { id } = await requireUser()
  return db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name'])
    .where('added_by', '=', id)
    .where('switched_off_at', 'is', null)
    .orderBy('display_name')
    .execute()
}

/** A new setup code for one of the `newUsers`, in place of the one before. It is told once and only its hash is stored. */
export async function makeSetupCode(id: string) {
  const { id: actor } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a user')
  const code = newSetupCode()
  await allOrNothing('making a setup code', async (trx) => {
    const user = await trx
      .updateTable('users')
      .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
      .where('id', '=', id)
      .where('added_by', '=', actor)
      .where('switched_off_at', 'is', null)
      .returning('id')
      .executeTakeFirst()
    if (!user) throw new AccessDenied('not a new user of theirs')
    await writePeopleEvent(trx, { kind: 'setup_code_made', actor, subject: user.id })
  })
  return code
}
```

File `src/modules/access/succession.ts`:

```ts
import { sql } from 'kysely'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { approversOf, householdOf, otherUser } from './request-kinds'
import {
  allOrNothing,
  CannotCarryOut,
  isAble,
  isId,
  makeWay,
  propose,
  Refusal,
  tryDelete,
  writePeopleEvent,
  type Proposed,
  type Request,
  type RequestDetail,
  type Trx,
} from './requests'

/** Names who takes over when the signed-in user is switched off. */
export async function nameSuccessor(typed: string) {
  const { id: user } = await requireUser()
  await allOrNothing('naming a successor', async (trx) => {
    const { id: successor, able } = await otherUser(trx, typed, user)
    if (!able) throw new Refusal('users.notFound')
    await trx.updateTable('users').set({ successor_user_id: successor }).where('id', '=', user).execute()
    await writePeopleEvent(trx, { kind: 'successor_named', actor: user, subject: user, detail: { successor } })
  })
}

/** The step of `user_off`: deletes the user when nothing refers to them, and otherwise switches them off and passes on. */
export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: string | null) {
  const user = await trx
    .selectFrom('users')
    .select(['id', 'household_id as household', 'successor_user_id'])
    .where('id', '=', subject_user_id)
    .where('switched_off_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!user) throw new CannotCarryOut('the user is gone or switched off already')

  const { id: subject, household } = user
  if (await tryDelete(trx, 'users', subject)) {
    await writePeopleEvent(trx, { kind: 'user_deleted', actor, subject, detail: { household } })
    return
  }
  await trx
    .updateTable('users')
    .set({ switched_off_at: sql`now()` })
    .where('id', '=', subject)
    .execute()
  await trx.deleteFrom('sessions').where('user_id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'user_switched_off', actor, subject, detail: { household } })

  const heir = await heirOf(trx, subject, user.successor_user_id)
  if (heir) await passOn(trx, subject, heir, actor)
}

/** The first able user along the chain of successors. Each is locked before the look, so the heir stays able. */
async function heirOf(trx: Trx, user: string, successor: string | null) {
  const seen = new Set([user])
  let next = successor
  while (next && !seen.has(next)) {
    seen.add(next)
    const one = await trx
      .selectFrom('users')
      .select(['id', 'successor_user_id', isAble.as('able')])
      .where('id', '=', next)
      .forNoKeyUpdate()
      .executeTakeFirstOrThrow()
    if (one.able) return one.id
    next = one.successor_user_id
  }
  return null
}

/** Gives the heir every taxpayer the user kept, and every record of any part with an `owner_user_id`. */
async function passOn(trx: Trx, from: string, heir: string, actor: string | null) {
  const taken = (detail: { taxpayer: string } | { table: string; record: string }) =>
    writePeopleEvent(trx, { kind: 'taken_over', actor, subject: heir, detail: { from, ...detail } })

  const kept = await trx
    .updateTable('taxpayers')
    .set({ keeper_user_id: heir, is_self: false })
    .where('keeper_user_id', '=', from)
    .returning('id')
    .execute()
  for (const { id } of kept) await taken({ taxpayer: id })

  const { rows: tables } = await sql<{ name: string }>`
    select distinct pg_class.relname as name
    from pg_constraint
    join pg_class on pg_class.oid = conrelid and relnamespace = 'public'::regnamespace
    join pg_attribute on attrelid = conrelid and attnum = any (conkey)
    where contype = 'f' and confrelid = 'public.users'::regclass and attname = 'owner_user_id'
    order by name`.execute(trx)
  for (const { name: table } of tables) {
    const { rows } = await sql<{ id: string }>`
      update ${sql.table(`public.${table}`)} set owner_user_id = ${heir} where owner_user_id = ${from} returning id
    `.execute(trx)
    for (const { id } of rows) await taken({ table, record: id })
  }
}

type HandOver = { taxpayer: string; from: string; to: string; own: boolean }

/** Why the taxpayer cannot be handed over, or null. It locks both rows, so the answer holds until the commit. */
async function whyNot(trx: Trx, { taxpayer, from, to, own }: HandOver) {
  const record = await trx
    .selectFrom('taxpayers')
    .select('kind')
    .where('id', '=', taxpayer)
    .where('keeper_user_id', '=', from)
    .forUpdate()
    .executeTakeFirst()
  if (!record || (own && record.kind !== 'person')) return 'denied'
  const keeper = await trx
    .selectFrom('users')
    .select(isAble.as('able'))
    .where('id', '=', to)
    .forNoKeyUpdate()
    .executeTakeFirst()
  if (!keeper?.able) return 'users.notFound'
  if (!own) return null
  const theirs = await trx
    .selectFrom('taxpayers')
    .select('id')
    .where('keeper_user_id', '=', to)
    .where('is_self', '=', true)
    .executeTakeFirst()
  return theirs ? 'handOver.hasOwn' : null
}

async function give(trx: Trx, { taxpayer, from, to, own }: HandOver, actor: string | null) {
  await trx
    .updateTable('taxpayers')
    .set({ keeper_user_id: to, is_self: own })
    // A person's own record lives where they do.
    .$if(own, (update) =>
      update.set((eb) => ({
        household_id: eb.selectFrom('users').select('household_id').where('users.id', '=', to).$asScalar().$notNull(),
      }))
    )
    .where('id', '=', taxpayer)
    .execute()
  await writePeopleEvent(trx, { kind: 'taxpayer_handed_over', actor, subject: to, detail: { taxpayer, from } })
}

/** Hands a taxpayer to another keeper: at once within the household, and otherwise by a request. `own`: it is their own. */
export async function handOver(id: string, typed: string, own: boolean): Promise<Proposed> {
  const { id: from } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a taxpayer')
  const taxpayer = id.toLowerCase()

  return allOrNothing('handing a taxpayer over', async (trx) => {
    if (!(await makeWay('taxpayer_hand_over', taxpayer, from, trx))) throw new Refusal('users.alreadyOpen')
    // Before the name is looked up: whoever is not the keeper learns nothing about user names.
    const kept = await trx
      .selectFrom('taxpayers')
      .innerJoin('users', 'users.id', 'keeper_user_id')
      .select('users.household_id as household')
      .where('taxpayers.id', '=', taxpayer)
      .where('keeper_user_id', '=', from)
      .executeTakeFirst()
    if (!kept) throw new AccessDenied('not the keeper')

    const { id: to, person, username } = await otherUser(trx, typed, from)
    const change = { taxpayer, from, to, own }
    const reason = await whyNot(trx, change)
    if (reason === 'denied') throw new AccessDenied('not the keeper, or a business as an own record')
    if (reason) throw new Refusal(reason)
    // Read now that the new keeper's row is locked: a move in between would let the books leave without approval.
    const there = await householdOf(trx, to)
    if (there.id === kept.household) {
      await give(trx, change, from)
      return { ok: true, done: true }
    }

    const asked = (await approversOf(trx, from)).filter((user) => user !== to)
    if (asked.length === 0) throw new Refusal('requests.nobody')
    const detail = { person, username, household: there.name, taxpayer, own }
    const about = { subject: to, household: there.id, detail, once: taxpayer }
    return propose({ kind: 'taxpayer_hand_over', proposer: from, ...about, asked }, trx)
  })
}

export async function carryOutHandOver(request: Request, trx: Trx, actor: string | null) {
  const { taxpayer, own } = request.detail as RequestDetail
  const change = {
    taxpayer: taxpayer!,
    from: request.proposer_user_id!,
    to: request.subject_user_id!,
    own: own === true,
  }
  const reason = await whyNot(trx, change)
  if (reason) throw new CannotCarryOut(reason)
  await give(trx, change, actor)
}
```

Patch `src/modules/access/session.ts`:

```diff
diff --git a/src/modules/access/session.ts b/src/modules/access/session.ts
index 6dda521..c88cde7 100644
--- a/src/modules/access/session.ts
+++ b/src/modules/access/session.ts
@@ -6,6 +6,7 @@ import { cookies, headers } from 'next/headers'
 import { createHash, randomBytes } from 'node:crypto'
 import { cache } from 'react'
 import 'server-only'
+import { settle } from './requests'
 import { sessionCookie, sessionCookieOptions } from './session-cookie'
 
 export type User = { id: string; username: string; displayName: string; householdId: string; locale: Locale }
@@ -42,7 +43,10 @@ export async function endSession() {
  * for one render, and an action reads it again.
  */
 export const currentUser = cache(async (): Promise<User | null> => {
+  // The cookie first: it makes the page one per request, so a build, which may have no database, stops here.
   const token = (await cookies()).get(sessionCookie)?.value
+  // Before anybody is looked up, so nobody gets a user from before a request that is due.
+  await settle()
   if (!token) return null
 
   const found = await db
```

File `src/modules/access/requests.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AccessDenied, currentUser } from './check'
import { proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
import { answer, makeWay, object, openRequests, settle, waitingFor, withdraw } from './requests'
import { addAbleUser, addHousehold, newBrowser, passDays, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let budi: string
let siti: string
let joko: string
let wati: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh' })
  wati = await addAbleUser(household, { username: 'wati', display_name: 'Wati Contoh' })
  await signInAs(budi)
})
afterEach(() => {
  vi.restoreAllMocks()
})

const as = async <T>(user: string, act: () => Promise<T>) => {
  await signInAs(user)
  return act()
}
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').orderBy('kind').execute()
const outcomes = async () => (await requests()).map(({ outcome }) => outcome)
const events = async (...kinds: string[]) =>
  db
    .selectFrom('access_events')
    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .where('kind', 'in', kinds)
    .orderBy('id')
    .execute()
const usernames = async () =>
  (await db.selectFrom('users').select('username').orderBy('username').execute()).map(({ username }) => username)
const switchedOff = async (user: string) =>
  (await db.selectFrom('users').select('switched_off_at').where('id', '=', user).executeTakeFirstOrThrow())
    .switched_off_at !== null
const failing = () => vi.spyOn(console, 'error').mockImplementation(() => {})

async function addingAri() {
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: false })
  return (await requests())[0].id
}

test('the third approval of three carries the step out, with who gave it as the actor', async () => {
  const id = await addingAri()
  const asked = await db.selectFrom('access_request_people').select('user_id').execute()
  expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko, wati].sort())

  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'approve'))
  expect(await usernames()).not.toContain('ari')
  await as(wati, () => answer(id, 'approve'))
  expect(await usernames()).toContain('ari')
  expect(await outcomes()).toEqual(['done'])

  const about = { request: id, kind: 'user_add' }
  expect(await events('request_made', 'request_answered', 'request_closed')).toEqual([
    { kind: 'request_made', actor: budi, subject: null, detail: about },
    ...[siti, joko, wati].map((actor) => ({
      kind: 'request_answered',
      actor,
      subject: null,
      detail: { ...about, answer: 'approve' },
    })),
    { kind: 'request_closed', actor: wati, subject: null, detail: { ...about, outcome: 'done' } },
  ])
  expect(await events('user_added')).toMatchObject([{ actor: wati, detail: { household } }])
})

test('one refusal stops it, and nothing is changed', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'refuse'))
  expect(await outcomes()).toEqual(['refused'])
  expect(await usernames()).not.toContain('ari')
  await expect(as(wati, () => answer(id, 'approve'))).rejects.toThrow('requests.closed')
})

test('an answer is given once, by somebody who was asked', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  await expect(answer(id, 'refuse')).rejects.toThrow(AccessDenied)
  await expect(as(budi, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  const stranger = await addAbleUser(await addHousehold())
  await expect(as(stranger, () => answer(id, 'refuse'))).rejects.toThrow(AccessDenied)
  // Added after the request was made, so not asked.
  const late = await addAbleUser(household)
  await expect(as(late, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  expect(await outcomes()).toEqual([null])
  for (const none of ['x', randomUUID()]) await expect(answer(none, 'approve')).rejects.toThrow(AccessDenied)

  newBrowser()
  for (const act of [() => answer(id, 'approve'), () => object(id), () => withdraw(id), openRequests])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('only the proposer withdraws, and only the subject of a switch-off objects', async () => {
  const adding = await addingAri()
  await proposeSwitch('siti', 'off')
  const [, off] = await requests()
  for (const id of [adding, off.id]) await expect(as(joko, () => withdraw(id))).rejects.toThrow(AccessDenied)
  for (const user of [budi, joko]) await expect(as(user, () => object(off.id))).rejects.toThrow(AccessDenied)
  await expect(as(siti, () => object(adding))).rejects.toThrow(AccessDenied)

  await as(budi, () => withdraw(adding))
  expect(await outcomes()).toEqual(['withdrawn', null])
  for (const act of [() => withdraw(adding), () => object(adding), () => answer(adding, 'approve')])
    await expect(as(joko, act)).rejects.toThrow('requests.closed')
})

test('an objection is shown to the people asked, and decides once nobody else counts', async () => {
  await proposeSwitch('siti', 'off')
  const [{ id }] = await requests()
  await as(siti, () => object(id))
  await object(id)
  expect(await outcomes()).toEqual([null])
  expect(await events('request_objected')).toEqual([
    { kind: 'request_objected', actor: siti, subject: siti, detail: { request: id, kind: 'user_off' } },
  ])
  expect(await as(joko, openRequests)).toMatchObject([{ role: 'asked', objected: true }])

  await passDays(14)
  await settle()
  expect(await outcomes()).toEqual(['objected'])
  expect(await switchedOff(siti)).toBe(false)
  expect((await events('request_closed'))[0].actor).toBeNull()
})

test('two last answers at once carry the step out once', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  // Whoever is signed in is read at the start of each call.
  await signInAs(joko)
  const first = answer(id, 'approve')
  await signInAs(wati)
  const second = answer(id, 'approve')
  await Promise.all([first, second])
  expect(await outcomes()).toEqual(['done'])
  expect(await events('user_added')).toHaveLength(1)
})

test('of two answers at once, where the first closes the request, the second is told', async () => {
  const id = await addingAri()
  await signInAs(joko)
  const first = answer(id, 'refuse')
  await signInAs(wati)
  const second = answer(id, 'refuse')
  const both = await Promise.allSettled([first, second])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { key: 'requests.closed' } })
  expect(await events('request_closed')).toHaveLength(1)
})

test('a step that fails takes the answer back with it, and the same person can answer again', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'approve'))
  const log = failing()
  const step = vi.spyOn(steps, 'user_add').mockRejectedValueOnce(new Error('made to fail'))
  await expect(as(wati, () => answer(id, 'approve'))).rejects.toMatchObject({ key: 'requests.failed' })
  expect(log.mock.calls.flat().join(' ')).toContain(id)
  expect(await outcomes()).toEqual([null])
  expect(await as(wati, openRequests)).toHaveLength(1)

  step.mockRestore()
  await answer(id, 'approve')
  expect(await outcomes()).toEqual(['done'])
})

test('a request that cannot be carried out any more lapses and changes nothing', async () => {
  const id = await addingAri()
  await addAbleUser(await addHousehold(), { username: 'ari' })
  for (const user of [siti, joko, wati]) await as(user, () => answer(id, 'approve'))
  expect(await outcomes()).toEqual(['lapsed'])
  expect(await events('user_added')).toEqual([])
})

test('nothing is settled before day 14, and then what is due is, the oldest first', async () => {
  await proposeSwitch('siti', 'off')
  await as(siti, () => proposeSwitch('budi', 'off'))
  await db
    .updateTable('access_requests')
    .set({ created_at: new Date(Date.now() - 1000) })
    .where('proposer_user_id', '=', budi)
    .execute()
  // Joko and Wati say nothing, so both are due after 60 days.
  await passDays(13)
  await settle()
  expect(await outcomes()).toEqual([null, null])
  await passDays(47)
  await settle()
  expect((await requests()).map(({ proposer_user_id, outcome }) => [proposer_user_id, outcome])).toEqual([
    [budi, 'done'],
    [siti, 'lapsed'],
  ])
  // Budi and Siti have proposed something, so they are switched off and not deleted.
  expect([await switchedOff(siti), await switchedOff(budi)]).toEqual([true, false])
  expect(await events('user_switched_off')).toMatchObject([{ actor: null, subject: siti }])
})

test('a request whose step throws stays open, and the others are settled', async () => {
  await proposeSwitch('siti', 'off')
  await addingAri().catch(() => {})
  await passDays(60)
  const log = failing()
  vi.spyOn(steps, 'user_off').mockRejectedValue(new Error('made to fail'))
  expect(await currentUser()).toMatchObject({ id: budi })
  const [off] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_off').execute()
  expect(off.closed_at).toBeNull()
  expect(log.mock.calls.flat().join(' ')).toContain(off.id)
  const [add] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_add').execute()
  expect(add.outcome).toBe('lapsed')
})

test('whoever is due to be switched off is so before they are looked up', async () => {
  await proposeSwitch('siti', 'off')
  await passDays(61)
  await signInAs(siti)
  expect(await currentUser()).toBeNull()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
})

test('settles for somebody who is not signed in too', async () => {
  await addingAri()
  await passDays(14)
  newBrowser()
  expect(await currentUser()).toBeNull()
  expect(await outcomes()).toEqual(['lapsed'])
})

test('the same thing is asked once at a time, and two people may ask to join the same household', async () => {
  await addingAri()
  await expect(as(siti, () => proposeUser('Ari Lain', 'ari'))).rejects.toMatchObject({ key: 'users.alreadyOpen' })

  await addAbleUser(await addHousehold(), { username: 'tuti' })
  await as(budi, () => proposeJoin('tuti'))
  await expect(proposeJoin('tuti')).rejects.toMatchObject({ key: 'users.alreadyOpen' })
  await as(siti, () => proposeJoin('tuti'))
  expect(await outcomes()).toEqual([null, null, null])
})

test('makeWay closes what somebody else asked, and leaves what the user asked', async () => {
  const id = await addingAri()
  expect([await waitingFor('user_add', 'ari', budi), await waitingFor('user_add', 'ari', siti)]).toEqual([true, false])
  const way = (user: string, once = 'ari') => db.transaction().execute((trx) => makeWay('user_add', once, user, trx))
  expect(await way(siti, 'another')).toBe(true)
  expect(await way(budi)).toBe(false)
  expect(await outcomes()).toEqual([null])
  expect(await way(siti)).toBe(true)
  expect(await outcomes()).toEqual(['lapsed'])
  expect(await events('request_closed')).toEqual([
    {
      kind: 'request_closed',
      actor: siti,
      subject: null,
      detail: { request: id, kind: 'user_add', outcome: 'lapsed' },
    },
  ])
  expect(await waitingFor('user_add', 'ari', budi)).toBe(false)
})

test('lists what waits for the user, is about them or was made by them, newest first', async () => {
  const adding = await addingAri()
  await proposeSwitch('siti', 'off')
  const own = await openRequests()
  expect(own.map(({ kind, role }) => [kind, role])).toEqual([
    ['user_off', 'proposer'],
    ['user_add', 'proposer'],
  ])
  // The household is not named to who proposed to switch somebody off.
  expect(own.map(({ household }) => household)).toEqual([null, 'Rumah Contoh'])

  const until = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  expect(await as(siti, openRequests)).toMatchObject([
    { kind: 'user_off', role: 'subject', household: 'Rumah Contoh', approvals: { approved: 0, needed: 2 }, until },
    { kind: 'user_add', role: 'asked', proposer: 'Budi Contoh', person: 'Ari Contoh', username: 'ari' },
  ])
  await answer(adding, 'approve')
  expect((await openRequests()).map(({ kind }) => kind)).toEqual(['user_off'])
  expect(await as(await addAbleUser(household), openRequests)).toEqual([])
})

test('when nobody counts any more, it tells the day on which 60 days are over', async () => {
  await proposeSwitch('siti', 'off')
  await passDays(20)
  const until = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  expect(await as(joko, openRequests)).toMatchObject([{ approvals: null, anybodyAsked: true, until }])
})
```

File `src/modules/access/request-kinds.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { AccessDenied } from './check'
import {
  makeSetupCode,
  newUsers,
  proposeDeletion,
  proposeJoin,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, settle, type Proposed } from './requests'
import { finishSetup } from './sign-in'
import { nameSuccessor } from './succession'
import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let budi: string

beforeAll(async () => {
  await sql`create table test_notes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references users,
    household_id uuid references households
  )`.execute(db)
})
afterAll(async () => {
  await sql`drop table test_notes`.execute(db)
})
beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  await signInAs(budi)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const atOnce: Proposed = { ok: true, done: true }
const waits: Proposed = { ok: true, done: false }
const key = (name: string) => ({ key: name })

const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
const named = (username: string) =>
  db.selectFrom('users').selectAll().where('username', '=', username).executeTakeFirstOrThrow()
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
const asked = async () =>
  (await db.selectFrom('access_request_people').select('user_id').execute()).map(({ user_id }) => user_id).sort()
const events = async () =>
  (
    await db
      .selectFrom('access_events')
      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
      .where('kind', 'not like', 'request_%')
      .orderBy('id')
      .execute()
  ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
/** Every person asked approves the only open request. */
async function everybodyApproves() {
  const [{ id }] = (await requests()).filter(({ closed_at }) => !closed_at)
  for (const person of await asked()) {
    await signInAs(person)
    await answer(id, 'approve')
  }
}
const finish = (username: string, setupCode: string) => {
  const own = newKey()
  const form = new FormData()
  const password = 'one long example'
  const fields = {
    username,
    setupCode,
    password,
    repeatPassword: password,
    key: toBase32(own),
    code: codeAt(own, stepAt()),
  }
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return finishSetup(null, form)
}

test('alone, a user adds another at once, and with a second one it waits', async () => {
  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
  const siti = await named('siti')
  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi })
  expect(await events()).toEqual([['user_added', budi, siti.id, { household }]])

  // Siti has not set up, so she cannot be asked yet.
  expect(await proposeUser('Joko Contoh', 'joko')).toEqual(atOnce)
  await db.updateTable('users').set({ password_hash: 'set' }).execute()
  expect(await proposeUser('Wati Contoh', 'wati')).toEqual(waits)
  expect(await asked()).toEqual([siti.id, (await named('joko')).id].sort())
  await everybodyApproves()
  expect((await named('wati')).added_by).toBe(budi)
})

test('a user is not added with a bad or a taken name, and nothing is stored', async () => {
  await expect(proposeUser('  ', 'siti')).rejects.toMatchObject(key('taxpayers.nameLength'))
  await expect(proposeUser('Siti Contoh', 'si ti')).rejects.toMatchObject(key('users.usernameInvalid'))
  await expect(proposeUser('Siti Contoh', 'Budi')).rejects.toMatchObject(key('users.usernameTaken'))
  expect(await requests()).toEqual([])
})

test('adding a user lapses when the proposer has moved away', async () => {
  const siti = await addAbleUser(household)
  await proposeUser('Joko Contoh', 'joko')
  await db
    .updateTable('users')
    .set({ household_id: await addHousehold() })
    .where('id', '=', budi)
    .execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
})

test('the code of the one who added a user finishes the setup, a second one replaces it, and nobody else makes one', async () => {
  await proposeUser('Siti Contoh', 'siti')
  const { id } = await named('siti')
  expect(await newUsers()).toEqual([{ id, username: 'siti', name: 'Siti Contoh' }])
  const first = await makeSetupCode(id)
  const second = await makeSetupCode(id)
  expect(JSON.stringify(await events())).not.toContain(second)
  expect((await events()).slice(1)).toEqual(Array(2).fill(['setup_code_made', budi, id, null]))

  const other = await addAbleUser(household)
  await signInAs(other)
  expect(await newUsers()).toEqual([])
  for (const none of [id, 'x', randomUUID()]) await expect(makeSetupCode(none)).rejects.toThrow(AccessDenied)

  expect(await finish('siti', first)).toEqual({ ok: false, error: 'invalid' })
  await expect(finish('siti', second)).rejects.toThrow('redirect to /')
  await signInAs(budi)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
})

test('who may propose to switch a user off: a related person or the successor they named', async () => {
  const child = await addHousehold(household)
  await addAbleUser(child, { username: 'siti' })
  await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
  await addAbleUser(await addHousehold(), { username: 'asing' })

  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
  for (const name of ['asing', 'nobody', 'x!'])
    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeSwitch(' BUDI ', 'off')).rejects.toMatchObject(key('users.self'))
  await expect(proposeSwitch('siti', 'on')).rejects.toMatchObject(key('users.alreadySo'))
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.alreadyOpen'))
  expect(await asked()).toEqual([])
})

test('switching off asks everybody related to the person, without the proposer and the person', async () => {
  const parent = await addHousehold()
  const beside = await addHousehold(parent)
  await db.updateTable('households').set({ parent_id: parent }).where('id', '=', household).execute()
  const [ayu, dewi] = [await addAbleUser(parent), await addAbleUser(beside)]
  const siti = await addAbleUser(household, { username: 'siti' })
  await addUser(household)
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect(await asked()).toEqual([ayu, dewi].sort())
  const [request] = await requests()
  expect(request).toMatchObject({ subject_user_id: siti, household_id: household, once: siti })
  await everybodyApproves()
  expect(await user(siti)).toBeUndefined()
})

test('a person nobody is related to is switched off by their successor after 60 days, and on again at once', async () => {
  const jauh = await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
  await addTaxpayerOf(jauh, (await user(jauh))!.household_id)
  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
  await passDays(59)
  await settle()
  expect((await user(jauh))!.switched_off_at).toBeNull()
  await passDays(1)
  await settle()
  expect((await user(jauh))!.switched_off_at).not.toBeNull()

  expect(await proposeSwitch('jauh', 'on')).toEqual(atOnce)
  // They had been in, so nobody becomes the one who makes their code.
  expect(await user(jauh)).toMatchObject({ switched_off_at: null, password_hash: 'set', added_by: null })
  await expect(makeSetupCode(jauh)).rejects.toThrow(AccessDenied)
})

test('switching on again asks as adding does', async () => {
  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
  const joko = await addAbleUser(household)
  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
  expect(await asked()).toEqual([joko])
  await everybodyApproves()
  expect((await user(siti))!.switched_off_at).toBeNull()
  expect(await events()).toEqual([['user_switched_on', joko, siti, { household }]])
})

test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
  const joko = await addAbleUser(household)
  await proposeUser('Siti Contoh', 'siti')
  await everybodyApproves()
  const { id } = await named('siti')
  await sql`insert into test_notes (user_id) values (${id})`.execute(db)

  await signInAs(joko)
  for (const to of ['off', 'on'] as const) {
    await signInAs(joko)
    await db.deleteFrom('access_request_people').execute()
    await proposeSwitch('siti', to)
    await everybodyApproves()
  }
  expect(await user(id)).toMatchObject({ added_by: joko, switched_off_at: null })
  await signInAs(joko)
  await expect(finish('siti', await makeSetupCode(id))).rejects.toThrow('redirect to /')
  expect((await user(id))!.added_by).toBeNull()
})

test('a user whose sign-in the administrator cleared stays without somebody who can make their code', async () => {
  const siti = await addUser(household, { username: 'siti' })
  await addTaxpayerOf(siti, household)
  await proposeSwitch('siti', 'off')
  await passDays(60)
  await settle()
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
})

test('starting a household moves the user and their own record, and nothing else', async () => {
  await addAbleUser(household)
  const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')

  await startHousehold(' Rumah Baru ', 'AU')
  const started = await db
    .selectFrom('households')
    .selectAll()
    .where('name', '=', 'Rumah Baru')
    .executeTakeFirstOrThrow()
  expect(started).toMatchObject({ country: 'AU', parent_id: household })
  expect((await user(budi))!.household_id).toBe(started.id)
  const taxpayers = await db.selectFrom('taxpayers').select(['id', 'household_id']).execute()
  expect(new Map(taxpayers.map(({ id, household_id }) => [id, household_id]))).toEqual(
    new Map([
      [self, started.id],
      [shop, household],
    ])
  )
  const detail = { household: started.id, from: household }
  expect(await events()).toEqual([
    ['household_started', budi, budi, detail],
    ['user_moved', budi, budi, detail],
  ])
  // Now alone in a household of their own.
  await expect(startHousehold('Rumah Lain', 'ID')).rejects.toMatchObject(key('move.alone'))
})

test('nobody starts a household alone, without a name or in a country that is not offered', async () => {
  await addUser(household)
  await expect(startHousehold('Rumah Baru', 'ID')).rejects.toMatchObject(key('move.alone'))
  await expect(startHousehold(' ', 'ID')).rejects.toMatchObject(key('taxpayers.nameLength'))
  await expect(startHousehold('Rumah Baru', 'XX')).rejects.toThrow(AccessDenied)
  expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(1)
})

test('of two who leave their household at once, one stays', async () => {
  const siti = await addAbleUser(household)
  const first = startHousehold('Rumah Satu', 'ID')
  await signInAs(siti)
  const second = startHousehold('Rumah Dua', 'ID')
  const both = await Promise.allSettled([first, second])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
})

test('joining asks the people related to the other household, who then let the user move', async () => {
  const there = await addHousehold(await addHousehold())
  const self = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const tuti = await addAbleUser(there, { username: 'tuti' })
  const parent = await addAbleUser(
    (await db.selectFrom('households').select('parent_id').where('id', '=', there).executeTakeFirstOrThrow()).parent_id!
  )
  await addUser(there, { username: 'baru' })
  await addUser(household, { username: 'siti' })

  await expect(proposeJoin('baru')).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeJoin('budi')).rejects.toMatchObject(key('users.self'))
  await db.updateTable('users').set({ password_hash: 'set' }).where('username', '=', 'siti').execute()
  await expect(proposeJoin('siti')).rejects.toMatchObject(key('move.sameHousehold'))
  expect(await proposeJoin('Tuti')).toEqual(waits)
  expect(await asked()).toEqual([tuti, parent].sort())

  await everybodyApproves()
  expect((await user(budi))!.household_id).toBe(there)
  const { household_id } = await db
    .selectFrom('taxpayers')
    .select('household_id')
    .where('id', '=', self)
    .executeTakeFirstOrThrow()
  expect(household_id).toBe(there)
})

test('joining a household that is gone lapses', async () => {
  const there = await addHousehold()
  const tuti = await addAbleUser(there, { username: 'tuti' })
  await proposeJoin('tuti')
  await db.updateTable('users').set({ household_id: household }).where('id', '=', tuti).execute()
  await db.deleteFrom('households').where('id', '=', there).execute()
  await everybodyApproves()
  expect((await requests())[0].outcome).toBe('lapsed')
  expect((await user(budi))!.household_id).toBe(household)
})

test('an empty household is deleted when the others related to it approve', async () => {
  const empty = await addHousehold(household)
  await expect(proposeDeletion(empty)).rejects.toMatchObject(key('requests.nobody'))
  expect(await requests()).toEqual([])

  const siti = await addAbleUser(household)
  expect(await proposeDeletion(empty)).toEqual(waits)
  expect(await asked()).toEqual([siti])
  await everybodyApproves()
  expect((await db.selectFrom('households').select('id').execute()).map(({ id }) => id)).toEqual([household])
  expect(await events()).toEqual([['household_deleted', siti, null, { household: empty }]])
})

test('a household is not deleted while anything refers to it, nor by somebody unrelated', async () => {
  await addAbleUser(household)
  const inUse = [await addHousehold(household), await addHousehold(household), await addHousehold(household), household]
  await addUser(inUse[0], { switched_off_at: new Date() })
  await addTaxpayerOf(budi, inUse[1])
  await sql`insert into test_notes (household_id) values (${inUse[2]})`.execute(db)
  for (const id of inUse) await expect(proposeDeletion(id)).rejects.toMatchObject(key('households.inUse'))
  for (const id of [await addHousehold(), randomUUID(), 'x'])
    await expect(proposeDeletion(id)).rejects.toThrow(AccessDenied)
  expect(await requests()).toEqual([])
})

test('a deletion lapses when something came to refer to the household meanwhile', async () => {
  await addAbleUser(household)
  const empty = await addHousehold(household)
  await proposeDeletion(empty)
  await addTaxpayerOf(budi, empty)
  await everybodyApproves()
  expect((await requests())[0].outcome).toBe('lapsed')
})

test('nobody signed in proposes anything', async () => {
  newBrowser()
  for (const act of [
    () => proposeUser('Siti Contoh', 'siti'),
    () => proposeSwitch('budi', 'off'),
    () => proposeJoin('budi'),
    () => proposeDeletion(household),
    () => startHousehold('Rumah Baru', 'ID'),
    () => makeSetupCode(budi),
    () => nameSuccessor('budi'),
    newUsers,
  ])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})
```

File `src/modules/access/succession.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { AccessDenied, can } from './check'
import { proposeSwitch } from './request-kinds'
import { answer, settle } from './requests'
import { handOver, nameSuccessor } from './succession'
import {
  addAbleUser,
  addGrant,
  addHousehold,
  addTaxpayerOf,
  addUser,
  newBrowser,
  passDays,
  signInAs,
} from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let elsewhere: string
let budi: string
let siti: string
let jauh: string

beforeAll(async () => {
  await sql`create table test_accounts (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid references users,
    opened_by uuid references users
  )`.execute(db)
})
afterAll(async () => {
  await sql`drop table test_accounts`.execute(db)
})
beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi' })
  siti = await addAbleUser(household, { username: 'siti' })
  jauh = await addAbleUser(elsewhere, { username: 'jauh' })
  await signInAs(budi)
})

const key = (name: string) => ({ key: name })
const atOnce = { ok: true, done: true }
const waits = { ok: true, done: false }

const setSuccessor = (user: string, successor_user_id: string) =>
  db.updateTable('users').set({ successor_user_id }).where('id', '=', user).execute()
const taxpayer = (id: string) =>
  db
    .selectFrom('taxpayers')
    .select(['keeper_user_id as keeper', 'household_id as household', 'is_self'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow()
const keeperOf = async (id: string) => (await taxpayer(id)).keeper
const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
const events = async (kind: string) =>
  db
    .selectFrom('access_events')
    .select(['actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .where('kind', '=', kind)
    .orderBy('id')
    .execute()

/** Waits until another connection waits for a row that this test holds. */
const somebodyWaits = () =>
  vi.waitFor(async () => {
    const { rows } = await sql`select from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
    expect(rows).toHaveLength(1)
  })

/** Siti is switched off 60 days after Budi asked, because nobody else is there. */
async function sitiGoes() {
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  await passDays(60)
  await settle()
}

test('names an able user of any household as successor, and changes it at any time', async () => {
  await nameSuccessor(' JAUH ')
  await nameSuccessor('siti')
  expect((await user(budi))!.successor_user_id).toBe(siti)
  expect(await events('successor_named')).toEqual(
    [jauh, siti].map((successor) => ({ actor: budi, subject: budi, detail: { successor } }))
  )
  await addUser(household, { username: 'baru' })
  await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
  for (const name of ['baru', 'pergi', 'nobody', ''])
    await expect(nameSuccessor(name)).rejects.toMatchObject(key('users.notFound'))
  await expect(nameSuccessor('budi')).rejects.toMatchObject(key('users.self'))
})

test('a user without records is deleted, with their sessions', async () => {
  await signInAs(siti)
  await signInAs(budi)
  await sitiGoes()
  expect(await user(siti)).toBeUndefined()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).not.toEqual([])
  expect(await events('user_deleted')).toEqual([{ actor: null, subject: siti, detail: { household } }])
})

test('a user with records is switched off, and the successor gets what they kept and owned', async () => {
  await signInAs(siti)
  await signInAs(budi)
  await setSuccessor(siti, jauh)
  const self = await addTaxpayerOf(siti, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const shop = await addTaxpayerOf(siti, elsewhere)
  const other = await addTaxpayerOf(budi, household)
  const { rows: accounts } = await sql<{ id: string }>`
    insert into test_accounts (owner_user_id, opened_by) values (${siti}, ${siti}), (${budi}, ${siti}) returning id
  `.execute(db)

  await sitiGoes()
  expect((await user(siti))!.switched_off_at).not.toBeNull()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
  expect(await taxpayer(self)).toEqual({ keeper: jauh, household, is_self: false })
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household: elsewhere, is_self: false })
  expect(await keeperOf(other)).toBe(budi)
  const { rows } =
    await sql`select owner_user_id as owner, opened_by from test_accounts order by owner_user_id = ${jauh} desc`.execute(
      db
    )
  expect(rows).toEqual([
    { owner: jauh, opened_by: siti },
    { owner: budi, opened_by: siti },
  ])

  const taken = await events('taken_over')
  expect(taken).toHaveLength(3)
  expect(taken).toEqual(
    expect.arrayContaining(
      [{ taxpayer: self }, { taxpayer: shop }, { table: 'test_accounts', record: accounts[0].id }].map((detail) => ({
        actor: null,
        subject: jauh,
        detail: { from: siti, ...detail },
      }))
    )
  )
})

test('the chain of successors goes on past those who are not able, and not around a circle', async () => {
  const shop = await addTaxpayerOf(siti, household)
  const gone = await addAbleUser(elsewhere, { switched_off_at: new Date(), successor_user_id: null })
  const cleared = await addUser(elsewhere)
  await setSuccessor(siti, gone)
  await setSuccessor(gone, cleared)
  await setSuccessor(cleared, siti)
  await sitiGoes()
  expect((await user(siti))!.switched_off_at).not.toBeNull()
  expect(await keeperOf(shop)).toBe(siti)
  expect(await events('taken_over')).toEqual([])

  await setSuccessor(cleared, jauh)
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  await sitiGoes()
  expect(await keeperOf(shop)).toBe(jauh)
})

test('without a successor the books stay with the user who was switched off', async () => {
  const shop = await addTaxpayerOf(siti, household)
  await sitiGoes()
  expect(await keeperOf(shop)).toBe(siti)
})

test('an heir who is switched off at that moment is passed over', async () => {
  const shop = await addTaxpayerOf(siti, household)
  const heir = await addAbleUser(elsewhere, { successor_user_id: jauh })
  await setSuccessor(siti, heir)
  await proposeSwitch('siti', 'off')
  await passDays(60)

  let settling
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', heir).execute()
    settling = settle()
    await somebodyWaits()
  })
  await settling
  expect(await keeperOf(shop)).toBe(jauh)
})

test('within the household a taxpayer is handed over at once, and the old keeper no longer sees it', async () => {
  const shop = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  await addGrant({ to_user_id: jauh, given_by: budi, taxpayer_id: shop }, ['access.taxpayer.view'])
  // The id is stored in lower case, also when the form spells it in capitals.
  expect(await handOver(shop.toUpperCase(), ' Siti ', false)).toEqual(atOnce)
  expect(await taxpayer(shop)).toEqual({ keeper: siti, household, is_self: false })
  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(false)
  expect(await requests()).toEqual([])
  expect(await events('taxpayer_handed_over')).toEqual([
    { actor: budi, subject: siti, detail: { taxpayer: shop, from: budi } },
  ])
  await signInAs(jauh)
  expect(await can('access.taxpayer.view', { taxpayer: shop })).toBe(true)
})

test('to another household it waits for the approvals, and the new keeper is not asked', async () => {
  // The new keeper's household comes from the giver's, so they are related.
  await db.updateTable('households').set({ parent_id: household }).where('id', '=', elsewhere).execute()
  const shop = await addTaxpayerOf(budi, household)
  expect(await handOver(shop, 'jauh', true)).toEqual(waits)
  const [request] = await requests()
  expect(request).toMatchObject({
    subject_user_id: jauh,
    household_id: elsewhere,
    once: shop,
    detail: { username: 'jauh', household: 'Rumah Contoh', taxpayer: shop, own: true },
  })
  expect(await db.selectFrom('access_request_people').select('user_id').execute()).toEqual([{ user_id: siti }])
  expect(await keeperOf(shop)).toBe(budi)

  await signInAs(siti)
  await answer(request.id, 'approve')
  expect(await taxpayer(shop)).toEqual({ keeper: jauh, household: elsewhere, is_self: true })
})

test('a new keeper who moves to another household at that moment does not get it without approval', async () => {
  const shop = await addTaxpayerOf(budi, household)
  let handing
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ household_id: elsewhere }).where('id', '=', siti).execute()
    handing = handOver(shop, 'siti', false).catch((error) => error)
    await somebodyWaits()
  })
  // Nobody is related to Budi any more.
  expect(await handing).toMatchObject(key('requests.nobody'))
  expect(await keeperOf(shop)).toBe(budi)
})

test('when only the new keeper is related, nobody can approve and nothing is stored', async () => {
  await db.deleteFrom('users').where('id', '=', siti).execute()
  await db.updateTable('households').set({ parent_id: household }).where('id', '=', elsewhere).execute()
  const shop = await addTaxpayerOf(budi, household)
  await expect(handOver(shop, 'jauh', false)).rejects.toMatchObject(key('requests.nobody'))
  expect(await requests()).toEqual([])
})

test('a hand-over is refused to anyone but the keeper, for a bad name, a business and a second own record', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const theirs = await addTaxpayerOf(siti, household)
  await addUser(household, { username: 'baru' })
  for (const id of [theirs, randomUUID(), 'x'])
    await expect(handOver(id, 'nobody', false)).rejects.toThrow(AccessDenied)
  for (const name of ['nobody', 'baru'])
    await expect(handOver(shop, name, false)).rejects.toMatchObject(key('users.notFound'))
  await expect(handOver(shop, 'budi', false)).rejects.toMatchObject(key('users.self'))

  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', theirs).execute()
  await expect(handOver(shop, 'siti', true)).rejects.toMatchObject(key('handOver.hasOwn'))
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', shop).execute()
  await expect(handOver(shop, 'siti', true)).rejects.toThrow(AccessDenied)
  expect(await keeperOf(shop)).toBe(budi)
  newBrowser()
  await expect(handOver(shop, 'siti', false)).rejects.toThrow('redirect to /sign-in')
})

test("the keeper's own open request is in the way, and one of a former keeper is not", async () => {
  const shop = await addTaxpayerOf(budi, household)
  await handOver(shop, 'jauh', false)
  await expect(handOver(shop, 'siti', false)).rejects.toMatchObject(key('users.alreadyOpen'))
  expect(await keeperOf(shop)).toBe(budi)

  await db.updateTable('taxpayers').set({ keeper_user_id: siti }).execute()
  await signInAs(siti)
  expect(await handOver(shop, 'budi', false)).toEqual(atOnce)
  expect((await requests()).map(({ outcome }) => outcome)).toEqual(['lapsed'])
})

test('somebody who is no longer the keeper is denied, and the request of the present one stands', async () => {
  const shop = await addTaxpayerOf(siti, household)
  await signInAs(siti)
  await handOver(shop, 'jauh', false)
  await signInAs(budi)
  await expect(handOver(shop, 'siti', false)).rejects.toThrow(AccessDenied)
  expect((await requests()).map(({ outcome }) => outcome)).toEqual([null])
})

test.each([
  ['the taxpayer has another keeper', () => db.updateTable('taxpayers').set({ keeper_user_id: siti })],
  [
    'the new keeper is not able',
    () => db.updateTable('users').set({ password_hash: null }).where('username', '=', 'jauh'),
  ],
])('an approved hand-over lapses when %s', async (_, meanwhile) => {
  const shop = await addTaxpayerOf(budi, household)
  await handOver(shop, 'jauh', false)
  await meanwhile().execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
  expect(await keeperOf(shop)).not.toBe(jauh)
})

test('an approved hand-over of an own record lapses when the new keeper has one by then', async () => {
  const own = await addTaxpayerOf(budi, household)
  await handOver(own, 'jauh', true)
  const theirs = await addTaxpayerOf(jauh, elsewhere)
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', theirs).execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
})
```

### Task 3: What the pages show, and the actions

**Files:**
- Create: `src/modules/access/people-data.ts`
- Create: `src/modules/access/people-actions.ts`
- Create: `src/modules/access/people-form.tsx`
- Create: `src/components/ui/notice-bar.tsx`
- Test: `src/modules/access/people-actions.test.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `addAbleUser` and the namespace `people`; from Task 2 `Refusal`, `Proposed`, `isAble`, `isId`, `dayOf`, `waitingFor`, `answer`, `object`, `withdraw`, `proposeUser`, `proposeSwitch`, `proposeJoin`, `proposeDeletion`, `startHousehold`, `makeSetupCode`, `nameSuccessor` and `handOver`.
- Produces: from `people-data.ts` `peoplePage()`, `lacksSuccessor()` and `keptTaxpayer(id)`; the eleven server actions of `people-actions.ts`: `addUser`, `switchUser`, `saveSuccessor`, `deleteHousehold`, `startOwnHousehold`, `joinHousehold`, `handTaxpayerOver`, `answerRequest`, `objectToRequest`, `withdrawRequest`, `makeCode`; from `people-form.tsx` `usePeopleForm(action, after?)` and `PeopleAnswerText`; `NoticeBar` with `href`, `red` and `children`.

`people-data.ts`, `people-form.tsx` and `notice-bar.tsx` have their tests in Task 4, with the pages that use them.

- [ ] **Step 1: Take over the code and its tests**

`python3 <take.py> <brief>`. Then `npm run typecheck`.
Expected: no error.

- [ ] **Step 2: Run the tests**


```bash
npm test -- src/modules/access/people-actions.test.ts
```

Expected: every test passes, and nothing is printed that is not a result.

- [ ] **Step 3: Lint and commit**

```bash
npm run lint
git add 'src/modules/access/people-data.ts' 'src/modules/access/people-actions.ts' 'src/modules/access/people-form.tsx' 'src/components/ui/notice-bar.tsx' 'src/modules/access/people-actions.test.ts'
git commit -m "feat: what the pages about people show, and their actions (#17)"
```

- [ ] **Step 4: Prove the tests**

One break at a time, as the Global Constraints say:

| Break | Test file | The test that must fail |
|---|---|---|
| `people-actions.ts`: `needsTick(form)` of `joinHousehold` is deleted | `people-actions.test.ts` | a form with nothing in it |
| `people-actions.ts`: `revalidatePath` stands before `await run()` | `people-actions.test.ts` | a form with nothing in it |
| `people-actions.ts`: `form.has('own')` becomes `false` | `people-actions.test.ts` | the box for an own record |

**The code:**

File `src/modules/access/people-data.ts`:

```ts
import { db } from '@/db/client'
import { sql } from 'kysely'
import 'server-only'
import { requireUser } from './check'
import { dayOf, isAble, isId, waitingFor } from './requests'

/** The successor the user named, able to take over now or not. */
const successorNamedBy = (user: string) =>
  db
    .selectFrom('users')
    .select(['display_name as name', isAble.as('able')])
    .where('id', '=', (eb) => eb.selectFrom('users as me').select('me.successor_user_id').where('me.id', '=', user))
    .executeTakeFirst()

/** Whether the signed-in user has to be reminded to name a successor. */
export async function lacksSuccessor() {
  const { id } = await requireUser()
  return !(await successorNamedBy(id))?.able
}

/** What the page to hand a taxpayer over shows its keeper; null for anyone else. */
export async function keptTaxpayer(id: string) {
  const { id: user } = await requireUser()
  if (!isId(id)) return null
  const taxpayer = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'kind'])
    .where('id', '=', id)
    .where('keeper_user_id', '=', user)
    .executeTakeFirst()
  return taxpayer ? { ...taxpayer, waits: await waitingFor('taxpayer_hand_over', taxpayer.id, user) } : null
}

/** What `/households/people` shows the signed-in user. */
export async function peoplePage() {
  const { id: user, householdId } = await requireUser()

  const others = await db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name', 'switched_off_at'])
    .where('household_id', '=', householdId)
    .where('id', '<>', user)
    .orderBy('display_name')
    .execute()

  // In any household: the household page lists only those of the user's own.
  const kept = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'household_id')
    .select(['taxpayers.id', 'taxpayers.name', 'households.name as household'])
    .where('keeper_user_id', '=', user)
    .orderBy('taxpayers.name')
    .execute()

  const successorOf = await db
    .selectFrom('users')
    .select(['id', 'display_name as name'])
    .where('successor_user_id', '=', user)
    .orderBy('display_name')
    .execute()

  const empty = await db
    .selectFrom('households')
    .select(['id', 'created_at'])
    .where(
      'id',
      'in',
      sql<string>`(select related.id from households related
      cross join lateral access_household_approvers(related.id) as approver where approver = ${user})`
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('users').select('id').whereRef('household_id', '=', 'households.id')))
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('taxpayers').select('id').whereRef('household_id', '=', 'households.id')))
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('households as child').select('id').whereRef('parent_id', '=', 'households.id')))
    )
    .orderBy('created_at')
    .execute()

  return {
    others: others.map(({ username, name }) => ({ username, name })),
    switchedOff: others.filter((other) => other.switched_off_at),
    kept,
    successor: (await successorNamedBy(user))?.name ?? null,
    successorOf,
    emptyHouseholds: empty.map(({ id, created_at }) => ({ id, startedOn: dayOf(created_at) })),
  }
}
```

File `src/modules/access/people-actions.ts`:

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { AccessDenied, type Refused } from './check'
import { guarded } from './guard'
import {
  makeSetupCode,
  proposeDeletion,
  proposeJoin,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, object, Refusal, withdraw, type Proposed } from './requests'
import { handOver, nameSuccessor } from './succession'

/** `error` is a key of the screen text `people`, or `denied` or `taxpayers.nameLength` of `access`. */
type Refusing = Refused | { ok: false; error: string }
type Done = { ok: true } | Refusing
type MaybeDone = Proposed | Refusing
type Code = { ok: true; code: string } | Refusing

const text = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. */
function acted<T extends { ok: true }>(run: () => Promise<T>): Promise<T | Refusing> {
  return guarded(async () => {
    try {
      const done = await run()
      revalidatePath('/', 'layout')
      return done
    } catch (error) {
      if (error instanceof Refusal) return { ok: false, error: error.key }
      throw error
    }
  })
}

function needsTick(form: FormData) {
  if (!form.has('confirm')) throw new Refusal('move.confirmNeeded')
}

export async function addUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(() => proposeUser(text(form, 'displayName'), text(form, 'username')))
}

export async function switchUser(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    const to = text(form, 'to')
    if (to !== 'off' && to !== 'on') throw new AccessDenied('neither off nor on')
    return proposeSwitch(text(form, 'username'), to)
  })
}

export async function saveSuccessor(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await nameSuccessor(text(form, 'username'))
    return { ok: true }
  })
}

export async function deleteHousehold(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(() => proposeDeletion(text(form, 'household')))
}

export async function startOwnHousehold(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    needsTick(form)
    await startHousehold(text(form, 'name'), text(form, 'country'))
    return { ok: true }
  })
}

export async function joinHousehold(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    needsTick(form)
    return proposeJoin(text(form, 'username'))
  })
}

export async function handTaxpayerOver(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    needsTick(form)
    return handOver(text(form, 'taxpayer'), text(form, 'username'), form.has('own'))
  })
}

export async function answerRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    const given = text(form, 'answer')
    if (given !== 'approve' && given !== 'refuse') throw new AccessDenied('no answer')
    await answer(text(form, 'request'), given)
    return { ok: true }
  })
}

export async function objectToRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await object(text(form, 'request'))
    return { ok: true }
  })
}

export async function withdrawRequest(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await withdraw(text(form, 'request'))
    return { ok: true }
  })
}

export async function makeCode(_: unknown, form: FormData): Promise<Code> {
  return acted(async () => ({ ok: true, code: await makeSetupCode(text(form, 'user')) }))
}
```

File `src/modules/access/people-form.tsx`:

```tsx
'use client'

import { Text, TextLink } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'

export type PeopleAnswer = { ok: true; done?: boolean; code?: string } | { ok: false; error: string }
export type PeopleAction = (previous: unknown, form: FormData) => Promise<PeopleAnswer>
type State = { answer: PeopleAnswer; typed: Record<string, string> } | null

/**
 * The state of a form of the pages about people. `typed` keeps what was filled in when the form is refused, because React
 * empties a form after every answer. `after` runs as soon as the action has succeeded and not in an effect: the page is
 * made anew at the same moment and may no longer hold the form.
 */
export function usePeopleForm(action: PeopleAction, after?: (answer: PeopleAnswer & { ok: true }) => void) {
  const [state, submit, pending] = useActionState(async (_: State, form: FormData): Promise<State> => {
    const answer = await action(null, form)
    if (!answer.ok)
      return { answer, typed: Object.fromEntries([...form].map(([name, value]) => [name, String(value)])) }
    after?.(answer)
    return { answer, typed: {} }
  }, null)
  return { answer: state?.answer ?? null, typed: state?.typed ?? {}, submit, pending }
}

/** Why the form was refused, or for a proposal whether it has taken effect. */
export function PeopleAnswerText({ answer }: { answer: PeopleAnswer | null }) {
  const t = useTranslations('people')
  const access = useTranslations('access')

  const refusal = answer && !answer.ok ? answer.error : undefined
  const isShared = refusal === 'denied' || refusal === 'taxpayers.nameLength'
  return (
    <>
      <FormError text={refusal && (isShared ? access(refusal) : t(refusal))} />
      <div role="status" className="empty:hidden">
        {answer?.ok && answer.done !== undefined && (
          <Text>
            {answer.done ? t('requests.done') : t('requests.sent')}{' '}
            <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
        )}
      </div>
    </>
  )
}
```

File `src/components/ui/notice-bar.tsx`:

```tsx
import { Link } from '@/components/catalyst/link'
import clsx from 'clsx'

/** One bar above the page: a text that leads somewhere. Red for what cannot wait. */
export function NoticeBar({ href, red, children }: { href: string; red?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={clsx(
        'block rounded-lg px-4 py-3 text-sm/6 underline underline-offset-2',
        red
          ? 'bg-red-500/15 text-red-700 dark:bg-red-500/10 dark:text-red-400'
          : 'bg-amber-400/20 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400'
      )}
    >
      {children}
    </Link>
  )
}
```

File `src/modules/access/people-actions.test.ts`:

```ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { revalidatePath } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  addUser,
  answerRequest,
  deleteHousehold,
  handTaxpayerOver,
  joinHousehold,
  makeCode,
  objectToRequest,
  saveSuccessor,
  startOwnHousehold,
  switchUser,
  withdrawRequest,
} from './people-actions'
import { addAbleUser, addHousehold, addTaxpayerOf, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.mocked(revalidatePath).mockClear()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi' })
  siti = await addAbleUser(household, { username: 'siti' })
  await signInAs(budi)
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const newest = async () =>
  (await db.selectFrom('access_requests').select('id').orderBy('created_at', 'desc').executeTakeFirstOrThrow()).id

test('a form with nothing in it is refused by every action, and no page is made anew', async () => {
  const empty = new FormData()
  expect(await addUser(null, empty)).toEqual(refused('taxpayers.nameLength'))
  expect(await switchUser(null, empty)).toEqual(refused('denied'))
  expect(await saveSuccessor(null, empty)).toEqual(refused('users.notFound'))
  for (const action of [startOwnHousehold, joinHousehold, handTaxpayerOver])
    expect(await action(null, empty)).toEqual(refused('move.confirmNeeded'))
  for (const action of [deleteHousehold, answerRequest, objectToRequest, withdrawRequest, makeCode])
    expect(await action(null, empty)).toEqual(refused('denied'))
  expect(revalidatePath).not.toHaveBeenCalled()
})

test('each action does its step and makes the pages and the bars anew', async () => {
  const shop = await addTaxpayerOf(budi, household)
  const confirm = 'on'
  expect(await saveSuccessor(null, formOf({ username: 'siti' }))).toEqual({ ok: true })
  expect(await switchUser(null, formOf({ username: 'siti', to: 'off' }))).toEqual({ ok: true, done: false })
  expect(await withdrawRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
  expect(await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))).toEqual({ ok: true, done: false })
  await signInAs(siti)
  expect(await answerRequest(null, formOf({ request: await newest(), answer: 'approve' }))).toEqual({ ok: true })
  expect(await switchUser(null, formOf({ username: 'budi', to: 'off' }))).toEqual({ ok: true, done: false })
  await signInAs(budi)
  expect(await objectToRequest(null, formOf({ request: await newest() }))).toEqual({ ok: true })
  const { id: user } = await db.selectFrom('users').select('id').where('username', '=', 'ari').executeTakeFirstOrThrow()
  expect(await makeCode(null, formOf({ user }))).toEqual({
    ok: true,
    code: expect.stringMatching(/^\w{4}-\w{4}-\w{4}$/),
  })
  expect(await handTaxpayerOver(null, formOf({ taxpayer: shop, username: 'siti', confirm }))).toEqual({
    ok: true,
    done: true,
  })
  const empty = await addHousehold(household)
  expect(await deleteHousehold(null, formOf({ household: empty }))).toEqual({ ok: true, done: false })
  await addAbleUser(await addHousehold(), { username: 'jauh' })
  expect(await joinHousehold(null, formOf({ username: 'jauh', confirm }))).toEqual({ ok: true, done: false })
  expect(await startOwnHousehold(null, formOf({ name: 'Rumah Baru', country: 'ID', confirm }))).toEqual({ ok: true })

  expect(vi.mocked(revalidatePath).mock.calls).toEqual(Array(12).fill(['/', 'layout']))
})

test('a hand-over with the box for an own record makes it one', async () => {
  const self = await addTaxpayerOf(budi, household)
  await handTaxpayerOver(null, formOf({ taxpayer: self, username: 'siti', confirm: 'on', own: 'on' }))
  const taxpayer = await db.selectFrom('taxpayers').select(['keeper_user_id', 'is_self']).executeTakeFirstOrThrow()
  expect(taxpayer).toEqual({ keeper_user_id: siti, is_self: true })
})
```

### Task 4: The pages, the bars and the browser test

**Files:**
- Create: `src/app/(app)/@notices/notices.tsx`
- Create: `src/app/(app)/@notices/page.tsx`
- Create: `src/app/(app)/@notices/[...path]/page.tsx`
- Create: `src/app/(app)/@notices/default.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/households/page.tsx`
- Create: `src/app/(app)/households/people/page.tsx`
- Create: `src/app/(app)/households/people/people-forms.tsx`
- Create: `src/app/(app)/households/requests/page.tsx`
- Create: `src/app/(app)/households/requests/request-forms.tsx`
- Create: `src/app/(app)/households/new/page.tsx`
- Create: `src/app/(app)/households/new/household-forms.tsx`
- Create: `src/app/(app)/households/taxpayers/[id]/keeper/page.tsx`
- Create: `src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3
- Model: standard
- Consumes: from Task 1 `addAbleUser`, `passDays`, `useRouter` and the namespace `people`; from Task 2 `openRequests`, `OpenRequest`, `newUsers` and the functions that propose; from Task 3 everything it produces.
- Produces: the pages `/households/people`, `/households/requests`, `/households/new` and `/households/taxpayers/[id]/keeper`, and the slot `notices` of the app's layout, where later parts add their bars.

`layout.tsx` keeps `<BackupNotice />`; the slot stands below it. After taking the files over, `npm run typecheck` writes the types of the new routes.

- [ ] **Step 1: Take over the code and its tests**

`python3 <take.py> <brief>`. Then `npm run typecheck`.
Expected: no error.

- [ ] **Step 2: Run the tests**

These do not depend on each other: run them at the same time, in one command, each with its own log.

```bash
npm test -- src/modules/access/people-pages.test.tsx src/modules/access/households.test.tsx src/app
npm run test:e2e
```

Expected: every test passes, and nothing is printed that is not a result.

- [ ] **Step 3: Lint and commit**

```bash
npm run lint
git add 'src/app/(app)/@notices/notices.tsx' 'src/app/(app)/@notices/page.tsx' 'src/app/(app)/@notices/[...path]/page.tsx' 'src/app/(app)/@notices/default.tsx' 'src/app/(app)/layout.tsx' 'src/app/(app)/households/page.tsx' 'src/app/(app)/households/people/page.tsx' 'src/app/(app)/households/people/people-forms.tsx' 'src/app/(app)/households/requests/page.tsx' 'src/app/(app)/households/requests/request-forms.tsx' 'src/app/(app)/households/new/page.tsx' 'src/app/(app)/households/new/household-forms.tsx' 'src/app/(app)/households/taxpayers/[id]/keeper/page.tsx' 'src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx' 'src/modules/access/people-pages.test.tsx' 'tests/e2e/people.spec.ts'
git commit -m "feat: the pages about people, requests and households, and the bars above every page (#17)"
```

- [ ] **Step 4: Prove the tests**

One break at a time, as the Global Constraints say:

| Break | Test file | The test that must fail |
|---|---|---|
| `requests/page.tsx`: `shown` is always `yes` | `people-pages.test.tsx` | deleting an empty household names it for the people asked only |
| `requests/page.tsx`: `household_join_own` is never chosen | `people-pages.test.tsx` | who asks to join reads the name they typed |
| `requests.ts` (put back afterwards): `time` of `openRequests` is `SILENCE_TIME` whenever nobody counts | `people-pages.test.tsx` | promises no day when nobody is left to answer |
| `requests/page.tsx`: the objection is shown to nobody | `people-pages.test.tsx` | switching somebody off, as the proposer |
| `people-data.ts` (put back afterwards): `kept` is narrowed to the user's own household | `people-pages.test.tsx` | the people page shows the household |
| `people-data.ts` (put back afterwards): `lacksSuccessor` ignores `able` | `people-pages.test.tsx` | the bars: each when it has something to say |
| `notices.tsx`: the red bar stands last | `people-pages.test.tsx` | the bars: each when it has something to say |
| `hand-over-form.tsx`: the function with `router.push` is deleted (`npm run test:e2e -- people.spec.ts`) | `people.spec.ts` | a keeper hands a taxpayer over |

**The code:**

File `src/app/(app)/@notices/notices.tsx`:

```tsx
import { NoticeBar } from '@/components/ui/notice-bar'
import { lacksSuccessor } from '@/modules/access/people-data'
import { openRequests } from '@/modules/access/requests'
import { getTranslations } from 'next-intl/server'

/** The bars above every page. A part that has something to tell adds its own here. */
export async function Notices() {
  const t = await getTranslations('people')
  const requests = await openRequests()
  const count = requests.filter(({ role }) => role === 'asked').length
  const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
  const isReminded = await lacksSuccessor()
  if (!isToGo && count === 0 && !isReminded) return null

  return (
    <div className="mb-8 space-y-2">
      {isToGo && (
        <NoticeBar href="/households/requests" red>
          {t('requests.offNotice')}
        </NoticeBar>
      )}
      {count > 0 && <NoticeBar href="/households/requests">{t('requests.notice', { count })}</NoticeBar>}
      {isReminded && <NoticeBar href="/households/people">{t('successor.reminder')}</NoticeBar>}
    </div>
  )
}
```

File `src/app/(app)/@notices/page.tsx`:

```tsx
import { requireUser } from '@/modules/access/check'
import { Notices } from './notices'

export default async function HomeNotices() {
  await requireUser()
  return <Notices />
}
```

File `src/app/(app)/@notices/[...path]/page.tsx`:

```tsx
import { requireUser } from '@/modules/access/check'
import { Notices } from '../notices'

// Every address but `/`. Being a page and not a part of the layout, the bars are made anew at each move by a link.
export default async function PageNotices() {
  await requireUser()
  return <Notices />
}
```

File `src/app/(app)/@notices/default.tsx`:

```tsx
export default function NoNotices() {
  return null
}
```

Patch `src/app/(app)/layout.tsx`:

```diff
diff --git a/src/app/(app)/layout.tsx b/src/app/(app)/layout.tsx
index 47472c2..c4ee5f1 100644
--- a/src/app/(app)/layout.tsx
+++ b/src/app/(app)/layout.tsx
@@ -4,7 +4,9 @@ import { currentUser } from '@/modules/access/check'
 import { SignedInAs } from '@/modules/access/signed-in-as'
 import { getTranslations } from 'next-intl/server'
 
-export default async function AppLayout({ children }: { children: React.ReactNode }) {
+type Props = { children: React.ReactNode; notices: React.ReactNode }
+
+export default async function AppLayout({ children, notices }: Props) {
   const t = await getTranslations('common')
   // A layout protects nothing: it is not rendered again between pages. Every page calls `requireUser` itself.
   const user = await currentUser()
@@ -22,6 +24,7 @@ export default async function AppLayout({ children }: { children: React.ReactNod
       ]}
     >
       <BackupNotice />
+      {notices}
       {children}
     </AppShell>
   )
```

Patch `src/app/(app)/households/page.tsx`:

```diff
diff --git a/src/app/(app)/households/page.tsx b/src/app/(app)/households/page.tsx
index b7e42d9..1fddacc 100644
--- a/src/app/(app)/households/page.tsx
+++ b/src/app/(app)/households/page.tsx
@@ -17,6 +17,7 @@ export default async function HouseholdsPage() {
 
   const common = await getTranslations('common')
   const t = await getTranslations('access')
+  const people = await getTranslations('people')
   const countries = new Intl.DisplayNames(await getLocale(), { type: 'region' })
 
   return (
@@ -39,6 +40,9 @@ export default async function HouseholdsPage() {
               </li>
             ))}
           </ul>
+          <Text className="mt-2">
+            <TextLink href="/households/people">{people('title')}</TextLink>
+          </Text>
         </section>
 
         <section>
```

File `src/app/(app)/households/people/page.tsx`:

```tsx
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { renameTaxpayer } from '@/modules/access/households'
import { peoplePage } from '@/modules/access/people-data'
import { RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
import { getTranslations } from 'next-intl/server'
import { AddUserForm, DeleteHouseholdForm, SuccessorForm, SwitchUserForm } from './people-forms'

export default async function PeoplePage() {
  await requireUser()
  const { others, switchedOff, kept, successor, successorOf, emptyHouseholds } = await peoplePage()
  const t = await getTranslations('people')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section className="space-y-2">
          <Text>
            <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
          <Text>
            <TextLink href="/households/new">{t('move.title')}</TextLink>
          </Text>
        </section>

        <section className="space-y-4">
          <Subheading>{t('successor.title')}</Subheading>
          <Text>{t('successor.hint')}</Text>
          <Text>
            <Strong>{successor ?? t('successor.none')}</Strong>
          </Text>
          <SuccessorForm />
          {successorOf.length > 0 && (
            <>
              <Text>{t('successor.of')}</Text>
              <ul>
                {successorOf.map(({ id, name }) => (
                  <li key={id}>
                    <Text>{name}</Text>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="space-y-4">
          <Subheading>{t('users.add')}</Subheading>
          <AddUserForm />
        </section>

        <section className="space-y-4">
          <Subheading>{t('users.offOn')}</Subheading>
          <SwitchUserForm others={others} />
          {switchedOff.length > 0 && (
            <>
              <Text>{t('users.switchedOff')}</Text>
              <ul>
                {switchedOff.map(({ id, name, username }) => (
                  <li key={id}>
                    <Text>
                      {name} ({username})
                    </Text>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {kept.length > 0 && (
          <section aria-label={t('users.kept')}>
            <Subheading>{t('users.kept')}</Subheading>
            <ul className="mt-4 max-w-md space-y-6">
              {kept.map(({ id, name, household }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    <Strong>{name}</Strong> · {household}
                  </Text>
                  <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />
                  <Text className="flex gap-4">
                    <TextLink href={`/households/taxpayers/${id}/access`} aria-label={`${t('users.access')}: ${name}`}>
                      {t('users.access')}
                    </TextLink>
                    <TextLink
                      href={`/households/taxpayers/${id}/keeper`}
                      aria-label={`${t('handOver.title')}: ${name}`}
                    >
                      {t('handOver.title')}
                    </TextLink>
                  </Text>
                </li>
              ))}
            </ul>
          </section>
        )}

        {emptyHouseholds.length > 0 && (
          <section>
            <Subheading>{t('move.empty')}</Subheading>
            <ul className="mt-4 space-y-6">
              {emptyHouseholds.map(({ id, startedOn }) => {
                const label = t('move.emptyOne', { date: startedOn })
                return (
                  <li key={id} className="space-y-2">
                    <Text>{label}</Text>
                    <DeleteHouseholdForm id={id} label={label} />
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}
```

File `src/app/(app)/households/people/people-forms.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { addUser, deleteHousehold, saveSuccessor, switchUser } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useId } from 'react'

export function AddUserForm() {
  const t = useTranslations('people.users')
  const { answer, typed, submit, pending } = usePeopleForm(addUser)

  return (
    <form action={submit} aria-label={t('add')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('displayName')}</Label>
        <Input name="displayName" defaultValue={typed.displayName} autoComplete="off" required />
      </Field>
      <Field>
        <Label>{t('username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('propose')}
      </Button>
    </form>
  )
}

export function SwitchUserForm({ others }: { others: { username: string; name: string }[] }) {
  const t = useTranslations('people.users')
  const suggestions = useId()
  const { answer, typed, submit, pending } = usePeopleForm(switchUser)

  return (
    <form action={submit} aria-label={t('offOn')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('username')}</Label>
        <Input
          name="username"
          defaultValue={typed.username}
          list={suggestions}
          autoComplete="off"
          autoCapitalize="none"
          required
        />
      </Field>
      <datalist id={suggestions}>
        {others.map(({ username, name }) => (
          <option key={username} value={username}>
            {name}
          </option>
        ))}
      </datalist>
      <PeopleAnswerText answer={answer} />
      <div className="flex gap-2">
        <Button type="submit" name="to" value="off" outline disabled={pending}>
          {t('off')}
        </Button>
        <Button type="submit" name="to" value="on" outline disabled={pending}>
          {t('on')}
        </Button>
      </div>
    </form>
  )
}

export function SuccessorForm() {
  const t = useTranslations('people')
  const { answer, typed, submit, pending } = usePeopleForm(saveSuccessor)

  return (
    <form action={submit} aria-label={t('successor.title')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('users.username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('successor.save')}
      </Button>
    </form>
  )
}

export function DeleteHouseholdForm({ id, label }: { id: string; label: string }) {
  const t = useTranslations('people.move')
  const { answer, submit, pending } = usePeopleForm(deleteHousehold)

  return (
    <form action={submit} aria-label={label} className="space-y-2">
      <input type="hidden" name="household" value={id} />
      <Button type="submit" outline disabled={pending}>
        {t('delete')}
      </Button>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
```

File `src/app/(app)/households/requests/page.tsx`:

```tsx
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { newUsers } from '@/modules/access/request-kinds'
import { openRequests, type OpenRequest } from '@/modules/access/requests'
import { getTranslations } from 'next-intl/server'
import { AnswerForm, ObjectForm, SetupCodeForm, WithdrawForm } from './request-forms'

export default async function RequestsPage() {
  await requireUser()
  const requests = await openRequests()
  const added = await newUsers()
  const t = await getTranslations('people')

  const sentence = ({ kind, role, proposer, person, username, household }: OpenRequest) => {
    const key = kind === 'household_join' && role === 'proposer' ? 'household_join_own' : kind
    const shown = household === null ? 'no' : 'yes'
    return t(`kinds.${key}`, {
      proposer: proposer ?? '',
      person: person ?? '',
      username: username ?? '',
      household: household ?? '',
      shown,
    })
  }

  const howItStands = ({ approvals, anybodyAsked }: OpenRequest, until: string) => {
    if (approvals) return `${t('requests.count', approvals)} · ${t('requests.until', { date: until })}`
    return t(anybodyAsked ? 'requests.unanswered' : 'requests.nobodyAsked', { date: until })
  }

  const list = (role: OpenRequest['role'], button: (request: OpenRequest, about: string) => React.ReactNode) => {
    const own = requests.filter((request) => request.role === role)
    if (own.length === 0) return <Text className="mt-2">{t('requests.none')}</Text>
    return (
      <ul className="mt-4 max-w-xl space-y-6">
        {own.map((request) => (
          <li key={request.id} className="space-y-2">
            <Text>
              <Strong>{sentence(request)}</Strong>
            </Text>
            {request.until && <Text>{howItStands(request, request.until)}</Text>}
            {request.objected && role !== 'proposer' && (
              <Text>{t('requests.objected', { name: request.person ?? '' })}</Text>
            )}
            {button(request, sentence(request))}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      <PageHeader title={t('requests.title')} />
      <div className="mt-8 space-y-10">
        <section aria-label={t('requests.waiting')}>
          <Subheading>{t('requests.waiting')}</Subheading>
          {list('asked', ({ id }, about) => (
            <AnswerForm id={id} about={about} />
          ))}
        </section>

        <section aria-label={t('requests.aboutYou')}>
          <Subheading>{t('requests.aboutYou')}</Subheading>
          {list(
            'subject',
            ({ id, kind, objected, anybodyAsked }, about) =>
              kind === 'user_off' &&
              !objected && (
                <>
                  <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
                  <ObjectForm id={id} about={about} />
                </>
              )
          )}
        </section>

        <section aria-label={t('requests.yours')}>
          <Subheading>{t('requests.yours')}</Subheading>
          {list('proposer', ({ id }, about) => (
            <WithdrawForm id={id} about={about} />
          ))}
          {added.length > 0 && (
            <ul className="mt-6 max-w-xl space-y-6">
              {added.map(({ id, name, username }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    <Strong>{name}</Strong> ({username})
                  </Text>
                  <SetupCodeForm id={id} name={name} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
```

File `src/app/(app)/households/requests/request-forms.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Text } from '@/components/catalyst/text'
import { answerRequest, makeCode, objectToRequest, withdrawRequest } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'

/** `about` is the request's sentence, which tells one form from another. */
type Props = { id: string; about: string }

export function AnswerForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(answerRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <div className="flex gap-2">
        <Button type="submit" name="answer" value="approve" disabled={pending}>
          {t('approve')}
        </Button>
        <Button type="submit" name="answer" value="refuse" outline disabled={pending}>
          {t('refuse')}
        </Button>
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function ObjectForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(objectToRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <Button type="submit" disabled={pending}>
        {t('object')}
      </Button>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function WithdrawForm({ id, about }: Props) {
  const t = useTranslations('people.requests')
  const { answer, submit, pending } = usePeopleForm(withdrawRequest)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <input type="hidden" name="request" value={id} />
      <Button type="submit" outline disabled={pending}>
        {t('withdraw')}
      </Button>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}

export function SetupCodeForm({ id, name }: { id: string; name: string }) {
  const t = useTranslations('people.users')
  const { answer, submit, pending } = usePeopleForm(makeCode)

  return (
    <form action={submit} aria-label={name} className="space-y-2">
      <input type="hidden" name="user" value={id} />
      <Button type="submit" outline disabled={pending}>
        {t('makeCode')}
      </Button>
      <div role="status" className="empty:hidden">
        {answer?.ok && answer.code && <Text>{t('codeOnce', { name, code: answer.code })}</Text>}
      </div>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
```

File `src/app/(app)/households/new/page.tsx`:

```tsx
import { Subheading } from '@/components/catalyst/heading'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { countries } from '@/modules/access/countries'
import { getLocale, getTranslations } from 'next-intl/server'
import { JoinHouseholdForm, StartHouseholdForm } from './household-forms'

export default async function NewHouseholdPage() {
  await requireUser()
  const t = await getTranslations('people.move')
  const names = new Intl.DisplayNames(await getLocale(), { type: 'region' })

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Subheading>{t('start')}</Subheading>
          <StartHouseholdForm countries={countries.map((code) => ({ code, name: names.of(code) ?? code }))} />
        </section>
        <section className="space-y-4">
          <Subheading>{t('join')}</Subheading>
          <JoinHouseholdForm />
        </section>
      </div>
    </>
  )
}
```

File `src/app/(app)/households/new/household-forms.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { joinHousehold, startOwnHousehold } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'

export function StartHouseholdForm({ countries }: { countries: { code: string; name: string }[] }) {
  const t = useTranslations('people.move')
  const access = useTranslations('access')
  const router = useRouter()
  const { answer, typed, submit, pending } = usePeopleForm(startOwnHousehold, () => router.push('/households'))

  return (
    <form action={submit} aria-label={t('start')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" defaultValue={typed.name} autoComplete="off" required />
      </Field>
      <Field>
        <Label>{access('household.country')}</Label>
        {/* The key: React does not put a select back to a new default value. */}
        <Select key={typed.country} name="country" defaultValue={typed.country}>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('start')}
      </Button>
    </form>
  )
}

export function JoinHouseholdForm() {
  const t = useTranslations('people.move')
  const { answer, typed, submit, pending } = usePeopleForm(joinHousehold)

  return (
    <form action={submit} aria-label={t('join')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('joinWho')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('join')}
      </Button>
    </form>
  )
}
```

File `src/app/(app)/households/taxpayers/[id]/keeper/page.tsx`:

```tsx
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { keptTaxpayer } from '@/modules/access/people-data'
import { getTranslations } from 'next-intl/server'
import { HandOverForm } from './hand-over-form'

export default async function TaxpayerKeeperPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const taxpayer = await keptTaxpayer(id)
  if (!taxpayer) return <Denied />
  const t = await getTranslations('people')

  return (
    <>
      <PageHeader title={`${t('handOver.title')}: ${taxpayer.name}`} />
      <div className="mt-8">
        {taxpayer.waits ? (
          <Text>
            {t('handOver.waits')} <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
        ) : (
          <HandOverForm taxpayer={taxpayer.id} offerOwn={taxpayer.kind === 'person'} />
        )}
      </div>
    </>
  )
}
```

File `src/app/(app)/households/taxpayers/[id]/keeper/hand-over-form.tsx`:

```tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Text } from '@/components/catalyst/text'
import { handTaxpayerOver } from '@/modules/access/people-actions'
import { PeopleAnswerText, usePeopleForm } from '@/modules/access/people-form'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'

export function HandOverForm({ taxpayer, offerOwn }: { taxpayer: string; offerOwn: boolean }) {
  const t = useTranslations('people.handOver')
  const router = useRouter()
  const { answer, typed, submit, pending } = usePeopleForm(handTaxpayerOver, ({ done }) => {
    if (done) router.push('/households/people')
  })

  return (
    <form action={submit} aria-label={t('title')} className="max-w-md space-y-6">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <Text>{t('hint')}</Text>
      <Field>
        <Label>{t('to')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      {offerOwn && (
        <CheckboxField>
          <Checkbox name="own" />
          <Label>{t('own')}</Label>
        </CheckboxField>
      )}
      <CheckboxField>
        <Checkbox name="confirm" />
        <Label>{t('confirm')}</Label>
      </CheckboxField>
      <PeopleAnswerText answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}
```

File `src/modules/access/people-pages.test.tsx`:

```tsx
import { Notices } from '@/app/(app)/@notices/notices'
import NewHouseholdPage from '@/app/(app)/households/new/page'
import PeoplePage from '@/app/(app)/households/people/page'
import RequestsPage from '@/app/(app)/households/requests/page'
import TaxpayerKeeperPage from '@/app/(app)/households/taxpayers/[id]/keeper/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, startHousehold } from './request-kinds'
import { answer, object } from './requests'
import { handOver, nameSuccessor } from './succession'
import { addAbleUser, addHousehold, addTaxpayerOf, addUser, newBrowser, passDays, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))

let household: string
let elsewhere: string
let budi: string
let siti: string
let jauh: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  jauh = await addAbleUser(elsewhere, { username: 'jauh', display_name: 'Orang Jauh' })
  await signInAs(budi)
})

async function html(content: React.ReactNode | Promise<React.ReactNode>) {
  const page = await content
  const text = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {page}
    </NextIntlClientProvider>
  )
  return text.replaceAll('&#x27;', "'").replaceAll('<!-- -->', '')
}
const keeperPage = (id: string) => html(TaxpayerKeeperPage({ params: Promise.resolve({ id }) }))
const requestsAs = async (user: string) => {
  await signInAs(user)
  return html(RequestsPage())
}
/** The part of the page under one of its lists. */
const listed = (page: string, name: string) => page.split(`aria-label="${name}"`)[1].split('</section>')[0]
const DAY = 24 * 60 * 60 * 1000
const dayIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

test('the people page shows the household, what the user keeps anywhere, and both sides of succession', async () => {
  await addUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
  const shop = await addTaxpayerOf(budi, elsewhere, 'Toko Contoh')
  await addTaxpayerOf(siti, household, 'Rahasia Contoh')
  await db.updateTable('users').set({ successor_user_id: budi }).where('id', '=', jauh).execute()

  const before = await html(PeoplePage())
  expect(before).toContain('None named')
  expect(before).toContain('You are the successor of')
  expect(before).toContain('Orang Jauh')
  expect(before).toContain('<option value="siti">Siti Contoh</option>')
  expect(before).toContain('Switched off')
  expect(before).toContain('Tidak Aktif (pergi)')
  expect(before).not.toContain('Rahasia Contoh')
  expect(before).not.toContain('Empty households')
  const kept = listed(before, 'Taxpayers you keep')
  expect(kept).toContain('Toko Contoh</strong> · Rumah Jauh')
  expect(kept).toContain('aria-label="Toko Contoh"')
  for (const page of ['access', 'keeper']) expect(kept).toContain(`href="/households/taxpayers/${shop}/${page}"`)

  await nameSuccessor('siti')
  expect(await html(PeoplePage())).not.toContain('None named')
})

test('after a move, the own record and the one left behind are both listed with their households', async () => {
  const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', self).execute()
  await addTaxpayerOf(budi, household, 'Toko Contoh')
  await startHousehold('Rumah Baru', 'ID')
  const kept = listed(await html(PeoplePage()), 'Taxpayers you keep')
  expect(kept).toContain('Budi Contoh</strong> · Rumah Baru')
  expect(kept).toContain('Toko Contoh</strong> · Rumah Contoh')
})

test('an empty household is listed by its day and not by its name, for the people related to it', async () => {
  const empty = await addHousehold(household)
  await db
    .updateTable('households')
    .set({ name: 'Rumah Kosong', created_at: '2026-03-04T23:30:00Z' })
    .where('id', '=', empty)
    .execute()
  const page = await html(PeoplePage())
  expect(page).toContain('Started on 2026-03-04')
  expect(page).toContain(`name="household" value="${empty}"`)
  expect(page).not.toContain('Rumah Kosong')
  expect(page.match(/name="household"/g)).toHaveLength(1)
  await signInAs(jauh)
  expect(await html(PeoplePage())).not.toContain('Started on')

  await addUser(empty)
  await signInAs(budi)
  expect(await html(PeoplePage())).not.toContain('Empty households')
})

test('switching somebody off, as the proposer, the person and the people asked read it', async () => {
  await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh' })
  await proposeSwitch('siti', 'off')
  const joko = (await db.selectFrom('users').select('id').where('username', '=', 'joko').executeTakeFirstOrThrow()).id

  const own = await requestsAs(budi)
  expect(own).toContain('Budi Contoh wants to switch off Siti Contoh (siti).')
  expect(own).toContain('Withdraw')
  expect(own).not.toContain('Rumah Contoh')

  const theirs = await requestsAs(siti)
  expect(listed(theirs, 'About you')).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
  expect(theirs).toContain('Your objection is shown to the people who can approve.')
  expect(theirs).toContain('I object')

  const asked = listed(await requestsAs(joko), 'Waiting for your answer')
  expect(asked).toContain('Budi Contoh wants to switch off Siti Contoh (siti) of Rumah Contoh.')
  expect(asked).toContain(`0 of 1 approvals · Until ${dayIn(14)}`)
  expect(asked).toContain('Approve')
  expect(asked).not.toContain('objects')

  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  await signInAs(siti)
  await object(id)
  expect(await html(RequestsPage())).not.toContain('I object<')
  expect(await requestsAs(joko)).toContain('Siti Contoh objects.')
})

test('without anybody to ask, and after 14 days of silence, it tells the 60th day', async () => {
  await proposeSwitch('siti', 'off')
  const alone = await requestsAs(siti)
  expect(alone).toContain('There is nobody else who can approve. Your objection stops this request at once.')
  expect(alone).toContain(`There is nobody else who can approve. It takes effect on ${dayIn(60)} unless`)

  await db.deleteFrom('access_requests').execute()
  const joko = await addAbleUser(household)
  await signInAs(budi)
  await proposeSwitch('siti', 'off')
  await passDays(20)
  expect(await requestsAs(joko)).toContain(`Nobody has answered. It takes effect on ${dayIn(40)} at the latest`)
})

test('a request that time will not carry out promises no day when nobody is left to answer', async () => {
  await proposeUser('Ari Contoh', 'ari')
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  const page = await html(RequestsPage())
  expect(page).toContain('wants to add Ari Contoh')
  expect(page).not.toMatch(/takes effect|Until/)
})

test('who asks to join reads the name they typed, and the people asked read the household', async () => {
  await proposeJoin('jauh')
  const own = await html(RequestsPage())
  expect(own).toContain('You want to move into the household of jauh.')
  expect(own).not.toContain('Rumah Jauh')
  expect(await requestsAs(jauh)).toContain('Budi Contoh wants to move into Rumah Jauh.')
})

test('deleting an empty household names it for the people asked only', async () => {
  const empty = await addHousehold(household)
  await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', empty).execute()
  await proposeDeletion(empty)
  const own = await html(RequestsPage())
  expect(own).toContain('Budi Contoh wants to delete an empty household.')
  expect(own).not.toContain('Rumah Kosong')
  expect(await requestsAs(siti)).toContain('Budi Contoh wants to delete the household Rumah Kosong.')
})

test('a hand-over names who gives and who receives, never the taxpayer', async () => {
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')
  await handOver(shop, 'jauh', false)
  const text = 'Budi Contoh wants to hand books they keep over to Orang Jauh (jauh) in'
  expect(await requestsAs(budi)).toContain(`${text} another household.`)
  const asked = await requestsAs(siti)
  expect(asked).toContain(`${text} the household Rumah Jauh.`)
  expect(asked).not.toContain('Toko Contoh')
  const receiver = listed(await requestsAs(jauh), 'About you')
  expect(receiver).toContain(`${text} the household Rumah Jauh.`)
  expect(receiver).not.toContain('<button')
})

test('switching on again names the household for the people asked', async () => {
  await addAbleUser(household, { username: 'pergi', display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await proposeSwitch('pergi', 'on')
  expect(await html(RequestsPage())).toContain('Budi Contoh wants to switch Tidak Aktif (pergi) on again.')
  expect(await requestsAs(siti)).toContain('wants to switch Tidak Aktif (pergi) of Rumah Contoh on again.')
})

test('an answered request leaves the list and the count, and a new user gets a button for the code', async () => {
  await proposeUser('Ari Contoh', 'ari')
  const asked = await requestsAs(siti)
  expect(asked).toContain('Budi Contoh wants to add Ari Contoh (ari) to Rumah Contoh.')
  expect(await html(Notices())).toContain('1 request waits for your answer.')
  await answer((await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()).id, 'approve')
  expect(listed(await html(RequestsPage()), 'Waiting for your answer')).toContain('No requests.')
  expect(await html(Notices())).not.toContain('for your answer')

  const own = await requestsAs(budi)
  expect(own).toContain('Ari Contoh</strong> (ari)')
  expect(own).toContain('Make a setup code')
})

test('the bars: each when it has something to say, the one about being switched off first and in red', async () => {
  expect(await html(Notices())).toContain('You have no successor. Name one now.')
  await nameSuccessor('siti')
  expect(await html(Notices())).toBe('')
  // A successor who is not able does not count as one.
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  expect(await html(Notices())).toContain('You have no successor.')
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', siti).execute()

  await signInAs(siti)
  await proposeSwitch('budi', 'off')
  await proposeUser('Ari Contoh', 'ari')
  await proposeUser('Tuti Contoh', 'tuti')
  await signInAs(budi)
  const bars = await html(Notices())
  expect(bars.match(/<a /g)).toHaveLength(2)
  expect(bars.indexOf('Somebody has asked to switch your account off.')).toBeLessThan(
    bars.indexOf('2 requests wait for your answer.')
  )
  expect(bars.match(/bg-red-500/g)).toHaveLength(2)
})

test('the page to start or join a household offers the countries by name', async () => {
  const page = await html(NewHouseholdPage())
  expect(page).toContain('<option value="AU">Australia</option>')
  expect(page.match(/my own taxpayer record and its books move with me/g)).toHaveLength(2)
})

test('the hand-over page is for the keeper, and says so while a request is open', async () => {
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')
  const page = await keeperPage(shop)
  expect(page).toContain('Hand the taxpayer over: Toko Contoh')
  expect(page).toContain("This is that person's own record")
  expect(page).toContain('To somebody of your household this takes effect at once.')

  await handOver(shop, 'jauh', false)
  const waiting = await keeperPage(shop)
  expect(waiting).toContain('This request waits for approval.')
  expect(waiting).not.toContain('<form')
  for (const id of ['x', randomUUID(), await addTaxpayerOf(siti, household)])
    expect(await keeperPage(id)).toContain('You do not have access.')

  await db.updateTable('taxpayers').set({ kind: 'business', keeper_user_id: siti }).execute()
  await signInAs(siti)
  // The former keeper's request does not stand in the way of the present one.
  const business = await keeperPage(shop)
  expect(business).toContain('<form')
  expect(business).not.toContain('own record')
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  for (const page of [PeoplePage, RequestsPage, NewHouseholdPage, Notices])
    await expect(page()).rejects.toThrow('redirect to /sign-in')
  await expect(keeperPage(household)).rejects.toThrow('redirect to /sign-in')
})
```

File `tests/e2e/people.spec.ts`:

```ts
import { expect, test, type Page } from '@playwright/test'
import pg from 'pg'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

const offBar = (page: Page) => page.getByRole('link', { name: 'Ada permintaan untuk menonaktifkan akun Anda.' })
const waitingBar = (page: Page) => page.getByRole('link', { name: 'permintaan menunggu jawaban Anda.' })
const successorBar = (page: Page) => page.getByRole('link', { name: 'Anda belum memiliki penerus.' })
const toMenu = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()

async function query(text: string, values: string[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(text, values)
  } finally {
    await client.end()
  }
}

async function proposeOff(page: Page, username: string) {
  await page.goto('/households/people')
  const form = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
  await form.getByLabel('Nama pengguna').fill(username)
  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()
}

test('a user alone adds a second one, who comes in and objects to being switched off', async ({ page, browser }) => {
  await setUpAndSignIn(page, await createUser())
  await toMenu(page, 'Rumah tangga')
  await page.getByRole('link', { name: 'Orang dan perubahan' }).click()

  const second = `user-${Date.now().toString(36)}`
  const add = page.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Siti Contoh')
  // A refusal keeps what was filled in.
  await add.getByLabel('Nama pengguna').fill('s!')
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Nama pengguna harus 3 sampai 32 karakter')).toBeVisible()
  await expect(add.getByLabel('Nama', { exact: true })).toHaveValue('Siti Contoh')
  await add.getByLabel('Nama pengguna').fill(second)
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Sudah berlaku.')).toBeVisible()
  await add.getByRole('link', { name: 'Permintaan' }).click()

  await page.getByRole('button', { name: 'Buat kode penyiapan' }).click()
  const told = await page.getByText('Kode untuk Siti Contoh:').innerText()
  const other = await browser.newContext()
  const theirs = await other.newPage()
  await setUpAndSignIn(theirs, { username: second, setupCode: told.match(/\w{4}-\w{4}-\w{4}/)![0], household: '' })
  await expect(offBar(theirs)).toHaveCount(0)

  await proposeOff(page, second)
  await theirs.reload()
  await offBar(theirs).click()
  await expect(theirs.getByText('Keberatan Anda langsung menghentikan permintaan ini.')).toBeVisible()
  await theirs.getByRole('button', { name: 'Saya keberatan' }).click()
  await expect(theirs.getByRole('button', { name: 'Saya keberatan' })).toHaveCount(0)
  await expect(offBar(theirs)).toHaveCount(0)
  await page.goto('/households/requests')
  await expect(page.getByRole('button', { name: 'Batalkan' })).toHaveCount(0)
  await other.close()
})

test('the bars come and go as the user moves by links, without the app being loaded again', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const { household, username } = user
  const [siti, joko] = [await createUser({ household }), await createUser({ household })]
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  const loaded = () => page.evaluate(() => 'loadedOnce' in window)
  await page.evaluate(() => Object.assign(window, { loadedOnce: true }))

  await expect(successorBar(page)).toBeVisible()
  await expect(waitingBar(page)).toHaveCount(0)

  // Somebody else asks while the page is open: the bar is there at the next move.
  await theirs.goto('/households/people')
  const add = theirs.getByRole('form', { name: 'Tambah pengguna' })
  await add.getByLabel('Nama', { exact: true }).fill('Ari Contoh')
  await add.getByLabel('Nama pengguna').fill(`${joko.username}-b`)
  await add.getByRole('button', { name: 'Ajukan' }).click()
  await expect(add.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await proposeOff(theirs, username)
  await toMenu(page, 'Pembukuan')
  await expect(page).toHaveURL('/books')
  await expect(offBar(page)).toBeVisible()
  await expect(waitingBar(page)).toContainText('1 permintaan')
  await expect(successorBar(page)).toBeVisible()
  await expect(page.locator('main a[href^="/households/"]')).toHaveText([
    /menonaktifkan/,
    /menunggu jawaban/,
    /penerus/,
  ])

  await successorBar(page).click()
  const successor = page.getByRole('form', { name: 'Penerus Anda' })
  await successor.getByLabel('Nama pengguna').fill(siti.username)
  await successor.getByRole('button', { name: 'Simpan' }).click()
  await expect(successorBar(page)).toHaveCount(0)

  await offBar(page).click()
  await page.getByRole('button', { name: 'Saya keberatan' }).click()
  await expect(offBar(page)).toHaveCount(0)
  await expect(waitingBar(page)).toBeVisible()
  await page.getByRole('button', { name: 'Tolak' }).click()
  await expect(waitingBar(page)).toHaveCount(0)

  await proposeOff(theirs, username)
  await toMenu(page, 'Beranda')
  await expect(offBar(page)).toBeVisible()
  await expect(waitingBar(page)).toHaveCount(0)
  await expect(successorBar(page)).toHaveCount(0)
  await expect(page).toHaveURL('/')
  expect(await loaded()).toBe(true)

  expect((await page.goto('/households/nothing-here'))?.status()).toBe(404)
  await others.close()
})

test('a keeper hands a taxpayer over, renames another, and starts a household of their own', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  await setUpAndSignIn(await others.newPage(), siti)
  await others.close()
  await setUpAndSignIn(page, user)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  for (const name of ['Toko Contoh', 'Warung Contoh']) {
    await add.getByLabel('Nama').fill(name)
    await add.getByRole('button').click()
    await expect(page.getByRole('form', { name })).toBeVisible()
  }

  await page.getByRole('link', { name: 'Orang dan perubahan' }).click()
  const kept = page.getByRole('region', { name: 'Wajib pajak yang Anda kelola' })
  const warung = kept.getByRole('form', { name: 'Warung Contoh' })
  await warung.getByRole('textbox').fill('Warung Baru')
  await warung.getByRole('button', { name: 'Simpan' }).click()
  await expect(kept.getByRole('form', { name: 'Warung Baru' })).toBeVisible()

  await kept.getByRole('link', { name: 'Serahkan wajib pajak: Toko Contoh' }).click()
  const form = page.getByRole('form', { name: 'Serahkan wajib pajak' })
  await form.getByLabel('Kepada (nama pengguna)').fill(siti.username)
  await form.getByRole('button', { name: 'Serahkan' }).click()
  await expect(form.getByText('Centang kotaknya terlebih dahulu.')).toBeVisible()
  await expect(form.getByLabel('Kepada (nama pengguna)')).toHaveValue(siti.username)
  await form.getByRole('checkbox', { name: 'Saya mengerti' }).click()
  await form.getByRole('button', { name: 'Serahkan' }).click()
  await expect(page).toHaveURL('/households/people')
  await expect(kept.getByRole('form')).toHaveCount(1)
  await expect(page.getByText('Anda tidak memiliki akses.')).toHaveCount(0)

  await page.getByRole('link', { name: 'Pindah rumah tangga' }).click()
  const start = page.getByRole('form', { name: 'Mulai rumah tangga sendiri' })
  await start.getByLabel('Nama rumah tangga').fill('Rumah Baru')
  await start.getByLabel('Negara').selectOption({ label: 'Australia' })
  await start.getByRole('button').click()
  await expect(start.getByText('Centang kotaknya terlebih dahulu.')).toBeVisible()
  await expect(start.getByLabel('Negara')).toHaveValue('AU')
  await start.getByRole('checkbox').click()
  await start.getByRole('button').click()
  await expect(page).toHaveURL('/households')
  await expect(page.getByText('Rumah Baru')).toBeVisible()
  await expect(page.getByText('Negara: Australia')).toBeVisible()
})

test('whoever is due to be switched off opens the sign-in page, with nothing of the app before it', async ({
  page,
  browser,
}) => {
  const user = await createUser()
  const siti = await createUser({ household: user.household })
  const others = await browser.newContext()
  const theirs = await others.newPage()
  await setUpAndSignIn(page, user)
  await setUpAndSignIn(theirs, siti)
  await proposeOff(page, siti.username)
  await query(
    `update access_requests set created_at = created_at - interval '61 days' where detail ->> 'username' = $1`,
    [siti.username]
  )
  // Without scripts the browser shows what the server sent, and nothing that came later.
  const answer = await others.request.get('/households', { maxRedirects: 0 })
  expect(await answer.text()).not.toContain(siti.username)
  await theirs.goto('/households')
  await expect(theirs).toHaveURL('/sign-in')
  await expect(theirs.getByRole('heading', { level: 1 })).toHaveText('Masuk')
  await others.close()
})
```

## Sweep

What review #1 found and amendment 4 of the spec (v14) takes up.

### Task 5: The sweep of review #1

**Files:**
- Modify: `src/modules/access/people-actions.ts`
- Modify: `src/modules/access/succession.ts`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Modify: `src/modules/access/test-support.ts`
- Test: `src/modules/access/people-actions.test.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Test: `src/modules/access/request-kinds.test.ts`
- Test: `src/modules/access/requests.test.ts`
- Test: `src/modules/access/succession.test.ts`
- Test: `tests/e2e/people.spec.ts`

**Interfaces:**
- Depends: 1, 2, 3, 4
- Model: standard
- Consumes: from Task 1 `addAbleUser` and the test helpers; from Task 3 `acted`; from Task 4 `SwitchUserForm` and the page tests.
- Produces: `connectionsWait(count: number)` exported from `test-support.ts`.

This task gives its changes as code to write by hand, not as `File` and `Patch` blocks, so `take.py` is not used.

- [ ] **Step 1: Write the tests that fail today**

In `people-actions.test.ts`, at the end:

```ts
test('an answer to a request that is closed already is refused, and the pages are made anew without it', async () => {
  await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))
  const request = await newest()
  await signInAs(siti)
  await answerRequest(null, formOf({ request, answer: 'refuse' }))
  vi.mocked(revalidatePath).mockClear()
  expect(await answerRequest(null, formOf({ request, answer: 'approve' }))).toEqual(refused('requests.closed'))
  expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/', 'layout']])
})
```

In `tests/e2e/people.spec.ts`, after the function `proposeOff`:

```ts
test('Enter in the field of the form that switches users off or on sends nothing', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/households/people')
  const form = page.getByRole('form', { name: 'Nonaktifkan atau aktifkan pengguna' })
  await form.evaluate((element) => element.addEventListener('submit', () => element.setAttribute('data-sent', 'yes')))
  await form.getByLabel('Nama pengguna').fill('tidak-ada')
  await form.getByLabel('Nama pengguna').press('Enter')
  await expect(form).not.toHaveAttribute('data-sent')
  // The buttons still send, so the listener above would have seen it.
  await form.getByRole('button', { name: 'Nonaktifkan', exact: true }).click()
  await expect(form).toHaveAttribute('data-sent', 'yes')
  await expect(form.getByText('Pengguna tidak ditemukan.')).toBeVisible()
})
```

- [ ] **Step 2: See both fail**

At the same time, each with its own log:

```bash
npm test -- src/modules/access/people-actions.test.ts
npm run test:e2e -- people.spec.ts
```

Expected: the first new test fails because `revalidatePath` was not called (`[]` against `[['/', 'layout']]`); the second because the form has `data-sent`.

- [ ] **Step 3: The changes that make them pass**

In `people-actions.ts`, the `catch` of `acted`, and the comment above the function:

```ts
/**
 * Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. Also when
 * the request was closed already: the page that was answered from still shows it.
 */
```

```ts
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      if (error.key === 'requests.closed') revalidatePath('/', 'layout')
      return { ok: false, error: error.key }
    }
```

In `people-forms.tsx`, as the first thing inside the `<form>` of `SwitchUserForm`:

```tsx
      {/* Enter presses a form's first submit button. This one does nothing, so nobody is switched off by it. */}
      <button type="submit" hidden disabled />
```

Run the two commands of Step 2 again. Expected: every test passes.

- [ ] **Step 4: The comment of `whyNot`**

In `succession.ts`, the comment above `whyNot` becomes:

```ts
/**
 * Why the taxpayer cannot be handed over, or null. It locks both rows, so the keeper and whether the new keeper is able
 * hold until the commit. A record of their own that the new keeper adds meanwhile is not held off.
 */
```

- [ ] **Step 5: One helper for the lock tests**

In `test-support.ts`, with `import { expect, vi } from 'vitest'` among the imports, after `passDays`:

```ts
/** Waits until that many other connections wait for a lock. */
export const connectionsWait = (count: number) =>
  vi.waitFor(async () => {
    const { rows } = await sql`select from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
    expect(rows).toHaveLength(count)
  })
```

Delete `connectionsWait` from `request-kinds.test.ts` and `requests.test.ts` and `somebodyWaits` from `succession.test.ts`, each with its comment, and import `connectionsWait` from `./test-support` there. In `succession.test.ts` the two calls `somebodyWaits()` become `connectionsWait(1)`. `sql` stays imported in all three: they still use it.

- [ ] **Step 6: The tests that did not discriminate**

In `request-outcome.test.ts`, as the last line of the test "for %s an approval by somebody who is switched off since does not count":

```ts
  // Alone it carries nothing: a switch-off goes on waiting for its 60th day.
  expect(decided(kind, [gone(yes)])).toBe(kind === 'user_off' ? 'open' : 'lapsed')
```

In `people-actions.test.ts`, after the test of Step 1:

```ts
test('an answer that is neither yes nor no is refused, and the request stays unanswered', async () => {
  await addUser(null, formOf({ displayName: 'Ari Contoh', username: 'ari' }))
  const request = await newest()
  await signInAs(siti)
  expect(await answerRequest(null, formOf({ request, answer: 'maybe' }))).toEqual(refused('denied'))
  const asked = await db.selectFrom('access_request_people').select('answer').execute()
  expect(asked).toEqual([{ answer: null }])
})
```

In `people-pages.test.tsx`, `listed` becomes:

```tsx
/** The part of the page under one of its lists. */
function listed(page: string, name: string) {
  const label = `aria-label="${name}"`
  expect(page).toContain(label)
  return page.split(label)[1].split('</section>')[0]
}
```

and the last line of the test "switching somebody off, as the proposer, the person and the people asked read it" is followed by:

```tsx
  expect(await requestsAs(budi)).not.toContain('objects')
```

- [ ] **Step 7: Run what changed, lint and commit**

At the same time, each with its own log:

```bash
npm test -- src/modules/access
npm run test:e2e -- people.spec.ts
npm run lint
npm run typecheck
```

Expected: every test passes, lint and types are clean.

```bash
git add src/modules/access/people-actions.ts src/modules/access/succession.ts 'src/app/(app)/households/people/people-forms.tsx' src/modules/access/test-support.ts src/modules/access/people-actions.test.ts src/modules/access/request-outcome.test.ts src/modules/access/people-pages.test.tsx src/modules/access/request-kinds.test.ts src/modules/access/requests.test.ts src/modules/access/succession.test.ts tests/e2e/people.spec.ts
git commit -m "fix: what review #1 of approvals found (#17)"
```

- [ ] **Step 8: Prove the tests of Step 6**

One break at a time, as the Global Constraints say:

| Break | Test file | The test that must fail |
|---|---|---|
| `request-outcome.ts`: `tally` counts every approval, also by somebody not able | `request-outcome.test.ts` | an approval by somebody who is switched off since does not count |
| `people-actions.ts`: `answerRequest` without its check of `answer`, and always approving | `people-actions.test.ts` | an answer that is neither yes nor no is refused |
| `requests/page.tsx`: `role !== 'proposer'` is dropped | `people-pages.test.tsx` | switching somebody off, as the proposer |
| `people-data.ts`: `kept` is narrowed to the user's own household | `people-pages.test.tsx` | the people page shows the household, now on the assertion in `listed` and not with a TypeError |
| `people-actions.ts`: the pages are made anew after every refusal | `people-actions.test.ts` | a form with nothing in it is refused by every action |
