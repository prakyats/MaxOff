# Handoff: run the v3.5 "Month close" walk in Claude in Chrome (local session)

**Who this is for:** a Claude Code session on the Owner's own computer, with the Claude in Chrome extension, run in the Owner's Chrome, where the Owner is already signed in.
**What it does:** runs the v3.5 Owner walk on the release preview and reports a pass or fail for every step.
**What it never does:** decide that the walk passed. Only the Owner passes a walk. This session gives the Owner the evidence.

## Hard rules (MaxOff CLAUDE.md, production is live)
1. **Preview only:** `https://v35-month-close-maxoff-staging.pixoraclips.workers.dev`. **Never open `app.maxoff.in`**, and never use a production account.
2. **Sign-ins:** the Owner signs in. Never type, ask for, store or paste a password or magic link. If a sign-in screen appears, stop and ask the Owner to sign in in that tab.
3. **Data:** staging test data only. Change only what a step asks for: setting October's amount, closing October, the Admin reopening one deliverable, marking billed, correcting.
4. **Read-only beyond the steps.** No extra edits, no deletes, no settings changes.
5. **Phone size first:** set the tab to 375 × 812 (DevTools device toolbar: iPhone, or a responsive 375 width). If the Owner prefers, also re-check key screens at 1280.
6. **Back button:** "press back" means the browser Back button (or Alt+←). Record what the screen shows after each back.
7. **Screenshots:** take one at each step where the script names text, and keep them for the report.

## Accounts needed
- **Owner:** the Owner's own staging Owner account, signed in by the Owner.
- **Test Admin:** a staging Admin account (the Owner signs it in, in a second Chrome profile or an incognito window). That Admin must run the client used in the setup.

## The script
Use **October 2026** throughout. Ignore the script's "in December use November": November only becomes closable on 6 Dec.
The full step-by-step script is on GitHub, repo `prakyats/MaxOff`, branch `v35-month-close`, file `docs/handoff/v3.5-owner-walk-script.md`, steps 1–24 and setup. Read it with:
```
git fetch origin v35-month-close && git show origin/v35-month-close:docs/handoff/v3.5-owner-walk-script.md
```
(or open it on github.com in a normal tab).

### Order
0. **Setup (Owner):** open a monthly project of a client the test Admin runs → switch to October → "Set this month's amount" → 10000 → save. Make sure October has one deliverable done and one still open.
1. **The re-checks first. These four failed on 26 Nov:**
   - **8:** close October → "October closed · v1"; the screen shows "Closed ‹today› · v1", the v1 row with the Owner's name, and "Nothing has moved."
   - **17:** Billing → mark October's cycle billed → Revenue → October shows "Billed ‹today› · Not billed at close".
   - **18:** October's money sheets (the amount, Set price, Adjust, Set value) each say "October is closed. Its report changes only when you correct it."; Back closes only the sheet; "Mark billed" shows no such line.
   - **22:** a second "Correct October" with nothing changed → "Nothing changed.", and nothing is saved.
   (8 has to come in order inside the full flow: run steps 1–24 in sequence and mark 8/17/18/22 as **re-check**.)
2. **Then all steps 1–24 in order**, Owner → Admin (12–14) → Owner. Check every **(new)** item especially:
   - the Reports close line under the masked Revenue line, which stays in place when quiet;
   - the "Still waiting" total and the amber bars;
   - Revenue → Last 6 months: "So far" / "Not closed" (amber) / "Closed ‹today› · v1";
   - the Admin sees no close line, and `/reports/close/2026-10` shows not-allowed.
3. **Remaining (Owner decision, 3 Dec):** on the closed month, Achieved + Remaining + On hold + Closed not achieved = Potential; Remaining is only open work.
4. **Guide (step 24):** Help → How MaxOff works → Revenue → "Close a month" / "Correct a closed month" match what was done.

## Report back
Make a table: **step · expected (the script's quoted words) · seen · PASS/FAIL · screenshot**. Put the 4 re-checks first.
For any FAIL, add the URL, the exact text on screen, any error "Reference …" code, and what back did.
Give the table to the Owner in chat. **Also send it to the advisor session** if your tools allow it: Claude Code Remote `send_message` to session `session_015vyzMUgXy4TaM5bDuVMZze`. Otherwise the Owner pastes it to the advisor.
Then the Owner says "passed", or lists the failed steps, to the advisor.

## Also pending (Owner only, not for this session)
Tag **v3.6.0** on main `667ea463707b4623cb992e8736de8c3fa64839fd`. The tag command is in the advisor's chat. Never tag from this session.
