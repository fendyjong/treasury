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
| taxpayer | A record in a household: a person who files tax, or a business that files on its own. A person need not have a user account. (ruled 2026-12-23, #1, #11) |
| keeper | The user who answers for a taxpayer record (#11) |
| server admin | A user with the mark of the server: manages people on the page Server and never reads books by it. In their own household an admin or a member like anyone, but for the reset, which they may do there too (ruled 2026-12-30, #58, #65; 2026-12-31, #65) |
| admin | A user in charge of their own household: sets roles, gives access. Not the server admin, who manages people for the whole server. (#63) |
| member | A user of a household who is no admin: one who manages, or one who reads only. (#63) |

## Standing rulings

Rulings that hold across every sector. One line each, ending with the issue that made it.

- Treasury keeps one set of books per taxpayer, with a combined household view on top. It does not keep one set of books for the whole household. (ruled 2026-12-23, #1)
- Treasury has a cash-flow report: "for cash flow add it in." (ruled 2026-12-23, #1)
- The books kept in the old accounting program are not imported: each taxpayer's accounts and one opening entry are typed in the screens of the books. (ruled 2026-12-30, #33)
- The repository is public. No real figure, person's name, account number, scan or backup from the household's books goes into the repository, issues, specs, pull requests, test data or CI logs. Examples are invented. Real data lives only in the running system, in its encrypted backups, and in local files outside the checkout. (ruled 2026-12-23, #1; 2026-12-24, #13)
- Everything is stored in the homelab. Data leaves it in three ways only: an encrypted backup kept with a cloud company, which cannot read it; what a user's request to the AI agent needs, which is sent to an outside AI service; and the place of one asset, which the user's browser shows to Google Maps when the user opens the link on that asset's page. (ruled 2026-12-24, #1, #13; 2026-12-30, #19)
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
| [`operations`](sectors/operations.md) | Installing, the private network, updates, backups and restoring |
| [`access`](sectors/access.md) | Users, sign-in, households, taxpayers, and who may do what |
| [`books`](sectors/books.md) | Accounts, entries, reports and who may post |
| [`files`](sectors/files.md) | Files attached to records: storage, viewing, and who sees them |
| [`assets`](sectors/assets.md) | Asset records and their history, what the journal says about them, and the yearly list |
| [`documents`](sectors/documents.md) | Papers of people and households, their scans, and the warning before they run out |
| [`tax`](sectors/tax.md) | The figures for the monthly and yearly tax reports, and the spreadsheet |
| [`assistant`](sectors/assistant.md) | A household's key for the AI service, the model, the chat that reads as the signed-in user, and what each user spent |
