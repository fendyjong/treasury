# Weekly audit and code scan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dependency audit and the code scan run on `main` once a week, from a workflow of their own.

**Architecture:** A second workflow file holds copies of the jobs `audit` and `codeql` of `ci.yml`, started by a schedule or by hand. A comment in each file names the other, and `docs/development.md` explains the run.

**Tech Stack:** GitHub Actions, npm audit, CodeQL.

**Spec:** https://github.com/fendyjong/treasury/issues/24#issuecomment-8193621183 (version 4)

## Global Constraints

- The workflow is `.github/workflows/weekly.yml`, `name: Weekly`, with `schedule` `- cron: '17 2 * * 1'` and `workflow_dispatch:` with nothing under it, `permissions: contents: read`, and no `concurrency`.
- `audit` and `codeql` in `weekly.yml` are the same, line for line, as in `ci.yml`: the same pinned actions, steps, `timeout-minutes`, and for `codeql` its own `permissions` and `env`.
- `ci.yml` gains one comment line above the job `audit` and changes in nothing else.
- `docs/development.md` gains one new last part, `## The weekly run`.
- CI runs on GitHub-hosted runners only.
- The repository is public: invented examples only, no real names or figures.
- `docs/circuit/` already has its line for this issue; nobody edits it.
- Nobody starts `weekly.yml`: the run after the merge is the director's.
- Spec check: 0 mismatches the code settles, 0 decisions, at 6dc98db

---

### Task 1: The weekly workflow and its text

**Files:**
- Create: `.github/workflows/weekly.yml`
- Modify: `.github/workflows/ci.yml`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: none
- Model: standard
- Consumes: nothing.
- Produces: the workflow `Weekly`, started with `gh workflow run weekly.yml` after the merge.

A workflow cannot run in the tests, so the check is a `diff` of the two jobs, and no test file is added.

- [ ] **Step 1: Write the check, and see it fail**

Run from the root of the worktree, in bash. `jobs_of` prints a file's `audit` and `codeql` without comment lines above a job and without the empty line after the last one:

```bash
jobs_of() { awk '/^  [a-z]+:$/ { on = ($1 == "audit:" || $1 == "codeql:") } on' "$1" | sed -e '${/^$/d}'; }
touch .github/workflows/weekly.yml
diff <(jobs_of .github/workflows/ci.yml) <(jobs_of .github/workflows/weekly.yml) && echo same
```

Expected: `diff` prints the 39 lines of the two jobs, each with `<`, and `same` is not printed.

- [ ] **Step 2: Write `.github/workflows/weekly.yml`**

The head is written here; the jobs are copied from `ci.yml` by the function of Step 1, not retyped:

```bash
jobs_of() { awk '/^  [a-z]+:$/ { on = ($1 == "audit:" || $1 == "codeql:") } on' "$1" | sed -e '${/^$/d}'; }
{
  cat <<'YAML'
name: Weekly

on:
  schedule:
    # Monday 02:17 UTC: a new advisory or scan rule is seen within a week, without a push.
    - cron: '17 2 * * 1'
  workflow_dispatch:

permissions:
  contents: read

# The same two jobs as in ci.yml. Change them in both files.
jobs:
YAML
  jobs_of .github/workflows/ci.yml
} > .github/workflows/weekly.yml
```

- [ ] **Step 3: Add the comment to `.github/workflows/ci.yml`**

Directly above the line `  audit:`, with the empty line before it kept:

```yaml
  # audit and codeql also run weekly, from weekly.yml. Change them in both files.
  audit:
```

- [ ] **Step 4: Add the last part to `docs/development.md`**

At the end of the file, after an empty line:

```markdown
## The weekly run

The dependency audit and the code scan also run on `main` every Monday, from `.github/workflows/weekly.yml`, without a
push.

- GitHub mails a failure to the account that last changed the `cron` line, if that account has mail for failed Actions
  runs switched on in its notification settings. Once somebody switched the workflow on again, the mail goes to the
  account that did so.
- GitHub switches this workflow off when the repository had no activity for 60 days. "Enable workflow" on the workflow's
  page under Actions switches it on again.
- `gh workflow run weekly.yml` starts it by hand.
- An alert of the code scan which the weekly run opened closes only when that run passes again, so start it by hand after
  the fix is merged.
```

- [ ] **Step 5: Run the checks**

```bash
jobs_of() { awk '/^  [a-z]+:$/ { on = ($1 == "audit:" || $1 == "codeql:") } on' "$1" | sed -e '${/^$/d}'; }
diff <(jobs_of .github/workflows/ci.yml) <(jobs_of .github/workflows/weekly.yml) && echo same
git diff --stat -- .github/workflows/ci.yml
npm ci
npx prettier --check .github/workflows/ci.yml .github/workflows/weekly.yml
```

Expected: `same` and no line of `diff`; `1 insertion(+)` and no deletion for `ci.yml`; `All matched files use Prettier code style!`

`npm run check` is not run here: one full check runs at a time, and the pit lane runs it on the final commit.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/weekly.yml .github/workflows/ci.yml docs/development.md
git commit -m "ci: the dependency audit and the code scan run once a week (#24)"
git status --porcelain
```

End the message with your own attribution line, if your session gives you one.

Expected: `git status` prints nothing.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1 | one task: two workflow files that name each other, and their text |
