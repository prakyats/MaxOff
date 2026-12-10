#!/usr/bin/env bash
# Smoke-check a deployed Worker (3c.1, ARCHITECTURE §18.3). Run by deploy.yml after each deploy,
# and by hand: `bash scripts/smoke-deploy.sh https://app.maxoff.in https://maxoff.pixoraclips.workers.dev`.
#
#   1. GET /api/health answers 200 "ok" (the database was reached) and is never cached.
#   2. A redirect the proxy answers itself (GET /today, signed out → /login) carries every
#      security header: proved on the Worker, where next.config.ts's headers() rule does not
#      reach a proxy redirect.
#   3. With a second argument, that address (the workers.dev one) answers 308 to the first,
#      path and query kept, and carries the headers too.
#   4. The Continue page a one-time link lands on (GET /auth/confirm?token_hash=…&type=recovery,
#      3cB review) answers 200 with its own headers (AUTH_LINK_ROUTE_HEADERS in
#      src/core/http/response-headers.ts): cache-control no-store, x-robots-tag noindex,
#      referrer-policy no-referrer. The GET verifies nothing, so a never-issued token is safe to
#      send (e2e/warm.setup.ts warms the same URL).
#   5. The public upload page (v4.5, plan J; advisor 26 Nov, read-only GETs only): GET /upload
#      answers 200, never a 5xx, with exactly one Content-Security-Policy (its own nonce policy;
#      on the Worker a second, joined one once slipped in: pen test M17), and GET on its API
#      (/api/upload/resolve) is refused (405), not a 500. A link's token is in the URL's #fragment,
#      which no request carries, so every token, bad or good, is this same GET; nothing is POSTed,
#      so no counter moves.
#   0. First (v4.5.1), the address must serve the commit just deployed: /api/deployment's id starts
#      with its 12-character sha (DEPLOY_SHA, else GITHUB_SHA, which every Actions step has), asked
#      every 5 s for up to 120 s; a rollout still reaching the edge once made the checks read the
#      previous build. Skipped when neither is set (a run by hand).
#   6. The first script on every page (pre-hydration) carries two functions as text; the Worker
#      build (OpenNext's esbuild, keepNames) adds `__name(...)` calls to them, which threw
#      "__name is not defined" on every page for a month: the script must define its own
#      `__name` before using it. `next start` (the e2e) has no __name, so only this sees it.
#
# Only curl. Exit 1 on the first failure, naming it.
set -euo pipefail

origin="${1:?usage: smoke-deploy.sh <app origin> [workers.dev origin]}"
origin="${origin%/}"
alias_origin="${2:-}"
alias_origin="${alias_origin%/}"

fail() {
  echo "::error::smoke: $*"
  exit 1
}

# Lower-cased "name: value" lines of a response's headers, following no redirect.
headers_of() {
  curl -sS -o /dev/null -D - --suppress-connect-headers --max-redirs 0 "$@" | tr -d '\r' | tr '[:upper:]' '[:lower:]'
}

header() {
  # $1 = the captured headers, $2 = the name: prints the value (first occurrence) or nothing.
  printf '%s\n' "$1" | awk -v name="$2:" 'index($0, name) == 1 { sub(/^[^:]*: */, ""); print; exit }'
}

expect_security_headers() {
  local captured="$1" where="$2"
  local expected=(
    "x-frame-options|deny"
    "content-security-policy|frame-ancestors 'none'"
    "x-content-type-options|nosniff"
    "referrer-policy|strict-origin-when-cross-origin"
    "permissions-policy|camera=(), microphone=(), geolocation=()"
    "strict-transport-security|max-age=63072000; includesubdomains"
  )
  local pair name value got
  for pair in "${expected[@]}"; do
    name="${pair%%|*}"
    value="${pair#*|}"
    got="$(header "$captured" "$name")"
    [ "$got" = "$value" ] || fail "$where: $name is '${got:-missing}', expected '$value'"
  done
}

# 0. The deployed commit is the one answering.
want_sha="${DEPLOY_SHA:-${GITHUB_SHA:-}}"
want_sha="${want_sha:0:12}"
if [ -n "$want_sha" ]; then
  seen=""
  for _ in $(seq 1 24); do
    seen="$(curl -sS --max-redirs 0 "$origin/api/deployment" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p' || true)"
    case "$seen" in
      "$want_sha"*) break ;;
    esac
    sleep 5
  done
  case "$seen" in
    "$want_sha"*) echo "smoke: $origin serves $seen" ;;
    *) fail "$origin/api/deployment still answers '${seen:-nothing}' after 120 s, expected an id starting $want_sha" ;;
  esac
fi

# 1. Health.
health_status="$(curl -sS -o /tmp/smoke-health.txt -w '%{http_code}' --max-redirs 0 "$origin/api/health")"
[ "$health_status" = "200" ] || fail "$origin/api/health answered $health_status (body: $(head -c 200 /tmp/smoke-health.txt))"
[ "$(cat /tmp/smoke-health.txt)" = "ok" ] || fail "$origin/api/health did not answer 'ok'"
health_headers="$(headers_of "$origin/api/health")"
[ "$(header "$health_headers" cache-control)" = "no-store" ] || fail "/api/health must be cache-control: no-store"
echo "smoke: /api/health ok"

