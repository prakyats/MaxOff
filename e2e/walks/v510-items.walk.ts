import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { noteEvening, PERSON, practice } from "./v510";

/**
 * What the owner's own walk of v5.1.0 needs on staging: the practice person with one day of comp leave until this month's
 * end, and one evening of overtime waiting in Approvals. Run it as `owner`, after `v510`; `v510-clear` takes it away.
 */
test("the practice person has a day and a waiting note", async ({ page, browser }, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const crew = await practice(page, browser);
  // Without a date: this month's end.
  await crew.owner("rpc/comp_leave_grant", { member_id: crew.id, days: 1 });
  expect(await noteEvening(crew.api, "Late colour pass"), "a day without a note").toBe(true);
  await crew.close();
  process.stdout.write(
    `walk [made] ${PERSON.name}: 1 day until this month's end, one note waiting\n`,
  );
});
