import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { type ApprovalWaiting, WaitingWords } from "@/core/ui/composites/compact-line";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { ErrorText } from "@/core/ui/composites/error-text";
import { PHONE_LATER } from "@/core/ui/composites/fact-row";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { APPROVAL_ROW_MIN_H, ROW_BUTTON } from "@/core/ui/composites/row-metrics";
import { markLive } from "@/core/ui/navigation/attributes";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The working row (the calm Clients, owner 23 Dec 2026: an Admin's row is "name, when, who", and the
 * one next step): the name, a quiet line under it (when · where), what is wrong, how far it is, **one
 * button** and ›. The Owner's row beside it is `FactRow`, a name and one fact.
 *
 * - **The whole row opens** (an address, or `onOpen` over the page): the opener is stretched over it,
 *   and the button stands above it as a target of its own.
 * - **Where there is room** (26 rem of its own width, as `CompactLine`) what is wrong and how far it is
 *   stand on the right. **Narrower** (a phone) what is wrong goes under the name and `trailing` leaves:
 *   the caller says it in the quiet line (`metaNarrow`). Words wrap, never cut: an Admin reads the name
 *   here (owner, 22 Dec 2026); a date never splits and no line starts with "·" (`KeepTogether`).
 * - **Large text:** the button drops under the words, on the right.
 *
 * No "use client": a server page may draw it with an address; `onOpen` and a live button need a
 * client caller. `WorkRowsSkeleton` traces it.
 */
const BOX = "@container/work flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2";
const WORDS = "flex min-w-0 flex-[1_1_8rem] flex-col justify-center";
/** `text-sm`: the name's own line height, or the opener's taller one would push the quiet line down. */
const OPENER =
  "focus-visible:after:ring-ring text-left text-sm outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset";
/** Beside the words only where the row is wide enough. */
const WIDE = "hidden @min-[26rem]/work:inline-flex";
const NARROW = "@min-[26rem]/work:hidden";

