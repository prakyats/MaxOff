import { formatRupees } from "@/core/lib/rupees";
import { addISTDays, formatIST, formatShortDay, istDayStart } from "@/core/time";

/** Moved to core in v2.1 so revenue shares it; kept here so the module's own imports stay put. */
export { formatRupees };

/**
 * Expense claims (PRODUCT §4.18, WORKFLOWS §2a, task 3b.3): the states, the claim window, the
 * receipt rule and how an amount reads. Zod-free, so client components use it without bundling
 * the schemas (task 2.8). The database is the rule; these mirror it for the form and the screens.
 */

export const CLAIM_STATES = ["submitted", "approved", "rejected", "withdrawn", "paid"] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];

export function isClaimState(value: unknown): value is ClaimState {
  return typeof value === "string" && (CLAIM_STATES as readonly string[]).includes(value);
}

/** A claim as its claimant and the Owner read it. */
export type ExpenseClaim = {
  id: string;
  memberId: string;
  expenseDate: string;
  amount: number;
  categoryName: string;
  note: string;
  receiptFileId: string | null;
  state: ClaimState;
  decisionReason: string | null;
  paidOn: string | null;
  createdAt: string;
};

/** An expense category the form offers (list_items `expense_category`, the Owner's list). */
export type ExpenseCategory = { id: string; name: string };

/** What the claim form needs: the active categories and the receipt amount. */
export type ClaimSetup = { categories: ExpenseCategory[]; receiptAbove: number };

/** At most this many characters in a claim's note (the database's check). */
export const CLAIM_NOTE_MAX_LENGTH = 500;
/** `numeric(12,2)`: anything at or above this cannot be stored. */
export const CLAIM_AMOUNT_LIMIT = 10_000_000_000;
/** The last day of a month on which last month's expenses may still be claimed (decision 24). */
export const CLAIM_GRACE_DAYS = 5;

/**
 * The dates a claim may carry on `today` (IST), both inclusive: this month, or last month too
 * through the 5th; never the future. The mirror of `app.expense_window_start()`.
 */
export function claimWindow(today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  if (day > CLAIM_GRACE_DAYS) return { from: `${month}-01`, to: today };
  const lastOfPrevious = addISTDays(`${month}-01`, -1);
  return { from: `${lastOfPrevious.slice(0, 7)}-01`, to: today };
}

/** Whether a date may be claimed on `today`. */
export function inClaimWindow(date: string, today: string): boolean {
  const { from, to } = claimWindow(today);
  return date >= from && date <= to;
}

/** A receipt is needed **above** the Owner's amount (₹500 exactly needs none). */
export function receiptRequired(amount: number, receiptAbove: number): boolean {
  return amount > receiptAbove;
}

/**
 * The typed amount as rupees, or null when it is not one: digits with an optional comma
 * grouping, at most two decimals, above zero and storable. "1,200.50" → 1200.5.
 */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!(value > 0) || value >= CLAIM_AMOUNT_LIMIT) return null;
  return value;
}

/** "Sat, 27 Sep". */
export function claimDate(date: string): string {
  return formatIST(istDayStart(date), "EEE, d MMM");
}

/**
 * An Approvals row's one fact (owner 22 Dec 2026): how much and what for ("₹385 · Food"). The day and the
 * receipt (or "No receipt photo.") are in its panel, where it is approved.
 */
export function claimShort(claim: Pick<ExpenseClaim, "amount" | "categoryName">): string {
  return `${formatRupees(claim.amount)} · ${claim.categoryName}`;
}

/**
 * The Owner's Today row's fact (owner 2026-10-09; calmer since 22 Dec 2026): the same, then the day it was
 * spent (put back on 23 Dec 2026) and "No receipt" when there is none ("₹385 · Food · Thu 8 · No receipt").
 */
export function claimDetail(
  claim: Pick<ExpenseClaim, "amount" | "categoryName" | "expenseDate" | "receiptFileId">,
  today: string,
): string {
  const spent = `${claimShort(claim)} · ${formatShortDay(claim.expenseDate, today)}`;
  return claim.receiptFileId ? spent : `${spent} · No receipt`;
}

