# fix-extra-work-held-tap

**Brief (advisor, 2 Dec 2026):** `extra-work.spec.ts:62` reds on `main` (CI 46811816327). Make AddNoteButton a held tap (`data-hold-tap`) and sweep the other plain-onClick first-screen buttons for the same gap. Leave the spec's click as it is. Small PR, full CI; ask before the probe.

## Status
- **Cause:** the tap landed before the button hydrated. The button had no mark, and the `Button` primitive sets no `type`, so a button without one is a submit, which the head script never holds (`neverHeld`).
- **Fix:** `data-hold-tap`, `ref={markLive}` and `type="button"` on the first-screen openers that only show a layer: Add note, Add expense, New project, the hours and late-reason buttons, Working today, Stay until, Billing sheet, Suggest task. Request leave and New task live in `page-actions` (`NEVER_HELD`) and are not marked; the option is in IDEAS.
- **Guard:** `tests/hold-tap.test.ts` fails a marked tag without `type="button"`.
- **e2e:** `pre-hydration.spec` holds the chunks, taps Add note and Add expense, and proves the dialog opens. It fails without the fix (3/3) and passes with it. `extra-work`, `expenses` and `pre-hydration`: 89 passed.
- **Next:** `pnpm check`, push, full CI, PR. No probe without the advisor's go.
