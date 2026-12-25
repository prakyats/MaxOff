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
studio="$folder/${live:0:8}-to-${new:0:8}-studio.json"

# What `next build` and `next start` need: the local stack's own keys and throwaway values, as the
# flow tests use (playwright.config.ts).
env="$(cd "$root" && pnpm exec supabase status -o env 2>/dev/null)"
value() { sed -nE "s/^$1=\"?([^\"]*)\"?$/\1/p" <<<"$env"; }
export NEXT_PUBLIC_SUPABASE_URL SUPABASE_SECRET_KEY NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY DB_URL JWT_SECRET
NEXT_PUBLIC_SUPABASE_URL="$(value API_URL)"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$(value PUBLISHABLE_KEY)"
SUPABASE_SECRET_KEY="$(value SECRET_KEY)"
DB_URL="$(value DB_URL)"
JWT_SECRET="$(value JWT_SECRET)"
export NEXT_PUBLIC_APP_ENV=local GITHUB_SHA=inventory NEXT_TELEMETRY_DISABLED=1 CRON_SECRET=inventory-only
export S3_ENDPOINT=http://127.0.0.1:9000 S3_BUCKET=maxoff S3_ACCESS_KEY_ID=maxoff S3_SECRET_ACCESS_KEY=maxoff-local-secret S3_REGION=auto
export GOOGLE_API_ORIGIN_FOR_TESTS=http://127.0.0.1:1 # nothing asks Google anything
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
  node "$inventory" read --studio "$studio" --base http://localhost:3201 --source "$folder/checkouts/$live" --out "$folder/$live" "$@"
  node "$inventory" read --studio "$studio" --base http://localhost:3202 --source "$folder/checkouts/$new" --out "$folder/$new" "$@"
}
scene() {
  node "$inventory" rows --studio "$studio" --scene "$1"
  read_both --scene "$1"
}

for port in 3201 3202; do # another build answering there would be read in this one's place
  if curl -s -o /dev/null "http://localhost:$port/login"; then
    echo "Something already runs on port $port: stop it first." >&2
    exit 1
  fi
done
build "$live" 3201
build "$new" 3202
echo "the database"
(cd "$folder/checkouts/$new" && pnpm exec supabase db reset >"$folder/${new:0:8}-reset.log" 2>&1)
# The local stack's scheduled jobs write rows every five minutes: not between two readings.
psql "$DB_URL" -q -o /dev/null -c "select cron.alter_job(jobid, active := false) from cron.job"
serve "$live" 3201
serve "$new" 3202
rm -rf "${folder:?}/$live" "${folder:?}/$new"

node "$inventory" studio --studio "$studio"
scene "before the day starts"
scene "nothing there yet"
node "$inventory" rows --studio "$studio"
psql "$DB_URL" -q -o /dev/null -c "select app.eod_report()" # the last days' saved reports
read_both
scene "first requests decided"
scene "only tasks left"
scene "only a suggestion left"

table="$folder/${live:0:8}-to-${new:0:8}.md"
node "$inventory" compare --live "$folder/$live" --new "$folder/$new" \
  --liveName "$1 (${live:0:8})" --newName "$2 (${new:0:8})" --out "$table"
echo "$table"
