# Install, update, backup and restore: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use pitcall:race
> to implement this plan lap by lap. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scripts that install treasury on a server at home, update it with a way back, back it up every day to two places and restore it, and a notice on the page when backups stop working.

**Architecture:** Docker Compose from a checkout of `main`: Postgres, the app, Tailscale as the only way in, and a backup container with restic and rclone. `ops/install.sh`, `ops/update.sh` and `ops/restore.sh` share `ops/lib.sh`; an update or a restore prepares a second database, tries the version on it, and swaps the two names. `ops/test.sh` tries all of it in containers of its own.

**Tech Stack:** bash, Docker Compose, Postgres 19, restic, rclone, Tailscale; Next.js and next-intl for the notice.

**Spec:** https://github.com/fendyjong/treasury/issues/13#issuecomment-8004112903 (version 10, with amendments 1 and 2)

## Global Constraints

- Spec check: 0 mismatches the code settles, 0 decisions, at 6f27ce8
- Nothing is installed or deployed, and no real cloud account is used. Everything runs in containers of the test's own, which it removes. No other project's containers, volumes, networks or ports are touched.
- The repository is public: no real name, address, port, key or secret of a home. Examples are invented (`192.0.2.10`, `example.ts.net`).
- No service publishes a port. Only the container `tailscale` is on the private network.
- Versions: `postgres:19.0`, `node:26.15.1-slim` (the major of `.nvmrc`), `tailscale/tailscale:v1.106.6`, `restic/restic:0.20.0` (at least 0.17.1), `rclone/rclone:1.76.1`.
- The names in `settings.env` are exactly `POSTGRES_PASSWORD`, `SECRET_KEY`, `RESTIC_PASSWORD`, `TZ`, `TS_AUTHKEY`, `BACKUP_HOME`, `BACKUP_CLOUD`. A value that is there is never replaced. No script prints a value of the settings.
- The mark is `comment on database treasury is 'installed <commit>'`. Databases: `treasury`, `treasury_new` while one is prepared, `treasury_before` after a swap, `treasury_verify` during a trial restore.
- Before the swap the running database is never changed; whatever fails before it leaves the old one in use. Without a mark nothing is started.
- Every call of restic goes through `restic_at` in `ops/backup/lib.sh`: 5 minutes for `snapshots` and `unlock`, 12 hours for everything else, `timeout --kill-after=30s`, and for ssh `-oConnectTimeout=30 -oServerAliveInterval=30 -oServerAliveCountMax=4`.
- Retention: `--keep-within 30d --keep-daily 30 --keep-monthly 12 --keep-yearly unlimited --prune`, always with `--host treasury`.
- A backup is due when `<place>.ok` is missing, older than 26 hours, or of an earlier day in `TZ` once the clock there shows two. A trial restore is due when `<place>.verified` is missing or older than 30 days. A time that cannot be read or lies more than an hour ahead counts as missing.
- The notice: `.ok` older than 3 days, `.verified` older than 40 days; a missing one counts once `installed` is older than 2 days or itself missing.
- `src/app/(app)/layout.tsx` gets one import and one element, `common.json` one key in each language: another branch edits both files.
- Design is simple; no option, service or file beyond the spec's. The files under `docs/circuit/` are not edited by a task. `src/db/client.ts` is not touched.
- Comments and texts are plain English and say why, not what.

## Laps

| Lap | Tasks | Rationale |
|---|---|---|
| 1 | 1, 2 | the notice and the containers share no file |
| 2 | 3 | installing needs the containers |
| 3 | 4 | restoring needs an installed treasury; it extends the same test |
| 4 | 5, 6 | updating extends the same test; the guide describes all scripts and shares no file with it |
| 5 | 7, 8 | the sweep: the scripts and their test in one task, the guide and the notice's test in the other |

---

### Task 1: The notice on the page

**Files:**
- Create: `src/components/ui/backup-notice.tsx`
- Test: `src/components/ui/backup-notice.test.ts`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `messages/id/common.json`
- Modify: `messages/en/common.json`
- Modify: `messages/zh/common.json`

**Interfaces:**
- Depends: none
- Model: cheapest
- Produces: the server component `BackupNotice()` without props. It reads the folder `BACKUP_STATE_DIR` with the files `home.ok`, `cloud.ok`, `home.verified`, `cloud.verified` and `installed`, each one line `YYYY-MM-DDTHH:MM:SSZ`, and the time zone `TZ`.

- [ ] **Step 1: Write the failing test**

`src/components/ui/backup-notice.test.ts`:

````ts
import { locales, type Locale } from '@/i18n/locales'
import { createFormatter, createTranslator } from 'next-intl'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { BackupNotice } from './backup-notice'

const screen = vi.hoisted(() => ({ locale: 'en' as Locale }))
vi.mock('next-intl/server', async () => {
  const { loadMessages } = await import('@/i18n/messages')
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: screen.locale, messages: await loadMessages(screen.locale), namespace }),
    getFormatter: async () => createFormatter({ locale: screen.locale }),
  }
})

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const FILES = ['home.ok', 'cloud.ok', 'home.verified', 'cloud.verified']
let folder: string

/** Writes a time file as the backup service does, `age` milliseconds old. */
async function write(name: string, age: number) {
  await writeFile(path.join(folder, name), `${new Date(Date.now() - age).toISOString().slice(0, 19)}Z\n`)
}

async function shown() {
  const notice = await BackupNotice()
  return notice && renderToStaticMarkup(notice)
}

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-backup-state-'))
  vi.stubEnv('BACKUP_STATE_DIR', folder)
  vi.stubEnv('TZ', 'Asia/Jakarta')
  screen.locale = 'en'
  await write('installed', 100 * DAY)
  for (const name of FILES) await write(name, HOUR)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true })
})

test('shows nothing without the setting, whatever the files say', async () => {
  await rm(path.join(folder, 'home.ok'))
  vi.stubEnv('BACKUP_STATE_DIR', '')
  expect(await shown()).toBeNull()
})

test('shows nothing while both places have a new backup and a new trial', async () => {
  expect(await shown()).toBeNull()
  for (const name of ['home.ok', 'cloud.ok']) await write(name, 3 * DAY - HOUR)
  for (const name of ['home.verified', 'cloud.verified']) await write(name, 40 * DAY - HOUR)
  expect(await shown()).toBeNull()
})

test.each([
  ['home.ok', 3],
  ['cloud.ok', 3],
  ['home.verified', 40],
  ['cloud.verified', 40],
])('shows the text when %s is older than %i days', async (name, days) => {
  await write(name, days * DAY + HOUR)
  expect(await shown()).toContain('Backups are not working.')
})

test.each(FILES)('shows the text when %s is missing, holds no time, or lies a day ahead', async (name) => {
  await rm(path.join(folder, name))
  expect(await shown()).toContain('Backups are not working.')
  await writeFile(path.join(folder, name), 'yesterday\n')
  expect(await shown()).toContain('Backups are not working.')
  await write(name, -DAY)
  expect(await shown()).toContain('Backups are not working.')
})

test('takes a clock that is a little ahead for right', async () => {
  await write('home.ok', -HOUR / 2)
  expect(await shown()).toBeNull()
})

test.each(FILES)('waits two days after the installation for a missing %s', async (name) => {
  await rm(path.join(folder, name))
  await write('installed', 2 * DAY - HOUR)
  expect(await shown()).toBeNull()
  await write('installed', 2 * DAY + HOUR)
  expect(await shown()).toContain('Backups are not working.')
})

test('does not wait for an old file, nor when the time of the installation is missing too', async () => {
  await write('installed', HOUR)
  await write('home.ok', 4 * DAY)
  expect(await shown()).toContain('Backups are not working.')
  await rm(path.join(folder, 'home.ok'))
  await rm(path.join(folder, 'installed'))
  expect(await shown()).toContain('Backups are not working.')
})

test('names the older of the last good backups in the time zone of the settings, or a dash', async () => {
  // Six in the evening in London is the next day in Jakarta.
  await writeFile(path.join(folder, 'home.ok'), '2026-03-09T18:00:00Z\n')
  await writeFile(path.join(folder, 'cloud.ok'), '2026-03-11T18:00:00Z\n')
  expect(await shown()).toContain('Last good backup: March 10, 2026. Tell')
  await rm(path.join(folder, 'cloud.ok'))
  expect(await shown()).toContain('Last good backup: –. Tell')
})

test.each<[Locale, string]>([
  ['id', 'Pencadangan bermasalah. Cadangan baik terakhir: 10 Maret 2026. Beri tahu orang yang mengurus server.'],
  ['en', 'Backups are not working. Last good backup: March 10, 2026. Tell the person who runs the server.'],
  ['zh', '备份出现问题。上次成功备份：2026年3月10日。请告知负责服务器的人。'],
])('speaks the language of the user: %s', async (locale, text) => {
  expect(locales).toContain(locale)
  screen.locale = locale
  for (const name of ['home.ok', 'cloud.ok']) await writeFile(path.join(folder, name), '2026-03-09T18:00:00Z\n')
  expect(await shown()).toContain(text)
})
````

So that the test fails on its own assertions and not on a missing file, first write `backup-notice.tsx` as a stub:
`export async function BackupNotice(): Promise<React.ReactElement | null> { return null }`

- [ ] **Step 2: Run it and see it fail**

Run: `npm ci` (once, in a fresh worktree), then `bash scripts/with-env.sh npx vitest run src/components/ui/backup-notice.test.ts`
Expected: the tests that look for the text FAIL with `the given combination of arguments (null and string) is invalid` or the like; those that expect nothing pass.

- [ ] **Step 3: Add the text**

In each `messages/<language>/common.json`, as the last key, after `"language"` (which then needs a comma):

`messages/id/common.json`:

```json
  "backupStale": "Pencadangan bermasalah. Cadangan baik terakhir: {date}. Beri tahu orang yang mengurus server."
```

`messages/en/common.json`:

```json
  "backupStale": "Backups are not working. Last good backup: {date}. Tell the person who runs the server."
```

`messages/zh/common.json`:

```json
  "backupStale": "备份出现问题。上次成功备份：{date}。请告知负责服务器的人。"
```

- [ ] **Step 4: Write the component**

`src/components/ui/backup-notice.tsx`:

````tsx
import { getFormatter, getTranslations } from 'next-intl/server'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/

/** The time in a file of the backup service; null when it is missing, is no time, or lies more than an hour ahead. */
async function readTime(folder: string, name: string, now: number) {
  const text = await readFile(path.join(/* turbopackIgnore: true */ folder, name), 'utf8').catch(() => '')
  const line = text.trim()
  const time = TIME.test(line) ? Date.parse(line) : NaN
  return Number.isNaN(time) || time > now + HOUR ? null : time
}

async function readState(folder: string) {
  const now = Date.now()
  const [homeOk, cloudOk, homeVerified, cloudVerified, installed] = await Promise.all(
    ['home.ok', 'cloud.ok', 'home.verified', 'cloud.verified', 'installed'].map((name) => readTime(folder, name, now))
  )
  // A new or a restored server has two days to make its first backups and trials.
  const missingCounts = installed === null || now - installed > 2 * DAY
  const bad = (time: number | null, days: number) => (time === null ? missingCounts : now - time > days * DAY)

  return {
    stale: bad(homeOk, 3) || bad(cloudOk, 3) || bad(homeVerified, 40) || bad(cloudVerified, 40),
    lastGood: homeOk === null || cloudOk === null ? null : new Date(Math.min(homeOk, cloudOk)),
  }
}

/** Tells every user when the backups stopped working: the person who runs the server may not be looking. */
export async function BackupNotice() {
  const folder = process.env.BACKUP_STATE_DIR
  if (!folder) return null
  const { stale, lastGood } = await readState(folder)
  if (!stale) return null

  const t = await getTranslations('common')
  const format = await getFormatter()
  const date = lastGood ? format.dateTime(lastGood, { dateStyle: 'long', timeZone: process.env.TZ || 'UTC' }) : '–'
  return (
    <p
      role="status"
      className="mb-8 rounded-lg bg-amber-400/20 px-4 py-3 text-sm/6 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400"
    >
      {t('backupStale', { date })}
    </p>
  )
}
````

- [ ] **Step 5: Show it above every page**

In `src/app/(app)/layout.tsx`, add this import after the one of `AppShell`:

```tsx
import { BackupNotice } from '@/components/ui/backup-notice'
```

and this element inside `<AppShell …>`, directly before the line that renders the page:

```tsx
      <BackupNotice />
```

- [ ] **Step 6: Run the tests and the linters**

