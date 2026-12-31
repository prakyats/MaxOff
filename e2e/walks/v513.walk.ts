import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { formatShortDay, istInstant, todayIST } from "../../src/core/time";
import {
  animationsSettled,
  approvalRowOf,
  expectNoHorizontalScroll,
  hydrated,
  phoneLooks,
  scrollByHand,
} from "../helpers";
import { type Api, asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { dayOf, linesOf, make, stands, type Who } from "./v513";

/**
 * v5.1.3 "Leaving early on one line", walked on the branch preview at the laptop width and at 375 px, as `owner`, on
 * practice people of the walk's own (`v513.ts`), made anew for each width. Afterwards `v513-clear`, as `owner`.
 *
 * 1. Approvals: no heading "Left early, not answered"; one line for each day, with Approve.
 * 2. A line opens: when they asked, when they left or the end the day gets, why; Back returns to the list.
 * 3. Approve, Undo, Approve: the day and the ask in one, ended when they asked. On a day approved before: the ask alone.
 * 4. Today: the same lines with the same words, the same number as on Approvals.
 * 5. Correct… from a line settles both.
 * 6. Somebody still waiting is on top, with the time, the reason, Stay and Approve; Stay answers them.
 */
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const presser = (page: Page, info: TestInfo) => async (target: Locator) => {
  await scrollByHand(page, target);
  await (isPhone(info) ? target.tap() : target.click());
};
const day = (who: Who) => formatShortDay(dayOf(who), todayIST());
const detail = (row: Locator) => row.locator('[data-slot="approval-detail"]');

test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "run as the Owner");

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
}

