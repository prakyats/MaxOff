"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import {
  CARD_ROW_MIN_H,
  CARD_ROW_PADDING,
  CARD_ROW_TITLE,
  CARD_ROW_TRAILING,
} from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import { Label } from "@/core/ui/primitives/label";
import { toast } from "sonner";

import { markExpenseClaimsPaid } from "../actions/claims";
import {
  claimOutcome,
  claimsLabel,
  claimTitle,
  type ExpenseClaim,
  formatRupees,
  paidOutcome,
  unpaidTotal,
} from "../domain/claims";

/**
 * A person's claims dated in the month, for the Owner (the Expenses part of `/people/[id]/month`,
 * 3b.3 / 3b.4): the approved-and-unpaid total first (what to add to the salary), then each claim
 * with where it stands. **Mark paid** on one approved claim, or **Mark all paid** for the month's
 * approved claims at once, on a date (default today). Decisions themselves are made in Approvals.
 */
export function MemberMonthClaims({
  claims,
  today,
  personName,
}: {
  claims: ExpenseClaim[];
  today: string;
  personName: string;
}) {
  const router = useRouter();
  const id = useId();
  const [target, setTarget] = useState<ExpenseClaim[] | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [error, setError] = useState<string | null>(null);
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
      className="flex flex-col gap-3"
    >
      {/* v3.12 (locked design): what to pay first, big, with the page's one solid action. */}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <h2 id={`${id}-heading`} className="text-muted-foreground text-xs font-normal">
            Approved, not paid
          </h2>
          <p className="text-xl leading-tight font-semibold tabular-nums" data-slot="unpaid-total">
            {formatRupees(unpaid.total)}
            <span className="text-muted-foreground ml-2 text-xs font-normal">
              {unpaid.count > 0 ? claimsLabel(unpaid.count) : "nothing to pay"}
            </span>
          </p>
        </div>
        {approved.length > 0 ? (
          <Button onClick={() => open(approved)} data-slot="month-claims-mark-paid">
            Mark paid
          </Button>
        ) : null}
      </div>
      {claims.length === 0 ? (
        <p className="text-muted-foreground border-border rounded-lg border border-dashed px-4 py-3 text-sm">
          No claims dated this month.
        </p>
      ) : (
        <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
          {claims.map((claim) => {
            const outcome = claimOutcome(claim);
            return (
              <li
                key={claim.id}
                data-slot="month-claim"
                data-state={claim.state}
                className={cn(
                  "flex flex-wrap items-start gap-x-3 gap-y-1",
                  CARD_ROW_MIN_H,
                  CARD_ROW_PADDING,
                )}
              >
                <div className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                  <span className="font-medium">{claimTitle(claim)}</span>
                  <span className="text-muted-foreground text-sm break-words">{claim.note}</span>
                </div>
                <div className={cn("flex flex-col items-end gap-0.5", CARD_ROW_TRAILING)}>
                  <span className="font-medium tabular-nums">{formatRupees(claim.amount)}</span>
                  <StatusDot status={outcome.status} label={outcome.text} className="text-sm" />
                </div>
                {claim.state === "approved" ? (
                  <div className="flex w-full justify-end">
                    <Button variant="secondary" size="sm" onClick={() => open([claim])}>
                      Mark paid
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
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
          if (!paidOn || paidOn > today) {
            setError("Pick a payment date up to today.");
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