Run: `bash scripts/with-env.sh npx vitest run src/components/ui/backup-notice.test.ts src/i18n`, `npm run lint`, `npm run typecheck`
Expected: all pass. Then see that the build says nothing new: `DATABASE_URL=postgres://nowhere.invalid/treasury npm run build`.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui 'src/app/(app)/layout.tsx' messages
git commit -m "feat: tell every user when the backups stop working (#13)"
```

### Task 2: The containers and the backup scripts

**Files:**
- Create: `.dockerignore`
- Create: `ops/compose.yaml`
- Create: `ops/compose.sh`
- Create: `ops/lib.sh`
- Create: `ops/app.Dockerfile`
- Create: `ops/backup.Dockerfile`
- Create: `ops/settings.example`
- Create: `ops/tailscale/serve.json`
- Create: `ops/backup/lib.sh`
- Create: `ops/backup/run.sh`
- Create: `ops/backup/verify.sh`
- Create: `ops/backup/loop.sh`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: none
- Model: standard
- Produces, in `ops/lib.sh`, for the scripts of the later tasks: the variables `ops`, `checkout`, `settings_dir`, `settings`, `state_dir`, `project`; the functions `say`, `die`, `take_lock "$@"`, `compose`, `sql <database> <statement>`, `in_backup`, `in_restore`, `setting <name>`, `on_main`, `checkout_commit`, `write_running <commit>`, `read_mark` (sets `mark`), `write_mark <database> <commit>`, `remove_containers <service>`, `drop_new`, `prepare_new <commit> <command...>`, `swap <commit>`, `end_connections <database>`, `start_treasury`, `certificate_name`, `page_name`, `ask_place <home|cloud>` (sets `answer` and `newest`), `place_name`, `write_installed`.
- Produces, in the backup container's folder `/backup`: `run.sh <home|cloud> [<seconds since 1970>]`, `verify.sh <home|cloud>`, `loop.sh`, and `lib.sh <home|cloud> <what restic takes>`.
- Produces, in `ops/test.sh`: `now_doing`, `fail`, `same <found> <expected> <what>`, `expect <exit code> <text> <input> <command...>`. Later tasks put their parts before its last line.

- [ ] **Step 1: Write the failing test**

`ops/test.sh`:

````bash
#!/usr/bin/env bash
# Tries out installing, backing up, restoring and updating, in containers of its own and with invented data. It works on
# the commit the checkout is at, on any branch, and removes at its end what it made.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

tested=$checkout
tmp=$(mktemp -d)
export COMPOSE_PROJECT_NAME=treasury-ops-test-$$ XDG_CONFIG_HOME=$tmp/config XDG_STATE_HOME=$tmp/state
export OPS_NO_TAILSCALE=1 OPS_EXTRA_COMPOSE=$tmp/extra.yaml
unset TREASURY_COMMIT
postgres=$(sed -n 's/^ *image: \(postgres:.*\)/\1/p' "$ops/compose.yaml")

clean_up() {
  local code=$? filter=label=com.docker.compose.project=$COMPOSE_PROJECT_NAME
  trap - EXIT
  set +e
  [ "$code" -eq 0 ] || echo "test: FAILED while: $doing" >&2
  docker ps --all --quiet --filter "$filter" | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
  docker volume ls --quiet --filter "$filter" | xargs --no-run-if-empty docker volume rm >/dev/null
  docker network ls --quiet --filter "$filter" | xargs --no-run-if-empty docker network rm >/dev/null
  docker image ls --format '{{.Repository}}:{{.Tag}}' --filter "reference=$COMPOSE_PROJECT_NAME-*" |
    xargs --no-run-if-empty docker image rm >/dev/null
  # restic ran as root in there.
  docker run --rm --volume "$tmp:/of-the-test" "$postgres" bash -c 'rm -rf /of-the-test/*' && rmdir "$tmp"
  exit "$code"
}
trap clean_up EXIT
# A signal ends the script through the same trap.
trap 'exit 1' INT TERM

now_doing() {
  doing=$*
  echo "== $doing"
}
fail() {
  echo "test: $*" >&2
  exit 1
}
same() { [ "$1" = "$2" ] || fail "$3: expected \"$2\", found \"$1\""; }

# expect <exit code> <text of its output> <input> <command...>
expect() {
  local code=0 wanted=$1 text=$2 input=$3
  shift 3
  printf '%b' "$input" | "$@" >"$tmp/output" 2>&1 || code=$?
  if [ "$code" -ne "$wanted" ] || ! grep --quiet --fixed-strings -- "$text" "$tmp/output"; then
    cat "$tmp/output" >&2
    fail "$* ended with $code; expected $wanted and the text: $text"
  fi
}

### The rules that need no container

now_doing 'the settings and the versions'
names='POSTGRES_PASSWORD SECRET_KEY RESTIC_PASSWORD TZ TS_AUTHKEY BACKUP_HOME BACKUP_CLOUD'
same "$(grep -v '^#' "$ops/settings.example" | tr '\n' ' ')" "$(printf '%s= ' $names)" 'the names in ops/settings.example'
same "$(sed -n 's/^FROM node:\([0-9]*\).*/\1/p' "$ops/app.Dockerfile")" "$(cut -d . -f 1 "$tested/.nvmrc")" 'the version of Node'
same "$(sed -n 's/^FROM \(postgres:.*\)/\1/p' "$ops/backup.Dockerfile")" "$postgres" 'the version of Postgres for backups'
same "$(sed -n 's/^ *image: \(postgres:.*\)/\1/p' "$tested/compose.yaml")" "${postgres%%.*}" 'the version of Postgres in development'

now_doing 'when a backup is due'
(
  . "$ops/backup/lib.sh"
  # due <time zone> <last backup> <now>, both in that time zone; prints yes or no
  due() {
    export TZ=$1
    date --utc --date="@$(date --date="$2" +%s)" +%Y-%m-%dT%H:%M:%SZ >"$tmp/time"
    if backup_due "$tmp/time" "$(date --date="$3" +%s)"; then echo yes; else echo no; fi
  }
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-11 01:59')" no 'one at night'
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-11 02:00')" yes 'two at night'
  same "$(due Asia/Jakarta '2026-03-11 02:05' '2026-03-11 23:00')" no 'the evening after a backup'
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-12 01:00')" yes 'after a day off'
  same "$(due Australia/Sydney '2026-10-03 02:30' '2026-10-04 01:59')" no 'before the hour that does not exist'
  same "$(due Australia/Sydney '2026-10-03 02:30' '2026-10-04 03:00')" yes 'after the hour that does not exist'
  same "$(due Asia/Jakarta '2027-03-11 02:05' '2026-03-11 01:00')" yes 'a time a year ahead'
  echo 'no time' >"$tmp/time"
  backup_due "$tmp/time" "$(date +%s)" || fail 'a file that holds no time does not count as missing'
  backup_due "$tmp/missing" "$(date +%s)" || fail 'a missing file does not count as missing'
)

now_doing 'what Tailscale says about itself'
signed_in=$'{\n  "BackendState": "Running",\n  "CertDomains": [\n    "treasury.example.ts.net"\n  ]\n}'
same "$(certificate_name <<<"$signed_in")" treasury.example.ts.net 'the name of the page'
same "$(certificate_name <<<"${signed_in/Running/NeedsLogin}")" '' 'the name of the page before the sign-in'
same "$(certificate_name <<<$'{\n  "BackendState": "Running",\n  "CertDomains": null\n}')" '' 'without certificates'

now_doing 'the lock while an interrupted script cleans up'
cat >"$tmp/slow.sh" <<'EOT'
. "$1"
take_lock "$@"
trap 'touch "$2/cleaning"; sleep 5' EXIT
touch "$2/started"
sleep 60
EOT
setsid bash "$tmp/slow.sh" "$ops/lib.sh" "$tmp" &
slow=$!
until [ -e "$tmp/started" ]; do sleep 0.1; done
# As when the connection of the terminal is closed: every process of the script gets the signal.
kill -HUP -- "-$slow"
until [ -e "$tmp/cleaning" ]; do sleep 0.1; done
! flock --nonblock "$XDG_STATE_HOME/treasury/lock" true || fail 'the lock is free before the script has ended'
wait "$slow" || true
flock --nonblock "$XDG_STATE_HOME/treasury/lock" true || fail 'the lock is still held'

echo 'test: everything works'
````

- [ ] **Step 2: Run it and see it fail**

Run: `bash ops/test.sh`
Expected: FAIL, because `ops/lib.sh` is not there. Then write Step 3's files, but `backup_due` in `ops/backup/lib.sh` as `backup_due() { return 1; }`, commit nothing, run it again, and see `test: two at night: expected "yes", found "no"`. Then write the real one.

- [ ] **Step 3: Write the files**

`.dockerignore`:

````text
# What .gitignore names, and what no image needs.
.git
.worktrees
.pitcall
NewMF261*
node_modules
.next
next-env.d.ts
**/*.tsbuildinfo
.env
.env.*
!.env.example
playwright-report
test-results
coverage
````

`ops/app.Dockerfile`:

````dockerfile
# The app. The version of Node is that of .nvmrc.
FROM node:26.15.1-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build must need no database: the address names no real server.
RUN DATABASE_URL=postgres://nowhere.invalid/treasury npm run build \
  && mkdir -p /data/files \
  && chown -R node:node .next /data/files
ENV NODE_ENV=production
USER node
CMD ["node_modules/.bin/next", "start", "--port", "3000"]
````

`ops/backup.Dockerfile`:

````dockerfile
# Backups and restores: the tools of the database's own version, ssh, restic and rclone.
FROM restic/restic:0.20.0 AS restic
FROM rclone/rclone:1.76.1 AS rclone
FROM postgres:19.0
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates openssh-client \
  && rm -rf /var/lib/apt/lists/*
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
# 1000 is the user `node` of the app's image: a new volume takes its owner from the image that mounts it first.
RUN mkdir -p /data/files && chown 1000:1000 /data/files
WORKDIR /backup
COPY ops/backup ./
# The image's own entrypoint is for a database server.
ENTRYPOINT []
CMD ["bash", "loop.sh"]
````

`ops/compose.yaml`:

````yaml
# Treasury at home. Run it through ops/compose.sh, which brings the settings and the version. No port is published.
name: treasury-prod

x-app: &app
  image: ${COMPOSE_PROJECT_NAME}-app:${TREASURY_COMMIT}
  # Only the scripts build. A start never does: it would give the checkout's code the name of another version.
  pull_policy: never
  build:
    context: ..
    dockerfile: ops/app.Dockerfile
  healthcheck:
    test:
      - CMD
      - node
      - -e
      - "fetch('http://127.0.0.1:3000/', { redirect: 'manual' }).then((r) => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))"
    interval: 10s
    timeout: 10s
    retries: 6
    start_period: 2m

x-app-environment: &app-environment
  SECRET_KEY: ${SECRET_KEY}
  TZ: ${TZ}
  FILES_DIR: /data/files
  BACKUP_STATE_DIR: /data/backup-state

x-backup: &backup
  image: ${COMPOSE_PROJECT_NAME}-backup:${TREASURY_COMMIT}
  pull_policy: never
  build:
    context: ..
    dockerfile: ops/backup.Dockerfile
  # restic knows by this name which of the locks at a place are its own.
  hostname: treasury-backup
  user: root
  init: true
  # The Postgres image asks for SIGINT, which bash does not hear while it waits for a command.
  stop_signal: SIGTERM
  environment:
    TZ: ${TZ}
    PGHOST: db
    PGUSER: postgres
    PGPASSWORD: ${POSTGRES_PASSWORD}
    PGOPTIONS: --client-min-messages=warning
    RESTIC_PASSWORD: ${RESTIC_PASSWORD}
    RCLONE_CONFIG: /settings/rclone.conf
    BACKUP_HOME: ${BACKUP_HOME}
    BACKUP_CLOUD: ${BACKUP_CLOUD}
  # The Postgres image asks for a volume here, which a container without a server does not need.
  tmpfs: /var/lib/postgresql

services:
  db:
    image: postgres:19.0
    restart: unless-stopped
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: treasury
    volumes:
      - db:/var/lib/postgresql
    healthcheck:
      # Over TCP: the server that prepares a new volume listens on its socket only.
      test: ['CMD', 'pg_isready', '--host=127.0.0.1', '--username=postgres']
      interval: 5s
      timeout: 5s
      retries: 24

  app:
    <<: *app
    restart: unless-stopped
    environment:
      <<: *app-environment
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/treasury
    volumes:
      - files:/data/files
      - backup-state:/data/backup-state:ro

  # Tries a version on the database that is being prepared. No user can reach it.
  app-check:
    <<: *app
    profiles: [check]
    restart: 'no'
    environment:
      <<: *app-environment
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/treasury_new
    volumes:
      - files:/data/files:ro
      - backup-state:/data/backup-state:ro

  # The only one on the private network. Its web server passes requests to the app and says who sent them.
  tailscale:
    image: tailscale/tailscale:v1.106.6
    restart: unless-stopped
    hostname: treasury
    environment:
      TS_HOSTNAME: treasury
      TS_AUTHKEY: ${TS_AUTHKEY}
      TS_AUTH_ONCE: 'true'
      TS_STATE_DIR: /var/lib/tailscale
      TS_SERVE_CONFIG: /config/serve.json
    volumes:
      - tailscale:/var/lib/tailscale
      # The whole folder: Tailscale does not notice a change of a file that is mounted alone.
      - ./tailscale:/config:ro

  backup:
    <<: *backup
    restart: unless-stopped
    volumes:
      - files:/data/files:ro
      - backup-state:/data/backup-state
      - work:/work
      - ${OPS_SETTINGS_DIR}/backup:/settings

  # Used by ops/restore.sh only.
  restore:
    <<: *backup
    profiles: [restore]
    restart: 'no'
    volumes:
      - files:/data/files
      - backup-state:/data/backup-state
      - work:/work
      - ${OPS_SETTINGS_DIR}/backup:/settings

volumes:
  db:
  files:
  backup-state:
  work:
  tailscale:
````

`ops/tailscale/serve.json`:

````json
{
  "TCP": { "443": { "HTTPS": true } },
  "Web": { "${TS_CERT_DOMAIN}:443": { "Handlers": { "/": { "Proxy": "http://app:3000" } } } }
}
````

`ops/settings.example`:

````text
# The settings of the server. ops/install.sh copies this file to ~/.config/treasury/prod/settings.env; fill it in there.
# The database's password. ops/install.sh fills it in.
POSTGRES_PASSWORD=
# Protects every authenticator key. ops/install.sh fills it in. Keep it on paper too: without it nobody can sign in.
SECRET_KEY=
# The backups' password. ops/install.sh fills it in. Keep it on paper too: without it no backup can be read.
RESTIC_PASSWORD=
# The server's time zone by its full name, such as Asia/Jakarta.
TZ=
# A key from Tailscale for one device with the tag tag:treasury.
TS_AUTHKEY=
# The second machine at home: sftp:<user>@<machine>:<folder>
BACKUP_HOME=
# The cloud: rclone:<name>:<folder>, with the name that rclone.conf gives it.
BACKUP_CLOUD=
````

`ops/compose.sh`:

````bash
#!/usr/bin/env bash
# Runs Docker Compose for treasury at home: ops/compose.sh <what Docker Compose takes>.
# TREASURY_COMMIT in the environment asks for another version than the running one.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ -f "$settings" ] || die "there is no $settings; ops/install.sh makes it"
if [ -z "${TREASURY_COMMIT:-}" ] && [ -f "$state_dir/running.env" ]; then
  . "$state_dir/running.env"
fi
[ -n "${TREASURY_COMMIT:-}" ] || die 'no version is known to run; ops/update.sh finds it out'

# Docker Compose prefers its environment to the settings file, so none of their names may be in it.
while IFS= read -r line; do
  [[ $line =~ ^([A-Za-z_][A-Za-z0-9_]*)= ]] && unset "${BASH_REMATCH[1]}"
done < <(cat "$ops/settings.example" "$settings")

files=(--file "$ops/compose.yaml")
[ -z "${OPS_EXTRA_COMPOSE:-}" ] || files+=(--file "$OPS_EXTRA_COMPOSE")

export TREASURY_COMMIT OPS_SETTINGS_DIR=$settings_dir
# Otherwise every build puts its time into the image, and installing again would replace containers that did not change.
export BUILDX_NO_DEFAULT_ATTESTATIONS=1
exec docker compose --env-file "$settings" "${files[@]}" "$@"
````

`ops/lib.sh`:

````bash
# What the scripts in this folder share. It is sourced, not run.
shopt -s inherit_errexit

ops=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
checkout=$(dirname "$ops")
settings_dir=${XDG_CONFIG_HOME:-$HOME/.config}/treasury/prod
settings=$settings_dir/settings.env
state_dir=${XDG_STATE_HOME:-$HOME/.local/state}/treasury
project=${COMPOSE_PROJECT_NAME:-treasury-prod}

# Nobody may be there to read it any more, and that must not end the script.
say() { echo "$(basename "$0" .sh): $*" || true; }
die() {
  say "$@" >&2
  exit 1
}

# take_lock "$@": starts the script again under a lock, so only one of them runs at a time. `flock` holds the lock until
# the script has ended, in whatever way; with --close nothing that the script started keeps holding it. Ctrl-C and a closed
# connection reach flock as well, so it ignores them: the script then cleans up, and the lock has to last until that is done.
take_lock() {
  if [ -n "${OPS_LOCKED:-}" ]; then
    unset OPS_LOCKED
    return
  fi
  mkdir -p "$state_dir"
  local code=0
  trap '' INT TERM HUP
  OPS_LOCKED=1 flock --nonblock --close --conflict-exit-code 75 "$state_dir/lock" \
    env --default-signal=INT,TERM,HUP bash "$0" "$@" || code=$?
  [ "$code" -ne 75 ] || die 'install.sh, update.sh or restore.sh is running already'
  exit "$code"
}

# From here on the script goes on to its end, also after Ctrl-C or when the connection is lost: stopping halfway would leave
# treasury stopped. Docker listens to Ctrl-C even when it is told not to, so it also runs apart from the terminal.
apart=()
go_on_to_the_end() {
  trap '' INT TERM HUP PIPE
  apart=(setsid --wait)
}

# Never reads the script's own input: that holds the answers the owner types.
compose() { "${apart[@]}" bash "$ops/compose.sh" "$@" </dev/null; }

# sql <database> <statement>
sql() {
  compose exec -T --env PGOPTIONS=--client-min-messages=warning db \
    psql --username=postgres --dbname="$1" --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --command="$2"
}

# in_backup <command...>: runs it in a container of its own from the backup image, in the folder of the backup scripts.
in_backup() { compose --progress quiet run --rm --no-deps -T backup "$@"; }
in_restore() { compose --progress quiet run --rm --no-deps -T restore "$@"; }

# setting <name>: its value in settings.env, or nothing
setting() {
  local value
  value=$(sed -n "s/^$1=//p" "$settings" | tail -n 1)
  value=${value%$'\r'}
  if [[ $value =~ ^\"(.*)\"$ || $value =~ ^\'(.*)\'$ ]]; then value=${BASH_REMATCH[1]}; fi
  echo "$value"
}

on_main() { [ "$(git -C "$checkout" symbolic-ref --quiet --short HEAD)" = main ]; }
checkout_commit() { git -C "$checkout" rev-parse HEAD; }

write_running() {
  mkdir -p "$state_dir"
  # Beside it first: on a full disk the old one has to stay whole, or no container can be started.
  echo "TREASURY_COMMIT=$1" >"$state_dir/running.env.new" &&
    mv --force "$state_dir/running.env.new" "$state_dir/running.env"
}

# The mark: the comment on the database `treasury` names the commit it was installed or updated to. It moves with the
# database and is lost with it. Sets `mark`, which is empty when there is none.
read_mark() {
  local comment
  TREASURY_COMMIT=$(checkout_commit) compose --progress quiet up --detach --wait --wait-timeout 120 db
  comment=$(TREASURY_COMMIT=$(checkout_commit) sql postgres \
    "select shobj_description(oid, 'pg_database') from pg_database where datname = 'treasury'")
  mark=
  if [[ $comment =~ ^installed\ ([0-9a-f]{40})$ ]]; then mark=${BASH_REMATCH[1]}; fi
  write_running "${mark:-$(checkout_commit)}"
}

write_mark() { sql postgres "comment on database $1 is 'installed $2'"; }

# remove_containers <service>: those that `run` made and that are still there, because a script was killed
remove_containers() {
  "${apart[@]}" docker ps --all --quiet --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$1" | xargs --no-run-if-empty "${apart[@]}" docker rm --force >/dev/null
}

# Removes what a preparation left behind: the containers that work on treasury_new, then treasury_new.
drop_new() {
  remove_containers app-check
  sql postgres 'drop database if exists treasury_new with (force)'
}

# prepare_new <commit> <command...>: makes treasury_new, fills it with the command, brings it to the version of the commit
# and tries that version on it. The running database is not touched.
prepare_new() {
  local -x TREASURY_COMMIT=$1
  shift
  drop_new
  "$@"
  compose --progress quiet run --rm --no-deps -T app-check node scripts/migrate.mjs
  write_mark treasury_new "$TREASURY_COMMIT"
  if ! compose --progress quiet up --detach --wait --wait-timeout 120 app-check; then
    compose logs --no-log-prefix --tail 50 app-check >&2
    say 'the version that was tried does not work; its last messages are above' >&2
    return 1
  fi
  compose --progress quiet rm --stop --force app-check
}

# swap <commit>: treasury_new becomes treasury, and treasury becomes treasury_before, in one step.
swap() {
  go_on_to_the_end
  end_connections treasury
  end_connections treasury_new
  sql postgres 'drop database if exists treasury_before with (force)'
  sql postgres 'begin; alter database treasury rename to treasury_before; alter database treasury_new rename to treasury; commit'
  write_running "$1"
}

end_connections() {
  sql postgres "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$1'" >/dev/null
}

# Starts everything, or makes it anew where the version or a setting changed, and waits until it works.
start_treasury() {
  local services=() failed=
  [ -z "${OPS_NO_TAILSCALE:-}" ] || services=(db app backup)
  compose --progress quiet up --detach "${services[@]}" || failed=1
  if ! compose --progress quiet up --detach --no-recreate --wait --wait-timeout 120 app; then
    say 'the app does not answer. Look at: ops/compose.sh logs app' >&2
    failed=1
  fi
  if [ -z "${OPS_NO_TAILSCALE:-}" ] && ! wait_for_tailscale; then
    say 'Tailscale is not signed in, or HTTPS certificates are not switched on in its console.' \
      'Look at: ops/compose.sh logs tailscale' >&2
    failed=1
  fi
  [ -z "$failed" ]
}

# certificate_name: reads `tailscale status --json` and prints the name of the page, or nothing before there is one
certificate_name() {
  sed -n '/"BackendState": "Running"/,$ { /"CertDomains": \[$/ { n; s/[ ",]//gp } }'
}

page_name() { compose exec -T tailscale tailscale status --json 2>/dev/null | certificate_name; }

wait_for_tailscale() {
  local end=$((SECONDS + 120))
  until [ -n "$(page_name || true)" ]; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 2
  done
}

# ask_place <home|cloud>: sets `answer` to some, none, no-repository, wrong-password or no-answer, and `newest` to the
# time of the newest backup there. It changes nothing at the place, and a lock there does not stop it.
ask_place() {
  local code=0 found messages
  newest=
  messages=$(mktemp)
  found=$(in_backup bash lib.sh "$1" snapshots --no-lock --json --host treasury 2>"$messages") || code=$?
  case $code in
    0)
      newest=$(grep -oE '"time":"[^"]+"' <<<"$found" | cut -d '"' -f 4 | sort | tail -n 1) || true
      if [ -n "$newest" ]; then answer=some; else answer=none; fi
      ;;
    10) answer=no-repository ;;
    12) answer=wrong-password ;;
    *)
      answer=no-answer
      cat "$messages" >&2
      ;;
  esac
  rm "$messages"
}

place_name() { if [ "$1" = home ]; then echo 'the second machine (BACKUP_HOME)'; else echo 'the cloud (BACKUP_CLOUD)'; fi; }

# Tells the notice on the page since when backups can be expected.
write_installed() { in_backup bash -c '. ./lib.sh; [ -e "$state/installed" ] || write_time "$state/installed"'; }
````

`ops/backup/lib.sh`:

````bash
# What the backup scripts share. They run in the backup container, in this folder.
# Called as a program it runs restic at one place: bash lib.sh <home|cloud> <what restic takes>

state=/data/backup-state

# restic_at <home|cloud> <what restic takes>: the one way restic is called. A place that does not answer is given up.
restic_at() {
  local address limit code=0
  case ${1:-} in
    home) address=$BACKUP_HOME ;;
    cloud) address=$BACKUP_CLOUD ;;
    *)
      echo 'name the place: home or cloud' >&2
      return 2
      ;;
  esac
  shift
  case ${1:-} in
    snapshots | unlock) limit=5m ;;
    *) limit=12h ;;
  esac
  # BatchMode: ssh asks nothing. 30 seconds for a connection, two minutes for one that falls silent.
  local ssh='-i /settings/id_ed25519 -oIdentitiesOnly=yes -oUserKnownHostsFile=/settings/known_hosts -oBatchMode=yes'
  ssh+=' -oConnectTimeout=30 -oServerAliveInterval=30 -oServerAliveCountMax=4'
  timeout --kill-after=30s "$limit" restic --repo "$address" --option "sftp.args=$ssh" "$@" || code=$?
  # rclone writes its renewed permission into its file, as root. The owner must be able to copy it.
  chown --reference=/settings /settings/* || true
  return "$code"
}

# take_turn: one backup or trial at a time, whoever started it
take_turn() {
  exec 9>/work/lock
  flock 9
}

# write_time <file>: the time, which is there whole or not at all
write_time() {
  date -u +%Y-%m-%dT%H:%M:%SZ >"$1.new"
  mv "$1.new" "$1"
}

# read_time <file> <now>: the seconds of a time file. Fails when it is missing, is no time, or lies over an hour ahead.
read_time() {
  local line seconds
  line=$(cat "$1" 2>/dev/null) || return 1
  [[ $line =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] || return 1
  seconds=$(date --date="$line" +%s 2>/dev/null) || return 1
  [ "$seconds" -le $(($2 + 3600)) ] || return 1
  echo "$seconds"
}

# backup_due <file> <now>: none yet, older than 26 hours, or of an earlier day once the clock in TZ shows two
backup_due() {
  local made
  made=$(read_time "$1" "$2") || return 0
  [ $(($2 - made)) -le $((26 * 3600)) ] || return 0
  [ "$(date --date="@$made" +%Y%m%d)" -lt "$(date --date="@$2" +%Y%m%d)" ] && [ "$(date --date="@$2" +%-H)" -ge 2 ]
}

# trial_due <file> <now>: none yet, or older than 30 days
trial_due() {
  local made
  made=$(read_time "$1" "$2") || return 0
  [ $(($2 - made)) -gt $((30 * 24 * 3600)) ]
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  restic_at "$@"
fi
````

`ops/backup/run.sh`:

````bash
#!/usr/bin/env bash
# One backup to one place: run.sh <home|cloud> [<seconds>]
# With <seconds>, a time since 1970, it makes none when the place got a good one since then.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

place=${1:-}
[[ $place =~ ^(home|cloud)$ ]] || {
  echo 'usage: run.sh <home|cloud> [<seconds>]' >&2
  exit 2
}
fail() {
  echo "backup to $place: $*" >&2
  exit 1
}

take_turn
if [ -n "${2:-}" ] && made=$(read_time "$state/$place.ok" "$(date +%s)") && [ "$made" -ge "$2" ]; then
  echo "backup to $place: there is one from just now"
  exit
fi

trap 'rm -f /work/treasury.dump' EXIT
# The database first: a file is stored before the database names it, so every file it names is still to be read.
pg_dump --format=custom --compress=0 --file=/work/treasury.dump treasury || fail 'the database could not be written out'
# Removes only the locks of runs that stopped halfway.
restic_at "$place" unlock || fail 'the place does not answer'
restic_at "$place" backup --host treasury /work/treasury.dump /data/files || fail 'restic could not finish'
write_time "$state/$place.ok"
echo "backup to $place: done"
restic_at "$place" forget --host treasury --keep-within 30d --keep-daily 30 --keep-monthly 12 --keep-yearly unlimited \
  --prune || echo "backup to $place: the backup is good, but old ones could not be removed" >&2
````

`ops/backup/verify.sh`:

````bash
#!/usr/bin/env bash
# One trial restore from one place: verify.sh <home|cloud>
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

place=${1:-}
[[ $place =~ ^(home|cloud)$ ]] || {
  echo 'usage: verify.sh <home|cloud>' >&2
  exit 2
}
fail() {
  echo "trial restore from $place: $*" >&2
  exit 1
}
clear_trial() {
  rm -rf /work/verify
  psql --dbname=postgres --quiet --command='drop database if exists treasury_verify with (force)'
}

take_turn
trap 'clear_trial || true' EXIT
clear_trial || fail 'the database does not answer'
restic_at "$place" unlock || fail 'the place does not answer'
restic_at "$place" restore latest:/work --host treasury --target /work/verify || fail 'the backup could not be read'
createdb treasury_verify || fail 'no database could be made'
pg_restore --exit-on-error --dbname=treasury_verify /work/verify/treasury.dump || fail 'the database could not be loaded'
psql --dbname=treasury_verify --quiet --tuples-only --command='select count(*) from schema_migrations' >/dev/null ||
  fail 'the database holds no treasury'
restic_at "$place" check --read-data-subset=5% || fail 'the place is damaged'
write_time "$state/$place.verified"
echo "trial restore from $place: done"
````

`ops/backup/loop.sh`:

````bash
#!/usr/bin/env bash
# Looks every hour whether a backup or a trial restore is due. A failure at one place does not stop the other.
set -uo pipefail
cd "$(dirname "$0")" || exit
. ./lib.sh

while true; do
  for place in home cloud; do
    now=$(date +%s)
    if backup_due "$state/$place.ok" "$now"; then
      # With the time: install.sh, or somebody by hand, may be making the same backup while this one waits for its turn.
      bash run.sh "$place" "$now" || echo "backup to $place: failed, and tried again in an hour" >&2
    fi
    if trial_due "$state/$place.verified" "$(date +%s)"; then
      bash verify.sh "$place" || echo "trial restore from $place: failed, and tried again in an hour" >&2
    fi
  done
  sleep 3600
done
````

Then `chmod +x ops/compose.sh ops/test.sh`. The other files are read by `bash` or by Docker and need no such bit.

- [ ] **Step 4: Run the test**

Run: `bash ops/test.sh`
Expected: `test: everything works` after three `==` lines.

- [ ] **Step 5: See that both images can be built and that the backup scripts load**

```bash
docker build --quiet --file ops/app.Dockerfile --tag treasury-ops-try-app .
docker build --quiet --file ops/backup.Dockerfile --tag treasury-ops-try-backup .
docker run --rm treasury-ops-try-backup bash -c 'restic version && rclone version | head -n 1 && ssh -V && for f in *.sh; do bash -n "$f"; done && stat --format "%u" /data/files'
docker run --rm treasury-ops-try-app sh -c 'id -un; node --version; ls db/migrations; test ! -e .git'
docker image rm treasury-ops-try-app treasury-ops-try-backup
```

Expected: `restic 0.20.0`, `rclone v1.76.1`, an OpenSSH version, `1000`; then `node`, `v26.15.1`, `README.md`. A build can take ten minutes on this machine: run it in the background.

- [ ] **Step 6: Format and commit**

Run: `npm ci` (once, in a fresh worktree), then `npx prettier --check .`
Expected: `All matched files use Prettier code style!`

```bash
git add .dockerignore ops
git commit -m "feat: the containers of treasury at home and its backup scripts (#13)"
```

### Task 3: Installing

**Files:**
- Create: `ops/install.sh`
- Modify: `ops/compose.sh`
- Modify: `.github/workflows/ci.yml`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: 2
- Model: standard
- Consumes: from Task 2 the functions of `ops/lib.sh` (`take_lock`, `compose`, `sql`, `in_backup`, `setting`, `on_main`, `checkout_commit`, `read_mark`, `write_mark`, `start_treasury`, `page_name`, `ask_place`, `place_name`, `write_installed`), `run.sh <place> <seconds>` in the backup container, and `expect`, `same`, `now_doing`, `fail` of `ops/test.sh`.
- Produces: `ops/install.sh`, which ends with 0 when treasury runs, and with 0 and the text `run ops/restore.sh now` on a new server for an old treasury; in `ops/test.sh` the variables `installed`, `tmp` and the functions `containers`, `app_runs <commit>`, `the_mark`, `snapshots <place>`, `newest_snapshot <place>`, `backups_settle`, `the_row`, `the_file`.

- [ ] **Step 1: Extend the test**

In `ops/test.sh`, put this before the last line, `echo 'test: everything works'`:

````bash
### A server of its own

now_doing 'making the checkout'
git clone --quiet "$tested" "$tmp/newest"
git -C "$tmp/newest" checkout --quiet -B main "$(git -C "$tested" rev-parse HEAD)"
git clone --quiet --branch main "$tmp/newest" "$tmp/checkout"
cd "$tmp/checkout"
. ops/lib.sh
mkdir "$tmp/home" "$tmp/cloud"
cat >"$OPS_EXTRA_COMPOSE" <<EOT
services:
  backup:
    volumes: &places
      - $tmp/home:/places/home
      - $tmp/cloud:/places/cloud
  restore:
    volumes: *places
  # Takes every connection and never says a word.
  silent:
    image: \${COMPOSE_PROJECT_NAME}-app:\${TREASURY_COMMIT}
    pull_policy: never
    profiles: [silent]
    user: root
    command: [node, -e, "require('node:net').createServer(() => {}).listen(22)"]
EOT

# fill_in <time zone> <address of the cloud>: what the owner does by hand
fill_in() {
  sed --in-place -e "s|^TZ=.*|TZ=$1|" -e 's|^TS_AUTHKEY=.*|TS_AUTHKEY=invented|' \
    -e 's|^BACKUP_HOME=.*|BACKUP_HOME=/places/home|' -e "s|^BACKUP_CLOUD=.*|BACKUP_CLOUD=$2|" "$settings"
  touch "$settings_dir/backup/known_hosts"
  # rclone's name for a folder: so the cloud's place is reached the way Google's is.
  printf '[cloud]\ntype = local\n' >"$settings_dir/backup/rclone.conf"
}
# containers [<service>]: the ids of those that run
containers() {
  docker ps --quiet --no-trunc --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" \
    --filter "label=com.docker.compose.service${1:+=$1}" | sort
}
app_health() { docker inspect --format '{{.State.Health.Status}} {{.Config.Image}}' "$(containers app)"; }
app_runs() { same "$(app_health)" "healthy $COMPOSE_PROJECT_NAME-app:$1" 'the app'; }
the_mark() { sql postgres "select shobj_description(oid, 'pg_database') from pg_database where datname = 'treasury'"; }
snapshots() { in_backup bash lib.sh "$1" snapshots --no-lock --json --host treasury | grep -oE '"id":"[0-9a-f]+"' | cut -d '"' -f 4; }
newest_snapshot() { snapshots "$1" | tail -n 1; }
# Waits until the backup service has made the backups and trials that were due when it started.
backups_settle() {
  local end=$((SECONDS + 600))
  until compose exec -T backup bash -c 'cd /data/backup-state && ls home.ok cloud.ok home.verified cloud.verified' >/dev/null 2>&1; do
    [ "$SECONDS" -lt "$end" ] || {
      compose logs backup >&2
      fail 'the backup service did not finish its first round'
    }
    sleep 2
  done
}
the_row() { sql treasury 'select what from invented'; }
the_file() { compose exec -T app stat --format '%U %s' /data/files/invented; }

now_doing 'the first run, the lock and the configuration'
expect 1 'still missing' '' ops/install.sh
expect 1 'is running already' '' flock "$state_dir/lock" ops/install.sh
fill_in Asia/Jakarta rclone:cloud:/places/cloud
TZ=Europe/London TREASURY_COMMIT=$(checkout_commit) compose --profile '*' config >"$tmp/config.yaml"
grep --quiet tailscale "$tmp/config.yaml" || fail 'the configuration is not whole'
same "$(sed -n 's/^ *TZ: //p' "$tmp/config.yaml" | sort --unique)" Asia/Jakarta 'the time zone, which another one in the environment must not replace'
! grep --extended-regexp 'ports:|published|network_mode' "$tmp/config.yaml" || fail 'a port is published'
(
  # The name the real one has, which no other step of this test uses.
  unset COMPOSE_PROJECT_NAME
  same "$(TREASURY_COMMIT=1 compose config --images | grep app)" treasury-prod-app:1 "the name of the app's image"
)

now_doing 'installing with a time zone that does not exist'
fill_in Asia/Jakata rclone:cloud:/places/cloud
expect 1 'knows no time zone' '' ops/install.sh

now_doing 'installing again without the settings, before treasury was installed'
first_key=$(setting SECRET_KEY)
mv "$settings_dir" "$tmp/first-settings"
expect 1 'still missing' '' ops/install.sh
[ -n "$(setting SECRET_KEY)" ] && [ "$(setting SECRET_KEY)" != "$first_key" ] || fail 'the settings are not new ones'

now_doing 'installing with settings written by hand'
mv "$settings" "$tmp/whole.env"
printf 'RESTIC_PASSWORD=of-paper' >"$settings"
expect 1 'Docker does not answer' '' env DOCKER_HOST=unix:///nowhere.sock ops/install.sh
same "$(setting SECRET_KEY)" '' 'the key, while nobody knows whether treasury is installed'
same "$(setting RESTIC_PASSWORD)" of-paper 'the password that was there'
expect 1 'still missing' '' ops/install.sh
same "$(setting RESTIC_PASSWORD)" of-paper 'the password that was there'
[ -n "$(setting POSTGRES_PASSWORD)" ] && [ -n "$(setting SECRET_KEY)" ] || fail 'a setting without a value got none'
mv "$tmp/whole.env" "$settings"

now_doing 'installing while a place does not answer'
fill_in Asia/Jakarta rclone:nowhere:/backups
expect 1 'the cloud (BACKUP_CLOUD) does not answer' '' ops/install.sh
fill_in Asia/Jakarta rclone:cloud:/places/cloud
expect 1 'nothing was made there' 'no\n' ops/install.sh
same "$(find "$tmp/home" "$tmp/cloud" -type f)" '' 'what was made at the places'

now_doing 'installing'
expect 0 'copy the folder' 'new\nnew\n' ops/install.sh
installed=$(checkout_commit)
app_runs "$installed"
same "$(the_mark)" "installed $installed" 'the mark'
backups_settle
for place in home cloud; do same "$(snapshots "$place" | wc -l)" 1 "the first backups at $place"; done

now_doing 'installing again'
# Each on a line of its own, so that a failure shows which one changed, and of the settings only a checksum.
all_of_it() {
  sha256sum <"$settings"
  for service in db app backup; do echo "$service $(containers "$service")"; done
  snapshots home
  snapshots cloud
}
before=$(all_of_it)
expect 0 'copy the folder' '' ops/install.sh
same "$(all_of_it)" "$before" 'what is installed'

now_doing 'a backup to each place and a trial of it'
sql treasury "create table invented (what text); insert into invented values ('first')"
compose exec -T app sh -c 'echo invented >/data/files/invented'
compose exec -T backup bash -c 'rm /data/backup-state/*.ok /data/backup-state/*.verified'
for place in home cloud; do
  compose exec -T backup bash run.sh "$place"
  compose exec -T backup bash verify.sh "$place"
done
same "$(compose exec -T backup bash -c 'cd /data/backup-state && echo *')" \
  'cloud.ok cloud.verified home.ok home.verified installed' 'the state files'
same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'

now_doing 'a backup to a machine that never says a word'
compose --progress quiet up --detach silent
start=$SECONDS
expect 1 'does not answer' '' bash ops/compose.sh exec -T --env BACKUP_HOME=sftp:nobody@silent:/backups backup bash run.sh home
[ $((SECONDS - start)) -lt 120 ] || fail "it took $((SECONDS - start)) seconds"
compose --progress quiet rm --stop --force silent
````

- [ ] **Step 2: Run it against a stub and see it fail**

Write `ops/install.sh` as a stub, `#!/usr/bin/env bash` and `exit 1`, with `chmod +x`. Commit both (`test: installing and backing up (#13)`) and run `bash ops/test.sh`.
Expected: FAIL while `the first run, the lock and the configuration`, with `ended with 1; expected 1 and the text: still missing`.

