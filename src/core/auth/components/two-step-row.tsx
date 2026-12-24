"use client";

import { useState } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { SettingRow } from "@/core/ui/composites/setting-row";
import { AfterPage } from "@/core/ui/lazy/after-page";

import { SECOND_STEP_SETUP_PATH } from "../second-step-paths";
import { TURN_OFF_OWN_TEXT } from "../second-step";

const loadTurnOff = () => import("./turn-off-two-step").then((module) => module.TurnOffTwoStep);

/**
 * Me's line for an Admin (v7.5, ADR-0019): two-step sign-in is their own choice while the Owner has it on.
 * Off opens the set-up, On the question that turns it off (loaded after the page). While the Owner has it
 * off, there is nothing to open.
 */
export function TwoStepRow({ on, offered }: { on: boolean; offered: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <SettingRow
        slot="me-two-step"
        title="Two-step sign-in"
        value={on ? "On" : "Off"}
        {...(on ? { onOpen: () => setAsking(true) } : {})}
        // Replace: the set-up is a one-time step and never stays under Me (§14.2 e).
        {...(!on && offered ? { href: SECOND_STEP_SETUP_PATH, replace: true } : {})}
      />
      {on || asking ? (
        <AfterPage
          load={loadTurnOff}
          props={{ open: asking, onOpenChange: setAsking, children: TURN_OFF_OWN_TEXT }}
          wanted={asking}
          onLost={() => {
            setAsking(false);
            toast.error(NETWORK_ERROR_MESSAGE);
          }}
        />
      ) : null}
    </>
  );
}
