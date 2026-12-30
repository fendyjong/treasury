# No import of the old books: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove what the repository holds for an import, and stop promising one.

**Architecture:** Deletions only, apart from one new test case and the circuit's list of retired references. The circuit's rulings are already on the branch.

**Tech Stack:** TypeScript, Vitest, Markdown, checked by ESLint and Prettier.

**Spec:** https://github.com/fendyjong/treasury/issues/33#issuecomment-8193574049 (version 3)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at bc1ae01
- Nothing is added but one test case and `docs/circuit/retired.md`. No table, setting or screen changes.
- `PARTS` in `scripts/migrate.mjs` becomes `['platform', 'access', 'books', 'files', 'assets', 'documents', 'tax', 'assistant']`; `NAME` and `RULE` are built from it and are not edited.
- These stay as they are: `scripts/check-real-data.mjs`, `scripts/check-real-data.test.ts`, `tests/fixtures/README.md`, and every older file in `docs/plans/`.
- `docs/circuit/circuit.md` and the files under `docs/circuit/sectors/` are already right on this branch and are not edited.
- `docs/circuit/retired.md` is the last change.
- The reference that `retired.md` retires is never written out in this plan: `circuit.py check` refuses it in any tracked file but `retired.md` and the kept plan `docs/plans/2026-12-24-dbase-table-reader.md`.
- The repository is public: invented examples only.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | the only task: one removal, with one check for all of it |

---

### Task 1: Remove the import

**Files:**
- Delete: `src/modules/import/dbf.ts`
- Delete: `src/modules/import/dbf.test.ts`
- Delete: `tests/fixtures/build-dbf.ts`
- Modify: `scripts/migrate.mjs`
- Modify: `db/migrations/README.md`
- Modify: `docs/development.md`
- Modify: `docs/operations.md`
- Modify: `README.md`
- Create: `docs/circuit/retired.md`
- Test: `scripts/migrate.test.ts`

**Interfaces:**
- Depends: none
- Model: cheapest
- Consumes: nothing
- Produces: nothing another task uses

- [ ] **Step 1: Prepare the worktree**

Run: `npm ci && bash scripts/db-up.sh`
Expected: both exit 0; the development database server runs.

- [ ] **Step 2: Write the failing test**

In `scripts/migrate.test.ts`, in the `test.each` of refused names, add one line after `['an unknown part', '20260102000000_payroll_first.sql'],`:

```ts
  ['the part import, which is gone', '20260101000000_import_x.sql'],
```

- [ ] **Step 3: See it fail**

Run: `npm test -- scripts/migrate.test.ts`
Expected: only "refuses the part import, which is gone before it applies anything" fails, with `expected +0 to be 1`: the runner still applies the file.

- [ ] **Step 4: Take the part out**

In `scripts/migrate.mjs` the line that starts `const PARTS` becomes:

```js
const PARTS = ['platform', 'access', 'books', 'files', 'assets', 'documents', 'tax', 'assistant']
```

Run: `npm test -- scripts/migrate.test.ts`
Expected: every test passes.

- [ ] **Step 5: Delete the reader**

```bash
git rm src/modules/import/dbf.ts src/modules/import/dbf.test.ts tests/fixtures/build-dbf.ts
```

`src/modules/import/` is then gone; `tests/fixtures/README.md` stays.

- [ ] **Step 6: Change the texts**

Only the words named here go; no line is wrapped anew.

```bash
sed -i 's/^  `import`, `files`/  `files`/' db/migrations/README.md
sed -i 's/`books`, `import`, `files`/`books`, `files`/' docs/development.md
sed -i 's/ something big such as an import:/ something big:/' docs/operations.md
sed -i '/^- \*\*Import\*\*:/d' README.md
git diff --stat -- db/migrations/README.md docs/development.md docs/operations.md README.md
```

Expected: one line changed in each of the first three, one line deleted in `README.md`.

- [ ] **Step 7: Check and commit**

```bash
git grep -n -E "readDbf|build-dbf|src/modules/import" -- . ':!docs/plans'
git grep -n -E "\`import\`|'import'" -- . ':!docs/plans'
npm run lint && npm run typecheck
git add scripts/migrate.mjs scripts/migrate.test.ts db/migrations/README.md docs/development.md docs/operations.md README.md
git commit -m "feat: remove the import of the old books (#33)"
```

Expected: both `git grep` print nothing; lint and typecheck pass.

- [ ] **Step 8: Retire the reference, as the last change**

The number is passed on its own, for the reason in the Global Constraints:

```bash
printf '# Retired references\n\n- `#%d` replaced by #33, kept in `docs/plans/2026-12-24-dbase-table-reader.md`\n' 14 > docs/circuit/retired.md
cat docs/circuit/retired.md
npx prettier --check docs/circuit/retired.md
git add docs/circuit/retired.md
git commit -m "docs: the table reader's reference is retired (#33)"
C=<the path of pitcall's circuit.py, given in the dispatch>
python3 $C check
python3 $C cites "#$(printf %d 14)"
```

Expected: `circuit ok`; `cites` prints under `circuit:` only the line of `retired.md`, and under `tracked files:` only lines of `docs/plans/2026-12-24-dbase-table-reader.md`.

- [ ] **Step 9: The whole check**

Run: `npm run check`
Expected: exit 0.