- [ ] **Step 3: Write `ops/install.sh`** and `chmod +x` it

`ops/install.sh`:

````bash
#!/usr/bin/env bash
# Installs treasury on this server, or goes on where an earlier run stopped. Run it as often as needed.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

# fill <name>: gives an empty setting a random value. A value that is there is never replaced.
fill() {
  local value
  [ -z "$(setting "$1")" ] || return 0
  value=$(openssl rand -hex 32)
  if grep -q "^$1=" "$settings"; then
    # As a script and not as an argument, which every user of the server could read.
    sed --in-place --file=<(printf 's/^%s=.*/%s=%s/\n' "$1" "$1" "$value") "$settings"
  else
    # In a file written by hand the last line may have no end, and this would become a part of its value.
    [ -z "$(tail --bytes=1 "$settings")" ] || echo >>"$settings"
    printf '%s=%s\n' "$1" "$value" >>"$settings"
  fi
}

make_settings() {
  local volume lost=()
  umask 077
  mkdir -p "$settings_dir/backup"
  chmod 700 "$settings_dir"
  [ -f "$settings" ] || cp "$ops/settings.example" "$settings"
  chmod 600 "$settings"
  [ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -C treasury-backup -f "$key"
  fill POSTGRES_PASSWORD

  [ -n "$(setting SECRET_KEY)" ] || lost+=(SECRET_KEY)
  [ -n "$(setting RESTIC_PASSWORD)" ] || lost+=(RESTIC_PASSWORD)
  [ ${#lost[@]} -gt 0 ] || return 0
  # New values would shut every user and every backup of an installed treasury out.
  volume=$(docker volume ls --quiet --filter "name=^${project}_db$") || die 'Docker does not answer'
  if [ -n "$volume" ]; then
    read_mark
    [ -z "$mark" ] || die "treasury is installed here, but its settings lack ${lost[*]}." \
      "Put the copy of $settings_dir back, or the values from paper into $settings"
  fi
  fill SECRET_KEY
  fill RESTIC_PASSWORD
}

need_settings() {
  local name missing=()
  for name in TZ TS_AUTHKEY BACKUP_HOME BACKUP_CLOUD; do
    [ -n "$(setting "$name")" ] || missing+=("$name in $settings")
  done
  for name in known_hosts rclone.conf; do
    [ -f "$settings_dir/backup/$name" ] || missing+=("the file $settings_dir/backup/$name")
  done
  [ ${#missing[@]} -gt 0 ] || return 0
  say 'still missing:' >&2
  printf '  %s\n' "${missing[@]}" >&2
  echo 'docs/operations.md tells how to get each. The second machine has to know this public key:' >&2
  ssh-keygen -y -f "$key" >&2
  exit 1
}

need_time_zone() {
  local known
  known=$(sql postgres "select count(*) from pg_timezone_names where name = '$(setting TZ | sed "s/'/''/g")'")
  [ "$known" = 1 ] || die "Postgres knows no time zone by the name that TZ has in $settings"
}

main() {
  local began head key=$settings_dir/backup/id_ed25519 place failed=()
  local -A answers
  began=$(date +%s)
  on_main || die 'the checkout is not on the branch main'
  head=$(checkout_commit)

  make_settings
  need_settings
  read_mark
  need_time_zone
  [ -z "$mark" ] || [ "$mark" = "$head" ] ||
    die "treasury is installed at $mark and the checkout is at $head: that is an update, run ops/update.sh"
  say 'building the images'
  compose build app backup
  # No password is asked inside the container, so this also works when the one in the settings was made anew.
  compose exec -T db sh -c \
    'echo "alter user postgres password :'"'new'"'" | psql --username=postgres --quiet --set=ON_ERROR_STOP=1 --set=new="$POSTGRES_PASSWORD"'

  for place in home cloud; do
    # Nothing of treasury runs here yet, so a lock can only be that of a server that is gone.
    [ -n "$mark" ] || in_backup bash lib.sh "$place" unlock --remove-all >/dev/null 2>&1 || true
    ask_place "$place"
    [ "$answer" != wrong-password ] || die "RESTIC_PASSWORD is not the password of the backups at $(place_name "$place")"
    answers[$place]=$answer
  done

  if [ -z "$mark" ]; then
    if [[ " ${answers[*]} " == *' some '* ]]; then
      say 'there are backups, and no treasury on this server: run ops/restore.sh now. Nothing was started.'
      exit 0
    fi
    for place in home cloud; do
      [ "${answers[$place]}" != no-answer ] ||
        die "$(place_name "$place") does not answer, so it cannot be told whether there are backups to restore"
    done
  fi

  for place in home cloud; do
    [ "${answers[$place]}" = no-repository ] || continue
    say "there are no backups at $(place_name "$place"). When there should be, its address or its settings are wrong."
    echo 'Type new to start there with an empty place, anything else to stop:'
    local typed=
    read -r typed || true
    [ "$typed" = new ] || die 'stopped; nothing was made there'
    in_backup bash lib.sh "$place" init || die "$(place_name "$place") could not be prepared"
    answers[$place]=none
  done

  if [ -z "$mark" ]; then
    compose --progress quiet run --rm --no-deps -T app node scripts/migrate.mjs
    write_mark treasury "$head"
  fi
  write_installed
  start_treasury || exit 1

  for place in home cloud; do
    case ${answers[$place]} in
      no-answer) failed+=("$(place_name "$place") did not answer") ;;
      # The backup service has started and may be making the same backup: then this waits for it and makes no second one.
      none) compose exec -T backup bash run.sh "$place" "$began" || failed+=("the backup to $(place_name "$place") failed") ;;
    esac
  done

  [ -n "${OPS_NO_TAILSCALE:-}" ] || say "treasury is at https://$(page_name)"
  say "copy the folder $settings_dir to a place outside this server now, and RESTIC_PASSWORD and SECRET_KEY on paper"
  if [ ${#failed[@]} -gt 0 ]; then
    say 'treasury runs, and tries the backups again every hour, but:' >&2
    printf '  %s\n' "${failed[@]}" >&2
    exit 1
  fi
}

for tool in docker git openssl flock ssh-keygen; do
  command -v "$tool" >/dev/null || die "$tool is missing"
done
docker compose version >/dev/null 2>&1 || die 'Docker Compose is missing'
take_lock "$@"
main "$@"
````

When `ops/compose.sh` does not end with these lines yet, bring it to them. GitHub's Docker Compose replaced the containers of an unchanged installation without the variable:

```bash
export TREASURY_COMMIT OPS_SETTINGS_DIR=$settings_dir
# Otherwise every build puts its time into the image, and installing again would replace containers that did not change.
export BUILDX_NO_DEFAULT_ATTESTATIONS=1
exec docker compose --env-file "$settings" "${files[@]}" "$@"
```

- [ ] **Step 4: Commit, and run the test**

The machine is heavily loaded and the whole test takes ten to twenty minutes, so run it in the background and wait for it:

```bash
bash ops/test.sh >"$TMPDIR/ops-test.log" 2>&1; echo "exit $?" >>"$TMPDIR/ops-test.log"
```

(`TMPDIR` is a scratch folder outside the checkout.) Run one at a time. The test takes the **committed** state of the
checkout, so commit before you run it; amend or add a commit when something has to be mended. When it fails it names the
step and prints the output of the command that failed.

Expected: `test: everything works` and `exit 0`. Then `docker ps -a`, `docker volume ls` and `docker image ls` show nothing named `treasury-ops-test-`.

- [ ] **Step 5: Add the job to the workflow**

In `.github/workflows/ci.yml`, before the job `ci`:

```yaml
  ops:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # Installs, backs up, restores and updates treasury in containers of its own.
      - run: bash ops/test.sh
```

and in the job `ci` three changes, so that it waits for this job too:

```yaml
    needs: [check, secrets, audit, codeql, ops]
```

```yaml
          echo "check, secrets, audit, codeql, ops: $RESULTS"
          test "$RESULTS" = 'success success success success success'
```

The checkout action's line has to be the one the other jobs use, commit hash included.

- [ ] **Step 6: Format and commit**

Run: `npx prettier --check .` (after `npm ci` when `node_modules/` is missing)

```bash
git add ops .github/workflows/ci.yml
git commit -m "feat: install treasury with one command, and try it in CI (#13)"
```

### Task 4: Restoring

**Files:**
- Create: `ops/restore.sh`
- Modify: `ops/lib.sh`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: 2, 3
- Model: standard
- Consumes: from Task 2 the functions of `ops/lib.sh` (`take_lock`, `compose`, `sql`, `in_restore`, `read_mark`, `prepare_new`, `remove_containers`, `drop_new`, `swap`, `start_treasury`, `ask_place`, `place_name`, `write_installed`, `checkout_commit`); from Task 3 an installed treasury in `ops/test.sh` with the table `invented` (one row, `first`), the file `/data/files/invented`, and the test's functions `containers`, `app_runs`, `the_mark`, `snapshots`, `newest_snapshot`, `backups_settle`, `the_row`, `the_file`, `$installed`.
- Produces: `ops/restore.sh <home|cloud> [<snapshot>]`; an installed treasury at the end of the test's part, with the row `first`.

- [ ] **Step 1: Extend the test**

In `ops/test.sh`, put this before the last line, `echo 'test: everything works'`:

````bash
for place in home cloud; do
  now_doing "restoring from $place"
  sql treasury "update invented set what = 'changed'"
  if [ "$place" = home ]; then
    compose exec -T app rm /data/files/invented
    expect 1 'the present treasury was not changed' 'no\n' ops/restore.sh home
    same "$(the_row)" changed 'the row after a restore that was not wanted'
    app_runs "$installed"
  else
    # As after a copy that was cut short.
    compose exec -T app sh -c 'echo inv >/data/files/invented'
    cut_short=$(compose exec -T app stat --format %i /data/files/invented)
  fi
  expect 0 'treasury is as it was' 'replace\n' ops/restore.sh "$place"
  same "$(the_row)" first 'the row'
  same "$(the_file)" 'node 9' 'the file'
  app_runs "$installed"
done
[ "$(compose exec -T app stat --format %i /data/files/invented)" != "$cut_short" ] || fail 'a file in use was written to'
same "$(compose exec -T app ls /data/files)" invented 'the files'

now_doing 'a restore whose last step before the start fails'
sql treasury "update invented set what = 'changed'"
# The command of the guide.
compose exec -T app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts init \
  --household 'Rumah Contoh' --country ID --username budi --display-name 'Budi Contoh' >/dev/null
code=0
{
  until grep --quiet 'Type replace' "$tmp/output" 2>/dev/null; do sleep 0.2; done
  # swap writes it after the database has changed the names.
  chmod a-w "$state_dir"
  echo replace
} | ops/restore.sh home >"$tmp/output" 2>&1 || code=$?
chmod u+w "$state_dir"
grep --quiet 'treasury is as it was' "$tmp/output" && [ "$code" -eq 0 ] || {
  cat "$tmp/output" >&2
  fail "the restore ended with $code and did not say that the backup is in place"
}
same "$(sed -n 's/^Users in the //p' "$tmp/output")" $'backup: 0\npresent treasury: 1' 'the users it told about'
grep --quiet '^The newest backup at the cloud (BACKUP_CLOUD): from 2' "$tmp/output" || fail 'it did not tell about the other place'
same "$(the_row)" first 'the row'
app_runs "$installed"

now_doing 'a restore that is interrupted while it reads the backup'
sql treasury "update invented set what = 'changed'"
compose --progress quiet up --detach silent
sed --in-place 's|^BACKUP_HOME=.*|BACKUP_HOME=sftp:nobody@silent:/backups|' "$settings"
setsid bash ops/restore.sh home >"$tmp/output" 2>&1 </dev/null &
restore=$!
until [ -n "$(containers restore)" ]; do
  kill -0 "$restore" 2>/dev/null || {
    cat "$tmp/output" >&2
    fail 'the restore ended before it could be interrupted'
  }
  sleep 0.2
done
kill -INT -- "-$restore"
# Once more, while it cleans up.
sleep 1
kill -INT -- "-$restore" 2>/dev/null || true
wait "$restore" && fail 'an interrupted restore ended with 0'
grep --quiet 'the present treasury was not changed' "$tmp/output" || fail 'the interrupted restore did not say what it left'
same "$(containers restore)" '' 'what goes on after the interruption'
sed --in-place 's|^BACKUP_HOME=.*|BACKUP_HOME=/places/home|' "$settings"
compose --progress quiet rm --stop --force silent
same "$(the_row)" changed 'the row'
app_runs "$installed"
expect 0 'treasury is as it was' 'replace\n' ops/restore.sh home

### A new server with the old settings

now_doing 'installing on a new server'
sql treasury "update invented set what = 'second'"
compose exec -T backup bash run.sh cloud
good=$(newest_snapshot home)
newer=$(newest_snapshot cloud)
before=$(snapshots home && snapshots cloud)
compose --progress quiet down --volumes
rm -r "$state_dir"
expect 0 'run ops/restore.sh now' '' ops/install.sh
expect 0 'run ops/restore.sh now' '' ops/install.sh
mv "$tmp/cloud" "$tmp/away"
expect 0 'run ops/restore.sh now' '' ops/install.sh
rmdir "$tmp/cloud"
mv "$tmp/away" "$tmp/cloud"
same "$(snapshots home && snapshots cloud)" "$before" 'the backups'

# nothing_runs: an empty treasury was not started
nothing_runs() {
  same "$(containers app)$(containers backup)" '' 'what runs without an installed treasury'
  same "$(the_mark)" '' 'the mark'
}
# made_up_backup <command that writes /work/treasury.dump>: puts it at the second machine as the newest backup
made_up_backup() {
  in_backup bash -c "$1 && bash lib.sh home backup --quiet --host treasury /work/treasury.dump /data/files && rm /work/treasury.dump"
}

now_doing 'restoring a broken backup on a new server'
made_up_backup 'echo broken >/work/treasury.dump'
expect 1 'stopped while preparing the database' '' ops/restore.sh home
nothing_runs

now_doing 'restoring the backup of a newer version on a new server'
sql postgres 'create database invented_newer'
sql invented_newer "create table schema_migrations (name text primary key, applied_at timestamptz not null default now());
  insert into schema_migrations values ('29990101000000_platform_of_a_newer_version.sql')"
made_up_backup 'pg_dump --format=custom --file=/work/treasury.dump invented_newer'
sql postgres 'drop database invented_newer'
from_newer=$(newest_snapshot home)
expect 1 'run git pull, then ops/install.sh, then ops/restore.sh again' '' ops/restore.sh home
nothing_runs

now_doing 'restoring on a new server, from the place that is one backup behind and has a lock and a container left'
in_backup bash -c 'cd "$BACKUP_HOME/locks" || exit 1
  until [ -n "$(ls)" ]; do
    restic --repo "$BACKUP_HOME" check >/dev/null 2>&1 &
    while kill -0 $! 2>/dev/null && [ -z "$(ls)" ]; do sleep 0.01; done
    kill -KILL $!
    wait $!
  done 2>/dev/null
  [ -n "$(ls)" ]'
left=$(compose --progress quiet run --detach --no-deps restore sleep infinity)
expect 0 'treasury is as it was' 'replace\n' ops/restore.sh home "$good"
! docker inspect "$left" >/dev/null 2>&1 || fail 'the container that was left is still there'
same "$(the_row)" first 'the row'
same "$(the_file)" 'node 9' 'the file'
app_runs "$installed"
backups_settle
compose exec -T backup bash run.sh cloud
grep --quiet "$newer" <<<"$(snapshots cloud)" || fail 'the newer backup at the other place is gone'

now_doing 'installing without the settings of an installed treasury'
mv "$settings_dir" "$tmp/settings"
expect 1 'Put the copy of' '' ops/install.sh
same "$(setting SECRET_KEY)$(setting RESTIC_PASSWORD)" '' 'the settings that must not be made anew'
rm -r "$settings_dir"
mv "$tmp/settings" "$settings_dir"

now_doing 'restoring the backup of a newer version'
expect 1 'run ops/update.sh, then ops/restore.sh again' '' ops/restore.sh home "$from_newer"
same "$(the_row)" first 'the row'
app_runs "$installed"
````

- [ ] **Step 2: Run it against a stub and see it fail**

Write `ops/restore.sh` as a stub, `#!/usr/bin/env bash` and `exit 1`, with `chmod +x`. Commit both (`test: restoring (#13)`) and run the test as Step 4 says.
Expected: FAIL while `restoring from home`, with `ended with 1; expected 1 and the text: the present treasury was not changed`.

- [ ] **Step 3: Write `ops/restore.sh`** and `chmod +x` it

`ops/restore.sh`:

````bash
#!/usr/bin/env bash
# Puts a backup in the place of the present treasury: ops/restore.sh <home|cloud> [<snapshot>], the newest when none is named.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

# Runs when a step up to the swap fails: what was there goes on.
give_up() {
  go_on_to_the_end
  trap - EXIT
  set +e
  # After Ctrl-C the container of the step goes on by itself.
  remove_containers restore
  if [ -n "$swapping" ]; then
    # The database may have done it all the same. Then treasury_before is the treasury the owner had, and saying that
    # nothing changed would invite them to restore again, which drops it.
    case $(sql postgres "select count(*) from pg_database where datname = 'treasury_new'") in
      0)
        finish
        exit 0
        ;;
      1) ;;
      *)
        say 'the database does not answer, so nobody knows whether the backup is in place.' \
          'Run ops/install.sh, which starts treasury, and look at its entries before you restore again' >&2
        exit 1
        ;;
    esac
  fi
  say "stopped while $doing; the present treasury was not changed" >&2
  drop_new
  in_restore rm -rf /work/restore
  [ -z "$mark" ] || start_treasury
  exit 1
}

load_backup() {
  local name
  sql postgres 'create database treasury_new'
  in_restore pg_restore --exit-on-error --dbname=treasury_new /work/restore/work/treasury.dump
  sql treasury_new 'select name from schema_migrations' | while IFS= read -r name; do
    [ -e "$checkout/db/migrations/$name" ] || {
      say "the backup was made by a newer version of treasury: it has the migration $name, which this one does not know." >&2
      if [ -n "$mark" ]; then
        echo 'Update treasury first: run ops/update.sh, then ops/restore.sh again.' >&2
      else
        echo 'Get the newest version first: run git pull, then ops/install.sh, then ops/restore.sh again.' >&2
      fi
      return 1
    }
  done
}

# users_in <database>
users_in() {
  local table
  table=$(sql "$1" "select to_regclass('public.users')")
  if [ -z "$table" ]; then
    echo 'no such table'
  else
    sql "$1" 'select count(*) from users'
  fi
}

# Files of the present treasury are in use, so none is written to: each that is missing or differs is made beside its
# place, and takes it when it is whole and on the disk.
copy_files() {
  in_restore bash -euo pipefail -c '
    cd /work/restore/data/files
    find . -type d -print0 | while IFS= read -r -d "" folder; do
      mkdir -p "/data/files/$folder"
      chown --reference="$folder" "/data/files/$folder"
      chmod --reference="$folder" "/data/files/$folder"
    done
    find . -type f -print0 | while IFS= read -r -d "" file; do
      ! cmp --silent "$file" "/data/files/$file" || continue
      cp --archive "$file" "/data/files/$file.new" || {
        rm --force "/data/files/$file.new"
        exit 1
      }
      sync "/data/files/$file.new"
      mv "/data/files/$file.new" "/data/files/$file"
    done
    sync --file-system /data/files'
}

# The backup is in place. Nothing may keep treasury from starting now.
finish() {
  write_installed || say 'the time of the restore could not be written down' >&2
  in_restore rm -rf /work/restore || say 'the loaded backup could not be removed' >&2
  start_treasury || die 'the backup is in place, but treasury does not work as it should'
  say "treasury is as it was at $found"
}

main() {
  local head other there users_then users_now typed='' filter=()
  head=$(checkout_commit)
  read_mark
  [ -z "$mark" ] || [ "$mark" = "$head" ] ||
    die "treasury is installed at $mark and the checkout is at $head: run ops/update.sh first"

  if [ "$place" = home ]; then other=cloud; else other=home; fi
  ask_place "$other"
  case $answer in
    some) there="from $newest" ;;
    none | no-repository) there='none' ;;
    wrong-password) there='unknown, because RESTIC_PASSWORD is not its password' ;;
    no-answer) there='unknown, because it does not answer' ;;
  esac

  trap give_up EXIT
  doing='reading the backup'
  compose --progress quiet stop backup
  # One that a killed run left behind may still be writing to /work/restore.
  remove_containers restore
  # Nothing else uses the place now, so a lock there can only be one that was left behind.
  in_restore bash lib.sh "$place" unlock --remove-all
  # restic takes either a filter or the name of a snapshot.
  [ "$snapshot" != latest ] || filter=(--host treasury)
  found=$(in_restore bash lib.sh "$place" snapshots --json "${filter[@]}" "$snapshot")
  found=$(grep -oE '"time":"[^"]+"' <<<"$found" | cut -d '"' -f 4 | tail -n 1)
  in_restore rm -rf /work/restore
  in_restore bash lib.sh "$place" restore "${filter[@]}" --target /work/restore "$snapshot"

  doing='preparing the database'
  prepare_new "$head" load_backup

  doing='asking'
  users_then=$(users_in treasury_new)
  users_now=$(users_in treasury)
  say "the backup is from $found"
  echo "The newest backup at $(place_name "$other"): $there"
  echo "Users in the backup: $users_then"
  echo "Users in the present treasury: $users_now"
  echo 'Type replace to put the backup in the place of the present treasury, anything else to stop:'
  read -r typed || true
  [ "$typed" = replace ]

  doing='putting the backup in place'
  compose --progress quiet stop app
  copy_files
  swapping=1
  swap "$head"
  trap - EXIT
  finish
}

