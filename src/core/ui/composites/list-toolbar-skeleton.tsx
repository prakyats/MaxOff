import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { TOOLBAR_CONTROL, TOOLBAR_SHAPE, type ToolbarShape } from "./list-toolbar-shape";

/** A list's search box and `filters` filters while the page loads: `ListToolbar`'s own boxes. */
export function ListToolbarSkeleton({
  filters,
  shape = "list",
}: {
  filters: number;
  shape?: ToolbarShape;
}) {
  const classes = TOOLBAR_SHAPE[shape];
  return (
    <div aria-hidden data-slot="loading-toolbar" className={classes.bar}>
      <Skeleton className={cn(TOOLBAR_CONTROL, "w-full rounded-lg md:w-72")} />
      <div className={classes.filters(filters)}>
        {Array.from({ length: filters }, (_, index) => (
          <Skeleton key={index} className={cn(TOOLBAR_CONTROL, "w-full rounded-lg md:w-36")} />
        ))}
      </div>
    </div>
  );
}
