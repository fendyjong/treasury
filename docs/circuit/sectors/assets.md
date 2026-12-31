# Assets

What a taxpayer owns: the record that describes each asset, what the journal says about it, and the yearly list for the tax report.

## Rulings

- An asset is entered through the journal form; its record has a page, but there is no second place to book. (ruled 2026-12-24, #1, #19)
- An asset's value is recorded once, at what it cost, and stays the same until the asset is sold. (ruled 2026-12-24, #7)
- The yearly list has one row per asset, with the amount at the end of the year. A sold asset is marked as sold in the year of the sale and counts as nothing afterwards. (ruled 2026-12-24, #7)
- The assessed value is an optional figure per asset and year. It is shown beside the cost and never booked. (ruled 2026-12-24, #7)
- Every change to an asset's record is kept as a version, and each version carries a fingerprint of the one before it. Nothing is overwritten or deleted. (ruled 2026-12-24, #19)
- The payments made for an asset are recorded, and the receipt can be kept with the payment. (ruled 2026-12-24, #19)
- The place of an asset is shown as two numbers, with a link that opens Google Maps in the user's own browser. The server sends nothing to Google and no map is drawn inside treasury. (ruled 2026-12-30, #19)
- An asset's record passes into another taxpayer's books with its history and its files. The old books keep a read-only copy of the record as it was when it passed, marked with whose books it went to, and for each year it is listed by the books that held it at the end of that year. (ruled 2026-12-30, #21, #88, #93)

## How it is built

- Cost, sale and payments are read from the journal lines that name the asset, and never typed or stored a second time. (#19)
- Whether an asset is owned or sold, and every amount, comes from the entries the user may see, and the page says how many were left out. (#19)
- The fingerprints are made with a key derived from `SECRET_KEY`. Without that key every history shows as changed. (#19)
- A record that breaks a rule of its fields is not shown in part: the newest version that keeps them all is shown, and the page says the history is broken. (#19)
- Somebody who may not view assets is told nothing about them, on entries either. (#19)
- An asset is never deleted. (#19)
- A pass is a version that repeats the record and names both taxpayers and the day; `assets.taxpayer_id` says whose books the asset is in now. (#93)
