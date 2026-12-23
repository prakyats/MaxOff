import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { CAPTIONS, FILM, ideaPath, PHOTOS, PLAN } from "./calm-tasks-items";
import { taskPath, type WalkTask } from "./calm-today-items";
import { HOME } from "./role";

/**
 * Takes away what `calm-tasks-items.walk.ts` made, once the Owner has walked the calm Tasks: run it as
 * `admin`, `owner` and `staff`. Each task is cancelled with a reason and the suggestion withdrawn, through the
 * member's own session, so the app's own rules decide and nothing is deleted.
 */
const MINE = { owner: [CAPTIONS], admin: [FILM, PHOTOS, PLAN], staff: [] as string[] };
const ROLE = (process.env.WALK_ROLE ?? "owner") as keyof typeof MINE;

test("the walk's own tasks are taken away", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  for (const title of MINE[ROLE]) {
    for (const { id } of await api<WalkTask[]>(taskPath(title))) {
      await api("rpc/task_cancel", { task_id: id, reason: "The walk of the calm Tasks is done" });
    }
    expect(await api<WalkTask[]>(taskPath(title)), title).toEqual([]);
  }
  if (ROLE === "staff") {
    for (const { id } of await api<{ id: string }[]>(ideaPath)) {
      await api("rpc/task_request_withdraw", { request_id: id });
    }
    expect(await api(ideaPath)).toEqual([]);
  }
});
