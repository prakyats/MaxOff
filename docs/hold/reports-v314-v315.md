# Backup: v3.14 / v3.15a / v3.15b (paused 11 Dec 2026)

Owner pause, 11 Dec 2026. A docs-only branch holding the builder's three local branches as git bundles, so they survive the cloud container. **Never merge `hold/*`.**

| Branch | Head | Bundle |
|---|---|---|
| phase-v314-admin-reports | 21a77c91fe4437c1ad982962a5ece78b45ca9d6e | docs/hold/phase-v314-admin-reports.bundle |
| phase-v315a-reports-polish | 46f8fd90f5645553eddc3e05607fc775629b124e | docs/hold/phase-v315a-reports-polish.bundle |
| phase-v315b-reports-polish | 1c593c6b61c1f92c442a9d3c42dbc1a7cc0fde27 | docs/hold/phase-v315b-reports-polish.bundle |

Base (each bundle is `origin/main..branch`, so it needs this commit): `cd518ae8f68e67cc1bd415fb2a0ffbc4e610c8e2` (origin/main on 11 Dec 2026).

## Restore (per branch B)
```
git fetch origin main hold/reports-v314-v315
git show origin/hold/reports-v314-v315:docs/hold/B.bundle > B.bundle
git bundle verify B.bundle
git fetch ./B.bundle B:B
```
Then read `docs/handoff/B.md` on that branch ("PAUSED — resume here").
