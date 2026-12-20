"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/core/lib/utils";

import type { ReactNode } from "react";

import { activeNavKey, type NavItem } from "./nav";
import { NAV_ICONS } from "./nav-icons";

/** The sidebar's vertical navigation list, the active route highlighted (full and rail, `sidebar.tsx`). */
export function NavList({
  items,
  badges = {},
  onNavigate,
  className,
}: {
  items: readonly NavItem[];
  /** Each item's count by key, streamed by the shell (`NavCount`, 2.4, 4C). */
  badges?: Readonly<Partial<Record<string, ReactNode>>>;
  onNavigate?: () => void;
  className?: string;
}) {
  const pathname = usePathname();
  // One current item: the closest route wins (`/leave/expenses` is Extra work & expenses).
  const current = activeNavKey(pathname, items);

  return (
    <nav aria-label="Main" className={className}>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = item.key === current;
          const Icon = NAV_ICONS[item.icon];
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                data-nav={item.key}
                data-tip={item.label}
                aria-current={active ? "page" : undefined}
                {...(onNavigate ? { onClick: onNavigate } : {})}
                className={cn(
                  "pressable-row",
                  "text-sidebar-foreground/80 relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors outline-none",
                  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-sidebar-ring focus-visible:ring-2",
                  // The rail (owner 20 Dec 2026): the icon alone, centred; the label stays its name.
                  "group-data-[state=rail]/sidebar:justify-center group-data-[state=rail]/sidebar:px-0",
                  active &&
                    "bg-sidebar-accent text-sidebar-accent-foreground before:bg-foreground font-medium before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate group-data-[state=rail]/sidebar:sr-only">
                  {item.label}
                </span>
                {badges[item.key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
