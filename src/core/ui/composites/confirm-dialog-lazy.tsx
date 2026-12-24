"use client";

import type { ComponentProps } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { AfterPage } from "@/core/ui/lazy/after-page";

import type { ConfirmDialog } from "./confirm-dialog";

const loadConfirmDialog = () => import("./confirm-dialog").then((module) => module.ConfirmDialog);

/**
 * `ConfirmDialog` **loaded after the page** (6.0, the first-load diet; ARCHITECTURE §19), for a
 * screen whose first load is budgeted (My Day, Today): the dialog draws nothing until it is
 * opened, so the alert dialog's code stays out of the first load. Same props; opened before the
 * code has arrived, it opens as soon as it does; one whose code can't be had says so, and the next tap
 * asks for it again.
 */
export function ConfirmDialogLazy(props: ComponentProps<typeof ConfirmDialog>) {
  return (
    <AfterPage
      load={loadConfirmDialog}
      props={props}
      wanted={props.open}
      onLost={() => {
        props.onOpenChange(false);
        toast.error(NETWORK_ERROR_MESSAGE);
      }}
    />
  );
}
