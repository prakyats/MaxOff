import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME } from "./role";
import { makeRepairs, openTask, startForThem, TASKS } from "./v501";

/** Makes what the walk of v5.0.1 needs on staging: run it as `owner`, then as `staff`. */
test("the walk's people, clients and tasks are there", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  if (process.env.WALK_ROLE === "staff") {
    await startForThem(api);
    expect((await openTask(api, TASKS.hand))?.state).toBe("in_progress");
    return;
  }
  const link = await makeRepairs(api);
  expect(await openTask(api, TASKS.files)).toBeTruthy();
  process.stdout.write(`walk [made] a task type without files is there: ${link}\n`);
});
