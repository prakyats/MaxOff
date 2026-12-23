# menu-one-tap: handoff (v4.16.1)

Branch `menu-one-tap`, on `main` 453e705e. A fix of its own, for phones (advisor, 24 Dec 2026). No migration, read, permission or money change.

## What was wrong (live since v1.8.0, 24 Oct 2026)
Below `md` every `DropdownMenu` is a sheet from the bottom edge (L5). Radix opens a menu as the finger goes **down**. For a button low on the screen the sheet came up under the finger, and the same tap, lifting, chose the line it landed on:
- a project's Select bar: "Tick a stage" ticked a stage on every selected deliverable; "Edit 3" opened "Set planned date…" and its menu was never seen;
- a deliverable's panel with long notes: ⋯ opened "Mark done…" or **added a revision round**.

Everything else opens a window that asks, holds a draft until Save, or stands at the top, out of the sheet's reach. On a laptop the menu stands beside its button.

## What it does
- **On a phone the menu opens as the finger lifts** (`core/ui/lazy/press-on-lift.ts`, used by the shared `DropdownMenuTrigger` and by the button that stands in until a menu's code is there, `menuStandInPress`). The click opens it: it comes last, and never for a scroll or a finger that slid off. A long press that ends without a click opens it 0.4 s after the lift.
- A laptop, the keyboard and back are as they were. A screen reader's double tap is a click: it opens it.
- **The others were looked at:** a field's list (`Select`), a setting's row, date and people pickers, More and every dialog open on the click already, so the tap that opens them cannot reach what comes up. The first two are in the test.

## With it
`hover-rests` (75fd2a63): on Approvals a line's details are read ahead once the mouse rests on it, no longer for every line it crosses.

## Tests
`e2e/menu-one-tap.spec.ts` (1280, 375, 430), with the browser's own touch input: the opener stands where a line of the menu will be, one tap opens the menu and chooses nothing; a held press, a long press, a finger that slides off; then the tap that is meant ticks once. Red on `main`. Unit: `menu-stand-in.test.ts`.
