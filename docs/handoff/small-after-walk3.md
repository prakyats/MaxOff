# Handoff: the small release after walk 3 (branch `small-after-walk3`)

Base: `nothing-lost` ee982384, on main b0c56c0b (v4.26.0). Pictures, brief and the full list: `maxoff_data/2026-12-25-small-release/`.

## Built
- **An expense claim's alert says what the claim was for** (owner, 24 Dec 2026: "Yes, say what for"): "Travel · Auto to
  the shoot · 24 Dec", in the app and on the phone, for the Owner and the claimer only. Never the amount, one typed into
  the words included. Migration `20261225100000_claim_alerts_say_what_for` (expand-only; the three functions differ from
  their newest bodies in one expression each), pgTAP 256; WORKFLOWS §9; Help for the Owner and the Crew.
- **`working-hours.spec.ts` "Clear Late…"** starts from an empty list (IDEAS, Flaky on main).

## Waits for the Owner's yes (no code committed)
Billing's cut line on a narrow phone, the empty strip under "Expenses to pay" (with the space missing before its dot),
"No date" level with "+ Date" on a laptop, and the word "Approved" on past leave in a person's list.
