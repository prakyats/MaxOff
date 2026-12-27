import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  animationsSettled,
  closeKeyboard,
  expectBackStack,
  expectSheetAboveKeyboard,
  hydrated,
  memberIdOf,
  openKeyboard,
  openTaskActions,
  pageHeader,
  personLooks,
  removeClientFixture,
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  taskView,
  USERS,
} from "./helpers";
import { istDate, wallClock } from "./run-state";

/**
 * Phase 3 review (owner decision 2026-09-27): no client is ever left without an Admin. Making an
 * Admin Staff, or deactivating them, asks in the same confirmation where their clients go ("Move
 * Ravi's 2 clients to: [Admin ▾]", one pick for all or per client), moves them, then applies the
 * change. Each project has its own seeded Admin (`handover-<project>@`); the spec names its
 * clients per project, removes them first, and puts the person's role and status back itself.
 */
// Every test in a project uses that project's one person: one at a time.
test.describe.configure({ mode: "serial" });

const personOf = (info: TestInfo) => ({
  email: `handover-${info.project.name}@maxoff.local`,
  name: `Test Handover (${info.project.name})`,
});
const clientName = (info: TestInfo, what: string) => `Test Handover ${what} (${info.project.name})`;

const confirmation = (page: Page) => page.getByRole("alertdialog", { name: "Save these changes?" });
const record = (page: Page) =>
  page.locator('[data-slot="editable-record"]', {
    has: page.getByRole("heading", { name: "Profile", exact: true }),
  });

const CLIENTS = ["Role", "One", "Two", "Back"];

/** The person back to an active Admin running none of this spec's clients (a failed run's too). */
async function resetPerson(info: TestInfo): Promise<string> {
  for (const what of CLIENTS) await removeClientFixture(clientName(info, what));
  const id = await memberIdOf(personOf(info).email);
  await serviceUpdate(`members?id=eq.${id}`, {
    role: "admin",
    status: "active",
    deactivated_at: null,
  });
  return id;
}

async function seedClient(name: string, adminId: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: adminId,
  });
  return row.id;
}

async function adminOf(clientId: string): Promise<string | null> {
  const [row] = await serviceSelect<{ admin_id: string | null }>(
    `clients?id=eq.${clientId}&select=admin_id`,
  );
  return row?.admin_id ?? null;
}

async function openPerson(page: Page, id: string, name: string) {
  await page.goto(`/people/${id}`);
  await expect(pageHeader(page)).toContainText(name);
  await hydrated(page);
}

/** Edit → Role: Crew → Save, up to the confirmation. */
async function demote(page: Page, name: string) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByLabel("Role").click();
  await page.getByRole("option", { name: "Crew" }).click();
  await record(page).locator('[data-slot="save-record"]').click();
  await expect(confirmation(page)).toContainText(`${name}'s role will change from Admin to Crew.`);
}

