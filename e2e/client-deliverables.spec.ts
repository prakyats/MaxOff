import type { Locator, Page, Route, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  runInstalled,
  signIn,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { addISTDays, formatIST, istDayStart, systemClock, todayIST } from "../src/core/time";

/**
 * A client's month (owner 30 Nov 2026; v3.9; the calm Clients, 23 Dec 2026). **The Owner** has the
 * numbers card first on Work, as since 30 Nov. **The client's Admin** has one line, "December · 1 of 3
 * done", and the panel it opens: the ring and what is not done, the bar that adds
 * up, a row per project, what is stuck and sent back only when something is; the months beside it and
 * the Custom range sheet change it in place, adding no history (§14.2 d; back closes the layers).
 * Another Admin and Crew get none of it: not in the HTML, not in the
 * page's data. Counts only, never an amount. And By Admin's phone targets (Reports).
 */

const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** "December": a month of this year; with its year when it is another's. */
const monthNamed = (day: string) =>
  formatIST(istDayStart(day), day.slice(0, 4) === todayIST().slice(0, 4) ? "MMMM" : "MMMM yyyy");
const thisMonth = () => monthNamed(todayIST());
/** The Owner's card names its month in full (locked drawing, page 4): "December 2026". */
const thisMonthInFull = () => formatIST(istDayStart(todayIST()), "MMMM yyyy");
const lastMonth = () => monthNamed(addISTDays(`${todayIST().slice(0, 8)}01`, -1));

/** An Active client run by the seeded Admin, with one project of three deliverables this month:
 * one done, one planned for today and, past the 1st, one overdue. */
async function summaryClient(
  info: TestInfo,
): Promise<{ id: string; name: string; overdue: boolean }> {
  const name = `Summary client ${info.project.name} ${info.title.slice(0, 24)}`;
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
    client_id: client.id,
  });
  const project = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: client.id,
    name: "Summary project",
    recurrence: "monthly",
    stages: [],
    items: ["Summary done", "Summary today", "Summary late"],
  });
  const today = todayIST();
  const firstOfMonth = `${today.slice(0, 8)}01`;
  // The late one sits on the 1st (overdue from the 2nd on); on the 1st itself it is just today's.
  const overdue = today !== firstOfMonth;
  const items = await serviceSelect<{ id: string; title: string }>(
    `project_items?project_id=eq.${project}&select=id,title`,
  );
  const idOf = (title: string) => items.find((item) => item.title === title)!.id;
  await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: today });
  await serviceUpdate(`project_items?id=eq.${idOf("Summary late")}`, {
    planned_date: overdue ? firstOfMonth : today,
  });
  await serviceUpdate(`project_items?id=eq.${idOf("Summary done")}`, {
    state: "done",
    done_at: systemClock().toISOString(),
    done_by: await memberIdOf(USERS.admin.email),
  });
  return { id: client.id, name, overdue };
}

const summary = (page: Page) => page.locator('[data-slot="client-deliverables"]');

/** The month's line on Work, and the panel it opens. */
const monthRow = (page: Page) => page.locator('[data-slot="client-month-row"]');
const panel = (page: Page) =>
  page.locator('[data-slot="review-sheet"]:has([data-slot="client-month"])');

async function openMonth(page: Page) {
  await monthRow(page).getByRole("button").click();
  await expect(panel(page)).toBeVisible();
  // Slid in: on a laptop it comes from the right, and mid-slide it reaches past the edge.
  await animationsSettled(page);
  return panel(page);
}

/** What the bar's parts are, in per cent: they add up to the planned. */
async function barTotal(month: Locator): Promise<number> {
  const parts = await month
    .locator('[data-slot="client-month-bar"] [data-part]')
    .evaluateAll((spans) =>
      spans.map((span) => Number.parseFloat((span as HTMLElement).style.width)),
    );
  return parts.reduce((sum, width) => sum + width, 0);
}

