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

  echo 2026-03-10T02:05:00Z >"$tmp/time"
  ! trial_due "$tmp/time" "$(date --date=2026-04-09T02:05:00Z +%s)" || fail 'a trial is due after 30 days, not on the last of them'
  trial_due "$tmp/time" "$(date --date=2026-04-09T02:05:01Z +%s)" || fail 'no trial is due after 30 days'
  trial_due "$tmp/missing" "$(date +%s)" || fail 'no trial is due when there was none'
)

now_doing 'what restic says when files were removed while it ran'
(
  . "$ops/backup/lib.sh"
  # excused <line>...: whether a backup counts for which restic wrote these lines; prints yes or no
  excused() {
    printf '%s\n' "$@" >"$tmp/restic.err"
    if only_vanished "$tmp/restic.err"; then echo yes; else echo no; fi
  }
  opened='error: open /data/files/invented-1: no such file or directory'
  listed='error: incomplete metadata for /data/files/invented-2: xattr.list /data/files/invented-2: no such file or directory'
  denied='error: open /data/files/invented-3: permission denied'
  warning='Warning: at least one source file could not be read'
  same "$(excused "$opened" "$warning")" yes 'a file that was gone when it was opened'
  same "$(excused "$listed" "$warning")" yes 'a file that was gone when its attributes were read'
  same "$(excused "$opened" "$listed" "$warning")" yes 'two files that were gone'
  same "$(excused "$opened" "$denied" "$warning")" no 'a file that was gone beside one that may not be read'
  same "$(excused "$denied" "$warning")" no 'a file that may not be read'
  same "$(excused "$opened" '/work/treasury.dump does not exist, skipping' "$warning")" no 'a file that was gone beside a missing database'
  same "$(excused 'error: open /work/treasury.dump: no such file or directory' "$warning")" no 'a database that was gone'
  same "$(excused "$warning")" no 'the warning alone'
  : >"$tmp/restic.err"
  ! only_vanished "$tmp/restic.err" || fail 'a backup counts for which restic wrote nothing'
)

now_doing 'what is said when Docker cannot start something'
(
  compose() { return 1; }
  expect 1 'Docker could not start everything' '' start_treasury
)

