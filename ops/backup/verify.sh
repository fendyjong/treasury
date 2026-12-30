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
