import { test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { dayOf, make, PEOPLE, type Who } from "./v513";

/** What the owner's own walk of v5.1.3 needs on staging. Run it as `owner`, after `v513`; `v513-clear` takes it away. */
test("the practice people have their days and their asks", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once");
  test.setTimeout(180_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  await make(await asMember(page));
  for (const who of Object.keys(PEOPLE) as Who[])
    process.stdout.write(`walk [made] ${PEOPLE[who]}: ${dayOf(who)}\n`);
});
