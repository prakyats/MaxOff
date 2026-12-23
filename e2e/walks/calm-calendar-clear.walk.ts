import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { type Leave, leavePath, MEETING, SHOOT } from "./calm-calendar-items";
import { taskPath, type WalkTask } from "./calm-today-items";
import { HOME } from "./role";

/**
 * Takes away what `calm-calendar-items.walk.ts` made, once the Owner has walked the calm Calendar: a run each as
 * `admin`, `owner` and `staff`. The tasks are cancelled with a reason and the request withdrawn, through the
 * member's own session, so the app's own rules decide and nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test("the walk's own things are taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  if (ROLE === "staff") {
    for (const { id } of await api<Leave[]>(leavePath)) {
      await api("rpc/leave_withdraw", { request_id: id });
    }
    expect(await api(leavePath)).toEqual([]);
    return;
  }
  const path = taskPath(ROLE === "admin" ? SHOOT : MEETING);
  for (const { id } of await api<WalkTask[]>(path)) {
    await api("rpc/task_cancel", { task_id: id, reason: "The walk of the calm Calendar is done" });
  }
  expect(await api(path)).toEqual([]);
});
