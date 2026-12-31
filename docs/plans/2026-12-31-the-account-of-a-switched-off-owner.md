# The account of a switched-off owner: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin gives the cash or bank account of an owner who is switched off to another user of the household, and the household is told for 30 days.

**Architecture:** `check.ts` says who is an admin of the household that a taxpayer belongs to. `accounts.ts` lists the accounts without an active owner and gives one away, under the lock of the books. The event it writes is what `givenAccounts` reads for the bar above every page.

**Tech Stack:** Next.js server components and actions, Kysely on Postgres, next-intl, Vitest, Playwright.

**Spec:** issue #22, the comment that starts with `# Spec:` (version 18, with amendment 1), https://github.com/fendyjong/treasury/issues/22#issuecomment-8006368120

## Global Constraints

- Only an admin of the household the taxpayer belongs to gives an account away, and only while its owner is switched off. The server refuses everybody else; the page hiding the block is not the check.
- The new owner is a user of the household whose admin the signed-in user was when they asked, not switched off and with a password; the event names that household. It is never looked up again through the taxpayer, who may move away meanwhile. The admin may take the account themself.
- In closed books nothing is given away: the answer is `closed`. Every other refusal is `denied`. A refusal leaves the owner and the access as they were.
- `private` stays as it is. The access given on the account is removed after the owner has changed, never before, because `underLock` keeps what was done before a refusal.
- Only the row of the new owner is locked, with `for share`; the old owner's row is not, because a switch-off locks along the chain of successors and two locks here could wait for each other with it.
- While the books are locked only the transaction is used: a permission is asked before.
- The block shows code, name and the owner's name, never an amount. The notice names who gave, whose, to whom and the day, and neither the account nor whether it is private. It stands for 30 days, for the household named in the event.
- The screen texts are exactly those in the tables of the spec, in Indonesian, English and Chinese.
- Permissions stay simple: server admin, household admin, household member. A way that only a dishonest person with a role could use is a note, not a finding to fix; outsiders, leaks, broken checks and lost data are held to strictly.
- No migration, no new dependency, no API route. New functions stand in blocks of their own; existing ones are neither reordered nor changed, because #111 and #114 change the same files.
- The repository is public: invented names and figures only.
- The circuit's lines for this issue are on the branch already (`docs/circuit/sectors/access.md`, `books.md`).
- Spec check: 0 mismatches the code settles, 0 decisions, at 3798ed1

---

### Task 1: Who is an admin of the books, and the notice

**Files:**
- Modify: `src/modules/access/check.ts`
- Modify: `src/modules/access/events.ts`
- Modify: `src/modules/access/grants.ts`
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/app/(app)/@notices/notices.tsx`
- Modify: `messages/id/people.json`
- Modify: `messages/en/people.json`
- Modify: `messages/zh/people.json`
- Test: `src/modules/access/check.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: `isAdminOfBooks(taxpayer: string): Promise<boolean>` in `check.ts`; the event kind `account_given`; `givenAccounts(): Promise<{ by: string; owner: string; name: string; at: string }[]>` in `people-data.ts`.

- [ ] **Step 1: Write the failing tests**

In `check.test.ts` add `isAdminOfBooks` to the import from `./check`, and at the end:

```ts
test('an admin of the books is one of the household the taxpayer belongs to', async () => {
  const admin = await addUser(household)
  const manager = await addUser(household, { role: 'manager' })
  const answers = { [admin]: true, [users.keeper]: true, [manager]: false, [users.member]: false, [users.stranger]: false }
  for (const [user, answer] of Object.entries(answers)) {
    await signInAs(user)
    expect(await isAdminOfBooks(taxpayer)).toBe(answer)
  }
  // Keeping the taxpayer is not enough: this one lives in another household.
  const elsewheres = await addTaxpayerOf(users.keeper, elsewhere)
  await signInAs(users.keeper)
  for (const id of [elsewheres, randomUUID(), 'x', '']) expect(await isAdminOfBooks(id)).toBe(false)
  newBrowser()
  expect(await isAdminOfBooks(taxpayer)).toBe(false)
})
```

In `people-pages.test.tsx` add `import { writeEvent } from './events'` and, before the test 'the page to start or join a household offers the countries by name':

