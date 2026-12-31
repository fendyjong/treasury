# Tax

The figures a person needs for the monthly and the yearly tax report, as a spreadsheet.

## Vocabulary

| Word | Means |
|---|---|
| tax line | What an account counts as in the tax reports, for example "business turnover"; an account has one or none (#8) |
| unassigned | An income or expense account that has no tax line yet (#8) |

## Rulings

- Each household follows the tax law of its country. Indonesia comes first; another country is added when a household there uses treasury. (ruled 2026-12-23, #1)
- The first tax reports cover private persons only, not businesses. (ruled 2026-12-24, #8)
- Each month: the tax on business turnover, the tax withheld for employees, and the totals of income and expenses. No VAT. (ruled 2026-12-24, #8)
- Treasury prepares the figures and does not work out the tax. (ruled 2026-12-24, #8)
- The figures are downloaded as a spreadsheet. (ruled 2026-12-24, #8)
- Every account, of assets and debts too, either counts for tax or does not, and starts as counting. One that counts goes into the file with its totals as they are; one that does not stays in the books, which are always complete, and is left out of the file. An asset follows its account. (ruled 2026-12-30, #8)
- The page always shows the accounts left out, with their totals and with who set each and when; the file holds only what counts. Whoever may manage an account sets it. (ruled 2026-12-30, #8)
- An archived account counts as unassigned only when it has movement in the year. (ruled 2026-12-30, #8)
- Foreign money is listed purchase by purchase, each on a row of its own with its day, foreign amount, rate and value, at the rate of the purchase and without a total in the foreign currency. These rows come from every line on an account the user may view, also of entries they may not open. (ruled 2026-12-31, #111)

## How it is built

- An account's tax line is chosen once, on the tax page, and not at every entry. Each country has its own list of lines, in the code. (#8)
- Nothing is left out unnoticed: unassigned accounts and entries the user may not see are counted on the page and in the file. (#8)
- "Does not count for tax" is the tax line `notForTax`, which every type but equity may have and which is the only line of a cash account. Treasury holds no second amount for tax. (#8)
- The page itself carries the file. No route and no action sends figures. (#8)
- Whoever may see a person's reports and assets may download the file; there is no permission of its own. (#8)
