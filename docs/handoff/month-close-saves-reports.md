# month-close-saves-reports: a closed month keeps every report (owner, 22 Dec 2026)

From main c4de3b8f. Expand-only migration `20261223034300_month_close_saves_reports`, pgTAP 220, no new screen, no new permission.
With it, on its own commit: **the 08:00 message as a notification only** (below), migration `20261223034400_morning_message_push_only`, pgTAP 221.
And `today-client-counts`, joined for one run: an Admin's My clients says both numbers again, and Extra work fits a phone
(`docs/handoff/today-client-counts.md`; no migration, one read back on an Admin's Today).
**It must be live before 6 January 2027**, when the first priced month (December) can be closed. The rules: WORKFLOWS §7.1 "As built (every report)";
the document: DATA-MODEL §9a; who sees it: PERMISSIONS "Month close". The approved pictures are in the private repo (`2026-12-22-month-close-sample`).

## What it does
- **Close and Correct save Month, Tasks by person and Client work** beside the revenue, as they stand at that moment, without the next month's work.
- **The three pages show those figures** for a closed month, with "Closed 2 Dec · saved figures" by the month's name (after a correction
  "Corrected 8 Dec · saved figures"). A tap opens Month close; Back returns to the page. Open months, weeks and custom ranges are as before.
- **Month close says who moved** in the three, before the revenue lines: "Tasks by person: Arjun, Kiran". Names only.
- **Revenue, Last 6 months:** a closed month shows its saved figure (it showed today's beside "Closed 2 Dec · v1").

Kept as the advisor ruled: a month closed before this release says "live figures" until it is corrected (there is none in production); the
latest version's day is the line's day; who moved is the Owner's alone. A month before the first priced month has no line.

## Differences from the approved pictures
None on the six page pictures: the build matches them pixel for pixel (1280 and 375), and so do the close screen and the Correct sheet. Not in the pictures:
- **The next month's work is left out** (the review's finding; the owner's yes, 23 Dec 09:14: "Only its own tasks", with the picture's 15 open and the built 2 side by side). An ended month's live page also counts what is
  open, overdue, stuck or due soon from after it, so January's late tasks would have stood in December for good. In a closed month Tasks by person's
  Open, Overdue and late list are the tasks due by its end; Client work's Overdue and Stuck are its own deliverables or older ones (every one: the live lists stop at the 200 longest waits); a By Admin card
  is never "At risk" and has no next action and no open escalations; a person or a client who came later is not listed. **At the tap on Close,
  Open and Overdue on Tasks by person can drop**, so the Close sheet has one new line: "Work due after 31 Dec stays in January." (closed later than the next month: "in its own month").
- The close's confirmation says what is saved: "Revenue, Month, Tasks by person and Client work".
- Days undecided at the close: "2½ days not decided at close" with who, in place of "waiting for your review". The tap to Approvals stays.
- At 200% text the line wraps under the month's name (the sample's was cut at 360 to 390 px).
- The line under the title is as in the pictures: an open month's is today's ("IST month, live: …", "… on hold now."), a closed month's has neither word. The
  loading screen can't know which it is and says the open month's, so on a closed month the word goes when the page arrives.

## Stays live on a closed month
Expenses to pay and Month's "To pay"; a person's own month (People → person → Month), which a row of Month opens; a client's page; Where work is
stuck; and the next month's "4 fewer than Dec". The guide says so under "Close a month".

## With it: the 08:00 message is a notification only (owner, 23 Dec 2026: "Only the notification")
The Owner's morning message stops going by email; the push is as it was (same words, every day, a tap opens Today), and so is every other
email, the weekly summary included. The rule: WORKFLOWS §9a "The morning message".
- **The switch is one flag:** `notification_kinds.always_email`, off for `owner_digest`. `email_claim` reads it when it queues the emails of the
  last 24 hours, so a message written before the release is not mailed either. An email already queued is sent without the flag being asked, so
  the migration closes one still waiting (`failed`, `push_only`), under the claim's own lock: tried in two sessions, without the lock a run half
  way through at that moment would still mail it two hours later.
- `digest_daily`, `email_claim` and the push are untouched. The email's own words stay in the code: the flag alone would bring it back, and
  `/diagnostics/morning` shows them.
- **What goes with the email:** the message can't be read again once swiped away (it isn't in Alerts), and "Emails held back yesterday" was in the
  email only: Today's Attention says the same day's. Quiet hours that end after 08:00 hold the push, and with other pushes held it becomes one
  "2 updates while you were away" (docs/IDEAS.md); by default they end at 07:00.
- pgTAP 221 (new messages with and without a phone, every always-emailed kind beside it, the migration's own text run on rows as they were, a day
  at the email limit), 13 of its 19 red without the migration; 40, 49 and 55 say the new rule, and 55's checks of the emailed digest are on the
  weekly summary. `e2e/push-cron.spec`: one dispatcher run emails the weekly summary and nothing for this one.

