import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { Card, CardContent } from "@/core/ui/primitives/card";

import { PersonFactsSkeleton } from "./person-facts";
import { PersonNeedsSkeleton } from "./person-needs";

/**
 * A person's Profile (3.4) under the layout's header and tabs (which stay painted), traced: for the Owner
 * what needs him and the quiet line of their leave, then the one details card (PP-person-2) with the photo,
 * a cell a fact and Edit.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading their profile"
      data-slot="loading-profile"
      className="flex flex-col gap-6"
    >
      {member !== null && can(member.role, "attendance.view_all") ? <PersonNeedsSkeleton /> : null}
      <Card aria-hidden>
        <CardContent>
          <PersonFactsSkeleton canEdit={member !== null && can(member.role, "team.manage")} />
        </CardContent>
      </Card>
      <span className="sr-only">Loading their profile</span>
    </div>
  );
}
