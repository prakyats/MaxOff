import { attendanceIsIn } from "@/core/lib/one-truth";
import type { AttendanceChoice, AttendanceState, DayStatus, LeaveType } from "./choices";
import { STATUS_LABELS } from "./choices";
import { clockTime } from "./history";
import { minutesWords } from "./hours";
import { displayName } from "@/core/lib/display-name";
import { formatShortDay, formatTime } from "@/core/time";

/**
 * The Owner's side of attendance (task 2.4, WORKFLOWS §1 "Settled in 2.4"): the days waiting in
 * Approvals, and today's card and people board.
 */

/** A day waiting for the Owner (`pending_review`), as the Attendance group shows it. */
export type PendingDay = {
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
  note: string | null;
  submittedAt: string | null;
  /**
   * The row's last change: for the 23:59 job's proposed absence (no `submittedAt`), when the job
   * put it in front of the Owner (the Owner's Today's "waiting …", owner 2026-10-09).
   */
  updatedAt: string;
};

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

/** What approving the day would record: the choice, or the proposed absence. */
export function pendingOutcome(
  day: Pick<PendingDay, "submittedChoice" | "finalStatus">,
): DayStatus {
  return day.submittedChoice ?? day.finalStatus ?? "absent";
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
  if (day.submittedChoice !== "present" || day.onApprovedLeave) return pendingLabel(day);
  if (day.lateMinutes) return `${minutesWords(day.lateMinutes)} late`;
  return day.isDayOff ? "Day off worked" : STATUS_LABELS.present;
}

/** An Approvals row's one fact: "Absent (proposed) · Fri 18", "31 min late · Sat 19", "Present · Today". */
export function pendingShort(day: PendingDay, today: string): string {
  const when = day.workDate === today ? "Today" : formatShortDay(day.workDate, today);
  return `${pendingWhat(day)} · ${when}`;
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
  const started = day.startedAt ? `started ${formatTime(day.startedAt)}` : null;
  const when =
    day.workDate === today
      ? (started ?? "today")
      : [formatShortDay(day.workDate, today), started].filter(Boolean).join(", ");
  return `${pendingLabel(day)} · ${when}`;
}

/** "Approved Asha's present", for the Undo toast. */
export function approvedLabel(day: PendingDay): string {
  return `Approved ${displayName(day.memberName)}'s ${STATUS_LABELS[pendingOutcome(day)].toLowerCase()}`;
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

export const TODAY_BUCKET_LABELS: Record<BoardBucket, string> = {
  waiting: "Waiting for a decision",
  // "Not started" everywhere the Owner sees it (kickoff 6 decision 24, owner 2026-10-07).
  not_chosen: "Not started",
  present: "Present",
  on_leave: "On leave",
  absent: "Absent",
};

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

/** The status word on a board row: the day's outcome or choice, never a raw state. */
export function boardStatus(person: TodayPerson, bucket: BoardBucket): string {
  if (bucket === "waiting") {
    return person.submittedChoice
      ? STATUS_LABELS[person.submittedChoice]
      : `${STATUS_LABELS.absent} (proposed)`;
  }
  if (bucket === "on_leave") {
    const status = person.finalStatus ?? person.leaveType;
    return status ? STATUS_LABELS[status] : STATUS_LABELS.leave;
  }
  if (bucket === "not_chosen") return "Not started";
  if (bucket === "absent") return STATUS_LABELS.absent;
  return STATUS_LABELS.present;
}

/** The day's start and end (the Start day and End day taps) and its flags, for the board row's second line. */
export function boardDetail(person: TodayPerson): string {
  const parts: string[] = [];
  if (person.startedAt) parts.push(`Started ${clockTime(person.startedAt)}`);
  if (person.endedAt) parts.push(`Ended ${clockTime(person.endedAt)}`);
  if (person.endNotRecorded) parts.push("End not recorded");
  if (person.overtimeFlag) parts.push("Overtime");
  if (person.isDayOff && person.startedAt) parts.push("Day off");
  return parts.join(" · ") || (person.jobTitle ?? "");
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
  const labels = new Set(days.map(pendingLabel));
  const count = `${days.length} days`;
  if (labels.size > 1) return `${count} to review`;
  if (days.every((day) => day.submittedChoice === null)) {
    return `${count} proposed ${STATUS_LABELS.absent.toLowerCase()}`;
  }
  return `${count} ${pendingLabel(days[0]!).toLowerCase()}`;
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
