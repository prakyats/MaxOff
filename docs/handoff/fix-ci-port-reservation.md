# Handoff: fix-ci-port-reservation (advisor, 3 Dec 2026)

A small CI-only PR from main 0a0ad730. In the queue: next after v3.6 merges, before v3.5 (it saves everyone re-runs). No app code.

## Why
Frequent "failed to bind host port 0.0.0.0:54322/tcp (54324): address already in use" at the first `supabase start` of a CI job: #199 shard 3, #202 shard 11, run 47115447677 speed A/B (admin) and shard 9. The cause and evidence are in docs/IDEAS.md "Flaky on main": the port reservation ran after checkout, setup and pnpm install, so a setup socket could already hold one of the stack's ports (open, or in TIME_WAIT).

## What
- `.github/workflows/ci.yml`: in `db`, `e2e` and `speed-ab`, "Reserve the local stack's ports" is the FIRST step, before checkout. The old late reservation steps are removed.
- A step "Nothing holds the local stack's ports" right before each `supabase start`: `sudo ss -tanpH '( sport >= :54320 and sport <= :54331 )'`. It prints, and raises a warning annotation naming the holders. It never fails and never retries; Docker's own error stays the failure.
- `tests/ci-ports.test.ts`: the reservation is each stack job's first step and comes before checkout; the evidence step comes before the start.
- Docs: must-know and IDEAS.

## Next if a clash still shows
The evidence step names the holder. If it's a socket that can't be prevented (e.g. the runner agent's own), move the stack's ports out of the ephemeral range: config.toml, the hold proxy's 54331, and the docs. Only on evidence (advisor).

## Proof
Only this PR's own run and the following runs can prove it: the stack jobs start, and their evidence step logs "No socket on 54320-54331". Track the IDEAS entry.

**23 Dec 2026: a clash showed, held by the runner's own program. The ports moved: `fix-ci-ports.md`.**
