import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  chooseTaskType,
  closePeoplePicker,
  expectNoHorizontalScroll,
  expectSettled,
  holdReads,
  hydrated,
  insertAs,
  inviteFixturePerson,
  memberIdOf,
  openPeoplePicker,
  ownSession,
  pickerRow,
  removeClientFixture,
  removeFixturePerson,
  removeFreelancersNamed,
  removeRequestsTitled,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  tapAndBack,
  taskTypeId,
  USERS,
} from "./helpers";
import {
  addISTDays,
  formatIST,
  istDayStart,
  istInstant,
  systemClock,
  todayIST,
} from "../src/core/time";

/**
 * The calm Tasks page, one design a role (owner, 22 Dec 2026): the Owner's rows are a name and its one
 * fact, the open tasks by day; an Admin's keep every detail, each task listed once, its name whole on a
 * phone; the Crew's say everything they need. **Whatever a row no longer says is one tap in, and Back
 * returns to the same place**: every such tap is made here, for the three roles, at 1280, 375 and
 * 430 px (installed on the phones). And New task's people list, which says Free once.
 *
 * It runs in the working-hours projects (playwright.config.ts `WORKING_HOURS_SPECS`: alone, one test
 * at a time, each width on its own database in CI): the Owner's Tasks is shared and lists its fifteen
 * soonest, so beside other specs a task could be behind All tasks. Each project adds three people, a
 * freelancer one of them looks after and a client of its own, and removes them again.
 */

const PASSWORD = "tasks-calm-local-password";
const PEOPLE = {
  // First names nobody else on the seeded team has, so each is shown by the first name alone.
  devika: "Devika Menon",
  farhan: "Farhan Qureshi",
  gayatri: "Gayatri Nambiar",
} as const;
type Person = keyof typeof PEOPLE;

const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);
const emailOf = (info: TestInfo, who: Person) =>
  `tasks-calm-${who}-${info.project.name}@maxoff.local`;
const clientName = (info: TestInfo) => `Quiet Harbour Studio (${info.project.name})`;
/** Looked after by Devika. Ends in "end", so that no project's name is the start of another's. */
const freelancerName = (info: TestInfo) => `Ishaan ${info.project.name} end`;
const PREFIX = "Quiet ";
const today = todayIST();
const owner = USERS.owner;
const admin = USERS.admin;
const at = (days: number, clock: string) => istInstant(addISTDays(today, days), clock as "18:00");
/** "Thu 24 Dec": the day as every row and heading here says it. */
const dayName = (days: number) => formatIST(istDayStart(addISTDays(today, days)), "EEE d MMM");
const hoursAgo = (hours: number) =>
  new Date(systemClock().getTime() - hours * 3_600_000).toISOString();

const ids = {} as Record<Person | "ishaan" | "admin" | "client", string>;

type More = Record<string, unknown> & {
  /** False: nobody has noted it. */
  noted?: boolean;
  by?: "owner" | "admin";
  type?: string;
};

/** A task made by the seeded Admin (or the Owner), its people having noted it unless `noted` is false. */
async function makeTask(title: string, who: string[], due: string, more: More = {}) {
  const { noted = true, by = "admin", type, ...rest } = more;
  const maker = by === "owner" ? owner : admin;
  const id = await rpcAs<string>(maker.email, maker.password, "task_create", {
    title: `${PREFIX}${title}`,
    description: null,
    task_type_id: await taskTypeId(type ?? (rest.event_date ? "Shoot / Site Visit" : "Normal")),
    client_id: null,
    priority: "medium",
    due_at: due,
    assignee_ids: who,
    primary_owner_id: who[0],
    approving_admin_id: null,
    ...rest,
  });
  for (const member of noted ? who : []) {
    await serviceUpdate(`task_assignees?task_id=eq.${id}&member_id=eq.${member}`, {
      acknowledged_at: systemClock().toISOString(),
      acknowledged_by: member,
    });
  }
  return id;
}

/** Its deadline into the past, as time passing would (creating a task already late is refused). */
async function late(id: string, days: number): Promise<void> {
  await rpcAs(admin.email, admin.password, "task_update_assignment", {
    task_id: id,
    changes: { due_at: at(-days, "18:00") },
  });
}

/** The Tasks tab, installed on a phone, with its rows in. */
async function openTasks(page: Page, info: TestInfo): Promise<void> {
  if (isPhone(info)) await runInstalled(page);
  await page.goto("/tasks");
  await hydrated(page);
  // The page itself is up, not only its outline gone: before either stands there, no outline is on screen too,
  // and a list read once in that moment is empty (CI 51398606071, 23 Dec 2026).
  await expectSettled(page);
}

const part = (page: Page, slot: string) => page.locator(`[data-slot="${slot}"]:visible`);
const rowIn = (scope: Locator, title: string) =>
  scope.locator('[data-slot="task-row"]').filter({ hasText: `${PREFIX}${title}` });
