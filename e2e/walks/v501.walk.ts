import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import {
  animationsSettled,
  chooseClient,
  chooseTaskType,
  closePeoplePicker,
  hydrated,
  openMoreOptions,
  openPeoplePicker,
  phoneLooks,
  scrollByHand,
  templatesTab,
} from "../helpers";
import { type Api, asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import {
  clientId,
  LONG_CLIENT,
  LONG_PERSON,
  ONE_TASK,
  openTask,
  personId,
  SHORT_CLIENT,
  TASKS,
} from "./v501";

/**
 * v5.0.1, walked on the branch preview at the laptop width and at 375 px, on what `v501-items` made: as
 * `owner` (steps 1 to 4 and 6 to 8 of the walk script) and as `staff` (step 5). It hands in one task of the walk's own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  await (isPhone(info) ? target.tap() : target.click());
}
async function open(page: Page, path: string): Promise<Api> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
  return asMember(page);
}
/** A window from the page's ⋯, standing still. */
async function fromMenu(page: Page, info: TestInfo, item: string, titled: RegExp) {
  await press(page, info, page.getByRole("button", { name: /^Actions for / }).first());
  await animationsSettled(page);
  await press(page, info, page.getByRole("menuitem", { name: item, exact: true }));
  const layer = page
    .getByRole("dialog", { name: titled })
    .or(page.getByRole("alertdialog", { name: titled }));
  await expect(layer).toBeVisible();
  await expect(layer.locator('[data-slot$="-loading"]')).toHaveCount(0);
  await animationsSettled(page);
  return layer;
}
/** Both buttons whole on the screen and inside the window; on a laptop their middles on one line. */
async function buttonsStand(info: TestInfo, layer: Locator, commit: Locator, lines: 1 | 2) {
  const cancel = layer.getByRole("button", { name: "Cancel" });
  await expect(commit).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  expect(await layer.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);
  if (isPhone(info)) return;
  const [one, two] = [(await commit.boundingBox())!, (await cancel.boundingBox())!];
  expect(one.y + one.height / 2).toBeCloseTo(two.y + two.height / 2, 0);
  if (lines === 1) expect(one.height).toBe(two.height);
  else expect(one.height).toBeGreaterThan(two.height);
}

test.describe("as the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's steps");

  test("1, 4: Deactivate, a long name and one open task", async ({ page }, info) => {
    const api = await open(page, HOME);
    await open(page, `/people/${await personId(api, LONG_PERSON)}`);
    let layer = await fromMenu(page, info, "Deactivate", /^Deactivate /);
    await buttonsStand(info, layer, layer.getByRole("button", { name: /^Deactivate / }), 2);
    await press(page, info, layer.getByRole("button", { name: "Cancel" }));
    await expect(layer).toBeHidden();
    walked(info, "1. the long name stands inside the window, Cancel beside it");

    await open(page, `/people/${await personId(api, ONE_TASK)}`);
    layer = await fromMenu(page, info, "Deactivate", /^Deactivate /);
    await expect(layer.getByLabel(/1 open task to$/)).toContainText("Choose who takes it");
    await press(page, info, layer.getByRole("button", { name: "Cancel" }));
    await expect(layer).toBeHidden();
    walked(info, "4. one task: Choose who takes it");
  });

  test("2: Close a client, a long name and a short one", async ({ page }, info) => {
    const api = await open(page, HOME);
    for (const [name, lines] of [
      [LONG_CLIENT, 2],
      [SHORT_CLIENT, 1],
    ] as const) {
      await open(page, `/clients/${await clientId(api, name)}`);
      const layer = await fromMenu(page, info, "Close", /^Close /);
      await buttonsStand(info, layer, layer.getByRole("button", { name: /^Close / }), lines);
      await press(page, info, layer.getByRole("button", { name: "Cancel" }));
      await expect(layer).toBeHidden();
    }
    walked(info, "2. Close: two lines for the long name, one as ever for the short one");
  });

  test("3: Mark done on the Owner's own task names no reviewer", async ({ page }, info) => {
    const api = await open(page, HOME);
    for (const [title, words] of [
      [TASKS.files, null],
      [TASKS.link, "Paste a link to the work, such as a Drive folder."],
    ] as const) {
      const task = await openTask(api, title);
      if (!task) {
        walked(info, "3. no task type without files here: that half is not walked");
        continue;
      }
      await open(page, `/tasks/${task.id}`);
      await press(
        page,
        info,
        page.locator('[data-slot="task-next-step"]').getByRole("button", { name: "Mark done" }),
      );
      const done = page.getByRole("dialog", { name: "Mark done" });
      await expect(done).toContainText("nobody checks or approves it");
      await expect(done).not.toContainText("reviewer");
      if (words) await expect(done).toContainText(words);
      await press(page, info, done.getByRole("button", { name: "Cancel" }));
      await expect(done).toBeHidden();
      walked(
        info,
        `3. ${words ? "without files: a link, no reviewer" : "with files: no reviewer"}`,
      );
    }
  });

  test("6, 7: New task, Add stage and a stage without a name", async ({ page }, info) => {
    const api = await open(page, "/tasks");
    const [me] = await api<{ id: string }[]>(
      "members?role=eq.owner&status=eq.active&select=id&limit=1",
    );
    await press(
      page,
      info,
      page.getByRole("button", { name: "New task" }).filter({ visible: true }).first(),
    );
    const form = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, form, "Normal");
    await openMoreOptions(form);
    for (const stage of [1, 2]) {
      await press(page, info, form.getByRole("button", { name: "Add stage" }));
      const field = form.getByLabel(`Stage ${stage}`, { exact: true });
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport({ ratio: 1 });
      if (stage === 1) await page.keyboard.type("Cut");
    }
    walked(info, "6. Add stage: the cursor is in the new stage, twice");

    await form.getByLabel("Title").fill("Walk repairs · never made");
    await form.getByLabel("Deadline").fill(addISTDays(todayIST(), 2));
    const picker = await openPeoplePicker(page, form);
    await picker
      .locator(`[data-slot="picker-row"][data-member="${me!.id}"]`)
      .getByRole("checkbox")
      .check();
    await closePeoplePicker(page);
    await chooseClient(page, form);
    const unnamed = form.getByText("Name each stage, or remove it.");
    for (let time = 1; time <= 2; time += 1) {
      await press(page, info, form.locator('[data-slot="task-more-options"] > summary'));
      await expect(unnamed).toBeHidden();
      await phoneLooks(page);
      await press(page, info, form.getByRole("button", { name: "Create task" }));
      await expect(unnamed).toBeInViewport();
    }
    await press(page, info, form.getByRole("button", { name: "Cancel" }));
    await press(page, info, page.getByRole("button", { name: "Discard task" }));
    await expect(form).toBeHidden();
    expect(await openTask(api, "Walk repairs · never made")).toBeUndefined();
    walked(info, "7. said twice, More options opened each time; nothing made");
  });

  test("8: a stage preset, Add stage", async ({ page }, info) => {
    await open(page, "/settings/templates");
    await templatesTab(page, "presets");
    await press(page, info, page.locator('[data-slot="add-stage-preset"]'));
    const form = page.getByRole("dialog", { name: "Add a stage preset" });
    await press(page, info, form.getByRole("button", { name: "Add stage" }));
    await expect(form.getByLabel("Stage 2", { exact: true })).toBeFocused();
    await press(page, info, form.getByRole("button", { name: "Cancel" }));
    await expect(form).toBeHidden();
    walked(info, "8. the cursor is in the new stage; nothing saved");
  });
});

