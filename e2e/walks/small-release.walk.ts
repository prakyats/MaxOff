import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { hydrated, scrollByHand } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";

/**
 * v4.29.0 "small repairs, and round shapes that fit" (25 Dec 2026), walked on the branch preview as the walk's
 * role (`WALK_ROLE`), at the laptop width and at 375 px, with real taps on the phone. Run it as staff, owner,
 * admin and staff again: the Crew claim two expenses, the Owner approves and pays one and rejects the other, and
 * the Crew read the answers. Nothing else is saved. Its log holds counts only. A step that meets nothing to look
 * at says 0: the browser tests make their own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const slot = (scope: Page | Locator, name: string) =>
  scope.locator(`[data-slot="${name}"]:visible`);

/** As main's helper has it: Soft's fade under the bell follows the scroll, so it has no end to wait for. */
const animationsSettled = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      if (animation.timeline !== document.timeline) return true;
      const iterations = animation.effect?.getComputedTiming().iterations;
      return iterations === Infinity || animation.playState !== "running";
    }),
  );

async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  await (phone(info) ? target.tap() : target.click());
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

/** The walk's two claims at this width: what the claimer types, and what an alert says of it. */
const claims = (info: TestInfo) => {
  const where = phone(info) ? "phone" : "laptop";
  return {
    paid: {
      typed: `WALK ${where} auto to the shoot Rs 45`,
      said: `WALK ${where} auto to the shoot`,
    },
    refused: { typed: `WALK ${where} bus 30`, said: `WALK ${where} bus` },
  };
};
type Claim = { id: string; note: string; state: string; member_id: string };
async function claimed(page: Page, info: TestInfo): Promise<Claim[]> {
  await page.goto(HOME);
  await hydrated(page);
  const { paid, refused } = claims(info);
  const api = await asMember(page);
  return api<Claim[]>(
    `expense_claims?select=id,note,state,member_id&order=created_at.desc&note=in.("${paid.typed}","${refused.typed}")`,
  );
}

/** Corner of the bar less the gap less the button's own: 0 when both turn round one centre. */
const offCentre = (button: Locator) =>
  button.evaluate((node) => {
    const corner = (part: Element) => {
      const { height, width } = part.getBoundingClientRect();
      return Math.min(
        parseFloat(getComputedStyle(part).borderTopLeftRadius),
        height / 2,
        width / 2,
      );
    };
    const bar = node.parentElement!;
    const gap = node.getBoundingClientRect().top - bar.getBoundingClientRect().top;
    return Math.abs(corner(bar) - gap - corner(node));
  });

test("an expense claim: the Crew add two, or read what came of them", async ({ page }, info) => {
  test.skip(ROLE !== "staff", "the Crew's own");
  const { paid, refused } = claims(info);
  const mine = await claimed(page, info);
  if (mine.length === 0) {
    await open(page, "/leave/expenses");
    for (const [what, amount] of [
      [paid.typed, "45"],
      [refused.typed, "30"],
    ] as const) {
      await press(page, info, page.getByRole("button", { name: "Add expense" }));
      const form = slot(page, "expense-claim-dialog");
      await form.getByLabel("Amount (₹)").fill(amount);
      await form.getByLabel("Category").click();
      await page.getByRole("option", { name: "Travel", exact: true }).click();
      await form.getByLabel("What was it for?").fill(what);
      await press(page, info, form.getByRole("button", { name: "Add claim" }));
      await expect(form).toBeHidden();
    }
    return walked(info, "claims added: 2");
  }
  if (mine.some(({ state }) => state === "submitted")) {
    return walked(info, `claims still waiting for the Owner: ${mine.length}`);
  }
  await open(page, "/notifications");
  const main = page.locator("main");
  const approved = main.getByText(new RegExp(`Travel · ${paid.said} · \\d+ \\w{3}$`));
  const settled = main.getByText(new RegExp(`Travel · ${paid.said} · \\d+ \\w{3} · paid on `));
  const rejected = main.getByText(new RegExp(`Travel · ${refused.said} · \\d+ \\w{3} · WALK over`));
  // Two alerts of one claim may share a line, which then says the newest.
  await expect(settled.first()).toBeVisible();
  await expect(rejected.first()).toBeVisible();
  await expect(main.getByText(/Rs 45|bus 30/)).toHaveCount(0);
  walked(
    info,
    `answers read: paid 1, rejected 1, approved on a line of its own ${await approved.count()}`,
  );
  await press(page, info, rejected.first());
  await expect(page).toHaveURL(/\/leave\/expenses/);
});

