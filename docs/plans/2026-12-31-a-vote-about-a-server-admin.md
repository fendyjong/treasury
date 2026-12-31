# A Vote about a Server Admin: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins of different households appoint and remove a server admin on screen, by a vote that lasts 7 days.

**Architecture:** Two new kinds of request, `server_admin_name` and `server_admin_take`, run on the requests that are there. Their outcome counts households, is decided on day 7 and not before, and is carried out by a step that holds every user with the mark. The page of people gets the list of server admins with the forms to propose, and the page of requests counts households for a vote.

**Tech Stack:** Next.js 16, React 19, Kysely on PostgreSQL, next-intl, Vitest, Playwright. No new library and no migration.

**Spec:** https://github.com/fendyjong/treasury/issues/82#issuecomment-8223671879 (version 12), with the clarification https://github.com/fendyjong/treasury/issues/82#issuecomment-8247455325

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 06fb001
- The repository is public: invented examples only. No real name or figure in code, tests, commits or reports.
- No secret in the repository, and none printed: never print `~/.config/treasury/dev.env`, `DATABASE_URL` or `SECRET_KEY`.
- The server refuses, not only the page: `proposeServerAdmin` is for a signed-in user with the role `admin` or the mark; anybody else is `AccessDenied`. The list of server admins is `null` for anybody else.
- Never without a server admin who can sign in: `server_admin_take` and the switching off of a user with the mark both first lock every user with the mark, by id, `for no key update`, and read who can sign in from the locked rows.
- An approval counts once per household, for the household its giver was asked for, and only while the giver can sign in and is an admin of some household. Silence never lowers how many are needed.
- The vote is open until it is 7 days old, however many approved; one refusal by somebody who counts ends it at once. The proposer is not looked at.
- "Can sign in" is `isAble` everywhere: switched on and with a password.
- Refusals, all keys of `people`: `users.notFound`, `users.self`, `users.alreadyOpen`, `server.already`, `server.notOne`, `server.last`, `requests.nobody`, `requests.failed`; and `denied` for `AccessDenied`.
- The event is `server_admin_set` with the subject and `{ on: true }` or `{ on: false }`; its actor is the one the step is given, null when the time decides. An event holds ids only, never a name.
- In tests, a household that has a user who can sign in and no admin gets one by itself at the next `requireUser` or `settle` (`fillAdmins`). To take an admin out of a test, switch them off, or leave another able admin in their household.
- Tests move the clock with `passDays`; nothing waits for a real day.
- Indonesian, English and Chinese hold the same keys. The texts are those of the spec's table, copied exactly.
- Permissions stay simple: a way that only a dishonest person with a role could use is a note, not a finding to fix. Outsiders, leaks, broken checks and lost data are held to strictly.
- The circuit's lines are on the branch already.
- Follow the style of the file you are in: no semicolons, single quotes, 120 columns, comments only for a why the code cannot show. `npx prettier --check <files>` and `npx eslint <files>` pass.
- One full check at a time on this machine: a driver runs only the test files its task names, with `npm test -- <files>`, and `npm run typecheck`; never `npm run check`.
- Not in this issue: a server admin laying the mark down alone, telling everybody who the server admins are, a reminder to those who have not answered.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | disjoint files: the rule and its steps, and the texts with the shared question |
| 2 | 3 | the screens need the steps of Task 1 and the texts and the question of Task 2 |
| 3 | 4 | the browser test needs the screens |
| 4 | 5 | the sweep: what review #1 found, in four files |

### Task 1: The vote, its outcome and its steps

**Files:**
- Modify: `src/modules/access/request-outcome.ts`
- Test: `src/modules/access/request-outcome.test.ts`
- Modify: `src/modules/access/requests.ts`
- Test: `src/modules/access/requests.test.ts`
- Modify: `src/modules/access/request-kinds.ts`
- Test: `src/modules/access/request-kinds.test.ts`

**Interfaces:**
- Depends: none
- Model: most-capable
- Consumes: nothing of another task.
- Produces: `proposeServerAdmin(typed: string, to: 'name' | 'take'): Promise<Proposed>` from `request-kinds.ts`; `OpenRequest` of `requests.ts` with `isVote: boolean`, and for a vote `approvals: { approved, needed }` in households and `until`, never null.

- [ ] **Step 1: Write the failing tests of the outcome**

In `request-outcome.test.ts` give the three constants an id (`{ id: 'x', answer: 'approve', able: true, admin: false }` and so on), import `votesOf`, and append:

```ts
const homes = { a: 'one', b: 'one', c: 'two', d: 'three', e: 'four' }
const by = (id: string, person: Asked): Asked => ({ ...person, id })
const voted = (people: Asked[], day = 7, more: Partial<RequestState> = {}) =>
  decided(people, day, { voters: homes, ...more })

test('a vote needs three households, and takes effect on day 7 and not before', () => {
  const two = [by('a', yes), by('b', yes), by('c', yes)]
  const three = [...two, by('d', yes), by('e', silent)]
  expect(voted(two)).toBe('lapsed')
  for (const day of [0, 6.99]) expect(voted(three, day)).toBe('open')
  expect(voted(three)).toBe('done')
  expect(voted([by('a', silent)], 6.99)).toBe('open')
  expect(voted([])).toBe('lapsed')
})

test('one refusal ends a vote at once, unless whoever gave it does not count', () => {
  const three = [by('a', yes), by('c', yes), by('d', yes)]
  expect(voted([...three, by('e', no)], 0)).toBe('refused')
  expect(voted([...three, by('e', no)])).toBe('refused')
  expect(voted([...three, by('e', gone(no))], 1)).toBe('open')
  expect(voted([...three, by('e', gone(no))])).toBe('done')
})

test('an approval in a vote counts only while its giver does, and silence lowers nothing', () => {
  expect(voted([by('a', yes), by('c', yes), by('d', gone(yes))])).toBe('lapsed')
  expect(voted([by('a', yes), by('c', yes), by('d', silent), by('e', silent)])).toBe('lapsed')
  // The other admin of the same household still speaks for it.
  expect(voted([by('a', gone(yes)), by('b', yes), by('c', yes), by('d', yes)])).toBe('done')
})

test('with fewer households all of them are needed', () => {
  const one = { a: 'one', b: 'one' }
  expect(voted([by('a', yes), by('b', silent)], 7, { voters: one })).toBe('done')
  expect(voted([by('a', silent), by('b', silent)], 7, { voters: one })).toBe('lapsed')
  const two = { a: 'one', c: 'two' }
  expect(voted([by('a', yes), by('c', silent)], 7, { voters: two })).toBe('lapsed')
  expect(voted([by('a', yes), by('c', yes)], 7, { voters: two })).toBe('done')
  // Nobody at all never agreed to anything.
  expect(voted([], 7, { voters: {} })).toBe('lapsed')
})

test('what becomes of the proposer changes nothing in a vote', () => {
  const three = [by('a', yes), by('c', yes), by('d', yes)]
  const proposer = { able: false }
  expect(voted(three, 1, { proposer })).toBe('open')
  expect(voted(three, 7, { proposer })).toBe('done')
})

test('counts the households that approved and how many are needed', () => {
  expect(votesOf([by('a', yes), by('b', yes), by('c', gone(yes)), by('d', silent)], homes)).toEqual({
    approved: 1,
    needed: 3,
  })
  expect(votesOf([by('a', silent)], { a: 'one' })).toEqual({ approved: 0, needed: 1 })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npm test -- src/modules/access/request-outcome.test.ts`
Expected: FAIL. `votesOf` does not exist yet, so first export a stub `votesOf` that gives `{ approved: 0, needed: 0 }`: then the assertions themselves fail.

