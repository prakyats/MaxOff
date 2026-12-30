import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { personId, settle } from "./v510";

/** Takes back what the walk of v5.1.0 left and switches its practice person off. Run it as `owner`; a second run finds nothing. */
test("the walk's person has nothing left and is switched off", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const owner = await asMember(page);
  const id = await personId(owner);
  test.skip(!id, "the walk has not been here");
  await settle(owner, id!);
  const status = async () =>
    (await owner<{ status: string }[]>(`members?id=eq.${id}&select=status`))[0]?.status;
  if ((await status()) === "active")
    await owner("rpc/member_deactivate", { member_id: id, reason: "The walk is over" });
  expect(await status()).toBe("deactivated");
});
