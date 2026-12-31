# Files

The files that belong to records of other parts: where they are kept, and who sees them.

## Rulings

- Files can be attached to a journal entry, and attaching is optional. (ruled 2026-12-24, #7)
- A phone's camera can photograph a document straight into treasury. (ruled 2026-12-23, #1)

## How it is built

- A file has no rights of its own: whoever may see its record sees it, and whoever may change the record adds and removes files. Books that an asset has left show its record without its files. A file that is being added or removed while the record passes, or while the books of its entry close, is refused. The record's own part answers both, by asking the permission check, through its line in `src/modules/files/owners.ts`. (#7, #93, #94)
- A file belongs to one record and stores that record's kind and id, not a taxpayer. It goes wherever its record goes. (#7)
- A file is stored on the disk before the database names it, and the database forgets it before the disk does. So a row never leads to nothing in the running system, and a backup that takes the database first and the files second is whole, but for a file removed while it runs. (#7, #13, #35)
- A file's type is read from its first bytes, never from its name or from what the browser says. (#7)
- A file is never changed. Another version is another file. (#7)
- Files lie in `FILES_DIR`, outside every checkout, under their ids. (#7)
- Large uploads need two limits of Next.js raised together; the second one cuts a larger file off without an error. (#7)
