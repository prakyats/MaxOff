import { CircleHelpIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { Brand, BrandMark } from "./brand";
import { type NavItem } from "./nav";
import { NavList } from "./nav-list";
import { SIDEBAR_LABEL } from "./sidebar-classes";
import { SidebarRailBoot } from "./sidebar-rail-boot";
import { SIDEBAR_ID, type SidebarState } from "./sidebar-state";

/** A foot row (Help): the nav rows' look, its icon at the same place in both widths. */
const FOOT_ROW =
  "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-2";

/**
 * Desktop sidebar for every role (hidden below `md`; the Crew's is 5B decision 5).
 *
 * **Two widths** (owner 20 Dec 2026): the full sidebar at the least the role's own rows allow
 * (globals.css: 184 px for the Owner and Admins, "Approvals" with a "99+" count; 156 px for the
 * Crew, "Tasks" with one; the logo row fits within either) and an icon-only
 * **rail** (4 rem); it never hides. Both are fixed: a window resized or zoomed never squeezes it. `state` comes from the
 * device's cookie (`sidebar-state.ts`), read by the layout, so the server draws the right width
 * and nothing moves when the page loads. The width lives in `--app-sidebar-w` (globals.css),
 * which anything docked beside the sidebar reads.
 *
 * **Nothing but the width moves.** Every icon keeps its x in both widths (24–40 px: 12 px of
 * sidebar padding, 12 px of row padding; the rail's centre is 32 px), and the M mark keeps its
 * place at the top (18 px in, 1.125 rem so it holds at any text size). The rows keep their order, icons and look. In the rail, labels
 * become screen-reader text (each icon keeps its label as its name), counts become a disc on the
 * icon, the active item keeps its fill and bar.
 *
 * **The toggle** (owner-approved placement): a muted panel icon at the right end of the logo row;
 * in the rail it sits on the M mark, which turns into the expand icon on hover or keyboard focus
 * (a tap on the M expands). Ctrl+\ (⌘\ on a Mac) toggles too. A view control: no address change,
 * no history (§14.2). **The move** (`sidebar-rail.ts`, loaded on first use): the labels, counts and the toggle's
 * icon fade out (`data-quiet`), the width changes in 220 ms, then they fade back, so no text ever
 * wraps or squeezes mid-move; with reduced motion it switches at once.
 */
export function Sidebar({
  home,
  items,
  badges,
  state = "full",
  footer,
}: {
  home: string;
  items: readonly NavItem[];
  /** Each item's count by key, streamed by the shell (4C). */
  badges?: Readonly<Partial<Record<string, ReactNode>>>;
  /** Full or the icon-only rail, as this device last left it. */
  state?: SidebarState;
  footer?: ReactNode;
}) {
  return (
    <aside
      id={SIDEBAR_ID}
      data-slot="sidebar"
      data-state={state}
      className="group/sidebar border-sidebar-border bg-sidebar text-sidebar-foreground soft:ml-[calc(var(--app-gap)/2)] soft:w-[calc(var(--app-sidebar-w)+var(--app-gap)/2)] soft:pr-[calc(var(--app-gap)/2)] soft:bg-right soft:bg-origin-border sticky top-0 hidden h-dvh w-(--app-sidebar-w) shrink-0 flex-col overflow-hidden border-r bg-(image:--sidebar-wash) bg-size-(--sidebar-wash-size) bg-no-repeat transition-[--app-sidebar-w] duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none md:flex"
    >
      <div
        data-slot="sidebar-head"
        className="relative flex h-14 shrink-0 items-center pl-[1.125rem]"
      >
        {/* In the rail the toggle draws the mark at this same place, so the link steps aside. */}
        <Brand
          href={home}
          className="soft:gap-1 gap-1.5 group-data-[state=rail]/sidebar:invisible"
        />
        {/* The collapse toggle (owner 20 Dec 2026). Its name says what it does next. A 32 px box
            (owner: squeeze the logo row) with a 44 px target (the ::before reaches 6 px out). */}
        <button
          type="button"
          data-slot="sidebar-toggle"
          aria-controls={SIDEBAR_ID}
          aria-expanded={state === "full"}
          aria-keyshortcuts="Control+\ Meta+\"
          className="group/toggle pressable text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring absolute top-3 right-1.5 flex size-8 items-center justify-center rounded-md transition-colors outline-none group-data-[state=rail]/sidebar:right-auto group-data-[state=rail]/sidebar:left-4 before:absolute before:-inset-1.5 before:content-[''] focus-visible:ring-2"
        >
          <PanelLeftCloseIcon
            aria-hidden
            className="size-4 transition-opacity duration-[120ms] group-data-[quiet]/sidebar:opacity-0 group-data-[state=rail]/sidebar:hidden motion-reduce:transition-none"
          />
          {/* The rail: the M mark, turning into the expand icon on hover or keyboard focus. */}
          <BrandMark className="absolute hidden transition-opacity duration-150 group-hover/toggle:opacity-0 group-focus-visible/toggle:opacity-0 group-data-[state=rail]/sidebar:flex motion-reduce:transition-none" />
          <PanelLeftOpenIcon
            aria-hidden
            className="absolute hidden size-4 opacity-0 transition-opacity duration-150 group-hover/toggle:opacity-100 group-focus-visible/toggle:opacity-100 group-data-[state=rail]/sidebar:block motion-reduce:transition-none"
          />
          <span className="sr-only group-data-[state=rail]/sidebar:hidden">Collapse sidebar</span>
          <span className="hidden group-data-[state=rail]/sidebar:sr-only group-data-[state=rail]/sidebar:inline">
            Expand sidebar
          </span>
        </button>
      </div>
      {/* In the rail the list still scrolls (wheel, touch, keys) but its scrollbar takes no width:
          a Windows scrollbar squeezed each 40 px row to 24 px in a short window (owner's walk). */}
      <NavList
        items={items}
        {...(badges ? { badges } : {})}
        className="flex-1 overflow-x-hidden overflow-y-auto px-3 py-2 group-data-[state=rail]/sidebar:[scrollbar-width:none] group-data-[state=rail]/sidebar:[&::-webkit-scrollbar]:hidden"
      />
      {/* N2 (v1.8 V4): Help, the guide for the reader's role, at the foot for every role. */}
      <div className="border-sidebar-border soft:border-transparent flex flex-col gap-2 border-t p-3">
        <Link
          href="/me/guide"
          data-slot="sidebar-help"
          data-tip="Help"
          className={cn("pressable-row", FOOT_ROW)}
        >
          <CircleHelpIcon aria-hidden className="size-4 shrink-0" />
          <span className={SIDEBAR_LABEL}>Help</span>
        </Link>
        {footer}
      </div>
      <SidebarRailBoot />
    </aside>
  );
}