```tsx
test('the bar about an account given away: for the household, once for two alike, for 30 days, and not the account', async () => {
  const joko = await addUser(elsewhere, { display_name: 'Joko Contoh', switched_off_at: new Date() })
  const given = (to: string, of = household) =>
    writeEvent(db, {
      kind: 'account_given',
      actor: budi,
      subject: to,
      detail: { household: of, taxpayer: randomUUID(), account: randomUUID(), from: joko },
    })
  const barsOf = async (user: string) => {
    await signInAs(user)
    const bars = (await html(Notices())).matchAll(/<a [^>]*?class="([^"]*)"[^>]*?href="([^"]*)"[^>]*>([^<]*)/g)
    return [...bars].filter(([, , href]) => href === '/books').map(([, look, , text]) => [look.includes('red'), text])
  }
  const today = dayIn(0)
  const bar = (name: string) => [false, `Budi Contoh gave a cash or bank account of Joko Contoh to ${name} on ${today}.`]

  await given(siti)
  await given(siti)
  await given(budi)
  for (const user of [budi, siti]) expect(await barsOf(user)).toEqual([bar('Budi Contoh'), bar('Siti Contoh')])
  expect(await barsOf(jauh)).toEqual([])

  // With nothing else to say, the bars are there alone.
  await db.updateTable('users').set({ successor_user_id: jauh }).where('id', '=', siti).execute()
  await signInAs(siti)
  expect((await html(Notices())).match(/<a /g)).toHaveLength(2)

  const age = (days: number) => sql`update access_events set at = at - ${days} * interval '1 day'`.execute(db)
  await age(29)
  expect(await barsOf(siti)).toHaveLength(2)
  await age(1)
  expect(await barsOf(siti)).toEqual([])
})

test('an account given away is told on each day it happened, and not once a person in it is deleted', async () => {
  const joko = await addUser(household, { display_name: 'Joko Contoh', switched_off_at: new Date() })
  const given = () =>
    writeEvent(db, { kind: 'account_given', actor: budi, subject: siti, detail: { household, from: joko } })
  await given()
  await sql`update access_events set at = at - interval '1 day'`.execute(db)
  await given()
  const names = { by: 'Budi Contoh', owner: 'Joko Contoh', name: 'Siti Contoh' }
  expect(await givenAccounts()).toEqual([
    { ...names, at: dayIn(0) },
    { ...names, at: dayIn(-1) },
  ])
  await db.deleteFrom('users').where('id', '=', joko).execute()
  expect(await givenAccounts()).toEqual([])
})
```

with `import { givenAccounts } from './people-data'`. In the test 'nobody signed in is sent to the sign-in page' nothing changes: `Notices` is there.

- [ ] **Step 2: Run them to see them fail**

First add stubs that answer wrongly (`isAdminOfBooks` returning `false`, `givenAccounts` returning `[]`, the kind in `events.ts`), so that the assertions fail and not the imports.

Run: `npm test -- src/modules/access/check.test.ts src/modules/access/people-pages.test.tsx`
Expected: FAIL in the three new tests on their assertions.

- [ ] **Step 3: Implement**

`check.ts`: import `isAdminOf` beside `decide`, and after `filterAllowed`:

```ts
/** Whether the signed-in user is an admin of the household the taxpayer belongs to. False for a text that is no id. */
export async function isAdminOfBooks(taxpayer: string): Promise<boolean> {
  const user = await currentUser()
  return user !== null && UUID.test(taxpayer) && isAdminOf(user, taxpayer.toLowerCase())
}
```

`events.ts`: add `| 'account_given'` as the last kind.

`grants.ts`, the comment of `removeRecordGrants`:

```ts
/**
 * Deletes every grant on a record that is being deleted, or that an admin gives to a new owner. The part that owns the
 * record has authorised that, and calls this in the same transaction. It uses no other connection, because the caller may
 * hold a lock.
 */
```

`people-data.ts`, after `byServer`:

```ts
/**
 * The accounts of switched-off owners that an admin gave away in the signed-in user's household in the last 30 days, newest
 * first, without saying which account. Those that read the same are one.
 */
export async function givenAccounts() {
  const { householdId } = await requireUser()
  const rows = await db
    .selectFrom('access_events')
    .innerJoin('users as actor', 'actor.id', 'actor_user_id')
    .innerJoin('users as receiver', 'receiver.id', 'subject_user_id')
    .innerJoin('users as former', (join) => join.on(sql`former.id::text`, '=', sql`access_events.detail ->> 'from'`))
    .select(['at', 'actor.display_name as by', 'former.display_name as owner', 'receiver.display_name as name'])
    .where('kind', '=', 'account_given')
    .where('at', '>', sql<Date>`now() - interval '30 days'`)
    .where(sql`detail ->> 'household'`, '=', householdId)
    .orderBy('access_events.id', 'desc')
    .execute()
  const given = rows.map(({ at, ...names }) => ({ ...names, at: dayOf(at) }))
  return [...new Map(given.map((one) => [JSON.stringify(one), one])).values()]
}
```

`notices.tsx`: import `givenAccounts`; `const given = await givenAccounts()` after `admins`; `given.length === 0` among the conditions of the early return; and after the bars of `admins`:

```tsx
      {given.map(({ by, owner, name, at: date }, index) => (
        <NoticeBar key={index} href="/books">
          {t('users.accountGiven', { by, owner, name, date })}
        </NoticeBar>
      ))}
```

