# ADR-0020: The studio's own Google app, with permission for the whole Drive

- **Status:** accepted (owner, 22 Dec 2026: the app type, answer 1; the plan with the advisor the same day)
- **Date:** 2026-12-22

## Context

v5.5 copies a cameraman's Google Drive link into the studio's Drive (ADR-0010). MaxOff's Google app has the narrow permission `drive.file`: it sees only the files and folders it made itself, so it can't read a file somebody else owns.

What Google's own pages say, read on 22 Dec 2026:

| Question | Google's answer | Page |
|---|---|---|
| Which permission copies a file? | `files.copy` accepts `drive`, `drive.appdata`, `drive.file` or `drive.photos.readonly`. `drive.readonly` is not accepted | `drive/api/reference/rest/v3/files/copy` |
| What does `drive.file` cover? | Files the user creates with, opens with or shares with **the app** | `drive/api/guides/api-specific-auth` |
| What does `drive` cover? | "View and manage all your Drive files." Restricted | same |
| What is a "Personal" app? | Only the Google account that made it can connect. No review by Google, no 100-user cap, no 7-day expiry. Set per Google Cloud project, for good; an existing app can't become one | `support.google.com/cloud/answer/15549945`, `/13464323`, `/15544987` |
| May a Personal app have a restricted permission? | Implied, never said outright | same |

**Proven on staging's test account (owner, 22 Dec 2026):** Google allowed a Personal app the whole-Drive permission and gave an access that can be renewed. Still to be seen there: that it is renewed after more than 8 days. Google names an end (`refresh_token_expires_in`) only for time-limited access, so nothing in the answer proves that an access lasts.

## Decision

1. **A second Google app, of the "Personal" type**, in its own Google Cloud project, made once by the studio's own Google account. Staging has its own, made by the staging test account. The studio's values go only into production. Local runs and CI use the fake Google and need no app.
2. **It asks for `drive`, the whole Drive**, the narrowest permission documented to work. `drive.readonly` can't copy, and `drive.file` alone can't read somebody else's file. With `drive.file` only, a new app would also not reach what the first one made: every task folder so far, Leave out, Put back, "Earlier versions" and "Removed in Drive".
3. **Both apps live side by side.** `drive_account.oauth_app` says which one issued the stored connection, and a connection is always renewed by that one. The new app's settings are optional: while they are missing, everything runs on the first app and nothing new shows. Once they are there, every sign-in goes through it, and Settings asks the Owner to reconnect once.
4. **Never back.** An account connected through the new app isn't moved back to the first one: the first can't see what the second made, so newer files would read as "Removed in Drive". The Worker and the database both refuse it. Another account can only use the first app: the studio's own lets in nobody but the account that made it, so Settings offers "Use another account" only while the own app isn't set up. (Own app, then another account through the first app, then the same account through the first app would get around it. It takes the own app's settings being gone, and one Reconnect through the own app puts it right.)
   **And never by mistake to another account** (accepted, owner, 23 Dec 2026): a Reconnect stays with the account in use. Google opens with it chosen, and an answer from another account changes nothing: nothing is stored, no folder is made, no access is given back, and the Owner reads which account is expected. Before, it was taken as a change of account. It matters here because Google lets in only the account that made the studio's app: made with the wrong one, the studio would have moved to another Drive without a word. An account is changed on purpose only, by "Use another account" (the first app) or by Disconnect and then Connect.
   **And never to a second "MaxOff" folder** (23 Dec 2026): should the new app not see MaxOff's folder while the first one still does, nothing is made or stored, and Settings says that nothing has changed and to reconnect again. Google describes the permission as every file in the Drive, so this isn't expected; no real account has shown it for a folder the first app made. Nobody is held up by it: when the folder is gone or in the bin for both, or the first app's access was taken back, the move goes on and makes a new folder, as any Reconnect does.
5. **The first app's access is not revoked on the move.** Uploads already on their way were opened by it. The Owner removes it in their Google account a week later.
6. **How the wider access is protected:**
   - Sealed at rest (AES-256-GCM); the key is a Worker secret and is in no backup.
   - Read only by `core/drive`, on the server. A browser is given one upload address at a time, never a token.
   - Drive's tables have no API access at all (RLS on, no policy). The connection belongs to the Owner (`drive.manage`).
   - Before MaxOff trashes a file, it asks Google what the file is and acts only when that matches its own record. Where it has to look a left-out upload up by its name, it counts only files that carry the mark its own uploads write: the whole-Drive permission also shows it what people put in the folder by hand.
   - The history says which app and permission each connection has.
   - MaxOff never deletes a Drive file. Only Leave out (v5.0, before Mark done) uses the trash.

## Consequences

- A stolen access could read the whole studio Drive, not only MaxOff's folder. What stands against it: the points above, 2-step verification on that Google account, and Disconnect, which makes Google forget the grant.
- The Owner reconnects once.
- **After the move, no deployment from before the one that first carried the new app's two values may run on production, this release's own included:** a deployment keeps the secrets it was made with, and without those two the connection can't be renewed (`docs/runbooks/incident.md`).
- Only the Google account that made the app can connect through it. Moving the studio to another Google account means a new app made by that account.
- Google deletes an app nobody has used for six months. MaxOff reads the space every morning, so this one is always in use.
- If Google ever refuses this permission to a Personal app, the fallback is an ordinary app "In production, unverified": one warning screen for the Owner, no weekly expiry. Only the settings change.
- Changing the permission or the app again is an ADR.

## Amendment 2026-12-22: an API key, to look at a pasted link as a stranger

The whole-Drive permission lets the studio's account open what other people shared with it alone. If MaxOff looked at a pasted link with that account, anyone on a task could paste the address of such a folder and have it copied where they work. So a pasted link, and every folder inside it, is first read **without an account**, with an API key (`GOOGLE_DRIVE_API_KEY`), and only what is open to anyone with the link is copied. The studio's account copies, and says whose a file is and whether it may be copied.

- One key per environment, made in the same Google Cloud project as that environment's app, restricted to the Google Drive API. It identifies MaxOff's project, not a person: it can open nothing that isn't public.
- It is sent from the server only, in a header, so it is in no address and no log. A refused key is reported to us and never told to people as "private".
- Without it nobody is offered to paste a link; everything else works.
