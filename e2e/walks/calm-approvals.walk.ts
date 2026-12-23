import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { formatShortDay, todayIST } from "../../src/core/time";
import { expectNoHorizontalScroll, hydrated, scrollByHand, scrollPlace } from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  CLAIM_FOR,
  CUT,
  FILES,
  LEAVE_WHY,
  NOTE,
  OPEN,
  PLACE,
  TO_CHECK,
  VISIT,
  type WalkLeave,
  type WalkTask,
  WITH_FILES,
  WORKED_ON,
} from "./calm-approvals-items";
import { justLooking } from "./role";

/**
 * The calm Approvals and the Crew's week (owner 22 and 23 Dec 2026), walked as a person does on the branch
 * preview (docs/handoff/calm-approvals-owner-walk-script.md), as the walk's role (`WALK_ROLE`: the Owner;
 * an Admin, whose Approvals is as it was; the Crew member, whose week changed), at the laptop width and at
 * 375 px, with real taps on the phone. Staging's data is whatever it is, so the walk opens **every kind
 * that waits**, checks what opens and goes Back to the same place, then does the script's steps on the
 * walk's own items (`calm-approvals-items.walk.ts`). It decides nothing: its one Approve is taken back
 * with Undo. It says how many of each kind it saw (kinds and counts only: CI's logs are public).
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const sheet = (page: Page) => page.locator('[data-slot="review-sheet"]:visible').first();

function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

/** Opens `target` where it stands, checks what opened, then Back to the same place on the same screen. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  opened: () => Promise<void>,
): Promise<void> {
  const home = page.url();
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await opened();
  await page.goBack();
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  await expect(page).toHaveURL(home);
  await hydrated(page);
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place",
    })
    .toBeLessThanOrEqual(2);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

const groupOf = (page: Page, id: string) =>
  page.locator(`main [data-slot="approval-group"][data-group="${id}"]`);
const opener = (row: Locator) => row.locator('[data-slot="approval-row-open"]');
const taskNamed = async (api: Api, title: string) =>
  (await api<WalkTask[]>(OPEN.tasks)).find((task) => task.title === title);
const NOT_MADE = "not made yet: run calm-approvals-items as admin, owner, then staff";

test("Approvals: every kind that waits, each opening what its line left out, and Back", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew has no Approvals");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/approvals");
  const main = page.locator("main");
  await expectNoHorizontalScroll(page);

  const groups = main.locator('[data-slot="approval-group"]');
  // What waits, or that nothing does, is on screen before it is counted.
  await expect(groups.first().or(main.getByText("Nothing waiting."))).toBeVisible();
  const seen: string[] = [];
  for (let at = 0; at < (await groups.count()); at += 1) {
    const group = groups.nth(at);
    const id = (await group.getAttribute("data-group")) ?? "";
    const waits = Number(await group.locator('[data-slot="approval-count"]').textContent());
    seen.push(id);
    walked(info, `Approvals, ${id}`, waits);
    if (ROLE === "admin") {
      // As it was: two actions a row.
      const row = group.locator('[data-slot="approval-row"]').first();
      await expect(row.getByRole("button", { name: "Review" })).toBeVisible();
      await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
      await openAndBack(page, info, row.getByRole("button", { name: "Review" }), async () => {
        await expect(sheet(page).locator('[data-slot="review-approve"]')).toBeVisible();
      });
      continue;
    }
    // Leaving early is decided on its row, and has no panel here.
    if (id.startsWith("early-leave")) continue;
    const rows = group.locator('[data-slot="approval-row"]');
    const all = group.locator('[data-slot="approval-show-all"]');
    if ((await all.count()) === 1) {
      await expect(rows).toHaveCount(3);
      const steps = await page.evaluate(() => history.length);
      await scrollByHand(page, all);
      await press(info, all);
      await expect(rows).toHaveCount(waits);
      expect(await page.evaluate(() => history.length)).toBe(steps);
    }
    await expect(rows.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);
    await expect(rows.first().getByRole("button", { name: "Approve", exact: true })).toHaveCount(
      /^(extra-work|expenses)$/.test(id) ? 0 : 1,
    );
    await openAndBack(
      page,
      info,
      rows.first().locator('[data-slot="approval-row-open"]'),
      async () => {
        // The panel decides: its one solid button, or extra work's "Decide…".
        await expect(
          sheet(page).getByRole("button", {
            name: id === "extra-work" ? "Decide…" : "Approve",
            exact: true,
          }),
        ).toBeVisible();
      },
    );
  }
  if (seen.length === 0) {
    await expect(main).toContainText("Nothing waiting. You're clear.");
    walked(info, "Approvals, nothing waiting", 0);
  }
  expect(new Set(seen).size, "each kind has one group").toBe(seen.length);
  expect(errors, "no script error on the way").toEqual([]);
});

test("the Owner's steps on the walk's own items: a panel's Approve taken back, Approve all left, files by name", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's own steps");
  test.setTimeout(180_000);
  await open(page, "/approvals");
  const api = await asMember(page);
  const waiting = async () =>
    (await api<WalkLeave[]>(OPEN.leave)).filter((one) => one.state === "submitted");
  const leaves = await waiting();
  test.skip(leaves.length === 0, NOT_MADE);

  // 4. A group of more than four opens in place.
  const leave = groupOf(page, "leave");
  const rows = leave.locator('[data-slot="approval-row"]');
  const count = Number(await leave.locator('[data-slot="approval-count"]').textContent());
  expect(count).toBeGreaterThan(4);
  await expect(rows).toHaveCount(3);
  await press(info, leave.locator('[data-slot="approval-show-all"]'));
  await expect(rows).toHaveCount(count);

  // …and stays open: from a lower line to the person's page and back, he is on that line again.
  const lower = rows.last();
  await scrollByHand(page, opener(lower));
  await press(info, opener(lower));
  await press(info, sheet(page).getByRole("link", { name: /'s leave$/ }));
  await expect(page).toHaveURL(/\/people\/[^/]+\/leave$/);
  await hydrated(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/approvals$/);
  await hydrated(page);
  if (await sheet(page).isVisible()) await page.goBack();
  await expect(rows).toHaveCount(count);
  await expect(lower).toBeInViewport();

  // 3. The dates on the line, the reason in its panel; Approve there, then Undo: it waits again.
  const long = leaves.find((one) => one.start_date !== one.end_date)!;
  const row = rows.filter({ hasText: formatShortDay(long.end_date, todayIST()) }).first();
  await scrollByHand(page, opener(row));
  await press(info, opener(row));
  await expect(sheet(page)).toContainText(LEAVE_WHY);
  await press(info, sheet(page).locator('[data-slot="review-approve"]'));
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "approved");
  await press(info, page.getByRole("button", { name: "Undo" }));
  await expect(row).toHaveAttribute("data-state", "waiting");

  // 5. Approve all… opens the group behind its question; Cancel approves nothing.
  await open(page, "/approvals");
  await expect(rows).toHaveCount(3);
  await press(info, leave.getByRole("button", { name: "Approve all…" }));
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(`Approve all ${count} requests?`);
  await expect(rows).toHaveCount(count);
  await press(info, question.getByRole("button", { name: "Cancel" }));
  await expect(question).toBeHidden();
  await expect(leave.locator('[data-slot="approval-row"][data-state="waiting"]')).toHaveCount(
    count,
  );

  // 6. An expense and an overtime note: ›, no button; the panel says the rest and decides.
  for (const [id, says, decide] of [
    ["expenses", CLAIM_FOR, "Approve"],
    ["extra-work", WORKED_ON, "Decide…"],
  ] as const) {
    const lines = opener(groupOf(page, id).locator('[data-slot="approval-row"]'));
    let ours = false;
    for (let at = 0; !ours && at < (await lines.count()); at += 1) {
      await openAndBack(page, info, lines.nth(at), async () => {
        await expect(sheet(page).getByRole("button", { name: decide, exact: true })).toBeVisible();
        ours = ((await sheet(page).textContent()) ?? "").includes(says);
        if (ours && id === "expenses") {
          await expect(sheet(page)).toContainText("No receipt photo.");
        }
      });
    }
    expect(ours, `a line of ${id} opens the walk's own`).toBe(true);
  }

  // 7. The files handed in, by name, each opening in Drive in a tab of its own (Google's side is answered
  // here: the Owner's walk opens it for real, signed in to Drive).
  await page
    .context()
    .route(/^https:\/\/drive\.google\.com\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "Drive" }),
    );
  const poster = groupOf(page, "tasks")
    .locator('[data-slot="approval-row"]')
    .filter({ hasText: WITH_FILES });
  await openAndBack(page, info, opener(poster), async () => {
    await expect(sheet(page)).toContainText(NOTE);
    await expect(sheet(page)).toContainText(`Files · ${FILES.length}`);
    for (const name of FILES) {
      await expect(sheet(page).getByRole("link", { name })).toBeVisible();
    }
    const tab = page.waitForEvent("popup");
    await press(info, sheet(page).getByRole("link", { name: FILES[0] }));
    const drive = await tab;
    await expect(drive).toHaveURL(/^https:\/\/drive\.google\.com\/file\/d\/[^/]+\/view$/);
    await drive.close();
  });

  // 11. A laptop has the people on the left, expenses and tasks on the right; a phone one column.
  const [people, work] = [
    (await leave.boundingBox())!,
    (await groupOf(page, "expenses").boundingBox())!,
  ];
  if (phone(info)) expect(work.x).toBe(people.x);
  else expect(work.x).toBeGreaterThan(people.x + people.width);

  // 8. Today: a line of Needs you opens the same panel; "+n more" opens Approvals with every line open.
  await open(page, "/today");
  await openAndBack(
    page,
    info,
    page.locator('main [data-slot="today-approval-rows"] [data-slot="approval-row-open"]').first(),
    async () => {
      await expect(sheet(page)).toBeVisible();
    },
  );
  // What an Admin still has to check is in This week (behind "See the week" when the week is full).
  const toCheck = page
    .locator('main [data-slot="day-week"] [data-slot="week-row"]:visible')
    .filter({ hasText: TO_CHECK });
  walked(info, "Today, This week, work an Admin still has to check", await toCheck.count());
  await press(info, page.locator('main [data-slot="today-see-all-approvals"] a:visible'));
  await expect(page).toHaveURL(/\/approvals\?all=all$/);
  await hydrated(page);
  await expect(rows).toHaveCount(count);
  await expect(page.locator('main [data-slot="approval-show-all"]')).toHaveCount(0);
  // What is open stays open while the screen is; from another page the menu opens Approvals calm.
  await press(info, page.locator('nav a[href="/today"]:visible').first());
  await expect(page).toHaveURL(/\/today$/);
  await hydrated(page);
  await press(info, page.locator('nav a[href="/approvals"]:visible').first());
  await expect(page).toHaveURL(/\/approvals$/);
  await expect(rows).toHaveCount(3);
  expect((await waiting()).length, "nothing was decided").toBe(leaves.length);
});

test("the Admin's own task to check: Review and Approve, as before", async ({ page }, info) => {
  test.skip(ROLE !== "admin", "the Admin's own step");
  await open(page, "/approvals");
  const api = await asMember(page);
  const task = await taskNamed(api, TO_CHECK);
  test.skip(task?.state !== "submitted", NOT_MADE);
  const row = groupOf(page, "tasks")
    .locator('[data-slot="approval-row"]')
    .filter({ hasText: TO_CHECK });
  await expect(row.getByRole("button", { name: "Approve", exact: true })).toBeVisible();
  await openAndBack(page, info, row.getByRole("button", { name: "Review" }), async () => {
    await expect(sheet(page)).toContainText(NOTE);
  });
});

test("the Crew's week: when, then the name, with the place and the client under it", async ({
  page,
}, info) => {
  test.skip(ROLE !== "staff", "the Crew member's own step");
  await open(page, "/my-day");
  const api = await asMember(page);
  const visit = await taskNamed(api, VISIT);
  test.skip(!visit, NOT_MADE);
  // Tasks' own week leaves out what its list says (the calm Tasks), so their tasks stand here alone.
  for (const [path, slot] of [["/my-day", "my-day-events"]]) {
    await open(page, path!);
    const week = page.locator(`main [data-slot="${slot}"]:visible`);
    const line = (title: string) =>
      week.locator('[data-slot="week-row"]').filter({ hasText: title });
    await expect(line(VISIT).locator('[data-slot="week-row-when"]')).toHaveText("4 – 5 pm");
    // The place, then whom it is for (an Admin who runs no client yet made it without one).
    await expect(line(VISIT).locator('[data-slot="week-row-detail"]')).toContainText(
      visit!.client_id ? `${PLACE} · ` : PLACE,
    );
    await expect(line(CUT).locator('[data-slot="week-row-when"]')).toHaveText("Due 6 pm");
    // No label and no arrow: the whole line opens.
    await expect(week.locator('[data-slot="week-row"] svg')).toHaveCount(0);
    walked(
      info,
      `${path}, this week's lines`,
      await week.locator('[data-slot="week-row"]').count(),
    );
    walked(info, `${path}, holidays`, await week.locator('[data-kind="holiday"]').count());
    await openAndBack(page, info, line(VISIT).getByRole("link"), async () => {
      await expect(page).toHaveURL(new RegExp(`/tasks/${visit!.id}$`));
      await hydrated(page);
      await expect(page.locator("main")).toContainText(VISIT);
    });
  }
});

test("the guide says what the Approvals screen shows", async ({ page }) => {
  test.skip(ROLE !== "owner", "an Admin's topic did not change");
  await open(page, "/me/guide");
  await page.getByText("Read the Approvals screen", { exact: true }).first().click();
  await expect(page.locator("main")).toContainText(
    "Each line is a name and the one fact that decides it",
  );
});