`people.json`, the last key of `users`:

- id: `"accountGiven": "{by} memberikan akun kas atau bank milik {owner} kepada {name} pada {date}."`
- en: `"accountGiven": "{by} gave a cash or bank account of {owner} to {name} on {date}."`
- zh: `"accountGiven": "{by} 已于 {date} 将 {owner} 的现金或银行科目交给 {name}。"`

- [ ] **Step 4: Run the tests, the linter and the types**

Run: `npm test -- src/modules/access src/i18n && npm run lint && npm run typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/access 'src/app/(app)/@notices/notices.tsx' messages
git commit -m "feat: the household is told when an account of a switched-off owner is given away (#22)"
```

### Task 2: Giving the account

**Files:**
- Modify: `src/modules/books/accounts.ts`
- Modify: `src/modules/books/actions.ts`
- Test: `src/modules/books/accounts.test.ts`
- Test: `src/modules/books/actions.test.ts`
- Test: `src/modules/books/lock.test.ts`

**Interfaces:**
- Depends: 1
- Model: standard
- Consumes: from Task 1 `isAdminOfBooks(taxpayer: string): Promise<boolean>` of `@/modules/access/check` and the event kind `account_given` of `writeEvent` in `@/modules/access/events`.
- Produces: `ownerless(taxpayer: string): Promise<{ id: string; code: string; name: string; owner: string }[]>`, `newOwners(taxpayer: string): Promise<{ id: string; name: string }[]>`, `giveAccount(taxpayer: string, id: string, to: string): Promise<Answer>` in `accounts.ts`; the action `giveAccount(_: Answer | null, form: FormData): Promise<Answer>` in `actions.ts`, which reads the fields `taxpayer`, `account` and `to`.

- [ ] **Step 1: Write the failing tests**

In `accounts.test.ts` import `giveAccount`, `newOwners`, `ownerless` from `./accounts`, and `addAbleUser`, `addUser`, `connectionsWait`, `newBrowser` from `@/modules/access/test-support`; import `lockBooks` from `./ledger` and `sql` from `kysely`. `openBooksOfKeeper` signs in `keeper`, an admin without a password; `owner` and `other` are admins of another household. At the end:

