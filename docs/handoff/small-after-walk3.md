# Handoff: the small release after walk 3 (branch `small-after-walk3`)

Base: `nothing-lost` ee982384, on main b0c56c0b (v4.26.0). Pictures, brief and the full list: `maxoff_data/2026-12-25-small-release/`.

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
