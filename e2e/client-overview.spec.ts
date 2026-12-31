import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  holdReads,
  hydrated,
  itemPanel,
  memberIdOf,
  ownSession,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
  watchReads,
} from "./helpers";
import { addISTDays, formatIST, istDayStart, todayIST } from "../src/core/time";

/**
 * A client's Work (the calm Clients, owner 23 Dec 2026): the deliverables that matter most, late
 * first, then the projects; beside them whom to call, the month, the client's tasks and, for the Owner
 * alone, the money line, hidden until Show. The **Owner** reads a name and one fact, and who runs the
 * client; its **Admin** also when and where each belongs, and does its next step in one tap. Set dates
 * is one button for every missing date (v3.16; on an Admin's client the Owner has none). New project
 * opens at once and reads its lists behind the form. The month's panel is `client-deliverables.spec`.
 */

const isPhone = (info: TestInfo) => info.project.name !== "desktop";
const today = todayIST();
const day = (date: string) => formatIST(istDayStart(date), "d MMM");

type Fixture = { id: string; name: string; projectId: string; label: string };

/**
 * An Active client with a monthly project: "Late reel" planned three days ago, "Dated reel" today,
 * "Undated reel" without a date, and `more` undated ones; two contacts, a Drive folder and what the
 * client asked for.
 */
async function workClient(
  info: TestInfo,
  runner: "admin" | "owner",
  more: readonly string[] = [],
): Promise<Fixture> {
  // Trimmed, as the app keeps it: a name cut at a space would never be found again to be removed.
  const name = `Work ${runner} ${info.project.name} ${info.title.slice(0, 24)}`.trim();
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS[runner].email),
    drive_url: "https://drive.google.com/drive/folders/work",
    requirements: "Four reels a month, the menu first.",
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: client.id });
  for (const [person, phone] of [
    ["Meera Rao", "98450 12345"],
    ["Arjun Das", null],
  ] as const) {
    await serviceInsert("client_contacts", {
      org_id: org?.id,
      client_id: client.id,
      name: person,
      designation: person === "Meera Rao" ? "Manager" : null,
      phone,
    });
  }
  const projectId = await rpcAs<string>(
    USERS[runner].email,
    USERS[runner].password,
    "project_create",
    {
      client_id: client.id,
      name: "Work reels",
      recurrence: "monthly",
      stages: ["Shoot", "Edit"],
      items: ["Dated reel", "Undated reel", "Late reel", ...more],
    },
  );
  const planned = (title: string, date: string) =>
    serviceUpdate(
      `project_items?project_id=eq.${projectId}&title=eq.${encodeURIComponent(title)}`,
      {
        planned_date: date,
      },
    );
  await planned("Dated reel", today);
  await planned("Late reel", addISTDays(today, -3));
  const [cycle] = await serviceSelect<{ label: string }>(
    `project_cycles?project_id=eq.${projectId}&select=label`,
  );
  return { id: client.id, name, projectId, label: cycle?.label ?? "" };
}

const slot = (scope: Page | Locator, name: string) => scope.locator(`[data-slot="${name}"]`);
const deliverable = (page: Page, title: string) =>
  slot(page, "client-deliverable").filter({ has: page.getByText(title, { exact: true }) });

async function open(page: Page, client: Pick<Fixture, "id">, view = ""): Promise<void> {
  await page.goto(`/clients/${client.id}${view}`);
  await hydrated(page);
}

/** The page's title comes before its cards do: a card is measured once it is there. */
async function box(locator: Locator): Promise<{ x: number; y: number }> {
  await expect(locator).toBeVisible();
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("not on screen");
  return rect;
}