```ts
/** Somebody of the household who is switched off, with a private, a plain and an archived cash account. */
async function leftBehind() {
  const gone = await addUser(household, { display_name: 'Joko Contoh', role: 'reader', switched_off_at: new Date() })
  const [hidden, plain, archived] = [
    await addPrivateCash(taxpayer, gone, '1900'),
    await addPrivateCash(taxpayer, gone, '1901'),
    await addPrivateCash(taxpayer, gone, '1902'),
  ]
  await db.updateTable('books_accounts').set({ private: false }).where('id', '=', plain).execute()
  await db.updateTable('books_accounts').set({ archived_at: new Date() }).where('id', '=', archived).execute()
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh', role: 'reader' })
  return { gone, hidden, plain, archived, ani }
}
const ownerOf = async (id: string) => (await storedAccount(taxpayer, id))!.owner_user_id
const switchOn = (user: string, switched_off_at: Date | null = null) =>
  db.updateTable('users').set({ switched_off_at }).where('id', '=', user).execute()
const grantsOn = async (id: string) =>
  (await db.selectFrom('access_grants').select('id').where('record_id', '=', id).execute()).length
const givenEvents = () =>
  db
    .selectFrom('access_events')
    .select(['actor_user_id', 'subject_user_id', 'detail'])
    .where('kind', '=', 'account_given')
    .execute()

test('an admin sees the cash accounts of a switched-off owner, and who may have them', async () => {
  const { gone, hidden, plain, archived, ani } = await leftBehind()
  await addUser(household, { display_name: 'Belum Masuk' })
  await addAbleUser(household, { display_name: 'Sudah Pergi', switched_off_at: new Date() })
  const line = (id: string, code: string) => ({ id, code, name: 'Kas Siti', owner: 'Joko Contoh' })
  const all = [line(hidden, '1900'), line(plain, '1901'), line(archived, '1902')]
  expect(await ownerless(taxpayer)).toEqual(all)
  expect(await newOwners(taxpayer)).toEqual([{ id: ani, name: 'Ani Contoh' }])

  const manager = await addUser(household, { role: 'manager' })
  await give(other, BOOKKEEPING)
  for (const user of [manager, ani, owner, other]) {
    await signInAs(user)
    expect([await ownerless(taxpayer), await newOwners(taxpayer)]).toEqual([[], []])
  }
  newBrowser()
  expect([await ownerless(taxpayer), await newOwners(taxpayer)]).toEqual([[], []])

  await signInAs(keeper)
  for (const id of ['x', randomUUID()]) expect([await ownerless(id), await newOwners(id)]).toEqual([[], []])
  await switchOn(gone)
  expect(await ownerless(taxpayer)).toEqual([])
  await switchOn(gone, new Date())
  await closeIntoOther(taxpayer, household, keeper)
  expect(await ownerless(taxpayer)).toEqual([])
})

test('an account given away has its new owner, stays private, and the access on it ends', async () => {
  const { gone, hidden, plain, archived, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await give(owner, ['books.account.view'], hidden)
  await give(other, ['books.account.view'], plain)
  await give(other, ['books.account.view'])
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(ok)
  expect(await storedAccount(taxpayer, hidden)).toMatchObject({ owner_user_id: ani, private: true, archived_at: null })
  expect([await grantsOn(hidden), await grantsOn(plain)]).toEqual([0, 1])
  expect(await db.selectFrom('access_grants').select('id').where('record_id', 'is', null).execute()).toHaveLength(1)
  expect(await givenEvents()).toEqual([
    { actor_user_id: keeper, subject_user_id: ani, detail: { household, taxpayer, account: hidden, from: gone } },
  ])

  expect(await accountOf(taxpayer, hidden)).toBeNull()
  await signInAs(ani)
  expect(await accountOf(taxpayer, hidden)).toMatchObject({ id: hidden })

  await signInAs(keeper)
  expect(await giveAccount(taxpayer, archived, ani)).toEqual(ok)
  expect(await storedAccount(taxpayer, archived)).toMatchObject({ owner_user_id: ani, archived_at: expect.any(Date) })
  expect((await ownerless(taxpayer)).map(({ id }) => id)).toEqual([plain])
  // Whoever comes back does not get it back.
  await switchOn(gone)
  expect(await ownerOf(hidden)).toBe(ani)
})

test('an admin takes a private account themself', async () => {
  const { hidden } = await leftBehind()
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  expect(await accountOf(taxpayer, hidden)).toBeNull()
  expect(await giveAccount(taxpayer, hidden, keeper)).toEqual(ok)
  expect(await accountOf(taxpayer, hidden)).toMatchObject({ owner_user_id: keeper, private: true })
})

test('nobody else gives an account away, and none of an active owner', async () => {
  const { gone, hidden, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await give(other, [...BOOKKEEPING, 'books.account.delete'])
  const manager = await addAbleUser(household, { role: 'manager' })
  const theirs = await addTaxpayerOf(other, await addHousehold(), 'Warung Contoh')
  const isKept = async () => {
    expect([await ownerOf(hidden), await grantsOn(hidden), await givenEvents()]).toEqual([gone, 1, []])
  }

  for (const user of [manager, ani, owner, other]) {
    await signInAs(user)
    for (const to of [user, ani]) expect(await giveAccount(taxpayer, hidden, to)).toEqual(refused('denied'))
  }
  await signInAs(manager)
  await switchOn(manager, new Date())
  await expect(giveAccount(taxpayer, hidden, ani)).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  await expect(giveAccount(taxpayer, hidden, ani)).rejects.toThrow('redirect to /sign-in')
  await isKept()

  await signInAs(keeper)
  const able = await addAbleUser(await addHousehold())
  // Of another household, switched off, not set up yet, nobody, and no id.
  for (const to of [able, gone, manager, await addUser(household), randomUUID(), 'x', ''])
    expect(await giveAccount(taxpayer, hidden, to)).toEqual(refused('denied'))
  // An account of an active owner, one that is no cash account, one of other books, none, and no id.
  for (const id of [await accountId(taxpayer, '1000'), await accountId(taxpayer, '4000'), randomUUID(), 'x'])
    expect(await giveAccount(taxpayer, id, ani)).toEqual(refused('denied'))
  for (const of of [theirs, randomUUID(), 'x']) expect(await giveAccount(of, hidden, ani)).toEqual(refused('denied'))
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(second, 'IDR')
  expect(await giveAccount(second, hidden, ani)).toEqual(refused('denied'))
  await switchOn(gone)
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(refused('denied'))
  await isKept()
  expect(await ownerOf(await accountId(taxpayer, '1000'))).toBe(keeper)
})

test('in closed books no account is given away', async () => {
  const { gone, hidden, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await closeIntoOther(taxpayer, household, keeper)
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(refused('closed'))
  expect([await ownerOf(hidden), await grantsOn(hidden), await givenEvents()]).toEqual([gone, 1, []])
})

test('of two admins who give one account at once, one is refused', async () => {
  const { hidden, ani } = await leftBehind()
  const dewi = await addAbleUser(household, { display_name: 'Dewi Contoh' })
  const { answers } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const first = giveAccount(taxpayer, hidden, ani)
    await connectionsWait(1)
    await signInAs(dewi)
    const second = giveAccount(taxpayer, hidden, dewi)
    await connectionsWait(2)
    return { answers: Promise.all([first, second]) }
  })
  const both = await answers
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('denied'))
  expect(await ownerOf(hidden)).toBe(both[0].ok ? ani : dewi)
  expect(await givenEvents()).toHaveLength(1)
})
```

