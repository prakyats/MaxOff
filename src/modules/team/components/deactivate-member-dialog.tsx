"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { getInBackground } from "@/core/http/background";
import { Loader2Icon } from "lucide-react";

import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Label } from "@/core/ui/primitives/label";
import { Textarea } from "@/core/ui/primitives/textarea";
import { toastResult } from "@/core/ui/toast";

import { deactivateMember } from "../actions/members";
import { ClientHandover, type HandoverMove } from "./client-handover";
import { FreelancerHandover, type FreelancerMove } from "./coordinator-dialogs";
import { CouldNotLoad } from "./could-not-load";
import { forgetChoices, useKeptChoice } from "./kept-choices";
import { StillWaiting, TaskHandover } from "./leaving-list";
import { deactivatedWords, type LeavingData, type TaskMove } from "../domain/leaving";
import type { TeamMember } from "../domain/members";
import { DEACTIVATE_REASON_MAX_LENGTH } from "../domain/limits";
import { ErrorText } from "@/core/ui/composites/error-text";

const STAYS_IN_REACH =
  // With the keyboard open they scroll with the rest, or they would cover the field typed in.
  "in-data-[keyboard=open]:static sticky bottom-[calc(-1rem-var(--app-safe-bottom))] z-10 md:bottom-[calc(-1*var(--dialog-p))] md:-mx-(--dialog-p) md:-mt-3 md:-mb-(--dialog-p) md:bg-popover md:px-(--dialog-p) md:pt-3 md:pb-(--dialog-p)";

/** Whether the window around this footer holds more than it can show, asked as its content changes. */
function useTallerThanScreen(): [boolean, (footer: HTMLDivElement | null) => void] {
  const [tall, setTall] = useState(false);
  const watching = useRef<(() => void) | null>(null);
  const footer = useCallback((element: HTMLDivElement | null) => {
    watching.current?.();
    watching.current = null;
    const window_ = element?.closest<HTMLElement>('[data-slot="dialog-content"]');
    if (!window_) return;
    const measure = () => setTall(window_.scrollHeight > window_.clientHeight + 1);
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      for (const part of [window_, ...window_.children]) sizes.observe(part);
      measure();
    };
    const parts = new MutationObserver(watch);
    parts.observe(window_, { childList: true });
    watch();
    watching.current = () => {
      parts.disconnect();
      sizes.disconnect();
    };
  }, []);
  return [tall, footer];
}

/**
 * Deactivate (active) or Revoke invite (invited): one transition, worded by state, with an
 * optional reason kept in the activity log (decided 2026-09-22). Not `ReasonDialog`, whose
 * reason is required. Deactivating an Admin moves their clients first, chosen here (phase 3
 * review, owner: no client is ever left without an Admin), and deactivating a coordinator moves
 * their freelancers first (ADR-0013 §2, 4C: no freelancer is ever left without a coordinator).
 *
 * The leaving list (owner 26 Dec 2026): their open tasks move the same way, and the window says what
 * still waits for the Owner about them. Everything moves with the deactivation or nothing does. What
 * is chosen is kept while one of the › lines is opened, and forgotten on Cancel. Somebody with
 * nothing open sees the window as it always was.
 */
