"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import type { ISODate } from "@/core/time";

import { OWNER_CUSTOM_MAX_DAYS, parsePeriod } from "../domain/work-report";
import {
  CLIENT_WORK_CONTROLS,
  clientWorkQuery,
  clientWorkView,
  ClientWorkViewSwitch,
} from "./client-work-view";
import { PeriodControls } from "./period-controls";

/**
 * Client work's loading screen above its skeleton, from the address it is going to (a loading
 * screen gets no search params): the By client · By Admin switch, the period switch, then the
 * chosen view's own skeleton, so a switch to By Admin never shows By client's shape.
 */
export function PendingClientWork({
  today,
  base,
  byClient,
  byAdmin,
}: {
  today: ISODate;
  base: string;
  byClient: ReactNode;
  byAdmin: ReactNode;
}) {
  const params = useSearchParams();
  const view = clientWorkView(params.get("view"));
  const period = parsePeriod(
    {
      from: params.get("from") ?? undefined,
      to: params.get("to") ?? undefined,
      at: params.get("at") ?? undefined,
      period: params.get("period") ?? undefined,
    },
    today,
    OWNER_CUSTOM_MAX_DAYS,
    "month",
  );
  return (
    <>
      <div className={CLIENT_WORK_CONTROLS}>
        <ClientWorkViewSwitch view={view} period={period} base={base} />
        <PeriodControls period={period} today={today} base={base} query={clientWorkQuery(view)} />
      </div>
      {view === "admin" ? byAdmin : byClient}
    </>
  );
}