test("5: the Crew member marks a freelancer's task done", async ({ page }, info) => {
  test.skip(ROLE !== "staff", "the Crew member's step");
  const api = await open(page, HOME);
  const task = await openTask(api, isPhone(info) ? TASKS.phone : TASKS.laptop);
  expect(task, "not made yet: run v501-items as owner").toBeDefined();
  await open(page, `/tasks/${task!.id}`);
  const step = page.locator('[data-slot="task-next-step"]');
  for (const [name, next] of [
    [`Noted for ${LONG_PERSON}`, `Start work for ${LONG_PERSON}`],
    [`Start work for ${LONG_PERSON}`, `Mark done for ${LONG_PERSON}`],
  ] as const) {
    if ((await step.getByRole("button", { name }).count()) === 0) continue;
    await press(page, info, step.getByRole("button", { name }));
    await expect(step.getByRole("button", { name: next })).toBeVisible();
  }
  await phoneLooks(page);
  await press(page, info, step.getByRole("button", { name: `Mark done for ${LONG_PERSON}` }));
  const done = page.getByRole("dialog", { name: `Mark done for ${LONG_PERSON}` });
  const commit = done.getByRole("button", { name: "Mark done", exact: true });
  await expect(commit).toBeVisible();
  await animationsSettled(page);
  await buttonsStand(info, done, commit, 1);
  await press(page, info, commit);
  await expect(done).toBeHidden();
  await expect
    .poll(async () => (await openTask(api, isPhone(info) ? TASKS.phone : TASKS.laptop))?.state)
    .toMatch(/^(submitted|admin_approved)$/);
  walked(info, '5. the title says for whom, the button "Mark done"; handed in');
});