`addHousehold` comes from the same test support. Remove the import of `sql` when nothing uses it.

In `actions.test.ts`, following its other tests and its `formOf`:

```ts
test('giving an account away reads the form and shows the page again, and not after a refusal', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const ani = await addAbleUser(household, { role: 'reader' })
  const account = await addPrivateCash(taxpayer, gone)
  const send = (to: string) => actions.giveAccount(null, formOf({ taxpayer, account, to }))
  expect(await send('')).toEqual(denied)
  expect(refresh).not.toHaveBeenCalled()
  expect(await send(ani)).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledOnce()
  await signInAs(ani)
  expect(await send(ani)).toEqual(denied)
})
```

with `addAbleUser` and `addUser` in its import of the test support.

In `lock.test.ts`, whose database client has only two connections, import `giveAccount` from `./accounts`, `addPrivateCash` from `./test-support` and `addAbleUser`, `addGrant`, `addHousehold`, `addUser` from `@/modules/access/test-support`, and at the end:

```ts
/** Gives an account away while `meanwhile` holds the row of the new owner, or the books, and gives the answer. */
async function giveWhile(id: string, to: string, lock: 'to' | 'books', meanwhile: (trx: Transaction<DB>) => Promise<unknown>) {
  const { giving } = await db.transaction().execute(async (trx) => {
    if (lock === 'books') await lockBooks(trx, taxpayer)
    else await trx.selectFrom('users').select('id').where('id', '=', to).forUpdate().execute()
    let answered = false
    const giving = giveAccount(taxpayer, id, to).finally(() => (answered = true))
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => answered || (await isWaiting.execute(trx)).rows.length > 0, 5000)
    expect(answered).toBe(false)
    await meanwhile(trx)
    return { giving }
  })
  return giving
}

test('giving an account away waits for what happens to the people in it, and then refuses', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const heir = await addAbleUser(household)
  const id = await addPrivateCash(taxpayer, gone)
  const viewer = await addUser(await addHousehold())
  const record = { record_kind: 'books.account', record_id: id }
  await addGrant({ to_user_id: viewer, given_by: gone, taxpayer_id: taxpayer, ...record }, ['books.account.view'])
  const setUser = (user: string, set: { switched_off_at?: Date | null; household_id?: string }) => (trx: Transaction<DB>) =>
    trx.updateTable('users').set(set).where('id', '=', user).execute()
  const isStill = async (owner: string) => {
    const left = await db.selectFrom('books_accounts').select('owner_user_id').where('id', '=', id).execute()
    expect(left).toEqual([{ owner_user_id: owner }])
    expect(await db.selectFrom('access_grants').select('id').execute()).toHaveLength(1)
  }
  const denied = { ok: false, error: 'denied' }

  const leaving = await addAbleUser(household)
  expect(await giveWhile(id, leaving, 'to', setUser(leaving, { switched_off_at: new Date() }))).toEqual(denied)
  const moving = await addAbleUser(household)
  const elsewhere = await addHousehold()
  expect(await giveWhile(id, moving, 'to', setUser(moving, { household_id: elsewhere }))).toEqual(denied)
  await isStill(gone)

  const staying = await addAbleUser(household)
  expect(await giveWhile(id, staying, 'books', setUser(gone, { switched_off_at: null }))).toEqual(denied)
  await isStill(gone)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', gone).execute()

  // A successor takes it after it was read under the lock.
  const passOn = (trx: Transaction<DB>) =>
    trx.updateTable('books_accounts').set({ owner_user_id: heir }).where('id', '=', id).execute()
  expect(await giveWhile(id, staying, 'to', passOn)).toEqual(denied)
  await isStill(heir)
})

test('a keeper who moves away with the books meanwhile is not given an account in them', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const id = await addPrivateCash(taxpayer, gone)
  const viewer = await addUser(await addHousehold())
  const record = { record_kind: 'books.account', record_id: id }
  await addGrant({ to_user_id: viewer, given_by: gone, taxpayer_id: taxpayer, ...record }, ['books.account.view'])
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  const household_id = await addHousehold()
  await signInAs(await addAbleUser(household))
  // The move is stored before the new owner is looked up.
  const answer = await giveWhile(id, keeper, 'books', async (trx) => {
    await trx.updateTable('users').set({ household_id }).where('id', '=', keeper).execute()
    await trx.updateTable('taxpayers').set({ household_id }).where('id', '=', taxpayer).execute()
  })
  expect(answer).toEqual({ ok: false, error: 'denied' })
  const left = await db.selectFrom('books_accounts').select('owner_user_id').where('id', '=', id).execute()
  expect(left).toEqual([{ owner_user_id: gone }])
  expect(await db.selectFrom('access_grants').select('id').execute()).toHaveLength(1)
})
```

