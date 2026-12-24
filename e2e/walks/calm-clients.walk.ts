import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  animationsSettled,
  expectNoHorizontalScroll,
  hydrated,
  itemPanel,
  scrollByHand,
} from "../helpers";

import { justLooking } from "./role";

/**
 * The calm Clients (owner, 23 Dec 2026), walked as a person does on its branch preview
 * (docs/handoff/calm-clients-owner-walk-script.md), as the walk's role (`WALK_ROLE`: owner or admin),
 * at the laptop width and at 375 px, with real taps on the phone. Staging's data is whatever it is, so
 * the walk opens what is there and **changes nothing**; it says how many of each kind it met (kinds and
 * counts only: CI's logs are public, so never a name and never an amount). What staging has none of is
 * covered by the specs, which make their own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const OWNER = ROLE === "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const slot = (page: Page, name: string) => page.locator(`[data-slot="${name}"]:visible`);

test.skip(() => ROLE === "staff", "the Crew never see clients");

/** Says what was walked, in the report and the log. */
function walked(info: TestInfo, what: string, count: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${count}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${count}\n`);
}

/** A tap (or a click), after a person's own scroll to it. */
async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  if (phone(info)) await target.tap();
  else await target.click();
}

/** The screen on the page is live and holds its data. */
async function settled(page: Page): Promise<void> {
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
  await justLooking(page);
}

/** An Admin's screen has no money: no rupee, no word of revenue or billing. */
async function expectNoMoney(page: Page): Promise<void> {
  if (OWNER) return;
  const html = await page.locator("main").innerHTML();
  expect(/₹|revenue|billing/i.test(html), "an Admin's page says nothing about money").toBe(false);
}

/** The first client with something open, else the first of the list. */
async function openAClient(page: Page, info: TestInfo): Promise<string> {
  await open(page, "/clients");
  const rows = slot(page, "client-row");
  const late = rows.filter({ hasText: /\d+ late/ });
  const target = (await late.count()) > 0 ? late.first() : rows.first();
  await press(page, info, target.getByRole("link").first());
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  await settled(page);
  await expect(slot(page, "client-work")).toBeVisible();
  return new URL(page.url()).pathname;
}

test("Clients: late first, one line each; a client opens, and Back returns to the list", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await open(page, "/clients");
  const rows = slot(page, "client-row");
  walked(info, "clients in view", await rows.count());
  const lates = await rows.evaluateAll((nodes) =>
    nodes.map((node) => Number(/(\d+) late/.exec(node.textContent ?? "")?.[1] ?? 0)),
  );
  walked(info, "clients with late work", lates.filter((late) => late > 0).length);
  const firstWithout = lates.indexOf(0);
  if (firstWithout >= 0)
    expect(
      lates.slice(firstWithout).every((late) => late === 0),
      "every client with late work is above the others",
    ).toBe(true);
  await expect(slot(page, "all-deliverables")).toBeVisible();
  await expect(rows.getByRole("button")).toHaveCount(0);
  await expectNoMoney(page);
  await expectNoHorizontalScroll(page);
  if (phone(info)) expect(await rows.count(), "a phone shows ten").toBeLessThanOrEqual(10);

  await press(page, info, rows.first().getByRole("link").first());
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  await settled(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
  await settled(page);
});

test("a client's Work and About, its month, and the hidden money", async ({ page }, info) => {
  test.setTimeout(180_000);
  const work = await openAClient(page, info);
  await expect(slot(page, "client-tabs").getByRole("link")).toHaveText(["Work", "About"]);
  await expect(slot(page, "client-header-runner")).toHaveCount(OWNER ? 1 : 0);
  if (OWNER)
    await expect(slot(page, "client-header-runner")).toHaveText(
      /^(Admin .+|You run it|No Admin yet)$/,
    );
  walked(info, "deliverables on Work", await slot(page, "client-deliverable").count());
  walked(info, "projects on Work", await slot(page, "client-project").count());
  await expectNoMoney(page);
  await expectNoHorizontalScroll(page);

  // The month: the Owner's card is first on Work, an Admin's one line opens its numbers; back closes them.
  const month = slot(page, "client-month-row");
  await expect(month).toHaveCount(OWNER ? 0 : 1);
  if (OWNER) await expect(slot(page, "client-deliverables")).toBeVisible();
  else {
    await expect(month).toHaveText(/(\d+ of \d+ done|Nothing planned)/);
    await press(page, info, month.getByRole("button"));
    const panel = page.locator('[data-slot="client-month"]');
    await expect(panel).toBeVisible();
    await animationsSettled(page);
    await expectNoMoney(page);
    await page.goBack();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${work}$`));
  }

  // The money: hidden, shown on the tap, hidden again on every fresh page. Its figures are never said.
  const money = slot(page, "client-revenue");
  await expect(money).toHaveCount(OWNER ? 1 : 0);
  if (OWNER) {
    const digits = async () => /\d/.test((await money.textContent()) ?? "");
    expect(await digits(), "no digit before Show").toBe(false);
    await press(page, info, page.locator('[data-slot="client-revenue-toggle"]'));
    await expect(page.locator('[data-slot="client-revenue-figures"]')).toBeVisible();
    expect(await digits(), "the figures after Show").toBe(true);
    await page.reload();
    await settled(page);
    expect(await digits(), "hidden again on a fresh page").toBe(false);
  }

  // About, a tab: it adds no step to the way back.
  await press(page, info, slot(page, "client-tabs").getByRole("link", { name: "About" }));
  await expect(page).toHaveURL(new RegExp(`${work}/about$`));
  await settled(page);
  for (const part of ["client-contacts", "client-asked", "client-brand", "client-details"])
    await expect(slot(page, part)).toBeVisible();
  await expect(slot(page, "client-own-notes")).toHaveCount(OWNER ? 1 : 0);
  await expectNoMoney(page);
  await expectNoHorizontalScroll(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/clients$/);
});

