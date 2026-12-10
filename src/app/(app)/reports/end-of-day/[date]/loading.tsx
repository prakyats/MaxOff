import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { EodReportSkeleton } from "@/modules/reports";

import { EOD_REPORT_DESCRIPTION } from "../copy";

/**
 * One day's end-of-day report (6.5), traced: the header with its back, the day line, the note's
 * line (live for today and yesterday until the cutoff, "Saved …" for a saved day) with the day
 * arrows at the right, then the four-tile strip and the two columns (`EodReportSkeleton`).
 */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports/end-of-day", label: "End of day" }}
        title="End of day"
        description={EOD_REPORT_DESCRIPTION}
        help={EOD_REPORT_DESCRIPTION}
      />
      <div role="status" aria-busy="true" aria-label="Loading the report" data-slot="loading-eod">
        {/* The day and its ‹ › on one 44 px line, then the note's line at full width. */}
        <div className="flex min-h-11 items-center gap-2">
          <div data-slot="eod-date" className="flex h-5 min-w-0 flex-1 items-center">
            <Skeleton className="h-4 w-44" />
          </div>
          <div className="flex shrink-0 items-center">
            <Skeleton className="m-3.5 size-4 rounded-sm" />
            <Skeleton className="m-3.5 size-4 rounded-sm" />
          </div>
        </div>
        <div className="mb-4 flex h-5 items-center">
          <Skeleton className="h-3.5 w-52 max-w-full" />
        </div>
        <EodReportSkeleton />
      </div>
    </>
  );
}
