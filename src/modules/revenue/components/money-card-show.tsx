"use client";

import { type ReactNode, useState } from "react";

import { AfterPage } from "@/core/ui/lazy/after-page";

const loadReveal = () => import("./money-card-reveal").then((module) => module.MoneyCardReveal);

/**
 * The Money card's tap (v3.7; the Today line's pattern, `today-revenue-show.tsx`): the part that
 * reads and shows the figures is **loaded after the page** (ARCHITECTURE §19, `AfterPage`), so
 * `/reports`' first load carries only this wrapper. The masked figures (`children`) and the
 * loading boxes (`loading`) are drawn on the server and handed in. A tap on Show before the loaded
 * part is in shows the loading boxes, and the figures are asked for as soon as it arrives.
 */
export function MoneyCardShow({
  month,
  loading,
  children,
}: {
  month: string;
  loading: ReactNode;
  children: ReactNode;
}) {
  const [wanted, setWanted] = useState(false);
  return (
    <AfterPage
      load={loadReveal}
      props={{ month, startShown: wanted }}
      fallback={
        wanted ? (
          loading
        ) : (
          // pressable: none, not a control: it only hears the tap of the Show button inside it.
          <div
            className="contents"
            onClick={(event) => {
              if ((event.target as Element).closest('[data-slot="money-toggle"]')) {
                setWanted(true);
              }
            }}
          >
            {children}
          </div>
        )
      }
    />
  );
}
