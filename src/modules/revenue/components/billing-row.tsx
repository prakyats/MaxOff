import { PanelRow } from "@/core/ui/composites/panel-row";

import { billingWord, type ProjectBilling } from "../domain/billing";

import { BillingSection } from "./billing-section";

/** The address the Revenue page's lines and the "not priced" notice open: `…#project-billing`. */
const BILLING_ANCHOR = "project-billing";

/**
 * **"Billing · Not billed"** (the calm Clients, owner 23 Dec 2026): a project's Billing as one line of its
 * page, **the Owner's alone**, with one word and never an amount; a tap, or the address, opens the
 * section in a panel (`BillingSection`, which keeps its own late read and its own error with Try again).
 * The page draws it, and starts the read, only for a viewer with `finance.view` (invariant 2).
 */
export async function BillingRow({
  projectName,
  ...section
}: { projectName: string } & Parameters<typeof BillingSection>[0]) {
  // The section reports a failed read and offers it again; the line only says so.
  const billing: ProjectBilling | null = await section.read.catch(() => null);
  return (
    <PanelRow
      slot="project-billing-row"
      title="Billing"
      fact={billing ? billingWord(billing) : "Couldn't load"}
      about={projectName}
      anchor={BILLING_ANCHOR}
    >
      <BillingSection {...section} />
    </PanelRow>
  );
}
