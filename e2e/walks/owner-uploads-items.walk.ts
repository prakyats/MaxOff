import { expect, type Page, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { test } from "./as-role";
import {
  cancelOpen,
  makeTask,
  NOTE,
  openTasks,
  SENDER,
  STAGES,
  TO_APPROVE,
  TO_SEND_BACK,
  TO_START,
} from "./owner-uploads";
import { justLooking } from "./role";
import {
  comes,
  crewMember,
  find,
  go,
  isPhone,
  place,
  press,
  question,
  standing,
  status,
  step,
} from "./task-steps";
import { addFiles, leaveOut, makeLink, markDone, sendByLink, stopLink } from "./uploads-steps";

/**
 * Gets staging ready for the Owner's walk of the Uploads release (`owner-uploads.ts` says what for): what
 * an earlier walk left open is cancelled, then the three tasks are made and brought to where the walk
 * begins, by the people whose turn it is, with real photos in the Drive that is connected. One run does it
 * all (`as-role.ts`; the job's `role` doesn't matter), and any later run starts again from the beginning.
 */
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.describe.configure({ mode: "serial" });
test.beforeEach(({}, info) => {
  test.setTimeout(240_000);
  test.skip(isPhone(info), "made once, at the laptop width");
});

const AGAIN = "Take the logo off the opening.";

async function on(page: Page, info: TestInfo, title: string): Promise<void> {
  expect(await find(page, info, title), `"${title}" is there`).toBe(true);
}

async function say(page: Page, info: TestInfo, text: string): Promise<void> {
  await go(page, info, "chat");
  await page.getByRole("textbox", { name: "Message" }).filter({ visible: true }).fill(text);
  await press(info, page.getByRole("button", { name: "Send" }).filter({ visible: true }));
  await expect(page.locator('[data-slot="task-comment"]:visible', { hasText: text })).toHaveCount(
    1,
  );
}

/** Noted, started, the first two stages ticked. */
async function begin(page: Page, info: TestInfo): Promise<void> {
  await press(info, step(page, "Task Noted"));
  await press(info, step(page, "Start work"));
  await expect(status(page)).toHaveText("In progress");
  for (const name of STAGES.slice(0, 2)) {
    await press(info, page.getByRole("checkbox", { name }));
    await expect(page.locator('[data-slot="task-stage"]', { hasText: name })).toHaveAttribute(
      "data-done",
      "true",
    );
  }
}

async function checked(page: Page, info: TestInfo): Promise<void> {
  await press(info, step(page, "Approve"));
  await press(info, question(page).getByRole("button", { name: "Approve task" }));
  await expect(status(page)).toHaveText("Checked");
  await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
}

test.describe("what an earlier walk left open", () => {
  test.use({ role: "owner" });
  test("is cancelled", async ({ page }) => {
    await page.goto("/today");
    await hydrated(page);
    await cancelOpen(await asMember(page), "The walk starts again.");
  });
});

test.describe("the Admin", () => {
  test.use({ role: "admin" });
  test("makes the three tasks, adds a file, and gets one by an upload link", async ({
    page,
  }, info) => {
    await page.goto("/today");
    await hydrated(page);
    await justLooking(page);
    const api = await asMember(page);
    const [me] = await api<{ id: string }[]>(
      "member_directory?role=eq.admin&status=eq.active&select=id&order=created_at&limit=1",
    );
    const crew = await crewMember();
    for (const title of [TO_SEND_BACK, TO_APPROVE, TO_START]) {
      await makeTask(api, title, crew, me!.id);
    }
    await on(page, info, TO_APPROVE);
    await say(page, info, "The boxes are at the store. Ask for Meher.");
    await on(page, info, TO_SEND_BACK);
    await say(page, info, "The keys are with the guard at the gate.");
    expect(
      await addFiles(page, info, "admin", ["shelf-plan.jpg"]),
      "Google Drive is connected",
    ).toBe(true);
    await sendByLink(page, await makeLink(page, info, "admin"), SENDER);
    await expect(
      place(page).locator('[data-slot="uploads-sender"]', { hasText: SENDER }),
    ).toBeVisible({ timeout: 60_000 });
    await stopLink(page, info);
  });
});

test.describe("the Crew member", () => {
  test.use({ role: "staff" });
  test("does two of them and hands them in", async ({ page }, info) => {
    await on(page, info, TO_SEND_BACK);
    await begin(page, info);
    await say(page, info, "On my way.");
    await addFiles(
      page,
      info,
      "staff",
      [1, 2, 3, 4, 5, 6, 7].map((n) => `shelf-${n}.jpg`),
    );
    await leaveOut(page, info, "shelf-2.jpg");
    await comes(page, place(page).locator('[data-slot="uploads-left-out"]'), "1 left out");
    // The Admin's own, and six of the seven.
    await markDone(page, info, 7, NOTE);
    await on(page, info, TO_APPROVE);
    await begin(page, info);
    await addFiles(page, info, "staff", ["gift-box-1.jpg", "gift-box-2.jpg"]);
    await markDone(page, info, 2, "Ribbon is take two.");
  });
});

test.describe("the Admin again", () => {
  test.use({ role: "admin" });
  test("checks one and sends the other back", async ({ page }, info) => {
    await on(page, info, TO_SEND_BACK);
    await checked(page, info);
    await on(page, info, TO_APPROVE);
    await press(info, step(page, "Request changes"));
    const asked = page.getByRole("dialog", { name: "Request changes" });
    await asked.getByRole("checkbox").first().check();
    await asked.getByLabel("What needs to change?").fill(AGAIN);
    await press(info, asked.getByRole("button", { name: "Request changes" }));
    await expect(status(page)).toHaveText("Changes requested");
  });
});

test.describe("the Crew member again", () => {
  test.use({ role: "staff" });
  test("hands in the second version", async ({ page }, info) => {
    await on(page, info, TO_APPROVE);
    await addFiles(page, info, "staff", ["gift-box-1-fixed.jpg"]);
    await markDone(page, info, 1, "No logo now.");
  });
});

test.describe("the Admin, last", () => {
  test.use({ role: "admin" });
  test("checks it, and everything is where the walk begins", async ({ page }, info) => {
    await on(page, info, TO_APPROVE);
    await checked(page, info);
    const states = Object.fromEntries(
      (await openTasks(await asMember(page))).map(({ title, state }) => [title, state]),
    );
    expect(states).toEqual({
      [TO_SEND_BACK]: "admin_approved",
      [TO_APPROVE]: "admin_approved",
      [TO_START]: "todo",
    });
  });
});
