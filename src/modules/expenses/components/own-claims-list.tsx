"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { fileUrl } from "@/core/storage";
import { FileImage } from "@/core/storage/components/file-image";
import { formatListDay } from "@/core/time";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import {
  FoldRow,
  PlainCard,
  PlainGroup,
  PlainGroups,
  PlainRow,
  WaitingSign,
} from "@/core/ui/composites/plain-list";
import { ReviewFacts, ReviewSheet } from "@/core/ui/composites/review-sheet";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { withdrawExpenseClaim } from "../actions/claims";
import {
  claimActions,
  claimOutcome,
  claimTitle,
  type ExpenseClaim,
  formatRupees,
} from "../domain/claims";
import { ownClaimDetail, ownClaimGroups } from "../domain/own-claims";

import { OWN_CLAIMS_COLUMNS } from "./own-claims-layout";

/**
 * The member's own claims by where they stand (Claims → Expenses, 3b.3; owner 23 Dec 2026): **To be paid**
 * with its sum, then waiting, rejected, paid, each saying how many; the ones they took back folded into a last
 * line of their own. A row says
 * what it was, what for, which day and how much; it opens its panel, which holds the receipt and, while the
 * claim waits, **Withdraw** with a named confirmation. Only the member's own (`listOwnClaims`): money is the
 * Owner's, and a person's own claims are the one exception.
 */
export function OwnClaimsList({
  claims,
  today,
  action,
}: {
  claims: ExpenseClaim[];
  /** The IST date. */
  today: string;
  /** Add expense, beside the first group. */
  action: ReactNode;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<ExpenseClaim | null>(null);
  const [folded, setFolded] = useState(true);
  const open = claims.find((claim) => claim.id === openId) ?? null;
  const { groups, withdrawn } = ownClaimGroups(claims);

  const row = (claim: ExpenseClaim) => (
    <PlainRow
      key={claim.id}
      slot="expense-claim"
      id={claim.id}
      onOpen={() => setOpenId(claim.id)}
      inColumns
    >
      <span className="flex min-w-0 flex-1 flex-col @min-[38rem]/list:contents">
        <span className="flex min-w-0 items-center gap-2">
          <span className="text-name min-w-0 break-words">{claim.note}</span>
          {claim.state === "submitted" ? <WaitingSign /> : null}
        </span>
        <span
          data-slot="claim-detail"
          className="text-muted-foreground min-w-0 text-(length:--fact-size) leading-(--fact-line) break-words"
        >
          {ownClaimDetail(claim, today)}
        </span>
      </span>
      <span data-slot="claim-amount" className="text-name shrink-0 text-right tabular-nums">
        {formatRupees(claim.amount)}
      </span>
    </PlainRow>
  );

  const takenBack =
    withdrawn.length > 0 ? (
      <>
        <FoldRow
          slot="claims-withdrawn"
          open={!folded}
          onToggle={() => setFolded((value) => !value)}
        >
          {withdrawn.length} withdrawn
        </FoldRow>
        {folded ? null : withdrawn.map(row)}
      </>
    ) : null;

  return (
    <>
      <PlainGroups columns={OWN_CLAIMS_COLUMNS}>
        {groups.map((group, index) => (
          <PlainGroup
            key={group.id}
            id={group.id}
            title={group.title}
            note={group.note}
            action={index === 0 ? action : undefined}
            inColumns
          >
            {group.id === "claims-all" ? takenBack : group.claims.map(row)}
          </PlainGroup>
        ))}
        {/* A card of its own: a claim they took back is not to be paid, whichever group stands last. */}
        {takenBack && groups[0]?.id !== "claims-all" ? (
          <PlainCard slot="claims-taken-back" label="Claims you took back" inColumns>
            {takenBack}
          </PlainCard>
        ) : null}
      </PlainGroups>

      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenId(null))}
        title={open?.note ?? ""}
        description={
          open ? (
            open.state === "submitted" ? (
              <WaitingSign words="Waiting for the Owner" />
            ) : (
              <StatusDot
                status={claimOutcome(open).status}
                label={claimOutcome(open).text}
                className="text-sm"
              />
            )
          ) : undefined
        }
        actions={
          open && claimActions(open).withdraw ? (
            <Button variant="destructive" onClick={() => setWithdrawing(open)}>
              Withdraw
            </Button>
          ) : null
        }
      >
        {open ? <ClaimPanel claim={open} today={today} /> : null}
      </ReviewSheet>
      <ConfirmDialog
        destructive
        open={withdrawing !== null}
        onOpenChange={(next) => (next ? null : setWithdrawing(null))}
        title="Withdraw this claim?"
        description={
          withdrawing
            ? `${formatRupees(withdrawing.amount)} · ${claimTitle(withdrawing)}. The Owner won't see it any more. You can add it again.`
            : undefined
        }
        confirmLabel="Withdraw claim"
        onConfirm={async () => {
          if (!withdrawing) return;
          const result = await withdrawExpenseClaim({ claimId: withdrawing.id });
          if (!toastResult(result, { success: "Claim withdrawn" })) return;
          // Taken back: its row goes behind the fold, and its panel closes with the question.
          setOpenId(null);
          router.refresh();
        }}
      />
    </>
  );
}

/** A claim opened: how much, which day, what for, the Owner's reason, and the receipt. */
function ClaimPanel({ claim, today }: { claim: ExpenseClaim; today: string }) {
  return (
    <div className="flex flex-col gap-4">
      <ReviewFacts
        facts={[
          { label: "Amount", value: formatRupees(claim.amount) },
          { label: "Spent on", value: formatListDay(claim.expenseDate, today) },
          { label: "Category", value: claim.categoryName },
          ...(claim.state === "rejected" && claim.decisionReason
            ? [{ label: "The Owner", value: claim.decisionReason }]
            : []),
        ]}
      />
      {claim.receiptFileId ? (
        <a
          href={fileUrl(claim.receiptFileId, "original")}
          target="_blank"
          rel="noreferrer"
          data-slot="receipt-link"
          className="pressable-row focus-visible:ring-ring self-start rounded-lg outline-none focus-visible:ring-2"
        >
          <FileImage
            fileId={claim.receiptFileId}
            alt="Your receipt"
            className="border-border max-h-64 w-auto max-w-full rounded-lg border"
          />
          <span className="text-muted-foreground mt-1 block text-xs">
            Tap to open the full photo
          </span>
        </a>
      ) : (
        <p className="text-muted-foreground">No receipt photo.</p>
      )}
    </div>
  );
}
