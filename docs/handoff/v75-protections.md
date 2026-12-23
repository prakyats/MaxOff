# Handoff: text and date limits, and the Owner's own tasks (`v75-protections`, ships as v4.10.3)

Only this branch writes this file. From `main` b2f3cd46 (v4.10.2). The plan, the rulings and what is left are in the
private repo (`maxoff_data/advisor/2026-12-22-phase-v75b-handoff.md`); this file says what is built.

## Built
1. **A task only the Owner is on is the Owner's own** (migration `20261222142100_v75_owner_own_task`, pgTAP `200`).
   - The rule: an Admin opens such a task only when they made it or check it. Running the client it is labelled with
     gives them the Owner's busy time, as the Calendar and People already show it. As soon as somebody else is on it,
     it is an ordinary task on their client.
   - It lives in three places, changed together: `app.task_visible`, `app.task_visible_to` (now PL/pgSQL) and the set
     inside `app.directory_visible_ids`. pgTAP `200` holds the first two equal for every member and task, and checks
     the third; `141`'s reference copies follow.
   - PERMISSIONS §2 said more than WORKFLOWS and the v6.5 notes; it now says the same rule. The Admin guide's
     "All tasks" says what the list holds.
   - Cost: about 0.025 ms more for each task an Admin with many labelled tasks reads (13 clients, 3,000 such tasks: a
     month's 434 rows 126 → 137 ms, one task no difference).
2. **Error reports name nobody** (`core/observability/scrub.ts`, `element-path.ts`; ARCHITECTURE §18.2).
   - A tap is said by tag and `data-slot`, a request by method, status and path; quoted values, a row's values, file
     names, spaced phone numbers and grouped amounts are replaced; what was logged is left out.
   - `scrub-names.test.ts` runs the two installed SDKs with made-up names put in every way a report collects something.
     None comes out, and what finds a fault (the path, the constraint, `reading 'map'`, the database code) stays.
   - Nothing in `client-sdk.ts`, `options.ts` or `server.ts` changes, so `phone-speed` merges beside it.
3. **Limits on write, and on what is on its way** (migrations `20261222143600_v75_upload_limits` and
   `20261222145000_v75_write_limits`, pgTAP `201` and `202`; DATA-MODEL §0 "Limits on write", §8a, §8b; WORKFLOWS
   §5B.6, §5C). The numbers are set so that a real shoot or a busy chat never meets them, and each one waits rather
   than refuses where it can.
   - Uploads: 120 files on their way per link at once (the page opens up to 10 a phone); one person's 12 stays, and a
     hand-in's 6 and the space guard now count only what moved in the last 15 minutes, as a link's already did; a
     hand-in's file that has not finished in 8 days is let go, as a link's. Erased network details are not written again.
     "Files received" names the senders only to somebody who sees the Uploads card. A file that waits its turn says so in
     its own row.
   - Texts are trimmed at the ends and business dates kept between 2000 and 2100 by triggers that look only at what a
     write changes, so an old row stays editable. The forms say "Check the year." beside the date first
     (`core/time/business-date*`).
   - Chat: 60 messages in 5 minutes on a task and 1,000 a day by one person; the text stays in the box.
   - A name with half of a character in it (`core/lib/savable-text`) is that file's own "can't be sent", so the files
     after it go on; anywhere else the message says a character can't be saved.
   - **Order:** `public.handin_file_start` is also re-created by `uploads-one-place` (`20261222184000`). Its builder has
     this branch's 15 minutes and six in that body, tried the two together (every database check passes) and dates that
     migration after these before the second of the two merges.
4. **Alerts follow what a person may see now** (migration `20261222151500_v75_alerts_follow_access`, pgTAP `203`;
   PERMISSIONS §2, WORKFLOWS §9, DATA-MODEL §9).
   - `app.notify` writes an alert about a task only for somebody who can open the task then, whichever function or job
     sends it. An alert that names no task is not affected.
   - Alerts, push subscriptions and the walkthrough row are read while the account is active, through
     `app.current_member()` like every other table. `203` fails if a rule ever opens on the caller's id alone.
   - `40` and `120` alerted people about a task that did not exist; both now have a real one, every check unchanged.
   - The bell's count costs less (3,000 alerts, 40 reads each, both orders: 4.5 ms before, 1.1 after; the shell's one
     read 5.7–6.1 before, 3.4–3.7 after): the caller is worked out once, not once a row.
5. **Which POSTs a page takes is settled in the proxy** (`core/auth/page-posts.ts`, in its session check;
   ARCHITECTURE §18.5 has the table of who may send what, and what to do when adding a public form or a handler).
   - No call to Auth or the database is added, and asking for a page is as before.
   - A tap whose session has ended keeps its page and what was typed, and says "You're signed out · Sign in"
     (`core/auth/signed-out.ts`, the same card as "MaxOff was updated"), whichever screen made it: the app's one
     fetch observer hears every save's answer. A screen that calls an action outside `useAction` takes that answer
     through `unlessSignedOut`; `signed-out.test.ts` names every file that does. While the card shows, a tap on it closes
     no form under it and the app re-reads nothing by itself. Sign in comes back to the page, also when another tab
     signed in meanwhile.
   - In Chat, words that were not sent go back to the box, and the next message typed meanwhile stays there.
   - Any request's body is at most 1 MB, settled at the Worker's entry (`core/http/body-limit.ts`).
   - Checked on `next start` (`e2e/production.spec.ts`, `e2e/auth.spec.ts`) and on the Worker itself (`pnpm build:worker`
     and `wrangler dev`, local database): every answer in the table, sign in, a saved form, and a tap after the session
     ended. The browser states a length on every tap; Next passing an action on states none, so a body without one is
     counted, not refused.
6. **A tap that Next passes on to another of its pages** goes to the app's own address, also on an isolate whose first
   request was the every-minute job's (`worker/entry.js`; `worker/index.js` only joins it to OpenNext now). Before, that
   tap could say "Couldn't reach MaxOff", and a redirect after a tap loaded the whole page.
   - `tests/worker-entry.test.ts` runs the job first, then the tap, and fails without the change.
   - **To see it in the logs:** Workers Logs, search `failed to forward action response` (the tap) and
     `failed to get redirect response` (the redirect). After the release both should be gone; the days before it show
     how often it happened.

## Checked locally
- The whole of `pnpm check` on this tree; a database rebuilt from the migration files.
- In a browser, at laptop and phone width, every spec the change touches: sign in, one-time links, an expired session,
  onboarding, tasks and Chat, deliverables, client work, settings, expenses, people, clients, alerts, refresh on return, a
  tab after a deploy, uploads and hand-in; and the built server.
- On the Worker itself (`pnpm build:worker` and `wrangler dev`, local database), with a timed job as its first request.
- Two readers who did not write it went through the whole branch, one the database half and one the app half, and a third
  through what changed after them.

## The walk on the preview
`e2e/walks/v75.walk.ts` (Preview workflow → `walk`, also = `v75`, once per role): sign in answers, every main screen opens, a
task and a client open by a tap and back returns, the "You're signed out" card with a form open, "Check the year." beside a
date, and, as the Owner, forty files through an upload link. Only the upload saves anything: one task of the Owner's own,
closed at the end. It passes on the local stack as each role at both sizes.