/** Text as read, its joined words' spaces plain. */
const plain = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Whether a line's words are cut: past their box in either direction, or held on one line with an
 * ellipsis they need.
 */
const isCut = (line: Locator) =>
  line.evaluate(
    (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
  );

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, info) => {
  await removeTasksTitled(PREFIX);
  await removeRequestsTitled(PREFIX);
  await removeClientFixture(clientName(info));
  for (const who of Object.keys(PEOPLE) as Person[]) {
    const person = await inviteFixturePerson(emailOf(info, who), PEOPLE[who]);
    await acceptFixtureInvite(person.id, emailOf(info, who), PASSWORD);
    await serviceUpdate(`members?id=eq.${person.id}`, { joined_at: at(-30, "10:00") });
    ids[who] = person.id;
  }
  await removeFreelancersNamed(freelancerName(info));
  ids.ishaan = await rpcAs<string>(owner.email, owner.password, "member_add_freelancer", {
    full_name: freelancerName(info),
    coordinator_id: ids.devika,
  });
  ids.admin = await memberIdOf(admin.email);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: clientName(info),
    admin_id: ids.admin,
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
  ids.client = client.id;
});

test.afterEach(async () => {
  await removeTasksTitled(PREFIX);
  await removeRequestsTitled(PREFIX);
});

