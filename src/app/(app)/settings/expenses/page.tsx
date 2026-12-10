import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { LIST_LABELS } from "@/core/lists";
import { listItems } from "@/core/lists/server";
import { requirePermission } from "@/core/permissions/server";
import { PageHeader } from "@/core/ui/composites/page-header";
import { getPayDay, getReceiptAbove } from "@/modules/expenses";
import { PayDayForm } from "@/modules/expenses/components/pay-day-form";
import { ReceiptAboveForm } from "@/modules/expenses/components/receipt-above-form";
import { ListManager } from "@/modules/settings/components/list-manager";

import { SETTINGS_HEADERS } from "../headers";

export const metadata: Metadata = { title: "Expenses" };

/**
 * Settings → Expenses (PRODUCT §4.18, decisions 22 and 23; 3b.3): the Owner's category list
 * (seeded Travel, Food, Materials, Other; archived ones leave the form and stay on old claims)
 * and the receipt amount (default ₹500), and since v3.13 the pay day (default the 1st). The Owner's alone (`expenses.decide`): an Admin's
 * `lists.manage` does not reach this list, in the database either.
 */
export default async function ExpensesSettingsPage() {
  // Read together with the permission check, not after it (ARCHITECTURE §19).
  const [viewer, [items, receiptAbove, payDay]] = await checkThenRead(
    requirePermission("expenses.decide"),
    Promise.all([
      listItems("expense_category", { includeArchived: true }),
      getReceiptAbove(),
      getPayDay(),
    ]),
  );

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings" }}
        title="Expenses"
        {...SETTINGS_HEADERS.expenses}
      />
      <div className="flex max-w-2xl flex-col gap-8">
        <ListManager
          title="Categories"
          headingId="expense-categories"
          listKey="expense_category"
          labels={LIST_LABELS.expense_category}
          items={items.map((item) => ({
            id: item.id,
            name: item.name,
            archivedAt: item.archived_at,
          }))}
          canDelete={viewer.role === "owner"}
        />
        <section aria-labelledby="expense-receipts" className="flex flex-col gap-3">
          <h2 id="expense-receipts" className="text-sm font-semibold">
            Receipts
          </h2>
          <ReceiptAboveForm receiptAbove={receiptAbove} />
        </section>
        <section aria-labelledby="expense-pay-day" className="flex flex-col gap-3">
          <h2 id="expense-pay-day" className="text-sm font-semibold">
            Pay day
          </h2>
          <PayDayForm payDay={payDay} />
        </section>
      </div>
    </>
  );
}
