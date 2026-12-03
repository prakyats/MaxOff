import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { PageHeader } from "@/core/ui/composites/page-header";
import { defaultMode, getExportState } from "@/modules/exports";
import { EverythingCard } from "@/modules/exports/components/everything-card";

import { EXPORTS_DESCRIPTION } from "./copy";

export const metadata: Metadata = { title: "Export for AI" };

/**
 * Reports → Everything, for your AI assistant (master export, advisor-approved plan 3 Dec 2026).
 * `reports.all` (the Owner). The page reads **one row**: the last export's time and whether Full is
 * suggested today (`export_state`); the text itself is built only on the card's tap.
 */
export default async function ExportsPage() {
  const [, state] = await checkThenRead(requirePermission("reports.all"), getExportState());
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Export for AI"
        description={EXPORTS_DESCRIPTION}
        help={EXPORTS_DESCRIPTION}
      />
      <EverythingCard defaultMode={defaultMode(state)} lastAt={state.lastAt} />
    </>
  );
}
