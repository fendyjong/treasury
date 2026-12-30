# Getting back in, and changing one's own sign-in: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user who lost their password or authenticator gets back in with the approval of related people, nobody can use that way to get into somebody else's account, and a signed-in user can change their own password and authenticator.

**Architecture:** One table, `access_resets`, beside #17's requests. `reset.ts` holds what the device, the people asked and the user may do, and the step of the kind `sign_in_reset`; `reset-actions.ts` holds the server actions. `credentials.ts` stores a new password and authenticator for the setup and for a reset, `attempts.ts` counts attempts for the sign-in and for `/account`. The administrator's command judges by its own SQL.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres, Vitest, Playwright. No new library.

**Spec:** https://github.com/fendyjong/treasury/issues/15#issuecomment-8004821064 (version 16, Amendments 1 to 4 included)

## Global Constraints

- Spec check: 5 mismatches the code settles, 0 decisions, at 7e0816c
- Spec mismatch: the spec says that #17's own action refuses the kind (`people-actions.ts`); the code has the kind of a request only inside `answer`, on the locked row (`src/modules/access/requests.ts:229`); the plan follows the code: `answer` refuses `sign_in_reset` unless `reset.ts` says that it asked for the code, so every caller is covered.
- Spec mismatch: the spec's list of files leaves out `src/modules/access/guard.ts`; the code has `acted`, which the actions of the reset need, private in a file with `'use server'`, where an export could be called from a browser (`src/modules/access/people-actions.ts:30`); the plan follows the code and moves `acted` to `guard.ts`.
- Spec mismatch: the spec's list of files leaves out `tests/e2e/shell.spec.ts`; the code has a test there that names every link of the navigation (`tests/e2e/shell.spec.ts:6`), where the user's name becomes one; the plan follows the code and leaves the link to `/account` out of that list.
- Spec mismatch: amendment 1 says that `request-outcome.test.ts` gets a case for a request without a proposer; the code has one that names `sign_in_reset` with nobody asked and with one approval (`src/modules/access/request-outcome.test.ts:90`); the plan follows the code, keeps it and adds the cases it lacks.
- Spec mismatch: amendment 1 says that the form of an approver's line takes `requests.closed` from `people`; the code has `requests.failed` too, which `allOrNothing` gives for any other failure (`src/modules/access/requests.ts:86`); the plan follows the code: the form shows both through `PeopleAnswerText`.
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- One approval that counts: usable 7 days later. Two or more that count: at once. An approval counts while its giver is switched on and has a password.
- Usable: `ended_at` is null, `usable_from` reached and not more than 7 days ago, the user not switched off. Alive: `ended_at` is null, the user not switched off, and the request open, or approved with `usable_from` ahead or not more than 7 days ago, or `refused` or `lapsed` and asked not more than 44 days ago. Unapproved: alive, `refused` or `lapsed`, asked at least 14 days ago.
- The cookie `reset`: 32 random bytes in base64url, `HttpOnly`, `SameSite=Lax`, `Path=/sign-in`, `Max-Age` 60 days, `Secure` as the session cookie. It is deleted by an empty value with `Max-Age` 0 and the same path. The database holds the SHA-256 of the token and of the code.
- The code: the first 40 bits of the SHA-256 of `code:` and the token, 8 characters of the setup code's alphabet, two groups of four, typed in any case and with or without the hyphen.
- Only the device that holds a request withdraws it by asking again. At most ten are open for one user. A refusal refuses every open request of that user that the person has not answered.
- An unknown, switched-off or never set up name gets a code and leaves no row. Only `reset.nobody`, `reset.tooMany` and a real request's end tell anything.
- Order of locks: the user's row (`for no key update`), then the requests, then `access_resets`. An approval locks the request and then `access_resets`. Two exceptions are on purpose: `finish` locks the device's own, approved reset before `setCredentials` closes the open requests, which are never its own; and `forget` starts with the request, since it touches that one only.
- A password is hashed before the transaction starts.
- The page `/sign-in/reset` and the actions `askReset`, `startAgain` and `finishReset` read the cookie `reset`, then await `settle()`, and work signed out. Every other action asks `requireUser`.
- The administrator's command works when `access_approvers` gives nobody, or from day 14 to day 44 of a reset that was neither approved, stopped nor withdrawn.
- No event holds a name, a code, a key or a token. The actor is nobody for `reset_asked` and `reset_approved`, and the user for `reset_stopped`, `reset_used`, `password_changed` and `authenticator_changed`; the subject is the user.
- Every button that waits for an answer is `PendingButton`; none has `disabled={pending}`.
- A date is shown in `process.env.TZ || 'UTC'` with the zone's name in brackets; `timeZoneName` is not used.
- The screen text is the spec's §6, unchanged, in the namespace `account`. No component holds a literal text.
- No REST or JSON endpoint, no route file, no new library, no DOM library.
- The lines under `docs/circuit/` are already written; nobody writes them again.
- Nobody weakens, excludes or lowers a security check.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`), not by retyping. Each path is taken once. The code was run once as a whole before the plan was written: types, lint, the tests under `src/modules/access`, `src/app`, `src/i18n` and of the command, every browser test, and a build with a `DATABASE_URL` that no server answers passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks: commit first, make one break, run the named test file with `-t` and the test's name, see it fail on its own assertion, and put the file back with `git checkout -- <file>`. Quote each failure in one or two lines of the report. A break that no test notices is a finding: say so. After the last one `git status --short` is empty.

**While a lap runs:** a fresh worktree needs `npm ci` first. Run only the commands a task names, those that do not depend on each other at the same time. Each run of the tests makes a database of its own. Breaks are made one after another. Nobody runs `npm run check`.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the table, the types, the texts and the shared functions; everything needs them |
| 2 | 2, 3, 4 | disjoint files, each on Task 1 alone |
| 3 | 5 | the pages show what Tasks 3 and 4 made |
| 4 | 6, 7 | the sweep of review #1: the server and the forms, disjoint files |

### Task 1: The table, and storing and counting apart from the sign-in

**Files:**
- Create: `db/migrations/20261230080000_access_resets.sql`
- Create: `messages/en/account.json`
- Create: `messages/id/account.json`
- Create: `messages/zh/account.json`
- Modify: `src/db/types.ts`
- Create: `src/modules/access/attempts.ts`
- Create: `src/modules/access/credentials.ts`
- Modify: `src/modules/access/events.ts`
- Modify: `src/modules/access/requests.ts`
- Modify: `src/modules/access/session.ts`
- Modify: `src/modules/access/setup-code.ts`
- Test: `src/modules/access/sign-in.test.ts`
- Modify: `src/modules/access/sign-in.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces, from `events.ts`: the kinds `reset_asked`, `reset_approved`, `reset_stopped`, `reset_used`, `password_changed`, `authenticator_changed`.
- Produces, from `session.ts` `hashToken(token): Buffer`; from `setup-code.ts` `LETTERS`; from `requests.ts` `closeOpen(trx, { kind, subject, id? }, outcome, actor): Promise<string[]>`.
- Produces, from `attempts.ts`: `countAttempt(userId): Promise<{ address, last } | null>`, `checkSecrets(user, password, code): Promise<number | null>`, `useCode(trx, user, step, address): Promise<boolean>`.
- Produces, from `credentials.ts`: `freshKey(username): Promise<{ key, qr }>`, `readNewPassword(form)`, `readNewKey(form)`, `setCredentials(user, password_hash, key, step, trx): Promise<string>`.
- Produces: the namespace `account` in three languages, and `AccessResets` in `src/db/types.ts`.


- [ ] **Step 1: Take the tests**

Run in the worktree: `python3 <take.py> <brief> 'src/modules/access/sign-in.test.ts'`

Patch `src/modules/access/sign-in.test.ts`:

`````diff
diff --git a/src/modules/access/sign-in.test.ts b/src/modules/access/sign-in.test.ts
index 74169fa..e64d609 100644
--- a/src/modules/access/sign-in.test.ts
+++ b/src/modules/access/sign-in.test.ts
@@ -101,6 +101,18 @@ test('a reset while the password is checked leaves no session', async () => {
   expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
 })
 
+test('a new authenticator while the password is checked leaves no session', async () => {
+  vi.mocked(isPassword).mockImplementationOnce(async () => {
+    await db
+      .updateTable('users')
+      .set({ totp_secret: seal(newKey()) })
+      .execute()
+    return true
+  })
+  expect(await attempt()).toEqual(answer('failed'))
+  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
+})
+
 test('being switched off while the password is checked leaves no session', async () => {
   vi.mocked(isPassword).mockImplementationOnce(async () => {
     await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
@@ -276,6 +288,37 @@ test('from the first setup on, nobody is named as the one who added the user', a
   expect((await row()).added_by).toBeNull()
 })
 
+test("the setup forgets old attempts at every address and ends every reset of the user, and nobody else's", async () => {
+  const setupCode = await giveSetupCode()
+  const other = await addUser(await addHousehold())
+  const resetOf = async (subject_user_id: string, outcome: string | null) => {
+    const closed_at = outcome && new Date()
+    const { id } = await db
+      .insertInto('access_requests')
+      .values({ kind: 'sign_in_reset', subject_user_id, outcome, closed_at })
+      .returning('id')
+      .executeTakeFirstOrThrow()
+    const hashes = { token_hash: randomBytes(32), code_hash: randomBytes(32) }
+    await db
+      .insertInto('access_resets')
+      .values({ request_id: id, ...hashes })
+      .execute()
+    return id
+  }
+  const open = await resetOf(user, null)
+  const approved = await resetOf(user, 'done')
+  const theirs = await resetOf(other, null)
+  for (const address of ['10.0.0.1', '10.0.0.2'])
+    await db.insertInto('sign_in_attempts').values({ user_id: user, address, attempts: 3 }).execute()
+
+  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
+  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
+  const ended = await db.selectFrom('access_resets').select('request_id').where('ended_at', 'is not', null).execute()
+  expect(ended.map(({ request_id }) => request_id).sort()).toEqual([open, approved].sort())
+  const stillOpen = await db.selectFrom('access_requests').select('id').where('closed_at', 'is', null).execute()
+  expect(stillOpen).toEqual([{ id: theirs }])
+})
+
 test.each([
   ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
   ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
`````

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief>` with every path of this step as arguments.

File `db/migrations/20261230080000_access_resets.sql`:

`````sql
-- What a request of the kind `sign_in_reset` needs besides: the device that asked, known by the hash of its cookie's token,
-- the hash of the code that the people asked type, and from when the reset can be used, set when it is approved.
-- `ended_at` is set when it was used, stopped or withdrawn.
create table access_resets (
  request_id uuid primary key references access_requests,
  token_hash bytea not null unique,
  code_hash bytea not null,
  usable_from timestamptz null,
  ended_at timestamptz null
);
`````

File `messages/en/account.json`:

`````json
{
  "reset": {
    "link": "Cannot sign in?",
    "title": "Ask to get back in",
    "ask": "Ask",
    "nobody": "There is nobody who can approve. Ask the person who runs the server.",
    "tell": "Talk to the other people who use this app and tell them this code: {code}. When they have approved, open this page again on this device.",
    "tooMany": "Too many requests are open for this name. Ask somebody of your household to refuse them, then try again.",
    "wait": "One person approved. You can set a new password from {date}. Open this page again on this device.",
    "aboutYou": "Somebody has asked for a new password for your account. If it was not you, stop it.",
    "again": "Start again",
    "ended": "This request has ended.",
    "unanswered": "This request was not approved within 14 days. The person who runs the server can now help you back in.",
    "refused": "Somebody refused this request. From {date} the person who runs the server can help you back in.",
    "codeWrong": "Wrong code. Ask the person themselves.",
    "code": "The code the person told you",
    "notice": "Somebody has asked to get into your account from another device. If it was not you, stop it.",
    "stop": "Stop it"
  },
  "resetRequest": "{person} ({username}) cannot sign in. Talk to them, then type the code they tell you.",
  "account": {
    "title": "My account",
    "currentPassword": "Present password",
    "currentCode": "Present authenticator code",
    "changePassword": "Change the password",
    "changeAuthenticator": "Change the authenticator",
    "save": "Save",
    "lost": "Lost your password or your authenticator? Ask for a reset.",
    "wrong": "Wrong password or code.",
    "saved": "Saved. Your other devices are signed out."
  }
}
`````

File `messages/id/account.json`:

`````json
{
  "reset": {
    "link": "Tidak bisa masuk?",
    "title": "Minta masuk kembali",
    "ask": "Minta",
    "nobody": "Tidak ada orang yang dapat menyetujui. Hubungi orang yang mengurus server.",
    "tell": "Bicaralah langsung dengan orang lain yang memakai aplikasi ini dan sebutkan kode ini: {code}. Setelah mereka menyetujui, buka halaman ini lagi di perangkat ini.",
    "tooMany": "Terlalu banyak permintaan untuk nama ini. Minta seseorang di rumah tangga Anda menolaknya, lalu coba lagi.",
    "wait": "Disetujui oleh satu orang. Anda dapat membuat kata sandi baru mulai {date}. Buka halaman ini lagi di perangkat ini.",
    "aboutYou": "Ada yang meminta kata sandi baru untuk akun Anda. Jika bukan Anda, hentikan.",
    "again": "Mulai lagi",
    "ended": "Permintaan ini sudah berakhir.",
    "unanswered": "Permintaan ini tidak disetujui dalam 14 hari. Orang yang mengurus server sekarang dapat membantu Anda masuk kembali.",
    "refused": "Ada yang menolak permintaan ini. Mulai {date}, orang yang mengurus server dapat membantu Anda masuk kembali.",
    "codeWrong": "Kode salah. Tanyakan langsung kepada orangnya.",
    "code": "Kode yang disebutkan orang itu",
    "notice": "Ada yang meminta masuk ke akun Anda dari perangkat lain. Jika bukan Anda, hentikan.",
    "stop": "Hentikan"
  },
  "resetRequest": "{person} ({username}) tidak bisa masuk. Bicaralah dengan orangnya, lalu ketik kode yang disebutkannya.",
  "account": {
    "title": "Akun saya",
    "currentPassword": "Kata sandi sekarang",
    "currentCode": "Kode autentikator sekarang",
    "changePassword": "Ganti kata sandi",
    "changeAuthenticator": "Ganti autentikator",
    "save": "Simpan",
    "lost": "Kehilangan kata sandi atau aplikasi autentikator? Minta penggantian.",
    "wrong": "Kata sandi atau kode salah.",
    "saved": "Tersimpan. Perangkat lain sudah dikeluarkan."
  }
}
`````

File `messages/zh/account.json`:

`````json
{
  "reset": {
    "link": "无法登录？",
    "title": "申请恢复登录",
    "ask": "申请",
    "nobody": "没有可以批准的人。请联系负责服务器的人。",
    "tell": "请直接联系使用本应用的其他人，并告知此代码：{code}。待他们同意后，请在此设备上重新打开本页面。",
    "tooMany": "该用户名的申请过多。请让您家庭中的人先拒绝这些申请，然后重试。",
    "wait": "已有一人同意。您可以从 {date} 起设置新密码。届时请在此设备上重新打开本页面。",
    "aboutYou": "有人为您的账户申请新密码。如非本人，请立即终止。",
    "again": "重新开始",
    "ended": "此申请已结束。",
    "unanswered": "此申请在 14 天内未获批准。现在负责服务器的人可以帮助您恢复登录。",
    "refused": "有人拒绝了此申请。自 {date} 起，负责服务器的人可以帮助您恢复登录。",
    "codeWrong": "代码错误。请直接向本人询问。",
    "code": "对方告诉您的代码",
    "notice": "有人从其他设备申请登录您的账户。如非本人，请立即终止。",
    "stop": "终止"
  },
  "resetRequest": "{person}（{username}）无法登录。请与本人联系，然后输入其告知的代码。",
  "account": {
    "title": "我的账户",
    "currentPassword": "当前密码",
    "currentCode": "当前验证器代码",
    "changePassword": "更改密码",
    "changeAuthenticator": "更换验证器",
    "save": "保存",
    "lost": "忘记密码或丢失验证器？请申请重置。",
    "wrong": "密码或代码错误。",
    "saved": "已保存。您的其他设备已退出登录。"
  }
}
`````

Patch `src/db/types.ts`:

`````diff
diff --git a/src/db/types.ts b/src/db/types.ts
index e532ecd..7734a79 100644
--- a/src/db/types.ts
+++ b/src/db/types.ts
@@ -79,6 +79,14 @@ export interface AccessRequests {
   subject_user_id: string | null
 }
 
