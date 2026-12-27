# Handoff: `after-v500` (v5.0.1)

**State, 27 Dec 2026, night:** v5.0.1 is built on v5.0.0 (`4a33edc3`), **local only, never pushed**. The owner: "Yes to all your picks" (22:01), "it can be just 'mark
done'" for the window's button, "Keep the name there" for the task page's buttons. No migration, no new read. What it does: RELEASE-NOTES "v5.0.1".

## Checked

- The whole check: 5,599 unit tests, 11,631 database tests, build, budgets.
- The specs of every screen it touches at 1280, 375 and 430: 863 green (28 Dec, 00:25). Two red, the tests' own: neighbours sharing one database (`tasks.spec.ts:818`,
  `:1620`; IDEAS "Flaky on main").
- **Every window with a footer, live beside new** at 1280, by measuring, 15 name lengths: every row that fitted before is the same to a tenth of a pixel. Only
  the button that commits breaks its words (`commit-lines`, globals.css). While they work, all 385 measured keep their size.
- Nothing lost: `pnpm inventory` found nothing gone. Words inside closed windows aren't in it, so `removed-with-approval.txt` needed no line; the owner's words stand in RELEASE-NOTES
  and in the code.
- Beside the approved pictures: the same but for two. Mark done for a freelancer has "Mark done" on one line (the owner's later words). Close client's
  two-line button is 50 px high, not 70: the hidden waiting words no longer count for the height.
- Three readings after the first build, six findings, all mended and each measured or tested: Your photo's three buttons, the hidden waiting words, Add stage behind the
  pinned buttons; then a long description that jumped when tapped, the line being typed behind those buttons, and a window that changed its height while it worked.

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
