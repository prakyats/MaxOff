import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { REASON, SHOOT, waitingLeave } from "./calm-today-items";
import { HOME, justLooking } from "./role";

/**
 * Takes away what `calm-today-items.walk.ts` made, once the Owner has walked the calm Today: run it as
 * `admin` (the shoot is cancelled, with a reason), as `staff` (the leave request is withdrawn) and as `owner`
 * (the same leave cancelled, when it was approved on the walk). Through each member's own session, so
 * the app's own rules decide and nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const WHY = "The walk of the calm Today is done";

test("the walk's own shoot and leave are taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  type Row = { id: string };
  if (ROLE === "admin") {
    const open = () =>
      api<Row[]>(
        `tasks?title=eq.${encodeURIComponent(SHOOT)}&state=not.in.(completed,cancelled)&select=id`,
      );
    for (const { id } of await open()) {
      await api("rpc/task_cancel", { task_id: id, reason: WHY });
    }
    expect(await open()).toEqual([]);
  }
  if (ROLE === "staff") {
    const leave = await waitingLeave(api);
    if (leave) await api("rpc/leave_withdraw", { request_id: leave.id });
    expect(await waitingLeave(api)).toBeUndefined();
  }
  if (ROLE === "owner") {
    const approved = () =>
      api<Row[]>(
        `leave_requests?reason=eq.${encodeURIComponent(REASON)}&state=eq.approved&select=id`,
      );
    for (const { id } of await approved()) {
      await api("rpc/leave_owner_cancel", { request_id: id, reason: WHY });
    }
    expect(await approved()).toEqual([]);
  }
});
