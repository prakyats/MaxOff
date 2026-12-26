import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { makePeople } from "./leaving-list-people";
import { HOME } from "./role";

/** Makes "Walk Leaver laptop" and "Walk Leaver phone" for the Owner's own walk; run it as `owner`. */
test("the Owner's test people are there", async ({ page }, info) => {
  await page.goto(HOME);
  await hydrated(page);
  const mark = info.project.name.startsWith("phone") ? "phone" : "laptop";
  const made = await makePeople(await asMember(page), mark);
  expect(made.tasks).toHaveLength(3);
});
