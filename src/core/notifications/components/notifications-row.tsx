"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { SettingRow } from "@/core/ui/composites/setting-row";
import { AfterPage } from "@/core/ui/lazy/after-page";

import { browserSubscription, currentPermission, currentSupport } from "../push/browser";
import type { DeviceRow } from "../push/device-list";

const loadSheet = () => import("./notifications-sheet").then((module) => module.NotificationsSheet);

type Here = "On" | "Off" | "Not on this device" | "Blocked here";

/** How this device stands: its own subscription against the member's active devices. */
async function howItStands(publicKey: string | null, endpoints: readonly string[]): Promise<Here> {
  const elsewhere = endpoints.length > 0 ? "Not on this device" : "Off";
  if (!publicKey || currentSupport().kind !== "ready") return elsewhere;
  if (currentPermission() === "denied") return "Blocked here";
  const current = await browserSubscription();
  return current && endpoints.includes(current.endpoint) ? "On" : elsewhere;
}

/**
 * Me's one line for notifications (v7.5): how this device stands. A tap opens the rest: turning them
 * on here, the member's devices and a test (`NotificationsSheet`, loaded after the page). The value
 * is known only in the browser, so the server draws none; the row is one line either way.
 */
export function NotificationsRow({
  publicKey,
  endpoints,
  devices,
}: {
  publicKey: string | null;
  /** The member's active endpoints (their own devices), from the server. */
  endpoints: readonly string[];
  devices: readonly DeviceRow[];
}) {
  const [open, setOpen] = useState(false);
  const [here, setHere] = useState<Here | null>(null);
  useEffect(() => {
    let gone = false;
    howItStands(publicKey, endpoints).then(
      (next) => {
        if (!gone) setHere(next);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [publicKey, endpoints]);
  return (
    <>
      <SettingRow
        slot="me-notifications"
        title="Notifications"
        value={here}
        onOpen={() => setOpen(true)}
      />
      <AfterPage
        load={loadSheet}
        props={{ open, onOpenChange: setOpen, here: here === "On", publicKey, endpoints, devices }}
        wanted={open}
        onLost={() => {
          setOpen(false);
          toast.error(NETWORK_ERROR_MESSAGE);
        }}
      />
    </>
  );
}
