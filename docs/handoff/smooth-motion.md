# smooth-motion (24-25 Dec 2026)

v4.31.0. Base: v4.30.0 (7331ac55). The Owner's order: smooth movement between every two states, no page changed.

- **Where:** `src/core/ui/motion/soft-motion.ts` (the whole of it, loaded once the page is idle by `RouteTransition`),
  `blend.ts` (what of a page comes in and what stands still), `values.ts` + the `--motion-*` tokens, `src/app/(main)/motion.css`. The task's outline: `tapped-title.tsx`, `task-page-skeleton.tsx`.
- **One commit per kind of moment.** To switch all of it off: take the effect out of `route-transition.tsx` and the import of `motion.css`.
- **How it works and what stays plain:** DESIGN.md §7, ARCHITECTURE §14.2 j.
- **To know:** `html[data-motion="ready"]` says it is loaded. What it puts on the page for a moment: `[data-slot="motion-layer"]`,
  `[data-leaving]`, `[data-plate]`, `[data-growing]`, `html[data-page-fades]`, `html[data-held-back]`. Tests: `e2e/soft-motion*.spec.ts`,
  `menu-glide.spec.ts`, `values.test.ts`, `blend.test.ts`.
- **A window that changes its size** moves only when marked `data-grows` (New and Edit task, reason windows, Request leave, Add a
  deliverable) and only when its size really changes. Mark one more only after stepping through it frame by frame, 1280 and 375.
- **Tests that tap one spot twice** (a sheet's Next under the choice just made) need `personLooks`: within 250 ms, while a window
  opens or closes, the second is the half of a double tap. The whole suite on one local database leaves 80 clients and 100 approvals:
  `quick-tap` (its client under "30 more") and `sidebar-rail` ("99+") are red then, on `main` too; `pnpm db:reset` first.