/** "3 Oct 2026". */
function longDate(date: string): string {
  return formatIST(istDayStart(date), "d MMM yyyy");
}

/**
 * How a claim stands, in the claimant's words, and the status key its dot takes (a DATA-MODEL §0
 * value with the right tone: a paid claim reads as `completed`, the same success tone).
 */
export function claimOutcome(claim: Pick<ExpenseClaim, "state" | "decisionReason" | "paidOn">): {
  status: Exclude<ClaimState, "paid"> | "completed";
  text: string;
} {
  switch (claim.state) {
    case "submitted":
      return { status: "submitted", text: "Waiting for the Owner" };
    case "approved":
      return { status: "approved", text: "Approved · not paid yet" };
    case "paid":
      return {
        status: "completed",
        text: claim.paidOn ? `Paid on ${longDate(claim.paidOn)}` : "Paid",
      };
    case "rejected":
      return { status: "rejected", text: "Rejected" };
    case "withdrawn":
      return { status: "withdrawn", text: "Withdrawn" };
  }
}

/** "Travel · Sat, 27 Sep". */
export function claimTitle(claim: Pick<ExpenseClaim, "categoryName" | "expenseDate">): string {
  return `${claim.categoryName} · ${claimDate(claim.expenseDate)}`;
}

/** What the claimant may do with a claim: withdraw while it waits (WORKFLOWS §2a). */
export function claimActions(claim: Pick<ExpenseClaim, "state">): { withdraw: boolean } {
  return { withdraw: claim.state === "submitted" };
}

/** The approved, not yet paid part of a list of claims: the month summary's expense line. */
export function unpaidTotal(claims: readonly Pick<ExpenseClaim, "state" | "amount">[]): {
  total: number;
  count: number;
} {
  let total = 0;
  let count = 0;
  for (const claim of claims) {
    if (claim.state !== "approved") continue;
    // Paise as integers, so the sum of 0.1 + 0.2 is 0.30, not 0.30000000000000004.
    total += Math.round(claim.amount * 100);
    count += 1;
  }
  return { total: total / 100, count };
}

/** "3 claims", "1 claim". */
export function claimsLabel(count: number): string {
  return `${count} ${count === 1 ? "claim" : "claims"}`;
}

/**
 * v3.7 the Reports landing's expenses row: the approved claims not yet paid, in paise (so the sum
 * adds up exactly), how many, and how many of them are dated before this month.
 */
export function unpaidSoFar(
  claims: readonly { amount: number; expenseDate: string }[],
  monthFirst: string,
): { paise: number; count: number; earlier: number } {
  let paise = 0;
  let earlier = 0;
  for (const claim of claims) {
    paise += Math.round(claim.amount * 100);
    if (claim.expenseDate < monthFirst) earlier += 1;
  }
  return { paise, count: claims.length, earlier };
}

/**
 * Where the landing's expenses row leads (owner, 10 Dec 2026): one person to pay → that person's
 * month (Mark paid is there); several → Month's "Expenses to pay" card.
 */
export function expensesRowHref(claims: readonly { memberId: string }[]): string {
  const people = new Set(claims.map((claim) => claim.memberId));
  const [only] = people;
  return people.size === 1 && only ? `/people/${only}/month` : "/reports/month#expenses-to-pay";
}

/**
 * v3.12 Month's "Expenses to pay" card (the locked Reports design; owner 3 Dec 2026: Mark paid
 * pays all of that person's approved, unpaid claims): every approved claim not yet paid, whatever
 * month it is dated in, grouped by person, most to pay first. Each group's claims are oldest
 * first. In paise, so the groups add up exactly to the card's total (and the landing's row).
 */
export type PayGroup<C extends PayClaim = PayClaim> = {
  memberId: string;
  paise: number;
  claims: C[];
};
type PayClaim = Pick<ExpenseClaim, "id" | "memberId" | "amount" | "expenseDate">;

