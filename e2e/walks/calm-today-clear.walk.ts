import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HANDED_IN, SHOOT, taskPath, type WalkTask } from "./calm-today-items";
import { HOME, justLooking } from "./role";

/**
 * Takes away what `calm-today-items.walk.ts` made, once the Owner has walked the calm Today: run it as
 * `admin` (the shoot) and as `owner` (the task handed in, unless it was approved on the walk: then it is
 * done). Each is cancelled with a reason through the member's own session, so the app's own rules decide
 * and nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const WHY = "The walk of the calm Today is done";

test("the walk's own tasks are taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  test.skip(ROLE === "staff", "the Crew member made nothing");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const path = taskPath(ROLE === "admin" ? SHOOT : HANDED_IN);
  for (const { id } of await api<WalkTask[]>(path)) {
    await api("rpc/task_cancel", { task_id: id, reason: WHY });
  }
  expect(await api<WalkTask[]>(path)).toEqual([]);
});
