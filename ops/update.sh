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
  # So that a second signal cannot end the script before `give_up` begins.
  trap 'exit 1' INT TERM HUP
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
