# Handoff: the small release after walk 3 (branch `small-after-walk3`)

For v4.29.0. On main 29ab1806 (v4.28.0). Pictures, brief and the full list: `maxoff_data/2026-12-25-small-release/`.

## Built
- **An expense claim's alert says what the claim was for** (owner, 24 Dec 2026: "Yes, say what for"): "Travel · Auto to
  the shoot · 24 Dec", in the app and on the phone, for the Owner and the claimer only. Never the amount, one typed into
  the words included. Migration `20261225100000_claim_alerts_say_what_for` (expand-only; the three functions differ from
  their newest bodies in one expression each), pgTAP 256; WORKFLOWS §9; Help for the Owner and the Crew.
- **`working-hours.spec.ts` "Clear Late…"** starts from an empty list (IDEAS, Flaky on main).

- **Four small mends (owner, 24 Dec 2026, on the pictures: "Yes to both"):** a person's Leave says "Approved" on past
  leave again (the Owner's list; a person's own list stays); Billing's line under "Planned deliverables" is whole on a
  narrow phone; "Expenses to pay" ends without an empty strip, with the space before its dot; "No date" stands level with
  "+ Date" on a client's page on a laptop.
- **Two texts (owner, 24 Dec 2026: "Yes, all of it"):** Help says where "Who to ask" stands on a laptop and on a phone;
  in Month, " · Approvals" keeps its dot after names that are cut short.

- **Three things of 25 Dec (owner):** in every switch the chosen button follows the shape of its bar ("it should follow the
  shape of the background", "Yes, with B"): one shared corner, `rounded-segment`, the bar's less the gap (DESIGN §5), measured
  by `soft-look.spec.ts`, and `soft-look.test.ts` names a switch that forgets it. On a phone a project's months and Settings'
  Templates have the bar of every other switch. The side menu's equal room (993db7d6 of `smooth-motion`). Two help texts for
  two-step sign-in.
- **The menu's width glides only on its own step between open and narrow:** the transition is on `--app-sidebar-w`, a
  registered length (globals.css), no longer on `width`. Its equal room had made the page slide 7 px for 0.2 s where a window
  crosses 768 px (CI run 51732523337, `calendar.spec.ts:1625`). `sidebar-rail.spec.ts` holds both.

## The nothing-lost lists
- Written whole on Fri 25 Dec, 10:10 IST. Only this release's words differ: a claim's alert, "Approved" on past leave, Help.
  The Admin's "Launch film master" row left out on a Friday was put back as it stood (runbook: it follows the weekday).

## Not explained
- `soft-look.spec.ts` "what the bell's strip hides cannot be pressed": red once (desktop, Chrome 153, in the long run), then
  green in about 250 runs, most under load; 40 of 40 on main f3920492. The strip itself is not touched here.
