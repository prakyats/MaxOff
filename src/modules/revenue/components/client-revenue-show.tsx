"use client";

import { type ReactNode, useState } from "react";

import { AfterPage } from "@/core/ui/lazy/after-page";

const loadReveal = () =>
  import("./client-revenue-reveal").then((module) => module.ClientRevenueReveal);

/**
 * The client's money line's tap (v4.16; the Today line's pattern, `today-revenue-show.tsx`): the part
 * that reads and shows the figures is **loaded after the page** (ARCHITECTURE §19, `AfterPage`), so a
 * client's first load carries only this wrapper. The masked row (`children`) and the loading one
 * (`loading`) are drawn on the server and handed in. A tap on Show before the loaded part is in shows
 * the loading row, and the figures are asked for as soon as it arrives.
 */
export function ClientRevenueShow({
  clientId,
  loading,
  children,
}: {
  clientId: string;
  loading: ReactNode;
  children: ReactNode;
}) {
  const [wanted, setWanted] = useState(false);
  return (
    <AfterPage
      load={loadReveal}
      props={{ clientId, startShown: wanted }}
      fallback={
        wanted ? (
          loading
        ) : (
          // pressable: none, not a control: it only hears the tap of the Show button inside it.
          <div
            className="contents"
            onClick={(event) => {
              if ((event.target as Element).closest('[data-slot="client-revenue-toggle"]')) {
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
