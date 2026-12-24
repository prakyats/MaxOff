"use client";

import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { toastResult } from "@/core/ui/toast";

import { resetMemberTwoStep } from "../actions/members";
import type { TeamMember } from "../domain/members";

/**
 * Somebody's lost phone (v7.5, ADR-0019): their authenticator app stops working and every device is
 * signed out, so the lost one is too. Their password alone signs them in until they turn it on again in Me.
 */
export function ResetTwoStepDialog({
  member,
  onClose,
}: {
  member: TeamMember;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Reset ${member.fullName}'s two-step sign-in?`}
      description={`The code on their phone stops working, and they are signed out on every device.${
        member.twoStep
          ? ` Only a password signs ${member.fullName} in until they turn it on again.`
          : ""
      }`}
      confirmLabel="Reset"
      pendingLabel="Resetting…"
      onConfirm={async () => {
        const result = await resetMemberTwoStep({ memberId: member.id });
        return toastResult(result, { success: "Two-step sign-in is reset" });
      }}
    />
  );
}
