#!/usr/bin/env bash
# "Nothing lost" for two builds, from nothing: checks each out beside this one, builds it, gives it its
# own database and the same rows, reads every page as every role, and writes the table
# (docs/runbooks/page-inventory.md). Local stack only; it resets the local database.
#
#   scripts/page-inventory.sh <live ref> <new ref> [folder]
#
# The table is <folder>/<live>-to-<new>.md. A build already read is not read again: delete its folder
# (<folder>/<sha>) to read it once more.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
live="$(git -C "$root" rev-parse --verify "$1^{commit}")"
new="$(git -C "$root" rev-parse --verify "$2^{commit}")"
folder="$(mkdir -p "${3:-$root/../page-inventory}" && cd "${3:-$root/../page-inventory}" && pwd)"

supabase_env() { (cd "$1" && pnpm exec supabase status -o env 2>/dev/null); }
value() { sed -nE "s/^$1=\"?([^\"]*)\"?$/\1/p"; }

# What `next build` and `next start` need: the local stack's own keys and throwaway values, as the
# flow tests use (playwright.config.ts).
settings() {
  local env
  env="$(supabase_env "$1")"
  export NEXT_PUBLIC_SUPABASE_URL SUPABASE_SECRET_KEY NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY DB_URL
  NEXT_PUBLIC_SUPABASE_URL="$(value API_URL <<<"$env")"
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$(value PUBLISHABLE_KEY <<<"$env")"
  SUPABASE_SECRET_KEY="$(value SECRET_KEY <<<"$env")"
  DB_URL="$(value DB_URL <<<"$env")"
  export NEXT_PUBLIC_APP_ENV=local NEXT_PUBLIC_APP_URL="http://localhost:$2" GITHUB_SHA=inventory NEXT_TELEMETRY_DISABLED=1
  export S3_ENDPOINT=http://127.0.0.1:9000 S3_BUCKET=maxoff S3_ACCESS_KEY_ID=maxoff S3_SECRET_ACCESS_KEY=maxoff-local-secret S3_REGION=auto
  export GOOGLE_OAUTH_CLIENT_ID=inventory-only.apps.googleusercontent.com GOOGLE_OAUTH_CLIENT_SECRET=inventory-only
  export DRIVE_TOKEN_KEY=ZTJlLW9ubHktZHJpdmUtdG9rZW4ta2V5LTMyLWJ5dGVzIQ== UPLOAD_LINK_KEY=ZTJlLW9ubHktdXBsb2FkLWxpbmsta2V5LTMyYnl0ZXM=
  export CRON_SECRET=inventory-only
}

# One build: its checkout (kept, so a second run builds nothing), its database, its reading.
read_build() {
  local sha="$1" port="$2" tree="$folder/checkouts/$1" out="$folder/$1"
  if [ -f "$out/done" ]; then echo "$sha: read already"; return; fi
  [ -d "$tree" ] || git -C "$root" worktree add --detach "$tree" "$sha" >/dev/null
  (cd "$tree" && pnpm install --frozen-lockfile --prefer-offline >/dev/null)
  settings "$tree" "$port"
  [ -f "$tree/.next/BUILD_ID" ] || (cd "$tree" && echo "$sha: building" && pnpm build >"$folder/$sha-build.log" 2>&1)
  echo "$sha: the database"
  (cd "$tree" && pnpm exec supabase db reset >"$folder/$sha-reset.log" 2>&1)
  psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$root/scripts/measure-seed.sql" >/dev/null
  mkdir -p "$out"
  node "$root/scripts/page-inventory.mjs" rows --out "$out/ids.json"
  (cd "$tree" && exec pnpm exec next start --port "$port") >"$folder/$sha-server.log" 2>&1 &
  local server=$!
  trap 'kill $server 2>/dev/null || true' EXIT
  until curl -sf -o /dev/null "http://localhost:$port/login"; do sleep 0.5; kill -0 $server; done
  node "$root/scripts/page-inventory.mjs" read --base "http://localhost:$port" --source "$tree" --ids "$out/ids.json" --out "$out"
  kill $server; wait $server 2>/dev/null || true
  trap - EXIT
  touch "$out/done"
}

read_build "$live" 3201
read_build "$new" 3202
node "$root/scripts/page-inventory.mjs" compare --live "$folder/$live" --new "$folder/$new" \
  --liveName "$1 (${live:0:8})" --newName "$2 (${new:0:8})" --out "$folder/${live:0:8}-to-${new:0:8}.md"
echo "$folder/${live:0:8}-to-${new:0:8}.md"
