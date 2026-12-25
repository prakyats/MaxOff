# Handoff: phase-v75b (v4.22.0; v7.5, the visible part)

**Two-step sign-in is each person's own since v4.27.0:** what this file says of the one switch, and its walk below, is replaced by
`docs/handoff/two-step-own.md`.

Builder of the second half: session_015vyzMSACXFDocGrosVjHsq. The first half (`v75-protections`) is on `main`, as v4.10.3.
The phone timings are on `main` since 23 Dec (#250): what Your information says of screen times and error reports is true with them.
Private notes, pictures and the approved samples are in the private repository.

## What is on it
1. **Me, shorter** (approved: B). One line each, the rest one tap in: `me/page.tsx`, `me/rows.tsx`,
   `core/ui/composites/setting-row.tsx`, `core/notifications/components/notifications-row.tsx`, `notifications-sheet.tsx`.
2. **Me → Your information** (approved: A, five folds): `me/privacy`, `src/modules/privacy`, `docs/PRIVACY.md`. No button to
   confirm, no table, nothing on Today or My Day.
3. **The count of refusals is taken back** (owner 24 Dec 2026: "Is it even necessary?"), in v4.22.1, before it was live: no
   count, no morning note, no line about it in Your information. The table and its functions stay, empty (migrations
   `v75_access_refusals`, `v75_access_refusals_words`; off the schedule: `v75_refusals_not_counted`; pgTAP 206).
4. **Two-step sign-in, off until the Owner turns it on; then a must for the Owner, each Admin's own choice** (ADR-0019,
   WORKFLOWS §1c): migrations `v75_two_step_switch`, `v75_two_step_helpers`, `v75_settings_sign_in` (Settings' line: "Two-step sign-in is off"); pgTAP 207, 208 and 210; `src/core/auth/second-step*`,
   `sign-in-status.ts`, `record-sign-in.ts`; `/second-step`; Settings → Sign-in (the Owner); Me's line (`two-step-row.tsx`, an
   Admin's); the reset on a person's page; `e2e/two-step.spec.ts` (the serial chain); `docs/runbooks/two-step-sign-in.md`. It is
   in commits of its own, so it can be taken out whole.
5. **The dependency check** (`pnpm audit:gate`, in CI and weekly; `scripts/audit-gate.mjs`, `audit-allowlist.json`), the definer
   audit (pgTAP 205, migrations `v75_definer_grants`, `v75_definer_grants_handin`), focus that returns to the opener, and a
   loading screen for Set password.

## Before the first use on staging and production
Supabase dashboard, each project, Authentication → Multi-Factor: TOTP enabled (its default), and "Limit duration of AAL1
sessions" off. Nothing else: no secret, no variable. **And the walk has passed on the preview:** Supabase Auth wants both calls of a
code from one address, which only the real Worker can show (`tryCode` asks again a few times when it saw two).

## Kept different from the approved pictures, and why
- On **Me**, the Owner's "Two-step sign-in" line opens its switch in Settings; an Admin's opens their own set-up, as in the picture.
  **While the Owner has it off, an Admin's line says Off and opens nothing.** The picture was drawn before the switch.
- **A freelancer's name opens what the live page said of them:** what they do, since when, the number itself, and "You note, update and
  hand in their tasks for them." The picture has the name and the call button alone, and the Crew see those four nowhere else. The row
  has a › for it, beside the call button.
- **Me's two sheets say "You're offline…" themselves:** on a phone they lie over the band that says it, and before, the form was on the
  page above it.
- The Owner's set-up opens from Settings, so it says **Not now** (back to Settings), not Sign out.
- The switch's words say what it does for whom: "You add a code from an authenticator app after your password. Each Admin chooses in
  Me.", and its question "Each Admin can then turn it on for themselves, in Me." The picture's were for the Owner and the Admins together.
- The question that turns it off has the code's box in it (its words ask for the code), and says one thing more truly: "Until you turn
  this back on, it is asked for only before a new password." The picture's said no one is asked. An Admin's own says "Then only your password
  signs you in."
- The reset's question starts with a sentence more than the picture: "The code on their phone stops working, and they are signed out on
  every device." It does, so it says so.
- "Copy the key" also shows the key under it once tapped, so it can be written down.
- The Owner turned it off, and somebody kept their app: they are still asked for its code before a **new password**. Supabase Auth asks it.
- "Lost your phone?" before a **new password** says "Then ask for a new link." in place of "Then turn it on again in Me.": the reset ends
  that screen too.
- "Lost your phone?" for the Owner has a second sentence, for when the key is gone or somebody may have the phone: it names the
  written step. Without it that screen had no way on.

## Known, and left as it is
- **Look at Me first** in this release's speed checks and on the real phones. v4.10.3's staging check marked it slower for the Crew twice
  (+83 and +74 ms at the last byte), with nothing changed on that page; on one machine it was even, and the same code against itself
  differed by 265 ms there. This release does change that page, so its own numbers count.

## What is never asked for a code, and where that is held (pgTAP 208, part 5, each run off and on)
| What | Its test |
|---|---|
| Every scheduled job (`cron.job`, all of them) | "on, each does what it does off", "and none fails" |
| The 8 am message | "the Owner gets the 8 am message" |
| An alert to the Owner and an Admin, and its push | "an alert is written for both", "and sent to both" |
| An upload by link, from the name to the last byte | "somebody with the link says who they are", "and starts a file", "its place in Drive is kept", "and it is done" |
| The file copier, Drive, the hand-in and every other call the server makes for itself | "the server's own calls answer the same" (every function only the server may call) |

## No record answered these; the advisor agreed on 23 Dec
- **An Admin turns theirs off:** the app they set up goes too, so on again is a new set-up. If it stayed, a new password would still
  ask for its code while Me says Off. Nobody is signed out by it, and their History has a line. (Entering a code always ends that
  person's sessions that never had one: Supabase Auth does that, here too.)
- **An Admin made Crew:** the same, for the same reason: Crew are never asked.
- **Who has it on is on no screen.** Reset shows on a person's page once they have a code, and History has each on and off.

## A lost phone, and where that is held
- **An Admin's:** the Owner resets it (pgTAP 207 part 8; `two-step.spec.ts` "a lost phone", in pages still open on two devices). Their
  alerts end with it. Then they choose a new password, sign in with it, and turn it on again in Me with the new phone.
- **The Owner's, with the key they kept:** any authenticator app with the same key gives the same codes (`two-step.spec.ts` uses the key
  the set-up screen shows).
- **The Owner's, without it, or in somebody else's hands:** `select app.second_step_recover();` in the Supabase dashboard (pgTAP 207
  part 9; the runbook).
- **A phone only, that loads MaxOff again on the way back from the authenticator app:** the key they added still counts, up to three
  set-ups open at once (`second-step-actions.ts`; `two-step.spec.ts`, "an Admin turns it on in Me").
- **Going back a version while it is on:** off first (`docs/runbooks/incident.md`).

## The walk (Owner; laptop, then the phone)
**What you decided about two-step sign-in, as a reminder:**
- **26 November:** a must for you, each Admin's own choice in Me, never for the Crew.
- **22 December:** a switch in Settings, not on by default.
- **Both stand:** nothing is asked of anybody until you turn it on. From then on you need a code, and each Admin only if they turn it on.

1. Me: the lines, your name (email, phone, Edit profile, photo), Notifications, Your information (open each line), Theme, back each time.
2. As an Admin and as Crew, the same screen: Attendance and Claims, and a freelancer you look after (their name, and the call button).
   The Admin's Two-step sign-in says Off and opens nothing; Crew have no such line.
3. Settings → Sign-in: Off. Turn on → Set up my code → Not now. Again: scan, keep the key, a wrong code, the right one: On.
4. An Admin who was signed in carries on, and signs in again with the password alone. In Me, Two-step sign-in now opens the set-up:
   Not now, then again to the end: On.
5. That Admin signs out and in: the code, then where they were going.
6. Forgot your password, as that Admin: the code first, then the new password.
7. You reset that Admin from their page. They are out, and the password alone signs them in. In Me: Off; on again with a new code.
8. That Admin turns it off in Me, with a code: the password alone signs them in. On again.
9. Crew sign in: no code.
10. Settings → Sign-in → Turn off, with a code. The Admin signs in with the password alone.
11. The guide: Use Me, Your information, Ask for a code at sign-in (an Admin: Add a code to your sign-in).
**Leave staging with two-step sign-in off** (the speed checks sign in there).

**Good to know about two-step sign-in:**
- When you turn it on, your other devices ask you to sign in again within the hour, with a code. Whenever somebody enters a code, Supabase
  ends that person's sessions that never had one. So the same goes for an Admin who turns it on.
- No screen lists who has it on. A person's ⋯ menu offers Reset once they have a code, and their History has each on and off.

**Small things that differ from today:**
- Me: the five headings and most of the small grey explanations are gone. What they said is where you tap, or in the guide.
- Keyboard on a laptop: after a sheet or a question closes, Tab goes on from the button that opened it. Today it starts again at the top.
- Set your password: the form shows in grey while it loads. Today the page is blank for that moment.
- A password link used on two devices: once one has saved, Save on the other opens the sign-in page, with "Please sign in again." (v4.22.1). Today the form says "Please sign in to
  continue."
- Your old links to Attendance and Claims open Approvals, or Everyone today, as you decided on 23 December. Today they say "No access".