+export interface AccessResets {
+  code_hash: Buffer
+  ended_at: Timestamp | null
+  request_id: string
+  token_hash: Buffer
+  usable_from: Timestamp | null
+}
+
 export interface BooksAccounts {
   archived_at: Timestamp | null
   code: string
@@ -205,6 +213,7 @@ export interface DB {
   access_grants: AccessGrants
   access_request_people: AccessRequestPeople
   access_requests: AccessRequests
+  access_resets: AccessResets
   books_accounts: BooksAccounts
   books_entries: BooksEntries
   books_entry_versions: BooksEntryVersions
`````

File `src/modules/access/attempts.ts`:

`````ts
import { db } from '@/db/client'
import type { DB, Users } from '@/db/types'
import { sql, type Selectable, type Transaction } from 'kysely'
import { headers } from 'next/headers'
import 'server-only'
import { hashPassword, isPassword } from './password'
import { unseal } from './secret-box'
import { acceptedStep } from './totp'

type User = Selectable<Users>

const ATTEMPTS = 5

/** Counts an attempt before anything is checked, so attempts sent at once cannot pass the lock. Null during a lock. */
export async function countAttempt(user_id: string) {
  // The nearest proxy writes the last entry; the ones before it are whatever the client sent.
  const address = (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'
  const { rows } = await sql<{ attempts: number }>`
    insert into sign_in_attempts as past (user_id, address, attempts) values (${user_id}, ${address}, 1)
    on conflict (user_id, address) do update set
      attempts = case when past.locked_until is null then past.attempts + 1 else 1 end,
      locked_until = case
        when past.locked_until is null and past.attempts + 1 >= ${ATTEMPTS} then now() + interval '15 minutes'
      end
    where past.locked_until is null or past.locked_until <= now()
    returning attempts`.execute(db)
  return rows.length > 0 ? { address, last: rows[0].attempts >= ATTEMPTS } : null
}

/** The step of the code when the password and the code are both right, otherwise null. Nothing is used up yet. */
export async function checkSecrets(user: User, password: string, code: string) {
  const { password_hash, totp_secret, totp_last_step } = user
  if (user.switched_off_at || !password_hash || !totp_secret) {
    // As slow as the check of a password: a quick refusal would tell that the account is not in use.
    await hashPassword(password)
    return null
  }
  if (!(await isPassword(password, password_hash))) return null
  return acceptedStep(unseal(totp_secret), code, totp_last_step === null ? null : Number(totp_last_step))
}

/** Uses the code up and forgets the attempts at this address. False when the sign-in was changed or the code used since. */
export async function useCode(trx: Transaction<DB>, user: User, step: number, address: string) {
  const { numUpdatedRows } = await trx
    .updateTable('users')
    .set({ totp_last_step: step })
    .where('id', '=', user.id)
    // A reset in the meantime took this password away.
    .where('password_hash', '=', user.password_hash)
    // A change of the authenticator made this code one of the old one.
    .where('totp_secret', '=', user.totp_secret)
    // So did being switched off, which can happen while the password is checked.
    .where('switched_off_at', 'is', null)
    .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
    .executeTakeFirst()
  if (!numUpdatedRows) return false
  await trx.deleteFrom('sign_in_attempts').where('user_id', '=', user.id).where('address', '=', address).execute()
  return true
}
`````

File `src/modules/access/credentials.ts`:

`````ts
import type { DB } from '@/db/types'
import { sql, type Transaction } from 'kysely'
import QRCode from 'qrcode'
import 'server-only'
import { isPasswordLength, oneSpelling } from './password'
import { closeOpen } from './requests'
import { seal } from './secret-box'
import { createSession } from './session'
import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/** A key for the user's authenticator app, as text and as the image to scan. Nothing is stored: it travels in the form. */
export async function freshKey(username: string) {
  const key = toBase32(newKey())
  return { key, qr: await QRCode.toDataURL(keyAddress(username, key)) }
}

/** The fields `password` and `repeatPassword`. */
export function readNewPassword(form: FormData) {
  const password = field(form, 'password')
  if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' } as const
  if (oneSpelling(password) !== oneSpelling(field(form, 'repeatPassword')))
    return { ok: false, error: 'passwordMismatch' } as const
  return { ok: true, password } as const
}

/** The field `key`, and `code` as proof that the authenticator app has it. */
export function readNewKey(form: FormData) {
  const key = fromBase32(field(form, 'key'))
  const step = key && acceptedStep(key, field(form, 'code'), null)
  return key && step !== null ? ({ ok: true, key, step } as const) : ({ ok: false, error: 'codeWrong' } as const)
}

/**
 * Stores a new password and authenticator, ends whatever the old ones opened and every reset of the user, and gives the
 * token of a new session. The requests are closed before their resets are touched, in the order in which an approval
 * locks them.
 */
export async function setCredentials(
  user: string,
  password_hash: string,
  key: Buffer,
  step: number,
  trx: Transaction<DB>
) {
  await trx
    .updateTable('users')
    .set({
      password_hash,
      totp_secret: seal(key),
      totp_last_step: step,
      setup_code_hash: null,
      setup_code_expires_at: null,
      added_by: null,
    })
    .where('id', '=', user)
    .execute()
  await trx.deleteFrom('sessions').where('user_id', '=', user).execute()
  await trx.deleteFrom('sign_in_attempts').where('user_id', '=', user).execute()
  await closeOpen(trx, { kind: 'sign_in_reset', subject: user }, 'withdrawn', user)
  await trx
    .updateTable('access_resets')
    .set({ ended_at: sql`now()` })
    .where('ended_at', 'is', null)
    .where('request_id', 'in', (eb) =>
      eb.selectFrom('access_requests').select('id').where('subject_user_id', '=', user)
    )
    .execute()
  return createSession(trx, user)
}
`````

Patch `src/modules/access/events.ts`:

`````diff
diff --git a/src/modules/access/events.ts b/src/modules/access/events.ts
index 120fcd7..0b5d7ee 100644
--- a/src/modules/access/events.ts
+++ b/src/modules/access/events.ts
@@ -16,6 +16,12 @@ type Event = {
     | 'grants_removed'
     | 'file_added'
     | 'file_removed'
+    | 'reset_asked'
+    | 'reset_approved'
+    | 'reset_stopped'
+    | 'reset_used'
+    | 'password_changed'
+    | 'authenticator_changed'
   actor?: string
   subject?: string
   detail?: JsonObject
`````

Patch `src/modules/access/requests.ts`:

`````diff
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index 5391920..e7c11db 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -114,6 +114,30 @@ async function close(trx: Trx, request: Request, outcome: Outcome, actor: string
   await writePeopleEvent(trx, { kind: 'request_closed', actor, subject, detail: about(request, { outcome }) })
 }
 
+/**
+ * Closes the open requests of a kind about a user, or only the one with the id, and gives the ids of those it closed. The
+ * caller has asked who may do that.
+ */
+export async function closeOpen(
+  trx: Trx,
+  { kind, subject, id }: { kind: string; subject: string; id?: string },
+  outcome: Outcome,
+  actor: string | null
+) {
+  const open = await trx
+    .selectFrom('access_requests')
+    .selectAll()
+    .where('kind', '=', kind)
+    .where('subject_user_id', '=', subject)
+    .where('closed_at', 'is', null)
+    .$if(id !== undefined, (query) => query.where('id', '=', id!))
+    .orderBy('created_at')
+    .forUpdate()
+    .execute()
+  for (const request of open) await close(trx, request, outcome, actor)
+  return open.map((request) => request.id)
+}
+
 /** Carries the step out; false, with nothing changed, when it can no longer be. */
 async function carryOut(trx: Trx, request: Request, actor: string | null) {
   await sql`savepoint step`.execute(trx)
`````

Patch `src/modules/access/session.ts`:

`````diff
diff --git a/src/modules/access/session.ts b/src/modules/access/session.ts
index c88cde7..80657ed 100644
--- a/src/modules/access/session.ts
+++ b/src/modules/access/session.ts
@@ -11,7 +11,8 @@ import { sessionCookie, sessionCookieOptions } from './session-cookie'
 
 export type User = { id: string; username: string; displayName: string; householdId: string; locale: Locale }
 
-const hashToken = (token: string) => createHash('sha256').update(token).digest()
+/** What the database holds of the token of a cookie. */
+export const hashToken = (token: string) => createHash('sha256').update(token).digest()
 
 /** Adds a session and returns the token for its cookie. */
 export async function createSession(on: Kysely<DB>, user_id: string) {
`````

Patch `src/modules/access/setup-code.ts`:

`````diff
diff --git a/src/modules/access/setup-code.ts b/src/modules/access/setup-code.ts
index fb8eca6..582c446 100644
--- a/src/modules/access/setup-code.ts
+++ b/src/modules/access/setup-code.ts
@@ -1,7 +1,7 @@
 // One-time setup codes: twelve characters in three groups, such as 7K2M-04XQ-9ZTB. Only their hash is stored.
 import { createHash, randomBytes } from 'node:crypto'
 
-const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
+export const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
 const WEEK = 7 * 24 * 60 * 60 * 1000
 
 export function newSetupCode() {
`````

Patch `src/modules/access/sign-in.ts`:

`````diff
diff --git a/src/modules/access/sign-in.ts b/src/modules/access/sign-in.ts
index e9361d6..17c3d6b 100644
--- a/src/modules/access/sign-in.ts
+++ b/src/modules/access/sign-in.ts
@@ -3,16 +3,15 @@
 import { db } from '@/db/client'
 import { isLocale, localeCookie } from '@/i18n/locales'
 import { sql } from 'kysely'
-import { cookies, headers } from 'next/headers'
+import { cookies } from 'next/headers'
 import { redirect } from 'next/navigation'
-import QRCode from 'qrcode'
+import { checkSecrets, countAttempt, useCode } from './attempts'
 import { requireUser } from './check'
+import { freshKey, readNewKey, readNewPassword, setCredentials } from './credentials'
 import { writeEvent } from './events'
-import { hashPassword, isPassword, isPasswordLength, oneSpelling } from './password'
-import { seal, unseal } from './secret-box'
+import { hashPassword } from './password'
 import { createSession, endSession, setSignedInCookies } from './session'
 import { hashSetupCode } from './setup-code'
-import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'
 import { cleanUsername } from './username'
 
 export type SignInAnswer = { ok: false; error: 'failed' | 'locked'; username: string } | null
@@ -25,26 +24,8 @@ export type SetupAnswer = {
   error: 'invalid' | 'passwordLength' | 'passwordMismatch' | 'codeWrong'
 } | null
 
-const ATTEMPTS = 5
-
 const field = (form: FormData, name: string) => String(form.get(name) ?? '')
 
-/** Counts an attempt before anything is checked, so attempts sent at once cannot pass the lock. Null during a lock. */
-async function countAttempt(user_id: string) {
-  // The nearest proxy writes the last entry; the ones before it are whatever the client sent.
-  const address = (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'
-  const { rows } = await sql<{ attempts: number }>`
-    insert into sign_in_attempts as past (user_id, address, attempts) values (${user_id}, ${address}, 1)
-    on conflict (user_id, address) do update set
-      attempts = case when past.locked_until is null then past.attempts + 1 else 1 end,
-      locked_until = case
-        when past.locked_until is null and past.attempts + 1 >= ${ATTEMPTS} then now() + interval '15 minutes'
-      end
-    where past.locked_until is null or past.locked_until <= now()
-    returning attempts`.execute(db)
-  return rows.length > 0 ? { address, last: rows[0].attempts >= ATTEMPTS } : null
-}
-
 export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAnswer> {
   const refuse = (error: 'failed' | 'locked') => ({ ok: false, error, username: field(form, 'username') }) as const
 
@@ -56,35 +37,12 @@ export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAns
   const attempt = await countAttempt(user.id)
   if (!attempt) return refuse('locked')
 
-  const { id, password_hash, totp_secret, totp_last_step } = user
-  let step: number | null = null
-  if (user.switched_off_at || !password_hash || !totp_secret) {
-    // As slow as the check of a password: a quick refusal would tell that the account is not in use.
-    await hashPassword(field(form, 'password'))
-  } else if (await isPassword(field(form, 'password'), password_hash)) {
-    const last = totp_last_step === null ? null : Number(totp_last_step)
-    step = acceptedStep(unseal(totp_secret), field(form, 'code'), last)
-  }
-
+  const { id } = user
+  const step = await checkSecrets(user, field(form, 'password'), field(form, 'code'))
   const token =
     step !== null &&
     (await db.transaction().execute(async (trx) => {
-      const { numUpdatedRows } = await trx
-        .updateTable('users')
-        .set({ totp_last_step: step })
-        .where('id', '=', id)
-        // A reset in the meantime took this password away.
-        .where('password_hash', '=', password_hash)
-        // So did being switched off, which can happen while the password is checked.
-        .where('switched_off_at', 'is', null)
-        .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
-        .executeTakeFirst()
-      if (!numUpdatedRows) return false
-      await trx
-        .deleteFrom('sign_in_attempts')
-        .where('user_id', '=', id)
-        .where('address', '=', attempt.address)
-        .execute()
+      if (!(await useCode(trx, user, step, attempt.address))) return false
       await writeEvent(trx, { kind: 'sign_in', actor: id })
       return createSession(trx, id)
     }))
@@ -117,46 +75,35 @@ export async function startSetup(_: SetupStart, form: FormData): Promise<SetupSt
   if (!(await findSetup(form))) return { ok: false, error: 'invalid', username: typed }
 
   const username = cleanUsername(typed)!
-  const key = toBase32(newKey())
-  const qr = await QRCode.toDataURL(keyAddress(username, key))
-  return { ok: true, username, setupCode: field(form, 'setupCode'), key, qr }
+  return { ok: true, username, setupCode: field(form, 'setupCode'), ...(await freshKey(username)) }
 }
 
 export async function finishSetup(_: SetupAnswer, form: FormData): Promise<SetupAnswer> {
   const found = await findSetup(form)
   if (!found) return { ok: false, error: 'invalid' }
-  const password = field(form, 'password')
-  if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' }
-  if (oneSpelling(password) !== oneSpelling(field(form, 'repeatPassword')))
-    return { ok: false, error: 'passwordMismatch' }
-  const key = fromBase32(field(form, 'key'))
-  const step = key && acceptedStep(key, field(form, 'code'), null)
-  if (!key || step === null) return { ok: false, error: 'codeWrong' }
+  const password = readNewPassword(form)
+  if (!password.ok) return password
+  const authenticator = readNewKey(form)
+  if (!authenticator.ok) return authenticator
 
-  const password_hash = await hashPassword(password)
+  const password_hash = await hashPassword(password.password)
   const chosen = (await cookies()).get(localeCookie)?.value
   const done = await db.transaction().execute(async (trx) => {
     const user = await trx
-      .updateTable('users')
-      .set({
-        password_hash,
-        totp_secret: seal(key),
-        totp_last_step: step,
-        setup_code_hash: null,
-        setup_code_expires_at: null,
-        added_by: null,
-        ...(isLocale(chosen) && { locale: chosen }),
-      })
+      .selectFrom('users')
+      .select(['id', 'locale'])
       .where('id', '=', found.id)
       // Of two sent at once the second finds the code used.
       .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
       .where('switched_off_at', 'is', null)
-      .returning(['id', 'locale'])
+      .forNoKeyUpdate()
       .executeTakeFirst()
     if (!user) return null
-    await trx.deleteFrom('sessions').where('user_id', '=', user.id).execute()
+    const locale = isLocale(chosen) ? chosen : user.locale
+    await trx.updateTable('users').set({ locale }).where('id', '=', user.id).execute()
+    const token = await setCredentials(user.id, password_hash, authenticator.key, authenticator.step, trx)
     await writeEvent(trx, { kind: 'setup_done', actor: user.id })
-    return { token: await createSession(trx, user.id), locale: user.locale }
+    return { token, locale }
   })
   if (!done) return { ok: false, error: 'invalid' }
 
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, and `npm test -- src/modules/access/sign-in.test.ts src/modules/access/requests.test.ts src/modules/access/schema.test.ts src/i18n`.

Expected: all pass. Then `npm run db:types` changes nothing in `src/db/types.ts`: compare its `sha256sum` before and after.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the table of resets, and credentials and attempts apart from the sign-in (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `credentials.ts` take out the delete from `sign_in_attempts`: `the setup forgets old attempts …` fails.
- In `credentials.ts` take out the update of `access_resets`: the same test fails.
- In `credentials.ts` drop the `where` on `request_id`: the same test fails.
- In `closeOpen` drop the `where` on `subject_user_id`: the same test fails.
- In `attempts.ts` drop the last `where` of `useCode`: `a code works once …` fails.
- In `attempts.ts` drop the `where` on `totp_secret` in `useCode`: `a new authenticator while the password is checked …` fails.
- In `attempts.ts` drop the `where` on `switched_off_at` in `useCode`: `being switched off while the password is checked …` fails.

### Task 2: The administrator's command

**Files:**
- Modify: `docs/development.md`
- Modify: `docs/operations.md`
- Test: `scripts/admin.test.ts`
- Modify: `scripts/admin.ts`

**Interfaces:**
- Depends: 1
- Model: cheapest
- Consumes: the table `access_resets` from Task 1, by SQL only.
- Produces: nothing another task uses.


- [ ] **Step 1: Take the tests**

Run in the worktree: `python3 <take.py> <brief> 'scripts/admin.test.ts'`

Patch `scripts/admin.test.ts`:

`````diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index a234b99..0554ce9 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -1,9 +1,10 @@
 import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { hashSetupCode } from '@/modules/access/setup-code'
-import { addHousehold, addUser, signInAs } from '@/modules/access/test-support'
+import { addAbleUser, addHousehold, addUser, signInAs } from '@/modules/access/test-support'
 import { sql } from 'kysely'
 import { spawn } from 'node:child_process'
+import { randomBytes } from 'node:crypto'
 import { text } from 'node:stream/consumers'
 import { beforeEach, expect, test, vi } from 'vitest'
 
@@ -130,6 +131,7 @@ test('reset refuses when another user could approve it, for an unknown user and
 
   for (const [username, reason] of [
     ['budi', '1 other user(s) could approve'],
+    ['budi', 'was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'],
     ['nobody', 'no such user'],
     ['siti', 'switched off'],
   ]) {
@@ -140,3 +142,94 @@ test('reset refuses when another user could approve it, for an unknown user and
   expect(await users()).toEqual(before)
   expect(await events()).toEqual([])
 })
+
+let budi: string
+let siti: string
+let joko: string
+
+/** Three users of one household. The requests about Budi are stored as the app leaves them. */
+async function threeUsers() {
+  const household = await addHousehold()
+  budi = await addAbleUser(household, { username: 'budi' })
+  siti = await addAbleUser(household)
+  joko = await addAbleUser(household)
+}
+
+type Stored = { kind?: string; outcome?: string; ended?: boolean; approved?: string; daysAgo: number }
+
+async function addRequest({ kind = 'sign_in_reset', outcome, ended, approved, daysAgo }: Stored) {
+  const made = new Date(Date.now() - daysAgo * 86_400_000)
+  const { id } = await db
+    .insertInto('access_requests')
+    .values({ kind, subject_user_id: budi, created_at: made, outcome, closed_at: outcome && made })
+    .returning('id')
+    .executeTakeFirstOrThrow()
+  const answers = [siti, joko].map((user_id) =>
+    user_id === approved
+      ? { request_id: id, user_id, answer: 'approve', answered_at: made }
+      : { request_id: id, user_id, answer: null, answered_at: null }
+  )
+  await db.insertInto('access_request_people').values(answers).execute()
+  if (kind !== 'sign_in_reset') return
+  const hashes = { token_hash: randomBytes(32), code_hash: randomBytes(32) }
+  const usable_from = outcome === 'done' ? made : null
+  await db
+    .insertInto('access_resets')
+    .values({ request_id: id, ...hashes, usable_from, ended_at: ended ? made : null })
+    .execute()
+}
+
+const resetBudi = async () => (await admin('reset', '--username', 'budi')).status
+
+test.each<[string, Stored[]]>([
+  ['one that nobody answered, not settled yet, on day 14', [{ daysAgo: 14.01 }]],
+  ['one that nobody answered, not settled yet, on day 44', [{ daysAgo: 43.99 }]],
+  ['one that lapsed, on day 15', [{ outcome: 'lapsed', daysAgo: 15 }]],
+  ['one that was refused, on day 14', [{ outcome: 'refused', daysAgo: 14.01 }]],
+  ['one that was approved by one and then refused', [{ outcome: 'refused', approved: 'siti', daysAgo: 20 }]],
+  ['one beside a newer one that is open', [{ outcome: 'lapsed', daysAgo: 20 }, { daysAgo: 1 }]],
+  ['one beside another that was refused', [{ daysAgo: 20 }, { outcome: 'refused', daysAgo: 5 }]],
+])('reset works for %s', async (_, requests) => {
+  await threeUsers()
+  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
+  expect(await resetBudi()).toBe(0)
+  expect(await db.selectFrom('users').select('password_hash').where('id', '=', budi).execute()).toEqual([
+    { password_hash: null },
+  ])
+})
+
+test.each<[string, Stored[]]>([
+  ['one that nobody answered, before day 14', [{ daysAgo: 13.99 }]],
+  ['one that nobody answered, after day 44', [{ daysAgo: 44.01 }]],
+  ['one that lapsed, after day 44', [{ outcome: 'lapsed', daysAgo: 44.01 }]],
+  ['one that was refused, before day 14', [{ outcome: 'refused', daysAgo: 13.99 }]],
+  ['one that ended as approved', [{ outcome: 'done', daysAgo: 20 }]],
+  ['one with an approval, not settled yet', [{ approved: 'siti', daysAgo: 20 }]],
+  ['one that the user stopped while it was open', [{ outcome: 'objected', ended: true, daysAgo: 20 }]],
+  ['one that was refused and that the user then stopped', [{ outcome: 'refused', ended: true, daysAgo: 20 }]],
+  [
+    'one that was approved by one and then withdrawn',
+    [{ outcome: 'withdrawn', ended: true, approved: 'siti', daysAgo: 20 }],
+  ],
+  ['a request to switch the user off', [{ kind: 'user_off', daysAgo: 20 }]],
+])('reset refuses for %s', async (_, requests) => {
+  await threeUsers()
+  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
+  expect(await resetBudi()).toBe(1)
+  expect(await events()).toEqual([])
+})
+
+test('an approval by somebody who was switched off since does not stand in the way of a reset', async () => {
+  await threeUsers()
+  await addRequest({ approved: siti, daysAgo: 15 })
+  expect(await resetBudi()).toBe(1)
+  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
+  expect(await resetBudi()).toBe(0)
+})
+
+test('a request about somebody else does not count', async () => {
+  await threeUsers()
+  await addRequest({ daysAgo: 20 })
+  await db.updateTable('access_requests').set({ subject_user_id: siti }).execute()
+  expect(await resetBudi()).toBe(1)
+})
`````

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief>` with every path of this step as arguments.

Patch `docs/development.md`:

`````diff
diff --git a/docs/development.md b/docs/development.md
index bfb9579..7ac0c50 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -41,7 +41,7 @@ How to run treasury for real is in [operations.md](operations.md).
 | `npm run db:migrate` | Applies the migrations the development database does not have |
 | `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
 | `npm run db:reset` | Empties the development database and migrates it again |
-| `npm run admin -- reset --username <name>` | A new setup code for a user whose sign-in nobody else could approve |
+| `npm run admin -- reset --username <name>` | A new setup code for a user, when no user is left who could approve the reset, or when a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days |
 
 - The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
   that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
`````

Patch `docs/operations.md`:

`````diff
diff --git a/docs/operations.md b/docs/operations.md
index af7b610..412ac0d 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -99,14 +99,16 @@ the link. They then see that one machine only.
 Tailscale account of their own is not in your list: they remove it in their own console, or you end the share of `treasury`
 with them and make a new one. Then the user signs in to treasury on another device.
 
-When the authenticator was on the lost phone, their sign-in has to be reset. This prints a new setup code, and ends every
-sign-in of that user:
+When the authenticator was on the lost phone, their sign-in has to be reset. They ask for that themselves on the page
+`/sign-in/reset`, and the people related to them approve it. When that does not help, this prints a new setup code, and
+ends every sign-in of that user:
 
 ```bash
 ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts reset --username <user name>
 ```
 
-It refuses while another user could approve the reset; the page for that comes with issue #15.
+It works when no user is left who could approve the reset, or when a request for it was not approved within 14 days of being
+asked and the user did not stop it, and then for 30 days. Otherwise it refuses.
 
 **The page cannot be reached and Tailscale's volume or key is lost.** Nothing of treasury is lost. In this order:
 
@@ -223,7 +225,8 @@ A restore puts the whole of treasury back to the time of the backup: **whatever
 page.** The present database is kept under the name `treasury_before` until the next update or restore.
 
 **What was taken away since then counts again too:** a user who was switched off, access that was taken back, a sign-in that
-was reset. Do each of these again right after the restore.
+was reset, a password or an authenticator that was changed, a reset that was stopped. Do each of these again right after
+the restore.
 
 **On the same server:**
 
`````

Patch `scripts/admin.ts`:

`````diff
diff --git a/scripts/admin.ts b/scripts/admin.ts
index a7c4e2a..f814932 100644
--- a/scripts/admin.ts
+++ b/scripts/admin.ts
@@ -1,5 +1,7 @@
 // The administrator's command. It does two things only, both written to the audit log: it creates the first household and
-// its first user, and it resets a sign-in that nobody else could approve. Run it as `npm run admin -- <command>`.
+// its first user, and it resets a sign-in when no user is left who could approve that reset, or when a request for it was
+// not approved within 14 days of being asked and the user did not stop it, and then for 30 days. Run it as
+// `npm run admin -- <command>`.
 import { parseArgs } from 'node:util'
 import type pg from 'pg'
 import { countries } from '../src/modules/access/countries.ts'
@@ -46,6 +48,27 @@ async function init(client: pg.Client, options: Options) {
   return () => printCode(user, code)
 }
 
+/**
+ * Whether a reset of the user was asked 14 to 44 days ago, not approved and not stopped. A request that is still open and
+ * has no approval by somebody who can still approve counts as not approved: the app closes it when a page is next opened.
+ */
+async function hasUnapprovedReset(client: pg.Client, user: string) {
+  const { rowCount } = await client.query(
+    `select from access_requests request
+     join access_resets reset on reset.request_id = request.id
+     where request.kind = 'sign_in_reset' and request.subject_user_id = $1 and reset.ended_at is null
+       and request.created_at between now() - interval '44 days' and now() - interval '14 days'
+       and (request.outcome in ('refused', 'lapsed') or request.closed_at is null and not exists (
+         select from access_request_people people
+         join users on users.id = people.user_id
+         where people.request_id = request.id and people.answer = 'approve'
+           and users.switched_off_at is null and users.password_hash is not null
+       ))`,
+    [user]
+  )
+  return Boolean(rowCount)
+}
+
 async function reset(client: pg.Client, { username }: Options) {
   if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
   const name = cleanUsername(username)
@@ -54,8 +77,11 @@ async function reset(client: pg.Client, { username }: Options) {
   if (!user) throw new Error('there is no such user')
   if (user.switched_off_at) throw new Error('the user is switched off')
   const approvers = await client.query('select access_approvers($1)', [user.id])
-  if (approvers.rowCount) {
-    throw new Error(`${approvers.rowCount} other user(s) could approve this reset, so it is not the administrator's`)
+  if (approvers.rowCount && !(await hasUnapprovedReset(client, user.id))) {
+    throw new Error(
+      `${approvers.rowCount} other user(s) could approve this reset, so it is not the administrator's. It becomes so when ` +
+        'a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'
+    )
   }
 
   const code = newSetupCode()
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, and `npm test -- scripts/admin.test.ts`.

Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the administrator's command also works for a reset that was not approved (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `hasUnapprovedReset` change `'44 days'` to `'60 days'`: the two cases after day 44 fail.
- Change `'14 days'` to `'13 days'`: the two cases before day 14 fail.
- Drop `and reset.ended_at is null`: the case that was refused and then stopped fails.
- Drop the line on `users.switched_off_at`: `an approval by somebody who was switched off since …` fails.
- Drop `and request.subject_user_id = $1` (and the parameter): `a request about somebody else …` fails.

### Task 3: One's own account

**Files:**
- Create: `src/app/(app)/account/page.tsx`
- Create: `src/modules/access/account-forms.tsx`
- Test: `src/modules/access/account.test.ts`
- Create: `src/modules/access/account.ts`
- Modify: `src/modules/access/setup-form.tsx`
- Modify: `src/modules/access/signed-in-as.tsx`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: `countAttempt`, `checkSecrets`, `useCode`, `freshKey`, `readNewPassword`, `readNewKey`, `hashToken`, the event kinds and the namespace `account` from Task 1.
- Produces, from `setup-form.tsx`: `SetupLastStep({ action, pending, hidden, start, error })`, `NewPasswordFields`, `NewKeyFields({ start })`, type `NewKey = { key: string; qr: string }`; the page `/account`.


- [ ] **Step 1: Take the tests**

Run in the worktree: `python3 <take.py> <brief> 'src/modules/access/account.test.ts' 'tests/e2e/shell.spec.ts'`

File `src/modules/access/account.test.ts`:

`````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { changeAuthenticator, changePassword } from './account'
import { hashPassword, isPassword } from './password'
import { seal, unseal } from './secret-box'
import { currentUser } from './session'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const password = 'one long example'
const chosen = 'another long example'
const key = newKey()
// Cheap, because these tests check the password many times.
const password_hash = await hashPassword(password, { log: 10, r: 8, p: 1 })

let budi: string
let siti: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  const household = await addHousehold()
  budi = await addUser(household, { username: 'budi', password_hash, totp_secret: seal(key) })
  siti = await addUser(household, { username: 'siti', password_hash, totp_secret: seal(key) })
  await signInAs(siti)
  await signInAs(budi)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const present = () => ({ currentPassword: password, currentCode: codeAt(key, stepAt()) })
const toPassword = (more: Record<string, string> = {}) =>
  changePassword(null, formOf({ ...present(), password: chosen, repeatPassword: chosen, ...more }))
const own = newKey()
const toAuthenticator = (more: Record<string, string> = {}) =>
  changeAuthenticator(null, formOf({ ...present(), key: toBase32(own), code: codeAt(own, stepAt()), ...more }))

const row = () => db.selectFrom('users').selectAll().where('id', '=', budi).executeTakeFirstOrThrow()
const attempts = () => db.selectFrom('sign_in_attempts').select(['user_id', 'address', 'attempts']).execute()
const events = async () =>
  (await db.selectFrom('access_events').selectAll().orderBy('id').execute()).map((event) => [
    event.kind,
    event.actor_user_id,
    event.subject_user_id,
    event.detail,
  ])

/** Another device of the same user, and what the present one holds. */
async function secondDevice() {
  const mine = cookieOf('session')!.value
  await signInAs(budi)
  const other = cookieOf('session')!.value
  setCookie('session', mine)
  return other
}

test('a new password is stored, this device stays signed in and the others do not', async () => {
  const other = await secondDevice()
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: '10.0.0.2', attempts: 2 }).execute()
  const before = await row()
  expect(await toPassword()).toEqual({ ok: true })
  const after = await row()
  expect(await isPassword(chosen, after.password_hash!)).toBe(true)
  expect(after.totp_secret).toEqual(before.totp_secret)

  expect(await currentUser()).toMatchObject({ id: budi })
  const sessions = await db.selectFrom('sessions').select('user_id').execute()
  expect(sessions.map(({ user_id }) => user_id).sort()).toEqual([budi, siti].sort())
  setCookie('session', other)
  expect(await currentUser()).toBeNull()
  // Only the attempts at this address are forgotten.
  expect(await attempts()).toEqual([{ user_id: budi, address: '10.0.0.2', attempts: 2 }])
  expect(await events()).toEqual([['password_changed', budi, budi, null]])
})

test('a new authenticator is stored with the step of its code, and the password stays', async () => {
  const other = await secondDevice()
  const step = stepAt()
  expect(await toAuthenticator({ code: codeAt(own, step) })).toEqual({ ok: true })
  const after = await row()
  expect(unseal(after.totp_secret!)).toEqual(own)
  expect(after).toMatchObject({ totp_last_step: String(step), password_hash })
  expect(await currentUser()).toMatchObject({ id: budi })
  setCookie('session', other)
  expect(await currentUser()).toBeNull()
  expect(await events()).toEqual([['authenticator_changed', budi, budi, null]])
})

test.each([
  ['password', toPassword],
  ['authenticator', toAuthenticator],
])('a wrong password, a wrong code and a used code do not change the %s', async (_, change) => {
  const before = await row()
  expect(await change({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await change({ currentCode: 'abcdef' })).toEqual(refused('wrong'))
  expect(await row()).toEqual(before)
  expect(await attempts()).toEqual([{ user_id: budi, address: '10.0.0.1', attempts: 2 }])
  await db
    .updateTable('users')
    .set({ totp_last_step: stepAt() + 1 })
    .where('id', '=', budi)
    .execute()
  expect(await change()).toEqual(refused('wrong'))
  expect(await events()).toEqual(Array(3).fill(['sign_in_failed', budi, budi, null]))
})

test('a mistake in the new values counts as no attempt and leaves the code usable', async () => {
  for (const [more, error] of [
    [{ password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
    [{ repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ] as const)
    expect(await toPassword(more)).toEqual(refused(error))
  expect(await toAuthenticator({ code: 'abcdef' })).toEqual(refused('codeWrong'))
  expect(await toAuthenticator({ key: 'A' })).toEqual(refused('codeWrong'))
  expect(await attempts()).toEqual([])
  expect(await events()).toEqual([])
  expect(await toPassword()).toEqual({ ok: true })
})

test('the fifth wrong attempt locks both forms, and is logged', async () => {
  for (let i = 0; i < 4; i++) expect(await toPassword({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await toAuthenticator({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await toPassword()).toEqual(refused('locked'))
  expect(await toAuthenticator()).toEqual(refused('locked'))
  expect((await events()).map(([kind]) => kind)).toEqual([...Array(4).fill('sign_in_failed'), 'sign_in_locked'])
  expect((await row()).password_hash).toBe(password_hash)
})

test('one code changes one thing, also when both forms are sent at once', async () => {
  const both = await Promise.all([toPassword(), toAuthenticator()])
  expect(both.filter((answer) => answer?.ok)).toHaveLength(1)
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  for (const change of [toPassword, toAuthenticator]) await expect(change()).rejects.toThrow('redirect to /sign-in')
})
`````

Patch `tests/e2e/shell.spec.ts`:

`````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 105dc93..49e33cc 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -3,7 +3,8 @@ import { createUser, setUpAndSignIn } from './helpers'
 
 test.setTimeout(180_000)
 
-const entries = (page: Page) => page.getByRole('navigation').getByRole('link')
+// Without the user's own name at the foot, which leads to their account.
+const entries = (page: Page) => page.getByRole('navigation').locator('a:not([href="/account"])')
 
 test.beforeEach(async ({ page }) => {
   await setUpAndSignIn(page, await createUser())
`````

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief>` with every path of this step as arguments.

File `src/app/(app)/account/page.tsx`:

`````tsx
import { Subheading } from '@/components/catalyst/heading'
import { Text, TextLink } from '@/components/catalyst/text'
import { PageHeader } from '@/components/ui/page-header'
import { AuthenticatorForm, PasswordForm } from '@/modules/access/account-forms'
import { requireUser } from '@/modules/access/check'
import { freshKey } from '@/modules/access/credentials'
import { getTranslations } from 'next-intl/server'

export default async function AccountPage() {
  const user = await requireUser()
  const t = await getTranslations('account.account')

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section aria-label={t('changePassword')}>
          <Subheading>{t('changePassword')}</Subheading>
          <PasswordForm username={user.username} />
        </section>
        <section aria-label={t('changeAuthenticator')}>
          <Subheading>{t('changeAuthenticator')}</Subheading>
          <AuthenticatorForm username={user.username} start={await freshKey(user.username)} />
        </section>
        <Text>
          <TextLink href="/sign-in/reset">{t('lost')}</TextLink>
        </Text>
      </div>
    </>
  )
}
`````

File `src/modules/access/account-forms.tsx`:

`````tsx
'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { changeAuthenticator, changePassword, type AccountAnswer } from './account'
import { NewKeyFields, NewPasswordFields, type NewKey } from './setup-form'

export function PasswordForm({ username }: { username: string }) {
  const t = useTranslations('account.account')
  return (
    <AccountForm title={t('changePassword')} action={changePassword} username={username}>
      <NewPasswordFields />
    </AccountForm>
  )
}

export function AuthenticatorForm({ username, start }: { username: string; start: NewKey }) {
  const t = useTranslations('account.account')
  return (
    <AccountForm title={t('changeAuthenticator')} action={changeAuthenticator} username={username}>
      <NewKeyFields start={start} />
    </AccountForm>
  )
}

type Props = {
  title: string
  action: (previous: AccountAnswer, form: FormData) => Promise<AccountAnswer>
  username: string
  children: React.ReactNode
}

/** The new values, and the present password and code that let them in. */
function AccountForm({ title, action, username, children }: Props) {
  const t = useTranslations('account.account')
  const access = useTranslations('access')
  const [answer, submit, pending] = useActionState(action, null)

  const why = (error: Extract<AccountAnswer, { ok: false }>['error']) => {
    if (error === 'wrong') return t('wrong')
    return error === 'locked' ? access('signIn.locked') : access(`setup.${error}`)
  }

  return (
    <form action={submit} aria-label={title} className="mt-4 max-w-sm space-y-6">
      {/* For the password manager. */}
      <input type="hidden" name="username" value={username} autoComplete="username" />
      <Field>
        <Label>{t('currentPassword')}</Label>
        <Input name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field>
        <Label>{t('currentCode')}</Label>
        <Input name="currentCode" inputMode="numeric" autoComplete="one-time-code" required />
      </Field>
      {children}
      <FormError text={answer?.ok === false ? why(answer.error) : undefined} />
      <PendingButton pending={pending}>{t('save')}</PendingButton>
      <div role="status" className="empty:hidden">
        {answer?.ok && <Text>{t('saved')}</Text>}
      </div>
    </form>
  )
}
`````

File `src/modules/access/account.ts`:

`````ts
'use server'

import { db } from '@/db/client'
import type { Users } from '@/db/types'
import type { Updateable } from 'kysely'
import { cookies } from 'next/headers'
import { checkSecrets, countAttempt, useCode } from './attempts'
import { requireUser } from './check'
import { readNewKey, readNewPassword } from './credentials'
import { writeEvent } from './events'
import { hashPassword } from './password'
import { seal } from './secret-box'
import { hashToken } from './session'
import { sessionCookie } from './session-cookie'

export type AccountAnswer =
  { ok: true } | { ok: false; error: 'passwordLength' | 'passwordMismatch' | 'codeWrong' | 'locked' | 'wrong' } | null

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Stores what `make` gives once the present password and code are right, and signs every other device out. */
async function change(
  id: string,
  form: FormData,
  kind: 'password_changed' | 'authenticator_changed',
  make: () => Promise<Updateable<Users>>
): Promise<AccountAnswer> {
  const attempt = await countAttempt(id)
  if (!attempt) return { ok: false, error: 'locked' }
  const user = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  const step = await checkSecrets(user, field(form, 'currentPassword'), field(form, 'currentCode'))
  if (step !== null) {
    const changes = await make()
    const present = hashToken((await cookies()).get(sessionCookie)?.value ?? '')
    const done = await db.transaction().execute(async (trx) => {
      if (!(await useCode(trx, user, step, attempt.address))) return false
      await trx.updateTable('users').set(changes).where('id', '=', id).execute()
      await trx.deleteFrom('sessions').where('user_id', '=', id).where('token_hash', '<>', present).execute()
      await writeEvent(trx, { kind, actor: id, subject: id })
      return true
    })
    if (done) return { ok: true }
  }
  await writeEvent(db, { kind: attempt.last ? 'sign_in_locked' : 'sign_in_failed', actor: id, subject: id })
  return { ok: false, error: 'wrong' }
}

export async function changePassword(_: AccountAnswer, form: FormData): Promise<AccountAnswer> {
  const { id } = await requireUser()
  // The new values first: they need no secret, so a mistake in them counts as no attempt.
  const password = readNewPassword(form)
  if (!password.ok) return password
  return change(id, form, 'password_changed', async () => ({ password_hash: await hashPassword(password.password) }))
}

export async function changeAuthenticator(_: AccountAnswer, form: FormData): Promise<AccountAnswer> {
  const { id } = await requireUser()
  const authenticator = readNewKey(form)
  if (!authenticator.ok) return authenticator
  const { key, step } = authenticator
  return change(id, form, 'authenticator_changed', async () => ({ totp_secret: seal(key), totp_last_step: step }))
}
`````

Patch `src/modules/access/setup-form.tsx`:

`````diff
diff --git a/src/modules/access/setup-form.tsx b/src/modules/access/setup-form.tsx
index eed99f1..bb87cc9 100644
--- a/src/modules/access/setup-form.tsx
+++ b/src/modules/access/setup-form.tsx
@@ -12,7 +12,7 @@ import { finishSetup, startSetup, type SetupStart } from './sign-in'
 export function SetupForm() {
   const t = useTranslations('access')
   const [answer, submit, pending] = useActionState(startSetup, null)
-  if (answer?.ok) return <SetupLastStep start={answer} />
+  if (answer?.ok) return <SetupFinish start={answer} />
 
   return (
     <form action={submit} className="space-y-6">
@@ -32,15 +32,54 @@ export function SetupForm() {
   )
 }
 
-function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> }) {
+function SetupFinish({ start }: { start: Extract<SetupStart, { ok: true }> }) {
   const t = useTranslations('access.setup')
   const [answer, submit, pending] = useActionState(finishSetup, null)
+  const { username, setupCode } = start
+  const error = answer ? t(answer.error) : undefined
+  return (
+    <SetupLastStep action={submit} pending={pending} hidden={{ username, setupCode }} start={start} error={error} />
+  )
+}
+
+type LastStepProps = {
+  action: (form: FormData) => void
+  pending: boolean
+  /** The fields that say whose sign-in it is. The user name is for the password manager too. */
+  hidden: { username: string } & Record<string, string>
+  start: NewKey
+  error?: string
+}
+
+/** The new password and authenticator, for the setup and for a reset. */
+export function SetupLastStep({ action, pending, hidden, start, error }: LastStepProps) {
+  const t = useTranslations('access.setup')
 
   return (
-    <form action={submit} className="space-y-6">
-      <input type="hidden" name="username" value={start.username} autoComplete="username" />
-      <input type="hidden" name="setupCode" value={start.setupCode} />
-      <input type="hidden" name="key" value={start.key} />
+    <form action={action} className="space-y-6">
+      {Object.entries(hidden).map(([name, value]) => (
+        <input
+          key={name}
+          type="hidden"
+          name={name}
+          value={value}
+          autoComplete={name === 'username' ? name : undefined}
+        />
+      ))}
+      <NewPasswordFields />
+      <NewKeyFields start={start} />
+      <FormError text={error} />
+      <PendingButton className="w-full" pending={pending}>
+        {t('finish')}
+      </PendingButton>
+    </form>
+  )
+}
+
+export function NewPasswordFields() {
+  const t = useTranslations('access.setup')
+  return (
+    <>
       <Field>
         <Label>{t('newPassword')}</Label>
         <Input name="password" type="password" autoComplete="new-password" required />
@@ -49,6 +88,18 @@ function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> })
         <Label>{t('repeatPassword')}</Label>
         <Input name="repeatPassword" type="password" autoComplete="new-password" required />
       </Field>
+    </>
+  )
+}
+
+export type NewKey = { key: string; qr: string }
+
+/** The key to take over into the authenticator app, and a code from there. */
+export function NewKeyFields({ start }: { start: NewKey }) {
+  const t = useTranslations('access.setup')
+  return (
+    <>
+      <input type="hidden" name="key" value={start.key} />
       <div className="space-y-4">
         <Text>{t('scan')}</Text>
         {/* The text beside it says the same as the image. */}
@@ -61,10 +112,6 @@ function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> })
         <Label>{t('confirmCode')}</Label>
         <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
       </Field>
-      <FormError text={answer ? t(answer.error) : undefined} />
-      <PendingButton className="w-full" pending={pending}>
-        {t('finish')}
-      </PendingButton>
-    </form>
+    </>
   )
 }
`````

Patch `src/modules/access/signed-in-as.tsx`:

`````diff
diff --git a/src/modules/access/signed-in-as.tsx b/src/modules/access/signed-in-as.tsx
index f8d9650..27fdc85 100644
--- a/src/modules/access/signed-in-as.tsx
+++ b/src/modules/access/signed-in-as.tsx
@@ -1,15 +1,17 @@
 import { Button } from '@/components/catalyst/button'
-import { Text } from '@/components/catalyst/text'
+import { Text, TextLink } from '@/components/catalyst/text'
 import { useTranslations } from 'next-intl'
 import { signOut } from './sign-in'
 
-/** The foot of the sidebar: who is signed in, and the button to sign out. */
+/** The foot of the sidebar: who is signed in, with the way to their account, and the button to sign out. */
 export function SignedInAs({ name }: { name: string }) {
   const t = useTranslations('access')
 
   return (
     <form action={signOut} className="mb-2 flex items-center justify-between gap-2 px-2">
-      <Text className="truncate">{name}</Text>
+      <Text className="truncate">
+        <TextLink href="/account">{name}</TextLink>
+      </Text>
       <Button type="submit" plain>
         {t('signOut')}
       </Button>
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, and `npm test -- src/modules/access/account.test.ts src/modules/access/sign-in.test.ts 'src/app/(app)/pages.test.ts'`.

Expected: all pass. Then `npm run test:e2e -- shell.spec.ts sign-in.spec.ts` passes. The link to `/sign-in/reset` leads to a page of Task 5.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a page to change one's own password and authenticator (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `account.ts` read the new password after `change` counted the attempt (call `countAttempt(id)` first in `changePassword`): `a mistake in the new values …` fails.
- Drop the `where` on `token_hash` in `change`: the first two tests fail, because this device is signed out.
- Leave out the delete from `sessions`: the first two tests fail, because the other device stays.
- Leave `totp_last_step` out of `changeAuthenticator`: `a new authenticator is stored …` may pass within one step of 30 seconds, since `useCode` wrote the same one; say what you see. Then set it to `step - 1`: it fails.
- Replace `attempt.last` by `false`: `the fifth wrong attempt …` fails.

### Task 4: The reset

**Files:**
- Modify: `src/modules/access/guard.ts`
- Modify: `src/modules/access/people-actions.ts`
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Modify: `src/modules/access/requests.ts`
- Create: `src/modules/access/reset-actions.ts`
- Test: `src/modules/access/reset.test.ts`
- Create: `src/modules/access/reset.ts`
- Test: `src/modules/access/test-support.ts`

**Interfaces:**
- Depends: 1
- Model: most-capable
- Consumes: everything Task 1 produces.
- Produces, from `reset.ts`: `deviceReset(): Promise<DeviceReset>`, type `DeviceReset`, `codeOf`, `ask`, `approve`, `refuse`, `stop`, `forget`, `finish`, `allowReset`, `isAlive`.
- Produces, from `reset-actions.ts`: `askReset`, `startAgain`, `finishReset`, `approveReset`, `refuseReset`, `stopReset`.
- Produces, from `people-data.ts`: `resetsToAnswer(): Promise<{ user, person, username }[]>`; from `guard.ts`: `acted`, `Done`, `Refusing`; from `test-support.ts`: `ageResets(days)`. `openRequests()` also gives a closed reset about the user while it is alive.


- [ ] **Step 1: Take the tests**

Run in the worktree: `python3 <take.py> <brief> 'src/modules/access/request-outcome.test.ts' 'src/modules/access/reset.test.ts' 'src/modules/access/test-support.ts'`

Patch `src/modules/access/request-outcome.test.ts`:

`````diff
diff --git a/src/modules/access/request-outcome.test.ts b/src/modules/access/request-outcome.test.ts
index a6954f0..7182add 100644
--- a/src/modules/access/request-outcome.test.ts
+++ b/src/modules/access/request-outcome.test.ts
@@ -95,6 +95,15 @@ test('a request without a proposer never takes effect without an approval', () =
   }
 })
 
+test('a reset, which has no proposer, never ends as done without an approval that still counts', () => {
+  const reset = (people: Asked[], day: number) => decided('sign_in_reset', people, day, { proposer: null })
+  for (const day of [0, 14, 60]) {
+    for (const people of [[], [silent], [silent, silent], [gone(silent)], [gone(yes)], [gone(yes), silent], [yes, no]])
+      expect(reset(people, day)).not.toBe('done')
+    expect(reset([yes], day)).toBe('done')
+  }
+})
+
 test('counts who counts now, who approved and how many are needed', () => {
   expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1))).toEqual({
     counting: 4,
`````

File `src/modules/access/reset.test.ts`:

`````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { hashPassword } from './password'
import { answerRequest } from './people-actions'
import { resetsToAnswer } from './people-data'
import { openRequests } from './requests'
import { codeOf, deviceReset } from './reset'
import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
import { currentUser } from './session'
import { hashSetupCode } from './setup-code'
import {
  addAbleUser,
  addHousehold,
  addUser,
  ageResets,
  connectionsWait,
  cookieOf,
  newBrowser,
  setCookie,
  setHeaders,
  signInAs,
} from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('./password', { spy: true })
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', locale: 'en' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const ok = { ok: true }

type Device = { token: string; code: string }
/** The device goes on as the only thing the browser holds. */
const on = (device?: Device) => {
  newBrowser()
  if (device) setCookie('reset', device.token)
}
const ask = (username = 'budi') => askReset(null, formOf({ username }))
/** Asks in the browser as it is, and gives the device that then holds the request. */
async function askHere(username?: string): Promise<Device> {
  expect(await ask(username)).toBeNull()
  const token = cookieOf('reset')!.value
  return { token, code: codeOf(token) }
}
const askFromNew = (username?: string) => {
  newBrowser()
  return askHere(username)
}
const stateOn = async (device: Device) => {
  on(device)
  return (await deviceReset()).state
}

const as = async <T>(user: string, act: () => Promise<T>) => {
  newBrowser()
  await signInAs(user)
  return act()
}
const approve = (user: string, code: string, subject = budi) =>
  as(user, () => approveReset(null, formOf({ user: subject, code })))
const refuse = (user: string, subject = budi) => as(user, () => refuseReset(null, formOf({ user: subject })))
const stop = (user = budi) => as(user, stopReset)
const isWarned = (user = budi) =>
  as(user, async () => (await openRequests()).some(({ kind, role }) => kind === 'sign_in_reset' && role === 'subject'))
const lines = (user = siti) => as(user, async () => (await resetsToAnswer()).map((line) => line.user))

const password = 'another long example'
const finish = (device: Device | undefined, more: Record<string, string> = {}) => {
  on(device)
  const key = newKey()
  const fields = { password, repeatPassword: password, key: toBase32(key), code: codeAt(key, stepAt()) }
  return finishReset(null, formOf({ ...fields, ...more }))
}
const finished = (device: Device) => expect(finish(device)).rejects.toThrow('redirect to /')

const outcomes = async () =>
  (await db.selectFrom('access_requests').select('outcome').orderBy('created_at').orderBy('id').execute()).map(
    ({ outcome }) => outcome
  )
const events = async (...kinds: string[]) =>
  (
    await db
      .selectFrom('access_events')
      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject'])
      .where('kind', 'in', kinds)
      .orderBy('id')
      .execute()
  ).map(({ kind, actor, subject }) => [kind, actor, subject])
const userRow = (id = budi) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()

test('the code comes from the token, the same each time, and is typed in any case and without the hyphen', async () => {
  const token = randomBytes(32).toString('base64url')
  expect(codeOf(token)).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
  expect(codeOf(token)).toBe(codeOf(token))
  // SHA-256 of `code:example` begins with 40 bits that are written here by hand.
  expect(codeOf('example')).toBe('TBG8-VWGN')

  const device = await askFromNew()
  const { code_hash } = await db.selectFrom('access_resets').select('code_hash').executeTakeFirstOrThrow()
  expect(code_hash).toEqual(hashSetupCode(device.code))
  expect(await approve(siti, ` ${device.code.toLowerCase().replace('-', '')} `)).toEqual(ok)
})

test('asking stores the hash of the token, names the user, and gives this device a cookie for the sign-in pages', async () => {
  setHeaders({ 'x-forwarded-proto': 'https' })
  const device = await askHere(' Budi ')
  expect(cookieOf('reset')?.options).toEqual({
    httpOnly: true,
    sameSite: 'lax',
    path: '/sign-in',
    maxAge: 60 * 24 * 60 * 60,
    secure: true,
  })
  const [reset] = await db.selectFrom('access_resets').selectAll().execute()
  expect(reset.token_hash.toString('hex')).not.toContain(device.token)
  expect(reset).toMatchObject({ usable_from: null, ended_at: null })
  const [request] = await db.selectFrom('access_requests').selectAll().execute()
  expect(request).toMatchObject({
    id: reset.request_id,
    kind: 'sign_in_reset',
    proposer_user_id: null,
    subject_user_id: budi,
    once: null,
    detail: { person: 'Budi Contoh', username: 'budi' },
  })
  expect(await events('reset_asked')).toEqual([['reset_asked', null, budi]])
  expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
})

test('a name that cannot be reset gets a code that leads nowhere, and nothing is stored', async () => {
  await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
  await addUser(household, { username: 'baru', added_by: budi })
  for (const name of ['nobody', 'no user\0', 'pergi', 'baru']) {
    const device = await askFromNew(name)
    expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
    expect(await finish(device)).toEqual(refused('ended'))
  }
  expect(await db.selectFrom('access_requests').selectAll().execute()).toEqual([])
  expect(await events('reset_asked')).toEqual([])
})

test('a user whom nobody can approve is told so', async () => {
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', siti).execute()
  expect(await ask()).toEqual({ ...refused('reset.nobody'), username: 'budi' })
  expect(cookieOf('reset')).toBeUndefined()
  expect(await db.selectFrom('access_requests').selectAll().execute()).toEqual([])
})

test("somebody whose sign-in the administrator's command cleared asks and gets back in", async () => {
  await db.updateTable('users').set({ password_hash: null, totp_secret: null }).where('id', '=', budi).execute()
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(7)
  await finished(device)
  expect(await currentUser()).toMatchObject({ id: budi })
})

test('only the device that holds a request withdraws it by asking again', async () => {
  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  const first = await askHere()
  setCookie('reset', '')
  await askHere()
  expect(await outcomes()).toEqual([null, null])

  on(first)
  const second = await askHere()
  expect((await outcomes()).filter((outcome) => outcome === 'withdrawn')).toHaveLength(1)
  expect(await stateOn(first)).toBe('ended')
  expect(await stateOn(second)).toBe('open')
  expect(await approve(siti, first.code)).toEqual(refused('reset.codeWrong'))

  // Asking for somebody else leaves it alone.
  on(second)
  await askHere('siti')
  expect(await stateOn(second)).toBe('open')
})

test('starting again closes the own open request and deletes the cookie with its path', async () => {
  const other = await askFromNew()
  const device = await askFromNew()
  await startAgain()
  expect(cookieOf('reset')).toMatchObject({ value: '', options: { path: '/sign-in', maxAge: 0 } })
  expect(await deviceReset()).toEqual({ state: 'none' })
  expect(await stateOn(device)).toBe('ended')
  expect(await stateOn(other)).toBe('open')

  // One that was approved is not open any more, and stays as it is.
  await approve(siti, other.code)
  on(other)
  await startAgain()
  expect(await stateOn(other)).toBe('waits')
})

test('with ten open the next is refused, except from a device that holds one, until somebody refuses them', async () => {
  const devices: Device[] = []
  for (let i = 0; i < 10; i++) devices.push(await askFromNew())
  newBrowser()
  expect(await ask()).toEqual({ ...refused('reset.tooMany'), username: 'budi' })
  expect(cookieOf('reset')).toBeUndefined()
  on(devices[3])
  await askHere()
  expect((await outcomes()).filter((outcome) => outcome === null)).toHaveLength(10)

  expect(await refuse(siti)).toEqual(ok)
  expect(await outcomes()).not.toContain(null)
  await askFromNew()
})

test('two sends at once from a device without the cookie leave two open, and with nine open one', async () => {
  newBrowser()
  expect(await Promise.all([ask(), ask()])).toEqual([null, null])
  expect(await outcomes()).toEqual([null, null])
  for (let i = 0; i < 7; i++) await askFromNew()
  newBrowser()
  const both = await Promise.all([ask(), ask()])
  expect(both.filter((answer) => answer === null)).toHaveLength(1)
  expect(await outcomes()).toHaveLength(10)
})

test('two related users who ask at the same moment do not block each other', async () => {
  newBrowser()
  for (let i = 0; i < 5; i++) expect(await Promise.all([ask('budi'), ask('siti')])).toEqual([null, null])
  expect(await outcomes()).toHaveLength(10)
})

test('a signed-in user asks for themself, and stays signed in', async () => {
  await signInAs(budi)
  const device = await askHere()
  expect(await deviceReset()).toEqual({ state: 'open', code: device.code })
  expect(await currentUser()).toMatchObject({ id: budi })
})

test('of four related users three codes are enough and two are not, and it works at once', async () => {
  const others = [siti, await addAbleUser(household), await addAbleUser(household), await addAbleUser(household)]
  const device = await askFromNew()
  for (const user of others.slice(0, 2)) expect(await approve(user, device.code)).toEqual(ok)
  expect(await stateOn(device)).toBe('open')
  expect(await approve(others[2], device.code)).toEqual(ok)
  expect(await stateOn(device)).toBe('usable')
  expect(await events('reset_approved')).toEqual([['reset_approved', null, budi]])
  await finished(device)
})

test('with one approval the form comes after 7 days and not before', async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  const waits = await stateOn(device)
  expect(waits).toBe('waits')
  const { usable_from } = await db.selectFrom('access_resets').selectAll().executeTakeFirstOrThrow()
  expect((usable_from!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 2)
  expect(await deviceReset()).toEqual({ state: 'waits', from: usable_from })
  expect(await finish(device)).toEqual(refused('ended'))
  await ageResets(6.99)
  expect(await stateOn(device)).toBe('waits')
  expect(await finish(device)).toEqual(refused('ended'))
  await ageResets(0.02)
  expect(await deviceReset()).toEqual({ state: 'usable', username: 'budi' })
  await finished(device)
})

test('one approval waits 7 days also when three were asked and two stayed silent', async () => {
  for (let i = 0; i < 2; i++) await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  expect(await stateOn(device)).toBe('open')
  await ageResets(14)
  expect(await stateOn(device)).toBe('waits')
})

test('two approvals of two work at once, but not when one of the two was switched off since', async () => {
  const joko = await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  await approve(joko, device.code)
  expect(await stateOn(device)).toBe('usable')

  await db.updateTable('access_resets').set({ ended_at: new Date() }).execute()
  const wati = await addAbleUser(household)
  const next = await askFromNew()
  await approve(siti, next.code)
  await approve(joko, next.code)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', 'in', [joko, wati]).execute()
  await ageResets(14)
  expect(await stateOn(next)).toBe('waits')
})

test('approved by one and first opened on day 40, it is usable from day 47', async () => {
  await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(40)
  expect(await stateOn(device)).toBe('waits')
  await ageResets(6.9)
  expect(await stateOn(device)).toBe('waits')
  await ageResets(0.2)
  expect(await stateOn(device)).toBe('usable')
})

test('a code finds its request among three, and a wrong one counts for nothing', async () => {
  const devices = [await askFromNew(), await askFromNew(), await askFromNew()]
  for (const wrong of ['', '0000-0000', codeOf('x')])
    expect(await approve(siti, wrong)).toEqual(refused('reset.codeWrong'))
  expect(await outcomes()).toEqual([null, null, null])
  expect(await db.selectFrom('access_request_people').selectAll().where('answer', 'is not', null).execute()).toEqual([])
  await approve(siti, devices[1].code)
  expect(await stateOn(devices[1])).toBe('waits')
  expect(await stateOn(devices[0])).toBe('open')
  expect(await stateOn(devices[2])).toBe('open')
})

test('only somebody who was asked answers, for the user the code is about', async () => {
  const device = await askFromNew()
  const stranger = await addAbleUser(await addHousehold())
  const late = await addAbleUser(household)
  for (const user of [stranger, late, budi]) {
    expect(await approve(user, device.code)).toEqual(refused('requests.closed'))
    expect(await refuse(user)).toEqual(refused('requests.closed'))
  }
  for (const subject of ['x', '', siti, household])
    expect(await approve(siti, device.code, subject)).toEqual(refused('requests.closed'))
  await askFromNew('siti')
  expect(await approve(budi, device.code, siti)).toEqual(refused('reset.codeWrong'))
  expect(await stateOn(device)).toBe('open')

  newBrowser()
  for (const act of [approveReset, refuseReset])
    await expect(act(null, formOf({ user: budi, code: device.code }))).rejects.toThrow('redirect to /sign-in')
  await expect(stopReset()).rejects.toThrow('redirect to /sign-in')
})

test('the action for the other requests refuses this kind, so the code cannot be left out', async () => {
  const device = await askFromNew()
  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  for (const answer of ['approve', 'refuse'])
    expect(await as(siti, () => answerRequest(null, formOf({ request: id, answer })))).toEqual(refused('denied'))
  expect(await stateOn(device)).toBe('open')
})

test('one refusal ends it, and answers that come after find it closed', async () => {
  const joko = await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  expect(await refuse(joko)).toEqual(ok)
  expect(await outcomes()).toEqual(['refused'])
  expect(await stateOn(device)).toBe('refused')
  expect(await finish(device)).toEqual(refused('ended'))

  const next = await askFromNew()
  await refuse(joko)
  expect(await approve(siti, next.code)).toEqual(refused('requests.closed'))
  expect(await refuse(siti)).toEqual(refused('requests.closed'))
})

test("a refusal passes over one that somebody else's answer closes at that moment", async () => {
  const joko = await addAbleUser(household)
  await askFromNew()
  const { id } = await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()
  const refusing = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
    const answer = refuse(joko)
    await connectionsWait(1)
    await trx
      .updateTable('access_requests')
      .set({ closed_at: new Date(), outcome: 'refused' })
      .where('id', '=', id)
      .execute()
    return { answer }
  })
  expect(await refusing.answer).toEqual(refused('requests.closed'))
})

test('after the right code the line is gone, also for an older request; a newer one brings it back', async () => {
  const joko = await addAbleUser(household)
  const older = await askFromNew()
  await ageResets(1)
  const device = await askFromNew()
  expect(await lines()).toEqual([budi])
  await approve(siti, device.code)
  expect(await lines()).toEqual([])
  expect(await lines(joko)).toEqual([budi])
  await askFromNew()
  expect(await lines()).toEqual([budi])

  // The refusal also ends the older one, which the line did not count.
  expect(await stateOn(older)).toBe('open')
  await refuse(siti)
  expect(await stateOn(older)).toBe('refused')
  expect(await stateOn(device)).toBe('open')
})

test('there is one line for each user, and an approval of another kind does not hide it', async () => {
  const joko = await addAbleUser(household, { username: 'joko' })
  await askFromNew()
  await askFromNew()
  await askFromNew('joko')
  expect((await lines()).sort()).toEqual([budi, joko].sort())
  const { id } = await db
    .insertInto('access_requests')
    .values({ kind: 'user_off', subject_user_id: budi, proposer_user_id: joko })
    .returning('id')
    .executeTakeFirstOrThrow()
  const given = { request_id: id, user_id: siti, answer: 'approve', answered_at: new Date() }
  await db.insertInto('access_request_people').values(given).execute()
  expect(await lines()).toContain(budi)
})

test('when everybody who was asked is switched off it lapses, and is never approved', async () => {
  const joko = await addAbleUser(household)
  const device = await askFromNew()
  await approve(siti, device.code)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', 'in', [siti, joko]).execute()
  await ageResets(15)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await outcomes()).toEqual(['lapsed'])
})

test('with nobody signed in, the page itself settles what is due', async () => {
  const device = await askFromNew()
  await ageResets(13.9)
  expect(await stateOn(device)).toBe('open')
  await ageResets(1.1)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await outcomes()).toEqual(['lapsed'])
  await ageResets(30)
  expect(await stateOn(device)).toBe('ended')
})

test('a refused one tells the day of the last resort, and from day 14 that it is there', async () => {
  const device = await askFromNew()
  await refuse(siti)
  await ageResets(5)
  on(device)
  const state = await deviceReset()
  if (state.state !== 'refused') throw new Error(state.state)
  expect((state.from.getTime() - Date.now()) / 86_400_000).toBeCloseTo(9, 2)
  await ageResets(10)
  expect(await stateOn(device)).toBe('unanswered')
  await ageResets(28)
  expect(await stateOn(device)).toBe('unanswered')
  expect(await isWarned()).toBe(true)
  await ageResets(2)
  expect(await stateOn(device)).toBe('ended')
  expect(await isWarned()).toBe(false)
})

test('finishing needs the cookie, works once and within 7 days, and ends whatever the old sign-in opened', async () => {
  const joko = await addAbleUser(household)
  const first = await askFromNew()
  const second = await askFromNew()
  const third = await askFromNew()
  for (const user of [siti, joko]) for (const { code } of [first, second]) await approve(user, code)
  await signInAs(budi)
  const old = cookieOf('session')!.value
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: 'unknown', attempts: 5 }).execute()
  const code = { setup_code_hash: Buffer.from('x'), setup_code_expires_at: new Date() }
  await db.updateTable('users').set(code).where('id', '=', budi).execute()

  expect(await finish(undefined)).toEqual(refused('ended'))
  expect(await finish(third)).toEqual(refused('ended'))
  expect((await userRow()).password_hash).toBe('set')

  on(first)
  setCookie('locale', 'zh')
  const key = newKey()
  const step = stepAt()
  const fields = { password, repeatPassword: password, key: toBase32(key), code: codeAt(key, step) }
  await expect(finishReset(null, formOf(fields))).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ id: budi, locale: 'en' })
  expect(cookieOf('locale')?.value).toBe('en')
  expect(cookieOf('reset')).toMatchObject({ value: '', options: { path: '/sign-in', maxAge: 0 } })

  const user = await userRow()
  expect(user).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, totp_last_step: String(step) })
  expect(user.password_hash).toMatch(/^scrypt\$17\$/)
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sessions').select('user_id').where('user_id', '=', budi).execute()).toHaveLength(1)
  setCookie('session', old)
  expect(await currentUser()).toBeNull()

  for (const device of [first, second, third]) {
    expect(await stateOn(device)).toBe('ended')
    expect(await finish(device)).toEqual(refused('ended'))
  }
  expect((await outcomes()).sort()).toEqual(['done', 'done', 'withdrawn'])
  expect(await events('reset_used')).toEqual([['reset_used', budi, budi]])
})

test('an approved one is lost after 7 days of use', async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(13.9)
  expect(await stateOn(device)).toBe('usable')
  await ageResets(0.2)
  expect(await stateOn(device)).toBe('ended')
  expect(await finish(device)).toEqual(refused('ended'))
  expect(await isWarned()).toBe(false)
})

const usableOne = async () => {
  const device = await askFromNew()
  await approve(siti, device.code)
  await ageResets(7)
  return device
}

test.each([
  ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
  ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ['a wrong code', { code: 'abcdef' }, 'codeWrong'],
  ['a malformed key', { key: 'A' }, 'codeWrong'],
])('finishing refuses %s and uses nothing up', async (_, more, error) => {
  const device = await usableOne()
  const before = await userRow()
  expect(await finish(device, more)).toEqual(refused(error))
  expect(await userRow()).toEqual(before)
  expect(await stateOn(device)).toBe('usable')
})

test('sent twice at once, one gets through', async () => {
  const device = await usableOne()
  const both = await Promise.allSettled([finish(device), finish(device)])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'fulfilled')).toMatchObject({ value: refused('ended') })
  expect(await events('reset_used')).toHaveLength(1)
})

test.each([
  ['stopped', () => db.updateTable('access_resets').set({ ended_at: new Date() }).execute()],
  ['switched off', () => db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()],
])('%s while the password is hashed, it changes nothing', async (_, change) => {
  const device = await usableOne()
  vi.mocked(hashPassword).mockImplementationOnce(async () => {
    await change()
    return 'new'
  })
  expect(await finish(device)).toEqual(refused('ended'))
  expect((await userRow()).password_hash).toBe('set')
  expect(await db.selectFrom('sessions').selectAll().where('user_id', '=', budi).execute()).toEqual([])
})

test('an approval and a stop at the same moment do not block each other, and the stop holds', async () => {
  const device = await askFromNew()
  // Both wait for the request, so they go on at the same moment, the approval first.
  const both = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('access_requests').select('id').forUpdate().execute()
    const approving = approve(siti, device.code)
    await connectionsWait(1)
    const stopping = stop()
    await connectionsWait(2)
    return { approving, stopping }
  })
  expect(await both.approving).toEqual(ok)
  expect(await both.stopping).toEqual(ok)
  expect(await outcomes()).toEqual(['done'])
  expect(await stateOn(device)).toBe('ended')
  expect(await events('reset_stopped')).toHaveLength(1)
})

test('the user stops it while it is open, after an approval, and after it ended without one', async () => {
  const open = await askFromNew()
  expect(await isWarned()).toBe(true)
  expect(await stop()).toEqual(ok)
  expect(await outcomes()).toEqual(['objected'])
  expect(await stateOn(open)).toBe('ended')
  expect(await isWarned()).toBe(false)

  const approved = await askFromNew()
  await approve(siti, approved.code)
  expect(await isWarned()).toBe(true)
  await stop()
  await ageResets(7)
  expect(await stateOn(approved)).toBe('ended')
  expect(await finish(approved)).toEqual(refused('ended'))

  const silent = await askFromNew()
  const denied = await askFromNew()
  await db
    .updateTable('access_requests')
    .set({ closed_at: new Date(), outcome: 'refused' })
    .where('closed_at', 'is', null)
    .where('id', '=', (eb) =>
      eb.selectFrom('access_resets').select('request_id').where('code_hash', '=', hashSetupCode(denied.code))
    )
    .execute()
  await ageResets(20)
  expect(await stateOn(silent)).toBe('unanswered')
  expect(await stateOn(denied)).toBe('unanswered')
  await stop()
  for (const device of [silent, denied]) expect(await stateOn(device)).toBe('ended')
  expect(await isWarned()).toBe(false)
  expect(await events('reset_stopped')).toEqual(Array(4).fill(['reset_stopped', budi, budi]))
})

test("stopping touches nobody else's reset", async () => {
  const theirs = await askFromNew('siti')
  await askFromNew()
  await stop()
  expect(await stateOn(theirs)).toBe('open')
  expect(await isWarned(siti)).toBe(true)
})

test('a user who is switched off meanwhile finds it ended, open or approved', async () => {
  const open = await askFromNew()
  const approved = await usableOne()
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
  expect(await stateOn(open)).toBe('ended')
  expect(await stateOn(approved)).toBe('ended')
  expect(await finish(approved)).toEqual(refused('ended'))
})
`````

Patch `src/modules/access/test-support.ts`:

`````diff
diff --git a/src/modules/access/test-support.ts b/src/modules/access/test-support.ts
index d1284dc..480858d 100644
--- a/src/modules/access/test-support.ts
+++ b/src/modules/access/test-support.ts
@@ -61,6 +61,14 @@ export const passDays = (days: number) =>
     .where('closed_at', 'is', null)
     .execute()
 
+/** As if so many days had passed for every reset: unlike `passDays` it also moves closed requests, answers and resets. */
+export async function ageResets(days: number) {
+  const back = (column: string) => sql`${sql.ref(column)} - ${days} * interval '1 day'`
+  await sql`update access_requests set created_at = ${back('created_at')}, closed_at = ${back('closed_at')}`.execute(db)
+  await sql`update access_request_people set answered_at = ${back('answered_at')}`.execute(db)
+  await sql`update access_resets set usable_from = ${back('usable_from')}, ended_at = ${back('ended_at')}`.execute(db)
+}
+
 /** Waits until that many other connections wait for a lock. */
 export const connectionsWait = (count: number) =>
   vi.waitFor(async () => {
`````

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief>` with every path of this step as arguments.

Patch `src/modules/access/guard.ts`:

`````diff
diff --git a/src/modules/access/guard.ts b/src/modules/access/guard.ts
index f8645da..b6aaac9 100644
--- a/src/modules/access/guard.ts
+++ b/src/modules/access/guard.ts
@@ -1,5 +1,11 @@
+import { revalidatePath } from 'next/cache'
 import 'server-only'
 import { AccessDenied, type Refused } from './check'
+import { Refusal } from './requests'
+
+/** `error` is a key of `Refusal`, or `denied` of the screen text `access`. */
+export type Refusing = Refused | { ok: false; error: string }
+export type Done = { ok: true } | Refusing
 
 /** Runs a server action's body and turns a refusal into its answer. Any other error, a redirect included, passes through. */
 export async function guarded<T>(run: () => Promise<T>): Promise<T | Refused> {
@@ -10,3 +16,21 @@ export async function guarded<T>(run: () => Promise<T>): Promise<T | Refused> {
     throw error
   }
 }
+
+/**
+ * Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. Also when
+ * the request was closed already: the page that was answered from still shows it.
+ */
+export function acted<T extends { ok: true }>(run: () => Promise<T>): Promise<T | Refusing> {
+  return guarded(async () => {
+    try {
+      const done = await run()
+      revalidatePath('/', 'layout')
+      return done
+    } catch (error) {
+      if (!(error instanceof Refusal)) throw error
+      if (error.key === 'requests.closed') revalidatePath('/', 'layout')
+      return { ok: false, error: error.key }
+    }
+  })
+}
`````

Patch `src/modules/access/people-actions.ts`:

`````diff
diff --git a/src/modules/access/people-actions.ts b/src/modules/access/people-actions.ts
index 70e2cb5..9088e15 100644
--- a/src/modules/access/people-actions.ts
+++ b/src/modules/access/people-actions.ts
@@ -1,8 +1,7 @@
 'use server'
 
-import { revalidatePath } from 'next/cache'
-import { AccessDenied, type Refused } from './check'
-import { guarded } from './guard'
+import { AccessDenied } from './check'
+import { acted, type Done, type Refusing } from './guard'
 import {
   makeSetupCode,
   proposeDeletion,
@@ -14,32 +13,11 @@ import {
 import { answer, object, Refusal, withdraw, type Proposed } from './requests'
 import { handOver, nameSuccessor } from './succession'
 
-/** `error` is a key of the screen text `people`, or `denied` or `taxpayers.nameLength` of `access`. */
-type Refusing = Refused | { ok: false; error: string }
-type Done = { ok: true } | Refusing
 type MaybeDone = Proposed | Refusing
 type Code = { ok: true; code: string } | Refusing
 
 const text = (form: FormData, name: string) => String(form.get(name) ?? '')
 
-/**
- * Runs the body, gives a refusal its answer, and makes the pages and the bars above them anew after a change. Also when
- * the request was closed already: the page that was answered from still shows it.
- */
-function acted<T extends { ok: true }>(run: () => Promise<T>): Promise<T | Refusing> {
-  return guarded(async () => {
-    try {
-      const done = await run()
-      revalidatePath('/', 'layout')
-      return done
-    } catch (error) {
-      if (!(error instanceof Refusal)) throw error
-      if (error.key === 'requests.closed') revalidatePath('/', 'layout')
-      return { ok: false, error: error.key }
-    }
-  })
-}
-
 function needsTick(form: FormData) {
   if (!form.has('confirm')) throw new Refusal('move.confirmNeeded')
 }
`````

Patch `src/modules/access/people-data.ts`:

`````diff
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index dbf6f92..65688f3 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -2,7 +2,7 @@ import { db } from '@/db/client'
 import { sql } from 'kysely'
 import 'server-only'
 import { requireUser } from './check'
-import { dayOf, isAble, isId, waitingFor } from './requests'
+import { dayOf, isAble, isId, waitingFor, type RequestDetail } from './requests'
 
 /** The successor the user named, able to take over now or not. */
 const successorNamedBy = (user: string) =>
@@ -18,6 +18,44 @@ export async function lacksSuccessor() {
   return !(await successorNamedBy(id))?.able
 }
 
+/**
+ * The users whose reset waits for the signed-in user's answer, one line for each, with the names as they were in the newest
+ * request. After an approval only a request made later brings the user back: the person approved has their code through.
+ */
+export async function resetsToAnswer() {
+  const { id } = await requireUser()
+  const rows = await db
+    .selectFrom('access_requests')
+    .innerJoin('access_request_people as mine', 'mine.request_id', 'access_requests.id')
+    .distinctOn('subject_user_id')
+    .select(['subject_user_id', 'detail'])
+    .where('kind', '=', 'sign_in_reset')
+    .where('closed_at', 'is', null)
+    .where('mine.user_id', '=', id)
+    .where('mine.answer', 'is', null)
+    .where(({ not, exists, selectFrom }) =>
+      not(
+        exists(
+          selectFrom('access_request_people as given')
+            .innerJoin('access_requests as earlier', 'earlier.id', 'given.request_id')
+            .select('given.request_id')
+            .whereRef('earlier.subject_user_id', '=', 'access_requests.subject_user_id')
+            .where('earlier.kind', '=', 'sign_in_reset')
+            .where('given.user_id', '=', id)
+            .where('given.answer', '=', 'approve')
+            .whereRef('given.answered_at', '>=', 'access_requests.created_at')
+        )
+      )
+    )
+    .orderBy('subject_user_id')
+    .orderBy('access_requests.created_at', 'desc')
+    .execute()
+  return rows.map(({ subject_user_id, detail }) => {
+    const { person, username } = detail as RequestDetail
+    return { user: subject_user_id!, person: person!, username: username! }
+  })
+}
+
 /** What the page to hand a taxpayer over shows its keeper; null for anyone else. */
 export async function keptTaxpayer(id: string) {
   const { id: user } = await requireUser()
`````

Patch `src/modules/access/request-kinds.ts`:

`````diff
diff --git a/src/modules/access/request-kinds.ts b/src/modules/access/request-kinds.ts
index bdc7494..223c6ff 100644
--- a/src/modules/access/request-kinds.ts
+++ b/src/modules/access/request-kinds.ts
@@ -18,6 +18,7 @@ import {
   type RequestDetail,
   type Trx,
 } from './requests'
+import { allowReset } from './reset'
 import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
 import { carryOutHandOver, switchOff } from './succession'
 import { cleanName, cleanUsername } from './username'
@@ -32,6 +33,7 @@ export const steps: Record<string, Step> = {
   household_join: joinHousehold,
   taxpayer_hand_over: (...of) => carryOutHandOver(...of),
   household_delete: deleteHousehold,
+  sign_in_reset: (request, trx) => allowReset(request, trx),
 }
 
 /** Everybody who could approve a step for the user, without the user. */
`````

Patch `src/modules/access/requests.ts`:

`````diff
diff --git a/src/modules/access/requests.ts b/src/modules/access/requests.ts
index e7c11db..adb1b45 100644
--- a/src/modules/access/requests.ts
+++ b/src/modules/access/requests.ts
@@ -7,8 +7,10 @@ import 'server-only'
 import { AccessDenied, requireUser } from './check'
 import { steps } from './request-kinds'
 import { ANSWER_TIME, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
+import { isAlive } from './reset'
 
-// This module and `check.ts`, `request-kinds.ts` and `succession.ts` import each other. None uses another while it loads.
+// This module and `check.ts`, `request-kinds.ts`, `succession.ts` and `reset.ts` import each other. None uses another
+// while it loads.
 
 export type Trx = Transaction<DB>
 export type Request = Selectable<AccessRequests>
@@ -22,7 +24,7 @@ export type RequestDetail = {
   own?: boolean
 }
 
-/** A refusal with its screen text: a key of the namespace `people`, or `taxpayers.nameLength` of `access`. */
+/** A refusal with its screen text: a key of `people`, `taxpayers.nameLength` of `access`, or a `reset.` key of `account`. */
 export class Refusal extends Error {
   readonly key: string
 
@@ -248,9 +250,10 @@ async function change(id: string, run: (trx: Trx, request: Request, user: string
   })
 }
 
-/** For one of the people asked, once. */
-export function answer(id: string, given: 'approve' | 'refuse') {
+/** For one of the people asked, once. A `sign_in_reset` is answered through `reset.ts` only, which asks for the code. */
+export function answer(id: string, given: 'approve' | 'refuse', throughReset = false) {
   return change(id, async (trx, request, user) => {
+    if (request.kind === 'sign_in_reset' && !throughReset) throw new AccessDenied('a reset needs its code')
     const { numUpdatedRows } = await trx
       .updateTable('access_request_people')
       .set({ answer: given, answered_at: sql`now()` })
@@ -360,7 +363,10 @@ export type OpenRequest = {
 /** The day of a time, in UTC. */
 export const dayOf = (time: Date) => time.toISOString().slice(0, 10)
 
-/** The open requests that wait for the signed-in user, are about them, or were made by them, newest first. */
+/**
+ * The open requests that wait for the signed-in user, are about them, or were made by them, newest first. A
+ * `sign_in_reset` about them is among these for as long as it could still lead to a new sign-in, also when it is closed.
+ */
 export async function openRequests(): Promise<OpenRequest[]> {
   const { id: user } = await requireUser()
   const rows = await db
@@ -368,18 +374,30 @@ export async function openRequests(): Promise<OpenRequest[]> {
     .leftJoin('users as proposer', 'proposer.id', 'proposer_user_id')
     .selectAll('access_requests')
     .select('proposer.display_name as proposer_name')
-    .where('closed_at', 'is', null)
     .where((eb) =>
       eb.or([
-        eb('proposer_user_id', '=', user),
-        eb('subject_user_id', '=', user),
-        eb.exists(
-          eb
-            .selectFrom('access_request_people')
-            .select('user_id')
-            .whereRef('request_id', '=', 'access_requests.id')
-            .where('user_id', '=', user)
-            .where('answer', 'is', null)
+        eb('closed_at', 'is', null).and(
+          eb.or([
+            eb('proposer_user_id', '=', user),
+            eb('subject_user_id', '=', user),
+            eb.exists(
+              eb
+                .selectFrom('access_request_people')
+                .select('user_id')
+                .whereRef('request_id', '=', 'access_requests.id')
+                .where('user_id', '=', user)
+                .where('answer', 'is', null)
+            ),
+          ])
+        ),
+        eb('subject_user_id', '=', user).and(
+          eb.exists(
+            eb
+              .selectFrom('access_resets')
+              .select('request_id')
+              .whereRef('request_id', '=', 'access_requests.id')
+              .where(isAlive)
+          )
         ),
       ])
     )
`````

File `src/modules/access/reset-actions.ts`:

`````ts
'use server'

import { redirect } from 'next/navigation'
import { acted, type Done } from './guard'
import { Refusal } from './requests'
import { approve, ask, finish, forget, refuse, stop } from './reset'

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

export type AskAnswer = { ok: false; error: string; username: string } | null
export type FinishAnswer = {
  ok: false
  error: 'ended' | 'passwordLength' | 'passwordMismatch' | 'codeWrong'
} | null

// The first three work for somebody who is signed in nowhere: the cookie of the device is all they go by.

/** `error` is a key of the screen text `account`. The new cookie makes Next.js render the page again, with the code. */
export async function askReset(_: AskAnswer, form: FormData): Promise<AskAnswer> {
  const username = field(form, 'username')
  try {
    await ask(username)
    return null
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return { ok: false, error: error.key, username }
  }
}

export async function startAgain() {
  await forget()
}

export async function finishReset(_: FinishAnswer, form: FormData): Promise<FinishAnswer> {
  const done = await finish(form)
  if (!done.ok) return done
  redirect('/')
}

export async function approveReset(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await approve(field(form, 'user'), field(form, 'code'))
    return { ok: true }
  })
}

export async function refuseReset(_: unknown, form: FormData): Promise<Done> {
  return acted(async () => {
    await refuse(field(form, 'user'))
    return { ok: true }
  })
}

export async function stopReset(): Promise<Done> {
  return acted(async () => {
    await stop()
    return { ok: true }
  })
}
`````

File `src/modules/access/reset.ts`:

`````ts
import { db } from '@/db/client'
import { sql } from 'kysely'
import { cookies, headers } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import 'server-only'
import { requireUser } from './check'
import { readNewKey, readNewPassword, setCredentials } from './credentials'
import { writeEvent } from './events'
import { hashPassword } from './password'
import { approversOf } from './request-kinds'
import {
  allOrNothing,
  answer,
  closeOpen,
  isAble,
  isId,
  openRequest,
  Refusal,
  settle,
  type Request,
  type Trx,
} from './requests'
import { hashToken, setSignedInCookies } from './session'
import { sessionCookieOptions } from './session-cookie'
import { hashSetupCode, LETTERS } from './setup-code'
import { cleanUsername } from './username'

const KIND = 'sign_in_reset'
const RESET_COOKIE = 'reset'
const MOST_OPEN = 10
/** 14 days of answers, 7 of waiting and 7 of use, and time to spare: a request is settled only when somebody looks. */
const COOKIE_AGE = 60 * 24 * 60 * 60

// For a query on `access_resets` joined with `access_requests`. Whether the user is switched off is asked beside them.
const isUsable = sql<boolean>`(access_resets.ended_at is null and access_requests.outcome = 'done'
  and access_resets.usable_from <= now() and access_resets.usable_from >= now() - interval '7 days')`
/** The reset can still lead to a new sign-in, by itself or through the administrator's command. */
export const isAlive = sql<boolean>`(access_resets.ended_at is null and (
  access_requests.closed_at is null
  or (access_requests.outcome = 'done' and access_resets.usable_from >= now() - interval '7 days')
  or (access_requests.outcome in ('refused', 'lapsed') and access_requests.created_at >= now() - interval '44 days')))`

/** The code of a device, made from its token, so it can be shown again while the database holds only its hash. */
export function codeOf(token: string) {
  const bits = createHash('sha256').update(`code:${token}`).digest().readUIntBE(0, 5)
  const letters = Array.from({ length: 8 }, (_, at) => LETTERS[Math.floor(bits / 32 ** (7 - at)) % 32]).join('')
  return `${letters.slice(0, 4)}-${letters.slice(4)}`
}

/** The token of this device. The cookie is read first: that keeps the query out of a build, which has no database. */
async function deviceToken() {
  const token = (await cookies()).get(RESET_COOKIE)?.value
  await settle()
  return token || null
}

/** An age of 0 deletes the cookie. `delete` would not: it leaves the path out, and the browser keeps the cookie. */
async function setResetCookie(token: string, maxAge: number) {
  const options = { ...sessionCookieOptions(await headers()), path: '/sign-in', maxAge }
  ;(await cookies()).set(RESET_COOKIE, token, options)
}

/** Whoever changes the resets of a user locks the user's row first, so two changes are taken one after the other. */
const lockUser = (trx: Trx, id: string) =>
  trx.selectFrom('users').select(['id', 'locale']).where('id', '=', id).forNoKeyUpdate().executeTakeFirstOrThrow()

/** Closes the open request that this device made, about the given user or about anybody. */
async function withdrawOwn(trx: Trx, token: string, subject?: string) {
  const own = await trx
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .select(['request_id', 'subject_user_id'])
    .where('token_hash', '=', hashToken(token))
    .executeTakeFirst()
  if (!own?.subject_user_id || (subject && own.subject_user_id !== subject)) return
  const closed = await closeOpen(
    trx,
    { kind: KIND, subject: own.subject_user_id, id: own.request_id },
    'withdrawn',
    null
  )
  if (closed.length > 0) await endResets(trx, closed)
}

const endResets = (trx: Trx, requests: string[]) =>
  trx
    .updateTable('access_resets')
    .set({ ended_at: sql`now()` })
    .where('request_id', 'in', requests)
    .execute()

/** Asks for a reset. An unknown name, or one that cannot be reset, gets a code as well, and nothing is stored for it. */
export async function ask(typed: string) {
  const own = await deviceToken()
  const username = cleanUsername(typed)
  const token = randomBytes(32).toString('base64url')
  if (username) await db.transaction().execute((trx) => askFor(trx, username, token, own))
  await setResetCookie(token, COOKIE_AGE)
}

async function askFor(trx: Trx, username: string, token: string, own: string | null) {
  const user = await trx
    .selectFrom('users')
    .select(['id', 'display_name as person'])
    .where('username', '=', username)
    .where('switched_off_at', 'is', null)
    // Set while a user who was added has never been in.
    .where('added_by', 'is', null)
    .forNoKeyUpdate()
    .executeTakeFirst()
  if (!user) return
  const asked = await approversOf(trx, user.id)
  if (asked.length === 0) throw new Refusal('reset.nobody')

  if (own) await withdrawOwn(trx, own, user.id)
  const open = await trx
    .selectFrom('access_requests')
    .select('id')
    .where('kind', '=', KIND)
    .where('subject_user_id', '=', user.id)
    .where('closed_at', 'is', null)
    .execute()
  if (open.length >= MOST_OPEN) throw new Refusal('reset.tooMany')

  const detail = { person: user.person, username }
  const { id } = await openRequest({ kind: KIND, proposer: null, subject: user.id, detail, asked }, trx)
  await trx
    .insertInto('access_resets')
    .values({ request_id: id, token_hash: hashToken(token), code_hash: hashSetupCode(codeOf(token)) })
    .execute()
  await writeEvent(trx, { kind: 'reset_asked', subject: user.id, detail: { request: id } })
}

/** Forgets the reset of this device. */
export async function forget() {
  const token = await deviceToken()
  if (token) await db.transaction().execute((trx) => withdrawOwn(trx, token))
  await setResetCookie('', 0)
}

export type DeviceReset =
  | { state: 'none' | 'ended' | 'unanswered' }
  | { state: 'open'; code: string }
  | { state: 'waits' | 'refused'; from: Date }
  | { state: 'usable'; username: string }

/** How the reset of this device stands. */
export async function deviceReset(): Promise<DeviceReset> {
  const token = await deviceToken()
  if (!token) return { state: 'none' }
  const found = await db
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .leftJoin('users', (join) => join.onRef('users.id', '=', 'subject_user_id').on('users.switched_off_at', 'is', null))
    .where('token_hash', '=', hashToken(token))
    .select(['username', 'outcome', 'usable_from', isAlive.as('alive'), isUsable.as('usable')])
    .select([
      sql<Date>`access_requests.created_at + interval '14 days'`.as('answered_by'),
      sql<boolean>`access_requests.created_at > now() - interval '14 days'`.as('young'),
    ])
    .executeTakeFirst()

  // Nothing says whether the name exists: the code that leads nowhere is shown like any other.
  if (!found) return { state: 'open', code: codeOf(token) }
  if (!found.username || !found.alive) return { state: 'ended' }
  if (!found.outcome) return { state: 'open', code: codeOf(token) }
  if (found.usable) return { state: 'usable', username: found.username }
  if (found.outcome === 'done') return { state: 'waits', from: found.usable_from! }
  if (!found.young) return { state: 'unanswered' }
  return found.outcome === 'refused' ? { state: 'refused', from: found.answered_by } : { state: 'ended' }
}

/** The step of the kind. One person alone could have asked in the user's name, so a single approval waits 7 days. */
export async function allowReset({ id, subject_user_id }: Request, trx: Trx) {
  const approved = await trx
    .selectFrom('access_request_people')
    .innerJoin('users', 'users.id', 'user_id')
    .select('user_id')
    .where('request_id', '=', id)
    .where('answer', '=', 'approve')
    .where(isAble)
    .execute()
  const days = approved.length > 1 ? 0 : 7
  await trx
    .updateTable('access_resets')
    .set({ usable_from: sql`now() + ${days} * interval '1 day'` })
    .where('request_id', '=', id)
    .execute()
  await writeEvent(trx, { kind: 'reset_approved', subject: subject_user_id!, detail: { request: id } })
}

/** The open resets of the user that wait for the signed-in user's answer, shown on their page or not. */
async function waiting(subject: string) {
  const { id: user } = await requireUser()
  const rows = isId(subject)
    ? await db
        .selectFrom('access_resets')
        .innerJoin('access_requests', 'access_requests.id', 'access_resets.request_id')
        .innerJoin('access_request_people as mine', 'mine.request_id', 'access_resets.request_id')
        .select(['access_resets.request_id as id', 'code_hash'])
        .where('subject_user_id', '=', subject)
        .where('closed_at', 'is', null)
        .where('mine.user_id', '=', user)
        .where('mine.answer', 'is', null)
        .orderBy('access_requests.created_at')
        .execute()
    : []
  if (rows.length === 0) throw new Refusal('requests.closed')
  return rows
}

/** Approves the one reset of the user to which the code belongs. */
export async function approve(subject: string, typed: string) {
  const code = hashSetupCode(typed)
  const reset = (await waiting(subject)).find(({ code_hash }) => code_hash.equals(code))
  if (!reset) throw new Refusal('reset.codeWrong')
  await answer(reset.id, 'approve', true)
}

/** Refuses every reset of the user that waits for the signed-in user's answer. */
export async function refuse(subject: string) {
  let refused = 0
  for (const { id } of await waiting(subject)) {
    try {
      await answer(id, 'refuse', true)
      refused++
    } catch (error) {
      // Somebody else's answer closed this one meanwhile.
      if (!(error instanceof Refusal && error.key === 'requests.closed')) throw error
    }
  }
  if (refused === 0) throw new Refusal('requests.closed')
}

/** Stops every reset of the signed-in user that could still lead to a new sign-in. */
export async function stop() {
  const { id: user } = await requireUser()
  await allOrNothing('stopping a reset', async (trx) => {
    await lockUser(trx, user)
    const closed = await closeOpen(trx, { kind: KIND, subject: user }, 'objected', user)
    // After the open ones are closed: one that was approved a moment ago is among these.
    const others = await trx
      .selectFrom('access_resets')
      .innerJoin('access_requests', 'access_requests.id', 'request_id')
      .select('request_id')
      .where('subject_user_id', '=', user)
      .where(isAlive)
      .execute()
    const stopped = [...closed, ...others.map(({ request_id }) => request_id)]
    if (stopped.length > 0) await endResets(trx, stopped)
    for (const request of stopped)
      await writeEvent(trx, { kind: 'reset_stopped', actor: user, subject: user, detail: { request } })
  })
}

/** The usable reset of this device. */
const usable = (on: typeof db | Trx, token: string) =>
  on
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .innerJoin('users', 'users.id', 'subject_user_id')
    .select(['request_id as request', 'users.id as user'])
    .where('token_hash', '=', hashToken(token))
    .where('users.switched_off_at', 'is', null)
    .where(isUsable)

/** Sets the new password and authenticator and signs in. Gives the reason when it may not. */
export async function finish(form: FormData) {
  const ended = { ok: false, error: 'ended' } as const
  const token = await deviceToken()
  const found = token ? await usable(db, token).executeTakeFirst() : undefined
  if (!token || !found) return ended
  const password = readNewPassword(form)
  if (!password.ok) return password
  const authenticator = readNewKey(form)
  if (!authenticator.ok) return authenticator

  // Before the transaction, so nothing is hashed while a row is locked.
  const password_hash = await hashPassword(password.password)
  const done = await db.transaction().execute(async (trx) => {
    const { id, locale } = await lockUser(trx, found.user)
    // Again, under the lock: of two sent at once the second finds it used, and it may have been stopped.
    const reset = await usable(trx, token).forUpdate('access_resets').executeTakeFirst()
    if (!reset) return null
    const session = await setCredentials(id, password_hash, authenticator.key, authenticator.step, trx)
    await writeEvent(trx, { kind: 'reset_used', actor: id, subject: id, detail: { request: reset.request } })
    return { session, locale }
  })
  if (!done) return ended

  await setSignedInCookies(done.session, done.locale)
  await setResetCookie('', 0)
  return { ok: true } as const
}
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, and `npm test -- src/modules/access/`.

Expected: all pass. The files under `src/modules/access/` run one after another in about a minute.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: a lost sign-in is reset with the approval of related people (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `allowReset` count without `isAble`: `two approvals of two work at once, but not when one …` fails.
- In `allowReset` replace `7` by `0`: `with one approval the form comes after 7 days …` fails.
- In `requests.ts` drop the refusal of the kind in `answer`: `the action for the other requests refuses this kind …` fails.
- In `askFor` leave out the condition on the subject in `withdrawOwn` (pass no subject): `only the device that holds a request …` fails.
- In `askFor` drop the check of `MOST_OPEN`: `with ten open …` and `two sends at once …` fail.
- In `askFor` drop the `where` on `added_by`: `a name that cannot be reset …` fails.
- In `finish` leave out the second look (`reset`) under the lock, taking the request from `found`: `sent twice at once …` and `stopped while the password is hashed …` fail.
- In `isUsable` drop the condition on 7 days: `an approved one is lost …` fails. In `isAlive` change `'44 days'` to `'60 days'`: `a refused one tells …` fails.
- In `stop` leave out `others`: `the user stops it while it is open, after an approval, …` fails.
- In `waiting` drop the `where` on `mine.user_id`: `only somebody who was asked answers …` fails.
- In `resetsToAnswer` drop `where('earlier.kind', …)`: `there is one line for each user …` fails; drop the whole `not exists`: `after the right code the line is gone …` fails.
- In `setResetCookie` leave out `path`: `starting again …` fails.

### Task 5: The pages

**Files:**
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `src/app/(app)/households/requests/page.tsx`
- Modify: `src/app/(auth)/sign-in/page.tsx`
- Create: `src/app/(auth)/sign-in/reset/page.tsx`
- Create: `src/modules/access/reset-forms.tsx`
- Test: `src/modules/access/reset-pages.test.tsx`
- Test: `tests/e2e/reset.spec.ts`

**Interfaces:**
- Depends: 3, 4
- Model: standard
- Consumes: `freshKey` and the namespace `account` from Task 1; `SetupLastStep`, `NewKey` and the page `/account` from Task 3; `deviceReset`, `DeviceReset`, `ask`, `approve`, `refuse`, `codeOf`, the actions of `reset-actions.ts`, `resetsToAnswer`, `openRequests` and `ageResets` from Task 4.
- Produces: the page `/sign-in/reset`, the lines on the page of requests, and the bar.


- [ ] **Step 1: Take the tests**

Run in the worktree: `python3 <take.py> <brief> 'src/modules/access/reset-pages.test.tsx' 'tests/e2e/reset.spec.ts'`

File `src/modules/access/reset-pages.test.tsx`:

`````tsx
import { Notices } from '@/app/(app)/@notices/notices'
import AccountPage from '@/app/(app)/account/page'
import RequestsPage from '@/app/(app)/households/requests/page'
import ResetPage from '@/app/(auth)/sign-in/reset/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createFormatter, createTranslator, NextIntlClientProvider } from 'next-intl'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { proposeSwitch, proposeUser } from './request-kinds'
import { approve, ask, codeOf, refuse } from './reset'
import { addAbleUser, addHousehold, ageResets, cookieOf, newBrowser, setCookie, signInAs } from './test-support'

const spoken = vi.hoisted(() => ({ locale: 'en' as 'id' | 'en' | 'zh' }))
vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getFormatter: async () => createFormatter({ locale: spoken.locale }),
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: spoken.locale, messages: await loadMessages(spoken.locale), namespace }),
}))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  spoken.locale = 'en'
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', successor_user_id: budi })
  await db.updateTable('users').set({ successor_user_id: siti }).where('id', '=', budi).execute()
})
afterEach(() => {
  vi.unstubAllEnvs()
})

async function html(content: Promise<React.ReactNode>) {
  const page = await content
  const text = renderToStaticMarkup(
    <NextIntlClientProvider locale={spoken.locale} timeZone="UTC" messages={await loadMessages(spoken.locale)}>
      {page}
    </NextIntlClientProvider>
  )
  return text.replaceAll('&#x27;', "'").replaceAll('<!-- -->', '')
}
const askFromNew = async (username = 'budi') => {
  newBrowser()
  await ask(username)
  return cookieOf('reset')!.value
}
const pageOn = (token: string) => {
  newBrowser()
  setCookie('reset', token)
  return html(ResetPage())
}
const as = async <T,>(user: string, act: () => Promise<T>) => {
  newBrowser()
  await signInAs(user)
  return act()
}
const requestsOf = (user: string) => as(user, () => html(RequestsPage()))
const barsOf = (user: string) => as(user, () => html(Notices()))
/** The part of the page under one of its lists. */
const listed = (page: string, name: string) => page.split(`aria-label="${name}"`)[1].split('</section>')[0]
const LINE = 'Budi Contoh (budi) cannot sign in. Talk to them, then type the code they tell you.'
const ABOUT = 'Somebody has asked for a new password for your account.'
const BAR = 'Somebody has asked to get into your account from another device.'

test('without the cookie the page asks for the user name, also when somebody is signed in', async () => {
  for (const signedIn of [false, true]) {
    if (signedIn) await signInAs(budi)
    const page = await html(ResetPage())
    expect(page).toContain('Ask to get back in')
    expect(page).toContain('name="username"')
    expect(page).not.toContain('Start again')
  }
})

test('with a request, and for a name nobody has, it shows the code and the button to start again', async () => {
  for (const name of ['budi', 'nobody']) {
    const token = await askFromNew(name)
    const page = await pageOn(token)
    expect(page).toContain(`tell them this code: ${codeOf(token)}. When they have approved`)
    expect(page).toContain('Start again')
    expect(page).not.toContain('name="username"')
  }
})

test('after one approval it shows the day and the time in the zone of the server, with its name', async () => {
  const token = await askFromNew()
  await as(siti, () => approve(budi, codeOf(token)))
  await db
    .updateTable('access_resets')
    .set({ usable_from: new Date('2199-03-04T20:30:00Z') })
    .execute()
  vi.stubEnv('TZ', 'Asia/Jakarta')
  expect(await pageOn(token)).toContain('from March 5, 2199 at 3:30 AM (Asia/Jakarta). Open this page again')
  spoken.locale = 'id'
  expect(await pageOn(token)).toContain('mulai 5 Maret 2199 pukul 03.30 (Asia/Jakarta). Buka halaman ini lagi')
  spoken.locale = 'zh'
  expect(await pageOn(token)).toMatch(/从 2199年3月5日.*03:30 \(Asia\/Jakarta\) 起/)
  vi.stubEnv('TZ', '')
  spoken.locale = 'en'
  expect(await pageOn(token)).toContain('from March 4, 2199 at 8:30 PM (UTC).')
})

test('once it can be used it shows the form with a key of its own', async () => {
  const token = await askFromNew()
  await as(siti, () => approve(budi, codeOf(token)))
  await ageResets(7)
  const page = await pageOn(token)
  for (const name of ['password', 'repeatPassword', 'key', 'code']) expect(page).toContain(`name="${name}"`)
  expect(page).toContain('autoComplete="username" name="username" value="budi"')
  expect(page).toContain('src="data:image/png;base64,')
  const keyOf = (text: string) => text.match(/name="key" value="([A-Z2-7]{32})"/)![1]
  expect(keyOf(await pageOn(token))).not.toBe(keyOf(page))
})

test('a refused one tells the day of the last resort, then that it is there, and at last that it ended', async () => {
  const token = await askFromNew()
  await as(siti, () => refuse(budi))
  vi.stubEnv('TZ', 'UTC')
  expect(await pageOn(token)).toMatch(
    /Somebody refused this request\. From \w+ \d+, \d{4} at .* \(UTC\) the person who/
  )
  await ageResets(14)
  expect(await pageOn(token)).toContain('This request was not approved within 14 days.')
  await ageResets(31)
  const page = await pageOn(token)
  expect(page).toContain('This request has ended.')
  expect(page).toContain('Start again')
})

test('a person asked sees one line with a field for the code, and the bar counts the lines', async () => {
  await askFromNew()
  const token = await askFromNew()
  const asked = listed(await requestsOf(siti), 'Waiting for your answer')
  expect(asked.match(/<strong/g)).toHaveLength(1)
  expect(asked).toContain(LINE)
  expect(asked).toContain('The code the person told you')
  for (const text of ['Approve', 'Refuse', `name="user" value="${budi}"`]) expect(asked).toContain(text)
  expect(asked).not.toContain('No requests.')
  expect(asked).not.toContain(codeOf(token))
  expect(await barsOf(siti)).toContain('1 request waits for your answer.')

  // Another request beside it is counted and listed as before.
  await as(budi, () => proposeUser('Ari Contoh', 'ari'))
  expect(await barsOf(siti)).toContain('2 requests wait for your answer.')
  expect(listed(await requestsOf(siti), 'Waiting for your answer').match(/<strong/g)).toHaveLength(2)

  await as(siti, () => approve(budi, codeOf(token)))
  expect(await barsOf(siti)).toContain('1 request waits for your answer.')
  expect(await requestsOf(siti)).not.toContain(LINE)
})

test('the person it is about sees it once, in red and first, with a button to stop it', async () => {
  await askFromNew()
  await askFromNew()
  await as(siti, () => proposeSwitch('budi', 'off'))
  const bars = await barsOf(budi)
  expect(bars).toContain(BAR)
  expect(bars.indexOf(BAR)).toBeLessThan(bars.indexOf('Somebody has asked to switch your account off.'))
  expect(bars).toMatch(new RegExp(`<a [^>]*bg-red-500[^>]*href="/households/requests"[^>]*>${BAR}`))

  const page = await requestsOf(budi)
  const about = listed(page, 'About you')
  expect(about.split(`<strong class="font-medium text-zinc-950 dark:text-white">${ABOUT}`)).toHaveLength(2)
  expect(about).toContain('Stop it')
  expect(about).toContain('wants to switch off Budi Contoh')
  for (const name of ['Waiting for your answer', 'Your requests']) expect(listed(page, name)).toContain('No requests.')

  for (const text of [BAR, ABOUT]) {
    expect(await barsOf(siti)).not.toContain(text)
    expect(await requestsOf(siti)).not.toContain(text)
  }
})

test('about the user nothing else is said when a reset is all there is, and after 44 days it is gone', async () => {
  await askFromNew()
  await as(siti, () => refuse(budi))
  await ageResets(43.9)
  const about = listed(await requestsOf(budi), 'About you')
  expect(about).toContain(ABOUT)
  expect(about).not.toContain('No requests.')
  expect(await barsOf(budi)).toContain(BAR)
  await ageResets(0.2)
  expect(listed(await requestsOf(budi), 'About you')).toContain('No requests.')
  expect(await barsOf(budi)).toBe('')
})

test('the account page has both forms and the way to a reset, for the signed-in user only', async () => {
  const page = await as(budi, () => html(AccountPage()))
  expect(page).toContain('My account')
  expect(page.match(/name="currentPassword"/g)).toHaveLength(2)
  expect(page.match(/name="currentCode"/g)).toHaveLength(2)
  expect(page.match(/name="key"/g)).toHaveLength(1)
  expect(page).toContain('href="/sign-in/reset"')
  newBrowser()
  await expect(AccountPage()).rejects.toThrow('redirect to /sign-in')
})
`````

File `tests/e2e/reset.spec.ts`:

`````ts
import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { codeAt, fromBase32, stepAt } from '../../src/modules/access/totp.ts'
import { createUser, setUpAndSignIn, signIn } from './helpers'

test.setTimeout(180_000)

const CODE = /[0-9A-Z]{4}-[0-9A-Z]{4}/
const notice = (page: Page) =>
  page.getByRole('link', { name: 'Ada yang meminta masuk ke akun Anda dari perangkat lain.' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function query(text: string, values: string[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(text, values)
  } finally {
    await client.end()
  }
}

/** Asks on the sign-in page and gives the code that the page shows. */
async function ask(page: Page, username: string) {
  await page.goto('/sign-in')
  await page.getByRole('link', { name: 'Tidak bisa masuk?' }).click()
  // The page before has a field with the same label.
  await expect(page).toHaveURL('/sign-in/reset')
  await page.getByLabel('Nama pengguna').fill(username)
  await button(page, 'Minta').click()
  const told = await page.getByText('sebutkan kode ini:').innerText()
  return told.match(CODE)![0]
}

test('a user gets back in with the approval of another one, after the days of waiting', async ({ page, browser }) => {
  const budi = await createUser()
  const old = { ...budi, ...(await setUpAndSignIn(page, budi)) }
  const siti = await createUser({ household: budi.household })
  const theirs = await (await browser.newContext()).newPage()
  await setUpAndSignIn(theirs, siti)
  const locked = await (await browser.newContext()).newPage()

  // Starting again takes the cookie away, so the page asks for the name.
  const first = await ask(locked, budi.username)
  await button(locked, 'Mulai lagi').click()
  await expect(locked.getByLabel('Nama pengguna')).toBeVisible()
  const code = await ask(locked, budi.username)
  expect(code).not.toBe(first)

  await theirs.goto('/households/requests')
  const line = theirs.getByRole('form', { name: `${budi.username} (${budi.username}) tidak bisa masuk.` })
  await line.getByLabel('Kode yang disebutkan orang itu').fill(first)
  await line.getByRole('button', { name: 'Setujui' }).click()
  await expect(line.getByText('Kode salah.')).toBeVisible()
  await line.getByLabel('Kode yang disebutkan orang itu').fill(code.toLowerCase())
  await line.getByRole('button', { name: 'Setujui' }).click()
  await expect(line).toHaveCount(0)

  await locked.reload()
  const zone = process.env.TZ || 'UTC'
  await expect(locked.getByText('Disetujui oleh satu orang.')).toContainText(`(${zone})`)
  await page.goto('/')
  await expect(notice(page)).toBeVisible()
  // Until the new one is set the old sign-in works.
  const elsewhere = await (await browser.newContext()).newPage()
  await elsewhere.goto('/sign-in')
  await signIn(elsewhere, old)
  await expect(elsewhere).toHaveURL('/')
  await expect(notice(elsewhere)).toBeVisible()

  await query(
    `update access_resets set usable_from = now() where request_id in
       (select access_requests.id from access_requests join users on users.id = subject_user_id where username = $1)`,
    [budi.username]
  )
  await locked.reload()
  const key = await locked.locator('input[name=key]').inputValue()
  const password = randomBytes(12).toString('base64url')
  const fill = async (typed: string) => {
    await locked.locator('input[name=password]').fill(password)
    await locked.locator('input[name=repeatPassword]').fill(password)
    await locked.locator('input[name=code]').fill(typed)
    await button(locked, 'Selesai').click()
  }
  await fill('abcdef')
  await expect(locked.getByText('Kode salah. Coba kode berikutnya.')).toBeVisible()
  // The key that was scanned is still the one that is sent.
  await expect(locked.locator('input[name=key]')).toHaveValue(key)
  await fill(codeAt(fromBase32(key)!, stepAt()))
  await expect(locked).toHaveURL('/')
  await expect(notice(locked)).toHaveCount(0)

  // The old sign-in is gone, and so are its sessions.
  await page.goto('/')
  await expect(page).toHaveURL('/sign-in')
  await signIn(page, old)
  await expect(page.getByText('Nama pengguna, kata sandi, atau kode salah.')).toBeVisible()
})

test('a user who did not ask stops it with one click, and a refusal needs no code', async ({ page, browser }) => {
  const budi = await createUser()
  await setUpAndSignIn(page, budi)
  const theirs = await (await browser.newContext()).newPage()
  await setUpAndSignIn(theirs, await createUser({ household: budi.household }))
  const stranger = await (await browser.newContext()).newPage()

  await ask(stranger, budi.username)
  await page.goto('/')
  await notice(page).click()
  await button(page, 'Hentikan').click()
  await expect(button(page, 'Hentikan')).toHaveCount(0)
  await expect(notice(page)).toHaveCount(0)
  await stranger.reload()
  await expect(stranger.getByText('Permintaan ini sudah berakhir.')).toBeVisible()

  await button(stranger, 'Mulai lagi').click()
  await ask(stranger, budi.username)
  await theirs.goto('/households/requests')
  await theirs.getByRole('button', { name: 'Tolak' }).click()
  await expect(theirs.getByRole('button', { name: 'Tolak' })).toHaveCount(0)
  await stranger.reload()
  await expect(stranger.getByText('Ada yang menolak permintaan ini.')).toBeVisible()
})

test('a signed-in user changes their password and their authenticator', async ({ page }) => {
  const user = await createUser()
  const old = await setUpAndSignIn(page, user)
  await page.getByRole('link', { name: user.username }).click()
  await expect(page).toHaveURL('/account')

  const form = page.getByRole('form', { name: 'Ganti kata sandi' })
  const password = randomBytes(12).toString('base64url')
  await form.getByLabel('Kata sandi sekarang').fill(old.password)
  await form.getByLabel('Kode autentikator sekarang').fill(codeAt(fromBase32(old.key)!, stepAt()))
  await form.getByLabel('Kata sandi baru').fill(password)
  await form.getByLabel('Ulangi kata sandi').fill(password)
  await form.getByRole('button', { name: 'Simpan' }).click()
  await expect(form.getByText('Tersimpan.')).toBeVisible()

  const other = page.getByRole('form', { name: 'Ganti autentikator' })
  const key = await other.locator('input[name=key]').inputValue()
  const send = async (present: string) => {
    await other.getByLabel('Kata sandi sekarang').fill(password)
    await other.getByLabel('Kode autentikator sekarang').fill(present)
    await other.getByLabel('Kode dari aplikasi').fill(codeAt(fromBase32(key)!, stepAt()))
    await other.getByRole('button', { name: 'Simpan' }).click()
  }
  await send('abcdef')
  await expect(other.getByText('Kata sandi atau kode salah.')).toBeVisible()
  await expect(other.locator('input[name=key]')).toHaveValue(key)
  // The code of the next step: that of the present one is used up.
  await send(codeAt(fromBase32(old.key)!, stepAt() + 1))
  await expect(other.getByText('Tersimpan.')).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL('/account')
})
`````

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief>` with every path of this step as arguments.

Patch `src/app/(app)/@notices/notices.tsx`:

`````diff
diff --git a/src/app/(app)/@notices/notices.tsx b/src/app/(app)/@notices/notices.tsx
index 4a6efe8..1140a34 100644
--- a/src/app/(app)/@notices/notices.tsx
+++ b/src/app/(app)/@notices/notices.tsx
@@ -1,19 +1,28 @@
 import { NoticeBar } from '@/components/ui/notice-bar'
-import { lacksSuccessor } from '@/modules/access/people-data'
+import { lacksSuccessor, resetsToAnswer } from '@/modules/access/people-data'
 import { openRequests } from '@/modules/access/requests'
 import { getTranslations } from 'next-intl/server'
 
 /** The bars above every page. A part that has something to tell adds its own here. */
 export async function Notices() {
   const t = await getTranslations('people')
+  const account = await getTranslations('account')
   const requests = await openRequests()
-  const count = requests.filter(({ role }) => role === 'asked').length
+  // The resets that wait for an answer count by person, as the page shows them.
+  const others = requests.filter(({ role, kind }) => role === 'asked' && kind !== 'sign_in_reset')
+  const count = others.length + (await resetsToAnswer()).length
+  const isReset = requests.some(({ role, kind }) => role === 'subject' && kind === 'sign_in_reset')
   const isToGo = requests.some(({ role, kind }) => role === 'subject' && kind === 'user_off')
   const isReminded = await lacksSuccessor()
-  if (!isToGo && count === 0 && !isReminded) return null
+  if (!isReset && !isToGo && count === 0 && !isReminded) return null
 
   return (
     <div className="mb-8 space-y-2">
+      {isReset && (
+        <NoticeBar href="/households/requests" red>
+          {account('reset.notice')}
+        </NoticeBar>
+      )}
       {isToGo && (
         <NoticeBar href="/households/requests" red>
           {t('requests.offNotice')}
`````

Patch `src/app/(app)/households/requests/page.tsx`:

`````diff
diff --git a/src/app/(app)/households/requests/page.tsx b/src/app/(app)/households/requests/page.tsx
index cc6af16..11aae77 100644
--- a/src/app/(app)/households/requests/page.tsx
+++ b/src/app/(app)/households/requests/page.tsx
@@ -2,16 +2,23 @@ import { Subheading } from '@/components/catalyst/heading'
 import { Strong, Text } from '@/components/catalyst/text'
 import { PageHeader } from '@/components/ui/page-header'
 import { requireUser } from '@/modules/access/check'
+import { resetsToAnswer } from '@/modules/access/people-data'
 import { newUsers } from '@/modules/access/request-kinds'
 import { openRequests, type OpenRequest } from '@/modules/access/requests'
+import { ResetAnswerForm, StopForm } from '@/modules/access/reset-forms'
 import { getTranslations } from 'next-intl/server'
 import { AnswerForm, ObjectForm, SetupCodeForm, WithdrawForm } from './request-forms'
 
 export default async function RequestsPage() {
   await requireUser()
-  const requests = await openRequests()
+  const all = await openRequests()
+  // A reset has lines of its own: one for each person, and one about the user.
+  const requests = all.filter(({ kind }) => kind !== 'sign_in_reset')
+  const resets = await resetsToAnswer()
+  const isReset = all.some(({ kind, role }) => kind === 'sign_in_reset' && role === 'subject')
   const added = await newUsers()
   const t = await getTranslations('people')
+  const account = await getTranslations('account')
 
   const sentence = ({ kind, role, proposer, person, username, household }: OpenRequest) => {
     const key = kind === 'household_join' && role === 'proposer' ? 'household_join_own' : kind
@@ -30,9 +37,13 @@ export default async function RequestsPage() {
     return t(anybodyAsked ? 'requests.unanswered' : 'requests.nobodyAsked', { date: until })
   }
 
-  const list = (role: OpenRequest['role'], button: (request: OpenRequest, about: string) => React.ReactNode) => {
+  const list = (
+    role: OpenRequest['role'],
+    button: (request: OpenRequest, about: string) => React.ReactNode,
+    hasReset = false
+  ) => {
     const own = requests.filter((request) => request.role === role)
-    if (own.length === 0) return <Text className="mt-2">{t('requests.none')}</Text>
+    if (own.length === 0) return hasReset ? null : <Text className="mt-2">{t('requests.none')}</Text>
     return (
       <ul className="mt-4 max-w-xl space-y-6">
         {own.map((request) => (
@@ -57,13 +68,40 @@ export default async function RequestsPage() {
       <div className="mt-8 space-y-10">
         <section aria-label={t('requests.waiting')}>
           <Subheading>{t('requests.waiting')}</Subheading>
-          {list('asked', ({ id }, about) => (
-            <AnswerForm id={id} about={about} />
-          ))}
+          {resets.length > 0 && (
+            <ul className="mt-4 max-w-xl space-y-6">
+              {resets.map(({ user, person, username }) => {
+                const about = account('resetRequest', { person, username })
+                return (
+                  <li key={user} className="space-y-2">
+                    <Text>
+                      <Strong>{about}</Strong>
+                    </Text>
+                    <ResetAnswerForm user={user} about={about} />
+                  </li>
+                )
+              })}
+            </ul>
+          )}
+          {list(
+            'asked',
+            ({ id }, about) => (
+              <AnswerForm id={id} about={about} />
+            ),
+            resets.length > 0
+          )}
         </section>
 
         <section aria-label={t('requests.aboutYou')}>
           <Subheading>{t('requests.aboutYou')}</Subheading>
+          {isReset && (
+            <div className="mt-4 max-w-xl space-y-2">
+              <Text>
+                <Strong>{account('reset.aboutYou')}</Strong>
+              </Text>
+              <StopForm about={account('reset.aboutYou')} />
+            </div>
+          )}
           {list(
             'subject',
             ({ id, kind, objected, anybodyAsked }, about) =>
@@ -73,7 +111,8 @@ export default async function RequestsPage() {
                   <Text>{t(anybodyAsked ? 'requests.objectHint' : 'requests.objectAlone')}</Text>
                   <ObjectForm id={id} about={about} />
                 </>
-              )
+              ),
+            isReset
           )}
         </section>
 
`````

Patch `src/app/(auth)/sign-in/page.tsx`:

`````diff
diff --git a/src/app/(auth)/sign-in/page.tsx b/src/app/(auth)/sign-in/page.tsx
index a57a8d8..46308ab 100644
--- a/src/app/(auth)/sign-in/page.tsx
+++ b/src/app/(auth)/sign-in/page.tsx
@@ -8,11 +8,15 @@ import { redirect } from 'next/navigation'
 export default async function SignInPage() {
   if (await currentUser()) redirect('/')
   const t = await getTranslations('access.signIn')
+  const account = await getTranslations('account')
 
   return (
     <div className="space-y-8">
       <Heading>{t('title')}</Heading>
       <SignInForm />
+      <Text>
+        <TextLink href="/sign-in/reset">{account('reset.link')}</TextLink>
+      </Text>
       <Text>
         <TextLink href="/sign-in/setup">{t('firstTime')}</TextLink>
       </Text>
`````

File `src/app/(auth)/sign-in/reset/page.tsx`:

`````tsx
import { Heading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { freshKey } from '@/modules/access/credentials'
import { deviceReset, type DeviceReset } from '@/modules/access/reset'
import { AskForm, FinishForm, StartAgainForm } from '@/modules/access/reset-forms'
import { getFormatter, getTranslations } from 'next-intl/server'

/** For somebody who cannot sign in, and for a user who still is signed in on this device, so nobody is sent away. */
export default async function ResetPage() {
  const reset = await deviceReset()
  const t = await getTranslations('account.reset')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      {reset.state === 'none' ? (
        <AskForm />
      ) : reset.state === 'usable' ? (
        <FinishForm username={reset.username} start={await freshKey(reset.username)} />
      ) : (
        <>
          <Text>{await textOf(reset)}</Text>
          <StartAgainForm />
        </>
      )}
    </div>
  )
}

async function textOf(reset: Exclude<DeviceReset, { state: 'none' | 'usable' }>) {
  const t = await getTranslations('account.reset')
  switch (reset.state) {
    case 'open':
      return t('tell', { code: reset.code })
    case 'waits':
      return t('wait', { date: await timeOf(reset.from) })
    case 'refused':
      return t('refused', { date: await timeOf(reset.from) })
    default:
      return t(reset.state)
  }
}

/** In the zone set for the server, named as the setting has it: `timeZoneName` gives an offset in some languages. */
async function timeOf(time: Date) {
  const timeZone = process.env.TZ || 'UTC'
  const format = await getFormatter()
  return `${format.dateTime(time, { dateStyle: 'long', timeStyle: 'short', timeZone })} (${timeZone})`
}
`````

File `src/modules/access/reset-forms.tsx`:

`````tsx
'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { PeopleAnswerText, usePeopleForm, type PeopleAction } from './people-form'
import { approveReset, askReset, finishReset, refuseReset, startAgain, stopReset } from './reset-actions'
import { SetupLastStep, type NewKey } from './setup-form'

export function AskForm() {
  const t = useTranslations('account.reset')
  const texts = useTranslations('account')
  const access = useTranslations('access.signIn')
  const [answer, submit, pending] = useActionState(askReset, null)

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{access('username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <FormError text={answer ? texts(answer.error) : undefined} />
      <PendingButton className="w-full" pending={pending}>
        {t('ask')}
      </PendingButton>
    </form>
  )
}

export function StartAgainForm() {
  const t = useTranslations('account.reset')
  const [, submit, pending] = useActionState(startAgain, undefined)

  return (
    <form action={submit}>
      <PendingButton outline pending={pending}>
        {t('again')}
      </PendingButton>
    </form>
  )
}

export function FinishForm({ username, start }: { username: string; start: NewKey }) {
  const t = useTranslations('account.reset')
  const setup = useTranslations('access.setup')
  const [answer, submit, pending] = useActionState(finishReset, null)
  const error = answer ? (answer.error === 'ended' ? t('ended') : setup(answer.error)) : undefined
  return <SetupLastStep action={submit} pending={pending} hidden={{ username }} start={start} error={error} />
}

const answerReset: PeopleAction = (previous, form) =>
  form.get('answer') === 'refuse' ? refuseReset(previous, form) : approveReset(previous, form)

/** For one of the people asked: the code they were told, or a refusal, which needs none. */
export function ResetAnswerForm({ user, about }: { user: string; about: string }) {
  const t = useTranslations('account.reset')
  const people = useTranslations('people.requests')
  const { answer, typed, submit, pending } = usePeopleForm(answerReset)
  const isWrong = answer?.ok === false && answer.error === 'reset.codeWrong'

  return (
    <form action={submit} aria-label={about} className="space-y-4">
      <input type="hidden" name="user" value={user} />
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" defaultValue={typed.code} autoComplete="off" autoCapitalize="characters" required />
      </Field>
      <div className="flex gap-2">
        <PendingButton name="answer" value="approve" pending={pending}>
          {people('approve')}
        </PendingButton>
        <PendingButton name="answer" value="refuse" outline formNoValidate pending={pending}>
          {people('refuse')}
        </PendingButton>
      </div>
      {isWrong ? <FormError text={t('codeWrong')} /> : <PeopleAnswerText answer={answer} />}
    </form>
  )
}

export function StopForm({ about }: { about: string }) {
  const t = useTranslations('account.reset')
  const { answer, submit, pending } = usePeopleForm(stopReset)

  return (
    <form action={submit} aria-label={about} className="space-y-2">
      <PendingButton pending={pending}>{t('stop')}</PendingButton>
      <PeopleAnswerText answer={answer} />
    </form>
  )
}
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, and `npm test -- src/modules/access/reset-pages.test.tsx src/modules/access/people-pages.test.tsx 'src/app/(app)/pages.test.ts' src/i18n`.

Expected: all pass.

Then one after the other, because both write `.next`: `npm run test:e2e`, and `DATABASE_URL=postgres://nowhere.invalid/treasury npm run build`, which must pass without a database.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: the pages to ask for a reset, to approve one and to stop it (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `notices.tsx` count the resets of `requests` too (drop the condition on `kind` in `others`): `a person asked sees one line …` fails.
- In `notices.tsx` move the red bar about the reset below the one about being switched off: `the person it is about …` fails.
- In the page of requests use `all` in place of `requests` inside `list`: `a person asked sees one line …` fails, or the page throws for the missing text under `kinds`; quote which.
- In the reset page leave the zone's name out: `after one approval …` fails.
- In the page of requests pass `false` for `isReset` to `list`: `about the user nothing else is said …` fails.

## Sweep

The items of amendment 4 (v16 of the spec), from review #1 at 10028a5. The code was run before it was written here: the tests under `src/modules/access`, every browser test, types and lint passed.

### Task 6: The rare cases of the reset, and tests for the sign-in and the command

**Files:**
- Test: `scripts/admin.test.ts`
- Modify: `src/modules/access/attempts.ts`
- Modify: `src/modules/access/people-data.ts`
- Test: `src/modules/access/reset.test.ts`
- Modify: `src/modules/access/reset.ts`
- Test: `src/modules/access/sign-in.test.ts`

**Interfaces:**
- Depends: 5
- Model: standard
- Consumes: `deviceReset`, `startAgain`, `resetsToAnswer`, `isAlive` and `ageResets` from Tasks 4 and 5's branch, as they are.
- Produces: nothing another task uses.

- [ ] **Step 1: Take the tests, and see them fail**

Run in the worktree: `python3 <take.py> <brief> 'scripts/admin.test.ts' 'src/modules/access/reset.test.ts' 'src/modules/access/sign-in.test.ts'`

Patch `scripts/admin.test.ts`:

`````diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index 0554ce9..e8f0b2f 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -219,11 +219,14 @@ test.each<[string, Stored[]]>([
   expect(await events()).toEqual([])
 })
 
-test('an approval by somebody who was switched off since does not stand in the way of a reset', async () => {
+test.each([
+  ['was switched off since', { switched_off_at: new Date() }],
+  ['has no password any more', { password_hash: null }],
+])('an approval by somebody who %s does not stand in the way of a reset', async (_, changes) => {
   await threeUsers()
   await addRequest({ approved: siti, daysAgo: 15 })
   expect(await resetBudi()).toBe(1)
-  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
+  await db.updateTable('users').set(changes).where('id', '=', siti).execute()
   expect(await resetBudi()).toBe(0)
 })
 
`````

Patch `src/modules/access/reset.test.ts`:

`````diff
diff --git a/src/modules/access/reset.test.ts b/src/modules/access/reset.test.ts
index 9262af8..e999767 100644
--- a/src/modules/access/reset.test.ts
+++ b/src/modules/access/reset.test.ts
@@ -393,6 +393,40 @@ test("a refusal passes over one that somebody else's answer closes at that momen
   expect(await refusing.answer).toEqual(refused('requests.closed'))
 })
 
+test('a refusal passes over one that the same person approves at that moment, and refuses the next', async () => {
+  // A third person, so that one approval does not close the request.
+  await addAbleUser(household)
+  const first = await askFromNew()
+  const second = await askFromNew()
+  const { id } = await db.selectFrom('access_requests').select('id').orderBy('created_at').executeTakeFirstOrThrow()
+  const refusing = await db.transaction().execute(async (trx) => {
+    await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
+    const answer = refuse(siti)
+    await connectionsWait(1)
+    await trx
+      .updateTable('access_request_people')
+      .set({ answer: 'approve', answered_at: new Date() })
+      .where('request_id', '=', id)
+      .where('user_id', '=', siti)
+      .execute()
+    return { answer }
+  })
+  expect(await refusing.answer).toEqual(ok)
+  expect(await stateOn(first)).toBe('open')
+  expect(await stateOn(second)).toBe('refused')
+})
+
+test.each([
+  ['switched off', () => db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()],
+  ['deleted', () => db.deleteFrom('users').where('id', '=', budi).execute()],
+])('nobody is asked to approve a user who was %s', async (_, change) => {
+  const joko = await addAbleUser(household)
+  await askFromNew()
+  expect(await lines(joko)).toEqual([budi])
+  await change()
+  expect(await lines(joko)).toEqual([])
+})
+
 test('after the right code the line is gone, also for an older request; a newer one brings it back', async () => {
   const joko = await addAbleUser(household)
   const older = await askFromNew()
@@ -551,14 +585,15 @@ test('sent twice at once, one gets through', async () => {
 test.each([
   ['stopped', () => db.updateTable('access_resets').set({ ended_at: new Date() }).execute()],
   ['switched off', () => db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()],
-])('%s while the password is hashed, it changes nothing', async (_, change) => {
+  ['deleted', () => db.deleteFrom('users').where('id', '=', budi).execute()],
+])('%s while the password is hashed, it changes nothing', async (what, change) => {
   const device = await usableOne()
   vi.mocked(hashPassword).mockImplementationOnce(async () => {
     await change()
     return 'new'
   })
   expect(await finish(device)).toEqual(refused('ended'))
-  expect((await userRow()).password_hash).toBe('set')
+  if (what !== 'deleted') expect((await userRow()).password_hash).toBe('set')
   expect(await db.selectFrom('sessions').selectAll().where('user_id', '=', budi).execute()).toEqual([])
 })
 
@@ -580,6 +615,29 @@ test('an approval and a stop at the same moment do not block each other, and the
   expect(await events('reset_stopped')).toHaveLength(1)
 })
 
+test.each([
+  ['the approval', 'done', 'waits', ok],
+  ['starting again', 'withdrawn', 'ended', refused('requests.closed')],
+])(
+  'of an approval and starting again at the same moment the first one holds: %s',
+  async (first, end, state, answer) => {
+    const device = await askFromNew()
+    const acts = [() => approve(siti, device.code), () => (on(device), startAgain())]
+    if (first === 'starting again') acts.reverse()
+    const both = await db.transaction().execute(async (trx) => {
+      await trx.selectFrom('access_requests').select('id').forUpdate().execute()
+      const one = acts[0]()
+      await connectionsWait(1)
+      const two = acts[1]()
+      await connectionsWait(2)
+      return { all: Promise.all([one, two]) }
+    })
+    expect(await both.all).toContainEqual(answer)
+    expect(await outcomes()).toEqual([end])
+    expect(await stateOn(device)).toBe(state)
+  }
+)
+
 test('the user stops it while it is open, after an approval, and after it ended without one', async () => {
   const open = await askFromNew()
   expect(await isWarned()).toBe(true)
`````

Patch `src/modules/access/sign-in.test.ts`:

`````diff
diff --git a/src/modules/access/sign-in.test.ts b/src/modules/access/sign-in.test.ts
index e64d609..ff37750 100644
--- a/src/modules/access/sign-in.test.ts
+++ b/src/modules/access/sign-in.test.ts
@@ -101,12 +101,12 @@ test('a reset while the password is checked leaves no session', async () => {
   expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
 })
 
-test('a new authenticator while the password is checked leaves no session', async () => {
+test.each([
+  ['password', () => ({ password_hash: 'another' })],
+  ['authenticator', () => ({ totp_secret: seal(newKey()) })],
+])('a new %s while the password is checked leaves no session', async (_, changes) => {
   vi.mocked(isPassword).mockImplementationOnce(async () => {
-    await db
-      .updateTable('users')
-      .set({ totp_secret: seal(newKey()) })
-      .execute()
+    await db.updateTable('users').set(changes()).execute()
     return true
   })
   expect(await attempt()).toEqual(answer('failed'))
`````

Run: `npm test -- src/modules/access/reset.test.ts src/modules/access/sign-in.test.ts scripts/admin.test.ts`

Expected: four fail, each on its own assertion or, for `finish`, with `no result`: `a refusal passes over one that the same person approves at that moment …`, `nobody is asked to approve a user who was switched off`, `… was deleted`, and `deleted while the password is hashed …`. The others pass already: they are the tests that were missing.

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief> 'src/modules/access/attempts.ts' 'src/modules/access/people-data.ts' 'src/modules/access/reset.ts'`

Patch `src/modules/access/attempts.ts`:

`````diff
diff --git a/src/modules/access/attempts.ts b/src/modules/access/attempts.ts
index b100b50..04aad28 100644
--- a/src/modules/access/attempts.ts
+++ b/src/modules/access/attempts.ts
@@ -45,11 +45,11 @@ export async function useCode(trx: Transaction<DB>, user: User, step: number, ad
     .updateTable('users')
     .set({ totp_last_step: step })
     .where('id', '=', user.id)
-    // A reset in the meantime took this password away.
+    // While the password was checked, a reset or a change of the password can have replaced it,
     .where('password_hash', '=', user.password_hash)
-    // A change of the authenticator made this code one of the old one.
+    // a new authenticator can have taken the place of the one this code is from,
     .where('totp_secret', '=', user.totp_secret)
-    // So did being switched off, which can happen while the password is checked.
+    // and the user can have been switched off.
     .where('switched_off_at', 'is', null)
     .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
     .executeTakeFirst()
`````

Patch `src/modules/access/people-data.ts`:

`````diff
diff --git a/src/modules/access/people-data.ts b/src/modules/access/people-data.ts
index 65688f3..3baa80d 100644
--- a/src/modules/access/people-data.ts
+++ b/src/modules/access/people-data.ts
@@ -27,6 +27,10 @@ export async function resetsToAnswer() {
   const rows = await db
     .selectFrom('access_requests')
     .innerJoin('access_request_people as mine', 'mine.request_id', 'access_requests.id')
+    // Without a user who is switched off or gone: an approval would be for nothing.
+    .innerJoin('users as subject', (join) =>
+      join.onRef('subject.id', '=', 'subject_user_id').on('subject.switched_off_at', 'is', null)
+    )
     .distinctOn('subject_user_id')
     .select(['subject_user_id', 'detail'])
     .where('kind', '=', 'sign_in_reset')
`````

Patch `src/modules/access/reset.ts`:

`````diff
diff --git a/src/modules/access/reset.ts b/src/modules/access/reset.ts
index 64897bb..eff9132 100644
--- a/src/modules/access/reset.ts
+++ b/src/modules/access/reset.ts
@@ -3,7 +3,7 @@ import { sql } from 'kysely'
 import { cookies, headers } from 'next/headers'
 import { createHash, randomBytes } from 'node:crypto'
 import 'server-only'
-import { requireUser } from './check'
+import { AccessDenied, requireUser } from './check'
 import { readNewKey, readNewPassword, setCredentials } from './credentials'
 import { writeEvent } from './events'
 import { hashPassword } from './password'
@@ -60,9 +60,12 @@ async function setResetCookie(token: string, maxAge: number) {
   ;(await cookies()).set(RESET_COOKIE, token, options)
 }
 
-/** Whoever changes the resets of a user locks the user's row first, so two changes are taken one after the other. */
+/**
+ * To stop or to finish, the user's row is locked first, as asking does, so two of these are taken one after the other. An
+ * answer and starting again lock only their own request: it is closed once.
+ */
 const lockUser = (trx: Trx, id: string) =>
-  trx.selectFrom('users').select(['id', 'locale']).where('id', '=', id).forNoKeyUpdate().executeTakeFirstOrThrow()
+  trx.selectFrom('users').select(['id', 'locale']).where('id', '=', id).forNoKeyUpdate().executeTakeFirst()
 
 /** Closes the open request that this device made, about the given user or about anybody. */
 async function withdrawOwn(trx: Trx, token: string, subject?: string) {
@@ -225,8 +228,9 @@ export async function refuse(subject: string) {
       await answer(id, 'refuse', true)
       refused++
     } catch (error) {
-      // Somebody else's answer closed this one meanwhile.
-      if (!(error instanceof Refusal && error.key === 'requests.closed')) throw error
+      // Meanwhile somebody else's answer closed this one, or the user answered it in another window.
+      const isAnswered = error instanceof AccessDenied || (error instanceof Refusal && error.key === 'requests.closed')
+      if (!isAnswered) throw error
     }
   }
   if (refused === 0) throw new Refusal('requests.closed')
@@ -278,10 +282,11 @@ export async function finish(form: FormData) {
   // Before the transaction, so nothing is hashed while a row is locked.
   const password_hash = await hashPassword(password.password)
   const done = await db.transaction().execute(async (trx) => {
-    const { id, locale } = await lockUser(trx, found.user)
+    const user = await lockUser(trx, found.user)
     // Again, under the lock: of two sent at once the second finds it used, and it may have been stopped.
     const reset = await usable(trx, token).forUpdate('access_resets').executeTakeFirst()
-    if (!reset) return null
+    if (!user || !reset) return null
+    const { id, locale } = user
     const session = await setCredentials(id, password_hash, authenticator.key, authenticator.step, trx)
     await writeEvent(trx, { kind: 'reset_used', actor: id, subject: id, detail: { request: reset.request } })
     return { session, locale }
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint src scripts`, `npx prettier --check src scripts`, `npm test -- src/modules/access scripts/admin.test.ts`.

Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "fix: the rare cases of the reset from review 1 (#15)"
```

- [ ] **Step 5: Prove the tests**

- In `attempts.ts` drop the `where` on `password_hash`: `a new password while the password is checked …` fails.
- In `attempts.ts` drop the `where` on `totp_secret`: `a new authenticator while …` fails.
- In `scripts/admin.ts` drop `users.password_hash is not null`: `an approval by somebody who has no password any more …` fails.
- In `requests.ts`, in `closeOpen`, drop the `where` on `closed_at`: `of an approval and starting again at the same moment the first one holds: the approval` fails.
- In `requests.ts`, in `change`, drop the line that throws `requests.closed`: the same test fails for `starting again`.
- In `reset.ts`, in `refuse`, drop `error instanceof AccessDenied ||`: `a refusal passes over one that the same person approves …` fails.
- In `people-data.ts` drop `.on('subject.switched_off_at', 'is', null)`: `nobody is asked to approve a user who was switched off` fails, and the one for `deleted` passes.

### Task 7: The forms

**Files:**
- Modify: `src/app/(app)/account/page.tsx`
- Modify: `src/modules/access/account-forms.tsx`
- Modify: `src/modules/access/reset-forms.tsx`
- Test: `src/modules/access/reset-pages.test.tsx`
- Modify: `src/modules/access/setup-form.tsx`
- Test: `tests/e2e/reset.spec.ts`

**Interfaces:**
- Depends: 5
- Model: standard
- Consumes: `SetupLastStep`, `NewKeyFields` and `NewKey` from `setup-form.tsx`, `StartAgainForm`, and the texts of the namespace `account`, as they are.
- Produces: `NewKeyFields({ start, autoComplete? })`, with `one-time-code` when it is not given.

- [ ] **Step 1: Take the tests, and see them fail**

Run in the worktree: `python3 <take.py> <brief> 'src/modules/access/reset-pages.test.tsx' 'tests/e2e/reset.spec.ts'`

Patch `src/modules/access/reset-pages.test.tsx`:

`````diff
diff --git a/src/modules/access/reset-pages.test.tsx b/src/modules/access/reset-pages.test.tsx
index 5d7d406..1af256c 100644
--- a/src/modules/access/reset-pages.test.tsx
+++ b/src/modules/access/reset-pages.test.tsx
@@ -200,6 +200,11 @@ test('the account page has both forms and the way to a reset, for the signed-in
   expect(page.match(/name="currentPassword"/g)).toHaveLength(2)
   expect(page.match(/name="currentCode"/g)).toHaveLength(2)
   expect(page.match(/name="key"/g)).toHaveLength(1)
+  // Only the form has the name: a section with the same one would be announced twice.
+  expect(page.match(/aria-label="[^"]*"/g)).toEqual([
+    'aria-label="Change the password"',
+    'aria-label="Change the authenticator"',
+  ])
   expect(page).toContain('href="/sign-in/reset"')
   newBrowser()
   await expect(AccountPage()).rejects.toThrow('redirect to /sign-in')
`````

Patch `tests/e2e/reset.spec.ts`:

`````diff
diff --git a/tests/e2e/reset.spec.ts b/tests/e2e/reset.spec.ts
index e931b25..8330049 100644
--- a/tests/e2e/reset.spec.ts
+++ b/tests/e2e/reset.spec.ts
@@ -76,6 +76,11 @@ test('a user gets back in with the approval of another one, after the days of wa
   )
   await locked.reload()
   const key = await locked.locator('input[name=key]').inputValue()
+  // The page is rendered again in the other language, with the key that was scanned.
+  await locked.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
+  await expect(button(locked, 'Finish')).toBeVisible()
+  await expect(locked.locator('input[name=key]')).toHaveValue(key)
+  await locked.getByRole('combobox', { name: 'Language' }).selectOption({ label: 'Bahasa Indonesia' })
   const password = randomBytes(12).toString('base64url')
   const fill = async (typed: string) => {
     await locked.locator('input[name=password]').fill(password)
@@ -123,6 +128,59 @@ test('a user who did not ask stops it with one click, and a refusal needs no cod
   await expect(stranger.getByText('Ada yang menolak permintaan ini.')).toBeVisible()
 })
 
+test('the form to ask says when nobody can approve, and when too many have asked', async ({ page, browser }) => {
+  const budi = await createUser()
+  await setUpAndSignIn(page, budi)
+  const locked = await (await browser.newContext()).newPage()
+  const send = async () => {
+    await locked.goto('/sign-in/reset')
+    await locked.getByLabel('Nama pengguna').fill(budi.username)
+    await button(locked, 'Minta').click()
+  }
+  await send()
+  await expect(locked.getByText('Tidak ada orang yang dapat menyetujui.')).toBeVisible()
+
+  const theirs = await (await browser.newContext()).newPage()
+  await setUpAndSignIn(theirs, await createUser({ household: budi.household }))
+  await query(
+    `insert into access_requests (kind, subject_user_id)
+       select 'sign_in_reset', id from users, generate_series(1, 10) where username = $1`,
+    [budi.username]
+  )
+  await send()
+  await expect(locked.getByText('Terlalu banyak permintaan untuk nama ini.')).toBeVisible()
+})
+
+test('a reset that ends while its last form is open says so and lets the person start again', async ({
+  page,
+  browser,
+}) => {
+  const budi = await createUser()
+  await setUpAndSignIn(page, budi)
+  await setUpAndSignIn(await (await browser.newContext()).newPage(), await createUser({ household: budi.household }))
+  const locked = await (await browser.newContext()).newPage()
+  await ask(locked, budi.username)
+  const theReset = `request_id in
+    (select access_requests.id from access_requests join users on users.id = subject_user_id where username = $1)`
+  await query(
+    `with closed as (update access_requests set outcome = 'done', closed_at = now()
+       where subject_user_id = (select id from users where username = $1))
+     update access_resets set usable_from = now() where ${theReset}`,
+    [budi.username]
+  )
+  await locked.reload()
+  const key = await locked.locator('input[name=key]').inputValue()
+  await query(`update access_resets set ended_at = now() where ${theReset}`, [budi.username])
+  await locked.locator('input[name=password]').fill('another long example')
+  await locked.locator('input[name=repeatPassword]').fill('another long example')
+  await locked.locator('input[name=code]').fill(codeAt(fromBase32(key)!, stepAt()))
+  await button(locked, 'Selesai').click()
+  await expect(locked.getByText('Permintaan ini sudah berakhir.')).toBeVisible()
+  await expect(locked.locator('input[name=key]')).toHaveCount(0)
+  await button(locked, 'Mulai lagi').click()
+  await expect(locked.getByLabel('Nama pengguna')).toBeVisible()
+})
+
 test('a signed-in user changes their password and their authenticator', async ({ page }) => {
   const user = await createUser()
   const old = await setUpAndSignIn(page, user)
@@ -140,6 +198,7 @@ test('a signed-in user changes their password and their authenticator', async ({
 
   const other = page.getByRole('form', { name: 'Ganti autentikator' })
   const key = await other.locator('input[name=key]').inputValue()
+  await expect(other.locator('[autocomplete=one-time-code]')).toHaveCount(1)
   const send = async (present: string) => {
     await other.getByLabel('Kata sandi sekarang').fill(password)
     await other.getByLabel('Kode autentikator sekarang').fill(present)
`````

Run: `npm test -- src/modules/access/reset-pages.test.tsx`, then `npm run test:e2e -- reset.spec.ts`

Expected: the test of the account page fails on the list of labels; in the browser `a user gets back in …` fails on the key after the change of the language, `a reset that ends while its last form is open …` on the field that is still there, and `a signed-in user changes …` on the count of `one-time-code`. `the form to ask says …` passes already: it is a test that was missing.

- [ ] **Step 2: Take the code**

Run: `python3 <take.py> <brief> 'src/app/(app)/account/page.tsx' 'src/modules/access/account-forms.tsx' 'src/modules/access/reset-forms.tsx' 'src/modules/access/setup-form.tsx'`

Patch `src/app/(app)/account/page.tsx`:

`````diff
diff --git a/src/app/(app)/account/page.tsx b/src/app/(app)/account/page.tsx
index bb5179d..4513cdb 100644
--- a/src/app/(app)/account/page.tsx
+++ b/src/app/(app)/account/page.tsx
@@ -14,11 +14,11 @@ export default async function AccountPage() {
     <>
       <PageHeader title={t('title')} />
       <div className="mt-8 space-y-10">
-        <section aria-label={t('changePassword')}>
+        <section>
           <Subheading>{t('changePassword')}</Subheading>
           <PasswordForm username={user.username} />
         </section>
-        <section aria-label={t('changeAuthenticator')}>
+        <section>
           <Subheading>{t('changeAuthenticator')}</Subheading>
           <AuthenticatorForm username={user.username} start={await freshKey(user.username)} />
         </section>
`````

Patch `src/modules/access/account-forms.tsx`:

`````diff
diff --git a/src/modules/access/account-forms.tsx b/src/modules/access/account-forms.tsx
index a600c4d..cf6bb6d 100644
--- a/src/modules/access/account-forms.tsx
+++ b/src/modules/access/account-forms.tsx
@@ -23,7 +23,8 @@ export function AuthenticatorForm({ username, start }: { username: string; start
   const t = useTranslations('account.account')
   return (
     <AccountForm title={t('changeAuthenticator')} action={changeAuthenticator} username={username}>
-      <NewKeyFields start={start} />
+      {/* A password manager fills in the present code, in its own field. */}
+      <NewKeyFields start={start} autoComplete="off" />
     </AccountForm>
   )
 }
`````

Patch `src/modules/access/reset-forms.tsx`:

`````diff
diff --git a/src/modules/access/reset-forms.tsx b/src/modules/access/reset-forms.tsx
index 5a08f28..eed0bfa 100644
--- a/src/modules/access/reset-forms.tsx
+++ b/src/modules/access/reset-forms.tsx
@@ -47,7 +47,14 @@ export function FinishForm({ username, start }: { username: string; start: NewKe
   const t = useTranslations('account.reset')
   const setup = useTranslations('access.setup')
   const [answer, submit, pending] = useActionState(finishReset, null)
-  const error = answer ? (answer.error === 'ended' ? t('ended') : setup(answer.error)) : undefined
+  if (answer?.error === 'ended')
+    return (
+      <>
+        <FormError text={t('ended')} />
+        <StartAgainForm />
+      </>
+    )
+  const error = answer ? setup(answer.error) : undefined
   return <SetupLastStep action={submit} pending={pending} hidden={{ username }} start={start} error={error} />
 }
 
`````

Patch `src/modules/access/setup-form.tsx`:

`````diff
diff --git a/src/modules/access/setup-form.tsx b/src/modules/access/setup-form.tsx
index bb87cc9..f1fdb9a 100644
--- a/src/modules/access/setup-form.tsx
+++ b/src/modules/access/setup-form.tsx
@@ -6,7 +6,7 @@ import { Code, Text } from '@/components/catalyst/text'
 import { FormError } from '@/components/ui/form-error'
 import { PendingButton } from '@/components/ui/pending-button'
 import { useTranslations } from 'next-intl'
-import { useActionState } from 'react'
+import { useActionState, useState } from 'react'
 import { finishSetup, startSetup, type SetupStart } from './sign-in'
 
 export function SetupForm() {
@@ -95,22 +95,24 @@ export function NewPasswordFields() {
 export type NewKey = { key: string; qr: string }
 
 /** The key to take over into the authenticator app, and a code from there. */
-export function NewKeyFields({ start }: { start: NewKey }) {
+export function NewKeyFields({ start, autoComplete = 'one-time-code' }: { start: NewKey; autoComplete?: string }) {
   const t = useTranslations('access.setup')
+  // The first one stays: the page makes another when it is rendered again, as after a change of the language.
+  const [{ key, qr }] = useState(start)
   return (
     <>
-      <input type="hidden" name="key" value={start.key} />
+      <input type="hidden" name="key" value={key} />
       <div className="space-y-4">
         <Text>{t('scan')}</Text>
         {/* The text beside it says the same as the image. */}
-        <img src={start.qr} alt="" className="rounded-lg" />
+        <img src={qr} alt="" className="rounded-lg" />
         <Text>
-          {t('key')}: <Code className="break-all">{start.key}</Code>
+          {t('key')}: <Code className="break-all">{key}</Code>
         </Text>
       </div>
       <Field>
         <Label>{t('confirmCode')}</Label>
-        <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
+        <Input name="code" inputMode="numeric" autoComplete={autoComplete} required />
       </Field>
     </>
   )
`````

- [ ] **Step 3: Run**

Run, at the same time: `npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`, `npm test -- src/modules/access/reset-pages.test.tsx src/modules/access/account.test.ts`. Then `npm run test:e2e`.

Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "fix: the forms of the reset and the account from review 1 (#15)"
```

- [ ] **Step 5: Prove the tests**

- The four failures of Step 1 are the proof; quote them. For `the form to ask says …`: in `reset-forms.tsx` leave `error` out of `AskForm`'s `FormError` (`text={undefined}`): it fails. Run it with `npm run test:e2e -- reset.spec.ts -g 'the form to ask says'`.
