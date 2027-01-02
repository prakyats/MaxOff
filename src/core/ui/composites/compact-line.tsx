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
        // Soft: a state is a tinted pill, its word in the state's own colour (soft.css, by this slot).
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

/** The detail without the kind it starts with ("Leave · Sat 6 Dec" under the kind "Leave"). */
function withoutKind(kind: string | undefined, detail: ReactNode): ReactNode {
  if (!kind || typeof detail !== "string") return detail;
  const prefix = `${kind} · `;
  return detail.startsWith(prefix) ? detail.slice(prefix.length) : detail;
}

/**
 * One row of the Owner's Today, Needs you and Attention alike: **a name and the one fact that
 * decides it** (owner 22 Dec 2026, the calm Today). A row from 26 rem wide (a laptop) is one line,
 * the name on the left and the fact on the right beside the button; narrower (a phone, large text)
 * the name comes first, in full up to two lines, then the fact. The fact is the kind and what
 * ("Leave · Thu 24 – Sat 26"), a deadline ("Due Mon 21 Dec"), and a dot with words ("Waiting 1 day"
 * amber, "17 h late" red). Everything else is one tap in. At very large text (a line under 10 rem)
 * nothing is cut: the words wrap as far as they need. A person's fact ends in its day, which decides
 * it, so it is not cut either ("Change to half day · comp (afternoon off) · Wed 30 Dec").
 */
export function CompactLine({
  kind,
  avatar,
  lead,
  title,
  marker,
  detail,
  note,
  error,
  waiting,
  person = false,
}: {
  /** The row's kind first ("Leave"); left out, the row starts with its detail (v3.4). */
  kind?: string | undefined;
  avatar?: AvatarPerson | undefined;
  /** In the photo's place when the row is not about one person (`RowMark`), so the names line up. */
  lead?: ReactNode;
  title: ReactNode;
  marker?: ReactNode;
  detail?: ReactNode;
  /** What the person wrote with it, in full, on a quiet line of its own under the rest. */
  note?: string | undefined;
  /**
   * Why the row's decision was not taken, on a line of its own under the rest: three of one person's
   * days refused by a lost signal are still told apart. Always read in full.
   */
  error?: string | undefined;
  /** A dot and words: a wait (shown only from a day, amber; red from three), or what is wrong. */
  waiting?: ApprovalWaiting | undefined | null;
  /** The title is a person's name: short, so where the row stacks the wait sits beside it. */
  person?: boolean;
}) {
  const bare = withoutKind(kind, detail);
  // A date, a time range and "·" never split across lines (owner's v6.5 walk, 20 Dec 2026).
  const hasWhat = bare !== "" && bare !== null && bare !== undefined;
  const what = typeof bare === "string" && hasWhat ? <KeepTogether text={bare} /> : bare;
  const wait =
    waiting && (waiting.tone !== "muted" || waiting.label === "Approved") ? waiting : null;
  const line = (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 @min-[26rem]/line:flex-nowrap">
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5 @min-[26rem]/line:flex-1",
          !person && "basis-full",
          // Stacked, a person's mark ("no network", v7.2) drops under a long name rather than cut it.
          person && "@max-[26rem]/line:flex-wrap",
        )}
      >
        <span
          data-slot="approval-title"
          className="text-name soft:@min-[26rem]/line:line-clamp-2 line-clamp-2 min-w-0 break-words @max-[10rem]/line:line-clamp-none @min-[26rem]/line:line-clamp-1"
        >
          {title}
        </span>
        {marker}
      </span>
      {kind || hasWhat ? (
        <span
          className={cn(
            "text-muted-foreground min-w-0 text-(length:--fact-size) leading-(--fact-line) break-words @max-[10rem]/line:line-clamp-none @min-[26rem]/line:shrink-0 @min-[26rem]/line:text-right",
            // Two lines before an ellipsis (owner, v3.4). A person's name is short and their fact ends
            // in its day: four lines hold the longest on a 320 px phone.
            person ? "line-clamp-4" : "line-clamp-2",
            person &&
              "order-last basis-full @min-[26rem]/line:order-none @min-[26rem]/line:basis-auto",
            // Stacked, the fact may use 4 px of the 12 px before the button (8 stay): "Late, leaving early · 28 Nov" was
            // one pixel too long for a 375 px phone that draws letters on whole pixels, and it is one row.
            person && "@max-[26rem]/line:-mr-1 @max-[26rem]/line:basis-[calc(100%+4px)]",
            // The title keeps its share of the line beside a long fact (a first name needs less).
            !wait
              ? "@min-[26rem]/line:max-w-[60%]"
              : person
                ? "@min-[26rem]/line:max-w-[50%]"
                : "@min-[26rem]/line:max-w-[40%]",
          )}
        >
          {kind ? <span data-slot="approval-kind">{kind}</span> : null}
          {/* Read aloud, as on every other line: hidden, "Leave" and "Thu 24" ran together. */}
          {kind && hasWhat ? " · " : null}
          {hasWhat ? <span data-slot="approval-detail">{what}</span> : null}
        </span>
      ) : null}
      {/* Whole on a line of its own first; longer than the line itself (large text), it wraps. */}
      {wait ? (
        <WaitingWords waiting={wait} className="max-w-full shrink-0 whitespace-normal" />
      ) : null}
    </span>
  );
  return (
    <span className="@container/line flex min-w-0 flex-1 items-center gap-3">
      {avatar ? <PersonAvatar person={avatar} size={28} /> : (lead ?? null)}
      {error || note ? (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {line}
          {note ? (
            <span
              data-slot="approval-note"
              className="text-muted-foreground text-sm [overflow-wrap:anywhere]"
            >
              {note}
            </span>
          ) : null}
          {error ? (
            <span
              data-slot="approval-error"
              role="status"
              className="text-destructive text-sm break-words"
            >
              {error}
            </span>
          ) : null}
        </span>
      ) : (
        line
      )}
    </span>
  );
}

/**
 * What stands in the photo's place when a row is not about one person (several people's days): a quiet
 * mark of the photo's size (28 px), so every name starts on one edge.
 */
export function RowMark({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      data-slot="row-mark"
      className="bg-muted text-muted-foreground soft:size-8.5 grid size-7 shrink-0 place-items-center rounded-full"
    >
      {children}
    </span>
  );
}
