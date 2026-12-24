import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  animationsSettled,
  expectNoHorizontalScroll,
  hydrated,
  itemPanel,
  scrollByHand,
} from "../helpers";
import { asMember } from "./as-member";
import {
  AMOUNT,
  CLIENT,
  CONTACT,
  DONE,
  LATE,
  NO_DATE,
  OWN_CLIENT,
  OWN_ITEMS,
  OWN_PROJECT,
  PROJECT,
  TODAY,
  TOMORROW,
  walkClient,
  walkProject,
} from "./calm-clients-items";
import { HOME, justLooking } from "./role";

/**
 * The Owner's own walk of the calm Clients, step by step as they get it
 * (docs/handoff/calm-clients-owner-walk-script.md), done before they do it: a run as `owner` and one as
 * `admin`, after `calm-clients-items`, at the laptop width and at 375 px with real taps. It ticks one stage
 * of the walk's own deliverable and takes the tick back; nothing else is saved.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const slot = (page: Page | Locator, name: string) => page.locator(`[data-slot="${name}"]:visible`);

test.skip(() => ROLE === "staff", "the Crew never see clients");

async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  if (phone(info)) await target.tap();
  else await target.click();
}

async function settled(page: Page): Promise<void> {
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

let id = "";
test.beforeEach(async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const made = await walkClient(await asMember(page));
  expect(made, "not made yet: run calm-clients-items as admin").toBeDefined();
  id = made!;
});

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
  await justLooking(page);
}

const row = (page: Page, title: string) =>
  slot(page, "client-deliverable").filter({ hasText: title });

/** Clients, then the walk's client, as a person gets there. */
async function toClient(page: Page, info: TestInfo): Promise<void> {
  await open(page, "/clients");
  const link = slot(page, "client-row").filter({ hasText: CLIENT });
  await expect(link).toContainText("1 late");
  await press(page, info, link.getByRole("link").first());
  await expect(page).toHaveURL(new RegExp(`/clients/${id}$`));
  await settled(page);
}

test("the client's Work: what is late first, then today's", async ({ page }, info) => {
  await toClient(page, info);
  // On a real line the deliverables come after the page: all of them, then their order.
  await expect(row(page, NO_DATE)).toHaveCount(1, { timeout: 15_000 });
  const titles = await slot(page, "client-deliverable").evaluateAll((nodes) =>
    nodes.map((node) => node.textContent ?? ""),
  );
  const at = (title: string) => titles.findIndex((text) => text.includes(title));
  expect([LATE, TODAY, TOMORROW, NO_DATE].map(at)).toEqual([0, 1, 2, 3]);
  await expect(row(page, LATE)).toContainText("2 days late");
  await expect(row(page, TODAY)).toContainText("Today");
  await expect(slot(page, "client-project").filter({ hasText: PROJECT })).toHaveCount(1);
  await expect(page.locator("main")).toContainText(CONTACT);
  await expectNoHorizontalScroll(page);
  if (ROLE === "owner") {
    await expect(slot(page, "client-deliverables")).toBeVisible();
    await expect(slot(page, "client-header-runner")).toHaveText(/^Admin \S/);
  } else {
    await expect(slot(page, "client-needs-dates")).toContainText(NO_DATE);
    await expect(slot(page, "client-month-row")).toContainText("1 of 5 done");
    expect(/₹|revenue|billing/i.test(await page.locator("main").innerHTML())).toBe(false);
  }
});

test("the money: hidden, shown on Show, hidden again", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's alone");
  await toClient(page, info);
  const money = slot(page, "client-revenue");
  await expect(money).not.toContainText(/\d/);
  await press(page, info, page.locator('[data-slot="client-revenue-toggle"]'));
  // The figure is the walk's own, made up in `calm-clients-items.ts`.
  await expect(money).toContainText(AMOUNT.toLocaleString("en-IN"));
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
  await toClient(page, info);
  await expect(money).not.toContainText(/\d/);
});

