import { ChevronDownIcon, ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { type ApprovalWaiting, CompactLine } from "@/core/ui/composites/compact-line";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { ErrorText } from "@/core/ui/composites/error-text";
import { type AvatarPerson } from "@/core/ui/composites/person-avatar";
import { APPROVAL_ROW_MIN_H, ROW_BUTTON } from "@/core/ui/composites/row-metrics";
import { WaitingLink } from "@/core/ui/composites/waiting-link";
import { markLive } from "@/core/ui/navigation/attributes";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The calm rows that only open (owner 22 Dec 2026): `FactRow`, a name and its one fact, and `MoreRow`,
 * a card's quiet last row. Shared by every screen (the Owner's Today and Tasks, and since the calm
 * Clients, 23 Dec 2026, his clients, deliverables and projects), so they live beside the line they
 * draw (`CompactLine`). No "use client": a server page draws them with no code of theirs; a client
 * caller may pass `onOpen` instead of an address.
 */

/** A fact row's box: 48 px on one line, taller where it stacks. */
const FACT_ROW = "flex min-h-(--row-h) items-center gap-3 px-4 py-2";
/** A row led by a logo: 56 px on a phone, 48 px from `md`, as an approval's. */
const FACT_ROW_ROOMY = cn("flex items-center gap-3 px-4 py-2", APPROVAL_ROW_MIN_H);

/**
 * `tall`: from `md` as high as a `WorkRow` with its quiet line (52 px; in the laptop's look, 56). For a list that holds either: a
 * client's deliverables, which the Owner reads on an Admin's client and works on where they run it. The
 * loading outline can't know which, and nothing moves (owner 23 Dec 2026).
 */
const FACT_ROW_TALL = cn(FACT_ROW, "md:min-h-[max(3.25rem,var(--row-h))]");
const boxOf = (roomy: boolean, tall: boolean) =>
  roomy ? FACT_ROW_ROOMY : tall ? FACT_ROW_TALL : FACT_ROW;

/** A row past the first ones a phone shows (`data-more`, set by its list): the laptop's only. */
export const PHONE_LATER = "max-md:data-more:hidden";

const FOCUS = "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";

/** The look of a card's last row, "See all 14" opening in place included (`ShowFirst`). */
export const MORE_ROW =
  "text-muted-foreground focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * A card's last row when it holds more than it shows: "+3 more", "See all 8", "See the week". Quiet, so
 * the rows above it lead (owner 22 Dec 2026). `tab`: another tab, else a drill-down (§14.2 b); another
 * view of the page you are on is `MoreViewRow`. `onOpen` instead of an address: the rest opens in place
 * ("3 more", with ⌄; a view control, no history).
 */
export function MoreRow({
  href,
  onOpen,
  slot,
  tab = false,
  waitForTab,
  className,
  children,
}: {
  slot: string;
  /** Where it shows ("md:hidden": a phone's own "3 more"). */
  className?: string;
  children: ReactNode;
} & (
  | {
      href: string;
      tab?: boolean;
      /** Not fetched ahead before this tab is ("/tasks", on a home screen: `DrillLink`'s `waitForTab`). */
      waitForTab?: string;
      onOpen?: never;
    }
  | { onOpen: () => void; href?: never; tab?: never; waitForTab?: never }
)) {
  const words = <span className="min-w-0 break-words">{children}</span>;
  if (onOpen) {
    return (
      <li data-slot={slot} className={className}>
        <button
          type="button"
          onClick={onOpen}
          aria-expanded={false}
          className={cn("pressable-row w-full text-left", MORE_ROW)}
        >
          {words}
          <ChevronDownIcon className="text-faint size-4 shrink-0" aria-hidden />
        </button>
      </li>
    );
  }
  const content = (
    <>
      {words}
      <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
    </>
  );
  return (
    <li data-slot={slot} className={className}>
      {tab && waitForTab ? (
        <WaitingLink href={href} waitForTab={waitForTab} className={MORE_ROW}>
          {content}
        </WaitingLink>
      ) : tab ? (
        <Link href={href} className={cn("pressable-row", MORE_ROW)}>
          {content}
        </Link>
      ) : (
        <DrillLink href={href} className={MORE_ROW} {...(waitForTab ? { waitForTab } : {})}>
          {content}
        </DrillLink>
      )}
    </li>
  );
}

/**
 * A card's last row that holds the quiet rest **on the page** ("2 finished", "1 done"): a native
 * `<details>`, so it opens in place with no script and adds no history. `children`: the rest's rows.
 */