- [ ] **Step 3: Write the rule**

In `request-outcome.ts`: `Asked` becomes `{ id: string; answer: 'approve' | 'refuse' | null; able: boolean; admin: boolean }`, and its comment says that for a vote `able` also asks for the role of an admin, in whatever household. `RequestState` gains

```ts
  /** For a vote only: the household for which each person was asked, by the person's id. */
  voters?: Record<string, string>
```

After `ANSWER_TIME`:

```ts
/** The kinds that are a vote about a server admin: it counts households and is decided when its time is over. */
export const VOTES = ['server_admin_name', 'server_admin_take']
export const isVote = (kind: string) => VOTES.includes(kind)

/** The time a vote lasts, however many have answered. */
export const VOTE_TIME = 7 * DAY

/** How many households have approved, by somebody who counts now, and how many are needed. */
export function votesOf(people: Asked[], voters: Record<string, string>) {
  const approving = people.filter(({ able, answer }) => able && answer === 'approve')
  return {
    approved: new Set(approving.map(({ id }) => voters[id])).size,
    needed: Math.min(NEEDED, new Set(Object.values(voters)).size),
  }
}
```

`outcome` begins with this, before its first line of today:

```ts
  const { createdAt, adminDecides, proposer, voters } = request
  if (voters) {
    if (people.some(({ able, answer }) => able && answer === 'refuse')) return 'refused'
    if (now.getTime() - createdAt.getTime() < VOTE_TIME) return 'open'
    const { approved, needed } = votesOf(people, voters)
    return approved > 0 && approved >= needed ? 'done' : 'lapsed'
  }
```

- [ ] **Step 4: Run them and see them pass**

Run: `npm test -- src/modules/access/request-outcome.test.ts`
Expected: PASS

- [ ] **Step 5: Write the failing tests of the requests**

In `requests.test.ts` import `proposeServerAdmin` with the other two from `./request-kinds`, and append:

```ts
describe('a vote about a server admin', () => {
  let jauh: string
  /** Budi proposes Siti, and the admin of the only other household is asked. */
  async function naming() {
    jauh = await addAbleUser(await addHousehold(), { username: 'jauh', display_name: 'Orang Jauh' })
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
    return (await requests()).at(-1)!.id
  }
  const outcomeOf = async (id: string) => (await requests()).find((request) => request.id === id)!.outcome
  const hasMark = async (id: string) =>
    (await db.selectFrom('users').select('server_admin').where('id', '=', id).executeTakeFirstOrThrow()).server_admin

  test('is decided at 7 days and not before, and another request of 7 days is left alone', async () => {
    const deleting = await deletingAHousehold()
    await as(siti, () => answer(deleting, 'approve'))
    const id = await naming()
    await as(jauh, () => answer(id, 'approve'))
    expect(await outcomeOf(id)).toBeNull()
    await passDays(6)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual([null, false])
    await passDays(1)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual(['done', true])
    expect(await outcomeOf(deleting)).toBeNull()
    expect(await events('server_admin_set')).toEqual([
      { kind: 'server_admin_set', actor: null, subject: siti, detail: { on: true } },
    ])
  })

  test('without the approval it needs it lapses, and the same person can be proposed again', async () => {
    const id = await naming()
    await passDays(7)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual(['lapsed', false])
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
  })

  test('one refusal ends it at once, and the same person can be proposed again at once', async () => {
    const id = await naming()
    await as(jauh, () => answer(id, 'refuse'))
    expect(await outcomeOf(id)).toBe('refused')
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
  })

  test('two pages that ask for the outcome at one moment settle it once', async () => {
    const id = await naming()
    await as(jauh, () => answer(id, 'approve'))
    await passDays(7)
    // The events are held, so the first is still at its step when the second comes.
    const calls = await db.transaction().execute(async (trx) => {
      await sql`lock table access_events in share mode`.execute(trx)
      const first = settle()
      await connectionsWait(1)
      const both = Promise.all([first, settle()])
      await connectionsWait(2)
      return { both }
    })
    await calls.both
    expect(await outcomeOf(id)).toBe('done')
    expect(await events('server_admin_set')).toHaveLength(1)
    expect(await events('request_closed')).toHaveLength(1)
  })

  test('only somebody asked answers it, so neither its proposer, the one concerned nor a member does', async () => {
    const id = await naming()
    for (const user of [budi, siti, joko])
      for (const given of ['approve', 'refuse'] as const)
        await expect(as(user, () => answer(id, given))).rejects.toThrow(AccessDenied)
    expect(await outcomeOf(id)).toBeNull()
    await as(budi, () => withdraw(id))
    expect(await outcomeOf(id)).toBe('withdrawn')
  })

  test('is listed with its households and its day, also while nobody asked can sign in', async () => {
    const deleting = await deletingAHousehold()
    await naming()
    const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const vote = { kind: 'server_admin_name', proposer: 'Budi Contoh', person: 'Siti Contoh', username: 'siti' }
    const counted = { approvals: { approved: 0, needed: 1 }, until, isVote: true }
    expect(await as(jauh, openRequests)).toEqual([
      { id: expect.any(String), ...vote, ...counted, role: 'asked', household: 'Rumah Contoh' },
    ])
    expect(await as(siti, openRequests)).toMatchObject([
      { ...vote, ...counted, role: 'subject', household: 'Rumah Contoh' },
      { id: deleting, isVote: false },
    ])
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', jauh).execute()
    expect((await as(budi, openRequests))[0]).toMatchObject({
      ...vote,
      ...counted,
      role: 'proposer',
      household: null,
    })
  })
})
```

Add `describe` to the import from `vitest`.

- [ ] **Step 6: Write the failing tests of the kinds**

In `request-kinds.test.ts` import `proposeServerAdmin` and `steps` from `./request-kinds`, `CannotCarryOut` from `./requests`, and append before the test `nobody signed in proposes anything`, which gains the line `() => proposeServerAdmin('budi', 'name'),`:

