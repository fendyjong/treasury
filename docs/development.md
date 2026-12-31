# Development

## Start

You need Node, Docker with Compose, and git. The version of Node is in `.nvmrc`. The scripts also run on 22.23, but on a
version without `import.meta.main`, such as 24.1, the real-data guard, `npm run db:migrate` and `npm run db:reset` do
nothing and say nothing.

1. Make the settings file. It lives outside every checkout, so a password never sits in one, and every worktree reads
   the same file:

   ```bash
   mkdir -p ~/.config/treasury
   install -m 600 .env.example ~/.config/treasury/dev.env
   ```

   Fill in `DB_PORT`, a free port on your machine, `POSTGRES_PASSWORD`, letters and digits only
   (`openssl rand -hex 16`), `SECRET_KEY`, which encrypts the authenticator keys, the households' OpenRouter keys and
   the conversations with the assistant and seals the histories of assets (`openssl rand -hex 32`), and `FILES_DIR`, the
   folder for the files users add, an absolute path outside every checkout. With `XDG_CONFIG_HOME` set, the file is
   `$XDG_CONFIG_HOME/treasury/dev.env`.
2. `bash scripts/db-up.sh` starts the development database.
3. `npm run check` installs the libraries and runs every check.
4. `npm run db:migrate` brings the development database up to date.
5. `npm run admin -- init --household "Rumah Contoh" --country ID --username budi --display-name "Budi Contoh"` makes the
   first household and its user, and prints a setup code. It works while there is no user.
6. `npm run dev` starts the app. Every page needs a signed-in user: on `/sign-in/setup` the setup code becomes a password
   and an authenticator.

How to run treasury for real is in [operations.md](operations.md).

## Commands

