import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { checkThenRead } from "@/core/lib/start-early";
import { withSessionUserId } from "@/core/auth/server";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import {
  LEAVE_PAGE_SIZE,
  LeaveBalanceStrip,
  leaveTakenThisMonth,
  listApprovedLeaveBetween,
  listOwnLeave,
  readOwnCompLeave,
} from "@/modules/leave";
import { OwnLeaveList } from "@/modules/leave/components/own-leave-list";

import { LeavePager } from "../../leave-nav";

/** The Owner has no day: an old link opens the Owner's own screen (v7.5 G5). */
const OWNER_INSTEAD = { owner: "/approvals" } as const;

export const metadata: Metadata = { title: "Attendance" };

/**
 * The member's own leave requests by their dates, 20 at a time (the layout holds the header and the
 * tabs): coming up, the nearest first, then past; all the withdrawn ones folded into every page's last line
 * (owner 23 Dec 2026). Only whoever marks attendance (`attendance.self`, Admins and Staff) opens it; the Owner's view of
 * people is 2.4. The pager appears only when there is more than one page. It leads with the balance
 * (PP-crew-1, V5b): the leave taken this month (the approved leave My Day reads,
 * `listApprovedLeaveBetween`) and the comp leave there is to take, with its use-by date (5B decision 2).
 * Both are this page's own reads, never the shared layout's.
 */
export default async function LeaveRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { page: requested } = await searchParams;
  const page =
    typeof requested === "string" && /^[1-9]\d{0,4}$/.test(requested) ? Number(requested) : 1;
  // The caller's own rows, so every read starts with the session read (§19).
  const today = todayIST();
  const [, [listing, balance, approved]] = await checkThenRead(
    requirePermission("attendance.self", OWNER_INSTEAD),
    Promise.all([
      listOwnLeave(page),
      // The layout's one comp-leave read (v2.0 X3, `own_comp_leave()`).
      readOwnCompLeave().then((own) => own.balance),
      withSessionUserId((id) => listApprovedLeaveBetween(id, `${today.slice(0, 7)}-01`, today)),
    ]),
  );
  const { requests, total } = listing;
  const pages = Math.max(1, Math.ceil(total / LEAVE_PAGE_SIZE));
  // A page that no longer exists (the list got shorter): the first one.
  if (page > pages) redirect("/leave");

  return (
    <>
      <LeaveBalanceStrip
        takenDays={leaveTakenThisMonth(approved, today)}
        comp={balance}
        today={today}
      />
      {pages > 1 ? (
        <LeavePager
          label={`Page ${page} of ${pages}`}
          previous={page > 1 ? (page === 2 ? "/leave" : `/leave?page=${page - 1}`) : null}
          next={page < pages ? `/leave?page=${page + 1}` : null}
          previousLabel="Previous page"
          nextLabel="Next page"
        />
      ) : null}
      {/* Every page starts anew: nothing opened or unfolded on another one. */}
      <OwnLeaveList key={page} requests={requests} today={today} />
    </>
  );
}
