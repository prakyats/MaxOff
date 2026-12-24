import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  holdReads,
  hydrated,
  memberIdOf,
  openThresholdGroups,
  ownSession,
  pressRowIcon,
  removeJobTitles,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { describeOffDays, istWeekday, pinnedOffDays, WEEKDAY_LONG } from "./calendar";
import { wallClock } from "./run-state";

/**
 * Settings (task 1.4): the company profile, weekly off days, holidays, thresholds and the job
 * title list, plus who may open which section. The Owner tests change the one organization
 * row, so they run in order and put their changes back where a later test depends on them.
 */
// Still ahead, so the Owner may remove it (V5a 6b: only before its date); 2 Oct 2037 is a Friday.
const HOLIDAY = { date: "2037-10-02", name: "Gandhi Jayanti" };
// Already past: it stays, with no Remove.
const PAST_HOLIDAY = { date: "2026-01-26", name: "Republic Day (past)" };

// One organization, one job-title list: every test here writes to the same rows, so the file
// runs in order rather than racing itself (the Admin test would otherwise add a title while
// the Owner test is asserting the order of the list).
test.describe.configure({ mode: "serial" });

/**
 * Runs `change` and puts these columns of the one settings row back whatever became of it: stopped
 * halfway, a test left the whole team with six days off, and other specs went red for it.
 */
async function puttingBack(columns: string, change: () => Promise<void>): Promise<void> {
  const [before] = await serviceSelect<Record<string, unknown>>(`org_settings?select=${columns}`);
  try {
    await change();
  } finally {
    if (before) await serviceUpdate("org_settings?org_id=not.is.null", before);
  }
}

