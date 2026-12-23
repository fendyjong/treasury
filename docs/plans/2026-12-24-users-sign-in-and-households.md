# Users, sign-in and households: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users sign in with a password and an authenticator code, each belongs to a household that keeps taxpayer records, and every page and action asks one permission check.

**Architecture:** One migration adds the tables. `src/modules/access/` holds the rules as plain modules, the session, the permission check (`check.ts` asks `decide.ts`) and the server actions. Pages under the sidebar call `requireUser`; a Next.js proxy only renews the cookie. The administrator's command is a Node script that shares the rule modules.

**Tech Stack:** Next.js 16, React 19, next-intl, Kysely, pg, Postgres 19, Node's `crypto`, `qrcode`, Vitest, Playwright.

**Spec:** https://github.com/fendyjong/treasury/issues/11#issuecomment-8001126162 (version 9; Amendment 1 brings #25 along, Amendment 3 is the sweep)

## Global Constraints

- Spec check: 1 mismatches the code settles, 0 decisions, at b617150
- Spec mismatch: the spec says `npm run admin` runs `node scripts/admin.ts`; the code has a `package.json` without a `type` (`package.json:1`), so Node prints a warning about it on every run of a `.ts` file, and `"type": "module"` would break `next.config.ts`, which uses `__dirname` (`next.config.ts:6`); the plan follows the code and adds `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON`.
- The repository is public: invented examples only. No real name, figure or path of a private file in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`. No test holds a random-looking key, token or seed as a literal: it is built at run time, and the RFC's seed is written as the text `12345678901234567890`.
- Exact values: a password has 12 to 200 characters; scrypt with N = 2^17, r = 8, p = 1, a 16-byte salt and a 32-byte result, stored as `scrypt$17$8$1$<salt>$<result>` in base64; the authenticator key is 20 bytes, its codes six digits, SHA-1, 30 seconds, with the step before and after accepted and each step used once; AES-256-GCM stored as the 12-byte nonce, the 16-byte tag and the ciphertext; a setup code is 12 characters of `0123456789ABCDEFGHJKMNPQRSTVWXYZ` in three groups, valid for 7 days; a session token is 32 random bytes in base64url; codes and tokens are stored as SHA-256.
- Five attempts for one user from one address lock that user there for 15 minutes; an attempt is counted before anything is checked. The address is the last entry of `x-forwarded-for`, else `unknown`.
- A device stays signed in while it is used once in 30 days, kept in `sessions.last_used_at`. The cookie `session` is `HttpOnly`, `SameSite=Lax`, `Path=/`, 400 days, `Secure` when `x-forwarded-proto` is `https`.
- A refusal at sign-in never says which part was wrong. `access_events.detail` never holds a password, a code, a key, a token or anything typed into a sign-in or setup form.
- `src/modules/access/check.ts` exports exactly what the spec's §6 lists, with those names and types. `can` throws on an undeclared action and on a resource of the wrong form before it asks anything else.
- `totp.ts`, `setup-code.ts`, `username.ts` and `countries.ts` import nothing but Node's own modules and each other, not `server-only`, and hold only TypeScript that can be erased (no `enum`, no parameter properties).
- A function in a file that starts with `'use server'` is an endpoint. So `households.ts`, which also reads data, marks its two actions one by one, and the page hands them to the forms.
- No REST or JSON endpoint, no route file. No component holds a literal screen text. Keep it simple, and use the components in `src/components/`.
- No DOM library and nothing new in `vitest.config.mts`. The one new library is `qrcode` 1.5.4, with `@types/qrcode` 1.5.6 for development.
- A database test empties the tables with `resetDatabase()` in `beforeEach`. `src/db/client.test.ts` writes to no table and needs none.
- The files under `docs/circuit/` are not edited: they already say what this plan builds. The one line of Task 11 is the exception.
- `SECRET_KEY` is in the settings file already. Nobody edits that file.
- Nobody weakens, excludes or lowers a security check. A finding stops that part of the race and goes to the owner.

**How a task gives its code:** a line ``File `<path>`:`` is followed by the file's full content, and a line ``Patch `<path>`:`` by a diff for `git apply`. Take them over with the script the dispatch names (`python3 <take.py> <brief> [path...]`), not by retyping. The code was run as a whole before the plan was written: lint, types, every test and the browser tests passed.

**How a task proves its tests:** the code comes finished, so a test that passes proves nothing yet. Each task lists breaks: make one, run the named test file, see the named test fail on its own assertion, put the file back with `git checkout -- <file>` (commit first), and quote each failure in the report. After the last one `git status --short` is empty.

**While a lap runs:** the machine is under heavy load. Run only the commands a task names, one at a time, with a timeout of ten minutes. Nobody runs `npm run check` or `npm run test:e2e` unless the task says so.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2, 3 | the schema, the shared client and the pure rules; disjoint files, none depends on another |
| 2 | 4, 5 | both use the schema and the rules; disjoint files |
| 3 | 6, 7, 8 | all use the session and the check; disjoint files |
| 4 | 9 | the pages join everything; the browser tests need all of it |
| 5 | 10, 11, 12 | the sweep; disjoint files, none depends on another |

### Task 1: The tables, the settings and the screen text

**Files:**
- Create: `db/migrations/20261223220000_access_users_households.sql`
- Create: `src/db/test-reset.ts`
- Create: `src/modules/access/test-support.ts`
- Create: `messages/id/access.json`
- Create: `messages/en/access.json`
- Create: `messages/zh/access.json`
- Modify: `src/db/types.ts`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `tsconfig.json`
- Modify: `.env.example`
- Modify: `.github/workflows/ci.yml`
- Test: `src/modules/access/schema.test.ts`

**Interfaces:**
- Depends: none
- Model: standard
- Produces: the tables `households`, `users`, `sessions`, `sign_in_attempts`, `taxpayers`, `access_actions`, `access_events` and the SQL function `access_approvers(uuid)`; `resetDatabase()` from `src/db/test-reset.ts`; from `src/modules/access/test-support.ts`: `cookies`, `headers`, `redirect` (throws `redirect to <path>`), `cookieOf`, `setCookie`, `setHeaders`, `newBrowser`, `addHousehold(parentId?)`, `addUser(householdId, more?)`, `addTaxpayerOf(keeperId, householdId, name?)`, `signInAs(userId)`; the namespace `access` in three languages; the setting `SECRET_KEY` in CI; `qrcode`.

- [ ] **Step 1: Add the library**

Run: `npm install --save-exact qrcode@1.5.4 && npm install --save-exact --save-dev @types/qrcode@1.5.6`
Expected: `package.json` gains `"qrcode": "1.5.4"` under `dependencies` and `"@types/qrcode": "1.5.6"` under `devDependencies`, and nothing else in it changes. `package-lock.json` changes with it; here the lockfile is a declared file and is committed.

Run: `npm audit --omit=dev --audit-level=high`
Expected: `found 0 vulnerabilities`

- [ ] **Step 2: Take over the files**

File `db/migrations/20261223220000_access_users_households.sql`:

````sql
create table households (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  -- The household it comes from.
  parent_id uuid null references households
);

create table users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null,
  household_id uuid not null references households,
  locale text not null default 'id' check (locale in ('id', 'en', 'zh')),
  password_hash text null,
  -- Encrypted with SECRET_KEY.
  totp_secret bytea null,
  totp_last_step bigint null,
  setup_code_hash bytea null,
  setup_code_expires_at timestamptz null,
  switched_off_at timestamptz null
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  token_hash bytea not null unique,
  user_id uuid not null references users on delete cascade,
  last_used_at timestamptz not null default now()
);

create table sign_in_attempts (
  user_id uuid not null references users on delete cascade,
  address text not null,
  attempts integer not null,
  locked_until timestamptz null,
  primary key (user_id, address)
);

create table taxpayers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  household_id uuid not null references households,
  kind text not null check (kind in ('person', 'business')),
  name text not null,
  -- The user who answers for the record.
  keeper_user_id uuid not null references users,
  -- The record is its keeper's own person.
  is_self boolean not null default false,
  check (kind = 'person' or not is_self)
);

create unique index taxpayers_one_self_per_keeper on taxpayers (keeper_user_id) where is_self;

-- Every part inserts its own actions here, in its own migration.
create table access_actions (
  name text primary key check (name ~ '^[a-z]+\.[a-z]+\.[a-z]+$'),
  scope text not null default 'taxpayer' check (scope in ('taxpayer', 'household'))
);

insert into access_actions (name, scope) values
  ('access.household.view', 'household'),
  ('access.user.view', 'household'),
  ('access.taxpayer.view', 'taxpayer'),
  ('access.taxpayer.create', 'household'),
  ('access.taxpayer.edit', 'taxpayer');

-- The audit log. No foreign keys, so it outlives what it speaks of.
create table access_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  actor_user_id uuid null,
  subject_user_id uuid null,
  detail jsonb null
);

-- Every other user who could approve a step for the user `u`: switched on, setup finished, and in the household of `u`,
-- the one it comes from, one that comes from it, or one that comes from the same household as it does.
create function access_approvers(u uuid) returns setof uuid
language sql stable
as $$
  select other.id
  from users me
  join households mine on mine.id = me.household_id
  join users other on other.id <> me.id and other.switched_off_at is null and other.password_hash is not null
  join households theirs on theirs.id = other.household_id
  where me.id = u
    and (
      theirs.id = mine.id
      or theirs.id = mine.parent_id
      or theirs.parent_id = mine.id
      or theirs.parent_id = mine.parent_id
    )
$$;
````

File `src/db/test-reset.ts`:

````ts
import { sql } from 'kysely'
import { db } from './client'

/** Empties every table except the ones the migrations fill. Only for tests: call it in `beforeEach`. */
export async function resetDatabase() {
  const { rows } = await sql<{ database: string; name: string }>`
    select current_database() as database, tablename as name from pg_tables
    where schemaname = 'public' and tablename not in ('schema_migrations', 'access_actions')`.execute(db)
  if (!rows.every(({ database }) => database.startsWith('treasury_test_'))) {
    throw new Error('refusing to empty a database that the tests did not make')
  }
  await sql`truncate ${sql.join(rows.map(({ name }) => sql.table(name)))} restart identity`.execute(db)
}
````

File `src/modules/access/test-support.ts`:

````ts
// Only for tests. A test file stands this module in for Next.js:
//   vi.mock('next/headers', () => import('@/modules/access/test-support'))
//   vi.mock('next/navigation', () => import('@/modules/access/test-support'))
// and empties the browser with `newBrowser()` before each test. It must import nothing that imports next/headers.
import { db } from '@/db/client'
import type { Users } from '@/db/types'
import type { Insertable } from 'kysely'
import { createHash, randomBytes } from 'node:crypto'

type Cookie = { name: string; value: string; options?: object }

const jar = new Map<string, Cookie>()
let sent = new Headers()

/** What the browser holds. */
export const cookieOf = (name: string) => jar.get(name)
export const setCookie = (name: string, value: string) => jar.set(name, { name, value })
/** What the next requests send. */
export const setHeaders = (headers: Record<string, string>) => (sent = new Headers(headers))

export function newBrowser() {
  jar.clear()
  sent = new Headers()
}

export const headers = async () => sent
export const cookies = async () => ({
  get: cookieOf,
  set: (name: string, value: string, options: object) => jar.set(name, { name, value, options }),
  delete: (name: string) => jar.delete(name),
})

export function redirect(to: string): never {
  throw new Error(`redirect to ${to}`)
}

export async function addHousehold(parent_id: string | null = null) {
  const household = { name: 'Rumah Contoh', country: 'ID', parent_id }
  return (await db.insertInto('households').values(household).returning('id').executeTakeFirstOrThrow()).id
}

export async function addUser(household_id: string, more: Partial<Insertable<Users>> = {}) {
  const username = `user-${randomBytes(4).toString('hex')}`
  const user = { username, display_name: username, household_id, ...more }
  return (await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()).id
}

export async function addTaxpayerOf(keeper_user_id: string, household_id: string, name = 'Contoh') {
  const taxpayer = { keeper_user_id, household_id, name, kind: 'person' }
  return (await db.insertInto('taxpayers').values(taxpayer).returning('id').executeTakeFirstOrThrow()).id
}

/** Puts a session of the user into the browser. */
export async function signInAs(user_id: string) {
  const token = randomBytes(32).toString('base64url')
  const token_hash = createHash('sha256').update(token).digest()
  await db.insertInto('sessions').values({ user_id, token_hash }).execute()
  setCookie('session', token)
}
````

File `src/modules/access/schema.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { beforeEach, expect, test } from 'vitest'

beforeEach(resetDatabase)

const household = (name: string, parent_id: string | null = null) =>
  db.insertInto('households').values({ name, country: 'ID', parent_id }).returning('id').executeTakeFirstOrThrow()

const user = (username: string, household_id: string, more: { password_hash?: null; switched_off_at?: Date } = {}) =>
  db
    .insertInto('users')
    .values({ username, display_name: username, household_id, password_hash: 'set', ...more })
    .returning('id')
    .executeTakeFirstOrThrow()

test('access_approvers gives the users of the related households who can sign in', async () => {
  const a = await household('A')
  const b = await household('B', a.id)
  const c = await household('C', a.id)
  const d = await household('D', b.id)
  const unrelated = await household('Another tree')
  for (const [name, { id }] of Object.entries({ a, b, c, d, other: unrelated })) await user(`user-${name}`, id)
  await user('switched-off', a.id, { switched_off_at: new Date() })
  await user('never-set-up', a.id, { password_hash: null })

  const approvers = async (username: string) => {
    const { rows } = await sql<{ username: string }>`
      select username from users where id in (
        select access_approvers(id) from users where username = ${username}
      ) order by username`.execute(db)
    return rows.map((row) => row.username)
  }
  expect(await approvers('user-a')).toEqual(['user-b', 'user-c'])
  expect(await approvers('user-b')).toEqual(['user-a', 'user-c', 'user-d'])
  expect(await approvers('user-c')).toEqual(['user-a', 'user-b'])
  expect(await approvers('user-d')).toEqual(['user-b'])
  expect(await approvers('user-other')).toEqual([])
  expect(await approvers('never-set-up')).toEqual(['user-a', 'user-b', 'user-c'])
})

test('a user keeps one record of their own person, and a business is nobody', async () => {
  const { id: household_id } = await household('A')
  const { id: keeper_user_id } = await user('budi', household_id)
  const add = (kind: string, is_self: boolean) =>
    db.insertInto('taxpayers').values({ household_id, keeper_user_id, name: 'Contoh', kind, is_self }).execute()

  await add('person', true)
  await add('person', false)
  await expect(add('person', true)).rejects.toThrow('taxpayers_one_self_per_keeper')
  await expect(add('business', true)).rejects.toThrow('check constraint')
})

test.each(['Ab.c', 'ab', 'a'.repeat(33), 'a b c', 'abc\n'])('the user name %j is refused', async (username) => {
  const { id } = await household('A')
  await expect(user(username, id)).rejects.toThrow('users_username_check')
})

test('nothing with records is deleted, and only sessions and attempts go with a user', async () => {
  const { id: household_id } = await household('A')
  const { id: user_id } = await user('budi', household_id)
  await db
    .insertInto('sessions')
    .values({ token_hash: Buffer.from('x'), user_id })
    .execute()
  await db.insertInto('sign_in_attempts').values({ user_id, address: 'unknown', attempts: 1 }).execute()
  const taxpayer = { household_id, keeper_user_id: user_id, name: 'Contoh', kind: 'person' }
  await db.insertInto('taxpayers').values(taxpayer).execute()

  await expect(db.deleteFrom('households').execute()).rejects.toThrow('foreign key')
  await expect(db.deleteFrom('users').execute()).rejects.toThrow('foreign key')
  await db.deleteFrom('taxpayers').execute()
  await db.deleteFrom('users').execute()
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
})

test('the reset keeps the declared actions', async () => {
  const actions = await db.selectFrom('access_actions').selectAll().orderBy('name').execute()
  expect(actions).toEqual([
    { name: 'access.household.view', scope: 'household' },
    { name: 'access.taxpayer.create', scope: 'household' },
    { name: 'access.taxpayer.edit', scope: 'taxpayer' },
    { name: 'access.taxpayer.view', scope: 'taxpayer' },
    { name: 'access.user.view', scope: 'household' },
  ])
})
````

File `messages/id/access.json`:

````json
{
  "signIn": {
    "title": "Masuk",
    "username": "Nama pengguna",
    "password": "Kata sandi",
    "code": "Kode autentikator",
    "submit": "Masuk",
    "failed": "Nama pengguna, kata sandi, atau kode salah.",
    "locked": "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
    "firstTime": "Pertama kali? Gunakan kode penyiapan"
  },
  "setup": {
    "title": "Siapkan akun",
    "setupCode": "Kode penyiapan",
    "continue": "Lanjut",
    "invalid": "Nama pengguna atau kode penyiapan salah, atau kodenya sudah kedaluwarsa.",
    "newPassword": "Kata sandi baru",
    "repeatPassword": "Ulangi kata sandi",
    "passwordLength": "Kata sandi harus 12 sampai 200 karakter.",
    "passwordMismatch": "Kedua kata sandi tidak sama.",
    "scan": "Pindai kode ini dengan aplikasi autentikator, atau ketik kuncinya.",
    "key": "Kunci",
    "confirmCode": "Kode dari aplikasi",
    "codeWrong": "Kode salah. Coba kode berikutnya.",
    "finish": "Selesai"
  },
  "signOut": "Keluar",
  "denied": "Anda tidak memiliki akses.",
  "error": {
    "generic": "Terjadi kesalahan. Coba lagi."
  },
  "household": {
    "country": "Negara",
    "users": "Pengguna"
  },
  "taxpayers": {
    "title": "Wajib pajak",
    "none": "Belum ada wajib pajak.",
    "add": "Tambah wajib pajak",
    "name": "Nama",
    "kind": "Jenis",
    "person": "Orang pribadi",
    "business": "Badan usaha",
    "isSelf": "Ini saya sendiri",
    "save": "Simpan",
    "nameLength": "Nama harus 1 sampai 100 karakter."
  }
}
````

File `messages/en/access.json`:

````json
{
  "signIn": {
    "title": "Sign in",
    "username": "User name",
    "password": "Password",
    "code": "Authenticator code",
    "submit": "Sign in",
    "failed": "Wrong user name, password or code.",
    "locked": "Too many attempts. Try again in 15 minutes.",
    "firstTime": "First time? Use your setup code"
  },
  "setup": {
    "title": "Set up your account",
    "setupCode": "Setup code",
    "continue": "Continue",
    "invalid": "Wrong user name or setup code, or the code has expired.",
    "newPassword": "New password",
    "repeatPassword": "Repeat password",
    "passwordLength": "The password needs 12 to 200 characters.",
    "passwordMismatch": "The two passwords differ.",
    "scan": "Scan this code with your authenticator app, or type the key.",
    "key": "Key",
    "confirmCode": "Code from the app",
    "codeWrong": "Wrong code. Try the next one.",
    "finish": "Finish"
  },
  "signOut": "Sign out",
  "denied": "You do not have access.",
  "error": {
    "generic": "Something went wrong. Try again."
  },
  "household": {
    "country": "Country",
    "users": "Users"
  },
  "taxpayers": {
    "title": "Taxpayers",
    "none": "No taxpayers yet.",
    "add": "Add taxpayer",
    "name": "Name",
    "kind": "Kind",
    "person": "Person",
    "business": "Business",
    "isSelf": "This is me",
    "save": "Save",
    "nameLength": "The name needs 1 to 100 characters."
  }
}
````

File `messages/zh/access.json`:

````json
{
  "signIn": {
    "title": "登录",
    "username": "用户名",
    "password": "密码",
    "code": "验证器代码",
    "submit": "登录",
    "failed": "用户名、密码或代码错误。",
    "locked": "尝试次数过多，请在 15 分钟后重试。",
    "firstTime": "首次使用？请使用设置代码"
  },
  "setup": {
    "title": "设置账户",
    "setupCode": "设置代码",
    "continue": "继续",
    "invalid": "用户名或设置代码错误，或代码已过期。",
    "newPassword": "新密码",
    "repeatPassword": "重复密码",
    "passwordLength": "密码长度须为 12 至 200 个字符。",
    "passwordMismatch": "两次输入的密码不一致。",
    "scan": "用验证器应用扫描此二维码，或手动输入密钥。",
    "key": "密钥",
    "confirmCode": "应用中的代码",
    "codeWrong": "代码错误，请尝试下一个代码。",
    "finish": "完成"
  },
  "signOut": "退出登录",
  "denied": "您没有访问权限。",
  "error": {
    "generic": "出错了，请重试。"
  },
  "household": {
    "country": "国家",
    "users": "用户"
  },
  "taxpayers": {
    "title": "纳税人",
    "none": "尚无纳税人。",
    "add": "添加纳税人",
    "name": "名称",
    "kind": "类型",
    "person": "个人",
    "business": "企业",
    "isSelf": "这是我本人",
    "save": "保存",
    "nameLength": "名称长度须为 1 至 100 个字符。"
  }
}
````

