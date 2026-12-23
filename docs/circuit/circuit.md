# The circuit: treasury

What is true of this project now. A session reads this file in full before it designs or
reviews anything, and reads a sector only when its work touches that area.

Rules for editing it:

- **Current truth only.** Replace a statement that stopped being true; never append the
  new one beside it. The history is in the issue each line names.
- **Only what the code cannot say:** what things are called, what was ruled, why the
  parts are arranged as they are.
- **Change it in the pull request that changes the truth.**
- **No status.** Where the work stands is read from the tracker, not written here.

## What this project is

Treasury is an accounting system for households: each household keeps separate books for each
taxpayer, scans of its owned assets, and the figures for monthly and yearly tax reports under
its own country's tax law. Each cash and bank account belongs to one person, who can keep it
private or give another user access to do its bookkeeping. Members of a household can later
start households of their own in the same system. (ruled 2026-12-23, #1)

## Vocabulary

| Word | Means |
|---|---|
| taxpayer | A person who files tax, or the business if it files on its own (ruled 2026-12-23, #1) |

## Standing rulings

Rulings that hold across every sector. One line each, ending with the issue that made it.

- Treasury keeps one set of books per taxpayer, with a combined household view on top. It does not keep one set of books for the whole household. (ruled 2026-12-23, #1)
- Treasury has a cash-flow report: "for cash flow add it in." (ruled 2026-12-23, #1)
- The repository is public. No real figure, person's name, account number or scan from the household's books goes into the repository, issues, specs, test data or CI logs. Examples are invented. Real data lives only in the running system and in local files outside the checkout. (ruled 2026-12-23, #1)

## How it is built

- The database is Postgres. (ruled 2026-12-23, #1)

## Sectors

| Sector | Covers |
|---|---|
