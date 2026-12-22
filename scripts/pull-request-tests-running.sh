#!/usr/bin/env bash
# Is a pull request being tested, or waiting for it (`build-cache.yml`)? Writes `free=true` or
# `free=false` to $GITHUB_OUTPUT. A CI run for a push is main's own, two short jobs: not in the way.
# Needs GH_TOKEN with `actions: read`. No answer from GitHub counts as busy.
set -euo pipefail
free=true
for status in queued in_progress waiting pending; do
  count="$(gh api -X GET "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs" \
    -f status="$status" -f per_page=100 \
    --jq '[.workflow_runs[] | select(.event != "push")] | length')" || count=unknown
  echo "$status: $count"
  [ "$count" = 0 ] || free=false
done
echo "free=$free" >> "$GITHUB_OUTPUT"
if [ "$free" = false ]; then
  echo "::notice::Not saved: a pull request's tests need the machines."
fi
