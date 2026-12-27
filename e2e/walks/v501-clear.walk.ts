import { test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME } from "./role";
import { settleRepairs } from "./v501";

/** Settles what the walk of v5.0.1 made; a second run finds nothing. Run it as `owner`. */
test("the walk's people, clients and tasks are settled", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  await settleRepairs(await asMember(page));
});
