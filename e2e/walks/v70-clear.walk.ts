import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";

/**
 * Takes away the tasks a red run of `v70.walk.ts` left behind (a green run cancels its own): run it as
 * `owner`. Only what is named "WALK v7.0 · …". Each is cancelled with a reason through the Owner's own
 * session, so the app's own rules decide and nothing is deleted. A second run finds nothing to do.
 */
const WHY = "The walk of v7.0 is done";
const LEFT = `tasks?title=like.${encodeURIComponent("WALK v7.0 · *")}&state=not.in.(completed,cancelled)&select=id,state,title`;

type Left = { id: string; state: string; title: string };

test("the tasks the walk of v7.0 left are cancelled", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "cleared as the Owner");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const said: string[] = [];
  for (const { id, state, title } of await api<Left[]>(LEFT)) {
    await api("rpc/task_cancel", { task_id: id, reason: WHY });
    said.push(`"${title}" (${state})`);
  }
  process.stdout.write(`cancelled: ${said.join("; ") || "nothing was left"}\n`);
  expect(await api<Left[]>(LEFT)).toEqual([]);
});
