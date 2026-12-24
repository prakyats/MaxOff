import { expect, test } from "./fixtures";

import {
  expectSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { todayIST } from "../src/core/time";

/**
 * The Owner's reports (v3.0, 9.3; PRODUCT §4.13; kickoff 9 decisions 12–14, the refresh's R7 and
 * Q5): Reports lists People, Where work is stuck (v3.3, was Stage durations) and Client work; each opens with the week, switches
 * to the month or a custom range, and shows its sections (People: the employees' block, and in the
 * Month view the attendance lines; the late tasks; Where work is stuck: its report (its own spec: `where-work-is-stuck.spec.ts`); Client work:
 * the totals). Nothing is ranked: the person cards are in name order. An Admin and the Crew open
 * none of them (`reports.all`), and an Admin's own report is unchanged at /reports.
 */

test.describe("the Owner's reports", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the Reports landing opens the three reports, each from its card", async ({ page }) => {
    await page.goto("/reports");
    // v3.7: People from the Tasks card, Where work is stuck and Client work from the Work card.
    for (const [slot, path] of [
      ["landing-tasks-open", "/reports/people"],
      ["work-stuck", "/reports/stages"],
      ["landing-work-open", "/reports/client-work"],
    ] as const) {
      await expect(page.locator(`[data-slot="${slot}"]`)).toHaveAttribute("href", path);
    }
    await hydrated(page);
    await page.locator('[data-slot="landing-tasks-open"]').click();
    await expect(page).toHaveURL(/\/reports\/people$/);
    await expect(pageHeader(page).getByRole("heading", { name: "Tasks by person" })).toBeVisible();
  });

  test("the buttons above a report stand in one row, on every phone from 360 px up", async ({
    page,
  }) => {
    const full = page.viewportSize()!;
    const widths = full.width < 768 ? [full.width, 390, 360] : [full.width];
    for (const path of ["/reports/client-work", "/reports/stages", "/reports/people"]) {
      await page.goto(path);
      await hydrated(page);
      await expectSettled(page);
      const buttons = page.locator('[data-slot="report-period"] a:visible');
      for (const width of widths) {
        await page.setViewportSize({ width, height: full.height });
        await expect(buttons, `${path} at ${width} px`).toHaveCount(4);
        // Week, Month, Custom and the arrow back: one height, each a whole target.
        const boxes = await buttons.evaluateAll((all) =>
          all
            .map((one) => one.getBoundingClientRect())
            .map(({ y, height }) => [y + height / 2, height]),
        );
        expect(boxes, `${path} at ${width} px`).toHaveLength(4);
        const middles = boxes.map(([middle]) => middle!);
        expect(
          Math.max(...middles) - Math.min(...middles),
          `${path} at ${width} px: one row`,
        ).toBeLessThan(4);
        if (full.width < 768) {
          expect(Math.min(...boxes.map(([, height]) => height!))).toBeGreaterThanOrEqual(44);
        }
      }
      await page.setViewportSize(full);
    }
  });

  test("Tasks by person in a window between a phone and a laptop: names have room, the table where it fits", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "a window's width");
    for (const [width, table] of [
      [820, false],
      // Soft keeps 14 px for the scrollbar (24 Dec 2026), so it takes 1030: as every laptop that shows one did.
      [1032, true],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/reports/people");
      await hydrated(page);
      const name = page.locator('[data-slot="person-name"]:visible').first();
      await expect(name).toBeVisible();
      // The name's place, not the name: "Asha" is shorter. The drawn column is 155 px.
      const place = await name.evaluate(
        (el) =>
          el
            .closest<HTMLElement>('[data-slot="person-row"]')!
            .firstElementChild!.getBoundingClientRect().width,
      );
      expect(place, `the name's place at ${width} px`).toBeGreaterThanOrEqual(150);
      const header = page.getByText("First handed in", { exact: true });
      await expect(header).toBeVisible({ visible: table });
    }
  });

  test("a client's name opens the client at its top, from anywhere down the report (owner walk, step 8)", async ({
    page,
  }, info) => {
    const name = `Report scroll client ${info.project.name}`;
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
      name: "Report scroll project",
      recurrence: "monthly",
      stages: [],
      items: ["Report scroll reel"],
    });
    await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: todayIST() });
    try {
      await page.goto("/reports/client-work?period=month");
      await hydrated(page);
      const link = page.locator(`[data-client="${client.id}"] a[href="/clients/${client.id}"]`);
      await expect(link).toBeVisible();
      // A report long enough to tap a client far down it (the walk's phone had many clients).
      await page.evaluate(() => {
        const main = document.getElementById("main");
        if (main) main.style.paddingBottom = "2000px";
      });
      await page.evaluate(() => window.scrollTo(0, 600));
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));
      await expect(pageHeader(page).getByRole("heading", { name })).toBeVisible();
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
    } finally {
      await removeClientFixture(name);
    }
  });

  test("People: tasks only in every view (days and leave are on Month); opens on the month; cards by name", async ({
    page,
  }) => {
    await page.goto("/reports/people?period=week");
    const report = page.locator('[data-slot="people-report"]');
    // As drawn (3 Dec 2026): the employees' block heading opens the section.
    await expect(report.getByRole("heading", { name: "Employees", exact: true })).toBeVisible();
    await expect(report.getByRole("heading", { name: "Late and overdue tasks" })).toBeVisible();
    // v3.11 as drawn: the employees' counts beside the heading, or the quiet line.
    await expect(
      report.locator('[data-slot="late-counts"], [data-slot="delays-empty"]').first(),
    ).toBeVisible();
    await expect(report.locator('[data-slot="person-attendance"]')).toHaveCount(0);
    await expect(report.getByRole("heading", { name: "Days" })).toHaveCount(0);

    await page.goto("/reports/people");
    // `:visible`: while the page streams, its loading screen's switch (which shows the period
    // from the address too, walk step 9) is still in the document beside it.
    await expect(
      page.locator('[data-slot="report-period"]:visible [aria-current="page"]'),
    ).toHaveText("Month");
    const employees = page.locator('[data-slot="people-block"][data-engagement="permanent"]');
    await expect(employees).toBeVisible();
    // v3.11: one row per person, name order by default, the employees' subtotal line always there.
    await expect(employees.locator('[data-slot="people-subtotal"]')).toContainText(
      /Employees: \d+ of \d+ due done/,
    );
    const rows = employees.locator('[data-slot="person-row"]');
    if ((await rows.count()) > 0) {
      // The locked design (3 Dec): no attendance on People, the Month view included.
      await expect(report.locator('[data-slot="person-attendance"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="day-strip"]')).toHaveCount(0);
      const names = await rows.locator('[data-slot="person-name"]').allInnerTexts();
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
      // A row opens the person.
      await expect(rows.first()).toHaveAttribute("href", /^\/people\/[\w-]+$/);
      // v3.12's "‹Name›'s tasks" lands here: each row is its own anchor.
      const id = await rows.first().getAttribute("data-member");
      await expect(page.locator(`#person-${id}`)).toHaveCount(1);
      // A phone (owner 23 Dec 2026): a line a person, and every number behind "All numbers"; a laptop:
      // the one-line header and the column meanings in a footnote.
      const narrow = (page.viewportSize()?.width ?? 1280) < 768;
      if (narrow) {
        await expect(rows.first().locator('[data-slot="person-counts"]')).toHaveText(
          /^(No tasks|\d+ (done|open|overdue)(, \d+ late)?( · \d+ (open|overdue))*)$/,
        );
        await expect(rows.first().locator('[data-slot="person-facts"]')).toHaveCount(0);
        await expect(page.locator('[data-slot="people-footnote"]')).toBeHidden();
        await page.locator('[data-slot="people-all"]:visible').click();
        await expect(page).toHaveURL(/[?&]all=1$/);
        await expect(rows.first().locator('[data-slot="person-counts"]')).toHaveText(
          /^\d+ done · \d+ open · \d+ overdue$/,
        );
        await expect(rows.first().locator('[data-slot="person-facts"]')).toContainText(
          /^Sent back \d+ · First handed in .+ · Noted within .+$/,
        );
      } else {
        await expect(employees).toContainText("First handed in");
        await expect(employees).toContainText("Noted within");
        await expect(employees).not.toContainText("Loops");
      }
      await expect(page.locator('[data-slot="people-footnote"]')).toBeVisible();
    }
  });

  test("Where work is stuck and Client work open on their sections", async ({ page }) => {
    await page.goto("/reports/stages?period=month");
    await expect(
      pageHeader(page).getByRole("heading", { name: "Where work is stuck" }),
    ).toBeVisible();
    await expect(page.locator('[data-slot="stages-report"]')).toBeVisible();
    await page.goto("/reports/client-work?period=month");
    await expect(page.locator('[data-slot="team-strip"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
    await expect(
      page.locator('[data-slot="by-client-rows"], [data-slot="client-work-empty"]'),
    ).toBeVisible();
  });

  test("Client work By client (v3.9): rows by need, nothing planned in amber, a row opens the client", async ({
    page,
  }, info) => {
    // Two Active clients of its own (a fresh shard's database has none): one with nothing
    // planned this month and, past the 1st, one with a deliverable overdue (planned on the 1st).
    const calm = `By client calm ${info.project.name}`;
    const late = `By client late ${info.project.name}`;
    await removeClientFixture(calm);
    await removeClientFixture(late);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const made: Record<string, string> = {};
    for (const name of [calm, late]) {
      const client = await serviceInsert<{ id: string }>("clients", {
        org_id: org?.id,
        name,
        admin_id: await memberIdOf(USERS.admin.email),
      });
      await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
        client_id: client.id,
      });
      made[name] = client.id;
    }
    const today = todayIST();
    const firstOfMonth = `${today.slice(0, 8)}01`;
    const project = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
      client_id: made[late],
      name: "By client project",
      recurrence: "monthly",
      stages: [],
      items: ["By client reel"],
    });
    await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: firstOfMonth });
    try {
      await page.goto("/reports/client-work?period=month");
      const rows = page.locator('[data-slot="by-client-row"]');
      const calmRow = page.locator(`[data-client="${made[calm]}"]`);
      const lateRow = page.locator(`[data-client="${made[late]}"]`);
      await expect(calmRow).toHaveAttribute("data-key", "Nothing planned");
      if (today !== firstOfMonth) {
        await expect(lateRow).toHaveAttribute("data-key", "1 overdue");
        // The order rule: every row with something overdue comes before every other row, and
        // "Nothing planned" comes before the rest.
        const keys = await rows.evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("data-key") ?? ""),
        );
        const firstCalm = keys.findIndex((key) => !key.endsWith(" overdue"));
        expect(firstCalm).toBeGreaterThan(0);
        expect(keys.slice(firstCalm).some((key) => key.endsWith(" overdue"))).toBe(false);
      }
      // Nothing planned is amber (needs attention, not yet wrong); on a phone the key carries it.
      const key = calmRow.locator('[data-slot="by-client-key"], [data-slot="by-client-nothing"]');
      await expect(key.filter({ visible: true }).first()).toHaveClass(/text-attention/);
      // Counts only (invariant 2).
      await expect(page.locator('[data-slot="client-work-report"]')).not.toContainText("₹");
      await calmRow.getByRole("link").click();
      await expect(page).toHaveURL(new RegExp(`/clients/${made[calm]}$`));
    } finally {
      await removeClientFixture(calm);
      await removeClientFixture(late);
    }
  });

  test("Client work By Admin: a card per Admin in name order, the parts add up, the period kept", async ({
    page,
  }) => {
    await page.goto("/reports/client-work?period=week");
    await page
      .locator('[data-slot="client-work-view"]:visible')
      .getByRole("link", { name: "By Admin" })
      .click();
    await expect(page).toHaveURL(/\/reports\/client-work\?period=week&at=[\d-]+&view=admin$/);
    const view = page.locator('[data-slot="client-work-by-admin"]');
    await expect(view).toBeVisible();
    await expect(
      page.locator('[data-slot="client-work-view"]:visible [aria-current="page"]'),
    ).toHaveText("By Admin");
    await expect(
      page.locator('[data-slot="report-period"]:visible [aria-current="page"]'),
    ).toHaveText("Week");
    // Counts only (invariant 2). The approved card (owner 1 Dec 2026): name order, Yours last.
    await expect(view).not.toContainText("₹");
    await expect(view.locator('[data-slot="compare-bars"]')).toHaveCount(0);
    const names = await view
      .locator('[data-slot="admin-work-card"]')
      .evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label") ?? ""));
    const admins = names.filter((name) => name !== "Your clients");
    expect(admins).toEqual([...admins].sort((a, b) => a.localeCompare(b, "en-IN")));
    if (names.includes("Your clients")) expect(names.at(-1)).toBe("Your clients");
    // Every card adds up: done + Overdue + No date + On track + On hold = N (the ring's "of N").
    const sums = await view.locator('[data-slot="admin-work-card"]').evaluateAll((cards) =>
      cards.map((card) => {
        const ring =
          card.querySelector('[data-slot="done-ring"]')?.getAttribute("aria-label") ?? "";
        // An Admin with nothing planned: the ring says so, and the counts must add up to none.
        const [, done, planned] =
          ring === "Nothing planned" ? [ring, 0, 0] : (ring.match(/^(\d+) of (\d+) done/) ?? []);
        const counts = [...card.querySelectorAll('[data-slot="admin-card-count"] strong')].map(
          (count) => Number(count.textContent ?? 0),
        );
        return [
          Number(done ?? 0) + counts.reduce((sum, value) => sum + value, 0),
          Number(planned ?? -1),
        ];
      }),
    );
    for (const [sum, planned] of sums) expect(sum).toBe(planned);
  });

  test("a custom range keeps its own report's address", async ({ page }) => {
    await page.goto("/reports/stages?from=2026-10-01&to=2026-10-31");
    await expect(page.locator('[data-slot="custom-range"]')).toBeVisible();
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("2026-10-01");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("2026-10-31");
  });
});

for (const role of ["admin", "staff"] as const) {
  test.describe(`the Owner's reports, as ${role === "staff" ? "Crew" : "an Admin"}`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("are not theirs to open", async ({ page }) => {
      for (const path of [
        "/reports/people",
        "/reports/stages",
        "/reports/client-work",
        "/reports/speed",
      ]) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/forbidden(\?|$)/);
      }
    });
  });
}
