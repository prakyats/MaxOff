"use client";

import dynamic from "next/dynamic";
import { createContext, type ReactNode, use, useState } from "react";

import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";

import type { ClaimSetup } from "../domain/claims";

/** The claim form (a select, a photo picker and the upload code) loads when it first opens. */
const ExpenseClaimDialog = dynamic(
  () => import("./expense-claim-dialog").then((module) => module.ExpenseClaimDialog),
  { ssr: false },
);

const OpenClaimForm = createContext(() => {});

/**
 * The member's Expenses tab with its claim form (3b.3). **The form is the tab's, not its button's:**
 * the empty list has a button of its own, which goes when the first claim comes in, and a form
 * opened from it went with it, with whatever was typed (the next claim, on a slow signal).
 */
export function AddExpense({
  today,
  setup,
  children,
}: {
  today: string;
  setup: Promise<ClaimSetup | null>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <OpenClaimForm value={() => setOpen(true)}>
      {children}
      {open ? (
        <ExpenseClaimDialog today={today} setup={setup} onClose={() => setOpen(false)} />
      ) : null}
    </OpenClaimForm>
  );
}

/** Add expense, inside `AddExpense`: opens the claim form for one claim. */
export function AddExpenseButton({
  primary = false,
}: {
  /** The one action of the empty list (PP-crew-10, V5b): the layer's solid button. */
  primary?: boolean;
}) {
  const openForm = use(OpenClaimForm);
  // The neutral solid trigger (it opens the form, never commits: ADR-0015) or the plain one.
  const tone = primary ? "strong" : "secondary";
  return (
    <Button
      variant={tone}
      onClick={openForm}
      type="button"
      ref={markLive}
      data-hold-tap="add-expense"
      data-slot="add-expense"
    >
      Add expense
    </Button>
  );
}
