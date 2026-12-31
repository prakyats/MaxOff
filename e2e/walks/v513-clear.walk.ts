import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { clear } from "./v513";

/** Settles what the walk of v5.1.3 left and switches its people off. Run it as `owner`; a second run finds nothing. */
test("the walk's people have nothing left and are switched off", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const owner = await asMember(page);
  process.stdout.write(`walk [cleared] ${await clear(owner)} of the walk's people were active\n`);
  expect(await clear(owner)).toBe(0);
});
