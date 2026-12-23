"use client";

import { useSearchParams } from "next/navigation";

import type { ISODate } from "@/core/time";

import { OWNER_CUSTOM_MAX_DAYS, parsePeriod, previousWords } from "../domain/work-report";
import { TeamStripSkeleton } from "./team-strip-skeleton";

/**
 * Client work's line on the loading screen, its period read from the address it is going to. A file of
 * its own, imported by that screen alone: from the module's index it would reach every page that
 * draws anything of Reports.
 */
export function PendingTeamStrip({ today }: { today: ISODate }) {
  const params = useSearchParams();
  const asked = (key: string) => params.get(key) ?? undefined;
  const period = parsePeriod(
    { from: asked("from"), to: asked("to"), at: asked("at"), period: asked("period") },
    today,
    OWNER_CUSTOM_MAX_DAYS,
    "month",
  );
  return <TeamStripSkeleton prior={previousWords(period, today)} />;
}
