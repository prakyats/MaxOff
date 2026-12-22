# owner-morning-message (advisor, 22 Dec 2026), for v4.10.2

From main c4de3b8f. It goes into v4.10.2's one PR (`fix-taps-text`). One migration; no screen, read, permission or money
change, and no new types.

## What was wrong
The Owner's 08:00 message (approved 30 Nov, shipped in v3.1.0, described in his guide) was never sent. 6.5 had taken
`digest_daily`'s pg_cron row away for the weekly digest; v3.1 made the function write the morning message and never put the
row back. His own overdue notices have been recorded as told since then, because this message was meant to carry them.

## What it holds
1. **Migration `20261222145526_v4102_morning_message_schedule`:** `digest_daily` at `30 2 * * *` UTC, 08:00 IST every day, as
   5B had it. Nothing goes out when it is applied.
2. **Tests.** pgTAP 55 said the job was gone; now it asks for the one job, runs the job's own command twice (one message, one
   push), and sends the first message after three weeks of notices (one email, one push, nothing older with it). pgTAP 64: its
   two lines on the job. **pgTAP 145 now lists all 16 jobs**, so one that is lost, renamed or re-timed fails there, and
   `tests/scheduled-jobs.test.ts` holds the restore runbook to the same list. Without the job, 55, 64 and 145 fail.
3. **`docs/runbooks/backup-restore.md`:** the 16th job. `go-live.md`'s "two" calls: every one.
4. **WORKFLOWS §8 and §9, DATA-MODEL:** the job's history, and that the message is push and email, not in Alerts (it said
   "in-app"; the kind has `in_app` false and the Owner's Alerts never showed it).
5. **`e2e/walks/smoke.walk.ts`:** the Tasks link is found by its word. A count is part of its name ("1 Tasks 1 waiting"), so the
   Crew's smoke walk was red on v4.10.1's preview with nothing wrong. Run here: Crew with a waiting task, Owner, Admin, all green.

The Owner's guide ("Your 08:00 morning message") already says what now happens: no change.

## The first message
It doesn't unload the weeks without one. Every line is now or yesterday: the decisions waiting, one line per Admin with what is
overdue ("Ravi: 5 overdue · 4 escalated (told 18 days ago)"), overdue tasks, one line on yesterday, who can't be reached, and
yesterday's held-back emails. The dispatcher emails nothing older than 24 hours.

**Proved on the local stack (22 Dec, 20:31 IST, fresh database):** 20 deliverables of one Admin overdue for 1 to 20 days, 21 old
unread notices of the Owner's, his phone on a fake push service, Resend stubbed on this machine. pg_cron fired the job's own row
(moved to the next minute), the dispatcher ran three times, then the job fired again and the dispatcher ran three times more:
**one row, one push ("Local Admin: 20 overdue · 19 escalated (told 19 days ago)", opens Today), one email**.
With the default quiet hours (22:00 to 07:00) 08:00 is not quiet; the daily email limit takes this message before other
ordinary mail.

## When it starts
The first 08:00 IST after its migration reaches the database: production, the morning after the release. **Staging got it with
the branch's first push** (22 Dec, 21:22 IST: the Preview workflow applies a branch's migrations there before it builds), so
the staging Owner's address gets one every morning from 23 Dec, and nothing in it says "Staging" (IDEAS). On the weekly
digest's day (Monday unless he changed it) he gets both emails at 08:00, as approved.

## Release note lines, for v4.10.2's section
- Owner: **"Your 08:00 morning message now arrives,** every day, by notification and email: how many decisions wait for you, who
  is behind, and one line on yesterday. It was approved on 30 Nov, but nothing was starting it. The first one comes the morning
  after this release."
- Crew and Admins: nothing.

## For whoever merges it
- pgTAP assertions: +4 (55: 56 → 58; 145: 3 → 5). No new test file, so no number is taken.
- A branch that adds or moves a pg_cron job adds it to pgTAP 145's list and to the runbook's.
