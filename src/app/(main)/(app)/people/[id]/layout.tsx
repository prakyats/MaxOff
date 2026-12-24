import { type ReactNode, Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { getTodayPeople, PersonTodayLine, PersonTodayLineSkeleton } from "@/modules/attendance";
import { STATUS_LABELS } from "@/modules/team";
import { PersonMenu } from "@/modules/team/components/person-menu";
import { RecordReadReceipt } from "@/modules/notifications-center";

import { PersonHistoryButton } from "./person-history";
import { PersonTabs } from "./person-nav";
import { loadPerson, showsHistory } from "./person";

/**
 * People is the parent; a person is opened from these screens too, and back returns to the one it
 * came from and names it (§14.2 k, 6b.12). The person's own Month is one: a calendar day there
 * opens the day in their Attendance (a drill-down, §14.2 b), so back from it returns to that month
 * (owner, 17 Dec 2026). The tabs replace each other, so a tab switch never leaves Month beneath.
 */
function backFor(id: string) {
  return {
    href: "/people",
    label: "People",
    from: [
      { path: "/today/people", label: "Everyone today" },
      { path: "/today", label: "Today" },
      { path: "/approvals", label: "Approvals" },
      { path: "/reports/month", label: "Month" },
      { path: "/reports/end-of-day/*", label: "End of day" },
      { path: `/people/${id}/month`, label: "Month" },
    ],
  };
}

/**
 * A person's page (kickoff 3, task 3.4): **Profile** for everyone with `team.view`, and for the
 * Owner **Leave**, **Attendance** (2.4) and **Month** (3b.4) once the person has joined and is
 * not the Owner. One
 * header and tab bar over the views; **they live here, not in the pages** (2.7b), so a tab
 * switch swaps only the view below them. The header carries the Owner's ⋯ menu (Edit,
 * Deactivate and the rest, owner decision 2026-09-25). For the Owner, the person's today sits in
 * one line above the tabs (6.2: state, start and end, overtime; Kickoff 6 decision 7).
 *
 * It awaits only the route's id and the viewer (already read for the shell): the header is drawn
 * at once with its back control, and only its name, job title, status and ⋯ stream in, the name and ⋯
 * behind a skeleton of themselves; the today line and tabs stream behind theirs (the tab bar's for
 * the Owner, who nearly always gets one). So a drill-down from People paints this screen's shape
 * at once, and the back control is one element from the first paint. Each view's `loading.tsx`
 * traces only the view.
 */
export default async function PersonLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const [{ id }, viewer] = await Promise.all([params, requirePermission("team.view")]);
  // The Owner's today line reads the board (`cache()`d): started with the header's reads.
  if (can(viewer.role, "attendance.view_all")) startEarly(getTodayPeople());
  const hasMenu = can(viewer.role, "activity.view_all") || can(viewer.role, "team.manage");
  return (
    <>
      <Suspense fallback={null}>
        <RecordReadReceipt entity="members" id={id} />
      </Suspense>
      {/* FINAL 6 / PP-person-1: back · name · status chip (unless active), then the History clock (the Owner's:
          the audit log is his to read) and ⋯. The history is read only when it opens.
          The header itself, its back control and the bell are drawn at once and never swapped:
          only the parts that need the person stream in. A tap
          on back while the person loads (before hydration too) lands on the element that stays,
          so it is never lost to the swap (fix-stable-back, 26 Nov 2026). */}
      <DetailHeader
        title={
          <Suspense fallback={<Skeleton className="h-5 w-40" />}>
            <PersonName id={id} />
          </Suspense>
        }
        description={
          <Suspense fallback={null}>
            <PersonJobTitle id={id} />
          </Suspense>
        }
        back={backFor(id)}
        status={
          <Suspense fallback={null}>
            <PersonStatus id={id} />
          </Suspense>
        }
        menu={
          hasMenu ? (
            <>
              {can(viewer.role, "activity.view_all") ? <PersonHistoryButton memberId={id} /> : null}
              {can(viewer.role, "team.manage") ? (
                <Suspense fallback={<Skeleton aria-hidden className="size-11 rounded-lg" />}>
                  <PersonMenuFor id={id} />
                </Suspense>
              ) : null}
            </>
          ) : undefined
        }
        // Two header buttons (History and ⋯) beside the bell, as on the task page: at very large
        // text the bell wraps to a second row rather than pushing the bar past the screen's edge.
        className="flex-wrap"
      />
      <Suspense
        fallback={
          can(viewer.role, "attendance.view_all") ? (
            <>
              <PersonTodayLineSkeleton />
              <TabsSkeleton />
            </>
          ) : null
        }
      >
        <PersonViews id={id} />
      </Suspense>
      {children}
    </>
  );
}

/** The header's parts that need the person: one `loadPerson` read (`cache()`d) for all of them. */
async function PersonName({ id }: { id: string }) {
  const { person } = await loadPerson(id);
  return person.fullName;
}

async function PersonJobTitle({ id }: { id: string }) {
  const { person } = await loadPerson(id);
  return person.jobTitle ?? null;
}

/** Only what is not ordinary: invited, or deactivated (owner 23 Dec 2026). */
async function PersonStatus({ id }: { id: string }) {
  const { person } = await loadPerson(id);
  if (person.status === "active") return null;
  return <StatusBadge status={person.status} label={STATUS_LABELS[person.status]} />;
}

async function PersonMenuFor({ id }: { id: string }) {
  const { viewer, person } = await loadPerson(id);
  return <PersonMenu member={person} viewerId={viewer.id} />;
}

/** The person's today line and tab bar (the Owner's, once the person has history to show). */
async function PersonViews({ id }: { id: string }) {
  const { viewer, person } = await loadPerson(id);
  if (!showsHistory(viewer, person)) return null;
  return (
    <>
      {/* Their today in one line above the tabs (6.2, Kickoff 6 decision 7): the Owner's only. */}
      {can(viewer.role, "attendance.view_all") ? <PersonToday id={person.id} /> : null}
      <PersonTabs memberId={person.id} />
    </>
  );
}

/** The person's today, from the board's read (`getTodayPeople()`, `cache()`d per request). */
async function PersonToday({ id }: { id: string }) {
  const today = await getTodayPeople();
  return <PersonTodayLine person={today.people.find((person) => person.memberId === id) ?? null} />;
}

/** The tab bar's shape while the person loads: four 44px cells, as `PersonTabs` draws them. */
function TabsSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="loading-person-tabs"
      className="bg-muted mb-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,4.5rem),1fr))] gap-1 rounded-lg p-1 md:inline-grid md:w-[32rem]"
    >
      {[0, 1, 2, 3].map((cell) => (
        <div key={cell} className="flex min-h-11 items-center justify-center">
          <Skeleton className="h-3.5 w-14" />
        </div>
      ))}
    </div>
  );
}
