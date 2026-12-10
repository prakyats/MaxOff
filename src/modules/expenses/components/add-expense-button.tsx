"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";

import type { ClaimSetup } from "../domain/claims";

/** The claim form (a select, a photo picker and the upload code) loads when it first opens. */
const ExpenseClaimDialog = dynamic(
  () => import("./expense-claim-dialog").then((module) => module.ExpenseClaimDialog),
  { ssr: false },
);

/** Add expense, on the member's Expenses tab (3b.3): opens the claim form for one claim. */
export function AddExpenseButton({
  today,
  setup,
  primary = false,
}: {
  today: string;
  setup: Promise<ClaimSetup | null>;
  /** The one action of the empty list (PP-crew-10, V5b): the layer's solid button. */
  primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // The neutral solid trigger (it opens the form, never commits: ADR-0015) or the plain one.
  const tone = primary ? "strong" : "secondary";
  return (
    <>
      <Button
        variant={tone}
        onClick={() => setOpen(true)}
        type="button"
        ref={markLive}
        data-hold-tap="add-expense"
        data-slot="add-expense"
      >
        Add expense
      </Button>
      {open ? (
        <ExpenseClaimDialog today={today} setup={setup} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
