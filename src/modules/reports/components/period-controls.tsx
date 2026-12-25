import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { PagerMiddle } from "@/core/ui/composites/pager-middle";
import { ViewLink } from "@/core/ui/composites/view-link";

import {
  monthOf,
  nextPeriod,
  type Period,
  periodHref,
  periodLabel,
  previousPeriod,
  weekOf,
} from "../domain/work-report";

/**
 * A report's period (6.3; v3.0 the Owner's reports too): Week · Month · Custom, a pager for a week or a month, and what
 * is shown, in one row (owner 23 Dec 2026): the pager beside the choice from `md` up, before it on a phone.
 * There a longer name ("November 2026") sends the choice under it, as wide as the page, and the arrows
 * stay where they were, so a second tap goes on back. 44 px on a phone, closer together under 390 px so that one row
 * holds them down to 360 px, a compact 36 px pill from `md` up. View controls: `ViewLink`s replace the
 * entry, so one back leaves the report (ARCHITECTURE §14.2 d). `period` null: the same control with nothing chosen; a loading screen
 * draws `PendingPeriodControls` instead, which reads the period from the address.
 */
export function PeriodControls({
  period,
  today,
  base = "/reports",
  query,
  line,
}: {
  period: Period | null;
  today: string;
  /** The report's own address (v3.0: the Owner's reports each have theirs). */
  base?: string;
  /** More of the address to keep, e.g. Client work's "view=admin". */
  query?: string | undefined;
  /** A line with the period's name (a closed month's, owner 22 Dec 2026); none: nothing changes. */
  line?: React.ReactNode;
}) {
  const kinds = [
    { kind: "week", label: "Week", href: periodHref(weekOf(today as Period["from"]), base, query) },
    {
      kind: "month",
      label: "Month",
      href: periodHref(monthOf(today as Period["from"]), base, query),
    },
    {
      kind: "custom",
      label: "Custom",
      href: periodHref(
        { ...(period ?? weekOf(today as Period["from"])), kind: "custom" },
        base,
        query,
      ),
    },
  ] as const;
  const before = period && period.kind !== "custom" ? previousPeriod(period) : null;
  const after = period ? nextPeriod(period, today as Period["from"]) : null;
  const name = period ? (
    <span className="text-sm font-medium" data-slot="report-period-label">
      {periodLabel(period, today as Period["from"])}
    </span>
  ) : null;
  return (
    <div
      className="mb-4 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 md:gap-x-2"
      data-slot="report-period"
    >
      <nav
        aria-label="Report period"
        className="bg-muted order-last flex min-w-0 flex-auto gap-0.5 rounded-lg p-0.5 max-md:[--segment-gap:0.125rem] md:order-none md:grid md:flex-none md:grid-cols-3 md:gap-1 md:p-1"
      >
        {kinds.map(({ kind, label, href }) => (
          <ViewLink
            key={kind}
            href={href}
            scroll={false}
            aria-current={period?.kind === kind ? "page" : undefined}
            className={cn(
              "focus-visible:ring-ring rounded-segment flex min-h-11 min-w-0 flex-auto items-center justify-center px-2 text-center text-sm font-medium outline-none select-none focus-visible:ring-2 max-[23rem]:px-1.5 min-[390px]:px-2.5 md:min-h-9 md:px-[22px]",
              period?.kind === kind
                ? "bg-segment text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground active:bg-background/60",
            )}
          >
            {label}
          </ViewLink>
        ))}
      </nav>
      {period === null ? (
        // The pager's row while loading (a week opens by default), so nothing moves.
        <div aria-hidden className="min-h-11 flex-1" />
      ) : period.kind !== "custom" ? (
        <div className="flex min-h-11 flex-[999_1_auto] items-center justify-between md:flex-none md:justify-start md:gap-2">
          {before ? (
            <ViewLink
              href={periodHref(before, base, query)}
              scroll={false}
              icon
              aria-label={period.kind === "week" ? "Previous week" : "Previous month"}
              className="text-muted-foreground hover:text-foreground flex size-11 items-center justify-center rounded-md max-md:-mx-1 max-[24.3rem]:-mx-2"
            >
              <ChevronLeftIcon className="size-4" aria-hidden />
            </ViewLink>
          ) : null}
          {line ? <PagerMiddle name={name} line={line} /> : name}
          {after ? (
            <ViewLink
              href={periodHref(after, base, query)}
              scroll={false}
              icon
              aria-label={period.kind === "week" ? "Next week" : "Next month"}
              className="text-muted-foreground hover:text-foreground flex size-11 items-center justify-center rounded-md max-md:-mx-1 max-[24.3rem]:-mx-2"
            >
              <ChevronRightIcon className="size-4" aria-hidden />
            </ViewLink>
          ) : (
            // No period after this one: the arrow stays, dimmed (locked drawing, `.pager .off`).
            <span
              className="text-muted-foreground flex size-11 items-center justify-center opacity-30 max-md:-mx-1 max-[24.3rem]:-mx-2"
              aria-hidden
              data-slot="report-period-next-off"
            >
              <ChevronRightIcon className="size-4" />
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
