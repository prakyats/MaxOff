# Hold: `phase-v50b` (v5.0 "Hand in work", re-fit attempt of 10 Dec 2026)

A backup of local work only. **Never merge this branch.** It holds a git bundle, so the work survives the builder's container.

- **Head:** `4bdbdfe1641c2aa83ec2e5757015e95980cc5321` (`phase-v50b`, 5 commits).
- **Base:** `fcd3003b01606ee8eeaf9fbf551a12192b7aaebc` (`main` on 10 Dec 2026). The bundle needs this commit, and `main` contains it.
- **What it is:** v5.0 re-fitted onto `main` without v4.5. It was paused when the owner chose v4.5 first. Its own handoff is `docs/handoff/phase-v50b.md`, inside the bundle.

## Restore
```
git fetch origin hold/phase-v50b && git show origin/hold/phase-v50b:docs/hold/phase-v50b.bundle > b.bundle && git fetch ./b.bundle phase-v50b:phase-v50b
```