Patch `tsconfig.json`:

````diff
diff --git a/tsconfig.json b/tsconfig.json
index 0a19376..80b0d79 100644
--- a/tsconfig.json
+++ b/tsconfig.json
@@ -5,6 +5,8 @@
     "skipLibCheck": true,
     "strict": true,
     "noEmit": true,
+    "allowImportingTsExtensions": true,
+    "erasableSyntaxOnly": true,
     "esModuleInterop": true,
     "module": "esnext",
     "moduleResolution": "bundler",
````

Patch `.env.example`:

````diff
diff --git a/.env.example b/.env.example
index 16327a1..89690ed 100644
--- a/.env.example
+++ b/.env.example
@@ -2,3 +2,5 @@
 DB_PORT=
 # The database password, letters and digits only: openssl rand -hex 16
 POSTGRES_PASSWORD=
+# The key that encrypts the authenticator keys in the database, 64 hex characters: openssl rand -hex 32
+SECRET_KEY=
````

Patch `.github/workflows/ci.yml`:

````diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index cb1597e..d4a0325 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -45,6 +45,8 @@ jobs:
       - run: npm run check
         env:
           DATABASE_URL: postgres://postgres:throwaway@127.0.0.1:${{ job.services.postgres.ports['5432'] }}/treasury_ci
+          # Guards nothing. A random-looking value here would fail the secret scan.
+          SECRET_KEY: '0000000000000000000000000000000000000000000000000000000000000000'
 
   secrets:
     runs-on: ubuntu-latest
````


- [ ] **Step 3: Generate the table types**

Run: `npm run db:types`
Expected: `applied 20261223220000_access_users_households.sql`, and `src/db/types.ts` has the interfaces `Households`, `Users`, `Sessions`, `SignInAttempts`, `Taxpayers`, `AccessActions` and `AccessEvents`.

- [ ] **Step 4: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/schema.test.ts src/i18n/messages.test.ts src/db/client.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json .env.example .github/workflows/ci.yml db/migrations messages src/db src/modules/access
git commit -m "feat: the tables, settings and screen text of users and households (#11)"
```

- [ ] **Step 6: Prove the tests**

In `src/modules/access/schema.test.ts`:

| Break | Fails |
|---|---|
| in the migration, delete the line `or theirs.parent_id = mine.parent_id` | `access_approvers gives the users of the related households who can sign in` |
| in the migration, delete `and other.password_hash is not null` | the same test |
| in the migration, delete `check (kind = 'person' or not is_self)` and the comma before it | `a user keeps one record of their own person, and a business is nobody` |
| in `src/db/test-reset.ts`, take `, 'access_actions'` out of the list | `the reset keeps the declared actions` |

### Task 2: Connections that are cut in use, and the notes (#25)

**Files:**
- Modify: `src/db/client.ts`
- Modify: `scripts/check-real-data.mjs`
- Modify: `docs/development.md`
- Test: `src/db/client.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `db` from `src/db/client.ts` as before; a connection cut inside `db.transaction()` rejects the transaction and raises nothing beside it.

- [ ] **Step 1: Write the failing test**

Take over only this patch: `python3 <take.py> <brief> src/db/client.test.ts`

Patch `src/db/client.test.ts`:

````diff
diff --git a/src/db/client.test.ts b/src/db/client.test.ts
index df13570..c652eed 100644
--- a/src/db/client.test.ts
+++ b/src/db/client.test.ts
@@ -1,3 +1,4 @@
+import { sql } from 'kysely'
 import { afterEach, expect, test, vi } from 'vitest'
 import { connect } from '../../scripts/migrate.mjs'
 
@@ -26,11 +27,37 @@ test('logs an idle connection that is cut by its code alone, and connects again'
   )
   await other.end()
 
-  await vi.waitFor(() => expect(log.mock.calls).toEqual([['an idle database connection was lost:', '57P01']]))
+  await vi.waitFor(() => expect(log.mock.calls).toEqual([['an idle database connection was lost:', '57P01']]), {
+    timeout: 10_000,
+  })
   await read()
   await db.destroy()
 })
 
+test('a connection that is cut inside a transaction rejects the transaction and raises nothing beside it', async () => {
+  const uncaught = vi.fn()
+  process.on('uncaughtException', uncaught)
+  const { db } = await import('./client')
+  const other = await connect(process.env.DATABASE_URL!)
+
+  const cut = db.transaction().execute(async (trx) => {
+    const { rows } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(trx)
+    await other.query('select pg_terminate_backend($1)', [rows[0].pid])
+    const found = () => other.query('select 1 from pg_stat_activity where pid = $1', [rows[0].pid])
+    await vi.waitFor(async () => expect((await found()).rowCount).toBe(0), { timeout: 10_000 })
+    // The server has let go; the news still has to reach this side.
+    await new Promise((resolve) => setTimeout(resolve, 200))
+    await sql`select 1`.execute(trx)
+  })
+  await expect(cut).rejects.toThrow()
+  process.off('uncaughtException', uncaught)
+
+  expect(uncaught).not.toHaveBeenCalled()
+  expect((await sql`select 1 as one`.execute(db)).rows).toEqual([{ one: 1 }])
+  await other.end()
+  await db.destroy()
+})
+
 test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
   vi.stubEnv('DATABASE_URL', '')
   const { db } = await import('./client')
````


- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/db/client.test.ts`
Expected: FAIL in `a connection that is cut inside a transaction rejects the transaction and raises nothing beside it`: `expected "vi.fn()" to not be called at all, but actually been called 2 times`. The other tests pass.

- [ ] **Step 3: Listen while a connection is in use, and correct the words**

Take over the other three patches.

Patch `src/db/client.ts`:

````diff
diff --git a/src/db/client.ts b/src/db/client.ts
index 472dcfc..48fb3a5 100644
--- a/src/db/client.ts
+++ b/src/db/client.ts
@@ -14,6 +14,8 @@ export const db = new Kysely<DB>({
       pool.on('error', (error) => {
         console.error('an idle database connection was lost:', 'code' in error ? error.code : 'no code')
       })
+      // The pool listens only while a connection is idle. One that is cut in use rejects its caller's query, which is enough.
+      pool.on('connect', (client) => client.on('error', () => {}))
       return pool
     },
   }),
````

Patch `scripts/check-real-data.mjs`:

````diff
diff --git a/scripts/check-real-data.mjs b/scripts/check-real-data.mjs
index 3d7ea5f..6be5d91 100644
--- a/scripts/check-real-data.mjs
+++ b/scripts/check-real-data.mjs
@@ -1,6 +1,6 @@
 // Fails when git tracks a path that looks like real data: the old books, exports, scans, dumps.
-//   node scripts/check-real-data.mjs                     every tracked path
-//   node scripts/check-real-data.mjs --commits <range>   every path the commits in the range added, changed or renamed
+//   node scripts/check-real-data.mjs                          every tracked path
+//   node scripts/check-real-data.mjs --commits <from>..<to>   every path the commits in the range added, changed or renamed
 // It judges paths, never contents: that tests/fixtures/ holds invented data only is for people and reviews.
 import { execFileSync } from 'node:child_process'
 
````

Patch `docs/development.md`:

````diff
diff --git a/docs/development.md b/docs/development.md
index 9983927..ba96184 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -3,7 +3,8 @@
 ## Start
 
 You need Node, Docker with Compose, and git. The version of Node is in `.nvmrc`. The scripts also run on 22.23, but on a
-version without `import.meta.main`, such as 24.1, they do nothing and say nothing.
+version without `import.meta.main`, such as 24.1, the real-data guard, `npm run db:migrate` and `npm run db:reset` do
+nothing and say nothing.
 
 1. Make the settings file. It lives outside every checkout, so a password never sits in one, and every worktree reads
    the same file:
@@ -13,12 +14,16 @@ version without `import.meta.main`, such as 24.1, they do nothing and say nothin
    install -m 600 .env.example ~/.config/treasury/dev.env
    ```
 
-   Fill in `DB_PORT`, a free port on your machine, and `POSTGRES_PASSWORD`, letters and digits only
-   (`openssl rand -hex 16`). With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
+   Fill in `DB_PORT`, a free port on your machine, `POSTGRES_PASSWORD`, letters and digits only
+   (`openssl rand -hex 16`), and `SECRET_KEY`, which encrypts the authenticator keys (`openssl rand -hex 32`). With
+   `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
 2. `bash scripts/db-up.sh` starts the development database.
 3. `npm run check` installs the libraries and runs every check.
 4. `npm run db:migrate` brings the development database up to date.
-5. `npm run dev` starts the app.
+5. `npm run admin -- init --household "Rumah Contoh" --country ID --username budi --display-name "Budi Contoh"` makes the
+   first household and its user, and prints a setup code. It works while there is no user.
+6. `npm run dev` starts the app. Every page needs a signed-in user: on `/sign-in/setup` the setup code becomes a password
+   and an authenticator.
 
 ## Commands
 
@@ -32,6 +37,7 @@ version without `import.meta.main`, such as 24.1, they do nothing and say nothin
 | `npm run db:migrate` | Applies the migrations the development database does not have |
 | `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
 | `npm run db:reset` | Empties the development database and migrates it again |
+| `npm run admin -- reset --username <name>` | A new setup code for a user whose sign-in nobody else could approve |
 
 - The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
   that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
@@ -46,6 +52,10 @@ version without `import.meta.main`, such as 24.1, they do nothing and say nothin
   tables in migrations that carry its name. It creates these itself and edits no shared file for them.
 - There is no API. Pages read through functions of the part in server components, and write through its server actions.
   A route may exist only under `src/app/direct/`, to send a stored file or the assistant's answer to a signed-in member.
+- Every page under `src/app/(app)/` calls `requireUser` first; a layout protects nothing. Every server action and every
+  function that reads data asks `can`, `authorize` or `requireUser` of `src/modules/access/check.ts` itself. An action
+  wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A part declares its actions in
+  `access_actions`, by its own migration.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
   copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
@@ -55,17 +65,23 @@ version without `import.meta.main`, such as 24.1, they do nothing and say nothin
 ## Tests and dates
 
 - Database tests share one database and run one file after another. A test file that writes to it empties the tables
-  before each test, with `resetDatabase()` from `src/db/test-reset.ts`, which comes with issue #11.
+  before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
+  Next.js's cookies, headers and redirect, and adds households, users and taxpayers.
+- Vitest runs without a browser's DOM, and no library for one is added. A component's test renders it to a string with
+  `renderToStaticMarkup` of `react-dom/server` and looks at the text; an async server component is called and awaited
+  first. What needs a click, typing or an effect is tested in a browser, in `tests/e2e/`. A rule worth testing by itself
+  goes into a function without React.
 - Browser tests run at the same time against one app and one database. Each makes its own users and records, asserts only
-  on those, and never empties a table or counts on one being empty.
+  on those, and never empties a table or counts on one being empty. `createUser` and `setUpAndSignIn` of
+  `tests/e2e/helpers.ts` make a user and sign them in.
 - A date or time is always shown with an explicit time zone, which the server component picks and hands to a client
   component; neither the server's nor the browser's own is relied on. A calendar day without a time stays the text
   `YYYY-MM-DD`, also when it is read from the database.
 
 ## Screen text
 
-- The languages are Indonesian (`id`, the default), English (`en`) and Simplified Chinese (`zh`). The choice is kept in
-  the cookie `locale`.
+- The languages are Indonesian (`id`, the default), English (`en`) and Simplified Chinese (`zh`). The choice is kept with
+  the user, in `users.locale`; the cookie `locale` decides only while nobody is signed in.
 - No component holds a literal text. Add the key to the same namespace in all three languages; a test names a key that
   one of them lacks.
 
````


- [ ] **Step 4: Run the tests**

Run: `npm test -- src/db/client.test.ts scripts/check-real-data.test.ts`
Expected: PASS, and no uncaught error in the output

Run: `npx prettier --check src/db scripts docs/development.md && npx eslint src/db scripts`
Expected: both pass

- [ ] **Step 5: Commit**

```bash
git add src/db/client.ts src/db/client.test.ts scripts/check-real-data.mjs docs/development.md
git commit -m "fix: listen for errors on database connections in use, and the notes for #11" -m "Closes #25"
```

### Task 3: The rules: names, codes, passwords and encryption

**Files:**
- Create: `src/modules/access/countries.ts`
- Create: `src/modules/access/username.ts`
- Create: `src/modules/access/totp.ts`
- Create: `src/modules/access/setup-code.ts`
- Create: `src/modules/access/password.ts`
- Create: `src/modules/access/secret-box.ts`
- Test: `src/modules/access/username.test.ts`
- Test: `src/modules/access/totp.test.ts`
- Test: `src/modules/access/setup-code.test.ts`
- Test: `src/modules/access/password.test.ts`
- Test: `src/modules/access/secret-box.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: `countries: string[]`; `cleanUsername(typed): string | null`, `cleanName(typed): string | null`; `newKey(): Buffer`, `stepAt(time?): number`, `codeAt(key, step): string`, `acceptedStep(key, typed, lastStep: number | null, time?): number | null`, `toBase32(key): string`, `fromBase32(text): Buffer | null`, `keyAddress(username, key): string`; `newSetupCode(): string`, `hashSetupCode(typed): Buffer`, `setupCodeExpiry(): Date`; `isPasswordLength(password): boolean`, `hashPassword(password, cost?): Promise<string>`, `isPassword(password, stored): Promise<boolean>`; `seal(plain: Buffer): Buffer`, `unseal(sealed: Buffer): Buffer`.

- [ ] **Step 1: Take over the files**

File `src/modules/access/countries.ts`:

````ts
/** The countries offered for a household. Adding one is one more code here. */
export const countries = ['ID', 'AU']
````

File `src/modules/access/username.ts`:

````ts
/** What a user typed as a user name, trimmed and in lower case; null when it breaks the rule for user names. */
export function cleanUsername(typed: string) {
  const username = typed.trim().toLowerCase()
  return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null
}

/** The name of a user, a household or a taxpayer, trimmed; null when it has not 1 to 100 characters. */
export function cleanName(typed: string) {
  const name = typed.trim()
  const length = [...name].length
  return length >= 1 && length <= 100 ? name : null
}
````

File `src/modules/access/username.test.ts`:

````ts
import { expect, test } from 'vitest'
import { cleanName, cleanUsername } from './username'

test.each([
  ['  Budi.S-1_x ', 'budi.s-1_x'],
  ['abc', 'abc'],
  ['a'.repeat(32), 'a'.repeat(32)],
  ['ab', null],
  ['a'.repeat(33), null],
  ['a b c', null],
  ['büdi', null],
  ['', null],
])('the user name %j becomes %j', (typed, username) => {
  expect(cleanUsername(typed)).toBe(username)
})

test.each([
  ['  Contoh Satu ', 'Contoh Satu'],
  ['名', '名'],
  ['😀'.repeat(100), '😀'.repeat(100)],
  ['x'.repeat(101), null],
  ['   ', null],
])('the name %j becomes %j', (typed, name) => {
  expect(cleanName(typed)).toBe(name)
})
````

File `src/modules/access/totp.ts`:

````ts
// Authenticator codes: TOTP, RFC 6238, with SHA-1, six digits and steps of 30 seconds, as every authenticator app has it.
import { createHmac, randomBytes } from 'node:crypto'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export const newKey = () => randomBytes(20)

/** The number of the 30-second step that a time in milliseconds lies in. */
export const stepAt = (time = Date.now()) => Math.floor(time / 30_000)

export function codeAt(key: Buffer, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', key).update(counter).digest()
  const number = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

/**
 * The step whose code was typed: the current one, the one before or the one after. Null when it is none of them, or not
 * later than the last step used, so that a code works once.
 */
export function acceptedStep(key: Buffer, typed: string, lastStep: number | null, time = Date.now()) {
  const current = stepAt(time)
  const steps = [current - 1, current, current + 1].filter((step) => lastStep === null || step > lastStep)
  return steps.find((step) => codeAt(key, step) === typed) ?? null
}

/** 20 bytes as 32 letters, the form an authenticator app takes. */
export function toBase32(key: Buffer) {
  const bits = [...key].map((byte) => byte.toString(2).padStart(8, '0')).join('')
  return bits.replace(/.{5}/g, (five) => LETTERS[parseInt(five, 2)])
}

/** The 20 bytes that `toBase32` wrote; null when the text is not the base32 of exactly 20 bytes. */
export function fromBase32(text: string) {
  if (!/^[A-Z2-7]{32}$/.test(text)) return null
  const bits = [...text].map((letter) => LETTERS.indexOf(letter).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
}

/** What the QR image holds. */
export const keyAddress = (username: string, key: string) =>
  `otpauth://totp/Treasury:${username}?secret=${key}&issuer=Treasury`
````

File `src/modules/access/totp.test.ts`:

````ts
import { expect, test } from 'vitest'
import { acceptedStep, codeAt, fromBase32, keyAddress, newKey, stepAt, toBase32 } from './totp'

const seed = Buffer.from('12345678901234567890')

// RFC 6238, appendix B, SHA-1: the last six of the eight digits.
test.each([
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
])('the RFC example at %i seconds gives %s', (seconds, code) => {
  expect(codeAt(seed, stepAt(seconds * 1000))).toBe(code)
})

test('accepts the step before and after, and not two steps away', () => {
  const time = 1111111109_000
  const now = stepAt(time)
  const accepted = (step: number) => acceptedStep(seed, codeAt(seed, step), null, time)
  expect([now - 2, now - 1, now, now + 1, now + 2].map(accepted)).toEqual([null, now - 1, now, now + 1, null])
})

test('a step that is not later than the last one used is refused', () => {
  const time = 1111111109_000
  const now = stepAt(time)
  expect(acceptedStep(seed, codeAt(seed, now), now - 1, time)).toBe(now)
  expect(acceptedStep(seed, codeAt(seed, now), now, time)).toBeNull()
  expect(acceptedStep(seed, codeAt(seed, now - 1), now, time)).toBeNull()
})

test.each(['', '28708', '287082 ', 'abcdef'])('%j is no code', (typed) => {
  expect(acceptedStep(seed, typed, null, 59_000)).toBeNull()
})

test('a key survives base32', () => {
  // Put together here, because the secret scan could take the whole text for a real key.
  expect(toBase32(seed)).toBe('GEZDGNBV'.concat('GY3TQOJQ').repeat(2))
  const key = newKey()
  expect(key).toHaveLength(20)
  expect(fromBase32(toBase32(key))).toEqual(key)
})

test.each(['', 'A'.repeat(31), 'A'.repeat(33), 'a'.repeat(32), '1'.repeat(32), `${'A'.repeat(32)}\n`])(
  '%j is not the base32 of 20 bytes',
  (text) => {
    expect(fromBase32(text)).toBeNull()
  }
)

test('the address for the QR image', () => {
  expect(keyAddress('budi', 'ABC')).toBe('otpauth://totp/Treasury:budi?secret=ABC&issuer=Treasury')
})
````

File `src/modules/access/setup-code.ts`:

````ts
// One-time setup codes: twelve characters in three groups, such as 7K2M-04XQ-9ZTB. Only their hash is stored.
import { createHash, randomBytes } from 'node:crypto'

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const WEEK = 7 * 24 * 60 * 60 * 1000

export function newSetupCode() {
  const letters = [...randomBytes(12)].map((byte) => LETTERS[byte & 31]).join('')
  return letters.replace(/^(.{4})(.{4})/, '$1-$2-')
}

/** The hash of a code as it was typed: in any letter case, with or without hyphens. */
export function hashSetupCode(typed: string) {
  return createHash('sha256').update(typed.trim().replaceAll('-', '').toUpperCase()).digest()
}

/** When a code made now stops working. */
export const setupCodeExpiry = () => new Date(Date.now() + WEEK)
````

File `src/modules/access/setup-code.test.ts`:

````ts
import { expect, test } from 'vitest'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'

test('a code is three groups of four out of 32 characters, and new each time', () => {
  const codes = Array.from({ length: 200 }, newSetupCode)
  for (const code of codes) {
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
  }
  expect(new Set(codes).size).toBe(200)
  expect(new Set(codes.join('').replaceAll('-', '')).size).toBe(32)
})

