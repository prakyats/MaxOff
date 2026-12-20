import { CircleHelpIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { Brand } from "./brand";
import { type NavItem } from "./nav";
import { NavList } from "./nav-list";
import { SidebarRailLazy } from "./sidebar-rail-lazy";
import { SIDEBAR_ID, type SidebarState } from "./sidebar-state";

/** A foot row (Help, the toggle): the nav rows' look, icon-only and centred in the rail. */
const FOOT_ROW =
  "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring flex min-h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors outline-none focus-visible:ring-2 group-data-[state=rail]/sidebar:justify-center group-data-[state=rail]/sidebar:px-0";

/**
 * Desktop sidebar for every role (hidden below `md`; the Crew's is 5B decision 5).
 *
 * **Two widths** (owner 20 Dec 2026): the full sidebar (14 rem: the longest label, "Extra work &
 * expenses", with room to spare) and an icon-only **rail** (4 rem) that the toggle at its foot
 * switches to; it never hides. `state` comes from the device's cookie (`sidebar-state.ts`), read
 * by the layout, so the server draws the right width and nothing moves when the page loads. The
 * width lives in `--app-sidebar-w` (globals.css), which anything docked beside the sidebar reads.
 * Everything that differs in the rail is CSS on `data-state` (`group/sidebar`): labels become
 * screen-reader text (each icon keeps its label as its name), counts become a disc on the icon,
 * the active item keeps its fill and bar. The toggle's click is one small listener that works
 * from hydration; the rail's tooltips load after the page (`SidebarRailLazy`). The toggle is a
 * view control: it changes no address and adds no history (§14.2).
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
      className="group/sidebar border-sidebar-border bg-sidebar text-sidebar-foreground sticky top-0 hidden h-dvh w-(--app-sidebar-w) shrink-0 flex-col border-r transition-[width] duration-150 ease-out motion-reduce:transition-none md:flex"
    >
      <div className="flex h-14 items-center px-4 group-data-[state=rail]/sidebar:justify-center group-data-[state=rail]/sidebar:px-0">
        <Brand href={home} />
      </div>
      <NavList
        items={items}
        {...(badges ? { badges } : {})}
        className="flex-1 overflow-x-hidden overflow-y-auto px-3 py-2"
      />
      {/* N2 (v1.8 V4): Help, the guide for the reader's role, at the foot for every role. */}
      <div className="border-sidebar-border flex flex-col gap-2 border-t p-3">
        <Link
          href="/me/guide"
          data-slot="sidebar-help"
          data-tip="Help"
          className={cn("pressable-row", FOOT_ROW)}
        >
          <CircleHelpIcon aria-hidden className="size-4 shrink-0" />
          <span className="truncate group-data-[state=rail]/sidebar:sr-only">Help</span>
        </Link>
        {footer}
        {/* The collapse toggle (owner 20 Dec 2026). Its name says what it does next. */}
        <button
          type="button"
          data-slot="sidebar-toggle"
          data-tip="Expand sidebar"
          aria-controls={SIDEBAR_ID}
          aria-expanded={state === "full"}
          className={cn("pressable-row", FOOT_ROW)}
        >
          <PanelLeftCloseIcon
            aria-hidden
            className="size-4 shrink-0 group-data-[state=rail]/sidebar:hidden"
          />
          <PanelLeftOpenIcon
            aria-hidden
            className="hidden size-4 shrink-0 group-data-[state=rail]/sidebar:block"
          />
          <span className="truncate group-data-[state=rail]/sidebar:hidden">Collapse sidebar</span>
          <span className="hidden group-data-[state=rail]/sidebar:sr-only group-data-[state=rail]/sidebar:inline">
            Expand sidebar
          </span>
        </button>
      </div>
      <SidebarRailLazy />
    </aside>
  );
}
