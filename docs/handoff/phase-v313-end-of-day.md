# v3.13 End of day (Reports redesign, locked design page 9)

Branch `phase-v313-end-of-day` from `main` fa75af2. Builder session: https://claude.ai/code/session_015vyzMVT4sLQ18Tw8FgYrBn. Advisor: session_015vyzMUgXy4TaM5bDuVMZze.

## Scope (owner 3 Dec, locked)
`/reports/end-of-day` only: the month calendar replaces the 31-row list; Today and Yesterday stay as two rows; the pace card. The day page `/[date]` is unchanged.

## Built
- `modules/reports/domain/eod-calendar.ts` (pure, `tests/eod-calendar.test.ts`): `eodSavedDay`, `eodCalendar` (Monday first, states future / today / saved / missing, off from the saved `day_off` or the working-day rules), `eodBarHeight` (one scale, full = 8), `eodPaceAverage` (last 14 closed working days: saved, before today, not off, with a strip), `workingDaysAfter` (IST, today not counted, weekly off days + holidays), `eodPaceNeeded`, words.
- `modules/reports/data/eod.ts`: `listEodDays(from, to)` (`report_date, generated_at, data->strip, data->day_off`, never the whole report) and `firstEodDate()` (the pager's first month).
- Page: reads in parallel after `requirePermission("reports.all")`: settings, holidays, the saved days from min(month start, today − 40) to today, the first saved date, `listClientBoard` for this month (not done = planned − done − held, the landing Work card's figure). A past month outside that range is one more `listEodDays`.
- `eod-calendar.tsx` (cells are `DrillLink`s, a future day is not a link), `eod-key.tsx` (weekdays, colours, key; no client import, so `loading.tsx` can use it), `eod-pace.tsx`, `list-row.ts` geometry shared with `loading.tsx`.
- Month arrows: `LeavePager` (`ViewLink`, replace, no history). `?month=YYYY-MM`, held between the first saved month and now.
- Colour: done green (as the landing's parts bar), tasks neutral, overdue at close red; nothing amber here.
- Guide: owner topic `owner-report-eod` text (pictures paused, owner 7 Dec).
- WORKFLOWS §8a line updated. No SQL, no migration, no money.

## Defaults taken (told to the advisor in the plan)
1. The arrows move the calendar only; the pace card is always the current month.
2. Days saved before v3.1 have no strip: the average counts only closed working days with one, and the label says the real count until 14 exist.
3. Working days = the org's weekly off days + holidays (`app.is_working_day`'s rule), today Sundays.

## Tests
- Unit: `eod-calendar.test.ts` (the locked design's numbers: 28 ÷ 14 = 2.0, 30 ÷ 11 = 2.7).
- e2e `eod-report.spec.ts`: the saved day as a calendar cell; a strip day's bars, 44 px cell, 12 px text, pace card, opens its day; installed month arrows add no history. `loading-screens.spec.ts`: pace card and calendar traced.
- Local: typecheck, lint, format, unit (3138), build, budget green. No Docker in this container: pgTAP (unchanged) and Playwright run in CI.

## Matched to the locked drawing (owner rule, 8 Dec)
Every Reports page must be identical to `docs/design/reports-final-locked.html`; any deviation needs the Owner's yes first. Compared page 9 at 375 and 1280 px (commit e7ce27e): the header line, card surfaces, pace figure, chart, cells, bars, key and laptop pager fixed to the drawing.

Owner's answers (8 Dec, via the advisor) on the remaining differences:
- A. Today's cell shows "Live" with no bars (no saved strip; no live read): **keep**.
- B. Future days faded, not tappable: **keep**.
- C. Pace window counts only days with a strip until 14 exist ("last 5 closed working days"): **keep**.
- D. Working days = weekly off days + holidays; a holiday reads "Off": **keep**.
- E. Month arrows move the calendar only: **keep**.
- F. Undrawn states' wording (no closed day yet, nothing left to finish, no working days left, Yesterday live before the cutoff, never-saved day, holiday): **keep**.
- G. Radii use the DESIGN.md tokens (square cell bars, rounded-sm chart bars and swatches): **keep**.
- H. Pager arrows: **match the drawing**, 44 px at every width (`EodPager`, its skeleton too).

Next: hold until v3.11 and v3.12 merge (advisor says when) → merge `main` → `pnpm check` → ONE push (its PR run carries the speed A/B).

## Addition: the pay-day reminder (owner 8 Dec, via the advisor; same PR)
- **Migration** `20261208100000_v313_pay_day_reminder.sql` (expand-only): `org_settings.expense_pay_day` (1–28, default 1; column UPDATE grant under the existing `settings.manage` policy, audited by `audit_row_change`); kind `expense_pay_day` (in-app + push, never email); `app.expense_pay_day_due(org, month)` (the pay day moved past weekly off days and holidays, the org's own rules, read explicitly); `app.expense_pay_day_reminder(now)` (one notification to the active Owner on the due day when approved claims are unpaid; once a month by the payload month; never an amount); pg_cron `expense_pay_day` at 02:30 UTC (08:00 IST). Both functions are service_role only.
- **pgTAP** 180 (the setting, each role, audit, kind, grants) and 181 (due day and shifts, pay day with claims, words singular/plural, link, payload, no amount, once, day before/after, Admin/Crew never, nothing unpaid, carried into the next month, no Owner). Both run with `app.is_working_day` revoked. **Not run locally** (no Docker here): CI's pgTAP job is the first run.
- **Code**: `modules/expenses` (`payDaySchema`, `getPayDay`, `updatePayDay`, `updateExpensePayDay`, `components/pay-day-form.tsx`), Settings → Expenses "Pay day" section (secondary Save, so the receipt Save stays the page's one solid action), its loading skeleton, the header line; push group `reminders`. `database.types.ts` hand-edited for the new column (regenerate with `pnpm db:types` when Docker is available).
- **Link** `/reports/month#expenses-to-pay`: v3.12's Expenses to pay card carries the id (the advisor tells v3.12).
- **Advisor's answers (8 Dec)**: the second part is dropped when k = 0; singular "1 person" / "1 claim"; "earlier months" = expense date before this IST month's 1st; **catch-up within the month**: any 08:00 run on or after this month's due day that finds nothing sent for the month while claims are unpaid sends once (a missed run, claims approved later, a pay day moved to a day already passed). pgTAP 181 has "day after, already sent → nothing" and "day after, missed → once".
- **Docs**: DATA-MODEL (org_settings, kinds), WORKFLOWS §8 job row and §9 row, PERMISSIONS (screens line), guide (Owner: Decide an expense claim, Settings overview).
- **Tests**: unit (`payDaySchema`, push groups), e2e `expenses.spec.ts` (desktop only: set 15, 30 refused, read back, restore 1).
