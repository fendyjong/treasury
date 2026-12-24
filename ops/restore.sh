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
# place, and takes it when it is whole and on the disk. A copy that was cut off is removed by the next restore, and is never
# taken from a backup.
copy_files() {
  in_restore bash -euo pipefail -c '
    new=/data/files/.restoring
    rm --force "$new"
    cd /work/restore/data/files
    find . -type d -print0 | while IFS= read -r -d "" folder; do
      mkdir -p "/data/files/$folder"
      chown --reference="$folder" "/data/files/$folder"
      chmod --reference="$folder" "/data/files/$folder"
    done
    find . -type f ! -path ./.restoring -print0 | while IFS= read -r -d "" file; do
      ! cmp --silent "$file" "/data/files/$file" || continue
      cp --archive "$file" "$new" || {
        rm --force "$new"
        exit 1
      }
      sync "$new"
      mv "$new" "/data/files/$file"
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
