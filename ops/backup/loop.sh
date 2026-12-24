#!/usr/bin/env bash
# Looks every hour whether a backup or a trial restore is due. A failure at one place does not stop the other.
set -uo pipefail
cd "$(dirname "$0")" || exit
. ./lib.sh

while true; do
  for place in home cloud; do
    now=$(date +%s)
    if backup_due "$state/$place.ok" "$now"; then
      # With the time: install.sh, or somebody by hand, may be making the same backup while this one waits for its turn.
      bash run.sh "$place" "$now" || echo "backup to $place: failed, and tried again in an hour" >&2
    fi
    if trial_due "$state/$place.verified" "$(date +%s)"; then
      bash verify.sh "$place" || echo "trial restore from $place: failed, and tried again in an hour" >&2
    fi
  done
  sleep 3600
done
