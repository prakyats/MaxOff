/**
 * How a list's search and filters sit (`ListToolbar`), shared with the skeleton that stands in for
 * them (`ListToolbarSkeleton`), so the two cannot drift apart (ARCHITECTURE §14.1). From `md` up every
 * shape is one row; they differ on a phone:
 *
 * - `table`: the search on a line of its own, the filters two to a line under it (`DataTable`);
 * - `list`: the same, and a single filter takes the whole line (the calm Clients);
 * - `grid`: the search is the first cell of the filters' own grid, two to a line (All deliverables).
 */
export type ToolbarShape = "table" | "list" | "grid";

const ROW = "md:flex-row md:flex-wrap md:items-center";

export const TOOLBAR_SHAPE: Record<
  ToolbarShape,
  { bar: string; filters: (count: number) => string }
> = {
  table: {
    bar: `flex flex-col gap-2 ${ROW}`,
    filters: () => "grid grid-cols-2 gap-2 md:flex md:flex-wrap",
  },
  list: {
    bar: `flex flex-col gap-2 ${ROW}`,
    filters: (count) =>
      `grid gap-2 md:flex md:flex-wrap ${count === 1 ? "grid-cols-1" : "grid-cols-2"}`,
  },
  grid: {
    bar: `grid grid-cols-2 gap-2 md:flex ${ROW}`,
    filters: () => "contents",
  },
};

/** One control's height: a 44 px target on a phone, the laptop's field height from `md`. */
export const TOOLBAR_CONTROL = "h-11 md:h-(--field-h)";
