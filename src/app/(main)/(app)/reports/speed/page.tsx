import type { Metadata } from "next";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { AppSpeedReport, getAppSpeed } from "@/modules/reports";

import { SPEED_DESCRIPTION } from "../copy";

export const metadata: Metadata = { title: "App speed" };

/**
 * App speed (owner 23 Dec 2026): how fast each screen opens on the team's phones and laptops, the answer
 * first. The Owner's (`reports.all`; the one read, `app_speed_devices()`, refuses anyone else too).
 */
export default async function AppSpeedPage() {
  const read = getAppSpeed();
  startEarly(read);
  await requirePermission("reports.all");
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="App speed"
        description={SPEED_DESCRIPTION}
        help={SPEED_DESCRIPTION}
      />
      <AppSpeedReport speed={await read} today={todayIST()} />
    </>
  );
}