test("the Owner: the alert says what for and no amount; approve, reject, pay", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  test.setTimeout(120_000);
  const { paid, refused } = claims(info);
  const waiting = (await claimed(page, info)).filter(({ state }) => state === "submitted");
  if (waiting.length === 0) return walked(info, "claims waiting: 0 (run it as staff first)");
  expect(waiting).toHaveLength(2);

  await open(page, "/notifications");
  const main = page.locator("main");
  for (const { said } of [paid, refused]) {
    await expect(
      main.getByText(new RegExp(`Travel · ${said} · \\d+ \\w{3}`)).first(),
    ).toBeVisible();
  }
  await expect(main.getByText(/Rs 45|bus 30/)).toHaveCount(0);

  await open(page, "/approvals?all=expenses");
  const member = waiting[0]!.member_id;
  const row = (id: string) =>
    page
      .locator(`[data-slot="approval-row"][data-group="expenses"][data-member="${member}"]`)
      .filter({
        has: page.locator(`[data-slot="approval-row-open"]`),
        hasText: id,
      });
  const sheet = slot(page, "review-sheet");
  for (const { typed, amount, answer } of [
    { typed: paid.typed, amount: "₹45", answer: "Approve" },
    { typed: refused.typed, amount: "₹30", answer: "Reject…" },
  ]) {
    // Two widths of the walk may wait side by side: the claim is told by its words, on its panel.
    const rows = row(amount);
    const count = await rows.count();
    for (let at = 0; at < count; at += 1) {
      await press(page, info, rows.nth(at).locator('[data-slot="approval-row-open"]'));
      await expect(sheet).toBeVisible();
      await animationsSettled(page);
      if ((await sheet.getByText(typed).count()) > 0) break;
      await page.goBack();
      await expect(sheet).toBeHidden();
    }
    await expect(sheet, "the words as typed, whole").toContainText(typed);
    await expect(sheet).toContainText(amount);
    await press(page, info, sheet.getByRole("button", { name: answer }));
    if (answer === "Reject…") {
      const why = page.getByRole("dialog", { name: /Reject .*'s claim\?/ });
      await why.getByLabel("Reason").fill("WALK over");
      await press(page, info, why.getByRole("button", { name: "Reject claim" }));
      await expect(why).toBeHidden();
    }
    await expect(sheet).toBeHidden();
  }

  await open(page, `/people/${member}/month`);
  const claim = slot(page, "month-claim").filter({ hasText: paid.typed });
  await press(page, info, claim.locator('[data-slot="month-claim-mark-paid"]'));
  const question = page.getByRole("alertdialog", { name: "Mark this claim paid?" });
  await press(page, info, question.getByRole("button", { name: /^Mark/ }));
  await expect(question).toBeHidden();
  walked(info, "claims approved and paid: 1, rejected: 1");
});

test("Reports, Month: no empty strip, and the dots stand apart from the words", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  await open(page, "/reports/month");
  const card = slot(page, "month-expenses");
  await scrollByHand(page, card);
  const people = await slot(card, "month-expenses-person").count();
  const more = await slot(card, "month-expenses-more").count();
  const under = await card.evaluate((node) => {
    const parts = [...node.children].filter((part) => part.getBoundingClientRect().height > 0);
    return (parts.at(-1)?.textContent ?? "").trim().length;
  });
  expect(under, "the card's last part says something").toBeGreaterThan(0);
  const earlier = (await slot(card, "month-expenses-count").allInnerTexts()).join("");
  expect(earlier).not.toMatch(/\S·|·\S/);
  const review = await slot(page, "team-month-waiting-page").allInnerTexts();
  for (const words of review.filter((each) => each.trim() !== "Approvals")) {
    expect(words.replaceAll("\u00a0", " ")).toMatch(/ · Approvals$/);
  }
  walked(info, `Expenses to pay: ${people} people, more ${more}; days to review ${review.length}`);
});