```ts
describe('a vote about a server admin', () => {
  let ani: string
  let joko: string
  let homes: string[]
  let tuti: string
  let wati: string
  let rina: string

  // Ani has the mark and is, like Joko, a member of Budi's household. The other three are admins of a household each.
  beforeEach(async () => {
    ani = await addAbleUser(household, { username: 'ani', role: 'reader', server_admin: true })
    joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
    homes = [await addHousehold(), await addHousehold(household), await addHousehold()]
    tuti = await addAbleUser(homes[0], { username: 'tuti' })
    wati = await addAbleUser(homes[1], { username: 'wati' })
    rina = await addAbleUser(homes[2], { username: 'rina' })
  })

  const set = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
  const marked = async () =>
    (await db.selectFrom('users').select('id').where('server_admin', '=', true).execute()).map(({ id }) => id).sort()
  const vote = async () => (await requests()).at(-1)!
  const approve = async (...people: string[]) => {
    const { id } = await vote()
    for (const person of people) {
      await signInAs(person)
      await answer(id, 'approve')
    }
  }
  const sevenDays = async () => {
    await passDays(7)
    await settle()
  }

  test('an admin or a server admin proposes one, and nobody else, signed out or switched off', async () => {
    for (const to of ['name', 'take'] as const) {
      await signInAs(joko)
      await expect(proposeServerAdmin(to === 'name' ? 'tuti' : 'ani', to)).rejects.toThrow(AccessDenied)
      // Not even whether a user name exists.
      await expect(proposeServerAdmin('nobody', to)).rejects.toThrow(AccessDenied)
    }
    await set(tuti, { switched_off_at: new Date() })
    await signInAs(tuti)
    await expect(proposeServerAdmin('joko', 'name')).rejects.toThrow('redirect to /sign-in')
    newBrowser()
    await expect(proposeServerAdmin('joko', 'name')).rejects.toThrow('redirect to /sign-in')
    expect(await requests()).toEqual([])

    // Ani only reads in her household, and has the mark.
    await signInAs(ani)
    expect(await proposeServerAdmin('joko', 'name')).toEqual(waits)
  })

  test('each refusal, with nothing stored', async () => {
    await addUser(household, { username: 'baru' })
    await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
    for (const name of ['nobody', 'x!', 'baru', 'pergi'])
      await expect(proposeServerAdmin(name, 'name')).rejects.toMatchObject(key('users.notFound'))
    await expect(proposeServerAdmin('nobody', 'take')).rejects.toMatchObject(key('users.notFound'))
    for (const to of ['name', 'take'] as const)
      await expect(proposeServerAdmin(' BUDI ', to)).rejects.toMatchObject(key('users.self'))
    await expect(proposeServerAdmin('ani', 'name')).rejects.toMatchObject(key('server.already'))
    await expect(proposeServerAdmin('joko', 'take')).rejects.toMatchObject(key('server.notOne'))
    // Another one with the mark who cannot sign in does not help.
    await set(tuti, { server_admin: true, password_hash: null })
    await expect(proposeServerAdmin('ani', 'take')).rejects.toMatchObject(key('server.last'))
    expect(await requests()).toEqual([])
  })

  test('the same vote is open once, whoever proposes it', async () => {
    await set(tuti, { server_admin: true })
    expect(await proposeServerAdmin('ani', 'take')).toEqual(waits)
    await signInAs(tuti)
    await expect(proposeServerAdmin('ani', 'take')).rejects.toMatchObject(key('users.alreadyOpen'))
    expect(await requests()).toHaveLength(1)
  })

  test('without another admin to ask, nothing is stored', async () => {
    for (const id of [tuti, wati]) await set(id, { switched_off_at: new Date() })
    // Never set up.
    await set(rina, { password_hash: null, added_by: budi })
    await expect(proposeServerAdmin('joko', 'name')).rejects.toMatchObject(key('requests.nobody'))
    // The one concerned is not asked either.
    await set(rina, { password_hash: 'set', added_by: null })
    await expect(proposeServerAdmin('rina', 'name')).rejects.toMatchObject(key('requests.nobody'))
    expect(await requests()).toEqual([])
  })

  test('the admins of every household are asked, with one whose sign-in is being reset', async () => {
    const second = await addAbleUser(household)
    await set(wati, { password_hash: null })
    await addUser(homes[0], { added_by: tuti })
    await addAbleUser(homes[0], { switched_off_at: new Date() })
    await addAbleUser(homes[0], { role: 'manager' })
    expect(await proposeServerAdmin('joko', 'name')).toEqual(waits)
    expect(await asked()).toEqual([second, tuti, wati, rina].sort())
    expect(await vote()).toMatchObject({
      kind: 'server_admin_name',
      proposer_user_id: budi,
      subject_user_id: joko,
      household_id: null,
      once: joko,
      admin_decides: false,
      detail: {
        person: 'Joko Contoh',
        username: 'joko',
        household: 'Rumah Contoh',
        voters: { [second]: household, [tuti]: homes[0], [wati]: homes[1], [rina]: homes[2] },
      },
    })
    // Wati answers once she is back.
    await set(wati, { password_hash: 'set' })
    await approve(tuti, wati, rina)
    await sevenDays()
    expect(await marked()).toEqual([ani, joko].sort())
  })

  test.each([
    ['one household', 1],
    ['two households', 2],
  ])('with %s to ask, all of them are needed', async (_, count) => {
    const admins = [tuti, wati, rina]
    for (const other of admins.slice(count)) await set(other, { switched_off_at: new Date() })
    await proposeServerAdmin('joko', 'name')
    const { voters } = (await vote()).detail as { voters: Record<string, string> }
    expect(Object.values(voters).sort()).toEqual(homes.slice(0, count).sort())
    await approve(...admins.slice(0, count - 1))
    await sevenDays()
    expect((await vote()).outcome).toBe('lapsed')
    await signInAs(budi)
    await proposeServerAdmin('joko', 'name')
    await approve(...admins.slice(0, count))
    await sevenDays()
    expect((await vote()).outcome).toBe('done')
  })

  test('of four households three name one, and three people of two do not', async () => {
    const second = await addAbleUser(homes[0])
    await addAbleUser(await addHousehold())
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, second, wati)
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', [ani]])

    await signInAs(budi)
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    // Not before the day.
    expect(await marked()).toEqual([ani])
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['done', [ani, joko].sort()])
    expect((await events()).at(-1)).toEqual(['server_admin_set', null, joko, { on: true }])
  })

  test('whoever moved counts for the household they were asked for, and only as an admin who can sign in', async () => {
    await proposeServerAdmin('joko', 'name')
    // Not asked. Without this admin Rina would get her role back by herself.
    await addAbleUser(homes[2])
    await approve(tuti, wati, rina)
    // Now two of them are in one household, and still speak for two.
    await set(wati, { household_id: homes[0] })
    const { id } = await vote()
    const approvals = async () => {
      await signInAs(budi)
      return (await openRequests()).find((request) => request.id === id)!.approvals
    }
    expect(await approvals()).toEqual({ approved: 3, needed: 3 })
    await set(rina, { role: 'manager' })
    expect(await approvals()).toEqual({ approved: 2, needed: 3 })
    await set(rina, { role: 'admin', password_hash: null })
    expect(await approvals()).toEqual({ approved: 2, needed: 3 })
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', [ani]])
  })

  test('the vote goes on when its proposer is switched off', async () => {
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    await set(budi, { switched_off_at: new Date() })
    await sevenDays()
    expect((await vote()).outcome).toBe('done')
  })

  test.each([
    ['cannot sign in', { password_hash: null }],
    ['is switched off', { switched_off_at: new Date() }],
    ['has the mark already', { server_admin: true }],
  ])('on the last day somebody who %s is not named', async (_, values) => {
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    await set(joko, values)
    await sevenDays()
    expect((await vote()).outcome).toBe('lapsed')
    expect(await events()).toEqual([])
  })

  test('the mark is taken, also from one who is switched off and against their will', async () => {
    await set(tuti, { server_admin: true, switched_off_at: new Date() })
    await proposeServerAdmin('tuti', 'take')
    await approve(wati, rina)
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['done', [ani]])
    expect(await events()).toEqual([['server_admin_set', null, tuti, { on: false }]])
  })

  // The other one with the mark, whom nobody asks, so all three approvals count.
  let lain: string
  test.each([
    ['lost the mark already', () => set(ani, { server_admin: false })],
    ['is the last one who can sign in', () => set(lain, { password_hash: null })],
  ])('on the last day nothing is taken from somebody who %s', async (_, change) => {
    lain = await addAbleUser(homes[0], { role: 'reader', server_admin: true })
    await proposeServerAdmin('ani', 'take')
    await approve(tuti, wati, rina)
    await change()
    const before = await marked()
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', before])
    expect(await events()).toEqual([])
  })

  /** What the step of a removal gets; it reads the subject only. */
  const removing = async (subject: string) => {
    await db.insertInto('access_requests').values({ kind: 'server_admin_take', subject_user_id: subject }).execute()
    return vote()
  }

  test('of two removals at one moment one server admin is left', async () => {
    await set(tuti, { server_admin: true })
    const [first, second] = [await removing(ani), await removing(tuti)]
    const calls = await db.transaction().execute(async (trx) => {
      await steps.server_admin_take(first, trx, null)
      const other = db.transaction().execute((on) => steps.server_admin_take(second, on, null))
      const refused = expect(other).rejects.toThrow(CannotCarryOut)
      // Without the lock it would end here, having counted Ani.
      await Promise.race([refused, connectionsWait(1)])
      return { refused }
    })
    await calls.refused
    expect(await marked()).toEqual([tuti])
  })

  test('a removal and a switching off at one moment leave one', async () => {
    await set(tuti, { server_admin: true })
    const request = await removing(tuti)
    const calls = await db.transaction().execute(async (trx) => {
      await steps.server_admin_take(request, trx, null)
      const refused = expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
      await Promise.race([refused, connectionsWait(1)])
      return { refused }
    })
    await calls.refused
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani], false])
  })

  test('an admin switches off a member with the mark, but not the last who can sign in', async () => {
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
    await set(tuti, { server_admin: true, password_hash: null })
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
    expect([await requests(), await switchedOff(ani)]).toEqual([[], false])
    await set(tuti, { password_hash: 'set' })
    await addTaxpayerOf(ani, household)
    expect(await proposeSwitch('ani', 'off')).toEqual(atOnce)
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani, tuti].sort(), true])
    // The mark comes back with them.
    expect(await proposeSwitch('ani', 'on')).toEqual(atOnce)
    expect(await user(ani)).toMatchObject({ server_admin: true, switched_off_at: null })
  })

  test('nobody learns of the mark who may not switch the user off', async () => {
    await signInAs(joko)
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('users.adminOnly'))
    await signInAs(tuti)
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('users.notFound'))
  })

  test('whoever is to be removed switches off no server admin until the vote is over, and other members still', async () => {
    await set(budi, { server_admin: true })
    await signInAs(tuti)
    await proposeServerAdmin('budi', 'take')
    await signInAs(budi)
    await expect(proposeSwitch('ani', 'off')).rejects.toThrow(AccessDenied)
    expect(await switchedOff(ani)).toBe(false)
    expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
    const { id } = (await requests()).find(({ kind }) => kind === 'server_admin_take')!
    await signInAs(wati)
    await answer(id, 'refuse')
    await signInAs(budi)
    expect(await proposeSwitch('ani', 'off')).toEqual(atOnce)
  })

  test('a member who gets the mark at that moment is not switched off', async () => {
    let switching
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ server_admin: true }).where('id', '=', joko).execute()
      switching = expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('requests.failed'))
      await connectionsWait(1)
    })
    await switching
    expect(await switchedOff(joko)).toBe(false)
  })
})
```