test('letter case, hyphens and outer spaces do not matter, a character does', () => {
  const code = newSetupCode()
  const hash = hashSetupCode(code)
  expect(hash).toHaveLength(32)
  expect(hashSetupCode(` ${code.toLowerCase()} `)).toEqual(hash)
  expect(hashSetupCode(code.replaceAll('-', ''))).toEqual(hash)
  expect(hashSetupCode(`${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`)).not.toEqual(hash)
})

test('a code works for seven days', () => {
  const days = (setupCodeExpiry().getTime() - Date.now()) / 86_400_000
  expect(days).toBeCloseTo(7, 3)
})
````

File `src/modules/access/password.ts`:

````ts
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import 'server-only'

/** The cost of a new hash: N is 2 to the power of `log`. Each hash carries its own, so raising it keeps the old ones. */
const COST = { log: 17, r: 8, p: 1 }

function derive(password: string, salt: Buffer, { log, r, p }: typeof COST) {
  const N = 2 ** log
  return new Promise<Buffer>((resolve, reject) => {
    // scrypt needs 128 * N * r bytes and a little more, which is above Node's own limit.
    scrypt(password, salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

export function isPasswordLength(password: string) {
  const { length } = [...password]
  return length >= 12 && length <= 200
}

/** `scrypt$<log>$<r>$<p>$<salt>$<result>` */
export async function hashPassword(password: string, cost = COST) {
  const salt = randomBytes(16)
  const result = await derive(password, salt, cost)
  return ['scrypt', cost.log, cost.r, cost.p, salt.toString('base64'), result.toString('base64')].join('$')
}

export async function isPassword(password: string, stored: string) {
  const [, log, r, p, salt, result] = stored.split('$')
  const derived = await derive(password, Buffer.from(salt, 'base64'), { log: Number(log), r: Number(r), p: Number(p) })
  return timingSafeEqual(derived, Buffer.from(result, 'base64'))
}
````

File `src/modules/access/password.test.ts`:

````ts
import { expect, test } from 'vitest'
import { hashPassword, isPassword, isPasswordLength } from './password'

test('a hash accepts its password and refuses another', async () => {
  const stored = await hashPassword('one long example')
  expect(stored).toMatch(/^scrypt\$17\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/)
  expect(await isPassword('one long example', stored)).toBe(true)
  expect(await isPassword('one long Example', stored)).toBe(false)
  expect(await hashPassword('one long example')).not.toBe(stored)
})

test('a hash made at another cost still verifies', async () => {
  const stored = await hashPassword('one long example', { log: 10, r: 4, p: 2 })
  expect(stored).toMatch(/^scrypt\$10\$4\$2\$/)
  expect(await isPassword('one long example', stored)).toBe(true)
  expect(await isPassword('another example', stored)).toBe(false)
})

test.each([
  [11, false],
  [12, true],
  [200, true],
  [201, false],
])('a password of %i characters: %s', (length, allowed) => {
  expect(isPasswordLength('é'.repeat(length))).toBe(allowed)
  expect(isPasswordLength('😀'.repeat(length))).toBe(allowed)
})
````

File `src/modules/access/secret-box.ts`:

````ts
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import 'server-only'

const ALGORITHM = 'aes-256-gcm'
const NONCE = 12
const TAG = 16

function secretKey() {
  const hex = process.env.SECRET_KEY ?? ''
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('SECRET_KEY is not set')
  return Buffer.from(hex, 'hex')
}

/** Encrypts with SECRET_KEY: the nonce, the tag and the ciphertext, in that order. */
export function seal(plain: Buffer) {
  const nonce = randomBytes(NONCE)
  const cipher = createCipheriv(ALGORITHM, secretKey(), nonce, { authTagLength: TAG })
  const text = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), text])
}

/** Decrypts what `seal` made. Throws when a byte was changed or SECRET_KEY is another one. */
export function unseal(sealed: Buffer) {
  const decipher = createDecipheriv(ALGORITHM, secretKey(), sealed.subarray(0, NONCE), { authTagLength: TAG })
  decipher.setAuthTag(sealed.subarray(NONCE, NONCE + TAG))
  return Buffer.concat([decipher.update(sealed.subarray(NONCE + TAG)), decipher.final()])
}
````

File `src/modules/access/secret-box.test.ts`:

````ts
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { seal, unseal } from './secret-box'

const anyKey = () => randomBytes(32).toString('hex')
const plain = Buffer.from('an example of twenty')

beforeEach(() => {
  vi.stubEnv('SECRET_KEY', anyKey())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

test('what is encrypted decrypts, and is new each time', () => {
  const sealed = seal(plain)
  expect(sealed).toHaveLength(12 + 16 + plain.length)
  expect(sealed.includes(plain)).toBe(false)
  expect(unseal(sealed)).toEqual(plain)
  expect(seal(plain)).not.toEqual(sealed)
})

test.each([0, 12, 28])('a change of byte %i fails', (index) => {
  const sealed = seal(plain)
  sealed[index] ^= 1
  expect(() => unseal(sealed)).toThrow()
})

test('another key fails', () => {
  const sealed = seal(plain)
  vi.stubEnv('SECRET_KEY', anyKey())
  expect(() => unseal(sealed)).toThrow()
})

test.each(['', 'abc', '0'.repeat(63), 'g'.repeat(64)])('SECRET_KEY %j counts as not set', (value) => {
  vi.stubEnv('SECRET_KEY', value)
  expect(() => seal(plain)).toThrow('SECRET_KEY is not set')
})
````


- [ ] **Step 2: Run the tests and the lint**

Run: `npm test -- src/modules/access`
Expected: PASS, five files

Run: `npm run typecheck && npm run lint`
Expected: all pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/access
git commit -m "feat: the rules for names, codes, passwords and encryption (#11)"
```

- [ ] **Step 4: Prove the tests**

| Break | Test file | Fails |
|---|---|---|
| `totp.ts`: drop `.filter(...)` from `steps` | `totp.test.ts` | `a step that is not later than the last one used is refused` |
| `totp.ts`: take `current + 1` out of the list | `totp.test.ts` | `accepts the step before and after, and not two steps away` |
| `setup-code.ts`: drop `.toUpperCase()` | `setup-code.test.ts` | `letter case, hyphens and outer spaces do not matter, a character does` |
| `password.ts`: use `COST` in place of the stored numbers in `isPassword` | `password.test.ts` | `a hash made at another cost still verifies` |
| `password.ts`: let `isPassword` return `true` | `password.test.ts` | `a hash accepts its password and refuses another` |
| `secret-box.ts`: let `secretKey` accept any text (`/./`) | `secret-box.test.ts` | `SECRET_KEY "abc" counts as not set` |
| `username.ts`: `length < 100` | `username.test.ts` | the name of 100 characters |

### Task 4: Sessions and the permission check

**Files:**
- Create: `src/modules/access/session-cookie.ts`
- Create: `src/modules/access/session.ts`
- Create: `src/modules/access/events.ts`
- Create: `src/modules/access/decide.ts`
- Create: `src/modules/access/check.ts`
- Create: `src/modules/access/guard.ts`
- Modify: `src/i18n/locales.ts`
- Test: `src/modules/access/session.test.ts`
- Test: `src/modules/access/check.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: the tables, `resetDatabase` and `test-support.ts` from Task 1.
- Produces: `check.ts` with `User`, `Resource`, `AccessDenied`, `Refused`, `currentUser`, `requireUser`, `can`, `authorize`, `filterAllowed`; `guarded(run)` from `guard.ts`; `decide(user, action, resource)`; `createSession(on, userId): Promise<string>`, `setSignedInCookies(token, locale)`, `endSession()` from `session.ts`; `sessionCookie` and `sessionCookieOptions(headers)` from `session-cookie.ts`; `writeEvent(on, { kind, actor?, subject?, detail? })` from `events.ts`; `localeCookieOptions` from `src/i18n/locales.ts`.

- [ ] **Step 1: Take over the files**

Patch `src/i18n/locales.ts`:

````diff
diff --git a/src/i18n/locales.ts b/src/i18n/locales.ts
index 8b02b01..7f04395 100644
--- a/src/i18n/locales.ts
+++ b/src/i18n/locales.ts
@@ -3,6 +3,8 @@ export type Locale = (typeof locales)[number]
 
 export const defaultLocale: Locale = 'id'
 export const localeCookie = 'locale'
+/** Kept for a year. */
+export const localeCookieOptions = { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' } as const
 
 /** Each language named in itself: the same on every screen, so not screen text. */
 export const localeNames: Record<Locale, string> = { id: 'Bahasa Indonesia', en: 'English', zh: '简体中文' }
````

File `src/modules/access/session-cookie.ts`:

````ts
export const sessionCookie = 'session'

/** 400 days is the most a browser keeps. The 30 days a device stays signed in are kept in the table `sessions`. */
const LONGEST = 400 * 24 * 60 * 60

export function sessionCookieOptions(headers: Pick<Headers, 'get'>) {
  const secure = headers.get('x-forwarded-proto') === 'https'
  return { httpOnly: true, sameSite: 'lax', path: '/', maxAge: LONGEST, secure } as const
}
````

File `src/modules/access/session.ts`:

````ts
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { isLocale, localeCookie, localeCookieOptions, type Locale } from '@/i18n/locales'
import { sql, type Kysely } from 'kysely'
import { cookies, headers } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { cache } from 'react'
import 'server-only'
import { sessionCookie, sessionCookieOptions } from './session-cookie'

export type User = { id: string; username: string; displayName: string; householdId: string; locale: Locale }

const hashToken = (token: string) => createHash('sha256').update(token).digest()

/** Adds a session and returns the token for its cookie. */
export async function createSession(on: Kysely<DB>, user_id: string) {
  const token = randomBytes(32).toString('base64url')
  await on
    .insertInto('sessions')
    .values({ user_id, token_hash: hashToken(token) })
    .execute()
  return token
}

/** Call it after the commit: a cookie cannot be rolled back. */
export async function setSignedInCookies(token: string, locale: string) {
  const store = await cookies()
  store.set(sessionCookie, token, sessionCookieOptions(await headers()))
  store.set(localeCookie, locale, localeCookieOptions)
}

/** Deletes the session of this device and its cookie. */
export async function endSession() {
  const store = await cookies()
  const token = store.get(sessionCookie)?.value
  if (token) await db.deleteFrom('sessions').where('token_hash', '=', hashToken(token)).execute()
  store.delete(sessionCookie)
}

/**
 * The signed-in user, or null. It never writes a cookie, so a page can call it while it renders; React keeps the answer
 * for one render, and an action reads it again.
 */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(sessionCookie)?.value
  if (!token) return null

  const found = await db
    .selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .where('sessions.token_hash', '=', hashToken(token))
    .select(['sessions.id as session', 'users.id', 'username', 'display_name', 'household_id', 'locale'])
    .select([
      sql<boolean>`switched_off_at is not null or last_used_at < now() - interval '30 days'`.as('ended'),
      sql<boolean>`last_used_at < now() - interval '1 hour'`.as('stale'),
    ])
    .executeTakeFirst()
  if (!found) return null

  if (found.ended) {
    await db.deleteFrom('sessions').where('id', '=', found.session).execute()
    return null
  }
  if (found.stale) {
    await db
      .updateTable('sessions')
      .set({ last_used_at: sql`now()` })
      .where('id', '=', found.session)
      .execute()
  }

  const { id, username, display_name: displayName, household_id: householdId, locale } = found
  if (!isLocale(locale)) throw new Error(`the user ${id} has an unknown language`)
  return { id, username, displayName, householdId, locale }
})
````

File `src/modules/access/events.ts`:

````ts
import type { DB } from '@/db/types'
import type { Kysely } from 'kysely'
import 'server-only'

type Event = {
  kind:
    | 'sign_in'
    | 'sign_in_failed'
    | 'sign_in_locked'
    | 'setup_done'
    | 'sign_out'
    | 'taxpayer_created'
    | 'taxpayer_renamed'
  actor?: string
  subject?: string
  detail?: Record<string, string>
}

/** Writes the audit log. `detail` never holds a password, a code, a key, a token or anything typed to sign in. */
export async function writeEvent(on: Kysely<DB>, { kind, actor, subject, detail }: Event) {
  await on
    .insertInto('access_events')
    .values({ kind, actor_user_id: actor, subject_user_id: subject, detail: detail && JSON.stringify(detail) })
    .execute()
}
````

File `src/modules/access/decide.ts`:

````ts
import { db } from '@/db/client'
import 'server-only'
import type { Resource } from './check'
import type { User } from './session'

const IN_OWN_HOUSEHOLD = ['access.household.view', 'access.user.view', 'access.taxpayer.create']

/** The built-in rule until policies come (#12): a user acts on what is their own and on nothing else. */
export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
  if ('household' in resource) return resource.household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)

  if (resource.owner === user.id) return true
  if (resource.private && resource.owner) return false
  const kept = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('id', '=', resource.taxpayer)
    .where('keeper_user_id', '=', user.id)
    .executeTakeFirst()
  return kept !== undefined
}
````

File `src/modules/access/check.ts`:

````ts
import { db } from '@/db/client'
import { redirect } from 'next/navigation'
import 'server-only'
import { decide } from './decide'
import { currentUser, type User } from './session'

export { currentUser, type User }

/**
 * What a question is about: a household as a whole, or what is kept under a taxpayer. `owner` is the user who owns the
 * record, `private` is true when they keep it private, and `id` is the record's own.
 */
export type Resource = { household: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }

export class AccessDenied extends Error {}
export type Refused = { ok: false; error: 'denied' }

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** The declared actions with their scope, read once per process: only a migration changes them. */
let scopes: Map<string, string> | undefined

async function scopeOf(action: string) {
  if (!scopes) {
    const rows = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
    scopes = new Map(rows.map(({ name, scope }) => [name, scope]))
  }
  return scopes.get(action)
}

/** The signed-in user. Redirects to the sign-in page when there is none. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/sign-in')
}

/** Whether the signed-in user may do the action. Throws for an action or a form of resource that is a mistake in the code. */
export async function can(action: string, resource: Resource): Promise<boolean> {
  const form = 'household' in resource ? 'household' : 'taxpayer'
  const scope = await scopeOf(action)
  if (!scope) throw new Error(`no migration declares the action ${action}`)
  if (scope !== form) throw new Error(`the action ${action} is asked for a ${scope}, not for a ${form}`)

  const user = await currentUser()
  if (!user) return false
  const ids = 'household' in resource ? [resource.household] : [resource.taxpayer, resource.owner, resource.id]
  if (!ids.every((id) => id === undefined || UUID.test(id))) return false
  return decide(user, action, resource)
}

/** Does nothing when `can` is true. Otherwise redirects to the sign-in page, or throws `AccessDenied` for a signed-in user. */
export async function authorize(action: string, resource: Resource): Promise<void> {
  if (await can(action, resource)) return
  await requireUser()
  throw new AccessDenied(`${action} is denied`)
}

/** The rows for which `can` is true, in their order. */
export async function filterAllowed<T>(action: string, rows: T[], toResource: (row: T) => Resource): Promise<T[]> {
  const allowed = await Promise.all(rows.map((row) => can(action, toResource(row))))
  return rows.filter((_, index) => allowed[index])
}
````

File `src/modules/access/guard.ts`:

````ts
import 'server-only'
import { AccessDenied, type Refused } from './check'

/** Runs a server action's body and turns a refusal into its answer. Any other error, a redirect included, passes through. */
export async function guarded<T>(run: () => Promise<T>): Promise<T | Refused> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof AccessDenied) return { ok: false, error: 'denied' }
    throw error
  }
}
````

File `src/modules/access/session.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { createSession, currentUser, endSession, setSignedInCookies } from './session'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))

let household: string
let user: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  user = await addUser(household, { username: 'budi', display_name: 'Budi Contoh', locale: 'en' })
})

const sessions = () => db.selectFrom('sessions').selectAll().execute()
const lastUsed = (ago: string) =>
  db
    .updateTable('sessions')
    .set({ last_used_at: sql`now() - ${ago}::interval` })
    .execute()

test('finds the user by the cookie, whose token is stored only as its hash', async () => {
  const token = await createSession(db, user)
  await setSignedInCookies(token, 'en')

  expect(await currentUser()).toEqual({
    id: user,
    username: 'budi',
    displayName: 'Budi Contoh',
    householdId: household,
    locale: 'en',
  })
  const [session] = await sessions()
  expect(session.token_hash).toHaveLength(32)
  expect(JSON.stringify(session)).not.toContain(token)
  expect(cookieOf('locale')?.value).toBe('en')
})

test.each([
  ['https', true],
  ['http', false],
])('over %s the cookie is Secure: %s', async (protocol, secure) => {
  setHeaders({ 'x-forwarded-proto': protocol })
  await setSignedInCookies('token', 'id')
  expect(cookieOf('session')?.options).toEqual({
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 34_560_000,
    secure,
  })
})

test('no cookie and an unknown token give nobody', async () => {
  expect(await currentUser()).toBeNull()
  setCookie('session', 'unknown')
  expect(await currentUser()).toBeNull()
})

test('a session unused for more than 30 days is refused and deleted', async () => {
  await signInAs(user)
  await lastUsed('29 days 23 hours')
  expect(await currentUser()).not.toBeNull()
  await lastUsed('30 days 1 minute')
  expect(await currentUser()).toBeNull()
  expect(await sessions()).toEqual([])
})

test('a session used more than an hour ago counts from now, and one used since is left alone', async () => {
  await signInAs(user)
  const age = async () => Date.now() - (await sessions())[0].last_used_at.getTime()
  await lastUsed('50 minutes')
  await currentUser()
  expect(await age()).toBeGreaterThan(49 * 60_000)
  await lastUsed('61 minutes')
  await currentUser()
  expect(await age()).toBeLessThan(5 * 60_000)
})

test("a switched-off user's session is refused and deleted", async () => {
  await signInAs(user)
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  expect(await currentUser()).toBeNull()
  expect(await sessions()).toEqual([])
})

test('ending a session deletes it and its cookie, and leaves the other devices', async () => {
  await signInAs(user)
  const [other] = await sessions()
  await signInAs(user)
  await endSession()
  expect(cookieOf('session')).toBeUndefined()
  expect((await sessions()).map(({ id }) => id)).toEqual([other.id])
})
````

File `src/modules/access/check.test.ts`:

````ts
import { resetDatabase } from '@/db/test-reset'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { AccessDenied, authorize, can, filterAllowed, requireUser, type Resource } from './check'
import { guarded } from './guard'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  users = { keeper: await addUser(household), member: await addUser(household), stranger: await addUser(elsewhere) }
  taxpayer = await addTaxpayerOf(users.keeper, household)
})

test.each([
  ['access.household.view', 'keeper', true],
  ['access.user.view', 'member', true],
  ['access.taxpayer.create', 'member', true],
  ['access.household.view', 'stranger', false],
  ['access.user.view', 'stranger', false],
  ['access.taxpayer.create', 'stranger', false],
] as const)('%s on the household, asked by the %s: %s', async (action, who, answer) => {
  await signInAs(users[who])
  expect(await can(action, { household })).toBe(answer)
})

// The owner is the member, who is not the keeper.
test.each([
  ['under the taxpayer', {}, { keeper: true, member: false, stranger: false }],
  ['owned by the member', { owned: true }, { keeper: true, member: true, stranger: false }],
  ['private to the member', { owned: true, private: true }, { keeper: false, member: true, stranger: false }],
  ['private, without an owner', { private: true }, { keeper: true, member: false, stranger: false }],
])('a record %s', async (_, { owned, ...rest }: { owned?: boolean; private?: boolean }, answers) => {
  const resource: Resource = { taxpayer, id: randomUUID(), ...(owned && { owner: users.member }), ...rest }
  for (const who of ['keeper', 'member', 'stranger'] as const) {
    await signInAs(users[who])
    expect([who, await can('access.taxpayer.view', resource)]).toEqual([who, answers[who]])
  }
})

test('the keeper sees their own private record', async () => {
  await signInAs(users.keeper)
  expect(await can('access.taxpayer.view', { taxpayer, owner: users.keeper, private: true })).toBe(true)
})

test('an id that is no UUID, or matches nothing, is refused', async () => {
  await signInAs(users.keeper)
  for (const id of ['', '1', `${taxpayer}x`, `${taxpayer}\n`, "' or true --"]) {
    expect(await can('access.taxpayer.view', { taxpayer: id })).toBe(false)
    expect(await can('access.taxpayer.view', { taxpayer, id })).toBe(false)
    expect(await can('access.taxpayer.view', { taxpayer, owner: id })).toBe(false)
    expect(await can('access.household.view', { household: id })).toBe(false)
  }
  expect(await can('access.taxpayer.view', { taxpayer: randomUUID() })).toBe(false)
})

test('an undeclared action and the wrong form of resource throw, also when nobody is signed in', async () => {
  const mistakes = async () => {
    await expect(can('access.taxpayer.burn', { taxpayer })).rejects.toThrow('access.taxpayer.burn')
    await expect(can('access.taxpayer.create', { taxpayer: 'x' })).rejects.toThrow('access.taxpayer.create')
    await expect(can('access.taxpayer.view', { household })).rejects.toThrow('access.taxpayer.view')
  }
  await mistakes()
  await signInAs(users.keeper)
  await mistakes()
})

test('nobody signed in: `can` is false, and the others redirect', async () => {
  expect(await can('access.household.view', { household })).toBe(false)
  await expect(requireUser()).rejects.toThrow('redirect to /sign-in')
  await expect(authorize('access.household.view', { household })).rejects.toThrow('redirect to /sign-in')
})

test('`authorize` passes or throws, and `guarded` turns only the refusal into an answer', async () => {
  await signInAs(users.member)
  await authorize('access.household.view', { household })
  await expect(authorize('access.taxpayer.view', { taxpayer })).rejects.toThrow(AccessDenied)

  const denied = await guarded(() => authorize('access.taxpayer.view', { taxpayer }))
  expect(denied).toEqual({ ok: false, error: 'denied' })
  expect(await guarded(async () => 'done')).toBe('done')
  await expect(guarded(async () => Promise.reject(new Error('other')))).rejects.toThrow('other')
})

test('`filterAllowed` keeps the allowed rows in their order', async () => {
  const names = ['c', 'a', 'b']
  const rows = []
  for (const name of names) {
    rows.push({ name, id: await addTaxpayerOf(users.keeper, household, name) })
    rows.push({ name: `not ${name}`, id: await addTaxpayerOf(users.member, household, name) })
  }
  await signInAs(users.keeper)
  const allowed = await filterAllowed('access.taxpayer.view', rows, ({ id }) => ({ taxpayer: id }))
  expect(allowed.map(({ name }) => name)).toEqual(names)
})
````


- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/session.test.ts src/modules/access/check.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/access src/i18n/locales.ts
git commit -m "feat: sessions and the permission check (#11)"
```