/** v3.0.2: an Active client whose three deliverables this month have no planned date, one done. */
async function undatedClient(info: TestInfo): Promise<{ id: string; name: string }> {
  const name = `Undated client ${info.project.name} ${info.title.slice(0, 24)}`;
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
    client_id: client.id,
  });
  const project = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: client.id,
    name: "Undated project",
    recurrence: "monthly",
    stages: [],
    items: ["Undated done", "Undated two", "Undated three"],
  });
  await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: null });
  await serviceUpdate(`project_items?project_id=eq.${project}&title=eq.Undated%20done`, {
    state: "done",
    done_at: systemClock().toISOString(),
    done_by: await memberIdOf(USERS.admin.email),
  });
  return { id: client.id, name };
}

test.describe("the Owner's client deliverable summary", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("this month's deliverables at a glance; the period switches in place", async ({
    page,
  }, info) => {
    const client = await summaryClient(info);
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const section = summary(page);
      await expect(section.getByRole("heading", { name: "Deliverables summary" })).toBeVisible();
      // Locked drawing (page 4; owner 10 Dec 2026): the header names the client's Admin.
      await expect(page.locator('[data-slot="client-header-runner"]:visible')).toHaveText(
        /^Admin \S/,
      );
      await expect(section.getByRole("button", { name: "Custom range" })).toBeVisible();
      await expect(section.locator('[data-slot="summary-period-label"]')).toHaveText(
        thisMonthInFull(),
      );
      // One done, one due today (on track) and, past the 1st, one overdue (v3.4 at a glance): the
      // ring, its counts, and the bar's parts adding up to the planned.
      await expect(section.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        "1 of 3 done (33%)",
      );
      const count = (part: string) =>
        section.locator(`[data-slot="admin-card-count"][data-part="${part}"] strong`);
      await expect(count("overdue")).toHaveText(client.overdue ? "1" : "0");
      await expect(count("onTrack")).toHaveText(client.overdue ? "1" : "2");
      const parts = await section
        .locator('[data-slot="summary-bar"] [data-part]')
        .evaluateAll((spans) =>
          spans.map((span) => Number.parseFloat((span as HTMLElement).style.width)),
        );
      expect(parts.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100);
      if (client.overdue) {
        await expect(
          section.locator('[data-slot="summary-bar"] [data-part="overdue"]'),
        ).toHaveAttribute("style", /width: ?33\./);
      } else {
        await expect(
          section.locator('[data-slot="summary-bar"] [data-part="overdue"]'),
        ).toHaveCount(0);
      }
      // Counts only (invariant 2).
      await expect(section).not.toContainText("₹");

      // v3.9 (locked 3 Dec 2026): one row per project, then the stuck and sent-back lines.
      const project = section.locator('[data-slot="summary-project"]');
      await expect(project).toHaveCount(1);
      await expect(project).toContainText("Summary project");
      await expect(project).toContainText("Monthly");
      await expect(project.locator('[data-slot="summary-project-key"]')).toHaveText(
        client.overdue ? "1 overdue" : "2 on track",
      );
      await expect(section.locator('[data-slot="summary-stuck"]')).toContainText(
        "Nothing stuck over 3 days",
      );
      await expect(section.locator('[data-slot="summary-sent-back"]')).toContainText(
        "Not sent back this month",
      );

      // A past month through the arrows looks the same; Custom range in its sheet. The address
      // stays as it was.
      const url = page.url();
      await section.getByRole("button", { name: "Previous month" }).click();
      await expect(section.locator('[data-slot="summary-period-label"]')).not.toHaveText(
        thisMonthInFull(),
      );
      await expect(section.locator('[data-slot="summary-projects-empty"]')).toBeVisible();
      await expect(section.locator('[data-slot="summary-stuck"]')).toBeVisible();
      await expect(section.locator('[data-slot="summary-sent-back"]')).toContainText(
        "Not sent back in",
      );
      await section.getByRole("button", { name: "Custom range" }).click();
      const range = page.locator('[data-slot="summary-custom-range"]');
      await range.getByLabel("From", { exact: true }).fill(addISTDays(todayIST(), -400));
      await range.getByRole("button", { name: "Show", exact: true }).click();
      await expect(range).toHaveCount(0);
      await expect(section).toContainText("(up to a year)");
      await expect(
        section.locator('[data-slot="summary-glance"], [data-slot="summary-empty"]'),
      ).toBeVisible();
      expect(page.url()).toBe(url);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test.describe("before the card is live", () => {
    test.use({ serviceWorkers: "block" });

    for (const [button, answer] of [
      ["Previous month", '[data-slot="summary-projects-empty"]'],
      ["Custom range", '[data-slot="summary-custom-range"]'],
    ] as const) {
      test(`${button}: a tap is held, and made once the card is live`, async ({ page }, info) => {
        const client = await summaryClient(info);
        try {
          // The page's own code waits: the card is drawn, and nothing on it can answer.
          const held: Route[] = [];
          let flow = false;
          await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
            if (flow) return route.fallback();
            held.push(route);
          });
          await page.goto(`/clients/${client.id}`, { waitUntil: "commit" });
          const target = summary(page).getByRole("button", { name: button });
          await expect(target).toBeVisible();
          await expect(target, "the tap comes first").not.toHaveAttribute("data-live");
          await target.scrollIntoViewIfNeeded();
          const box = await target.boundingBox();
          if (!box) throw new Error(`${button} is not on screen`);
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          flow = true;
          for (const route of held.splice(0)) await route.fallback();
          await expect(page.locator(answer), "the held tap was made").toBeVisible();
        } finally {
          await removeClientFixture(client.name);
        }
      });
    }
  });

  test.describe("a refused read", () => {
    // Once the app's worker is in charge, requests pass through it and the refusal below never sees them.
    test.use({ serviceWorkers: "block" });

    test("a read that fails says so on the card; Try again reads it", async ({ page }, info) => {
      const client = await summaryClient(info);
      try {
        await page.goto(`/clients/${client.id}`);
        await hydrated(page);
        const section = summary(page);
        // The next period's read (a server action, sent to the page's own address) is refused once.
        let refused = false;
        await page.route(new RegExp(`/clients/${client.id}$`), (route) => {
          if (route.request().method() !== "POST" || refused) return route.fallback();
          refused = true;
          return route.abort();
        });
        await section.getByRole("button", { name: "Previous month" }).click();
        const error = section.locator('[data-slot="summary-error"]');
        await expect(error).toContainText("Couldn't load the summary.");
        expect(refused, "the read was refused").toBe(true);
        await error.getByRole("button", { name: "Try again" }).click();
        await expect(error).toHaveCount(0);
        await expect(section.locator('[data-slot="summary-empty"]')).toBeVisible();
      } finally {
        await removeClientFixture(client.name);
      }
    });
  });

  test("v3.9 walk: Sent back opens those send-backs over the card; the period stays", async ({
    page,
  }, info) => {
    const client = await summaryClient(info);
    try {
      // One send-back now (this month) of "Summary late", with its reason.
      const [item] = await serviceSelect<{ id: string; org_id: string }>(
        `project_items?title=eq.Summary%20late&project_id=in.(${(
          await serviceSelect<{ id: string }>(`projects?client_id=eq.${client.id}&select=id`)
        )
          .map((project) => project.id)
          .join(",")})&select=id,org_id`,
      );
      await serviceInsert("item_reviews", {
        org_id: item!.org_id,
        item_id: item!.id,
        decision: "rejected",
        reason: "Recut the ending",
        reviewer_id: await memberIdOf(USERS.owner.email),
      });
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const section = summary(page);
      const label = section.locator('[data-slot="summary-period-label"]');
      const line = section.locator('[data-slot="summary-sent-back"]');
      const sheet = page.locator('[data-slot="history-sheet"]');

      // A past month: nothing sent back; the sheet says so, and closing it keeps that month.
      await section.getByRole("button", { name: "Previous month" }).click();
      await expect(label).not.toHaveText(thisMonthInFull());
      const month = (await label.textContent()) ?? "";
      await expect(line).toContainText("Not sent back in");
      await line.click();
      await expect(sheet).toContainText("Nothing sent back in");
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(label).toHaveText(month);
      await expect(line).toContainText("Not sent back in");

      // This month: the line counts one, and the sheet lists that send-back with its reason.
      await section.getByRole("button", { name: "Next month" }).click();
      await expect(label).toHaveText(thisMonthInFull());
      await expect(line).toContainText("Sent back once this month");
      await line.click();
      await expect(sheet.locator('[data-slot="activity-row"]')).toHaveCount(1);
      await expect(sheet).toContainText("sent back Summary late (Summary project)");
      await expect(sheet).toContainText("Recut the ending");
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(label).toHaveText(thisMonthInFull());
      await expect(line).toContainText("Sent back once this month");
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("v3.0.2: deliverables with no date count, in amber, never as nothing planned", async ({
    page,
  }, info) => {
    const client = await undatedClient(info);
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const section = summary(page);
      await expect(section.locator('[data-slot="summary-empty"]')).toHaveCount(0);
      await expect(section.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        "1 of 3 done (33%)",
      );
      const noDate = section.locator('[data-slot="admin-card-count"][data-part="noDate"]');
      await expect(noDate.locator("strong")).toHaveText("2");
      await expect(noDate.locator("strong")).toHaveClass(/text-attention/);
      await expect(
        section.locator('[data-slot="summary-bar"] [data-part="noDate"]'),
      ).toHaveAttribute("style", /width: ?66\./);
      const parts = await section
        .locator('[data-slot="summary-bar"] [data-part]')
        .evaluateAll((spans) =>
          spans.map((span) => Number.parseFloat((span as HTMLElement).style.width)),
        );
      expect(parts.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100);
      // Nothing wider than the screen at 375 and 430.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("installed: back closes Custom range; the arrows and Show add no history; one back leaves the client", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await summaryClient(info);
    try {
      await runInstalled(page);
      await page.goto("/clients");
      await hydrated(page);
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const section = summary(page);
      await section.getByRole("button", { name: "Custom range" }).click();
      const range = page.locator('[data-slot="summary-custom-range"]');
      await expect(range).toBeVisible();
      await page.goBack();
      await expect(range).toHaveCount(0);
      await expect(section).toBeVisible();
      await section.getByRole("button", { name: "Previous month" }).click();
      await section.getByRole("button", { name: "Next month" }).click();
      await expect(section.locator('[data-slot="summary-period-label"]')).toHaveText(
        thisMonthInFull(),
      );
      // Owner's audit (8 Dec 2026): Show and "This month" close the sheet and add no history.
      await section.getByRole("button", { name: "Custom range" }).click();
      await expect(range).toBeVisible();
      await range.getByRole("button", { name: "Show", exact: true }).click();
      await expect(range).toHaveCount(0);
      await section.getByRole("button", { name: "Custom range" }).click();
      await range.getByRole("button", { name: "This month", exact: true }).click();
      await expect(range).toHaveCount(0);
      await expect(section.locator('[data-slot="summary-period-label"]')).toHaveText(
        thisMonthInFull(),
      );
      await expectBackStack(page, [{ url: /\/clients$/ }]);
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("a client's month: its Admin, one line and its panel", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("an Admin: one line on Work, its numbers in a panel; the period switches in place", async ({
    page,
  }, info) => {
    const client = await summaryClient(info);
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      await expect(monthRow(page)).toContainText(thisMonth());
      await expect(monthRow(page)).toContainText("1 of 3 done");
      const url = page.url();
      const month = await openMonth(page);
      await expect(month.getByRole("heading", { name: thisMonth(), exact: true })).toBeVisible();
      await expect(month).toContainText(client.name);
      // One done, one due today (on track) and, past the 1st, one late: the ring, what is not done
      // (each only above zero), and the bar's parts adding up to the planned.
      await expect(month.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        "1 of 3 done (33%)",
      );
      const count = (part: string) =>
        month.locator(`[data-slot="client-month-glance"] [data-part="${part}"] dd`);
      await expect(count("on_track")).toHaveText(client.overdue ? "1" : "2");
      if (client.overdue) await expect(count("late")).toHaveText("1");
      else await expect(count("late")).toHaveCount(0);
      await expect(count("no_date")).toHaveCount(0);
      await expect(count("on_hold")).toHaveCount(0);
      expect(await barTotal(month)).toBeCloseTo(100);
      await expect(
        month.locator('[data-slot="client-month-bar"] [data-part="overdue"]'),
      ).toHaveCount(client.overdue ? 1 : 0);
      // Counts only (invariant 2).
      await expect(month).not.toContainText("₹");

      // One row per project with its one word; nothing stuck, nothing sent back: no such rows.
      const project = month.locator('[data-slot="client-month-project"]');
      await expect(project).toHaveCount(1);
      await expect(project).toContainText("Summary project");
      await expect(project).toContainText(client.overdue ? "1 late" : "2 on track");
      await expect(month.locator('[data-slot="client-month-stuck"]')).toHaveCount(0);
      await expect(month.locator('[data-slot="client-month-sent-back"]')).toHaveCount(0);

      // The month before, by its name, then Custom range in its sheet. The address stays.
      await month.getByRole("button", { name: lastMonth(), exact: true }).click();
      await expect(month.getByRole("heading", { name: lastMonth(), exact: true })).toBeVisible();
      await expect(month.locator('[data-slot="client-month-empty"]')).toContainText(
        "Nothing planned in",
      );
      await month.getByRole("button", { name: "Custom range" }).click();
      const range = page.locator('[data-slot="summary-custom-range"]');
      await range.getByLabel("From", { exact: true }).fill(addISTDays(todayIST(), -400));
      await range.getByLabel("To", { exact: true }).fill(todayIST());
      await range.getByRole("button", { name: "Show", exact: true }).click();
      await expect(range).toHaveCount(0);
      await expect(month).toContainText("(up to a year)");
      await expect(month.locator('[data-slot="client-month-glance"]')).toBeVisible();
      expect(page.url()).toBe(url);

      // The panel closes on the client, whose line still says this month.
      await page.keyboard.press("Escape");
      await expect(month).toHaveCount(0);
      await expect(monthRow(page)).toContainText(thisMonth());
      expect(page.url()).toBe(url);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("an Admin: Sent back opens those send-backs over the panel; the month stays (v3.9 walk)", async ({
    page,
  }, info) => {
    const client = await summaryClient(info);
    try {
      // One send-back now (this month) of "Summary late", with its reason.
      const [item] = await serviceSelect<{ id: string; org_id: string }>(
        `project_items?title=eq.Summary%20late&project_id=in.(${(
          await serviceSelect<{ id: string }>(`projects?client_id=eq.${client.id}&select=id`)
        )
          .map((project) => project.id)
          .join(",")})&select=id,org_id`,
      );
      await serviceInsert("item_reviews", {
        org_id: item!.org_id,
        item_id: item!.id,
        decision: "rejected",
        reason: "Recut the ending",
        reviewer_id: await memberIdOf(USERS.owner.email),
      });
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const month = await openMonth(page);
      const row = month.locator('[data-slot="client-month-sent-back"]');
      const sheet = page.locator('[data-slot="history-sheet"]');

      // The month before had none: no row for it. This month counts one.
      await month.getByRole("button", { name: lastMonth(), exact: true }).click();
      await expect(month.getByRole("heading", { name: lastMonth(), exact: true })).toBeVisible();
      await expect(month.locator('[data-slot="client-month-empty"]')).toBeVisible();
      await expect(row).toHaveCount(0);
      await month.getByRole("button", { name: thisMonth(), exact: true }).click();
      await expect(month.getByRole("heading", { name: thisMonth(), exact: true })).toBeVisible();
      await expect(row).toContainText("Once");

      // It lists that send-back with its reason, over the panel; back closes it, then the panel.
      await row.getByRole("button").click();
      await expect(sheet.locator('[data-slot="activity-row"]')).toHaveCount(1);
      await expect(sheet).toContainText("sent back Summary late (Summary project)");
      await expect(sheet).toContainText("Recut the ending");
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(month.getByRole("heading", { name: thisMonth(), exact: true })).toBeVisible();
      await expect(row).toContainText("Once");
      await page.goBack();
      await expect(month).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("an Admin: v3.0.2, deliverables with no date count, in amber, never as nothing planned", async ({
    page,
  }, info) => {
    const client = await undatedClient(info);
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      await expect(monthRow(page)).toContainText("1 of 3 done");
      const month = await openMonth(page);
      await expect(month.locator('[data-slot="client-month-empty"]')).toHaveCount(0);
      await expect(month.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        "1 of 3 done (33%)",
      );
      const noDate = month.locator('[data-slot="client-month-glance"] [data-part="no_date"] dd');
      await expect(noDate).toHaveText("2");
      await expect(noDate).toHaveClass(/text-attention/);
      await expect(
        month.locator('[data-slot="client-month-bar"] [data-part="noDate"]'),
      ).toHaveAttribute("style", /width: ?66\./);
      expect(await barTotal(month)).toBeCloseTo(100);
      // Nothing wider than the screen at 375 and 430.
      await expectNoHorizontalScroll(page);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test.describe("a refused read", () => {
    // Once the app's worker is in charge, requests pass through it and the refusal below never sees them.
    test.use({ serviceWorkers: "block" });

    test("an Admin: a read that fails says so in the panel; Try again reads it", async ({
      page,
    }, info) => {
      const client = await summaryClient(info);
      try {
        await page.goto(`/clients/${client.id}`);
        await hydrated(page);
        const month = await openMonth(page);
        // The next period's read (a server action, sent to the page's own address) is refused once.
        let refused = false;
        await page.route(new RegExp(`/clients/${client.id}$`), (route) => {
          if (route.request().method() !== "POST" || refused) return route.fallback();
          refused = true;
          return route.abort();
        });
        await month.getByRole("button", { name: lastMonth(), exact: true }).click();
        const error = month.locator('[data-slot="client-month-error"]');
        await expect(error).toContainText("Couldn't load these numbers.");
        expect(refused, "the read was refused").toBe(true);
        await error.getByRole("button", { name: "Try again" }).click();
        await expect(error).toHaveCount(0);
        await expect(month.locator('[data-slot="client-month-empty"]')).toBeVisible();
        await expect(month.getByRole("heading", { name: lastMonth(), exact: true })).toBeVisible();
      } finally {
        await removeClientFixture(client.name);
      }
    });
  });

  test("an Admin, installed: back closes Custom range, then the panel; the months and Show add no history", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await summaryClient(info);
    const here = new RegExp(`/clients/${client.id}$`);
    try {
      await runInstalled(page);
      await page.goto("/clients");
      await hydrated(page);
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const month = await openMonth(page);
      const title = (name: string) => month.getByRole("heading", { name, exact: true });
      await month.getByRole("button", { name: "Custom range" }).click();
      const range = page.locator('[data-slot="summary-custom-range"]');
      await expect(range).toBeVisible();
      await expectBackStack(page, [{ closes: range, url: here }]);
      await expect(month).toBeVisible();
      await month.getByRole("button", { name: lastMonth(), exact: true }).click();
      await expect(title(lastMonth())).toBeVisible();
      await month.getByRole("button", { name: thisMonth(), exact: true }).click();
      await expect(title(thisMonth())).toBeVisible();
      // Owner's audit (8 Dec 2026): Show and "This month" close the sheet and add no history.
      await month.getByRole("button", { name: "Custom range" }).click();
      await expect(range).toBeVisible();
      await range.getByRole("button", { name: "Show", exact: true }).click();
      await expect(range).toHaveCount(0);
      await expect(title(thisMonth())).toHaveCount(0);
      await month.getByRole("button", { name: "Custom range" }).click();
      await range.getByRole("button", { name: "This month", exact: true }).click();
      await expect(range).toHaveCount(0);
      await expect(title(thisMonth())).toBeVisible();
      await expectBackStack(page, [{ closes: month, url: here }, { url: /\/clients$/ }]);
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("By Admin on a phone: no accidental taps (owner 30 Nov 2026)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("installed: the jump list scrolls to an Admin's card and adds no history", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await summaryClient(info);
    try {
      await runInstalled(page);
      await page.goto("/reports");
      await hydrated(page);
      await page.goto("/reports/client-work?period=month&view=admin");
      await hydrated(page);
      const jumps = page.locator('[data-slot="admin-jump-list"] button');
      await expect(jumps.first()).toBeVisible();
      const heights = await jumps.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
      const cards = page.locator('[data-slot="admin-work-card"]');
      await expect(cards).toHaveCount(heights.length);
      const url = page.url();
      await jumps.last().click();
      await expect(cards.last()).toBeInViewport();
      expect(page.url()).toBe(url);
      await expectBackStack(page, [{ url: /\/reports$/ }]);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("the client rows are 44 px or taller, 8 px apart", async ({ page }, info) => {
    test.skip(!isPhone(info), "the phone widths, 375 and 430");
    const client = await summaryClient(info);
    try {
      await page.goto("/reports/client-work?period=month&view=admin");
      await expect(page.locator('[data-slot="client-work-by-admin"]')).toBeVisible();
      const boxes = async (selector: string) =>
        page.locator(selector).evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            return { top: box.top, bottom: box.bottom, height: box.height };
          }),
        );
      for (const selector of ['[data-slot="admin-work-clients"] > li > a']) {
        const rows = await boxes(selector);
        expect(rows.length, selector).toBeGreaterThan(0);
        for (const row of rows) expect(row.height, selector).toBeGreaterThanOrEqual(44);
        for (const [index, row] of rows.entries()) {
          const next = rows[index + 1];
          if (next && next.top >= row.top) {
            expect(next.top - row.bottom, `${selector}: the gap`).toBeGreaterThanOrEqual(8);
          }
        }
      }
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("a client's month: its Admin (v3.14: their own clients', without money)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("sees it for the client they run, with no money; another Admin and Crew get nothing", async ({
    page,
    browser,
  }, info) => {
    const client = await summaryClient(info);
    try {
      // The client's Admin (locked Reports design, page 4: "An Admin sees this card for their own
      // clients, without the money line").
      const response = await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      await expect(monthRow(page)).toContainText("1 of 3 done");
      const month = await openMonth(page);
      await expect(month.locator('[data-slot="done-ring"]')).toBeVisible();
      // Never money (invariant 2): no amount, no revenue line, in the page or its payload.
      await expect(month).not.toContainText("₹");
      const html = (await response?.text()) ?? "";
      expect(html).toContain("1 of 3 done");
      expect(html).not.toContain("₹");
      expect(html).not.toMatch(/revenue/i);

      // Another Admin: the read itself returns nothing for this client, and there is no such page.
      const gate = `gate-admin-${info.project.name}@maxoff.local`;
      const rows = await rpcAs<unknown[]>(gate, "gate-local-password", "report_my_client_board", {
        p_from: `${todayIST().slice(0, 8)}01`,
        p_to: todayIST(),
        p_prev_from: `${todayIST().slice(0, 8)}01`,
        p_prev_to: todayIST(),
        p_client_id: client.id,
      });
      expect(rows).toEqual([]);
      const other = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      try {
        const otherPage = await other.newPage();
        await signIn(otherPage, gate, "gate-local-password");
        await otherPage.goto(`/clients/${client.id}`);
        await hydrated(otherPage);
        await expect(monthRow(otherPage)).toHaveCount(0);
        await expect(otherPage.getByText(client.name)).toHaveCount(0);
      } finally {
        await other.close();
      }

      // Crew, as before: no client page, no month.
      const crew = await browser.newContext({ storageState: storageStateFor("staff") });
      try {
        const crewPage = await crew.newPage();
        await crewPage.goto(`/clients/${client.id}`);
        await hydrated(crewPage);
        await expect(monthRow(crewPage)).toHaveCount(0);
        await expect(crewPage.getByText(client.name)).toHaveCount(0);
      } finally {
        await crew.close();
      }
    } finally {
      await removeClientFixture(client.name);
    }
  });
});
