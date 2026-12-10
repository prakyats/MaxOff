import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Card, CardContent } from "@/core/ui/primitives/card";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { PROJECT_STATE_LABELS } from "@/modules/client-work";
import { ClientDeliverablesSkeleton } from "@/modules/reports";

/**
 * A client's Overview (3.4) under the layout's header and tabs (which stay painted), traced:
 * for client work the active projects (L6), for the Owner the deliverable summary
 * (`ClientDeliverablesSkeleton`), "Key people" (Admin and the primary contact side by
 * side, then Call and the Drive folder; PP-client-3), the line to the
 * client's open tasks (7.3), the Contacts
 * heading with its button and three contact rows, then the Details record (heading with Edit,
 * the filled-in rows and "Add details"), Requirements and notes ("Add details") and, for the Owner, the
 * Owner's notes (one row; the same permission check as the page).
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const ownerNotes = member !== null && can(member.role, "clients.private_notes");
  const projects = member !== null && can(member.role, "projects.manage");
  // The deliverable summary (owner 30 Nov 2026; an Admin's own clients since v3.14): the same
  // check as the page.
  const summary = member !== null && can(member.role, ["reports.all", "reports.scoped"]);
  const keyPeople = (
    <>
      {/* "Key people" (PP-client-3): the heading, Admin and Primary contact side by side, then
          the Call and Drive buttons (most clients have a phone or a folder). */}
      <div
        aria-hidden
        className="border-border bg-card shadow-raised flex flex-col gap-3 rounded-lg border px-4 py-3"
      >
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-20" />
        </span>
        <div className="grid grid-cols-2 gap-x-4">
          {[0, 1].map((cell) => (
            <div key={cell} className="flex min-w-0 flex-col gap-0.5">
              <span className="flex h-4 items-center">
                <Skeleton className="h-3 w-16" />
              </span>
              <span className="flex h-5 items-center gap-1.5">
                {/* The Admin's photo beside their name (#89). */}
                {cell === 0 ? <Skeleton className="size-5 shrink-0 rounded-full" /> : null}
                <Skeleton className="h-3.5 w-28 max-w-full" />
              </span>
            </div>
          ))}
        </div>
        {/* Wrapped as the page wraps them, never past the edge at large text. */}
        <div className="flex flex-wrap gap-2">
          {/* The Call button's own height from md (34 px: its 20 px line, py-1.5 and border). */}
          <Skeleton className="h-11 w-36 max-w-full rounded-lg md:h-8.5" />
          <Skeleton className="h-11 w-32 max-w-full rounded-lg md:h-8.5" />
        </div>
      </div>
      {/* "N open tasks labelled ‹client›" (kickoff 7 decision 20). */}
      <Skeleton aria-hidden className="h-11 w-full rounded-lg" />
    </>
  );
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading the client"
      data-slot="loading-client-overview"
      className="flex flex-col gap-4"
    >
      {/* Locked drawing (page 4): for the Owner the summary first, "Key people" and the open
          tasks beside it on a laptop, as on the page. */}
      {summary ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <ClientDeliverablesSkeleton />
          <div className="flex min-w-0 flex-col gap-4">{keyPeople}</div>
        </div>
      ) : null}
      {/* L6: the active projects first (heading, two rows with their meter), for client work. */}
      {projects ? (
        <div aria-hidden className="flex flex-col gap-2">
          <div className="flex min-h-11 items-center">
            <Skeleton className="h-4 w-28" />
          </div>
          {/* A project row's lines at their own heights (ProjectList, X5+ M7): the name, the
              repeat, the meter line and the progress line. */}
          <ul className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
            {[0, 1].map((row) => (
              <li
                key={row}
                className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
              >
                <span className="flex min-w-0 flex-[1_1_6rem] flex-col gap-0.5">
                  <span className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-1/2" />
                  </span>
                  <span className="flex h-4 items-center">
                    <Skeleton className="h-3 w-1/3" />
                  </span>
                  <span className="mt-1 flex h-4 items-center gap-2">
                    <Skeleton className="h-1.5 w-24 shrink-0 rounded-full sm:w-32" />
                    <Skeleton className="h-3 w-20 max-w-full" />
                  </span>
                  {/* The progress line as text-shaped bars of the usual words, so it wraps
                      where the real line wraps (two lines in a 375 px row, one at 430). */}
                  <span className="text-xs break-words">
                    <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                      0 of 4 stages · 0 of 2 deliverables done
                    </span>
                  </span>
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  {/* The state chip itself with its words hidden, never a bar of a guessed width:
                      the chip's width decides how wide the lines beside it are, so where the
                      progress line wraps. "Open" is the state a project starts in. */}
                  <StatusBadge
                    status="open"
                    label={PROJECT_STATE_LABELS.open}
                    className="bg-muted text-transparent select-none motion-safe:animate-pulse"
                  />
                  <Skeleton className="size-4 rounded-sm" />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {summary ? null : keyPeople}
      <div aria-hidden className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center justify-between">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-9 w-32 rounded-lg" />
        </div>
        <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
              </span>
              <Skeleton className="size-4 shrink-0 rounded-sm" />
            </li>
          ))}
        </ul>
      </div>
      {/* L6: the records list what is filled in, the rest folded into "Add details". */}
      <RecordSkeleton rows={2} folded />
      <RecordSkeleton rows={0} folded />
      {ownerNotes ? <RecordSkeleton rows={1} /> : null}
      <span className="sr-only">Loading the client</span>
    </div>
  );
}

/** A record card: the heading row with Edit, then label-over-value rows. */
function RecordSkeleton({ rows, folded = false }: { rows: number; folded?: boolean }) {
  return (
    <Card aria-hidden>
      <CardContent className="flex flex-col gap-3">
        <div className="flex min-h-11 items-center justify-between">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-20 rounded-lg" />
        </div>
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex flex-col gap-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
        ))}
        {folded ? (
          <div className="flex min-h-9 items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-3.5 w-20" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
