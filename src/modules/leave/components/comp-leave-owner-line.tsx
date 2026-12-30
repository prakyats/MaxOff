"use client";

import { useState } from "react";

import { cn } from "@/core/lib/utils";
import { PLAIN_ROW } from "@/core/ui/composites/plain-list";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { markLive } from "@/core/ui/navigation/attributes";

import { type CompBalance, compBalanceWords, type CompCredit } from "../domain/credits";

import { CompCredits } from "./comp-leave-line";
import { COMP_LINE, COMP_LINE_CELLS, COMP_LINE_ROW } from "./comp-leave-line-layout";
import { GrantCompLeaveButton, RevokeCreditButton } from "./comp-leave-owner-actions";

/**
 * A person's comp leave on their Leave tab, for the Owner (PRODUCT §4.3a; owner 23 Dec 2026): the member's
 * own line ("Comp leave  1 day · use by 31 Dec") with **Grant** beside it. A tap lists each day granted and
 * what became of it, with **Revoke** on one nobody has used. With nothing ever granted there is nothing to
 * open, so it is a line and not a button.
 */
export function CompLeaveOwnerLine({
  balance,
  credits,
  today,
  member,
}: {
  balance: CompBalance;
  credits: CompCredit[];
  /** The IST date. */
  today: string;
  /** The person: their id and name, for the actions' wording. */
  member: { id: string; name: string };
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
        <li className="flex items-center pr-4">
          {credits.length > 0 ? (
            <button
              type="button"
              ref={markLive}
              data-slot="comp-leave-open"
              data-hold-tap={`comp-leave-open:${member.id}`}
              onClick={() => setOpen(true)}
              className={cn(
                "pressable-row focus-visible:ring-ring flex-1 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                PLAIN_ROW,
              )}
            >
              {line}
            </button>
          ) : (
            <span className={cn(COMP_LINE_ROW, "flex-1")}>{line}</span>
          )}
          <GrantCompLeaveButton memberId={member.id} name={member.name} today={today} />
        </li>
      </ul>
      <ReviewSheet open={open} onOpenChange={setOpen} title="Comp leave">
        <CompCredits
          credits={credits}
          today={today}
          whose="Your"
          action={(credit) => <RevokeCreditButton creditId={credit.id} name={member.name} />}
        />
      </ReviewSheet>
    </>
  );
}
