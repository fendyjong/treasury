# Running treasury at home

> **Keep two things outside this server, or a broken server takes everything with it.**
>
> 1. A copy of the whole folder `~/.config/treasury/prod/`, in a password manager or on a USB stick that is kept
>    elsewhere. Make it right after installing, and again whenever something in the folder changed.
> 2. On paper: the values of `RESTIC_PASSWORD` and `SECRET_KEY` from the file `settings.env` in that folder.
>
> Never put either on Google Drive. Whoever has `RESTIC_PASSWORD` can read every backup. **Without it nobody can read any
> backup, ever.** Without `SECRET_KEY` everything can be restored, but no authenticator app works any more,
> the history of every asset shows as changed, each household has to enter its OpenRouter key again, and no kept conversation
> with the assistant can be read, only deleted.

Treasury runs in containers on one server at home. Nobody reaches it from the internet: each user's device joins a private
network, made with Tailscale, on which there is nothing but treasury's page. Every night an encrypted backup goes to a
second machine at home and another to Google Drive.

All commands below are typed on the server, in the folder of the checkout. Words in `<angle brackets>` are to be replaced.
The examples are invented.

| To do | Command |
|---|---|
| Install, or go on after something was missing | `ops/install.sh` |
| Update | `ops/update.sh` |
| Put a backup back | `ops/restore.sh home` or `ops/restore.sh cloud` |
| See what the containers say | `ops/compose.sh logs app` (or `backup`, `tailscale`, `db`) |
| See what runs | `ops/compose.sh ps` |

## Installing

The server needs Docker with Compose, `git`, `openssl`, `flock` and `ssh-keygen`, and a user who may use Docker.

1. Get the code: `git clone https://github.com/fendyjong/treasury.git`, then `cd treasury`.
2. Run `ops/install.sh`. The first time it only makes the settings folder `~/.config/treasury/prod/`, says what is still
   missing, and shows a public key. (With `XDG_CONFIG_HOME` set, the folder is `$XDG_CONFIG_HOME/treasury/prod/`.)
