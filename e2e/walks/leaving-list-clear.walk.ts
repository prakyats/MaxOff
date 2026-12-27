import { test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { settlePeople } from "./leaving-list-people";
import { HOME } from "./role";

/** Settles what the walk of "When somebody leaves" made; a second run finds nothing. Run it as `owner`. */
test("the walk's people and tasks are settled", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  for (const mark of ["laptop", "phone", "script-laptop", "script-phone"]) {
    await settlePeople(api, mark);
  }
});
