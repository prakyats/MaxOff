"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import type { ClientSummary, Period } from "@/modules/reports";
import { ClientDeliverablesSummary } from "@/modules/reports/components/client-deliverables";

/** The sheet's code arrives on the first tap (ARCHITECTURE §19: the client's pages never grow). */
const ClientHistoryPanel = dynamic(
  () => import("./client-history-panel").then((module) => module.ClientHistoryPanel),
  { ssr: false },
);

type SentBackRange = { from: string; to: string; phrase: string };

/**
 * The Owner's Deliverables summary with its "Sent back n times" line (v3.9 walk, 7 Dec 2026): the
 * line opens the deliverables sent back in the period on screen, in the History sheet over the
 * card (an overlay layer that back closes, §14.2 a), so the card keeps its period (month, week or
 * custom) while the sheet opens and closes. Each opening mounts the sheet afresh (its key), so it
 * reads the newest rows.
 */
export function ClientSummarySection({
  clientId,
  today,
  initialPeriod,
  initial,
  stuckOpens,
}: {
  clientId: string;
  today: string;
  initialPeriod: Period;
  initial: ClientSummary | null;
  /** The Owner's: the stuck line opens Where work is stuck; an Admin's is words (v3.14). */
  stuckOpens: boolean;
}) {
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<SentBackRange | null>(null);
  return (
    <>
      <ClientDeliverablesSummary
        clientId={clientId}
        today={today}
        initialPeriod={initialPeriod}
        initial={initial}
        stuckOpens={stuckOpens}
        onSentBack={(next) => {
          setRange(next);
          setOpened((count) => count + 1);
          setOpen(true);
        }}
      />
      {opened > 0 && range ? (
        <ClientHistoryPanel
          key={opened}
          clientId={clientId}
          open={open}
          onOpenChange={setOpen}
          sentBack={range}
        />
      ) : null}
    </>
  );
}