export function DeactivateMemberDialog({
  member,
  onClose,
}: {
  member: TeamMember;
  onClose: () => void;
}) {
  const keep = member.id;
  const [reason, setReason] = useKeptChoice(keep, "reason", "");
  const runsClients = member.role === "admin" && member.status === "active";
  const [moves, setMoves] = useState<HandoverMove[] | null>(runsClients ? null : []);
  // Only an active employee can coordinate; the list loads with the dialog (null until then).
  const mayCoordinate = member.status === "active" && member.engagement === "permanent";
  const [freelancers, setFreelancers] = useState<FreelancerMove[] | null>(
    mayCoordinate ? null : [],
  );
  const revoke = member.status === "invited";
  const leaves = member.status === "active";
  const [leaving, setLeaving] = useState<LeavingData | "failed" | null>(null);
  const [tasks, setTasks] = useState<TaskMove[] | null>(null);
  // Read again when something changed under the window: the choices stay, the lists are new.
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!leaves) return;
    let live = true;
    // A plain request, never a server action (ARCHITECTURE §4.4): an effect sends it.
    void getInBackground<LeavingData>("/api/team/leaving", { member: member.id }).then((result) => {
      if (live) setLeaving(result.ok ? result.data : "failed");
    });
    return () => {
      live = false;
    };
  }, [leaves, member.id, round]);
  // A › line closes the window too: only then are the choices kept.
  const opensLine = useRef(false);
  const close = () => {
    if (!opensLine.current) forgetChoices(keep);
    onClose();
  };
  function readAgain() {
    if (runsClients) setMoves(null);
    if (mayCoordinate) setFreelancers(null);
    setTasks(null);
    setLeaving(null);
    setRound((now) => now + 1);
  }
  const action = useAction(async () => {
    const result = await deactivateMember({
      memberId: member.id,
      reason,
      ...(moves?.length ? { handover: moves } : {}),
      ...(freelancers?.length ? { freelancers } : {}),
      ...(leaves ? { tasks: tasks ?? [] } : {}),
    });
    const success = revoke || !result.ok ? "Invite revoked" : deactivatedWords(result.data);
    if (toastResult(result, { success })) {
      close();
    } else if (leaves && !result.ok && result.error.code === "CONFLICT") {
      readAgain();
    }
  });
  const { pending } = action;
  const reasonId = useId();
  const tooLong = reason.trim().length > DEACTIVATE_REASON_MAX_LENGTH;

  const [tall, footer] = useTallerThanScreen();

  function confirm() {
    action.run();
  }

  return (
    <Dialog open onOpenChange={(open) => (open || pending ? undefined : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {revoke ? `Revoke ${member.fullName}'s invite?` : `Deactivate ${member.fullName}?`}
          </DialogTitle>
          <DialogDescription>
            {revoke
              ? "Their invite link stops working. You can reactivate them later, which sends them back to invited."
              : "They lose access immediately, on every device. Their history stays, and you can reactivate them later."}
          </DialogDescription>
        </DialogHeader>
        {runsClients ? (
          <ClientHandover
            key={`clients-${round}`}
            member={member}
            onChange={setMoves}
            keep={keep}
            onRetry={readAgain}
          />
        ) : null}
        {mayCoordinate ? (
          <FreelancerHandover
            key={`freelancers-${round}`}
            member={member}
            onChange={setFreelancers}
            keep={keep}
            onRetry={readAgain}
          />
        ) : null}
        {!leaves ? null : leaving === null ? (
          <p
            className="text-muted-foreground flex min-h-11 items-center gap-2 text-sm"
            data-slot="leaving-loading"
          >
            <Loader2Icon className="size-4 animate-spin" aria-hidden />
            Checking what {member.fullName} has open…
          </p>
        ) : leaving === "failed" ? (
          <CouldNotLoad what={`what ${member.fullName} has open`} onRetry={readAgain} />
        ) : (
          <>
            <TaskHandover
              member={member}
              data={leaving}
              clients={moves}
              keep={keep}
              onChange={setTasks}
            />
            <StillWaiting
              member={member}
              data={leaving}
              busy={pending}
              onOpen={() => {
                opensLine.current = true;
              }}
            />
          </>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={reasonId}>Reason (optional)</Label>
          <Textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Recorded in the history, for whoever asks a year from now."
            rows={3}
            aria-invalid={tooLong ? true : undefined}
            aria-describedby={tooLong ? `${reasonId}-error` : undefined}
          />
          {tooLong ? (
            <ErrorText id={`${reasonId}-error`}>
              Keep the reason under {DEACTIVATE_REASON_MAX_LENGTH} characters.
            </ErrorText>
          ) : null}
        </div>
        <ActionStatus action={action} />
        {/* Taller than the screen, its buttons stay in reach; else the footer it always had. */}
        <DialogFooter ref={footer} className={tall ? STAYS_IN_REACH : undefined}>
          <Button
            type="button"
            variant="secondary"
            onClick={close}
            disabled={pending}
            data-dismiss=""
          >
            Cancel
          </Button>
          {/* The one solid red button, named for the action (ARCHITECTURE §14.1). */}
          <Button
            type="button"
            variant="danger"
            // A long name takes a second line, as on a phone; on one it pushed the button out of the window's side.
            className="md:h-auto md:min-h-(--button-h) md:shrink md:py-1 md:whitespace-normal"
            onClick={confirm}
            disabled={
              tooLong || moves === null || freelancers === null || (leaves && tasks === null)
            }
            pending={pending}
            pendingLabel={revoke ? "Revoking invite…" : "Deactivating…"}
          >
            {revoke ? `Revoke ${member.fullName}'s invite` : `Deactivate ${member.fullName}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