test.afterAll(async ({}, info) => {
  await removeClientFixture(clientName(info));
  await removeFreelancersNamed(freelancerName(info));
  for (const who of Object.keys(PEOPLE) as Person[]) await removeFixturePerson(emailOf(info, who));
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("Needs you: a name and its one fact; the client, the place, who and the note are one tap in", async ({
    page,
  }, info) => {
    // Handed in and checked: it waits for the Owner.
    const headshots = await makeTask("headshots at the clinic", [ids.devika], at(3, "18:00"), {
      client_id: ids.client,
      event_date: addISTDays(today, 3),
      event_start_at: at(3, "15:00"),
      event_end_at: at(3, "17:00"),
      location: "Garden Lane, first floor",
    });
    await rpcAs(emailOf(info, "devika"), PASSWORD, "task_submit_done", {
      task_id: headshots,
      note: "All 14 portraits, two looks each.",
    });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: headshots,
      decision: "approved",
    });
    // As time passing would: the shoot was yesterday.
    await serviceUpdate(`tasks?id=eq.${headshots}`, {
      event_date: addISTDays(today, -1),
      event_start_at: at(-1, "15:00"),
      event_end_at: at(-1, "17:00"),
      due_at: at(-1, "17:00"),
    });
    const grade = await makeTask("colour grade the teaser", [ids.farhan], at(3, "18:00"), {
      client_id: ids.client,
    });
    await late(grade, 2);
    // Two people: Gayatri marks it done and has noted it, Devika hasn't, far past the Owner's escalation time.
    const permit = await makeTask("drone permit", [ids.gayatri, ids.devika], at(1, "18:00"), {
      noted: false,
    });
    // A shoot still to come, not noted, its footage due two days after it.
    const sunset = await makeTask("harbour sunset", [ids.farhan], at(3, "18:00"), {
      noted: false,
      event_date: addISTDays(today, 1),
      event_start_at: at(1, "14:00"),
      event_end_at: at(1, "16:00"),
      location: "North Pier",
    });
    await serviceUpdate(`task_assignees?task_id=in.(${permit},${sunset})`, {
      assigned_at: hoursAgo(90),
    });
    await serviceUpdate(`task_assignees?task_id=eq.${permit}&member_id=eq.${ids.gayatri}`, {
      acknowledged_at: hoursAgo(80),
      acknowledged_by: ids.gayatri,
    });
    await rpcAs(emailOf(info, "farhan"), PASSWORD, "task_request_create", {
      title: `${PREFIX}reel about the new lights`,
    });

    await openTasks(page, info);
    const needs = part(page, "tasks-needs-you");
    const alertOf = (row: Locator) => row.locator('[data-slot="approval-waiting"]');
    const factOf = (row: Locator) => row.locator('[data-slot="approval-detail"]');

    /** Whose photo leads the row, as read out beside the name. */
    const whoIn = (row: Locator) => row.locator('[data-slot="approval-title"] .sr-only');

    // To approve: the deadline, and what it asks. Nothing on who checked it, the client or the place.
    const toApprove = rowIn(needs, "headshots at the clinic");
    await expect(factOf(toApprove)).toHaveText(`Due ${dayName(-1)}`);
    await expect(alertOf(toApprove)).toHaveText("To approve");
    await expect(toApprove).not.toContainText(/Admin approved|Garden Lane|Quiet Harbour|pm/);
    await expect(whoIn(toApprove)).toHaveText(`, ${PEOPLE.devika}`);
    await tapAndBack(page, toApprove.getByRole("link"), {
      opens: new RegExp(`/tasks/${headshots}$`),
      shows: async () => {
        const main = page.locator("main");
        await expect(main).toContainText("Admin approved · needs you");
        await expect(main).toContainText("Garden Lane, first floor");
        await expect(main).toContainText(clientName(info));
        await expect(main).toContainText("All 14 portraits, two looks each.");
        await expect(main).toContainText(PEOPLE.devika);
      },
    });

    // Late: how late, in red, in place of the deadline.
    const overdue = rowIn(needs, "colour grade the teaser");
    await expect(alertOf(overdue)).toHaveText(/^\d+ (h|days?) late$/);
    await expect(alertOf(overdue)).toHaveAttribute("data-tone", "danger");
    await expect(factOf(overdue)).toHaveCount(0);
    await tapAndBack(page, overdue.getByRole("link"), {
      opens: new RegExp(`/tasks/${grade}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText(clientName(info));
        await expect(page.locator("main")).toContainText(PEOPLE.farhan);
      },
    });

    // Not noted: the deadline, for how long, and the photo of who hasn't, as on Today; everyone, on the task.
    const quiet = rowIn(needs, "drone permit");
    await expect(factOf(quiet)).toHaveText("Due tomorrow");
    await expect(alertOf(quiet)).toHaveText("Not noted · 3 days");
    await expect(whoIn(quiet)).toHaveText(`, ${PEOPLE.devika}`);
    await tapAndBack(page, quiet.getByRole("link"), {
      opens: new RegExp(`/tasks/${permit}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText(PEOPLE.gayatri);
        await expect(page.locator("main")).toContainText(PEOPLE.devika);
      },
    });

    // A shoot still to come: when it is, and its deadline because that is another day.
    const toCome = rowIn(needs, "harbour sunset");
    await expect(factOf(toCome)).toHaveText(`Tomorrow, 2 pm · due ${dayName(3)}`);
    await expect(alertOf(toCome)).toHaveText("Not noted · 3 days");
    await expect(toCome).not.toContainText("North Pier");

    // The suggestions to decide, one row for all of them.
    const suggested = part(page, "tasks-requests-waiting");
    await expect(suggested).toContainText(/^\d+ suggested tasks?To decide$/);
    await tapAndBack(page, suggested.getByRole("link"), {
      opens: /\/tasks\/requests$/,
      shows: async () => {
        await expect(page.locator("main")).toContainText(`${PREFIX}reel about the new lights`);
      },
    });

    // The heading counts exactly its rows, and no line says again what a row says.
    await expect(needs.locator("h2")).toHaveText(
      `Needs you · ${await needs.locator('[data-slot="tasks-needs-rows"] > li').count()}`,
    );
    await expect(page.locator('[data-slot="tasks-to-approve"]')).toHaveCount(0);
    for (const title of [
      "headshots at the clinic",
      "colour grade the teaser",
      "drone permit",
      "harbour sunset",
    ]) {
      await expect(rowIn(page.locator('[data-slot="tasks-open"]'), title)).toHaveCount(0);
    }
    await expect(page.locator("main")).not.toContainText("₹");
    await expectNoHorizontalScroll(page);
  });

  test("Open tasks by day: when, then the name; the place and the people are one tap in, every filter in All tasks", async ({
    page,
  }, info) => {
    await rpcAs(emailOf(info, "farhan"), PASSWORD, "task_request_create", {
      title: `${PREFIX}reel about the new lights`,
    });
    const film = await makeTask(
      "annual day film with the second camera and the gimbal",
      [ids.devika, ids.farhan],
      at(1, "18:00"),
      {
        client_id: ids.client,
        event_date: today,
        event_start_at: at(0, "23:00"),
        event_end_at: at(0, "23:45"),
        location: "Temple Road",
      },
    );
    await makeTask("photo picks", [ids.gayatri], at(0, "23:59"), { priority: "urgent" });
    // The Owner's own, so its comments count as new for them.
    const captions = await makeTask("captions", [ids.farhan], at(1, "12:00"), { by: "owner" });
    await makeTask("site walk", [ids.devika], at(2, "18:00"), { event_date: addISTDays(today, 2) });
    // Handed in, not checked yet, and its day has gone by since.
    const poster = await makeTask("poster", [ids.gayatri], at(1, "18:00"));
    await rpcAs(emailOf(info, "gayatri"), PASSWORD, "task_submit_done", { task_id: poster });
    await serviceUpdate(`tasks?id=eq.${poster}`, { due_at: at(-1, "18:00") });
    await insertAs(emailOf(info, "farhan"), PASSWORD, "task_comments", {
      task_id: captions,
      body: "Two lines at most?",
    });

    await openTasks(page, info);
    const open = part(page, "tasks-open");
    const dayOf = (label: string) =>
      open.locator('[data-slot="task-day"]').filter({
        has: page.getByRole("heading", { name: label, exact: true }),
      });
    /** Each of my rows on that day, "when name", as read. */
    const linesOn = async (label: string) => {
      const rows = dayOf(label).locator('[data-slot="task-row"]').filter({ hasText: PREFIX });
      return (await rows.locator("a").allInnerTexts()).map((text) =>
        // Who is on it is for a screen reader and the tooltip.
        plain(plain(text).replace(/, (Devika|Farhan|Gayatri) \w+/, "")),
      );
    };
    // It is with its checker, not late: the one line that says its state.
    expect(await linesOn(dayName(-1))).toEqual([`Due 6 pm ${PREFIX}poster Waiting for check`]);
    // A shoot stands on its day at its start, whatever its deadline; the rest on their deadline.
    expect(await linesOn("Today")).toEqual([
      `11 pm ${PREFIX}annual day film with the second camera and the gimbal`,
      `Due 11:59 pm ${PREFIX}photo picks Urgent`,
    ]);
    expect(await linesOn("Tomorrow")).toEqual([
      expect.stringMatching(new RegExp(`^Due 12 pm ${PREFIX}captions 1( 1 new comment)?$`)),
    ]);
    expect(await linesOn(dayName(2))).toEqual([`All day ${PREFIX}site walk`]);
    await expect(open).not.toContainText(/Temple Road|Quiet Harbour|In progress|To do/);

    const shoot = rowIn(open, "annual day film");
    expect(await isCut(shoot.locator('[data-slot="week-row-title"]')), "the name is whole").toBe(
      false,
    );
    await tapAndBack(page, shoot.getByRole("link"), {
      opens: new RegExp(`/tasks/${film}$`),
      shows: async () => {
        const main = page.locator("main");
        await expect(main).toContainText("Temple Road");
        await expect(main).toContainText(clientName(info));
        await expect(main).toContainText(PEOPLE.devika);
        await expect(main).toContainText(PEOPLE.farhan);
      },
    });
    for (const [slot, opens] of [
      ["tasks-see-all", /\/tasks\/all$/],
      ["tasks-requests", /\/tasks\/requests$/],
    ] as const) {
      await tapAndBack(page, part(page, slot).getByRole("link"), {
        opens,
        shows: async () => {
          await expectSettled(page);
        },
      });
    }

    // A laptop: the two parts side by side, the links under Needs you. A phone: one after the other.
    const [needsBox, openBox, moreBox] = await Promise.all(
      ["tasks-needs-you", "tasks-open", "tasks-more"].map((slot) => part(page, slot).boundingBox()),
    );
    if (isPhone(info)) {
      expect(openBox!.y).toBeGreaterThan(needsBox!.y + needsBox!.height);
      expect(moreBox!.y).toBeGreaterThan(openBox!.y + openBox!.height);
    } else {
      expect(Math.abs(openBox!.y - needsBox!.y), "side by side").toBeLessThanOrEqual(1);
      expect(openBox!.x).toBeGreaterThan(needsBox!.x + needsBox!.width);
      expect(moreBox!.y).toBeGreaterThan(needsBox!.y + needsBox!.height);
      expect(Math.abs(moreBox!.x - needsBox!.x)).toBeLessThanOrEqual(1);
    }
    // Every row is a full target.
    for (const box of await Promise.all(
      (await open.locator('[data-slot="task-row"] a').all()).map((link) => link.boundingBox()),
    )) {
      expect(box!.height).toBeGreaterThanOrEqual(isPhone(info) ? 44 : 32);
    }
    await expectNoHorizontalScroll(page);
  });
});

