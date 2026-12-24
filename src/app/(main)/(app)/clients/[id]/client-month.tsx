"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { FactRow } from "@/core/ui/composites/fact-row";
import type { ClientSummary, Period } from "@/modules/reports";

/** Both panels' code arrives on the first tap (ARCHITECTURE §19: a client's page never grows). */
const ClientMonthSheet = dynamic(
  () => import("@/modules/reports/components/client-month").then((m) => m.ClientMonthSheet),
  { ssr: false },
);
const ClientHistoryPanel = dynamic(
  () => import("./client-history-panel").then((module) => module.ClientHistoryPanel),
  { ssr: false },
);

type SentBackRange = { from: string; to: string; phrase: string };

/**
 * **"December · 1 of 6 done"** (the calm Clients, owner 23 Dec 2026): a client's month as one line, and
 * the panel it opens with the numbers that used to stand on the page (`ClientMonthSheet`). "Sent back"
 * in it opens the deliverables sent back in the period shown, over the panel; back closes one, then the
 * other (§14.2 a). Each opening mounts its panel afresh: this month as the line now says it, whatever was
 * looked at or marked done since, and the newest rows.
 */
export function ClientMonthRow({
  title,
  fact,
  clientId,
  clientName,
  today,
  period,
  initial,
}: {
  /** "December" (`monthTitle`). */
  title: string;
  /** "1 of 6 done" (`monthFact`). */
  fact: string;
  clientId: string;
  clientName: string;
  today: string;
  period: Period;
  /** This month's figures; null when that read failed (the panel offers it again). */
  initial: ClientSummary | null;
}) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(0);
  const [sentBack, setSentBack] = useState<{ range: SentBackRange; opened: number } | null>(null);
  const [sentBackOpen, setSentBackOpen] = useState(false);
  return (
    <>
      <FactRow
        slot="client-month-row"
        title={title}
        fact={fact}
        holdTap="panel:client-month"
        onOpen={() => {
          setOpened((times) => times + 1);
          setOpen(true);
        }}
      />
      {opened > 0 ? (
        <ClientMonthSheet
          key={opened}
          open={open}
          onOpenChange={setOpen}
          clientId={clientId}
          clientName={clientName}
          today={today}
          initialPeriod={period}
          initial={initial}
          onSentBack={(range) => {
            setSentBack((current) => ({ range, opened: (current?.opened ?? 0) + 1 }));
            setSentBackOpen(true);
          }}
        />
      ) : null}
      {sentBack ? (
        <ClientHistoryPanel
          key={sentBack.opened}
          clientId={clientId}
          open={sentBackOpen}
          onOpenChange={setSentBackOpen}
          sentBack={sentBack.range}
        />
      ) : null}
    </>
  );
}