- [ ] **Step 7: Run them and see them fail**

Run: `npm test -- src/modules/access/requests.test.ts src/modules/access/request-kinds.test.ts`
Expected: FAIL. First add a stub `proposeServerAdmin` that throws `new Refusal('requests.failed')`, so that the assertions fail and not the import.

- [ ] **Step 8: Take the votes up in `requests.ts`**

Import `isVote`, `VOTE_TIME`, `VOTES` and `votesOf` from `./request-outcome`. Then:

`RequestDetail` gains, with `voters` named in its comment as belonging to a vote: the household for which each person was asked, by the person's id.

```ts
  voters?: Record<string, string>
```

`counts`, with its comment saying that in a vote only somebody who is an admin now counts:

```ts
const counts = sql<boolean>`(${isAble}
  and (access_requests.kind <> 'household_join' or users.household_id = access_requests.household_id)
  and (access_requests.kind not in (${sql.join(VOTES)}) or users.role = 'admin'))`
```

`PeopleEvent.kind` gains `'server_admin_set'`. `peopleAsked` selects `'users.id'` beside `'request_id'`. The state in `decide` gains

```ts
    // Never undefined for a vote: without voters it could only lapse.
    voters: isVote(request.kind) ? ((request.detail as RequestDetail).voters ?? {}) : undefined,
```

In `settle`, in place of the one `where` on `created_at`:

```ts
    .where((eb) =>
      eb.or([
        eb('created_at', '<=', new Date(Date.now() - ANSWER_TIME)),
        eb('kind', 'in', VOTES).and('created_at', '<=', new Date(Date.now() - VOTE_TIME)),
      ])
    )
```

`OpenRequest` gains `isVote: boolean`, with the comment that `approvals` of a vote counts households and is never null. In `openRequests`:

```ts
    const { person, username, household, voters } = row.detail as RequestDetail
    const asked = people.filter(({ request_id }) => request_id === row.id)
    const { counting, ...tallied } = tally(row.created_at, asked, new Date(), row.admin_decides)
    const vote = isVote(row.kind)
    const time = vote ? VOTE_TIME : ANSWER_TIME
```

and in the object it gives:

```ts
      approvals: vote ? votesOf(asked, voters ?? {}) : counting > 0 ? tallied : null,
      until: vote || counting > 0 ? dayOf(new Date(row.created_at.getTime() + time)) : null,
      isVote: vote,
```

- [ ] **Step 9: Write the steps in `request-kinds.ts`**

`steps` gains `server_admin_name: nameServerAdmin,` and `server_admin_take: takeServerAdmin,`. `otherUser` also selects `'server_admin'`. Then:

```ts
/** Every user with the mark of the server, by id: whoever holds them all does so in one order. */
const serverAdmins = (trx: Trx) =>
  trx.selectFrom('users').select(['id', isAble.as('able')]).where('server_admin', '=', true).orderBy('id')

/** Whether nobody else with the mark can sign in. */
const isLastOf = (marked: { id: string; able: boolean }[], user: string) =>
  !marked.some(({ id, able }) => able && id !== user)

/** Proposes to make somebody a server admin or to take the mark from one. The admins of all households are asked. */
export async function proposeServerAdmin(typed: string, to: 'name' | 'take'): Promise<Proposed> {
  const { id: proposer, role, serverAdmin } = await requireUser()
  if (role !== 'admin' && !serverAdmin) throw new AccessDenied('neither an admin nor a server admin')
  return allOrNothing('proposing a vote about a server admin', async (trx) => {
    const { id: subject, person, username, household, ...user } = await otherUser(trx, typed, proposer)
    if (to === 'name') {
      if (!user.able) throw new Refusal('users.notFound')
      if (user.server_admin) throw new Refusal('server.already')
    } else {
      if (!user.server_admin) throw new Refusal('server.notOne')
      // Without the locks, only to refuse early: `takeServerAdmin` looks again under them.
      if (isLastOf(await serverAdmins(trx).execute(), subject)) throw new Refusal('server.last')
    }
    // Also one whose sign-in is being reset, who answers once they are back; not one who has never set up.
    const admins = await trx
      .selectFrom('users')
      .select(['id', 'household_id'])
      .where('role', '=', 'admin')
      .where('switched_off_at', 'is', null)
      .where('added_by', 'is', null)
      .where('id', 'not in', [proposer, subject])
      .execute()
    if (admins.length === 0) throw new Refusal('requests.nobody')
    const voters = Object.fromEntries(admins.map(({ id, household_id }) => [id, household_id]))
    const about = { subject, detail: { person, username, household, voters }, once: subject }
    return propose({ kind: `server_admin_${to}`, proposer, ...about, asked: Object.keys(voters) }, trx)
  })
}

async function nameServerAdmin({ subject_user_id: subject }: Request, trx: Trx, actor: string | null) {
  const { numUpdatedRows } = await trx
    .updateTable('users')
    .set({ server_admin: true })
    .where('id', '=', subject)
    .where('server_admin', '=', false)
    .where(isAble)
    .executeTakeFirst()
  if (!numUpdatedRows) throw new CannotCarryOut('the user cannot sign in or is a server admin already')
  await writePeopleEvent(trx, { kind: 'server_admin_set', actor, subject, detail: { on: true } })
}

async function takeServerAdmin({ subject_user_id }: Request, trx: Trx, actor: string | null) {
  const subject = subject_user_id!
  // All of them are held: of two removals at once the second sees whom the first left.
  const marked = await serverAdmins(trx).forNoKeyUpdate().execute()
  if (!marked.some(({ id }) => id === subject) || isLastOf(marked, subject))
    throw new CannotCarryOut('no server admin, or the last one who can sign in')
  await trx.updateTable('users').set({ server_admin: false }).where('id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'server_admin_set', actor, subject, detail: { on: false } })
}
```

