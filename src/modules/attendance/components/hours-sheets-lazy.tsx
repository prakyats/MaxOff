"use client";

import type { ComponentProps } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { AfterPage } from "@/core/ui/lazy/after-page";

import type { AskLeaveEarlySheet, LateSheet } from "./hours-sheets";

const loadLate = () => import("./hours-sheets").then((module) => module.LateSheet);
const loadAsk = () => import("./hours-sheets").then((module) => module.AskLeaveEarlySheet);

/**
 * The working-hours sheets **loaded after the page** (ARCHITECTURE §19; v1.9 W4): the strip sits on
 * My Day and Today, which hold a first-load budget. Opened before the code has arrived, a sheet
 * opens as soon as it does.
 */
export function LateSheetLazy({
  onLost,
  ...props
}: ComponentProps<typeof LateSheet> & {
  /** Its code could not be had: nothing was sent, and the tap that asked for it is the caller's to keep. */
  onLost?: () => void;
}) {
  return (
    <AfterPage
      load={loadLate}
      props={props}
      // v7.2: Start day is tapped where the signal comes and goes. A sheet whose code was lost with it
      // is asked for again by the tap; one that can't be had says so, and the next tap tries again.
      wanted={props.open}
      onLost={() => {
        onLost?.();
        props.onOpenChange(false);
        toast.error(NETWORK_ERROR_MESSAGE);
      }}
    />
  );
}

export function AskLeaveEarlySheetLazy(props: ComponentProps<typeof AskLeaveEarlySheet>) {
  return <AfterPage load={loadAsk} props={props} />;
}
