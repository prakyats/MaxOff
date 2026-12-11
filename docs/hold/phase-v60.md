# Hold: phase-v60 (v6.0 Admin calendar), paused 11 Dec 2026

A backup only. **Never merge `hold/*` into anything.** The owner paused v6.0 on 11 Dec 2026. Its newest work was committed only in the builder's cloud session, so it is kept here as a git bundle.

- **phase-v60 head in the bundle:** `096a539ff785b490f08221b86493f7805e749086`
- **Base (this branch = main at):** `cd518ae8f68e67cc1bd415fb2a0ffbc4e610c8e2`
- **Bundle:** `docs/hold/phase-v60.bundle` (`git bundle create … origin/main..phase-v60`). It needs only commits already on main.
- **The remote `phase-v60` (PR #154) is older:** `bd8b8ed5`.

## Restore
```
git fetch origin hold/phase-v60
git show origin/hold/phase-v60:docs/hold/phase-v60.bundle > b.bundle
git fetch ./b.bundle phase-v60:phase-v60
```
Then read `docs/handoff/phase-v60.md` on that branch (its "PAUSED" section has the resume steps).
