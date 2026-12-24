"use client";

import { ChevronRightIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/core/lib/utils";
import { businessDateProblem } from "@/core/time/business-date";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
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
import { PAY_CARD, PAY_HEAD, PAY_LIST, PAY_MORE, PAY_ROW, PAY_WHO } from "./expenses-to-pay-layout";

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
  month,
  today,
  avatars = {},
}: {
  /** Each person's photo by member id (owner rule, 8 Dec); initials where none. */
  avatars?: Readonly<Record<string, string | null>>;
  claims: Claim[];
  /** The month Month shows ("2026-12"): a row opens the person's month at it. */
  month: string;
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
  const [allOpen, setAllOpen] = useState(false);
  // v3.13's pay-day reminder links to /reports/month#expenses-to-pay. The card streams in after
  // the browser's own jump to the hash, so it brings itself into view once; no history is written.
  useEffect(() => {
    if (window.location.hash !== "#expenses-to-pay") return;
    document.getElementById("expenses-to-pay")?.scrollIntoView({ block: "start" });
  }, []);

  function open(group: PayGroup<Claim>) {
    setPaidOn(today);
    setError(null);
    setTarget(group);
  }

  // v3.15 M1 (owner, 10 Dec 2026): at ₹0 the card is one line, as tall as its content (no
  // stretch beside the Team card, no reserved rows or footer).
  if (groups.length === 0) {
    return (
      <section
        id="expenses-to-pay"
        aria-labelledby={`${id}-heading`}
        className={cn(
          PAY_CARD,
          "scroll-mt-[calc(var(--app-safe-top)+2.75rem+1px+1rem)] self-start md:scroll-mt-[calc(var(--app-top-bar-h)+1rem)]",
        )}
        data-slot="month-expenses"
        data-empty=""
      >
        <div className={PAY_HEAD}>
          <h2 id={`${id}-heading`} className="text-sm" data-slot="month-expenses-none">
            <span className="text-muted-foreground text-xs">Expenses to pay</span>{" "}
            <span className="font-semibold tabular-nums" data-slot="month-expenses-total">
              {formatRupees(0)}
            </span>
            <span className="text-muted-foreground"> · every approved claim is paid</span>
          </h2>
        </div>
      </section>
    );
  }

  const name = target?.claims[0]?.memberName ?? "";
  const amount = target ? formatRupees(target.paise / 100) : "";

  return (
    <section
      id="expenses-to-pay"
      aria-labelledby={`${id}-heading`}
      // Lands clear of the sticky title bar at every width (as v3.11's #person-…).
      className={cn(
        PAY_CARD,
        "scroll-mt-[calc(var(--app-safe-top)+2.75rem+1px+1rem)] md:scroll-mt-[calc(var(--app-top-bar-h)+1rem)]",
      )}
      data-slot="month-expenses"
    >
      <div className={PAY_HEAD}>
        <div className="flex shrink-0 flex-col">
          <h2
            id={`${id}-heading`}
            className="text-muted-foreground text-xs font-normal whitespace-nowrap"
          >
            Expenses to pay
          </h2>
          <p
            className="text-xl leading-tight font-semibold tabular-nums"
            data-slot="month-expenses-total"
          >
            {formatRupees(totalPaise / 100)}
          </p>
        </div>
        <p
          className="text-muted-foreground min-w-0 text-right text-xs"
          data-slot="month-expenses-count"
        >
          {claimsLabel(claims.length)}
          {/* Kept together ("· 2 people" never splits; owner's phone walk): as one block it moves
              to its own line when the line is short, and wraps inside only when even a whole line
              is too narrow, so at large text it never sticks out past the card (v4.5.2; it was
              whitespace-nowrap: " · 1 from earlier month" reached 1505 px on a 1280 px page). */}
          {earlier ? <span className="inline-block max-w-full">{` · ${earlier}`}</span> : null}
        </p>
      </div>
      <ul className={PAY_LIST} aria-label="People to pay">
        {groups.slice(0, PAY_SHOWN).map((group) => (
          <PersonRow
            key={group.memberId}
            group={group}
            month={month}
            onPay={open}
            avatarFileId={avatars[group.memberId] ?? null}
          />
        ))}
      </ul>
      {/* Owner, 8 Dec: four rows as drawn, then "+ n more", which opens everyone in a sheet; a
          quiet spacer keeps the card's height when there are four or fewer. */}
      {groups.length > PAY_SHOWN ? (
        <button
          type="button"
          onClick={() => setAllOpen(true)}
          data-slot="month-expenses-more"
          className={cn(
            PAY_MORE,
            "pressable-row focus-visible:ring-ring w-full text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset",
          )}
        >
          <span className="flex-1">+ {groups.length - PAY_SHOWN} more</span>
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </button>
      ) : (
        // The spacer keeps "+ n more"'s room on a laptop only; a phone's card ends with its rows.
        <div
          aria-hidden
          className={cn(PAY_MORE, "hidden lg:flex")}
          data-slot="month-expenses-spacer"
        />
      )}
      <ReviewSheet
        open={allOpen}
        onOpenChange={setAllOpen}
        title="Expenses to pay"
        description={`${formatRupees(totalPaise / 100)} · ${claimsLabel(claims.length)}`}
      >
        <ul className="divide-border divide-y" data-slot="month-expenses-all">
          {groups.map((group) => (
            <PersonRow
              key={group.memberId}
              group={group}
              month={month}
              onPay={open}
              avatarFileId={avatars[group.memberId] ?? null}
            />
          ))}
        </ul>
      </ReviewSheet>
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
          const wrongDate = businessDateProblem(paidOn, "Pick a payment date up to today.");
          if (wrongDate || paidOn > today) {
            setError(wrongDate ?? "Pick a payment date up to today.");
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

/** How many people the card shows before "+ n more" (the four drawn rows). */
const PAY_SHOWN = 4;

/** One person: the row opens their month; Mark paid opens the confirm sheet. */
function PersonRow({
  group,
  month,
  onPay,
  avatarFileId,
}: {
  avatarFileId: string | null;
  group: PayGroup<Claim>;
  month: string;
  onPay: (group: PayGroup<Claim>) => void;
}) {
  const first = group.claims[0]!;
  return (
    <li className={PAY_ROW} data-slot="month-expenses-person">
      <OverlayLink
        href={`/people/${group.memberId}/month?month=${month}`}
        data-slot="month-expenses-open"
        className={cn(
          PAY_WHO,
          "focus-visible:ring-ring -my-2 -ml-2 min-h-11 rounded-md py-2 pl-2 outline-none focus-visible:ring-2 active:opacity-80",
        )}
      >
        <PersonAvatar
          size={28}
          person={{ id: group.memberId, name: first.memberName, avatarFileId }}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          {/* Both wrap, never cut short: a name, and an amount. */}
          <span className="font-medium wrap-break-word" data-slot="month-expenses-name">
            {first.memberName}
          </span>
          <span className="text-muted-foreground text-xs break-words tabular-nums">
            {formatRupees(group.paise / 100)} · {claimsLabel(group.claims.length)}
          </span>
        </span>
      </OverlayLink>
      <Button
        variant="secondary"
        onClick={() => onPay(group)}
        aria-label={`Mark paid: ${first.memberName}`}
        data-slot="month-expenses-mark-paid"
      >
        Mark paid
      </Button>
    </li>
  );
}
