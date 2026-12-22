"use client";

import { ChevronRightIcon, CircleHelpIcon, CircleUserIcon, SunMoonIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent, type ReactNode, useRef, useState } from "react";

import { cn } from "@/core/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/core/ui/primitives/sheet";
import { ThemeLabel } from "@/core/ui/theme/theme-label";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { AppearanceTrigger } from "@/core/ui/theme/appearance-trigger";

import { isActivePath, type NavItem, PROFILE_NAV_ITEM } from "./nav";
import { NAV_ICONS } from "./nav-icons";
import type { TabNavigation } from "./tab-history";

const ROW =
  "flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors focus-visible:ring-ring focus-visible:ring-2";

/**
 * The fifth slot of the bottom bar for Owner and Admin: the destinations that didn't make the
 * primary four, plus Me, Help (the guide, V5b PP-phone-1) and appearance (ARCHITECTURE §14.1). Loaded after the page by
 * `MoreSheetLazy` (6.0, the first-load diet).
 *
 * `logoutItem` is an optional last row. Since 3b.1 the layout passes none: "Sign out of this
 * device" lives under Me only (kickoff 3b decision 1), because signing out is no longer
 * attendance.
 */
export function MoreSheet({
  items,
  badges = {},
  tabs,
  logoutItem,
  trigger,
  defaultOpen = false,
}: {
  items: readonly NavItem[];
  /** Each row's count by key, streamed by the shell (`NavCount`, 4C). */
  badges?: Readonly<Partial<Record<string, ReactNode>>>;
  /** The bottom bar's tab rule: the pages here are tab roots too (ARCHITECTURE §14.2 c). */
  tabs?: TabNavigation;
  /** `core/auth` owns the action; the app layout passes it in, so `core/ui` never imports auth. */
  logoutItem?: ReactNode;
  trigger: ReactNode;
  /** Opened at once: More was tapped before this sheet's code had arrived (`MoreSheetLazy`). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pathname = usePathname();
  const router = useRouter();
  const close = () => setOpen(false);
  // One destination per opening: a fast double tap must not navigate twice.
  const leaving = useRef(false);

  /**
   * Installed: a page opened from here is a tab root, so back from it goes to the home tab. The
   * sheet's own history entry is backed out first (`closeOverlaysThen`), then the tab rule
   * navigates — push from home, replace from another tab — so nothing of the sheet or the
   * previous tab is left under the new page. In a browser tab this stays an ordinary link.
   */
  const follow = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    if (!tabs?.handles(href)) {
      // The tap paints first (the row pressed, the progress bar), then the sheet closes: a frame,
      // then a task. Closed inside the click (a synchronous render), its exit made Radix read
      // getComputedStyle, a forced style recalc of the whole page underneath, before the tap could
      // paint: 40–60 ms at CPU ×4 (phone-inp.spec, 26 Nov 2026). Not in the Link's transition:
      // on a slow connection that kept the sheet up until the next page answered.
      window.requestAnimationFrame(() => window.setTimeout(close, 0));
      return;
    }
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    closeOverlaysThen(() => {
      close();
      tabs.navigate(href);
    });
  };

  /**
   * A drill-down from here (Help): not a tab root, so it is pushed over the page, as the laptop's
   * sidebar opens it; the sheet's own history entry is backed out first, so back from it
   * lands on the page the sheet was over.
   */
  const drill = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    closeOverlaysThen(() => {
      close();
      router.push(href);
    });
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) leaving.current = false;
        setOpen(next);
      }}
    >
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="bottom"
        data-slot="more-sheet"
        className="rounded-t-sheet max-h-[85dvh] gap-2 overflow-y-auto pb-[calc(1rem+var(--app-safe-bottom))]"
      >
        <div
          aria-hidden
          className="bg-border pointer-events-none absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full"
        />
        <SheetHeader className="pt-3 pb-1">
          <SheetTitle>More</SheetTitle>
          <SheetDescription className="sr-only">
            The rest of the navigation, your profile and log out
          </SheetDescription>
        </SheetHeader>

        <nav aria-label="More" className="flex flex-col gap-0.5 px-2">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.icon];
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                data-nav={item.key}
                onClick={follow(item.href)}
                aria-current={active ? "page" : undefined}
                className={cn(ROW, "pressable-row", active && "bg-muted font-medium")}
              >
                <Icon className={cn("size-5 shrink-0", active && "text-foreground")} aria-hidden />
                <span className="flex-1">{item.label}</span>
                {/* The same count the More cell adds up, so you can see which row it came from. */}
                {badges[item.key]}
              </Link>
            );
          })}
        </nav>

        <div className="border-border mx-2 my-1 border-t" />

        <div className="flex flex-col gap-0.5 px-2">
          <Link
            href={PROFILE_NAV_ITEM.href}
            data-nav={PROFILE_NAV_ITEM.key}
            onClick={follow(PROFILE_NAV_ITEM.href)}
            aria-current={isActivePath(pathname, PROFILE_NAV_ITEM.href) ? "page" : undefined}
            className={cn(
              ROW,
              "pressable-row",
              isActivePath(pathname, PROFILE_NAV_ITEM.href) && "bg-muted font-medium",
            )}
          >
            <CircleUserIcon className="size-5 shrink-0" aria-hidden />
            {PROFILE_NAV_ITEM.label}
          </Link>
          {/* PP-phone-1 / PP-admin-7 (V5b): Help, the guide for the reader's role, under Me, so it
              is two taps away on a phone too (FINAL 6). A drill-down over the page, as the
              laptop's sidebar opens it. */}
          <Link
            href="/me/guide"
            data-slot="more-help"
            onClick={drill("/me/guide")}
            aria-current={isActivePath(pathname, "/me/guide") ? "page" : undefined}
            className={cn(
              ROW,
              "pressable-row",
              isActivePath(pathname, "/me/guide") && "bg-muted font-medium",
            )}
          >
            <CircleHelpIcon className="size-5 shrink-0" aria-hidden />
            Help
          </Link>
          {/* The row states the current mode: an icon alone makes you tap to find out. v2.0 X1b
              (owner bug 2026-11-05): the whole row opens the phone's Appearance sheet; the
              dropdown inside this sheet flashed and closed on a phone. */}
          <AppearanceTrigger className={cn(ROW, "w-full text-left")}>
            <SunMoonIcon className="size-5 shrink-0" aria-hidden />
            <span className="flex-1">
              Appearance
              <span className="text-muted-foreground">
                {" · "}
                <ThemeLabel />
              </span>
            </span>
            <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </AppearanceTrigger>
          {/* A sign-out item closes the sheet; its confirmation is owned above the shell and opens
              over the page, not over a sheet that is still sitting there. Since 3b.1 the layout
              passes none: "Sign out of this device" lives under Me (kickoff 3b decision 1). */}
          {/* pressable: none (not a control: it hears its row's tap to close the sheet) */}
          {logoutItem ? <div onClick={close}>{logoutItem}</div> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
