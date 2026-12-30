# Platform

The app's skeleton, the database's migrations, the checks and CI: what every other part is built on.

## Rulings

- Before a change can merge: lint, type check, unit tests, tests against a real Postgres, a build, a browser test, and four security checks (secret scan, dependency audit, code scan, real-data guard). (ruled 2026-12-23, #3)
- The dependency audit covers the libraries the running app uses, not build and test tools. (ruled 2026-12-23, #3)
- The gate uses two test tools and several CI jobs under one final check, `ci`. (ruled 2026-12-23, #3)
- Excluding a finding of a security check, or lowering its level, is the owner's decision and is written in the repository with its reason. (#3)
- Tables are made by plain SQL migration files; queries are typed with Kysely. (ruled 2026-12-23, #3)
- The Catalyst kit's components are copied in. Its archive and its demo project are never committed, except the component files `link.tsx` and `sidebar-layout.tsx`. (ruled 2026-12-23, #3)
- The Catalyst sidebar frames the app and collapses to a menu button on a phone. (ruled 2026-12-23, #3)
- CI runs on GitHub-hosted runners. (ruled 2026-12-23, #3)

## How it is built

- The parts are `access`, `books`, `files`, `assets`, `documents`, `tax` and `assistant`. A part owns `src/modules/<part>/`, its screen text files and its tables; the part is named in each migration's file name. (#3, #33)
- A migration on `main` is never edited; one that arrives late keeps its name. (#3)
- A button that waits for an answer is never `disabled`: `PendingButton` keeps the focus, ignores a second press, and passes the focus to the heading above when the answer takes it from the page. (#31)
- A route may exist only under `src/app/direct/`. (#3)
- No component holds a literal screen text. A kit file is edited only to take a text built into it from the screen text files. (#3)
- A component that a second part needs moves to `src/components/ui/`; it is not copied. (#3)
- In development, settings (port, password) live in one file outside every checkout, and no host port is written in the repository. (#3)
- Each check that needs a database makes one of its own and drops it, so several worktrees can run the checks at once. The development database is shared by all of them. (#3)
- The browser tests run in a network namespace of their own where the computer allows it (`scripts/apart.mjs`). There a change of its network does not fail them, and nothing in them can reach the internet. (#102)
- The real-data guard judges paths, not contents: that `tests/fixtures/` holds invented data only is for people and reviews. (#3)
- The dependency audit and the code scan also run on `main` once a week, from a workflow of their own, so that GitHub switching an idle schedule off never switches CI off. (#24)
- The answer to a page that redirects carries what its layouts rendered, so the app's layout redirects somebody signed out before it renders anything. What protects a page stays its own `requireUser`. (#90)
