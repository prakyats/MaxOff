import type { TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  hydrated,
  inviteFixturePerson,
  removeFixturePerson,
  serviceInsert,
  serviceSelect,
  storageStateFor,
} from "./helpers";
import { systemClock, todayIST } from "../src/core/time";

/**
 * v3.2 "Today" (owner-approved spec `docs/handoff/one-truth-spec.md` §A): the Owner's blocks in
 * order, the one count shared with the Approvals badge, and one budget of five rows with "+n more"
 * from the heading's own count (advisor review of #190, M3 and S6). The routine days' fold, its
 * sheet and the tap rules need set hours: `today-routine.spec.ts`, in the working-hours projects.
 * The Owner is shared by every project, so each project adds two people of its own with a day
 * waiting each; nothing here approves a day for good.
 */

const PASSWORD = "today-v32-local-password";
const who = (info: TestInfo, n: 1 | 2) => `today-v32-${n}-${info.project.name}@maxoff.local`;
const nameOf = (info: TestInfo, n: 1 | 2) =>
  `Routine ${n === 1 ? "Ana" : "Ben"} (${info.project.name})`;

/** Two people of this project, each with today's day waiting (Present, started an hour ago). */
async function routineDays(info: TestInfo): Promise<string[]> {
  const ids: string[] = [];
  for (const n of [1, 2] as const) {
    const person = await inviteFixturePerson(who(info, n), nameOf(info, n));
    await acceptFixtureInvite(person.id, who(info, n), PASSWORD);
    const day = await serviceInsert<{ id: string }>("attendance_days", {
      member_id: person.id,
      work_date: todayIST(),
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: systemClock().toISOString(),
      started_at: new Date(systemClock().getTime() - 60 * 60 * 1000).toISOString(),
      proposed_by_system: false,
    });
    ids.push(day.id);
  }
  return ids;
}

async function cleanUp(info: TestInfo) {
  for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
}

test.describe("v3.2 the Owner's Today", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  test.afterEach(async ({}, info) => {
    await cleanUp(info);
  });

  test("four blocks in order; Needs you's count is the Approvals badge's", async ({
    page,
  }, info) => {
    await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    const main = page.locator('[data-slot="owner-today"]');
    const order = await main
      .locator(
        '[data-slot="today-approvals"], [data-slot="today-attention"], [data-slot="today-attendance-card"]',
      )
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-slot")));
    expect(order[0]).toBe("today-approvals");
    expect(order.at(-1)).toBe("today-attendance-card");
    // The old sections are gone (nothing appears twice).
    for (const gone of ["today-my-tasks", "today-tasks", "today-client-work", "today-risks"]) {
      await expect(page.locator(`[data-slot="${gone}"]`)).toHaveCount(0);
    }
    // One count: the heading's number and the Approvals badge (capped at 99+).
    const heading = await page.locator('[data-slot="today-approvals"] h2').first().textContent();
    const count = Number(/·\s*(\d+)/.exec(heading ?? "")?.[1]);
    // The badge's shown number (its screen-reader words, "5 waiting", follow it).
    const badge = /^\s*(\d+\+?)/.exec(
      (await page
        .locator('[data-nav="approvals"] [data-slot="nav-badge"]:visible')
        .first()
        .textContent()) ?? "",
    )?.[1];
    expect(count).toBeGreaterThanOrEqual(2);
    expect(badge).toBe(count > 99 ? "99+" : String(count));
    // One budget of five rows for the whole block, the Owner's own tasks included (M3); "+n more ·
    // Approvals" is the heading's count less the items on screen, so they always agree (S6).
    const list = page.locator('[data-slot="today-approval-rows"]:visible');
    expect(await list.locator(":scope > li").count()).toBeLessThanOrEqual(5);
    const onScreen = Number(await list.getAttribute("data-shown-items"));
    const moreLink = page.locator('[data-slot="today-see-all-approvals"]:visible');
    const more =
      (await moreLink.count()) > 0
        ? Number(/^\+(\d+) more · Approvals/.exec(await moreLink.innerText())?.[1])
        : 0;
    expect(onScreen + more, "heading = items on screen + n more").toBe(count);
    // Attendance: "In" counts a started day waiting for the Owner; never "Waiting · Present".
    const card = page.locator('[data-slot="today-attendance-card"]');
    await expect(card.locator('[data-slot="today-count"][data-bucket="in"]')).toContainText("In");
    await expect(card.locator('[data-slot="today-in-awaiting"]')).toContainText(
      /\d+ await your OK/,
    );
    await expect(card.locator('[data-slot="today-count"]')).toHaveCount(3);
  });
});
