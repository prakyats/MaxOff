import { can } from "@/core/permissions";
import { FactRowSkeleton, FactRowsSkeleton } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { SectionHeadingSkeleton } from "@/core/ui/composites/page-section";
import { WorkRowsSkeleton } from "@/core/ui/composites/work-row";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { ClientDeliverablesSkeleton } from "@/modules/reports";

import { WORK_COLUMNS_CLASS, WORK_ROWS_SHOWN } from "../../shape";

/**
 * A client's Work (the calm Clients, owner 23 Dec 2026) traced under the layout's header and tabs, which
 * stay painted: the Owner's numbers card (an Admin's missing dates are there only while there are any), the
 * deliverables as the viewer reads them (the Owner's one line each; an Admin's name,
 * quiet line and Next), the projects with their bars under a heading with New project, then the client's
 * column: the contact with Call, and the last list, the month and the tasks, with Revenue for the Owner
 * alone (the page's own checks; the outline never names money to anyone else).
 */
export default function Loading() {
  return <ByRole outline={WorkOutline} roles={["owner", "admin"]} />;
}

function WorkOutline({ role }: { role: ShellRole }) {
  const owner = role === "owner";
  const money = can(role, "finance.view");
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading the client"
      data-slot="loading-client-work"
    >
      <div aria-hidden className={WORK_COLUMNS_CLASS}>
        <div className="flex min-w-0 flex-col gap-6">
          {owner ? <ClientDeliverablesSkeleton slot="loading-client-numbers" /> : null}
          <div data-slot="loading-client-items" className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton level />
            {owner ? (
              <FactRowsSkeleton rows={WORK_ROWS_SHOWN} lead="none" tall />
            ) : (
              <WorkRowsSkeleton rows={WORK_ROWS_SHOWN} chevron={false} />
            )}
          </div>
          <div data-slot="loading-client-projects" className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-16" button="w-32" level />
            {/* The Owner's project is its name and its bar; an Admin's also says how it repeats. */}
            <FactRowsSkeleton rows={2} lead="none" bar fact={!owner} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-16" level />
            <WorkRowsSkeleton rows={1} lead="photo" action="short" chevron={false} />
          </div>
          <ListRows label="Loading" slot="loading-client-more">
            {/* An Admin's month and the tasks; the Owner's tasks alone. */}
            {owner ? null : <FactRowSkeleton lead="none" />}
            <FactRowSkeleton lead="none" />
            {money ? <FactRowSkeleton lead="none" button /> : null}
          </ListRows>
        </div>
      </div>
      <span className="sr-only">Loading the client</span>
    </div>
  );
}
