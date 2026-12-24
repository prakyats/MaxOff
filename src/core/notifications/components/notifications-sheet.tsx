"use client";

import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { OfflineLine } from "@/core/ui/connection/offline-line";
import { Separator } from "@/core/ui/primitives/separator";

import type { DeviceRow } from "../push/device-list";

import { DeviceList } from "./device-list";
import { PushDeviceRow } from "./push-device-row";
import { PushTestRow } from "./push-test-row";

/**
 * What Me's Notifications line opens (v7.5): this device ("Turn on here", 5.2), every device of the
 * member with Remove (5.5; red only in its confirmation) and the test push.
 */
export function NotificationsSheet({
  open,
  onOpenChange,
  here,
  publicKey,
  endpoints,
  devices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Notifications are on for this device: the list marks it, so nothing more is said above it. */
  here: boolean;
  publicKey: string | null;
  endpoints: readonly string[];
  devices: readonly DeviceRow[];
}) {
  return (
    <ReviewSheet open={open} onOpenChange={onOpenChange} title="Notifications">
      <div className="flex flex-col gap-4">
        <OfflineLine />
        {here ? null : (
          <>
            <PushDeviceRow publicKey={publicKey} endpoints={endpoints} />
            <Separator />
          </>
        )}
        <DeviceList rows={devices} />
        <Separator />
        <PushTestRow endpoints={endpoints} />
      </div>
    </ReviewSheet>
  );
}
