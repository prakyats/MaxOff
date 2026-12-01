---
description: End-of-phase review, fixes, merge and tag
argument-hint: "[phase number]"
---

> **Production is live** (`https://app.maxoff.in`, in daily use since 2026-10-01). Read `CLAUDE.md` → "Production is live" before any change: expand-only migrations, no merge/tag/approve by a session, nothing run against production.
Review phase $ARGUMENTS of MaxOff before merging it. (Use the highest-capability model for this.)

1. Confirm that every task for this phase in `docs/ROADMAP.md` is ticked, and that the phase's exit criteria are actually met. Check by running the app or the e2e tests where you can.
2. Use the `architecture-reviewer` subagent on `git diff main...HEAD`. Separately, review security: RLS on every new table, the permission and scope checks in every transition function, money isolation, file access, input validation, IST handling in jobs.
3. **Real-phone gesture check** (ARCHITECTURE §14.2), part of the phase gate: on a real phone, installed app, gesture navigation, walk every screen the phase added or changed (the branch's handoff file lists them per unit; the `/run-phase` summary repeats them). This is the **one** walk per phase: units do not do their own. Back closes the top layer first, drill-down goes up one level, tabs return to home and home exits, view controls add no history, no gate or submitted form comes back. Playwright cannot show a real browser's rules for skipping history entries, so this is not optional. Record the device and the result in the branch's handoff file.
4. Show me the findings grouped as **must fix / should fix / later**. Fix the must-fix items (committing each fix), then run `pnpm check` and `pnpm test:e2e`.
5. Add anything "later" to the end of `docs/IDEAS.md`, dated.
6. After I confirm, merge **through a pull request** (`main` is protected: PR required, and the three CI jobs must be green):
   - `git push -u origin phase-<N>`, then dispatch the full CI run on the branch and wait for it to pass (a push alone runs no Playwright, ARCHITECTURE §18 "CI"): `gh workflow run CI --ref phase-<N> -f full=true`, find it with `gh run list --workflow CI --branch phase-<N> --event workflow_dispatch --limit 1` (check its `headSha` is the pushed one), then `gh run watch <id> --exit-status`.
   - `gh pr create --base main --head phase-<N> --title "Phase <N>: <name>" --body "<what the phase delivered, and the review findings that were fixed>"`
   - `gh pr checks --watch` until all three are green (the pull request runs Playwright), then `gh pr merge --merge --delete-branch=false`. The push to `main` runs the full CI again, and Deploy follows it.
   - `git switch main && git pull`, then tag the merge commit **`phase-<N>-done`** (never the branch name, and never `v*`, which triggers the production deploy): `git tag -a phase-<N>-done -m "Phase <N>: <name>" && git push origin phase-<N>-done`.
   - Update the branch's row in `docs/PROGRESS.md`. The merge to `main` triggers the staging deploy; report the URL it prints.
