// Page inventory: the rows both builds are read with, in a studio of its own (`studio.mjs`). Every
// state a page has something to say about, made through the app's own functions as that studio's Owner,
// Admin and Crew member (so alerts, history and rules are the real ones), and a few times and dates
// written afterwards as the service role, as time passing would. **Local stack only.**

import { makeDays } from "./days.mjs";
import { makeFiles } from "./files.mjs";
import { clockOf, istAt, istDay } from "./stack.mjs";
import { makePast } from "./studio.mjs";

/** @typedef {import("./stack.mjs").Person} Person */
/** @typedef {import("./stack.mjs").Row} Row */
/** @typedef {import("./studio.mjs").Studio} Studio */

const DAY_MS = 86_400_000;

/**
 * Makes the rows and adds to the studio's `ids` which record is which, for the route list
 * (`routes.mjs`).
 * @param {Studio} studio
 * @param {{ log?: (line: string) => void }} [options]
 */
export async function makeRows(studio, { log = () => {} } = {}) {
  const { db, orgId, ids } = studio;
  const { owner, admin, staff } = studio.people;
  const today = istDay();
  const { iso, clock } = clockOf(today);
  /** A state this build has no way to: said, and the rows go on without it. */
  const missed = (/** @type {string} */ what) => (/** @type {Error} */ error) => {
    log(`no ${what}: ${error.message.slice(0, 160)}`);
    return null;
  };
  const typeId = async (/** @type {string} */ name) => {
    const [row] = await db.select(
      `task_types?org_id=eq.${orgId}&name=eq.${encodeURIComponent(name)}&select=id`,
    );
    return String(row?.id);
  };
  const normal = await typeId("Normal");
  const shoot = await typeId("Shoot / Site Visit");
  const meeting = await typeId("Meeting");
  await makePast(studio);
  // The working hours are on, so late starts, early leaving and "free now" have something to say.
  // They began five hours ago and end in three, whenever the rows are made: both builds are read
  // well inside them.
  await db.update(`org_settings?org_id=eq.${orgId}`, {
    working_hours_on: true,
    work_start_time: clock(-300),
    work_end_time: clock(180),
  });

  // ── Clients: one in each state, run by the Admin ─────────────────────────────────────────────────
  const client = async (
    /** @type {string} */ key,
    /** @type {string} */ name,
    /** @type {Row} */ more = {},
  ) => {
    const row = await db.insert("clients", { org_id: orgId, name, admin_id: ids.admin, ...more });
    ids[key] = String(row.id);
    return ids[key];
  };
  await client("client", "Lantern House", {
    legal_name: "Lantern House Private Limited",
    gstin: "29ABCDE1234F1Z5",
    address: "12, Falnir Main Road",
    city: "Mangaluru",
    phone: "08242400011",
    email: "hello@lantern.example",
    website: "https://lantern.example",
    drive_url: "https://drive.google.com/drive/folders/inventory-lantern",
    requirements: "Ten reels a month and a launch film.",
    notes: "Prefers a call before a visit.",
  });
  await client("clientQuiet", "Quiet Orchard");
  await client("clientDraft", "Draftwood Studio");
  await client("clientPaused", "Paused Pottery");
  await client("clientClosed", "Closed Carousel");
  // One the Owner runs: there the Owner has the buttons an Admin has on theirs.
  await client("clientOwn", "Olive Courtyard", { admin_id: ids.owner });
  // A very long name, and work that is all finished: nothing runs there now.
  await client(
    "clientLong",
    "Seven Lamps Coastal Handlooms, Handicrafts and Home Furnishings Cooperative Society",
  );
  const active = ["client", "clientQuiet", "clientPaused", "clientClosed", "clientOwn"];
  for (const key of [...active, "clientLong"]) {
    await db.rpc(owner, "client_activate", { client_id: ids[key] });
  }
  await db.rpc(owner, "client_pause", { client_id: ids.clientPaused });
  await db.rpc(owner, "client_close", {
    client_id: ids.clientClosed,
    reason: "The contract ended",
  });
  const contact = await db.insert("client_contacts", {
    org_id: orgId,
    client_id: ids.client,
    name: "Lavanya Bhandary",
    designation: "Marketing Manager",
    email: "lavanya@lantern.example",
    phone: "9844000001",
    is_primary: true,
  });
  ids.contact = String(contact.id);
  await db.insert("client_contacts", {
    org_id: orgId,
    client_id: ids.client,
    name: "Girish Nayak",
    designation: "Accounts",
    phone: "9844000002",
    is_primary: false,
  });
  await db.update(`client_brand?client_id=eq.${ids.client}`, {
    colors: [{ name: "Lamp", hex: "#C0392B" }],
    fonts: [{ family: "Poppins", usage: "Headings" }],
    tone_of_voice: "Warm and local.",
    brand_notes: "Logo on a light background.",
  });
  log("clients");

  // ── Client work ──────────────────────────────────────────────────────────────────────────────────
  // Names no control of the app has, so a stage never reads like a button.
  const steps = ["Footage in", "Rough pass", "Grade pass"];
  await db.insert("stage_presets", {
    org_id: orgId,
    name: "Reel path",
    stages: steps,
    created_by: ids.admin,
  });
  const project = async (
    /** @type {string} */ key,
    /** @type {Row} */ args,
    /** @type {typeof admin} */ by = admin,
  ) => {
    ids[key] = String(
      await db.rpc(by, "project_create_grouped", {
        client_id: ids.client,
        stage_groups: [{ label: "Reel path", stages: steps }],
        ...args,
      }),
    );
    return ids[key];
  };
  const plainItem = (/** @type {string} */ title) => ({ title, stage_groups: null });
  await project("project", {
    name: "Monthly lantern reels",
    recurrence: "monthly",
    description: "Ten reels, three stages each.",
    deliverables: [
      ...[
        "Lamp reel one",
        "Lamp reel two",
        "Lamp reel three",
        "Lamp reel four",
        "Lamp reel five",
      ].map(plainItem),
      ...["Lamp reel six", "Lamp reel seven", "Lamp reel eight"].map(plainItem),
      {
        title: "Festival poster",
        stage_groups: [{ label: "Poster path", stages: ["First layout", "Print file"] }],
      },
    ],
  });
  await project("projectOnce", {
    name: "Launch film",
    recurrence: "one_time",
    delivery_date: istDay(12),
    deliverables: [plainItem("Launch film master")],
  });
  await project("projectHeld", {
    name: "Festive campaign",
    recurrence: "monthly",
    deliverables: [plainItem("Festive teaser")],
  });
  await project("projectDone", {
    name: "Opening day edit",
    recurrence: "one_time",
    delivery_date: istDay(3),
    deliverables: [plainItem("Opening day cut")],
  });
  await project("projectLong", {
    client_id: ids.clientLong,
    name: "Handloom week",
    recurrence: "one_time",
    delivery_date: istDay(4),
    deliverables: [plainItem("Handloom week film")],
  });
  await project("projectCancelled", {
    name: "Rainy season series",
    recurrence: "one_time",
    delivery_date: istDay(20),
    deliverables: [plainItem("Rainy season cut")],
  });
  await project(
    "projectOwn",
    {
      client_id: ids.clientOwn,
      name: "Courtyard stories",
      recurrence: "monthly",
      deliverables: [
        "Olive story one",
        "Olive story two",
        "Olive story three",
        "Olive story four",
        "Olive story five",
      ].map(plainItem),
    },
    owner,
  );
  const itemsOf = async (/** @type {string | undefined} */ projectId) =>
    /** @type {{ id: string, title: string, cycle_id: string }[]} */ (
      await db.select(
        `project_items?project_id=eq.${projectId}&select=id,title,cycle_id&order=position`,
      )
    );
  const items = new Map((await itemsOf(ids.project)).map((item) => [item.title, item]));
  const itemId = (/** @type {string} */ title) => {
    const item = items.get(title);
    if (!item) throw new Error(`page inventory: no deliverable ${title}`);
    return item.id;
  };
  ids.cycle = items.values().next().value?.cycle_id ?? "";
  const tick = async (
    /** @type {string} */ id,
    /** @type {number} */ count,
    /** @type {typeof admin} */ by = admin,
  ) => {
    const stages = await db.select(
      `project_item_stage_list?item_id=eq.${id}&archived_at=is.null&select=id&order=position`,
    );
    for (const stage of stages.slice(0, count)) {
      await db.rpc(by, "item_stage_tick", { stage_id: stage.id, done: true });
    }
  };
  await tick(itemId("Lamp reel one"), 3);
  await db.rpc(admin, "item_mark_done", { item_id: itemId("Lamp reel one") });
  await tick(itemId("Lamp reel two"), 3); // every stage ticked, not marked done
  await tick(itemId("Lamp reel three"), 1);
  await db.rpc(admin, "item_cancel", {
    item_id: itemId("Lamp reel eight"),
    reason: "The client dropped it",
  });
  // Marked done and sent back by the Owner.
  await tick(itemId("Lamp reel seven"), 3);
  await db.rpc(admin, "item_mark_done", { item_id: itemId("Lamp reel seven") });
  await db
    .rpc(owner, "item_reopen", {
      item_id: itemId("Lamp reel seven"),
      reason: "The logo is the old one",
    })
    .catch(missed("deliverable sent back"));
  // A deliverable waits at its stage from the day it was made (or its month began): these were made
  // five weeks ago, or nothing would ever be stuck.
  const long = istAt(istDay(-35), "10:00");
  for (const id of [ids.project, ids.projectOwn, ids.projectHeld]) {
    await db.update(`project_items?project_id=eq.${id}`, { created_at: long });
  }
  // Late, today, soon and past any end of this week, never tomorrow: All deliverables stand under "This
  // week" and "Later", and on a Sunday tomorrow is later. Five to eight have no date ("needs a date").
  const planned = /** @type {const} */ ([
    ["Lamp reel two", -2],
    ["Lamp reel three", 0],
    ["Lamp reel four", 2],
    ["Festival poster", 8],
  ]);
  for (const [title, days] of planned) {
    await db.update(`project_items?id=eq.${itemId(title)}`, { planned_date: istDay(days) });
  }
  const [once] = await itemsOf(ids.projectOnce);
  if (once) {
    await tick(once.id, 2);
    await db.update(`project_items?id=eq.${once.id}`, { planned_date: istDay(3) });
  }
  for (const finished of [ids.projectDone, ids.projectLong]) {
    const [done] = await itemsOf(finished);
    if (!done) continue;
    await tick(done.id, 3);
    await db.rpc(admin, "item_mark_done", { item_id: done.id });
    await db.rpc(admin, "project_complete", { project_id: finished });
  }
  // The Owner's own client: one done, one ready, one begun and late, one sent back, one untouched.
  const [ownDone, ownReady, ownLate, ownBack] = await itemsOf(ids.projectOwn);
  if (ownDone && ownReady && ownLate && ownBack) {
    await tick(ownDone.id, 3, owner);
    await db.rpc(owner, "item_mark_done", { item_id: ownDone.id });
    await tick(ownReady.id, 3, owner);
    await tick(ownLate.id, 1, owner);
    await db.update(`project_items?id=eq.${ownLate.id}`, { planned_date: istDay(-1) });
    await tick(ownBack.id, 3, owner);
    await db.rpc(owner, "item_mark_done", { item_id: ownBack.id });
    await db.rpc(owner, "item_reopen", { item_id: ownBack.id, reason: "One word is misspelt" });
  }
  // Last month, priced, so it can be closed; one deliverable was left in it.
  const lastMonthEnd = new Date(Date.parse(`${today.slice(0, 8)}01`) - DAY_MS)
    .toISOString()
    .slice(0, 10);
  const lastCycle = await db.insert("project_cycles", {
    org_id: orgId,
    project_id: ids.projectHeld,
    period_start: `${lastMonthEnd.slice(0, 8)}01`,
    period_end: lastMonthEnd,
    label: new Intl.DateTimeFormat("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(lastMonthEnd)),
    generated_by: "schedule",
  });
  await db.insert("project_items", {
    org_id: orgId,
    project_id: ids.projectHeld,
    cycle_id: lastCycle.id,
    origin_cycle_id: lastCycle.id,
    title: "Teaser left over",
    position: "a0",
  });
  await db.rpc(owner, "billing_set_cycle_amount", { cycle_id: lastCycle.id, amount: 15000 });
  await db.rpc(admin, "project_hold", {
    project_id: ids.projectHeld,
    reason: "Waiting for the new logo",
  });
  await db.rpc(admin, "project_cancel", {
    project_id: ids.projectCancelled,
    reason: "Moved to next year",
  });
  ids.deliverable = itemId("Lamp reel three");
  ids.deliverableDone = itemId("Lamp reel one");
  // Money, the Owner's alone.
  await db.rpc(owner, "billing_set_project", {
    project_id: ids.project,
    amount: 60000,
    set_amount: true,
    category: null,
  });
  await db.rpc(owner, "billing_set_project", {
    project_id: ids.projectOnce,
    amount: 45000,
    set_amount: true,
    category: null,
  });
  await db.rpc(owner, "advance_record", {
    project_id: ids.projectOnce,
    amount: 15000,
    received_on: today,
    note: "On signing",
  });
  await db.rpc(admin, "item_add", { cycle_id: ids.cycle, title: "Extra lamp poster" });
  await db.insertAs(admin, "project_templates", {
    name: "Reel month",
    recurrence: "monthly",
    stage_groups: [{ label: "Reel path", stages: steps }],
    deliverables: [1, 2, 3].map((n) => ({ title: `Reel ${n}`, stage_groups: null })),
  });
  log("client work");

  // ── Tasks: one in each state ─────────────────────────────────────────────────────────────────────
  // Each due at a minute of its own: the app puts two of the same minute in any order, and a list that
  // folds would then show another one of them on the next database.
  const made = { today: 0, other: 0 };
  const dueOn = (/** @type {number} */ day) => {
    const nth = (made[day === 0 ? "today" : "other"] += 1);
    const minutes = day === 0 ? 23 * 60 + 58 - nth : 17 * 60 + nth;
    const two = (/** @type {number} */ part) => String(part).padStart(2, "0");
    return istAt(istDay(day), `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`);
  };
  const task = async (
    /** @type {string} */ key,
    /** @type {string} */ title,
    /** @type {{ by?: Person, day?: number, people?: (string | undefined)[], approver?: string | null | undefined, stages?: string[], more?: Row }} */ {
      by = admin,
      day = 2,
      people = [ids.staff],
      approver = ids.admin,
      stages = steps,
      more = {},
    } = {},
  ) => {
    ids[key] = String(
      await db.rpc(by, "task_create", {
        title,
        description: null,
        task_type_id: normal,
        client_id: null,
        priority: "medium",
        due_at: dueOn(Math.max(day, 1)),
        assignee_ids: people,
        primary_owner_id: people[0],
        approving_admin_id: approver,
        stages,
        ...more,
      }),
    );
    // Into today or the past, as time passing would (making a task already late is refused).
    if (day < 1) {
      await db.rpc(by, "task_update_assignment", {
        task_id: ids[key],
        changes: { due_at: dueOn(day) },
      });
    }
    return ids[key];
  };
  const note = (/** @type {string | undefined} */ id, /** @type {Person} */ who = staff) =>
    db.rpc(who, "task_acknowledge", { task_id: id });
  const start = async (/** @type {string | undefined} */ id) => {
    await note(id);
    await db.rpc(staff, "task_start", { task_id: id });
  };
  const handIn = async (/** @type {string | undefined} */ id) => {
    await start(id);
    await db.rpc(staff, "task_submit_done", { task_id: id, note: "Ready for a look." });
  };
  const forClient = { client_id: ids.client };
  await task("taskNew", "Cut the lamp teaser", {
    more: { ...forClient, description: "Thirty seconds, the logo at the end.", priority: "high" },
  });
  await task("taskStarted", "Colour the lamp reel", { day: 3, more: forClient });
  await start(ids.taskStarted);
  const [firstStage] = await db.select(
    `task_stages?task_id=eq.${ids.taskStarted}&select=id&order=position&limit=1`,
  );
  if (firstStage) {
    await db.update(`task_stages?id=eq.${firstStage.id}`, {
      done_at: iso(-30),
      done_by: ids.staff,
    });
  }
  await task("taskLate", "Subtitle the lamp reel", { day: -2, more: forClient });
  await start(ids.taskLate);
  await task("taskToday", "Export the lamp reel", { day: 0 });
  await start(ids.taskToday);
  // Due today, so it is among the first lines of the Owner's week while an Admin has to check it.
  await task("taskHandedIn", "Trim the lamp intro", { day: 0, more: { priority: "high" } });
  await handIn(ids.taskHandedIn);
  await task("taskChecked", "Mix the lamp sound", { day: 1 });
  await handIn(ids.taskChecked);
  await db.rpc(admin, "task_review", { task_id: ids.taskChecked, decision: "approved" });
  await task("taskOwnerOnly", "Design the lamp card", {
    by: owner,
    day: 1,
    approver: null,
    stages: [],
  });
  await handIn(ids.taskOwnerOnly);
  await task("taskSentBack", "Retouch the lamp photos", { day: 1 });
  await handIn(ids.taskSentBack);
  await db.rpc(admin, "task_review", {
    task_id: ids.taskSentBack,
    decision: "rejected",
    reason: "The third photo is too dark",
  });
  await task("taskDone", "Archive the lamp rushes", { day: 1 });
  await handIn(ids.taskDone);
  await db.rpc(admin, "task_review", { task_id: ids.taskDone, decision: "approved" });
  await db.rpc(owner, "task_review", { task_id: ids.taskDone, decision: "approved" });
  await task("taskCancelled", "Rent a second lamp", { day: 4 });
  await db.rpc(admin, "task_cancel", { task_id: ids.taskCancelled, reason: "Not needed any more" });
  await task("taskHeld", "Record the lamp voice", { day: 2 });
  await note(ids.taskHeld);
  await db.rpc(admin, "task_hold", { task_id: ids.taskHeld, reason: "Waiting for the script" });
  await task("taskTwoPeople", "Pack the lamp props", { day: 2, people: [ids.staff, ids.helper] });
  await note(ids.taskTwoPeople);
  // Events: one that runs, some later today, one tomorrow. A shoot's deadline is a day after it.
  const event = (
    /** @type {number} */ day,
    /** @type {string} */ from,
    /** @type {string} */ to,
    /** @type {string} */ where,
  ) => ({
    event_date: istDay(day),
    event_start_at: from,
    event_end_at: to,
    location: where,
    due_at: dueOn(Math.max(day, 1)),
  });
  const running = /** @type {const} */ ([iso(-40), iso(150)]);
  // It ends after the working day, which ends at 23:50 at the latest.
  const later = /** @type {const} */ ([iso(160, "23:20"), iso(220, "23:55")]);
  await task("taskShoot", "Lamp product shoot", {
    people: [ids.staff, ids.unreachable],
    stages: [],
    more: { task_type_id: shoot, ...forClient, ...event(0, ...later, "Studio B") },
  });
  await note(ids.taskShoot);
  await task("taskMeeting", "Lamp client meeting", {
    people: [ids.halfDay],
    stages: [],
    more: { task_type_id: meeting, ...event(0, ...running, "Lantern office") },
  });
  await task("taskVisit", "Lamp site visit", {
    people: [ids.staff],
    stages: [],
    more: {
      task_type_id: shoot,
      ...event(1, istAt(istDay(1), "11:00"), istAt(istDay(1), "13:00"), "Falnir showroom"),
    },
  });
  // A full day for the team: more people booked than a first screen lists, the Owner among them.
  for (const [key, title, by, person, hours] of /** @type {const} */ ([
    ["taskOwnerBooked", "Lamp budget meeting", admin, ids.owner, later],
    ["taskCrewBooked", "Lamp window shoot", owner, ids.busyNow, running],
    ["taskCrewLater", "Lamp rehearsal", admin, ids.busyLater, later],
  ])) {
    await task(key, title, {
      by,
      people: [person],
      approver: null,
      stages: [],
      more: { task_type_id: meeting, ...event(0, ...hours, "Studio A") },
    }).catch(missed(title));
  }
  // Given more than a day ago and noted by nobody, and one for somebody who is away that day.
  await task("taskNotNoted", "Sort the lamp footage", {
    day: 1,
    people: [ids.helper, ids.unreachable, ids.busyNow],
    stages: [],
    more: forClient,
  });
  const given = new Date(Date.parse(iso(0)) - 30 * 3_600_000).toISOString();
  await db.update(`task_assignees?task_id=eq.${ids.taskNotNoted}`, { assigned_at: given });
  await db.update(`task_reminder_arms?task_id=eq.${ids.taskNotNoted}`, { armed_at: given });
  await task("taskAway", "Frame the lamp stills", { day: 1, people: [ids.away], stages: [] });
  // The Admin's own work, given by the Owner: not noted, late, due today, sent back.
  await task("adminNew", "Plan the lamp quarter", {
    by: owner,
    people: [ids.admin],
    approver: null,
    stages: [],
  });
  await task("adminLate", "Send the lamp quote", {
    by: owner,
    day: -1,
    people: [ids.admin],
    approver: null,
    stages: [],
  });
  await note(ids.adminLate, admin);
  await task("adminToday", "Call the lamp vendor", {
    by: owner,
    day: 0,
    people: [ids.admin],
    approver: null,
    stages: [],
  });
  await note(ids.adminToday, admin);
  await db.update(`tasks?id=in.(${ids.adminToday},${ids.taskToday})`, { priority: "urgent" });
  // The Owner's own work due today.
  await task("ownerToday", "Sign the lamp contract", {
    by: owner,
    day: 0,
    people: [ids.owner],
    approver: null,
    stages: [],
  }).catch(missed("task of the Owner's own"));
  // Two people talking on a task, and a suggested one.
  for (const [who, body] of /** @type {const} */ ([
    [admin, "Please keep the logo clear."],
    [staff, "Done, the logo is clear now."],
  ])) {
    await db
      .insertAs(who, "task_comments", { task_id: ids.taskStarted, body })
      .catch((/** @type {Error} */ error) => log(`no comment: ${error.message.slice(0, 160)}`));
  }
  ids.request = String(await db.rpc(staff, "task_request_create", { title: "Buy a softer lamp" }));
  // A freelancer the Crew member looks after, with a task of their own.
  ids.freelancer = String(
    await db.rpc(owner, "member_add_freelancer", {
      full_name: "Falguni Freelance",
      coordinator_id: ids.staff,
    }),
  );
  await task("taskFreelancer", "Sketch the lamp story", {
    by: owner,
    people: [ids.freelancer],
    approver: null,
  });
  await task("taskFreelancerShoot", "Lamp backdrop shoot", {
    by: owner,
    people: [ids.freelancer, ids.helper],
    approver: null,
    stages: [],
    more: {
      task_type_id: shoot,
      ...event(1, istAt(istDay(1), "15:00"), istAt(istDay(1), "17:00"), "Studio B"),
    },
  }).catch(missed("a freelancer's shoot"));
  // A whole day out, a shoot that is over and not handed in, and work handed in after its day.
  await task("taskAllDay", "Lamp fair visit", {
    stages: [],
    more: {
      task_type_id: shoot,
      event_date: istDay(1),
      location: "Fair ground",
      due_at: istAt(istDay(2), "18:00"),
    },
  }).catch(missed("a whole day out"));
  await task("taskShootLate", "Lamp morning shoot", {
    people: [ids.staff, ids.helper],
    stages: [],
    more: { task_type_id: shoot, ...event(0, ...later, "River bank") },
  });
  await note(ids.taskShootLate);
  await db
    .rpc(admin, "task_update_assignment", {
      task_id: ids.taskShootLate,
      changes: { event_start_at: iso(-200), event_end_at: iso(-120), due_at: iso(-60) },
    })
    .catch(missed("a shoot that is over"));
  await task("taskHandedInLate", "Print the lamp labels", { day: -1 });
  await start(ids.taskHandedInLate);
  await db.rpc(staff, "task_submit_done", {
    task_id: ids.taskHandedInLate,
    note: "All fifty of them.",
    late_reason: "The printer was out of ink",
  });
  // Enough of them that a list folds, pages and says "See all".
  for (let n = 1; n <= 24; n += 1) {
    const day = [-1, 0, 1, 2, 4, 6][n % 6] ?? 2;
    await task(`more${n}`, `Lamp errand ${n}`, {
      by: n % 3 === 0 ? owner : admin,
      day,
      people: [[ids.staff, ids.helper, ids.unreachable, ids.admin][n % 4]],
      approver: n % 3 === 0 ? null : ids.admin,
      stages: [],
      more: n % 5 === 0 ? forClient : {},
    });
  }
  // A full week for the Crew member, so "This week" has more than it shows.
  for (let n = 25; n <= 32; n += 1) {
    await note(await task(`more${n}`, `Lamp errand ${n}`, { day: 3 + (n % 2), stages: [] }));
  }
  // On a Sunday too somebody has work this week and nothing late.
  await task("taskNothingLate", "Label the lamp drives", { day: 0, people: [ids.overtime] });
  log("tasks");

  await makeFiles(studio, { task, note, missed });
  log("files and upload links");
  await makeDays(studio, { missed });
  log("days, leave, claims, alerts");
}