test("a person's Leave: every past row says how it stands", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's view of a person");
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const taken = await api<{ member_id: string }[]>(
    "leave_requests?select=member_id&state=eq.approved&end_date=lt.now()&order=end_date.desc&limit=30",
  );
  let rows = 0;
  for (const member of [...new Set(taken.map(({ member_id }) => member_id))].slice(0, 3)) {
    await open(page, `/people/${member}/leave`);
    const past = page
      .locator("main section")
      .filter({ has: page.getByText("Past", { exact: true }) });
    const states = await past
      .locator('[data-slot="leave-row"] [data-slot="leave-row-state"]')
      .allInnerTexts();
    for (const state of states) expect(state.trim(), "a past row without its state").not.toBe("");
    rows += states.length;
  }
  walked(info, `past rows of leave read: ${rows}`);
});

test("Billing on a narrow phone: the line under Planned deliverables is whole", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "money is the Owner's");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const [project] = await api<{ id: string; client_id: string }[]>(
    "projects?select=id,client_id&state=eq.in_progress&recurrence=in.(monthly,weekly)&order=created_at.desc&limit=1",
  );
  if (!project) return walked(info, "projects with Billing: 0");
  if (phone(info)) await page.setViewportSize({ width: 360, height: 800 });
  await open(page, `/clients/${project.client_id}/projects/${project.id}#project-billing`);
  const line = page.getByText("Each one's value: its own, or a share of the amount");
  await expect(line).toBeVisible();
  expect(await line.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  walked(info, "Billing's line, whole: 1");
});

test("a client's missing dates: No date stands level with + Date on a laptop", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "the client's Admin");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const clients = await api<{ id: string }[]>("clients?select=id&state=eq.active&limit=12");
  let rows = 0;
  for (const { id } of clients) {
    await open(page, `/clients/${id}`);
    for (const row of await slot(page, "client-needs-dates-item").all()) {
      await scrollByHand(page, row);
      const middle = async (part: Locator) => {
        const at = (await part.boundingBox())!;
        return at.y + at.height / 2;
      };
      const off =
        (await middle(slot(row, "list-row-chips"))) - (await middle(row.getByRole("button")));
      if (phone(info)) expect(off, "beside the name, above + Date").toBeLessThan(0);
      else expect(Math.abs(off), "No date and + Date").toBeLessThan(2);
      rows += 1;
    }
    if (rows > 0) break;
  }
  walked(info, `rows without a date: ${rows}`);
});

test("in every switch the chosen button follows the shape of its bar", async ({ page }, info) => {
  test.setTimeout(120_000);
  const pages = {
    owner: ["/notifications", "/reports/client-work", "/reports/revenue", "/settings/templates"],
    admin: ["/notifications", "/settings/custom-fields", "/leave", "/calendar?view=month"],
    staff: ["/notifications", "/leave", "/leave/extra-work"],
  }[ROLE as "owner" | "admin" | "staff"];
  let switches = 0;
  for (const path of pages) {
    await open(page, path);
    for (const chosen of await page.locator('main [class*="bg-segment"]:visible').all()) {
      expect(await offCentre(chosen), path).toBeLessThan(0.6);
      switches += 1;
    }
  }
  expect(switches).toBeGreaterThan(1);
  walked(info, `switches measured: ${switches}`);
});

test("the laptop's side menu: as much room on the left of its lines as on their right", async ({
  page,
}, info) => {
  test.skip(phone(info), "a laptop's");
  await open(page, HOME);
  const room = () =>
    page.evaluate(() => {
      const menu = document.querySelector('[data-slot="sidebar"]')!.getBoundingClientRect();
      const line = document.querySelector('[data-slot="sidebar"] nav a')!.getBoundingClientRect();
      return [line.left, menu.right - line.right].map(Math.round);
    });
  const [left = 0, right = 0] = await room();
  expect(Math.abs(left - right), `${left} and ${right}`).toBeLessThanOrEqual(1);
  walked(info, `the menu's room: ${left} left, ${right} right`);
});

test("Help says what changed", async ({ page }, info) => {
  test.skip(ROLE === "admin", "nothing in the Admin's Help changes");
  const topics =
    ROLE === "owner"
      ? ([
          ["owner-expenses", "one typed into the words is left out there"],
          ["owner-report-stages", "and under the rows as “Who to ask” on a phone"],
        ] as const)
      : ([["expense-status", "one you typed into the words is left out there"]] as const);
  for (const [topic, said] of topics) {
    await open(page, `/me/guide#${topic}`);
    const quotes = said.replace(/[“”]/g, '["“”]');
    await expect(page.locator("main").getByText(new RegExp(quotes)).first(), topic).toBeVisible();
  }
  walked(info, `sentences of Help: ${topics.length}`);
});
