# Development

## Start

You need Node (the version in `.nvmrc`; the scripts do nothing on one older than 24.2), Docker with Compose, and git.

1. Make the settings file. It lives outside every checkout, so a password never sits in one, and every worktree reads
   the same file:

   ```bash
   mkdir -p ~/.config/treasury
   install -m 600 .env.example ~/.config/treasury/dev.env
   ```

   Fill in `DB_PORT`, a free port on your machine, and `POSTGRES_PASSWORD`, letters and digits only
   (`openssl rand -hex 16`). With `XDG_CONFIG_HOME` set, the file is `$XDG_CONFIG_HOME/treasury/dev.env`.
2. `bash scripts/db-up.sh` starts the development database.
3. `npm run check` installs the libraries and runs every check.
4. `npm run db:migrate` brings the development database up to date.
5. `npm run dev` starts the app.

## Commands

| Command | Does |
|---|---|
| `npm run check` | Every check a change must pass; CI runs the same |
| `npm test` | Unit and database tests |
| `npm run test:e2e` | Builds the app and runs the browser tests; arguments go to Playwright |
| `npm run lint`, `npm run typecheck` | ESLint and Prettier; the TypeScript compiler |
| `npx prettier --write .` | Formats what `npm run lint` complains about |
| `npm run db:migrate` | Applies the migrations the development database does not have |
| `npm run db:types` | Writes `src/db/types.ts` from this checkout's migrations |
| `npm run db:reset` | Empties the development database and migrates it again |

- The tests and the checks make databases of their own and drop them, so several worktrees can run them at once. A run
  that is killed leaves its database behind; `bash scripts/with-env.sh docker compose down -v` removes the server's
  data, the development database included.
- The development database is shared by every worktree and holds nothing worth keeping. A reset cuts every connection to
  it, another worktree's `npm run dev` included.

## Where things go

- A part (`access`, `books`, `import`, `files`, `assets`, `documents`, `tax`, `assistant`) keeps its server code, server
  actions and own components in `src/modules/<part>/`, its screen text in `messages/<language>/<part>.json`, and its
  tables in migrations that carry its name. It creates these itself and edits no shared file for them.
- There is no API. Pages read through functions of the part in server components, and write through its server actions.
  A route may exist only under `src/app/direct/`, to send a stored file or the assistant's answer to a signed-in member.
- `src/db/client.ts` is the one database client. It works on the server only.
- Before writing a component, look in `src/components/ui/`. A component that a second part needs moves there; it is not
  copied. `src/components/catalyst/` holds the UI kit; its `README.md` says when a file there may be edited.
- Unit and database tests sit beside the code as `*.test.ts`, browser tests in `tests/e2e/`, invented test data in
  `tests/fixtures/`.

## Screen text

- The languages are Indonesian (`id`, the default), English (`en`) and Simplified Chinese (`zh`). The choice is kept in
  the cookie `locale`.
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
