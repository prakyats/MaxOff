import { expect, type Page, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { justLooking } from "./role";

/**
 * After the walk of the calm People pages: the test Crew member takes back what still waits (`staff`), and the
 * Owner cancels the approved leave and the shoot (`owner`), each with a reason. Nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const like = encodeURIComponent("WALK people*");

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
}

test("what the walk made is taken back", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once, at the laptop width");
  await open(page, ROLE === "staff" ? "/leave" : "/today");
  const api = await asMember(page);
  const ids = (path: string) => api<{ id: string }[]>(`${path}&select=id`);
  if (ROLE === "staff") {
    const waiting = `leave_requests?reason=like.${like}&state=eq.submitted`;
    for (const { id } of await ids(waiting)) await api("rpc/leave_withdraw", { request_id: id });
    expect(await ids(waiting)).toEqual([]);
    return;
  }
  test.skip(ROLE !== "owner", "the Owner's and the Crew's");
  const reason = "The walk is over";
  const approved = `leave_requests?reason=like.${like}&state=eq.approved`;
  for (const { id } of await ids(approved)) {
    await api("rpc/leave_owner_cancel", { request_id: id, reason });
  }
  expect(await ids(approved)).toEqual([]);
  const tasks_ = `tasks?title=like.${like}&state=in.(todo,in_progress)`;
  for (const { id } of await ids(tasks_)) await api("rpc/task_cancel", { task_id: id, reason });
  expect(await ids(tasks_)).toEqual([]);
});
