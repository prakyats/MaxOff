import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import {
  ADMIN_CLAIM,
  ADMIN_LEAVE,
  APPROVED_LEAVE,
  claimOf,
  creditOf,
  eveningOf,
  leaveOf,
  PAID_CLAIM,
  REJECTED_CLAIM,
  STILL_WAITING,
  TO_BE_PAID,
  WAITING_CLAIM,
  WAITING_LEAVE,
  type WalkRow,
  WITHDRAWN_CLAIM,
  WITHDRAWN_LEAVE,
} from "./calm-attendance-items";
import { HOME, justLooking } from "./role";

/**
 * Takes back what `calm-attendance-items.walk.ts` made, once the walk is over: run it as `staff` and as
 * `admin` (what still waits is withdrawn), then as `owner` (the approved leave is cancelled with a reason,
 * the comp leave revoked, the approved claim marked paid). A round that stopped half way is taken back too:
 * whatever of ours still waits is withdrawn, and an evening nobody answered is answered. Through the member's own session, so the app's
 * own rules decide; nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const WHY = "The walk of Attendance, Claims and Alerts is done";

test("what the walk made is taken back", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const each = async (path: string, act: (id: string) => Promise<unknown>) => {
    for (const { id } of await api<WalkRow[]>(path)) await act(id);
    return path;
  };

  if (ROLE !== "owner") {
    const [asked, claimed] =
      ROLE === "staff"
        ? [
            [WAITING_LEAVE, APPROVED_LEAVE, WITHDRAWN_LEAVE],
            [WAITING_CLAIM, TO_BE_PAID, REJECTED_CLAIM, PAID_CLAIM, WITHDRAWN_CLAIM],
          ]
        : [[ADMIN_LEAVE], [ADMIN_CLAIM]];
    for (const reason of asked) {
      const leave = await each(leaveOf(reason, "&state=eq.submitted"), (id) =>
        api("rpc/leave_withdraw", { request_id: id }),
      );
      expect(await api<WalkRow[]>(leave)).toEqual([]);
    }
    for (const note of claimed) {
      const claim = await each(claimOf(note, "&state=eq.submitted"), (id) =>
        api("rpc/expense_claim_withdraw", { claim_id: id }),
      );
      expect(await api<WalkRow[]>(claim)).toEqual([]);
    }
    return;
  }

  // Decided on the walk, or not: what is left approved goes the same way.
  for (const reason of [APPROVED_LEAVE, WAITING_LEAVE, ADMIN_LEAVE]) {
    await each(leaveOf(reason, "&state=eq.approved"), (id) =>
      api("rpc/leave_owner_cancel", { request_id: id, reason: WHY }),
    );
  }
  for (const { id, state } of await api<WalkRow[]>(eveningOf())) {
    if (state === "submitted") {
      await api("rpc/extra_work_note_decide", {
        note_id: id,
        decision: "no_comp_leave",
        note: WHY,
      });
    }
    for (const credit of await api<{ id: string; revoked_at: string | null }[]>(creditOf(id))) {
      if (credit.revoked_at === null) {
        await api("rpc/comp_leave_revoke", { credit_id: credit.id, reason: WHY });
      }
    }
  }
  for (const note of [TO_BE_PAID, WAITING_CLAIM, PAID_CLAIM, ADMIN_CLAIM]) {
    await each(claimOf(note, "&state=eq.approved"), (id) =>
      api("rpc/expense_claim_mark_paid", { claim_id: id }),
    );
  }
  expect(await api<WalkRow[]>(leaveOf(APPROVED_LEAVE, "&state=eq.approved"))).toEqual([]);
  // The Owner sees everyone's: nothing of the walk, whoever asked, stays in Approvals.
  for (const waiting of STILL_WAITING) expect(await api<WalkRow[]>(waiting)).toEqual([]);
});
