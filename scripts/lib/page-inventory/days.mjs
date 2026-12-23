// Page inventory: the rows of days, leave, extra work, expense claims and alerts (`rows.mjs` makes
// clients, client work and tasks first). **Local stack only.**
import { clockOf, istAt, istDay, PEOPLE } from "./stack.mjs";

/** @typedef {ReturnType<typeof import("./stack.mjs").api>} Api */
/** @typedef {import("./stack.mjs").Row} Row */

const HOUR_MS = 3_600_000;
const isSunday = (/** @type {number} */ days) =>
  new Date(`${istDay(days)}T00:00:00Z`).getUTCDay() === 0;

/**
 * @param {Api} db
 * @param {Record<string, string>} ids
 * @param {{ missed: (what: string) => (error: Error) => null }} tell
 */
export async function makeDays(db, ids, { missed }) {
  const { owner, admin, staff } = PEOPLE;
  const today = istDay();
  const { iso } = clockOf(today);
  const orgId = String((await db.select("organizations?select=id&limit=1"))[0].id);
  const decided = { decided_by: ids.owner, decided_at: iso(-60) };

  // A holiday within the week, never on a Sunday (off anyway), and the working days round it.
  const holiday = isSunday(3) ? 4 : 3;
  await db.insert("holidays", { org_id: orgId, date: istDay(holiday), name: "Festival of Lamps" });
  /** The first working day from `days` on. */
  const working = (/** @type {number} */ days) => {
    let day = days;
    while (isSunday(day) || day === holiday) day += 1;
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
    if (known) return (await db.update(path, row))[0];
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
  const left = await day(ids.mate20, 0, { ...waiting, started_at: iso(-290), ended_at: iso(-60) });
  await db.insert("early_leave_requests", {
    org_id: orgId,
    member_id: ids.mate20,
    day_id: left.id,
    requested_at: iso(-120),
    reason: "Family function",
    end_at: iso(180),
    state: "left_unanswered",
    left_at: iso(-60),
  });
  await day(ids.mate22, 0, { ...waiting, started_at: iso(-310), ended_at: iso(195, "23:55") });
  await day(ids.mate19, 0, { ...proposed, state: "approved", final_status: "absent", ...decided });
  await day(ids.mate21, 0, proposed);
  await day(ids.mate18, 0, { ...waiting, overtime_flag: true, overtime_reason: "Backups" });
  // One person with several days proposed absent: one line on the Owner's Today.
  for (const back of [1, 2, 3]) if (!isSunday(-back)) await day(ids.mate21, -back, proposed);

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
  ]);
  for (const who of [ids.staff, ids.admin]) {
    let next = 0;
    for (let back = 1; back <= 10; back += 1) {
      if (isSunday(-back)) {
        await day(who, -back, {
          ...waiting,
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
    /** @type {typeof staff | typeof admin} */ who,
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
  await db.update("comp_leave_credits?revoked_at=is.null", { expires_on: istDay(45) });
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
    start_date: istDay(38),
    end_date: istDay(38),
    source: "owner",
    reason: "The studio is painted",
  });
  await booked({
    member_id: ids.staff,
    type: "leave",
    start_date: istDay(-14),
    end_date: istDay(-13),
    reason: "Fever",
  });
  // Away today, until later; half a day and still booked; and asked for this morning.
  const away = { type: "leave", start_date: today, end_date: today, reason: "Personal work" };
  await booked({ ...away, member_id: ids.mate11, end_date: istDay(2) }).catch(
    missed("leave today"),
  );
  await booked({ ...away, member_id: ids.mate12 }).catch(missed("leave today"));
  await booked({ ...away, member_id: ids.mate10, type: "half_day", half: "afternoon" }).catch(
    missed("half day today"),
  );
  await db
    .insert("leave_requests", {
      ...away,
      member_id: ids.mate13,
      source: "form",
      state: "submitted",
    })
    .catch(missed("leave asked for today"));

  // ── Extra work and claims ────────────────────────────────────────────────────────────────────────
  const sunday = [1, 2, 3, 4, 5, 6, 7].find((back) => isSunday(-back)) ?? 7;
  const lastDays = [1, 2, 3, 4, 5, 6].filter((back) => !isSunday(-back));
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
  await extra("overtime", lastDays[0] ?? 1, "The hotel night shoot ran late.", 120).catch(
    missed("overtime"),
  );
  await extra("day_off", sunday, "Edited the lamp teaser at home.", null).catch(
    missed("day off worked"),
  );
  const settled = await extra("overtime", lastDays[2] ?? 3, "Backed up the drives.", 60).catch(
    missed("overtime"),
  );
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
    "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
  );
  const claim = (
    /** @type {typeof staff | typeof admin} */ who,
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
  await claim(staff, -1, 80, "Auto to the shoot");
  await decide(await claim(staff, -1, 140, "Props for the lamp"), "approve").catch(
    missed("approved claim"),
  );
  await decide(await claim(staff, -2, 90, "Snacks"), "reject", "Snacks are not paid back").catch(
    missed("refused claim"),
  );
  const paid = await claim(staff, -3, 110, "Parking at the mall");
  await decide(paid, "approve")
    .then(() => db.rpc(owner, "expense_claim_mark_paid", { claim_id: paid }))
    .catch(missed("paid claim"));
  await claim(staff, -2, 60, "Tape")
    .then((id) => db.rpc(staff, "expense_claim_withdraw", { claim_id: id }))
    .catch(missed("claim taken back"));
  await claim(admin, 0, 120, "Courier to the client");

  // ── Alerts: somebody nobody can reach since days, and emails today's limits held back ──────────
  await db.update("org_settings?org_id=not.is.null", {
    reachability_clock_from: new Date(Date.parse(iso(0)) - 120 * HOUR_MS).toISOString(),
  });
  await db.update(`member_reachability?member_id=not.eq.${ids.mate9}`, { state: "ok" });
  await db.update(`member_reachability?member_id=eq.${ids.mate9}`, {
    state: "permission_revoked",
    since: new Date(Date.parse(iso(0)) - 72 * HOUR_MS).toISOString(),
  });
  const alerts = await db.select("notifications?select=id&order=created_at&limit=3");
  for (const [index, alert] of alerts.entries()) {
    await db.insert("notification_deliveries", {
      notification_id: alert.id,
      channel: "email",
      state: "skipped_cap",
      last_error: index === 0 ? "org_cap" : "member_cap",
    });
  }
}