3. Prepare the three things outside the server, each in its own section below: [the private network](#the-private-network),
   [the second machine](#the-second-machine) and [Google Drive](#google-drive).
4. Fill in the file `~/.config/treasury/prod/settings.env`:

   | Name | Value |
   |---|---|
   | `POSTGRES_PASSWORD`, `SECRET_KEY`, `RESTIC_PASSWORD` | Filled in already. Never change the last two. |
   | `TZ` | The time zone of the home by its full name, such as `Asia/Jakarta` |
   | `TS_AUTHKEY` | The key from Tailscale |
   | `BACKUP_HOME` | `sftp:<user>@<machine>:<folder>`, such as `sftp:backup@192.0.2.10:/srv/treasury` |
   | `BACKUP_CLOUD` | `rclone:<name>:<folder>`, such as `rclone:drive:treasury` |

5. Run `ops/install.sh` again. For each of the two places it says that there are no backups yet and asks for the word
   `new`. **Type it only when this really is the first installation.** When there should be backups, the address or a
   setting is wrong: type anything else and look again.
6. At the end it prints the address of the page. The first time, a page can take a minute to open while its certificate is
   made.
7. Copy the settings folder and write the two values on paper, as the top of this page says.
8. Try a restore from each place, before anything real is entered: `ops/restore.sh home`, then `ops/restore.sh cloud`.

`ops/install.sh` can be run again at any time. It goes on where something was missing and never replaces a value. **Run it
after every change in the settings folder:** only then does treasury use the new value.

### The first household and user

The command works only while there is no user. It prints a setup code once, which is valid for 7 days. The user types it on
the page `/sign-in/setup`, chooses a password there, and connects an authenticator app.

```bash
ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts init \
  --household "<name>" --country <two letters, such as ID> --username <user name> --display-name "<name>"
```

This first user is a server admin too.

### The server admins

A server admin is a user like any other, with one more page, "Server". It shows every household and its users, never their
books, documents or assets. There a server admin

- starts a household for somebody who is in none yet, and tells its first user the setup code;
- takes the admin role from a household's admin, or switches that admin off, at once;
- switches on again somebody whom a server admin switched off, while nobody in that household can sign in. Somebody who had
  no password at that time still has none; the command `reset`, under "A lost phone" in
  [The private network](#the-private-network), then gives them a code.

Every user of the household concerned sees a step against an admin above every page for 30 days, and all of it is in the
audit log. This command gives the page to a user, and with `--off` at its end takes it away again:

```bash
ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts server-admin --username <user name>
```

Admins of different households also appoint and remove a server admin, on the page of people; this command asks nobody and
works at once.

**The only server admin is gone for good.** Give the mark to somebody else with this command and take it from the one who
is gone with `--off`. If they are a member of their household, its admin switches them off. If they are its admin, the new
server admin does it on the page "Server", where nobody who still has the mark can be switched off. Two server admins in
different households make this rare.

### After the first sign-in

See that treasury tells devices apart. On one device, signed out, sign in with a wrong password until it says that there
were too many attempts; this ends by itself after 15 minutes. On another device the same user must still be able to sign in.
When that one is locked too, Tailscale does not pass on who is asking, and anybody on the network could lock everybody out:
report it before you enter anything real.

### The assistant

It is off until a household enters an OpenRouter key of its own on the page `/assistant`, and it needs no setting. The
server must be able to reach `openrouter.ai` on port 443, and nothing else that is new.

The key is stored in the database, so it is in every backup too, sealed with `SECRET_KEY`. After a restore with another
`SECRET_KEY` nobody can open it: the page says so, and each household enters its key again. The setting `OPENROUTER_URL`
that the code knows is for tests, and it is not one of the server's settings.

The conversations with the assistant are kept in the database too, sealed with the same key, each for its user alone.
After a restore with another `SECRET_KEY` none of them can be read, only deleted.

**With the first key:**

1. In the privacy settings of the OpenRouter account, choose "ZDR only". Treasury asks only for providers that keep
   nothing; this is a second wall behind it.
2. Enter the key on `/assistant` and pick a model.
3. Tell the maintainer when the page says that the list of models could not be fetched, or when the first question to the
   assistant is answered with the text that no provider is there. OpenRouter's documentation leaves two points open that
   only a real key can settle: whether an ordinary key may fetch the list, and whether the names of the providers in it
   are the ones that a question may be limited to. Until it is mended nothing is sent to any other provider.
4. Send one photo and one PDF of no value to a model whose line in the picker says that it reads pictures and PDFs, and
   tell the maintainer what the page says each time. The documentation also leaves open how a picture is sent and how
   large a request may be. Then send the PDF to a model whose line says nothing of PDFs: the page has to say that the
   model cannot read this kind of file, and nothing is sent.

## The private network

Done once, in the [admin console of Tailscale](https://login.tailscale.com/admin). If you use Tailscale for something else
already, make a network of its own for treasury with another account.

1. **Name.** Under "DNS", choose the name of the network. It will stand in a public list of certificates, so it must not be
   the name of a person or a household. The page's address becomes `https://treasury.<network>.ts.net`.
2. **Certificates.** Under "DNS", switch on MagicDNS and HTTPS certificates. Without them there is no page.
3. **The rule.** Under "Access controls", replace everything with the text below. A new network starts with a rule that
   lets every device reach every other; with this one, a user's device reaches treasury's page and nothing else.

   ```json
   {
     "tagOwners": { "tag:treasury": ["autogroup:admin"] },
     "grants": [{ "src": ["autogroup:member", "autogroup:shared"], "dst": ["tag:treasury"], "ip": ["tcp:443"] }]
   }
   ```

4. **The key for the server.** Under "Settings", "Keys", generate an auth key: not reusable, with the tag `tag:treasury`.
   Put it into `TS_AUTHKEY`. It is used once, at the first start.

**Adding a user.** Under "Users", invite them. They install the Tailscale app on their phone or computer, sign in with the
invitation, and open the page's address. The free plan has room for six users, for use that is not commercial. A person
beyond that makes a free Tailscale account of their own: under "Machines", open `treasury`, choose "Share", and send them
the link. They then see that one machine only.

**A lost phone.** Under "Machines", remove the phone; it reaches nothing from that moment. The phone of a person with a
Tailscale account of their own is not in your list: they remove it in their own console, or you end the share of `treasury`
with them and make a new one. Then the user signs in to treasury on another device.

When the authenticator was on the lost phone, their sign-in has to be reset. They ask for that themselves on the page
`/sign-in/reset`. An admin of their household approves it; for an admin, and where no admin can act, the people related to
them do. Then it can be used after 7 days. In an urgent case this prints a new setup code at once, and ends every sign-in of
that user and every reset of theirs that waits:

```bash
ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts reset --username <user name>
```

It asks nobody and works for every user who is not switched off. Whoever holds the code gets that user's sign-in, so use it
only when the person asks you themselves in a way you can be sure of, face to face or by a voice you know, and tell them the
code the same way. It is also the way for a newcomer whose first setup code ran out.

**The page cannot be reached and Tailscale's volume or key is lost.** Nothing of treasury is lost. In this order:

1. Under "Machines", remove the old `treasury`. Otherwise the new one gets another name, and with it another address.
2. Generate a new key as above and put it into `TS_AUTHKEY`.
3. `ops/compose.sh rm --stop --force tailscale`, then `docker volume rm treasury-prod_tailscale` if it still exists.
4. `ops/install.sh`.

## The second machine

Any computer at home that is on at night and takes ssh connections. Best give it a fixed address.

1. Make a user for the backups there, and a folder that belongs to that user.
2. Add the server's public key to that user's file `~/.ssh/authorized_keys`, as one line, with the word `restrict` and a
   space before it. On the server, `ssh-keygen -y -f ~/.config/treasury/prod/backup/id_ed25519` shows the key.
3. On the server, note who the second machine is:
   `ssh-keyscan <machine> > ~/.config/treasury/prod/backup/known_hosts`. Write `<machine>` exactly as in `BACKUP_HOME`.
   Compare the result of `ssh-keygen -lf ~/.config/treasury/prod/backup/known_hosts` with what
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` prints on the second machine itself: one line has to be the same.

## Google Drive

The backup is encrypted at home, so Google cannot read it. Treasury needs a permission ("client") of your own at Google.

1. In [Google's console](https://console.cloud.google.com/), make a project and enable the "Google Drive API" in it.
2. Set up the consent screen: user type "External", your own address as the contact. Then **publish the app**, so that it
   is "In production". A permission given to an app in testing ends after a week.
3. Make a client of the type "Desktop app". Google shows its id and its secret; the secret only now.
4. On a computer with a browser, install [rclone](https://rclone.org/) and run `rclone config`: a new remote named `drive`,
   the storage "Google Drive", the id and the secret from step 3, the scope `drive.file`, everything else as proposed. It
   opens the browser, where you say yes. With this scope it sees only the files it stored itself.
5. Copy the file that `rclone config file` names to the server, as `~/.config/treasury/prod/backup/rclone.conf`.

**Keep this client.** Another one would not see the old backups. Its id and secret are in `rclone.conf`, and so in your copy
of the settings folder. Google deletes a client that nobody used for six months, and can bring it back for 30 days more.

**The permission has ended** (the log of `backup` speaks of a token or of `invalid_grant`): copy the server's `rclone.conf`
to a computer with a browser, run `rclone --config <that copy> config reconnect drive:` there, and copy the file back.

**The client is gone for good.** Make a new one as above, name a new folder in `BACKUP_CLOUD`, and run `ops/install.sh`; type
`new` when it asks. The old backups stay in the old folder, which Google Drive still shows you in the browser. If you ever
need one of them, this way was never tried: download that folder, put it on the second machine, and name it in `BACKUP_HOME`.

## Updating

```bash
ops/update.sh
```

It gets the newest version from `main` and builds it while the old one runs. Then the page is away for a few minutes: the
new version is tried on a copy of the database, where no user can reach it, and takes the old one's place only when it
works. When anything fails before that, the old version goes on with its own database, and the message says what failed.
After a power cut, run it again.

After the update that brings the roles, each household's admin is whoever started it, and that admin sets the others under
"Orang dan perubahan". Until then everybody else in the household manages.

After the update that brings the page "Server", no user has it yet. Give it to whoever is to be a server admin with the
command under [The server admins](#the-server-admins).

Before the update that ends the votes about people, at least one user must be a server admin, better two in different
households: after it nobody else can remove an admin who is gone. A vote on who is in a household or who is its admin that
is open at the update ends without effect.

**Going back to the version from before the last update.** The database from before is kept under the name
`treasury_before` until the next update or restore. **Whatever was entered since the update is then no longer seen.**

1. See which version belongs to it: the text beside `treasury_before` is `installed <commit>`. **Without a
   `treasury_before` in the list there is no way back: stop here.** When the list has a `treasury_after`, from an earlier way
   back, delete it first with the last command of this section.

   ```bash
   ops/compose.sh exec db psql --username=postgres --command="select datname, shobj_description(oid, 'pg_database') from pg_database"
   ```

2. Stop treasury, and give the two databases each other's place:

   ```bash
   ops/compose.sh stop app backup
   ops/compose.sh exec db psql --username=postgres --single-transaction --set=ON_ERROR_STOP=1 \
     --command='alter database treasury rename to treasury_after' \
     --command='alter database treasury_before rename to treasury'
   ```

3. Set the checkout back and start: `git reset --keep <commit>`, then `ops/install.sh`.

The next `ops/update.sh` goes to the newest version again, so wait until the fault is mended there. When you no longer need
what was entered in between: `ops/compose.sh exec db dropdb --username=postgres treasury_after`.

## Backups

A backup holds the database and the stored files. One is made for each place soon after two every night, and made up for when
the server was off. Each place keeps every backup of the last 30 days, one for each of the last 12 months, and one for each year
for ever. Once a month the newest backup of each place is restored into a database of its own and looked at.

- **Make one now**, before something big: `ops/compose.sh exec backup bash run.sh home`, and the same with
  `cloud`.
- **Try one now:** `ops/compose.sh exec backup bash verify.sh home`.
- **List them:** `ops/compose.sh run --rm --no-deps backup bash lib.sh home snapshots`. This works on a new server too,
  before anything is restored. The first column, `ID`, is what `ops/restore.sh` takes.

### When the page says that backups are not working

Every user sees that text when a place had no good backup for three days, or no good trial for forty. Nothing is lost yet,
but the next fault of the server could lose what is new since the date in the text.

1. `ops/compose.sh logs --since 48h backup` names the place, `home` or `cloud`, and the reason. A line "made, but files
   were removed while it ran" is no fault; that backup is good.
2. Then, by reason:
   - **The second machine does not answer:** is it on? When its address changed, change `BACKUP_HOME`, make `known_hosts`
     anew as [above](#the-second-machine), and run `ops/install.sh`.
   - **Google refuses:** see "The permission has ended" [above](#google-drive).
   - **The place is full:** make room there.
   - **The disk of the server is full:** `df -h` shows it. `docker image prune` helps, and `docker builder prune` helps more,
     because every update leaves something in Docker's build cache. Both clean up after everything on that server, not after
     treasury only, and neither removes anything that runs.
   - **`backup` does not run at all:** `ops/install.sh` starts what stands still.
3. Make a backup by hand, as above. When it works, the text is gone at the next page that is loaded in full. When a trial was
   the reason, make a trial by hand too.

## Restoring

A restore puts the whole of treasury back to the time of the backup: **whatever was entered since then is gone from the
page.** The present database is kept under the name `treasury_before` until the next update or restore.

**What was taken away since then counts again too:** a user who was switched off, access that was taken back, a sign-in that
was reset, a password or an authenticator that was changed, a reset that was stopped. Do each of these again right after
the restore.

**On the same server:**

1. `ops/restore.sh home`, or `cloud`. For another backup than the newest, list them as above and add the `ID`:
   `ops/restore.sh home 1a2b3c4d`.
2. It loads the backup beside the present database, says from when it is, from when the newest at the other place is, and
   how many users each has. It goes on only when you type `replace`.

When it says that the backup was made by a newer version, run `ops/update.sh` first and then restore again.

**After a power cut during a restore,** run `ops/install.sh` first and look at the entries. Restore again only when they are
still the old ones: after a restore that went through, a second one deletes what you had before.

**To undo a restore,** give `treasury_before` its place back with the same steps as after an [update](#updating).

**On a new server:**

1. Do step 1 of [Installing](#installing).
2. Put the copy of the settings folder back as `~/.config/treasury/prod/`. In Tailscale's console, remove the old machine
   `treasury`, generate a new key and put it into `TS_AUTHKEY`.
3. `ops/install.sh`. It finds the backups, says that `ops/restore.sh` comes next, and starts nothing.
4. `ops/restore.sh home`, or `cloud`. Before it asks for the word `replace`, it says from when this backup is and from when
   the newest at the other place is. When the other is newer, type anything else, and restore from there.

When it says that the backup was made by a newer version, run `git pull`, then `ops/install.sh`, then `ops/restore.sh` again.

**The copy of the settings folder is lost too, and only the paper is left.** In place of step 2:

- Run `ops/install.sh` once, so that it makes a new folder. Write the two values from paper over `RESTIC_PASSWORD` and
  `SECRET_KEY` in `settings.env`.
- In Tailscale's console, remove the old machine `treasury`, generate a new key and put it into `TS_AUTHKEY`.
- Fill in the rest as when installing. The second machine has to know the new public key. For Google Drive, get a new
  secret for **the same** client in Google's console and make `rclone.conf` anew with it.

Then go on with step 3.

**The second machine is lost together with the server:** restore from `cloud` first; that needs no answer from the second
machine. When only the paper is left, `ops/install.sh` still wants a value in `BACKUP_HOME` and a file `known_hosts`: write
the address the new machine will have, and make an empty file with
`touch ~/.config/treasury/prod/backup/known_hosts`. After the restore, prepare the new machine as
[above](#the-second-machine), name it in `BACKUP_HOME`, and run `ops/install.sh`, which asks for the word `new` there.

**Only the second machine is lost:** prepare a new one, change `BACKUP_HOME`, and run `ops/install.sh`; type `new` when it
asks. Then copy the settings folder again.
