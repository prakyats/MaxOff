# Handoff: `after-v500` (v5.0.1)

**State, 27 Dec 2026, night:** v5.0.1 is built on v5.0.0 (`4a33edc3`), **local only, never pushed**. The owner: "Yes to all your picks" (22:01), "it can be just 'mark
done'" for the window's button, "Keep the name there" for the task page's buttons. No migration, no new read. What it does: RELEASE-NOTES "v5.0.1".

## Checked

- The whole check: 5,597 unit tests, 11,631 database tests, build, budgets.
- The specs of every screen it touches at 1280, 375 and 430 (some 800 runs). One red that isn't explained for certain, once: `tasks.spec.ts:1620` at 375, in
  IDEAS "Flaky on main"; 8 of 8 green after.
- Nothing lost: `pnpm inventory` found nothing gone. Words inside closed windows aren't in it, so `removed-with-approval.txt` needed no line; the owner's words stand in RELEASE-NOTES
  and in the code.
- Beside the approved pictures: the same but for one, Mark done for a freelancer, whose button is now "Mark done" (the owner's later words) and so on one line.
- Two readings of `own-reread.ts`; both its new tests are red on v5.0.0's code.

## Not checked

- **The iPhone's keyboard on Add stage:** only a real phone shows it (walk step 6).
- The walk on the preview, by the builder first: after the push.
- The mended staging walk `calm-approvals-items` (as staff): it needs staging.
- `ci.yml`'s pause: the first CI run shows it.

## Next

The advisor's "push approved" for the sha, the pull request, the full CI, the walk (`docs/handoff/v501-owner-walk-script.md`, 8 steps).

## What cost time

- Docker stops when the session rests: start `dockerd`, then the `maxoff` containers, and wait some 15 seconds.
- `.env.local` is not to be read, by any way. Test keys come from `supabase status` or the project's own scripts.
- Naming a spec of the `working-hours`, `owner-bulk` or `push-cron` projects pulls in the whole suite. Run `--project=setup` after a reset, then
  `--project=<name> --no-deps --workers=1`, one width after another. `drive-copy` also needs the test's own `CRON_SECRET` in the environment.
- `--repeat-each` in parallel collides on shared people: one worker.
- `pnpm inventory` wants a fresh database and leaves a person behind: reset after it.
- Prettier trips over the local `graphify-out` folder (git-excluded): leave it out.
- Never commit a linked `node_modules`.
