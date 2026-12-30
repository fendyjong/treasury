# Operations

Running treasury at home: installing, the private network, updating, backups and restoring.

## Rulings

- Devices join through Tailscale. A user's device reaches treasury's web page and nothing else on the home network. (ruled 2026-12-24, #13)
- An encrypted copy goes every night to a second machine at home, and one to Google Drive, encrypted at home first. (ruled 2026-12-24, #13)
- Backups are kept for the last 30 days, one for each of the last 12 months, and one for each year for ever. (ruled 2026-12-24, #13)
- Installing and updating the real system happen only on the owner's approval. (ruled 2026-12-23, #13)

## How it is built

- Everything runs in Docker Compose from a checkout of `main` on the server; no image is published. (#13)
- Tailscale runs in a container of its own, and only that container is on the private network. Its web server is the proxy that sets `x-forwarded-for`, which #11 relies on. (#13)
- An update or a restore never changes the running database: it prepares a second one beside it, tries it, and swaps the two names in one step. (#13)
- A mark on the database, its comment, names the commit it belongs to. (#13)
- One backup holds the database and the files, the database first. That is whole because a file is stored before the database names it: see `files`. The one exception is a file removed while the backup runs: that backup's database can still name it. (#7, #13, #35)
- A file that is gone when the backup comes to read it does not fail the backup; a file that cannot be read for another reason does. (#35)
- Every call of restic goes through one function that limits its time, so a place that does not answer never holds up the other. (#13)
- Each place's newest backup is restored into a scratch database once a month. When backups stop working, every user sees it on the page. (#13)
- The settings lie in one folder outside the checkout, with a copy outside the server; the backup's password and `SECRET_KEY` are kept on paper too. (#13)
- The scripts are tested together by `ops/test.sh`, in the job `ops` of the workflow. (#13)