`proposeSwitch` becomes, inside `allOrNothing`:

```ts
    // Before the subject's own row, in the order in which `takeServerAdmin` holds them.
    const isMarked = to === 'off' && (await otherUser(trx, typed, proposer)).server_admin
    const marked = isMarked ? await serverAdmins(trx).forNoKeyUpdate().execute() : null
    const { id: subject, person, username, ...user } = await subjectOf(trx, typed, proposer)
    if (!(await ableAdmins(trx, user.household_id)).includes(proposer)) throw new Refusal('users.adminOnly')
    if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
    if (to === 'off' && user.role === 'admin') throw new Refusal('users.byServerAdmin')
    if (to === 'off' && user.server_admin) {
      // The mark came after the first look, so not all of them are held.
      if (!marked) throw new Refusal('requests.failed')
      if (isLastOf(marked, subject)) throw new Refusal('server.last')
      const onProposer = await trx
        .selectFrom('access_requests')
        .select('id')
        .where('kind', '=', 'server_admin_take')
        .where('subject_user_id', '=', proposer)
        .where('closed_at', 'is', null)
        .executeTakeFirst()
      if (onProposer) throw new AccessDenied('a vote to remove them as server admin is open')
    }
```

followed by its three last lines of today. Its comment gains: `The last server admin who can sign in stays.`

- [ ] **Step 10: Run the tests of the task**

Run: `npm test -- src/modules/access` and `npm run typecheck`
Expected: PASS. For the two tests at one moment, take `.forNoKeyUpdate()` out of `takeServerAdmin` and of `proposeSwitch` once each, see the test fail, and put it back.

- [ ] **Step 11: Commit**

```bash
git add src/modules/access
git commit -m "feat: a server admin is appointed and removed by a vote of households (#82)"
```

### Task 2: The texts, and the question that both forms share

**Files:**
- Create: `src/modules/access/ask-first.tsx`
- Modify: `src/modules/access/server-forms.tsx`
- Modify: `messages/en/people.json`
- Modify: `messages/id/people.json`
- Modify: `messages/zh/people.json`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing of another task.
- Produces: `AskFirst` from `@/modules/access/ask-first`, with the props below; the keys `server.*`, `requests.households`, `kinds.server_admin_name` and `kinds.server_admin_take` in `people`.

- [ ] **Step 1: Move `AskFirst` and `Question` of `server-forms.tsx` into `ask-first.tsx`**

It is a move of working code, so no new unit test: the browser tests of `tests/e2e/server.spec.ts` hold it, and Task 4 runs them. The new file:

```tsx
'use client'

import { Alert, AlertActions, AlertTitle } from '@/components/catalyst/alert'
import { Button } from '@/components/catalyst/button'
import { PendingButton } from '@/components/ui/pending-button'
import { useEffect, useRef, useState } from 'react'
import { usePeopleForm, type PeopleAction, type PeopleAnswer } from './people-form'

type Props = {
  action: PeopleAction
  /** What the form sends. */
  fields: Record<string, string>
  button: string
  /** Whom it is about, which tells one button from another. */
  name: string
  question: string
  confirm: string
  cancel: string
  told: (answer: PeopleAnswer) => void
  /** Where the answer shows, when it may take the button away. */
  place?: React.RefObject<HTMLElement | null>
}

/** A button that sends its form only after asking once more, and leaves the answer to the row. */
export function AskFirst({ button, name, told, place, ...asked }: Props) {
  const [asking, setAsking] = useState(false)
  const done = useRef(false)

  // The answer may take this button away, and the dialog then has nothing to give the focus back to.
  useEffect(
    () => () => {
      if (!done.current || document.activeElement !== document.body) return
      // After the dialog's own hand-back.
      setTimeout(() => {
        const heading = document.querySelector<HTMLElement>('main h1')
        heading?.setAttribute('tabindex', '-1')
        ;(place?.current ?? heading)?.focus()
      })
    },
    [place]
  )

  return (
    <>
      <Button type="button" outline onClick={() => setAsking(true)} aria-label={`${button}: ${name}`}>
        {button}
      </Button>
      <Alert open={asking} onClose={setAsking}>
        <Question
          {...asked}
          close={() => setAsking(false)}
          told={(answer) => {
            done.current = answer.ok
            told(answer)
            setAsking(false)
          }}
        />
      </Alert>
    </>
  )
}

type QuestionProps = Pick<Props, 'action' | 'fields' | 'question' | 'confirm' | 'cancel' | 'told'> & {
  close: () => void
}

function Question({ action, fields, question, confirm, cancel, told, close }: QuestionProps) {
  const { submit, pending } = usePeopleForm(action, undefined, told)

  return (
    <form action={submit}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <AlertTitle>{question}</AlertTitle>
      <AlertActions>
        <Button type="button" plain onClick={close}>
          {cancel}
        </Button>
        <PendingButton color="red" pending={pending}>
          {confirm}
        </PendingButton>
      </AlertActions>
    </form>
  )
}
```

- [ ] **Step 2: Use it in `server-forms.tsx`**

`AskFirst`, `AskProps`, `Question` and `QuestionProps` go from the file, with the imports nothing uses any more. In `UserForms`:

```tsx
  const about = { name, told: setAnswer, place, confirm: t('confirm'), cancel: t('cancel') }
  const remove = (what: 'off' | 'take') => ({ ...about, action: removeAdmin, fields: { user: id, what } })
```

and its three buttons:

```tsx
        {may.switchOff && (
          <AskFirst {...remove('off')} button={t('switchOff')} question={t('offConfirm', { name })} />
        )}
        {may.takeRole && <AskFirst {...remove('take')} button={t('takeRole')} question={t('takeConfirm', { name })} />}
        {may.switchOn && (
          <AskFirst
            {...about}
            action={switchOnAgain}
            fields={{ user: id }}
            button={t('switchOn')}
            question={t('onConfirm', { name })}
          />
        )}
```

- [ ] **Step 3: Add the texts**

In each `people.json`, `requests` gains `households` after `until`, `kinds` gains its two keys at its end, and a new object `server` stands after `requests`. Exactly:

`messages/en/people.json`:

```json
"households": "Households that have approved: {approved}, needed: {needed} · The vote ends on {until}"
```
```json
"server": {
  "title": "Server admins",
  "hint": "Server admins look after the admins of every household and see no books by it. Appointing or removing one needs the approval of admins of three different households, or of all that can be asked when there are fewer. The vote lasts 7 days, and one refusal ends it. Whoever proposes it and the person concerned are not asked.",
  "name": "Propose as server admin",
  "take": "Propose removing",
  "takeConfirm": "The admins of all households are asked to approve. {name} cannot stop it.",
  "cancel": "Cancel",
  "already": "This person is already a server admin.",
  "notOne": "This person is not a server admin.",
  "last": "No other server admin can sign in. Appoint another first."
}
```
```json
"server_admin_name": "{proposer} wants to make {person} ({username}){shown, select, yes { of {household}} other {}} a server admin.",
"server_admin_take": "{proposer} wants to remove {person} ({username}){shown, select, yes { of {household}} other {}} as server admin."
```

