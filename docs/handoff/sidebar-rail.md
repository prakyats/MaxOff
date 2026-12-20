# sidebar-rail: handoff

Branch `sidebar-rail`, from `main` 480b468. Owner-approved 20 Dec 2026, no design sample ("it's just shrinking", existing icons and design language). Laptop sidebar only; phones keep their bottom bar. Local only until the advisor sends "push approved sidebar-rail <sha>"; v6.0 (#238) merges first.

## What changed
1. **Slimmer sidebar: 240 → 224 px** (`--app-sidebar-w: 14rem`, globals.css). The longest label, "Extra work & expenses" (Admin and Crew), is whole on one line with a few px to spare (spec checks every label of every role); 220 would leave ~2 px. Rows keep their height and look.
2. **Collapse toggle → icon-only rail (64 px)**, at the sidebar's foot under Help ("Collapse sidebar" / "Expand sidebar", `PanelLeftClose`/`PanelLeftOpen`), `aria-expanded`, `aria-controls="app-sidebar"`, Enter/Space work. It never hides.
   - Rail: labels become `sr-only` (each icon keeps its label as its accessible name); the brand shows the M mark; the active item keeps its fill and left bar; a count becomes a 16 px disc on the icon's top-right (`NavBadgeMark` `list`, group variants).
   - Tooltips: one fixed-position element (`sidebar-rail.tsx`), on mouse hover and on keyboard `:focus-visible` (never a tap's focus), hidden on Escape, scroll, resize, leaving. `aria-hidden`. No Radix (the shell has no TooltipProvider by design, 6.0).
   - Remembered per device: cookie `maxoff-sidebar=rail|full` (1 year, Path=/, SameSite=Lax, Secure on https; `core/ui/shell/sidebar-state.ts`, unit-tested). The `(app)` layout reads it with `cookies()` (no database read) and the server draws `data-state` on the aside, so the first paint is the right width.
   - All width/label differences are CSS on `data-state` (`group/sidebar`). The toggle's click is a small listener mounted at hydration (`sidebar-rail-lazy.tsx`); the tooltips load after the page (`AfterPage`). No router call: no history, no fetch (§14.2 view control).
3. **Skeletons**: every `loading.tsx` renders inside `<main>` and the sidebar is the layout's, server-drawn at the cookie's width (the SW instant skeleton carries only below-layout content), so nothing jumps. Proven by `loading-screens.spec` now running every role's held loading screen twice on the laptop: full and rail.
4. **Freed width**: `main` is `flex-1` with its `max-w-[80rem]` cap; nothing else was sized to the old width except the push band (`md:left-60` → `md:left-(--app-sidebar-w)`). Page content not redesigned (owner reviews after release).
5. **Guide**: one line in each role's navigation topic (Owner, Admin, Crew), plus "collapse"/"expand" keywords.

## Tests
- `e2e/sidebar-rail.spec.ts`: Owner/Admin/Crew at 1280 and 1100 (toggle, widths, every label fits, names in the rail, active marked, main grows by 160 px, same URL and history length, cookie, server HTML has `data-state="rail"`, reload keeps it, toggle back); first paint already the rail and zero layout shift from the shell; tooltips on hover, keyboard focus, Escape, none in the full sidebar; installed back gesture (toggle ×3 adds no history, back leaves the screen); a count in the rail as a corner disc; phones 375/430: the rail cookie changes neither the bottom bar nor `main`. Added to `mobile-lg` (`SIDEBAR_RAIL_SPECS`).
- `e2e/loading-screens.spec.ts`: rail variant of every held loading screen (desktop only; fixtures prefixed "Held <project> rail …").

## Walk script (Owner, Admin, Crew; laptop 1100, 1280, 1440; phone 375)
1. Laptop: the sidebar is a little slimmer; every name is whole. Click "Collapse sidebar" at its foot: icons only, the page widens, the current screen still marked, counts still on their icons. Point at an icon: its name beside it. Tab to an icon: its name shows; Escape hides it.
2. Reload: still icons only, no jump. Open another screen from the rail; back returns to the last screen (the toggle added no step).
3. Click "Expand sidebar": names back; reload keeps it.
4. Phone 375: the bottom bar exactly as before.
5. Open How MaxOff works → Find your way: the line about Collapse sidebar.

## State
Built locally; spec green locally (55 cases across desktop/mobile/mobile-lg). Next: pnpm check → advisor push approval → PR run (A/B: every route, every role, shared layout changed) → builder walk at 1100/1280/1440 → READY.