place=${1:-}
snapshot=${2:-latest}
found='' swapping=''
[[ $place =~ ^(home|cloud)$ ]] || die 'name the place: ops/restore.sh <home|cloud> [<snapshot>]'
take_lock "$@"
main
````

In `ops/lib.sh`, when `swap` and `drop_new` are not like this yet (`go_on_to_the_end` is in Task 2's text):

```bash
# Removes what a preparation left behind: the containers that work on treasury_new, then treasury_new.
drop_new() {
  remove_containers app-check
  sql postgres 'drop database if exists treasury_new with (force)'
}
```

```bash
# swap <commit>: treasury_new becomes treasury, and treasury becomes treasury_before, in one step.
swap() {
  go_on_to_the_end
  end_connections treasury
  end_connections treasury_new
  sql postgres 'drop database if exists treasury_before with (force)'
  sql postgres 'begin; alter database treasury rename to treasury_before; alter database treasury_new rename to treasury; commit'
  write_running "$1"
}
```

- [ ] **Step 4: Commit, and run the test**

The machine is heavily loaded and the whole test takes ten to twenty minutes, so run it in the background and wait for it:

```bash
bash ops/test.sh >"$TMPDIR/ops-test.log" 2>&1; echo "exit $?" >>"$TMPDIR/ops-test.log"
```

(`TMPDIR` is a scratch folder outside the checkout.) Run one at a time. The test takes the **committed** state of the
checkout, so commit before you run it; amend or add a commit when something has to be mended. When it fails it names the
step and prints the output of the command that failed.

Expected: `test: everything works` and `exit 0`, and nothing named `treasury-ops-test-` is left in Docker.

- [ ] **Step 5: Commit**

```bash
git add ops
git commit -m "feat: restore a backup beside the running treasury, then swap (#13)"
```

### Task 5: Updating

**Files:**
- Create: `ops/update.sh`
- Modify: `ops/lib.sh`
- Modify: `ops/restore.sh`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: 2, 3, 4
- Model: standard
- Consumes: from Task 2 the functions of `ops/lib.sh` (`take_lock`, `compose`, `sql`, `on_main`, `checkout_commit`, `write_running`, `read_mark`, `prepare_new`, `drop_new`, `swap`, `end_connections`, `start_treasury`); from Task 3 `$installed`, `$tmp/newest` (the clone that `git pull` reads) and the test's functions; from Task 4 the installed treasury its part leaves, with the row `first`.
- Produces: `ops/update.sh`.

- [ ] **Step 1: Extend the test**

In `ops/test.sh`, put this before the last line, `echo 'test: everything works'`:

````bash
### Updates

migration=$tmp/newest/db/migrations/29990101000000_platform_invented.sql
# new_version: what was changed in the newest checkout becomes a commit on main
new_version() {
  git -C "$tmp/newest" add --all
  git -C "$tmp/newest" -c user.name=test -c user.email=test@example.com commit --quiet --message 'an invented version'
}
# the_old_version_runs: as if there had been no update
the_old_version_runs() {
  same "$(checkout_commit)" "$installed" 'the checkout'
  same "$(the_row)" first 'the row'
  app_runs "$installed"
}

now_doing 'updating to a version whose migration fails'
echo 'select no_such_function();' >"$migration"
new_version
expect 1 'the old version runs as before' '' ops/update.sh
the_old_version_runs

now_doing 'updating to a version whose database server does not start'
sed --in-place "s/^    image: postgres:.*/&\n    command: ['false']/" "$tmp/newest/ops/compose.yaml"
new_version
expect 1 'the old version runs as before' '' ops/update.sh
the_old_version_runs

# start_update <file>: starts one in the background, with its output there, and waits until it works on the new database
start_update() {
  setsid bash ops/update.sh >"$1" 2>&1 </dev/null &
  update=$!
  until [ "$(sql postgres "select count(*) from pg_database where datname = 'treasury_new'" 2>/dev/null)" = 1 ]; do
    kill -0 "$update" 2>/dev/null || {
      cat "$tmp/output" >&2
      fail 'the update ended before it could be interrupted'
    }
    sleep 0.5
  done
}

now_doing 'an update whose connection is lost'
echo 'create table invented_too (what text);' >"$migration"
git -C "$tmp/newest" checkout --quiet "$installed" -- ops/compose.yaml
new_version
mkfifo "$tmp/connection"
cat "$tmp/connection" >"$tmp/output" &
reader=$!
start_update "$tmp/connection"
kill "$reader"
kill -HUP -- "-$update"
wait "$update" && fail 'an interrupted update ended with 0'
the_old_version_runs

now_doing 'an update that is killed'
start_update "$tmp/output"
kill -KILL -- "-$update"
wait "$update" 2>/dev/null || true
same "$(the_row)" first 'the row'

now_doing 'updating'
expect 0 'updated from' '' ops/update.sh
new=$(checkout_commit)
[ "$new" != "$installed" ] || fail 'the checkout is still the old one'
app_runs "$new"
same "$(the_mark)" "installed $new" 'the mark'
same "$(the_row)" first 'the row'
sql treasury 'select count(*) from invented_too' >/dev/null
same "$(docker image ls --quiet --filter "reference=$COMPOSE_PROJECT_NAME-app" --format '{{.Tag}}' | sort)" \
  "$(printf '%s\n' "$installed" "$new" | sort)" 'the images that are kept'

now_doing 'updating when there is nothing to update'
compose --progress quiet stop app
expect 0 'nothing to update' '' ops/update.sh
app_runs "$new"
````

- [ ] **Step 2: Run it against a stub and see it fail**

Write `ops/update.sh` as a stub, `#!/usr/bin/env bash` and `exit 1`, with `chmod +x`. Commit both (`test: updating (#13)`) and run the test as Step 4 says.
Expected: FAIL while `updating to a version whose migration fails`, with `ended with 1; expected 1 and the text: the old version runs as before`.

- [ ] **Step 3: Write `ops/update.sh`** and `chmod +x` it

`ops/update.sh`:

````bash
#!/usr/bin/env bash
# Updates treasury to the newest version on main. Until the new version works on a copy of the database, nothing changes.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

copy_running() {
  end_connections treasury
  sql postgres 'create database treasury_new template treasury'
}

# Runs when a step before the swap fails: the old version goes on. The checkout goes back first, because the new version may
# have a database server that does not start.
give_up() {
  go_on_to_the_end
  trap - EXIT
  set +e
  # A signal may have ended a function that had set it to the new version, which must not run on the old database.
  export TREASURY_COMMIT=$old
  say "failed while $doing" >&2
  "${apart[@]}" git -C "$checkout" reset --quiet --keep "$old" || say "the checkout could not be set back to $old" >&2
  read_mark
  if [ "$mark" != "$old" ]; then
    # The swap did happen, and only its answer was lost; or the database cannot be read at all.
    [ -z "$mark" ] || "${apart[@]}" git -C "$checkout" reset --quiet --keep "$mark"
    say 'the database is that of the new version already, or cannot be read: run ops/update.sh again' >&2
    exit 1
  fi
  drop_new
  start_treasury && say 'the old version runs as before' >&2
  exit 1
}

remove_old_images() {
  local image
  docker image ls --format '{{.Repository}}:{{.Tag}}' --filter "reference=$project-app" --filter "reference=$project-backup" |
    while IFS= read -r image; do
      [[ $image == *":$old" || $image == *":$new" ]] || docker image rm "$image" >/dev/null || true
    done
}

main() {
  on_main || die 'the checkout is not on the branch main'
  [ -z "$(git -C "$checkout" status --porcelain)" ] || die 'the checkout has changes of its own'
  trap 'say "the database cannot be read. If an update was cut off: git pull --ff-only, then ops/update.sh again" >&2' EXIT
  read_mark
  trap - EXIT
  [ -n "$mark" ] || die 'treasury is not installed here: run ops/install.sh, or ops/restore.sh when there are backups'
  old=$mark

  trap give_up EXIT
  doing='getting the new version'
  git -C "$checkout" pull --quiet --ff-only
  new=$(checkout_commit)
  if [ "$new" = "$old" ]; then
    trap - EXIT
    start_treasury || exit 1
    say "nothing to update: $old is the newest version, and it runs"
    exit 0
  fi

  doing='building the new version'
  TREASURY_COMMIT=$new compose build app backup

  doing='preparing the database for the new version'
  compose --progress quiet stop backup app
  TREASURY_COMMIT=$new compose --progress quiet up --detach --wait --wait-timeout 120 db
  prepare_new "$new" copy_running
  swap "$new"
  # Users may write from here on, so nothing is put back by itself any more.
  trap - EXIT
  start_treasury || die "the new version $new is in place but does not work as it should"
  remove_old_images
  say "updated from $old to $new"
}

take_lock "$@"
# On one line: the pull may change this file, and bash reads no further than here before it runs.
main "$@"; exit
````

When `ops/lib.sh` and `ops/restore.sh` are not like this yet, bring them to it. An interrupted script has to clean up to its end, with the version that was running:

`ops/lib.sh`:

````bash
# What the scripts in this folder share. It is sourced, not run.
shopt -s inherit_errexit

ops=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
checkout=$(dirname "$ops")
settings_dir=${XDG_CONFIG_HOME:-$HOME/.config}/treasury/prod
settings=$settings_dir/settings.env
state_dir=${XDG_STATE_HOME:-$HOME/.local/state}/treasury
project=${COMPOSE_PROJECT_NAME:-treasury-prod}

# Nobody may be there to read it any more, and that must not end the script.
say() { echo "$(basename "$0" .sh): $*" || true; }
die() {
  say "$@" >&2
  exit 1
}

# take_lock "$@": starts the script again under a lock, so only one of them runs at a time. `flock` holds the lock until
# the script has ended, in whatever way; with --close nothing that the script started keeps holding it. Ctrl-C and a closed
# connection reach flock as well, so it ignores them: the script then cleans up, and the lock has to last until that is done.
take_lock() {
  if [ -n "${OPS_LOCKED:-}" ]; then
    unset OPS_LOCKED
    return
  fi
  mkdir -p "$state_dir"
  local code=0
  trap '' INT TERM HUP
  OPS_LOCKED=1 flock --nonblock --close --conflict-exit-code 75 "$state_dir/lock" \
    env --default-signal=INT,TERM,HUP bash "$0" "$@" || code=$?
  [ "$code" -ne 75 ] || die 'install.sh, update.sh or restore.sh is running already'
  exit "$code"
}

# From here on the script goes on to its end, also after Ctrl-C or when the connection is lost: stopping halfway would leave
# treasury stopped. Docker listens to Ctrl-C even when it is told not to, so it also runs apart from the terminal.
apart=()
go_on_to_the_end() {
  trap '' INT TERM HUP PIPE
  apart=(setsid --wait)
}

# Never reads the script's own input: that holds the answers the owner types.
compose() { "${apart[@]}" bash "$ops/compose.sh" "$@" </dev/null; }

# sql <database> <statement>
sql() {
  compose exec -T --env PGOPTIONS=--client-min-messages=warning db \
    psql --username=postgres --dbname="$1" --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --command="$2"
}

# in_backup <command...>: runs it in a container of its own from the backup image, in the folder of the backup scripts.
in_backup() { compose --progress quiet run --rm --no-deps -T backup "$@"; }
in_restore() { compose --progress quiet run --rm --no-deps -T restore "$@"; }

# setting <name>: its value in settings.env, or nothing
setting() {
  local value
  value=$(sed -n "s/^$1=//p" "$settings" | tail -n 1)
  value=${value%$'\r'}
  if [[ $value =~ ^\"(.*)\"$ || $value =~ ^\'(.*)\'$ ]]; then value=${BASH_REMATCH[1]}; fi
  echo "$value"
}

on_main() { [ "$(git -C "$checkout" symbolic-ref --quiet --short HEAD)" = main ]; }
checkout_commit() { git -C "$checkout" rev-parse HEAD; }

write_running() {
  mkdir -p "$state_dir"
  # Beside it first: on a full disk the old one has to stay whole, or no container can be started.
  echo "TREASURY_COMMIT=$1" >"$state_dir/running.env.new" &&
    mv --force "$state_dir/running.env.new" "$state_dir/running.env"
}

# The mark: the comment on the database `treasury` names the commit it was installed or updated to. It moves with the
# database and is lost with it. Sets `mark`, which is empty when there is none.
read_mark() {
  local comment
  TREASURY_COMMIT=$(checkout_commit) compose --progress quiet up --detach --wait --wait-timeout 120 db
  comment=$(TREASURY_COMMIT=$(checkout_commit) sql postgres \
    "select shobj_description(oid, 'pg_database') from pg_database where datname = 'treasury'")
  mark=
  if [[ $comment =~ ^installed\ ([0-9a-f]{40})$ ]]; then mark=${BASH_REMATCH[1]}; fi
  write_running "${mark:-$(checkout_commit)}"
}

write_mark() { sql postgres "comment on database $1 is 'installed $2'"; }

# remove_containers <service>: those that `run` made and that are still there, because a script was killed
remove_containers() {
  "${apart[@]}" docker ps --all --quiet --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$1" | xargs --no-run-if-empty "${apart[@]}" docker rm --force >/dev/null
}

# Removes what a preparation left behind: the containers that work on treasury_new, then treasury_new.
drop_new() {
  remove_containers app-check
  sql postgres 'drop database if exists treasury_new with (force)'
}

# prepare_new <commit> <command...>: makes treasury_new, fills it with the command, brings it to the version of the commit
# and tries that version on it. The running database is not touched.
prepare_new() {
  local -x TREASURY_COMMIT=$1
  shift
  drop_new
  "$@"
  compose --progress quiet run --rm --no-deps -T app-check node scripts/migrate.mjs
  write_mark treasury_new "$TREASURY_COMMIT"
  if ! compose --progress quiet up --detach --wait --wait-timeout 120 app-check; then
    compose logs --no-log-prefix --tail 50 app-check >&2
    say 'the version that was tried does not work; its last messages are above' >&2
    return 1
  fi
  compose --progress quiet rm --stop --force app-check
}

# swap <commit>: treasury_new becomes treasury, and treasury becomes treasury_before, in one step.
swap() {
  go_on_to_the_end
  end_connections treasury
  end_connections treasury_new
  sql postgres 'drop database if exists treasury_before with (force)'
  sql postgres 'begin; alter database treasury rename to treasury_before; alter database treasury_new rename to treasury; commit'
  write_running "$1"
}

end_connections() {
  sql postgres "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$1'" >/dev/null
}

# Starts everything, or makes it anew where the version or a setting changed, and waits until it works.
start_treasury() {
  local services=() failed=
  [ -z "${OPS_NO_TAILSCALE:-}" ] || services=(db app backup)
  compose --progress quiet up --detach "${services[@]}" || failed=1
  if ! compose --progress quiet up --detach --no-recreate --wait --wait-timeout 120 app; then
    say 'the app does not answer. Look at: ops/compose.sh logs app' >&2
    failed=1
  fi
  if [ -z "${OPS_NO_TAILSCALE:-}" ] && ! wait_for_tailscale; then
    say 'Tailscale is not signed in, or HTTPS certificates are not switched on in its console.' \
      'Look at: ops/compose.sh logs tailscale' >&2
    failed=1
  fi
  [ -z "$failed" ]
}

# certificate_name: reads `tailscale status --json` and prints the name of the page, or nothing before there is one
certificate_name() {
  sed -n '/"BackendState": "Running"/,$ { /"CertDomains": \[$/ { n; s/[ ",]//gp } }'
}

page_name() { compose exec -T tailscale tailscale status --json 2>/dev/null | certificate_name; }

wait_for_tailscale() {
  local end=$((SECONDS + 120))
  until [ -n "$(page_name || true)" ]; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 2
  done
}

# ask_place <home|cloud>: sets `answer` to some, none, no-repository, wrong-password or no-answer, and `newest` to the
# time of the newest backup there. It changes nothing at the place, and a lock there does not stop it.
ask_place() {
  local code=0 found messages
  newest=
  messages=$(mktemp)
  found=$(in_backup bash lib.sh "$1" snapshots --no-lock --json --host treasury 2>"$messages") || code=$?
  case $code in
    0)
      newest=$(grep -oE '"time":"[^"]+"' <<<"$found" | cut -d '"' -f 4 | sort | tail -n 1) || true
      if [ -n "$newest" ]; then answer=some; else answer=none; fi
      ;;
    10) answer=no-repository ;;
    12) answer=wrong-password ;;
    *)
      answer=no-answer
      cat "$messages" >&2
      ;;
  esac
  rm "$messages"
}

