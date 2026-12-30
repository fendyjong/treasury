# Access

Users, sign-in, households, taxpayers, and who may do what.

## Rulings

- Nobody has power over all users. Each household runs itself, and a sensitive step takes effect only when related people approve it. Nobody can lock another person out alone. (ruled 2026-12-23, #1)
- The administrator has no screen for managing users. A command on the server does two things only, both in the audit log: it creates the first household and user while the system is empty, and it resets a sign-in when no user is left who could approve that reset. (ruled 2026-12-23, #1)
- Related people are the users of the same household, of the household it comes from, and of the households that come from either one. (ruled 2026-12-23, #11)
- Every user belongs to exactly one household. Households form a tree that records which one comes from which, and each belongs to one country. (ruled 2026-12-23, #1, #11)
- A user sees only what is their own unless access is given, inside a household too. (ruled 2026-12-23, #1)
- Sign-in is a password plus a six-digit code from an authenticator app. A device used at least once in 30 days stays signed in; signing out ends it at once. (ruled 2026-12-23, #11)
- A user or a household with no records can be deleted; any other is only switched off. (ruled 2026-12-23, #11)
- Access is given by policies, down to the single action on the single kind of record, and also to a user of another household. A grant covers one taxpayer or one single record, lists its exact actions, and lasts until it is taken back or until its end date. (ruled 2026-12-23, #1, #12)
- Only a taxpayer's keeper gives and takes back access to its books; for a private account, only its owner. Access cannot be passed on. (ruled 2026-12-23, #12)

## How it is built

- Every other part asks the permission check in `src/modules/access/check.ts` and never decides access itself. One exception: only the owner of a cash account says whether it is private, which `books` compares itself, because no grant can give that away. Every page under the sidebar calls `requireUser` first, because a layout is not rendered again between pages. (#5, #11)
- The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. (#11)
- Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. An action that can be given has its title and its label in the three languages. (#11, #12)
- A record kept under a taxpayer stores the taxpayer, never the household, so it moves with the taxpayer. (#11)
- A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. Only `sessions`, `sign_in_attempts` and the actions of a grant cascade. (#11, #12)
- Wrong passwords lock a user only at the network address they came from, because a lock on the user would let one person shut another out. It relies on a proxy that writes `x-forwarded-for`. (#11)
- Only a user who has finished the setup and is not switched off counts as able to approve. (#11)
- While a user is signed in, the language is the one stored with the user; the cookie counts only while nobody is. (#11)
- Grants only allow; no rule forbids. A private record is opened by a grant on that one record that its owner gave, and by nothing else. (#12)
- What is done inside a record is named under the record's kind: posting to an account is `books.account.post`. (#12)
- The part that owns a kind of record loads the record itself, its taxpayer included, and passes both to the grant functions; nothing a browser says about a record is trusted. When it deletes the record, it calls `removeRecordGrants` in the same transaction. (#12)
- A grant, also one taken back, counts as a record: its holder, giver and taxpayer can no longer be deleted. (#12)
