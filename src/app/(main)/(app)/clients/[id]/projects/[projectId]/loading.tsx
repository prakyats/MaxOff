import { can } from "@/core/permissions";
import { FactRowSkeleton, FactRowsSkeleton } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { PageHeader } from "@/core/ui/composites/page-header";
import { WorkRowsSkeleton } from "@/core/ui/composites/work-row";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { PROJECT_ORIGINS } from "./back";

/** The small ring beside the name (a laptop) or the month (a phone), empty. */
function Ring({ className }: { className: string }) {
  return (
    <span
      className={`border-muted size-11 shrink-0 rounded-full border-4 motion-safe:animate-pulse md:size-13 ${className}`}
    />
  );
}

/**
 * A project's page (7.3; the calm Clients, owner 23 Dec 2026) traced: the title bar with its back control
 * (to the client, whose name is not read yet, so its label is a bar), the clock and ⋯ (both 44 px); on a
 * laptop the ring beside the name, whose it is and how it repeats under it (a phone's first line); the
 * month tabs; the list's heading, on a phone with the ring, and for an Admin Select and Add deliverable
 * beside it; one row a deliverable as the viewer
 * reads it (the Owner's one line with its bar; an Admin's date, bar and Next); then the last list, Details
 * and, for the Owner alone, Billing before it (the page's own checks).
 */
export default function Loading() {
  return <ByRole outline={ProjectOutline} roles={["owner", "admin"]} />;
}

function ProjectOutline({ role }: { role: ShellRole }) {
  const owner = role === "owner";
  const money = can(role, "finance.view");
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading the project"
      data-slot="loading-project"
      className="flex min-w-0 flex-col"
    >
      <PageHeader
        title={
          <span className="flex h-6 items-center md:h-(--title-line)">
            <Skeleton className="h-5 w-48 max-w-full" />
          </span>
        }
        description={
          <span className="bg-muted inline-block h-3.5 w-40 max-w-full rounded-md align-middle motion-safe:animate-pulse" />
        }
        back={{
          href: "/clients",
          label: "the client",
          labelWidth: "w-24",
          // The client's own screens are where a project is opened from, too.
          from: [...PROJECT_ORIGINS, { path: "/clients/*", label: "the client" }],
        }}
        status={<Ring className="block" />}
        // Two header buttons (the clock and ⋯) beside the bell: at very large text (200%) the bell
        // wraps to a second row rather than pushing the bar past the screen's edge.
        className="flex-wrap"
        menu={
          <>
            <Skeleton aria-hidden className="size-11 rounded-lg" />
            <Skeleton aria-hidden className="size-11 rounded-lg md:size-(--button-h)" />
          </>
        }
      />
      <div aria-hidden className="flex min-w-0 flex-col gap-6">
        <span className="-mb-3 flex h-5 items-center md:hidden">
          <Skeleton className="h-3.5 w-40 max-w-full" />
        </span>
        <Skeleton data-slot="loading-cycle-tabs" className="rounded-control h-13 w-full" />
        <div data-slot="loading-cycle-items" className="flex min-w-0 flex-col gap-3">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 md:min-h-(--button-h)">
            {/* As wide as the page's own ("Deliverables", the ring): on a phone an Admin's two
                buttons stay beside it, on one line. */}
            <span className="flex min-w-0 items-center gap-2">
              <Skeleton className="h-5 w-24" />
              <Ring className="md:hidden" />
            </span>
            {owner ? null : (
              <span className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-11 w-11 rounded-lg md:h-(--button-h) md:w-20" />
                <Skeleton className="h-11 w-18 rounded-lg md:h-(--button-h) md:w-36" />
              </span>
            )}
          </div>
          {owner ? (
            <FactRowsSkeleton rows={5} lead="none" bar tall />
          ) : (
            <WorkRowsSkeleton rows={5} bar />
          )}
        </div>
        <ListRows label="Loading" slot="loading-project-more">
          {money ? <FactRowSkeleton lead="none" /> : null}
          <FactRowSkeleton lead="none" />
        </ListRows>
      </div>
      <span className="sr-only">Loading the project</span>
    </div>
  );
}