test.describe("an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("every detail stays, each task listed once; on a phone the names are whole", async ({
    page,
  }, info) => {
    const long =
      "resort drone film, the sunrise and the pool, then the long walk to the lighthouse and back before the rain";
    const drone = await makeTask(long, [ids.devika, ids.farhan], at(3, "18:00"), {
      client_id: ids.client,
      event_date: addISTDays(today, 3),
      event_start_at: at(3, "06:00"),
      event_end_at: at(3, "08:30"),
      location: "Sandy Bay",
    });
    const check = await makeTask(
      "poster, second round",
      [ids.gayatri, ids.farhan],
      at(2, "18:00"),
      {
        client_id: ids.client,
        priority: "high",
      },
    );
    // Handing in never waits for a note: Farhan's is still missing.
    await serviceUpdate(`task_assignees?task_id=eq.${check}&member_id=eq.${ids.farhan}`, {
      acknowledged_at: null,
      acknowledged_by: null,
      assigned_at: hoursAgo(26),
    });
    await rpcAs(emailOf(info, "gayatri"), PASSWORD, "task_submit_done", {
      task_id: check,
      note: "Bigger logo, the date in one line.",
    });
    const plan = await makeTask("shot list", [ids.farhan], at(4, "18:00"), {
      client_id: ids.client,
    });
    // A shoot nobody has noted: under Needs you alone.
    const reef = await makeTask(
      "reef dive film",
      [ids.gayatri, ids.devika, ids.farhan],
      at(1, "12:00"),
      {
        noted: false,
        client_id: ids.client,
        event_date: addISTDays(today, 1),
        event_start_at: at(1, "06:00"),
        event_end_at: at(1, "08:00"),
        location: "Sandy Bay",
      },
    );
    await serviceUpdate(`task_assignees?task_id=eq.${reef}`, { assigned_at: hoursAgo(90) });

    await openTasks(page, info);
    const needs = part(page, "tasks-needs-you");
    const open = part(page, "tasks-open");

    // Waiting for their check: a row with every detail, under Needs you and nowhere else.
    const toCheck = rowIn(needs, "poster, second round");
    await expect(rowIn(page.locator("main"), "poster, second round")).toHaveCount(1);
    // Which one is High, and whose note is still missing, are said here as on every row.
    await expect(toCheck.locator('[data-slot="badge"]')).toHaveText(["High", "Waiting for check"]);
    await expect(toCheck.locator('[data-slot="task-row-note"]')).toHaveText(
      `${PEOPLE.farhan} hasn't noted it · 26 h`,
    );
    const client = clientName(info).replace(/[()]/g, "\\$&");
    expect(plain(await toCheck.locator('[data-slot="task-row-meta"]').innerText())).toMatch(
      new RegExp(`^Due \\w{3} \\d{1,2} \\w{3}, 6 pm · ${PEOPLE.gayatri} · ${client}$`),
    );
    await expect(page.locator('[data-slot="tasks-to-approve"]')).toHaveCount(0);
    await tapAndBack(page, toCheck.getByRole("link"), {
      opens: new RegExp(`/tasks/${check}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Bigger logo, the date in one line.");
      },
    });

    // The shoot that needs them stands once, so it names everyone on it, as Upcoming does, and its client.
    const unnoted = rowIn(needs, "reef dive film");
    await expect(rowIn(page.locator("main"), "reef dive film")).toHaveCount(1);
    expect(plain(await unnoted.locator('[data-slot="task-row-meta"]').innerText())).toMatch(
      new RegExp(
        `^Tomorrow · 6 – 8 am · due 12 pm · Sandy Bay · Gayatri, (Devika|Farhan) \\+1 · ${client}$`,
      ),
    );

    // An upcoming shoot: when, where and who, and its state.
    const shoot = rowIn(part(page, "tasks-upcoming"), "resort drone film");
    await expect(shoot.locator('[data-slot="task-row-meta"]')).toContainText("Sandy Bay");
    await expect(shoot.locator('[data-slot="task-row-meta"]')).toContainText("Devika");
    await expect(shoot.locator('[data-slot="badge"]')).toHaveCount(1);
    await expect(rowIn(open, "resort drone film")).toHaveCount(0);
    await tapAndBack(page, shoot.getByRole("link"), {
      opens: new RegExp(`/tasks/${drone}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText(long);
      },
    });
    const listed = rowIn(open, "shot list");
    await expect(listed.locator('[data-slot="task-row-meta"]')).toContainText(PEOPLE.farhan);
    await tapAndBack(page, listed.getByRole("link"), {
      opens: new RegExp(`/tasks/${plan}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText(clientName(info));
      },
    });

    // The names: whole on a phone (the owner: "let the admin see the full … task name on the
    // phone"), one line on a laptop, where the row's own width shows most of them.
    const name = shoot.locator('[data-slot="task-row-title"]');
    await expect(name).toHaveText(`${PREFIX}${long}`);
    const lines = await name.evaluate((el) =>
      Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
    );
    if (isPhone(info)) {
      expect(lines, "a long name takes the lines it needs").toBeGreaterThan(1);
      for (const line of [
        ...(await page.locator('main [data-slot="task-row-title"]').all()),
        ...(await page.locator('main [data-slot="task-row-meta"]').all()),
      ]) {
        expect(await isCut(line), plain(await line.innerText())).toBe(false);
      }
    } else {
      expect(lines).toBe(1);
    }
    await expect(page.locator("main")).not.toContainText("₹");
    await expectNoHorizontalScroll(page);
  });
});

test.describe("the Crew", () => {
  test("everything they need on the row, nothing cut; This week says only what the list doesn't", async ({
    page,
  }, info) => {
    const brief =
      "Two cameras, one on the gimbal.\nCover the speech in full, the family photo and the cake, then six vertical clips of fifteen seconds for the stories. Bring the lapel mics and the spare batteries. Ask before you film anyone at the clinic, and send the first cut tonight. The files go in the usual folder, named by scene.";
    const film = await makeTask(
      "annual day film with the second camera, and the family photo before the cake is cut",
      [ids.devika, ids.farhan],
      at(2, "18:00"),
      {
        client_id: ids.client,
        description: brief,
        event_date: addISTDays(today, 2),
        event_start_at: at(2, "16:00"),
        event_end_at: at(2, "18:00"),
        location: "Garden Lane, first floor, past the reception",
      },
    );
    const teaser = await makeTask("teaser", [ids.devika], at(3, "18:00"), {
      client_id: ids.client,
      description: "Vertical, captions on, logo in the last 2 s.",
    });
    await rpcAs(emailOf(info, "devika"), PASSWORD, "task_submit_done", { task_id: teaser });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: teaser,
      decision: "rejected",
      reason: "The logo comes too early",
    });
    await makeTask("captions", [ids.devika], at(4, "12:00"), { description: "Two lines at most." });
    // Her freelancer's shoot, which she is not on herself.
    await makeTask("pier interview", [ids.ishaan, ids.gayatri], at(1, "18:00"), {
      event_date: addISTDays(today, 1),
      event_start_at: at(1, "16:00"),
      event_end_at: at(1, "18:00"),
      location: "North Pier",
    });
    // A day off in five days: the one thing the list can't say.
    const offDay = addISTDays(today, 5);
    await serviceInsert("leave_requests", {
      member_id: ids.devika,
      type: "leave",
      state: "approved",
      start_date: offDay,
      end_date: offDay,
      source: "form",
      decided_at: systemClock().toISOString(),
      decided_by: await memberIdOf(owner.email),
    });

    // A new joiner's first sign-in lands on the welcome screen; Tasks is one tap from there.
    await signIn(page, emailOf(info, "devika"), PASSWORD);
    await openTasks(page, info);
    const shoot = rowIn(part(page, "tasks-upcoming"), "annual day film");
    // When, where and for whom; then who is with her and what to hand in, two lines of it.
    expect(plain(await shoot.locator('[data-slot="task-row-meta"]').innerText())).toBe(
      `${dayName(2)} · 4 – 6 pm · Garden Lane, first floor, past the reception · ${clientName(info)}`,
    );
    const note = shoot.locator('[data-slot="task-row-note"]');
    await expect(note).toContainText("With Farhan · Two cameras, one on the gimbal. Cover");
    expect(
      await note.evaluate((el) =>
        Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
      ),
    ).toBeLessThanOrEqual(2);
    await tapAndBack(page, shoot.getByRole("link"), {
      opens: new RegExp(`/tasks/${film}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("named by scene.");
        await expect(page.locator("main")).toContainText(PEOPLE.farhan);
      },
    });

    // Her freelancer's: who marks it done, whose it is, and who else is on it.
    const theirs = rowIn(part(page, "tasks-upcoming"), "pier interview");
    expect(plain(await theirs.locator('[data-slot="task-row-meta"]').innerText())).toBe(
      `Tomorrow · 4 – 6 pm · North Pier · ${freelancerName(info)} (freelancer)`,
    );
    await expect(theirs.locator('[data-slot="task-row-note"]')).toHaveText(
      `For ${freelancerName(info)} · With Gayatri`,
    );

    // Sent back: the group's heading says so, and the row doesn't say it again.
    const back = rowIn(part(page, "tasks-group-changes_requested"), "teaser");
    await expect(back.locator('[data-slot="badge"]')).toHaveCount(0);
    await expect(back.locator('[data-slot="task-row-note"]')).toHaveText(
      "Vertical, captions on, logo in the last 2 s.",
    );
    await tapAndBack(page, back.getByRole("link"), {
      opens: new RegExp(`/tasks/${teaser}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("The logo comes too early");
      },
    });
    // Alone on it: nobody is named.
    await expect(
      rowIn(part(page, "tasks-group-upcoming"), "captions").locator('[data-slot="task-row-note"]'),
    ).toHaveText("Two lines at most.");

    // No name, time, place or client is cut, at any width.
    for (const line of [
      ...(await page.locator('main [data-slot="task-row-title"]').all()),
      ...(await page.locator('main [data-slot="task-row-meta"]').all()),
    ]) {
      expect(await isCut(line), plain(await line.innerText())).toBe(false);
    }

    // This week, on a laptop beside the list: her leave, and none of the tasks the list has (with
    // neither a holiday nor leave, its one quiet line: `today-calm.spec.ts`).
    const week = page.locator('[data-slot="day-week"]');
    if (isPhone(info)) await expect(week).toBeHidden();
    else {
      await expect(week).toBeVisible();
      await expect(week).toContainText("You're on leave");
      await expect(week).not.toContainText(PREFIX);
    }
    await expect(page.locator("main")).not.toContainText("₹");
    await expectNoHorizontalScroll(page);
  });

  test("the list and the week beside it keep their places as they load, with or without anything in the week", async ({
    page,
  }, info) => {
    await makeTask("captions", [ids.farhan], at(4, "12:00"), { description: "Two lines at most." });
    const offDay = addISTDays(today, 5);
    const boxOf = async (slot: string) => {
      const box = await page.locator(`[data-slot="${slot}"]:visible`).boundingBox();
      expect(box, `${slot} is on the page`).not.toBeNull();
      return box!;
    };
    type Box = Awaited<ReturnType<typeof boxOf>>;
    const expectStill = (what: string, from: Box, to: Box, sides: (keyof Box)[]) => {
      for (const side of sides) {
        expect(
          Math.abs(to[side] - from[side]),
          `${what}, ${side}: ${from[side]} then ${to[side]}`,
        ).toBeLessThanOrEqual(1);
      }
    };
    const week = page.locator('[data-slot="day-week"]:visible');
    await signIn(page, emailOf(info, "farhan"), PASSWORD);
    for (const withLeave of [false, true]) {
      if (withLeave) {
        await serviceInsert("leave_requests", {
          member_id: ids.farhan,
          type: "leave",
          state: "approved",
          start_date: offDay,
          end_date: offDay,
          source: "form",
          decided_at: systemClock().toISOString(),
          decided_by: await memberIdOf(owner.email),
        });
      }
      const session = await ownSession(page, emailOf(info, "farhan"), PASSWORD);
      const held = await holdReads("/rest/v1/tasks", session);
      try {
        await page.goto("/tasks", { waitUntil: "commit" });
        const loading = page.locator('[data-slot="loading-tasks"]');
        await expect(loading).toBeVisible();
        await expect.poll(() => held.caught()).toBe(true);
        // A phone has only the list, loading and loaded.
        await expect(week).toHaveCount(isPhone(info) ? 0 : 1);
        const skeleton = await boxOf("loading-tasks");
        const line = isPhone(info) ? null : await boxOf("loading-this-week");
        held.release();
        await expect(loading).toHaveCount(0);
        await expectSettled(page);
        await hydrated(page);
        expectStill("the list", skeleton, await boxOf("tasks-mine"), ["x", "y", "width"]);
        await expect(week).toHaveCount(isPhone(info) ? 0 : 1);
        if (line) {
          // Most weeks have nothing the list doesn't: the quiet line the outline drew, as tall.
          expectStill("this week", line, await boxOf("tasks-week"), [
            "x",
            "y",
            "width",
            ...(withLeave ? [] : (["height"] as const)),
          ]);
          await expect(week).toContainText(
            withLeave ? "You're on leave" : "Nothing else this week.",
          );
        }
      } finally {
        held.release();
      }
    }
  });
});

test.describe("New task's people list", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("Free is said once, by its heading; first names, the full name on hover and in the search", async ({
    page,
  }, info) => {
    const day = addISTDays(today, 4);
    await makeTask("harbour shoot", [ids.devika], at(4, "20:00"), {
      event_date: day,
      event_start_at: at(4, "14:00"),
      event_end_at: at(4, "16:00"),
    });
    await makeTask("early call", [ids.farhan], at(4, "20:00"), {
      by: "owner",
      type: "Meeting",
      event_date: day,
      event_start_at: at(4, "10:00"),
      event_end_at: at(4, "11:00"),
    });

    await openTasks(page, info);
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, dialog, "Shoot / Site Visit");
    const fields = dialog.locator('[data-slot="task-fields"]');
    await fields.getByLabel("When", { exact: true }).fill(day);
    await fields.getByLabel("From", { exact: true }).fill("15:00");
    await fields.getByLabel("To", { exact: true }).fill("17:00");
    const picker = await openPeoplePicker(page, dialog);
    await expect(picker.locator('[data-slot="picker-list"]')).not.toHaveAttribute(
      "aria-busy",
      "true",
    );
    const free = picker.locator('[data-slot="picker-free"]');
    const busy = picker.locator('[data-slot="picker-busy"]');
    const nameOf = (row: Locator) => row.locator('[data-slot="picker-name"]');

    // Free: the heading, and never a person's line or chip.
    await expect(free.getByRole("heading")).toContainText("Free then");
    await expect(free.locator('[data-slot="picker-row"]').first()).toBeVisible();
    await expect(
      free
        .locator('[data-slot="picker-line"], [data-slot="picker-chip"]')
        .filter({ hasText: /\bfree\b/i }),
    ).toHaveCount(0);
    // A person with nothing that day is the name alone; who has something else says it, once.
    const gayatri = pickerRow(free, PEOPLE.gayatri);
    await expect(nameOf(gayatri)).toHaveText("Gayatri");
    await expect(nameOf(gayatri)).toHaveAttribute("title", PEOPLE.gayatri);
    await expect(gayatri.locator('[data-slot="picker-line"]')).toHaveCount(0);
    await expect(pickerRow(free, PEOPLE.farhan).locator('[data-slot="picker-line"]')).toHaveText([
      "Meeting 10 – 11 am · booked by you",
    ]);
    // A clash: what, when and who booked it, the person who booked it by the list's own name.
    const booker = await nameOf(pickerRow(picker, "Local Admin")).innerText();
    const devika = pickerRow(busy, PEOPLE.devika);
    await expect(nameOf(devika)).toHaveText("Devika");
    await expect(devika.locator('[data-slot="picker-line"]')).toHaveText([
      `Shoot / Site Visit 2 – 4 pm · booked by ${booker}`,
    ]);
    await expect(devika.locator('[data-slot="picker-chip"]')).toHaveText("Clashes");
    // Every row a full target, and nothing cut.
    for (const row of await picker.locator('[data-slot="picker-row"] label').all()) {
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    // The search finds the last name too.
    await picker.getByLabel("Find a person").fill("Nambiar");
    await expect(picker.locator('[data-slot="picker-row"]')).toHaveCount(1);
    await expect(nameOf(picker.locator('[data-slot="picker-row"]'))).toHaveText("Gayatri");
    await picker.getByLabel("Find a person").fill("");
    await closePeoplePicker(page);
    // The list follows the time she picks: later, Devika is free, her shoot said as it is.
    await fields.getByLabel("From", { exact: true }).fill("17:00");
    await fields.getByLabel("To", { exact: true }).fill("18:00");
    const later = await openPeoplePicker(page, dialog);
    await expect(
      pickerRow(later.locator('[data-slot="picker-free"]'), PEOPLE.devika).locator(
        '[data-slot="picker-line"]',
      ),
    ).toHaveText([`Shoot / Site Visit 2 – 4 pm · booked by ${booker}`]);
    await expectNoHorizontalScroll(page);
  });
});

test.describe("very large text on a phone", () => {
  for (const role of ["owner", "admin", "staff"] as const) {
    test(`${role}: no name, time or fact is cut off or broken into letters at 200 %`, async ({
      page,
    }, info) => {
      test.skip(!isPhone(info), "a phone's large text");
      await makeTask("new range shoot at the lakeside hall", [ids.gayatri], at(2, "18:00"), {
        client_id: ids.client,
        description: "Twelve dish photos and one reel of the latte art.",
        event_date: addISTDays(today, 2),
        event_start_at: at(2, "11:00"),
        event_end_at: at(2, "13:00"),
        location: "Temple Road",
      });
      const grade = await makeTask(
        "colour grade the lakeside teaser",
        [ids.gayatri],
        at(3, "18:00"),
        {
          client_id: ids.client,
          priority: "high",
        },
      );
      await late(grade, 2);
      await makeTask("headshots, the last round", [ids.gayatri], at(1, "12:00"));
      if (role === "staff") await signIn(page, emailOf(info, "gayatri"), PASSWORD);
      else await signIn(page, USERS[role].email, USERS[role].password);
      await openTasks(page, info);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await expectNoHorizontalScroll(page);
      const words = page
        .locator(
          [
            '[data-slot="approval-title"]',
            '[data-slot="approval-detail"]',
            '[data-slot="approval-waiting"]',
            '[data-slot="week-row-title"]',
            '[data-slot="week-row-when"]',
            '[data-slot="task-row-title"]',
            '[data-slot="task-row-meta"]',
            '[data-slot="task-row-note"]',
          ]
            .map((slot) => `main ${slot}`)
            .join(", "),
        )
        .locator("visible=true");
      // Installed, the page's own launch can still be putting the rows in.
      await expect.poll(() => words.count(), "there are rows to check").toBeGreaterThan(5);
      const wrong = await words.evaluateAll((els) =>
        els.flatMap((el) => {
          const box = el.getBoundingClientRect();
          const card = (el.closest("ul") ?? el).getBoundingClientRect();
          // The words people see: what is only read out is a hidden box, as wide as its text.
          const seen: Text[] = [];
          const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          while (texts.nextNode()) {
            const node = texts.currentNode as Text;
            if (!node.parentElement?.closest(".sr-only")) seen.push(node);
          }
          const text = seen
            .map((node) => node.data)
            .join("")
            .trim();
          const right = Math.max(
            ...seen.flatMap((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return [...range.getClientRects()].map((rect) => rect.right);
            }),
          );
          const lines = box.height / parseFloat(getComputedStyle(el).lineHeight);
          return [
            right > card.right + 1 ? "runs past its card" : "",
            text.length > 6 && text.length / lines < 3 ? "broken into letters" : "",
          ]
            .filter(Boolean)
            .map((problem) => `"${text.slice(0, 40)}" ${problem}`);
        }),
      );
      expect(wrong).toEqual([]);
    });
  }
});