with `signInAs` in the import of the test support and `type Transaction` added to its import from `kysely`.

- [ ] **Step 2: Run them to see them fail**

Add stubs first (`ownerless` and `newOwners` returning `[]`, `giveAccount` returning `refused('denied')`, the action), so that the assertions fail and not the imports.

Run: `npm test -- src/modules/books/accounts.test.ts src/modules/books/actions.test.ts src/modules/books/lock.test.ts`
Expected: FAIL on assertions. A test made only of refusals passes with this stub: once the code stands, take each condition out for a moment and see the test fail (Step 4).

- [ ] **Step 3: Implement**

`accounts.ts`: `isAdminOfBooks` in the import from `@/modules/access/check`, `import { writeEvent } from '@/modules/access/events'`, `import { isAble } from '@/modules/access/requests'`, `isId` and `type Reader` from `./visible`. At the end of the file, a block of its own:

```ts
/** For an admin: the cash accounts whose owner is switched off, by code; none of closed books. */
export async function ownerless(taxpayer: string) {
  if (!(await isAdminOfBooks(taxpayer))) return []
  return db
    .selectFrom('books_accounts')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'books_accounts.taxpayer_id')
    .innerJoin('users', 'users.id', 'owner_user_id')
    .select(['books_accounts.id', 'books_accounts.code', 'books_accounts.name', 'users.display_name as owner'])
    .where('books_accounts.taxpayer_id', '=', taxpayer)
    .where('closed_on', 'is', null)
    .where('switched_off_at', 'is not', null)
    .orderBy(sql`code collate "C"`)
    .execute()
}

/** The users of a household who can sign in. */
const ableUsers = (on: Reader, household: string) =>
  on.selectFrom('users').where('household_id', '=', household).where(isAble)

/** For an admin: who may be given such an account, by name. */
export async function newOwners(taxpayer: string) {
  if (!(await isAdminOfBooks(taxpayer))) return []
  const { householdId } = await requireUser()
  return ableUsers(db, householdId).select(['id', 'display_name as name']).orderBy('display_name').execute()
}

/** Gives the cash account of a switched-off owner to a user of the household. Only an admin does, also to themself. */
export async function giveAccount(taxpayer: string, id: string, to: string): Promise<Answer> {
  const user = await requireUser()
  if (!(await isAdminOfBooks(taxpayer)) || !isId(id) || !isId(to)) return refused('denied')
  return underLock(taxpayer, async (trx) => {
    const from = (await accountsOf(taxpayer, trx)).find((account) => account.id === id)?.owner_user_id
    if (!from) return refused('denied')
    // Of the admin's household, because the books may have moved away with their keeper meanwhile. Until the commit they are
    // neither switched off nor moved. The old owner's row is not locked: a switch-off locks along the chain of successors,
    // and the two could wait for each other.
    const able = await ableUsers(trx, user.householdId).select('id').where('id', '=', to).forShare().executeTakeFirst()
    if (!able) return refused('denied')
    const { numUpdatedRows } = await trx
      .updateTable('books_accounts')
      .set({ owner_user_id: to })
      .where('id', '=', id)
      .where('owner_user_id', '=', from)
      .where(({ exists, selectFrom }) =>
        exists(selectFrom('users').select('users.id').where('users.id', '=', from).where('switched_off_at', 'is not', null))
      )
      .executeTakeFirst()
    if (!numUpdatedRows) return refused('denied')
    // Only now: what was done before a refusal is kept.
    await removeRecordGrants('books.account', id, user, trx)
    const detail = { household: user.householdId, taxpayer, account: id, from }
    await writeEvent(trx, { kind: 'account_given', actor: user.id, subject: to, detail })
    return { ok: true }
  })
}
```

`actions.ts`, after `unarchiveAccount`:

```ts
export async function giveAccount(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () =>
    shown(await accounts.giveAccount(text(form, 'taxpayer'), text(form, 'account'), text(form, 'to')))
  )
}
```

- [ ] **Step 4: Run the tests, and prove the refusals**

Run: `npm test -- src/modules/books && npm run lint && npm run typecheck`
Expected: PASS

Then take out, one at a time, and name in the report the test that fails for each: the check `isAdminOfBooks` in `giveAccount`; `where(isAble)`; the household in `ableUsers`, and the same with the taxpayer's present household in its place; `forShare`; the `where` on `owner_user_id`; the `exists` on the switched-off owner; and move `removeRecordGrants` above the update. Put each back and check with `git diff` that the file is as before.

- [ ] **Step 5: Commit**

