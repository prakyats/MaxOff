import { cn } from "@/core/lib/utils";
import { ViewLink } from "@/core/ui/composites/view-link";

import { type Period, periodHref } from "../domain/work-report";

export type ClientWorkView = "client" | "admin";

/** The switch and the period: one row from `md` up (it wraps when the dates are long), two on a phone. */
export const CLIENT_WORK_CONTROLS = "md:flex md:flex-wrap md:items-center md:gap-x-3";

const VIEWS = [
  { view: "client", label: "By client" },
  { view: "admin", label: "By Admin" },
] as const;

/** The address's view: By Admin only when it says so (owner 29 Nov 2026). */
export function clientWorkView(value: string | string[] | null | undefined): ClientWorkView {
  return (Array.isArray(value) ? value[0] : value) === "admin" ? "admin" : "client";
}

/** What the view adds to a period's address. */
export function clientWorkQuery(view: ClientWorkView): string | undefined {
  return view === "admin" ? "view=admin" : undefined;
}

/**
 * Client work's By client · By Admin (owner 29 Nov 2026): a view control (`ViewLink`, replace,
 * never history, ARCHITECTURE §14.2 d) that keeps the period. Server-safe: the page draws it, and
 * its loading screen draws it from the address (`PendingClientWork`).
 */
export function ClientWorkViewSwitch({
  view,
  period,
  base,
}: {
  view: ClientWorkView;
  period: Period;
  base: string;
}) {
  return (
    <nav
      aria-label="Group by"
      data-slot="client-work-view"
      className="bg-muted mb-3 grid grid-cols-2 gap-1 rounded-lg p-1 md:mb-4 md:w-64 md:flex-none"
    >
      {VIEWS.map((item) => (
        <ViewLink
          key={item.view}
          href={periodHref(period, base, clientWorkQuery(item.view))}
          scroll={false}
          aria-current={view === item.view ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring rounded-segment flex min-h-11 items-center justify-center px-2 text-center text-sm font-medium outline-none select-none focus-visible:ring-2 md:min-h-9",
            view === item.view
              ? "bg-segment text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground active:bg-background/60",
          )}
        >
          {item.label}
        </ViewLink>
      ))}
    </nav>
  );
}
