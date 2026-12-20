# sidebar-rail: handoff

Branch `sidebar-rail`, from `main` 480b468. Owner-approved 20 Dec 2026, no design sample ("it's just shrinking", existing icons and design language). Laptop sidebar only; phones keep their bottom bar. Local only until the advisor sends "push approved sidebar-rail <sha>"; v6.0 (#238) merges first.

## What changed
1. **Slimmer sidebar: 240 → 224 px** (`--app-sidebar-w: 14rem`, globals.css). The longest label, "Extra work & expenses" (Admin and Crew), is whole on one line with a few px to spare (spec checks every label of every role); 220 would leave ~2 px. Rows keep their height and look.
2. **Collapse toggle → icon-only rail (64 px)**, placement owner-approved 20 Dec (via the advisor): a muted 44 px panel icon at the **right end of the logo row**; in the rail the **M mark stays at the top, same pixel**, and turns into the expand icon on hover or keyboard focus (cross-fade; a tap on the M expands). **Ctrl+\\ (⌘\\ on a Mac)** toggles, ignored in text fields (`isSidebarShortcut`, unit-tested). Tooltips "Collapse sidebar (Ctrl+\\)" / "Expand sidebar (Ctrl+\\)". `aria-expanded`, `aria-controls="app-sidebar"`, `aria-keyshortcuts`. It never hides. The "under Help" placement was removed.
   - **Nothing but the width moves**: every icon sits at x 24–40 px in both widths (sidebar px-3 + row px-3; the rail's centre is 32), the M at 18–46 px. Rows keep order, icons and look (row padding 10 → 12 px so the icons can stay put).
   - **The move** (`sidebar-rail.ts`, plain DOM, loaded on first hover/focus/click/shortcut by `sidebar-rail-boot.tsx`; a MutationObserver puts the drawn state back if a stale refreshed layout ever resets it, so a refresh never undoes a toggle): collapsing, labels/word/toggle icon fade out at full width (`data-quiet`, 120 ms) and the shrink starts on the fade's own `transitionend` (a timer drifted under load); the width moves in 220 ms `cubic-bezier(0.2,0,0,1)`; then counts fade back in at the corner. Expanding, the width grows with labels transparent (they are transparent in the rail too), then they fade in. Counts vanish at once and fade in where they land. A second press mid-move reverses it. Reduced motion: instant. 60 fps capture at 1280: no dropped frames, width monotonic (frames in maxoff_data).
   - Rail: labels `sr-only` (each icon keeps its label as its name), the active item keeps its fill and left bar, a count is a 16 px disc on the icon's corner. Tooltips: one fixed element (`sidebar-rail.tsx`, after the page), mouse hover and `:focus-visible`, Escape/scroll/resize/leave hide it, `aria-hidden`. No Radix.
   - Remembered per device: cookie `maxoff-sidebar=rail|full` (1 year, Path=/, SameSite=Lax, Secure on https; `core/ui/shell/sidebar-state.ts`). The `(app)` layout reads it with `cookies()` (no database read) and the server draws `data-state`, so the first paint is the right width. No router call: no history, no fetch (§14.2 view control).
3. **Skeletons**: every `loading.tsx` renders inside `<main>` and the sidebar is the layout's, server-drawn at the cookie's width (the SW instant skeleton carries only below-layout content), so nothing jumps. Proven by `loading-screens.spec` now running every role's held loading screen twice on the laptop: full and rail.
4. **Freed width**: `main` is `flex-1` with its `max-w-[80rem]` cap; nothing else was sized to the old width except the push band (`md:left-60` → `md:left-(--app-sidebar-w)`). Page content not redesigned (owner reviews after release).
5. **Guide**: one line in each role's navigation topic (Owner, Admin, Crew), plus "collapse"/"expand" keywords.

## Tests
- `e2e/sidebar-rail.spec.ts`: Owner/Admin/Crew at 1280 and 1100 (toggle, widths, every label fits, names in the rail, active marked, main grows by 160 px, same URL and history length, cookie, server HTML has `data-state="rail"`, reload keeps it, toggle back); first paint already the rail and zero layout shift from the shell; tooltips (the toggle's with its shortcut in both widths, icons' in the rail; hover, keyboard, Escape; the M turning into expand); Ctrl+\\ toggles but not in a field, icons and M at the same x in both widths; every frame of a collapse and an expand (labels transparent whenever the width is between, no wrap, width monotonic); reduced motion instant; installed back gesture; a count in the rail as a corner disc; phones 375/430 unchanged. Added to `mobile-lg` (`SIDEBAR_RAIL_SPECS`).
- `e2e/loading-screens.spec.ts`: rail variant of every held loading screen (desktop only; fixtures prefixed "Held <project> rail …").

## Walk script (Owner, Admin, Crew; laptop 1100, 1280, 1440; phone 375)
1. Laptop: the sidebar is a little slimmer; every name is whole. Click the panel icon at the right of "MaxOff": the names fade, then the sidebar slides to icons only; the M stays put, icons don't shift, the page widens, the current screen still marked, counts still on their icons. Point at an icon: its name beside it. Tab to an icon: its name shows; Escape hides it. Point at the M: it becomes the expand icon.
2. Reload: still icons only, no jump. Open another screen from the rail; back returns to the last screen (the toggle added no step).
3. Click the M: the sidebar slides open, then the names fade in; reload keeps it. Ctrl+\\ (⌘\\) switches both ways, but not while typing in a field.
4. Phone 375: the bottom bar exactly as before.
5. Open How MaxOff works → Find your way: the line about the panel button, the M and Ctrl+\\.

## State
Built locally with the owner's direction (toggle at the logo row, fade-then-move, Ctrl/⌘+\\); specs green locally. Next: pnpm check → advisor push approval → PR run (A/B: every route, every role, shared layout changed) → builder walk at 1100/1280/1440 → READY.

## Watch items for the PR run (20 Dec 2026, local)
- **First-load JS (after merging main 5055dbe, v6.0):** `/calendar` 697.6/712 KB, `/today` 653.6/670, `/tasks/[id]` 775.0/835 (it was 834.7 before v6.0's merge; the move, tooltips and shortcut stay in `sidebar-rail.ts`, loaded on first use, and only `sidebar-rail-boot.tsx` ships with each screen).
- **`tap-feedback.spec.ts:257` pressed state ≤ 100 ms** is noisy on this container: over 100 ms on main 10/30 runs, on the branch 15/30 (paired, same machine). Not a clear difference here; if the PR run shows it red, it's the first thing to look at.
- **pgTAP:** all pass on the merged head (`12_owner_review_lock_order` #20 failed earlier on Sunday morning before the merge; the branch has no SQL).
- Phone-width report specs (`mobile.spec:329` end-of-day/client-work, `loading-screens` /reports?tasks) went red only when run beside instant-skeleton's fixtures; the same command passes on the branch and on main.
