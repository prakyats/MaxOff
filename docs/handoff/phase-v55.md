# phase-v55: v5.5, release by release

One branch name for the whole of v5.5, because `phase-v55-maxoff-staging…` is the preview address registered in the Google console. Each release starts it again from `main`.

| Release | What | State |
|---|---|---|
| **Two Google apps** (this one) | A second Google app beside the first; each connection is renewed by the app that issued it. Nothing new shows until its settings exist | built, on main with v4.10.2; the proof on staging comes next, from 14:00 IST on 23 Dec |
| c1. One Uploads place | One card and one button on a task for every way of adding files | its own branch, `uploads-one-place` |
| c2. Pasted Drive links and the copy | | after both |

## What is built
- Migration `20261223021000_drive_two_google_apps`, pgTAP 211: `drive_account.oauth_app`, `drive_account.grant_ends_at`, a second signature of `drive_connect_complete`, `drive_status()` with both.
- `core/drive`: two optional settings (`env.ts`), the sign-in through the studio's own app once they are there (`connect.ts`), the renewal by the issuing app (`server.ts`), what Settings offers (`status.ts`, `connectionView`).
- Decision: ADR-0020. Runbooks: `incident.md` ("A bad release" → Google Drive), `secrets.md` (the Drive names were missing from the register).
- Staging tools: `staging-drive-secrets` takes the new names when they are set (also `GOOGLE_DRIVE_API_KEY`, read from c2 on); `drive-cors-check` knows both apps, but its job in `preview.yml` still gets the first one's two values only: once staging stays on the new app, that job needs `GOOGLE_PERSONAL_CLIENT_ID` and `GOOGLE_PERSONAL_CLIENT_SECRET` too (two lines, with the owner's yes).
- Expand-only both ways: an older Worker goes on using the first signature and the first app.

## What people see
- **Production, on release day:** the Owner reads two corrected lines in Settings → Google Drive (it no longer promises that archiving comes later, and it names handed-in files). Nothing else: the new app's settings don't exist there.
- **Once they exist**, only the Owner, in Settings → Google Drive: one reconnect, what Google will ask, and afterwards "Through the studio's own Google app."

## `deploy.yml`: the change it needs (its own commit)
The owner said yes to its three names on 23 Dec 2026, and to the same three in `preview.yml`'s `staging-drive-secrets` job. It has to be on `main` before the owner's steps on production below; staging's proof doesn't need it. Without the two values it changes nothing (run through the step's own `jq` for both environments: with both, with neither, with one).

## On staging, in this order
All of staging shares **one** Drive connection: the staging site, `main`'s preview and every branch's preview. A build without this release can't renew a connection made by the new app: about an hour after the move, uploads fail there until it is moved back or the build has this release. So the proof is one sitting, at a quiet moment, and the other builders are told first. Finish it within 55 minutes of the Reconnect: after an hour, an upload on an older build asks Google to renew, and depending on Google's answer that build marks the shared connection "Needs reconnecting" for every build. Then the owner reconnects once more.

1. The owner puts the test app's values in GitHub → Settings → Environments → `staging`: `GOOGLE_PERSONAL_CLIENT_ID`, `GOOGLE_PERSONAL_CLIENT_SECRET` (made fresh for this), `GOOGLE_DRIVE_API_KEY`.
2. Push this branch (its migration goes to staging with it), then Preview → `staging-drive-secrets` on it, then Preview again so the preview carries them.
3. The owner, on the preview: Settings → Google Drive → **Reconnect**, the staging test account, **Allow**. Expected: "Google Drive is **re**connected." and "Through the studio's own Google app." If it says "Now using the new Google account" instead, stop: Google then gives the account another id through the new app, and the first app's access was taken away.
4. Preview → `upload-roundtrip` on this branch: files arrive in the folder the first app made.
5. **The way back, the same day, tested last** (unless this release is merged that day). The owner, on the staging site itself, which runs `main`: Settings → Google Drive → Use another account → the same test account → Allow. `main` only knows the first app, so that puts it back for the staging site and every preview. Then Preview → `upload-roundtrip` on `main`'s preview: it must pass. Nothing was revoked, so uploads already on their way go on. The files of step 4 stay in Drive; the first app can't see them, which is right.
6. Once it is merged and on staging, do step 3 once more there and leave it. **More than 8 days later** the 9 am check must still read the space ("Checked …" in Settings). That is the last thing to prove (ADR-0020).

## The owner's steps on production, later (before c2 is of use)
1. Make the studio's own app, signed in to Google as the studio's account: the staging steps, with one return address, `https://app.maxoff.in/api/drive/callback`, and permission for the whole Drive.
2. GitHub → Environments → `production`: the two `GOOGLE_PERSONAL_*` values. They reach MaxOff with the next `v*` release: its Deploy run lists both names under "Secrets in this deployment" (with only one of them set, it sends neither and says nothing). **That list says a value is there, not that it is right.** The page decides: Settings → Google Drive must show the box that asks to reconnect. If it says "isn't fully set up here. Missing or wrong: …" instead, paste the value it names again (a Client ID ends in `.apps.googleusercontent.com`).
3. After that release: Settings → Google Drive → Reconnect, the same account, Allow.
4. A week later, in the Google account → Security → Third-party connections: remove the first MaxOff app.

From step 3 on, no deployment from before the one of step 2 may run on production, this release's own included (`docs/runbooks/incident.md`).

**After production has moved:** the loading screen of Settings → Google Drive gets the line "Through the studio's own Google app." too, so nothing moves as the page comes in.

**On top, its own small commit: a Reconnect never changes the account** (the owner said yes on 23 Dec; it must be live before production moves to the studio's own app). Google opens with the account in use chosen; an answer from another one stores nothing, makes no folder and takes no access back, and the page names the account it expects, to the Owner only. "Use another account" and Connect after a Disconnect change the account as before. `core/drive/connect.ts` (what was tapped travels in the sign-in's own cookie), `google.ts`, `status.ts`; `connect.test.ts`, and a story in `e2e/drive-settings.spec.ts`. No database change. ADR-0020, point 4.

**And one more small commit: the move to the own app never makes a second "MaxOff" folder.** If the new app can't see MaxOff's folder while the first one still does, nothing is stored and Settings says so (`folder_not_seen`; `connect.ts`, `status.ts`, their tests; ADR-0020, point 4). For the walk, under the small things that differ: this line can't be seen on staging, it only guards January's step.
