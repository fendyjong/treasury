# Documents

The papers of people and households: what is known of each, its scan, and a warning before it runs out.

## Rulings

- Members upload their personal identity documents, and a household its own documents. (ruled 2026-12-24, #20)
- Of each document treasury keeps its kind, its number, when it was issued and when it runs out, and reminds on the page from 60 days before the end. (ruled 2026-12-24, #20)
- A household's documents are seen by every user of that household and added by its admins and its members who manage, and by a user of another household only when access is given. (ruled 2026-12-24, #20; 2026-12-30, #63)
- A member's personal documents stay with that member, the admins of the household, who see them, and those the keeper gives access to. (ruled 2026-12-24, #20; 2026-12-30, #63)

## How it is built

- A personal document is kept under the person's taxpayer record, so somebody without a user account has documents too, and they move with the person. (#20)
- A renewed card is a new document, and the old one is marked as old. (#20)
- Personal documents are never ticked by the ready-made choices "View only" and "Bookkeeping" when access to the books is given. (#20)
- Papers that belong to an asset are kept with the asset, not here. (#19, #20)
- Whoever removes a document removes its files and the grants on it in the same transaction, through `removeFilesOf` and `removeRecordGrants`. (#20)