export function FoldedRows({
  slot,
  words,
  label,
  open = false,
  children,
}: {
  slot: string;
  /** Open from the start: there is nothing else to see. */
  open?: boolean;
  /** "2 finished". */
  words: string;
  /** The rest's list, for a screen reader ("Finished projects"). */
  label: string;
  children: ReactNode;
}) {
  return (
    <li data-slot={slot}>
      <details className="group" open={open}>
        <summary
          className={cn(
            MORE_ROW,
            "pressable-row cursor-pointer list-none [&::-webkit-details-marker]:hidden",
          )}
        >
          <span className="min-w-0 break-words">{words}</span>
          <ChevronDownIcon
            className="text-faint size-4 shrink-0 transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <ul aria-label={label} className="divide-border border-border divide-y border-t">
          {children}
        </ul>
      </details>
    </li>
  );
}

/**
 * A row that only opens (owner 22 Dec 2026): **a name, its one fact, ›**, the
 * same line as a Needs you row (`CompactLine`), with nothing to decide on it. Attention's rows, the
 * Owner's own tasks, the Owner's Tasks tab, and the Owner's clients, deliverables and projects.
 * `person` leads with the photo of whom it is about; when the title does not
 * name them, `personNamed` false says so to a screen reader and in the tooltip.
 */
export function FactRow({
  slot,
  id,
  kind,
  href,
  link: LinkInPanel,
  external = false,
  onOpen,
  holdTap,
  waitForTab,
  person,
  personNamed = false,
  lead,
  roomy = false,
  tall = false,
  title,
  note,
  marker,
  fact,
  alert,
  trailing,
  below,
  muted = false,
  held = false,
  error,
  data,
}: {
  slot: string;
  /** An address may name the row ("…#project-billing"). */
  id?: string;
  /** What the row is, for a screen's specs ("overdue", "not_noted"). */
  kind?: string;
  /** More `data-*` attributes on the row, for a screen's specs (`{ "data-task": id }`). */
  data?: { [key: `data-${string}`]: string | undefined };
  /** A drill-down; or `onOpen`, a panel over the page (a client caller); with neither, just words. */
  href?: string;
  /** What opens `href` for a row **inside a panel**: `OverlayLink`, which closes it first (§14.2 a). */
  link?: ComponentType<{ href: string; className: string; children: ReactNode }>;
  /** `href` is another site's (a client's Drive folder): it opens in a new tab, and says so. */
  external?: boolean;
  onOpen?: () => void;
  /** With `onOpen`: its own name, so a tap made before the page is live opens it too (§14.2 l). */
  holdTap?: string;
  /** Its prefetch waits for this tab's (`tab-prefetch-gate.ts`; a task's row on Today). */
  waitForTab?: string | undefined;
  person?: AvatarPerson | undefined;
  personNamed?: boolean;
  /** In the photo's place when the row is about no one person (`RowMark`), or a client's logo. */
  lead?: ReactNode;
  /** A list led by logos: a little taller on a phone. */
  roomy?: boolean;
  /** In a list whose rows may be `WorkRow`s for the same reader: as high as those from `md`. */
  tall?: boolean;
  title: string;
  /** Quietly after the title, only when it changes what the row means ("November", "Paused"). */
  note?: string | null | undefined;
  /** Beside the title: new comments. */
  marker?: ReactNode;
  /** Plain words ("Today, 4:30 pm"). */
  fact?: string | undefined;
  /** A dot and words: what is wrong ("17 h late" red, "Not noted · 24 h" amber). */
  alert?: ApprovalWaiting | null | undefined;
  /** Before ›: how far it is (a short bar). */
  trailing?: ReactNode;
  /** A quiet line of its own under them, only when there is one ("Sent back by Prishit, 9 Oct: the logo"). */
  below?: ReactNode;
  /** Finished: its name reads quietly. */
  muted?: boolean;
  /** Inside its Undo, or sent and waiting for the new list: drawn faded. */
  held?: boolean;
  /** What went wrong with it, under the row. */
  error?: string | undefined;
}) {
  const named = person && !personNamed ? person.name : null;
  const className = cn(FOCUS, boxOf(roomy, tall), below && "flex-wrap gap-y-1");
  const content = (
    <>
      <CompactLine
        avatar={person}
        lead={lead}
        title={
          <>
            {muted ? <span className="text-muted-foreground">{title}</span> : title}
            {note ? <span className="text-muted-foreground font-normal"> · {note}</span> : null}
            {named ? <span className="sr-only">, {named}</span> : null}
            {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
          </>
        }
        marker={marker}
        detail={fact}
        waiting={alert}
      />
      {trailing}
      {external ? (
        <ExternalLinkIcon className="text-faint size-4 shrink-0" aria-hidden />
      ) : href !== undefined || onOpen ? (
        <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
      ) : null}
      {below ? <span className="min-w-0 basis-full">{below}</span> : null}
    </>
  );
  return (
    <li
      {...data}
      id={id}
      data-slot={slot}
      data-kind={kind}
      data-held={held ? "" : undefined}
      className={cn("min-w-0 transition-opacity", held && "opacity-50", PHONE_LATER)}
    >
      {external && href !== undefined ? (
        <a href={href} target="_blank" rel="noreferrer" className={cn("pressable-row", className)}>
          {content}
        </a>
      ) : href !== undefined && LinkInPanel ? (
        <LinkInPanel href={href} className={className}>
          {content}
        </LinkInPanel>
      ) : href !== undefined ? (
        <DrillLink
          href={href}
          {...(waitForTab ? { waitForTab } : {})}
          {...(named ? { title: named } : {})}
          className={className}
        >
          {content}
        </DrillLink>
      ) : onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          {...(holdTap ? { ref: markLive, "data-hold-tap": holdTap } : {})}
          className={cn("pressable-row w-full text-left", className)}
        >
          {content}
        </button>
      ) : (
        <div className={className}>{content}</div>
      )}
      {error ? <ErrorText className="px-4 pb-2">{error}</ErrorText> : null}
    </li>
  );
}