export function WorkRow({
  slot,
  data,
  href,
  onOpen,
  holdTap,
  lead,
  title,
  meta,
  metaNarrow,
  alert,
  side,
  trailing,
  action,
  note,
  chevron = true,
  muted = false,
  held = false,
  error,
}: {
  slot: string;
  /** More `data-*` attributes on the row, for a screen's specs. */
  data?: { [key: `data-${string}`]: string | undefined };
  href?: string;
  onOpen?: () => void;
  /** With `onOpen`: its own name, so a tap made before the page is live opens it too (§14.2 l). */
  holdTap?: string;
  /** Before the words: a client's logo. */
  lead?: ReactNode;
  title: ReactNode;
  /** When · where, muted and small ("24 Dec · Monthly reels"). */
  meta?: string | undefined;
  /** That line where there is no room for `trailing`, saying it too ("… · Monthly reels · 4/15"). */
  metaNarrow?: string | undefined;
  /** What is wrong, a dot and words ("3 days late", "No date"). */
  alert?: ApprovalWaiting | null | undefined;
  /**
   * A second, quiet fact that stays on the right at every width with `alert` over it on a phone
   * (a client's "Next 24 Dec"). Without it, `alert` goes under the name there.
   */
  side?: string | null | undefined;
  /** How far it is (a short bar), only where there is room. */
  trailing?: ReactNode;
  /**
   * The row's one button. Beside `trailing` it keeps a width, so a list's bars stand in one column;
   * `null` keeps it for a row with nothing to do.
   */
  action?: ReactNode;
  /** A line of its own under the row ("Sent back by Prishit, 9 Oct: the logo"). */
  note?: ReactNode;
  chevron?: boolean;
  /** Finished: its name reads quietly. */
  muted?: boolean;
  /** Inside its Undo, or sent and waiting for the new list: drawn faded. */
  held?: boolean;
  error?: string | undefined;
}) {
  const name = (
    // `text-name` stands outside `cn`, which would take it for a colour and drop the grey.
    <span className={`text-name break-words ${muted ? "text-muted-foreground" : ""}`}>{title}</span>
  );
  const beside = side !== undefined;
  // `null`: nothing to do on this one, but its bar stays in the others' column.
  const column = trailing !== undefined && action !== undefined;
  return (
    <li
      {...data}
      data-slot={slot}
      data-held={held ? "" : undefined}
      className={cn("relative min-w-0 transition-opacity", held && "opacity-50", PHONE_LATER)}
    >
      <div className={cn(BOX, APPROVAL_ROW_MIN_H)}>
        {lead}
        <span className={WORDS}>
          {href !== undefined ? (
            <DrillLink href={href} className={OPENER}>
              {name}
            </DrillLink>
          ) : onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              {...(holdTap ? { ref: markLive, "data-hold-tap": holdTap } : {})}
              className={cn("pressable-row", OPENER)}
            >
              {name}
            </button>
          ) : (
            name
          )}
          {alert && !beside ? <WaitingWords waiting={alert} className={NARROW} /> : null}
          {meta ? (
            <span
              data-slot="work-row-meta"
              className={cn(
                "text-muted-foreground text-xs break-words",
                metaNarrow && "hidden @min-[26rem]/work:inline",
              )}
            >
              <KeepTogether text={meta} />
            </span>
          ) : null}
          {metaNarrow ? (
            <span
              data-slot="work-row-meta"
              className={cn("text-muted-foreground text-xs break-words", NARROW)}
            >
              <KeepTogether text={metaNarrow} />
            </span>
          ) : null}
        </span>
        {beside ? (
          <span className="flex shrink-0 flex-col items-end gap-1 @min-[26rem]/work:flex-row-reverse @min-[26rem]/work:items-center @min-[26rem]/work:gap-3">
            {alert ? <WaitingWords waiting={alert} /> : null}
            {side ? (
              <span
                data-slot="work-row-side"
                className="text-muted-foreground text-xs @min-[26rem]/work:text-(length:--fact-size) @min-[26rem]/work:leading-(--fact-line)"
              >
                {side}
              </span>
            ) : null}
          </span>
        ) : alert ? (
          <WaitingWords waiting={alert} className={cn(WIDE, "shrink-0")} />
        ) : null}
        {trailing ? <span className={cn(WIDE, "shrink-0")}>{trailing}</span> : null}
        {action || chevron ? (
          <span className="ml-auto flex max-w-full shrink-0 items-center gap-3">
            {/* Above the stretched opener: a tap on it is the button's alone. */}
            {action || column ? (
              <span
                className={cn(
                  "relative z-10 flex min-w-0",
                  column && "@min-[26rem]/work:min-w-28 @min-[26rem]/work:justify-end",
                )}
              >
                {action}
              </span>
            ) : null}
            {chevron ? (
              <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
            ) : null}
          </span>
        ) : null}
        {note ? <span className="basis-full">{note}</span> : null}
        {error ? <ErrorText className="relative z-10 basis-full">{error}</ErrorText> : null}
      </div>
    </li>
  );
}

/** `rows` skeleton rows of a list of `WorkRow`s: the name, the quiet line, the bar, the button, ›. */
export function WorkRowsSkeleton({
  rows,
  lead = false,
  bar = false,
  action = true,
  side = false,
  chevron = true,
}: {
  rows: number;
  /** A client's square logo, or a person's round mark ("photo"). */
  lead?: boolean | "photo";
  bar?: boolean;
  /** The row's button; "short": one word ("Call"), so a narrow column keeps it on the line. */
  action?: boolean | "short";
  side?: boolean;
  chevron?: boolean;
}) {
  return (
    <ul
      aria-hidden
      data-slot="loading-work-rows"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, row) => (
        <li key={row} className="min-w-0">
          <div className={cn(BOX, APPROVAL_ROW_MIN_H)}>
            {lead ? (
              <Skeleton
                className={cn(
                  "shrink-0",
                  lead === "photo" ? "soft:size-8.5 size-7 rounded-full" : "size-8 rounded-md",
                )}
              />
            ) : null}
            <span className={WORDS}>
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </span>
              <span className="flex h-4 items-center">
                <Skeleton className="h-3 w-28 max-w-full" />
              </span>
            </span>
            {side ? <Skeleton className="h-3.5 w-20 shrink-0" /> : null}
            {bar ? <Skeleton className={cn(WIDE, "h-1.5 w-28 shrink-0 rounded-full")} /> : null}
            {action || chevron ? (
              <span className="ml-auto flex shrink-0 items-center gap-3">
                {action ? (
                  <Skeleton
                    className={cn(ROW_BUTTON, "rounded-md", action === "short" ? "w-16" : "w-24")}
                  />
                ) : null}
                {chevron ? <Skeleton className="size-4 shrink-0" /> : null}
              </span>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
