// Page inventory: the rows both builds are read with, on top of supabase/seed.sql and the two measure
// seeds. Every state a page has something to say about, made through the app's own functions as the
// seeded Owner, Admin and Crew member (so alerts, history and rules are the real ones), and a few
// times and dates written afterwards as the service role, as time passing would. **Local stack only.**

/** @typedef {{ url: string, publishable: string, secret: string }} Stack */
/** @typedef {{ email: string, password: string }} Person */
/** @typedef {Record<string, unknown>} Row */

export const PEOPLE = /** @type {const} */ ({
  owner: { email: "owner@maxoff.local", password: "owner-local-password" },
  admin: { email: "admin@maxoff.local", password: "admin-local-password" },
  staff: { email: "staff@maxoff.local", password: "staff-local-password" },
});

const IST_MINUTES = 330;
const DAY_MS = 86_400_000;

/** This instant, from the machine's clock: business dates come from `istDay`, in India. */
// eslint-disable-next-line no-restricted-syntax -- a script on Node, outside core/time's reach
const now = () => new Date();

/** Today in India, "2026-12-23", `days` later. */
export function istDay(days = 0, at = now()) {
  return new Date(at.getTime() + IST_MINUTES * 60_000 + days * DAY_MS).toISOString().slice(0, 10);
}
/** An instant from an Indian day and clock ("18:00"). */
export function istAt(/** @type {string} */ day, /** @type {string} */ clock) {
  return new Date(`${day}T${clock}:00+05:30`).toISOString();
}