```bash
git add src/modules/books
git commit -m "feat: an admin gives the account of a switched-off owner to another user (#22)"
```

### Task 3: The block on the list of accounts

**Files:**
- Create: `src/modules/books/components/give-account-form.tsx`
- Modify: `src/app/(app)/books/[taxpayer]/accounts/page.tsx`
- Modify: `src/modules/books/accounts.ts`
- Modify: `messages/id/books.json`
- Modify: `messages/en/books.json`
- Modify: `messages/zh/books.json`
- Test: `src/app/(app)/books/books.test.tsx`
- Test: `tests/e2e/books.spec.ts`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 2 `ownerless(taxpayer)` giving `{ id, code, name, owner }[]` and `newOwners(taxpayer)` giving `{ id, name }[]` of `@/modules/books/accounts`, and the action `giveAccount` of `@/modules/books/actions`, which reads `taxpayer`, `account` and `to`; from Task 1 the bar with `users.accountGiven`.
- Produces: `GiveAccountForm`.

- [ ] **Step 1: Write the failing tests**

`books.test.tsx`, after the test 'the list of accounts has a form for whoever may add one' (`addAbleUser` joins the import of the test support):

```tsx
test('an admin finds the accounts of a switched-off owner under the list, without an amount', async () => {
  const TITLE = 'Accounts without an active owner'
  expect(await accounts()).not.toContain(TITLE)

  const gone = await addUser(household, { display_name: 'Joko Contoh', role: 'manager' })
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh', role: 'manager' })
  const hidden = await addPrivateCash(taxpayer, gone)
  await signInAs(gone)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 7531],
    ['4000', -7531],
  ])
  await signInAs(keeper)
  expect(await accounts()).not.toContain(TITLE)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', gone).execute()

  const page = await accounts()
  const block = page.slice(page.indexOf(TITLE))
  contains(block, [
    'Everybody in the household is told.',
    '1900 Kas Siti',
    'Owner: Joko Contoh',
    'aria-label="1900 Kas Siti"',
    `value="${hidden}"`,
    `<option value="${ani}">Ani Contoh</option>`,
    '>Give<',
  ])
  expect(block).toMatch(/<select[^>]* name="to"[^>]*>\s*<option value=""( selected="")?><\/option>/)
  expect(block).toMatch(/<select[^>]* required=""/)
  expect(page).not.toMatch(/7[.,]531|>7531/)
  expect(page).not.toContain(`/accounts/${hidden}`)

  await signInAs(ani)
  expect(await accounts()).not.toContain(TITLE)
  await give(other, ['books.account.view', 'books.account.create'])
  await signInAs(other)
  expect(await accounts()).not.toContain(TITLE)
})
```

In the test 'closed books say into whose they went, and have no form and no link to book', before the first `closeIntoOther`, add a switched-off owner with a cash account:

```tsx
  await addPrivateCash(taxpayer, await addUser(household, { switched_off_at: new Date() }))
```

and beside `expect(pages.accounts).not.toContain('Add account')`:

```tsx
  expect(pages.accounts).not.toContain('Accounts without an active owner')
```

`tests/e2e/books.spec.ts`, with `import pg from 'pg'`, at the end:

```ts
test('an admin takes the private account of a switched-off user, opens it, and the household is told', async ({ page }) => {
  const admin = await createUser()
  const gone = await createUser({ household: admin.household, role: 'reader' })
  await setUpAndSignIn(page, admin)
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Daftar akun' })).toBeVisible()

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(
      `insert into books_accounts (taxpayer_id, code, name, type, flow, is_cash, owner_user_id, private)
       select taxpayers.id, '1900', 'Kas Titipan', 'asset', 'operating', true, users.id, true
       from taxpayers join users using (household_id) where username = $1`,
      [gone.username]
    )
    await client.query('update users set switched_off_at = now() where username = $1', [gone.username])
  } finally {
    await client.end()
  }

  await page.getByRole('link', { name: 'Daftar akun' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Kas Titipan' })
  const form = page.getByRole('form', { name: '1900 Kas Titipan' })
  await expect(page.getByText(`Pemilik: ${gone.username}`)).toBeVisible()
  await expect(row).toHaveCount(0)
  const to = form.getByLabel('Pemilik baru')
  await expect(to).toHaveValue('')
  // Without a choice the browser does not send it.
  await form.getByRole('button', { name: 'Berikan' }).click()
  await expect(form).toBeVisible()
  await to.selectOption({ label: admin.username })
  await form.getByRole('button', { name: 'Berikan' }).click()
  await expect(form).toHaveCount(0)
  await expect(page.getByText('Akun tanpa pemilik aktif')).toHaveCount(0)
  await expect(row).toContainText('Pribadi')

  await row.getByRole('link', { name: 'Kas Titipan' }).click()
  await expect(page).toHaveURL(/\/accounts\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('form', { name: 'Pribadi' }).getByRole('checkbox')).toBeChecked()
  const told = `${admin.username} memberikan akun kas atau bank milik ${gone.username} kepada ${admin.username} pada `
  await expect(page.getByRole('link', { name: told })).toHaveAttribute('href', '/books')
})
```

