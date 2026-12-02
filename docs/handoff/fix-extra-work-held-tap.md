# fix-extra-work-held-tap

**Brief (advisor, 2 Dec 2026):** `extra-work.spec.ts:62` reds on `main` (CI 46811816327). Make AddNoteButton a held tap (`data-hold-tap`) and sweep the other plain-onClick first-screen buttons for the same gap. Leave the spec's click as it is. Small PR, full CI; ask before the probe.

## Status
- **Cause:** the tap landed before the button hydrated. The button had no mark, and the `Button` primitive sets no `type`, so a button without one is a submit, which the head script never holds (`neverHeld`).
- **Fix:** `data-hold-tap`, `ref={markLive}` and `type="button"` on the first-screen openers that only show a layer: Add note, Add expense, New project, the hours and late-reason buttons, Working today, Stay until, Billing sheet, Suggest task. Request leave and New task (in `page-actions`) are marked too, under the advisor's narrow exception (2 Dec): inside `page-actions` only a marked `type="button"` opener is held (`PAGE_ACTIONS`, unit tests for both cases).
- **Guard:** `tests/hold-tap.test.ts` fails a marked tag without `type="button"`.
- **e2e:** `pre-hydration.spec` holds the chunks, taps Add note, Add expense, Request leave (Crew) and New task (Admin) and proves the dialog opens. Red without the fix (Add note 3/3; Request leave and New task 6/6 without the narrowing), green with it. pre-hydration, split-leave and tasks: 103 passed.
- **Next:** `pnpm check`, push, full CI; then the speed gate (head script on every route): probe vs `main-maxoff-staging`, Owner then Crew, one dispatch at a time, telling the advisor before each; then the PR.
