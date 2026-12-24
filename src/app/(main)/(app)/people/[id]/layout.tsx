import { type ReactNode, Suspense } from "react";

import { getCurrentMember } from "@/core/auth/server";
import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { TabPages } from "@/core/ui/motion/after-first";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { addISTDays, todayIST } from "@/core/time";
import { RoleSwitch } from "@/core/ui/shell/viewer-role";
import {
  getTodayPeople,
  PersonTodayLine,
  PersonTodayLineSkeleton,
  stayDay,
  stayOnDays,
  stayWords,
} from "@/modules/attendance";
import { STATUS_LABELS } from "@/modules/team";
import { RecordReadReceipt } from "@/modules/notifications-center";

import { PersonHistoryButton } from "./person-history";
import { PersonTabs } from "./person-nav";
import { loadPerson, readStay, showsHistory } from "./person";
import { PersonMenuWithStay, StayLines } from "./person-stay";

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
 * It awaits only the route's id: who may open a person is decided by each part and page itself
 * (`loadPerson`: `team.view`), and what differs by role is the shell's to show (`RoleSwitch`). The header is drawn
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
  const { id } = await params;
  // The Owner's today line reads the board (`cache()`d): started with the header's reads.
  // So are the days they are asked to stay (v7.2): the ⋯ and the line under today share one read.
  const started = <T,>(
    permission: "attendance.view_all" | "attendance.decide",
    read: () => Promise<T>,
  ) =>
    startEarly(
      getCurrentMember().then((viewer) => (viewer && can(viewer.role, permission) ? read() : null)),
    );
  started("attendance.view_all", getTodayPeople);
  started("attendance.decide", () => readStay(id));
  return (
    <>
      <Suspense fallback={null}>
        <PersonReceipt id={id} />
      </Suspense>
      {/* FINAL 6 / PP-person-1: back · name · status chip (unless active), then the History clock (the Owner's:
          the audit log is his to read) and ⋯. The history is read only when it opens.
          The header itself, its back control and the bell are drawn at once and never swapped:
          only the parts that need the person stream in. A tap
          on back while the person loads (before hydration too) lands on the element that stays,
          so it is never lost to the swap (fix-stable-back, 26 Nov 2026). */}
      <DetailHeader
        title={
          <Suspense
            fallback={
              // As tall as the look's title: the buttons beside it no longer hide the difference.
              <div className="soft:h-(--title-line) flex items-center">
                <Skeleton className="h-5 w-40" />
              </div>
            }
          >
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
          <RoleSwitch
            variants={{
              owner: (
                <>
                  <PersonHistoryButton memberId={id} />
                  <Suspense fallback={<Skeleton aria-hidden className="size-11 rounded-lg" />}>
                    <PersonMenuFor id={id} />
                  </Suspense>
                </>
              ),
              admin: null,
            }}
          />
        }
        // Two header buttons (History and ⋯) beside the bell, as on the task page: at very large
        // text the bell wraps to a second row rather than pushing the bar past the screen's edge.
        className="flex-wrap"
      />
      <Suspense
        fallback={
          <RoleSwitch
            variants={{
              owner: (
                <>
                  <PersonTodayLineSkeleton />
                  <TabsSkeleton />
                </>
              ),
              admin: null,
            }}
          />
        }
      >
        <PersonViews id={id} />
      </Suspense>
      <TabPages>{children}</TabPages>
    </>
  );
}

/** Their alerts about the person count as read once they may open the page (`loadPerson`), never before. */
async function PersonReceipt({ id }: { id: string }) {
  await loadPerson(id);
  return <RecordReadReceipt entity="members" id={id} />;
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
  if (!can(viewer.role, "team.manage")) return null;
  const stay = staysHere(viewer, person) ? await readStay(id) : null;
  return (
    <PersonMenuWithStay
      member={person}
      viewerId={viewer.id}
      workEnd={stay?.workEnd ?? null}
      set={stayOnDays(stay?.plans ?? [])}
      tomorrow={addISTDays(todayIST(), 1)}
    />
  );
}

/** "Stay until" is the Owner's, for somebody active with a working day (`attendance.decide`). */
function staysHere(
  viewer: Parameters<typeof showsHistory>[0],
  person: Parameters<typeof showsHistory>[1],
): boolean {
  return (
    can(viewer.role, "attendance.decide") &&
    showsHistory(viewer, person) &&
    person.status === "active"
  );
}

/** The person's today line and tab bar (the Owner's, once the person has history to show). */
async function PersonViews({ id }: { id: string }) {
  const { viewer, person } = await loadPerson(id);
  if (!showsHistory(viewer, person)) return null;
  return (
    <>
      {/* Their today in one line above the tabs (6.2, Kickoff 6 decision 7): the Owner's only. */}
      {can(viewer.role, "attendance.view_all") ? <PersonToday id={person.id} /> : null}
      {staysHere(viewer, person) ? <PersonStay id={person.id} name={person.fullName} /> : null}
      <PersonTabs memberId={person.id} />
    </>
  );
}

/** The person's today, from the board's read (`getTodayPeople()`, `cache()`d per request). */
async function PersonToday({ id }: { id: string }) {
  const today = await getTodayPeople();
  return <PersonTodayLine person={today.people.find((person) => person.memberId === id) ?? null} />;
}

/** The days ahead they are asked to stay (v7.2): nothing at all when there are none. */
async function PersonStay({ id, name }: { id: string; name: string }) {
  const { plans, workEnd } = await readStay(id);
  const today = todayIST();
  // Today's own, once they have started, has no line, as before v7.2: the sheet alone says it.
  const lines = plans.flatMap((plan) =>
    plan.id === null
      ? []
      : {
          id: plan.id,
          day: stayDay(plan.workDate, today),
          words: stayWords(plan),
          workDate: plan.workDate,
        },
  );
  if (!workEnd || lines.length === 0) return null;
  return (
    <StayLines memberId={id} name={name} workEnd={workEnd} set={stayOnDays(plans)} lines={lines} />
  );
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
