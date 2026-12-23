import { expect } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { test } from "./as-role";
import { cancelOpen, openTasks } from "./owner-uploads";
import { isPhone } from "./task-steps";

/**
 * Takes away what `owner-uploads-items.walk.ts` made, once the Owner has walked the Uploads release: only
 * what is named "WALK Uploads · …" and still open, cancelled with a reason through the Owner's own session.
 * Nothing is deleted, and a second run finds nothing to do.
 */
test.use({ role: "owner" });

test("what the Owner's walk used is taken away", async ({ page }, info) => {
  test.skip(isPhone(info), "cleared once");
  await page.goto("/today");
  await hydrated(page);
  const api = await asMember(page);
  const gone = await cancelOpen(api, "The walk of the Uploads release is done.");
  process.stdout.write(`taken away: ${gone.join("; ") || "nothing was left"}\n`);
  expect(await openTasks(api)).toEqual([]);
});
