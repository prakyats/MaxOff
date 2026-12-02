# v3.4 "Reports at a glance", part 1 (`phase-v34-reports-glance`)

Owner-approved 1–2 Dec 2026 (sample on PR #181: `docs/design/reports-at-a-glance-sample.html`). Advisor answers 2 Dec: Revenue row masked (v2.5's Today line); People and End of day no number; the brief replaces the On hold line, the month strip stays unchanged (part 2 redesigns Month); "Needs a look" and the KPI tiles are out; the client page gets ring + counts + bar + key only (per-project rows are part 2); "30 days left, including today"; compact two-column counts at 1280.

## State
- Local commits only (lane held by v3.2.1 + a tests-only PR). **Do not push until the advisor says "your turn".** Then: merge `main`, `pnpm check`, ONE push, open the PR (its run is the only run), then the speed gate (Owner probe of `/reports` and `/clients/:client` against `main-maxoff-staging`, when the advisor says the baseline is fresh).
- `pnpm check` green locally (pgTAP needs a fresh `pnpm db:reset` after any e2e run).
- e2e green locally: `reports-glance.spec.ts` (desktop, mobile, mobile-lg: 18/18), `client-deliverables`, `revenue`, `owner-reports`, `month-summary`, `loading-screens`, `mobile`, `where-work-is-stuck`, `on-hold`, `first-wave` (/reports ≤ 6 reads with the brief's two).
- Guide text updated (owner: new topic "Read Reports at a glance"; Month, client summary, On hold and Revenue topics). **Pictures not retaken yet:** `pnpm guide:screenshots` for `owner/reports` and `owner/client-summary` in one run inside its IST daytime window, then commit `public/guide/owner/*.webp` + `shots.generated.ts`.
- Sample shots: `docs/handoff/samples/v34-{reports,client}-{375,1280}.png` (local data, made-up names).

## What changed
- `modules/reports/components/glance.tsx`: the shared ring (`DoneRing`), `PartCounts` (with `compact`), `PartsBar`, `MonthClock`, `TONE_TEXT`. By Admin uses it (unchanged look).
- `components/brief.tsx` + `domain/brief.ts`: `ReportsBrief` / skeleton, `ReportRowKey` / skeleton; `daysLeftWords`, `briefStuckWords`, `clientWorkKey`, `stuckKey`, `monthKey` (unit tests `tests/brief.test.ts`).
- `/reports` (Owner): brief first from `listClientBoard` (this month vs last, summed) + `listWorkStuck` (this month), both after the permission check; rows `glance` flag in `list-row.ts`; Revenue = `TodayRevenueLine variant="row"` (no money read until Show); On hold line removed (Admin report keeps it). `loading.tsx` traces all of it (`TodayRevenueLineSkeleton` draws the masked words).
- Client page Deliverables summary: ring + compact counts + bar; `SUMMARY_BODY_CLASS` min-height now equals the skeleton (loading-screens caught a 28 px move).
- No migration, no new SQL read, budgets unchanged.

## Notes
- Pre-existing, in IDEAS: at 1280 + 200 % text the client tab bar and the Week·Month·Custom switch reach past the edge.
- Design passes done by hand (no Impeccable / design plugins in this cloud session).
