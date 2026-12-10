# fix-live-refresh-move-race

**Brief (advisor, 2 Dec 2026):** `dashboards.spec.ts:261` reds on `main` (shard 1, twice): a change heard just before leaving My Day re-reads `/leave` (2 fetches, want 1). Fix in `live-updates.tsx`; never retry or weaken. Approved: option (2) + (3), with conditions (tap forward moves only; history moves keep the re-read; the badge still updates; unit-test the decision; keep 261 proving its case; WAL-lag note in IDEAS; Owner + Crew probe, telling the advisor before each dispatch).

## Status
- **Cause:** the second `/leave` fetch came from the member channel (`notifications:<id>` → `refreshSoon`), never from the day screen's re-read: a `task_assigned` INSERT Realtime delivered late (WAL lag under load) re-read the screen just moved to.
- **Advisor's decision on review of #193 (2 Dec):** no app change. Dropping that re-read after a tap could leave screens stale (the router cache's 30 s `staleTimes.dynamic`; `router.refresh()` also re-reads the nav badges; a tap can fail or stand down), and one extra re-read is the safe side. The member-channel re-read after a move is by design (IDEAS).
- **Fix (spec only):** 261 makes its task after the page listens, drains that task's own notice and its re-read of My Day (Realtime delivers in log order, so nothing older is still on its way), then waits for the acknowledgement's own `task_assignees` UPDATE frame before the tap, so it proves the day screen's rule it names.
- **Next:** one push on #193 (its PR run is the only run); no speed check (spec only).