- [ ] **Step 4: Prove the tests**

| Break | Test file | Fails |
|---|---|---|
| `session.ts`: `interval '30 days'` becomes `'31 days'` | `session.test.ts` | `a session unused for more than 30 days is refused and deleted` |
| `session.ts`: drop `switched_off_at is not null or` | `session.test.ts` | `a switched-off user's session is refused and deleted` |
| `session.ts`: `interval '1 hour'` becomes `'2 hours'` | `session.test.ts` | `a session used more than an hour ago counts from now, ...` |
| `decide.ts`: delete the line with `resource.private` | `check.test.ts` | `a record private to the member` |
| `decide.ts`: drop `resource.household === user.householdId &&` | `check.test.ts` | `access.household.view on the household, asked by the stranger: false` |
| `decide.ts`: drop the `where` on `keeper_user_id` | `check.test.ts` | `a record under the taxpayer` |
| `check.ts`: move the two lines of `user` above `const form` | `check.test.ts` | `an undeclared action and the wrong form of resource throw, ...` |
| `check.ts`: delete the line with `UUID.test` | `check.test.ts` | `an id that is no UUID, or matches nothing, is refused` |
| `guard.ts`: return the refusal for every error | `check.test.ts` | `authorize passes or throws, ...` |

### Task 5: The administrator's command

**Files:**
- Create: `scripts/admin.ts`
- Modify: `package.json`
- Test: `scripts/admin.test.ts`

**Interfaces:**
- Depends: 1, 3
- Model: standard
- Consumes: the tables, `access_approvers`, `resetDatabase`, `test-support.ts` and `allowImportingTsExtensions` from Task 1; `countries`, `cleanUsername`, `cleanName`, `newSetupCode`, `hashSetupCode`, `setupCodeExpiry` from Task 3.
- Produces: `npm run admin -- init --household <name> --country <code> --username <name> --display-name <name>` and `npm run admin -- reset --username <name>`; each prints a setup code of the form `XXXX-XXXX-XXXX` once, or a reason, and exits 1.

- [ ] **Step 1: Take over the files**

The flag in the npm script only silences Node's warning that `package.json` names no module type; adding `"type"` would change how the other config files load.

File `scripts/admin.ts`:

````ts
// The administrator's command. It does two things only, both written to the audit log: it creates the first household and
// its first user, and it resets a sign-in that nobody else could approve. Run it as `npm run admin -- <command>`.
import { parseArgs } from 'node:util'
import type pg from 'pg'
import { countries } from '../src/modules/access/countries.ts'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from '../src/modules/access/setup-code.ts'
import { cleanName, cleanUsername } from '../src/modules/access/username.ts'
import { connect } from './migrate.mjs'

const USAGE = `usage:
  npm run admin -- init --household <name> --country <${countries.join('|')}> --username <name> --display-name <name>
  npm run admin -- reset --username <name>`

type Options = { household?: string; country?: string; username?: string; 'display-name'?: string }

function printCode(username: string, code: string) {
  console.log(`The setup code of ${username}, shown only now and valid for 7 days: ${code}`)
  console.log('It is used on the page /sign-in/setup.')
}

async function init(client: pg.Client, options: Options) {
  const { household, country, username, 'display-name': displayName } = options
  if (!household || !country || !username || !displayName) throw new Error(`an option is missing or empty\n${USAGE}`)
  if (!countries.includes(country)) throw new Error(`the country must be one of ${countries.join(', ')}`)
  const user = cleanUsername(username)
  if (!user) throw new Error('a user name has 3 to 32 of the characters a-z, 0-9, ".", "_" and "-"')
  const names = [cleanName(household), cleanName(displayName)]
  if (names.includes(null)) throw new Error('a name has 1 to 100 characters')

  const code = newSetupCode()
  // Two runs at once: the second waits here, and then finds the user of the first.
  await client.query('lock table users in exclusive mode')
  const { rowCount } = await client.query('select from users limit 1')
  if (rowCount) throw new Error('there is a user already: init works only while there is none')
  await client.query(
    `with household as (
       insert into households (name, country) values ($1, $2) returning id
     ), first_user as (
       insert into users (username, display_name, household_id, setup_code_hash, setup_code_expires_at)
       select $3, $4, id, $5, $6 from household returning id, household_id
     )
     insert into access_events (kind, subject_user_id, detail)
     select 'admin_init', id, jsonb_build_object('household', household_id) from first_user`,
    [names[0], country, user, names[1], hashSetupCode(code), setupCodeExpiry()]
  )
  return () => printCode(user, code)
}

async function reset(client: pg.Client, { username }: Options) {
  if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
  const name = cleanUsername(username)
  const { rows } = await client.query('select id, switched_off_at from users where username = $1 for update', [name])
  const [user] = rows
  if (!user) throw new Error('there is no such user')
  if (user.switched_off_at) throw new Error('the user is switched off')
  const approvers = await client.query('select access_approvers($1)', [user.id])
  if (approvers.rowCount) {
    throw new Error(`${approvers.rowCount} other user(s) could approve this reset, so it is not the administrator's`)
  }

  const code = newSetupCode()
  await client.query(
    `update users set password_hash = null, totp_secret = null, totp_last_step = null,
       setup_code_hash = $2, setup_code_expires_at = $3
     where id = $1`,
    [user.id, hashSetupCode(code), setupCodeExpiry()]
  )
  await client.query('delete from sessions where user_id = $1', [user.id])
  await client.query('delete from sign_in_attempts where user_id = $1', [user.id])
  await client.query(`insert into access_events (kind, subject_user_id) values ('admin_reset', $1)`, [user.id])
  return () => printCode(name!, code)
}

async function run() {
  const text = { type: 'string' } as const
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { household: text, country: text, username: text, 'display-name': text },
  })
  const command = positionals.length === 1 && { init, reset }[positionals[0]]
  if (!command) throw new Error(USAGE)
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')

  const client = await connect(process.env.DATABASE_URL)
  try {
    await client.query('begin')
    const print = await command(client, values)
    await client.query('commit')
    print()
  } finally {
    // Without the commit, closing the connection undoes everything.
    await client.end()
  }
}