- [ ] **Step 2: Run the page's test to see it fail**

Run: `npm test -- 'src/app/(app)/books/books.test.tsx'`
Expected: FAIL in the new test: the block is not on the page.

- [ ] **Step 3: Implement**

`books.json`, `give` as the last key of `accounts`:

```json
"give": {
  "title": "Akun tanpa pemilik aktif",
  "hint": "Pemilik akun ini sudah dinonaktifkan. Berikan akun kepada pengguna lain di rumah tangga ini. Akun pribadi tetap pribadi. Akses yang diberikan atas akun-akun ini berakhir. Semua orang di rumah tangga ini diberi tahu.",
  "owner": "Pemilik: {name}",
  "to": "Pemilik baru",
  "submit": "Berikan"
}
```

```json
"give": {
  "title": "Accounts without an active owner",
  "hint": "The owner of these accounts is switched off. Give each to another user of this household. A private account stays private. Access given on any of these accounts ends. Everybody in the household is told.",
  "owner": "Owner: {name}",
  "to": "New owner",
  "submit": "Give"
}
```

```json
"give": {
  "title": "所有人已停用的科目",
  "hint": "这些科目的所有人已停用。请将其交给本家庭的其他用户。私密科目仍为私密。这些科目上已给予的访问权限均将终止。本家庭的每个人都会收到通知。",
  "owner": "所有人：{name}",
  "to": "新所有人",
  "submit": "交给"
}
```

`give-account-form.tsx`:

```tsx
'use client'

import { Field, Label } from '@/components/catalyst/fieldset'
import { Select } from '@/components/catalyst/select'
import { FormError } from '@/components/ui/form-error'
import { PendingButton } from '@/components/ui/pending-button'
import { useTranslations } from 'next-intl'
import { useFormAction, type FormAction } from './use-form-action'

type Props = {
  action: FormAction
  taxpayer: string
  account: { id: string; code: string; name: string }
  users: { id: string; name: string }[]
}

/** For an admin alone: gives the account of a switched-off owner to one of the users. */
export function GiveAccountForm({ action, taxpayer, account, users }: Props) {
  const t = useTranslations('books.accounts.give')
  const { form, pending, refusal } = useFormAction(action)

  return (
    <form {...form} aria-label={`${account.code} ${account.name}`} className="max-w-md space-y-4">
      <input type="hidden" name="taxpayer" value={taxpayer} />
      <input type="hidden" name="account" value={account.id} />
      <Field>
        <Label>{t('to')}</Label>
        <Select name="to" required defaultValue="">
          <option value="" />
          {users.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <FormError text={refusal} />
      <PendingButton pending={pending}>{t('submit')}</PendingButton>
    </form>
  )
}
```

`accounts/page.tsx`: import `Strong`, `Text` beside `TextLink`, `giveAccount` beside `addAccount`, `GiveAccountForm`, and `newOwners`, `ownerless` from `@/modules/books/accounts`. After `mayAdd` and its refusal: `const left = await ownerless(taxpayer)` and `const users = left.length > 0 ? await newOwners(taxpayer) : []`. Between the table and the form to add an account:

```tsx
        {left.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('accounts.give.title')}</Subheading>
            <Text>{t('accounts.give.hint')}</Text>
            <ul className="space-y-8">
              {left.map(({ owner, ...account }) => (
                <li key={account.id} className="space-y-2">
                  <Text>
                    <Strong>{`${account.code} ${account.name}`}</Strong> · {t('accounts.give.owner', { name: owner })}
                  </Text>
                  <GiveAccountForm action={giveAccount} taxpayer={taxpayer} account={account} users={users} />
                </li>
              ))}
            </ul>
          </section>
        )}
```

`accounts.ts`, only a comment in `giveAccount`, whose "they" reads as the books: "Until the commit they are neither switched off nor moved." becomes "Until the commit the new owner is neither switched off nor moved."; wrap the comment at 120 characters.

- [ ] **Step 4: Run the tests**

Run: `npm test -- 'src/app/(app)/books' src/i18n && npm run lint && npm run typecheck && npm run test:e2e -- books.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/books messages 'src/app/(app)/books' tests/e2e/books.spec.ts
git commit -m "feat: the list of accounts has a block for those of a switched-off owner (#22)"
```

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the check and the event that both others use |
| 2 | 2 | uses the check and the event of 1 |
| 3 | 3 | the page calls what 2 made, and its browser test sees the bar of 1 |
