#!/usr/bin/env bash
# Puts a backup in the place of the present treasury: ops/restore.sh <home|cloud> [<snapshot>], the newest when none is named.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

# Runs when a step before the swap fails: what was there goes on.
give_up() {
  trap - EXIT
  set +e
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
  if [ -z "$(sql "$1" "select to_regclass('public.users')")" ]; then
    echo 'no such table'
  else
    sql "$1" 'select count(*) from users'
  fi
}

main() {
  local head other there found typed= filter=()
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
  say "the backup is from $found"
  echo "The newest backup at $(place_name "$other"): $there"
  echo "Users in the backup: $(users_in treasury_new)"
  echo "Users in the present treasury: $(users_in treasury)"
  echo 'Type replace to put the backup in the place of the present treasury, anything else to stop:'
  read -r typed || true
  [ "$typed" = replace ]

  doing='putting the backup in place'
  compose --progress quiet stop app
  in_restore cp --archive /work/restore/data/files/. /data/files/
  swap "$head"
  trap - EXIT
  # Nothing may keep treasury from starting now.
  write_installed || say 'the time of the restore could not be written down' >&2
  in_restore rm -rf /work/restore || say 'the loaded backup could not be removed' >&2
  start_treasury || die 'the backup is in place, but treasury does not work as it should'
  say "treasury is as it was at $found"
}

place=${1:-}
snapshot=${2:-latest}
[[ $place =~ ^(home|cloud)$ ]] || die 'name the place: ops/restore.sh <home|cloud> [<snapshot>]'
take_lock "$@"
main
