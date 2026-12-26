# nothing-left-blank: handoff (26 Dec 2026)

Commits of their own on `leaving-list`'s joined head (v4.35.0). No migration, no permission, no new read. The owner's words and picks: the last
block of `docs/decisions/kickoff-decisions.md`; the rules: WORKFLOWS §3.1.

- **The client** (`domain/form.ts` `clientMissing`, `validateDraft`; `task-form-dialog.tsx`): the draft has `noClient`, "No client" picked on
  purpose. It is kept with the draft, so "Keep editing" brings it back. A suggestion whose client is no longer on offer is asked again.
- **A refused Create or Save puts the cursor in the first field that is wrong, in sight.** New, for every field of this form: until now nothing
  moved, and on a phone the message could stand out of sight above the buttons.
- **The stages** (`stages-left.tsx`): the checklist says how many it shows as open, a tick on its way included; the window reads that, or what
  the page was sent with while the checklist isn't there. Somebody else's tick is in both once the page has been read again: the task page has no
  live updates, as before.
- **The server's rule is unchanged:** a task without a client is taken.

Tests: `form.test.ts`, `e2e/nothing-left-blank.spec.ts` (1280 and 375). Every spec and walk that makes a task through the form picks with
`chooseClient` (`e2e/helpers.ts`).
