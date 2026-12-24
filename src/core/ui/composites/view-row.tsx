import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { MORE_ROW } from "@/core/ui/composites/fact-row";
import { ViewLink } from "@/core/ui/composites/view-link";

/**
 * `MoreRow` for **another view of the page you are on** (a client's "All 2 contacts" opens its About,
 * the calm Clients, owner 23 Dec 2026): the same quiet last row, and like the tab it stands for it
 * replaces the address, so one Back still leaves the page (§14.2 d). In a file of its own: a screen
 * without one never loads `ViewLink` for it.
 */
export function MoreViewRow({
  href,
  slot,
  children,
}: {
  href: string;
  slot: string;
  children: ReactNode;
}) {
  return (
    <li data-slot={slot}>
      <ViewLink
        href={href}
        className={MORE_ROW}
        contentClassName="flex min-w-0 flex-1 items-center justify-between gap-3"
      >
        <span className="min-w-0 break-words">{children}</span>
        <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
      </ViewLink>
    </li>
  );
}
