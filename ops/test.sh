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
