#!/usr/bin/env bash
# Runs Docker Compose for treasury at home: ops/compose.sh <what Docker Compose takes>.
# TREASURY_COMMIT in the environment asks for another version than the running one.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ -f "$settings" ] || die "there is no $settings; ops/install.sh makes it"
if [ -z "${TREASURY_COMMIT:-}" ] && [ -f "$state_dir/running.env" ]; then
  . "$state_dir/running.env"
fi
[ -n "${TREASURY_COMMIT:-}" ] || die 'no version is known to run; ops/update.sh finds it out'

# Docker Compose prefers its environment to the settings file, so none of their names may be in it.
while IFS= read -r line; do
  [[ $line =~ ^([A-Za-z_][A-Za-z0-9_]*)= ]] && unset "${BASH_REMATCH[1]}"
done < <(cat "$ops/settings.example" "$settings")

files=(--file "$ops/compose.yaml")
[ -z "${OPS_EXTRA_COMPOSE:-}" ] || files+=(--file "$OPS_EXTRA_COMPOSE")

export TREASURY_COMMIT OPS_SETTINGS_DIR=$settings_dir
# Otherwise every build puts its time into the image, and installing again would replace containers that did not change.
export BUILDX_NO_DEFAULT_ATTESTATIONS=1
exec docker compose --env-file "$settings" "${files[@]}" "$@"
