import { cn } from "@/core/lib/utils";
import { buttonVariants } from "@/core/ui/primitives/button-variants";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { type ItemView, rowAction, TodayItemWords } from "@/modules/client-work";

/** A row's button in the skeleton's grey: its own words hold its width. */
const BUTTON = cn(
  buttonVariants({ size: "sm" }),
  "bg-muted ml-auto min-h-11 max-w-[min(14rem,100%)] border-transparent text-transparent motion-safe:animate-pulse md:min-h-0",
);

/**
 * The Admin's Client work rows while their chunk is on its way (X5, `client-work-lazy.tsx`): the
 * fallback of their own Suspense boundary, drawn on the server from the items it already has, and
 * Today's loading screen, which knows only a number of rows. Each row traces its item: the title over
 * the client and date in the same 44 px column and padding, the one button beside it, and the "See
 * all" row last. With the items, the words themselves are the bars, so one that wraps on a phone keeps
 * its lines and the rows replace these in place.
 */
export function ClientWorkRowsSkeleton({
  rows,
  more = false,
}: {
  rows: number | readonly { view: ItemView; where: string }[];
  more?: boolean;
}) {
  const each = typeof rows === "number" ? Array.from({ length: rows }, () => null) : rows;
  return (
    <ul
      aria-hidden
      data-slot="loading-today-client-work-rows"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {each.map((item, index) => {
        const action = item ? rowAction(item.view) : null;
        return (
          <li key={index} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            {item ? (
              <span className="*:skeleton-words flex min-h-11 min-w-0 flex-[1_1_8rem] flex-col justify-center gap-0.5 *:w-fit **:bg-transparent! **:text-transparent! motion-safe:animate-pulse">
                <TodayItemWords view={item.view} where={item.where} />
              </span>
            ) : (
              <span className="flex min-h-11 min-w-0 flex-[1_1_8rem] flex-col justify-center gap-0.5">
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-1/2" />
                </span>
                <span className="flex h-4 items-center">
                  <Skeleton className="h-3 w-2/3" />
                </span>
              </span>
            )}
            {item === null ? (
              <Skeleton className="ml-auto h-11 w-24 shrink-0 rounded-lg md:h-(--button-h)" />
            ) : action === "done" ? (
              <span className={BUTTON}>Mark done</span>
            ) : action ? (
              <span className={BUTTON}>
                <span className="shrink-0">Next:</span>
                <span className="min-w-0 truncate">{action.name}</span>
              </span>
            ) : null}
          </li>
        );
      })}
      {more ? (
        <li className="flex min-h-11 items-center justify-between gap-3 px-4">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="size-4 shrink-0 rounded-sm" />
        </li>
      ) : null}
    </ul>
  );
}
