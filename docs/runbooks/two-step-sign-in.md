# Runbook: two-step sign-in (Owner)

What it is and why: ADR-0019. In short: **Settings → Sign-in** has one switch, off until you turn it on. While it is on,
each new sign-in of yours asks for a code from an authenticator app after the password, and each Admin may turn it on for
themselves in **Me**. An Admin who doesn't signs in as before. Crew are never asked.

## Before the first time, once per Supabase project

Supabase dashboard → the project → **Authentication → Multi-Factor**: **TOTP (App Authenticator)** is **Enabled**. It is
Supabase's default. _(unverified: follow the dashboard if it is named differently, and correct this file.)_ If it is off,
the set-up screen says "Codes can't be used right now" and nothing can be turned on.

On the same page, leave **"Limit duration of AAL1 sessions" off** (paid plans have it): it would sign out the people who
carry on without a code.

**And be able to open Supabase without your phone:** its own sign-in from a laptop, with a second way in that is not
this phone. It is the way back if the phone and the key are both gone.

## Turning it on

1. **Settings → Sign-in → Turn on → Set up my code.** Scan the picture with Google Authenticator (or any authenticator
   app) and enter the 6 digits.
2. **Keep the key.** "Copy the key" shows it. Put it where you keep passwords, not only on the phone, and this page
   beside it.
3. Your other devices ask you to sign in again within the hour, now with the code. (Each time somebody enters a code,
   Supabase ends that person's sessions on other devices that never had one.)
4. **Tell your Admins** it is there: **Me → Two-step sign-in**. Each sets up their own code, if they want it, and turns it
   off again there with a code. Turned off, their code is gone: on again is a new set-up.

**Before going back to a version older than v7.5, turn it off:** that version has no screen for the code
(`incident.md`, "roll back").

## Somebody lost their phone

**An Admin:** open their page, **⋯ → Reset two-step sign-in**. Their old code stops working, and they are signed out on every
device, alerts too. Only the password signs them in until they turn it on again, so **have them choose a new password
first**: "Forgot your password?" on the sign-in page. Then they sign in, and turn it on again in Me with the new phone.

**You, and you kept the key, and nobody else can have the phone** (broken, or wiped): add the key to an authenticator app on
the new phone, and enter its code.

**You, and the key is gone too, or the old phone may be in somebody else's hands:** Supabase dashboard → the
**production** project → **SQL Editor**, run exactly:

```sql
select app.second_step_recover();
```

It turns two-step sign-in off, removes your authenticator app and signs you out on every device, alerts too. It changes nothing
else, and MaxOff's history keeps a line of it. Then **choose a new password** ("Forgot your password?" on the sign-in page), sign
in, and turn it on again as above. This is the one statement the Owner runs by hand on production, and only for this.

## Turning it off

**Settings → Sign-in → Turn off**, with a code: off for your Admins too. Everybody keeps the app they set up, for the next
time. A forgotten password still asks somebody who has an app for its code first: reset them if the phone is gone. **On
again:** you are asked for your code at the next sign-in, and so is every Admin who still has one. Whoever is signed in
then carries on, also without a code (ADR-0019, point 4). **If somebody may know an Admin's password, reset that Admin first**
(their page, **⋯ → Reset two-step sign-in**): it signs them out on every device. Then they choose a new password.