test.describe("the client's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("late first, each with when and where, and its next step in one tap", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      await open(page, client);
      const section = slot(page, "client-open-items");
      await expect(section.getByRole("heading")).toHaveText("Deliverables · 3");
      const rows = slot(page, "client-deliverable");
      await expect(rows).toHaveCount(3);
      // Late first, then by date, then the one without a date: the name, when · where, what is wrong.
      await expect(rows.nth(0)).toContainText("Late reel");
      await expect(rows.nth(0)).toContainText(`${day(addISTDays(today, -3))} · Work reels`);
      await expect(rows.nth(0)).toContainText("3 days late");
      await expect(rows.nth(1)).toContainText("Dated reel");
      // And how far each is, in stages.
      await expect(rows.nth(1)).toContainText("Today · Work reels · 0/2");
      await expect(rows.nth(2)).toContainText("Undated reel");
      await expect(rows.nth(2)).toContainText("No date");

      // One tap ticks the next stage; its toast's Undo unticks it.
      const ticked = async () =>
        (
          await serviceSelect<{ name: string }>(
            `project_item_stage_list?project_id=eq.${client.projectId}&done_at=not.is.null&select=name`,
          )
        ).map((stage) => stage.name);
      const dated = deliverable(page, "Dated reel");
      await dated.getByRole("button", { name: "Tick Shoot" }).click();
      await expect(page.getByText("Ticked Shoot on Dated reel")).toBeVisible();
      await expect.poll(ticked).toEqual(["Shoot"]);
      await expect(dated.getByRole("button", { name: "Tick Edit" })).toBeVisible();
      await page.getByRole("button", { name: "Undo" }).click();
      await expect.poll(ticked).toEqual([]);
      await expect(dated.getByRole("button", { name: "Tick Shoot" })).toBeVisible();

      // Every stage ticked: the button is Mark done, with its own Undo.
      for (const stage of ["Shoot", "Edit"]) {
        await dated.getByRole("button", { name: `Tick ${stage}` }).click();
        await expect.poll(async () => (await ticked()).includes(stage)).toBe(true);
      }
      await dated.getByRole("button", { name: "Mark done" }).click();
      await expect(dated).toHaveAttribute("data-held", "");
      await expect(page.getByText("Marked Dated reel done")).toBeVisible();
      await page
        .locator("[data-sonner-toast]", { hasText: "Marked Dated reel done" })
        .getByRole("button", { name: "Undo" })
        .click();
      await expect(dated).not.toHaveAttribute("data-held", "");
      const [item] = await serviceSelect<{ state: string }>(
        `project_items?project_id=eq.${client.projectId}&title=eq.Dated%20reel&select=state`,
      );
      expect(item?.state).toBe("open");

      // The row itself opens the deliverable on its project's page. The pointer leaves the notices first: they
      // may stand over the row, and one under the pointer stays.
      await page.mouse.move(0, 0);
      await dated.getByRole("link", { name: "Dated reel" }).click();
      await expect(page).toHaveURL(new RegExp(`/projects/${client.projectId}\\?cycle=.*&item=`));
      await expect(slot(page, "item-sheet")).toBeVisible();
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("what needs a date is a list of its own on top, gone once each has one", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      await open(page, client);
      // As live since 17 Dec 2026: how many, why it matters, how long each has waited, + Date.
      const needs = slot(page, "client-needs-dates");
      await expect(needs.getByRole("heading")).toHaveText("1 deliverable needs a date");
      await expect(slot(page, "client-needs-dates-hint")).toHaveText(
        "Reports count them as No date until each one has a planned date.",
      );
      const undated = slot(page, "client-needs-dates-item");
      await expect(undated).toContainText("Undated reel");
      await expect(undated).toContainText("Work reels · waiting since today");
      // + Date stands in the middle of its row, not up beside the title (the owner's walk, 24 Dec 2026).
      const middle = async (part: Locator) => {
        const at = (await part.boundingBox())!;
        return at.y + at.height / 2;
      };
      const off = (await middle(undated.getByRole("button"))) - (await middle(undated));
      expect(Math.abs(off), "+ Date, from its row's middle").toBeLessThan(2);
      if (page.viewportSize()!.width >= 1024) {
        // On a laptop No date stands level with it (owner, 24 Dec 2026); on a phone beside the title.
        const chip = await middle(undated.locator('[data-slot="list-row-chips"]'));
        expect(Math.abs(chip - (await middle(undated))), "No date, level").toBeLessThan(2);
      }
      const [first, second] = [needs, slot(page, "client-open-items")];
      expect((await box(first))!.y, "above the deliverables").toBeLessThan((await box(second))!.y);
      await slot(page, "client-needs-dates-set").click();
      const dialog = slot(page, "client-set-dates");
      await expect(dialog.locator('[data-slot="set-dates-row"]')).toHaveText(
        /Undated reel\s*Work reels · waiting since today/,
      );
      await dialog.locator('[data-slot="set-dates-picks"] button').first().click();
      await dialog.getByRole("button", { name: "Save 1 date" }).click();
      await expect(dialog).toBeHidden();
      await expect(needs).toHaveCount(0);
      await expect(deliverable(page, "Undated reel")).not.toContainText("No date");
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("the client's side: whom to call, what they asked for, the month, the tasks, and no money", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      const response = await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      await expectSettled(page);
      // The order: the work, then the client (beside it on a laptop, under it on a phone).
      const [work, contact, asked, more] = await Promise.all(
        ["client-open-items", "client-contact", "client-asked", "client-more"].map((name) =>
          box(slot(page, name)),
        ),
      );
      if (isPhone(info)) expect(contact!.y).toBeGreaterThan(work!.y);
      else expect(contact!.x).toBeGreaterThan(work!.x);
      expect(asked!.y).toBeGreaterThan(contact!.y);
      expect(more!.y).toBeGreaterThan(asked!.y);

      // The primary contact alone, with Call; the others are on About.
      await expect(slot(page, "contact-row")).toHaveCount(1);
      await expect(slot(page, "contact-row")).toContainText("Meera Rao");
      await expect(slot(page, "contact-row")).toContainText("Manager");
      await expect(slot(page, "call-contact")).toHaveAttribute("href", "tel:9845012345");
      await expect(slot(page, "client-asked")).toContainText("Four reels a month, the menu first.");
      // By their planned dates: "Late reel", three days back, is last month's on the 1st to the 3rd.
      const lastMonths = addISTDays(today, -3).slice(0, 7) !== today.slice(0, 7);
      await expect(slot(page, "client-month-row")).toContainText(`0 of ${lastMonths ? 2 : 3} done`);
      await expect(slot(page, "client-tasks")).toContainText("None open");
      // An Admin runs it: no line says who, and nothing here is money (invariant 2), nor in the
      // page's HTML and payload.
      await expect(slot(page, "client-header-runner")).toHaveCount(0);
      await expect(slot(page, "client-revenue")).toHaveCount(0);
      const html = (await response?.text()) ?? "";
      const flight = await (
        await page.request.get(`/clients/${client.id}`, { headers: { RSC: "1" } })
      ).text();
      for (const body of [html, flight, await page.content()]) {
        expect(body, "the client's own page").toContain("Late reel");
        expect(body).not.toContain("₹");
        expect(body).not.toMatch(/revenue/i);
      }
      await expectNoHorizontalScroll(page);

      // "All 2 contacts" switches to About, in place: back leaves the client.
      await slot(page, "client-contacts-all").getByRole("link").click();
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}/about$`));
      await expect(slot(page, "contact-list").locator('[data-slot="contact-row"]')).toHaveCount(2);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("seven open show five, and All 7 open leads to All deliverables; back returns", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin", ["Reel A", "Reel B", "Reel C", "Reel D"]);
    try {
      await open(page, client);
      await expect(slot(page, "client-open-items").getByRole("heading")).toHaveText(
        "Deliverables · 7",
      );
      await expect(slot(page, "client-deliverable")).toHaveCount(5);
      await slot(page, "client-open-items-all").getByRole("link", { name: "All 7 open" }).click();
      await expect(page).toHaveURL(new RegExp(`/clients/items\\?client=${client.id}$`));
      await hydrated(page);
      await expect(slot(page, "item-list-row")).toHaveCount(7);
      await expect(page.locator('[data-filter="client"]')).toHaveText(client.name);
      // The page's own back control returns to the client it came from, not to the list of them.
      await slot(page, "page-back").filter({ visible: true }).click();
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));

      // Six are shown whole: a row that hides only one would take its place.
      const [extra] = await serviceSelect<{ id: string }>(
        `project_items?project_id=eq.${client.projectId}&title=eq.Reel%20D&select=id`,
      );
      await rpcAs(USERS.admin.email, USERS.admin.password, "item_mark_done", {
        item_id: extra?.id,
      });
      await open(page, client);
      await expect(slot(page, "client-deliverable")).toHaveCount(6);
      await expect(slot(page, "client-open-items-all")).toHaveCount(0);
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("a project is one line: how it repeats and how far its month is; the finished ones fold", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      const film = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
        client_id: client.id,
        name: "Work film",
        recurrence: "one_time",
        delivery_date: addISTDays(today, 20),
        stages: [],
        items: ["Film"],
      });
      await rpcAs(USERS.owner.email, USERS.owner.password, "project_cancel", {
        project_id: film,
        reason: "Moved to next year",
      });
      await open(page, client);
      const rows = slot(page, "client-project");
      const reels = rows.filter({ hasText: "Work reels" });
      await expect(reels).toContainText("Monthly");
      await expect(reels.getByRole("img", { name: /deliverables/ })).toHaveCount(1);
      // The cancelled one waits under "1 finished", opened in place.
      const finished = slot(page, "client-projects-finished");
      await expect(finished.locator("summary")).toHaveText("1 finished");
      await expect(finished.getByText("Work film")).toBeHidden();
      await finished.locator("summary").click();
      await expect(finished.locator('[data-slot="client-project"]')).toContainText("Work film");
      await expect(finished.locator('[data-slot="client-project"]')).toContainText("Cancelled");
      await reels.getByRole("link").click();
      await expect(page).toHaveURL(new RegExp(`/projects/${client.projectId}$`));
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test.describe("a refused read", () => {
    // Once the app's worker is in charge, requests pass through it and the refusal below never sees them.
    test.use({ serviceWorkers: "block" });

    test("New project opens at once; its lists that fail say so, and Try again keeps what was typed", async ({
      page,
    }, info) => {
      const client = await workClient(info, "admin");
      try {
        // The first read of the lists is held, then refused; the second goes through.
        let answer: (() => void) | null = null;
        let reads = 0;
        await page.route("**/api/client-work/new-project", async (route) => {
          reads += 1;
          if (reads > 1) return route.fallback();
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          await route.fulfill({ status: 500, body: "" });
        });
        await open(page, client);
        expect(reads, "nothing is read before the tap").toBe(0);
        await page.getByRole("button", { name: "New project", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "New project" });
        await expect(dialog.getByLabel("Project name")).toBeVisible();
        await expect(slot(dialog, "new-project-lists-loading")).toBeVisible();
        await dialog.getByLabel("Project name").fill("Quarterly film");
        await expect(slot(dialog, "new-project-next")).toBeDisabled();
        await expect.poll(() => answer !== null).toBe(true);
        answer!();
        const failed = slot(dialog, "new-project-lists-failed");
        await expect(failed).toBeVisible();
        await expect(slot(dialog, "new-project-next")).toBeDisabled();
        await failed.getByRole("button", { name: "Try again" }).click();
        await expect(failed).toHaveCount(0);
        await expect(slot(dialog, "new-project-lists-loading")).toHaveCount(0);
        expect(reads).toBe(2);
        await expect(dialog.getByLabel("Project name")).toHaveValue("Quarterly film");
        await expect(slot(dialog, "new-project-next")).toBeEnabled();
        await expectNoHorizontalScroll(page);
      } finally {
        await removeClientFixture(client.name);
      }
    });
  });

  test("the old Projects and Brand addresses open Work and About", async ({
    page,
    reloadGuard,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      // The redirect runs once the shell has streamed, so Next finishes it as a document load.
      reloadGuard.allow(new RegExp(`/clients/${client.id}(/about)?$`));
      await page.goto(`/clients/${client.id}/projects`);
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));
      await expect(slot(page, "client-work")).toBeVisible();
      await page.goto(`/clients/${client.id}/brand`);
      await expect(page).toHaveURL(new RegExp(`/clients/${client.id}/about$`));
      await expect(slot(page, "client-brand")).toBeVisible();
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("installed: back closes Set dates and New project, and About is a view of the same client", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await workClient(info, "admin");
    const here = new RegExp(`/clients/${client.id}$`);
    try {
      await runInstalled(page);
      await page.goto("/clients");
      await hydrated(page);
      await open(page, client);
      await page.getByRole("button", { name: "Set a date for Undated reel" }).click();
      const dialog = slot(page, "client-set-dates");
      await expect(dialog).toBeVisible();
      await expectBackStack(page, [{ closes: dialog, url: here }]);
      await page.getByRole("button", { name: "New project", exact: true }).click();
      const create = page.getByRole("dialog", { name: "New project" });
      await expect(create).toBeVisible();
      await expectBackStack(page, [{ closes: create, url: here }]);

      // A tab replaces: from About one back leaves the client for the list.
      const tabs = slot(page, "client-tabs");
      await tabs.getByRole("link", { name: "About" }).click();
      await expect(page).toHaveURL(/\/about$/);
      await expectBackStack(page, [{ url: /\/clients$/ }]);

      // Every control of the page is a 44 px target.
      await open(page, client);
      for (const [what, control] of [
        ["Set dates", slot(page, "client-needs-dates-set")],
        ["Next", deliverable(page, "Dated reel").getByRole("button")],
        ["Call", slot(page, "call-contact")],
        ["New project", slot(page, "new-project")],
        ["the month", slot(page, "client-month-row").getByRole("button")],
      ] as const) {
        // The list and the month stream in: measured once each is on screen.
        await expect(control, what).toBeVisible();
        expect((await control.boundingBox())?.height ?? 0, what).toBeGreaterThanOrEqual(44);
      }
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** An amount as the app writes one: the rupee sign, then a digit. The masked "₹ •••" is not. */
  const AMOUNT = /₹\s?\d/;

  test("an Admin's client: who runs it, a name and one fact each, nothing to do on them", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      await open(page, client);
      await expect(slot(page, "client-header-runner").filter({ visible: true })).toHaveText(
        /^Admin Local( \w)?$/,
      );
      const rows = slot(page, "client-deliverable");
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toHaveText(/^Late reel\s*3 days late$/);
      await expect(rows.nth(1)).toHaveText(/^Dated reel\s*Today$/);
      await expect(rows.nth(2)).toHaveText(/^Undated reel\s*No date$/);
      await expect(slot(page, "client-open-items").getByRole("button")).toHaveCount(0);
      // The Admin is chased for the missing date, not the Owner; what was asked for is on About.
      await expect(slot(page, "client-needs-dates")).toHaveCount(0);
      await expect(slot(page, "client-asked")).toHaveCount(0);
      // The month's numbers are the Owner's first card (17 and 23 Dec 2026), not a line at the side.
      const numbers = slot(page, "client-deliverables");
      await expect(numbers.getByRole("heading", { name: "Deliverables summary" })).toBeVisible();
      await expect(slot(page, "client-month-row")).toHaveCount(0);
      expect((await box(numbers))!.y).toBeLessThan((await box(slot(page, "client-open-items")))!.y);
      await expect(slot(page, "client-project")).toHaveText(/^Work reels/);
      await expect(slot(page, "client-project")).not.toContainText("Monthly");
      await slot(page, "client-tabs").getByRole("link", { name: "About" }).click();
      await expect(slot(page, "client-asked")).toContainText("Four reels a month, the menu first.");
      await expect(page.getByRole("heading", { name: "Your notes" })).toBeVisible();
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("a client they run says so: the numbers, then what needs a date, then the deliverables", async ({
    page,
  }, info) => {
    const client = await workClient(info, "owner");
    try {
      await open(page, client);
      await expect(slot(page, "client-header-runner").filter({ visible: true })).toHaveText(
        "You run it",
      );
      const tops = await Promise.all(
        ["client-deliverables", "client-needs-dates", "client-open-items"].map(
          async (name) => (await box(slot(page, name)))!.y,
        ),
      );
      expect(tops).toEqual([...tops].sort((a, b) => a - b));

      // The same rows and buttons an Admin has on theirs (the owner, 23 Dec 2026): one tap ticks, Undo unticks.
      const late = deliverable(page, "Late reel");
      await expect(late).toContainText(`${day(addISTDays(today, -3))} · Work reels`);
      await late.getByRole("button", { name: "Tick Shoot" }).click();
      await expect(late.getByRole("button", { name: "Tick Edit" })).toBeVisible();
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(late.getByRole("button", { name: "Tick Shoot" })).toBeVisible();
    } finally {
      await removeClientFixture(client.name);
    }
  });

  for (const runner of ["owner", "admin"] as const) {
    const theirs = runner === "owner";
    test(`a project of a client ${theirs ? "they run has its buttons on the page" : "an Admin runs is read; its buttons are in the ⋯"}`, async ({
      page,
    }, info) => {
      const client = await workClient(info, runner);
      try {
        await open(page, client, `/projects/${client.projectId}`);
        const list = page.locator('section[aria-labelledby="cycle-items-title"]');
        const rows = slot(page, "item-row");
        await expect(rows).toHaveCount(3);
        const here = theirs ? 1 : 0;
        await expect(list.getByRole("button", { name: "Select", exact: true })).toHaveCount(here);
        await expect(slot(list, "add-item")).toHaveCount(here);
        await expect(rows.getByRole("button", { name: "Tick Shoot" })).toHaveCount(here * 3);

        // What is on the page is not in the ⋯ as well, and what is not there is.
        await page.getByRole("button", { name: "Actions for Work reels" }).click();
        await expect(page.getByRole("menuitem", { name: /Edit details/ })).toBeVisible();
        for (const name of ["Add deliverable", "Select deliverables"]) {
          await expect(page.getByRole("menuitem", { name })).toHaveCount(1 - here);
        }
        await page.keyboard.press("Escape");

        // Sent back: its row says by whom, when and why, whoever reads it.
        const [sent] = await serviceSelect<{ id: string }>(
          `project_items?project_id=eq.${client.projectId}&title=eq.Dated%20reel&select=id`,
        );
        await rpcAs(USERS.owner.email, USERS.owner.password, "item_mark_done", {
          item_id: sent?.id,
        });
        await rpcAs(USERS.owner.email, USERS.owner.password, "item_reopen", {
          item_id: sent?.id,
          reason: "The logo is the old one",
        });
        await page.reload();
        await hydrated(page);
        const why = slot(rows.filter({ hasText: "Dated reel" }), "item-row-sent-back");
        await expect(why).toHaveText(/^(Sent back|Reopened) by .+: The logo is the old one$/);
        await expect(slot(page, "item-row-sent-back")).toHaveCount(1);
        if (!theirs) return;
        await list.getByRole("button", { name: "Select", exact: true }).click();
        await expect(rows.getByRole("checkbox")).toHaveCount(3);
      } finally {
        await removeClientFixture(client.name);
      }
    });
  }

  test("a deliverable opened from All deliverables says its project; opened on the project's page it does not", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    try {
      await page.goto(`/clients/items?client=${client.id}`);
      await hydrated(page);
      await slot(page, "item-list-row")
        .filter({ hasText: "Dated reel" })
        .getByRole("link")
        .first()
        .click();
      const said = slot(itemPanel(page), "item-when");
      await expect(said).toContainText("Work reels");
      await page.keyboard.press("Escape");
      await expect(itemPanel(page)).toHaveCount(0);
      await slot(page, "item-row")
        .filter({ hasText: "Late reel" })
        .getByRole("button")
        .first()
        .click();
      await expect(said).toContainText("Planned");
      await expect(said).not.toContainText("Work reels");
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("Revenue is hidden until Show, which reads it; Hide, a reload and Back all hide it again", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    const read = "/rest/v1/rpc/revenue_client_month_read";
    try {
      await rpcAs(USERS.owner.email, USERS.owner.password, "billing_set_project", {
        project_id: client.projectId,
        amount: 87654,
        set_amount: true,
        category: null,
      });
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      const watch = await watchReads(session);
      const asked: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/revenue/client-month")
          asked.push(request.url());
      });
      try {
        // The page's HTML and its RSC payload, as the browser and the router get them: no amount.
        const path = `/clients/${client.id}`;
        const html = await page.request.get(path);
        const rsc = await page.request.get(path, { headers: { RSC: "1" } });
        for (const [what, body] of [
          ["HTML", await html.text()],
          ["RSC payload", await rsc.text()],
        ] as const) {
          expect(body, `the ${what} has the hidden line`).toContain("₹ ••• of ₹ •••");
          expect(body, `the ${what} holds no amount`).not.toMatch(AMOUNT);
          expect(body, `the ${what} holds no figure`).not.toContain("87654");
        }

        await open(page, client);
        await expectSettled(page);
        const line = slot(page, "client-revenue");
        const toggle = slot(line, "client-revenue-toggle");
        await expect(line).toHaveText(/^Revenue\s*₹ ••• of ₹ •••\s*Show$/);
        expect(asked, "the page asks for no money").toEqual([]);
        expect(watch.server(), "and its render reads none").not.toContain(read);

        // Show reads it; what needs a look follows. No history entry.
        const entries = await page.evaluate(() => history.length);
        await toggle.click();
        const figures = slot(line, "client-revenue-figures");
        await expect(figures).toHaveText("₹0 of ₹87,654");
        await expect(toggle).toHaveText("Hide");
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(asked).toHaveLength(1);
        expect(watch.server().filter((path) => path === read)).toHaveLength(1);
        expect(await page.evaluate(() => history.length)).toBe(entries);

        // Hide forgets it: the next Show asks again.
        await toggle.click();
        await expect(slot(line, "client-revenue-masked")).toBeVisible();
        await expect(page.locator("main")).not.toContainText(AMOUNT);
        await toggle.click();
        await expect(figures).toBeVisible();
        expect(asked, "every Show asks").toHaveLength(2);

        // Another view and back to this one, a reload, and Back from another page: hidden.
        await slot(page, "client-tabs").getByRole("link", { name: "About" }).click();
        await expect(slot(page, "client-about")).toBeVisible();
        await slot(page, "client-tabs").getByRole("link", { name: "Work" }).click();
        await expect(slot(line, "client-revenue-masked")).toBeVisible();
        await toggle.click();
        await expect(figures).toBeVisible();
        await page.reload();
        await hydrated(page);
        await expect(slot(line, "client-revenue-masked")).toBeVisible();
        await expect(page.locator("main")).not.toContainText(AMOUNT);
        await toggle.click();
        await expect(figures).toBeVisible();
        await slot(page, "client-project").getByRole("link").click();
        await expect(slot(page, "project-page")).toBeVisible();
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));
        await expect(slot(line, "client-revenue-masked")).toBeVisible();
        await expect(page.locator("main")).not.toContainText(AMOUNT);
      } finally {
        watch.stop();
      }
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("while Revenue loads its line keeps its box; a read that fails says so with no amount", async ({
    page,
  }, info) => {
    const client = await workClient(info, "admin");
    const read = "/rest/v1/rpc/revenue_client_month_read";
    try {
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      const line = slot(page, "client-revenue");
      const toggle = slot(line, "client-revenue-toggle");
      const held = await holdReads(read, session);
      try {
        await open(page, client);
        await expectSettled(page);
        // Read in page coordinates: the tap may scroll the line into view.
        const boxOf = () =>
          line.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return { y: rect.top + window.scrollY, height: rect.height };
          });
        const before = await boxOf();
        await toggle.click();
        await expect(slot(line, "client-revenue-loading")).toBeVisible();
        await expect.poll(() => held.caught(), { message: "the read is held" }).toBe(true);
        const during = await boxOf();
        expect(Math.abs(during.y - before.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(during.height - before.height)).toBeLessThanOrEqual(1);
        held.release();
        await expect(slot(line, "client-revenue-figures")).toBeVisible();
      } finally {
        held.release();
      }

      const failing = await holdReads(read, session, "jwt-expired");
      try {
        await page.reload();
        await hydrated(page);
        await toggle.click();
        await expect(slot(line, "client-revenue-failed")).toHaveText("Couldn't load");
        await expect(line).toHaveText(/^Revenue\s*Couldn't load\s*Show$/);
        await expect(page.locator("main")).not.toContainText(AMOUNT);
      } finally {
        failing.release();
      }
      // Show asks again.
      await expect.poll(() => failing.active(), { message: "the read answers again" }).toBe(0);
      await toggle.click();
      await expect(slot(line, "client-revenue-figures")).toBeVisible();
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test("the money address refuses everyone but the Owner: Admin and Crew 403, signed out 401", async ({
  browser,
}, info) => {
  // The client's own Admin is refused as anyone else is.
  const client = await workClient(info, "admin");
  const path = `/api/revenue/client-month?client=${client.id}`;
  try {
    for (const role of ["admin", "staff"] as const) {
      const context = await browser.newContext({ storageState: storageStateFor(role) });
      try {
        const answer = await context.request.get(path);
        expect(answer.status(), `${role}: refused`).toBe(403);
        expect(answer.headers()["cache-control"]).toBe("no-store");
        expect(await answer.text()).not.toMatch(/₹|potential|achieved/);
      } finally {
        await context.close();
      }
    }
    const signedOut = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      expect((await signedOut.request.get(path)).status(), "signed out: 401").toBe(401);
    } finally {
      await signedOut.close();
    }
    // The Owner's own answer is never kept either.
    const owner = await browser.newContext({ storageState: storageStateFor("owner") });
    try {
      const answer = await owner.request.get(path);
      expect(answer.status()).toBe(200);
      expect(answer.headers()["cache-control"]).toBe("no-store");
      expect(await answer.text()).toContain("potential");
    } finally {
      await owner.close();
    }
  } finally {
    await removeClientFixture(client.name);
  }
});
