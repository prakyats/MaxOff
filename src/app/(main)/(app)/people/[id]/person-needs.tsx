import { ChevronRightIcon } from "lucide-react";

import { formatIST, istDayStart } from "@/core/time";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import {
  LineBar,
  PLAIN_ROW,
  PlainGroup,
  PlainGroupSkeleton,
  WaitingSign,
} from "@/core/ui/composites/plain-list";
import { ViewLink } from "@/core/ui/composites/view-link";
import {
  type CompBalance,
  compBalanceWords,
  daysLabel,
  pendingLeaveTitle,
  type PersonWaiting,
  shortDates,
} from "@/modules/leave";

const CELLS = "flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5";
const WHAT = "min-w-24 font-medium";
/** One line on a laptop; on a phone one fact under the other. */
const LINE =
  "text-muted-foreground flex flex-col gap-y-1 text-sm md:flex-row md:flex-wrap md:gap-x-6";

/**
 * What needs the Owner about this person, first on their page (PP-person-3; his order of 22 Oct 2026; lines
 * since 23 Dec 2026): the days and the leave that wait, of any month, as many as Approvals has for them, a line
 * each in its words, opening the tab where Approve is; then their leave this month and the comp leave they have, on one quiet line. Nothing
 * waits: only that line. View links: the tabs replace the address, so one back still returns to where he
 * came from (§14.2 d).
 */
export function PersonNeeds({
  memberId,
  waiting,
  leaveDays,
  comp,
  today,
}: {
  memberId: string;
  waiting: PersonWaiting;
  /** This month's leave as the Month tab counts it, a half day as ½. */
  leaveDays: number;
  comp: CompBalance;
  /** The IST date. */
  today: string;
}) {
  const { days, leave } = waiting;
  const [first] = days;
  return (
    <section aria-label="Summary" data-slot="person-summary" className="flex flex-col gap-4">
      {days.length + leave.length > 0 ? (
        <PlainGroup id="person-needs-you" title="Needs you">
          {first ? (
            <Need
              // The month the oldest of them is in.
              href={`/people/${memberId}/attendance${first.slice(0, 7) === today.slice(0, 7) ? "" : `?month=${first.slice(0, 7)}`}`}
              what="Attendance"
              fact={days.length === 1 ? dayName(first, today) : `${days.length} days`}
            />
          ) : null}
          {leave.map((request) => (
            <Need
              key={request.id}
              href={`/people/${memberId}/leave`}
              what="Leave"
              // The line says "Leave" already.
              fact={`${shortDates(request.startDate, request.endDate)} · ${pendingLeaveTitle(request).replace(/^Leave · /, "")}`}
            />
          ))}
        </PlainGroup>
      ) : null}
      <dl data-slot="person-leave" className={LINE}>
        <LeaveFact label={`Leave in ${formatIST(istDayStart(today), "MMMM")}`}>
          {daysLabel(leaveDays)}
        </LeaveFact>
        <LeaveFact label="Comp leave">{compBalanceWords(comp)}</LeaveFact>
      </dl>
    </section>
  );
}

/** "Today", or "Fri 18 Dec". */
function dayName(date: string, today: string): string {
  return date === today ? "Today" : formatIST(istDayStart(date), "EEE d MMM");
}

function Need({ href, what, fact }: { href: string; what: string; fact: string }) {
  return (
    <li>
      <ViewLink
        href={href}
        scroll={false}
        data-slot="person-need"
        className="active:bg-muted/60 hover:bg-muted/40 focus-visible:ring-ring block outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        {/* The row is its own element: a view link lays out its words, not its box. */}
        <span className={PLAIN_ROW}>
          <span className={CELLS}>
            <span className={WHAT}>{what}</span>
            <span className="text-muted-foreground">
              <KeepTogether text={fact} />
            </span>
          </span>
          <WaitingSign />
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </span>
      </ViewLink>
    </li>
  );
}

function LeaveFact({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-x-1">
      <dt>{label}:</dt>
      <dd className="text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

/** The same while the page loads: one waiting line, as most have, and the quiet line under it. */
export function PersonNeedsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      <PlainGroupSkeleton rows={1} title="w-20">
        <span className={CELLS}>
          <LineBar width="w-20" className="min-w-24" />
          <LineBar width="w-14" />
        </span>
      </PlainGroupSkeleton>
      <div className={LINE}>
        <LineBar width="w-48" />
        <LineBar width="w-54" />
      </div>
    </div>
  );
}
