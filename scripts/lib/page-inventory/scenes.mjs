// Page inventory: the same pages on another day. One set of rows can't show everything: the Owner's
// Today lists five requests, the first kinds first, and an empty list only says so with no rows. Each
// scene is read on its own, after the others, and its pages stand in the inventory beside the rest
// ("/today (only tasks left)"). **Local stack only.**
import { clockOf, istDay } from "./stack.mjs";

/** @typedef {import("./studio.mjs").Studio} Studio */

/**
 * @type {Record<string, {
 *   pages: RegExp, roles: readonly string[], before?: true,
 *   change?: (studio: Studio) => Promise<unknown>,
 * }>} in this order; `before`: read before any row is made
 */
export const SCENES = {
  // The question every Admin and Crew member meets first.
  "before the day starts": {
    before: true,
    pages: /^\/(today|my-day)$/,
    roles: ["admin", "staff"],
  },
  // The seed's people and nothing else: what a page says when it has nothing to show. Settings and Me
  // are the same with and without rows.
  "nothing there yet": {
    before: true,
    pages: /^(?!\/(settings|me)\b)[^:]*(:lastMonth|:yesterday)?$/,
    roles: ["owner", "admin", "staff"],
    change: ({ db, people }) =>
      Promise.all(
        [people.admin, people.staff].map((who) => db.rpc(who, "attendance_start_day", {})),
      ),
  },
  "first requests decided": {
    pages: /^\/(today|approvals)$/,
    roles: ["owner"],
    // One earlier day, a split leave day, a change, extra work and a claim are left.
    change: async ({ db, orgId, ids, everyone }) => {
      const { iso } = clockOf(istDay());
      const by = { decided_by: ids.owner, decided_at: iso(-5) };
      await db.update(
        `early_leave_requests?org_id=eq.${orgId}&state=in.(waiting,left_unanswered)`,
        {
          state: "approved",
          ...by,
        },
      );
      const [earlier] = await db.select(
        `attendance_days?member_id=eq.${ids.staff}&state=eq.pending_review&is_day_off=is.false&work_date=lt.${istDay()}&select=id&limit=1`,
      );
      await db.update(
        `attendance_days?member_id=${everyone}&state=eq.pending_review${earlier ? `&id=neq.${earlier.id}` : ""}`,
        { state: "approved", final_status: "present", ...by },
      );
      await db.update(
        `leave_requests?member_id=${everyone}&state=eq.submitted&pair_id=is.null&supersedes_id=is.null`,
        {
          state: "approved",
          ...by,
        },
      );
      await db.update(
        `leave_requests?member_id=${everyone}&state=eq.submitted&requests_cancellation=is.true`,
        {
          state: "approved",
          ...by,
        },
      );
      await db.update(`extra_work_notes?member_id=${everyone}&state=eq.submitted&kind=eq.day_off`, {
        state: "reviewed",
        decision: "granted",
        ...by,
      });
      await db.update(
        `expense_claims?member_id=${everyone}&state=eq.submitted&member_id=neq.${ids.staff}`,
        {
          state: "approved",
          ...by,
        },
      );
    },
  },
  "only tasks left": {
    pages: /^\/(today|approvals)$/,
    roles: ["owner"],
    // Two tasks to approve and the Owner's own task due today are left.
    change: async ({ db, ids, everyone }) => {
      const { iso } = clockOf(istDay());
      const by = { decided_by: ids.owner, decided_at: iso(-2) };
      await db.update(`attendance_days?member_id=${everyone}&state=eq.pending_review`, {
        state: "approved",
        final_status: "present",
        ...by,
      });
      await db.update(`leave_requests?member_id=${everyone}&state=eq.submitted`, {
        state: "approved",
        ...by,
      });
      await db.update(`extra_work_notes?member_id=${everyone}&state=eq.submitted`, {
        state: "reviewed",
        decision: "granted",
        ...by,
      });
      await db.update(`expense_claims?member_id=${everyone}&state=eq.submitted`, {
        state: "approved",
        ...by,
      });
    },
  },
  // Everything is done but a suggestion: a list with nothing in it beside one that has something.
  "only a suggestion left": {
    pages: /^\/(today|my-day|tasks|approvals|calendar)$/,
    roles: ["owner", "admin", "staff"],
    change: async ({ db, orgId, ids, people }) => {
      const { iso } = clockOf(istDay());
      await db.rpc(people.admin, "task_resume", { task_id: ids.taskHeld });
      await db.update(`tasks?org_id=eq.${orgId}&state=not.in.(completed,cancelled)`, {
        state: "cancelled",
        cancelled_at: iso(-1),
        cancelled_reason: "Done by the client",
      });
    },
  },
};
