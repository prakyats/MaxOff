import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { systemClock } from "../../src/core/time";
import { animationsSettled, hydrated, scrollByHand } from "../helpers";
import { asMember } from "./as-member";
import { PROJECT, walkClient, walkProject } from "./calm-clients-items";
import { HOME, justLooking } from "./role";

/**
 * v4.25.0 "your answers" (24 Dec 2026), walked as a person does on the branch preview, as the walk's role
 * (`WALK_ROLE`), at the laptop width and at 375 px, with real taps on the phone. It only looks: New task is filled
 * in and discarded, every window is closed, nothing is saved. Its log holds counts and times only. The client's
 * steps use what `calm-clients-items` made (as admin, then as owner). A step that meets nothing to look at says 0:
 * the browser tests make their own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const slot = (scope: Page | Locator, name: string) =>
  scope.locator(`[data-slot="${name}"]:visible`);

async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  await (phone(info) ? target.tap() : target.click());
}

async function settled(page: Page): Promise<void> {
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
  await justLooking(page);
}

/** The walk's own client and project, made by `calm-clients-items`. */
async function made(page: Page): Promise<{ client: string; project: string }> {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const client = await walkClient(api);
  const project = client && (await walkProject(api, client, PROJECT));
  expect(project, "not made yet: run calm-clients-items as admin, then as owner").toBeTruthy();
  return { client: client!, project: project! };
}

/** How many of these cut their own words. */
const cut = (names: Locator) =>
  names.evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).length);

test("New task: the type chosen, a laptop's cursor stands in Title; a phone's doesn't move", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew make no task");
  await open(page, "/tasks");
  await press(page, info, page.getByRole("button", { name: "New task" }).first());
  const form = page.locator('[data-slot="task-form-dialog"]');
  const type = form.locator('[data-field="task-type"]');
  await expect(type).toBeVisible();
  await animationsSettled(page);
  const title = form.getByLabel("Title");
  const stood = (await title.boundingBox())!;
  await press(page, info, type);
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  const types = await options.count();
  await press(page, info, options.first());
  await expect(title).toBeEnabled();
  await animationsSettled(page);
  if (phone(info)) {
    await expect(title, "no keyboard comes up by itself").not.toBeFocused();
    await title.tap();
  } else {
    await expect(title).toBeFocused();
    // The click that was lost: where Title stood before the form grew.
    await page.mouse.click(stood.x + stood.width / 2, stood.y + stood.height / 2);
  }
  await expect(title).toBeFocused();
  await page.keyboard.type("Only a walk");
  await expect(title).toHaveValue("Only a walk");
  await press(page, info, form.getByRole("button", { name: "Cancel" }));
  await press(page, info, page.getByRole("button", { name: "Discard task" }));
  await expect(form).toBeHidden();
  walked(info, `New task: ${types} types, typed at once, discarded`);
});

test("a client: New project at once, + Date in the middle, and no days of waiting before it was made", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew never see clients");
  const { client } = await made(page);
  await open(page, `/clients/${client}`);

  if (ROLE === "admin") {
    const row = slot(page, "client-needs-dates-item").first();
    await scrollByHand(page, row);
    const middle = async (part: Locator) => {
      const at = (await part.boundingBox())!;
      return at.y + at.height / 2;
    };
    const off = (await middle(row.getByRole("button"))) - (await middle(row));
    expect(Math.abs(off), "+ Date, from its row's middle").toBeLessThan(2);
  }

  // How long the oldest open deliverable has existed: nothing of it can have waited longer.
  const items = await (
    await asMember(page)
  )<{ created_at: string }[]>(
    `project_items?select=created_at,projects!inner(client_id)&projects.client_id=eq.${client}&state=eq.open`,
  );
  const since = Math.min(...items.map((item) => Date.parse(item.created_at)));
  const lived = (systemClock().getTime() - since) / 86_400_000;
  if (ROLE === "admin") {
    await press(page, info, slot(page, "client-month-row").getByRole("button"));
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await animationsSettled(page);
  }
  const said = await page
    .locator('[data-slot="summary-stuck"]:visible, [data-slot="client-month-stuck"]:visible')
    .allInnerTexts();
  const days = Number(/oldest (\d+) day/.exec(said.join(" "))?.[1] ?? 0);
  expect(days, `days said, of work ${lived.toFixed(1)} days old`).toBeLessThanOrEqual(lived);
  walked(info, `stuck on the walk's client: ${days} days at most, work ${lived.toFixed(1)} old`);
  if (ROLE === "admin") {
    await page.goBack();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  }

  const button = page.getByRole("button", { name: "New project" });
  await scrollByHand(page, button);
  if (!phone(info)) await button.hover();
  // A person's own moment between reaching a button and pressing it.
  await page.waitForTimeout(400);
  const from = await page.evaluate(() => performance.now());
  await (phone(info) ? button.tap() : button.click());
  const form = page.getByRole("dialog", { name: /^New project/ });
  await expect(form).toBeVisible();
  const took = (await page.evaluate(() => performance.now())) - from;
  await animationsSettled(page);
  walked(info, `New project: the form after ${Math.round(took)} ms`);
  await press(page, info, form.getByRole("button", { name: "Cancel" }));
  await expect(form).toBeHidden();
});

test("Billing: the line under Billing history is whole", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "money is the Owner's");
  const { client, project } = await made(page);
  await open(page, `/clients/${client}/projects/${project}#project-billing`);
  const line = page.getByText("Every change to amounts, prices and billing, newest first");
  await expect(line).toBeVisible();
  expect(await cut(line)).toBe(0);
  walked(info, "the Billing line, whole: 1");
});

