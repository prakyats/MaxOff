import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { PageLoading } from "@/core/ui/composites/loading-state";
import { CARD_ROW_MIN_H, CARD_ROW_PADDING } from "@/core/ui/composites/row-metrics";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * People renders `DataTable` with a `mobile` card spec, so the load traces those cards.
 *
 * In the `(list)` route group on purpose (2.9): a `loading.tsx` wraps its page **and every child
 * segment**, so at `people/` it was also the boundary for `/people/[id]`, and a tap that beat the
 * prefetch (a board row on a freshly loaded Today) flashed the People list's skeleton before the
 * person. `/people/[id]` has its own layout and skeleton.
 *
 * An Admin's People (v6.5 S3) has its own tracing: on a phone, taller cards (the role line, then
 * Today and "Next: …"); from `md` the table with Today and Next booked. The Owner's is unchanged.
 * The layout already read the member (`cache()`).
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const admin =
    member !== null && !can(member.role, "team.manage") && can(member.role, "availability.view");
  // Every card leads with the person's 40 px photo (V5b-D).
  if (!admin) return <PageLoading title="People" shape="cards" avatars />;
  const description = "Everyone on the team, with their role and job title.";
  return (
    <PageLoading title="People" description={description} help={description} shape="cards">
      <div role="status" aria-label="Loading People" className="flex flex-col gap-3">
        <AdminCards />
        <AdminTable />
      </div>
    </PageLoading>
  );
}

const ROWS = 6;

/** The phone cards: photo, name, role line, Today (text-sm), "Next: …" (wrapping), ⋯ and ›. */
function AdminCards() {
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
          className={`flex items-center gap-3 ${CARD_ROW_MIN_H} ${CARD_ROW_PADDING}`}
        >
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
            {index % 2 === 0 ? <Skeleton className="h-3 w-4/5" /> : null}
          </span>
          <Skeleton className="size-5 shrink-0 rounded-sm" />
          <Skeleton className="size-4 shrink-0 rounded-sm" />
        </li>
      ))}
    </ul>
  );
}

/** The laptop table: Name (photo, name, job title), Role, Status, Today and Next booked. */
function AdminTable() {
  return (
    <div
      aria-hidden
      data-slot="loading-people-table"
      className="border-border bg-card shadow-raised hidden overflow-hidden rounded-lg border md:block"
    >
      <div className="border-border flex h-10 items-center border-b text-sm">
        <span className="min-w-0 flex-1 px-2">
          <Skeleton className="h-3 w-12" />
        </span>
        <span className="w-[110px] shrink-0 px-2">
          <Skeleton className="h-3 w-10" />
        </span>
        <span className="w-[120px] shrink-0 px-2">
          <Skeleton className="h-3 w-12" />
        </span>
        <span className="w-[220px] shrink-0 px-2">
          <Skeleton className="h-3 w-12" />
        </span>
        <span className="w-[260px] shrink-0 px-2">
          <Skeleton className="h-3 w-20" />
        </span>
      </div>
      <div className="divide-border divide-y">
        {Array.from({ length: ROWS }, (_, index) => (
          <div key={index} data-slot="loading-row" className="flex min-h-14 items-center py-2">
            <span className="flex min-w-0 flex-1 items-center gap-3 px-2">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-3 w-24 max-w-full" />
              </span>
            </span>
            <span className="w-[110px] shrink-0 px-2">
              <Skeleton className="h-4 w-12" />
            </span>
            <span className="w-[120px] shrink-0 px-2">
              <Skeleton className="h-5 w-16 rounded-full" />
            </span>
            <span className="w-[220px] shrink-0 px-2">
              <Skeleton className="h-4 w-36 max-w-full" />
            </span>
            <span className="w-[260px] shrink-0 px-2">
              <Skeleton className="h-4 w-44 max-w-full" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
