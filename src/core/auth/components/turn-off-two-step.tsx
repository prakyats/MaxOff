"use client";

import { type FormEvent, useState } from "react";

import type { ResultError } from "@/core/errors";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { toastResult } from "@/core/ui/toast";

import { turnOffTwoStep } from "../second-step-actions";

import { CodeField } from "./code-field";
import { LostPhone } from "./lost-phone";

/**
 * "Turn off two-step sign-in?" (v7.5, ADR-0019), with the code's box in it: a screen left open never undoes it.
 * Me's; `children` says what it means. Without the phone there is no code, so it says what to do then, as the
 * code's own screen does.
 */
export function TurnOffTwoStep({
  open,
  onOpenChange,
  owner,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  owner: boolean;
  children: string;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<ResultError | null>(null);
  const action = useAction(
    async () => {
      const result = await turnOffTwoStep({ code });
      if (!result.ok) {
        setError(result.error);
        setCode("");
        return;
      }
      toastResult(result, { success: "Two-step sign-in is off" });
      change(false);
    },
    { resetKey: open },
  );

  function change(next: boolean) {
    setCode("");
    setError(null);
    onOpenChange(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    action.run();
  }

  return (
    <Dialog open={open} onOpenChange={action.pending ? () => undefined : change}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Turn off two-step sign-in?</DialogTitle>
            <DialogDescription>{children}</DialogDescription>
          </DialogHeader>
          {error && !error.fieldErrors ? (
            <ErrorText slot="form-alert">{error.message}</ErrorText>
          ) : null}
          <CodeField value={code} onChange={setCode} error={error?.fieldErrors?.code?.[0]} />
          <div className="flex flex-col gap-1">
            <LostPhone owner={owner} />
          </div>
          <ActionStatus action={action} />
          {/* Stays at the sheet's foot when its words are longer than what the keyboard leaves. */}
          <DialogFooter className="sticky bottom-[calc(-1rem-var(--app-safe-bottom))] z-10 md:static">
            <Button
              variant="primary"
              type="submit"
              data-slot="two-step-turn-off"
              pending={action.pending}
              pendingLabel="Turning off…"
            >
              Turn off
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