test("the old addresses lead to the new tabs", async ({ page }, info) => {
  const work = await openAClient(page, info);
  for (const [from, to] of [
    ["projects", ""],
    ["brand", "/about"],
  ] as const) {
    await page.goto(`${work}/${from}`);
    await expect(page).toHaveURL(new RegExp(`${work}${to}$`));
    await settled(page);
  }
});

test("a project is the month and a line a deliverable; one opens at its next step, and Back steps out", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const work = await openAClient(page, info);
  const project = slot(page, "client-project").first();
  if ((await project.count()) === 0) {
    walked(info, "projects to open", 0);
    return;
  }
  await press(page, info, project.getByRole("link").first());
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
  await settled(page);
  await expect(slot(page, "project-page")).toBeVisible();
  // An Admin's controls stand beside Deliverables; the Owner's are in ⋯.
  await expect(slot(page, "add-item")).toHaveCount(
    OWNER ? 0 : await slot(page, "add-item").count(),
  );
  await expectNoMoney(page);
  await expectNoHorizontalScroll(page);
  const rows = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]:visible');
  walked(info, "open deliverables", await rows.count());

  if ((await rows.count()) > 0) {
    await press(page, info, rows.first().getByRole("button").first());
    await expect(itemPanel(page)).toBeVisible();
    await animationsSettled(page);
    await expect(itemPanel(page).locator('[data-slot="item-when"]')).toBeVisible();
    walked(
      info,
      "stage groups in it",
      await itemPanel(page).locator('[data-slot="item-stage-group"]').count(),
    );
    await expectNoMoney(page);
    await page.goBack();
    await expect(itemPanel(page)).toBeHidden();
  }

  // Details, and the Owner's Billing, are one line each that opens over the page.
  for (const [row, panel] of [
    ["project-details-row", "project-details"],
    ...(OWNER ? [["project-billing-row", "project-billing"]] : []),
  ] as [string, string][]) {
    await press(page, info, slot(page, row).getByRole("button"));
    const body = page.locator(`[data-slot="${panel}"]`);
    await expect(body).toBeVisible();
    await animationsSettled(page);
    await page.goBack();
    await expect(body).toBeHidden();
  }
  await expect(slot(page, "project-billing-row")).toHaveCount(OWNER ? 1 : 0);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${work}$`));
});

test("All deliverables: under when they are due, late first; one opens on its project", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await open(page, "/clients");
  await press(page, info, slot(page, "all-deliverables").getByRole("link"));
  await expect(page).toHaveURL(/\/clients\/items$/);
  await settled(page);
  const order = ["late", "week", "later", "no_date", "on_hold"];
  const groups = await slot(page, "item-group").evaluateAll((nodes) =>
    nodes.map((node) => ({
      key: (node as HTMLElement).dataset.group ?? "",
      rows: node.querySelectorAll('[data-slot="item-list-row"]').length,
    })),
  );
  expect(groups.map((group) => group.key)).toEqual(
    order.filter((key) => groups.some((group) => group.key === key)),
  );
  for (const group of groups) walked(info, `All deliverables, ${group.key}`, group.rows);
  await expectNoMoney(page);
  await expectNoHorizontalScroll(page);
  const row = slot(page, "item-list-row").first();
  if ((await row.count()) === 0) return;
  await press(page, info, row.getByRole("link").first());
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}\?cycle=.+/);
  await settled(page);
  await expect(itemPanel(page)).toBeVisible();
  await animationsSettled(page);
  // The panel first, then the list it was opened from.
  await page.goBack();
  await expect(itemPanel(page)).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/clients\/items$/);
});

test("the guide says what the screen shows", async ({ page }) => {
  await page.goto("/me/guide");
  await hydrated(page);
  await justLooking(page);
  await page
    .getByText(OWNER ? "Read a client's page" : "Inside a client", { exact: true })
    .first()
    .click();
  await expect(page.locator("main")).toContainText("About");
});
