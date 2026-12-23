# Import

Bringing in the books kept in the old accounting program, whose data files are dBase III tables.

## Rulings

- The old program's files, names and figures never enter the repository, tests included; tests build invented tables with `tests/fixtures/build-dbf.ts`. (#1, #14)

## How it is built

- Reading a table file and knowing what it means are two parts: `src/modules/import/dbf.ts` reads any dBase III table without memo fields and knows nothing of the books. (#14)
- A damaged table file is refused whole, never read in part, and the error message holds no value from the file. (#14)
- Amounts leave the reader as decimal text, never as JavaScript numbers. (#14)