now_doing 'an app that never works, with a Compose that says it does'
(
  compose() { :; }
  docker() { :; }
  sleep() { SECONDS=$((SECONDS + 60)); }
  expect 1 'the app does not answer' '' start_treasury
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
! grep /places/ "$tmp/output" || fail 'the address of a place was printed'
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
# As after a copy from a USB stick, which keeps no permissions.
chmod 644 "$settings_dir/backup/id_ed25519"
expect 0 'copy the folder' '' ops/install.sh
same "$(all_of_it)" "$before" 'what is installed'
same "$(stat --format %a "$settings_dir/backup/id_ed25519")" 600 'who may read the key of the second machine'

now_doing 'installing with a password that is not that of the backups'
cp "$settings" "$tmp/right.env"
sed --in-place 's/^RESTIC_PASSWORD=.*/RESTIC_PASSWORD=wrong/' "$settings"
expect 1 'is not the password of the backups at the second machine' 'new\nnew\n' ops/install.sh
cp "$tmp/right.env" "$settings"
same "$(all_of_it)" "$before" 'what is installed'

now_doing 'a backup to each place and a trial of it'
sql treasury "create table invented (what text); insert into invented values ('first')"
# The second is what a restore leaves that was killed while it copied.
compose exec -T app sh -c 'echo invented >/data/files/invented; echo inv >/data/files/.restoring'
compose exec -T backup bash -c 'rm /data/backup-state/*.ok /data/backup-state/*.verified'
for place in home cloud; do
  compose exec -T backup bash run.sh "$place"
  compose exec -T backup bash verify.sh "$place"
done
same "$(compose exec -T backup bash -c 'cd /data/backup-state && echo *')" \
  'cloud.ok cloud.verified home.ok home.verified installed' 'the state files'
same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'

now_doing 'a backup while files are removed'
# Stands in front of restic. It makes the backup, then says that one file could not be read, for the reason in $REASON, and
# ends with $STATUS.
# Not with compose, which reads no input.
bash ops/compose.sh exec -T backup bash -c 'mkdir /tmp/stand-in && cat >/tmp/stand-in/restic && chmod +x /tmp/stand-in/restic' <<'EOT'
#!/usr/bin/env bash
/usr/local/bin/restic "$@" || exit
[[ " $* " == *' backup '* ]] || exit 0
echo "error: open /data/files/invented-1: $REASON" >&2
echo 'Warning: at least one source file could not be read' >&2
exit "$STATUS"
EOT
# backup_beside <reason> <place> [<status>]: a backup with the stand-in, which ends with 3 when no status is given
backup_beside() {
  bash ops/compose.sh exec -T --env "REASON=$1" --env "STATUS=${3:-3}" backup \
    bash -c 'PATH=/tmp/stand-in:$PATH exec bash run.sh "$1"' - "$2"
}
last_time() { compose exec -T backup cat "/data/backup-state/$1.ok"; }
for place in home cloud; do
  count=$(snapshots "$place" | wc -l)
  compose exec -T backup rm "/data/backup-state/$place.ok"
  expect 0 'made, but files were removed while it ran' '' backup_beside 'no such file or directory' "$place"
  same "$(snapshots "$place" | wc -l)" "$((count + 1))" "the backups at $place"
  before=$(last_time "$place")
  expect 1 'restic could not finish' '' backup_beside 'permission denied' "$place"
  expect 1 'restic could not finish' '' backup_beside 'no such file or directory' "$place" 1
  same "$(last_time "$place")" "$before" "the time of the last good backup at $place"
done
compose exec -T backup rm -r /tmp/stand-in
same "$(compose exec -T backup ls /work)" lock 'what backups leave behind'

now_doing 'a backup of a database that was emptied'
last_good() { compose exec -T backup cat /data/backup-state/home.ok && snapshots home; }
before=$(last_good)
sql treasury 'alter table schema_migrations rename to invented_away'
expect 1 'the database does not answer, or holds no treasury' '' bash ops/compose.sh exec -T backup bash run.sh home
sql treasury 'alter table invented_away rename to schema_migrations'
same "$(last_good)" "$before" 'the last good backup'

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
same "$(compose exec -T app ls -A /data/files)" invented 'the files'

now_doing 'a restore whose last step before the start fails'
sql treasury "update invented set what = 'changed'"
# The command of the guide.
compose exec -T app node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.ts init \
  --household 'Rumah Contoh' --country ID --username budi --display-name 'Budi Contoh' >/dev/null
# Or the answer of the step before would be read.
rm --force "$tmp/output"
code=0
{
  end=$((SECONDS + 600))
  until grep --quiet 'Type replace' "$tmp/output" 2>/dev/null || [ "$SECONDS" -ge "$end" ]; do sleep 0.2; done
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

now_doing 'updating to a version that does not work on the database'
# What the sign-in reads.
echo 'alter table sessions rename column user_id to invented;' >"$migration"
new_version
expect 1 'the version that was tried does not work' '' ops/update.sh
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

now_doing 'an update that fails right after the swap'
echo 'create table invented_three (what text);' >"${migration/29990101/29990102}"
new_version
start_update "$tmp/output"
# swap writes it after the database has changed the names.
chmod a-w "$state_dir"
wait "$update" && fail 'an update without an end ended with 0'
chmod u+w "$state_dir"
grep --quiet 'run ops/update.sh again' "$tmp/output" || {
  cat "$tmp/output" >&2
  fail 'the update did not say what comes next'
}
new=$(git -C "$tmp/newest" rev-parse HEAD)
same "$(checkout_commit)" "$new" 'the checkout'

now_doing 'updating when there is nothing to update'
expect 0 'nothing to update' '' ops/update.sh
app_runs "$new"
same "$(the_row)" first 'the row'

echo 'test: everything works'
