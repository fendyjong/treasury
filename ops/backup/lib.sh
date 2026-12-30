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

# only_vanished <file>: restic's standard error in it tells of files that were gone when restic opened them, and of nothing else
only_vanished() {
  local gone='^error: .* /data/files/[^ ]+: no such file or directory$'
  local warning='^Warning: at least one source file could not be read$'
  grep --quiet --extended-regexp "$gone" "$1" && ! grep --quiet --invert-match --extended-regexp "$gone|$warning" "$1"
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
