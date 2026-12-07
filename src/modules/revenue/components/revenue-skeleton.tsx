import { RING_SIZE } from "@/core/ui/composites/glance";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  REVENUE_BAR,
  REVENUE_CARD,
  REVENUE_CATEGORY_ROW,
  REVENUE_CLIENT_HEAD,
  REVENUE_FILTER,
  REVENUE_GLANCE,
  REVENUE_GLANCE_BAND,
  REVENUE_GLANCE_FIGURES,
  REVENUE_FILTER_CELL,
  REVENUE_LINE,
  REVENUE_LINE_FIGURE,
  REVENUE_LINE_TEXT,
  REVENUE_PAGE,
  REVENUE_PAGER,
  REVENUE_SECTION,
} from "./revenue-layout";
import { CATEGORY_CHIP_LABELS, CATEGORY_FILTERS } from "../domain/revenue";
import { RevenueMonthsSkeleton } from "./revenue-months";

/**
 * The Revenue page traced (ARCHITECTURE §14.1), in the page's own boxes: the month row with its
 * two arrows, the category filter's four cells, the ring beside the month's four figures with the bar and
 * the Potential line (v3.6, the locked design), the three category rows (v3.12) and, under them, the
 * "Mark all N billed" row (v2.5 review M1: the usual state, a line not billed yet; the page has
 * no such row only once every line is billed), then the first section's heading and one card with
 * two lines ("By client", or "Needs a look", which sits in the same boxes). The "On hold ₹X" line
 * under Remaining, "Advances received" and "Closed, not achieved" show only when the month has
 * held, advanced or closed work, the less usual case, so they are not drawn. It holds no word and
 * no figure: the route's loading screen is drawn before the role is known to the page, and must
 * hint at no money.
 */
export function RevenueSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading revenue"
      className={REVENUE_PAGE}
      data-slot="loading-revenue"
    >
      <div aria-hidden className={REVENUE_PAGER} data-slot="loading-revenue-month">
        <Skeleton className="size-11 rounded-md md:size-8" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-8" />
      </div>
      <div
        aria-hidden
        className={REVENUE_FILTER}
        data-slot="loading-revenue-filter"
        data-scroll-x=""
      >
        {/* The four chips, each its own word drawn unseen, so each is the page's width. */}
        {CATEGORY_FILTERS.map((option) => (
          <span key={option} className={REVENUE_FILTER_CELL}>
            <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
              {CATEGORY_CHIP_LABELS[option]}
            </span>
          </span>
        ))}
      </div>
      <div aria-hidden className={REVENUE_CARD} data-slot="loading-revenue-summary">
        {/* v3.6 (locked design): the ring beside its four figures, then the bar and Potential. */}
        <div className={REVENUE_GLANCE}>
          <div className={REVENUE_GLANCE_BAND}>
            <Skeleton className={`shrink-0 rounded-full ${RING_SIZE}`} />
            <div className={REVENUE_GLANCE_FIGURES}>
              {[0, 1, 2, 3].map((cell) => (
                <span key={cell} className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-36 max-w-full" />
                </span>
              ))}
            </div>
          </div>
          <Skeleton className="h-3 w-full rounded-full" />
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-40" />
          </span>
        </div>
        {/* v3.12: the three category rows, each a line over its bar. */}
        <div className="divide-border divide-y" data-slot="loading-revenue-categories">
          {[0, 1, 2].map((row) => (
            <div key={row} className={REVENUE_CATEGORY_ROW}>
              <span className="flex h-5 items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-32" />
              </span>
              <Skeleton className={REVENUE_BAR} />
            </div>
          ))}
        </div>
        {/* v2.5: "Billing · N lines not billed yet" beside "Mark all N billed". */}
        <div className={REVENUE_LINE} data-slot="loading-revenue-mark-all">
          <span className={REVENUE_LINE_TEXT}>
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-12" />
            </span>
            <span className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-36" />
            </span>
          </span>
          <Skeleton className="h-11 w-32 shrink-0 rounded-lg md:h-8" />
        </div>
      </div>
      <div aria-hidden className={REVENUE_SECTION}>
        <span className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-16" />
        </span>
        <div className={REVENUE_CARD} data-slot="loading-revenue-client">
          <div className={REVENUE_CLIENT_HEAD}>
            <span className="flex h-5 items-center justify-between gap-3">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3.5 w-28" />
            </span>
            <Skeleton className={REVENUE_BAR} />
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-3/4" />
            </span>
          </div>
          {[0, 1].map((row) => (
            <div key={row} className={REVENUE_LINE} data-row="">
              <span className={REVENUE_LINE_TEXT}>
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-2/5" />
                </span>
                <span className="flex h-4 items-center">
                  <Skeleton className="h-3 w-3/5" />
                </span>
                {/* v2.5: the line's "Billed 3 Dec" / "Not billed". */}
                <span className="flex h-4 items-center">
                  <Skeleton className="h-3 w-16" />
                </span>
              </span>
              <span className={REVENUE_LINE_FIGURE}>
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-16" />
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      {/* v3.6 (locked design): the six month rows, at the page's end. */}
      <RevenueMonthsSkeleton />
      <span className="sr-only">Loading revenue</span>
    </div>
  );
}
