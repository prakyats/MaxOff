import { attendanceIsIn } from "@/core/lib/one-truth";
import type { AttendanceChoice, AttendanceState, DayStatus, LeaveType } from "./choices";
import { STATUS_LABELS } from "./choices";
import { clockTime } from "./history";
import { type EarlyLeaveRequest, minutesWords } from "./hours";
import { offlineTryReason } from "./offline-tries";
import { displayName } from "@/core/lib/display-name";
import { formatIST, formatShortDay, formatTime, istDayStart } from "@/core/time";

/**
 * The Owner's side of attendance (task 2.4, WORKFLOWS §1 "Settled in 2.4"): the days waiting in
 * Approvals, and today's card and people board.
 */

/** A day waiting for the Owner (`pending_review`), as the Attendance group shows it. */
export type PendingDay = {
  /**
   * The line's own: the day's id, or the ask's once an ask to leave early is on it (`dayIdOf`): an approval of the
   * plain day that is still on its way when the line changes never settles an ask it didn't show.
   */
  id: string;
  memberId: string;
  memberName: string;
  /** Their photo (`members.avatar_file_id`), read with the name (V5b-D). */
  memberAvatarFileId?: string | null;
  workDate: string;
  submittedChoice: AttendanceChoice | null;
  /** The 23:59 job's proposed absence (2.5), or the approved-leave day on "I'm working today". */
  finalStatus: DayStatus | null;
  proposedBySystem: boolean;
  /** The member said they were working on a day of approved leave. */
  onApprovedLeave: boolean;
  isDayOff: boolean;
  /** The Start day tap (3b.1). */
  startedAt: string | null;
  /** v1.9 W0: minutes late at Start day (null: on time, or no working hours). */
  lateMinutes?: number | null;
  /** Why, in their own words, when they gave a reason (v1.9 W4). */
  lateReason?: string | null;
  /** v7.2: their phone first tried Start day with no network: its word, never the record. */
  phoneTry?: PhoneTry | null;
  /** v7.2: the minutes of a Late the Owner cleared (`lateMinutes` and its reason are null then). */
  clearedMinutes?: number | null;
  note: string | null;
  /** v5.1.3: they asked to leave early, nobody answered, and that day is over: part of the day now. */
  asked?: AskedToLeave | null;
  /**
   * v5.1.3: the day itself was decided before; only the ask waits, and Approve answers that alone.
   */
  decided?: boolean;
  submittedAt: string | null;
  /**
   * The row's last change: for the 23:59 job's proposed absence (no `submittedAt`), when the job
   * put it in front of the Owner (the Owner's Today's "waiting …", owner 2026-10-09).
   */
  updatedAt: string;
};

/** An ask to leave early on the day it was for, once that day is over (owner, 31 Dec 2026). */
export type AskedToLeave = {
  /** The attendance day it is on. */
  dayId: string;
  at: string;
  reason: string;
  /** They left without an answer: the real tap. */
  leftAt: string | null;
  /** The end the day has, if any: approving never changes it. */
  endedAt: string | null;
};

/** What their phone said (`attendance_note_offline_try`): by its own clock, and no proof. */
export type PhoneTry = {
  triedAt: string;
  /** How far that clock was from the server's when it said so. */
  clockOffSeconds: number;
  /** The try, that difference taken off, was within the grace: the signal made the day Late. */
  inTime: boolean;
};

/** The Owner may clear this Late (`attendance_clear_late`): the one decision that comes before Approve. */
export function canClearLate(
  day: Pick<PendingDay, "lateMinutes" | "phoneTry" | "decided">,
): boolean {
  return Boolean(day.lateMinutes && day.phoneTry?.inTime && !day.decided);
}

/** The attendance day behind a line. */
export const dayIdOf = (day: Pick<PendingDay, "id" | "asked">): string =>
  day.asked?.dayId ?? day.id;

