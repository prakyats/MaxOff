import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, systemClock, todayIST } from "../../src/core/time";
import {
  chooseClient,
  chooseTaskType,
  closePeoplePicker,
  hydrated,
  openMoreOptions,
  openPeoplePicker,
  phoneLooks,
  scrollByHand,
} from "../helpers";
import { type Api, asMember } from "./as-member";
import { HOME, justLooking } from "./role";

/**
 * Nothing left blank (owner 26 Dec 2026), walked as the Owner on the branch preview at the laptop width and at
 * 375 px, on a task of its own with nobody but the Owner on it, cancelled again at the end. Its log holds no name.
 */
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  await (isPhone(info) ? target.tap() : target.click());
}

const titled = (title: string) => `tasks?title=eq.${encodeURIComponent(title)}&state=neq.cancelled`;
async function settle(api: Api, title: string): Promise<void> {
  for (const { id, state } of await api<{ id: string; state: string }[]>(
    `${titled(title)}&select=id,state`,
  )) {
    if (state !== "completed")
      await api("rpc/task_cancel", { task_id: id, reason: "The walk is done" });
  }
}

test("a new task asks for its client; Mark done says how many stages are left", async ({
  page,
}, info) => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "the Owner's own task");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  const title = `Walk blank script ${isPhone(info) ? "phone" : "laptop"} ${systemClock().getTime()}`;
  const [me] = await api<{ id: string }[]>(
    "members?role=eq.owner&status=eq.active&select=id&limit=1",
  );
  try {
    await page.goto("/tasks");
    await hydrated(page);
    await press(
      page,
      info,
      page.getByRole("button", { name: "New task" }).filter({ visible: true }).first(),
    );
    const form = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, form, "Normal");
    await form.getByLabel("Title").fill(title);
    await form.getByLabel("Deadline").fill(addISTDays(todayIST(), 1));
    const picker = await openPeoplePicker(page, form);
    await picker
      .locator(`[data-slot="picker-row"][data-member="${me!.id}"]`)
      .getByRole("checkbox")
      .check();
    await closePeoplePicker(page);
    const client = form.getByLabel("Client (label)");
    await expect(client).toHaveText("Choose a client");
    const create = form.getByRole("button", { name: "Create task" });
    await press(page, info, create);
    await expect(form.getByText("Choose a client, or No client.")).toBeInViewport();
    await expect(client).toBeFocused();
    expect(await api<unknown[]>(`${titled(title)}&select=id`)).toEqual([]);
    walked(info, "Create without a client: said at the field, nothing made");

    await chooseClient(page, form);
    await openMoreOptions(form);
    for (const [index, name] of ["Cut", "Sound"].entries()) {
      await press(page, info, form.getByRole("button", { name: "Add stage" }));
      await form.getByLabel(`Stage ${index + 1}`, { exact: true }).fill(name);
    }
    await press(page, info, create);
    await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    await hydrated(page);
    const id = new URL(page.url()).pathname.split("/").at(-1)!;
    walked(info, "No client on purpose: made");

    const step = page.locator('[data-slot="task-next-step"]');
    for (const name of ["Task Noted", "Start work"])
      await press(page, info, step.getByRole("button", { name }));
    await press(page, info, page.getByRole("checkbox", { name: "Cut", exact: true }));
    await expect(page.locator('[data-slot="task-stages-count"]')).toContainText("1 of 2 done");
    await press(page, info, step.getByRole("button", { name: "Mark done" }));
    const done = page.getByRole("dialog", { name: "Mark done" });
    await expect(done.locator('[data-slot="stages-not-ticked"]')).toHaveText("1 stage not ticked");
    await expect(done).not.toContainText("Sound");
    await phoneLooks(page);
    await press(page, info, done.getByRole("button", { name: "Mark done" }));
    await expect(done).toBeHidden();
    await expect
      .poll(() => api(`tasks?id=eq.${id}&select=state`))
      .toEqual([{ state: "completed" }]);
    walked(info, "1 stage not ticked, only the number; Mark done went through with one tap");
  } finally {
    await settle(api, title);
  }
});
