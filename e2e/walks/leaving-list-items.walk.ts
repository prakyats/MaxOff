import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { makeGone, makePeople } from "./leaving-list-people";
import { HOME } from "./role";

/** Makes "Walk Leaver …" with three tasks and "Walk … · Banner", whose lead has left, for the Owner's own walk; run it as `owner`. */
test("the Owner's test people are there", async ({ page }, info) => {
  await page.goto(HOME);
  await hydrated(page);
  const mark = info.project.name.startsWith("phone") ? "phone" : "laptop";
  const api = await asMember(page);
  const made = await makePeople(api, mark);
  expect(made.tasks).toHaveLength(3);
  expect(await makeGone(api, mark)).toBeTruthy();
});
