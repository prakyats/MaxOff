import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { OPEN, type WalkLeave, type WalkRow, type WalkTask } from "./calm-approvals-items";
import { HOME, justLooking } from "./role";

/**
 * Takes away what `calm-approvals-items.walk.ts` made, once the Owner has walked the calm Approvals: run it
 * as `owner`. Only what is named "WALK appr": tasks and approved leave are cancelled with a reason, what
 * still waits is refused with it (an overtime note gets no comp leave), all through the Owner's own session,
 * so the app's own rules decide and nothing is deleted. What the walk decided stays as it is, and a second
 * run finds nothing to do.
 */
const WHY = "The walk of the calm Approvals is done";

test("what the Owner's walk used is taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "cleared as the Owner");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const said: string[] = [];
  const each = async <T extends { state: string }>(
    what: string,
    path: string,
    take: (row: T) => Promise<unknown>,
  ) => {
    const rows = await api<T[]>(path);
    for (const row of rows) await take(row);
    if (rows.length > 0) said.push(`${what}: ${rows.map((row) => row.state).join(", ")}`);
  };
  await each<WalkTask>("tasks", OPEN.tasks, ({ id }) =>
    api("rpc/task_cancel", { task_id: id, reason: WHY }),
  );
  await each<WalkLeave>("leave", OPEN.leave, ({ id, state }) =>
    state === "approved"
      ? api("rpc/leave_owner_cancel", { request_id: id, reason: WHY })
      : api("rpc/leave_decide", { request_id: id, decision: "reject", reason: WHY }),
  );
  await each<WalkRow>("expenses", OPEN.claims, ({ id }) =>
    api("rpc/expense_claim_decide", { claim_id: id, decision: "reject", reason: WHY }),
  );
  await each<WalkRow>("extra work", OPEN.notes, ({ id }) =>
    api("rpc/extra_work_note_decide", { note_id: id, decision: "no_comp_leave" }),
  );
  process.stdout.write(`taken away: ${said.join("; ") || "nothing was left"}\n`);
  for (const path of Object.values(OPEN)) expect(await api<unknown[]>(path)).toEqual([]);
});