try {
  await run()
} catch (error) {
  console.error(`admin: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
````

File `scripts/admin.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { hashSetupCode } from '@/modules/access/setup-code'
import { addHousehold, addUser, signInAs } from '@/modules/access/test-support'
import { spawn } from 'node:child_process'
import { text } from 'node:stream/consumers'
import { beforeEach, expect, test } from 'vitest'

beforeEach(resetDatabase)

async function admin(...args: string[]) {
  const child = spawn('node', ['scripts/admin.ts', ...args])
  const status = new Promise((resolve) => child.on('close', resolve))
  const [stdout, stderr] = await Promise.all([text(child.stdout), text(child.stderr)])
  return { status: await status, stdout, stderr }
}

const options = { household: 'Rumah Contoh', country: 'ID', username: 'Budi', 'display-name': ' Budi Contoh ' }
const init = (more: Partial<typeof options> = {}) =>
  admin('init', ...Object.entries({ ...options, ...more }).flatMap(([name, value]) => [`--${name}`, value]))

const users = () => db.selectFrom('users').selectAll().execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id', 'subject_user_id', 'detail']).execute()

test('init creates the first household and its user, prints a setup code, and works once', async () => {
  const { status, stdout } = await init()
  expect(status).toBe(0)

  const [household] = await db.selectFrom('households').selectAll().execute()
  expect(household).toMatchObject({ name: 'Rumah Contoh', country: 'ID', parent_id: null })
  const [user] = await users()
  expect(user).toMatchObject({ username: 'budi', display_name: 'Budi Contoh', household_id: household.id })
  expect(user.password_hash).toBeNull()

  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  expect(user.setup_code_hash).toEqual(hashSetupCode(code))
  expect((user.setup_code_expires_at!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 1)
  expect(await events()).toEqual([
    { kind: 'admin_init', actor_user_id: null, subject_user_id: user.id, detail: { household: household.id } },
  ])

  const second = await init({ username: 'siti' })
  expect(second).toMatchObject({ status: 1, stdout: '' })
  expect(second.stderr).toContain('there is a user already')
  expect(await users()).toHaveLength(1)
})

test('two runs of init at once create one user', async () => {
  const runs = await Promise.all([init(), init({ username: 'siti' })])
  expect(runs.map(({ status }) => status).sort()).toEqual([0, 1])
  expect(await users()).toHaveLength(1)
  expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(1)
})

test.each([
  ['an empty name', { household: '' }, 'missing or empty'],
  ['a name of spaces', { household: '  ' }, '1 to 100 characters'],
  ['a long display name', { 'display-name': 'x'.repeat(101) }, '1 to 100 characters'],
  ['another country', { country: 'XX' }, 'one of ID, AU'],
  ['a broken user name', { username: 'a b c' }, '3 to 32'],
])('init refuses %s', async (_, more, reason) => {
  const { status, stderr } = await init(more)
  expect(status).toBe(1)
  expect(stderr).toContain(reason)
  expect(await db.selectFrom('households').selectAll().execute()).toEqual([])
})

test.each([
  ['a missing option', ['init', '--household', 'Contoh'], 'missing'],
  ['an unknown command', ['delete', '--username', 'budi'], 'usage:'],
  ['no command', [], 'usage:'],
  ['an unknown option', ['reset', '--user', 'budi'], '--user'],
])('refuses %s', async (_, args, reason) => {
  const { status, stderr } = await admin(...args)
  expect(status).toBe(1)
  expect(stderr).toContain(reason)
})

test('reset gives a user alone in the related households a new setup code and ends every session', async () => {
  const household = await addHousehold()
  const id = await addUser(household, {
    username: 'budi',
    password_hash: 'set',
    totp_secret: Buffer.from('x'),
    totp_last_step: 1,
  })
  // Neither can sign in, so neither could approve.
  await addUser(household, { setup_code_hash: Buffer.from('x') })
  await addUser(household, { password_hash: 'set', switched_off_at: new Date() })
  await signInAs(id)
  await db.insertInto('sign_in_attempts').values({ user_id: id, address: 'unknown', attempts: 5 }).execute()

  const { status, stdout } = await admin('reset', '--username', 'budi')
  expect(status).toBe(0)
  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  const user = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  expect(user).toMatchObject({ password_hash: null, totp_secret: null, totp_last_step: null })
  expect(user.setup_code_hash).toEqual(hashSetupCode(code))
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([{ kind: 'admin_reset', actor_user_id: null, subject_user_id: id, detail: null }])
})

test('reset refuses when another user could approve it, for an unknown user and for a switched-off one', async () => {
  const household = await addHousehold()
  await addUser(household, { username: 'budi', password_hash: 'set' })
  await addUser(await addHousehold(household), { password_hash: 'set' })
  await addUser(await addHousehold(), { username: 'siti', password_hash: 'set', switched_off_at: new Date() })
  const before = await users()

  for (const [username, reason] of [
    ['budi', '1 other user(s) could approve'],
    ['nobody', 'no such user'],
    ['siti', 'switched off'],
  ]) {
    const { status, stdout, stderr } = await admin('reset', '--username', username)
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' })
    expect(stderr).toContain(reason)
  }
  expect(await users()).toEqual(before)
  expect(await events()).toEqual([])
})
````


In `package.json`, add this line to `scripts`, between `db:reset` and `check`:

```json
    "admin": "bash scripts/with-env.sh node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts",
```

- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- scripts/admin.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

Run: `npm run admin; echo "exit $?"`
Expected: the usage and `exit 1`. Do not run `init` or `reset` by hand: they would write to the shared development database.

- [ ] **Step 3: Commit**

```bash
git add scripts/admin.ts scripts/admin.test.ts package.json
git commit -m "feat: the administrator's command (#11)"
```

- [ ] **Step 4: Prove the tests**

In `scripts/admin.test.ts`:

| Break | Fails |
|---|---|
| delete the check of `approvers.rowCount` | `reset refuses when another user could approve it, ...` |
| delete the line that deletes from `sessions` | `reset gives a user alone in the related households ...` |
| delete the check after `select from users limit 1` | `init creates the first household ..., and works once` |
| delete the check of `names.includes(null)` | `init refuses a name of spaces` |

### Task 6: Signing in, the setup and signing out

**Files:**
- Create: `src/modules/access/sign-in.ts`
- Test: `src/modules/access/sign-in.test.ts`

**Interfaces:**
- Depends: 1, 3, 4, 5
- Model: standard
- Consumes: the tables, `test-support.ts` and `qrcode` from Task 1; every rule module from Task 3; `requireUser`, `writeEvent`, `createSession`, `endSession`, `setSignedInCookies`, `currentUser` from Task 4; `scripts/admin.ts` from Task 5, in one test.
- Produces: the server actions `signIn(previous, form)`, `startSetup(previous, form)`, `finishSetup(previous, form)`, `signOut()` and the types `SignInAnswer`, `SetupStart`, `SetupAnswer`. Form fields: `username`, `password`, `code`; `username`, `setupCode`; `username`, `setupCode`, `key`, `password`, `repeatPassword`, `code`.

- [ ] **Step 1: Take over the files**

File `src/modules/access/sign-in.ts`:

````ts
'use server'

import { db } from '@/db/client'
import { isLocale, localeCookie } from '@/i18n/locales'
import { sql } from 'kysely'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import QRCode from 'qrcode'
import { requireUser } from './check'
import { writeEvent } from './events'
import { hashPassword, isPassword, isPasswordLength } from './password'
import { seal, unseal } from './secret-box'
import { createSession, endSession, setSignedInCookies } from './session'
import { hashSetupCode } from './setup-code'
import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'
import { cleanUsername } from './username'

export type SignInAnswer = { ok: false; error: 'failed' | 'locked'; username: string } | null
export type SetupStart =
  | { ok: false; error: 'invalid'; username: string }
  | { ok: true; username: string; setupCode: string; key: string; qr: string }
  | null
export type SetupAnswer = {
  ok: false
  error: 'invalid' | 'passwordLength' | 'passwordMismatch' | 'codeWrong'
} | null

const ATTEMPTS = 5

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Counts an attempt before anything is checked, so attempts sent at once cannot pass the lock. Null during a lock. */
async function countAttempt(user_id: string) {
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

export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAnswer> {
  const refuse = (error: 'failed' | 'locked') => ({ ok: false, error, username: field(form, 'username') }) as const

  const username = cleanUsername(field(form, 'username'))
  const user = username
    ? await db.selectFrom('users').selectAll().where('username', '=', username).executeTakeFirst()
    : undefined
  if (!user) return refuse('failed')
  const attempt = await countAttempt(user.id)
  if (!attempt) return refuse('locked')

  const { id, password_hash, totp_secret, totp_last_step } = user
  let step: number | null = null
  if (
    !user.switched_off_at &&
    password_hash &&
    totp_secret &&
    (await isPassword(field(form, 'password'), password_hash))
  ) {
    const last = totp_last_step === null ? null : Number(totp_last_step)
    step = acceptedStep(unseal(totp_secret), field(form, 'code'), last)
  }

  const token =
    step !== null &&
    (await db.transaction().execute(async (trx) => {
      const { numUpdatedRows } = await trx
        .updateTable('users')
        .set({ totp_last_step: step })
        .where('id', '=', id)
        // A reset in the meantime took this password away.
        .where('password_hash', '=', password_hash)
        .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
        .executeTakeFirst()
      if (!numUpdatedRows) return false
      await trx
        .deleteFrom('sign_in_attempts')
        .where('user_id', '=', id)
        .where('address', '=', attempt.address)
        .execute()
      await writeEvent(trx, { kind: 'sign_in', actor: id })
      return createSession(trx, id)
    }))
  if (!token) {
    await writeEvent(db, { kind: attempt.last ? 'sign_in_locked' : 'sign_in_failed', subject: id })
    return refuse('failed')
  }

  await setSignedInCookies(token, user.locale)
  redirect('/')
}

/** The user whose setup code this is. */
async function findSetup(form: FormData) {
  const username = cleanUsername(field(form, 'username'))
  if (!username) return undefined
  return db
    .selectFrom('users')
    .select('id')
    .where('username', '=', username)
    .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
    .where('setup_code_expires_at', '>', sql<Date>`now()`)
    .where('switched_off_at', 'is', null)
    .executeTakeFirst()
}

/** Step one of the setup. Nothing is stored: the new key travels in the form of step two. */
export async function startSetup(_: SetupStart, form: FormData): Promise<SetupStart> {
  const typed = field(form, 'username')
  if (!(await findSetup(form))) return { ok: false, error: 'invalid', username: typed }

  const username = cleanUsername(typed)!
  const key = toBase32(newKey())
  const qr = await QRCode.toDataURL(keyAddress(username, key))
  return { ok: true, username, setupCode: field(form, 'setupCode'), key, qr }
}

export async function finishSetup(_: SetupAnswer, form: FormData): Promise<SetupAnswer> {
  const found = await findSetup(form)
  if (!found) return { ok: false, error: 'invalid' }
  const password = field(form, 'password')
  if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' }
  if (password !== field(form, 'repeatPassword')) return { ok: false, error: 'passwordMismatch' }
  const key = fromBase32(field(form, 'key'))
  const step = key && acceptedStep(key, field(form, 'code'), null)
  if (!key || step === null) return { ok: false, error: 'codeWrong' }

  const password_hash = await hashPassword(password)
  const chosen = (await cookies()).get(localeCookie)?.value
  const done = await db.transaction().execute(async (trx) => {
    const user = await trx
      .updateTable('users')
      .set({
        password_hash,
        totp_secret: seal(key),
        totp_last_step: step,
        setup_code_hash: null,
        setup_code_expires_at: null,
        ...(isLocale(chosen) && { locale: chosen }),
      })
      .where('id', '=', found.id)
      // Of two sent at once the second finds the code used.
      .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
      .returning(['id', 'locale'])
      .executeTakeFirst()
    if (!user) return null
    await trx.deleteFrom('sessions').where('user_id', '=', user.id).execute()
    await writeEvent(trx, { kind: 'setup_done', actor: user.id })
    return { token: await createSession(trx, user.id), locale: user.locale }
  })
  if (!done) return { ok: false, error: 'invalid' }

  await setSignedInCookies(done.token, done.locale)
  redirect('/')
}

export async function signOut() {
  const { id } = await requireUser()
  await endSession()
  await writeEvent(db, { kind: 'sign_out', actor: id })
  redirect('/sign-in')
}
````

File `src/modules/access/sign-in.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { hashPassword } from './password'
import { seal } from './secret-box'
import { currentUser } from './session'
import { hashSetupCode, newSetupCode } from './setup-code'
import { finishSetup, signIn, signOut, startSetup } from './sign-in'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'
import { codeAt, fromBase32, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const password = 'one long example'
const key = newKey()
// Cheap, because these tests check the password many times.
const password_hash = await hashPassword(password, { log: 10, r: 8, p: 1 })

let user: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  setHeaders({ 'x-forwarded-for': '10.0.0.9, 10.0.0.1' })
  const totp_secret = seal(key)
  user = await addUser(await addHousehold(), { username: 'budi', password_hash, totp_secret, locale: 'en' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const code = () => codeAt(key, stepAt())
/** No code that is accepted now, whatever the time is. */
const wrongCode = () => {
  const near = [-2, -1, 0, 1, 2].map((away) => codeAt(key, stepAt() + away))
  return ['000000', '000001', '000002', '000003', '000004', '000005'].find((other) => !near.includes(other))!
}
const attempt = (more: Record<string, string> = {}) =>
  signIn(null, formOf({ username: 'budi', password, code: code(), ...more }))
const answer = (error: string, username = 'budi') => ({ ok: false, error, username })

const events = async () => {
  const rows = await db.selectFrom('access_events').selectAll().orderBy('id').execute()
  return rows.map(({ kind, actor_user_id, subject_user_id, detail }) => [kind, actor_user_id, subject_user_id, detail])
}
const row = () => db.selectFrom('users').selectAll().where('id', '=', user).executeTakeFirstOrThrow()

test('signs in, remembers the language and writes the event', async () => {
  await expect(attempt({ username: ' Budi ' })).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ id: user })
  expect(cookieOf('locale')?.value).toBe('en')
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([['sign_in', user, null, null]])
})

test('every refusal gives the same answer', async () => {
  const known = answer('failed')
  expect(await attempt({ password: 'another example' })).toEqual(known)
  expect(await attempt({ code: wrongCode() })).toEqual(known)
  expect(await attempt({ username: 'nobody' })).toEqual(answer('failed', 'nobody'))
  expect(await attempt({ username: 'no user\0' })).toEqual(answer('failed', 'no user\0'))
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  expect(await attempt()).toEqual(known)
  await db.updateTable('users').set({ switched_off_at: null, password_hash: null }).execute()
  expect(await attempt()).toEqual(known)

  expect(cookieOf('session')).toBeUndefined()
  // Nothing is written for a name that no user has.
  expect(await events()).toEqual(Array(4).fill(['sign_in_failed', null, user, null]))
})

test('a code works once, also when it is sent twice at the same time', async () => {
  const same = code()
  const both = await Promise.allSettled([attempt({ code: same }), attempt({ code: same })])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(await attempt({ code: same })).toEqual(answer('failed'))
  expect(await db.selectFrom('sessions').selectAll().execute()).toHaveLength(1)
})

test('the fifth failure locks the user at that address for 15 minutes, and nowhere else', async () => {
  for (let i = 0; i < 5; i++) expect(await attempt({ password: 'wrong' })).toEqual(answer('failed'))
  expect(await attempt()).toEqual(answer('locked'))
  expect((await events()).map(([kind]) => kind)).toEqual([...Array(4).fill('sign_in_failed'), 'sign_in_locked'])

  setHeaders({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' })
  await expect(attempt()).rejects.toThrow('redirect to /')

  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  await db.updateTable('users').set({ totp_last_step: null }).execute()
  const passed = (minutes: number) =>
    sql`update sign_in_attempts set locked_until = locked_until - ${minutes} * interval '1 minute'`.execute(db)
  await passed(14)
  expect(await attempt()).toEqual(answer('locked'))
  await passed(1)
  expect(await attempt({ password: 'wrong' })).toEqual(answer('failed'))
  await expect(attempt()).rejects.toThrow('redirect to /')
})

test('the fifth attempt may itself succeed', async () => {
  for (let i = 0; i < 4; i++) await attempt({ password: 'wrong' })
  await expect(attempt()).rejects.toThrow('redirect to /')
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
})

test('of ten attempts at once from one address five are checked', async () => {
  const answers = await Promise.all(Array.from({ length: 10 }, () => attempt({ password: 'wrong' })))
  expect(answers.map((given) => given?.error).sort()).toEqual([...Array(5).fill('failed'), ...Array(5).fill('locked')])
})

test('without the address header the address is `unknown`', async () => {
  setHeaders({})
  await attempt({ password: 'wrong' })
  const [{ address }] = await db.selectFrom('sign_in_attempts').selectAll().execute()
  expect(address).toBe('unknown')
})

test('signing out ends the session and writes the event', async () => {
  await signInAs(user)
  await expect(signOut()).rejects.toThrow('redirect to /sign-in')
  expect(cookieOf('session')).toBeUndefined()
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([['sign_out', user, null, null]])
  await expect(signOut()).rejects.toThrow('redirect to /sign-in')
})

async function giveSetupCode(expires = new Date(Date.now() + 60_000)) {
  const setupCode = newSetupCode()
  const setup = { setup_code_hash: hashSetupCode(setupCode), setup_code_expires_at: expires }
  await db
    .updateTable('users')
    .set({ ...setup, password_hash: null, totp_secret: null })
    .execute()
  return setupCode
}

const start = (setupCode: string, username = 'budi') => startSetup(null, formOf({ username, setupCode }))
const chosen = 'another long example'
const finish = (setupCode: string, more: Record<string, string> = {}) => {
  const own = newKey()
  const fields = { password: chosen, repeatPassword: chosen, key: toBase32(own), code: codeAt(own, stepAt()) }
  return finishSetup(null, formOf({ username: 'budi', setupCode, ...fields, ...more }))
}

test('the setup shows a new key, stores nothing before the last step, and signs in', async () => {
  const setupCode = await giveSetupCode()
  const before = await row()
  await signInAs(user)
  setCookie('locale', 'zh')

  const started = await start(` ${setupCode.toLowerCase()} `, ' BUDI ')
  if (!started?.ok) throw new Error('the setup did not start')
  expect(started.username).toBe('budi')
  expect(started.qr).toMatch(/^data:image\/png;base64,/)
  const own = fromBase32(started.key)!
  expect(own).toHaveLength(20)
  expect(await row()).toEqual(before)

  const step = stepAt()
  await expect(finish(setupCode, { key: started.key, code: codeAt(own, step) })).rejects.toThrow('redirect to /')
  const after = await row()
  expect(after).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, locale: 'zh' })
  expect(after.password_hash).toMatch(/^scrypt\$17\$8\$1\$/)
  expect(after.totp_secret!.includes(own)).toBe(false)
  expect(after.totp_last_step).toBe(String(step))

  expect(await currentUser()).toMatchObject({ id: user, locale: 'zh' })
  expect(cookieOf('locale')?.value).toBe('zh')
  expect(await db.selectFrom('sessions').selectAll().execute()).toHaveLength(1)
  expect(await events()).toEqual([['setup_done', user, null, null]])

  const again = { username: 'budi', password: chosen }
  expect(await signIn(null, formOf({ ...again, code: codeAt(own, step) }))).toEqual(answer('failed'))
  await expect(signIn(null, formOf({ ...again, code: codeAt(own, step + 1) }))).rejects.toThrow('redirect to /')
})

test('without a chosen language the setup keeps the one of the user', async () => {
  setCookie('locale', 'fr')
  await expect(finish(await giveSetupCode())).rejects.toThrow('redirect to /')
  expect((await row()).locale).toBe('en')
})

test('a wrong, expired or used code and a switched-off user are refused at both steps', async () => {
  const refused = async (setupCode: string) => {
    expect(await start(setupCode)).toEqual({ ok: false, error: 'invalid', username: 'budi' })
    expect(await finish(setupCode)).toEqual({ ok: false, error: 'invalid' })
  }
  await refused(newSetupCode())
  await refused(await giveSetupCode(new Date(Date.now() - 1000)))

  const setupCode = await giveSetupCode()
  expect(await start(setupCode, 'nobody')).toMatchObject({ error: 'invalid' })
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  await refused(setupCode)
  await db.updateTable('users').set({ switched_off_at: null }).execute()
  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
  await refused(setupCode)
})

test('a setup code sent twice at once finishes one setup', async () => {
  const setupCode = await giveSetupCode()
  const both = await Promise.allSettled([finish(setupCode), finish(setupCode)])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'fulfilled')).toMatchObject({ value: { ok: false, error: 'invalid' } })
  expect(await events()).toEqual([['setup_done', user, null, null]])
})

test.each([
  ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
  ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ['a wrong code', { code: 'abcdef' }, 'codeWrong'],
  ['a malformed key', { key: 'A' }, 'codeWrong'],
])('the setup refuses %s and stores nothing', async (_, more, error) => {
  const setupCode = await giveSetupCode()
  const before = await row()
  expect(await finish(setupCode, more)).toEqual({ ok: false, error })
  expect(await row()).toEqual(before)
  expect(await events()).toEqual([])
})

test("the code that the administrator's `init` prints finishes the setup", async () => {
  await resetDatabase()
  const args = ['--household', 'Rumah Contoh', '--country', 'AU', '--username', 'siti', '--display-name', 'Siti Contoh']
  const { stdout } = spawnSync('node', ['scripts/admin.ts', 'init', ...args], { encoding: 'utf8' })
  const [setupCode] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  await expect(finish(setupCode, { username: 'siti' })).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ username: 'siti', displayName: 'Siti Contoh' })
})
````


- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/sign-in.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/access/sign-in.ts src/modules/access/sign-in.test.ts
git commit -m "feat: signing in, the setup and signing out (#11)"
```

- [ ] **Step 4: Prove the tests**

In `src/modules/access/sign-in.test.ts`:

| Break | Fails |
|---|---|
| in `countAttempt`, delete the line `where past.locked_until is null or past.locked_until <= now()` | `of ten attempts at once from one address five are checked` |
| in `countAttempt`, use `.at(0)` in place of `.at(-1)` | `the fifth failure locks the user at that address ...` |
| in `signIn`, delete the `where` with `eb.or` and pass `null` in place of `last` | `a code works once, ...` |
| in `signIn`, drop `!user.switched_off_at &&` | `every refusal gives the same answer` |
| in `finishSetup`, delete the `where` on `setup_code_hash` | `a setup code sent twice at once finishes one setup` |
| in `finishSetup`, delete the line that deletes from `sessions` | `the setup shows a new key, ...` |
| in `findSetup`, delete the `where` on `setup_code_expires_at` | `a wrong, expired or used code ...` |

### Task 7: The household page

**Files:**
- Create: `src/modules/access/households.ts`
- Create: `src/modules/access/taxpayer-forms.tsx`
- Create: `src/components/ui/denied.tsx`
- Create: `src/components/ui/form-error.tsx`
- Modify: `src/app/(app)/households/page.tsx`
- Test: `src/modules/access/households.test.tsx`

**Interfaces:**
- Depends: 1, 3, 4
- Model: standard
- Consumes: the tables, screen text and `test-support.ts` from Task 1; `cleanName` from Task 3; `check.ts`, `guarded` and `writeEvent` from Task 4.
- Produces: `<Denied />`; `<FormError text?: string />` in `src/components/ui/form-error.tsx`; `ownHousehold()`, `addTaxpayer(previous, form)`, `renameTaxpayer(previous, form)`; the page `/households`.

- [ ] **Step 1: Take over the files**

The page file exists already; its new content replaces it.

File `src/modules/access/households.ts`:

````ts
import { db } from '@/db/client'
import { revalidatePath } from 'next/cache'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, authorize, can, filterAllowed, requireUser } from './check'
import { writeEvent } from './events'
import { guarded } from './guard'
import { cleanName } from './username'

/** What the household page shows of the signed-in user's own household; null when they may not see it. */
export async function ownHousehold() {
  const user = await requireUser()
  const household = { household: user.householdId }
  if (!(await can('access.household.view', household))) return null

  const { name, country } = await db
    .selectFrom('households')
    .select(['name', 'country'])
    .where('id', '=', user.householdId)
    .executeTakeFirstOrThrow()
  const users = (await can('access.user.view', household))
    ? await db
        .selectFrom('users')
        .select(['id', 'display_name as name'])
        .where('household_id', '=', user.householdId)
        .where('switched_off_at', 'is', null)
        .orderBy('display_name')
        .execute()
    : []
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'kind'])
    .where('household_id', '=', user.householdId)
    .orderBy('name')
    .execute()
  const self = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('keeper_user_id', '=', user.id)
    .where('is_self', '=', true)
    .executeTakeFirst()

  return {
    name,
    country,
    users,
    taxpayers: await filterAllowed('access.taxpayer.view', taxpayers, ({ id }) => ({ taxpayer: id })),
    hasSelf: self !== undefined,
  }
}

export type TaxpayerAnswer = { ok: true } | { ok: false; error: 'denied' | 'nameLength' } | null

export async function addTaxpayer(_: TaxpayerAnswer, form: FormData): Promise<TaxpayerAnswer> {
  'use server'
  return guarded(async () => {
    const { id: keeper_user_id, householdId: household_id } = await requireUser()
    await authorize('access.taxpayer.create', { household: household_id })
    const kind = form.get('kind')
    if (kind !== 'person' && kind !== 'business') throw new AccessDenied('an unknown kind of taxpayer')
    const name = cleanName(String(form.get('name') ?? ''))
    if (!name) return { ok: false, error: 'nameLength' }

    const is_self = kind === 'person' && form.has('isSelf')
    try {
      await db.transaction().execute(async (trx) => {
        const { id } = await trx
          .insertInto('taxpayers')
          .values({ household_id, keeper_user_id, kind, name, is_self })
          .returning('id')
          .executeTakeFirstOrThrow()
        await writeEvent(trx, { kind: 'taxpayer_created', actor: keeper_user_id, detail: { taxpayer: id } })
      })
    } catch (error) {
      if (error instanceof DatabaseError && error.constraint === 'taxpayers_one_self_per_keeper') {
        throw new AccessDenied('the user keeps a record of their own person already')
      }
      throw error
    }
    revalidatePath('/households')
    return { ok: true }
  })
}

export async function renameTaxpayer(_: TaxpayerAnswer, form: FormData): Promise<TaxpayerAnswer> {
  'use server'
  return guarded(async () => {
    const { id: actor } = await requireUser()
    const taxpayer = String(form.get('taxpayer') ?? '')
    await authorize('access.taxpayer.edit', { taxpayer })
    const name = cleanName(String(form.get('name') ?? ''))
    if (!name) return { ok: false, error: 'nameLength' }

    await db.transaction().execute(async (trx) => {
      await trx.updateTable('taxpayers').set({ name }).where('id', '=', taxpayer).execute()
      await writeEvent(trx, { kind: 'taxpayer_renamed', actor, detail: { taxpayer } })
    })
    revalidatePath('/households')
    return { ok: true }
  })
}
````

File `src/modules/access/taxpayer-forms.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Checkbox, CheckboxField } from '@/components/catalyst/checkbox'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import type { TaxpayerAnswer } from './households'

type Action = (previous: TaxpayerAnswer, form: FormData) => Promise<TaxpayerAnswer>

function Refusal({ answer }: { answer: TaxpayerAnswer }) {
  const t = useTranslations('access')
  if (!answer || answer.ok) return <FormError />
  return <FormError text={answer.error === 'denied' ? t('denied') : t('taxpayers.nameLength')} />
}

export function AddTaxpayerForm({ action, offerSelf }: { action: Action; offerSelf: boolean }) {
  const t = useTranslations('access.taxpayers')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} aria-label={t('add')} className="max-w-md space-y-6">
      <Field>
        <Label>{t('name')}</Label>
        <Input name="name" required />
      </Field>
      <Field>
        <Label>{t('kind')}</Label>
        <Select name="kind">
          <option value="person">{t('person')}</option>
          <option value="business">{t('business')}</option>
        </Select>
      </Field>
      {offerSelf && (
        <CheckboxField>
          <Checkbox name="isSelf" />
          <Label>{t('isSelf')}</Label>
        </CheckboxField>
      )}
      <Refusal answer={answer} />
      <Button type="submit" disabled={pending}>
        {t('add')}
      </Button>
    </form>
  )
}

export function RenameTaxpayerForm({ action, id, name }: { action: Action; id: string; name: string }) {
  const t = useTranslations('access.taxpayers')
  const [answer, submit, pending] = useActionState(action, null)

  return (
    <form action={submit} className="space-y-2">
      <input type="hidden" name="taxpayer" value={id} />
      <div className="flex gap-2">
        <Input name="name" aria-label={t('name')} defaultValue={name} required />
        <Button type="submit" outline disabled={pending}>
          {t('save')}
        </Button>
      </div>
      <Refusal answer={answer} />
    </form>
  )
}
````

File `src/components/ui/denied.tsx`:

````tsx
import { useTranslations } from 'next-intl'
import { EmptyState } from './empty-state'

/** What a page shows in place of something the user may not see. */
export function Denied() {
  const t = useTranslations('access')

  return <EmptyState>{t('denied')}</EmptyState>
}
````

File `src/components/ui/form-error.tsx`:

````tsx
/** Why a form was not accepted. The place is there from the start, so a screen reader reads the text out when it comes. */
export function FormError({ text }: { text?: string }) {
  return (
    <p role="alert" className="text-base/6 text-red-600 empty:hidden sm:text-sm/6 dark:text-red-500">
      {text}
    </p>
  )
}
````

File `src/app/(app)/households/page.tsx`:

````tsx
import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { addTaxpayer, ownHousehold, renameTaxpayer } from '@/modules/access/households'
import { AddTaxpayerForm, RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function HouseholdsPage() {
  await requireUser()
  const household = await ownHousehold()
  if (!household) return <Denied />

  const common = await getTranslations('common')
  const t = await getTranslations('access')
  const countries = new Intl.DisplayNames(await getLocale(), { type: 'region' })

  return (
    <>
      <PageHeader title={common('nav.households')} />
      <div className="mt-8 space-y-10">
        <section>
          <Subheading>{household.name}</Subheading>
          <Text>
            {t('household.country')}: {countries.of(household.country)}
          </Text>
        </section>

        <section>
          <Subheading>{t('household.users')}</Subheading>
          <ul className="mt-2">
            {household.users.map(({ id, name }) => (
              <li key={id}>
                <Text>{name}</Text>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <Subheading>{t('taxpayers.title')}</Subheading>
          {household.taxpayers.length === 0 && <Text className="mt-2">{t('taxpayers.none')}</Text>}
          <ul className="mt-4 max-w-md space-y-6">
            {household.taxpayers.map(({ id, name, kind }) => (
              <li key={id} className="space-y-2">
                <Text>
                  <Strong>{name}</Strong> · {kind === 'person' ? t('taxpayers.person') : t('taxpayers.business')}
                </Text>
                <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <Subheading>{t('taxpayers.add')}</Subheading>
          <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} />
        </section>
      </div>
    </>
  )
}
````

File `src/modules/access/households.test.tsx`:

````tsx
import HouseholdsPage from '@/app/(app)/households/page'
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { decide } from './decide'
import { addTaxpayer, renameTaxpayer } from './households'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Outside a server component next-intl exports stand-ins that throw.
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'en', messages: await loadMessages('en'), namespace }),
}))
vi.mock('./decide', { spy: true })

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold(await addHousehold())
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  siti = await addUser(household, { display_name: 'Siti Contoh' })
  await signInAs(budi)
})

async function page() {
  const content = await HouseholdsPage()
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  return html.replaceAll('&#x27;', "'")
}

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const add = (fields: Record<string, string>) => addTaxpayer(null, formOf(fields))
const rename = (taxpayer: string, name: string) => renameTaxpayer(null, formOf({ taxpayer, name }))

const taxpayers = () =>
  db
    .selectFrom('taxpayers')
    .select(['household_id', 'keeper_user_id', 'name', 'kind', 'is_self'])
    .orderBy('created_at')
    .execute()
const events = () => db.selectFrom('access_events').select(['kind', 'actor_user_id', 'detail']).orderBy('id').execute()
const denied = { ok: false, error: 'denied' }

test('shows the household, its users and only the taxpayers the user keeps', async () => {
  await addTaxpayerOf(budi, household, 'Toko Contoh')
  await addTaxpayerOf(siti, household, 'Rahasia Contoh')
  await addUser(household, { display_name: 'Tidak Aktif', switched_off_at: new Date() })
  await addUser(await addHousehold(), { display_name: 'Orang Lain' })

  const html = await page()
  for (const text of [
    'Rumah Contoh',
    'Country: Indonesia',
    'Budi Contoh',
    'Siti Contoh',
    'Toko Contoh',
    'This is me',
  ]) {
    expect(html).toContain(text)
  }
  for (const text of ['Rahasia Contoh', 'Tidak Aktif', 'Orang Lain', 'No taxpayers yet']) {
    expect(html).not.toContain(text)
  }
})

test('without a taxpayer it says so, and with a record of oneself the box is gone', async () => {
  expect(await page()).toContain('No taxpayers yet.')
  await add({ name: 'Budi Contoh', kind: 'person', isSelf: 'on' })
  const html = await page()
  expect(html).not.toContain('No taxpayers yet.')
  expect(html).not.toContain('This is me')
})

test('whoever may not see the household gets the refusal and nothing else', async () => {
  vi.mocked(decide).mockResolvedValueOnce(false)
  const html = await page()
  expect(html).toContain('You do not have access.')
  expect(html).not.toContain('Rumah Contoh')
})

test('adds a person and a business, kept by the user, and writes the events', async () => {
  expect(await add({ name: ' Budi Contoh ', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
  // The box is ignored for a business.
  expect(await add({ name: 'Toko Contoh', kind: 'business', isSelf: 'on' })).toEqual({ ok: true })

  const own = { household_id: household, keeper_user_id: budi }
  expect(await taxpayers()).toEqual([
    { ...own, name: 'Budi Contoh', kind: 'person', is_self: true },
    { ...own, name: 'Toko Contoh', kind: 'business', is_self: false },
  ])
  const written = await events()
  expect(written.map(({ kind, actor_user_id }) => [kind, actor_user_id])).toEqual([
    ['taxpayer_created', budi],
    ['taxpayer_created', budi],
  ])
  const { id } = await db.selectFrom('taxpayers').select('id').where('is_self', '=', true).executeTakeFirstOrThrow()
  expect(written[0].detail).toEqual({ taxpayer: id })
})

test('a second record of oneself and an unknown kind are denied, and nothing is stored', async () => {
  await add({ name: 'Budi Contoh', kind: 'person', isSelf: 'on' })
  expect(await add({ name: 'Budi Lagi', kind: 'person', isSelf: 'on' })).toEqual(denied)
  expect(await add({ name: 'Contoh', kind: 'trust' })).toEqual(denied)
  expect(await add({ name: 'Contoh' })).toEqual(denied)
  expect(await taxpayers()).toHaveLength(1)
  expect(await events()).toHaveLength(1)
})

test('renames a taxpayer the user keeps and no other', async () => {
  const own = await addTaxpayerOf(budi, household, 'Lama')
  const other = await addTaxpayerOf(siti, household, 'Rahasia Contoh')
  expect(await rename(own, ' Baru ')).toEqual({ ok: true })
  for (const id of [other, randomUUID(), 'x', '']) expect(await rename(id, 'Baru')).toEqual(denied)

  expect((await taxpayers()).map(({ name }) => name)).toEqual(['Baru', 'Rahasia Contoh'])
  expect(await events()).toEqual([{ kind: 'taxpayer_renamed', actor_user_id: budi, detail: { taxpayer: own } }])
})

test.each(['   ', 'x'.repeat(101)])('the name %j is refused', async (name) => {
  const own = await addTaxpayerOf(budi, household, 'Lama')
  const refused = { ok: false, error: 'nameLength' }
  expect(await add({ name, kind: 'person' })).toEqual(refused)
  expect(await rename(own, name)).toEqual(refused)
  expect((await taxpayers()).map((taxpayer) => taxpayer.name)).toEqual(['Lama'])
  expect(await events()).toEqual([])
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  await expect(HouseholdsPage()).rejects.toThrow('redirect to /sign-in')
  await expect(add({ name: 'Contoh', kind: 'person' })).rejects.toThrow('redirect to /sign-in')
  await expect(rename(randomUUID(), 'Contoh')).rejects.toThrow('redirect to /sign-in')
})
````


- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/households.test.tsx`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/access src/components/ui "src/app/(app)/households/page.tsx"
git commit -m "feat: the household page (#11)"
```

- [ ] **Step 4: Prove the tests**

In `src/modules/access/households.test.tsx`:

| Break | Fails |
|---|---|
| `households.ts`: return `taxpayers` without `filterAllowed` | `shows the household, its users and only the taxpayers the user keeps` |
| `households.ts`: drop the `where` on `switched_off_at` | the same test |
| `households.ts`: drop `kind === 'person' &&` from `is_self` | `adds a person and a business, ...` |
| `households.ts`: delete the `authorize` line of `renameTaxpayer` | `renames a taxpayer the user keeps and no other` |
| `households.ts`: rethrow without the check of `error.constraint` | `a second record of oneself and an unknown kind are denied, ...` |
| the page: `offerSelf` always true | `without a taxpayer it says so, ...` |

### Task 8: The language of a user, the cookie's renewal and the error page

**Files:**
- Modify: `src/i18n/request.ts`
- Modify: `src/i18n/actions.ts`
- Create: `src/proxy.ts`
- Create: `src/app/error.tsx`
- Test: `src/i18n/language.test.ts`
- Test: `src/proxy.test.ts`

**Interfaces:**
- Depends: 1, 4
- Model: cheapest
- Consumes: `test-support.ts`, `resetDatabase` and the text `error.generic` from Task 1; `currentUser`, `sessionCookie`, `sessionCookieOptions` and `localeCookieOptions` from Task 4.
- Produces: the language of a signed-in user from `users.locale`; `setLocale(value)` writes it too; `proxy(request)`.

- [ ] **Step 1: Take over the files**

The files that exist already are replaced. In `language.test.ts` the mock of the cookies gives way to `test-support.ts`; every case it had is still there (the spec's §2, "A user's language").

File `src/i18n/request.ts`:

````ts
import { currentUser } from '@/modules/access/check'
import { getRequestConfig } from 'next-intl/server'
import { cookies } from 'next/headers'
import { defaultLocale, isLocale, localeCookie } from './locales'
import { loadMessages } from './messages'

export default getRequestConfig(async () => {
  const chosen = (await cookies()).get(localeCookie)?.value
  // The language stored with the user goes first. The error page needs a language too, so a failed read is no failure here.
  const user = await currentUser().catch(() => null)
  const locale = user?.locale ?? (isLocale(chosen) ? chosen : defaultLocale)

  return { locale, messages: await loadMessages(locale) }
})
````

File `src/i18n/actions.ts`:

````ts
'use server'

import { db } from '@/db/client'
import { currentUser } from '@/modules/access/check'
import { cookies } from 'next/headers'
import { isLocale, localeCookie, localeCookieOptions } from './locales'

/**
 * Remembers the language: with the user when somebody is signed in, and in the cookie for the sign-in pages. Setting a
 * cookie in a server action makes Next.js render the open page again.
 */
export async function setLocale(value: string) {
  if (!isLocale(value)) return
  const user = await currentUser()
  if (user) await db.updateTable('users').set({ locale: value }).where('id', '=', user.id).execute()
  const store = await cookies()
  store.set(localeCookie, value, localeCookieOptions)
}
````

File `src/i18n/language.test.ts`:

````ts
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, signInAs } from '@/modules/access/test-support'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { setLocale } from './actions'
import request from './request'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
// Outside a server component next-intl exports a stand-in that throws; the real one returns its argument.
vi.mock('next-intl/server', () => ({ getRequestConfig: (config: unknown) => config }))

const shown = () => request({ requestLocale: Promise.resolve(undefined) })

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
})
afterEach(() => {
  vi.restoreAllMocks()
})

test.each([undefined, '', 'fr', 'EN'])('the cookie %j gives Indonesian', async (value) => {
  if (value !== undefined) setCookie('locale', value)
  expect(await shown()).toMatchObject({ locale: 'id', messages: { common: { nav: { home: 'Beranda' } } } })
})

test('the cookie zh gives Chinese', async () => {
  setCookie('locale', 'zh')
  expect(await shown()).toMatchObject({ locale: 'zh', messages: { common: { nav: { home: '首页' } } } })
})

test('a signed-in user gets the language stored with them, and a signed-out one that of the cookie', async () => {
  const user = await addUser(await addHousehold(), { locale: 'en' })
  setCookie('locale', 'id')
  expect(await shown()).toMatchObject({ locale: 'id' })
  await signInAs(user)
  expect(await shown()).toMatchObject({ locale: 'en' })
})

test('when the user cannot be read the cookie decides', async () => {
  setCookie('locale', 'zh')
  setCookie('session', 'any')
  vi.spyOn(db, 'selectFrom').mockImplementation(() => {
    throw new Error('no database')
  })
  expect(await shown()).toMatchObject({ locale: 'zh' })
})

test('setLocale remembers one of the three languages for a year', async () => {
  await setLocale('en')
  expect(cookieOf('locale')).toEqual({
    name: 'locale',
    value: 'en',
    options: { maxAge: 31_536_000, sameSite: 'lax', path: '/' },
  })
})

test('setLocale changes the language of the signed-in user and of nobody else', async () => {
  const household = await addHousehold()
  const user = await addUser(household)
  const other = await addUser(household)
  await signInAs(user)
  await setLocale('zh')

  const languages = await db.selectFrom('users').select(['id', 'locale']).execute()
  expect(new Map(languages.map(({ id, locale }) => [id, locale]))).toEqual(
    new Map([
      [user, 'zh'],
      [other, 'id'],
    ])
  )
  expect(await shown()).toMatchObject({ locale: 'zh' })
})

test.each(['fr', '', 'EN'])('setLocale ignores %j', async (value) => {
  await setLocale(value)
  expect(cookieOf('locale')).toBeUndefined()
})
````

File `src/proxy.ts`:

````ts
import { NextResponse, type NextRequest } from 'next/server'
import { sessionCookie, sessionCookieOptions } from './modules/access/session-cookie'

/**
 * Sends the session cookie again with every page, so a device in use is never signed out by the cookie's own end date. It
 * decides nothing. A POST is left alone, so a sign-out keeps the cookie deleted; so are the sign-in pages, where a late
 * answer could put an old token over the new one.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next()
  const token = request.cookies.get(sessionCookie)?.value
  if (token && request.method === 'GET' && !/^\/sign-in(\/|$)/.test(request.nextUrl.pathname)) {
    response.cookies.set(sessionCookie, token, sessionCookieOptions(request.headers))
  }
  return response
}

export const config = { matcher: '/((?!_next/).*)' }
````

File `src/proxy.test.ts`:

````ts
import { NextRequest } from 'next/server'
import { expect, test } from 'vitest'
import { proxy } from './proxy'

function answer(path: string, { method = 'GET', cookie = 'session=abc; locale=en', protocol = 'https' } = {}) {
  const headers = { cookie, 'x-forwarded-proto': protocol }
  return proxy(new NextRequest(`http://treasury.test${path}`, { method, headers })).headers.getSetCookie()
}

