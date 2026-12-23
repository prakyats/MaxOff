#!/usr/bin/env bash
# "Nothing lost" for two builds, from nothing: checks each out beside this one, builds it, makes one
# database with the new build's migrations and the same rows for both, reads every page of each as
# every role, and writes the table (docs/runbooks/page-inventory.md). Local stack only; **it resets
# the local database.**
#
#   scripts/page-inventory.sh <live ref> <new ref> [folder]
#
# The table is <folder>/<live>-to-<new>.md. A build is made once: its checkout stays in
# <folder>/checkouts. Not across midnight in India: "today" would be another day for the second build.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
live="$(git -C "$root" rev-parse --verify "$1^{commit}")"
new="$(git -C "$root" rev-parse --verify "$2^{commit}")"
folder="$(mkdir -p "${3:-$root/../page-inventory}" && cd "${3:-$root/../page-inventory}" && pwd)"
inventory="$root/scripts/page-inventory.mjs"
ids="$folder/${live:0:8}-to-${new:0:8}-ids.json"

# What `next build` and `next start` need: the local stack's own keys and throwaway values, as the
# flow tests use (playwright.config.ts).
env="$(cd "$root" && pnpm exec supabase status -o env 2>/dev/null)"
value() { sed -nE "s/^$1=\"?([^\"]*)\"?$/\1/p" <<<"$env"; }
export NEXT_PUBLIC_SUPABASE_URL SUPABASE_SECRET_KEY NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY DB_URL
NEXT_PUBLIC_SUPABASE_URL="$(value API_URL)"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$(value PUBLISHABLE_KEY)"
SUPABASE_SECRET_KEY="$(value SECRET_KEY)"
DB_URL="$(value DB_URL)"
export NEXT_PUBLIC_APP_ENV=local GITHUB_SHA=inventory NEXT_TELEMETRY_DISABLED=1 CRON_SECRET=inventory-only
export S3_ENDPOINT=http://127.0.0.1:9000 S3_BUCKET=maxoff S3_ACCESS_KEY_ID=maxoff S3_SECRET_ACCESS_KEY=maxoff-local-secret S3_REGION=auto
export GOOGLE_OAUTH_CLIENT_ID=inventory-only.apps.googleusercontent.com GOOGLE_OAUTH_CLIENT_SECRET=inventory-only
export DRIVE_TOKEN_KEY=ZTJlLW9ubHktZHJpdmUtdG9rZW4ta2V5LTMyLWJ5dGVzIQ== UPLOAD_LINK_KEY=ZTJlLW9ubHktdXBsb2FkLWxpbmsta2V5LTMyYnl0ZXM=

build() { # <sha> <port>
  local tree="$folder/checkouts/$1"
  [ -d "$tree" ] || git -C "$root" worktree add --detach "$tree" "$1" >/dev/null
  [ -f "$tree/.next/BUILD_ID" ] && return
  echo "${1:0:8}: building"
  (cd "$tree" && pnpm install --frozen-lockfile --prefer-offline >/dev/null &&
    NEXT_PUBLIC_APP_URL="http://localhost:$2" pnpm build >"$folder/${1:0:8}-build.log" 2>&1)
}

servers=()
trap 'for server in "${servers[@]}"; do kill "$server" 2>/dev/null || true; done' EXIT
serve() { # <sha> <port>
  (cd "$folder/checkouts/$1" && NEXT_PUBLIC_APP_URL="http://localhost:$2" exec node node_modules/next/dist/bin/next start --port "$2") \
    >"$folder/${1:0:8}-server.log" 2>&1 &
  servers+=("$!")
  until curl -sf -o /dev/null "http://localhost:$2/login"; do
    sleep 0.5
    kill -0 "${servers[-1]}"
  done
}

read_both() { # [--scene <name>]
  echo "reading ${2:-every page}"
  node "$inventory" read --base http://localhost:3201 --source "$folder/checkouts/$live" --ids "$ids" --out "$folder/$live" "$@"
  node "$inventory" read --base http://localhost:3202 --source "$folder/checkouts/$new" --ids "$ids" --out "$folder/$new" "$@"
}

build "$live" 3201
build "$new" 3202
echo "the database"
(cd "$folder/checkouts/$new" && pnpm exec supabase db reset >"$folder/${new:0:8}-reset.log" 2>&1)
serve "$live" 3201
serve "$new" 3202
rm -rf "${folder:?}/$live" "${folder:?}/$new"

read_both --scene "nothing there yet"
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$root/scripts/measure-seed.sql" >/dev/null
node "$inventory" rows --out "$ids"
read_both
for scene in "first requests decided" "only tasks left"; do
  node "$inventory" rows --scene "$scene" --ids "$ids"
  read_both --scene "$scene"
done

table="$folder/${live:0:8}-to-${new:0:8}.md"
node "$inventory" compare --live "$folder/$live" --new "$folder/$new" \
  --liveName "$1 (${live:0:8})" --newName "$2 (${new:0:8})" --out "$table"
echo "$table"
