import type { ReactNode } from "react";

import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TabPages } from "@/core/ui/motion/after-first";
import { type CompBalance, readOwnCompLeave } from "@/modules/leave";
import { RequestLeaveButton } from "@/modules/leave/components/request-leave-button";

import { LEAVE_TABS, LeaveTabs } from "../leave-tabs";

const NO_COMP_BALANCE: CompBalance = { availableDays: 0, useBy: null };

const HELP = "Request leave, change or cancel it, and see how each day was recorded.";

/**
 * The member's own attendance and leave (task 2.3, WORKFLOWS §1/§2): two views since 5B
 * (decision 2), `/leave` (requests) and `/leave/attendance` (the month's days), under one header
 * and tab bar; extra work and expenses are their own page (`(work)`, decision 3). The Crew's
 * "Leave" tab and sidebar entry (decisions 1 and 5); for an Admin, a row on Me and the attendance
 * strip lead here (decision 7: their navigation is unchanged).
 *
 * Two routes rather than one with `?tab=`, so each view has its own `loading.tsx` that traces
 * it (ARCHITECTURE §14.1); the tabs still switch with `replace` (§14.2 d). This layout awaits
 * nothing but the viewer (already read for the shell), so the header and tabs paint at once and
 * stay put while a view loads: the comp leave balance the leave form needs (3b.2) is handed to
 * the button **as a promise**, read only when the dialog opens. Each page checks
 * `attendance.self` itself.
 */
export default async function LeaveLayout({ children }: { children: ReactNode }) {
  // Started with the session read (ARCHITECTURE §19), used only for someone who marks attendance.
  // The balance and the dates are one read (v2.0 X3, `own_comp_leave()`), shared with the page.
  const ownBalance = readOwnCompLeave();
  ownBalance.catch(() => undefined);
  // The Owner (no `attendance.self`) never opens these routes, so the promise is only made for
  // someone who marks attendance; a failed read is caught here, so it is never an unobserved
  // rejection, and the form then offers no comp leave (the database is the rule either way).
  // The working days the form may offer for comp leave come with it (3b review); without them
  // the form falls back to a plain date field.
  // Never waited for here: the header and the tabs stand with the tap.
  const balance = getCurrentMember()
    .then(async (viewer): Promise<CompBalance> => {
      if (!viewer || !can(viewer.role, "attendance.self")) return NO_COMP_BALANCE;
      const { balance: own, dates } = await ownBalance;
      return dates ? { ...own, dates } : own;
    })
    .catch(() => NO_COMP_BALANCE);
  return (
    <>
      {/* No sentence under the title (owner 23 Dec 2026): Help says it, and a phone's ⓘ. */}
      <PageHeader
        title="Attendance"
        help={HELP}
        actions={<RequestLeaveButton today={todayIST()} balance={balance} />}
      />
      <LeaveTabs tabs={LEAVE_TABS} label="Attendance" />
      <TabPages>{children}</TabPages>
    </>
  );
}