`messages/id/people.json`:

```json
"households": "Rumah tangga yang menyetujui: {approved}, diperlukan: {needed} · Pemungutan suara berakhir {until}"
```
```json
"server": {
  "title": "Admin server",
  "hint": "Admin server mengurus admin setiap rumah tangga dan tidak melihat pembukuan karenanya. Menunjuk atau memberhentikan seorang admin server perlu persetujuan admin dari tiga rumah tangga yang berbeda, atau dari semua yang dapat diminta bila kurang dari tiga. Pemungutan suara berlangsung 7 hari, dan satu penolakan mengakhirinya. Yang mengusulkan dan orang yang bersangkutan tidak dimintai persetujuan.",
  "name": "Usulkan sebagai admin server",
  "take": "Usulkan pemberhentian",
  "takeConfirm": "Admin semua rumah tangga diminta menyetujui. {name} tidak dapat menghentikannya.",
  "cancel": "Batal",
  "already": "Orang ini sudah menjadi admin server.",
  "notOne": "Orang ini bukan admin server.",
  "last": "Tidak ada admin server lain yang dapat masuk. Tunjuk yang lain dulu."
}
```
```json
"server_admin_name": "{proposer} ingin menjadikan {person} ({username}){shown, select, yes { dari {household}} other {}} admin server.",
"server_admin_take": "{proposer} ingin memberhentikan {person} ({username}){shown, select, yes { dari {household}} other {}} sebagai admin server."
```

`messages/zh/people.json`:

```json
"households": "已批准的家庭：{approved}，需要：{needed} · 表决于 {until} 结束"
```
```json
"server": {
  "title": "服务器管理员",
  "hint": "服务器管理员负责各家庭的管理员，但不会因此看到账簿。任命或撤销服务器管理员需要三个不同家庭的管理员批准（可征询的家庭不足三个时需全部批准）。表决持续 7 天，一次拒绝即告终止。提议人和当事人不参与批准。",
  "name": "提议为服务器管理员",
  "take": "提议撤销",
  "takeConfirm": "将请所有家庭的管理员批准。{name} 无法阻止。",
  "cancel": "取消",
  "already": "此人已是服务器管理员。",
  "notOne": "此人不是服务器管理员。",
  "last": "没有其他可以登录的服务器管理员。请先任命另一位。"
}
```
```json
"server_admin_name": "{proposer} 想让{shown, select, yes { {household} 的} other {}} {person}（{username}）成为服务器管理员。",
"server_admin_take": "{proposer} 想撤销{shown, select, yes { {household} 的} other {}} {person}（{username}）的服务器管理员身份。"
```

- [ ] **Step 4: Check**

Run: `npm run typecheck`, `npx eslint src/modules/access`, `npx prettier --check src/modules/access messages`, `npm test -- src/i18n src/modules/access/server.test.ts src/app`
Expected: all pass. `grep -rn "people.json\|loadMessages" src --include='*.test.*' -l` shows which other tests read the texts; run those too.

- [ ] **Step 5: Commit**

```bash
git add src/modules/access messages
git commit -m "feat: the texts of a vote about a server admin, and one question for both forms (#82)"
```

### Task 3: The list, the forms and the page of requests

**Files:**
- Modify: `src/modules/access/people-data.ts`
- Modify: `src/modules/access/people-actions.ts`
- Test: `src/modules/access/people-actions.test.ts`
- Test: `src/modules/access/people-pages.test.tsx`
- Modify: `src/app/(app)/households/people/page.tsx`
- Modify: `src/app/(app)/households/people/people-forms.tsx`
- Modify: `src/app/(app)/households/requests/page.tsx`
- Test: `src/app/(app)/server/server.test.tsx`

**Interfaces:**
- Depends: 1, 2
- Model: standard
- Consumes: from Task 1 `proposeServerAdmin(typed: string, to: 'name' | 'take'): Promise<Proposed>` of `request-kinds.ts` and `OpenRequest` with `isVote`, `approvals` and `until`; from Task 2 `AskFirst` of `@/modules/access/ask-first` with the props `action`, `fields`, `button`, `name`, `question`, `confirm`, `cancel`, `told`, `place?`, and the texts.
- Produces: the action `changeServerAdmin(_: unknown, form: FormData)`; the region named by `server.title` and the form named by `server.name` on `/households/people`.

- [ ] **Step 1: Write the failing tests**

`people-actions.test.ts`: import `changeServerAdmin`; it joins the list of actions that answer an empty form with `denied`; and:

```ts
test('a vote about a server admin is proposed by the form, and another word than the two is refused', async () => {
  await addAbleUser(await addHousehold())
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'both' }))).toEqual(refused('denied'))
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'take' }))).toEqual(refused('server.notOne'))
  expect(revalidatePath).not.toHaveBeenCalled()
  expect(await changeServerAdmin(null, formOf({ username: 'siti', to: 'name' }))).toEqual({ ok: true, done: false })
  expect(revalidatePath).toHaveBeenCalledTimes(1)
  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
  await signInAs(siti)
  expect(await changeServerAdmin(null, formOf({ username: 'budi', to: 'name' }))).toEqual(refused('denied'))
})
```

`people-pages.test.tsx`: import `proposeServerAdmin` from `./request-kinds` and `peoplePage` from `./people-data`, and add:

```tsx
test('an admin and a server admin see who the server admins are, and a member does not', async () => {
  await addAbleUser(elsewhere, { username: 'ani', display_name: 'Ani Contoh', server_admin: true, role: 'reader' })
  const gone = { display_name: 'Tidak Aktif', server_admin: true, switched_off_at: new Date() }
  await addUser(elsewhere, { username: 'pergi', ...gone })
  const tasks = (part: string) => [...part.matchAll(/<button[^>]* aria-label="([^"]*)"/g)].map(([, name]) => name)

  const seen = listed(await html(PeoplePage()), 'Server admins')
  expect(seen).toContain('Ani Contoh (ani)')
  expect(seen).toMatch(/Tidak Aktif \(pergi\)[^<]*Switched off/)
  expect(seen).not.toMatch(/Ani Contoh \(ani\)[^<]*Switched off/)
  expect(tasks(seen)).toEqual(['Propose removing: Ani Contoh', 'Propose removing: Tidak Aktif'])
  expect(seen).toContain('aria-label="Propose as server admin"')
  expect(seen).toContain('The vote lasts 7 days, and one refusal ends it.')

  // Ani only reads in her household, and has no button for herself.
  await signInAs((await db.selectFrom('users').select('id').where('username', '=', 'ani').executeTakeFirstOrThrow()).id)
  const own = listed(await html(PeoplePage()), 'Server admins')
  expect(own).toContain('Ani Contoh (ani)')
  expect(tasks(own)).toEqual(['Propose removing: Tidak Aktif'])

  for (const role of ['manager', 'reader']) {
    await signInAs(await addAbleUser(household, { role }))
    expect((await peoplePage()).serverAdmins).toBeNull()
    const theirs = await html(PeoplePage())
    for (const text of ['Server admins', 'Ani Contoh', 'Propose']) expect(theirs).not.toContain(text)
  }
})

test('a vote counts households on the page of requests, and the one concerned has no button', async () => {
  const joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
  await proposeServerAdmin('joko', 'name')
  const votes = (approved: number) => `Households that have approved: ${approved}, needed: 2 · The vote ends on ${dayIn(7)}`

  const asked = listed(await requestsAs(jauh), 'Waiting for your answer')
  expect(asked).toContain('Budi Contoh wants to make Joko Contoh (joko) of Rumah Contoh a server admin.')
  expect(asked).toContain(votes(0))
  expect(asked).not.toMatch(/approvals|Until/)
  expect(await html(Notices())).toContain('1 request waits for your answer.')
  await answer((await db.selectFrom('access_requests').select('id').executeTakeFirstOrThrow()).id, 'approve')

  const own = listed(await requestsAs(budi), 'Your requests')
  expect(own).toContain('Budi Contoh wants to make Joko Contoh (joko) a server admin.')
  expect(own).toContain(votes(1))
  expect(own).toContain('Withdraw')
  const subject = listed(await requestsAs(joko), 'About you')
  expect(subject).toContain('Joko Contoh (joko) of Rumah Contoh a server admin.')
  expect(subject).not.toContain('<button')
})

test.each([
  [
    'id',
    'Budi ingin menjadikan Joko (joko) dari Rumah admin server.',
    'Budi ingin memberhentikan Joko (joko) sebagai admin server.',
  ],
  ['en', 'Budi wants to make Joko (joko) of Rumah a server admin.', 'Budi wants to remove Joko (joko) as server admin.'],
  ['zh', 'Budi 想让 Rumah 的 Joko（joko）成为服务器管理员。', 'Budi 想撤销 Joko（joko）的服务器管理员身份。'],
] as const)('the two votes read as a sentence in %s, with the household and without', async (locale, named, taken) => {
  const t = createTranslator({ locale, messages: await loadMessages(locale), namespace: 'people' })
  const about = { proposer: 'Budi', person: 'Joko', username: 'joko', household: 'Rumah' }
  expect(t('kinds.server_admin_name', { ...about, shown: 'yes' })).toBe(named)
  expect(t('kinds.server_admin_take', { ...about, household: '', shown: 'no' })).toBe(taken)
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npm test -- src/modules/access/people-actions.test.ts src/modules/access/people-pages.test.tsx`
Expected: FAIL on the missing section, texts and action (add a stub action that answers `{ ok: true, done: true }` so that its assertions fail and not the import). The test of the sentences passes at once, because Task 2 wrote them: break one text, see it red, and put it back.

- [ ] **Step 3: The data and the action**

In `peoplePage()` take `serverAdmin` from `requireUser()` too, and before the `return`:

```ts
  const serverAdmins =
    role === 'admin' || serverAdmin
      ? await db
          .selectFrom('users')
          .select(['id', 'display_name as name', 'username', 'switched_off_at'])
          .where('server_admin', '=', true)
          .orderBy('display_name')
          .orderBy('username')
          .execute()
      : null
```

and in what it gives:

```ts
    /** In every household; null for whoever may not know them. */
    serverAdmins:
      serverAdmins?.map(({ id, name, username, switched_off_at }) => ({
        id,
        name,
        username,
        off: switched_off_at !== null,
        own: id === user,
      })) ?? null,
```

In `people-actions.ts`, after `switchUser`:

```ts
export async function changeServerAdmin(_: unknown, form: FormData): Promise<MaybeDone> {
  return acted(async () => {
    const to = text(form, 'to')
    if (to !== 'name' && to !== 'take') throw new AccessDenied('no such vote')
    return proposeServerAdmin(text(form, 'username'), to)
  })
}
```

- [ ] **Step 4: The forms, in `people-forms.tsx`**

```tsx
export function NameServerAdminForm() {
  const t = useTranslations('people')
  const { answer, typed, submit, pending } = usePeopleForm(changeServerAdmin)

  return (
    <form action={submit} aria-label={t('server.name')} className="max-w-md space-y-6">
      <input type="hidden" name="to" value="name" />
      <Field>
        <Label>{t('users.username')}</Label>
        <Input name="username" defaultValue={typed.username} autoComplete="off" autoCapitalize="none" required />
      </Field>
      <PeopleAnswerText answer={answer} />
      <PendingButton pending={pending}>{t('server.name')}</PendingButton>
    </form>
  )
}

export function TakeServerAdminForm({ username, name }: { username: string; name: string }) {
  const t = useTranslations('people.server')
  const [answer, setAnswer] = useState<PeopleAnswer | null>(null)

  return (
    <div className="space-y-2">
      <AskFirst
        action={changeServerAdmin}
        fields={{ username, to: 'take' }}
        button={t('take')}
        name={name}
        question={t('takeConfirm', { name })}
        confirm={t('take')}
        cancel={t('cancel')}
        told={setAnswer}
      />
      <PeopleAnswerText answer={answer} />
    </div>
  )
}
```

- [ ] **Step 5: The pages**

Both pages and `people-forms.tsx` need their new imports. `people/page.tsx` also takes `serverAdmins` from `peoplePage()`; after the section on switching users off and on:

```tsx
        {serverAdmins && (
          <section aria-label={t('server.title')} className="space-y-4">
            <Subheading>{t('server.title')}</Subheading>
            <Text>{t('server.hint')}</Text>
            <ul className="max-w-md space-y-6">
              {serverAdmins.map(({ id, name, username, off, own }) => (
                <li key={id} className="space-y-2">
                  <Text>
                    {name} ({username}){off && ` · ${t('users.switchedOff')}`}
                  </Text>
                  {!own && <TakeServerAdminForm username={username} name={name} />}
                </li>
              ))}
            </ul>
            <NameServerAdminForm />
          </section>
        )}
```

`requests/page.tsx`, the line under the sentence:

```tsx
            {request.approvals && request.until && (
              <Text>
                {request.isVote ? (
                  t('requests.households', { ...request.approvals, until: request.until })
                ) : (
                  <>
                    {t('requests.count', request.approvals)} · {t('requests.until', { date: request.until })}
                  </>
                )}
              </Text>
            )}
```

- [ ] **Step 6: Run the tests of the task**

In `src/app/(app)/server/server.test.tsx`, the test `the page and what it reads import nothing of books, documents or assets` also lists `src/modules/access/ask-first.tsx`, into which Task 2 moved a part of `server-forms.tsx`.

Run: `npm test -- src/modules/access/people-actions.test.ts src/modules/access/people-pages.test.tsx src/app`, `npm run typecheck`, `npx eslint src`, `npx prettier --check src`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src
git commit -m "feat: server admins are listed and proposed on the page of people (#82)"
```

### Task 4: The vote in a browser, and the operations text

**Files:**
- Create: `tests/e2e/server-admins.spec.ts`
- Modify: `playwright.config.ts`
- Modify: `docs/operations.md`

**Interfaces:**
- Depends: 3
- Model: standard
- Consumes: the screens of Task 3: on `/households/people` the region `Admin server` with the form `Usulkan sebagai admin server` and the buttons `Usulkan pemberhentian: <name>`; on `/households/requests` the line of `requests.households`.
- Produces: the Playwright project `server-admins`.

- [ ] **Step 1: Give the test a project of its own, in `playwright.config.ts`**

Above `defineConfig`:

```ts
// A vote about a server admin asks every admin in the database that the tests share, so it runs after all others.
const vote = '**/server-admins.spec.ts'
```

and in place of `projects`:

```ts
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'], testIgnore: vote },
    { name: 'server-admins', use: devices['Desktop Chrome'], testMatch: vote, dependencies: ['chromium'] },
  ],
```

- [ ] **Step 2: Write the test**

`tests/e2e/server-admins.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

