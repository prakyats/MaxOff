import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, istWeekday, systemClock, todayIST } from "../src/core/time";

import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  expectPageOnTop,
  hydrated,
  memberIdOf,
  openMoreOptions,
  pageHeader,
  removeClientFixture,
  removeFieldDefinitions,
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  rpcRefusedAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  signIn,
  storageStateFor,
  taskTypeId,
  taskView,
  USERS,
  addTaskPeople,
  chooseTaskType,
  closePeoplePicker,
  openPeoplePicker,
  pickerRow,
  phoneLooks,
} from "./helpers";

/**
 * Staff tasks, 4B (tasks 4.3 and 4.4; PRODUCT §4.6, WORKFLOWS §3, ADR-0013): the create dialog
 * with its warnings (workload, overlap, leave) kept and recorded; the task page's route from
 * "Task Noted" to the Owner's approval, a freelancer's coordinator acting for them ("for Asha"),
 * Done with a link and, past the deadline, a late reason; a change request and the resubmit; an
 * Admin's task routing to them; the Owner's edit, cancel and reopen; Staff kept out; and, installed
 * at 375 and 430px, the back order of every layer and the screens at large text.
 *
 * One set of people per project (`task-<kind>-<project>@maxoff.local` and a freelancer coordinated
 * by `task-coord-…`, `supabase/seed.sql`). Each test names its tasks with its own prefix and
 * removes them first, and each uses its own IST day, so the tests run in parallel and re-run
 * without `pnpm db:reset`.
 */

const PASSWORD = "task-local-password";
const LABELS = {
  staff: "Staff",
  helper: "Helper",
  away: "Away",
  coord: "Coordinator",
  admin: "Admin",
} as const;
type Kind = keyof typeof LABELS;

const FREELANCER_IDS: Record<string, string> = {
  desktop: "40000000-0000-4000-8000-000000000001",
  mobile: "40000000-0000-4000-8000-000000000002",
  "mobile-lg": "40000000-0000-4000-8000-000000000003",
};

function person(kind: Kind, info: TestInfo) {
  return {
    email: `task-${kind}-${info.project.name}@maxoff.local`,
    name: `Test Task ${LABELS[kind]} (${info.project.name})`,
  };
}

function freelancer(info: TestInfo) {
  return {
    id: FREELANCER_IDS[info.project.name] as string,
    name: `Test Task Freelancer (${info.project.name})`,
  };
}

/** A weekday (Mon–Fri) at least `offset` days from today, IST: a day anyone can take leave. */
function workingDay(offset: number): string {
  let day = addISTDays(todayIST(), offset);
  while (istWeekday(day) === 0 || istWeekday(day) === 6 || day === "2026-10-02") {
    day = addISTDays(day, 1);
  }
  return day;
}

type TaskArgs = {
  title: string;
  assignees: string[];
  primary: string;
  due: string;
  approver?: string | null;
  type?: string;
  stages?: string[];
  event?: { date: string; start: string; end: string };
};

/** Arranges a task through `task_create` as the Owner (what the spec is not about). */
async function ownerCreates(args: TaskArgs): Promise<string> {
  return rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title: args.title,
    description: null,
    task_type_id: args.type ?? (await taskTypeId("Normal")),
    client_id: null,
    priority: "medium",
    due_at: args.due,
    assignee_ids: args.assignees,
    primary_owner_id: args.primary,
    approving_admin_id: args.approver ?? null,
    stages: args.stages ?? [],
    ...(args.event
      ? {
          event_date: args.event.date,
          event_start_at: istInstant(args.event.date, args.event.start),
          event_end_at: istInstant(args.event.date, args.event.end),
        }
      : {}),
  });
}

/**
 * The task form while their day's check answers: asks (`ask`), measures while the answer is held, lets it
 * land and measures again. Measured: every place a finger may be on its way to (the names, "Add a person",
 * a field under them, the commit button) and the dialog they stand in.
 */
async function staysPut(
  page: Page,
  dialog: Locator,
  want: { people: number; answer: "free" | "busy" | "leave" | "nothing"; at: string },
  ask: () => Promise<void>,
): Promise<void> {
  const part = (slot: string) => dialog.locator(`[data-slot="${slot}"]`);
  const spots = async () => {
    const boxes = await Promise.all(
      [
        part("task-assignee").first(),
        part("task-assignee").last(),
        part("add-person"),
        part("reminder-summary"),
        dialog.getByRole("button", { name: /^(Create task|Save changes)$/ }),
        dialog,
      ].map((spot) => spot.boundingBox()),
    );
    return boxes.map((box) => [Math.round(box!.x), Math.round(box!.y)]);
  };
  const check = "**/api/tasks/availability*";
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(check, async (route) => {
    await held;
    if (want.answer === "nothing") return route.fulfill({ status: 503 });
    const response = await route.fetch();
    const body = (await response.json()) as {
      data: { day: string; leave: string | null; openTasksDue: number; eventBlocks: unknown[] }[];
    };
    for (const row of body.data) {
      // Nothing else on their day, whatever other tests left there; the longest leave.
      row.openTasksDue = 0;
      row.eventBlocks =
        want.answer === "busy"
          ? [{ startAt: istInstant(row.day, "10:00"), endAt: istInstant(row.day, "12:00") }]
          : [];
      row.leave = want.answer === "leave" ? "requested" : null;
    }
    return route.fulfill({ response, json: body });
  });
  await ask();
  await expect(part("task-checking")).toBeVisible();
  await animationsSettled(page);
  const before = await spots();
  release();
  await expect(part("task-checking")).toHaveCount(0);
  await expect(part("task-warning")).toHaveCount(want.answer === "leave" ? want.people : 0);
  await expect(part("task-check-failed")).toHaveCount(want.answer === "nothing" ? 1 : 0);
  // Busy is the names' word on time; late, one line under them says it of everyone, and counts as nothing.
  await expect(part("task-busy")).toHaveCount(want.answer === "busy" ? 1 : 0);
  if (want.answer === "busy") {
    const names = await part("task-assignee").locator("span:first-child").allInnerTexts();
    await expect(part("task-busy")).toHaveText(
      new RegExp(
        `^${names.map((name) => name.replace(/[()]/g, "\\$&")).join(", ")}: Busy on \\d+ \\w+$`,
      ),
    );
  }
  expect(
    await spots(),
    `${want.people} on it, ${want.at}, ${want.answer}: something moved`,
  ).toEqual(before);
  await page.unroute(check);
}

type Watched = { __people?: { places: Record<string, string[]>; outline: boolean } };

/** Notes, frame by frame, each place and height a person's row has had in the list. */
function watchPeople(): void {
  const seen = { places: {} as Record<string, string[]>, outline: false };
  (window as Watched).__people = seen;
  const look = () => {
    if ((window as Watched).__people !== seen) return;
    const list = [...document.querySelectorAll<HTMLElement>('[data-slot="picker-list"]')].find(
      (element) => element.getClientRects().length > 0,
    );
    if (list) {
      if (list.querySelector('[data-slot="picker-outline"]')) seen.outline = true;
      const top = list.getBoundingClientRect().top - list.scrollTop;
      for (const row of list.querySelectorAll<HTMLElement>('[data-slot="picker-row"]')) {
        const box = row.getBoundingClientRect();
        const place = `${Math.round(box.top - top)} + ${Math.round(box.height)}`;
        const places = (seen.places[row.dataset.member!] ??= []);
        if (!places.includes(place)) places.push(place);
      }
    }
    requestAnimationFrame(look);
  };
  look();
}
function seenPeople() {
  return (window as Watched).__people!;
}

/**
 * An active client run by that Admin (a fixture): the dialog offers active and paused ones only
 * (Kickoff 4 decision 22).
 */
async function seedClient(name: string, adminEmail: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(adminEmail),
    state: "active",
    activated_at: systemClock().toISOString(),
  });
  return row.id;
}

/** The first glance: the state, the priority, the deadline (and a shoot's day and place). */
function summary(page: Page): Locator {
  return page.locator('[data-slot="task-summary"]');
}

/** Where the task stands while nothing waits for the viewer: one line, wherever this screen has it. */
function standing(page: Page): Locator {
  return page.locator('[data-slot="task-standing"]:visible');
}

/** The one next step (a sticky bar on a phone, a row on a desktop; Kickoff 4 decision 26). */
function step(page: Page): Locator {
  return page.locator('[data-slot="task-next-step"]');
}

