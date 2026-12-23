import { expect } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { test } from "./as-role";
import { cancelOpen, openTasks } from "./owner-uploads";
import { MARK } from "./pasted-links";
import { isPhone } from "./task-steps";

/**
 * Takes away what `pasted-links-items.walk.ts` made, once "Paste a Drive link" is walked: only what is named
 * "WALK Links · …" and still open, cancelled with a reason through the Owner's own session. Nothing is deleted.
 */
test.use({ role: "owner" });

test("what the walk of the pasted links used is taken away", async ({ page }, info) => {
  test.skip(isPhone(info), "cleared once");
  await page.goto("/today");
  await hydrated(page);
  const api = await asMember(page);
  const gone = await cancelOpen(api, "The walk of the pasted links is done.", MARK);
  process.stdout.write(`taken away: ${gone.join("; ") || "nothing was left"}\n`);
  expect(await openTasks(api, MARK)).toEqual([]);
});
