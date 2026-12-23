import { getCurrentMember } from "@/core/auth/server";
import { cn } from "@/core/lib/utils";
import { can } from "@/core/permissions";
import { PageLoading } from "@/core/ui/composites/loading-state";
import { CARD_ROW_MIN_H, CARD_ROW_PADDING } from "@/core/ui/composites/row-metrics";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { peopleHelp } from "./header";

/**
 * People renders `DataTable` with a `mobile` card spec, so the load traces both: the cards on a phone, the
 * table from `md`. An Admin's (v6.5 S3) has Today and Next booked in both; the Owner's has the emails and ⋯.
 * The layout already read the member (`cache()`).
 *
 * In the `(list)` route group on purpose (2.9): a `loading.tsx` wraps its page **and every child
 * segment**, so at `people/` it was also the boundary for `/people/[id]`, and a tap that beat the
 * prefetch (a board row on a freshly loaded Today) flashed the People list's skeleton before the
 * person. `/people/[id]` has its own layout and skeleton.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const canManage = member !== null && can(member.role, "team.manage");
  return (
    <PageLoading title="People" help={peopleHelp(canManage)} shape="cards">
      <div role="status" aria-label="Loading People" className="flex flex-col gap-3">
        <Cards canManage={canManage} />
        <Table columns={canManage ? OWNER_COLUMNS : ADMIN_COLUMNS} canManage={canManage} />
      </div>
    </PageLoading>
  );
}

const ROWS = 8;

/** The phone's cards: photo, name, role line; an Admin's have the day under some of them. */
function Cards({ canManage }: { canManage: boolean }) {
  return (
    <ul
      aria-hidden
      data-slot="loading-people-cards"
      className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border md:hidden"
    >
      {Array.from({ length: ROWS }, (_, index) => (
        <li
          key={index}
          data-slot="loading-row"
          className={cn("flex items-center gap-3", CARD_ROW_MIN_H, CARD_ROW_PADDING)}
        >
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
            {!canManage && index % 3 === 0 ? <Skeleton className="h-4 w-2/3" /> : null}
          </span>
          {canManage ? <Skeleton className="size-5 shrink-0 rounded-sm" /> : null}
          <Skeleton className="size-4 shrink-0 rounded-sm" />
        </li>
      ))}
    </ul>
  );
}

/** The laptop's columns after Name, as wide as the table's (`TeamTable`): the heading, then a cell. */
type Column = { width: string; heading: string; cell: string };
const ROLE: Column = { width: "w-[110px]", heading: "w-10", cell: "w-12" };
const OWNER_COLUMNS: Column[] = [ROLE, { width: "flex-1", heading: "w-12", cell: "w-40" }];
const ADMIN_COLUMNS: Column[] = [
  ROLE,
  { width: "w-[270px]", heading: "w-12", cell: "w-40" },
  { width: "w-[320px]", heading: "w-20", cell: "w-12" },
];
const COLUMN = "min-w-0 shrink-0 px-2";

function Table({ columns, canManage }: { columns: Column[]; canManage: boolean }) {
  const name = canManage ? "w-[360px] shrink-0" : "min-w-0 flex-1";
  const actions = canManage ? <span className="w-12 shrink-0" /> : null;
  return (
    <div
      aria-hidden
      data-slot="loading-people-table"
      className="border-border bg-card shadow-raised hidden overflow-hidden rounded-lg border md:block"
    >
      <div className="border-border flex h-10 items-center border-b text-sm">
        <span className={cn("px-2", name)}>
          <Skeleton className="h-3 w-32" />
        </span>
        {columns.map(({ width, heading }) => (
          <span key={heading} className={cn(COLUMN, width)}>
            <Skeleton className={cn("h-3", heading)} />
          </span>
        ))}
        {actions}
      </div>
      <div className="divide-border divide-y">
        {Array.from({ length: ROWS }, (_, index) => (
          <div key={index} data-slot="loading-row" className="flex min-h-14 items-center py-2">
            <span className={cn("flex items-center gap-3 px-2", name)}>
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-3 w-24 max-w-full" />
              </span>
            </span>
            {columns.map(({ width, heading, cell }) => (
              <span key={heading} className={cn(COLUMN, width)}>
                <Skeleton className={cn("h-4 max-w-full", cell)} />
              </span>
            ))}
            {actions}
          </div>
        ))}
      </div>
    </div>
  );
}
