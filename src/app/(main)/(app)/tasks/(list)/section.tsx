import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

/** A part of the Tasks tab: its name, how many, and its rows. */
export function Section({
  title,
  slot,
  count,
  className,
  children,
}: {
  title: string;
  slot: string;
  count: number;
  className?: string | undefined;
  children: ReactNode;
}) {
  const id = `${slot}-title`;
  return (
    <section
      aria-labelledby={id}
      data-slot={slot}
      className={cn("flex min-w-0 flex-col gap-2", className)}
    >
      <h2 id={id} className="text-sm font-semibold">
        {title}
        {count > 0 ? <span className="text-muted-foreground font-normal"> · {count}</span> : null}
      </h2>
      {children}
    </section>
  );
}