test.describe("the Owner hands an Admin's clients over", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("before making them Staff, in the same confirmation", async ({ page }, info) => {
    const person = personOf(info);
    const id = await resetPerson(info);
    const client = await seedClient(clientName(info, "Role"), id);
    await openPerson(page, id, person.name);

    await demote(page, person.name);
    const save = confirmation(page).getByRole("button", { name: "Save" });
    const move = confirmation(page).getByLabel(`Move ${person.name}'s 1 client to`);
    await expect(move).toBeVisible();
    // Save waits for the choice: no client is left without an Admin.
    await expect(save).toBeDisabled();
    await move.click();
    await page.getByRole("option", { name: "Local Admin", exact: true }).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(record(page)).toContainText("Crew");
    expect(await adminOf(client)).toBe(await memberIdOf(USERS.admin.email));

    await resetPerson(info);
  });

  test("before deactivating them, one Admin for all or per client", async ({ page }, info) => {
    const person = personOf(info);
    const id = await resetPerson(info);
    const first = await seedClient(clientName(info, "One"), id);
    const second = await seedClient(clientName(info, "Two"), id);
    await openPerson(page, id, person.name);

    await page.getByRole("button", { name: `Actions for ${person.name}` }).click();
    await page.getByRole("menuitem", { name: "Deactivate" }).click();
    const dialog = page.getByRole("dialog", { name: `Deactivate ${person.name}?` });
    const commit = dialog.getByRole("button", { name: `Deactivate ${person.name}` });
    await expect(dialog.getByLabel(`Move ${person.name}'s 2 clients to`)).toContainText(
      "Choose who runs them",
    );
    await expect(commit).toBeDisabled();
    await dialog.getByLabel(`Move ${person.name}'s 2 clients to`).click();
    await page.getByRole("option", { name: "Local Admin", exact: true }).click();
    await expect(commit).toBeEnabled();
    // Per client: each row starts on the Admin chosen for all.
    await dialog.getByRole("button", { name: "Choose per client" }).click();
    await expect(dialog.getByLabel(clientName(info, "One"))).toContainText("Local Admin");
    await expect(dialog.getByLabel(clientName(info, "Two"))).toContainText("Local Admin");
    await commit.click();
    await expect(dialog).toBeHidden();

    const adminId = await memberIdOf(USERS.admin.email);
    expect(await adminOf(first)).toBe(adminId);
    expect(await adminOf(second)).toBe(adminId);
    const [row] = await serviceSelect<{ status: string }>(`members?id=eq.${id}&select=status`);
    expect(row?.status).toBe("deactivated");

    await resetPerson(info);
  });
});

test.describe("installed on a phone: the hand-over's back order (§14.2)", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the installed back gesture is a phone behaviour");

  test("select sheet → confirmation → edit mode; select sheet → deactivate dialog → page", async ({
    page,
  }, info) => {
    const person = personOf(info);
    const id = await resetPerson(info);
    await seedClient(clientName(info, "Back"), id);
    await runInstalled(page);
    await openPerson(page, id, person.name);
    const here = new RegExp(`/people/${id}$`);
    const sheet = page.locator('[data-slot="select-sheet"]');

    await demote(page, person.name);
    await confirmation(page).getByLabel(`Move ${person.name}'s 1 client to`).click();
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [
      { closes: sheet, url: here },
      { closes: confirmation(page), url: here },
    ]);
    // Still in edit mode with the change: leave it through Cancel → Discard.
    await record(page).getByRole("button", { name: "Cancel" }).click();
    await page
      .getByRole("alertdialog", { name: "Discard changes?" })
      .getByRole("button", { name: "Discard changes" })
      .click();

    await page.getByRole("button", { name: `Actions for ${person.name}` }).click();
    await page.getByRole("menuitem", { name: "Deactivate" }).click();
    const dialog = page.getByRole("dialog", { name: `Deactivate ${person.name}?` });
    await expect(dialog.getByLabel(`Move ${person.name}'s 1 client to`)).toContainText(
      "Choose who runs it",
    );
    await dialog.getByLabel(`Move ${person.name}'s 1 client to`).click();
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [
      { closes: sheet, url: here },
      { closes: dialog, url: here },
    ]);
    await expect(pageHeader(page)).toContainText(person.name);

    await resetPerson(info);
  });
});

/**
 * "When somebody leaves" (owner 26 Dec 2026): the same window also asks who takes their open tasks,
 * says what still waits, and moves everything with the deactivation or nothing.
 */
