# Treasury

Treasury is an accounting system for households: each household keeps separate books for each taxpayer, scans of its owned assets, and the figures for monthly and yearly tax reports under its own country's tax law. Each cash and bank account belongs to one person, who can keep it private or give another user access to do its bookkeeping. Members of a household can later start households of their own in the same system.

## Parts

- **Users and households**: sign-in with a password and an authenticator code; households, their members and their taxpayers. A household's admin adds and switches off its members alone; a step against an admin, unless a server admin takes it on the page Server, and every such step where no admin can act, needs approvals. A server admin manages people for the whole server and never reads books by it.
- **Access**: nobody sees another person's records unless that access was given, action by action.
- **Books**: a chart of accounts, one journal form, and the balance sheet, profit and loss and cash-flow reports, per taxpayer, with a combined view for the household.
- **Files**: documents photographed or uploaded and kept with the records they belong to.
- **Assets**: what a household owns, its documents and payments, and the yearly asset list.
- **Documents**: the personal documents of members and the documents of a household.
- **Tax reports**: the figures for the monthly and yearly reports, by country.
- **Handing down**: what a household holds can pass to another household, with its history.
- **Assistant**: an AI agent that helps to find and enter records.

Treasury is being built part by part; the [issues](../../issues) show what is done and what is next.

## Where the data lives

Everything is stored at home, and treasury is reached on a private network only, never from the internet. Data leaves the home in three ways only: an encrypted backup is kept with a cloud company, which cannot read it; when a user asks the assistant something, what that request needs is sent to an outside AI service; and when a user opens the map link of an asset, the browser shows that place to Google Maps. This repository holds code and invented examples only, never real names, figures or documents.

## Running it at home

How to install, update, back up and restore treasury is in [docs/operations.md](docs/operations.md).

## Development

How to start, the checks and the conventions are in [docs/development.md](docs/development.md).