test.describe("Owner", () => {
  test.use({ storageState: storageStateFor("owner") });
  // Settings is a first-class phone screen since 1.5; these tests drive the desktop controls
  // (the four-icon list row, the wide forms). The phone shapes are in `mobile.spec.ts`.
  test.skip(({ isMobile }) => Boolean(isMobile), "these drive the desktop controls");

  test("opens every built section from the control centre", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    // Every section is built since v4.0 (Google Drive, 8.3), so every row is a link.

    for (const [name, heading] of [
      ["Company", "Company"],
      ["Days off & holidays", "Days off & holidays"],
      ["Thresholds", "Thresholds"],
      ["Job titles", "Job titles"],
      ["Task types", "Task types"],
      // Stage presets are the Templates page's first section (6b.6 owner note).
      ["Templates", "Templates"],
      ["Google Drive", "Google Drive"],
    ] as const) {
      await page.goto("/settings");
      await hydrated(page);
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Settings" }).first().click();
      await expect(page).toHaveURL(/\/settings$/);
    }
  });

  test("renames the company and refuses an empty name", async ({ page }) => {
    await page.goto("/settings/company");
    await expect(page.getByLabel("Timezone")).toBeDisabled();

    await page.getByLabel("Company name").fill("");
    await page.getByRole("button", { name: "Save company" }).click();
    await expect(page.locator('[data-slot="field-error"]')).toContainText("required");

    await page.getByLabel("Company name").fill("Pixora Clips (renamed)");
    await page.getByRole("button", { name: "Save company" }).click();
    await expect(page.getByText("Company profile saved")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Company name")).toHaveValue("Pixora Clips (renamed)");
  });

  test("sets the weekly off days and refuses a week with no working day", async ({ page }) => {
    // The suite runs with the seed's Sunday off, unless today is a Sunday: the global setup
    // then moves that day off to Monday (e2e/calendar.ts), and this test starts from there.
    const [off] = pinnedOffDays([0], istWeekday(wallClock()));
    const initial = WEEKDAY_LONG[off ?? 0];
    const others = WEEKDAY_LONG.filter((day) => day !== initial);
    const second = others.find((day) => day === "Saturday") ?? others[0];
    await puttingBack("weekly_off_days", async () => {
      await page.goto("/settings/days-off");
      // A tap before the page is ready is lost, and here it was the first of the six.
      await hydrated(page);
      await expect(page.getByText(`Currently ${describeOffDays([off ?? 0])}.`)).toBeVisible();

      for (const day of others) {
        await page.getByRole("checkbox", { name: day }).click();
      }
      await page.getByRole("button", { name: "Save days off" }).click();
      await expect(page.locator('[data-slot="field-error"]')).toContainText("working day");

      for (const day of others.filter((day) => day !== second)) {
        await page.getByRole("checkbox", { name: day }).click();
      }
      await page.getByRole("button", { name: "Save days off" }).click();
      await expect(page.getByText("Weekly off days saved")).toBeVisible();
      await page.reload();
      const both = [off ?? 0, WEEKDAY_LONG.indexOf(second ?? "Saturday")];
      await expect(page.getByText(`Currently ${describeOffDays(both)}.`)).toBeVisible();

      // Back to the setting the rest of the suite runs with.
      await page.getByRole("checkbox", { name: second ?? "Saturday" }).click();
      await page.getByRole("button", { name: "Save days off" }).click();
      await expect(page.getByText("Weekly off days saved")).toBeVisible();
      await page.reload();
      await expect(page.getByText(`Currently ${describeOffDays([off ?? 0])}.`)).toBeVisible();
    });
  });

  test("adds a holiday, refuses the same date twice, and removes it again", async ({ page }) => {
    await page.goto("/settings/days-off");
    await expect(page.getByText("No holidays yet")).toBeVisible();

    // "Add holiday" opens a dialog; the commit is inside it (the action colour rule, ADR-0015).
    const addHoliday = async (date: string, name: string) => {
      await page.getByRole("button", { name: "Add holiday" }).click();
      const dialog = page.getByRole("dialog", { name: "Add a holiday" });
      await dialog.getByLabel("Date").fill(date);
      await dialog.getByLabel("Name", { exact: true }).fill(name);
      await dialog.getByRole("button", { name: "Add holiday" }).click();
      return dialog;
    };
    await addHoliday(HOLIDAY.date, HOLIDAY.name);
    await expect(page.getByText("Holiday added")).toBeVisible();
    const row = page.locator('[data-slot="holiday-row"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(HOLIDAY.name);
    await expect(row).toContainText("Fri 2 Oct");
    await expect(row).not.toContainText(HOLIDAY.date);

    const again = await addHoliday(HOLIDAY.date, "Same date again");
    await expect(again.locator('[data-slot="form-alert"]')).toContainText(
      "already a holiday on that date",
    );
    await again.getByRole("button", { name: "Cancel" }).click();
    await expect(again).toBeHidden();

    await page.getByRole("button", { name: `Remove ${HOLIDAY.name}` }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: `Remove ${HOLIDAY.name}` })
      .click();
    await expect(page.getByText("Holiday removed")).toBeVisible();
    await expect(page.getByText("No holidays yet")).toBeVisible();
  });

  test("a holiday on or before today has no Remove: it already shaped attendance and leave (V5a 6b)", async ({
    page,
  }) => {
    await serviceRest(`holidays?name=eq.${encodeURIComponent(PAST_HOLIDAY.name)}`, {
      method: "DELETE",
    });
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceInsert("holidays", { org_id: org?.id, ...PAST_HOLIDAY });
    await page.goto("/settings/days-off");
    const row = page.locator('[data-slot="holiday-row"]', { hasText: PAST_HOLIDAY.name });
    await expect(row).toContainText("past");
    await expect(row.getByRole("button", { name: `Remove ${PAST_HOLIDAY.name}` })).toHaveCount(0);
    await serviceRest(`holidays?name=eq.${encodeURIComponent(PAST_HOLIDAY.name)}`, {
      method: "DELETE",
    });
  });

  test("saves the thresholds and refuses an Owner escalation before the Admin one", async ({
    page,
  }) => {
    await page.goto("/settings/thresholds");
    // 6b.6: the groups at first glance (Approvals joined in v1.9 W4), each a row with its summary;
    // open the ones to change. The suite runs with the working hours off (global-setup.ts).
    await expect(page.locator('[data-slot="threshold-group"]')).toHaveCount(5);
    await expect(page.locator('[data-slot="threshold-summary"]').first()).toHaveText(
      /^Working hours off · end-of-day reminder 8:30 pm$/,
    );
    await openThresholdGroups(page, "Working day", "Tasks", "Client work", "Notifications");
    await expect(page.getByLabel("End-of-day reminder")).toHaveValue("20:30");

    await page.getByLabel("Escalate to the Owner after (hours)").fill("2");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.locator('[data-slot="field-error"]')).toContainText("second level");

    await page.getByLabel("Escalate to the Owner after (hours)").fill("8");
    await page.getByLabel("End-of-day reminder").fill("21:00");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.getByText("Thresholds saved")).toBeVisible();
    await page.reload();
    await openThresholdGroups(page, "Working day", "Tasks", "Client work", "Notifications");
    await expect(page.getByLabel("End-of-day reminder")).toHaveValue("21:00");

    // The workload warning (4B, kickoff 4 decision 11): 4 by default, at least 1. Never saved
    // as anything else here: the task spec's warning check runs against 4 in parallel.
    const workload = page.getByLabel("Workload warning (tasks due that day)");
    await expect(workload).toHaveValue("4");
    await workload.fill("0");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.locator('[data-slot="field-error"]')).toContainText("at least 1 task");
    await workload.fill("4");

    // The weekly summary's day (6.5, kickoff 6 decision 23): Monday by default, the Owner's to set.
    const digestDay = page.locator('[data-field="weekly-digest-day"]');
    await expect(digestDay).toContainText("Monday");
    await digestDay.click();
    await page.getByRole("option", { name: "Friday" }).click();
    await expect(digestDay).toContainText("Friday");

    await page.getByLabel("End-of-day reminder").fill("20:30");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.getByText("Thresholds saved")).toBeVisible();
    await page.reload();
    await openThresholdGroups(page, "Working day", "Tasks", "Client work", "Notifications");
    await expect(page.locator('[data-field="weekly-digest-day"]')).toContainText("Friday");
    await page.locator('[data-field="weekly-digest-day"]').click();
    await page.getByRole("option", { name: "Monday" }).click();
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.getByText("Thresholds saved")).toBeVisible();
    // The page keys the form on the saved settings, so a save that changes them remounts it with
    // the new values once the refresh lands, which is a moment after the toast (shown as the
    // action returns). An edit typed in between is put back: CI 43026387689 typed "200" below,
    // the remount restored 24, and the Save passed. Reload, as after the other saves, so the next
    // edits go into the settled form.
    await page.reload();
    await openThresholdGroups(page, "Client work");

    // Client work escalations (amendment C E1, E2; 7B): the Owner's two fields, range-checked.
    const overdue = page.getByLabel("Overdue deliverable → you after (hours)");
    const undecided = page.getByLabel("Undecided period → you after (days)");
    await expect(overdue).toHaveValue("24");
    await expect(undecided).toHaveValue("2");
    await overdue.fill("200");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.locator('[data-slot="field-error"]').first()).toBeVisible();
    await overdue.fill("36");
    await undecided.fill("3");
    // The digest day's "Thresholds saved" can still be on screen: it must not stand for this
    // save, or the reload below races the save (7B rework: red on every local run).
    await expect(page.getByText("Thresholds saved")).toBeHidden();
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.getByText("Thresholds saved")).toBeVisible();
    await page.reload();
    await openThresholdGroups(page, "Client work");
    await expect(overdue).toHaveValue("36");
    await expect(undecided).toHaveValue("3");
    await overdue.fill("24");
    await undecided.fill("2");
    await page.getByRole("button", { name: "Save thresholds" }).click();
    await expect(page.getByText("Thresholds saved")).toBeVisible();
  });

  test("keeps an edit typed straight after Save when the saved values arrive (v7.0)", async ({
    page,
  }) => {
    // The v2.0 X6 review's known bug (ROADMAP v2.1, "The Thresholds form puts back an edit"): the
    // toast shows as the action returns and the re-read screen lands a moment later; the form,
    // keyed on the saved values, remounted then and put back whatever was typed in between. The
    // re-read's settings are held here, so "in between" lasts as long as the test needs.
    await puttingBack("logout_reminder_time,item_overdue_escalate_hours", async () => {
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      await page.goto("/settings/thresholds");
      await openThresholdGroups(page, "Working day", "Client work");
      const reminder = page.getByLabel("End-of-day reminder");
      const overdue = page.getByLabel("Overdue deliverable → you after (hours)");
      await expect(overdue).toHaveValue("24");
      await reminder.fill("21:15");
      // The save's own read and write pass; the re-read that follows them is held (the action
      // answers with the re-rendered screen, so a hold on every read held the save itself).
      const hold = await holdReads("/rest/v1/org_settings", session, "wait", { afterWrite: true });
      try {
        await page.getByRole("button", { name: "Save thresholds" }).click();
        await expect(page.getByText("Thresholds saved")).toBeVisible();
        await overdue.fill("30");
      } finally {
        hold.release();
      }
      // The saved values have arrived once the Working day row's summary reads the new time.
      await expect(page.locator('[data-slot="threshold-summary"]').first()).toContainText(
        "9:15 pm",
      );
      await expect(overdue, "the edit typed after Save is still there").toHaveValue("30");
      await expect(reminder).toHaveValue("21:15");
      // The first save's "Thresholds saved" must be gone, or it stands for this save and the
      // reload below races it (as in the test above).
      await expect(page.getByText("Thresholds saved")).toBeHidden();
      await page.getByRole("button", { name: "Save thresholds" }).click();
      await expect(page.getByText("Thresholds saved")).toBeVisible();
      await page.reload();
      await openThresholdGroups(page, "Working day", "Client work");
      await expect(overdue, "and its Save stored it").toHaveValue("30");
      // Put both back for the other specs.
      await reminder.fill("20:30");
      await overdue.fill("24");
      await page.getByRole("button", { name: "Save thresholds" }).click();
      await expect(page.getByText("Thresholds saved")).toBeVisible();
    });
  });

  test("adds, renames, reorders and archives a job title", async ({ page }) => {
    // What this test leaves behind (an archived "Colourist") would refuse the rename on the
    // next run of a database that was not reset (2.6).
    await removeJobTitles(["Colorist", "Colourist", "Sound Engineer"]);
    await page.goto("/settings/job-titles");
    const names = page.locator('[data-slot="list-item"]');
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/]);

    // C4, the Settings Add pattern: "Add job title" on the list's heading opens a dialog whose
    // commit is "Add job title" (was an inline field and an "Add" button).
    await page.getByRole("button", { name: "Add job title" }).click();
    let add = page.getByRole("dialog", { name: "Add a job title" });
    await add.getByLabel("Name", { exact: true }).fill("Colorist");
    await add.getByRole("button", { name: "Add job title" }).click();
    await expect(page.getByText("Job title added")).toBeVisible();
    await expect(add).toBeHidden();
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/, /Colorist/]);

    // The same name again (case and spaces aside) is the unique index, said in plain words.
    await page.getByRole("button", { name: "Add job title" }).click();
    add = page.getByRole("dialog", { name: "Add a job title" });
    await add.getByLabel("Name", { exact: true }).fill("  colorist ");
    await add.getByRole("button", { name: "Add job title" }).click();
    await expect(add.locator('[data-slot="form-alert"]')).toContainText(
      "already a job title with that name",
    );
    await add.getByRole("button", { name: "Cancel" }).click();

    await pressRowIcon(page.getByRole("button", { name: "Move Colorist up" }));
    await expect(names).toHaveText([/Video Editor/, /Colorist/, /Graphic Designer/]);
    await pressRowIcon(page.getByRole("button", { name: "Move Colorist down" }));
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/, /Colorist/]);
    // The first entry cannot go further up.
    await expect(page.getByRole("button", { name: "Move Video Editor up" })).toBeDisabled();

    await page.getByRole("button", { name: "Rename Colorist" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill("Colourist");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Job title renamed")).toBeVisible();
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/, /Colourist/]);

    // D6: Archive and Undo in its toast (the Archived section at the foot: V5b-0 item 9, below).
    const deleteColourist = async () => {
      await pressRowIcon(page.getByRole("button", { name: "Archive Colourist" }));
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Archive Colourist" })
        .click();
      await expect(names).toHaveText([/Video Editor/, /Graphic Designer/]);
    };
    await deleteColourist();
    await expect(page.locator('[data-slot="archived-list-item"]')).toHaveCount(0);
    await page
      .locator("[data-sonner-toast]", { hasText: "Colourist archived" })
      .getByRole("button", { name: "Undo" })
      .click();
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/, /Colourist/]);
    await deleteColourist();

    // An archived title is not offered when someone is invited.
    await page.goto("/people");
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await page.getByLabel("Job title").click();
    await expect(page.getByRole("option", { name: "Colourist" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await page.goto("/settings/job-titles");
    await expect(names).toHaveText([/Video Editor/, /Graphic Designer/]);
  });
});

