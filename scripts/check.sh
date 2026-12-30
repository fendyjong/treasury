#!/usr/bin/env bash
# Every check a change must pass, in order; stops at the first that fails. Run it as `npm run check`.
set -euo pipefail
cd "$(dirname "$0")/.."

wanted=$(cut -d. -f1 .nvmrc)
running=$(node -p 'process.versions.node.split(".")[0]')
if [ "$running" != "$wanted" ]; then
  echo "check: warning: this is Node $running, CI uses Node $wanted (.nvmrc)" >&2
fi

step() {
  printf '\n== %s\n' "$*"
  "$@"
}

# npm writes node_modules/.package-lock.json at the end of an install.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  step npm ci
fi

step node scripts/check-real-data.mjs
step npm run lint
step npm run db:types
changed=$(git status --porcelain -- src/db/types.ts)
if [ -n "$changed" ]; then
  echo 'check: src/db/types.ts was stale: run `npm run db:types` and commit the result' >&2
  exit 1
fi
step npm run typecheck
step npm test
step npx playwright install chromium
step npm run test:e2e
