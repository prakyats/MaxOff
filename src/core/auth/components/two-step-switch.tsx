"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { Card } from "@/core/ui/primitives/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";

import { SECOND_STEP_SETUP_PATH } from "../second-step-paths";

import { TurnOffTwoStep } from "./turn-off-two-step";

/**
 * Settings → Sign-in: two-step sign-in (v7.5, ADR-0019), off until the Owner turns it on here. On, it is a must
 * for the Owner, so it starts with their own code (`/second-step?setup=1`), and each Admin's own choice in Me
 * (`TwoStepRow`). Off takes a code.
 */
export function TwoStepSwitch({ on }: { on: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <Card data-slot="two-step" className="gap-0 p-0">
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0 flex-[1_1_12rem]">
          <p className="text-name">
            Two-step sign-in
            <span className="text-muted-foreground font-normal" data-slot="two-step-status">
              {" · "}
              {on ? "On" : "Off"}
            </span>
          </p>
          <p className="text-muted-foreground mt-0.5 text-(length:--fact-size) leading-(--fact-line)">
            {on
              ? "You add a code from an authenticator app after your password. Each Admin chooses in Me."
              : "The team signs in with a password. Turn this on to add a code from an authenticator app."}
          </p>
        </div>
        <Button variant="secondary" data-slot="two-step-change" onClick={() => setAsking(true)}>
          {on ? "Turn off" : "Turn on"}
        </Button>
      </div>
      {on ? (
        <TurnOffTwoStep open={asking} onOpenChange={setAsking}>
          Enter your code to confirm. Everyone keeps the code they set up. Until you turn this back
          on, it is asked for only before a new password.
        </TurnOffTwoStep>
      ) : (
        <TurnOn open={asking} onOpenChange={setAsking} />
      )}
    </Card>
  );
}

function TurnOn({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Turn on two-step sign-in?</DialogTitle>
          <DialogDescription>
            You set up your own code first. Each Admin can then turn it on for themselves, in Me.
            You can turn it off again here.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {/* pending: none (it opens the set-up, whose Turn on commits) */}
          <Button
            variant="primary"
            data-slot="two-step-set-up"
            // Replace: the set-up is a one-time step and never stays under Settings (§14.2 e).
            onClick={() => closeOverlaysThen(() => router.replace(SECOND_STEP_SETUP_PATH))}
          >
            Set up my code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