test.each(['/', '/books', '/sign-inside'])('a GET of %s sends the session cookie again', (path) => {
  const [cookie, ...others] = answer(path)
  expect(others).toEqual([])
  expect(cookie).toMatch(/^session=abc; /)
  for (const part of ['Path=/', 'Max-Age=34560000', 'HttpOnly', 'SameSite=lax', 'Secure']) {
    expect(cookie.split('; ')).toContain(part)
  }
})

test('without https the cookie is not Secure', () => {
  expect(answer('/', { protocol: 'http' })[0]).not.toContain('Secure')
})

test('a POST, the sign-in pages and a request without the cookie get none', () => {
  expect(answer('/', { method: 'POST' })).toEqual([])
  expect(answer('/sign-in')).toEqual([])
  expect(answer('/sign-in/setup')).toEqual([])
  expect(answer('/', { cookie: 'locale=en' })).toEqual([])
})
````

File `src/app/error.tsx`:

````tsx
'use client'

import { EmptyState } from '@/components/ui/empty-state'
import { useTranslations } from 'next-intl'

/** For every page, with the sidebar and without it. */
export default function ErrorPage() {
  const t = useTranslations('access')

  return (
    <main className="p-6">
      <EmptyState>{t('error.generic')}</EmptyState>
    </main>
  )
}
````


- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- src/i18n src/proxy.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Commit**

```bash
git add src/i18n src/proxy.ts src/proxy.test.ts src/app/error.tsx
git commit -m "feat: the language stored with the user, the cookie's renewal and the error page (#11)"
```

- [ ] **Step 4: Prove the tests**

| Break | Test file | Fails |
|---|---|---|
| `request.ts`: let the cookie go before the user | `language.test.ts` | `a signed-in user gets the language stored with them, ...` |
| `request.ts`: drop `.catch(() => null)` | `language.test.ts` | `when the user cannot be read the cookie decides` |
| `actions.ts`: drop the `where` | `language.test.ts` | `setLocale changes the language of the signed-in user and of nobody else` |
| `proxy.ts`: drop the check of the method | `proxy.test.ts` | `a POST, the sign-in pages and a request without the cookie get none` |
| `proxy.ts`: use `startsWith('/sign-in')` in place of the pattern | `proxy.test.ts` | `a GET of /sign-inside sends the session cookie again` |

### Task 9: The sign-in pages, the sidebar's foot and the browser tests

**Files:**
- Create: `src/app/(auth)/layout.tsx`
- Create: `src/app/(auth)/sign-in/page.tsx`
- Create: `src/app/(auth)/sign-in/setup/page.tsx`
- Create: `src/modules/access/sign-in-form.tsx`
- Create: `src/modules/access/setup-form.tsx`
- Create: `src/modules/access/signed-in-as.tsx`
- Create: `tests/e2e/helpers.ts`
- Create: `tests/e2e/sign-in.spec.ts`
- Modify: `src/components/ui/app-shell.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/app/(app)/assets/page.tsx`
- Modify: `src/app/(app)/assistant/page.tsx`
- Modify: `src/app/(app)/books/page.tsx`
- Modify: `src/app/(app)/tax/page.tsx`
- Modify: `tests/e2e/shell.spec.ts`
- Test: `src/app/(app)/pages.test.ts`

**Interfaces:**
- Depends: 1, 3, 4, 6, 7, 8
- Model: standard
- Consumes: the screen text from Task 1; `totp.ts` and `setup-code.ts` from Task 3; `currentUser` and `requireUser` from Task 4; the actions and types of `sign-in.ts` from Task 6; `<FormError>` and the page `/households` from Task 7; the proxy and the languages from Task 8.
- Produces: `/sign-in`, `/sign-in/setup`; `AppShell` with the new prop `account`; `createUser(options?)`, `setUpAndSignIn(page, user)` and `signIn(page, user, code?)` in `tests/e2e/helpers.ts`.

- [ ] **Step 1: Take over the files**

File `src/app/(auth)/layout.tsx`:

````tsx
import { AuthLayout } from '@/components/catalyst/auth-layout'
import { LanguageSwitcher } from '@/components/ui/language-switcher'

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthLayout>
      <div className="w-full max-w-sm space-y-10">
        {children}
        <LanguageSwitcher />
      </div>
    </AuthLayout>
  )
}
````

File `src/app/(auth)/sign-in/page.tsx`:

````tsx
import { Heading } from '@/components/catalyst/heading'
import { Text, TextLink } from '@/components/catalyst/text'
import { currentUser } from '@/modules/access/check'
import { SignInForm } from '@/modules/access/sign-in-form'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

export default async function SignInPage() {
  if (await currentUser()) redirect('/')
  const t = await getTranslations('access.signIn')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      <SignInForm />
      <Text>
        <TextLink href="/sign-in/setup">{t('firstTime')}</TextLink>
      </Text>
    </div>
  )
}
````

File `src/app/(auth)/sign-in/setup/page.tsx`:

````tsx
import { Heading } from '@/components/catalyst/heading'
import { currentUser } from '@/modules/access/check'
import { SetupForm } from '@/modules/access/setup-form'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

export default async function SetupPage() {
  if (await currentUser()) redirect('/')
  const t = await getTranslations('access.setup')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      <SetupForm />
    </div>
  )
}
````

