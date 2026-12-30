# No unit test reaches OpenRouter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A unit test that loads the real `openrouter.ts` and forgets to say what answers cannot send a request to OpenRouter.

**Architecture:** Vitest's own `test.env` gives every unit test a default `OPENROUTER_URL` of this machine, on a port that Node's `fetch` refuses. One test holds that default. The code of the app does not change.

**Tech Stack:** Vitest 5.

**Spec:** https://github.com/fendyjong/treasury/issues/77#issuecomment-8221472961 (version 3)

## Global Constraints

- The default is `OPENROUTER_URL: 'http://127.0.0.1:9'` in `test.env` of `vitest.config.mts`, and nowhere else.
- `src/modules/assistant/openrouter.ts`, `scripts/e2e.mjs`, `.env.example` and every setting of the running app stay as they are.
- `src/modules/assistant/openrouter.test.ts` goes on setting the variable itself (empty, against a stubbed `fetch`); no line that is there changes.
- `docs/development.md` gains one sentence, at the end of its point "No test calls OpenRouter…".
- Not in this issue: the browser tests; a block on every outside address.
- Nothing may reach the real address, also not while the test is tried without the default.
- The repository is public: invented examples only, no real names or figures.
- `docs/circuit/` already has its line for this; nobody edits it.
- Spec mismatch: the spec says a test on the default sees `unreachable`, `null` or `noProvider`; the code has a fourth answer, `failed`, when `ask` runs with a stand-in for `fitting` (src/modules/assistant/openrouter.ts:106); the plan follows the code.
- Spec check: 1 mismatches the code settles, 0 decisions, at 897ce2a

---

### Task 1: The default address and its test

**Files:**
- Modify: `vitest.config.mts`
- Modify: `docs/development.md`
- Test: `src/modules/assistant/openrouter.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing.
- Produces: `process.env.OPENROUTER_URL` is `http://127.0.0.1:9` in every unit test that does not set it.

- [ ] **Step 1: Write the failing test**

In `src/modules/assistant/openrouter.test.ts`, directly after the line `const API = 'https://openrouter.ai/api/v1'`, add:

```ts
// Read before `beforeEach` sets its own: what every unit test starts with.
const urlAtStart = process.env.OPENROUTER_URL
```

and directly before `test('the address is that of OPENROUTER_URL when it is set', …`, add:

```ts
test('a unit test that sets no address has one on which nothing answers', () => {
  expect(urlAtStart).toBe('http://127.0.0.1:9')
})
```

The test sends no request, so nothing goes out while the default is missing.

- [ ] **Step 2: Run it to see it fail**

Run: `npm test -- src/modules/assistant/openrouter.test.ts`
Expected: only the new test fails, with `expected undefined to be 'http://127.0.0.1:9'`.

- [ ] **Step 3: Set the default**

In `vitest.config.mts`, in `test`, directly after the line `globalSetup: './tests/global-setup.ts',`, add:

```ts
    // Nothing answers there: a test that forgets to stand in for OpenRouter must not reach the real one.
    env: { OPENROUTER_URL: 'http://127.0.0.1:9' },
```

- [ ] **Step 4: Run it to see it pass**

Run: `npm test -- src/modules/assistant`
Expected: PASS, every test of the folder.

- [ ] **Step 5: Say it in the documentation**

In `docs/development.md`, the point "No test calls OpenRouter." ends with "and names it in `OPENROUTER_URL`.". Add one sentence after it, in the same point, with lines of at most 120 characters:

```markdown
  browser tests `scripts/e2e.mjs` starts `tests/e2e/openrouter-stand-in.mjs` and names it in `OPENROUTER_URL`. Unit
  tests start with `OPENROUTER_URL` set to an address on which nothing answers.
```

- [ ] **Step 6: Check the form**

Run: `npx eslint vitest.config.mts src/modules/assistant && npx prettier --check vitest.config.mts src/modules/assistant docs/development.md && npm run typecheck`
Expected: no error.

- [ ] **Step 7: Commit**

```bash
git add vitest.config.mts src/modules/assistant/openrouter.test.ts docs/development.md
git commit -m "test: unit tests start with an OpenRouter address on which nothing answers (#77)"
```

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the whole change |