place_name() { if [ "$1" = home ]; then echo 'the second machine (BACKUP_HOME)'; else echo 'the cloud (BACKUP_CLOUD)'; fi; }

# Tells the notice on the page since when backups can be expected.
write_installed() { in_backup bash -c '. ./lib.sh; [ -e "$state/installed" ] || write_time "$state/installed"'; }
````

`ops/restore.sh`:

````bash
#!/usr/bin/env bash
# Puts a backup in the place of the present treasury: ops/restore.sh <home|cloud> [<snapshot>], the newest when none is named.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

# Runs when a step up to the swap fails: what was there goes on.
give_up() {
  go_on_to_the_end
  trap - EXIT
  set +e
  # After Ctrl-C the container of the step goes on by itself.
  remove_containers restore
  if [ -n "$swapping" ]; then
    # The database may have done it all the same. Then treasury_before is the treasury the owner had, and saying that
    # nothing changed would invite them to restore again, which drops it.
    case $(sql postgres "select count(*) from pg_database where datname = 'treasury_new'") in
      0)
        finish
        exit 0
        ;;
      1) ;;
      *)
        say 'the database does not answer, so nobody knows whether the backup is in place.' \
          'Run ops/install.sh, which starts treasury, and look at its entries before you restore again' >&2
        exit 1
        ;;
    esac
  fi
  say "stopped while $doing; the present treasury was not changed" >&2
  drop_new
  in_restore rm -rf /work/restore
  [ -z "$mark" ] || start_treasury
  exit 1
}

load_backup() {
  local name
  sql postgres 'create database treasury_new'
  in_restore pg_restore --exit-on-error --dbname=treasury_new /work/restore/work/treasury.dump
  sql treasury_new 'select name from schema_migrations' | while IFS= read -r name; do
    [ -e "$checkout/db/migrations/$name" ] || {
      say "the backup was made by a newer version of treasury: it has the migration $name, which this one does not know." >&2
      if [ -n "$mark" ]; then
        echo 'Update treasury first: run ops/update.sh, then ops/restore.sh again.' >&2
      else
        echo 'Get the newest version first: run git pull, then ops/install.sh, then ops/restore.sh again.' >&2
      fi
      return 1
    }
  done
}

