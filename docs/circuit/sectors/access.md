# Access

Users, sign-in, households, taxpayers, and who may do what.

## Rulings

- Each household runs itself. In a household with an admin who can act, the admin adds a member and switches a member off or on alone and at once. A step against an admin (switching off or on, resetting the sign-in, taking the admin role away), and adding a member or switching one off or on in a household without an admin who can act, needs approval: of related people for switching off, resetting the sign-in and taking the admin role away; of the household's own users who can act for adding a member and switching on, where somebody who is alone there does it at once. A step by approval takes effect 14 days after the request at the earliest; switching somebody off, or taking the admin role away, takes effect after 60 days when nobody who was asked answers, that person's objection stops it, and it cannot be proposed again for 60 days after an objection. A keeper whom nobody at all can approve hands a taxpayer to another household alone. (ruled 2026-12-23, #1; 2026-12-24, #17; 2026-12-30, #47, #64)
- Each user names a successor. When the user is switched off, the successor takes over what the user kept and owned, without further approvals; when nobody was named, their private accounts stay closed, and the household reads and manages the rest as its roles say. (ruled 2026-12-24, #17; 2026-12-30, #63)
- A keeper hands a taxpayer over alone within their own household; to somebody of another household it needs approvals, and when nobody at all can approve, the keeper does it alone. (ruled 2026-12-24, #17; 2026-12-30, #47)
- A user moves into an existing household when one of its admins lets them in; into a household without an admin who can act, when users of that household approve. (ruled 2026-12-24, #17; 2026-12-30, #63, #64)
- The people asked see the names of the household and the person in the request they have to answer, and nothing else of that household. (ruled 2026-12-24, #17)
- The administrator has no screen for managing users. A command on the server does two things only, both in the audit log: it creates the first household and user while the system is empty, and it resets the sign-in of a user at once, on the administrator's own authority, for the urgent case. (ruled 2026-12-23, #1; 2026-12-30, #15, #64)
- A lost sign-in is reset by approval: an admin's for a member, related people's for an admin and where no admin can act. An approved reset waits 7 days before it can be used, however many approved; each approver types the code the person tells them; and the person can stop it wherever they are signed in. (ruled 2026-12-24 and 2026-12-30, #15, #64)
- A user who is signed in nowhere during those 7 days does not see the request, loses the old sign-in when the reset is used, and gets back in by a reset of their own. The owner accepted this. (ruled 2026-12-30, #15)
- Related people are the users of the same household, of the household it comes from, and of the households that come from either one. (ruled 2026-12-23, #11)
- Every user belongs to exactly one household. Households form a tree that records which one comes from which, and each belongs to one country. (ruled 2026-12-23, #1, #11)
- Each user of a household is an admin, a member who manages or a member who reads only. Every user reads everything of their own household except an account marked private and another person's personal documents, which only an admin also sees; a member who manages also changes it; only an admin sets roles, and related people take the admin role away by approval. What each user spent on the assistant is seen by every user of the household. Outside their household a user sees only what access was given to. (ruled 2026-12-30, #58, #63, #64; #48)
- Sign-in is a password plus a six-digit code from an authenticator app. A device used at least once in 30 days stays signed in; signing out ends it at once. (ruled 2026-12-23, #11)
- A user or a household with no records can be deleted; any other is only switched off. (ruled 2026-12-23, #11)
- Access is given by policies, down to the single action on the single kind of record, and also to a user of another household. A grant covers one taxpayer or one single record, lists its exact actions, and lasts until it is taken back or until its end date. (ruled 2026-12-23, #1, #12)
- A taxpayer's keeper and the admins of its household give and take back access to its books; for a private account, only its owner; for a personal document, only the keeper. Access cannot be passed on. (ruled 2026-12-23, #12; 2026-12-30, #63)
- A household's documents are corrected and removed by its admins and its members who manage; only an admin gives and takes back access to them. (ruled 2026-12-30, #63)
- An admin makes a member an admin and gives up their own role while another able admin is there; a household's only admin who is switched off is followed as admin by their heir in the household. Every member adds the one taxpayer record that is themselves; only an admin adds another. A keeper keeps what a keeper may do, whatever their role. (ruled 2026-12-30, #63)
- Related people take the admin role from an admin by approval, never from the household's only admin who can act; that person is then a member who manages. (ruled 2026-12-30, #64)

## How it is built

- Every other part asks the permission check in `src/modules/access/check.ts` and never decides access itself, with three exceptions that compare the signed-in user themselves: in `books` a new cash account belongs to the taxpayer's keeper or to the user who adds it, and only its owner says whether it is private, because no grant can give that away; `runningOut` of `documents` counts the papers a user is reminded of, those of their household and of the taxpayers they keep; and in `assistant` a conversation is its user's alone, because no role and no grant opens it. Every page under the sidebar calls `requireUser` first, because a layout is not rendered again between pages. (#5, #11, #49)
- The authenticators' keys are encrypted with `SECRET_KEY`, which lies in the settings and not in the database, so a database without the settings has no working authenticator. The histories of assets are sealed with a key made from it, and the households' keys of the assistant and its conversations are sealed with it. (#11, #19, #48, #49)
- Each part declares its actions, `<part>.<kind>.<verb>`, in `access_actions` by its own migration, with the scope `taxpayer` or `household`. An action that can be given has its title and its label in the three languages. (#11, #12)
- A record kept under a taxpayer stores the taxpayer, never the household, so it moves with the taxpayer. (#11)
- A reference to a user, household or taxpayer never cascades on delete, so the database refuses to delete one that has records. Only `sessions`, `sign_in_attempts`, the actions of a grant and a household's settings of the assistant cascade. (#11, #12, #48)
- Wrong passwords lock a user only at the network address they came from, because a lock on the user would let one person shut another out. It relies on a proxy that writes `x-forwarded-for`. (#11)
- Only a user who has a password and is not switched off counts as able to approve. (#11, #17)
- Every step that waits for approval is a request in `src/modules/access/requests.ts`; a new kind of step is one more entry in `request-kinds.ts`. (#17)
- Requests whose time is up are settled before the signed-in user is read, because nothing on the server runs by the clock. (#17)
- A column named `owner_user_id` that refers to `users` is passed on to the successor, so a part with owned records only has to name it so. (#17)
- The bars above the page are a page of their own in the slot `@notices`, made anew at each move by a link; a part adds its bar there. (#17)
- While a user is signed in, the language is the one stored with the user; the cookie counts only while nobody is. (#11)
- Grants only allow; no rule forbids. A private record is opened by a grant on that one record that its owner gave, and by nothing else. (#12)
- What is done inside a record is named under the record's kind: posting to an account is `books.account.post`. (#12)
- The part that owns a kind of record loads the record itself, with its taxpayer or, for a household's record, its household, and passes both to the grant functions; nothing a browser says about a record is trusted. When it deletes the record, it calls `removeRecordGrants` in the same transaction. (#12, #20)
- A grant, also one taken back, counts as a record: its holder, giver and taxpayer can no longer be deleted. A grant may also be for one record of a household, and then that household cannot be deleted. (#12, #20)
- Giving an access that the same giver already gave and that is in force in exactly that form stores nothing. (#54)
- A request whose `admin_decides` is set is decided by an admin's answer alone, and at once when nobody is asked; the mark is set when the request is made and never changed. (#64)
- Taking the admin role away is the request kind `role_take`. (#64)
- The setup code of a new user is made by whoever added them or by any admin, of the user's household only. When somebody leaves a household or is switched off, the codes of all its users who have not set up are cleared. (#64)
