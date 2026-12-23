import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";

/**
 * Takes away what `v4102-items.walk.ts` made, once the Owner has walked v4.10.2: run it as `owner`.
 * Only what is named "WALK v4102": its tasks, its project and its days of leave. Each is cancelled with a
 * reason through the Owner's own session, so the app's own rules decide and nothing is deleted. What is
 * over already (a task approved on the walk) stays as it is, and a second run finds nothing to do.
 */
const MARK = "WALK v4102";
const WHY = "The walk of v4.10.2 is done";
const like = `like.${encodeURIComponent(`${MARK}*`)}`;

type Left = { id: string; state: string; what: string };

test("what the Owner's walk used is taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "cleared as the Owner");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const tasks = () =>
    api<Left[]>(
      `tasks?title=${like}&state=not.in.(completed,cancelled)&select=id,state,what:title`,
    );
  const projects = () =>
    api<Left[]>(`projects?name=${like}&state=in.(open,in_progress)&select=id,state,what:name`);
  const leave = () =>
    api<Left[]>(
      `leave_requests?reason=${like}&state=in.(submitted,approved)&select=id,state,what:start_date`,
    );

  const said: string[] = [];
  for (const { id, state, what } of await tasks()) {
    await api("rpc/task_cancel", { task_id: id, reason: WHY });
    said.push(`task "${what}" (${state})`);
  }
  for (const { id, state, what } of await projects()) {
    await api("rpc/project_cancel", { project_id: id, reason: WHY });
    said.push(`project "${what}" (${state})`);
  }
  for (const { id, state, what } of await leave()) {
    if (state === "approved") await api("rpc/leave_owner_cancel", { request_id: id, reason: WHY });
    else await api("rpc/leave_decide", { request_id: id, decision: "reject", reason: WHY });
    said.push(`leave ${what} (${state})`);
  }
  process.stdout.write(`taken away: ${said.join("; ") || "nothing was left"}\n`);
  expect([...(await tasks()), ...(await projects()), ...(await leave())]).toEqual([]);
});