test('an admin proposes a server admin, and an admin of another household approves', async ({ page, browser }) => {
  const admin = await createUser({ serverAdmin: true })
  const other = await createUser({ serverAdmin: true })
  const candidate = await createUser({ household: admin.household, role: 'manager' })
  const far = await createUser()
  const [theirs, others] = [await browser.newContext(), await browser.newContext()]
  const farPage = await others.newPage()
  await setUpAndSignIn(await theirs.newPage(), candidate)
  await theirs.close()
  await setUpAndSignIn(farPage, far)
  await setUpAndSignIn(page, admin)

  await page.goto('/households/people')
  const section = page.getByRole('region', { name: 'Admin server' })
  const form = section.getByRole('form', { name: 'Usulkan sebagai admin server' })
  await form.getByLabel('Nama pengguna').fill(other.username)
  await form.getByRole('button').click()
  await expect(form.getByText('Orang ini sudah menjadi admin server.')).toBeVisible()
  await form.getByLabel('Nama pengguna').fill(candidate.username)
  await form.getByRole('button').click()
  await expect(form.getByText('Permintaan sudah dibuat.')).toBeVisible()

  // The removal asks once more, and its answer shows under the line.
  const line = section.getByRole('listitem').filter({ hasText: other.username })
  const open = line.getByRole('button', { name: `Usulkan pemberhentian: ${other.username}` })
  await open.click()
  const question = page.getByRole('dialog')
  await expect(question).toContainText(`${other.username} tidak dapat menghentikannya.`)
  await question.getByRole('button', { name: 'Batal' }).click()
  await expect(question).toHaveCount(0)
  await expect(open).toBeFocused()
  await open.click()
  await question.getByRole('button', { name: 'Usulkan pemberhentian' }).click()
  await expect(line.getByText('Permintaan sudah dibuat.')).toBeVisible()
  await expect(
    section.getByRole('listitem').filter({ hasText: admin.username }).getByRole('button')
  ).toHaveCount(0)

  await farPage.goto('/households/requests')
  const naming = farPage.getByRole('listitem').filter({ hasText: `menjadikan ${candidate.username}` })
  await expect(naming).toContainText('Rumah tangga yang menyetujui: 0,')
  await naming.getByRole('button', { name: 'Setujui' }).click()
  await expect(naming).toHaveCount(0)
  await others.close()

  await page.goto('/households/requests')
  await expect(page.getByRole('listitem').filter({ hasText: `menjadikan ${candidate.username}` })).toContainText(
    /Rumah tangga yang menyetujui: 1, diperlukan: [1-3] · Pemungutan suara berakhir \d{4}-\d\d-\d\d/
  )
})
```

- [ ] **Step 3: Run it alone, and with the page Server**

Run: `npm run test:e2e -- --project=server-admins --no-deps`, then `npm run test:e2e -- server.spec`
Expected: PASS both: the second shows that the question moved in Task 2 still works. Then break the page once (take the count out of `requests.households` in `messages/id/people.json`), see the new test fail, and put it back.

- [ ] **Step 4: The operations text**

In `docs/operations.md`, right after the code block of the command `server-admin` under "The server admins", add the paragraph:

```markdown
Admins of different households also appoint and remove a server admin, on the page of people; this command asks nobody and
works at once.
```

- [ ] **Step 5: Check and commit**

Run: `npx prettier --check playwright.config.ts tests docs/operations.md`, `npx eslint playwright.config.ts tests`, `npm run typecheck`

```bash
git add playwright.config.ts tests/e2e/server-admins.spec.ts docs/operations.md
git commit -m "test: a vote about a server admin in a browser, after all others (#82)"
```

## Sweep

What full review #1 found, by Amendment 1 of the spec (version 13).

### Task 5: The mirrored order, one's own line, and two sentences

**Files:**
- Test: `src/modules/access/request-kinds.test.ts`
- Modify: `src/modules/access/session.ts`
- Test: `tests/e2e/server-admins.spec.ts`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: 1, 4
- Model: standard
- Consumes: `takeServerAdmin` and `proposeSwitch` of Task 1; the browser test and the project `server-admins` of Task 4.
- Produces: nothing that other code uses. `src/modules/access/request-kinds.ts` is right as it is and ends unchanged.

- [ ] **Step 1: Write the test of the mirrored order**

In `src/modules/access/request-kinds.test.ts`, directly after the test `a removal and a switching off at one moment leave one`:

```ts
  test('a switching off and a removal at one moment leave one, with the switching off first', async () => {
    await set(tuti, { server_admin: true })
    // Ani keeps a taxpayer, so they are switched off and not deleted.
    await addTaxpayerOf(ani, household)
    const request = await removing(tuti)
    const calls = await db.transaction().execute(async (trx) => {
      // Holds the switching off at its first event, when it holds the rows of everybody with the mark.
      await sql`lock table access_events in share mode`.execute(trx)
      const switching = proposeSwitch('ani', 'off')
      await connectionsWait(1)
      const other = db.transaction().execute((on) => steps.server_admin_take(request, on, null))
      const refused = expect(other).rejects.toThrow(CannotCarryOut)
      await connectionsWait(2)
      return { switching, refused }
    })
    expect(await calls.switching).toEqual(atOnce)
    await calls.refused
    // Whoever is switched off keeps the mark, so only Tuti can sign in with it.
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani, tuti].sort(), true])
  })
```

- [ ] **Step 2: Prove that it fails on the fault it is for**

The code is right today, so the proof is a temporary fault. In `takeServerAdmin` of `src/modules/access/request-kinds.ts` read who can sign in before the lock, and take only who has the mark from the locked rows:

```ts
  const before = await serverAdmins(trx).execute()
  const held = await serverAdmins(trx).forNoKeyUpdate().execute()
  const marked = before.filter(({ id }) => held.some((user) => user.id === id))
```

Run: `npm test -- src/modules/access/request-kinds.test.ts`
Expected: only the new test fails, because the removal is carried out and not refused.

Then undo it with `git checkout -- src/modules/access/request-kinds.ts` and run the file again.
Expected: PASS, and `git diff --stat` does not name `request-kinds.ts`.

- [ ] **Step 3: Expect one's own line before counting its buttons**

In `tests/e2e/server-admins.spec.ts`, in place of the line that expects no button on the line of `admin.username`:

```ts
  const own = section.getByRole('listitem').filter({ hasText: admin.username })
  await expect(own).toBeVisible()
  await expect(own.getByRole('button')).toHaveCount(0)
```

- [ ] **Step 4: Correct the comment on `User.serverAdmin`**

In `src/modules/access/session.ts`, in place of the comment above `serverAdmin: boolean`:

```ts
  /** The mark of the server: it opens the page Server, the list of server admins and the votes about them, and no book, document or asset. */
```

If prettier or eslint asks for another line break, break it as a comment of several lines with the same words.

- [ ] **Step 5: Say in `docs/development.md` where such a test belongs**

At the end of the point that begins `- Browser tests run at the same time against one app and one database.`, wrapped like the lines around it:

```markdown
A test that proposes a vote about a server admin asks every admin in that database, so it goes into `server-admins.spec.ts`, which runs last; alone it runs with `npm run test:e2e -- --project=server-admins --no-deps`.
```

- [ ] **Step 6: Check and commit**

Run: `npm test -- src/modules/access/request-kinds.test.ts`, `npm run typecheck`, and eslint and prettier on the four files.
Expected: PASS
Run: `npm run test:e2e -- --project=server-admins --no-deps`
Expected: 1 passed

```bash
git add src/modules/access/request-kinds.test.ts src/modules/access/session.ts tests/e2e/server-admins.spec.ts docs/development.md
git commit -m "test: a switching off before a removal leaves one server admin, and what review #1 found (#82)"
```
