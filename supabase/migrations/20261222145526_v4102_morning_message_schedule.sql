-- v4.10.2: the Owner's 08:00 IST morning message is sent (owner-approved 30 Nov 2026, v3.1 "One truth";
-- WORKFLOWS §8 digest_daily, §9 "The morning message").
--
-- 6.5 took the daily digest's cron row away (20261007130000_eod_report_weekly_digest: the weekly digest took
-- its place, public.digest_daily stayed as history). v3.1 (20261130140000_v31_one_truth) made digest_daily
-- write the morning message and never put the row back, so nothing has called it: the message was never
-- sent, while app.client_work_alerts records the Owner's own overdue notices as carried by it.
--
-- The row again as 20261003015912_owner_digest had it: every day, 02:30 UTC = 08:00 IST. Nothing goes out
-- when this is applied; the first message is the next 08:00's. It holds what waits and is overdue at that
-- moment and one line on the day before, never the weeks without one, and digest_daily writes at most one a
-- day per organisation, so a second run sends nothing. Expand-only.

select cron.schedule('digest_daily', '30 2 * * *', $$select public.digest_daily(now())$$);
