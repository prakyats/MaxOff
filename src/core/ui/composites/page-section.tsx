import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * A page's sections (6A's `DashSection`, in core since the calm Clients, 23 Dec 2026, where a client's
 * two views, a project and Today draw the same one): a heading on the page, one control beside it, and
 * its rows or a card under it. No "use client": a server page draws them with no code of theirs.
 */

/** Beside a column whose heading has a button: every heading as tall as that button from `lg`. */
const LEVEL = "lg:min-h-(--button-h)";

/** A section's heading row: "Needs you · 3", and on the right its one control. */
export function SectionHeading({
  id,
  title,
  count,
  action,
  level = false,
}: {
  id: string;
  title: string;
  count?: number | undefined;
  action?: ReactNode;
  level?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-2",
        level && LEVEL,
      )}
    >
      <h2 id={id} className="text-group font-semibold">
        {title}
        {count !== undefined && count > 0 ? (
          <span className="text-muted-foreground font-normal"> · {count}</span>
        ) : null}
      </h2>
      {action}
    </div>
  );
}

/** A section: its heading ("Needs you · 3") and its rows. */
export function PageSection({
  title,
  slot,
  count,
  children,
  action,
  hint,
  level = false,
}: {
  title: string;
  slot: string;
  count?: number;
  children: ReactNode;
  /** One short muted line under the heading: what the section holds and what a tap does. */
  hint?: string;
  /** A neutral control beside the heading ("Suggest a task"). */
  action?: ReactNode;
  /** Two columns side by side: headings with and without a button share one height. */
  level?: boolean;
}) {
  const id = `${slot}-title`;
  return (
    <section aria-labelledby={id} data-slot={slot} className="flex min-w-0 flex-col gap-2">
      <SectionHeading id={id} title={title} count={count} action={action} level={level} />
      {hint ? (
        <p className="text-muted-foreground -mt-1 text-xs break-words" data-slot={`${slot}-hint`}>
          {hint}
        </p>
      ) : null}
      {children}
    </section>
  );
}

/**
 * A section's heading while it loads: the `h2`'s 20px line box; `button`: with its control, 44 px on a
 * phone and 32 from `md` (`w-*`, or true for one that needs no width of its own); `level` as above.
 */
export function SectionHeadingSkeleton({
  width = "w-28",
  button,
  level = false,
}: {
  width?: string;
  button?: string | undefined;
  level?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-5 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2",
        level && LEVEL,
      )}
    >
      <span className="flex h-5 min-w-0 items-center">
        <Skeleton className={cn("h-4 max-w-full", width)} />
      </span>
      {button ? (
        <Skeleton className={cn("h-11 max-w-full rounded-lg md:h-(--button-h)", button)} />
      ) : null}
    </div>
  );
}

/** Words or a few values under a section's heading, in the card its rows would have. */
export function SectionCard({
  slot,
  className,
  children,
}: {
  slot?: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div
      data-slot={slot}
      className={cn(
        "border-border bg-card shadow-raised min-w-0 rounded-lg border px-4 py-3.5 text-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}
