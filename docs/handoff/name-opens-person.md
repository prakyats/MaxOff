# name-opens-person: handoff (26 Dec 2026)

Branch `name-opens-person`, on `every-tap-at-once` (v4.33.0). Local. Goes out after v4.33.0 and v4.34.0, alone or with
`approvals-say-so` (they touch no line in common, `git merge-tree` clean on 26 Dec).

**What:** the person's name at the head of a window on the Owner's Approvals and Today opens `/people/<id>`. Owner, 26 Dec 2026, with the
small ›. No migration, no permission, no new read on the list; the person's page is read ahead only under a pointer or a finger.

| Piece | Where | Held by |
|---|---|---|
| The name as a link | `core/ui/composites/window-person.tsx` (an `OverlayLink`) | `window-person.test.tsx` |
| Which name, on which line | `ReviewSheet`'s `person` (`under`: the line under the title; `held`: the window can't be left) | `name-opens-person.spec` |
| Four windows | `pending-days-group`, `pending-notes-group`, `pending-claims-group`, `pending-leave-group` (not on the person's own Leave tab) | the same spec, 1280, 375, 430 |

- The first focus stays where it was: Radix gives it to no link.
- An approval still in its Undo is sent as the page is left, as by every other link there (`DelayedSends`).
- A long name now wraps before the ✕; on a phone it ran 8 px under it.
- `title` and `description` stay plain text: `ReviewSheet` compares them on each render, so an element there would never settle.

**Stays plain** (the owner knows): a name inside a sentence ("Correct Asha's day"), in a list, a history line, a task's window; a request to
leave early has no window.