File `src/modules/access/sign-in-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { signIn } from './sign-in'

export function SignInForm() {
  const t = useTranslations('access.signIn')
  const [answer, submit, pending] = useActionState(signIn, null)

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{t('username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <Field>
        <Label>{t('password')}</Label>
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Field>
        <Label>{t('code')}</Label>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </Field>
      <FormError text={answer ? t(answer.error) : undefined} />
      <Button type="submit" className="w-full" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}
````

File `src/modules/access/setup-form.tsx`:

````tsx
'use client'

import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Input } from '@/components/catalyst/input'
import { Code, Text } from '@/components/catalyst/text'
import { FormError } from '@/components/ui/form-error'
import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { finishSetup, startSetup, type SetupStart } from './sign-in'

export function SetupForm() {
  const t = useTranslations('access')
  const [answer, submit, pending] = useActionState(startSetup, null)
  if (answer?.ok) return <SetupLastStep start={answer} />

  return (
    <form action={submit} className="space-y-6">
      <Field>
        <Label>{t('signIn.username')}</Label>
        <Input name="username" defaultValue={answer?.username} autoComplete="username" autoCapitalize="none" required />
      </Field>
      <Field>
        <Label>{t('setup.setupCode')}</Label>
        <Input name="setupCode" autoComplete="off" required />
      </Field>
      <FormError text={answer ? t('setup.invalid') : undefined} />
      <Button type="submit" className="w-full" disabled={pending}>
        {t('setup.continue')}
      </Button>
    </form>
  )
}

function SetupLastStep({ start }: { start: Extract<SetupStart, { ok: true }> }) {
  const t = useTranslations('access.setup')
  const [answer, submit, pending] = useActionState(finishSetup, null)

  return (
    <form action={submit} className="space-y-6">
      <input type="hidden" name="username" value={start.username} autoComplete="username" />
      <input type="hidden" name="setupCode" value={start.setupCode} />
      <input type="hidden" name="key" value={start.key} />
      <Field>
        <Label>{t('newPassword')}</Label>
        <Input name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field>
        <Label>{t('repeatPassword')}</Label>
        <Input name="repeatPassword" type="password" autoComplete="new-password" required />
      </Field>
      <div className="space-y-4">
        <Text>{t('scan')}</Text>
        {/* The text beside it says the same as the image. */}
        <img src={start.qr} alt="" className="rounded-lg" />
        <Text>
          {t('key')}: <Code className="break-all">{start.key}</Code>
        </Text>
      </div>
      <Field>
        <Label>{t('confirmCode')}</Label>
        <Input name="code" inputMode="numeric" autoComplete="one-time-code" required />
      </Field>
      <FormError text={answer ? t(answer.error) : undefined} />
      <Button type="submit" className="w-full" disabled={pending}>
        {t('finish')}
      </Button>
    </form>
  )
}
````

File `src/modules/access/signed-in-as.tsx`:

````tsx
import { Button } from '@/components/catalyst/button'
import { Text } from '@/components/catalyst/text'
import { useTranslations } from 'next-intl'
import { signOut } from './sign-in'

/** The foot of the sidebar: who is signed in, and the button to sign out. */
export function SignedInAs({ name }: { name: string }) {
  const t = useTranslations('access')

  return (
    <form action={signOut} className="mb-2 flex items-center justify-between gap-2 px-2">
      <Text className="truncate">{name}</Text>
      <Button type="submit" plain>
        {t('signOut')}
      </Button>
    </form>
  )
}
````

File `src/app/(app)/pages.test.ts`:

````ts
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'

test('every page under the sidebar asks for a signed-in user first', async () => {
  const folder = 'src/app/(app)'
  const pages = (await readdir(folder, { recursive: true })).filter((file) => path.basename(file) === 'page.tsx')
  expect(pages).toContain('page.tsx')

  const open = []
  for (const page of pages) {
    const code = await readFile(path.join(folder, page), 'utf8')
    // The first statement of the page itself, so nothing is read before it.
    if (!/export default async function \w+\([^)]*\) \{\n\s+(const \w+ = )?await requireUser\(\)\n/.test(code))
      open.push(page)
  }
  expect(open).toEqual([])
})
````

File `tests/e2e/helpers.ts`:

````ts
import { expect, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from '../../src/modules/access/setup-code.ts'
import { codeAt, fromBase32, stepAt } from '../../src/modules/access/totp.ts'

const STEP = 30_000

export type NewUser = { username: string; setupCode: string; household: string }

/** A user with a setup code, in a household of their own unless one is given. */
export async function createUser(options: { household?: string } = {}): Promise<NewUser> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const household =
      options.household ??
      (await client.query(`insert into households (name, country) values ('Rumah Contoh', 'ID') returning id`)).rows[0]
        .id
    const username = `user-${randomBytes(4).toString('hex')}`
    const setupCode = newSetupCode()
    await client.query(
      `insert into users (username, display_name, household_id, setup_code_hash, setup_code_expires_at)
       values ($1, $1, $2, $3, $4)`,
      [username, household, hashSetupCode(setupCode), setupCodeExpiry()]
    )
    return { username, setupCode, household }
  } finally {
    await client.end()
  }
}

/** Goes through the setup pages, which signs the user in and ends on `/`. */
export async function setUpAndSignIn(page: Page, user: NewUser): Promise<{ password: string; key: string }> {
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').click()

  const key = await page.locator('input[name=key]').inputValue()
  const password = randomBytes(12).toString('base64url')
  await page.locator('input[name=password]').fill(password)
  await page.locator('input[name=repeatPassword]').fill(password)

  // The code of the step before, so the one of the current step is still unused for a later sign-in. It is accepted until
  // the current step ends, so near the end the next step is waited for.
  const left = STEP - (Date.now() % STEP)
  if (left < 10_000) await page.waitForTimeout(left)
  await page.locator('input[name=code]').fill(codeAt(fromBase32(key)!, stepAt() - 1))
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL('/')
  return { password, key }
}

/** Fills in the sign-in form with the code of the current step, or with another one, and sends it. */
export async function signIn(page: Page, user: { username: string; password: string; key: string }, code?: string) {
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=password]').fill(user.password)
  await page.locator('input[name=code]').fill(code ?? codeAt(fromBase32(user.key)!, stepAt()))
  await page.locator('button[type=submit]').click()
}
````

File `tests/e2e/sign-in.spec.ts`:

````ts
import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn, signIn } from './helpers'

test.setTimeout(180_000)

test('a user sets up, adds a taxpayer, signs out and signs in again', async ({ page, context }) => {
  await page.goto('/')
  await expect(page).toHaveURL('/sign-in')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Masuk')
  await page.getByRole('link', { name: 'Pertama kali?' }).click()
  await expect(page).toHaveURL('/sign-in/setup')

  const user = await createUser()
  const own = { ...user, ...(await setUpAndSignIn(page, user)) }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Treasury')
  const session = (await context.cookies()).find(({ name }) => name === 'session')
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax', secure: false, path: '/' })
  await page.goto('/sign-in')
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Rumah tangga' }).click()
  await expect(page.getByText('Negara: Indonesia')).toBeVisible()
  await expect(page.getByText('Belum ada wajib pajak.')).toBeVisible()
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByLabel('Jenis').selectOption({ label: 'Badan usaha' })
  await add.getByRole('button').click()
  const taxpayer = page.getByRole('listitem').filter({ hasText: 'Badan usaha' })
  await expect(taxpayer).toContainText('Toko Contoh')
  await expect(add.getByLabel('Nama')).toHaveValue('')

  await add.getByLabel('Nama').fill('Budi Contoh')
  await add.getByRole('checkbox', { name: 'Ini saya sendiri' }).click()
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Budi Contoh')
  await expect(add.getByRole('checkbox')).toHaveCount(0)

  await taxpayer.getByRole('textbox').fill('Toko Baru')
  await taxpayer.getByRole('button', { name: 'Simpan' }).click()
  await expect(taxpayer).toContainText('Toko Baru')
  await expect(taxpayer.getByRole('textbox')).toHaveValue('Toko Baru')

  await page.getByRole('button', { name: 'Keluar' }).click()
  await expect(page).toHaveURL('/sign-in')
  await page.goto('/households')
  await expect(page).toHaveURL('/sign-in')

  await signIn(page, own, 'abcdef')
  await expect(page.getByText('Nama pengguna, kata sandi, atau kode salah.')).toBeVisible()
  await expect(page.locator('input[name=username]')).toHaveValue(user.username)
  await signIn(page, own)
  await expect(page).toHaveURL('/')
  await expect(page.getByText(user.username)).toBeVisible()
})

test('the language chosen on the sign-in page stays after the setup', async ({ page }) => {
  await page.goto('/sign-in')
  await page.getByRole('combobox', { name: 'Bahasa' }).selectOption({ label: 'English' })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in')

  await setUpAndSignIn(page, await createUser())
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
})

test('a setup that is refused says why and keeps the same key', async ({ page }) => {
  const user = await createUser()
  await page.goto('/sign-in/setup')
  await page.locator('input[name=username]').fill(user.username)
  await page.locator('input[name=setupCode]').fill('0000-0000-0000')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('kode penyiapan salah')).toBeVisible()
  await page.locator('input[name=setupCode]').fill(user.setupCode)
  await page.locator('button[type=submit]').click()

  const key = await page.locator('input[name=key]').inputValue()
  await expect(page.getByText(key)).toBeVisible()
  await page.locator('input[name=password]').fill('one long example')
  await page.locator('input[name=repeatPassword]').fill('another example')
  await page.locator('input[name=code]').fill('abcdef')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Kedua kata sandi tidak sama.')).toBeVisible()
  await expect(page.locator('input[name=key]')).toHaveValue(key)
})
````

Patch `src/components/ui/app-shell.tsx`:

````diff
diff --git a/src/components/ui/app-shell.tsx b/src/components/ui/app-shell.tsx
index b604e19..612eadb 100644
--- a/src/components/ui/app-shell.tsx
+++ b/src/components/ui/app-shell.tsx
@@ -17,7 +17,10 @@ import { LanguageSwitcher } from './language-switcher'
 
 export type Entry = { href: string; label: string }
 
-export function AppShell({ entries, children }: { entries: Entry[]; children: React.ReactNode }) {
+type AppShellProps = { entries: Entry[]; account: React.ReactNode; children: React.ReactNode }
+
+/** `account` stands at the foot of the sidebar, above the language switcher. */
+export function AppShell({ entries, account, children }: AppShellProps) {
   const t = useTranslations('common')
   const pathname = usePathname()
 
@@ -42,6 +45,7 @@ export function AppShell({ entries, children }: { entries: Entry[]; children: Re
             </SidebarSection>
           </SidebarBody>
           <SidebarFooter>
+            {account}
             <LanguageSwitcher />
           </SidebarFooter>
         </Sidebar>
````

Patch `src/app/(app)/layout.tsx`:

````diff
diff --git a/src/app/(app)/layout.tsx b/src/app/(app)/layout.tsx
index 3ded4c6..1aecf38 100644
--- a/src/app/(app)/layout.tsx
+++ b/src/app/(app)/layout.tsx
@@ -1,11 +1,16 @@
 import { AppShell } from '@/components/ui/app-shell'
+import { currentUser } from '@/modules/access/check'
+import { SignedInAs } from '@/modules/access/signed-in-as'
 import { getTranslations } from 'next-intl/server'
 
 export default async function AppLayout({ children }: { children: React.ReactNode }) {
   const t = await getTranslations('common')
+  // A layout protects nothing: it is not rendered again between pages. Every page calls `requireUser` itself.
+  const user = await currentUser()
 
   return (
     <AppShell
+      account={user && <SignedInAs name={user.displayName} />}
       entries={[
         { href: '/', label: t('nav.home') },
         { href: '/households', label: t('nav.households') },
````

Patch `src/app/(app)/page.tsx`:

````diff
diff --git a/src/app/(app)/page.tsx b/src/app/(app)/page.tsx
index d855e85..ec99c7e 100644
--- a/src/app/(app)/page.tsx
+++ b/src/app/(app)/page.tsx
@@ -1,7 +1,9 @@
 import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
 import { getTranslations } from 'next-intl/server'
 
 export default async function HomePage() {
+  await requireUser()
   const t = await getTranslations('common')
 
   return <PageHeader title={t('appName')} />
````

Patch `src/app/(app)/assets/page.tsx`:

````diff
diff --git a/src/app/(app)/assets/page.tsx b/src/app/(app)/assets/page.tsx
index 842d422..76a98aa 100644
--- a/src/app/(app)/assets/page.tsx
+++ b/src/app/(app)/assets/page.tsx
@@ -1,8 +1,10 @@
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
 import { getTranslations } from 'next-intl/server'
 
 export default async function AssetsPage() {
+  await requireUser()
   const t = await getTranslations('common')
 
   return (
````

Patch `src/app/(app)/assistant/page.tsx`:

````diff
diff --git a/src/app/(app)/assistant/page.tsx b/src/app/(app)/assistant/page.tsx
index a8a3ad1..96b5d16 100644
--- a/src/app/(app)/assistant/page.tsx
+++ b/src/app/(app)/assistant/page.tsx
@@ -1,8 +1,10 @@
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
 import { getTranslations } from 'next-intl/server'
 
 export default async function AssistantPage() {
+  await requireUser()
   const t = await getTranslations('common')
 
   return (
````

Patch `src/app/(app)/books/page.tsx`:

````diff
diff --git a/src/app/(app)/books/page.tsx b/src/app/(app)/books/page.tsx
index 62495da..13f79ea 100644
--- a/src/app/(app)/books/page.tsx
+++ b/src/app/(app)/books/page.tsx
@@ -1,8 +1,10 @@
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
 import { getTranslations } from 'next-intl/server'
 
 export default async function BooksPage() {
+  await requireUser()
   const t = await getTranslations('common')
 
   return (
````

Patch `src/app/(app)/tax/page.tsx`:

````diff
diff --git a/src/app/(app)/tax/page.tsx b/src/app/(app)/tax/page.tsx
index dd70f6e..b36e429 100644
--- a/src/app/(app)/tax/page.tsx
+++ b/src/app/(app)/tax/page.tsx
@@ -1,8 +1,10 @@
 import { EmptyState } from '@/components/ui/empty-state'
 import { PageHeader } from '@/components/ui/page-header'
+import { requireUser } from '@/modules/access/check'
 import { getTranslations } from 'next-intl/server'
 
 export default async function TaxPage() {
+  await requireUser()
   const t = await getTranslations('common')
 
   return (
````

Patch `tests/e2e/shell.spec.ts`:

````diff
diff --git a/tests/e2e/shell.spec.ts b/tests/e2e/shell.spec.ts
index 6b794de..a765c66 100644
--- a/tests/e2e/shell.spec.ts
+++ b/tests/e2e/shell.spec.ts
@@ -1,7 +1,14 @@
 import { expect, test, type Page } from '@playwright/test'
+import { createUser, setUpAndSignIn } from './helpers'
+
+test.setTimeout(180_000)
 
 const entries = (page: Page) => page.getByRole('navigation').getByRole('link')
 
+test.beforeEach(async ({ page }) => {
+  await setUpAndSignIn(page, await createUser())
+})
+
 test('starts in Indonesian and follows the language a member picks', async ({ page }) => {
   await page.goto('/')
   await expect(page.locator('html')).toHaveAttribute('lang', 'id')
````


- [ ] **Step 2: Run the unit test, the types and the lint**

Run: `npm test -- "src/app/(app)/pages.test.ts"`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Run the browser tests**

Run: `npm run test:e2e`
Expected: 6 passed. The build alone takes some minutes on this machine.

- [ ] **Step 4: Commit**

```bash
git add src/app src/components/ui/app-shell.tsx src/modules/access tests/e2e
git commit -m "feat: the sign-in pages, and every page asks for a signed-in user (#11)"
```

- [ ] **Step 5: Prove the unit test**

| Break | Test file | Fails |
|---|---|---|
| delete `await requireUser()` from `src/app/(app)/tax/page.tsx` | `src/app/(app)/pages.test.ts` | `every page under the sidebar asks for a signed-in user first`, naming `tax/page.tsx` |
| in the same page, move it below `getTranslations` | the same | the same |

## Sweep

From review #1 at 2c0278d, by Amendment 3 (version 9) of the spec. The names M1 to M14 are those of the review's report.

### Task 10: One spelling for a password, an even refusal, and the guards of signing in

**Files:**
- Modify: `src/modules/access/password.ts`
- Modify: `src/modules/access/sign-in.ts`
- Test: `src/modules/access/password.test.ts`
- Test: `src/modules/access/secret-box.test.ts`
- Test: `src/modules/access/sign-in.test.ts`

**Interfaces:**
- Depends: 1, 3, 4, 6
- Model: standard
- Consumes: `password.ts` and `secret-box.ts` from Task 3, `sign-in.ts` from Task 6, `test-support.ts` from Task 1, the session from Task 4.
- Produces: `hashPassword`, `isPassword` and `isPasswordLength` as before, which now read a password in its NFKC spelling (M13); `signIn` hashes once for a user who is switched off or not set up (M14).

- [ ] **Step 1: Take over the tests alone**

Patch `src/modules/access/password.test.ts`:

````diff
diff --git a/src/modules/access/password.test.ts b/src/modules/access/password.test.ts
index f261df1..e91eee0 100644
--- a/src/modules/access/password.test.ts
+++ b/src/modules/access/password.test.ts
@@ -1,3 +1,4 @@
+import { scryptSync } from 'node:crypto'
 import { expect, test } from 'vitest'
 import { hashPassword, isPassword, isPasswordLength } from './password'
 
@@ -9,6 +10,22 @@ test('a hash accepts its password and refuses another', async () => {
   expect(await hashPassword('one long example')).not.toBe(stored)
 })
 
+test('a hash is what scrypt gives at N = 2^17, r = 8, p = 1', async () => {
+  const [, , , , salt, result] = (await hashPassword('one long example')).split('$')
+  const options = { N: 131_072, r: 8, p: 1, maxmem: 2 ** 28 }
+  const expected = scryptSync('one long example', Buffer.from(salt, 'base64'), 32, options)
+  expect(result).toBe(expected.toString('base64'))
+})
+
+test.each([
+  ['an accented letter', 'caf\u00e9 di pojok', 'cafe\u0301 di pojok'],
+  ['full-width digits', 'contoh 12345', 'contoh \uff11\uff12\uff13\uff14\uff15'],
+])('%s opens in either spelling', async (_, one, other) => {
+  const cost = { log: 10, r: 8, p: 1 }
+  expect(await isPassword(other, await hashPassword(one, cost))).toBe(true)
+  expect(await isPassword(one, await hashPassword(other, cost))).toBe(true)
+})
+
 test('a hash made at another cost still verifies', async () => {
   const stored = await hashPassword('one long example', { log: 10, r: 4, p: 2 })
   expect(stored).toMatch(/^scrypt\$10\$4\$2\$/)
@@ -23,5 +40,6 @@ test.each([
   [201, false],
 ])('a password of %i characters: %s', (length, allowed) => {
   expect(isPasswordLength('é'.repeat(length))).toBe(allowed)
+  expect(isPasswordLength('e\u0301'.repeat(length))).toBe(allowed)
   expect(isPasswordLength('😀'.repeat(length))).toBe(allowed)
 })
````

Patch `src/modules/access/secret-box.test.ts`:

````diff
diff --git a/src/modules/access/secret-box.test.ts b/src/modules/access/secret-box.test.ts
index a529e15..09f0b0d 100644
--- a/src/modules/access/secret-box.test.ts
+++ b/src/modules/access/secret-box.test.ts
@@ -1,4 +1,4 @@
-import { randomBytes } from 'node:crypto'
+import { createDecipheriv, randomBytes } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
 import { seal, unseal } from './secret-box'
 
@@ -20,6 +20,14 @@ test('what is encrypted decrypts, and is new each time', () => {
   expect(seal(plain)).not.toEqual(sealed)
 })
 
+test('the nonce comes first, then the tag, then the ciphertext', () => {
+  const sealed = seal(plain)
+  const key = Buffer.from(process.env.SECRET_KEY!, 'hex')
+  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12), { authTagLength: 16 })
+  decipher.setAuthTag(sealed.subarray(12, 28))
+  expect(Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()])).toEqual(plain)
+})
+
 test.each([0, 12, 28])('a change of byte %i fails', (index) => {
   const sealed = seal(plain)
   sealed[index] ^= 1
````

Patch `src/modules/access/sign-in.test.ts`:

````diff
diff --git a/src/modules/access/sign-in.test.ts b/src/modules/access/sign-in.test.ts
index 2279c0d..25695ca 100644
--- a/src/modules/access/sign-in.test.ts
+++ b/src/modules/access/sign-in.test.ts
@@ -4,7 +4,7 @@ import { sql } from 'kysely'
 import { spawnSync } from 'node:child_process'
 import { randomBytes } from 'node:crypto'
 import { afterEach, beforeEach, expect, test, vi } from 'vitest'
-import { hashPassword } from './password'
+import { hashPassword, isPassword } from './password'
 import { seal } from './secret-box'
 import { currentUser } from './session'
 import { hashSetupCode, newSetupCode } from './setup-code'
@@ -14,6 +14,7 @@ import { codeAt, fromBase32, newKey, stepAt, toBase32 } from './totp'
 
 vi.mock('next/headers', () => import('./test-support'))
 vi.mock('next/navigation', () => import('./test-support'))
+vi.mock('./password', { spy: true })
 
 const password = 'one long example'
 const key = newKey()
@@ -79,6 +80,27 @@ test('every refusal gives the same answer', async () => {
   expect(await events()).toEqual(Array(4).fill(['sign_in_failed', null, user, null]))
 })
 
+test.each([
+  ['switched off', { switched_off_at: new Date() }],
+  ['not set up', { password_hash: null, totp_secret: null }],
+])('a user who is %s is refused as slowly as any other', async (_, more) => {
+  await db.updateTable('users').set(more).execute()
+  vi.mocked(hashPassword).mockClear()
+  vi.mocked(isPassword).mockClear()
+  expect(await attempt()).toEqual(answer('failed'))
+  expect(vi.mocked(hashPassword).mock.calls).toEqual([[password]])
+  expect(isPassword).not.toHaveBeenCalled()
+})
+
+test('a reset while the password is checked leaves no session', async () => {
+  vi.mocked(isPassword).mockImplementationOnce(async () => {
+    await db.updateTable('users').set({ password_hash: null, totp_secret: null }).execute()
+    return true
+  })
+  expect(await attempt()).toEqual(answer('failed'))
+  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
+})
+
 test('a code works once, also when it is sent twice at the same time', async () => {
   const same = code()
   const both = await Promise.allSettled([attempt({ code: same }), attempt({ code: same })])
@@ -154,6 +176,8 @@ const finish = (setupCode: string, more: Record<string, string> = {}) => {
 test('the setup shows a new key, stores nothing before the last step, and signs in', async () => {
   const setupCode = await giveSetupCode()
   const before = await row()
+  const other = await addUser(await addHousehold())
+  await signInAs(other)
   await signInAs(user)
   setCookie('locale', 'zh')
 
@@ -175,7 +199,8 @@ test('the setup shows a new key, stores nothing before the last step, and signs
 
   expect(await currentUser()).toMatchObject({ id: user, locale: 'zh' })
   expect(cookieOf('locale')?.value).toBe('zh')
-  expect(await db.selectFrom('sessions').selectAll().execute()).toHaveLength(1)
+  const sessions = await db.selectFrom('sessions').select('user_id').execute()
+  expect(sessions.map(({ user_id }) => user_id).sort()).toEqual([user, other].sort())
   expect(await events()).toEqual([['setup_done', user, null, null]])
 
   const again = { username: 'budi', password: chosen }
````


- [ ] **Step 2: Run them to see the new behaviour fail**

Run: `npm test -- src/modules/access/password.test.ts src/modules/access/secret-box.test.ts src/modules/access/sign-in.test.ts`
Expected: FAIL in `an accented letter opens in either spelling`, `full-width digits opens in either spelling`, two of `a password of … characters`, and `a user who is switched off …` and `a user who is not set up is refused as slowly as any other`. The other tests pass: they prove guards that are there already, and Step 6 shows them failing.

- [ ] **Step 3: Take over the code**

Patch `src/modules/access/password.ts`:

````diff
diff --git a/src/modules/access/password.ts b/src/modules/access/password.ts
index b19c24d..5613f9e 100644
--- a/src/modules/access/password.ts
+++ b/src/modules/access/password.ts
@@ -4,16 +4,20 @@ import 'server-only'
 /** The cost of a new hash: N is 2 to the power of `log`. Each hash carries its own, so raising it keeps the old ones. */
 const COST = { log: 17, r: 8, p: 1 }
 
+/** One letter can be typed as other characters on another device. NFKC gives them one spelling. */
+const oneSpelling = (password: string) => password.normalize('NFKC')
+
 function derive(password: string, salt: Buffer, { log, r, p }: typeof COST) {
   const N = 2 ** log
   return new Promise<Buffer>((resolve, reject) => {
     // scrypt needs 128 * N * r bytes and a little more, which is above Node's own limit.
-    scrypt(password, salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key)))
+    const options = { N, r, p, maxmem: 256 * N * r }
+    scrypt(oneSpelling(password), salt, 32, options, (error, key) => (error ? reject(error) : resolve(key)))
   })
 }
 
 export function isPasswordLength(password: string) {
-  const { length } = [...password]
+  const { length } = [...oneSpelling(password)]
   return length >= 12 && length <= 200
 }
 
````

Patch `src/modules/access/sign-in.ts`:

````diff
diff --git a/src/modules/access/sign-in.ts b/src/modules/access/sign-in.ts
index 0353414..eb7d4da 100644
--- a/src/modules/access/sign-in.ts
+++ b/src/modules/access/sign-in.ts
@@ -58,12 +58,10 @@ export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAns
 
   const { id, password_hash, totp_secret, totp_last_step } = user
   let step: number | null = null
-  if (
-    !user.switched_off_at &&
-    password_hash &&
-    totp_secret &&
-    (await isPassword(field(form, 'password'), password_hash))
-  ) {
+  if (user.switched_off_at || !password_hash || !totp_secret) {
+    // As slow as the check of a password: a quick refusal would tell that the account is not in use.
+    await hashPassword(field(form, 'password'))
+  } else if (await isPassword(field(form, 'password'), password_hash)) {
     const last = totp_last_step === null ? null : Number(totp_last_step)
     step = acceptedStep(unseal(totp_secret), field(form, 'code'), last)
   }
````


- [ ] **Step 4: Run the tests, the types and the lint**

Run: the command of Step 2
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 5: Commit**

```bash
git add src/modules/access
git commit -m "fix: one spelling for a password and an even refusal, and tests for the guards of signing in (#11)"
```

- [ ] **Step 6: Prove the guards**

| Break | Test file | Fails |
|---|---|---|
| `password.ts`: `2 ** log` becomes `2 ** (log - 1)` (M5) | `password.test.ts` | `a hash is what scrypt gives at N = 2^17, r = 8, p = 1` |
| `secret-box.ts`: `seal` returns the nonce, the ciphertext, then the tag, and `unseal` reads them so: `sealed.subarray(-TAG)` and `sealed.subarray(NONCE, -TAG)` (M5) | `secret-box.test.ts` | `the nonce comes first, then the tag, then the ciphertext` |
| `sign-in.ts`: delete `.where('password_hash', '=', password_hash)` (M1) | `sign-in.test.ts` | `a reset while the password is checked leaves no session` |
| `sign-in.ts`: drop the `where` when `finishSetup` deletes from `sessions` (M4) | `sign-in.test.ts` | `the setup shows a new key, ...` |

### Task 11: Ids as they are stored, a name for each form, and the guards of the permission check

**Files:**
- Modify: `src/modules/access/check.ts`
- Modify: `src/modules/access/households.ts`
- Modify: `src/modules/access/taxpayer-forms.tsx`
- Modify: `docs/development.md`
- Modify: `docs/circuit/sectors/access.md`
- Test: `src/modules/access/check.test.ts`
- Test: `src/modules/access/households.test.tsx`

**Interfaces:**
- Depends: 1, 2, 4, 7
- Model: standard
- Consumes: `check.ts` and `decide.ts` from Task 4, the household page's files from Task 7, `test-support.ts` from Task 1, the notes from Task 2.
- Produces: `can` as before, which now asks `decide` with ids in lower case (M9); the event `taxpayer_renamed` with the id as stored (M9); a rename form named after its taxpayer (M10).

- [ ] **Step 1: Take over the tests alone**

Patch `src/modules/access/check.test.ts`:

````diff
diff --git a/src/modules/access/check.test.ts b/src/modules/access/check.test.ts
index 3723e70..52b1054 100644
--- a/src/modules/access/check.test.ts
+++ b/src/modules/access/check.test.ts
@@ -2,6 +2,7 @@ import { resetDatabase } from '@/db/test-reset'
 import { randomUUID } from 'node:crypto'
 import { beforeEach, expect, test, vi } from 'vitest'
 import { AccessDenied, authorize, can, filterAllowed, requireUser, type Resource } from './check'
+import { decide } from './decide'
 import { guarded } from './guard'
 import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'
 
@@ -53,6 +54,17 @@ test('the keeper sees their own private record', async () => {
   expect(await can('access.taxpayer.view', { taxpayer, owner: users.keeper, private: true })).toBe(true)
 })
 
+test('an id in capital letters is the same id', async () => {
+  await signInAs(users.member)
+  expect(await can('access.household.view', { household: household.toUpperCase() })).toBe(true)
+  expect(await can('access.taxpayer.view', { taxpayer, owner: users.member.toUpperCase(), private: true })).toBe(true)
+})
+
+test('the built-in rule refuses a household action it does not list', async () => {
+  await signInAs(users.keeper)
+  expect(await decide(await requireUser(), 'books.household.close', { household })).toBe(false)
+})
+
 test('an id that is no UUID, or matches nothing, is refused', async () => {
   await signInAs(users.keeper)
   for (const id of ['', '1', `${taxpayer}x`, `${taxpayer}\n`, "' or true --"]) {
````

Patch `src/modules/access/households.test.tsx`:

````diff
diff --git a/src/modules/access/households.test.tsx b/src/modules/access/households.test.tsx
index c994657..3f85df7 100644
--- a/src/modules/access/households.test.tsx
+++ b/src/modules/access/households.test.tsx
@@ -98,6 +98,29 @@ test('whoever may not see the household gets the refusal and nothing else', asyn
   expect(html).not.toContain('Rumah Contoh')
 })
 
+test('whoever may not see the users gets no name of one', async () => {
+  vi.mocked(decide).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
+  const html = await page()
+  expect(html).toContain('Rumah Contoh')
+  expect(html).not.toContain('Budi Contoh')
+  expect(html).not.toContain('Siti Contoh')
+})
+
+test('whoever may not add a taxpayer is denied, and nothing is stored', async () => {
+  vi.mocked(decide).mockResolvedValueOnce(false)
+  expect(await add({ name: 'Contoh', kind: 'person' })).toEqual(denied)
+  expect(await taxpayers()).toEqual([])
+  expect(await events()).toEqual([])
+})
+
+test('each rename form carries the name of its taxpayer', async () => {
+  await addTaxpayerOf(budi, household, 'Toko Contoh')
+  await addTaxpayerOf(budi, household, 'Warung Contoh')
+  const html = await page()
+  for (const name of ['Toko Contoh', 'Warung Contoh'])
+    expect(html).toMatch(new RegExp(`<form[^>]* aria-label="${name}"`))
+})
+
 test('adds a person and a business, kept by the user, and writes the events', async () => {
   expect(await add({ name: ' Budi Contoh ', kind: 'person', isSelf: 'on' })).toEqual({ ok: true })
   // The box is ignored for a business.
@@ -129,7 +152,8 @@ test('a second record of oneself and an unknown kind are denied, and nothing is
 test('renames a taxpayer the user keeps and no other', async () => {
   const own = await addTaxpayerOf(budi, household, 'Lama')
   const other = await addTaxpayerOf(siti, household, 'Rahasia Contoh')
-  expect(await rename(own, ' Baru ')).toEqual({ ok: true })
+  // The event holds the id as it is stored, also when the form spells it in capital letters.
+  expect(await rename(own.toUpperCase(), ' Baru ')).toEqual({ ok: true })
   for (const id of [other, randomUUID(), 'x', '']) expect(await rename(id, 'Baru')).toEqual(denied)
 
   expect((await taxpayers()).map(({ name }) => name)).toEqual(['Baru', 'Rahasia Contoh'])
````


- [ ] **Step 2: Run them to see the new behaviour fail**

Run: `npm test -- src/modules/access/check.test.ts src/modules/access/households.test.tsx`
Expected: FAIL in `an id in capital letters is the same id`, `renames a taxpayer the user keeps and no other` and `each rename form carries the name of its taxpayer`. The other tests pass: they prove guards that are there already, and Step 6 shows them failing.

- [ ] **Step 3: Take over the code and the notes**

The line in the circuit is the amendment's own, at the place it names. Nothing else under `docs/circuit/` changes.

Patch `src/modules/access/check.ts`:

````diff
diff --git a/src/modules/access/check.ts b/src/modules/access/check.ts
index bb55de6..f666219 100644
--- a/src/modules/access/check.ts
+++ b/src/modules/access/check.ts
@@ -8,7 +8,8 @@ export { currentUser, type User }
 
 /**
  * What a question is about: a household as a whole, or what is kept under a taxpayer. `owner` is the user who owns the
- * record, `private` is true when they keep it private, and `id` is the record's own.
+ * record, `private` is true when they keep it private, and `id` is the record's own. The caller loads the record itself
+ * and takes `owner` and `private` from the stored row, never from a form or an address.
  */
 export type Resource = { household: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }
 
@@ -44,7 +45,17 @@ export async function can(action: string, resource: Resource): Promise<boolean>
   if (!user) return false
   const ids = 'household' in resource ? [resource.household] : [resource.taxpayer, resource.owner, resource.id]
   if (!ids.every((id) => id === undefined || UUID.test(id))) return false
-  return decide(user, action, resource)
+  // Ids are compared as texts, and the database writes them in lower case.
+  const stored =
+    'household' in resource
+      ? { household: resource.household.toLowerCase() }
+      : {
+          ...resource,
+          taxpayer: resource.taxpayer.toLowerCase(),
+          owner: resource.owner?.toLowerCase(),
+          id: resource.id?.toLowerCase(),
+        }
+  return decide(user, action, stored)
 }
 
 /** Does nothing when `can` is true. Otherwise redirects to the sign-in page, or throws `AccessDenied` for a signed-in user. */
````

Patch `src/modules/access/households.ts`:

````diff
diff --git a/src/modules/access/households.ts b/src/modules/access/households.ts
index 6f4ebb9..fa7e2ad 100644
--- a/src/modules/access/households.ts
+++ b/src/modules/access/households.ts
@@ -92,8 +92,13 @@ export async function renameTaxpayer(_: TaxpayerAnswer, form: FormData): Promise
     if (!name) return { ok: false, error: 'nameLength' }
 
     await db.transaction().execute(async (trx) => {
-      await trx.updateTable('taxpayers').set({ name }).where('id', '=', taxpayer).execute()
-      await writeEvent(trx, { kind: 'taxpayer_renamed', actor, detail: { taxpayer } })
+      const { id } = await trx
+        .updateTable('taxpayers')
+        .set({ name })
+        .where('id', '=', taxpayer)
+        .returning('id')
+        .executeTakeFirstOrThrow()
+      await writeEvent(trx, { kind: 'taxpayer_renamed', actor, detail: { taxpayer: id } })
     })
     revalidatePath('/households')
     return { ok: true }
````

Patch `src/modules/access/taxpayer-forms.tsx`:

````diff
diff --git a/src/modules/access/taxpayer-forms.tsx b/src/modules/access/taxpayer-forms.tsx
index a31f51f..28f0fc3 100644
--- a/src/modules/access/taxpayer-forms.tsx
+++ b/src/modules/access/taxpayer-forms.tsx
@@ -54,7 +54,7 @@ export function RenameTaxpayerForm({ action, id, name }: { action: Action; id: s
   const [answer, submit, pending] = useActionState(action, null)
 
   return (
-    <form action={submit} className="space-y-2">
+    <form action={submit} aria-label={name} className="space-y-2">
       <input type="hidden" name="taxpayer" value={id} />
       <div className="flex gap-2">
         <Input name="name" aria-label={t('name')} defaultValue={name} required />
````

Patch `docs/development.md`:

````diff
diff --git a/docs/development.md b/docs/development.md
index ba96184..edf2030 100644
--- a/docs/development.md
+++ b/docs/development.md
@@ -54,7 +54,8 @@ nothing and say nothing.
   A route may exist only under `src/app/direct/`, to send a stored file or the assistant's answer to a signed-in member.
 - Every page under `src/app/(app)/` calls `requireUser` first; a layout protects nothing. Every server action and every
   function that reads data asks `can`, `authorize` or `requireUser` of `src/modules/access/check.ts` itself. An action
-  wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A part declares its actions in
+  wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
+  takes `owner` and `private` from the stored row, never from a form or an address. A part declares its actions in
   `access_actions`, by its own migration.
 - `src/db/client.ts` is the one database client. It works on the server only.
 - Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
````

Patch `docs/circuit/sectors/access.md`:

````diff
diff --git a/docs/circuit/sectors/access.md b/docs/circuit/sectors/access.md
index e7c3e44..753e786 100644
--- a/docs/circuit/sectors/access.md
+++ b/docs/circuit/sectors/access.md
@@ -15,6 +15,7 @@ Users, sign-in, households, taxpayers, and who may do what.
 ## How it is built
 
 - Every other part asks the permission check in `src/modules/access/check.ts` and never decides access itself. Every page under the sidebar calls `requireUser` first, because a layout is not rendered again between pages. (#11)
+- The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. (#11)
 - Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. (#11)
 - A record kept under a taxpayer stores the taxpayer, never the household, so it moves with the taxpayer. (#11)
 - A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. `sessions` and `sign_in_attempts` are the only tables that cascade. (#11)
````


- [ ] **Step 4: Run the tests, the types and the lint**

Run: the command of Step 2
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 5: Commit**

```bash
git add src/modules/access docs/development.md docs/circuit/sectors/access.md
git commit -m "fix: ids as they are stored and a name for each rename form, and tests for the guards of the check (#11)"
```

- [ ] **Step 6: Prove the guards**

A break in `households.ts` may also fail the test that runs next, because the answer prepared for `decide` was not used up.

| Break | Test file | Fails |
|---|---|---|
| `households.ts`: delete the `authorize` line of `addTaxpayer` (M2) | `households.test.tsx` | `whoever may not add a taxpayer is denied, and nothing is stored` |
| `households.ts`: `true` in place of `(await can('access.user.view', household))` (M2) | `households.test.tsx` | `whoever may not see the users gets no name of one` |
| `decide.ts`: drop `&& IN_OWN_HOUSEHOLD.includes(action)` (M3) | `check.test.ts` | `the built-in rule refuses a household action it does not list` |

### Task 12: The guards of the tables and of the administrator's command

**Files:**
- Test: `src/modules/access/schema.test.ts`
- Test: `scripts/admin.test.ts`

**Interfaces:**
- Depends: 1, 5
- Model: cheapest
- Consumes: the migration from Task 1 and `scripts/admin.ts` from Task 5.
- Produces: tests only.

- [ ] **Step 1: Take over the tests**

Patch `src/modules/access/schema.test.ts`:

````diff
diff --git a/src/modules/access/schema.test.ts b/src/modules/access/schema.test.ts
index b41958e..3af1f74 100644
--- a/src/modules/access/schema.test.ts
+++ b/src/modules/access/schema.test.ts
@@ -49,7 +49,7 @@ test('a user keeps one record of their own person, and a business is nobody', as
   await add('person', true)
   await add('person', false)
   await expect(add('person', true)).rejects.toThrow('taxpayers_one_self_per_keeper')
-  await expect(add('business', true)).rejects.toThrow('check constraint')
+  await expect(add('business', true)).rejects.toThrow('"taxpayers_check"')
 })
 
 test.each(['Ab.c', 'ab', 'a'.repeat(33), 'a b c', 'abc\n'])('the user name %j is refused', async (username) => {
@@ -57,6 +57,24 @@ test.each(['Ab.c', 'ab', 'a'.repeat(33), 'a b c', 'abc\n'])('the user name %j is
   await expect(user(username, id)).rejects.toThrow('users_username_check')
 })
 
+test.each([
+  ['households_country_check', sql`insert into households (name, country) values ('Contoh', 'Id')`],
+  [
+    'users_locale_check',
+    sql`insert into users (household_id, username, display_name, locale)
+      values (gen_random_uuid(), 'budi', 'Budi Contoh', 'fr')`,
+  ],
+  [
+    'taxpayers_kind_check',
+    sql`insert into taxpayers (household_id, keeper_user_id, name, kind)
+      values (gen_random_uuid(), gen_random_uuid(), 'Contoh', 'trust')`,
+  ],
+  ['access_actions_name_check', sql`insert into access_actions (name) values ('books.close')`],
+  ['access_actions_scope_check', sql`insert into access_actions (name, scope) values ('books.entry.view', 'user')`],
+])('%s refuses another value', async (constraint, insert) => {
+  await expect(insert.execute(db)).rejects.toThrow(`"${constraint}"`)
+})
+
 test('nothing with records is deleted, and only sessions and attempts go with a user', async () => {
   const { id: household_id } = await household('A')
   const { id: user_id } = await user('budi', household_id)
````

Patch `scripts/admin.test.ts`:

````diff
diff --git a/scripts/admin.test.ts b/scripts/admin.test.ts
index 421012e..a234b99 100644
--- a/scripts/admin.test.ts
+++ b/scripts/admin.test.ts
@@ -2,9 +2,10 @@ import { db } from '@/db/client'
 import { resetDatabase } from '@/db/test-reset'
 import { hashSetupCode } from '@/modules/access/setup-code'
 import { addHousehold, addUser, signInAs } from '@/modules/access/test-support'
+import { sql } from 'kysely'
 import { spawn } from 'node:child_process'
 import { text } from 'node:stream/consumers'
-import { beforeEach, expect, test } from 'vitest'
+import { beforeEach, expect, test, vi } from 'vitest'
 
 beforeEach(resetDatabase)
 
@@ -53,6 +54,23 @@ test('two runs of init at once create one user', async () => {
   expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(1)
 })
 
+test('init waits for whoever is writing users', async () => {
+  const run = await db.transaction().execute(async (trx) => {
+    await sql`lock table users in row share mode`.execute(trx)
+    const waiting = init()
+    const isWaiting = async () => {
+      const { rows } = await sql`select from pg_locks where relation = 'users'::regclass and not granted
+        and database = (select oid from pg_database where datname = current_database())`.execute(db)
+      expect(rows).toHaveLength(1)
+    }
+    await vi.waitFor(isWaiting, { timeout: 30_000, interval: 50 })
+    expect(await users()).toEqual([])
+    return { waiting }
+  })
+  expect((await run.waiting).status).toBe(0)
+  expect(await users()).toHaveLength(1)
+})
+
 test.each([
   ['an empty name', { household: '' }, 'missing or empty'],
   ['a name of spaces', { household: '  ' }, '1 to 100 characters'],
@@ -97,6 +115,7 @@ test('reset gives a user alone in the related households a new setup code and en
   const user = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
   expect(user).toMatchObject({ password_hash: null, totp_secret: null, totp_last_step: null })
   expect(user.setup_code_hash).toEqual(hashSetupCode(code))
+  expect((user.setup_code_expires_at!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 1)
   expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
   expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
   expect(await events()).toEqual([{ kind: 'admin_reset', actor_user_id: null, subject_user_id: id, detail: null }])
````


- [ ] **Step 2: Run the tests, the types and the lint**

Run: `npm test -- src/modules/access/schema.test.ts scripts/admin.test.ts`
Expected: PASS

Run: `npm run typecheck && npm run lint`
Expected: both pass

- [ ] **Step 3: Commit**

```bash
git add src/modules/access/schema.test.ts scripts/admin.test.ts
git commit -m "test: the guards of the tables and of the administrator's command (#11)"
```

- [ ] **Step 4: Prove the guards**

The migration is changed for a break only, and put back. A test run makes a database of its own from it.

| Break | Test file | Fails |
|---|---|---|
| migration: delete `check (country ~ '^[A-Z]{2}$')` (M6) | `schema.test.ts` | `households_country_check refuses another value` |
| migration: delete `check (locale in ('id', 'en', 'zh'))` (M6) | `schema.test.ts` | `users_locale_check refuses another value` |
| migration: delete `check (kind in ('person', 'business'))` (M6) | `schema.test.ts` | `taxpayers_kind_check refuses another value` |
| migration: delete `check (name ~ '^[a-z]+\.[a-z]+\.[a-z]+$')` (M6) | `schema.test.ts` | `access_actions_name_check refuses another value` |
| migration: delete `check (scope in ('taxpayer', 'household'))` (M6) | `schema.test.ts` | `access_actions_scope_check refuses another value` |
| `scripts/admin.ts`: `new Date()` in place of `setupCodeExpiry()` in `reset` (M7) | `admin.test.ts` | `reset gives a user alone in the related households ...` |
| `scripts/admin.ts`: delete the line `lock table users in exclusive mode` (M8) | `admin.test.ts` | `init waits for whoever is writing users` |
