# ADR-0019: Two-step sign-in: a must for the Owner, each Admin's own choice, and the database asks for the code

- **Status:** accepted
- **Date:** 2026-12-23. Three answers of the owner's stand together:
  - **26 Nov 2026:** required for the Owner, optional for Admins, who turn it on in Me; not offered to Crew.
  - **22 Dec 2026:** "it should be an option in a settings to enable it. it shouldnt be on by default".
  - **23 Dec 2026:** both. The switch in Settings turns the feature on; from then it is as decided on 26 Nov.
- The screens are the approved samples of 22 Dec.

## Context
The Owner wants to be able to ask for a code from an authenticator app after the password: always for themselves
once it is on, and for each Admin who wants it. Nothing may change for anybody until then, nobody may be locked out
by it, and a screen and the database must never disagree about who has signed in.

## Decision
1. **One switch, the Owner's, off by default. While it is on, it is a must for the Owner and each Admin's own
   choice,** made in Me. Crew are not offered it. It is kept on the rows of the people who are asked:
   `members.second_step_since`, null when they are not, else since when. The Owner's row is the switch. An Admin's is
   set only while the Owner's is: by that Admin (`second_step_choose`), or when the Owner turns the switch on again
   and the Admin still has an app set up. Every check reads the caller's own row already, so asking costs no read
   more, on or off.
2. **The code is Supabase Auth's** (TOTP, an authenticator app). MaxOff stores no key and checks no code itself.
3. **One rule, in the database:** `app.sign_in_owed(since)`. It is on for them, they signed in after it was
   turned on, and the session has not passed the code (its token's `aal`). It is
   asked inside `app.current_member()` and `app.has_permission()`, which every table's policy and every function's
   own check already stand on. So a sign-in that owes its code reads and does what an account that is switched off
   does, everywhere, for everything added later too (pgTAP 208 compares the two, table by table and function by
   function, and holds by the catalogue that every policy and every function of the API asks one of them). The app keeps no
   rule of its own: when a person's own row does not come back it asks why
   (`sign_in_status()`) and shows `/second-step`.
4. **An open session carries on.** The code is asked from the next sign-in. A refreshed token still says when its
   session signed in, so nothing has to be remembered about who was signed in when. (Supabase Auth itself ends a person's
   sessions that never had a code each time they enter one; they sign in again there, with the code.)
5. **The code is set up before anything is turned on:** the Owner from Settings, an Admin from Me, on the screen
   that asks for it at each sign-in from then on. So nobody is ever asked for a code they do not have.
6. **Turning it on or off takes a code entered just now** (`second_step_switch`, `second_step_choose`).
   - **The Owner turns it off:** off for everybody, and everybody keeps the app they set up, for the next time.
   - **An Admin turns theirs off, or is made Crew:** their app goes too, and turning it on again is a new set-up.
     Supabase Auth itself changes no password without the code of somebody who has an app, and a person who is not
     asked for a code to sign in should not be asked for one there. No session ends, and their history has the line.
7. **Nobody is locked out.** Somebody who lost their phone is reset by the Owner from their page
   (`second_step_reset`): their app stops working, every session is over at once (`members.signed_out_at`), the alerts to
   their devices end, and theirs is off: the password alone signs them in until they turn it on again in Me. The Owner
   keeps the key of their own app, and has one written step in the Supabase
   dashboard for the day the key is gone too (`docs/runbooks/two-step-sign-in.md`).
8. **What has no signed-in person is asked nothing:** the scheduled jobs, the 8 am message, alerts and their
   delivery, uploads by link, and the server's own calls (pgTAP 208 runs each, on and off).

## Alternatives
- *A check in the app alone* (a rule in `requireMember()`). One place fewer, but the API and the live updates would
  have answered by another rule than the screens. Rejected.
- *One switch for the Owner and every Admin together.* Built first, from the words of 22 Dec alone: each Admin would
  have had to set a code up at their next sign-in. Replaced on 23 Dec, before it shipped.
- *Required for the Owner from the release on* (November's draft). Replaced by the switch, off by default.
- *The switch as a setting of the organisation* (`org_settings`). One read more in every check, for every row of a long
  list. Measured, and rejected.
- *Codes MaxOff sends by email.* A second password in the same mailbox as the reset link. Rejected.

## Consequences
- Off, or for an Admin who chose nothing, the two helpers look at two empty columns of the row they read already, and
  at nothing else. pgTAP 141 holds both equal to their earlier bodies, for every member, while it is off; pgTAP 208
  holds that an Admin who chose nothing reads and gets the same with it on.
- A new function or table needs nothing to be covered: standing on the two helpers is enough, and pgTAP 208 fails when
  something does not.
- Both hosted projects need Supabase Auth's authenticator setting on (its default).
- Somebody invited as an Admin, or made one, starts without it, and may turn it on in Me.
- An Admin sees only their own. The Owner sees no list of who has it on either: a person's page offers Reset once that
  person has an app, and History has each on and off.
- The two migrations are separate: the switch and its functions (`v75_two_step_switch`), and the two helpers
  (`v75_two_step_helpers`). They are taken out together: a switch that the database does not ask for is no switch.
- A version before this one has no screen for the code: the switch is turned off before going back to one
  (`docs/runbooks/incident.md`).
