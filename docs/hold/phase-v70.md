# Hold: phase-v70 (v7.0 Reliable anywhere), a backup while paused

Owner's pause, 11 Dec 2026. This commit sits on `origin/phase-v70` (d3ff9935, 26 Nov) and adds only
this file and a git bundle of the **local** `phase-v70` (never pushed before: the merge of main
fcd3003b and the v7.0 work after it). Docs-only, so CI and Preview skip it.

- **Head of the bundle:** `phase-v70` at `0d94e92cdce91d85eae1eab9193de01686f03806`.
- **Bundle base:** `origin/main` at `cd518ae8f68e67cc1bd415fb2a0ffbc4e610c8e2` (`git bundle create … origin/main..phase-v70`): fetch `main` first.

## Restore
```
git fetch origin main phase-v70
git show origin/phase-v70:docs/hold/phase-v70.bundle > b.bundle
git fetch ./b.bundle phase-v70:v70-restored
```
`v70-restored` is the real work (0d94e92). On resume, the real push cannot fast-forward over this
hold commit: merge `origin/phase-v70` into the work (it only adds `docs/hold/*`, which then goes),
or the advisor decides. Then read `docs/handoff/phase-v70.md`.
