"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/core/lib/utils";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import { Label } from "@/core/ui/primitives/label";

import { markExpenseClaimsPaid } from "../actions/claims";
import {
  claimDate,
  claimMonth,
  claimsLabel,
  earlierWords,
  type ExpenseClaim,
  formatRupees,
  paidOutcome,
  type PayGroup,
  payGroups,
} from "../domain/claims";
import { PAY_CARD, PAY_HEAD, PAY_ROW } from "./expenses-to-pay-layout";

type Claim = ExpenseClaim & { memberName: string };

/**
 * Month's **Expenses to pay** card (v3.12; the locked Reports design; owner 3 Dec 2026): the total of
 * every approved claim not yet paid, whatever month it is dated in ("· 2 from earlier months"),
 * then one row per person with **Mark paid**, which pays all of that person's approved, unpaid
 * claims. The confirm sheet lists each claim with its month and asks the payment date (today by
 * default). Each claim goes through the existing transition (`expense_claim_mark_paid`, audited),
 * one call per claim, per-claim results. The Owner's alone (`expenses.decide`; the page renders it
 * only then, and the action and the function check it again). Nothing here reaches an Admin.
 */
export function ExpensesToPayCard({
  claims,
  monthFirst,
  today,
}: {
  claims: Claim[];
  /** This IST month's first day: a claim dated before it is "from earlier". */
  monthFirst: string;
  today: string;
}) {
  const router = useRouter();
  const id = useId();
  const groups = payGroups(claims);
  const totalPaise = groups.reduce((sum, group) => sum + group.paise, 0);
  const earlier = earlierWords(claims.filter((claim) => claim.expenseDate < monthFirst).length);
  const [target, setTarget] = useState<PayGroup<Claim> | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [error, setError] = useState<string | null>(null);

  function open(group: PayGroup<Claim>) {
    setPaidOn(today);
    setError(null);
    setTarget(group);
  }

  const name = target?.claims[0]?.memberName ?? "";
  const amount = target ? formatRupees(target.paise / 100) : "";

  return (
    <section aria-labelledby={`${id}-heading`} className={PAY_CARD} data-slot="month-expenses">
      <div className={PAY_HEAD}>
        <div className="flex min-w-0 flex-col">
          <h2 id={`${id}-heading`} className="text-muted-foreground text-xs font-normal">
            Expenses to pay
          </h2>
          <p
            className="text-xl leading-tight font-semibold tabular-nums"
            data-slot="month-expenses-total"
          >
            {formatRupees(totalPaise / 100)}
          </p>
        </div>
        <p className="text-muted-foreground text-right text-xs" data-slot="month-expenses-count">
          {claims.length === 0 ? "Nothing to pay" : `All unpaid · ${claimsLabel(claims.length)}`}
          {earlier ? ` · ${earlier}` : null}
        </p>
      </div>
      {groups.length === 0 ? (
        <p className={cn(PAY_ROW, "text-muted-foreground")} data-slot="month-expenses-none">
          Every approved claim is paid.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {groups.map((group) => {
            const first = group.claims[0]!;
            return (
              <li key={group.memberId} className={PAY_ROW} data-slot="month-expenses-person">
                <PersonAvatar
                  size={28}
                  person={{ id: group.memberId, name: first.memberName, avatarFileId: null }}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{first.memberName}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {formatRupees(group.paise / 100)} · {claimsLabel(group.claims.length)}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  onClick={() => open(group)}
                  aria-label={`Mark paid: ${first.memberName}`}
                  data-slot="month-expenses-mark-paid"
                >
                  Mark paid
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(next) => (next ? null : setTarget(null))}
        title={`Pay ${name} ${amount}?`}
        description={
          target
            ? `Marks all ${claimsLabel(target.claims.length)} paid. Paid claims stay in their history.`
            : undefined
        }
        confirmLabel={`Mark ${amount} paid`}
        onConfirm={async () => {
          if (!target) return;
          if (!paidOn || paidOn > today) {
            setError("Pick a payment date up to today.");
            return false;
          }
          const result = await markExpenseClaimsPaid({
            claimIds: target.claims.map((claim) => claim.id),
            paidOn,
          });
          if (!result.ok) {
            setError(result.error.message);
            return false;
          }
          // Each claim is its own transition: say exactly which were paid (advisor, 7 Dec 2026),
          // and keep the sheet on the claims still unpaid so "Mark paid" offers only those.
          const paid = paidOutcome(target.claims, result.data);
          router.refresh();
          if (!paid.complete) {
            setError(paid.text);
            setTarget({
              ...target,
              claims: paid.left,
              paise: paid.left.reduce((sum, claim) => sum + Math.round(claim.amount * 100), 0),
            });
            return false;
          }
          toast.success(paid.text);
          return true;
        }}
      >
        <ul
          className="border-border divide-border divide-y rounded-lg border text-sm"
          data-slot="month-expenses-sheet-claims"
        >
          {target?.claims.map((claim) => (
            <li key={claim.id} className="flex min-h-11 items-center gap-3 px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium break-words">{claim.categoryName}</span>
                <span className="text-muted-foreground text-xs">
                  {claimDate(claim.expenseDate)} · {claimMonth(claim.expenseDate)}
                </span>
              </span>
              <span className="tabular-nums">{formatRupees(claim.amount)}</span>
            </li>
          ))}
        </ul>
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
