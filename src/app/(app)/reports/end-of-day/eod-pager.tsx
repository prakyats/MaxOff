import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { ViewLink } from "@/core/ui/composites/view-link";
import { Button } from "@/core/ui/primitives/button";

import { EOD_PAGER_CLASS } from "./list-row";

/**
 * v3.13 the month pager as the locked design draws it: ‹ month › across the column on a phone,
 * together on the left on a laptop. The arrows are 44 px at every width (owner, 8 Dec: as drawn). The arrows are `ViewLink`s: paging never adds history (§14.2).
 */
export function EodPager({
  label,
  previous,
  next,
}: {
  label: string;
  previous: string | null;
  next: string | null;
}) {
  return (
    <div data-slot="eod-pager" className={EOD_PAGER_CLASS}>
      <PagerLink href={previous} label="Previous month">
        <ChevronLeftIcon aria-hidden />
      </PagerLink>
      <p className="min-w-0 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {label}
      </p>
      <PagerLink href={next} label="Next month">
        <ChevronRightIcon aria-hidden />
      </PagerLink>
    </div>
  );
}

function PagerLink({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: React.ReactNode;
}) {
  if (!href) {
    return (
      <Button
        variant="ghost"
        size="icon"
        disabled
        aria-label={label}
        className="size-11 disabled:opacity-30"
      >
        {children}
      </Button>
    );
  }
  return (
    <Button variant="ghost" size="icon" className="size-11" asChild>
      <ViewLink href={href} aria-label={label} icon>
        {children}
      </ViewLink>
    </Button>
  );
}
