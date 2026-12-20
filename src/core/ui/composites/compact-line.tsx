import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { KeepTogether } from "./keep-together";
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

/** "Waiting 3 days" → "3 days": in a row's second line the dot and colour say it is a wait. */
function shortWaiting(label: string): string {
  return label.replace(/^Waiting /, "");
}

/** The detail without the kind it starts with ("Leave · Sat 6 Dec" under the kind "Leave"). */
function withoutKind(kind: string | undefined, detail: ReactNode): ReactNode {
  if (!kind || typeof detail !== "string") return detail;
  const prefix = `${kind} · `;
  return detail.startsWith(prefix) ? detail.slice(prefix.length) : detail;
}

/**
 * One Needs you row's words (v3.2.1, owner-approved sample, 2 Dec): two lines beside the person's
 * photo. Line 1: the name or title in full (cut with "…" only when it truly cannot fit). Line 2,
 * 14 px muted: the kind first ("Leave", "Expense", "Attendance"), then what and when, then, from a
 * day, the waiting chip ("1 day" amber, red from three). The row's one button sits beside both
 * lines. On the owner's 412 px phone the one-line row cut names to a letter ("R", "I…").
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
  /** The row's kind first ("Leave"); left out, the row starts with its detail (v3.4). */
  kind?: string | undefined;
  avatar?: AvatarPerson | undefined;
  title: ReactNode;
  marker?: ReactNode;
  detail: ReactNode;
  detailError?: boolean;
  waiting?: ApprovalWaiting | undefined | null;
}) {
  const bare = detailError ? detail : withoutKind(kind, detail);
  // A date, a time range and "·" never split across lines (owner's v6.5 walk, 20 Dec 2026).
  const hasWhat = bare !== "" && bare !== null && bare !== undefined;
  const what = typeof bare === "string" && hasWhat ? <KeepTogether text={bare} /> : bare;
  const shownWaiting =
    waiting && (waiting.tone !== "muted" || waiting.label === "Approved") ? waiting : null;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      {avatar ? <PersonAvatar person={avatar} size={28} /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span data-slot="approval-title" className="min-w-0 truncate text-sm font-medium">
            {title}
          </span>
          {marker}
        </span>
        <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
          {/* Each part its own box, so a cut detail is clipped in its own place (never past the
              row's edge), and keeps 4 rem: narrower (large text), it wraps under the kind. */}
          {/* v3.4 (owner, from staging v3.2.1): an attendance row says its state and day first, with
              no generic kind before them ("Absent (proposed) · Wed 2 Dec"): leave `kind` out (or ""). */}
          {kind ? (
            <span data-slot="approval-kind" className="shrink-0">
              {kind}
            </span>
          ) : null}
          {hasWhat ? (
            <>
              {kind ? (
                <span aria-hidden className="shrink-0">
                  ·
                </span>
              ) : null}
              <span
                data-slot={detailError ? "approval-error" : "approval-detail"}
                role={detailError ? "status" : undefined}
                className={cn(
                  // Two lines before an ellipsis (owner, v3.4): the useful part is never cut first.
                  "line-clamp-2 min-w-16 flex-1 basis-16 break-words",
                  detailError && "text-destructive",
                )}
              >
                {what}
              </span>
            </>
          ) : null}
          {shownWaiting ? (
            <WaitingWords
              waiting={{ ...shownWaiting, label: shortWaiting(shownWaiting.label) }}
              className="shrink-0"
            />
          ) : null}
        </span>
      </span>
    </span>
  );
}
