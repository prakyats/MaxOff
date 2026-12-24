"use client";

import { type ReactNode, useState } from "react";

import { PlainRow, WaitingSign } from "@/core/ui/composites/plain-list";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { StatusDot } from "@/core/ui/composites/status-badge";

import {
  type CompBalance,
  compBalanceWords,
  type CompCredit,
  CREDIT_DOTS,
  CREDIT_STATUS_LABELS,
  creditNotes,
  describeCredit,
} from "../domain/credits";

import { COMP_LINE, COMP_LINE_CELLS, COMP_LINE_ROW } from "./comp-leave-line-layout";

/**
 * The member's comp leave on Extra work, said once (PRODUCT §4.3a; owner 23 Dec 2026): "Comp leave  1 day ·
 * use by 31 Dec". A tap lists each day granted and what became of it. With nothing ever granted there is
 * nothing to open, so it is a line and not a button.
 */
export function CompLeaveLine({
  balance,
  credits,
  today,
}: {
  balance: CompBalance;
  credits: CompCredit[];
  /** The IST date. */
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const line = (
    <span className={COMP_LINE_CELLS}>
      <span className="text-name">Comp leave</span>
      <span
        data-slot="comp-balance"
        className="text-muted-foreground text-(length:--fact-size) leading-(--fact-line)"
      >
        {compBalanceWords(balance)}
      </span>
    </span>
  );
  return (
    <>
      <ul data-slot="comp-leave-card" className={COMP_LINE}>
        {credits.length > 0 ? (
          <PlainRow slot="comp-leave-open" id="own" onOpen={() => setOpen(true)}>
            {line}
          </PlainRow>
        ) : (
          <li className={COMP_LINE_ROW}>{line}</li>
        )}
      </ul>
      <ReviewSheet open={open} onOpenChange={setOpen} title="Comp leave">
        <CompCredits credits={credits} today={today} whose="The Owner's" />
      </ReviewSheet>
    </>
  );
}

/** Each day granted and what became of it, in the opened panel; `action` is the Owner's Revoke. */
export function CompCredits({
  credits,
  today,
  whose,
  action,
}: {
  credits: CompCredit[];
  today: string;
  /** Whose words the notes are, to the one who reads them. */
  whose: "The Owner's" | "Your";
  action?: (credit: CompCredit) => ReactNode;
}) {
  return (
    <ul className="divide-border soft:border-b-0 -mx-(--sheet-p) divide-y border-y">
      {credits.map((credit) => {
        const row = describeCredit(credit, today);
        const detail = [row.detail, ...creditNotes(credit, whose)].filter(Boolean);
        const free = row.status === "available" && credit.reservedDays === 0;
        return (
          <li
            key={credit.id}
            data-slot="comp-credit"
            data-status={row.status}
            className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-(--sheet-p) py-2"
          >
            <span className="flex min-w-[min(9rem,100%)] flex-1 flex-col">
              <span className="font-medium">{row.title}</span>
              {detail.length > 0 ? (
                <span className="text-muted-foreground break-words">{detail.join(" · ")}</span>
              ) : null}
            </span>
            {row.status === "reserved" ? (
              <WaitingSign words={CREDIT_STATUS_LABELS.reserved} />
            ) : (
              <StatusDot
                status={CREDIT_DOTS[row.status]}
                label={CREDIT_STATUS_LABELS[row.status]}
                className="shrink-0 text-sm"
              />
            )}
            {free ? action?.(credit) : null}
          </li>
        );
      })}
    </ul>
  );
}
