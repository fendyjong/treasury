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

# wait_until_healthy <service>: gives it two minutes. Compose can wait too, but some versions report success when the time runs
# out, and others give up at once on a service that was unhealthy a moment ago.
wait_until_healthy() {
  local end=$((SECONDS + 120))
  until [ -n "$("${apart[@]}" docker ps --quiet --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$1" --filter health=healthy)" ]; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 2
  done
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
  if ! { compose --progress quiet up --detach app-check && wait_until_healthy app-check; }; then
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
  compose --progress quiet up --detach "${services[@]}" || {
    say 'Docker could not start everything; its message is above. Look at: ops/compose.sh ps --all' >&2
    failed=1
  }
  if ! { compose --progress quiet up --detach --no-recreate app && wait_until_healthy app; }; then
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
