# smooth-motion (24-25 Dec 2026)

Base: `main` b0c56c0b (v4.26.0). The Owner's order: smooth movement between every two states, no page changed.

- **Where:** `src/core/ui/motion/soft-motion.ts` (the whole of it, loaded 300 ms after the page by `RouteTransition`),
  `blend.ts` (what of a page comes in and what stands still), `values.ts` + the `--motion-*` tokens, `src/app/(main)/motion.css`,
  `theme/theme-fade.ts`. The task's outline: `tapped-title.tsx`, `task-page-skeleton.tsx`.
- **One commit per kind of moment.** To switch all of it off: take the effect out of `route-transition.tsx` and the import of `motion.css`.
- **How it works and what stays plain:** DESIGN.md §7, ARCHITECTURE §14.2 j.
- **To know:** `html[data-motion="ready"]` says it is loaded. What it puts on the page for a moment: `[data-slot="motion-layer"]`,
  `[data-leaving]`, `[data-plate]`. Tests: `e2e/soft-motion.spec.ts`, `values.test.ts`, `blend.test.ts`.
