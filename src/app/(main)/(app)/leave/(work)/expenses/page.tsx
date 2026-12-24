import { ReceiptIcon } from "lucide-react";
import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { withSessionUserId } from "@/core/auth/server";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { getClaimSetup, listOwnClaims } from "@/modules/expenses";
import { AddExpense, AddExpenseButton } from "@/modules/expenses/components/add-expense-button";
import { OwnClaimsList } from "@/modules/expenses/components/own-claims-list";

/** The Owner has no day: an old link opens the Owner's own screen (v7.5 G5). */
const OWNER_INSTEAD = { owner: "/approvals" } as const;

export const metadata: Metadata = { title: "Claims" };

/**
 * The member's own expense claims (PRODUCT §4.18, WORKFLOWS §2a, 3b.3), the second view of Claims (5B; the
 * layout holds the header and the tabs): **Add expense** and the claims by where they stand, what is to be
 * paid first with its sum (owner 23 Dec 2026). Claims are also added from End day. Only whoever marks
 * attendance opens it: the Owner has no claims, and an Admin sees only their own.
 */
export default async function ExpensesPage() {
  // Keyed by the session's id, so it starts with the session read (ARCHITECTURE §19).
  const [, claims] = await checkThenRead(
    requirePermission("attendance.self", OWNER_INSTEAD),
    withSessionUserId(listOwnClaims),
  );
  const today = todayIST();

  return (
    <AddExpense today={today} setup={getClaimSetup().catch(() => null)}>
      {claims.length === 0 ? (
        // PP-crew-10 / FINAL 7 (V5b): with no claims the empty state teaches and offers the one
        // action, Add expense, inside it; an empty list takes no heading row.
        <EmptyState
          icon={ReceiptIcon}
          title="No expense claims yet"
          description="Spent your own money on work? Add it here or when you end your day, and the Owner pays it back."
          action={<AddExpenseButton primary />}
        />
      ) : (
        <OwnClaimsList claims={claims} today={today} action={<AddExpenseButton />} />
      )}
    </AddExpense>
  );
}
