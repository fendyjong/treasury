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

# A server whose volume was lost makes an empty database, which must not become the newest good backup.
psql --dbname=treasury --quiet --tuples-only --command='select from schema_migrations limit 1' >/dev/null ||
  fail 'the database does not answer, or holds no treasury'
trap 'rm -f /work/treasury.dump /work/restic.err' EXIT
# The database first: a file is stored before the database names it, so every file it names is still to be read.
pg_dump --format=custom --compress=0 --file=/work/treasury.dump treasury || fail 'the database could not be written out'
# Removes only the locks of runs that stopped halfway.
restic_at "$place" unlock || fail 'the place does not answer'
code=0
restic_at "$place" backup --host treasury /work/treasury.dump /data/files 2>/work/restic.err || code=$?
cat /work/restic.err >&2
# With 3 there is a backup, but something could not be read. Only a file that the app removed meanwhile may be missing.
if [ "$code" -eq 3 ] && only_vanished /work/restic.err; then
  echo "backup to $place: made, but files were removed while it ran" >&2
elif [ "$code" -ne 0 ]; then
  fail 'restic could not finish'
fi
write_time "$state/$place.ok"
echo "backup to $place: done"
restic_at "$place" forget --host treasury --keep-within 30d --keep-daily 30 --keep-monthly 12 --keep-yearly unlimited \
  --prune || echo "backup to $place: the backup is good, but old ones could not be removed" >&2