test("a deliverable opens at its next step; a tick and back; the project behind it", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await toClient(page, info);
  await press(page, info, row(page, LATE).getByRole("link").first());
  const panel = itemPanel(page);
  await expect(panel).toBeVisible();
  await animationsSettled(page);
  const stage = panel.locator('[data-slot="item-stage-tick"]').first();
  await expect(stage).not.toBeChecked();
  await press(page, info, stage);
  await expect(stage).toBeChecked();
  await expect(stage).toBeEnabled();
  await press(page, info, stage);
  await expect(stage).not.toBeChecked();
  await page.goBack();
  await expect(panel).toBeHidden();
  await settled(page);
  await expect(slot(page, "cycle-ring")).toBeVisible();
  await expect(page.locator("main")).toContainText(CLIENT);
  const rows = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]:visible');
  await expect(rows.first()).toContainText(LATE);
  // What needs a date is a list for whoever runs the client; on it the Owner's row says "No date".
  if (ROLE === "admin") await expect(slot(page, "project-needs-date")).toContainText(NO_DATE);
  else {
    await expect(slot(page, "project-needs-date")).toHaveCount(0);
    await expect(rows.filter({ hasText: NO_DATE })).toHaveCount(1);
  }
  // The finished one is folded under them, and still says its day.
  await press(page, info, page.getByText("1 done", { exact: true }).first());
  await expect(page.locator('[data-slot="item-row"]').filter({ hasText: DONE })).toContainText(
    /planned \d/,
  );
  await expectNoHorizontalScroll(page);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/clients/${id}$`));
});

test("About: what is filled in, and what is not under Add details", async ({ page }, info) => {
  await toClient(page, info);
  await press(page, info, slot(page, "client-tabs").getByRole("link", { name: "About" }));
  await settled(page);
  const contacts = slot(page, "client-contacts");
  await expect(contacts).toContainText(CONTACT);
  await expect(contacts).toContainText("Primary");
  await expect(slot(page, "client-asked")).toContainText("Four short reels a month.");
  await expect(slot(page, "client-details")).toContainText(/Add details.*\d+ not added/);
  await expect(slot(page, "client-own-notes")).toHaveCount(ROLE === "owner" ? 1 : 0);
  await expectNoHorizontalScroll(page);
});

test("All deliverables: Late, This week, Later, No date", async ({ page }, info) => {
  await open(page, "/clients");
  await press(page, info, slot(page, "all-deliverables").getByRole("link"));
  await expect(page).toHaveURL(/\/clients\/items$/);
  await settled(page);
  const inGroup = (key: string, title: string) =>
    page
      .locator(`[data-slot="item-group"][data-group="${key}"]`)
      .locator('[data-slot="item-list-row"]')
      .filter({ hasText: title });
  await expect(inGroup("late", LATE)).toHaveCount(1);
  await expect(inGroup("week", TODAY)).toHaveCount(1);
  await expect(inGroup("no_date", NO_DATE)).toHaveCount(1);
  await expectNoHorizontalScroll(page);
});

test("an Admin's next step on the row, with Undo; New project opens at once", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "the Admin's");
  await toClient(page, info);
  const next = row(page, TODAY).getByRole("button", { name: "Tick Script" });
  await press(page, info, next);
  await press(page, info, page.getByRole("button", { name: "Undo" }));
  await expect(next).toBeVisible();
  await press(page, info, page.getByRole("button", { name: "New project" }));
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toBeHidden();
});

test("a client the Owner runs: the buttons are on its page and its project's; on an Admin's they are not", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  test.setTimeout(120_000);
  const api = await asMember(page);
  const own = await walkClient(api, OWN_CLIENT);
  expect(own, "not made yet: run calm-clients-items as owner").toBeDefined();
  await open(page, `/clients/${own}`);
  await expect(slot(page, "client-header-runner")).toHaveText("You run it");
  const first = row(page, OWN_ITEMS[0]);
  await press(page, info, first.getByRole("button", { name: "Tick Write" }));
  await expect(first.getByRole("button", { name: "Tick Design" })).toBeVisible();
  await press(page, info, page.getByRole("button", { name: "Undo" }));
  await expect(first.getByRole("button", { name: "Tick Write" })).toBeVisible();

  await press(
    page,
    info,
    slot(page, "client-project").filter({ hasText: OWN_PROJECT }).getByRole("link"),
  );
  await expect(page).toHaveURL(/\/projects\//);
  await settled(page);
  const list = page.locator('section[aria-labelledby="cycle-items-title"]');
  await expect(list.getByRole("button", { name: "Tick Write" })).toHaveCount(OWN_ITEMS.length);
  await expect(slot(page, "add-item")).toBeVisible();
  await press(page, info, list.getByRole("button", { name: "Select", exact: true }));
  await expect(list.getByRole("checkbox")).toHaveCount(OWN_ITEMS.length);
  await expectNoHorizontalScroll(page);

  await open(page, `/clients/${id}/projects/${await walkProject(api, id)}`);
  await expect(list.getByRole("button", { name: /^Tick / })).toHaveCount(0);
  await expect(slot(page, "add-item")).toHaveCount(0);
});

test("a laptop's list orders by its words", async ({ page }, info) => {
  test.skip(phone(info), "a laptop's");
  await open(page, "/clients");
  const names = () =>
    slot(page, "client-row").evaluateAll((nodes) =>
      nodes.map((node) => node.querySelector("a")?.textContent ?? ""),
    );
  const order = slot(page, "clients-order");
  await order.getByRole("button", { name: "Client" }).click();
  const byName = await names();
  await order.getByRole("button", { name: "Client" }).click();
  await expect(order.getByRole("button", { name: "Deliverables" })).toBeVisible();
  if (byName.length > 1) await expect.poll(async () => (await names())[0]).not.toBe(byName[0]);
});
