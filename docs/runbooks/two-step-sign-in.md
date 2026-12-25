# Runbook: two-step sign-in (Owner)

What it is and why: ADR-0019. In short: everybody turns it on or off for themselves, in **Me → Two-step sign-in**: you, Admins
and Crew. While theirs is on, each new sign-in of theirs asks for a code from an authenticator app after the password.
Whoever doesn't turn it on signs in as before. Yours changes nobody else's.

## Before the first time, once per Supabase project

Supabase dashboard → the project → **Authentication → Multi-Factor**: **TOTP (App Authenticator)** is **Enabled**. It is
Supabase's default. _(unverified: follow the dashboard if it is named differently, and correct this file.)_ If it is off,
the set-up screen says "Codes can't be used right now" and nothing can be turned on.

On the same page, leave **"Limit duration of AAL1 sessions" off** (paid plans have it): it would sign out the people who
carry on without a code.

**And be able to open Supabase without your phone:** its own sign-in from a laptop, with a second way in that is not
this phone. It is the way back if the phone and the key are both gone.

## Turning it on

1. **Me → Two-step sign-in.** Scan the picture with Google Authenticator (or any authenticator app) and enter the 6 digits.
2. **Keep the key.** "Copy the key" shows it. Put it where you keep passwords, not only on the phone, and this page
   beside it.
3. Your other devices ask you to sign in again within the hour, now with the code. (Each time somebody enters a code,
   Supabase ends that person's sessions on other devices that never had one.)
4. **Tell your team** it is there: Admins and Crew find it in the same place. Each sets up their own code, if they want it, and
   turns it off again there with a code.

**Before going back to a version older than v4.22.0, turn it off for everybody:** that version has no screen for the code
(`incident.md`, "roll back").

## Somebody lost their phone

**An Admin or Crew:** open their page, **⋯ → Reset two-step sign-in**. Their old code stops working, and they are signed out on every
device, alerts too. Only the password signs them in until they turn it on again, so **have them choose a new password
first**: "Forgot your password?" on the sign-in page. Then they sign in, and turn it on again in Me with the new phone.

**You, and you kept the key, and nobody else can have the phone** (broken, or wiped): add the key to an authenticator app on
the new phone, and enter its code.

**You, and the key is gone too, or the old phone may be in somebody else's hands:** Supabase dashboard → the
**production** project → **SQL Editor**, run exactly:

```sql
select app.second_step_recover();
```

It turns your two-step sign-in off, removes your authenticator app and signs you out on every device, alerts too. It changes nothing
else, and MaxOff's history keeps a line of it. Then **choose a new password** ("Forgot your password?" on the sign-in page), sign
in, and turn it on again as above. It changes nobody else's. Run it only for this.

## Turning it off

**Me → Two-step sign-in**, with a code: off for you alone. The code you had is gone: on again is a new set-up, with a new key to
keep. Nobody is signed out by it.

**Somebody is asked for a code they never set up:** the same reset, then a new password. (Yourself: the written step above.)

**If somebody may know a person's password** and that person has a code set up: their page, **⋯ → Reset two-step sign-in**. It signs
them out on every device. Then they choose a new password. Without one: `incident.md`, "A lost phone or a compromised account".