# users_in <database>
users_in() {
  local table
  table=$(sql "$1" "select to_regclass('public.users')")
  if [ -z "$table" ]; then
    echo 'no such table'
  else
    sql "$1" 'select count(*) from users'
  fi
}

# Files of the present treasury are in use, so none is written to: each that is missing or differs is made beside its
# place, and takes it when it is whole and on the disk.
copy_files() {
  in_restore bash -euo pipefail -c '
    cd /work/restore/data/files
    find . -type d -print0 | while IFS= read -r -d "" folder; do
      mkdir -p "/data/files/$folder"
      chown --reference="$folder" "/data/files/$folder"
      chmod --reference="$folder" "/data/files/$folder"
    done
    find . -type f -print0 | while IFS= read -r -d "" file; do
      ! cmp --silent "$file" "/data/files/$file" || continue
      cp --archive "$file" "/data/files/$file.new" || {
        rm --force "/data/files/$file.new"
        exit 1
      }
      sync "/data/files/$file.new"
      mv "/data/files/$file.new" "/data/files/$file"
    done
    sync --file-system /data/files'
}

# The backup is in place. Nothing may keep treasury from starting now.
finish() {
  write_installed || say 'the time of the restore could not be written down' >&2
  in_restore rm -rf /work/restore || say 'the loaded backup could not be removed' >&2
  start_treasury || die 'the backup is in place, but treasury does not work as it should'
  say "treasury is as it was at $found"
}

main() {
  local head other there users_then users_now typed='' filter=()
  head=$(checkout_commit)
  read_mark
  [ -z "$mark" ] || [ "$mark" = "$head" ] ||
    die "treasury is installed at $mark and the checkout is at $head: run ops/update.sh first"

  if [ "$place" = home ]; then other=cloud; else other=home; fi
  ask_place "$other"
  case $answer in
    some) there="from $newest" ;;
    none | no-repository) there='none' ;;
    wrong-password) there='unknown, because RESTIC_PASSWORD is not its password' ;;
    no-answer) there='unknown, because it does not answer' ;;
  esac

  trap give_up EXIT
  doing='reading the backup'
  compose --progress quiet stop backup
  # One that a killed run left behind may still be writing to /work/restore.
  remove_containers restore
  # Nothing else uses the place now, so a lock there can only be one that was left behind.
  in_restore bash lib.sh "$place" unlock --remove-all
  # restic takes either a filter or the name of a snapshot.
  [ "$snapshot" != latest ] || filter=(--host treasury)
  found=$(in_restore bash lib.sh "$place" snapshots --json "${filter[@]}" "$snapshot")
  found=$(grep -oE '"time":"[^"]+"' <<<"$found" | cut -d '"' -f 4 | tail -n 1)
  in_restore rm -rf /work/restore
  in_restore bash lib.sh "$place" restore "${filter[@]}" --target /work/restore "$snapshot"

  doing='preparing the database'
  prepare_new "$head" load_backup

  doing='asking'
  users_then=$(users_in treasury_new)
  users_now=$(users_in treasury)
  say "the backup is from $found"
  echo "The newest backup at $(place_name "$other"): $there"
  echo "Users in the backup: $users_then"
  echo "Users in the present treasury: $users_now"
  echo 'Type replace to put the backup in the place of the present treasury, anything else to stop:'
  read -r typed || true
  [ "$typed" = replace ]

  doing='putting the backup in place'
  compose --progress quiet stop app
  copy_files
  swapping=1
  swap "$head"
  trap - EXIT
  finish
}

place=${1:-}
snapshot=${2:-latest}
found='' swapping=''
[[ $place =~ ^(home|cloud)$ ]] || die 'name the place: ops/restore.sh <home|cloud> [<snapshot>]'
take_lock "$@"
main
````

Three steps of the older test change with them; the whole `ops/test.sh` is then:

`ops/test.sh`:

````bash
#!/usr/bin/env bash
# Tries out installing, backing up, restoring and updating, in containers of its own and with invented data. It works on
# the commit the checkout is at, on any branch, and removes at its end what it made.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

tested=$checkout
tmp=$(mktemp -d)
export COMPOSE_PROJECT_NAME=treasury-ops-test-$$ XDG_CONFIG_HOME=$tmp/config XDG_STATE_HOME=$tmp/state
export OPS_NO_TAILSCALE=1 OPS_EXTRA_COMPOSE=$tmp/extra.yaml
unset TREASURY_COMMIT
postgres=$(sed -n 's/^ *image: \(postgres:.*\)/\1/p' "$ops/compose.yaml")

clean_up() {
  local code=$? filter=label=com.docker.compose.project=$COMPOSE_PROJECT_NAME
  trap - EXIT
  set +e
  [ "$code" -eq 0 ] || echo "test: FAILED while: $doing" >&2
  docker ps --all --quiet --filter "$filter" | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
  docker volume ls --quiet --filter "$filter" | xargs --no-run-if-empty docker volume rm >/dev/null
  docker network ls --quiet --filter "$filter" | xargs --no-run-if-empty docker network rm >/dev/null
  docker image ls --format '{{.Repository}}:{{.Tag}}' --filter "reference=$COMPOSE_PROJECT_NAME-*" |
    xargs --no-run-if-empty docker image rm >/dev/null
  # restic ran as root in there.
  docker run --rm --volume "$tmp:/of-the-test" "$postgres" bash -c 'rm -rf /of-the-test/*' && rmdir "$tmp"
  exit "$code"
}
trap clean_up EXIT
# A signal ends the script through the same trap.
trap 'exit 1' INT TERM

now_doing() {
  doing=$*
  echo "== $doing"
}
fail() {
  echo "test: $*" >&2
  exit 1
}
same() { [ "$1" = "$2" ] || fail "$3: expected \"$2\", found \"$1\""; }

# expect <exit code> <text of its output> <input> <command...>
expect() {
  local code=0 wanted=$1 text=$2 input=$3
  shift 3
  printf '%b' "$input" | "$@" >"$tmp/output" 2>&1 || code=$?
  if [ "$code" -ne "$wanted" ] || ! grep --quiet --fixed-strings -- "$text" "$tmp/output"; then
    cat "$tmp/output" >&2
    fail "$* ended with $code; expected $wanted and the text: $text"
  fi
}

### The rules that need no container

now_doing 'the settings and the versions'
names='POSTGRES_PASSWORD SECRET_KEY RESTIC_PASSWORD TZ TS_AUTHKEY BACKUP_HOME BACKUP_CLOUD'
same "$(grep -v '^#' "$ops/settings.example" | tr '\n' ' ')" "$(printf '%s= ' $names)" 'the names in ops/settings.example'
same "$(sed -n 's/^FROM node:\([0-9]*\).*/\1/p' "$ops/app.Dockerfile")" "$(cut -d . -f 1 "$tested/.nvmrc")" 'the version of Node'
same "$(sed -n 's/^FROM \(postgres:.*\)/\1/p' "$ops/backup.Dockerfile")" "$postgres" 'the version of Postgres for backups'
same "$(sed -n 's/^ *image: \(postgres:.*\)/\1/p' "$tested/compose.yaml")" "${postgres%%.*}" 'the version of Postgres in development'

now_doing 'when a backup is due'
(
  . "$ops/backup/lib.sh"
  # due <time zone> <last backup> <now>, both in that time zone; prints yes or no
  due() {
    export TZ=$1
    date --utc --date="@$(date --date="$2" +%s)" +%Y-%m-%dT%H:%M:%SZ >"$tmp/time"
    if backup_due "$tmp/time" "$(date --date="$3" +%s)"; then echo yes; else echo no; fi
  }
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-11 01:59')" no 'one at night'
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-11 02:00')" yes 'two at night'
  same "$(due Asia/Jakarta '2026-03-11 02:05' '2026-03-11 23:00')" no 'the evening after a backup'
  same "$(due Asia/Jakarta '2026-03-10 02:05' '2026-03-12 01:00')" yes 'after a day off'
  same "$(due Australia/Sydney '2026-10-03 02:30' '2026-10-04 01:59')" no 'before the hour that does not exist'
  same "$(due Australia/Sydney '2026-10-03 02:30' '2026-10-04 03:00')" yes 'after the hour that does not exist'
  same "$(due Asia/Jakarta '2027-03-11 02:05' '2026-03-11 01:00')" yes 'a time a year ahead'
  echo 'no time' >"$tmp/time"
  backup_due "$tmp/time" "$(date +%s)" || fail 'a file that holds no time does not count as missing'
  backup_due "$tmp/missing" "$(date +%s)" || fail 'a missing file does not count as missing'
)

now_doing 'what Tailscale says about itself'
signed_in=$'{\n  "BackendState": "Running",\n  "CertDomains": [\n    "treasury.example.ts.net"\n  ]\n}'
same "$(certificate_name <<<"$signed_in")" treasury.example.ts.net 'the name of the page'
same "$(certificate_name <<<"${signed_in/Running/NeedsLogin}")" '' 'the name of the page before the sign-in'
same "$(certificate_name <<<$'{\n  "BackendState": "Running",\n  "CertDomains": null\n}')" '' 'without certificates'

now_doing 'the lock while an interrupted script cleans up'
cat >"$tmp/slow.sh" <<'EOT'
. "$1"
take_lock "$@"
trap 'touch "$2/cleaning"; sleep 5' EXIT
touch "$2/started"
sleep 60
EOT
setsid bash "$tmp/slow.sh" "$ops/lib.sh" "$tmp" &
slow=$!
until [ -e "$tmp/started" ]; do sleep 0.1; done
# As when the connection of the terminal is closed: every process of the script gets the signal.
kill -HUP -- "-$slow"
until [ -e "$tmp/cleaning" ]; do sleep 0.1; done
! flock --nonblock "$XDG_STATE_HOME/treasury/lock" true || fail 'the lock is free before the script has ended'
wait "$slow" || true
flock --nonblock "$XDG_STATE_HOME/treasury/lock" true || fail 'the lock is still held'

### A server of its own

now_doing 'making the checkout'
git clone --quiet "$tested" "$tmp/newest"
git -C "$tmp/newest" checkout --quiet -B main "$(git -C "$tested" rev-parse HEAD)"
git clone --quiet --branch main "$tmp/newest" "$tmp/checkout"
cd "$tmp/checkout"
. ops/lib.sh
mkdir "$tmp/home" "$tmp/cloud"
cat >"$OPS_EXTRA_COMPOSE" <<EOT
services:
  backup:
    volumes: &places
      - $tmp/home:/places/home
      - $tmp/cloud:/places/cloud
  restore:
    volumes: *places
  # Takes every connection and never says a word.
  silent:
    image: \${COMPOSE_PROJECT_NAME}-app:\${TREASURY_COMMIT}
    pull_policy: never
    profiles: [silent]
    user: root
    command: [node, -e, "require('node:net').createServer(() => {}).listen(22)"]
EOT

# fill_in <time zone> <address of the cloud>: what the owner does by hand
fill_in() {
  sed --in-place -e "s|^TZ=.*|TZ=$1|" -e 's|^TS_AUTHKEY=.*|TS_AUTHKEY=invented|' \
    -e 's|^BACKUP_HOME=.*|BACKUP_HOME=/places/home|' -e "s|^BACKUP_CLOUD=.*|BACKUP_CLOUD=$2|" "$settings"
  touch "$settings_dir/backup/known_hosts"
  # rclone's name for a folder: so the cloud's place is reached the way Google's is.
  printf '[cloud]\ntype = local\n' >"$settings_dir/backup/rclone.conf"
}
# containers [<service>]: the ids of those that run
containers() {
  docker ps --quiet --no-trunc --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" \
    --filter "label=com.docker.compose.service${1:+=$1}" | sort
}
app_health() { docker inspect --format '{{.State.Health.Status}} {{.Config.Image}}' "$(containers app)"; }
app_runs() { same "$(app_health)" "healthy $COMPOSE_PROJECT_NAME-app:$1" 'the app'; }
the_mark() { sql postgres "select shobj_description(oid, 'pg_database') from pg_database where datname = 'treasury'"; }
snapshots() { in_backup bash lib.sh "$1" snapshots --no-lock --json --host treasury | grep -oE '"id":"[0-9a-f]+"' | cut -d '"' -f 4; }
newest_snapshot() { snapshots "$1" | tail -n 1; }
# Waits until the backup service has made the backups and trials that were due when it started.
backups_settle() {
  local end=$((SECONDS + 600))
  until compose exec -T backup bash -c 'cd /data/backup-state && ls home.ok cloud.ok home.verified cloud.verified' >/dev/null 2>&1; do
    [ "$SECONDS" -lt "$end" ] || {
      compose logs backup >&2
      fail 'the backup service did not finish its first round'
    }
    sleep 2
  done
}
the_row() { sql treasury 'select what from invented'; }
the_file() { compose exec -T app stat --format '%U %s' /data/files/invented; }

now_doing 'the first run, the lock and the configuration'
expect 1 'still missing' '' ops/install.sh
expect 1 'is running already' '' flock "$state_dir/lock" ops/install.sh
fill_in Asia/Jakarta rclone:cloud:/places/cloud
TZ=Europe/London TREASURY_COMMIT=$(checkout_commit) compose --profile '*' config >"$tmp/config.yaml"
grep --quiet tailscale "$tmp/config.yaml" || fail 'the configuration is not whole'
same "$(sed -n 's/^ *TZ: //p' "$tmp/config.yaml" | sort --unique)" Asia/Jakarta 'the time zone, which another one in the environment must not replace'
! grep --extended-regexp 'ports:|published|network_mode' "$tmp/config.yaml" || fail 'a port is published'
(
  # The name the real one has, which no other step of this test uses.
  unset COMPOSE_PROJECT_NAME
  same "$(TREASURY_COMMIT=1 compose config --images | grep app)" treasury-prod-app:1 "the name of the app's image"
)

now_doing 'installing with a time zone that does not exist'
fill_in Asia/Jakata rclone:cloud:/places/cloud
expect 1 'knows no time zone' '' ops/install.sh

now_doing 'installing again without the settings, before treasury was installed'
first_key=$(setting SECRET_KEY)
mv "$settings_dir" "$tmp/first-settings"
expect 1 'still missing' '' ops/install.sh
[ -n "$(setting SECRET_KEY)" ] && [ "$(setting SECRET_KEY)" != "$first_key" ] || fail 'the settings are not new ones'

now_doing 'installing with settings written by hand'
mv "$settings" "$tmp/whole.env"
printf 'RESTIC_PASSWORD=of-paper' >"$settings"
expect 1 'Docker does not answer' '' env DOCKER_HOST=unix:///nowhere.sock ops/install.sh
same "$(setting SECRET_KEY)" '' 'the key, while nobody knows whether treasury is installed'
same "$(setting RESTIC_PASSWORD)" of-paper 'the password that was there'
expect 1 'still missing' '' ops/install.sh
same "$(setting RESTIC_PASSWORD)" of-paper 'the password that was there'
[ -n "$(setting POSTGRES_PASSWORD)" ] && [ -n "$(setting SECRET_KEY)" ] || fail 'a setting without a value got none'
mv "$tmp/whole.env" "$settings"

now_doing 'installing while a place does not answer'
fill_in Asia/Jakarta rclone:nowhere:/backups
expect 1 'the cloud (BACKUP_CLOUD) does not answer' '' ops/install.sh
fill_in Asia/Jakarta rclone:cloud:/places/cloud
expect 1 'nothing was made there' 'no\n' ops/install.sh
same "$(find "$tmp/home" "$tmp/cloud" -type f)" '' 'what was made at the places'

now_doing 'installing'
expect 0 'copy the folder' 'new\nnew\n' ops/install.sh
installed=$(checkout_commit)
app_runs "$installed"
same "$(the_mark)" "installed $installed" 'the mark'
backups_settle
for place in home cloud; do same "$(snapshots "$place" | wc -l)" 1 "the first backups at $place"; done

now_doing 'installing again'
# Each on a line of its own, so that a failure shows which one changed, and of the settings only a checksum.
all_of_it() {
  sha256sum <"$settings"
  for service in db app backup; do echo "$service $(containers "$service")"; done
  snapshots home
  snapshots cloud
}
before=$(all_of_it)
expect 0 'copy the folder' '' ops/install.sh
same "$(all_of_it)" "$before" 'what is installed'

now_doing 'a backup to each place and a trial of it'
sql treasury "create table invented (what text); insert into invented values ('first')"
compose exec -T app sh -c 'echo invented >/data/files/invented'
compose exec -T backup bash -c 'rm /data/backup-state/*.ok /data/backup-state/*.verified'
for place in home cloud; do
  compose exec -T backup bash run.sh "$place"
  compose exec -T backup bash verify.sh "$place"
done
same "$(compose exec -T backup bash -c 'cd /data/backup-state && echo *')" \
  'cloud.ok cloud.verified home.ok home.verified installed' 'the state files'
same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'

now_doing 'a backup to a machine that never says a word'
compose --progress quiet up --detach silent
start=$SECONDS
expect 1 'does not answer' '' bash ops/compose.sh exec -T --env BACKUP_HOME=sftp:nobody@silent:/backups backup bash run.sh home
[ $((SECONDS - start)) -lt 120 ] || fail "it took $((SECONDS - start)) seconds"
compose --progress quiet rm --stop --force silent

for place in home cloud; do
  now_doing "restoring from $place"
  sql treasury "update invented set what = 'changed'"
  if [ "$place" = home ]; then
    compose exec -T app rm /data/files/invented
    expect 1 'the present treasury was not changed' 'no\n' ops/restore.sh home
    same "$(the_row)" changed 'the row after a restore that was not wanted'
    app_runs "$installed"
  else
    # As after a copy that was cut short.
    compose exec -T app sh -c 'echo inv >/data/files/invented'
    cut_short=$(compose exec -T app stat --format %i /data/files/invented)
  fi
  expect 0 'treasury is as it was' 'replace\n' ops/restore.sh "$place"
  same "$(the_row)" first 'the row'
  same "$(the_file)" 'node 9' 'the file'
  app_runs "$installed"
done
[ "$(compose exec -T app stat --format %i /data/files/invented)" != "$cut_short" ] || fail 'a file in use was written to'
same "$(compose exec -T app ls /data/files)" invented 'the files'

now_doing 'a restore whose last step before the start fails'
sql treasury "update invented set what = 'changed'"
# The command of the guide.
compose exec -T app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts init \
  --household 'Rumah Contoh' --country ID --username budi --display-name 'Budi Contoh' >/dev/null
code=0
{
  until grep --quiet 'Type replace' "$tmp/output" 2>/dev/null; do sleep 0.2; done
  # swap writes it after the database has changed the names.
  chmod a-w "$state_dir"
  echo replace
} | ops/restore.sh home >"$tmp/output" 2>&1 || code=$?
chmod u+w "$state_dir"
grep --quiet 'treasury is as it was' "$tmp/output" && [ "$code" -eq 0 ] || {
  cat "$tmp/output" >&2
  fail "the restore ended with $code and did not say that the backup is in place"
}
same "$(sed -n 's/^Users in the //p' "$tmp/output")" $'backup: 0\npresent treasury: 1' 'the users it told about'
grep --quiet '^The newest backup at the cloud (BACKUP_CLOUD): from 2' "$tmp/output" || fail 'it did not tell about the other place'
same "$(the_row)" first 'the row'
app_runs "$installed"

