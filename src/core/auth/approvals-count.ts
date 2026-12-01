import { can } from "@/core/permissions";

import type { SessionBundle } from "./session-bundle";

/**
 * v3.1/v3.2 one truth (spec §A: "the count is the SAME number on the heading, the tab badge and the
 * Approvals page"): what waits for the viewer's decision, from the shell's one read
 * (`session_bundle()`). The Approvals tab badge and the Owner's Today "Needs you" heading both read
 * this function, so they cannot differ. The role picks which counts are added up: the attendance,
 * leave, extra work, early-leave and (with `expenses.decide`) expense-claim waits for whoever decides
 * attendance, plus the tasks at the step the viewer decides.
 */
export function approvalsWaiting(
  role: Parameters<typeof can>[0],
  bundle: Pick<SessionBundle, "tasks" | "pending">,
): number {
  const toDecide = can(role, "tasks.work") ? bundle.tasks.toDecide : 0;
  if (!can(role, "attendance.decide")) return toDecide;
  const { days, requests, notes, claims, earlyLeaves } = bundle.pending;
  const claimsToDecide = can(role, "expenses.decide") ? (claims ?? 0) : 0;
  return (days ?? 0) + (requests ?? 0) + (notes ?? 0) + claimsToDecide + earlyLeaves + toDecide;
}