/** Since when a line waits for the Owner: the day's own sending, or the ask on a day decided before. */
export function pendingSince(
  day: Pick<PendingDay, "submittedAt" | "updatedAt" | "asked" | "decided">,
): string {
  return (day.decided ? day.asked?.at : null) ?? day.submittedAt ?? day.updatedAt;
}

/** The day as it stands once its Late is cleared, for the row until the list is read again. */
export function withLateCleared(day: PendingDay): PendingDay {
  return {
    ...day,
    lateMinutes: null,
    lateReason: null,
    clearedMinutes: day.lateMinutes ?? null,
  };
}

/** From here their phone's clock is said to be off (v7.2). */
const CLOCK_OFF_SECONDS = 180;

/**
 * v3.2 (one truth spec §A): a routine day the Owner can approve with the others in one go (still
 * each day decided, invariant 7): the person chose Present themselves, started on time against set
 * hours, left no note, and nothing about the day needs a look (not proposed, not a day off, not on
 * approved leave). `setHours`: the day had working hours to be on time against (today's
 * `rulesOn`); without them "on time" means nothing (`lateMinutes` is null either way), so the day
 * is not routine and keeps its own review (advisor review of #190, M5).
 */
export function isRoutineDay(day: PendingDay, setHours: boolean): boolean {
  return (
    setHours &&
    day.submittedChoice === "present" &&
    !day.proposedBySystem &&
    day.startedAt !== null &&
    (day.lateMinutes ?? null) === null &&
    !day.isDayOff &&
    !day.onApprovedLeave &&
    !day.asked &&
    !day.note
  );
}

/**
 * Who had set hours today: working hours on (`rulesOn`) on a working day (not the org's weekly
 * off or a holiday). Only their days can be on time (M5); an older day waiting keeps its own row.
 */
export function setHoursMembers(
  hours: readonly { memberId: string; rulesOn: boolean }[],
  isDayOff: boolean,
): ReadonlySet<string> {
  return new Set(isDayOff ? [] : hours.filter((row) => row.rulesOn).map((row) => row.memberId));
}

/**
 * The routine days, one selection for the Owner's Today row and Approvals → Attendance's
 * "Approve 5 on time…" (owner 19 Dec 2026): today's on-time Present days (`isRoutineDay`)
 * when there are two or more, else none; every other day stays its own row.
 */
export function routineSelection(
  days: readonly PendingDay[],
  today: string,
  setHours: ReadonlySet<string>,
): { routine: PendingDay[]; rest: PendingDay[] } {
  const all = days.filter((day) =>
    isRoutineDay(day, day.workDate === today && setHours.has(day.memberId)),
  );
  const routine = all.length >= 2 ? all : [];
  const ids = new Set(routine.map((day) => day.id));
  return { routine, rest: days.filter((day) => !ids.has(day.id)) };
}

/**
 * Whether two or more days could be routine before the hours are known (the same rule with set
 * hours assumed): Approvals reads today's hours only then.
 */
export function mayHaveRoutineDays(days: readonly PendingDay[], today: string): boolean {
  return days.filter((day) => day.workDate === today && isRoutineDay(day, true)).length >= 2;
}

/** "3 days, all on time": the folded row's words. */
export function routineDaysLabel(count: number): string {
  return `${count} ${count === 1 ? "day" : "days"}, all on time`;
}

/** "Started 9:12 am" (3b.1), or nothing recorded. */
export function pendingStart(day: Pick<PendingDay, "startedAt">): {
  label: "Started";
  value: string;
} {
  if (day.startedAt) return { label: "Started", value: clockTime(day.startedAt) };
  return { label: "Started", value: "Not recorded" };
}

/** A late start's own line in the panel: by how much, and why if they said ("31 min · “Rain”"). */
export function pendingLate(
  day: Pick<PendingDay, "lateMinutes" | "lateReason">,
): { label: "Late"; value: string }[] {
  if (!day.lateMinutes) return [];
  const by = minutesWords(day.lateMinutes);
  return [{ label: "Late", value: day.lateReason ? `${by} · “${day.lateReason}”` : by }];
}

