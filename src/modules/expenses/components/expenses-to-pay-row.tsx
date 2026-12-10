import { LandingRow } from "@/core/ui/composites/landing-card";

import { claimsLabel, expensesRowHref, formatRupees, unpaidSoFar } from "../domain/claims";

/**
 * The Team card's footer row on the Owner's Reports landing (v3.7, owner-approved 3 Dec 2026):
 * every approved claim not yet paid, whatever month it is dated in, "₹4,250 expenses to pay
 * · 2 from earlier", then "3 claims · Month" and the arrow to the Month report, where each person's
 * month marks them paid. The Owner's alone (`expenses.decide`; the page asks for it only then). A
 * server component; the card's skeleton draws its row.
 */
export function ExpensesToPayRow({
  claims,
  monthFirst,
}: {
  claims: readonly { memberId: string; amount: number; expenseDate: string }[];
  /** This IST month's first day: a claim dated before it is "from earlier". */
  monthFirst: string;
}) {
  const unpaid = unpaidSoFar(claims, monthFirst);
  if (unpaid.count === 0) {
    return (
      <LandingRow href="/reports/month" slot="team-expenses" quiet page="Month">
        No expenses to pay
      </LandingRow>
    );
  }
  return (
    <LandingRow
      href={expensesRowHref(claims)}
      slot="team-expenses"
      page={`${claimsLabel(unpaid.count)} · Month`}
    >
      <span className="tabular-nums">{formatRupees(unpaid.paise / 100)}</span> expenses to pay
      {unpaid.earlier > 0 ? (
        <span className="text-muted-foreground font-normal" data-slot="expenses-earlier">
          {" "}
          · {unpaid.earlier} from earlier
        </span>
      ) : null}
    </LandingRow>
  );
}
