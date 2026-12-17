# Handoff: fix-undated-deliverables (v3.0.2 "Undated deliverables count")

Branch from `main` 3fc29300 (2 Dec 2026). Builder: the v3.0 builder. Started once v3.1.1 was READY (PR #184).

## The brief (advisor, 1 Dec 2026, from the owner's decisions)

**Problem** (Fable research, origin/main bb14f2c3):
- `report_client_board` (`20261130130850_v30_client_board.sql`) counts a deliverable only by `planned_date`: the items CTE (lines 67–69), `in_period` (line 73) and the client drop (line 113). So undated deliverables vanish from By Admin, the client summary and By client (`report_client_work`, 20261125121000:361–375).
- Undated is the normal case: blueprints have no date, and carried items lose theirs (decision 12).
- `app.deliverables_by_admin` (20261130151500:721) counts undated as On track (`deliverable_status`), so the end-of-day report and the morning message never show an Admin as behind.
- Staging bug to prove fixed in e2e: Yamuna (10 open, undated) and Shetty (4) show "Nothing planned" or are missing today.

**Owner decisions (1 Dec):**
1. Planned dates stay **optional** (no compulsory field).
2. A deliverable's period date = `coalesce(planned_date, cycle.period_end, project.delivery_date)`. A week that spans two months counts in the month it **ends**. One SQL helper (e.g. `app.deliverable_period_date`) used by every surface.
3. A new visible part, **"No date"**: open, not held, undated. **Amber, never red.** It adds up: Done + Overdue + On track + No date + On hold = Planned. Card copy like "3 of 8 done · 5 have no date". On track then requires a date.
4. An undated deliverable not done when its cycle or month has **ended** counts as **Overdue**. This amends kickoff 7 decision 10 ("undated is never overdue"), for after the period only. Record it in WORKFLOWS §5.4 and the kickoff block as an owner amendment dated 1 Dec.
   - Check what it does to E1 alerts and escalations, and follow WORKFLOWS §9 for recipients.
   - **If it would newly alert someone, ask the advisor first.**
5. Nudge:
   - The 08:00 message tells the Admin, once per cycle, "‹n› deliverables in ‹client› have no date".
   - The Owner's Today Attention gets an amber line, "‹Admin› · ‹n› without dates". Today's layout is v3.2's (`phase-v32-today`), so ship the data and SQL here and add the Attention line after v3.2 merges, or tell the advisor.

Not chosen: a default day on item lists.

**Surfaces to fix:** By Admin, the client page summary, By client, `deliverables_by_admin` (and through it the end-of-day report and the morning message), and the contract test (151) with undated cases.

**Rules:**
- Migrations are expand-only. The return type changes, so add `report_client_board_v2` and keep the old one.
- pgTAP 144/151 for each role (non-Owner refused), unit tests, e2e at 1280/375/430.
- Guide text and pictures.
- DATA-MODEL, the PRODUCT glossary and `one-truth-spec.md` updated.
- **Sample first:** screenshots of an Admin card with a No date part (375 + 1280) before polish.
- Speed gate: `/reports/client-work` and `/clients/<id>` for the Owner.
- Live updates to the advisor.

**By Admin card (owner APPROVED 1 Dec; the design is `docs/design/reports-at-a-glance-sample.html` on PR #181, branch `ci-staging-screenshots`, its "By Admin" section; build it exactly):**
- **Header:** avatar, "‹Admin›'s clients" (or "Your clients"), sub-line "‹n› clients · ‹N› deliverables this month", a status chip, and a red or amber left edge for Behind or At risk.
- **Ring:** "‹done› of ‹N› done".
- **Four numbers:** Overdue, No date, On track, On hold.
- **The adding-up bar:** Done + Overdue + No date + On track + On hold = N.
- **Month-clock line:** "‹n› not done this month" plus the pace ("‹k› a day to finish" or "On pace"). **No days-left on the card**; days left appears only on the Reports brief, which is not this release.
- **Facts row:** On time ‹%› vs last month, Approves in ‹median›, Sent back ‹n›; plus "‹n› escalations open · told ‹d› ago" when there are any. These come from data that exists (`item_reviews`, approval times, `client_work_alerts`). **If any needs a new read that hurts the speed gate, tell the advisor first.**
- **Clients inside:** worst first, each row with a mini bar and its one key number.
- **Name order across cards** (Yours last), no ranking.
- **Remove the separate per-Admin summary strip** above the cards (today it shows "Prakyat 0/0").

## Status
- **2 Dec, step 1 done:** migration `20261202041500_v302_undated_deliverables.sql` adds:
  - `app.deliverable_period_date(planned, period_end, delivery)`;
  - a six-argument `app.deliverable_status(state, planned, period, project_state, held, today)`, which adds `no_date` and makes an undated item overdue once its period has ended;
  - `public.report_client_board_v2` with a `no_date` column; v1 is kept.
  - pgTAP 144 is now `plan(97)`, adding a §6f undated section (this month, last month, a week across two months, a one-time project) and refusals per role. `pnpm check` passes.
- **2 Dec, step 2 done:** migration `20261202050500_v302_client_work_v2.sql` adds `public.report_client_work_v2` (By client, with a `no_date` column). The TS data layer reads both v2 functions: `BoardFacts.noDate`; `boardBar`, `openCount` and `sumBoard` now have five parts; `ClientWorkFacts.noDate` and a "No date now" line. The client page summary has a five-part bar (amber No date), its key, and the headline "· n have no date". pgTAP 144 `plan(103)`; unit 48/48 in reports. `pnpm check` passes.
- **2 Dec, step 3 (the card), sample sent:**
  - Migration `20261202063000_v302_admin_facts.sql` adds `public.report_admin_facts` (sent back, approve median hours, escalations open and told at, per card; security definer behind `app.report_window`). pgTAP 144 is `plan(109)`.
  - `AdminCard` (`by-admin.tsx`) replaces `PacedAdminCard`; `CompareBars` (the "Prakyat 0/0" strip) is gone.
  - Cards are in name order with Yours last; At risk now also covers No date.
  - Domain: `paceWords`, `clientKeyNumber`, `approveWords`, `daysLeftIn`, `clockWords`.
  - `held-stripes` utility in `globals.css`.
  - Samples: `docs/handoff/samples/v302-by-admin-1280.png`, `v302-by-admin-375.png`, `v302-card-375.png`, from local data loaded by a scratchpad fixture (local only).
  - **Still to do on the card:** `AdminWorkSkeleton` (owner-reports.tsx) must trace the new card (no compare bars); e2e (owner-reports.spec By Admin, client-deliverables.spec's 44 px test, which uses `compare-bars`); the footer link "Open ‹Admin›'s clients ›" (the clients list has no Admin filter; asked).
- **2 Dec, step 3 polish (the advisor's look):**
  - Footer link dropped (the `?admin=` Clients filter is in IDEAS).
  - "Behind" for any overdue is kept, a deliberate change from the sample, where Yours read On track.
  - The facts differ per card in the fixture: report_admin_facts is per Admin, checked by a direct query.
  - The ring is 112 px from `sm`.
  - The strip's on-time note has no repeated %.
  - The skeleton traces the new card; the card grid is `grid-cols-[minmax(0,1fr)]`, so nothing overflows at 200% text.
  - The client rows sit 8 px apart.
  - e2e updated: owner-reports By Admin (name order, the parts add up), client-deliverables (the 44 px rows), loading-screens (the `_v2` reads). All 24 affected tests pass.
- **Advisor's answers (2 Dec):**
  - (1) E1 is unchanged, dated items only; (b) is logged in IDEAS for the owner.
  - (2) The nudge goes through the 08:00 `client_work_alerts` job to the client's Admin, ONE per client per cycle: "‹n› deliverables in ‹client› have no date". It's idempotent. Plus the Owner's Today Attention row "‹Admin› · ‹n› without dates". No line in the Owner's morning message. WORKFLOWS §9 row plus pgTAP: the Admin gets it, Crew doesn't, no duplicate on a re-run, none at 0. The guide too.

- **2 Dec, step 4 done (07081d51, 9361d990):**
  - Migration `20261202093000_v302_no_date_nudge.sql`: kind `deliverables_no_date` (in-app + push, never email), alert kind `no_date_notice`, and `app.client_work_alerts` with the nudge as its last section. pgTAP 153 (9).
  - Migration `20261202101500_v302_deliverables_by_admin.sql`: `app.deliverables_by_admin` (No date counts as on track for the pace, makes the person at risk) and the EOD overdue group are undated-aware; E1 is unchanged. pgTAP 151 §8.
  - pgTAP 40, 69 and 71: their fixtures have undated deliverables in running cycles, so the 08:00 run now also sends the nudges. Counts 2 → 4, plus an assertion that the extras are the nudges, to Admins only.
  - Docs: WORKFLOWS §5.4 item 10 and §9, kickoff (10), DATA-MODEL, the PRODUCT glossary (No date), one-truth-spec.
  - Guide: Owner Client work and client summary, Admin bulk edit note. Pictures retaken: `owner/report-client-work-admin`, `owner/client-summary`.
  - e2e: the undated client summary (client-deliverables.spec), 33/33 at 1280/375/430.
- **Next:**
  - ~~The Owner's Today Attention row~~ **Not in v3.0.2 (advisor, 2 Dec):** v3.0.2 ships without it; the row "‹Admin› · ‹n› without dates" is a tiny follow-up PR after v3.2 merges (IDEAS). "At risk" beside "On pace" stays as specified.
  - owner-assignee.spec reads the card's new name ("Your clients", 781c21db).
  - The speed gate: `/reports/client-work` (including `?view=admin`) and `/clients/<id>`, as the Owner.
  - Full CI, then READY and the PR.
- Reference: the approved sample is in the scratchpad copy of `docs/design/reports-at-a-glance-sample.html` (from `origin/ci-staging-screenshots`).
- **2 Dec, speed gate (Owner):**
  - The CI probe 46905536934 against the rebuilt `main-maxoff-staging`: /reports/client-work +42, a client −54, /today −204, PASS. Its fails were on routes v3.0.2 does not touch.
  - The same-machine A/B on the measure seed found a real slowdown: /reports/client-work +687 ms and `?view=admin` +2348 ms. `report_client_board_v2` took 2.2 s and `report_client_work_v2` 0.57 s, because the planner looped the per-client aggregate once per client under the row policy.
  - Fixed in `20261202145550_v302_reports_per_client_once`: materialized CTEs, the window applied to `planned_date` first, and the two helpers in PL/pgSQL (ARCHITECTURE §205).
  - The re-run A/B passes: client-work +14, `?view=admin` +13, a client +4, /today +16. Reads are the same except one `report_admin_facts` per Client work load.

