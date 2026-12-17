"use client";

import { useEffect, useRef, useState } from "react";

import { getInBackground } from "@/core/http/background";

import type { MonthTotals } from "../domain/today";

import { MoneyFailed, MoneyFigures, MoneyLoading } from "./money-card-parts";

type View =
  | { kind: "masked" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "shown"; totals: MonthTotals }
  | { kind: "hidden"; totals: MonthTotals };

/**
 * The Money card's figures, read on the Owner's tap (v3.7; loaded after the page by
 * `MoneyCardShow`, as the Today line's `TodayRevenueReveal`). The first Show reads this month's
 * totals **once** (`GET /api/revenue/month-totals`, `finance.view`, never cached); Hide masks them
 * again and Show brings them back without another request. A view control: no history entry,
 * nothing kept (a reload starts masked). A failed read says so in the same boxes, no amount.
 */
export function MoneyCardReveal({ month, startShown }: { month: string; startShown: boolean }) {
  const [view, setView] = useState<View>(startShown ? { kind: "loading" } : { kind: "masked" });
  const asked = useRef(false);

  const read = () => {
    if (asked.current) return;
    asked.current = true;
    setView({ kind: "loading" });
    void getInBackground<MonthTotals>("/api/revenue/month-totals").then((result) => {
      if (!result.ok) asked.current = false;
      setView(result.ok ? { kind: "shown", totals: result.data } : { kind: "failed" });
    });
  };

  useEffect(() => {
    if (startShown) read();
    // Once, on arrival: `startShown` is the tap that came before this code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (view.kind === "loading") return <MoneyLoading month={month} />;
  if (view.kind === "failed") return <MoneyFailed month={month} onRetry={read} />;
  if (view.kind === "shown") {
    return (
      <MoneyFigures
        month={month}
        totals={view.totals}
        shown
        onPress={() => setView({ kind: "hidden", totals: view.totals })}
      />
    );
  }
  return (
    <MoneyFigures
      month={month}
      totals={null}
      shown={false}
      onPress={() =>
        view.kind === "hidden" ? setView({ kind: "shown", totals: view.totals }) : read()
      }
    />
  );
}
