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

Treasury is a household accounting system: separate books for each taxpayer, scans of owned
assets, and the figures for monthly and yearly tax reports. Each cash and bank account belongs
to one person, who can keep it private or let another member do its bookkeeping.
(ruled 2026-12-23, #1)

## Vocabulary

| Word | Means |
|---|---|
| taxpayer | A record in a household: a person who files tax, or a business that files on its own. A person need not have a user account. (ruled 2026-12-23, #1, #11) |
| keeper | The user who answers for a taxpayer record (#11) |
| administrator | Whoever keeps the server, database and network running; has no power over users (ruled 2026-12-23, #1) |

## Standing rulings

Rulings that hold across every sector. One line each, ending with the issue that made it.

- Treasury keeps one set of books per taxpayer, with a combined household view on top. It does not keep one set of books for the whole household. (ruled 2026-12-23, #1)
- Treasury has a cash-flow report: "for cash flow add it in." (ruled 2026-12-23, #1)
- The repository is public. No real figure, person's name, account number, scan or backup from the household's books goes into the repository, issues, specs, pull requests, test data or CI logs. Examples are invented. Real data lives only in the running system and in local files outside the checkout. (ruled 2026-12-23, #1)
- Everything is stored only in the homelab. The AI agent is the one way data leaves: only what a user's request needs is sent to an outside AI service. (ruled 2026-12-23, #1)
- Treasury is reached on a private network only, never from the internet. (ruled 2026-12-23, #1)
- Screens are in Indonesian, English and Simplified Chinese; Indonesian until a user picks. (ruled 2026-12-23, #1)
- A simple design, and reusable components wherever possible. (ruled 2026-12-23, #1)

## How it is built

- The database is Postgres. (ruled 2026-12-23, #1)
- One TypeScript codebase: a Next.js app with Tailwind and the Catalyst UI kit, for phone and computer, with server code of our own. (ruled 2026-12-23, #1)
- No data API. Pages read through server components and write through server actions; a route may only send a stored file or the AI agent's answer to a signed-in user. (ruled 2026-12-23, #1, #3)
- Each part has its own folder, tables, actions and screen text, so parts can be built side by side. (#3)

## Sectors

| Sector | Covers |
|---|---|
| [`platform`](sectors/platform.md) | The app's skeleton, migrations, the checks and CI |
| [`access`](sectors/access.md) | Users, sign-in, households, taxpayers, and who may do what |
| [`books`](sectors/books.md) | Accounts, entries, reports and who may post |
| [`files`](sectors/files.md) | Files attached to records: storage, viewing, and who sees them |
| [`assets`](sectors/assets.md) | Asset records and their history, what the journal says about them, and the yearly list |
| [`tax`](sectors/tax.md) | The figures for the monthly and yearly tax reports, and the spreadsheet |
