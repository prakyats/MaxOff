import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

/**
 * The Owner's Approvals on a laptop (owner 22 Dec 2026): what waits about people on the left, their
 * money and work beside it, from an 896 px content width, as Today's columns (`DayColumns`). One column
 * on a phone, people first. With only one of the two (null) it is one readable column. The loading
 * screen draws the same.
 */
export function ApprovalColumns({
  people,
  work,
  loading = false,
}: {
  people: ReactNode;
  work: ReactNode;
  loading?: boolean;
}) {
  const both = Boolean(people) && Boolean(work);
  return (
    <div
      className="@container min-w-0"
      data-slot={loading ? "loading-approvals" : "approval-columns"}
    >
      <div
        className={cn(
          "flex min-w-0 flex-col gap-6",
          both
            ? "@min-[56rem]:grid @min-[56rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[56rem]:items-start @min-[56rem]:gap-8"
            : "max-w-[43rem]",
        )}
      >
        {people ? <div className="flex min-w-0 flex-col gap-6">{people}</div> : null}
        {work ? <div className="flex min-w-0 flex-col gap-6">{work}</div> : null}
      </div>
      {loading ? <span className="sr-only">Loading approvals</span> : null}
    </div>
  );
}