/**
 * When the day began, as the panel lists it: "Started 9:12 am" and a Late with its reason; for one tried
 * with no network (v7.2) first the phone's word, "First tried 9:52 am, no network (phone time)", with how
 * far its clock was off when that is worth knowing, then "Started 10:22 am · 22 min late"; a cleared Late
 * keeps what it was.
 */
export function pendingTimes(
  day: Pick<
    PendingDay,
    | "startedAt"
    | "lateMinutes"
    | "lateReason"
    | "phoneTry"
    | "clearedMinutes"
    | "asked"
    | "decided"
    | "submittedChoice"
  >,
): { label: string; value: string }[] {
  const start = pendingStart(day);
  if (!day.phoneTry) return [start, ...pendingLate(day), ...pendingAsked(day)];
  const { triedAt, clockOffSeconds } = day.phoneTry;
  const off = Math.abs(clockOffSeconds);
  // Their own words, unless they left the sentence the phone filled in: the line above says it.
  const reason = day.lateReason === offlineTryReason(triedAt) ? null : day.lateReason;
  return [
    { label: "First tried", value: `${clockTime(triedAt)}, no network (phone time)` },
    ...(off >= CLOCK_OFF_SECONDS
      ? [{ label: "Their phone's clock", value: `${minutesWords(Math.round(off / 60))} off` }]
      : []),
    day.lateMinutes
      ? { ...start, value: `${start.value} · ${minutesWords(day.lateMinutes)} late` }
      : start,
    ...(day.lateMinutes && reason ? [{ label: "Reason", value: `“${reason}”` }] : []),
    ...(day.clearedMinutes
      ? [{ label: "Late", value: `Cleared · was ${minutesWords(day.clearedMinutes)}` }]
      : []),
    ...pendingAsked(day),
  ];
}

/**
 * The ask to leave early in the opened day (owner, 31 Dec 2026): when they asked, then the end they tapped, or
 * the one the day gets with Approve, and why in their words.
 */
export function pendingAsked(
  day: Pick<PendingDay, "asked" | "decided" | "submittedChoice">,
): { label: string; value: string }[] {
  if (!day.asked) return [];
  const { at, reason, leftAt, endedAt } = day.asked;
  const end = leftAt
    ? [{ label: "Left, not answered", value: clockTime(leftAt) }]
    : endedAt
      ? [{ label: "Ended", value: clockTime(endedAt) }]
      : // Approving a proposed absence is the day alone, and gives it no end.
        saysAsked(day)
        ? [{ label: "End, once approved", value: clockTime(at) }]
        : [];
  return [
    { label: "Asked to leave", value: clockTime(at) },
    ...end,
    { label: "Reason", value: `“${reason}”` },
  ];
}

/** What approving the day would record: the choice, or the proposed absence. */
export function pendingOutcome(
  day: Pick<PendingDay, "submittedChoice" | "finalStatus">,
): DayStatus {
  return day.submittedChoice ?? day.finalStatus ?? "absent";
}

/** What the opened day says first: what they chose or MaxOff proposed; on a day decided before, what it is. */
export function pendingWas(day: PendingDay): { label: string; value: string } {
  // Open again, with nothing chosen or proposed yet: a leave taken back after they started.
  if (day.decided && !day.finalStatus) return { label: "The day", value: "Not decided yet" };
  if (day.decided && day.finalStatus) {
    return { label: "The day was", value: STATUS_LABELS[day.finalStatus] };
  }
  return {
    label: day.submittedChoice ? `${displayName(day.memberName)} chose` : "Proposed",
    value: pendingLabel(day),
  };
}

/** "Present", "Absent (proposed)", "Present on a leave day". */
export function pendingLabel(day: PendingDay): string {
  if (day.submittedChoice === null) return `${STATUS_LABELS.absent} (proposed)`;
  const label = STATUS_LABELS[day.submittedChoice];
  if (day.onApprovedLeave && day.submittedChoice === "present") return `${label} on a leave day`;
  if (day.isDayOff && day.submittedChoice === "present") return `${label} on a day off`;
  return label;
}

