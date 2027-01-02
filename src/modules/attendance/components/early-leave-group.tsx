"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { cn } from "@/core/lib/utils";
import { useAction } from "@/core/ui/action/use-action";

import { ApprovalListHeading, type ApprovalWaiting } from "@/core/ui/composites/approval-group";
import { CompactLine } from "@/core/ui/composites/compact-line";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import {
  APPROVAL_LIST,
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
} from "@/core/ui/composites/row-metrics";
import { Button } from "@/core/ui/primitives/button";
import { describeError, toastResult } from "@/core/ui/toast";

import { decideEarlyLeave } from "../actions/hours";
import { formatShortDay } from "@/core/time";

import { earlyLeaveFact, earlyLeavePreviewDetail, type EarlyLeaveRequest } from "../domain/hours";

/**
 * Who asks to leave early and is waiting for the Owner now, in Approvals (v1.9 W4; the working-hours sample §3;
 * WORKFLOWS §1: only the Owner decides), first on the page: **Stay**, or **Approve** (the day ends at the time
 * they asked). The calm row of every group (owner 22 Dec 2026), a name and when, but with both decisions on it
 * and their reason in full under it: it is decided within the hour, and has no panel of its own. Once their day
 * is over nobody waits any more, and the ask is on that day's line in Attendance (owner, 31 Dec 2026).
 */
export function EarlyLeaveGroup({
  requests,
  today,
  now,
  names,
}: {
  requests: EarlyLeaveRequest[];
  today: string;
  /** The page's clock, so "waiting 12 min" is the server's and never moves on hydration. */
  now: string;
  /** Each member as a row names them: the first name (`core/lib/short-name`). */
  names: Readonly<Record<string, string>>;
}) {
  if (requests.length === 0) return null;
  const headingId = "approvals-early-leave-heading";
  return (
    <section
      id="early-leave"
      aria-labelledby={headingId}
      data-slot="approval-group"
      data-group="early-leave"
      className="scroll-mt-20"
    >
      <ApprovalListHeading id={headingId} heading="Leaving early" count={requests.length} />
      <ul className={APPROVAL_LIST}>
        {requests.map((request) => (
          <Row
            key={request.id}
            request={request}
            name={names[request.memberId] ?? request.memberName}
            today={today}
            now={now}
          />
        ))}
      </ul>
    </section>
  );
}

