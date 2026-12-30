import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { CREW, FREELANCER, is, type Row, settle, TITLE } from "./v511-taps";

/** Takes back what a measuring walk left when its time ran out. Run it as `owner`; it says what it found. */
test("nothing of the measuring walk is left", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "settled once");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const owner = await asMember(page);
  const left = async () => {
    const tasks = await owner<Row[]>(
      `tasks?title=like.${encodeURIComponent(`${TITLE} *`)}&state=not.in.(completed,cancelled)&select=id`,
    );
    const people: string[] = [];
    for (const [name, by] of [
      [CREW.name, is("email", CREW.email)],
      [FREELANCER, is("full_name", FREELANCER)],
    ] as const)
      if ((await owner<Row[]>(`members?${by}&select=id,status`))[0]?.status === "active")
        people.push(name);
    return `${tasks.length} open tasks, active: ${people.join(" and ") || "nobody"}`;
  };
  process.stdout.write(`walk [found] ${await left()}\n`);
  await settle(owner);
  expect(await left()).toBe("0 open tasks, active: nobody");
});