test.describe("the leaving list", () => {
  // A save sent through the service worker never meets a route.
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  const OWNER = [USERS.owner.email, USERS.owner.password] as const;
  const taskName = (info: TestInfo, what: string) =>
    `Test Leaving (${info.project.name}) · ${what}`;

  async function seedTask(info: TestInfo, what: string, people: string[]): Promise<string> {
    return rpcAs<string>(...OWNER, "task_create", {
      title: taskName(info, what),
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: new Date(wallClock().getTime() + 3 * 86_400_000).toISOString(),
      assignee_ids: people,
      primary_owner_id: people[0],
    });
  }

  async function fresh(info: TestInfo): Promise<string> {
    await removeTasksTitled(`Test Leaving (${info.project.name})`);
    const id = await resetPerson(info);
    await resetAttendanceAndLeave(id);
    return id;
  }

  async function openWindow(page: Page, name: string) {
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Deactivate" }).click();
    const dialog = page.getByRole("dialog", { name: `Deactivate ${name}?` });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-slot$="-loading"]')).toHaveCount(0);
    return { dialog, commit: dialog.getByRole("button", { name: `Deactivate ${name}` }) };
  }

  async function choose(page: Page, control: Locator, name: string) {
    await control.click();
    await page.getByRole("option", { name, exact: true }).click();
    // What is tapped next can lie where the name lay: at once it would be the second half of a double tap.
    await personLooks(page);
  }

  const leader = async (id: string) =>
    (
      await serviceSelect<{ primary_owner_id: string }>(`tasks?id=eq.${id}&select=primary_owner_id`)
    )[0]?.primary_owner_id;

  const statusOf = async (id: string) =>
    (await serviceSelect<{ status: string }>(`members?id=eq.${id}&select=status`))[0]?.status;

  test("their clients and open tasks move in one tap, one alert each", async ({ page }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    const client = await seedClient(clientName(info, "One"), id);
    const staff = await memberIdOf(USERS.staff.email);
    const admin = await memberIdOf(USERS.admin.email);
    const own = await seedTask(info, "Reel", [id]);
    const second = await seedTask(info, "Poster", [id]);
    const shared = await seedTask(info, "Plan", [id, staff]);
    try {
      await openPerson(page, id, person.name);
      const { dialog, commit } = await openWindow(page, person.name);
      const tasks = dialog.locator('[data-slot="task-handover"]');
      await expect(tasks).toContainText(`Local Staff is on “${taskName(info, "Plan")}” too`);
      await expect(commit).toBeDisabled();
      await choose(page, dialog.getByLabel(`Move ${person.name}'s 1 client to`), "Local Admin");
      await expect(commit).toBeDisabled();
      await choose(page, dialog.getByLabel(`Move ${person.name}'s 3 open tasks to`), "Local Admin");
      await expect(commit).toBeEnabled();

      // One by one: the shared task stands on who is on it too, and any of them can be changed.
      await dialog.getByRole("button", { name: "Choose per task" }).click();
      await expect(dialog.getByLabel(taskName(info, "Plan"))).toContainText("Local Staff");
      await expect(dialog.getByLabel(taskName(info, "Reel"))).toContainText("Local Admin");
      await choose(page, dialog.getByLabel(taskName(info, "Reel")), "Local Staff");
      // However long the list, the red button is on the screen.
      await dialog.evaluate((window_) => window_.scrollTo(0, 0));
      await expect(commit).toBeInViewport({ ratio: 1 });
      await commit.click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText("Deactivated · 1 client and 3 tasks moved")).toBeVisible();

      expect(await statusOf(id)).toBe("deactivated");
      expect(await adminOf(client)).toBe(admin);
      expect([await leader(own), await leader(second), await leader(shared)]).toEqual([
        staff,
        admin,
        staff,
      ]);
      const told = await serviceSelect<{ recipient_id: string; title: string }>(
        `notifications?kind=eq.tasks_handed_over&payload->task_ids=cs.["${second}"]&select=recipient_id,title`,
      );
      expect(told).toEqual([
        { recipient_id: admin, title: `Handed to you: ${taskName(info, "Poster")}` },
      ]);
      const both = await serviceSelect<{ recipient_id: string; title: string }>(
        `notifications?kind=eq.tasks_handed_over&payload->task_ids=cs.["${own}"]&select=recipient_id,title`,
      );
      expect(both).toEqual([{ recipient_id: staff, title: "2 tasks were handed to you" }]);
    } finally {
      await fresh(info);
    }
  });

  test("a long name stays inside the window, the red button too", async ({ page }, info) => {
    const id = await fresh(info);
    const long = `Venkatanarasimha Krishnamurthy Iyer (${info.project.name})`;
    await serviceUpdate(`members?id=eq.${id}`, { full_name: long });
    try {
      await seedTask(info, "Reel", [id]);
      await openPerson(page, id, long);
      const { dialog, commit } = await openWindow(page, long);
      await expect(commit).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate((window_) => window_.scrollWidth - window_.clientWidth)).toBe(0);
    } finally {
      await serviceUpdate(`members?id=eq.${id}`, { full_name: personOf(info).name });
      await fresh(info);
    }
  });

  test("a › line keeps what is chosen; Cancel forgets it", async ({ page }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    await seedTask(info, "Reel", [id]);
    await serviceInsert("attendance_days", {
      member_id: id,
      work_date: istDate(new Date(wallClock().getTime() - 86_400_000)),
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: wallClock().toISOString(),
    });
    try {
      await openPerson(page, id, person.name);
      const label = `Move ${person.name}'s 1 open task to`;
      const first = await openWindow(page, person.name);
      await choose(page, first.dialog.getByLabel(label), "Local Admin");
      await first.dialog.getByLabel("Reason (optional)").fill("Moving away");
      await first.dialog.getByRole("link", { name: /Days to approve/ }).click();
      await expect(page).toHaveURL(new RegExp(`/people/${id}/attendance`));
      await expect(first.dialog).toBeHidden();

      const again = await openWindow(page, person.name);
      await expect(again.dialog.getByLabel(label)).toContainText("Local Admin");
      await expect(again.dialog.getByLabel("Reason (optional)")).toHaveValue("Moving away");
      await expect(again.commit).toBeEnabled();
      await again.dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(again.dialog).toBeHidden();

      const third = await openWindow(page, person.name);
      await expect(third.dialog.getByLabel(label)).toContainText("Choose who takes it");
      await expect(third.dialog.getByLabel("Reason (optional)")).toHaveValue("");
      await expect(third.commit).toBeDisabled();
    } finally {
      await fresh(info);
    }
  });

  /** A waiting day from an earlier month: its line opens that month. */
  async function seedWaitingDay(id: string) {
    const lastMonth = istDate(
      new Date(Date.parse(`${istDate(wallClock()).slice(0, 7)}-01`) - 43_200_000),
    );
    await serviceInsert("attendance_days", {
      member_id: id,
      work_date: lastMonth,
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: wallClock().toISOString(),
    });
    return lastMonth.slice(0, 7);
  }

  test("a › line to the person's own tab takes the page's place; Back goes where they came from", async ({
    page,
  }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    const month = await seedWaitingDay(id);
    try {
      await page.goto("/people");
      await openPerson(page, id, person.name);
      const { dialog } = await openWindow(page, person.name);
      await dialog.getByRole("link", { name: /Days to approve/ }).click();
      await expect(page).toHaveURL(new RegExp(`/people/${id}/attendance\\?month=${month}$`));
      await expect(dialog).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(/\/people$/);
    } finally {
      await fresh(info);
    }
  });

  test("a list that can't be read is read again in place, and what was chosen stands", async ({
    page,
  }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    await seedTask(info, "Reel", [id]);
    await seedWaitingDay(id);
    const label = `Move ${person.name}'s 1 open task to`;
    const admin = await memberIdOf(USERS.admin.email);
    // One route, before the page is opened and to the end (must-know: CI's Chrome 153), with a switch inside.
    let answers: "whole" | "none" | "without the Admin" = "whole";
    await page.route("**/api/team/leaving*", async (route) => {
      if (answers === "whole") return route.fallback();
      if (answers === "none") return route.abort();
      const response = await route.fetch();
      const body = (await response.json()) as { data: { people: { id: string }[] } };
      body.data.people = body.data.people.filter((one) => one.id !== admin);
      return route.fulfill({ response, json: body });
    });
    try {
      await openPerson(page, id, person.name);
      const first = await openWindow(page, person.name);
      await choose(page, first.dialog.getByLabel(label), "Local Admin");
      await first.dialog.getByRole("link", { name: /Days to approve/ }).click();
      await expect(first.dialog).toBeHidden();
      answers = "none";
      const { dialog, commit } = await openWindow(page, person.name);
      await expect(dialog).toContainText(`Couldn't load what ${person.name} has open.`);
      await expect(commit).toBeDisabled();
      answers = "whole";
      await dialog.getByRole("button", { name: "Try again" }).click();
      await expect(dialog.getByLabel(label)).toContainText("Local Admin");
      await expect(commit).toBeEnabled();

      // Whoever was chosen has left meanwhile: the box says nobody is chosen.
      await dialog.getByRole("link", { name: /Days to approve/ }).click();
      await expect(dialog).toBeHidden();
      answers = "without the Admin";
      const last = await openWindow(page, person.name);
      await expect(last.dialog.getByLabel(label)).toContainText("Choose who takes it");
      await expect(last.commit).toBeDisabled();
    } finally {
      await fresh(info);
    }
  });

  test("while it is deactivating no line leaves the window", async ({ page }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    await seedWaitingDay(id);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let holds = false;
    // Before the page is opened (must-know: CI's Chrome 153).
    await page.route(`**/people/${id}`, async (route) => {
      if (holds && route.request().method() === "POST") await held;
      await route.continue();
    });
    try {
      await openPerson(page, id, person.name);
      const { dialog, commit } = await openWindow(page, person.name);
      holds = true;
      await commit.click();
      await expect(dialog.getByRole("button", { name: /Deactivating/ })).toBeVisible();
      // Marked as disabled, so only a forced press reaches it, as a finger would.
      await dialog.getByRole("link", { name: /Days to approve/ }).click({ force: true });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/people/${id}$`));
      answer();
      await expect(dialog).toBeHidden();
      await expect(page.locator('[data-slot="person-profile"]:visible')).toContainText(
        "Deactivated",
      );
      // A line taken at the press would open once the window is gone, a moment later.
      await personLooks(page);
      await personLooks(page);
      await expect(page).toHaveURL(new RegExp(`/people/${id}$`));
      expect(await statusOf(id)).toBe("deactivated");
    } finally {
      await fresh(info);
    }
  });

  test("on a phone the buttons never cover the reason being typed", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "an on-screen keyboard");
    const person = personOf(info);
    const id = await fresh(info);
    for (const what of ["Reel", "Poster", "Plan"]) await seedTask(info, what, [id]);
    await seedWaitingDay(id);
    try {
      await openPerson(page, id, person.name);
      const { dialog, commit } = await openWindow(page, person.name);
      await dialog.getByRole("button", { name: "Choose per task" }).click();
      await expect(commit).toBeInViewport({ ratio: 1 });
      const reason = dialog.getByLabel("Reason (optional)");
      await animationsSettled(page);
      await expectSheetAboveKeyboard(page, dialog, reason);
      await reason.focus();
      await openKeyboard(page, 320);
      await expect
        .poll(async () => {
          const field = await reason.boundingBox();
          const footer = await dialog.locator('[data-slot="dialog-footer"]').boundingBox();
          return field && footer ? Math.round(footer.y - (field.y + field.height)) : -1;
        })
        .toBeGreaterThanOrEqual(0);
      await closeKeyboard(page);
      await expect(commit).toBeInViewport({ ratio: 1 });
    } finally {
      await fresh(info);
    }
  });

  test("a list that changed meanwhile moves nothing and is read again", async ({ page }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    const one = await seedTask(info, "Reel", [id]);
    try {
      await openPerson(page, id, person.name);
      const { dialog, commit } = await openWindow(page, person.name);
      await choose(page, dialog.getByLabel(`Move ${person.name}'s 1 open task to`), "Local Admin");
      const late = await seedTask(info, "Late", [id]);
      await commit.click();
      await expect(page.getByText(/changed while this window was open/)).toBeVisible();
      expect(await statusOf(id)).toBe("active");
      expect(await leader(one)).toBe(id);
      // The new list, the choice still made: the same tap goes through.
      await expect(dialog.getByLabel(`Move ${person.name}'s 2 open tasks to`)).toContainText(
        "Local Admin",
      );
      await commit.click();
      await expect(dialog).toBeHidden();
      expect(await leader(late)).toBe(await memberIdOf(USERS.admin.email));
      expect(await statusOf(id)).toBe("deactivated");
    } finally {
      await fresh(info);
    }
  });

  test("with nothing open the window is as it was", async ({ page }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    try {
      await openPerson(page, id, person.name);
      const { dialog, commit } = await openWindow(page, person.name);
      await expect(commit).toBeEnabled();
      await expect(dialog.locator('[data-slot$="-handover"]')).toHaveCount(0);
      await expect(dialog.locator('[data-slot="still-waiting"]')).toHaveCount(0);
      await commit.click();
      await expect(
        page.getByText("Deactivated", { exact: true }).filter({ visible: true }).first(),
      ).toBeVisible();
      expect(await statusOf(id)).toBe("deactivated");
    } finally {
      await fresh(info);
    }
  });

  test("a task somebody who left is still on says so to the Owner, not to the Crew", async ({
    page,
    browser,
  }, info) => {
    const person = personOf(info);
    const id = await fresh(info);
    const staff = await memberIdOf(USERS.staff.email);
    const task = await seedTask(info, "Banner", [id, staff]);
    await rpcAs(...OWNER, "member_deactivate", { member_id: id });
    const crew = await browser.newContext({ storageState: storageStateFor("staff") });
    try {
      await page.goto(`/tasks/${task}`);
      await hydrated(page);
      await taskView(page, "details").click();
      const row = page.locator(`[data-slot="task-person"][data-member="${id}"]:visible`);
      await expect(row).toContainText(`${person.name} · left`);
      await expect(page.getByRole("button", { name: /^Remind/ })).not.toContainText("Test");
      // They led it: nobody is waited for, somebody has to be chosen.
      await expect(
        page.getByText(/^Test .* has left\. Choose who leads it\.$/).filter({ visible: true }),
      ).toHaveCount(1);
      await expect(page.getByText(/^Waiting for .+ to note it$/)).toHaveCount(0);

      await openTaskActions(page);
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      const chip = page.locator(`[data-slot="task-assignee"][data-member="${id}"]`);
      await expect(chip).toContainText(person.name);
      await expect(chip.locator('[data-slot="task-assignee-left"]')).toHaveText("left");

      // The Crew read the line they always read: hers was never noted, their own is noted and begun.
      for (const fn of ["task_acknowledge", "task_start"]) {
        await rpcAs(USERS.staff.email, USERS.staff.password, fn, { task_id: task });
      }
      const theirs = await crew.newPage();
      await theirs.goto(`/tasks/${task}`);
      await hydrated(theirs);
      await taskView(theirs, "details").click();
      const same = theirs.locator(`[data-slot="task-person"][data-member="${id}"]:visible`);
      await expect(same).toBeVisible();
      await expect(same).not.toContainText("left");
      await expect(
        theirs.getByText(/^Waiting for Test.* to note it$/).filter({ visible: true }),
      ).toHaveCount(1);
      await expect(theirs.getByText(/has left/)).toHaveCount(0);
    } finally {
      await crew.close();
      await fresh(info);
    }
  });
});
