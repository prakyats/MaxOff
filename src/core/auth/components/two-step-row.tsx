"use client";

import { useState } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { SettingRow } from "@/core/ui/composites/setting-row";
import { AfterPage } from "@/core/ui/lazy/after-page";

import { setUpPath } from "../second-step-paths";
import { TURN_OFF_OWN_TEXT } from "../second-step";

const loadTurnOff = () => import("./turn-off-two-step").then((module) => module.TurnOffTwoStep);

/**
 * Me's line for two-step sign-in (ADR-0019), the same for every role: their own, linked to nobody else's
 * (owner 24 Dec 2026). Off opens the set-up, On the question that turns it off (loaded after the page).
 * `back`: the Me it opened from, when that is not the plain one.
 */
export function TwoStepRow({
  on,
  owner,
  back,
}: {
  on: boolean;
  owner: boolean;
  back?: string | undefined;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <SettingRow
        slot="me-two-step"
        title="Two-step sign-in"
        value={on ? "On" : "Off"}
        {...(on ? { onOpen: () => setAsking(true) } : {})}
        // Replace: the set-up is a one-time step and never stays under Me (§14.2 e).
        {...(!on ? { href: setUpPath(back), replace: true } : {})}
      />
      {on || asking ? (
        <AfterPage
          load={loadTurnOff}
          props={{ open: asking, onOpenChange: setAsking, owner, children: TURN_OFF_OWN_TEXT }}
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