now_doing 'a restore that is interrupted while it reads the backup'
sql treasury "update invented set what = 'changed'"
compose --progress quiet up --detach silent
sed --in-place 's|^BACKUP_HOME=.*|BACKUP_HOME=sftp:nobody@silent:/backups|' "$settings"
setsid bash ops/restore.sh home >"$tmp/output" 2>&1 </dev/null &
restore=$!
until [ -n "$(containers restore)" ]; do
  kill -0 "$restore" 2>/dev/null || {
    cat "$tmp/output" >&2
    fail 'the restore ended before it could be interrupted'
  }
  sleep 0.2
done
kill -INT -- "-$restore"
# Once more, while it cleans up.
sleep 1
kill -INT -- "-$restore" 2>/dev/null || true
wait "$restore" && fail 'an interrupted restore ended with 0'
grep --quiet 'the present treasury was not changed' "$tmp/output" || fail 'the interrupted restore did not say what it left'
same "$(containers restore)" '' 'what goes on after the interruption'
sed --in-place 's|^BACKUP_HOME=.*|BACKUP_HOME=/places/home|' "$settings"
compose --progress quiet rm --stop --force silent
same "$(the_row)" changed 'the row'
app_runs "$installed"
expect 0 'treasury is as it was' 'replace\n' ops/restore.sh home

### A new server with the old settings

now_doing 'installing on a new server'
sql treasury "update invented set what = 'second'"
compose exec -T backup bash run.sh cloud
good=$(newest_snapshot home)
newer=$(newest_snapshot cloud)
before=$(snapshots home && snapshots cloud)
compose --progress quiet down --volumes
rm -r "$state_dir"
expect 0 'run ops/restore.sh now' '' ops/install.sh
expect 0 'run ops/restore.sh now' '' ops/install.sh
mv "$tmp/cloud" "$tmp/away"
expect 0 'run ops/restore.sh now' '' ops/install.sh
rmdir "$tmp/cloud"
mv "$tmp/away" "$tmp/cloud"
same "$(snapshots home && snapshots cloud)" "$before" 'the backups'

# nothing_runs: an empty treasury was not started
nothing_runs() {
  same "$(containers app)$(containers backup)" '' 'what runs without an installed treasury'
  same "$(the_mark)" '' 'the mark'
}
# made_up_backup <command that writes /work/treasury.dump>: puts it at the second machine as the newest backup
made_up_backup() {
  in_backup bash -c "$1 && bash lib.sh home backup --quiet --host treasury /work/treasury.dump /data/files && rm /work/treasury.dump"
}

now_doing 'restoring a broken backup on a new server'
made_up_backup 'echo broken >/work/treasury.dump'
expect 1 'stopped while preparing the database' '' ops/restore.sh home
nothing_runs

now_doing 'restoring the backup of a newer version on a new server'
sql postgres 'create database invented_newer'
sql invented_newer "create table schema_migrations (name text primary key, applied_at timestamptz not null default now());
  insert into schema_migrations values ('29990101000000_platform_of_a_newer_version.sql')"
made_up_backup 'pg_dump --format=custom --file=/work/treasury.dump invented_newer'
sql postgres 'drop database invented_newer'
from_newer=$(newest_snapshot home)
expect 1 'run git pull, then ops/install.sh, then ops/restore.sh again' '' ops/restore.sh home
nothing_runs

now_doing 'restoring on a new server, from the place that is one backup behind and has a lock and a container left'
in_backup bash -c 'cd "$BACKUP_HOME/locks" || exit 1
  until [ -n "$(ls)" ]; do
    restic --repo "$BACKUP_HOME" check >/dev/null 2>&1 &
    while kill -0 $! 2>/dev/null && [ -z "$(ls)" ]; do sleep 0.01; done
    kill -KILL $!
    wait $!
  done 2>/dev/null
  [ -n "$(ls)" ]'
left=$(compose --progress quiet run --detach --no-deps restore sleep infinity)
expect 0 'treasury is as it was' 'replace\n' ops/restore.sh home "$good"
! docker inspect "$left" >/dev/null 2>&1 || fail 'the container that was left is still there'
same "$(the_row)" first 'the row'
same "$(the_file)" 'node 9' 'the file'
app_runs "$installed"
backups_settle
compose exec -T backup bash run.sh cloud
grep --quiet "$newer" <<<"$(snapshots cloud)" || fail 'the newer backup at the other place is gone'

now_doing 'installing without the settings of an installed treasury'
mv "$settings_dir" "$tmp/settings"
expect 1 'Put the copy of' '' ops/install.sh
same "$(setting SECRET_KEY)$(setting RESTIC_PASSWORD)" '' 'the settings that must not be made anew'
rm -r "$settings_dir"
mv "$tmp/settings" "$settings_dir"

now_doing 'restoring the backup of a newer version'
expect 1 'run ops/update.sh, then ops/restore.sh again' '' ops/restore.sh home "$from_newer"
same "$(the_row)" first 'the row'
app_runs "$installed"

### Updates

migration=$tmp/newest/db/migrations/29990101000000_platform_invented.sql
# new_version: what was changed in the newest checkout becomes a commit on main
new_version() {
  git -C "$tmp/newest" add --all
  git -C "$tmp/newest" -c user.name=test -c user.email=test@example.com commit --quiet --message 'an invented version'
}
# the_old_version_runs: as if there had been no update
the_old_version_runs() {
  same "$(checkout_commit)" "$installed" 'the checkout'
  same "$(the_row)" first 'the row'
  app_runs "$installed"
}

now_doing 'updating to a version whose migration fails'
echo 'select no_such_function();' >"$migration"
new_version
expect 1 'the old version runs as before' '' ops/update.sh
the_old_version_runs

now_doing 'updating to a version whose database server does not start'
sed --in-place "s/^    image: postgres:.*/&\n    command: ['false']/" "$tmp/newest/ops/compose.yaml"
new_version
expect 1 'the old version runs as before' '' ops/update.sh
the_old_version_runs

# start_update <file>: starts one in the background, with its output there, and waits until it works on the new database
start_update() {
  setsid bash ops/update.sh >"$1" 2>&1 </dev/null &
  update=$!
  until [ "$(sql postgres "select count(*) from pg_database where datname = 'treasury_new'" 2>/dev/null)" = 1 ]; do
    kill -0 "$update" 2>/dev/null || {
      cat "$tmp/output" >&2
      fail 'the update ended before it could be interrupted'
    }
    sleep 0.5
  done
}

now_doing 'an update whose connection is lost'
echo 'create table invented_too (what text);' >"$migration"
git -C "$tmp/newest" checkout --quiet "$installed" -- ops/compose.yaml
new_version
mkfifo "$tmp/connection"
cat "$tmp/connection" >"$tmp/output" &
reader=$!
start_update "$tmp/connection"
kill "$reader"
kill -HUP -- "-$update"
wait "$update" && fail 'an interrupted update ended with 0'
the_old_version_runs

now_doing 'an update that is killed'
start_update "$tmp/output"
kill -KILL -- "-$update"
wait "$update" 2>/dev/null || true
same "$(the_row)" first 'the row'

now_doing 'updating'
expect 0 'updated from' '' ops/update.sh
new=$(checkout_commit)
[ "$new" != "$installed" ] || fail 'the checkout is still the old one'
app_runs "$new"
same "$(the_mark)" "installed $new" 'the mark'
same "$(the_row)" first 'the row'
sql treasury 'select count(*) from invented_too' >/dev/null
same "$(docker image ls --quiet --filter "reference=$COMPOSE_PROJECT_NAME-app" --format '{{.Tag}}' | sort)" \
  "$(printf '%s\n' "$installed" "$new" | sort)" 'the images that are kept'

now_doing 'updating when there is nothing to update'
compose --progress quiet stop app
expect 0 'nothing to update' '' ops/update.sh
app_runs "$new"

echo 'test: everything works'
````

- [ ] **Step 4: Commit, and run the test**

The machine is heavily loaded and the whole test takes ten to twenty minutes, so run it in the background and wait for it:

```bash
bash ops/test.sh >"$TMPDIR/ops-test.log" 2>&1; echo "exit $?" >>"$TMPDIR/ops-test.log"
```

(`TMPDIR` is a scratch folder outside the checkout.) Run one at a time. The test takes the **committed** state of the
checkout, so commit before you run it; amend or add a commit when something has to be mended. When it fails it names the
step and prints the output of the command that failed.

Expected: `test: everything works` and `exit 0`, and nothing named `treasury-ops-test-` is left in Docker.

- [ ] **Step 5: Commit**

```bash
git add ops
git commit -m "feat: update treasury on a copy of its database, with a way back (#13)"
```

### Task 6: The guide

**Files:**
- Create: `docs/operations.md`
- Modify: `README.md`
- Modify: `docs/development.md`

**Interfaces:**
- Depends: 2, 3, 4
- Model: cheapest
- Consumes: the commands and messages of `ops/install.sh` (Task 3), `ops/restore.sh` (Task 4) and the backup scripts (Task 2), as they are in the tree. `ops/update.sh` is being written at the same time by another task; its behaviour is described below as it will be.
- Produces: the guide for the owner, for someone who did not build treasury.

There is no test file: these are texts. Step 1 is the spec's acceptance list as commands.

- [ ] **Step 1: Run the check and see it fail**

```bash
python3 - <<'EOF'
import os, re
guide = open('docs/operations.md').read() if os.path.exists('docs/operations.md') else ''
for heading in ['# Running treasury at home', '## Installing', '### The first household and user', '## The private network',
                '## The second machine', '## Google Drive', '## Updating', '## Backups',
                '### When the page says that backups are not working', '## Restoring']:
    assert '\n' + heading + '\n' in '\n' + guide, f'no section: {heading}'
for text in ['RESTIC_PASSWORD', 'SECRET_KEY', 'on paper', 'treasury_before', 'lib.sh home snapshots', 'run.sh home', 'A lost phone',
             'The second machine is lost', 'On a new server', 'treasury-prod_tailscale', 'git pull']:
    assert text in guide, f'the guide does not speak of: {text}'
readme = open('README.md').read()
assert re.findall(r'^#+ .*$', readme, re.M) == ['# Treasury', '## Parts', '## Where the data lives', '## Running it at home', '## Development']
assert 'Data leaves the home in two ways only' in readme and 'There is one exception' not in readme
assert 'operations.md' in open('docs/development.md').read()
print('guide: ok')
EOF
```

Expected: FAIL with `AssertionError: no section: # Running treasury at home`

- [ ] **Step 2: Write `docs/operations.md`**

`````markdown
# Running treasury at home

> **Keep two things outside this server, or a broken server takes everything with it.**
>
> 1. A copy of the whole folder `~/.config/treasury/prod/`, in a password manager or on a USB stick that is kept
>    elsewhere. Make it right after installing, and again whenever something in the folder changed.
> 2. On paper: the values of `RESTIC_PASSWORD` and `SECRET_KEY` from the file `settings.env` in that folder.
>
> Never put either on Google Drive. Whoever has `RESTIC_PASSWORD` can read every backup. **Without it nobody can read any
> backup, ever.** Without `SECRET_KEY` everything can be restored, but no authenticator app works any more.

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

When the authenticator was on the lost phone, their sign-in has to be reset. This prints a new setup code, and ends every
sign-in of that user:

```bash
ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts reset --username <user name>
```

It refuses while another user could approve the reset; the page for that comes with issue #15.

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

- **Make one now**, before something big such as an import: `ops/compose.sh exec backup bash run.sh home`, and the same with
  `cloud`.
- **Try one now:** `ops/compose.sh exec backup bash verify.sh home`.
- **List them:** `ops/compose.sh run --rm --no-deps backup bash lib.sh home snapshots`. This works on a new server too,
  before anything is restored. The first column, `ID`, is what `ops/restore.sh` takes.

### When the page says that backups are not working

Every user sees that text when a place had no good backup for three days, or no good trial for forty. Nothing is lost yet,
but the next fault of the server could lose what is new since the date in the text.

1. `ops/compose.sh logs --since 48h backup` names the place, `home` or `cloud`, and the reason.
2. Then, by reason:
   - **The second machine does not answer:** is it on? When its address changed, change `BACKUP_HOME`, make `known_hosts`
     anew as [above](#the-second-machine), and run `ops/install.sh`.
   - **Google refuses:** see "The permission has ended" [above](#google-drive).
   - **The place is full:** make room there. The disk of the server is full: `docker image prune` and `df -h` help.
   - **`backup` does not run at all:** `ops/install.sh` starts what stands still.
3. Make a backup by hand, as above. When it works, the text is gone at the next page that is loaded in full. When a trial was
   the reason, make a trial by hand too.

## Restoring

A restore puts the whole of treasury back to the time of the backup: **whatever was entered since then is gone from the
page.** The present database is kept under the name `treasury_before` until the next update or restore.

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
`````

- [ ] **Step 3: Change `README.md`**

The paragraph under "Where the data lives" becomes, on one line:

```markdown
Everything is stored at home, and treasury is reached on a private network only, never from the internet. Data leaves the home in two ways only: an encrypted backup is kept with a cloud company, which cannot read it, and when a user asks the assistant something, what that request needs is sent to an outside AI service. This repository holds code and invented examples only, never real names, figures or documents.
```

Between it and `## Development` comes:

```markdown
## Running it at home

How to install, update, back up and restore treasury is in [docs/operations.md](docs/operations.md).
```

- [ ] **Step 4: Change `docs/development.md`**

After the numbered list under "Start", before `## Commands`:

```markdown
How to run treasury for real is in [operations.md](operations.md).
```

In the table under "Commands", the row of `npm run check` becomes these two:

```markdown
| `npm run check` | Every check a change must pass, except `ops/test.sh`; CI runs both |
| `bash ops/test.sh` | Tries installing, backups, restoring and updating in containers of its own; takes minutes |
```

- [ ] **Step 5: Run the check of Step 1 again, hold every command in the guide against the scripts in the tree, and format**

Expected: `guide: ok`. Every script, function, container, volume and file the guide names exists in `ops/` (apart from `ops/update.sh`). Run `npx prettier --check README.md` (after `npm ci` when `node_modules/` is missing).

- [ ] **Step 6: Commit**

```bash
git add docs/operations.md docs/development.md README.md
git commit -m "docs: how to run treasury at home (#13)"
```

---

---

---

---

---

## Sweep

What review #1 found, as amendment 2 of the spec orders it. The must-fix is the health check. Each change is a patch against `b74bd11`: save it to a file outside the checkout and use `git apply`.

### Task 7: The trial looks at the database, and the small faults of the scripts

**Files:**
- Modify: `ops/compose.yaml`
- Modify: `ops/backup/run.sh`
- Modify: `ops/install.sh`
- Modify: `ops/lib.sh`
- Modify: `ops/restore.sh`
- Test: `ops/test.sh`

**Interfaces:**
- Depends: 5
- Model: standard
- Consumes: the helpers of `ops/test.sh` and `ops/lib.sh` from Task 5, by the names they have there.
- Produces: nothing another task uses. The one temporary file of a restore is `/data/files/.restoring`.

- [ ] **Step 1: Write the failing tests**

