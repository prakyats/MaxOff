import { expect } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { test } from "./as-role";
import { cancelOpen, openTasks } from "./owner-uploads";
import { HANDED_IN, makeTasks, MARK, RUN_BY_ADMIN } from "./pasted-links";
import { justLooking } from "./role";
import { crewMember, find, isPhone, press, status, step } from "./task-steps";

/**
 * Gets staging ready for the walk of "Paste a Drive link" (`pasted-links.ts` says what for): what an earlier
 * walk left open is cancelled, the two tasks are made, and the Crew member has noted and started theirs. Any
 * later run starts again from the beginning.
 */
test.describe.configure({ mode: "serial" });
test.beforeEach(({}, info) => {
  test.setTimeout(120_000);
  test.skip(isPhone(info), "made once, at the laptop width");
});

test.describe("the Owner", () => {
  test.use({ role: "owner" });
  test("cancels what an earlier walk left open", async ({ page }) => {
    await page.goto("/today");
    await hydrated(page);
    await cancelOpen(await asMember(page), "The walk starts again.", MARK);
  });
});

test.describe("the Admin", () => {
  test.use({ role: "admin" });
  test("makes the two tasks", async ({ page }) => {
    await page.goto("/today");
    await hydrated(page);
    await justLooking(page);
    const api = await asMember(page);
    const [me] = await api<{ id: string }[]>(
      "member_directory?role=eq.admin&status=eq.active&select=id&order=created_at&limit=1",
    );
    await makeTasks(api, await crewMember(), me!.id);
    const states = (await openTasks(api, MARK)).map(({ title, state }) => `${title}: ${state}`);
    expect(states.sort()).toEqual([`${HANDED_IN}: todo`, `${RUN_BY_ADMIN}: todo`]);
  });
});

test.describe("the Crew member", () => {
  test.use({ role: "staff" });
  test("has started the first", async ({ page }, info) => {
    expect(await find(page, info, HANDED_IN)).toBe(true);
    await press(info, step(page, "Task Noted"));
    await press(info, step(page, "Start work"));
    await expect(status(page)).toHaveText("In progress");
  });
});