/** The local stack's API: as a person (their own rules) or as the service role. */
export function api(/** @type {Stack} */ stack) {
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(stack.url)) {
    throw new Error(
      `page inventory: the rows are made on the local stack only, not on ${stack.url}`,
    );
  }
  /** @type {Map<string, Promise<string>>} */
  const tokens = new Map();
  const tokenOf = (/** @type {Person} */ person) => {
    const known = tokens.get(person.email);
    if (known) return known;
    const token = fetch(`${stack.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: stack.publishable, "content-type": "application/json" },
      body: JSON.stringify(person),
    }).then(async (answer) => {
      const body = await answer.json();
      if (!answer.ok) throw new Error(`sign-in for ${person.email}: ${JSON.stringify(body)}`);
      return String(body.access_token);
    });
    tokens.set(person.email, token);
    return token;
  };
  const call = async (
    /** @type {Record<string, string>} */ auth,
    /** @type {string} */ path,
    /** @type {RequestInit} */ init,
  ) => {
    const answer = await fetch(`${stack.url}/rest/v1/${path}`, {
      ...init,
      headers: { ...auth, "content-type": "application/json", prefer: "return=representation" },
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${init.method ?? "GET"} ${path}: ${answer.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const service = stack.secret.startsWith("eyJ")
    ? { apikey: stack.secret, authorization: `Bearer ${stack.secret}` }
    : { apikey: stack.secret };
  return {
    /** A database function, as this person. @returns {Promise<any>} */
    rpc: async (/** @type {Person} */ person, /** @type {string} */ fn, /** @type {Row} */ args) =>
      call(
        { apikey: stack.publishable, authorization: `Bearer ${await tokenOf(person)}` },
        `rpc/${fn}`,
        { method: "POST", body: JSON.stringify(args) },
      ),
    /** One row, as this person. @returns {Promise<any>} */
    insertAs: async (
      /** @type {Person} */ person,
      /** @type {string} */ table,
      /** @type {Row} */ row,
    ) =>
      (
        await call(
          { apikey: stack.publishable, authorization: `Bearer ${await tokenOf(person)}` },
          table,
          { method: "POST", body: JSON.stringify(row) },
        )
      )[0],
    /** @returns {Promise<any[]>} */
    select: (/** @type {string} */ path) => call(service, path, {}),
    /** @returns {Promise<any>} */
    insert: async (/** @type {string} */ table, /** @type {Row} */ row) =>
      (await call(service, table, { method: "POST", body: JSON.stringify(row) }))[0],
    update: (/** @type {string} */ path, /** @type {Row} */ patch) =>
      call(service, path, { method: "PATCH", body: JSON.stringify(patch) }),
  };
}

/**
 * Makes the rows and says which record is which, for the route list (`routes.mjs`).
 * @param {Stack} stack
 * @param {{ log?: (line: string) => void }} [options]
 * @returns {Promise<Record<string, string>>}
 */
export async function makeRows(stack, { log = () => {} } = {}) {
  const db = api(stack);
  const { owner, admin, staff } = PEOPLE;
  const today = istDay();
  /** @type {Record<string, string>} */
  const ids = {};
  const idOf = async (/** @type {string} */ path) => {
    const [row] = await db.select(`${path}&select=id&limit=1`);
    if (!row) throw new Error(`page inventory: no row for ${path}`);
    return String(row.id);
  };
  const [org] = await db.select("organizations?select=id&limit=1");
  const orgId = String(org.id);
  ids.owner = await idOf(`members?email=eq.${owner.email}`);
  ids.admin = await idOf(`members?email=eq.${admin.email}`);
  ids.staff = await idOf(`members?email=eq.${staff.email}`);
  const mate = async (/** @type {number} */ n) =>
    idOf(`members?email=eq.measure-${String(n).padStart(2, "0")}@maxoff.local`);
  const typeId = (/** @type {string} */ name) =>
    idOf(`task_types?name=eq.${encodeURIComponent(name)}`);
  const normal = await typeId("Normal");
  const shoot = await typeId("Shoot / Site Visit");
  const meeting = await typeId("Meeting");
  const [asha, bharat, chandra, deepa, esha, farah] = await Promise.all(
    [8, 9, 10, 11, 12, 13].map(mate),
  );

  // The working hours are on, so late starts, early leaving and "free now" have something to say.
  await db.update("org_settings?org_id=not.is.null", {
    working_hours_on: true,
    work_start_time: "10:00",
    work_end_time: "18:00",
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
  for (const key of ["client", "clientQuiet", "clientPaused", "clientClosed"]) {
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
  const project = async (/** @type {string} */ key, /** @type {Row} */ args) => {
    ids[key] = String(
      await db.rpc(admin, "project_create_grouped", {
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
  await project("projectCancelled", {
    name: "Rainy season series",
    recurrence: "one_time",
    delivery_date: istDay(20),
    deliverables: [plainItem("Rainy season cut")],
  });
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
  const tick = async (/** @type {string} */ id, /** @type {number} */ count) => {
    const stages = await db.select(
      `project_item_stage_list?item_id=eq.${id}&archived_at=is.null&select=id&order=position`,
    );
    for (const stage of stages.slice(0, count)) {
      await db.rpc(admin, "item_stage_tick", { stage_id: stage.id, done: true });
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
  // Late, today, this week, later; five to eight have no date (the "needs a date" card).
  const planned = /** @type {const} */ ([
    ["Lamp reel two", -2],
    ["Lamp reel three", 0],
    ["Lamp reel four", 2],
    ["Festival poster", 5],
  ]);
  for (const [title, days] of planned) {
    await db.update(`project_items?id=eq.${itemId(title)}`, { planned_date: istDay(days) });
  }
  const [once] = await itemsOf(ids.projectOnce);
  if (once) {
    await tick(once.id, 2);
    await db.update(`project_items?id=eq.${once.id}`, { planned_date: istDay(1) });
  }
  const [done] = await itemsOf(ids.projectDone);
  if (done) {
    await tick(done.id, 3);
    await db.rpc(admin, "item_mark_done", { item_id: done.id });
    await db.rpc(admin, "project_complete", { project_id: ids.projectDone });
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
        due_at: istAt(istDay(Math.max(day, 1)), "18:00"),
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
        changes: { due_at: istAt(istDay(day), day === 0 ? "21:00" : "18:00") },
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
      done_at: now().toISOString(),
      done_by: ids.staff,
    });
  }
  await task("taskLate", "Subtitle the lamp reel", { day: -2, more: forClient });
  await start(ids.taskLate);
  await task("taskToday", "Export the lamp reel", { day: 0 });
  await start(ids.taskToday);
  await task("taskHandedIn", "Trim the lamp intro", { day: 1 });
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
  await task("taskTwoPeople", "Pack the lamp props", { day: 2, people: [ids.staff, asha] });
  await note(ids.taskTwoPeople);
  // Events: today and tomorrow, for the Crew member and two others.
  const event = (
    /** @type {number} */ day,
    /** @type {string} */ from,
    /** @type {string} */ to,
    /** @type {string} */ where,
  ) => ({
    event_date: istDay(day),
    event_start_at: istAt(istDay(day), from),
    event_end_at: istAt(istDay(day), to),
    location: where,
    due_at: istAt(istDay(Math.max(day, 1)), "18:00"),
  });
  await task("taskShoot", "Lamp product shoot", {
    people: [ids.staff, bharat],
    stages: [],
    more: { task_type_id: shoot, ...forClient, ...event(0, "21:00", "22:30", "Studio B") },
  });
  await note(ids.taskShoot);
  await task("taskMeeting", "Lamp client meeting", {
    people: [chandra],
    stages: [],
    more: { task_type_id: meeting, ...event(0, "20:00", "21:00", "Lantern office") },
  });
  await task("taskVisit", "Lamp site visit", {
    people: [ids.staff],
    stages: [],
    more: { task_type_id: shoot, ...event(1, "11:00", "13:00", "Falnir showroom") },
  });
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
  // Enough of them that a list folds, pages and says "See all".
  for (let n = 1; n <= 24; n += 1) {
    const day = [-1, 0, 1, 2, 4, 6][n % 6] ?? 2;
    await task(`more${n}`, `Lamp errand ${n}`, {
      by: n % 3 === 0 ? owner : admin,
      day,
      people: [[ids.staff, asha, bharat, ids.admin][n % 4]],
      approver: n % 3 === 0 ? null : ids.admin,
      stages: [],
      more: n % 5 === 0 ? forClient : {},
    });
  }
  log("tasks");

  // ── Days, leave, extra work, claims ──────────────────────────────────────────────────────────────
  await db.rpc(admin, "attendance_start_day", {});
  await db.rpc(staff, "attendance_start_day", {});
  await db.update(`attendance_days?member_id=eq.${ids.staff}&work_date=eq.${today}`, {
    started_at: istAt(today, "10:22"),
    late_minutes: 22,
  });
  await db.rpc(staff, "attendance_late_reason", { reason: "Traffic on the way" });
  await db.update(`attendance_days?member_id=eq.${ids.admin}&work_date=eq.${today}`, {
    started_at: istAt(today, "09:58"),
  });
  await db
    .rpc(staff, "attendance_ask_leave_early", { reason: "Doctor at five" })
    .catch((/** @type {Error} */ error) => log(`no early leave: ${error.message.slice(0, 160)}`));
  await db.rpc(staff, "leave_submit", {
    type: "leave",
    start_date: istDay(15),
    end_date: istDay(16),
    reason: "Family function",
  });
  await db
    .rpc(admin, "leave_submit", {
      type: "half_day",
      start_date: istDay(9),
      end_date: istDay(9),
      reason: "Bank work",
      half: "morning",
    })
    .catch((/** @type {Error} */ error) => log(`no half day: ${error.message.slice(0, 160)}`));
  // Away today, until later, half a day, and asked for: beside the bookings above.
  const away = (
    /** @type {string | undefined} */ who,
    /** @type {string} */ type,
    /** @type {number} */ until,
    /** @type {string} */ state,
  ) =>
    db
      .insert("leave_requests", {
        member_id: who,
        type,
        start_date: today,
        end_date: istDay(until),
        state,
        source: "form",
        reason: "Personal work",
        ...(state === "approved" ? { decided_at: now().toISOString(), decided_by: ids.owner } : {}),
      })
      .catch((/** @type {Error} */ error) => log(`no leave today: ${error.message.slice(0, 160)}`));
  await away(deepa, "leave", 2, "approved");
  await away(esha, "leave", 0, "approved");
  await away(farah, "leave", 0, "submitted");
  const [travel] = await db.select(
    "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
  );
  const claim = (
    /** @type {Person} */ who,
    /** @type {number} */ day,
    /** @type {number} */ amount,
    /** @type {string} */ words,
  ) =>
    db.rpc(who, "expense_claim_submit", {
      expense_date: istDay(day),
      amount,
      category_id: travel?.id,
      note: words,
    });
  await claim(staff, 0, 80, "Auto to the shoot");
  const approved = await claim(staff, -1, 140, "Props for the lamp");
  await db
    .rpc(owner, "expense_claim_decide", { claim_id: approved, decision: "approve" })
    .catch((/** @type {Error} */ error) =>
      log(`no approved claim: ${error.message.slice(0, 160)}`),
    );
  await claim(admin, 0, 120, "Courier to the client");
  log("days, leave, claims");
  return ids;
}