/** The ⋯: the viewer's other work and a manager's edits (decision 26). */
async function fromMenu(page: Page, item: string | RegExp): Promise<void> {
  await closeHistory(page);
  await page.getByRole("button", { name: "Task actions" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/**
 * Shows a view (decisions 27, 32): a phone's tab, or beside the work on a laptop, where Details
 * and Chat take turns. An open History sheet is closed first.
 */
async function openView(page: Page, view: "work" | "details"): Promise<void> {
  await closeHistory(page);
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
  await taskView(page, view).click();
}

/** Chat, whichever way the screen has it: beside the work on a desktop, the sheet on a phone. */
async function openChat(page: Page): Promise<Locator> {
  await closeHistory(page);
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
  await taskView(page, "chat").click();
  const chat = page.locator(
    '[data-slot="task-chat-sheet"]:visible, [data-slot="task-panel-chat"]:visible',
  );
  await expect(chat).toBeVisible();
  return chat;
}

/** The header's History sheet (the one History pattern, v1.8 consistency sweep). */
function historySheet(page: Page): Locator {
  return page.locator('[data-slot="review-sheet"]:has([data-slot="history-sheet"])');
}

/**
 * The history, every line of it: the header's History clock opens the sheet (once; the task's
 * Activity view became this sheet in the v1.8 consistency sweep), then Show all when there are
 * more than five. The sheet stays open until `closeHistory` (or `openView` / `openChat`).
 */
async function historyRows(page: Page): Promise<Locator> {
  if (!(await historySheet(page).isVisible())) {
    await page.locator('[data-slot="history-open"]:visible').click();
    await expect(historySheet(page)).toBeVisible();
  }
  const all = historySheet(page).locator('[data-slot="task-history-show-all"]');
  if (await all.isVisible()) await all.click();
  return historySheet(page).locator('[data-slot="task-history-row"]');
}

/** Closes the History sheet when it is open (back closes the top layer, §14.2 a). */
async function closeHistory(page: Page): Promise<void> {
  if (!(await historySheet(page).isVisible())) return;
  await page.keyboard.press("Escape");
  await expect(historySheet(page)).toBeHidden();
}

function formDialog(page: Page): Locator {
  return page.locator('[data-slot="task-form-dialog"]');
}

async function pick(page: Page, trigger: Locator, option: string | RegExp): Promise<void> {
  await trigger.click();
  await page.getByRole("option", { name: option }).first().click();
}

const TASK_URL = /\/tasks\/[0-9a-f-]{36}$/;

test.describe("staff tasks, the flows", () => {
  // The flows prove behaviour, which 55px of width does not change: 1280 and 375px only.
  test.skip(({ viewport }) => viewport?.width === 430, "flows run at 1280 and 375px");

  test.describe("as the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("creates a task with each warning kind kept, and the overrides are recorded", async ({
      page,
    }, info) => {
      const prefix = `Warn ${info.project.name} `;
      await removeTasksTitled(prefix);
      const helper = person("helper", info);
      const staff = person("staff", info);
      const away = person("away", info);
      const [helperId, staffId, awayId] = await Promise.all([
        memberIdOf(helper.email),
        memberIdOf(staff.email),
        memberIdOf(away.email),
      ]);
      await resetAttendanceAndLeave(awayId);
      const day = workingDay(15);
      // Four open tasks due that day (the threshold, kickoff 4 decision 11), a shoot 10–12, and a
      // pending leave request (decision 13: "Leave requested").
      for (const n of [1, 2, 3, 4]) {
        await ownerCreates({
          title: `${prefix}load ${n}`,
          assignees: [helperId],
          primary: helperId,
          due: istInstant(day, "17:00"),
        });
      }
      await ownerCreates({
        title: `${prefix}shoot`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(day, "18:00"),
        type: await taskTypeId("Shoot / Site Visit"),
        event: { date: day, start: "10:00", end: "12:00" },
      });
      await rpcAs(away.email, PASSWORD, "leave_submit", {
        type: "leave",
        start_date: day,
        end_date: day,
      });

      await page.goto("/tasks");
      await page.getByRole("button", { name: "New task" }).click();
      const dialog = formDialog(page);
      await expect(dialog).toBeVisible();

      // Type first (v6.0): nothing else is asked, and nothing can be created, until one is chosen.
      const create = dialog.getByRole("button", { name: "Create task" });
      await expect(dialog.getByLabel("Type")).toHaveText("Choose a type");
      await expect(dialog.getByLabel("Title")).toBeDisabled();
      await expect(create).toBeDisabled();
      for (const label of ["Deadline", "When", "Client (label)"]) {
        await expect(dialog.getByLabel(label)).toHaveCount(0);
      }
      await expect(dialog.getByRole("button", { name: "Add a person" })).toHaveCount(0);

      // A type with no event: nothing filled in, a message per field, nothing sent.
      await chooseTaskType(page, dialog, "Normal");
      await create.click();
      await expect(dialog).toContainText("Give the task a title.");
      await expect(dialog).toContainText("Assign at least one person.");
      await expect(dialog).toContainText("Pick the deadline's date.");
      await expect(page).toHaveURL(/\/tasks$/);

      // An event type asks When / From / To and Where instead of a deadline, which follows it.
      await chooseTaskType(page, dialog, "Shoot / Site Visit");
      await expect(dialog.getByLabel("Deadline")).toHaveCount(0);
      await create.click();
      await expect(dialog).toContainText("Pick the event's date.");
      await expect(dialog).not.toContainText("Pick the deadline's date.");
      await expect(dialog.getByLabel("Where")).toBeVisible();
      await dialog.getByLabel("Title").fill(`${prefix}main`);
      await dialog.getByLabel("When", { exact: true }).fill(day);
      await dialog.getByLabel("From", { exact: true }).fill("11:00");
      // With a start and no end the event is an hour: the deadline is its end, noon.
      const doneBy = dialog.locator('[data-slot="task-done-by"]');
      await expect(doneBy).toContainText(/Done by \w{3} \d{1,2} \w{3}, 12 pm/);
      await expect(doneBy).toContainText("an hour after the event starts");

      // The Owner is offered since 6b.2 (owner 2026-10-07: the Owner may be on a task).
      const picker = await openPeoplePicker(page, dialog);
      await picker.getByLabel("Find a person").fill("Prishit Shetty");
      await expect(picker.getByRole("checkbox", { name: /^Prishit Shetty/ })).toHaveCount(1);
      await picker.getByLabel("Find a person").fill("");
      // Who's on it? says each person's day at that time (v6.0): the shoot 10–12 the Owner
      // booked clashes, by its type, its time and who booked it; a leave request is no leave.
      const busy = picker.locator('[data-slot="picker-busy"]');
      const free = picker.locator('[data-slot="picker-free"]');
      await expect(pickerRow(busy, staff.name)).toContainText(
        "Shoot / Site Visit 10 am – 12 pm · booked by you",
      );
      await expect(pickerRow(busy, staff.name).locator('[data-chip="clashes"]')).toHaveText(
        "Clashes",
      );
      // A request is not free (owner's audit, 19 Dec 2026): Busy then, with its own chip.
      await expect(pickerRow(busy, away.name)).toContainText("Leave requested that day");
      await expect(pickerRow(busy, away.name).locator('[data-chip="leave_requested"]')).toHaveText(
        "Leave requested",
      );
      // Free then is said by the heading alone (owner, 22 Dec 2026): the row is the name.
      await expect(free.getByRole("heading")).toContainText("Free then");
      await expect(pickerRow(free, helper.name)).toBeVisible();
      await expect(pickerRow(free, helper.name).locator('[data-slot="picker-line"]')).toHaveCount(
        0,
      );
      await expect(pickerRow(free, away.name)).toHaveCount(0);
      // Never a title of someone else's task.
      await expect(picker).not.toContainText(`${prefix}shoot`);
      await closePeoplePicker(page);
      await addTaskPeople(page, dialog, [helper.name, staff.name, away.name]);

      // The workload warning is about the deadline's day: the same day, by the event.
      await doneBy.getByRole("button", { name: "Change" }).click();
      await expect(dialog.getByLabel("Deadline")).toHaveValue(day);
      await expect(dialog.getByLabel("Time (IST)")).toHaveValue("12:00");

      const warning = (id: string, kind: string) =>
        dialog.locator(`[data-slot="task-warning"][data-member="${id}"][data-kind="${kind}"]`);
      await expect(warning(helperId, "workload")).toContainText("4 tasks already due");
      await expect(warning(helperId, "workload")).toContainText(helper.name);
      // A clash says the booking as the picker does: the type, the time and who booked it.
      await expect(warning(staffId, "overlap")).toHaveText(
        `${staff.name} clashes with Shoot / Site Visit 10 am – 12 pm · booked by you`,
      );
      await expect(warning(awayId, "on_leave")).toContainText("Leave requested");
      await expect(dialog.locator('[data-slot="task-warning"]')).toHaveCount(3);
      await expect(dialog.locator('[data-slot="task-warning-summary"]')).toContainText(
        "3 warnings",
      );
      // Each chosen person is a chip with what the list said of them.
      const chip = (id: string) =>
        dialog.locator(`[data-slot="task-assignee"][data-member="${id}"]`);
      await expect(chip(helperId)).toContainText("Free");
      await expect(chip(staffId)).toContainText("Clashes");
      await expect(chip(awayId)).toContainText("Leave requested");

      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(page).toHaveURL(TASK_URL);
      await expect(pageHeader(page)).toContainText(`${prefix}main`);
      const taskId = new URL(page.url()).pathname.split("/").at(-1) as string;
      const warnings = await serviceSelect<{ kind: string; member_id: string }>(
        `task_warnings?task_id=eq.${taskId}&select=kind,member_id&order=kind`,
      );
      expect(warnings).toEqual([
        { kind: "on_leave", member_id: awayId },
        { kind: "overlap", member_id: staffId },
        { kind: "workload", member_id: helperId },
      ]);
      // The event as typed, the deadline at its end, the people in the order picked.
      const [made] = await serviceSelect<Record<string, string | null>>(
        `tasks?id=eq.${taskId}&select=event_date,event_start_at,event_end_at,due_at,primary_owner_id`,
      );
      expect(made?.event_date).toBe(day);
      expect(Date.parse(made?.event_start_at ?? "")).toBe(Date.parse(istInstant(day, "11:00")));
      expect(made?.event_end_at).toBeNull();
      expect(Date.parse(made?.due_at ?? "")).toBe(Date.parse(istInstant(day, "12:00")));
      expect(made?.primary_owner_id).toBe(helperId);
      // The history shows the Owner the warnings kept (availability.view, 4A review M1).
      await expect(
        (await historyRows(page)).filter({ hasText: "despite a heavy day" }),
      ).toHaveCount(1);
      await expect(
        (await historyRows(page)).filter({ hasText: "despite leave that day" }),
      ).toHaveCount(1);
      await openView(page, "details");
      await expect(page.locator('[data-slot="task-type"]:visible')).toHaveText(
        "Shoot / Site Visit",
      );
    });

    test("a task field defined in Settings is filled in the dialog and read on the page", async ({
      page,
    }, info) => {
      const prefix = `Fields ${info.project.name} `;
      const label = `Reel length ${info.project.name.replace("-", " ")}`;
      const key = `reel_length_${info.project.name.replace("-", "_")}`;
      await removeTasksTitled(prefix);
      await removeFieldDefinitions([key]);
      try {
        // Settings → Custom fields → Tasks (4B): company-wide task fields.
        await page.goto("/settings/custom-fields?entity=task");
        await hydrated(page);
        await page.getByRole("button", { name: "Add field" }).first().click();
        const add = page.getByRole("dialog", { name: "Add a field" });
        await add.getByLabel("Label").fill(label);
        await expect(add.getByLabel("Key")).toHaveValue(key);
        await pick(page, add.getByLabel("Type"), "Number");
        await add.getByRole("button", { name: "Add field" }).click();
        await expect(
          page.locator(`[data-slot="field-definition"][data-key="${key}"]`),
        ).toBeVisible();

        await page.goto("/tasks");
        await page.getByRole("button", { name: "New task" }).click();
        const dialog = formDialog(page);
        await chooseTaskType(page, dialog, "Normal");
        await dialog.getByLabel("Title").fill(`${prefix}reel`);
        await addTaskPeople(page, dialog, [person("staff", info).name]);
        await dialog.getByLabel("Deadline").fill(workingDay(21));
        // L9: custom fields sit under More options on New task.
        await openMoreOptions(dialog);
        await dialog.getByLabel(label).fill("45");
        await dialog.getByRole("button", { name: "Create task" }).click();
        await expect(page).toHaveURL(TASK_URL);
        await expect(page.locator('[data-slot="task-details"]')).toContainText(label);
        await expect(page.locator('[data-slot="task-details"]')).toContainText("45");
      } finally {
        await removeTasksTitled(prefix);
        await removeFieldDefinitions([key]);
      }
    });

    test("decides past a waiting Admin: removes the approver, then approves", async ({
      page,
    }, info) => {
      const prefix = `Take ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const admin = person("admin", info);
      const [staffId, adminId] = await Promise.all([
        memberIdOf(staff.email),
        memberIdOf(admin.email),
      ]);
      const taskId = await ownerCreates({
        title: `${prefix}poster`,
        assignees: [staffId],
        primary: staffId,
        approver: adminId,
        due: istInstant(workingDay(11), "18:00"),
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });

      await page.goto(`/tasks/${taskId}`);
      await expect(summary(page)).toContainText(`Waiting for ${admin.name} to check it`);
      // The Owner never decides at the Admin step (4A mechanics 5): no Approve here, and the
      // way past the Admin is under ⋯ (decision 26: only the next step is on the screen).
      await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
      await fromMenu(page, "Decide it yourself");
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: `Remove ${admin.name} as approver` })
        .click();
      // The Owner reads a task waiting for them as what it asks of them, "Needs you" with no
      // Admin step (the Today refresh, owner 2026-10-09); everyone else reads "Waiting for
      // approval".
      await expect(summary(page)).toContainText("Needs you");
      await step(page).getByRole("button", { name: "Approve" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Approve task" }).click();
      await expect(summary(page)).toContainText("Completed");
      await expect((await historyRows(page)).first()).toContainText(
        "approved it: the task is complete",
      );
      await expect(
        (await historyRows(page)).filter({ hasText: `removed ${admin.name} as approver` }),
      ).toHaveCount(1);
    });

    test("edits, cancels and reopens a task; the history names each change", async ({
      page,
    }, info) => {
      const prefix = `Edit ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staffId = await memberIdOf(person("staff", info).email);
      const day = workingDay(12);
      const taskId = await ownerCreates({
        title: `${prefix}brief`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(day, "18:00"),
      });

      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      const dialog = formDialog(page);
      await expect(dialog.getByRole("heading", { name: "Edit task" })).toBeVisible();
      // Nothing changed yet: nothing to save.
      await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
      await openMoreOptions(dialog);
      await pick(page, dialog.getByLabel("Priority"), "High");
      await dialog.getByLabel("Time (IST)").fill("19:00");
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(dialog).toBeHidden();
      await expect(summary(page)).toContainText("High");
      await expect(summary(page)).toContainText("7 pm");
      await expect(
        (await historyRows(page)).filter({ hasText: "changed the priority from Medium to High" }),
      ).toHaveCount(1);
      await expect(
        (await historyRows(page)).filter({ hasText: "moved the deadline from" }),
      ).toHaveCount(1);
      await closeHistory(page);

      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Cancel task" }).click();
      const cancel = page.getByRole("dialog", { name: "Cancel this task?" });
      await cancel.getByRole("button", { name: "Cancel task" }).click();
      await expect(cancel).toContainText("A reason is required.");
      await cancel.getByLabel("Reason").fill("The client moved the launch");
      await cancel.getByRole("button", { name: "Cancel task" }).click();
      await expect(cancel).toBeHidden();
      await expect(summary(page)).toContainText("Cancelled: The client moved the launch");

      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Reopen task" }).click();
      const reopen = page.getByRole("dialog", { name: "Reopen this task?" });
      await reopen.getByLabel("Reason").fill("The launch is back on");
      await reopen.getByRole("button", { name: "Reopen task" }).click();
      await expect(reopen).toBeHidden();
      await expect(summary(page)).toContainText("To do");
      await expect((await historyRows(page)).first()).toContainText("reopened the task");
    });

    test("a client label pre-selects that client's Admin; the picker names a freelancer's coordinator", async ({
      page,
    }, info) => {
      const prefix = `Label ${info.project.name} `;
      const own = `Task Label Own (${info.project.name})`;
      await removeTasksTitled(prefix);
      const admin = person("admin", info);
      await seedClient(own, admin.email);
      try {
        await page.goto("/tasks");
        await page.getByRole("button", { name: "New task" }).click();
        const dialog = formDialog(page);
        await expect(dialog).toBeVisible();
        await chooseTaskType(page, dialog, "Normal");
        // Who looks after a freelancer is on their row in the picker (ADR-0013).
        const picker = await openPeoplePicker(page, dialog);
        await picker.getByLabel("Find a person").fill(freelancer(info).name);
        await expect(pickerRow(picker, freelancer(info).name)).toContainText(
          `Freelancer · with ${person("coord", info).name}`,
        );
        await picker.getByLabel("Find a person").fill("");
        await closePeoplePicker(page);

        await dialog.getByLabel("Title").fill(`${prefix}poster`);
        await addTaskPeople(page, dialog, [person("staff", info).name]);
        await dialog.getByLabel("Deadline").fill(workingDay(24));
        await openMoreOptions(dialog);
        await expect(dialog.getByLabel("Checked first by")).toContainText("Nobody");
        // Kickoff 4 decision 3: the label pre-selects that client's Admin. The label is asked
        // in the open since v6.0, beside the dates.
        await pick(page, dialog.getByLabel("Client (label)"), own);
        await openMoreOptions(dialog);
        await expect(dialog.getByLabel("Checked first by")).toContainText(admin.name);
        await dialog.getByRole("button", { name: "Create task" }).click();
        await expect(page).toHaveURL(TASK_URL);
        await openView(page, "details");
        await expect(page.locator('[data-slot="task-panel-details"]')).toContainText(own);
        await expect(page.locator('[data-slot="task-route"]:visible')).toContainText(
          `${admin.name} checks it, then the Owner approves it`,
        );
      } finally {
        await removeTasksTitled(prefix);
        await removeClientFixture(own);
      }
    });

    test("a stage added and a stage removed are saved; a typed stage name waits for the next open", async ({
      page,
    }, info) => {
      const prefix = `Stages ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staffId = await memberIdOf(person("staff", info).email);
      const taskId = await ownerCreates({
        title: `${prefix}list`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(27), "18:00"),
        stages: ["Draft"],
      });

      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      // The Owner's checklist is one row; "Edit stages" is inside it, "Add stage" behind that.
      const fold = page.locator('[data-slot="task-stages"] summary');
      await fold.click();
      await page.getByRole("button", { name: "Edit stages" }).click();
      await page.getByRole("button", { name: "Add stage" }).click();
      const add = page.locator('[data-slot="task-stage-dialog"]');
      await add.getByLabel("Stage").fill("Captions");
      // Closed without saving, the name is kept for the next open (§14.2 f; 4B review L6).
      await add.getByRole("button", { name: "Cancel" }).click();
      await expect(add).toBeHidden();
      await page.getByRole("button", { name: "Add stage" }).click();
      await expect(add.getByLabel("Stage")).toHaveValue("Captions");
      await add.getByRole("button", { name: "Add stage" }).click();
      await expect(add).toBeHidden();
      const stages = page.locator('[data-slot="task-stage"]');
      await expect(stages).toHaveCount(2);

      await page.getByRole("button", { name: "Remove stage Draft" }).click();
      await page
        .getByRole("alertdialog", { name: "Remove this stage?" })
        .getByRole("button", { name: "Remove stage" })
        .click();
      await expect(stages).toHaveCount(1);

      // Saved, not only drawn: a fresh load reads the same checklist and its history.
      await page.reload();
      await expect(fold).toHaveText(/Stages\s*0 of 1 done/);
      await hydrated(page);
      await fold.click();
      await expect(stages).toHaveCount(1);
      await expect(stages.first()).toContainText("Captions");
      await expect(
        (await historyRows(page)).filter({ hasText: "added the stage “Captions”" }),
      ).toHaveCount(1);
      await expect(
        (await historyRows(page)).filter({ hasText: "removed the stage “Draft”" }),
      ).toHaveCount(1);
    });

    test("an edit records the warning of a person it adds; a title-only edit of a timed event records none again", async ({
      page,
    }, info) => {
      const prefix = `Edit warn ${info.project.name} `;
      await removeTasksTitled(prefix);
      const coord = person("coord", info);
      const [staffId, coordId] = await Promise.all([
        memberIdOf(person("staff", info).email),
        memberIdOf(coord.email),
      ]);
      const day = workingDay(23);
      // Four open tasks due that day: the coordinator is at the threshold (kickoff 4 decision 11).
      for (const n of [1, 2, 3, 4]) {
        await ownerCreates({
          title: `${prefix}load ${n}`,
          assignees: [coordId],
          primary: coordId,
          due: istInstant(day, "17:00"),
        });
      }
      const taskId = await ownerCreates({
        title: `${prefix}shoot`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(day, "18:00"),
        type: await taskTypeId("Shoot / Site Visit"),
        event: { date: day, start: "10:00", end: "12:00" },
      });
      const recorded = () =>
        serviceSelect<{ kind: string; member_id: string }>(
          `task_warnings?task_id=eq.${taskId}&select=kind,member_id`,
        );

      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      const dialog = formDialog(page);
      await addTaskPeople(page, dialog, [coord.name]);
      await expect(
        dialog.locator(
          `[data-slot="task-warning"][data-member="${coordId}"][data-kind="workload"]`,
        ),
      ).toContainText("4 tasks already due");
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(dialog).toBeHidden();
      expect(await recorded()).toEqual([{ kind: "workload", member_id: coordId }]);
      await expect(
        (await historyRows(page)).filter({ hasText: "despite a heavy day" }),
      ).toHaveCount(1);
      await closeHistory(page);

      // Only the title: no date moved and nobody was added, so nothing is recorded again (S1).
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      await dialog.getByLabel("Title").fill(`${prefix}shoot, day 2`);
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(dialog).toBeHidden();
      await expect(pageHeader(page)).toContainText(`${prefix}shoot, day 2`);
      expect(await recorded()).toHaveLength(1);
      await expect(
        (await historyRows(page)).filter({ hasText: "despite a heavy day" }),
      ).toHaveCount(1);
    });

    // "Checking their day…" once had a line of its own, which left as the answer landed: a click aimed
    // at Reminders hit the field below (the next test, red on #240's run 50603928513).
    // A test each: every text size with every answer, for the two, is more than one test's time.
    for (const people of [1, 2]) {
      test(`their day's check never moves the form, at any text size: ${people} on it`, async ({
        page,
      }, info) => {
        test.skip(info.project.name === "mobile-lg", "a laptop and 375 px cover it");
        const staff = person("staff", info);
        const coord = person("coord", info);
        await page.goto("/tasks");
        await page.getByRole("button", { name: "New task" }).click();
        const dialog = formDialog(page);
        await chooseTaskType(page, dialog, "Normal");
        await openMoreOptions(dialog);
        await addTaskPeople(page, dialog, [staff.name, coord.name].slice(0, people));
        // Three days apart: closer, both can land on the same Monday, and typing the same date again
        // starts no check.
        const days = [workingDay(22), workingDay(25)];
        let round = 0;
        const nextDay = () => dialog.getByLabel("Deadline").fill(days[round++ % 2]!);
        const text = (size: string, letters: string) =>
          page.evaluate(
            ([percent, spacing]) => {
              document.documentElement.style.fontSize = percent!;
              document.documentElement.style.letterSpacing = spacing!;
            },
            [size, letters],
          );
        for (const [size, letters] of [
          ["100%", ""],
          // Another machine's letters are a little wider: the room is made of the words themselves.
          ["100%", "0.03em"],
          ["150%", ""],
          ["200%", ""],
        ] as const) {
          await text(size, letters);
          for (const answer of ["free", "busy", "leave", "nothing"] as const) {
            await staysPut(page, dialog, { people, answer, at: `${size} ${letters}` }, nextDay);
          }
        }
        await text("", "");

        if (people === 1) return;
        // The next change of people is the person's own, and their day is known by then: no room is left
        // under the line, and the name says again what the list says of them.
        await staysPut(page, dialog, { people: 2, answer: "free", at: "at the end" }, nextDay);
        await dialog.getByRole("button", { name: `Remove ${coord.name}` }).click();
        await expect(dialog.locator('[data-slot="task-assignee"]')).toContainText("Free");
        const foot = async (slot: string) => {
          const box = (await dialog.locator(`[data-slot="${slot}"]`).boundingBox())!;
          return box.y + box.height;
        };
        expect(await foot("task-assignees")).toBeCloseTo(await foot("assign-hint"), 0);
      });
    }

    test.describe("who is free, asked as ⋯ opens", () => {
      // A ⋯ tapped as the page arrives is tapped as the app's service worker takes that page over, and a
      // request of that moment can go past Playwright's `route` and `waitForResponse` (red once in CI, 23 Dec
      // 2026; run on purpose, 9 of 45 with the worker, 0 of 45 without). The worker itself never answers
      // `/api/` (`public/sw.js`).
      test.use({ serviceWorkers: "block" });

      test("Edit's code comes as ⋯ opens: the tap on Edit waits for nothing", async ({
        page,
      }, info) => {
        // The owner's walk, 23 Dec 2026: nothing was drawn after the tap until the form's code had come.
        const title = `Edit ready ${info.project.name}`;
        await removeTasksTitled(title);
        const staffId = await memberIdOf(person("staff", info).email);
        const taskId = await ownerCreates({
          title,
          assignees: [staffId],
          primary: staffId,
          due: istInstant(workingDay(24), "18:00"),
        });
        const code: string[] = [];
        page.on("request", (request) => {
          if (request.url().includes("/_next/static/chunks/")) code.push(request.url());
        });
        await page.goto(`/tasks/${taskId}`);
        await hydrated(page);
        await page.waitForLoadState("networkidle");
        const before = code.length;
        await page.getByRole("button", { name: "Task actions" }).click();
        const edit = page.getByRole("menuitem", { name: "Edit task" });
        await expect(edit).toBeVisible();
        // The menu is read for a moment: long enough for what it asked for, and for what that asks for.
        let asked = -1;
        await expect
          .poll(
            () => {
              const quiet = asked === code.length;
              asked = code.length;
              return quiet;
            },
            { intervals: [600] },
          )
          .toBe(true);
        expect(asked, "the menu's opening asks for it").toBeGreaterThan(before);
        await edit.click();
        await expect(formDialog(page)).toBeVisible();
        expect(code.slice(asked), "asked for only at the tap on Edit").toEqual([]);
        await removeTasksTitled(title);
      });

      test("Edit opens still: nothing moves as their day's check answers", async ({
        page,
      }, info) => {
        test.skip(info.project.name === "mobile-lg", "a laptop and 375 px cover it");
        const title = `Edit still ${info.project.name}`;
        await removeTasksTitled(title);
        const staffId = await memberIdOf(person("staff", info).email);
        const day = workingDay(24);
        const taskId = await ownerCreates({
          title,
          assignees: [staffId],
          primary: staffId,
          due: istInstant(day, "18:00"),
          type: await taskTypeId("Shoot / Site Visit"),
          event: { date: day, start: "10:00", end: "12:00" },
        });
        await page.goto(`/tasks/${taskId}`);
        await hydrated(page);
        const dialog = formDialog(page);
        for (const answer of ["free", "leave", "nothing"] as const) {
          await staysPut(page, dialog, { people: 1, answer, at: "Edit" }, async () => {
            await page.getByRole("button", { name: "Task actions" }).click();
            await page.getByRole("menuitem", { name: "Edit task" }).click();
          });
          await dialog.getByRole("button", { name: "Cancel" }).click();
          await expect(dialog).toBeHidden();
        }
      });

      test("Edit: a person in the people list never moves once their name is there", async ({
        page,
      }, info) => {
        // The owner's walk, 23 Dec 2026: the answer sorted the names into Free then and Busy then, and
        // gave them their second lines, half a second after the form had opened.
        const title = `Edit list still ${info.project.name}`;
        await removeTasksTitled(title);
        const staffId = await memberIdOf(person("staff", info).email);
        const day = workingDay(26);
        const event = { date: day, start: "10:00", end: "12:00" };
        const shootId = await ownerCreates({
          title,
          assignees: [staffId],
          primary: staffId,
          due: istInstant(day, "18:00"),
          type: await taskTypeId("Shoot / Site Visit"),
          event,
        });
        const reelId = await ownerCreates({
          title: `${title}, the reel`,
          assignees: [staffId],
          primary: staffId,
          due: istInstant(day, "18:00"),
          type: await taskTypeId("Normal"),
        });
        // Someone else is on another shoot then: a name under Busy then, with a second line.
        const otherId = await memberIdOf(person("coord", info).email);
        await ownerCreates({
          title: `${title}, the other shoot`,
          assignees: [otherId],
          primary: otherId,
          due: istInstant(day, "18:00"),
          type: await taskTypeId("Shoot / Site Visit"),
          event,
        });
        const dialog = formDialog(page);
        const phone = info.project.name !== "desktop";
        /** The answer waits for this. */
        let asked: Promise<void> = Promise.resolve();
        await page.route("**/api/tasks/availability*", async (route) => {
          await asked;
          await route.continue();
        });
        // A shoot (its groups) and a task with a deadline (one list); the answer only once the list has
        // stood with its outline (by the clock a slow machine opened the list after it), then before the
        // form is there.
        for (const [taskId, late] of [
          [shootId, true],
          [shootId, false],
          [reelId, true],
          [reelId, false],
        ] as const) {
          const at = `${taskId === shootId ? "a shoot" : "a deadline"}, ${late ? "late" : "at once"}`;
          await page.goto(`/tasks/${taskId}`);
          await hydrated(page);
          let comes = () => {};
          asked = late ? new Promise((resolve) => (comes = resolve)) : Promise.resolve();
          const answer = page.waitForResponse("**/api/tasks/availability*");
          await page.getByRole("button", { name: "Task actions" }).click();
          if (!late) await answer;
          await page.evaluate(watchPeople);
          await page.getByRole("menuitem", { name: "Edit task" }).click();
          if (phone) {
            await expect(dialog).toBeVisible();
            await dialog.getByRole("button", { name: "Add a person" }).click();
          }
          const list = page.locator('[data-slot="picker-list"]:visible');
          if (late) await expect(list.locator('[data-slot="picker-outline"]')).toBeVisible();
          comes();
          await expect(list).not.toHaveAttribute("aria-busy", "true");
          await expect(
            list.locator(`[data-member="${otherId}"] [data-slot="picker-line"]`),
          ).toHaveText(
            ["Shoot / Site Visit 10 am – 12 pm · booked by you", /already due$/].slice(
              0,
              taskId === shootId ? 1 : 2,
            ),
          );
          await page.evaluate(() => new Promise((next) => setTimeout(next, 200)));
          const { places, outline } = await page.evaluate(seenPeople);
          const moved = Object.entries(places).filter(([, seen]) => seen.length > 1);
          expect(moved, `${at}: these moved`).toEqual([]);
          expect(Object.keys(places).length, `${at}: people were watched`).toBeGreaterThan(2);
          if (!late) expect(outline, `${at}: no outline`).toBe(false);
          if (phone) await page.getByRole("button", { name: "Done" }).click();
          await phoneLooks(page);
          await dialog.getByRole("button", { name: "Cancel" }).click();
          await expect(dialog).toBeHidden();
        }
        await removeTasksTitled(title);
      });

      // What a ⋯ asked ahead serves the one Edit it was asked for, and only while it is fresh.
      for (const then of ["New task for the same day", "Edit, from a menu left open"] as const) {
        test(`${then}: who is free is asked anew, never what an earlier ⋯ was told`, async ({
          page,
        }, info) => {
          const edits = then.startsWith("Edit");
          const title = `Asked anew ${edits ? "edit" : "new"} ${info.project.name}`;
          await removeTasksTitled(title);
          const staff = person("staff", info);
          const coord = person("coord", info);
          const day = workingDay(edits ? 30 : 29);
          const book = async (name: string, who: ReturnType<typeof person>) => {
            const id = await memberIdOf(who.email);
            return ownerCreates({
              title: `${title}${name}`,
              assignees: [id],
              primary: id,
              due: istInstant(day, "12:00"),
              type: await taskTypeId("Shoot / Site Visit"),
              event: { date: day, start: "10:00", end: "12:00" },
            });
          };
          const taskId = await book("", staff);
          const dialog = formDialog(page);
          if (edits) await page.clock.install();
          await page.goto(`/tasks/${taskId}`);
          await hydrated(page);
          const told = page.waitForResponse("**/api/tasks/availability*");
          await page.getByRole("button", { name: "Task actions" }).click();
          await told;
          const edit = page.getByRole("menuitem", { name: "Edit task" });
          await expect(edit).toBeVisible();
          // Told that the other one is free; then somebody books them for the same hours.
          await book(", the other shoot", coord);
          if (edits) {
            await page.clock.fastForward(60_000);
            await edit.click();
          } else {
            await page.keyboard.press("Escape");
            await expect(edit).toBeHidden();
            // The same visit: nothing is loaded anew on the way to New task.
            await page.evaluate(() => Object.assign(window, { sameVisit: true }));
            await page.locator('[data-slot="page-back"]:visible').click();
            await expect(page).toHaveURL(/\/tasks$/);
            await page.getByRole("button", { name: "New task" }).click();
            await chooseTaskType(page, dialog, "Shoot / Site Visit");
            await dialog.getByLabel("When", { exact: true }).fill(day);
            await dialog.getByLabel("From", { exact: true }).fill("10:00");
            await dialog.getByLabel("To", { exact: true }).fill("12:00");
            expect(await page.evaluate(() => "sameVisit" in window)).toBe(true);
          }
          const picker = await openPeoplePicker(page, dialog);
          await expect(picker.locator('[data-slot="picker-list"]')).not.toHaveAttribute(
            "aria-busy",
            "true",
          );
          await expect(
            pickerRow(picker.locator('[data-slot="picker-busy"]'), coord.name),
            "booked since",
          ).toHaveCount(1);
          await removeTasksTitled(title);
        });
      }
    });

    // What a ⋯ asked ahead serves the one Edit it was asked for, and only while it is fresh.
    for (const then of ["New task for the same day", "Edit, from a menu left open"] as const) {
      test(`${then}: who is free is asked anew, never what an earlier ⋯ was told`, async ({
        page,
      }, info) => {
        const edits = then.startsWith("Edit");
        const title = `Asked anew ${edits ? "edit" : "new"} ${info.project.name}`;
        await removeTasksTitled(title);
        const staff = person("staff", info);
        const coord = person("coord", info);
        const day = workingDay(edits ? 30 : 29);
        const book = async (name: string, who: ReturnType<typeof person>) => {
          const id = await memberIdOf(who.email);
          return ownerCreates({
            title: `${title}${name}`,
            assignees: [id],
            primary: id,
            due: istInstant(day, "12:00"),
            type: await taskTypeId("Shoot / Site Visit"),
            event: { date: day, start: "10:00", end: "12:00" },
          });
        };
        const taskId = await book("", staff);
        const dialog = formDialog(page);
        if (edits) await page.clock.install();
        await page.goto(`/tasks/${taskId}`);
        await hydrated(page);
        const told = page.waitForResponse("**/api/tasks/availability*");
        await page.getByRole("button", { name: "Task actions" }).click();
        await told;
        const edit = page.getByRole("menuitem", { name: "Edit task" });
        await expect(edit).toBeVisible();
        // Told that the other one is free; then somebody books them for the same hours.
        await book(", the other shoot", coord);
        if (edits) {
          await page.clock.fastForward(60_000);
          await edit.click();
        } else {
          await page.keyboard.press("Escape");
          await expect(edit).toBeHidden();
          // The same visit: nothing is loaded anew on the way to New task.
          await page.evaluate(() => Object.assign(window, { sameVisit: true }));
          await page.locator('[data-slot="page-back"]:visible').click();
          await expect(page).toHaveURL(/\/tasks$/);
          await page.getByRole("button", { name: "New task" }).click();
          await chooseTaskType(page, dialog, "Shoot / Site Visit");
          await dialog.getByLabel("When", { exact: true }).fill(day);
          await dialog.getByLabel("From", { exact: true }).fill("10:00");
          await dialog.getByLabel("To", { exact: true }).fill("12:00");
          expect(await page.evaluate(() => "sameVisit" in window)).toBe(true);
        }
        const picker = await openPeoplePicker(page, dialog);
        await expect(picker.locator('[data-slot="picker-list"]')).not.toHaveAttribute(
          "aria-busy",
          "true",
        );
        await expect(
          pickerRow(picker.locator('[data-slot="picker-busy"]'), coord.name),
          "booked since",
        ).toHaveCount(1);
        await removeTasksTitled(title);
      });
    }

    test("sets the task's own reminders from the collapsed line; Use the default saves []", async ({
      page,
    }, info) => {
      const prefix = `Remind ${info.project.name} `;
      await removeTasksTitled(prefix);
      const stored = async (taskId: string) => {
        const [row] = await serviceSelect<{ reminder_rules: unknown }>(
          `tasks?id=eq.${taskId}&select=reminder_rules`,
        );
        return row?.reminder_rules;
      };

      await page.goto("/tasks");
      await page.getByRole("button", { name: "New task" }).click();
      const dialog = formDialog(page);
      await chooseTaskType(page, dialog, "Normal");
      await openMoreOptions(dialog);
      const summary = dialog.locator('[data-slot="reminder-summary"]');
      const rows = dialog.locator('[data-slot="reminder-row"]');
      // One collapsed line, the launch schedule as the default (5.3); no rows until it is tapped.
      await expect(summary).toHaveText(
        "Reminders: 2 days before, 1 day before, when due · Using the default",
      );
      await expect(summary).toHaveAttribute("aria-expanded", "false");
      await expect(dialog.locator('[data-slot="reminder-rows"]')).toHaveCount(0);
      await expect(rows).toHaveCount(0);

      await dialog.getByLabel("Title").fill(`${prefix}own`);
      await addTaskPeople(page, dialog, [person("staff", info).name]);
      await dialog.getByLabel("Deadline").fill(workingDay(22));

      // Opened, the default's rows; changing one gives the task its own list.
      await summary.click();
      await expect(summary).toHaveAttribute("aria-expanded", "true");
      await expect(rows).toHaveCount(3);
      await dialog.getByLabel("Reminder 1: how many").fill("3");
      await pick(page, dialog.getByLabel("Reminder 1: unit"), "hours");
      await expect(summary).toHaveText("Reminders: 1 day before, 3 hours before, when due");

      // Each row says what is wrong with it, and nothing is sent until it is fixed.
      const second = dialog.getByLabel("Reminder 2: how many");
      await second.fill("1.5");
      await expect(rows.nth(1).locator('[data-slot="field-error"]')).toHaveText(
        "Use a whole number, like 2.",
      );
      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(dialog).toContainText("Fix the reminders, or use the default.");
      await expect(page).toHaveURL(/\/tasks$/);
      await second.fill("61");
      await expect(rows.nth(1).locator('[data-slot="field-error"]')).toHaveText(
        "Up to 60 days before the deadline.",
      );
      // "0 days" is when due, as the third row already is: the later of the two says so.
      await second.fill("0");
      await expect(rows.nth(1).locator('[data-slot="field-error"]')).toHaveCount(0);
      await expect(rows.nth(1)).toContainText("when due");
      await expect(rows.nth(2).locator('[data-slot="field-error"]')).toHaveText(
        "Another reminder is already at this time.",
      );
      await dialog.getByRole("button", { name: "Remove reminder 2" }).click();
      await expect(rows).toHaveCount(2);

      // Up to five rows: Add a reminder offers a time no row has yet, then stops.
      const add = dialog.getByRole("button", { name: "Add a reminder" });
      for (const count of [3, 4, 5]) {
        await add.click();
        await expect(rows).toHaveCount(count);
      }
      await expect(add).toBeDisabled();
      await dialog.getByRole("button", { name: "Remove reminder 5" }).click();
      await expect(add).toBeEnabled();
      await expect(summary).toHaveText(
        "Reminders: 2 days before, 1 day before, 3 hours before, when due",
      );

      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(page).toHaveURL(TASK_URL);
      const taskId = new URL(page.url()).pathname.split("/").at(-1) as string;
      expect(await stored(taskId)).toEqual([
        { before: 3, unit: "hours" },
        { before: 0, unit: "minutes" },
        { before: 1, unit: "days" },
        { before: 2, unit: "days" },
      ]);

      // The edit opens on the task's own list; Use the default clears it to [].
      await fromMenu(page, "Edit task");
      await expect(summary).toHaveText(
        "Reminders: 2 days before, 1 day before, 3 hours before, when due",
      );
      await summary.click();
      await dialog.getByRole("button", { name: "Use the default" }).click();
      await expect(summary).toHaveText(
        "Reminders: 2 days before, 1 day before, when due · Using the default",
      );
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => stored(taskId)).toEqual([]);
    });
  });

  test.describe("signed in as each person", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("the coordinator notes, starts, ticks and marks done for the freelancer, with a link", async ({
      page,
    }, info) => {
      const prefix = `Route ${info.project.name} `;
      await removeTasksTitled(prefix);
      const coord = person("coord", info);
      const staffId = await memberIdOf(person("staff", info).email);
      const adminId = await memberIdOf(person("admin", info).email);
      const asha = freelancer(info);
      const taskId = await ownerCreates({
        title: `${prefix}reel`,
        assignees: [asha.id, staffId],
        primary: asha.id,
        approver: adminId,
        due: istInstant(workingDay(10), "18:00"),
        stages: ["Rough cut", "Colour grade"],
      });

      await page.context().clearCookies();
      await signIn(page, coord.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      const card = summary(page);
      await step(page)
        .getByRole("button", { name: `Noted for ${asha.name}` })
        .click();
      await expect(page.getByRole("button", { name: `Noted for ${asha.name}` })).toHaveCount(0);
      await openView(page, "details");
      const row = page.locator(`[data-slot="task-person"][data-member="${asha.id}"]`);
      await expect(row).toContainText(`Noted by ${coord.name} for ${asha.name}`);
      await openView(page, "work");

      // One step at a time (decision 26): Start work, then Mark done.
      await step(page)
        .getByRole("button", { name: `Start work for ${asha.name}` })
        .click();
      await expect(card).toContainText("In progress");

      // The two toasts sit over the foot of a phone's screen, where this list is, and go by
      // themselves; a pointer resting on one would hold it there.
      await page.mouse.move(0, 0);
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
      await page.getByRole("checkbox", { name: "Rough cut" }).click();
      await expect(
        page.locator('[data-slot="task-stage"]', { hasText: "Rough cut" }),
      ).toContainText(`Ticked by ${coord.name} for ${asha.name}`);

      await step(page)
        .getByRole("button", { name: `Mark done for ${asha.name}` })
        .click();
      const done = page.locator('[data-slot="task-done-dialog"]');
      await done
        .getByLabel("Note (optional)")
        .fill("Final cut: https://drive.google.com/drive/folders/abc123 please check.");
      await done.getByRole("button", { name: `Mark done for ${asha.name}` }).click();
      await expect(done).toBeHidden();
      await expect(card).toContainText("Waiting for check");

      const link = page.locator('[data-slot="task-hand-in-note"] a');
      await expect(link).toHaveAttribute("href", "https://drive.google.com/drive/folders/abc123");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link).toHaveAttribute("target", "_blank");
      // Locked from Done on (WORKFLOWS §3.1): no more ticks; comments stay open.
      await expect(page.getByRole("checkbox", { name: "Colour grade" })).toBeDisabled();
      await expect(page.locator('[data-slot="task-stages-locked"]')).toBeVisible();
      const history = await historyRows(page);
      // The coordinator reads their own changes as "You for Asha" (v1.8 pull-in item 5).
      await expect(history.filter({ hasText: `You for ${asha.name} noted the task` })).toHaveCount(
        1,
      );
      await expect(history.filter({ hasText: `You for ${asha.name} marked it done` })).toHaveCount(
        1,
      );
      // Who ticked a stage, both named, is the history's too (ADR-0013).
      await expect(
        history.filter({ hasText: `You for ${asha.name} ticked “Rough cut”` }),
      ).toHaveCount(1);

      // A comment for the freelancer: the coordinator reads it as theirs, "You for Asha".
      const chat = await openChat(page);
      await expect(chat.getByLabel("Writing as")).toContainText(`For ${asha.name}`);
      await chat.getByRole("textbox", { name: "Message" }).fill("Uploaded the final cut.");
      await chat.getByRole("button", { name: "Send" }).click();
      await expect(chat.getByRole("textbox", { name: "Message" })).toHaveValue("");
      await expect(chat.locator('[data-slot="task-comment"]')).toContainText(
        `You for ${asha.name}`,
      );
    });

    test("the approving Admin checks it and the Owner gives the final approval", async ({
      page,
    }, info) => {
      const prefix = `Review ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const admin = person("admin", info);
      const [staffId, adminId] = await Promise.all([
        memberIdOf(staff.email),
        memberIdOf(admin.email),
      ]);
      const taskId = await ownerCreates({
        title: `${prefix}carousel`,
        assignees: [staffId],
        primary: staffId,
        approver: adminId,
        due: istInstant(workingDay(13), "18:00"),
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", {
        task_id: taskId,
        note: "Slides: https://example.com/carousel",
      });

      await page.context().clearCookies();
      await signIn(page, admin.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await expect(page.locator('[data-slot="task-hand-in-note"] a')).toHaveAttribute(
        "href",
        "https://example.com/carousel",
      );
      await step(page).getByRole("button", { name: "Approve" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Approve task" }).click();
      await expect(standing(page)).toHaveText("Waiting for the Owner's approval");

      await page.context().clearCookies();
      await signIn(page, USERS.owner.email, USERS.owner.password);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await step(page).getByRole("button", { name: "Approve" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Approve task" }).click();
      await expect(summary(page)).toContainText("Completed");
      await expect(
        (await historyRows(page)).filter({
          hasText: `${admin.name} checked it and passed it to the Owner`,
        }),
      ).toHaveCount(1);
    });

    test("changes requested with a reason, then Done again past the deadline with a late reason", async ({
      page,
    }, info) => {
      const prefix = `Rework ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const staffId = await memberIdOf(staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}logo`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(14), "18:00"),
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });

      await page.context().clearCookies();
      await signIn(page, USERS.owner.email, USERS.owner.password);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await step(page).getByRole("button", { name: "Request changes" }).click();
      const reject = page.getByRole("dialog", { name: "Request changes" });
      await reject.getByLabel("What needs to change?").fill("Use the new logo colours");
      await reject.getByRole("button", { name: "Request changes" }).click();
      await expect(reject).toBeHidden();
      await expect(summary(page)).toContainText("Changes requested");

      // The deadline moves into the past (an edit may move it anywhere, kickoff 4 decision 4).
      await rpcAs(USERS.owner.email, USERS.owner.password, "task_update_assignment", {
        task_id: taskId,
        changes: { due_at: istInstant(addISTDays(todayIST(), -1), "18:00") },
      });

      await page.context().clearCookies();
      await signIn(page, staff.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      const card = summary(page);
      // On a type that takes files, what was asked for leads their place (v5.5).
      await expect(page.locator('[data-slot="uploads-asked"]')).toContainText(
        "Use the new logo colours",
      );
      await expect(card.locator('[data-slot="task-deadline"]')).toHaveAttribute(
        "data-overdue",
        "true",
      );
      await expect(card.locator('[data-slot="task-deadline"]')).toContainText("overdue ");
      await step(page).getByRole("button", { name: "Mark done again" }).click();
      const done = page.locator('[data-slot="task-done-dialog"]');
      await done.getByRole("button", { name: "Mark done" }).click();
      await expect(done).toContainText("Say why it's late");
      await done.getByLabel("Why is it late?").fill("Waited for the new brand kit");
      await done.getByRole("button", { name: "Mark done" }).click();
      await expect(done).toBeHidden();
      await expect(card).toContainText("Waiting for approval");
      await expect(page.locator('[data-slot="task-late-reason"]')).toContainText(
        "Waited for the new brand kit",
      );
    });

    test("an Admin's task routes to them; Staff see no New task and not someone else's task", async ({
      page,
    }, info) => {
      const prefix = `Admin ${info.project.name} `;
      await removeTasksTitled(prefix);
      const admin = person("admin", info);
      const staff = person("staff", info);

      await page.context().clearCookies();
      await signIn(page, admin.email, PASSWORD);
      await page.goto("/tasks");
      await page.getByRole("button", { name: "New task" }).click();
      const dialog = formDialog(page);
      await chooseTaskType(page, dialog, "Normal");
      await openMoreOptions(dialog);
      await expect(dialog.locator('[data-slot="task-route"]')).toContainText(
        "You check it when it's done",
      );
      await openMoreOptions(dialog);
      await expect(dialog.getByLabel("Checked first by")).toHaveCount(0);
      await dialog.getByLabel("Title").fill(`${prefix}thumbnail`);
      await addTaskPeople(page, dialog, [staff.name]);
      await dialog.getByLabel("Deadline").fill(workingDay(16));
      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(page).toHaveURL(TASK_URL);
      await openView(page, "details");
      await expect(page.locator('[data-slot="task-route"]:visible')).toContainText(
        `${admin.name} checks it, then the Owner approves it`,
      );
      const url = page.url();

      // A Staff member who is not on it: no New task, and the task is not there for them.
      await page.context().clearCookies();
      await signIn(page, person("helper", info).email, PASSWORD);
      await page.goto("/tasks");
      await expect(pageHeader(page)).toContainText("My tasks");
      await expect(page.getByRole("button", { name: "New task" })).toHaveCount(0);
      await page.goto(url);
      await expect(page.getByText("Page not found")).toBeVisible();
    });

    test("an Admin labels a task only with their own clients; another Admin's is refused", async ({
      page,
    }, info) => {
      const prefix = `Own label ${info.project.name} `;
      const own = `Task Label Mine (${info.project.name})`;
      const other = `Task Label Other (${info.project.name})`;
      await removeTasksTitled(prefix);
      const admin = person("admin", info);
      await seedClient(own, admin.email);
      const otherId = await seedClient(other, USERS.admin.email);
      try {
        await page.context().clearCookies();
        await signIn(page, admin.email, PASSWORD);
        await page.goto("/tasks");
        await page.getByRole("button", { name: "New task" }).click();
        const dialog = formDialog(page);
        await chooseTaskType(page, dialog, "Normal");
        await dialog.getByLabel("Title").fill(`${prefix}teaser`);
        await addTaskPeople(page, dialog, [person("staff", info).name]);
        await dialog.getByLabel("Deadline").fill(workingDay(25));
        // Kickoff 4 decision 2: their own clients only.
        await dialog.getByLabel("Client (label)").click();
        await expect(page.getByRole("option", { name: own })).toBeVisible();
        await expect(page.getByRole("option", { name: other })).toHaveCount(0);
        await page.getByRole("option", { name: own }).click();
        await dialog.getByRole("button", { name: "Create task" }).click();
        await expect(page).toHaveURL(TASK_URL);
        await openView(page, "details");
        await expect(page.locator('[data-slot="task-panel-details"]')).toContainText(own);
        const taskId = new URL(page.url()).pathname.split("/").at(-1) as string;
        // What the dialog never offers, the database refuses too.
        const refused = await rpcRefusedAs(admin.email, PASSWORD, "task_update_assignment", {
          task_id: taskId,
          changes: { client_id: otherId },
        });
        expect(refused.message).toBe("FORBIDDEN");
      } finally {
        await removeTasksTitled(prefix);
        await removeClientFixture(own);
        await removeClientFixture(other);
      }
    });

    test("an assignee who coordinates nobody ticks and unticks a stage", async ({ page }, info) => {
      const prefix = `Tick ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const staffId = await memberIdOf(staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}script`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(26), "18:00"),
        stages: ["Script", "Voice-over"],
      });

      await page.context().clearCookies();
      await signIn(page, staff.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      const stage = page.locator('[data-slot="task-stage"]', { hasText: "Script" });
      await page.getByRole("checkbox", { name: "Script" }).click();
      await expect(stage).toHaveAttribute("data-done", "true");
      await expect(stage).toContainText(`Ticked by ${staff.name},`);
      await expect(page.locator('[data-slot="task-stages-count"]')).toContainText("1 of 2 done");

      await page.getByRole("checkbox", { name: "Script" }).click();
      await expect(stage).toHaveAttribute("data-done", "false");
      await expect(stage).not.toContainText("Ticked by");
      await expect(page.locator('[data-slot="task-stages-count"]')).toContainText("0 of 2 done");
      // A tick and an untick by the same person within ten minutes are one line (decision 29),
      // and the reader's own line says "You" (v1.8 pull-in item 5).
      await expect(
        (await historyRows(page)).filter({ hasText: /You ticked a stage, unticked a stage/ }),
      ).toHaveCount(1);
    });
  });
});

test.describe("staff tasks, installed: back closes each layer", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed back gesture is a phone's");

  test.describe("as the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("the create dialog: back closes it, asks before dropping what was typed, and a new task is a drill-down", async ({
      page,
    }, info) => {
      const prefix = `Back ${info.project.name} `;
      await removeTasksTitled(prefix);
      await runInstalled(page);
      await page.goto("/today");
      await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
      await expect(page).toHaveURL(/\/tasks$/);

      const dialog = formDialog(page);
      await page.getByRole("button", { name: "New task" }).click();
      await expect(dialog).toBeVisible();
      await expectBackStack(page, [{ closes: dialog, url: /\/tasks$/ }]);

      await page.getByRole("button", { name: "New task" }).click();
      await chooseTaskType(page, dialog, "Shoot / Site Visit");
      await dialog.getByLabel("Title").fill(`${prefix}draft`);
      // "Who's on it?" is a layer over the form (v6.0, §14.2 a): back closes the sheet and
      // leaves the form with what was typed and who was ticked; it adds nothing to the history
      // beyond itself.
      const sheet = page.locator('[data-slot="people-sheet"]');
      const staffName = person("staff", info).name;
      const picker = await openPeoplePicker(page, dialog);
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("heading", { name: "Who's on it?" })).toBeVisible();
      await picker.getByLabel("Find a person").fill(staffName);
      await picker.getByRole("checkbox", { name: new RegExp(`^${escape(staffName)}`) }).check();
      await expect(sheet.locator('[data-slot="people-chosen"]')).toHaveText(
        `1 chosen · ${staffName}`,
      );
      await page.goBack();
      await expect(sheet).toBeHidden();
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/tasks$/);
      await expect(dialog.getByLabel("Title")).toHaveValue(`${prefix}draft`);
      await expect(dialog.getByLabel("Type")).toHaveText("Shoot / Site Visit");
      await expect(dialog.locator('[data-slot="task-assignee"]')).toContainText(staffName);
      const discard = page.getByRole("alertdialog", { name: "Discard this task?" });
      await page.goBack();
      await expect(discard).toBeVisible();
      await expect(page).toHaveURL(/\/tasks$/);
      // One back on the question keeps editing, with what was typed.
      await page.goBack();
      await expect(discard).toBeHidden();
      await expect(dialog.getByLabel("Title")).toHaveValue(`${prefix}draft`);
      await page.goBack();
      await discard.getByRole("button", { name: "Discard task" }).click();
      await expect(discard).toBeHidden();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/tasks$/);
      await expectPageOnTop(page);

      // A new task opens on its page; back returns to Tasks, never to the form, then home.
      await page.getByRole("button", { name: "New task" }).click();
      await chooseTaskType(page, dialog, "Normal");
      await dialog.getByLabel("Title").fill(`${prefix}drill`);
      await addTaskPeople(page, dialog, [person("staff", info).name]);
      await dialog.getByLabel("Deadline").fill(workingDay(17));
      await expectTargets(page);
      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(page).toHaveURL(TASK_URL);
      await expectBackStack(page, [{ closes: dialog, url: /\/tasks$/ }]);
      // The form's entry is still under the task page, spent (the select sheet's entry was
      // backed out by Create, the form's was not: `overlay-history.ts` `reconcile`), so back #1
      // lands on it and the app goes back once more by itself, to Tasks. Both say /tasks; the
      // next back must wait for that second move, or the browser takes it as the same step (a
      // back pressed while the app's own back is still in flight is absorbed: back #2 then
      // stayed on /tasks, twice in whole-project 3-worker sweeps, 2026-10-01).
      await expect
        .poll(
          () =>
            page.evaluate(
              () => (history.state as Record<string, unknown> | null)?.maxoffOverlay ?? null,
            ),
          { message: "back #1 ends on Tasks itself, past the form's spent entry" },
        )
        .toBeNull();
      await expectBackStack(page, [{ url: /\/today$/ }]);
    });

    test("the reminders line: one row by default; back closes the open section, then the dialog; fits at 200%", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/today");
      await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
      await expect(page).toHaveURL(/\/tasks$/);
      const dialog = formDialog(page);
      await page.getByRole("button", { name: "New task" }).click();
      await expect(dialog).toBeVisible();
      // Counted before the type is chosen (v6.0): the type's sheet, closed, leaves its spent
      // entry above the form, and the reminders reuse that one entry, never a second.
      const entries = await page.evaluate(() => history.length);
      await chooseTaskType(page, dialog, "Normal");
      await openMoreOptions(dialog);
      const summary = dialog.locator('[data-slot="reminder-summary"]');
      const rows = dialog.locator('[data-slot="reminder-row"]');
      await expect(summary).toBeVisible();
      await expect(rows).toHaveCount(0);
      // Collapsed, it is one control row (44px), never more: the dialog is no taller for it.
      expect((await summary.boundingBox())?.height).toBe(44);
      const closedHeight = await dialog.evaluate((element) => element.scrollHeight);

      // Open: a layer. Closed again by a tap, it leaves no entry behind and the dialog is as tall
      // as it was.
      await summary.click();
      await expect(rows).toHaveCount(3);
      expect(await page.evaluate(() => history.length)).toBe(entries + 1);
      await summary.click();
      await expect(rows).toHaveCount(0);
      // What stood below glides back up: the form's height once it stands.
      await animationsSettled(page);
      expect(await dialog.evaluate((element) => element.scrollHeight)).toBe(closedHeight);
      await summary.click();
      await expect(rows).toHaveCount(3);
      for (const target of [
        dialog.getByLabel("Reminder 1: how many"),
        dialog.getByRole("button", { name: "Remove reminder 1" }),
        dialog.getByRole("button", { name: "Add a reminder" }),
      ]) {
        expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      // Large system text (§14.2 i): open and closed, nothing runs past the screen, and the line
      // stays one row.
      for (const scale of [130, 200]) {
        await page.evaluate((percent) => {
          document.documentElement.style.fontSize = `${percent}%`;
        }, scale);
        // A sheet's padding eases to the new text size (its footer's margin does not): measure
        // the settled layout, as every large-text check of a sheet does.
        await animationsSettled(page);
        await expectNoHorizontalScroll(page);
      }
      await summary.click();
      await expect(rows).toHaveCount(0);
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      const rowHeight = await summary.evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).minHeight),
      );
      expect((await summary.boundingBox())?.height).toBe(rowHeight);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
      await summary.click();
      await expect(rows).toHaveCount(3);
      expect(await page.evaluate(() => history.length)).toBe(entries + 1);

      // Back closes the open section first, then goes for the dialog: a type was chosen (v6.0,
      // type first), so it asks before dropping it; after Discard the next back leaves Tasks.
      await page.goBack();
      await expect(rows).toHaveCount(0);
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/tasks$/);
      const discard = page.getByRole("alertdialog", { name: "Discard this task?" });
      await page.goBack();
      await expect(discard).toBeVisible();
      await expect(page).toHaveURL(/\/tasks$/);
      await discard.getByRole("button", { name: "Discard task" }).click();
      await expect(discard).toBeHidden();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/tasks$/);
      // The question and the form go together and take their entries with them, so the next back
      // leaves Tasks (it took two: the form came back for a moment and kept its entry).
      await expectPageOnTop(page);
      await expectBackStack(page, [{ url: /\/today$/ }]);
    });

    test("the task page's menu and dialogs close on back; its back control goes to Tasks", async ({
      page,
    }, info) => {
      const prefix = `Layers ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staffId = await memberIdOf(person("staff", info).email);
      const taskId = await ownerCreates({
        title: `${prefix}menu`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(18), "18:00"),
      });
      await runInstalled(page);
      // Opened directly (a deep link): the header's back replaces it with Tasks.
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      const url = new RegExp(`/tasks/${taskId}$`);

      await page.getByRole("button", { name: "Task actions" }).click();
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await expectBackStack(page, [{ closes: menu, url }]);

      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Cancel task" }).click();
      const cancel = page.getByRole("dialog", { name: "Cancel this task?" });
      await expect(cancel).toBeVisible();
      await expectBackStack(page, [{ closes: cancel, url }]);

      // Chat is a full-height sheet on a phone (decision 28): a layer, back closes it.
      const chat = await openChat(page);
      await expectBackStack(page, [{ closes: chat, url }]);

      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      await expect(formDialog(page)).toBeVisible();
      await expectBackStack(page, [{ closes: formDialog(page), url }]);

      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Change approver" }).click();
      const approver = page.locator('[data-slot="task-approver-dialog"]');
      await expect(approver).toBeVisible();
      await expectBackStack(page, [{ closes: approver, url }]);

      // The task has no stages yet: the first one is added from ⋯.
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Add a stage" }).click();
      const stage = page.locator('[data-slot="task-stage-dialog"]');
      await expect(stage).toBeVisible();
      await expectBackStack(page, [{ closes: stage, url }]);

      // The mobile standard on the task page: 44px targets and 16px inputs.
      await expectTargets(page);

      await page.getByRole("link", { name: "Back to Tasks" }).click();
      await expect(page).toHaveURL(/\/tasks$/);
      await expect(page.getByRole("button", { name: "New task" })).toBeVisible();
    });

    test("the review's confirmation and reason dialogs close on back", async ({ page }, info) => {
      const prefix = `Review back ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const staffId = await memberIdOf(staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}task`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(22), "18:00"),
        stages: ["Draft"],
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });
      await runInstalled(page);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      const url = new RegExp(`/tasks/${taskId}$`);

      await step(page).getByRole("button", { name: "Approve" }).click();
      const approve = page.getByRole("alertdialog", { name: "Approve this task?" });
      await expect(approve).toBeVisible();
      await expectBackStack(page, [{ closes: approve, url }]);

      await step(page).getByRole("button", { name: "Request changes" }).click();
      const reject = page.getByRole("dialog", { name: "Request changes" });
      await expect(reject).toBeVisible();
      await expectBackStack(page, [{ closes: reject, url }]);

      // Removing an unticked stage asks first, and back closes the question (behind the Owner's
      // one row of stages and "Edit stages", which add no history step).
      await page.locator('[data-slot="task-stages"] summary').click();
      await page.getByRole("button", { name: "Edit stages" }).click();
      await page.getByRole("button", { name: "Remove stage Draft" }).click();
      const remove = page.getByRole("alertdialog", { name: "Remove this stage?" });
      await expect(remove).toBeVisible();
      await expectBackStack(page, [{ closes: remove, url }]);
      // The Owner's word for a task waiting for them (owner 2026-10-09).
      await expect(summary(page)).toContainText("Needs you");
    });

    test("Reopen's reason, Decide it yourself and the edit's Discard question close on back", async ({
      page,
    }, info) => {
      const prefix = `More back ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const [staffId, adminId] = await Promise.all([
        memberIdOf(staff.email),
        memberIdOf(person("admin", info).email),
      ]);
      const due = istInstant(workingDay(28), "18:00");
      const completed = await ownerCreates({
        title: `${prefix}complete`,
        assignees: [staffId],
        primary: staffId,
        due,
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: completed });
      await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
        task_id: completed,
        decision: "approved",
      });
      const waiting = await ownerCreates({
        title: `${prefix}waiting`,
        assignees: [staffId],
        primary: staffId,
        approver: adminId,
        due,
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: waiting });
      await runInstalled(page);

      // A completed task's ⋯ → Reopen task: back closes the reason, the task stays complete.
      await page.goto(`/tasks/${completed}`);
      await hydrated(page);
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Reopen task" }).click();
      const reopen = page.getByRole("dialog", { name: "Reopen this task?" });
      await expect(reopen).toBeVisible();
      await expectBackStack(page, [{ closes: reopen, url: new RegExp(`/tasks/${completed}$`) }]);
      await expect(summary(page)).toContainText("Completed");

      // A task waiting for its Admin: the Owner's Decide it yourself (under ⋯) closes on back.
      await page.goto(`/tasks/${waiting}`);
      const url = new RegExp(`/tasks/${waiting}$`);
      await fromMenu(page, "Decide it yourself");
      const takeOver = page.getByRole("alertdialog", { name: "Decide it yourself?" });
      await expect(takeOver).toBeVisible();
      await expectBackStack(page, [{ closes: takeOver, url }]);
      await expect(summary(page)).toContainText("Waiting for");

      // Edit with a change typed: back asks first, and back on the question keeps editing.
      await page.getByRole("button", { name: "Task actions" }).click();
      await page.getByRole("menuitem", { name: "Edit task" }).click();
      const dialog = formDialog(page);
      await dialog.getByLabel("Title").fill(`${prefix}waiting, renamed`);
      const discard = page.getByRole("alertdialog", { name: "Discard your changes?" });
      await page.goBack();
      await expect(discard).toBeVisible();
      await expect(page).toHaveURL(url);
      await page.goBack();
      await expect(discard).toBeHidden();
      await expect(dialog.getByLabel("Title")).toHaveValue(`${prefix}waiting, renamed`);
      await page.goBack();
      await discard.getByRole("button", { name: "Discard changes" }).click();
      await expect(discard).toBeHidden();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(url);
      await expectPageOnTop(page);
      await expect(pageHeader(page)).toContainText(`${prefix}waiting`);
      await expect(pageHeader(page)).not.toContainText("renamed");
    });
  });

  test.describe("as the primary owner", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("the Done dialog closes on back", async ({ page }, info) => {
      const prefix = `Done back ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staff = person("staff", info);
      const staffId = await memberIdOf(staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}task`,
        assignees: [staffId],
        primary: staffId,
        due: istInstant(workingDay(19), "18:00"),
      });
      await runInstalled(page);
      await page.context().clearCookies();
      await signIn(page, staff.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      // The mobile standard on a worker's view: 44px targets and 16px inputs.
      await expectTargets(page);
      // Task Noted is the next step; Mark done waits under ⋯ (decision 26).
      await fromMenu(page, "Mark done");
      const done = page.locator('[data-slot="task-done-dialog"]');
      await expect(done).toBeVisible();
      // The sheet scales in (Close grows to 44px as it lands): measure the opened sheet, not a
      // frame of its entrance (CI 36854683107 measured it mid-animation).
      await animationsSettled(page);
      await expectTargets(page);
      await expect(done).toBeVisible();
      await expectBackStack(page, [{ closes: done, url: new RegExp(`/tasks/${taskId}$`) }]);
      // Task Noted is the one commit on the screen, then Start work is the step.
      await step(page).getByRole("button", { name: "Task Noted" }).click();
      await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Task Noted" })).toHaveCount(0);
    });

    test("back from a task just noted returns to the place in the list", async ({ page }, info) => {
      // Saving anything on a task drops the list the phone kept, so back reads it again: it came
      // in at the top, however good the signal (v7.0, `navigation/back-places.ts`).
      const prefix = `Place ${info.project.name} `;
      await removeTasksTitled(prefix);
      const away = person("away", info);
      const awayId = await memberIdOf(away.email);
      for (const name of ["A", "B", "C", "D", "E"]) {
        await ownerCreates({
          title: `${prefix}${name}`,
          assignees: [awayId],
          primary: awayId,
          due: istInstant(workingDay(23), "18:00"),
        });
      }
      await runInstalled(page);
      await page.context().clearCookies();
      await signIn(page, away.email, PASSWORD);
      await page.goto("/tasks");
      await hydrated(page);
      // Five tasks fit on a phone: their rows, never the loading screen's, are made tall.
      await page.addStyleTag({ content: 'main [data-slot="task-row"] { min-height: 24rem }' });
      const rows = page.locator('main [data-slot="task-row"]').filter({ hasText: prefix });
      await expect(rows).toHaveCount(5);
      await rows.nth(3).scrollIntoViewIfNeeded();
      const place = () => page.evaluate(() => Math.round(window.scrollY));
      const y = await place();
      expect(y).toBeGreaterThan(page.viewportSize()?.height ?? 0);

      await rows.nth(3).getByRole("link").first().click();
      await step(page).getByRole("button", { name: "Task Noted" }).click();
      await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/tasks$/);
      await expect(rows).toHaveCount(5);
      await expect.poll(place).toBe(y);
    });
  });
});

test.describe("staff tasks at large system text", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths");
  test.use({ storageState: storageStateFor("owner") });

  test("the task page and the create dialog fit at 130% and 200%", async ({ page }, info) => {
    const prefix = `Large ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const asha = freelancer(info);
    const day = workingDay(20);
    const taskId = await ownerCreates({
      title: `${prefix}a long task title that has to wrap on a small phone`,
      assignees: [asha.id, staffId],
      primary: asha.id,
      due: istInstant(day, "18:00"),
      stages: ["Rough cut with the music", "Colour grade"],
      type: await taskTypeId("Meeting"),
      event: { date: day, start: "10:00", end: "11:30" },
    });
    await page.goto(`/tasks/${taskId}`);
    await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
    for (const scale of [130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      await expectFits(page);
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    await page.goto("/tasks");
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = formDialog(page);
    await chooseTaskType(page, dialog, "Normal");
    await dialog.getByLabel("Title").fill(`${prefix}dialog`);
    await addTaskPeople(page, dialog, [asha.name]);
    for (const scale of [130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      // The sheet's surface eases its rem padding to the new size (MODAL_SURFACE's duration with
      // the default transition-property); measure the settled layout, not the frame in between.
      await dialog.evaluate((element) =>
        Promise.all(
          element.getAnimations({ subtree: true }).map((animation) => animation.finished),
        ),
      );
      await expectFits(page);
      // The commit stays reachable at the sheet's foot.
      await expect(dialog.getByRole("button", { name: "Create task" })).toBeInViewport();
    }
  });
});

/** 44px targets and 16px text inputs (ARCHITECTURE §14.1), as `mobile.spec.ts` checks them. */
async function expectTargets(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const controls =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]';
    for (const el of document.querySelectorAll<HTMLElement>(controls)) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.display === "inline") {
        continue;
      }
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const label = el.closest("label")?.getBoundingClientRect();
      // A row's stretched opener (`ListRow`): its absolute ::after covers the row, so the row's
      // box is what a thumb hits, not the text's.
      const after = getComputedStyle(el, "::after");
      const host =
        after.content !== "none" && after.position === "absolute"
          ? (el.offsetParent?.getBoundingClientRect() ?? null)
          : null;
      const reach =
        (label && label.width >= 44 && label.height >= 44) ||
        (host && host.width >= 44 && host.height >= 44);
      if ((box.width < 44 || box.height < 44) && !reach) {
        found.push(
          `${el.tagName.toLowerCase()} "${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
      if (el.matches("input:not([type=checkbox]):not([type=radio]), textarea, select")) {
        if (parseFloat(style.fontSize) < 16)
          found.push(`${el.tagName.toLowerCase()} font ${style.fontSize}`);
      }
    }
    return found;
  });
  expect(problems, "44px targets and 16px inputs").toEqual([]);
}

async function expectFits(page: Page): Promise<void> {
  await expectNoHorizontalScroll(page);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Tasks for the Owner (6b.2, owner 2026-10-07; WORKFLOWS §3.1 "Tasks for the Owner"): the Owner
 * puts the Owner on a task, notes it and marks it done, which completes it; an Admin assigns the
 * Owner; Remind asks everyone on the task once, then waits an hour (the database refuses a second
 * one). Every project runs them (1280, 375 and 430px), each with its own prefix.
 */
test.describe("tasks for the Owner", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function ownerName(): Promise<string> {
    const [row] = await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(USERS.owner.email)}&select=full_name`,
    );
    expect(row, "the seeded Owner").toBeTruthy();
    return (row as { full_name: string }).full_name;
  }

  test("the Owner assigns the Owner, notes it, and Done completes it", async ({ page }, info) => {
    const prefix = `OwnerSelf ${info.project.name} `;
    await removeTasksTitled(prefix);
    const name = await ownerName();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = formDialog(page);
    await expect(dialog).toBeVisible();
    await chooseTaskType(page, dialog, "Normal");
    await dialog.getByLabel("Title").fill(`${prefix}plan`);
    await addTaskPeople(page, dialog, [name]);
    await dialog.getByLabel("Deadline").fill(workingDay(20));
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(page).toHaveURL(TASK_URL);
    const taskId = new URL(page.url()).pathname.split("/").at(-1) as string;

    // Nobody else is on it: no Remind. The route says Done completes it.
    await expect(page.locator('[data-slot="task-remind"]')).toHaveCount(0);
    await openView(page, "details");
    await expect(page.locator('[data-slot="task-route"]:visible')).toContainText(
      "Done completes it",
    );
    await openView(page, "work");

    await step(page).getByRole("button", { name: "Task Noted" }).click();
    await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
    await step(page).getByRole("button", { name: "Start work" }).click();
    await step(page).getByRole("button", { name: "Mark done" }).click();
    const done = page.locator('[data-slot="task-done-dialog"]');
    await expect(done).toContainText("this completes the task");
    await done.getByRole("button", { name: "Mark done" }).click();
    await expect(done).toBeHidden();
    await expect(summary(page)).toContainText("Completed");

    const [row] = await serviceSelect<{ state: string; admin_step: string }>(
      `tasks?id=eq.${taskId}&select=state,admin_step`,
    );
    expect(row).toEqual({ state: "completed", admin_step: "none" });
    const reviews = await serviceSelect(`task_reviews?task_id=eq.${taskId}&select=id`);
    expect(reviews).toHaveLength(0);
    // Reloaded, the history says what happened.
    await page.reload();
    const history = await historyRows(page);
    await expect(history.filter({ hasText: "marked it done: the task is complete" })).toHaveCount(
      1,
    );
  });

  test("an Admin assigns the Owner; the task routes to the Admin and the Owner reads it", async ({
    page,
  }, info) => {
    const prefix = `OwnerByAdmin ${info.project.name} `;
    await removeTasksTitled(prefix);
    const name = await ownerName();
    const admin = person("admin", info);
    const [ownerId, adminId] = await Promise.all([
      memberIdOf(USERS.owner.email),
      memberIdOf(admin.email),
    ]);
    await signIn(page, admin.email, PASSWORD);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = formDialog(page);
    await expect(dialog).toBeVisible();
    await chooseTaskType(page, dialog, "Normal");
    await dialog.getByLabel("Title").fill(`${prefix}brief`);
    await addTaskPeople(page, dialog, [name]);
    await dialog.getByLabel("Deadline").fill(workingDay(21));
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(page).toHaveURL(TASK_URL);
    const taskId = new URL(page.url()).pathname.split("/").at(-1) as string;
    const [task] = await serviceSelect<{ primary_owner_id: string; approving_admin_id: string }>(
      `tasks?id=eq.${taskId}&select=primary_owner_id,approving_admin_id`,
    );
    expect(task).toEqual({ primary_owner_id: ownerId, approving_admin_id: adminId });
    // The creating Admin may ask the Owner about it: the button names whom it reaches, by first
    // name (an initial more when two people share it).
    await expect(
      page.getByRole("button", { name: new RegExp(`^Remind ${name.split(" ")[0]}\\b`) }),
    ).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await expect(step(page).getByRole("button", { name: "Task Noted" })).toBeVisible();
    await openView(page, "details");
    await expect(page.locator('[data-slot="task-route"]:visible')).toContainText(
      "Done completes it",
    );
  });

  test("Remind asks everyone once, then waits the hour", async ({ page }, info) => {
    const prefix = `Remind ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const admin = person("admin", info);
    const [staffId, helperId, adminId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(person("helper", info).email),
      memberIdOf(admin.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}edit`,
      assignees: [staffId, helperId],
      primary: staffId,
      approver: adminId,
      due: istInstant(workingDay(22), "18:00"),
    });

    // An assignee has no Remind.
    await signIn(page, staff.email, PASSWORD);
    await page.goto(`/tasks/${taskId}`);
    await expect(step(page).getByRole("button", { name: "Task Noted" })).toBeVisible();
    await expect(page.locator('[data-slot="task-remind"]')).toHaveCount(0);

    // The approving Admin reminds: one tap, then the button says when it can be used again.
    await page.context().clearCookies();
    await signIn(page, admin.email, PASSWORD);
    await page.goto(`/tasks/${taskId}`);
    // It names whom it reaches: the others on the task, the primary owner first.
    const remind = page.getByRole("button", {
      name: `Remind ${staff.name} and ${person("helper", info).name}`,
      exact: true,
    });
    await expect(remind).toBeVisible();
    const box = await remind.boundingBox();
    expect(box, "the Remind button is laid out").not.toBeNull();
    // A phone's 44 px; beside a laptop's step, the step's own height.
    const phone = (page.viewportSize()?.width ?? 1280) < 768;
    expect((box as { height: number }).height).toBeGreaterThanOrEqual(phone ? 44 : 36);
    await remind.click();
    await expect(
      page.getByText(`Reminder sent to ${staff.name} and ${person("helper", info).name}`),
    ).toBeVisible();
    // The one Remind on screen (a phone's under where the task stands, a laptop's beside it).
    const waiting = page.locator('[data-slot="task-remind"] button[data-state="waiting"]:visible');
    await expect(waiting).toContainText(/Reminded · again at \d{1,2}(?::\d{2})? [ap]m/);
    await expect(waiting).toBeDisabled();
    const asked = await serviceSelect<{ recipient_id: string; title: string }>(
      `notifications?kind=eq.task_asked_about&entity_id=eq.${taskId}&select=recipient_id,title&order=recipient_id`,
    );
    expect(asked.map((row) => row.recipient_id).sort()).toEqual([staffId, helperId].sort());
    expect(asked[0]?.title).toBe(`${admin.name} is asking about ${prefix}edit`);

    // Reloaded, it still waits, and the history names who was reminded and where it went (B6:
    // a notification, never a chat message).
    await page.reload();
    await expect(waiting).toBeDisabled();
    const history = await historyRows(page);
    const reminded = history.filter({ hasText: "a reminder" });
    await expect(reminded).toHaveCount(1);
    await expect(reminded).toContainText("As a notification, not a chat message.");

    // A second one within the hour is refused, whoever sends it.
    const refused = await rpcRefusedAs(USERS.owner.email, USERS.owner.password, "task_remind", {
      task_id: taskId,
    });
    expect(refused.message).toBe("RATE_LIMITED");
    const again = await serviceSelect(
      `notifications?kind=eq.task_asked_about&entity_id=eq.${taskId}&select=id`,
    );
    expect(again).toHaveLength(2);
  });
});