test.describe("Owner: Delete only what was never used (V5a 6c)", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => Boolean(isMobile), "these drive the desktop controls");

  test("deletes a job title no one ever held, even renamed; one someone once held says to archive it", async ({
    page,
  }) => {
    const spare = "Spare title (6c)";
    const used = "Once held title (6c)";
    await removeJobTitles([spare, used, "Spare draft (6c)"]);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const draft = await serviceInsert<{ id: string }>("list_items", {
      org_id: org?.id,
      list_key: "job_title",
      name: "Spare draft (6c)",
      position: "y1",
    });
    // Its own history never blocks Delete (V5b-0 item 8, owner 2026-10-22): renamed, still unused.
    await serviceRest(`list_items?id=eq.${draft.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: spare }),
    });
    const made = await serviceInsert<{ id: string }>("list_items", {
      org_id: org?.id,
      list_key: "job_title",
      name: used,
      position: "y2",
    });
    // Another record's history naming it is use: a person held it once, then went back.
    const staffId = await memberIdOf(USERS.staff.email);
    const [staff] = await serviceSelect<{ job_title_id: string | null }>(
      `members?id=eq.${staffId}&select=job_title_id`,
    );
    for (const title of [made.id, staff?.job_title_id ?? null]) {
      await serviceRest(`members?id=eq.${staffId}`, {
        method: "PATCH",
        body: JSON.stringify({ job_title_id: title }),
      });
    }

    await page.goto("/settings/job-titles");
    const names = page.locator('[data-slot="list-item"]');
    await pressRowIcon(page.getByRole("button", { name: `Delete ${used}`, exact: true }));
    const inUse = page.getByRole("alertdialog", { name: `“${used}” is in use` });
    await expect(inUse).toContainText("In use — archive it instead.");
    await expect(inUse.getByRole("button", { name: `Delete ${used}` })).toHaveCount(0);
    await inUse.getByRole("button", { name: "Close" }).click();
    await expect(inUse).toBeHidden();
    await expect(names).toContainText([used]);

    await pressRowIcon(page.getByRole("button", { name: `Delete ${spare}`, exact: true }));
    const confirm = page.getByRole("alertdialog", { name: `Delete job title “${spare}”?` });
    await expect(confirm).toContainText("Nothing has ever used it, so it goes for good.");
    await confirm.getByRole("button", { name: `Delete ${spare}` }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText(`${spare} deleted`)).toBeVisible();
    await expect(names.filter({ hasText: spare })).toHaveCount(0);
    expect(
      await serviceSelect(`list_items?name=eq.${encodeURIComponent(spare)}&select=id`),
    ).toEqual([]);
    await removeJobTitles([used]);
  });
});

test.describe("Archived (n) at a list's foot (V5b-0 item 9)", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "these drive the desktop controls");
  const archivedToggle = (page: Page) => page.locator('[data-slot="archived-toggle"]');
  const archivedRow = (page: Page, name: string) =>
    page.locator('[data-slot="archived-item"]', { hasText: name });

  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("archive → it waits under Archived → Restore brings it back; Delete removes an unused one", async ({
      page,
    }) => {
      const name = "Archive me (9)";
      await removeJobTitles([name]);
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("list_items", {
        org_id: org?.id,
        list_key: "job_title",
        name,
        position: "y3",
      });
      await page.goto("/settings/job-titles");
      const names = page.locator('[data-slot="list-item"]');
      await pressRowIcon(page.getByRole("button", { name: `Archive ${name}` }));
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: `Archive ${name}` })
        .click();
      await expect(names.filter({ hasText: name })).toHaveCount(0);

      // Collapsed by default; opening it is a view control: no history entry.
      await expect(archivedToggle(page)).toHaveText(/^Archived \(\d+\)$/);
      await expect(archivedRow(page, name)).toBeHidden();
      const before = await page.evaluate(() => history.length);
      await archivedToggle(page).click();
      await expect(archivedRow(page, name)).toBeVisible();
      expect(await page.evaluate(() => history.length)).toBe(before);

      await archivedRow(page, name)
        .getByRole("button", { name: `Restore ${name}` })
        .click();
      await expect(page.getByText(`${name} restored`)).toBeVisible();
      await expect(names.filter({ hasText: name })).toHaveCount(1);
      await expect(archivedRow(page, name)).toHaveCount(0);

      // Archived again, never used by anything else: the Owner deletes it from Archived.
      await pressRowIcon(page.getByRole("button", { name: `Archive ${name}` }));
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: `Archive ${name}` })
        .click();
      await expect(names.filter({ hasText: name })).toHaveCount(0);
      if (!(await archivedRow(page, name).isVisible())) await archivedToggle(page).click();
      await archivedRow(page, name)
        .getByRole("button", { name: `Delete ${name}` })
        .click();
      const confirm = page.getByRole("alertdialog", { name: `Delete job title “${name}”?` });
      await confirm.getByRole("button", { name: `Delete ${name}` }).click();
      await expect(confirm).toBeHidden();
      await expect(archivedRow(page, name)).toHaveCount(0);
      expect(
        await serviceSelect(`list_items?name=eq.${encodeURIComponent(name)}&select=id`),
      ).toEqual([]);
    });
  });

  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("restores an archived job title and has no Delete", async ({ page }) => {
      const name = "Admin archived (9)";
      await removeJobTitles([name]);
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("list_items", {
        org_id: org?.id,
        list_key: "job_title",
        name,
        position: "y4",
        archived_at: wallClock().toISOString(),
      });
      await page.goto("/settings/job-titles");
      await archivedToggle(page).click();
      const row = archivedRow(page, name);
      await expect(row.getByRole("button", { name: `Restore ${name}` })).toBeVisible();
      await expect(row.getByRole("button", { name: `Delete ${name}` })).toHaveCount(0);
      await row.getByRole("button", { name: `Restore ${name}` }).click();
      await expect(page.locator('[data-slot="list-item"]').filter({ hasText: name })).toHaveCount(
        1,
      );
      await removeJobTitles([name]);
    });
  });
});

test.describe("Admin", () => {
  test.use({ storageState: storageStateFor("admin") });
  test.skip(({ isMobile }) => Boolean(isMobile), "these drive the desktop controls");

  test("gets the lists but none of the company settings", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "Job titles", exact: true })).toBeVisible();
    // Task types are the Owner's too (Kickoff 4 decision 15), although the lists are theirs.
    for (const ownerOnly of [
      "Company",
      "Days off & holidays",
      "Thresholds",
      "Google Drive",
      "Sign-in",
      "Task types",
    ]) {
      await expect(page.getByText(ownerOnly, { exact: true })).toHaveCount(0);
    }

    for (const path of [
      "/settings/company",
      "/settings/days-off",
      "/settings/thresholds",
      "/settings/sign-in",
      "/settings/task-types",
    ]) {
      await page.goto(path);
      await expect(page, `${path} for an Admin`).toHaveURL(/\/forbidden(\?|$)/);
    }
  });

  test("edits the job titles (lists.manage, PERMISSIONS §1)", async ({ page }) => {
    // The archived one from an earlier run would make "add" a duplicate (2.6).
    await removeJobTitles(["Colorist", "Colourist", "Sound Engineer"]);
    await page.goto("/settings/job-titles");
    await page.getByRole("button", { name: "Add job title" }).click();
    const add = page.getByRole("dialog", { name: "Add a job title" });
    await add.getByLabel("Name", { exact: true }).fill("Sound Engineer");
    await add.getByRole("button", { name: "Add job title" }).click();
    await expect(page.getByText("Job title added")).toBeVisible();
    await expect(page.locator('[data-slot="list-item"]')).toContainText(["Sound Engineer"]);
    // Delete is the Owner's alone (V5a 6c): an Admin's rows have none.
    await expect(page.getByRole("button", { name: /^Delete / })).toHaveCount(0);

    // Put the list back as it was: an Admin may delete too.
    await pressRowIcon(page.getByRole("button", { name: "Archive Sound Engineer" }));
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Archive Sound Engineer" })
      .click();
    await expect(page.getByText("Sound Engineer archived")).toBeVisible();
  });
});

test.describe("Staff", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("cannot open Settings or any of its sections", async ({ page }) => {
    for (const path of [
      "/settings",
      "/settings/company",
      "/settings/job-titles",
      "/settings/sign-in",
      "/settings/thresholds",
    ]) {
      await page.goto(path);
      await expect(page, `${path} for Staff`).toHaveURL(/\/forbidden(\?|$)/);
    }
  });
});
