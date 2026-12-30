#!/usr/bin/env bash
# Starts the development database and waits until it answers.
set -euo pipefail
cd "$(dirname "$0")/.."

exec bash scripts/with-env.sh docker compose up -d --wait db
