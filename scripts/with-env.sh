#!/usr/bin/env bash
# Runs a command with treasury's settings: with-env.sh <command> [argument...]
# They come from one file outside every checkout. A variable the environment already holds wins,
# and an empty value counts as unset.
set -euo pipefail

settings="${XDG_CONFIG_HOME:-$HOME/.config}/treasury/dev.env"

if [ -f "$settings" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    [[ $line =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.+)$ ]] || continue
    name=${BASH_REMATCH[1]}
    [ -n "${!name:-}" ] || export "$name=${BASH_REMATCH[2]}"
  done <"$settings"
fi

if [ -z "${DATABASE_URL:-}" ]; then
  missing=()
  [ -n "${DB_PORT:-}" ] || missing+=(DB_PORT)
  [ -n "${POSTGRES_PASSWORD:-}" ] || missing+=(POSTGRES_PASSWORD)
  if [ ${#missing[@]} -gt 0 ]; then
    [ -f "$settings" ] || echo "with-env: there is no settings file $settings" >&2
    echo "with-env: not set: ${missing[*]}. .env.example is the template of $settings" >&2
    exit 1
  fi
  export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$DB_PORT/treasury_dev"
fi

exec "$@"
