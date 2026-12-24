import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { PageLoading } from "@/core/ui/composites/loading-state";

import { peopleHelp } from "./header";
import { PeopleOutline } from "./people-outline";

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
      <PeopleOutline canManage={canManage} />
    </PageLoading>
  );
}
