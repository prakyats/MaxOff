import { formatIST, istDayStart } from "@/core/time";

/**
 * Comp leave credits (PRODUCT §4.3a, 3b.2): what the Owner granted, what is left of it, and how
 * the app says so. The status is **derived**, exactly as the database derives it (DATA-MODEL §3
 * `comp_leave_credits`): nothing stores "expired". Pure, so it is unit-tested.
 */

export type CompCredit = {
  id: string;
  days: number;
  usedDays: number;
  reservedDays: number;
  grantedOn: string;
  expiresOn: string;
  /** The Owner's optional note, shown to the member. */
  note: string | null;
  /** The extra-work note it answered, when it did (a standalone grant has none). */
  noteId: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
};

export type CompCreditStatus = "available" | "reserved" | "used" | "expired" | "revoked";

/** The free days on one credit today: nothing once revoked or past its last day. */
export function creditFree(credit: CompCredit, today: string): number {
  if (credit.revokedAt || credit.expiresOn < today) return 0;
  return credit.days - credit.usedDays - credit.reservedDays;
}

/**
 * revoked → used (all of it taken) → expired (its last day has passed; whatever was left is lost) →
 * reserved (a request waits on the rest) → available.
 */
export function creditStatus(credit: CompCredit, today: string): CompCreditStatus {
  if (credit.revokedAt) return "revoked";
  if (credit.usedDays >= credit.days) return "used";
  if (credit.expiresOn < today) return "expired";
  if (credit.reservedDays > 0 && creditFree(credit, today) <= 0) return "reserved";
  return "available";
}

export const CREDIT_STATUS_LABELS: Record<CompCreditStatus, string> = {
  available: "Available",
  reserved: "Waiting on a request",
  used: "Used",
  expired: "Expired",
  revoked: "Revoked",
};

/** The colour of a credit's dot, in the status vocabulary the app already colours. */
export const CREDIT_DOTS: Record<CompCreditStatus, string> = {
  available: "approved",
  reserved: "pending_review",
  used: "none",
  expired: "none",
  revoked: "cancelled",
};

/** "½", "1", "1½", "2": days of comp leave in the words the screens use. */
export function formatDays(days: number): string {
  const whole = Math.floor(days);
  const half = days - whole >= 0.5;
  if (whole === 0) return half ? "½" : "0";
  return half ? `${whole}½` : String(whole);
}

/** "½ day", "1 day", "1½ days". */
export function daysLabel(days: number): string {
  return `${formatDays(days)} ${days === 1 || days === 0.5 ? "day" : "days"}`;
}

/** "use by 30 Sep". */
export function expiryLabel(expiresOn: string): string {
  return `use by ${formatIST(istDayStart(expiresOn), "d MMM")}`;
}

/**
 * The balance beside its own name: "1 day · use by 30 Oct", or "None" (the Owner's attendance Review panel,
 * B4; a member's Attendance and Extra work, and the Owner's page of a person, 23 Dec 2026). With two last days
 * each is said, the first to end first: "1 day by 31 Dec, 1 day by 31 Jan" (v5.1.0).
 */
export function compBalanceWords(balance: CompBalance): string {
  if (balance.availableDays <= 0 || !balance.useBy) return "None";
  if (balance.parts && balance.parts.length > 1) {
    return balance.parts
      .map((part) => `${daysLabel(part.days)} by ${formatIST(istDayStart(part.useBy), "d MMM")}`)
      .join(", ");
  }
  return `${daysLabel(balance.availableDays)} · ${expiryLabel(balance.useBy)}`;
}

/** One date the leave form may offer for comp leave, with the free days valid on it. */
export type CompDate = { date: string; availableDays: number };

/**
 * The balance the leave form and the cards show (`comp_leave_balance()`). The leave form also
 * gets `dates` (`comp_leave_dates()`, 3b review): the working days it may offer, so a weekly day
 * off or a holiday is never on the list. `useBy` is the latest last day; `parts` is there only when the days have
 * different ones.
 */
export type CompBalance = {
  availableDays: number;
  useBy: string | null;
  dates?: CompDate[];
  parts?: { days: number; useBy: string }[];
};

/** The dates a full (1 day), a half comp day or a split day (½ comp + ½ leave) can be taken on. */
export function compDatesFor(dates: readonly CompDate[], kind: CompLeaveKind): string[] {
  const needed = kind === "comp_full" ? 1 : 0.5;
  return dates.filter((entry) => entry.availableDays >= needed).map((entry) => entry.date);
}

/** "Mon 29 Sep": a date in the comp leave list. */
export function compDateLabel(date: string): string {
  return formatIST(istDayStart(date), "EEE d MMM");
}

/**
 * "Comp leave: 1½ days · use by 30 Sep": the line above the Leave requests tab (5B decision 2),
 * only when the member has a credit to use; null otherwise.
 */
export function compLeaveLine(balance: CompBalance): string | null {
  if (balance.availableDays <= 0 || !balance.useBy) return null;
  return `Comp leave: ${compBalanceWords(balance)}`;
}

/** One credit as a row: "1 day · granted 12 Sep · Available (use by 30 Sep)". */
export function describeCredit(
  credit: CompCredit,
  today: string,
): { title: string; detail: string; status: CompCreditStatus } {
  const status = creditStatus(credit, today);
  const granted = `granted ${formatIST(istDayStart(credit.grantedOn), "d MMM")}`;
  const free = creditFree(credit, today);
  const parts: string[] = [];
  if (status === "available" && free < credit.days) parts.push(`${formatDays(free)} left`);
  if (status === "available" || status === "reserved") parts.push(expiryLabel(credit.expiresOn));
  if (status === "expired" && credit.usedDays > 0) {
    parts.push(`${formatDays(credit.usedDays)} used, the rest expired`);
  }
  return {
    title: `${daysLabel(credit.days)} · ${granted}`,
    detail: parts.join(" · "),
    status,
  };
}

/**
 * What the Owner wrote on a credit, said as theirs ("The Owner's" to the member, "Your" to the Owner): the
 * note given with it, and why it was taken back.
 */
export function creditNotes(
  credit: Pick<CompCredit, "note" | "revokeReason">,
  whose: "The Owner's" | "Your",
): string[] {
  return [
    ...(credit.note ? [`${whose} note: ${credit.note}`] : []),
    ...(credit.revokeReason ? [`${whose} reason: ${credit.revokeReason}`] : []),
  ];
}

/**
 * The comp leave kinds the leave form may offer, given the balance (decision 16). v2.0.1:
 * `comp_split` is "Full day: ½ comp + ½ leave" (`leave_submit_split`), one date whose comp half
 * draws ½ credit and whose other half is ordinary leave.
 */
export type CompLeaveKind = "comp_full" | "comp_half" | "comp_split";

export function compKindsAvailable(balance: CompBalance): CompLeaveKind[] {
  const kinds: CompLeaveKind[] = [];
  if (balance.availableDays >= 1) kinds.push("comp_full");
  if (balance.availableDays >= 0.5) kinds.push("comp_half");
  // The split day needs ½ credit valid on a working date: with the date list, on one of its dates.
  if (
    balance.availableDays >= 0.5 &&
    (!balance.dates || compDatesFor(balance.dates, "comp_split").length > 0)
  ) {
    kinds.push("comp_split");
  }
  return kinds;
}

export const COMP_KIND_LABELS: Record<CompLeaveKind, string> = {
  comp_full: "Comp leave (1 day)",
  comp_half: "Comp leave, half day (½)",
  comp_split: "Full day: ½ comp + ½ leave",
};