/**
 * What a waiting day is, on the Owner's Approvals (owner 22 Dec 2026): "Absent (proposed)", "31 min late",
 * "Day off worked", "Half day", "Present". "(proposed)" stays on the line (owner 9 Oct, again 23 Dec 2026):
 * MaxOff marked that absence itself, and it does not count until it is approved.
 */
function pendingWhat(day: PendingDay): string {
  if (saysAsked(day)) return askedLabel(day);
  if (day.submittedChoice !== "present" || day.onApprovedLeave) return pendingLabel(day);
  if (day.lateMinutes) return `${minutesWords(day.lateMinutes)} late`;
  return day.isDayOff ? "Day off worked" : STATUS_LABELS.present;
}

/**
 * Whether the line says so, and so is the ask's: its Approve and Correct… settle that too. An absence MaxOff proposed
 * (their half day was cancelled, say) keeps "Absent (proposed)" (owner, 9 Oct and 23 Dec 2026) and is the day alone:
 * the opened day says that they asked, and once the day is decided the ask has its own line.
 */
export const saysAsked = (
  day: Pick<PendingDay, "asked" | "decided" | "submittedChoice">,
): boolean => Boolean(day.asked) && (day.decided === true || day.submittedChoice !== null);

const LATE_ASKED = "Late, leaving early";
/** "Leaving early", "Late, leaving early": the day's one fact once it is over (owner, 31 Dec 2026). */
function askedLabel(day: Pick<PendingDay, "lateMinutes">): string {
  return day.lateMinutes ? LATE_ASKED : "Leaving early";
}

/** An Approvals row's one fact: "Absent (proposed) · Fri 18", "31 min late · Sat 19", "Present · Today". */
export function pendingShort(day: PendingDay, today: string): string {
  const when = day.workDate === today ? "Today" : formatShortDay(day.workDate, today);
  const what = pendingWhat(day);
  // The longest of them, on a day of another month ("Tue 29 Dec"), would take a second row on a phone; it is one row
  // (owner, 31 Dec 2026), so there it goes without its weekday, which is in the opened day.
  if (what === LATE_ASKED && day.workDate.slice(0, 7) !== today.slice(0, 7)) {
    return `${what} · ${formatIST(istDayStart(day.workDate), "d MMM")}`;
  }
  return `${what} · ${when}`;
}

/**
 * The Owner's Today row's one fact (owner 2026-10-09; calmer since 22 Dec 2026): what, and when.
 * Today's day says when they started ("Present · started 10:12 am": it is here because it is not on
 * time), an earlier one which day ("Absent (proposed) · Thu 8", with the month when it is another) and
 * when they started, so a late start never reads as any other day beside Approve ("Present · Wed 7,
 * started 2:05 pm"; put back on 23 Dec 2026). An absence is only proposed until he approves it, and
 * Today says so.
 */
export function pendingDetail(day: PendingDay, today: string): string {
  // A day somebody asked to leave early on says the same as on Approvals, in one line.
  if (saysAsked(day)) return pendingShort(day, today);
  const started = day.startedAt ? `started ${formatTime(day.startedAt)}` : null;
  const when =
    day.workDate === today
      ? (started ?? "today")
      : [formatShortDay(day.workDate, today), started].filter(Boolean).join(", ");
  return `${pendingLabel(day)} · ${when}`;
}

/** "Approved Asha's present", for the Undo toast. */
export function approvedLabel(day: PendingDay): string {
  if (day.decided) return `Approved ${displayName(day.memberName)}'s early leave`;
  return `Approved ${displayName(day.memberName)}'s ${STATUS_LABELS[pendingOutcome(day)].toLowerCase()}`;
}

/** An ask to leave early nobody answered: one somebody is waiting on, or one whose day is over, as that day's line. */
export type UnansweredAsk = { waiting: EarlyLeaveRequest } | { day: PendingDay };

