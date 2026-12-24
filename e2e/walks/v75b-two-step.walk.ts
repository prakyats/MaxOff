import { test } from "@playwright/test";

import { fromOffToOff } from "./v75b-two-step";

/** v75b.walk.ts's two-step test alone, on the phone: staging is the team's, so a repeat takes no more than it must. */
test("two-step sign-in, from off to off, on a phone", async ({ page, browser }, info) => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "the switch is the Owner's");
  test.skip(!info.project.name.startsWith("phone"), "the laptop's passed");
  await fromOffToOff({ page, browser }, info);
});
