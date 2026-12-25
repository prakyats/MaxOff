# Privacy: the staff notice and the retention rule per record

**Owner decision (26 Nov 2026, v7.5 Q1):** the staff privacy notice is
approved with the periods below. **A lawyer checks the wording before v8.0.**

- **The words** live in `src/modules/privacy/domain/notice.ts` (and nowhere else): five lines, each opening to
  the rest (owner, 22 Dec 2026). Every sentence is true of the app as it is: a change to what MaxOff keeps, sends
  or removes changes the line that says it, in the same task.
- **Where it shows:** **Me → Your information** (`/me/privacy`) for every role, and the guide's "How MaxOff uses
  your information". Nothing on a home screen, and nothing records who read it (owner, 22 Dec 2026: "only in me").

## The periods (owner, 26 Nov 2026)

| Records | Kept for, after the person leaves | What it covers in MaxOff (DATA-MODEL) |
|---|---|---|
| **Attendance, leave, expenses** | **8 years** | `attendance_days`, `attendance_events`, `early_leave_requests`, `extra_work_notes`; `leave_requests`, `comp_leave_credits`, `comp_leave_credit_uses`; `expense_claims` and their receipt files |
| **Tasks and chat** | **3 years** | `tasks` and their assignees, stages, submissions, reviews and warnings; `task_comments`; `task_requests`; the files attached to them |
| **Sign-in records** | **1 year** | `session_events` (sign-ins and sign-outs, a salted hash of the IP address) |

The notice says it as "As long as you work here, then 1 to 8 years", with each period behind that line. Two more
are nobody's record (owner, 22 Dec 2026): **screen times 30 days**, counted in MaxOff (`app_speed_times`: the
screen, the milliseconds, the day and the version, nothing that says whose phone it was) and at Sentry; and
**error reports at most 90 days**, at Sentry.

**Not set by the owner yet** (no period, so nothing changes for them): profile details on `members`
(kept while the account exists, deactivated rather than deleted), `notifications` and their deliveries,
`activity_log` (each record's history), and client work (`clients`, `projects` and their items). Client work
is the studio's business records, not a person's.

## What happens at the end of a period

**Nothing is deleted before v8.0, and nothing is deleted automatically today. Any automatic deletion needs an ADR and the owner's explicit OK before it is built** (invariant 9: nothing is destroyed, and only the Owner deletes permanently; advisor, 26 Nov 2026). It is not part of v7.5.
Except the screen times, which are nobody's record: what is older than 30 days goes by itself, as the owner set it (2 Dec 2026).
- A job for a period comes only **after v8.0**, once the lawyer has checked the wording, and only with an ADR
  and the owner's explicit OK. It is a separate task with its own plan and tests.
- Any removal follows invariant 9 (CLAUDE.md): archived first, with a reason and a history row, and a
  permanent delete only by the Owner.
- A member's own requests (to see, correct or remove what is kept) go to the Owner: the notice says "Ask the
  Owner", with no name or email (owner, 26 Nov 2026), so it shows nobody's contact details. The
  Owner answers them by hand until there is a screen for it.

## Service providers named in the notice

Supabase (database), Cloudflare (hosting and files), Google Drive (files), Resend (email) and Sentry (error
reports, scrubbed of names, emails and money, and how long screens take to open on a phone:
`core/observability`; a laptop's times go to MaxOff's own count only, `app_speed_laptop_times`).