/**
 * The asks beside the waiting days: who is waiting now, and every day with a line, oldest first. A waiting day whose
 * ask is over is one line, the ask's; so is a day decided before, and one the list of days didn't bring.
 */
export function splitAsks(
  days: readonly PendingDay[],
  asks: readonly UnansweredAsk[],
): { waiting: EarlyLeaveRequest[]; days: PendingDay[] } {
  const over = asks.flatMap((ask) => ("day" in ask ? [ask.day] : []));
  const asked = new Set(over.map(dayIdOf));
  return {
    waiting: asks.flatMap((ask) => ("waiting" in ask ? [ask.waiting] : [])),
    days: sortPending([...days.filter((day) => !asked.has(day.id)), ...over]),
  };
}

/** Oldest first inside the group (PRODUCT "Approvals"): by date, then by when it was sent. */
export function sortPending<T extends Pick<PendingDay, "workDate" | "submittedAt" | "id">>(
  days: readonly T[],
): T[] {
  return [...days].sort(
    (a, b) =>
      a.workDate.localeCompare(b.workDate) ||
      (a.submittedAt ?? "").localeCompare(b.submittedAt ?? "") ||
      a.id.localeCompare(b.id),
  );
}

/** One row of `attendance_today_detail()` (3b.1; DATA-MODEL §3). */
export type TodayPerson = {
  memberId: string;
  name: string;
  jobTitle: string | null;
  /** Attendance has begun (the IST day after joining). */
  started: boolean;
  dayId: string | null;
  state: AttendanceState | null;
  finalStatus: DayStatus | null;
  submittedChoice: AttendanceChoice | null;
  /** The Start day and End day taps (3b.1). */
  startedAt: string | null;
  endedAt: string | null;
  endNotRecorded: boolean;
  overtimeFlag: boolean;
  isDayOff: boolean;
  onLeave: boolean;
  leaveType: LeaveType | null;
};

/**
 * One row of `attendance_today_detail()` or `attendance_end_not_recorded_yesterday()` exactly as
 * PostgREST answers it (the same columns). A person with no day yet has nulls in the day's columns,
 * which the generated types do not say, so every column is read as possibly null.
 */
export type TodayDetailRow = {
  member_id: string | null;
  full_name: string | null;
  job_title: string | null;
  started: boolean | null;
  day_id: string | null;
  state: AttendanceState | null;
  final_status: DayStatus | null;
  submitted_choice: AttendanceChoice | null;
  proposed_by_system?: boolean | null;
  overtime_flag: boolean | null;
  is_day_off: boolean | null;
  on_leave: boolean | null;
  leave_type: LeaveType | null;
  started_at: string | null;
  ended_at: string | null;
  end_not_recorded: boolean | null;
};

/** A row of the day reads as Today's line and the board use it. */
export function todayPersonFromRow(row: TodayDetailRow): TodayPerson {
  return {
    memberId: row.member_id ?? "",
    name: displayName(row.full_name, ""),
    jobTitle: row.job_title,
    started: row.started ?? false,
    dayId: row.day_id,
    state: row.state,
    finalStatus: row.final_status,
    submittedChoice: row.submitted_choice,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    endNotRecorded: row.end_not_recorded ?? false,
    overtimeFlag: row.overtime_flag ?? false,
    isDayOff: row.is_day_off ?? false,
    onLeave: row.on_leave ?? false,
    leaveType: row.leave_type,
  };
}

/** The board's first four groups, in the order the Owner acts on them (owner decision 2026-09-24). */
export const TODAY_BUCKETS = ["waiting", "not_chosen", "present", "on_leave"] as const;
export type TodayBucket = (typeof TODAY_BUCKETS)[number];

/**
 * The board's groups: those four, then **Absent** (a decided absence needs nothing from the Owner,
 * but the board never drops anyone; owner decision 2026-09-24).
 */
