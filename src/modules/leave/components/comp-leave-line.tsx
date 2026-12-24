"use client";

import { useState } from "react";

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
      <span className="font-medium">Comp leave</span>
      <span data-slot="comp-balance" className="text-muted-foreground">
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
        <ul className="divide-border -mx-4 divide-y border-y">
          {credits.map((credit) => {
            const row = describeCredit(credit, today);
            const detail = [row.detail, ...creditNotes(credit, "The Owner's")].filter(Boolean);
            return (
              <li
                key={credit.id}
                data-slot="comp-credit"
                data-status={row.status}
                className="flex min-h-14 items-center gap-3 px-4 py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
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
              </li>
            );
          })}
        </ul>
      </ReviewSheet>
    </>
  );
}
