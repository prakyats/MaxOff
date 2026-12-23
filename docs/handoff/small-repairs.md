# small-repairs: handoff (v4.17.1)

Branch `small-repairs`, on `main` 987995d1 (v4.17.0). Small faults of the live app, a commit each (advisor, 24 Dec 2026). No read, permission or money change; its one migration is `task-rule-once` (its own handoff), which rides along and shows nothing.

1. **Edit's form is there with the tap** (`task-menu.tsx`). Its code was asked for at the tap on Edit, so nothing was drawn for up to 0.4 s (the Owner's walk of the calm Calendar, 23 Dec). It is asked for as ⋯ opens, by the one loader the form itself uses: a second `import()` of the same file is a chunk of its own. Test: `tasks.spec.ts` "Edit's code comes as ⋯ opens", red on `main` (four files asked for at the tap).
2. **All tasks keeps its six columns** (`task-list-table.tsx`). Live since the calm Tasks: one unbroken address made the table 1329 px in 1015 (the Owner's walk of `fix-grey-page`); with ordinary names Type was already cut at 1280, and all after When at 1024. Every column wraps; a time range stays whole; a word breaks only where nothing else fits. Test: `task-lists.spec.ts` "a long address…" with 120 characters and a late task at 1280, 1024 and 375, red on `main` at 1280. It also reads Tasks, Today and the Calendar's month, week and day: the place already wraps there.
3. **A greyed-out menu button opens nothing** (`press-on-lift.ts`, `menu-stand-in.ts`, `dropdown-menu.tsx`). A finger's press reaches a disabled button; MaxOff's own `Button` lets it through to what lies under it, so the live app did not show the fault. The guard is for a button that goes grey in the moment after the lift, and for any other button. Unit: `menu-stand-in.test.ts`; `menu-one-tap.spec.ts` keeps it (green on `main` too).
4. **"Started working?" at a phone's largest text**, and 5. **an answer under a long label in a review panel**: two patches from the v7.2 builder with their tests (`working-day.spec.ts`, `approvals-calm.spec.ts`).
6. **A laptop's menu is as wide as its longest line**, up to 20 rem (`dropdown-menu.tsx`). It took its button's width, so the lines of "Tick a stage", "Edit 2" and a deliverable's ⋯ broke into two or three (the Owner's menu walk, 24 Dec). A phone's sheet is as it was. Test: `menu-one-tap.spec.ts` at 1280, red on `main`.
7. **An Admin's Today names the project of a sent-back deliverable again** (`today/admin-today.tsx`), lost with the calm Today (v4.11.0). Test: `client-work.spec.ts`. The same commit is in `uploads-one-place` (5912f1aa).

The builder's walk: `e2e/walks/small-repairs.walk.ts` (owner, admin, staff; it only looks), on the branch's preview.

Seen, not changed: the Day's "Booked" list never breaks a name (approved); two names of 25 letters each would be wider than its column.