export const BOARD_BUCKETS = [...TODAY_BUCKETS, "absent"] as const;
export type BoardBucket = (typeof BOARD_BUCKETS)[number];

/** What today is counted by: the board's groups, and yesterday's days with no End day recorded. */
export type TodayCount = BoardBucket | "end_not_recorded";

/**
 * Colour by urgency (kickoff 6 decision 24): amber for "have a look", red for a problem, the rest
 * neutral. Never colour alone: the dot and the words always go together.
 */
export type CountTone = "attention" | "danger" | "neutral";

/** One thing the Owner's Today says about attendance: "5 not started" and its tone. */
export type AttendanceFact = { key: string; words: string; tone: CountTone };

/**
 * Attendance on the Owner's Today, **one line** (owner 22 Dec 2026): who is in, then only what is
 * out of the ordinary, each above zero: "5 not started" (amber), "2 absent" and "1 didn't end
 * yesterday" (red), "1 late". The days waiting for the Owner are Needs you's and who is on leave is
 * Team today's, so neither is said twice. A day off says so, and counts only who came in.
 */
export function attendanceFacts(
  summary: Pick<TodaySummary, "isDayOff" | "counts" | "in">,
  late: number,
): AttendanceFact[] {
  const { counts, isDayOff } = summary;
  const facts: (AttendanceFact & { shown: boolean })[] = [
    { key: "day_off", words: "Day off", tone: "neutral", shown: isDayOff },
    {
      key: "in",
      words: `${summary.in} in`,
      tone: "neutral",
      shown: summary.in > 0 || !isDayOff,
    },
    {
      key: "not_chosen",
      words: `${counts.not_chosen} not started`,
      tone: "attention",
      shown: counts.not_chosen > 0,
    },
    { key: "absent", words: `${counts.absent} absent`, tone: "danger", shown: counts.absent > 0 },
    {
      key: "end_not_recorded",
      words: `${counts.end_not_recorded} didn't end yesterday`,
      tone: "danger",
      shown: counts.end_not_recorded > 0,
    },
    { key: "late", words: `${late} late`, tone: "neutral", shown: late > 0 },
  ];
  return facts.filter((fact) => fact.shown).map(({ key, words, tone }) => ({ key, words, tone }));
}

const LEAVE_STATUSES: readonly DayStatus[] = ["leave", "half_day", "comp_leave"];

/**
 * Whether the person is expected today: attendance has started (not their joining day), and it
 * is a working day or they came in anyway. Everyone expected is on the board exactly once.
 */
export function expectedToday(person: TodayPerson): boolean {
  return person.started && (!person.isDayOff || person.dayId !== null);
}

/**
 * Where one person sits today, or null when they are not expected (`expectedToday`). A decided
 * absence is `absent`. Waiting beats everything: a Present on a
 * leave day waits for the Owner like any other.
 */
export function todayBucket(person: TodayPerson): BoardBucket | null {
  if (!expectedToday(person)) return null;
  if (person.state === "pending_review") return "waiting";
  const outcome = person.finalStatus;
  if (person.state === "approved" || person.state === "corrected") {
    if (outcome === "present") return "present";
    if (outcome !== null && LEAVE_STATUSES.includes(outcome)) return "on_leave";
    return "absent";
  }
  // No choice yet (no day, or awaiting_choice): approved leave covers them, or they are expected.
  if (person.onLeave && person.dayId === null) return "on_leave";
  return "not_chosen";
}

export type TodaySummary = {
  isDayOff: boolean;
  /**
   * The day's counts: the four groups, the decided absences, and the people whose End day was not
   * recorded **yesterday** and whose day the Owner has not decided yet (decision 24, amended by the
   * owner 2026-10-08: `attendance_end_not_recorded_yesterday()`, from the End-day cutoff on).
   */
  counts: Record<TodayCount, number>;
  /**
   * v3.2 (one truth spec §A): who is in: started and not decided away (`attendanceIsIn`: a started
   * day waiting for the Owner counts as in, never as Present).
   */
  in: number;
  /** Everyone expected today, grouped in `BOARD_BUCKETS` order, by name within each. */
  board: { bucket: BoardBucket; people: TodayPerson[] }[];
};

