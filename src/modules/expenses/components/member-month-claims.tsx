"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { cn } from "@/core/lib/utils";
import { businessDateProblem } from "@/core/time/business-date";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { CARD_ROW_MIN_H, CARD_ROW_PADDING } from "@/core/ui/composites/row-metrics";
import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import { Label } from "@/core/ui/primitives/label";
import { toast } from "sonner";

import { markExpenseClaimsPaid } from "../actions/claims";
import {
  type ExpenseClaim,
  formatRupees,
  ownerClaimLine,
  paidOutcome,
  unpaidTotal,
} from "../domain/claims";

/**
 * A person's claims dated in the month, for the Owner (the Expenses part of `/people/[id]/month`,
 * 3b.3 / 3b.4): the approved-and-unpaid total first (what to add to the salary), then each claim
 * with where it stands. **Mark paid** at the top pays every approved claim shown, and **Mark paid**
 * on an approved claim's row pays that one claim (v4.5.2: the row's button, lost in v3.12's
 * redraw, is back), each on a date (default today) in the same confirm sheet. The top one is the
 * page's one solid action; the rows' are secondary. Decisions themselves are made in Approvals.
 */
export function MemberMonthClaims({
  groups,
  today,
  personName,
}: {
  /**
   * The month's claims and every approved, unpaid one from other months (`personClaims`), by the
   * month they are dated in (owner, 8 Dec): the total and Mark paid cover every approved claim.
   */
  groups: { month: string; claims: ExpenseClaim[] }[];
  today: string;
  personName: string;
}) {
  const router = useRouter();
  const id = useId();
  const [target, setTarget] = useState<ExpenseClaim[] | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const claims = groups.flatMap((group) => group.claims);
  const unpaid = unpaidTotal(claims);
  const approved = claims.filter((claim) => claim.state === "approved");

  function open(list: ExpenseClaim[]) {
    setPaidOn(today);
    setError(null);
    setTarget(list);
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-slot="month-claims"
      className="border-border bg-card shadow-raised divide-border flex flex-col divide-y overflow-hidden rounded-xl border text-sm"
    >
      {/* v3.12 (locked design): what to pay, big, with the page's one solid action, then the
          month's claims in the same card. */}
      <div className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-col">
          <h2 id={`${id}-heading`} className="text-muted-foreground text-xs font-normal">
            Approved, not paid
          </h2>
          <p className="text-xl leading-tight font-semibold tabular-nums" data-slot="unpaid-total">
            {formatRupees(unpaid.total)}
          </p>
        </div>
        {approved.length > 0 ? (
          <Button onClick={() => open(approved)} data-slot="month-claims-mark-paid">
            Mark paid
          </Button>
        ) : null}
      </div>
      {claims.length === 0 ? (
        <p className="text-muted-foreground px-4 py-3 sm:px-5" data-slot="month-claims-none">
          Nothing to pay · Every approved claim is paid.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {groups.map((group) => [
            // Each group under its month's name, one month too (as drawn).
            groups.length > 0 ? (
              <li
                key={`month-${group.month}`}
                data-slot="month-claims-month"
                className="text-muted-foreground bg-muted/40 px-4 py-1.5 text-xs font-medium sm:px-5"
              >
                {group.month}
              </li>
            ) : null,
            ...group.claims.map((claim) => (
              <li
                key={claim.id}
                data-slot="month-claim"
                data-state={claim.state}
                className={cn("flex items-center gap-3 sm:px-5", CARD_ROW_MIN_H, CARD_ROW_PADDING)}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium break-words">
                    {claim.note || claim.categoryName}
                  </span>
                  <span
                    className={cn(
                      "text-xs",
                      claim.state === "submitted" ? "text-attention" : "text-muted-foreground",
                    )}
                    data-slot="month-claim-meta"
                  >
                    {ownerClaimLine(claim)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{formatRupees(claim.amount)}</span>
                {claim.state === "approved" ? (
                  // 44 px on a phone without growing the 64 px row (the negative margin), 32 px
                  // with a mouse.
                  <Button
                    variant="secondary"
                    size="sm"
                    className="-my-1 h-11 shrink-0 md:my-0 md:h-(--button-h)"
                    onClick={() => open([claim])}
                    data-slot="month-claim-mark-paid"
                  >
                    Mark paid
                  </Button>
                ) : null}
              </li>
            )),
          ])}
        </ul>
      )}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(next) => (next ? null : setTarget(null))}
        title={
          target && target.length > 1
            ? `Mark ${target.length} claims paid?`
            : "Mark this claim paid?"
        }
        description={
          target
            ? `${formatRupees(unpaidTotal(target).total)} to ${personName}. Paid claims stay in their history.`
            : undefined
        }
        confirmLabel={target && target.length > 1 ? `Mark ${target.length} paid` : "Mark paid"}
        onConfirm={async () => {
          if (!target) return;
          const wrongDate = businessDateProblem(paidOn, "Pick a payment date up to today.");
          if (wrongDate || paidOn > today) {
            setError(wrongDate ?? "Pick a payment date up to today.");
            return false;
          }
          const result = await markExpenseClaimsPaid({
            claimIds: target.map((claim) => claim.id),
            paidOn,
          });
          if (!result.ok) {
            setError(result.error.message);
            return false;
          }
          // Each claim is its own transition: say exactly which were paid (advisor, 7 Dec 2026),
          // and keep the sheet on the claims still unpaid.
          const paid = paidOutcome(target, result.data);
          router.refresh();
          if (!paid.complete) {
            setError(paid.text);
            setTarget(paid.left);
            return false;
          }
          toast.success(paid.text);
          return true;
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-paid-on`}>Paid on</Label>
          <DateInput
            id={`${id}-paid-on`}
            max={today}
            value={paidOn}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setPaidOn(event.target.value);
              setError(null);
            }}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
        </div>
      </ConfirmDialog>
    </section>
  );
}
