"use client";

import type { ComponentProps } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { AfterPage } from "@/core/ui/lazy/after-page";

import type { CorrectDayDialog } from "./correct-day-dialog";

const loadDialog = () => import("./correct-day-dialog").then((module) => module.CorrectDayDialog);

/**
 * `CorrectDayDialog` **loaded after the page** (ARCHITECTURE §19), for the Owner's Approvals and Today,
 * whose first load is budgeted: it draws nothing until Correct… is tapped. Tapped before its code has
 * arrived, it opens as soon as it does; one whose code can't be had says so, and the next tap asks again.
 */
export function CorrectDayDialogLazy(props: ComponentProps<typeof CorrectDayDialog>) {
  return (
    <AfterPage
      load={loadDialog}
      props={props}
      wanted={props.target !== null}
      onLost={() => {
        props.onOpenChange(false);
        toast.error(NETWORK_ERROR_MESSAGE);
      }}
    />
  );
}
