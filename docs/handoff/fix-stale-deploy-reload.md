# fix-stale-deploy-reload: a stale tab never crashes

**Bug (owner walk, 8 Dec 2026):** a tab opened before a deploy, used after it: the first Save failed with "Server Action … was not found on the server" + "ReferenceError: __name is not defined", and the page became "This page couldn't load". Nothing saved.

**Cause:** version skew. `deploymentId` (already per build, `core/lib/deployment-id.ts`) makes Next hard-reload a *navigation* on a mismatch by itself (Next 16 docs, `deploymentId.md`), but a *server action* from the old client meets `x-nextjs-action-not-found: 1` and Next throws `UnrecognizedActionError`, which escaped `useAction` to the error boundary.

## What changed (core only; no money, no permissions, no reads in a layout)
- `core/ui/action/stale-deploy.ts` (+ test): `isStaleDeployError` (unrecognized action, chunk-load / dynamic-import failures, "__name is not defined"), `deploymentChanged(client, server)` ("local" never compared).
- `core/ui/connection/app-updated.ts`: a one-way store (`announceAppUpdated`, `useAppUpdated`).
- `core/ui/action/use-action.ts`: a stale error is caught, announced, never re-sent; the form keeps what was typed.
- `core/ui/connection/app-updated-notice.tsx` (root layout, beside the offline band): a card at the top, "MaxOff was updated" + neutral (secondary) "Reload" = `location.reload()` (same URL; an unsaved edit still gets the browser's "Leave site?"). Turns on from `useAction`, from window `error`/`unhandledrejection` stale errors, and on tab return (`visibilitychange`/`focus`, ≥ 60 s apart) from `GET /api/deployment` vs `<html data-dpl-id>`. Never reloads by itself; not a layer, no history entry. Above modals (`z-[70]`, `pointer-events-auto`) so Reload works with the Save confirmation open.
- `app/api/deployment/route.ts`: `{ id: process.env.NEXT_DEPLOYMENT_ID }`, no-store, no database.
- `(app)/error.tsx` and `app/error.tsx`: a stale error that still lands there shows "MaxOff was updated" + Reload instead of the error screen.
- Guide: one note in "Nothing changed after an edit" (`help-reload`).
- e2e: two tests in `tap-feedback.spec.ts` ("a commit button shows it is working", installed at 375/430 + desktop): the Save answered with Next's not-found reply → notice, no error screen, typed value kept, one request, nothing saved, back closes the confirmation with the notice staying, Reload reloads `/me` without it; and a return to the tab with `/api/deployment` reporting a newer build → notice while typing, value kept.
- IDEAS "Flaky on main": pgTAP 81 test 21, auth.spec:80 [desktop], instant-skeleton:635 [mobile].

## State
- PR #217. **Owner walk passed (10 Dec 2026)** on the branch preview.
- First PR run 48454576035: the new test failed at all three widths on the reload guard (the Reload's load of `/me` was not declared); fixed with `reloadGuard.allow(/\/me$/)`. Shard 1 was a runner port clash (port held by GitHub's `hosted-compute-` agent), and shard 5 was the listed `eod-report` flake; neither is this PR's.
- Next: the new head's full PR run → merge (advisor).

## Walk (owner, phone)
1. Open MaxOff on the release preview; Me → Edit profile; type a phone; leave the tab open.
2. A new preview build lands (any push to the branch) — or open the old commit-pinned preview URL in one tab and use it after the next build.
3. Return to the tab: "MaxOff was updated · Reload" appears at the top within a moment; the typed phone is still there.
4. Tap Save anyway: no error screen; the notice stays; nothing saved.
5. Tap Reload: the same screen loads fresh, notice gone.