`````diff
diff --git a/ops/test.sh b/ops/test.sh
index fe38061..45da0e3 100755
--- a/ops/test.sh
+++ b/ops/test.sh
@@ -78,6 +78,25 @@ now_doing 'when a backup is due'
   echo 'no time' >"$tmp/time"
   backup_due "$tmp/time" "$(date +%s)" || fail 'a file that holds no time does not count as missing'
   backup_due "$tmp/missing" "$(date +%s)" || fail 'a missing file does not count as missing'
+
+  echo 2026-03-10T02:05:00Z >"$tmp/time"
+  ! trial_due "$tmp/time" "$(date --date=2026-04-09T02:05:00Z +%s)" || fail 'a trial is due after 30 days, not on the last of them'
+  trial_due "$tmp/time" "$(date --date=2026-04-09T02:05:01Z +%s)" || fail 'no trial is due after 30 days'
+  trial_due "$tmp/missing" "$(date +%s)" || fail 'no trial is due when there was none'
+)
+
+now_doing 'what is said when Docker cannot start something'
+(
+  compose() { return 1; }
+  expect 1 'Docker could not start everything' '' start_treasury
+)
+
+now_doing 'an app that never works, with a Compose that says it does'
+(
+  compose() { :; }
+  docker() { :; }
+  sleep() { SECONDS=$((SECONDS + 60)); }
+  expect 1 'the app does not answer' '' start_treasury
 )
 
 now_doing 'what Tailscale says about itself'
@@ -206,6 +225,7 @@ same "$(find "$tmp/home" "$tmp/cloud" -type f)" '' 'what was made at the places'
 
 now_doing 'installing'
 expect 0 'copy the folder' 'new\nnew\n' ops/install.sh
+! grep /places/ "$tmp/output" || fail 'the address of a place was printed'
 installed=$(checkout_commit)
 app_runs "$installed"
 same "$(the_mark)" "installed $installed" 'the mark'
@@ -221,12 +241,23 @@ all_of_it() {
   snapshots cloud
 }
 before=$(all_of_it)
+# As after a copy from a USB stick, which keeps no permissions.
+chmod 644 "$settings_dir/backup/id_ed25519"
 expect 0 'copy the folder' '' ops/install.sh
 same "$(all_of_it)" "$before" 'what is installed'
+same "$(stat --format %a "$settings_dir/backup/id_ed25519")" 600 'who may read the key of the second machine'
+
+now_doing 'installing with a password that is not that of the backups'
+cp "$settings" "$tmp/right.env"
+sed --in-place 's/^RESTIC_PASSWORD=.*/RESTIC_PASSWORD=wrong/' "$settings"
+expect 1 'is not the password of the backups at the second machine' 'new\nnew\n' ops/install.sh
+cp "$tmp/right.env" "$settings"
+same "$(all_of_it)" "$before" 'what is installed'
 
 now_doing 'a backup to each place and a trial of it'
 sql treasury "create table invented (what text); insert into invented values ('first')"
-compose exec -T app sh -c 'echo invented >/data/files/invented'
+# The second is what a restore leaves that was killed while it copied.
+compose exec -T app sh -c 'echo invented >/data/files/invented; echo inv >/data/files/.restoring'
 compose exec -T backup bash -c 'rm /data/backup-state/*.ok /data/backup-state/*.verified'
 for place in home cloud; do
   compose exec -T backup bash run.sh "$place"
@@ -236,6 +267,14 @@ same "$(compose exec -T backup bash -c 'cd /data/backup-state && echo *')" \
   'cloud.ok cloud.verified home.ok home.verified installed' 'the state files'
 same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'
 
+now_doing 'a backup of a database that was emptied'
+last_good() { compose exec -T backup cat /data/backup-state/home.ok && snapshots home; }
+before=$(last_good)
+sql treasury 'alter table schema_migrations rename to invented_away'
+expect 1 'the database does not answer, or holds no treasury' '' bash ops/compose.sh exec -T backup bash run.sh home
+sql treasury 'alter table invented_away rename to schema_migrations'
+same "$(last_good)" "$before" 'the last good backup'
+
 now_doing 'a backup to a machine that never says a word'
 compose --progress quiet up --detach silent
 start=$SECONDS
@@ -262,16 +301,19 @@ for place in home cloud; do
   app_runs "$installed"
 done
 [ "$(compose exec -T app stat --format %i /data/files/invented)" != "$cut_short" ] || fail 'a file in use was written to'
-same "$(compose exec -T app ls /data/files)" invented 'the files'
+same "$(compose exec -T app ls -A /data/files)" invented 'the files'
 
 now_doing 'a restore whose last step before the start fails'
 sql treasury "update invented set what = 'changed'"
 # The command of the guide.
 compose exec -T app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts init \
   --household 'Rumah Contoh' --country ID --username budi --display-name 'Budi Contoh' >/dev/null
+# Or the answer of the step before would be read.
+rm --force "$tmp/output"
 code=0
 {
-  until grep --quiet 'Type replace' "$tmp/output" 2>/dev/null; do sleep 0.2; done
+  end=$((SECONDS + 600))
+  until grep --quiet 'Type replace' "$tmp/output" 2>/dev/null || [ "$SECONDS" -ge "$end" ]; do sleep 0.2; done
   # swap writes it after the database has changed the names.
   chmod a-w "$state_dir"
   echo replace
@@ -407,6 +449,13 @@ new_version
 expect 1 'the old version runs as before' '' ops/update.sh
 the_old_version_runs
 
+now_doing 'updating to a version that does not work on the database'
+# What the sign-in reads.
+echo 'alter table sessions rename column user_id to invented;' >"$migration"
+new_version
+expect 1 'the version that was tried does not work' '' ops/update.sh
+the_old_version_runs
+
 now_doing 'updating to a version whose database server does not start'
 sed --in-place "s/^    image: postgres:.*/&\n    command: ['false']/" "$tmp/newest/ops/compose.yaml"
 new_version
@@ -456,9 +505,24 @@ sql treasury 'select count(*) from invented_too' >/dev/null
 same "$(docker image ls --quiet --filter "reference=$COMPOSE_PROJECT_NAME-app" --format '{{.Tag}}' | sort)" \
   "$(printf '%s\n' "$installed" "$new" | sort)" 'the images that are kept'
 
+now_doing 'an update that fails right after the swap'
+echo 'create table invented_three (what text);' >"${migration/29990101/29990102}"
+new_version
+start_update "$tmp/output"
+# swap writes it after the database has changed the names.
+chmod a-w "$state_dir"
+wait "$update" && fail 'an update without an end ended with 0'
+chmod u+w "$state_dir"
+grep --quiet 'run ops/update.sh again' "$tmp/output" || {
+  cat "$tmp/output" >&2
+  fail 'the update did not say what comes next'
+}
+new=$(git -C "$tmp/newest" rev-parse HEAD)
+same "$(checkout_commit)" "$new" 'the checkout'
+
 now_doing 'updating when there is nothing to update'
-compose --progress quiet stop app
 expect 0 'nothing to update' '' ops/update.sh
 app_runs "$new"
+same "$(the_row)" first 'the row'
 
 echo 'test: everything works'
`````

Commit: `git commit -m "test: a trial that fails, and what review #1 found (#13)" -- ops/test.sh`

- [ ] **Step 2: See them fail, all in one run**

The test stops at its first failure, so that a run shows only one. For this run only, let `fail` go on and stop after the must-fix's step. After the empty backup it makes a good one, which the later steps need. Do not commit this:

```bash
cp ops/test.sh <a folder outside the checkout>/test.sh.kept
sed -i -e '/^fail() {$/,/^}$/s/exit 1/return 0/' \
  -e "/^now_doing 'a backup to a machine that never says a word'/i compose exec -T backup bash run.sh home" \
  -e "/^now_doing 'updating to a version whose database server does not start'/i exit 1" ops/test.sh
bash ops/test.sh >"<that folder>/red.log" 2>&1; echo "exit $?" >>"<that folder>/red.log"
```

Run it in the background, because it takes ten to twenty minutes. Only when it has ended: `cp <that folder>/test.sh.kept ops/test.sh`.

Expected: exit code 1, and a line that starts with `test: ` in each of these steps:

| Step | What is reported |
|---|---|
| what is said when Docker cannot start something | the text `Docker could not start everything` is missing |
| an app that never works, with a Compose that says it does | `start_treasury` ended with 0; expected 1 |
| installing | the address of a place was printed |
| installing again | who may read the key of the second machine: expected "600", found "644" |
| a backup of a database that was emptied | expected 1 and the text `the database does not answer, or holds no treasury`; the last good backup is another one |
| (after both restores) | the files: `.restoring` is still there |
| updating to a version that does not work on the database | expected 1; the update ended with 0 |

No failure is expected in "when a backup is due", in "installing with a password that is not that of the backups" and in "an update that fails right after the swap" (which this run does not reach): they guard what works already. `git status` is clean afterwards.

- [ ] **Step 3: Change the scripts**

`````diff
diff --git a/ops/backup/run.sh b/ops/backup/run.sh
index 97b87a4..9d11d1e 100644
--- a/ops/backup/run.sh
+++ b/ops/backup/run.sh
@@ -21,6 +21,9 @@ if [ -n "${2:-}" ] && made=$(read_time "$state/$place.ok" "$(date +%s)") && [ "$
   exit
 fi
 
+# A server whose volume was lost makes an empty database, which must not become the newest good backup.
+psql --dbname=treasury --quiet --tuples-only --command='select from schema_migrations limit 1' >/dev/null ||
+  fail 'the database does not answer, or holds no treasury'
 trap 'rm -f /work/treasury.dump' EXIT
 # The database first: a file is stored before the database names it, so every file it names is still to be read.
 pg_dump --format=custom --compress=0 --file=/work/treasury.dump treasury || fail 'the database could not be written out'
diff --git a/ops/compose.yaml b/ops/compose.yaml
index 7bdfbb5..ce30fe4 100644
--- a/ops/compose.yaml
+++ b/ops/compose.yaml
@@ -3,7 +3,8 @@ name: treasury-prod
 
 x-app: &app
   image: ${COMPOSE_PROJECT_NAME}-app:${TREASURY_COMMIT}
-  # Only the scripts build. A start never does: it would give the checkout's code the name of another version.
+  # The scripts build a version before they start it. Compose would still build an image that is missing, from the code the
+  # checkout is at.
   pull_policy: never
   build:
     context: ..
@@ -13,7 +14,8 @@ x-app: &app
       - CMD
       - node
       - -e
-      - "fetch('http://127.0.0.1:3000/', { redirect: 'manual' }).then((r) => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))"
+      # With an invented session the page has to look into the database; without one it does not.
+      - "fetch('http://127.0.0.1:3000/', { redirect: 'manual', headers: { cookie: 'session=health-check' } }).then((r) => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))"
     interval: 10s
     timeout: 10s
     retries: 6
diff --git a/ops/install.sh b/ops/install.sh
index cade277..9b8bae5 100755
--- a/ops/install.sh
+++ b/ops/install.sh
@@ -24,8 +24,9 @@ make_settings() {
   mkdir -p "$settings_dir/backup"
   chmod 700 "$settings_dir"
   [ -f "$settings" ] || cp "$ops/settings.example" "$settings"
-  chmod 600 "$settings"
   [ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -C treasury-backup -f "$key"
+  # A copy that was put back may have lost this, and ssh takes no key that others can read.
+  chmod 600 "$settings" "$key"
   fill POSTGRES_PASSWORD
 
   [ -n "$(setting SECRET_KEY)" ] || lost+=(SECRET_KEY)
@@ -79,9 +80,10 @@ main() {
     die "treasury is installed at $mark and the checkout is at $head: that is an update, run ops/update.sh"
   say 'building the images'
   compose build app backup
-  # No password is asked inside the container, so this also works when the one in the settings was made anew.
-  compose exec -T db sh -c \
-    'echo "alter user postgres password :'"'new'"'" | psql --username=postgres --quiet --set=ON_ERROR_STOP=1 --set=new="$POSTGRES_PASSWORD"'
+  # No password is asked inside the container, so this also works when the one in the settings was made anew. psql reads the
+  # new one from the environment: every user of the server could read an argument.
+  compose exec -T db bash -c "printf '%s\n' '\getenv new POSTGRES_PASSWORD' \"alter user postgres password :'new'\" |
+    psql --username=postgres --quiet --set=ON_ERROR_STOP=1"
 
   for place in home cloud; do
     # Nothing of treasury runs here yet, so a lock can only be that of a server that is gone.
@@ -109,7 +111,8 @@ main() {
     local typed=
     read -r typed || true
     [ "$typed" = new ] || die 'stopped; nothing was made there'
-    in_backup bash lib.sh "$place" init || die "$(place_name "$place") could not be prepared"
+    # restic would print the address of the place.
+    in_backup bash lib.sh "$place" init >/dev/null || die "$(place_name "$place") could not be prepared"
     answers[$place]=none
   done
 
diff --git a/ops/lib.sh b/ops/lib.sh
index c00f3a8..993e837 100644
--- a/ops/lib.sh
+++ b/ops/lib.sh
@@ -98,6 +98,17 @@ drop_new() {
   sql postgres 'drop database if exists treasury_new with (force)'
 }
 
+# wait_until_healthy <service>: gives it two minutes. Compose can wait too, but some versions report success when the time runs
+# out, and others give up at once on a service that was unhealthy a moment ago.
+wait_until_healthy() {
+  local end=$((SECONDS + 120))
+  until [ -n "$("${apart[@]}" docker ps --quiet --filter "label=com.docker.compose.project=$project" \
+    --filter "label=com.docker.compose.service=$1" --filter health=healthy)" ]; do
+    [ "$SECONDS" -lt "$end" ] || return 1
+    sleep 2
+  done
+}
+
 # prepare_new <commit> <command...>: makes treasury_new, fills it with the command, brings it to the version of the commit
 # and tries that version on it. The running database is not touched.
 prepare_new() {
@@ -107,7 +118,7 @@ prepare_new() {
   "$@"
   compose --progress quiet run --rm --no-deps -T app-check node scripts/migrate.mjs
   write_mark treasury_new "$TREASURY_COMMIT"
-  if ! compose --progress quiet up --detach --wait --wait-timeout 120 app-check; then
+  if ! { compose --progress quiet up --detach app-check && wait_until_healthy app-check; }; then
     compose logs --no-log-prefix --tail 50 app-check >&2
     say 'the version that was tried does not work; its last messages are above' >&2
     return 1
@@ -133,8 +144,11 @@ end_connections() {
 start_treasury() {
   local services=() failed=
   [ -z "${OPS_NO_TAILSCALE:-}" ] || services=(db app backup)
-  compose --progress quiet up --detach "${services[@]}" || failed=1
-  if ! compose --progress quiet up --detach --no-recreate --wait --wait-timeout 120 app; then
+  compose --progress quiet up --detach "${services[@]}" || {
+    say 'Docker could not start everything; its message is above. Look at: ops/compose.sh ps --all' >&2
+    failed=1
+  }
+  if ! { compose --progress quiet up --detach --no-recreate app && wait_until_healthy app; }; then
     say 'the app does not answer. Look at: ops/compose.sh logs app' >&2
     failed=1
   fi
diff --git a/ops/restore.sh b/ops/restore.sh
index 75a15e4..d5a6353 100755
--- a/ops/restore.sh
+++ b/ops/restore.sh
@@ -62,23 +62,26 @@ users_in() {
 }
 
 # Files of the present treasury are in use, so none is written to: each that is missing or differs is made beside its
-# place, and takes it when it is whole and on the disk.
+# place, and takes it when it is whole and on the disk. A copy that was cut off is removed by the next restore, and is never
+# taken from a backup.
 copy_files() {
   in_restore bash -euo pipefail -c '
+    new=/data/files/.restoring
+    rm --force "$new"
     cd /work/restore/data/files
     find . -type d -print0 | while IFS= read -r -d "" folder; do
       mkdir -p "/data/files/$folder"
       chown --reference="$folder" "/data/files/$folder"
       chmod --reference="$folder" "/data/files/$folder"
     done
-    find . -type f -print0 | while IFS= read -r -d "" file; do
+    find . -type f ! -path ./.restoring -print0 | while IFS= read -r -d "" file; do
       ! cmp --silent "$file" "/data/files/$file" || continue
-      cp --archive "$file" "/data/files/$file.new" || {
-        rm --force "/data/files/$file.new"
+      cp --archive "$file" "$new" || {
+        rm --force "$new"
         exit 1
       }
-      sync "/data/files/$file.new"
-      mv "/data/files/$file.new" "/data/files/$file"
+      sync "$new"
+      mv "$new" "/data/files/$file"
     done
     sync --file-system /data/files'
 }
`````

- [ ] **Step 4: Check that the password is on no command line**

Run: `grep -n 'set=new' ops/install.sh`
Expected: nothing. (Before Step 3 it finds the line that hands the password to `psql` as an argument.)

- [ ] **Step 5: Commit**

The test takes the committed state of the checkout, so commit before you run it.

```bash
git add ops
git commit -m "fix: a new version is tried on the database before it takes over, and small faults of the scripts (#13)"
```

- [ ] **Step 6: Run the whole test**

Run, in the background: `bash ops/test.sh >"<a folder outside the checkout>/green.log" 2>&1; echo "exit $?" >>"<that folder>/green.log"`
Expected: `test: everything works`, then `exit 0`. Nothing named `treasury-ops-test-*` is left in Docker. `npx prettier --check ops` passes.

### Task 8: The guide's missing sentences, and the notice's other way round

**Files:**
- Modify: `docs/operations.md`
- Test: `src/components/ui/backup-notice.test.ts`

**Interfaces:**
- Depends: 6
- Model: cheapest
- Consumes: the headings of `docs/operations.md` from Task 6.
- Produces: nothing another task uses.

- [ ] **Step 1: Write the test that is missing**

`````diff
diff --git a/src/components/ui/backup-notice.test.ts b/src/components/ui/backup-notice.test.ts
index 85a3b16..08083a2 100644
--- a/src/components/ui/backup-notice.test.ts
+++ b/src/components/ui/backup-notice.test.ts
@@ -105,6 +105,8 @@ test('names the older of the last good backups in the time zone of the settings,
   await writeFile(path.join(folder, 'home.ok'), '2026-03-09T18:00:00Z\n')
   await writeFile(path.join(folder, 'cloud.ok'), '2026-03-11T18:00:00Z\n')
   expect(await shown()).toContain('Last good backup: March 10, 2026. Tell')
+  await writeFile(path.join(folder, 'home.ok'), '2026-03-12T18:00:00Z\n')
+  expect(await shown()).toContain('Last good backup: March 12, 2026. Tell')
   await rm(path.join(folder, 'cloud.ok'))
   expect(await shown()).toContain('Last good backup: –. Tell')
 })
`````

- [ ] **Step 2: See that it catches the fault it is for**

In `src/components/ui/backup-notice.tsx`, for a moment, let the text use the time of `home.ok` alone. Run `npm test -- src/components/ui/backup-notice.test.ts`; the test "names the older of the last good backups" fails with "March 12, 2026" expected and "March 13, 2026" found. Put the file back with `git checkout -- src/components/ui/backup-notice.tsx` and run it again.
Expected: every test of the file passes, and `git status` shows the test file only.

- [ ] **Step 3: Check that the guide lacks the three things**

Run: `grep -c 'tells devices apart\|docker builder prune\|counts again too' docs/operations.md`
Expected: `0`

- [ ] **Step 4: Change `docs/operations.md`**

`````diff
diff --git a/docs/operations.md b/docs/operations.md
index 6a2feb9..5b12165 100644
--- a/docs/operations.md
+++ b/docs/operations.md
@@ -64,6 +64,11 @@ ops/compose.sh exec app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scri
   --household "<name>" --country <two letters, such as ID> --username <user name> --display-name "<name>"
 ```
 
+Then see that treasury tells devices apart. On one device, signed out, sign in with a wrong password until it says that there
+were too many attempts; this ends by itself after 15 minutes. On another device the same user must still be able to sign in.
+When that one is locked too, Tailscale does not pass on who is asking, and anybody on the network could lock everybody out:
+report it before you enter anything real.
+
 ## The private network
 
 Done once, in the [admin console of Tailscale](https://login.tailscale.com/admin). If you use Tailscale for something else
@@ -203,7 +208,10 @@ but the next fault of the server could lose what is new since the date in the te
    - **The second machine does not answer:** is it on? When its address changed, change `BACKUP_HOME`, make `known_hosts`
      anew as [above](#the-second-machine), and run `ops/install.sh`.
    - **Google refuses:** see "The permission has ended" [above](#google-drive).
-   - **The place is full:** make room there. The disk of the server is full: `docker image prune` and `df -h` help.
+   - **The place is full:** make room there.
+   - **The disk of the server is full:** `df -h` shows it. `docker image prune` helps, and `docker builder prune` helps more,
+     because every update leaves something in Docker's build cache. Both clean up after everything on that server, not after
+     treasury only, and neither removes anything that runs.
    - **`backup` does not run at all:** `ops/install.sh` starts what stands still.
 3. Make a backup by hand, as above. When it works, the text is gone at the next page that is loaded in full. When a trial was
    the reason, make a trial by hand too.
@@ -213,6 +221,9 @@ but the next fault of the server could lose what is new since the date in the te
 A restore puts the whole of treasury back to the time of the backup: **whatever was entered since then is gone from the
 page.** The present database is kept under the name `treasury_before` until the next update or restore.
 
+**What was taken away since then counts again too:** a user who was switched off, access that was taken back, a sign-in that
+was reset. Do each of these again right after the restore.
+
 **On the same server:**
 
 1. `ops/restore.sh home`, or `cloud`. For another backup than the newest, list them as above and add the `ID`:
`````

Run the command of Step 3 again. Expected: `3`. `npx prettier --check docs src/components/ui` passes.

- [ ] **Step 5: Commit**

```bash
git add docs/operations.md src/components/ui/backup-notice.test.ts
git commit -m "docs: what a restore brings back, a full disk, and a first look at the lock (#13)"
```