test("Reports: no name is cut in Tasks by person and in Month", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's reports");
  for (const [path, name] of [
    ["/reports/people", "person-name"],
    ["/reports/month", "team-month-name"],
  ] as const) {
    await open(page, path);
    const names = page.locator(`[data-slot="${name}"]`);
    expect(await cut(names), path).toBe(0);
    walked(info, `${path}: ${await names.count()} names, none cut`);
  }
});

test("a person's Month counts what its tap opens", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  test.setTimeout(120_000);
  await open(page, "/people");
  const people = await page
    .locator("main a[href^='/people/']")
    .evaluateAll((links) => [
      ...new Set(
        links
          .map((link) => link.getAttribute("href") ?? "")
          .filter((href) => /^\/people\/[0-9a-f-]{36}$/.test(href)),
      ),
    ]);
  let compared = 0;
  for (const person of people.slice(0, 6)) {
    await open(page, `${person}/month`);
    const line = slot(page, "person-month-tasks");
    if ((await line.count()) === 0) continue;
    const count = Number(/(\d+) open/.exec(await line.innerText())?.[1]);
    // A longer list comes in pages; the browser test counts a known one.
    if (!(count > 0 && count <= 15)) continue;
    await press(page, info, line);
    await expect(page).toHaveURL(/\/tasks\/all\?person=/);
    await settled(page);
    await expect(
      page.locator('[data-slot="data-card"], main tbody tr').locator("visible=true"),
    ).toHaveCount(count);
    compared += 1;
    if (compared === 3) break;
  }
  walked(info, `people whose count was compared with the list: ${compared}`);
});

test("Leave on a laptop: the columns under Past are those under Coming up", async ({
  page,
}, info) => {
  test.skip(phone(info), "a phone's rows stand in lines");
  test.skip(
    ROLE === "owner",
    "each member's own page; the Owner's view of a person has the same list",
  );
  await open(page, "/leave");
  const lefts = await page.locator("main section").evaluateAll((groups) =>
    groups
      .map((group) => group.querySelector('[data-slot="leave-row-state"]'))
      .filter((state) => state !== null)
      .map((state) => Math.round(state.getBoundingClientRect().left)),
  );
  expect(new Set(lefts).size, "one place for the state, in every group").toBeLessThanOrEqual(1);
  walked(info, `groups of leave compared: ${lefts.length}`);
});

test("the Calendar names who has since left, on a day they were on leave", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "only the Owner is told");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const gone = await api<{ id: string; full_name: string; deactivated_at: string }[]>(
    "members?status=eq.deactivated&deactivated_at=not.is.null&select=id,full_name,deactivated_at",
  );
  for (const person of gone) {
    const [leave] = await api<{ start_date: string }[]>(
      `leave_requests?member_id=eq.${person.id}&state=eq.approved&start_date=lt.${person.deactivated_at.slice(0, 10)}&select=start_date&order=start_date.desc&limit=1`,
    );
    if (!leave) continue;
    await open(page, `/calendar?view=day&date=${leave.start_date}`);
    const first = person.full_name.split(" ")[0]!;
    const named = page
      .locator('[data-slot="calendar-on-leave"]:visible li')
      .filter({ hasText: first });
    expect(await named.count(), "who left is named on their day of leave").toBeGreaterThan(0);
    return walked(info, "a day with the leave of someone who left: 1");
  }
  walked(info, "a day with the leave of someone who left: 0");
});

test("the keyboard on a laptop: Me's lines show their whole ring, Shift+Tab stops in sight", async ({
  page,
}, info) => {
  test.skip(phone(info), "a laptop's");
  await open(page, "/me");
  let rings = 0;
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const at = document.activeElement;
      const name = at?.getAttribute("data-slot") ?? "";
      if (!at?.closest("main") || !name.startsWith("me-") || name === "me-sign-out") return null;
      return getComputedStyle(at).boxShadow;
    });
    if (ring === null) continue;
    expect(ring).toMatch(/0px 0px 0px 2px inset/);
    rings += 1;
  }
  expect(rings).toBeGreaterThan(2);

  await page.setViewportSize({ width: 960, height: 540 });
  await open(page, "/me/guide");
  await page.evaluate(() => {
    const all = [
      ...document.querySelectorAll<HTMLElement>("main a[href], main button, main summary"),
    ];
    all
      .filter((one) => one.offsetParent !== null)
      .at(-1)
      ?.focus();
  });
  let hidden = 0;
  for (let step = 0; step < 30; step += 1) {
    await page.keyboard.press("Shift+Tab");
    hidden += await page.evaluate(() => {
      const at = document.activeElement;
      if (!at?.closest("main")) return 0;
      const { top } = at.getBoundingClientRect();
      const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      return top < bar - 1 && getComputedStyle(at).position !== "fixed" ? 1 : 0;
    });
  }
  expect(hidden, "stops under the top bar").toBe(0);
  walked(info, `rings on Me: ${rings}; stops under the top bar in Help: ${hidden}`);
});

test("Help says what changed", async ({ page }, info) => {
  test.skip(ROLE === "staff", "nothing in the Crew's Help changes");
  const topics =
    ROLE === "owner"
      ? ([
          [
            "owner-report-stages",
            "since the month began or the deliverable was added, whichever is later",
          ],
          ["owner-report-month", "without those on hold"],
        ] as const)
      : ([
          ["admin-client-deliverables", "only for your Active clients"],
          ["admin-report", "the day you added it, whichever is later"],
        ] as const);
  for (const [topic, said] of topics) {
    await open(page, `/me/guide#${topic}`);
    await expect(page.locator("main").getByText(said).first(), topic).toBeVisible();
  }
  walked(info, `sentences of Help: ${topics.length}`);
});
