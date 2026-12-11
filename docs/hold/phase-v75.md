# Hold: v7.5 Security (`phase-v75`), the paused local work (11 Dec 2026)

The owner paused v7.5 on 11 Dec 2026. Its local work (the merge of `main` fcd3003b and three handoff commits)
was never pushed as code, because a code push fires Preview and applies migrations to staging. This
docs-only commit on `phase-v75` keeps a copy.

- **Bundle:** `docs/hold/phase-v75.bundle`. It contains `refs/heads/phase-v75` at
  **`5945da7935c5243b3601650fd448997e8ef3e3ad`**, bundled as `origin/phase-v75..phase-v75` from base
  `f49120aaf2515eb2759a3cf4ae08f83ff9ad8cca` (the pushed `phase-v75`). Its other prerequisites are on `main` (fcd3003b).
- **Restore** (with `main` and `phase-v75` fetched):

  ```
  git fetch origin phase-v75 main
  git show origin/phase-v75:docs/hold/phase-v75.bundle > b.bundle
  git bundle verify b.bundle
  git fetch ./b.bundle phase-v75:v75-restored    # v75-restored = 5945da79
  git switch v75-restored && git merge origin/phase-v75   # brings this hold commit in; a docs-only merge
  ```

  Then carry on as `phase-v75`. Next steps: `docs/handoff/phase-v75.md` in the restored work.