export function payGroups<C extends PayClaim>(claims: readonly C[]): PayGroup<C>[] {
  const groups = new Map<string, PayGroup<C>>();
  for (const claim of claims) {
    const group = groups.get(claim.memberId) ?? { memberId: claim.memberId, paise: 0, claims: [] };
    group.paise += Math.round(claim.amount * 100);
    group.claims.push(claim);
    groups.set(claim.memberId, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      claims: [...group.claims].sort(
        (a, b) => a.expenseDate.localeCompare(b.expenseDate) || a.id.localeCompare(b.id),
      ),
    }))
    .sort((a, b) => b.paise - a.paise || a.memberId.localeCompare(b.memberId));
}

/** "December 2026": the month a claim is dated in, on the confirm sheet. */
export function claimMonth(date: string): string {
  return formatIST(istDayStart(date), "MMMM yyyy");
}

/** "2 from earlier months": how many claims are dated before this IST month, or null for none. */
export function earlierWords(earlier: number): string | null {
  if (earlier <= 0) return null;
  return `${earlier} from earlier ${earlier === 1 ? "month" : "months"}`;
}

/**
 * v3.12 what Mark paid did, said exactly (advisor, 7 Dec 2026): each claim is its own transition,
 * so some can be paid while others fail. All paid: "2 claims marked paid". Otherwise which were
 * paid and which were not, "2 of 3 paid · Taxi 12 Nov failed: …", never "all paid"; `left` is the
 * claims still unpaid, so the sheet can offer only those again.
 */
export function paidOutcome<C extends Pick<ExpenseClaim, "id" | "categoryName" | "expenseDate">>(
  claims: readonly C[],
  outcome: { done: readonly string[]; failed: readonly { id: string; message: string }[] },
): { complete: boolean; text: string; left: C[] } {
  const failed = new Map(outcome.failed.map((failure) => [failure.id, failure.message]));
  const left = claims.filter((claim) => failed.has(claim.id) || !outcome.done.includes(claim.id));
  if (left.length === 0) {
    return { complete: true, text: `${claimsLabel(claims.length)} marked paid`, left };
  }
  const reasons = left.map((claim) => {
    const day = formatIST(istDayStart(claim.expenseDate), "d MMM");
    return `${claim.categoryName} ${day} failed: ${failed.get(claim.id) ?? "not marked paid"}`;
  });
  return {
    complete: false,
    text: [`${outcome.done.length} of ${claims.length} paid`, ...reasons].join(" · "),
    left,
  };
}

/**
 * v3.12 a claim's line on the Owner's view of a person's month (the locked design): "9 Dec ·
 * Travel · Approved", "16 Dec · Food · Waiting for your decision", "· Paid on 12 Dec 2026".
 */
export function ownerClaimLine(
  claim: Pick<ExpenseClaim, "expenseDate" | "categoryName" | "state" | "decisionReason" | "paidOn">,
): string {
  const state =
    claim.state === "submitted"
      ? "Waiting for your decision"
      : claim.state === "approved"
        ? "Approved"
        : claimOutcome(claim).text;
  return `${formatIST(istDayStart(claim.expenseDate), "d MMM")} · ${claim.categoryName} · ${state}`;
}

/**
 * v3.12 the person's month claims (owner, 8 Dec): the month's claims plus every approved, unpaid
 * claim from other months, each once, oldest first, grouped by the month they are dated in. One
 * group means no month headings (as drawn); more than one, each group is headed by its month.
 */
export function personClaims<C extends Pick<ExpenseClaim, "id" | "expenseDate" | "createdAt">>(
  month: readonly C[],
  unpaid: readonly C[],
): { month: string; claims: C[] }[] {
  const byId = new Map<string, C>();
  for (const claim of [...unpaid, ...month]) byId.set(claim.id, claim);
  const all = [...byId.values()].sort(
    (a, b) => a.expenseDate.localeCompare(b.expenseDate) || a.createdAt.localeCompare(b.createdAt),
  );
  const groups: { month: string; claims: C[] }[] = [];
  for (const claim of all) {
    const label = claimMonth(claim.expenseDate);
    const last = groups[groups.length - 1];
    if (last && last.month === label) last.claims.push(claim);
    else groups.push({ month: label, claims: [claim] });
  }
  return groups;
}
