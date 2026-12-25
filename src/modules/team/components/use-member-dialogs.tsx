"use client";

import { useState, useTransition } from "react";

import { answered } from "@/core/ui/action/answered";
import { tapPart } from "@/core/ui/lazy/tap-part";
import { toastResult } from "@/core/ui/toast";

import { issueInviteLink, reactivateMember } from "../actions/members";
import type { MemberActions, TeamMember } from "../domain/members";

import type { InviteLinkState } from "./invite-link-dialog";

/*
 * Each dialog draws nothing until its menu item is tapped, so its code loads then, not with the
 * People list or a person's page (ARCHITECTURE §19, "What draws nothing at first loads after
 * the page"; P2 item 4: the coordinator, invite and email dialogs were ~60 KB of `/people`'s
 * first load).
 */
const ChangeEmailDialog = tapPart(() =>
  import("./change-email-dialog").then((module) => module.ChangeEmailDialog),
);
const ResetTwoStepDialog = tapPart(() =>
  import("./reset-two-step-dialog").then((module) => module.ResetTwoStepDialog),
);
const DeactivateMemberDialog = tapPart(() =>
  import("./deactivate-member-dialog").then((module) => module.DeactivateMemberDialog),
);
const InviteLinkDialog = tapPart(() =>
  import("./invite-link-dialog").then((module) => module.InviteLinkDialog),
);
const ChangeCoordinatorDialog = tapPart(() =>
  import("./coordinator-dialogs").then((module) => module.ChangeCoordinatorDialog),
);
const InviteEmployeeDialog = tapPart(() =>
  import("./coordinator-dialogs").then((module) => module.InviteEmployeeDialog),
);
const ReactivateFreelancerDialog = tapPart(() =>
  import("./coordinator-dialogs").then((module) => module.ReactivateFreelancerDialog),
);

/** The code of every window these actions open, asked for as the ⋯ that lists them is reached or opens. */
function dialogsAhead(actions: MemberActions): void {
  if (actions.changeEmail) ChangeEmailDialog.ahead();
  if (actions.resetTwoStep) ResetTwoStepDialog.ahead();
  if (actions.deactivate || actions.revokeInvite) DeactivateMemberDialog.ahead();
  if (actions.copyInviteLink) InviteLinkDialog.ahead();
  if (actions.changeCoordinator) ChangeCoordinatorDialog.ahead();
  if (actions.inviteAsEmployee) InviteEmployeeDialog.ahead();
  if (actions.reactivate) ReactivateFreelancerDialog.ahead();
}

type DialogState =
  | { kind: "none" }
  | { kind: "email"; member: TeamMember }
  | { kind: "link"; member: TeamMember; state: InviteLinkState }
  | { kind: "two-step"; member: TeamMember }
  | { kind: "deactivate"; member: TeamMember }
  | { kind: "coordinator"; member: TeamMember }
  | { kind: "invite-employee"; member: TeamMember }
  | { kind: "reactivate-freelancer"; member: TeamMember };

/**
 * The Owner's member actions that open a dialog or run at once (1.3, 1.4), shared by the People
 * list and a person's ⋯ menu (3.4): change the sign-in email, reset two-step sign-in (their page
 * only, v7.5), copy an invite link, reactivate, revoke an invite or deactivate; for a freelancer
 * (ADR-0013, 4C) change the coordinator, invite them as an employee, and reactivate behind a
 * coordinator. Edit is not here: it is the person page's `EditableRecord`.
 */
export function useMemberDialogs() {
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const [, startTransition] = useTransition();
  const close = () => setDialog({ kind: "none" });

  // Issued once, on the menu click: a fresh link stops the previous one working.
  function issueLink(member: TeamMember) {
    setDialog({ kind: "link", member, state: null });
    startTransition(async () => {
      const result = await answered(() => issueInviteLink({ memberId: member.id }));
      setDialog((current) =>
        current.kind === "link" && current.member.id === member.id
          ? { ...current, state: result.ok ? { link: result.data.link } : { error: result.error } }
          : current,
      );
    });
  }

  function reactivate(member: TeamMember) {
    // A freelancer comes back only behind a coordinator (4A decision (a)): asked for first.
    if (member.engagement === "freelance") {
      setDialog({ kind: "reactivate-freelancer", member });
      return;
    }
    startTransition(async () => {
      const result = await answered(() => reactivateMember({ memberId: member.id }));
      if (result.ok) {
        toastResult(result, {
          success:
            result.data.status === "active"
              ? `${member.fullName} is active again`
              : `${member.fullName} is invited again: issue a new link`,
        });
      } else {
        toastResult(result);
      }
    });
  }

  const dialogs = (
    <>
      {dialog.kind === "email" ? (
        <ChangeEmailDialog key={dialog.member.id} member={dialog.member} onClose={close} />
      ) : null}
      {dialog.kind === "two-step" ? (
        <ResetTwoStepDialog member={dialog.member} onClose={close} />
      ) : null}
      {dialog.kind === "deactivate" ? (
        <DeactivateMemberDialog member={dialog.member} onClose={close} />
      ) : null}
      {dialog.kind === "link" ? (
        <InviteLinkDialog member={dialog.member} state={dialog.state} onClose={close} />
      ) : null}
      {dialog.kind === "coordinator" ? (
        <ChangeCoordinatorDialog key={dialog.member.id} member={dialog.member} onClose={close} />
      ) : null}
      {dialog.kind === "invite-employee" ? (
        <InviteEmployeeDialog key={dialog.member.id} member={dialog.member} onClose={close} />
      ) : null}
      {dialog.kind === "reactivate-freelancer" ? (
        <ReactivateFreelancerDialog key={dialog.member.id} member={dialog.member} onClose={close} />
      ) : null}
    </>
  );

  return {
    changeEmail: (member: TeamMember) => setDialog({ kind: "email", member }),
    resetTwoStep: (member: TeamMember) => setDialog({ kind: "two-step", member }),
    deactivate: (member: TeamMember) => setDialog({ kind: "deactivate", member }),
    changeCoordinator: (member: TeamMember) => setDialog({ kind: "coordinator", member }),
    inviteAsEmployee: (member: TeamMember) => setDialog({ kind: "invite-employee", member }),
    issueLink,
    reactivate,
    ahead: dialogsAhead,
    dialogs,
  };
}
