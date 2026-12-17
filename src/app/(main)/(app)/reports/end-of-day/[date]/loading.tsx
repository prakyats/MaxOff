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
        {/* As drawn: the day and its note on the left (two lines' room on a phone), ‹ › right. */}
        <div className="mb-4 flex min-h-11 items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <div data-slot="eod-date" className="flex h-5 items-center">
              <Skeleton className="h-4 w-44" />
            </div>
            <div className="flex h-10 items-start pt-1 sm:h-5 sm:items-center sm:pt-0">
              <Skeleton className="h-3.5 w-52 max-w-full" />
            </div>
          </div>
          {/* The two 44 px bordered arrows, 8 px apart. */}
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="size-11 rounded-md" />
            <Skeleton className="size-11 rounded-md" />
          </div>
        </div>
        <EodReportSkeleton />
      </div>
    </>
  );
}
