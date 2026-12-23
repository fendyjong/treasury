# Migrations

Plain SQL files, applied in the order of their names by `npm run db:migrate`.

- The name is `<YYYYMMDDHHMMSS>_<part>_<what>.sql`: the time in UTC, the part one of `platform`, `access`, `books`,
  `import`, `files`, `assets`, `documents`, `tax`, `assistant`, and `<what>` made of `a-z`, `0-9` and `_`.
  The runner refuses to run while a file breaks this rule.
- They only go forward. A migration on `main` is never edited; a change is a new file. A branch may edit its own
  migration until it is merged.
- One that reaches `main` after a migration with a later time keeps its name: the runner applies whatever a database has
  not recorded in `schema_migrations`.
- Each file runs in one transaction together with its record, so it holds no `begin` or `commit` of its own.
- After adding or editing one, run `npm run db:types` and commit `src/db/types.ts` with it.
