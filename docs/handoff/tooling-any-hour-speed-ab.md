# Handoff: tooling-any-hour-speed-ab (tooling PR, owner 3 Dec)

From main e0e1944e. ONE PR, pushed only after v3.4 merges (v3.4 edits e2e/guide-shots.ts). No app code; deploy.yml untouched; no test weakened, no retries, no budget raised.

## Part A: guide pictures at any hour (advisor brief, 3 Dec)
- Today `assertDaytime` (e2e/guide-screenshots.ts) refuses outside 11:15–17:30 IST; the demo day hard-codes 10:22 / 09:58 starts, a 10:00 work start, a 6:00 pm end, the 3:00 pm shoot, asks ≥ 40 min before now.
- Plan: build the demo day relative to now (start ≈ now − 3 h, end ≈ now + 3 h, 5-min rounded, inside one IST date; late start = start + 22 min; asks relative to now); refuse only when the window can't fit one IST date; GUIDE_ANYTIME kept as a no-op alias; GUIDE_ONLY kept.
- OPEN QUESTION to the advisor (3 Dec): the pictures then show the run's own clock times (e.g. "work starts 11:30 pm" at night). Options A (relative, odd night times) / B (test clock, app code + migration) / C (relative + refuse ~00:00–05:00). Waiting for the answer before building.
- Proof: an off-hour run vs the committed pictures, ~6 by eye. Update CLAUDE.md wording (advisor's #198 covers CLAUDE.md) and must-know.

## Part B: faster CI (owner-approved, 3 Dec)
1. ci.yml `speed-ab` job on pull_request, matrix role [owner, admin, staff], parallel with the shards: merge base + head, supabase start, scripts/measure-seed.sql + measure-seed-work.sql, two production builds each behind a +150 ms proxy (scripts/ab-proxy.mjs), scripts/perf-probe.mjs --pair, diff read logs; fail on the CLAUDE.md last-byte rule or unexpected read diffs; tables to the job summary.
2. ci.yml: on a push to main skip the e2e shards only when HEAD^{tree} == HEAD^2^{tree} AND playwright (shard 1/8…8/8) on HEAD^2 are all success (per shard, not the aggregate). check + pgTAP still run.
3. preview.yml: build main-maxoff-staging on every push to main; migration-plan apply=false on main.
4. ci.yml: 12 shards if runners allow, else rebalance the heaviest specs.
- Prove speed-ab on this PR (no app change → pass).

## Also
- IDEAS: mark "Flaky on main" task-page:720 fixed (midnight seed order; #197 82690b73).
