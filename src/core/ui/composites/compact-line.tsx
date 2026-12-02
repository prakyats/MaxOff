import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { type AvatarPerson, PersonAvatar } from "./person-avatar";
import { TONE_DOT_CLASSES } from "./status-badge";

/**
 * The compact approval row's line and its waiting words, in their own file with no "use client"
 * (v3.2): the Owner's Today draws them from server components too (the folded person's row), and
 * must not pull the approvals group's client code into its first load (6.0 budget).
 */

/** "Waiting 4 days" and its colour (the dashboards' `waitingFor`, structurally). */
export type ApprovalWaiting = { label: string; tone: "muted" | "attention" | "danger" };

/**
 * How long a row has waited (B4): muted words under a day; from a day **a dot plus the word**,
 * amber, and red from three (FINAL 4: text colour alone never carries a state).
 */
export function WaitingWords({
  waiting,
  className,
}: {
  waiting: ApprovalWaiting;
  className?: string;
}) {
  return (
    <span
      data-slot="approval-waiting"
      data-tone={waiting.tone}
      className={cn(
        "inline-flex items-center gap-1.5 text-xs whitespace-nowrap",
        waiting.tone === "muted" ? "text-muted-foreground" : "text-foreground",
        className,
      )}
    >
      {waiting.tone === "muted" ? null : (
        <span
          aria-hidden
          className={cn("size-2 shrink-0 rounded-full", TONE_DOT_CLASSES[waiting.tone])}
        />
      )}
      {waiting.label}
    </span>
  );
}

/**
 * A compact row's one line (v3.2, one truth spec §A): the kind (from `sm`), the photo, the name,
 * then the detail, cut short first, and how long it has waited only from a day (amber; red from
 * three). Shared by every row of Today's Needs you, so they line up.
 */
export function CompactLine({
  kind,
  avatar,
  title,
  marker,
  detail,
  detailError = false,
  waiting,
}: {
  kind: string;
  avatar?: AvatarPerson | undefined;
  title: ReactNode;
  marker?: ReactNode;
  detail: ReactNode;
  detailError?: boolean;
  waiting?: ApprovalWaiting | undefined | null;
}) {
  // One line while the line is at least 11 rem wide (the name keeps 4 rem beside 4 rem of what
  // and when); narrower, as at large system text, what and when wraps under the name rather than
  // shrink to a sliver. The parent is the `@container/line`.
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 @min-[11rem]/line:flex-nowrap">
      <span
        data-slot="approval-kind"
        className="text-muted-foreground hidden shrink-0 text-xs sm:inline"
      >
        {kind}
      </span>
      {avatar ? <PersonAvatar person={avatar} size={20} /> : null}
      <span
        data-slot="approval-title"
        className="max-w-[70%] min-w-0 shrink truncate text-sm font-medium"
      >
        {title}
      </span>
      {marker}
      {detail === "" || detail === null || detail === undefined ? null : (
        <span
          data-slot={detailError ? "approval-error" : "approval-detail"}
          role={detailError ? "status" : undefined}
          className={cn(
            // Never under 4 rem: a cut-short line stays readable.
            "min-w-16 flex-1 basis-0 truncate text-xs",
            detailError ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {detail}
        </span>
      )}
      {waiting && waiting.tone !== "muted" ? (
        <WaitingWords waiting={waiting} className="shrink-0" />
      ) : null}
      {waiting && waiting.tone === "muted" && waiting.label === "Approved" ? (
        <WaitingWords waiting={waiting} className="shrink-0" />
      ) : null}
    </span>
  );
}
