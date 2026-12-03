# test-v302-followup

**Brief (advisor's review of #195, 2 Dec 2026):** a tests-only follow-up to v3.0.2, prepared locally, pushed only after v3.2.1 merges (and after #195).

## Status
- pgTAP 144: `report_admin_facts` with an escalation open now. i3 is told to its Admin ten days ago, past the escalate hours, giving `escalated` 1 and `told_at`. `plan(110)`.
- pgTAP 153, the nudge (`plan(17)`):
  - outside the 08:00 window (10:30 IST) nothing is sent;
  - nothing for a client with no Admin;
  - the next morning sends no repeat;
  - a new cycle (next month) with an undated deliverable is told again, naming it.
- IDEAS: the nudge's ‹n› counts every running cycle, not only the one it arms (later, with the owner).
- **Next:** after v3.2.1 and #195 merge: merge `main`, `pnpm check`, ONE push, PR (its run is the only run). No speed check (tests only).
