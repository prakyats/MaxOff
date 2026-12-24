// Page inventory: the rows of days, leave, extra work, expense claims and alerts (`rows.mjs` makes
// clients, client work and tasks first). **Local stack only.**
import { clockOf, isOff, istAt, istDay } from "./stack.mjs";

/** @typedef {import("./stack.mjs").Person} Person */
/** @typedef {import("./stack.mjs").Row} Row */
/** @typedef {import("./studio.mjs").Studio} Studio */

const HOUR_MS = 3_600_000;

/**
 * @param {Studio} studio
 * @param {{ missed: (what: string) => (error: Error) => null }} tell
 */
export async function makeDays(studio, { missed }) {
  const { db, orgId, ids, everyone } = studio;
  const { owner, admin, staff } = studio.people;
  const today = istDay();
  const { iso } = clockOf(today);
  const decided = { decided_by: ids.owner, decided_at: iso(-60) };

  // A holiday within the week, and the working days round it and the weekly day off.
  const holiday = 2;
  await db.insert("holidays", { org_id: orgId, date: istDay(holiday), name: "Festival of Lamps" });
  /** The first working day from `days` on. */
  const working = (/** @type {number} */ days) => {
    let day = days;
    while (isOff(day) || day === holiday) day += 1;
    return day;
  };

  // ── Today ────────────────────────────────────────────────────────────────────────────────────────
  for (const [who, id] of /** @type {const} */ ([
    [admin, ids.admin],
    [staff, ids.staff],
  ])) {
    const started = await db.select(
      `attendance_days?member_id=eq.${id}&work_date=eq.${today}&select=id`,
    );
    if (started.length === 0) await db.rpc(who, "attendance_start_day", {});
  }
  await db.update(`attendance_days?member_id=eq.${ids.staff}&work_date=eq.${today}`, {
    started_at: iso(-278),
    late_minutes: 22,
  });
  await db.rpc(staff, "attendance_late_reason", { reason: "Traffic on the way" });
  await db.update(`attendance_days?member_id=eq.${ids.admin}&work_date=eq.${today}`, {
    started_at: iso(-305),
  });
  // Asked to leave early 40 minutes ago, so the wait is over in both readings.
  await db
    .rpc(staff, "attendance_ask_leave_early", { reason: "Doctor at five" })
    .then((id) => db.update(`early_leave_requests?id=eq.${id}`, { requested_at: iso(-40) }))
    .catch(missed("early leave"));
  const day = async (
    /** @type {string | undefined} */ who,
    /** @type {number} */ days,
    /** @type {Row} */ row,
  ) => {
    const path = `attendance_days?member_id=eq.${who}&work_date=eq.${istDay(days)}`;
    const [known] = await db.select(`${path}&select=id`);
    // `makePast` may have made that day a late one: only what `row` says counts.
    const plain = { late_minutes: null, late_reason: null, overtime_flag: false };
    if (known) return (await db.update(path, days === 0 ? row : { ...plain, ...row }))[0];
    return db.insert("attendance_days", { member_id: who, work_date: istDay(days), ...row });
  };
  const waiting = { state: "pending_review", submitted_choice: "present", final_status: null };
  const proposed = {
    state: "pending_review",
    submitted_choice: null,
    proposed_by_system: true,
    final_status: null,
    started_at: null,
    ended_at: null,
    decided_at: null,
    decided_by: null,
  };
  // Left before the end and nobody answered; stayed past it; absent, decided and proposed; overtime.
  const left = await day(ids.leftEarly, 0, {
    ...waiting,
    started_at: iso(-290),
    ended_at: iso(-60),
  });
  await db.insert("early_leave_requests", {
    org_id: orgId,
    member_id: ids.leftEarly,
    day_id: left.id,
    requested_at: iso(-120),
    reason: "Family function",
    end_at: iso(180),
    state: "left_unanswered",
    left_at: iso(-60),
  });
  await day(ids.stayed, 0, { ...waiting, started_at: iso(-310), ended_at: iso(195, "23:55") });
  await day(ids.absent, 0, { ...proposed, state: "approved", final_status: "absent", ...decided });
  await day(ids.proposed, 0, proposed);
  await day(ids.overtime, 0, { ...waiting, overtime_flag: true, overtime_reason: "Backups" });
  // Late because the phone had no signal at ten: one still to be cleared, one cleared by the Owner.
  const noSignal = {
    ...waiting,
    started_at: iso(-276),
    late_minutes: 24,
    offline_tried_at: iso(-303),
    offline_clock_off_seconds: 0,
    offline_in_time: true,
  };
  await day(ids.noSignal, 0, noSignal).catch(missed("a late start with no signal"));
  await day(ids.lateCleared, 0, noSignal)
    .then((late) => db.rpc(owner, "attendance_clear_late", { day_id: late.id }))
    .catch(missed("a cleared late start"));
  // Asked to stay late, on the first day ahead that takes it: past any end these hours can have.
  for (const ahead of [3, 4, 5, 6, 7]) {
    const plan = await db
      .rpc(owner, "attendance_stay_plan_set", {
        member_id: ids.staff,
        work_date: istDay(ahead),
        until: istAt(istDay(ahead), "23:55"),
      })
      .catch(missed("a later day to stay on"));
    if (plan) break;
  }
  // One person with several days proposed absent: one line on the Owner's Today.
  for (const back of [1, 2, 3]) if (!isOff(-back)) await day(ids.proposed, -back, proposed);

  // ── The Crew member's and the Admin's days before today: one of each kind ──────────────────────
  const at = (/** @type {number} */ days, /** @type {string} */ clock) =>
    istAt(istDay(days), clock);
  const present = (/** @type {number} */ days, from = "09:55", to = "18:20") => ({
    state: "approved",
    submitted_choice: "present",
    final_status: "present",
    started_at: at(days, from),
    ended_at: at(days, to),
    decided_by: ids.owner,
    decided_at: at(days + 1, "09:00"),
  });
  const kinds = /** @type {((days: number) => Row)[]} */ ([
    (days) => present(days),
    (days) => ({ ...present(days, "10:35"), late_minutes: 35, late_reason: "The bus broke down" }),
    (days) => ({ ...present(days, "13:55"), state: "corrected", final_status: "half_day" }),
    (days) => ({ ...present(days), ended_at: null, end_not_recorded: true }),
    (days) => ({
      ...proposed,
      state: "approved",
      final_status: "absent",
      decided_by: ids.owner,
      decided_at: at(days + 1, "09:00"),
    }),
    (days) => ({
      ...present(days, "09:50", "21:10"),
      overtime_flag: true,
      overtime_reason: "The export ran late",
    }),
    (days) => ({ ...waiting, started_at: at(days, "10:02"), ended_at: at(days, "18:05") }),
    // What `makePast` gives everybody now and then, so a month always has it.
    (days) => ({ ...present(days, "09:50", "13:30"), final_status: "half_day" }),
    (days) => ({ ...present(days, "10:40"), late_minutes: 40, late_reason: "The bus was late" }),
  ]);
  // In the last ten days, and once more within last month: on the 1st this month holds none of them.
  const lastMonth = Number(today.slice(8));
  /**
   * Two days of fever, booked below: a fortnight ago, or in the month's first days while it is young (a
   * person's page counts this month's leave), and early last month. Never on the weekly day off: this
   * month's is one day long then, and last month's stands beside it, the one day off there nobody worked.
   */
  const young = Math.max(2, Math.min(14, lastMonth - 1));
  const start = isOff(-young) ? young - 1 : young;
  const early = lastMonth + 25;
  const beside = isOff(-early) ? early - 1 : isOff(1 - early) ? early + 1 : early;
  const fever = [
    { back: start, until: isOff(1 - start) ? start : start - 1 },
    { back: beside, until: beside - 1 },
  ];
  const spans = /** @type {const} */ ([
    [1, start > 10 ? 10 : 13],
    [lastMonth + 11, lastMonth + 22],
  ]);
  for (const [who, [first, last]] of [ids.staff, ids.admin].flatMap((who) =>
    spans.map((span) => /** @type {const} */ ([who, span])),
  )) {
    let next = 0;
    for (let back = first; back <= last; back += 1) {
      if (fever.some((ill) => back <= ill.back && back >= ill.until)) continue;
      if (isOff(-back)) {
        await day(who, -back, {
          ...(back <= 10 ? waiting : present(-back)),
          is_day_off: true,
          started_at: at(-back, "11:00"),
          ended_at: at(-back, "15:00"),
        });
        continue;
      }
      const kind = kinds[next];
      next += 1;
      if (!kind) continue;
      const row = await day(who, -back, kind(-back));
      if (row.state === "corrected") {
        await db.insert("attendance_events", {
          attendance_day_id: row.id,
          action: "corrected",
          from_status: "absent",
          to_status: "half_day",
          reason: "You came in after lunch",
          actor_id: ids.owner,
        });
      }
    }
  }

  // ── Leave ────────────────────────────────────────────────────────────────────────────────────────
  const approve = (/** @type {unknown} */ id) =>
    db.rpc(owner, "leave_decide", { request_id: id, decision: "approve" });
  const ask = (
    /** @type {Person} */ who,
    /** @type {string} */ type,
    /** @type {number} */ from,
    /** @type {number} */ to,
    /** @type {string} */ reason,
    /** @type {Row} */ more = {},
  ) =>
    db.rpc(who, "leave_submit", {
      type,
      start_date: istDay(from),
      end_date: istDay(to),
      reason,
      ...more,
    });
  await ask(staff, "leave", 15, 16, "Family function");
  await ask(admin, "half_day", working(9), working(9), "Bank work", { half: "morning" }).catch(
    missed("half day"),
  );
  // Comp leave earned, asked for, and one day of it split with leave.
  await db.rpc(owner, "comp_leave_grant", {
    member_id: ids.staff,
    days: 1,
    note: "The night shoot",
  });
  await db.rpc(owner, "comp_leave_grant", {
    member_id: ids.staff,
    days: 1,
    note: "The Sunday edit",
  });
  await db.rpc(owner, "comp_leave_grant", { member_id: ids.admin, days: 1, note: "The launch" });
  // Good for the dates below whatever day of the month it is.
  await db.update(`comp_leave_credits?member_id=${everyone}`, { expires_on: istDay(45) });
  await db
    .rpc(staff, "leave_submit_split", {
      work_date: istDay(working(8)),
      comp_half: "morning",
      reason: "Moving house",
    })
    .catch(missed("split day"));
  await db
    .rpc(staff, "leave_submit_comp", { start_date: istDay(working(10)), reason: "A free Friday" })
    .catch(missed("comp leave"));
  // The Admin's own comp leave, this week.
  await db
    .rpc(admin, "leave_submit_comp", { start_date: istDay(working(1)), reason: "Rest day" })
    .then(approve)
    .catch(missed("comp leave this week"));
  // Approved leave with a change and with a cancellation waiting; refused; taken back; from the Owner.
  await ask(staff, "leave", 20, 21, "A wedding")
    .then((id) =>
      approve(id).then(() =>
        db.rpc(staff, "leave_request_change", {
          request_id: id,
          type: "leave",
          start_date: istDay(22),
          end_date: istDay(23),
          reason: "The wedding moved",
        }),
      ),
    )
    .catch(missed("leave with a change waiting"));
  await ask(staff, "leave", 26, 26, "Parents visiting")
    .then((id) =>
      approve(id).then(() =>
        db.rpc(staff, "leave_request_change", {
          request_id: id,
          cancel: true,
          reason: "They are not coming",
        }),
      ),
    )
    .catch(missed("leave with a cancellation waiting"));
  await ask(staff, "leave", 30, 30, "A long weekend")
    .then((id) =>
      db.rpc(owner, "leave_decide", {
        request_id: id,
        decision: "reject",
        reason: "The launch is that day",
      }),
    )
    .catch(missed("refused leave"));
  await ask(staff, "leave", 34, 34, "Not sure yet")
    .then((id) => db.rpc(staff, "leave_withdraw", { request_id: id }))
    .catch(missed("leave taken back"));
  const booked = (/** @type {Row} */ row) =>
    db.insert("leave_requests", { source: "form", state: "approved", ...decided, ...row });
  await booked({
    member_id: ids.staff,
    type: "leave",
    start_date: istDay(37),
    end_date: istDay(37),
    source: "owner",
    reason: "The studio is painted",
  });
  for (const { back, until } of fever) {
    const ill = await booked({
      member_id: ids.staff,
      type: "leave",
      start_date: istDay(-back),
      end_date: istDay(-until),
      reason: "Fever",
    });
    // As the app keeps a day of leave: `makePast` had them at work.
    for (let ago = back; ago >= until; ago -= 1) {
      await day(ids.staff, -ago, {
        state: "approved",
        submitted_choice: null,
        final_status: "leave",
        proposed_by_system: true,
        started_at: null,
        ended_at: null,
        decided_by: null,
        decided_at: at(-ago, "09:00"),
        leave_request_id: ill.id,
      });
    }
  }
  // Away today, until later; half a day and still booked; and asked for this morning.
  const away = { type: "leave", start_date: today, end_date: today, reason: "Personal work" };
  await booked({ ...away, member_id: ids.away, end_date: istDay(2) }).catch(missed("leave today"));
  await booked({ ...away, member_id: ids.awayToday }).catch(missed("leave today"));
  await booked({ ...away, member_id: ids.halfDay, type: "half_day", half: "afternoon" }).catch(
    missed("half day today"),
  );
  await db
    .insert("leave_requests", {
      ...away,
      member_id: ids.askedLeave,
      source: "form",
      state: "submitted",
    })
    .catch(missed("leave asked for today"));

  // Somebody whose leave stands in the calendar, and who has left the team since.
  await booked({
    member_id: ids.left,
    type: "leave",
    start_date: istDay(-6),
    end_date: istDay(-5),
    reason: "House move",
  }).catch(missed("leave of somebody who left"));
  await db
    .rpc(owner, "member_deactivate", { member_id: ids.left, reason: "Moved to Pune" })
    .catch(missed("somebody who left"));

  // ── Extra work and claims ────────────────────────────────────────────────────────────────────────
  const extra = (
    /** @type {string} */ kind,
    /** @type {number} */ back,
    /** @type {string} */ words,
    /** @type {number | null} */ minutes,
  ) =>
    db.rpc(staff, "extra_work_note_submit", {
      kind,
      work_date: istDay(-back),
      note: words,
      ...(minutes ? { duration_minutes: minutes } : {}),
    });
  await extra("overtime", 1, "The hotel night shoot ran late.", 120).catch(missed("overtime"));
  await extra("day_off", 4, "Edited the lamp teaser at home.", null).catch(
    missed("day off worked"),
  );
  // Yesterday is last month on the 1st: last month has one of its own on every day.
  await db
    .insert("extra_work_notes", {
      member_id: ids.staff,
      kind: "overtime",
      work_date: istDay(-(lastMonth + 14)),
      note: "The render took the evening.",
      duration_minutes: 90,
      state: "reviewed",
      decision: "no_comp_leave",
      ...decided,
    })
    .catch(missed("last month's overtime"));
  const settled = await extra("overtime", 3, "Backed up the drives.", 60).catch(missed("overtime"));
  if (settled) {
    await db
      .rpc(owner, "extra_work_note_decide", {
        note_id: settled,
        decision: "no_comp_leave",
        note: "Part of the shoot",
      })
      .catch(missed("decided extra work"));
  }
  const [travel] = await db.select(
    `list_items?org_id=eq.${orgId}&list_key=eq.expense_category&name=eq.Travel&select=id`,
  );
  const claim = (
    /** @type {Person} */ who,
    /** @type {number} */ days,
    /** @type {number} */ amount,
    /** @type {string} */ words,
  ) =>
    db.rpc(who, "expense_claim_submit", {
      expense_date: istDay(days),
      amount,
      category_id: travel?.id,
      note: words,
    });
  const decide = (
    /** @type {unknown} */ id,
    /** @type {string} */ decision,
    /** @type {string | null} */ reason = null,
  ) => db.rpc(owner, "expense_claim_decide", { claim_id: id, decision, reason });
  // One of each kind, this week and once more last month.
  // The app takes a claim for last month only until the 5th, so those get their day afterwards.
  for (const early of [false, true]) {
    if (early) {
      for (const [index, row] of (
        await db.select(`expense_claims?member_id=eq.${ids.staff}&select=id&order=created_at`)
      ).entries()) {
        await db.update(`expense_claims?id=eq.${row.id}`, {
          expense_date: istDay(-lastMonth - 11 - (index % 3)),
        });
      }
    }
    await claim(staff, -1, 80, "Auto to the shoot");
    await decide(await claim(staff, -1, 140, "Props for the lamp"), "approve").catch(
      missed("approved claim"),
    );
    const refused = await claim(staff, -2, 90, "Snacks");
    await decide(refused, "reject", "Snacks are not paid back").catch(missed("refused claim"));
    const paid = await claim(staff, -3, 110, "Parking at the mall");
    await decide(paid, "approve")
      .then(() => db.rpc(owner, "expense_claim_mark_paid", { claim_id: paid }))
      .catch(missed("paid claim"));
    await claim(staff, -2, 60, "Tape")
      .then((id) => db.rpc(staff, "expense_claim_withdraw", { claim_id: id }))
      .catch(missed("claim taken back"));
  }
  await claim(admin, 0, 120, "Courier to the client");

  // ── App speed: two releases, a screen that got slower, one that got faster, one opened too seldom ──
  await db
    .insertAll(
      "app_speed_times",
      Array.from({ length: 14 }, (_, back) =>
        [
          { screen: "/tasks", before: 180, after: 420, openings: 25 },
          { screen: "/today", before: 390, after: 160, openings: 25 },
          { screen: "/clients/:id", before: 150, after: 150, openings: 25 },
          { screen: "/leave", before: 200, after: 200, openings: 1 },
        ].map(({ screen, before, after, openings }) => ({
          org_id: orgId,
          day: istDay(-back),
          version: back < 6 ? "v1.1.0" : "v1.0.0",
          screen,
          answer_ms: back < 6 ? after : before,
          openings,
        })),
      ).flat(),
    )
    // The rows are also made for builds from before there was such a page.
    .catch(missed("app speed"));

  // ── Alerts: somebody nobody can reach since days, and emails today's limits held back ──────────
  await db.update(`org_settings?org_id=eq.${orgId}`, {
    reachability_clock_from: new Date(Date.parse(iso(0)) - 120 * HOUR_MS).toISOString(),
  });
  await db.update(`member_reachability?member_id=eq.${ids.unreachable}`, {
    state: "permission_revoked",
    since: new Date(Date.parse(iso(0)) - 72 * HOUR_MS).toISOString(),
  });
  const alerts = await db.select(
    `notifications?org_id=eq.${orgId}&select=id&order=created_at&limit=3`,
  );
  for (const [index, alert] of alerts.entries()) {
    await db.insert("notification_deliveries", {
      notification_id: alert.id,
      channel: "email",
      state: "skipped_cap",
      last_error: index === 0 ? "org_cap" : "member_cap",
    });
  }
}