# 2. A proxy redirect carries the headers.
redirect_headers="$(headers_of "$origin/today")"
status_line="$(printf '%s\n' "$redirect_headers" | head -n 1)"
case "$status_line" in
  *" 307"*|*" 308"*|*" 302"*) ;;
  *) fail "$origin/today signed out should redirect, got: $status_line" ;;
esac
location="$(header "$redirect_headers" location)"
case "$location" in
  */login?next=*) ;;
  *) fail "$origin/today should redirect to /login?next=…, got '${location:-missing}'" ;;
esac
expect_security_headers "$redirect_headers" "$origin/today (proxy redirect)"
echo "smoke: security headers on the proxy's redirect ok"

# 3. The workers.dev address → the custom domain.
if [ -n "$alias_origin" ]; then
  alias_headers="$(headers_of "$alias_origin/leave?month=2026-10")"
  status_line="$(printf '%s\n' "$alias_headers" | head -n 1)"
  case "$status_line" in
    *" 308"*) ;;
    *) fail "$alias_origin should answer 308, got: $status_line" ;;
  esac
  location="$(header "$alias_headers" location)"
  [ "$location" = "$origin/leave?month=2026-10" ] || fail "$alias_origin should redirect to $origin/leave?month=2026-10, got '${location:-missing}'"
  expect_security_headers "$alias_headers" "$alias_origin (canonical redirect)"
  echo "smoke: $alias_origin → $origin ok"
fi

# 4. The Continue page keeps a one-time link out of caches, indexes and referrers.
confirm_url="$origin/auth/confirm?token_hash=$(printf '%056d' 0)&type=recovery"
confirm_status="$(curl -sS -o /dev/null -w '%{http_code}' --max-redirs 0 "$confirm_url")"
[ "$confirm_status" = "200" ] || fail "$origin/auth/confirm answered $confirm_status, expected 200 (the Continue page)"
confirm_headers="$(headers_of "$confirm_url")"
case "$(header "$confirm_headers" cache-control)" in
  *no-store*) ;;
  *) fail "/auth/confirm must be cache-control: no-store, got '$(header "$confirm_headers" cache-control)'" ;;
esac
case "$(header "$confirm_headers" x-robots-tag)" in
  *noindex*) ;;
  *) fail "/auth/confirm must be x-robots-tag: noindex, got '$(header "$confirm_headers" x-robots-tag)'" ;;
esac
[ "$(header "$confirm_headers" referrer-policy)" = "no-referrer" ] \
  || fail "/auth/confirm must be referrer-policy: no-referrer, got '$(header "$confirm_headers" referrer-policy)'"
echo "smoke: the Continue page's headers ok"

# 5. The public upload page: answers, one CSP of its own; its API refuses a GET.
upload_status="$(curl -sS -o /dev/null -w '%{http_code}' --max-redirs 0 "$origin/upload")"
[ "$upload_status" = "200" ] || fail "$origin/upload answered $upload_status, expected 200 (the upload page)"
upload_headers="$(headers_of "$origin/upload")"
csp_lines="$(printf '%s\n' "$upload_headers" | grep -c '^content-security-policy:' || true)"
[ "$csp_lines" = "1" ] || fail "/upload must carry exactly one content-security-policy header, got $csp_lines"
upload_csp="$(header "$upload_headers" content-security-policy)"
case "$upload_csp" in
  *,*) fail "/upload's content-security-policy holds more than one policy: '$upload_csp'" ;;
  *"default-src 'none'"*"frame-ancestors 'none'"*) ;;
  *) fail "/upload's content-security-policy is not the upload page's own: '$upload_csp'" ;;
esac
api_status="$(curl -sS -o /dev/null -w '%{http_code}' --max-redirs 0 "$origin/api/upload/resolve")"
[ "$api_status" = "405" ] || fail "GET $origin/api/upload/resolve answered $api_status, expected 405 (POST only)"
echo "smoke: the upload page ok"

# 6. The pre-hydration script defines __name before any use of it.
login_html="$(curl -sS --max-redirs 0 "$origin/login")"
name_check="$(printf '%s' "$login_html" | awk 'BEGIN { RS = "\001" } {
  use = index($0, "__name("); def = index($0, "var __name=");
  if (use == 0) print "none"; else if (def > 0 && def < use) print "defined"; else print "undefined";
}')"
[ "$name_check" != "undefined" ] \
  || fail "$origin/login: the page's first script calls __name( without defining it (the Worker build's keepNames; src/core/ui/navigation/pre-hydration.ts)"
echo "smoke: the pre-hydration script's __name ok ($name_check)"

echo "smoke: all checks passed for $origin"
