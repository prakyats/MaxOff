import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { crewMember, plansAhead, waitingLates } from "./v72-items";

/**
 * Settles what `v72-items.walk.ts` made, once the walk is over: run it as `owner`. The days the Crew member
 * is still asked to stay are taken back, and the Admin's walk days are approved as they stand. Only the
 * walk's own days (by their reason); nothing is deleted, and a second run finds nothing to do.
 */
test("what the walk of v7.2 made is settled", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "settled as the Owner");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const crew = await crewMember(api);
  for (const { id } of await plansAhead(api, crew)) {
    await api("rpc/attendance_stay_plan_clear", { plan_id: id });
  }
  for (const { id } of await waitingLates(api)) {
    await api("rpc/attendance_decide", { day_id: id, decision: "approve" });
  }
  expect(await plansAhead(api, crew)).toEqual([]);
  expect(await waitingLates(api)).toEqual([]);
});
