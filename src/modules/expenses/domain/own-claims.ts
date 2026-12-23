import { formatIST, formatListDay, istDayStart } from "@/core/time";

import { type ExpenseClaim, formatRupees, unpaidTotal } from "./claims";

/**
 * The member's own claims by where they stand (owner 23 Dec 2026): **To be paid**, with its sum, so "how much
 * will I get?" is answered without counting; then waiting, rejected, paid, each saying how many and with the
 * newest expense first. The ones they took back are folded into a last line of their own. Pure.
 */
export type OwnClaimGroup = {
  id: "claims-to-pay" | "claims-waiting" | "claims-rejected" | "claims-paid" | "claims-all";
  title: string;
  /** After the name: how many, and on what is to be paid its sum ("2 · ₹670"); null when it has none. */
  note: string | null;
  claims: ExpenseClaim[];
};

export function ownClaimGroups(claims: readonly ExpenseClaim[]): {
  groups: OwnClaimGroup[];
  withdrawn: ExpenseClaim[];
} {
  const newest = [...claims].sort(
    (a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt),
  );
  const standing = (state: ExpenseClaim["state"]) =>
    newest.filter((claim) => claim.state === state);
  const toPay = standing("approved");
  const groups: OwnClaimGroup[] = (
    [
      ["claims-to-pay", "To be paid", toPay],
      ["claims-waiting", "Waiting for the Owner", standing("submitted")],
      ["claims-rejected", "Rejected", standing("rejected")],
      ["claims-paid", "Paid", standing("paid")],
    ] as const
  )
    .filter(([, , own]) => own.length > 0)
    .map(([id, title, own]) => ({
      id,
      title,
      note:
        own === toPay
          ? `${own.length} · ${formatRupees(unpaidTotal(toPay).total)}`
          : String(own.length),
      claims: own,
    }));
  const withdrawn = standing("withdrawn");
  // Nothing but claims they took back: the tab's button still needs a name to stand beside.
  if (groups.length === 0 && withdrawn.length > 0) {
    groups.push({ id: "claims-all", title: "Expense claims", note: null, claims: [] });
  }
  return { groups, withdrawn };
}

/**
 * What a row says after what was bought: "Travel · Wed 16 Dec"; a rejected claim why ("· Already paid by the
 * client"), a paid one when ("· paid 1 Dec 2026"), and one they took back that it is ("· withdrawn").
 */
export function ownClaimDetail(
  claim: Pick<ExpenseClaim, "categoryName" | "expenseDate" | "state" | "decisionReason" | "paidOn">,
  today: string,
): string {
  const parts = [claim.categoryName, formatListDay(claim.expenseDate, today)];
  if (claim.state === "rejected" && claim.decisionReason) parts.push(claim.decisionReason);
  if (claim.state === "paid" && claim.paidOn) {
    parts.push(`paid ${formatIST(istDayStart(claim.paidOn), "d MMM yyyy")}`);
  }
  if (claim.state === "withdrawn") parts.push("withdrawn");
  return parts.join(" · ");
}