## Checked
See the READY post for the last run's figures. pgTAP 220: who may read (five kinds of people, three reports and two wrong asks, before and after the
close), what is stored equals the live reads row for row without the next month's work, no amount, no other organization, what is and is not a
change, a correction, a month closed before. It passes as if run on 55 other days (every day of five weeks, the turns of other months), and fails
for each of 99 broken copies of the functions. Eleven months of the measure seed match a hand count, client by client and person by person. Playwright `month-close.spec`: close → the three pages (Client work both ways) keep the whole row while a day, two tasks and a deliverable
move → who moved → Correct → today's figures, at 1280, 375 and 430, with the back gesture; and a month before the first price. The same test fails
on every one of the four views in a build made to recount.
Cost on the measure seed (154 people, 7,200 deliverables): close 0.22 s, the close screen's read 0.26 to 0.33 s, a saved report 2 to 4 ms.

## The walk (the Owner, on the test copy; about 6 minutes)
The builder prepares staging first, with the walk job: `month-close-items` as the Crew (a note about a day off they worked), then as the Owner:
`month-close-items` (answers that note, corrects October so it keeps its reports, adds September), `month-close` (corrects November by taps and checks
the three pages, the line, Back and Revenue; September is only looked at), `month-close-items` again (one day, one task and one deliverable of November
changed) and `month-close` once more. Last, `month-close` as an Admin and as the Crew. September stays open for the Owner.

**October and November are closed on the test copy since your earlier walks (26 November and 7 December), and a closed month never opens again, so
September is there for you to close. September was added to the test client for this; nothing real.**

**Close a month on the test copy only, not in the live app before this release is out:** a month closed there today would keep only its Revenue.

**What you decided:**
- 9 October: closing a month saves everything its reports show, and a closed month never reopens; a mistake is corrected with a note.
- 22 December: Month, Tasks by person and Client work stay as you closed them.
- 23 December, "Only its own tasks": a closed month keeps only its own work, so Open and Overdue can drop when you close it. A task due in December
  leaves November's page and stays on December's. Late work left from before November still counts.

**Reminders, on a closed month only; these were not on your pictures:**
- The sheet at Close says "Work due after 30 Sep stays in its own month." and names all four reports. In January, for December: "stays in January."
- Client work, By Admin: no next thing to do, no escalations, never "At risk". This month's page keeps them.
- Month: days you had not decided read "2½ days not decided at close". A tap still opens Approvals.
- Revenue, Last 6 months: the saved figure, not today's.
- After a correction the three pages say "Corrected ‹day› · saved figures"; Revenue keeps "Closed ‹day› · v2".
- The three pages list the people and clients of that month, by the names they had then; Revenue uses today's names.

1. **On the test copy:** Reports → Tasks by person → Month → September: look at Open. Then Reports → "September isn't closed yet" → "Close September".
   **The sheet says "Work due after 30 Sep stays in its own month."** Close it.
2. Tasks by person at September again: **"Closed ‹today› · saved figures"** by its name. Open and Overdue are September's tasks only.
3. Reports → Month, and Client work (By client, then By Admin), at September: the same line.
4. On the phone, tap the month's name on any of them: Month close opens. Back: the page you came from.
5. Month at November, "Corrected ‹today› · saved figures": tap it. "Changed since close" says who moved in Month, Tasks by person and Client work,
   then the revenue lines.
6. Back. The person named under Month still has the days that were saved, though one was changed since. Tap them: their own month has the change.
7. November's line again, "Correct November", a note, "Save version 4": Month close says "Nothing has moved." and the three pages show today's figures.
8. Reports → Revenue, Last 6 months: September, October and November have the figures their own pages show.
9. This month, a week and a custom range: no line, and every word as before, "live" (Month) and "now" (Client work) under the title included. A closed
   month leaves those two words out, as on your picture.
10. An Admin and a Crew member: /reports/month, /reports/people and /reports/client-work say "not allowed", as before.
11. Help → "Close a month" and "Correct a closed month": the text says all this. "Your 08:00 morning message" says it is a notification only.
12. **As the test Admin:** Today → My clients. Each client says what is overdue, then both numbers ("1 overdue · 3 open tasks · Deliverables 4/6 done"),
    the summary you asked for on 17 December. A tap opens the client; Back returns.
13. **As the test Crew, on a phone:** Me → Claims → Extra work. The page fits: the answer "1 comp leave granted · use by 31 Dec · Counted as a day
    worked" wraps, and Add note opens whole.

The 08:00 message can't be tried on the preview: from the morning after the release it comes as a notification, and no email.

## Release note (the Owner)
**A closed month stays as you closed it.** Closing a month now keeps Month, Tasks by person and Client work too, not only Revenue. The three pages
say "Closed 2 Jan · saved figures" by the month's name; tap it to see what has moved since and who, and Correct saves today's figures as a new
version. What is due after that month is not in it, so Open and Overdue on Tasks by person can drop when you close: those tasks are on this month.
Admins and the Crew see nothing of it.
**Your 08:00 morning message comes as a notification only,** no longer by email too. Your weekly summary still comes by email.
**Admins:** on Today, each of their clients says both numbers again, the open tasks and the deliverables done. **Admins and the Crew:** Extra work no
longer slides sideways on a phone.