test("1 to 6: the lines, the opened day, Approve, Correct…, Today, and somebody still waiting", async ({
  page,
}, info) => {
  test.setTimeout(300_000);
  const press = presser(page, info);
  await open(page, HOME);
  const owner: Api = await asMember(page);
  const ids = await make(owner);
  const line = (who: Who) => approvalRowOf(page, "attendance", ids[who]);
  const says = {
    // On a day of another month the longest line has no weekday.
    kabir: `Late, leaving early · ${dayOf("kabir").slice(0, 7) === todayIST().slice(0, 7) ? day("kabir") : day("kabir").slice(4)}`,
    farah: `Leaving early · ${day("farah")}`,
    dev: `Leaving early · ${day("dev")}`,
  };

  // 4 first, while every line is there: Today's words are Approvals' own.
  await open(page, "/today");
  const needs = page.locator('[data-slot="today-approval-rows"] > li');
  await expect(needs.first()).toBeVisible();
  const today = (await needs.locator('[data-slot="approval-detail"]').allTextContents()).map(
    (words) => words.replace(/\s/g, " "),
  );
  const count = await page.locator('[data-slot="today-approvals"] h2').innerText();
  const seen = Object.values(says).filter((words) => today.includes(words));
  expect(
    today.filter((words) => /leaving early · (?:[A-Z][a-z]{2} )?\d/i.test(words)).sort(),
  ).toEqual([...seen].sort());
  await expect(page.getByText("Left early", { exact: true })).toHaveCount(0);
  walked(
    info,
    `4. Today: ${seen.length} of 3 lines among the rows shown; ${count.replace(/\s+/g, " ")}`,
  );

  // 1. Approvals, in full as from an alert.
  await open(page, "/approvals?all=all");
  await expect(page.getByText("Left early, not answered")).toHaveCount(0);
  for (const [who, words] of Object.entries(says) as [keyof typeof says, string][]) {
    await expect(detail(line(who))).toBeVisible();
    await expect(detail(line(who))).toHaveText(words);
    expect(await linesOf(detail(line(who))), `${words}: one line`).toBe(1);
    await expect(line(who).getByRole("button", { name: "Approve" })).toBeVisible();
  }
  await expectNoHorizontalScroll(page);
  walked(info, "1. three days, one line each, no heading of their own");

  // 2. The opened day.
  const sheet = page.locator('[data-slot="review-sheet"]');
  for (const [who, facts] of [
    [
      "kabir",
      [/Late\s*31 min · “Traffic”/, /Asked to leave\s*5:29 pm/, /End, once approved\s*5:29 pm/],
    ],
    ["farah", [/Asked to leave\s*5:29 pm/, /Left, not answered\s*5:46 pm/]],
    ["dev", [/Asked to leave\s*5:29 pm/, /End, once approved\s*5:29 pm/]],
  ] as const) {
    await press(line(who).locator('[data-slot="approval-row-open"]'));
    await expect(sheet).toBeVisible();
    for (const fact of facts) await expect(sheet).toContainText(fact);
    await expect(sheet).toContainText("“Tasks finished”");
    await expect(sheet).toContainText("This week");
    await animationsSettled(page);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await phoneLooks(page);
  }
  walked(info, "2. each opens to when they asked, the end and why; Back returns to the list");

  // 3. One Approve for both, taken back once.
  await press(line("kabir").getByRole("button", { name: "Approve" }));
  await press(page.getByRole("button", { name: "Undo" }));
  await expect(line("kabir")).toHaveAttribute("data-state", "waiting");
  expect((await stands(owner, ids.kabir, dayOf("kabir"))).ask).toBe("waiting");
  await phoneLooks(page);
  await press(line("kabir").getByRole("button", { name: "Approve" }));
  await expect
    .poll(async () => (await stands(owner, ids.kabir, dayOf("kabir"))).ask, { timeout: 40_000 })
    .toBe("approved");
  const settled = await stands(owner, ids.kabir, dayOf("kabir"));
  expect(settled.day).toBe("approved");
  expect(new Date(settled.ended!).getTime()).toBe(
    new Date(istInstant(dayOf("kabir"), "17:29")).getTime(),
  );
  await expect(line("kabir")).toHaveCount(0, { timeout: 20_000 });
  walked(info, "3. Approve, Undo, Approve: the day and the ask in one, ended at 5:29 pm");
  await press(line("dev").getByRole("button", { name: "Approve" }));
  await expect
    .poll(async () => (await stands(owner, ids.dev, dayOf("dev"))).ask, { timeout: 40_000 })
    .toBe("approved");
  await expect(line("dev")).toHaveCount(0, { timeout: 20_000 });
  walked(info, "3. on a day approved before: the ask alone");

  // 5. Correct… settles both.
  await press(line("farah").locator('[data-slot="approval-row-open"]'));
  await animationsSettled(page);
  await press(sheet.getByRole("button", { name: "Correct…" }));
  const dialog = page.getByRole("dialog", { name: /^Correct .+'s day$/ });
  await dialog.getByLabel("Reason").fill("The walk: the day counts");
  await press(dialog.getByRole("button", { name: "Save correction" }));
  await expect(dialog).toBeHidden({ timeout: 20_000 });
  const corrected = await stands(owner, ids.farah, dayOf("farah"));
  expect([corrected.day, corrected.ask]).toEqual(["corrected", "corrected"]);
  expect(new Date(corrected.ended!).getTime(), "the end stays as tapped").toBe(
    new Date(istInstant(dayOf("farah"), "17:46")).getTime(),
  );
  await expect(line("farah")).toHaveCount(0, { timeout: 20_000 });
  walked(info, "5. Correct… settles the day and the ask, the end as tapped");

  // 6. Somebody still waiting, on top.
  const waiting = approvalRowOf(page, "early-leave", ids.zoya);
  if ((await waiting.count()) === 0) {
    walked(info, "6. NOT WALKED: after 11:30 pm nobody's day still goes on");
    return;
  }
  await expect(detail(waiting)).toHaveText(/· waiting \d+ min$/);
  await expect(waiting).toContainText("Family function tonight");
  await expect(waiting.getByRole("button", { name: "Approve" })).toBeEnabled();
  await press(waiting.getByRole("button", { name: "Stay" }));
  await expect
    .poll(async () => (await stands(owner, ids.zoya, dayOf("zoya"))).ask, { timeout: 40_000 })
    .toBe("stay");
  await expect(waiting).toHaveCount(0, { timeout: 20_000 });
  walked(info, "6. waiting on top with the time, the reason, Stay and Approve; Stay answers");
});