/**
 * `rows` skeleton rows of a list of `FactRow`s: the photo, the name and its fact, on one line
 * from 26 rem and the fact under the name on a phone (`CompactLine`), then ›. `lead`: a photo, a
 * client's square logo, or none; `bar`: the row ends in a short bar; `fact`: false for rows that are
 * a name alone (the Owner's projects).
 */
export function FactRowsSkeleton({
  rows,
  lead = "photo",
  bar = false,
  fact = true,
  roomy = lead === "logo",
  tall = false,
}: {
  rows: number;
  lead?: "photo" | "logo" | "none";
  bar?: boolean;
  fact?: boolean;
  /** `FactRow`'s `roomy`: a row led by a logo is. */
  roomy?: boolean;
  /** `FactRow`'s `tall`. */
  tall?: boolean;
}) {
  return (
    <ul
      aria-hidden
      data-slot="loading-fact-rows"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, row) => (
        <FactRowSkeleton key={row} lead={lead} bar={bar} fact={fact} roomy={roomy} tall={tall} />
      ))}
    </ul>
  );
}

/** One of them, for a row that streams into a list already drawn. `button`: Show in ›'s place. */
export function FactRowSkeleton({
  lead = "photo",
  bar = false,
  fact = true,
  roomy = lead === "logo",
  tall = false,
  button = false,
}: {
  lead?: "photo" | "logo" | "none";
  bar?: boolean;
  fact?: boolean;
  roomy?: boolean;
  tall?: boolean;
  button?: boolean;
}) {
  return (
    <li aria-hidden>
      {/* The row's box inside the divider, as the link's. */}
      <div className={boxOf(roomy, tall)}>
        <span className="@container/line flex min-w-0 flex-1 items-center gap-3">
          {lead === "photo" ? (
            <Skeleton className="soft:size-8.5 size-7 shrink-0 rounded-full" />
          ) : null}
          {lead === "logo" ? <Skeleton className="size-8 shrink-0 rounded-md" /> : null}
          <span className="flex min-w-0 flex-1 flex-col @min-[26rem]/line:flex-row @min-[26rem]/line:justify-between">
            <span className="flex h-5 min-w-0 items-center">
              <Skeleton className="h-3.5 w-44 max-w-full" />
            </span>
            {fact ? (
              <span className="flex h-5 min-w-0 items-center">
                <Skeleton className="h-3.5 w-36 max-w-full" />
              </span>
            ) : null}
          </span>
        </span>
        {bar ? <Skeleton className="h-1.5 w-16 shrink-0 rounded-full" /> : null}
        {button ? (
          <Skeleton className={cn(ROW_BUTTON, "w-14 rounded-md")} />
        ) : (
          <Skeleton className="size-4 shrink-0" />
        )}
      </div>
    </li>
  );
}
