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
  [ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -C treasury-backup -f "$key"
  # A copy that was put back may have lost this, and ssh takes no key that others can read.
  chmod 600 "$settings" "$key"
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
  # No password is asked inside the container, so this also works when the one in the settings was made anew. psql reads the
  # new one from the environment: every user of the server could read an argument.
  compose exec -T db bash -c "printf '%s\n' '\getenv new POSTGRES_PASSWORD' \"alter user postgres password :'new'\" |
    psql --username=postgres --quiet --set=ON_ERROR_STOP=1"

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
    # restic would print the address of the place.
    in_backup bash lib.sh "$place" init >/dev/null || die "$(place_name "$place") could not be prepared"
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
