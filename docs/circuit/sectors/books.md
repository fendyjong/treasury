# Books

Each taxpayer's accounts and entries, and the reports made from them.

## Vocabulary

| Word | Means |
|---|---|
| cash account | An account marked as cash or bank (#5) |
| version | One saved state of an entry; the newest one counts (#5) |
| visible entry | An entry all of whose accounts, in its current version, the user may view (#5) |
| purchase | Foreign money that came into a cash account in another currency, with the day and the rate it was bought at (#111) |

## Rulings

- When the owner of an account is not the taxpayer's keeper, both must give access before someone outside the household can keep that account's books: the owner opens the account, the keeper or an admin the rest of the taxpayer's books. Inside the household an admin and a member who manages keep every account that is not private. (ruled 2026-12-24, #5; 2026-12-30, #63)
- All bookkeeping is done through one free-form manual journal form. There are no other entry screens. Only a closing makes entries by itself. (ruled 2026-12-24, #5; 2026-12-30, #94)
- Each taxpayer's books have one currency, set when they are opened. (ruled 2026-12-24, #5)
- A cash or bank account can be in another currency than the books, set when it is added; no other account can. (ruled 2026-12-31, #111)
- Foreign money keeps the rate of the day it was bought for good and is never valued anew. What goes out goes out from the oldest purchase first, and the difference is a gain or a loss from currency exchange, in a line that a button fills in and the person saves. (ruled 2026-12-31, #111)
- A rate that could be read with a mark for thousands, like 14.000, is refused, and the form says how to write it: 14000, or 14.0000. (ruled 2026-12-31, #111)
- An entry that would change the foreign money another entry already took out is refused, and the refusal names that entry, unless the user may see no account on which it is touched. (ruled 2026-12-31, #111)
- Foreign money that moves from a private account into one that others see brings the day and the rate of each purchase along, and nothing else of the private account. (ruled 2026-12-31, #111)
- The page of an account in another currency shows its foreign balance, the foreign amount of each line and each purchase still held; the home page shows the foreign amount; reports are in the books' currency only. (ruled 2026-12-31, #111)
- In books that are open, an entry can be changed or cancelled at any time, but for one that a closing made, and every earlier version is kept and shown. Months are not closed. (ruled 2026-12-24, #5, #17; 2026-12-30, #21; 2026-12-31, #94)
- Books close only when they are combined into another taxpayer's, and only on a 31 December. Nothing is booked in them any more, their reports stay as they are and so does the access to them; what they hold goes into the other books as one entry, each balance to an account of the same kind that a person picks. While a private account in them has a balance they do not close, and none of them is made private afterwards, nor one that took over a balance. (ruled 2026-12-24, #17; 2026-12-30, #21; 2026-12-31, #94)
- Books of one person are combined into those of another person of the same household when both keepers and an admin of the household agree; whoever has several of these roles agrees once, and an admin agrees for a keeper who is switched off and left no successor. The keeper of the books that go on proposes it and picks the account for each balance. The keeper of the books that close agrees first, and only then do the others see the amounts. (ruled 2026-12-30, #21; 2026-12-31, #95)
- The cash-flow report is made the direct way: movements on cash accounts, grouped by the other side of the entry. (ruled 2026-12-24, #5)
- The lines of the journal form are a table with a header row and a row of totals, with its fields in the cells; no other form takes that look. (ruled 2026-12-30, #43)
- The home page is a dashboard of one taxpayer's books at a time, picked at the top, with only what the signed-in user may see: cash and bank, income, expenses and result; income and expenses by month; the cash and bank balances; expenses by account; quick links; the latest entries. Every figure stands beside last year's. For a person whose own books are closed it starts with the books they went into. (ruled 2026-12-30, #45; 2026-12-31, #94)
- Every report, and every list that has amounts, has an overview at its top: two to four boxes with the key figures of the table below, each with last year's figure for the same period and the change in percent. The household's combined reports, the page of one asset and the tax page have none. (ruled 2026-12-30, #46)
- A change for the better shows in jade and one for the worse in rose, never by colour alone; a figure that is neither better nor worse has no colour. (ruled 2026-12-30, #46)
- The cash account of an owner who is switched off is given to another user of the household by one of its admins, who may take it themself; the admin sees its code and name, never an amount. It stays private if it was, and the access given on it ends. Everybody in the household is told for 30 days, without the account's name. While the owner is active nobody else gives it away. (ruled 2026-12-30, 2026-12-31, #22)

## How it is built

- An amount is never a floating-point number: `numeric` in the database, text in the code. Two exceptions: an assessed value, which is never booked, is text in the database too, inside the asset's record; and in a spreadsheet file an amount is a number when it comes out exactly the same, and otherwise text. (#5, #8, #19)
- The database itself refuses to change or delete a version or a line. (#5)
- The journal and the reports are made from visible entries only, so what a user sees always balances; a report says how many were left out. The ledger of a cash account shows every line on it to whoever may view the account. (#5)
- Posting, changing or cancelling needs `books.account.post` on every account of the new and the current version, and `books.account.view` too on one in another currency. A closing asks for its agreement instead. (#5, #94, #111)
- What is still held of foreign money is worked out from the lines by `purchases.ts` each time and stored nowhere. Whoever stores lines on such an account calls `checkMoves` under the lock before writing; a closing does so for the new books only, because it takes out of the old ones everything they hold. (#111)
- A closing makes an entry of 1 January in both books, marked `books_entries.carried`. It takes out assets, debts, equity and the result so far, never income or expenses, and the months of the tax report leave it out. (#94)
- Whether books are closed is answered by `lockBooks`, and whoever changes entries or accounts looks at it before writing. (#94)
- An agreement holds for what the books held when it was proposed. When that changes, it is proposed again. (#95)
- Before a proposal is stored the whole closing is run and taken back, so what would be refused at the end is refused there. (#95)
- A cash account whose owner is not the keeper starts as private, because the roles of the household and the grants of its keeper and admins would open any other. (#5)
- "Today" is the date in the country of the taxpayer's household. A country added to `countries.ts` also needs its zone and currency in `today.ts`. (#5)
- The permission check uses its own connection, so it is asked before a lock is taken, never while one is held. (#5)
- A journal line on an asset or expense account may name an asset that is, or was, in the same taxpayer's books. The part `assets` reads its figures from these lines. (#19, #93)
- An account may have a tax line, which the part `tax` chooses and `accounts.ts` stores. (#8)
- A chart is drawn by the page itself, without a chart library, and its figures are also on the page as text. (#45)
- An amount is compared as whole hundredths; a percent is made only for showing. (#46)