/**
 * Today's line and the board from one read. On a day off the line says "Day off" and counts only
 * those who came in: `todayBucket` already leaves out whoever did not. "End of day not recorded"
 * counts `unendedYesterday` (decision 24 amended, 2026-10-08): yesterday's started days with no End
 * day the Owner has not decided, read from the cutoff on; today's own days never carry the flag
 * (the 00:00 job sets it on the day that ended).
 */
export function summariseToday(
  people: readonly TodayPerson[],
  isDayOff: boolean,
  unendedYesterday: readonly TodayPerson[] = [],
): TodaySummary {
  const counts: Record<TodayCount, number> = {
    waiting: 0,
    not_chosen: 0,
    present: 0,
    on_leave: 0,
    absent: 0,
    end_not_recorded: unendedYesterday.length,
  };
  const grouped = new Map<BoardBucket, TodayPerson[]>(BOARD_BUCKETS.map((b) => [b, []]));
  let inToday = 0;
  for (const person of people) {
    const bucket = todayBucket(person);
    if (bucket === null) continue;
    counts[bucket] += 1;
    if (
      person.state !== null &&
      attendanceIsIn({
        state: person.state,
        finalStatus: person.finalStatus,
        startedAt: person.startedAt,
      })
    ) {
      inToday += 1;
    }
    grouped.get(bucket)?.push(person);
  }
  const board = BOARD_BUCKETS.flatMap((bucket) => {
    const list = (grouped.get(bucket) ?? []).sort(
      (a, b) => a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId),
    );
    return list.length > 0 ? [{ bucket, people: list }] : [];
  });
  return { isDayOff, counts, in: inToday, board };
}

/** One person's waiting days, folded into one row on the Owner's Today (L8). */
export type PendingPersonDays = {
  memberId: string;
  memberName: string;
  days: PendingDay[];
  /** "5 days proposed absent", "2 days present", "3 days to review" (mixed). */
  label: string;
};

/** A row of the Owner's Today Needs you: one day, or one person's several days (L8). */
export type PendingDayRow =
  { kind: "day"; day: PendingDay } | { kind: "person"; person: PendingPersonDays };

/** What the folded row says the days are, in the words of `pendingLabel`. */
function personDaysLabel(days: readonly PendingDay[]): string {
  const label = (day: PendingDay) => (saysAsked(day) ? askedLabel(day) : pendingLabel(day));
  const labels = new Set(days.map(label));
  const count = `${days.length} days`;
  if (labels.size > 1) return `${count} to review`;
  if (days.every((day) => day.submittedChoice === null)) {
    return `${count} proposed ${STATUS_LABELS.absent.toLowerCase()}`;
  }
  return `${count} ${label(days[0]!).toLowerCase()}`;
}

/**
 * The Owner's Today folds a person's waiting days into one row (L8, UX review 2026-10-21: five
 * near-identical "PShetty · Absent (proposed)" rows become "PShetty · 5 days proposed absent ·
 * Review"). A person with one day keeps the ordinary row (Approve with Undo). Rows keep the
 * order of each person's oldest day (the input is oldest first, `sortPending`).
 */
export function pendingDayRows(days: readonly PendingDay[]): PendingDayRow[] {
  const byMember = new Map<string, PendingDay[]>();
  for (const day of days) {
    const list = byMember.get(day.memberId) ?? [];
    list.push(day);
    byMember.set(day.memberId, list);
  }
  return [...byMember.values()].map((list): PendingDayRow => {
    const first = list[0]!;
    if (list.length === 1) return { kind: "day", day: first };
    return {
      kind: "person",
      person: {
        memberId: first.memberId,
        memberName: first.memberName,
        days: list,
        label: personDaysLabel(list),
      },
    };
  });
}
