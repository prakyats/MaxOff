"use client";

import { useEffect, useRef, useState } from "react";

import { getInBackground } from "@/core/http/background";

import type { MonthTotals } from "../domain/today";

import { type ClientRevenueState, ClientRevenueRow } from "./client-revenue-parts";

/**
 * A client's figures, read on the Owner's tap (v4.16; loaded after the page by `ClientRevenueShow`).
 * **Every Show asks** (`GET /api/revenue/client-month`, the Owner only, never cached) and **Hide
 * forgets**: the amounts are held only while they are on the screen, and work marked done since is in
 * the next answer. A view control: no history entry, nothing kept, so a page always starts masked.
 */
export function ClientRevenueReveal({
  clientId,
  startShown,
}: {
  clientId: string;
  /** The stand-in was tapped before this code arrived: read straight away. */
  startShown: boolean;
}) {
  const [state, setState] = useState<ClientRevenueState>(
    startShown ? { kind: "loading" } : { kind: "masked" },
  );
  const asking = useRef(false);

  const read = () => {
    if (asking.current) return;
    asking.current = true;
    setState({ kind: "loading" });
    void getInBackground<MonthTotals>("/api/revenue/client-month", { client: clientId }).then(
      (result) => {
        asking.current = false;
        setState(result.ok ? { kind: "shown", totals: result.data } : { kind: "failed" });
      },
    );
  };

  useEffect(() => {
    if (startShown) read();
    // Once, on arrival: `startShown` is the tap that came before this code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ClientRevenueRow
      state={state}
      onPress={() => (state.kind === "shown" ? setState({ kind: "masked" }) : read())}
    />
  );
}