function Row({
  request,
  name,
  today,
  now,
}: {
  request: EarlyLeaveRequest;
  name: string;
  today: string;
  now: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const decide = useAction(async (decision: "approve" | "stay") => {
    setError(null);
    const result = await decideEarlyLeave({ requestId: request.id, decision });
    const name = request.memberName;
    if (
      toastResult(result, {
        success:
          decision === "stay"
            ? `${name} was asked to stay`
            : `${name} can leave: their day ended at the time they asked`,
      })
    ) {
      setDone(true);
      router.refresh();
    } else if (!result.ok) {
      const { title, description } = describeError(result.error);
      setError(description ?? title);
      // Their day ended while the page stood open, or it was answered elsewhere: the list says where it is now.
      if (result.error.code === "INVALID_STATE") router.refresh();
    }
  });
  const busy = decide.pending || done;
  return (
    <li
      data-slot="approval-row"
      data-group="early-leave"
      data-member={request.memberId}
      data-state={done ? "decided" : "waiting"}
      className={cn(
        "flex min-w-0 items-center gap-x-3 pr-4 transition-opacity duration-300",
        APPROVAL_ROW_MIN_H,
        APPROVAL_ROW_WRAP,
        done && "opacity-50",
      )}
    >
      {/* Two buttons take more room than one: on a phone they go under the words, never beside a
          reason squeezed to a word a line. */}
      <div className="flex min-w-[min(100%,16rem)] flex-1 items-center gap-3 py-2 pl-4">
        <PersonAvatar
          person={{
            id: request.memberId,
            name: request.memberName,
            avatarFileId: request.memberAvatarFileId,
          }}
          size={28}
        />
        <div className="min-w-0 flex-1">
          <CompactLine
            title={name}
            detail={earlyLeaveFact(request, new Date(now), today, (date) =>
              formatShortDay(date, today),
            )}
            error={error ?? undefined}
            person
          />
          <p
            data-slot="early-leave-reason"
            className="text-muted-foreground text-sm [overflow-wrap:anywhere]"
          >
            {request.reason}
          </p>
        </div>
      </div>
      <div className="my-1.5 ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2 md:my-1">
        <Button
          variant="secondary"
          commits
          disabled={busy}
          onClick={() => decide.run("stay")}
          data-slot="early-leave-stay"
        >
          Stay
        </Button>
        <Button
          variant="secondary"
          commits
          disabled={busy}
          onClick={() => decide.run("approve")}
          data-slot="early-leave-approve"
        >
          Approve
        </Button>
      </div>
    </li>
  );
}

/**
 * The early-leave requests as the Owner's Today "Needs you" rows (v1.9 W4 Q2, advisor 2 Nov): the
 * compact rows of Today's one list (`layout="rows"` in `ApprovalGroup`), in its order, no heading
 * of their own. The row opens its group on Approvals (Stay lives there); the one button is
 * **Approve**, the neutral outline as in every Today row. No Undo: as on Approvals, an early leave is decided at once.
 */
export function EarlyLeavePreviewRows({
  requests,
  today,
  waiting,
  names,
}: {
  requests: EarlyLeaveRequest[];
  /** Today's IST date: a request from today says only the time. */
  today: string;
  /** How long each has waited, by id (the page's clock; Today's words). */
  waiting: Readonly<Record<string, ApprovalWaiting | null>>;
  /** Each member as a Today row names them: the first name (`core/lib/short-name`). */
  names: Readonly<Record<string, string>>;
}) {
  return (
    <>
      {requests.map((request) => (
        <PreviewRow
          key={request.id}
          request={request}
          name={names[request.memberId] ?? request.memberName}
          today={today}
          waiting={waiting[request.id] ?? null}
        />
      ))}
    </>
  );
}

function PreviewRow({
  request,
  name,
  today,
  waiting,
}: {
  request: EarlyLeaveRequest;
  name: string;
  today: string;
  waiting: ApprovalWaiting | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const approve = useAction(async () => {
    setError(null);
    const result = await decideEarlyLeave({ requestId: request.id, decision: "approve" });
    if (
      toastResult(result, {
        success: `${request.memberName} can leave: their day ended at the time they asked`,
      })
    ) {
      setDone(true);
      router.refresh();
    } else if (!result.ok) {
      const { title, description } = describeError(result.error);
      setError(description ?? title);
    }
  });
  const busy = approve.pending || done;
  return (
    <li
      data-slot="approval-row"
      data-group="early-leave"
      data-state={done ? "decided" : "waiting"}
      className={cn(
        "flex min-w-0 items-center gap-x-3 pr-4 transition-opacity duration-300",
        APPROVAL_ROW_MIN_H,
        APPROVAL_ROW_WRAP,
        done && "opacity-50",
      )}
    >
      <Link
        href="/approvals#early-leave"
        data-slot="approval-row-open"
        className={cn(
          "pressable-row focus-visible:ring-ring flex items-center gap-2 self-stretch py-2 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
          APPROVAL_ROW_WORDS,
        )}
      >
        {/* v3.2: the one line of every Needs you row (`CompactLine`). */}
        <CompactLine
          kind="Leaving early"
          avatar={{
            id: request.memberId,
            name: request.memberName,
            avatarFileId: request.memberAvatarFileId,
          }}
          title={name}
          detail={earlyLeavePreviewDetail(request, today, (date) => formatShortDay(date, today))}
          error={error ?? undefined}
          waiting={waiting}
          person
        />
      </Link>
      <Button
        variant="secondary"
        commits
        disabled={busy}
        onClick={() => approve.run()}
        data-slot="early-leave-approve"
        className={APPROVAL_ROW_BUTTON}
      >
        Approve
      </Button>
    </li>
  );
}