| Command | Does |
|---|---|
| `npm run check` | Every check a change must pass, except `ops/test.sh`; CI runs both |
| `bash ops/test.sh` | Tries installing, backups, restoring and updating in containers of its own; takes minutes |
| `npm test` | Unit and database tests |
| `npm run test:e2e` | Builds the app and runs the browser tests, in a network of their own where the computer allows it; arguments go to Playwright |
| `npm run lint`, `npm run typecheck` | ESLint and Prettier; the TypeScript compiler |
| `npx prettier --write .` | Formats what `npm run lint` complains about |
| `npm run db:migrate` | Applies the migrations the development database does not have |
| `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
| `npm run db:reset` | Empties the development database and migrates it again |
| `npm run admin -- reset --username <name>` | A new setup code for a user, at once, whoever could approve a reset; it ends their sessions and every reset that waits |
| `npm run admin -- server-admin --username <name> [--off]` | Sets the mark of a server admin, or takes it |

- The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
  that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
  data, the development database included.
- The development database is shared by every worktree and holds nothing worth keeping. A reset cuts every connection to
  it, another worktree's `npm run dev` included.

## Where things go

- A part (`access`, `books`, `files`, `assets`, `documents`, `tax`, `assistant`) keeps its server code, server
  actions and own components in `src/modules/<part>/`, its screen text in `messages/<language>/<part>.json`, and its
  tables in migrations that carry its name. It creates these itself and edits no shared file for them.
- There is no API. Pages read through functions of the part in server components, and write through its server actions.
  A route may exist only under `src/app/direct/`, to send a stored file or the assistant's answer to a signed-in member.
- Every page under `src/app/(app)/` calls `requireUser` first; a layout protects nothing. Every server action and every
  function that reads data asks `can`, `authorize` or `requireUser` of `src/modules/access/check.ts` itself. An action
  wraps its body in `guarded`, and a page returns `<Denied />` when `can` is false. A caller loads the record itself and
  takes `taxpayer` or `household`, `owner`, `private` and `id` from the stored row, never from a form or an address. A
  part declares its actions in `access_actions`, by its own migration.
- What a user may do in their own household goes by their role, `admin`, `manager` or `reader`, in
  `src/modules/access/decide.ts`. Under a taxpayer it goes by the action's name: one that ends in `.view` is for every
  user of the household, any other for those who manage and for admins, so a new part names its actions that way. Three
  things are apart: a record that is private to its owner is open to no role, a person's own documents
  (`documents.personal.*`) are only seen, and only by an admin, and `access.taxpayer.edit` is an admin's. An action
  about the household itself is listed there with its roles. Outside their household a user has what grants give.
- A taxpayer's keeper and the admins of its household give access to it, an admin to a record of the household, the owner
  to a private record, and the keeper alone to personal documents: `mayGive` and `offeredActions` say so.
- An action with the scope `taxpayer` can be given to another user, and so can one with the scope `household` that is about
  one record of a household. Each needs its texts in the part's screen text: `actions.<word>.title`, the heading of its
  kind, and `actions.<word>.<verb>`, where `<word>` is the action's second word: `account` for `books.account.post`. A
  test names a missing one. The `kind` of a record in the functions below is the first two words, `books.account`.
- A record's own screen lets a user give access to that record when `mayGive` of `src/modules/access/grants.ts` is true:
  `GrantForm`, filled from `grantFormData(of, record)`, and `GrantList`, filled from `grantsOf`, which shows each grant
  with `GrantLines` and a `TakeBackButton`, whose `label` says whose access it ends. The part's own server actions load
  the record and pass it to `giveAccess` and `takeBack`. `mayGive`, `grantFormData`, `giveAccess` and `grantsOf` also get
  the taxpayer stored on the record, or `{ household }` for a record of a household; `takeBack` gets the grant's id
  instead. A part that deletes a record calls `removeRecordGrants` in the same transaction.
- A part whose records have files adds a line to `src/modules/files/owners.ts`: its record kind, and who may see and who
  may change such a record. The object comes from the part's own module, from a file that does not import
  `src/modules/files/files.ts`. The page shows `FileList` with `filesOf`, `uploadFile` and `deleteFile`, outside any other
  form and with a time zone. A part that deletes such a record calls `removeFilesOf` in the same transaction, and after
  the commit it calls what that returned, which takes the files off the disk.
- A tool of the assistant, in `src/modules/assistant/tools.ts`, asks what its page asks, reads through the functions of
  that page, and names one by one the fields that it sends, because they leave the server. The spec that adds a tool
  lists them, and the tool's test compares its whole result.
- `src/db/client.ts` is the one database client. It works on the server only.
- Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
  copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
- A button that waits for an answer is `PendingButton` of `src/components/ui/`, never a `disabled` one: the browser takes
  the focus from a disabled button.
- Unit and database tests sit beside the code as `*.test.ts` or, for a component, `*.test.tsx`. Browser tests are
  `tests/e2e/*.spec.ts`, and invented test data is in `tests/fixtures/`.

## Tests and dates

- Database tests share one database and run one file after another. A test file that writes to it empties the tables
  before each test, with `resetDatabase()` from `src/db/test-reset.ts`. `src/modules/access/test-support.ts` stands in for
  Next.js's cookies, headers and redirect, and adds households, users, taxpayers and grants. `addUser` makes an admin
  unless the test gives a `role`: a user who must be refused has `role: 'reader'` in a household that has an admin, or is
  of another household: a household without one makes its longest able user admin at the next `currentUser`.
  `resetDatabase()` keeps `access_actions`, so a test that inserts invented actions there takes them out again in
  `afterAll`.
- A test that stores files makes a temporary folder and sets `FILES_DIR` to it with `vi.stubEnv`: the settings file's
  folder is the development one. The bytes of a sample are made in the test.
- Vitest runs without a browser's DOM, and no library for one is added. A component's test renders it to a string with
  `renderToStaticMarkup` of `react-dom/server` and looks at the text; an async server component is called and awaited
  first. A page with async components inside is rendered with `prerenderToNodeStream` of `react-dom/static`, which
  waits for them. What needs a click, typing or an effect is tested in a browser, in `tests/e2e/`. A rule worth testing
  by itself goes into a function without React.
- No test calls OpenRouter. A unit test stands in for `fetch` or for `src/modules/assistant/openrouter.ts`; for the
  browser tests `scripts/e2e.mjs` starts `tests/e2e/openrouter-stand-in.mjs` and names it in `OPENROUTER_URL`. Unit
  tests start with `OPENROUTER_URL` set to an address on which nothing answers.
- Browser tests run at the same time against one app and one database. Each makes its own users and records, asserts only
  on those, and never empties a table or counts on one being empty. `createUser` and `setUpAndSignIn` of
  `tests/e2e/helpers.ts` make a user and sign them in. Two users in one test need two browser contexts: clearing the
  cookies does not sign a user out reliably, because pages fetched ahead put the session cookie back. A test that
  proposes a vote about a server admin asks every admin in that database, so it goes into `server-admins.spec.ts`, which
  runs last; alone it runs with `npm run test:e2e -- --project=server-admins --no-deps`.
- A date or time is always shown with an explicit time zone, which the server component picks and hands to a client
  component; neither the server's nor the browser's own is relied on. A calendar day without a time stays the text
  `YYYY-MM-DD`, also when it is read from the database.

## Screen text

- The languages are Indonesian (`id`, the default), English (`en`) and Simplified Chinese (`zh`). The choice is kept with
  the user, in `users.locale`; the cookie `locale` decides only while nobody is signed in.
- No component holds a literal text. Add the key to the same namespace in all three languages; a test names a key that
  one of them lacks.

## Migrations

`db/migrations/README.md` has the naming rule. A migration on `main` is never edited; a change is a new file. After adding
one, run `npm run db:types` and commit the result. When two branches both changed `src/db/types.ts`, the later one brings
`main` in and runs it again.

## Real data

This repository is public. No real name, figure, scan or backup goes into it: examples are invented.
`scripts/check-real-data.mjs` fails when git tracks a path that looks like real data, but it cannot read inside a file.
Excluding a finding of a security check, or lowering its level, is the owner's decision.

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
