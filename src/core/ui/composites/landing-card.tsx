import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The Owner's Reports landing cards (v3.7 "Reports landing, final", owner-approved 3 Dec 2026):
 * Work, Tasks, Team and Money. One frame for all four, so the landing reads as one set: the header
 * names the card and the page its glance opens ("Client work ›"), the body holds the glance, and
 * the footer holds at most two full-width rows, each one tap to the page that explains it. Every
 * card is always drawn; a row with nothing to say keeps its place with a quiet line, so a card's
 * height never depends on its data (the skeleton traces it exactly, §14.1). Server-safe.
 */

export const LANDING_FRAME =
  "border-border bg-card shadow-raised flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border px-4 pt-1 pb-4 sm:px-5";

/** A footer row: full width under a divider, 48 px, the words then the page's name and an arrow. */
const ROW =
  "border-border -mx-4 flex min-h-12 items-center gap-3 border-t px-4 py-2 text-sm sm:-mx-5 sm:px-5";

export function LandingCard({
  slot,
  title,
  sub,
  link,
  aside,
  busy = false,
  footer,
  footerFollows = false,
  children,
}: {
  /** The card's `data-slot` ("landing-work"); its title's id is `${slot}-title`. */
  slot: string;
  /** Words; an outline that must not name the card draws a bar. */
  title: ReactNode;
  /** A muted line under the header, across the card ("12 working days left, including today"). */
  sub?: ReactNode;
  /** The page the card's glance opens, named in the header ("Client work"). */
  link?: { href: string; label: ReactNode } | undefined;
  /**
   * v3.14 (the Admin's "Your clients" card, locked page 13): something in the header's end instead
   * of a link (the card's status chip). Ignored when `link` is given.
   */
  aside?: ReactNode;
  /** The skeleton: the same frame and header, `aria-busy`. */
  busy?: boolean;
  /** Up to two `LandingRow`s, under the body. */
  footer?: ReactNode;
  /**
   * The footer sits right under the body instead of at the card's bottom (the locked Tasks card,
   * owner's walk 8 Dec 2026): a taller neighbour in the row leaves its space below, not above.
   */
  footerFollows?: boolean;
  children: ReactNode;
}) {
  const id = `${slot}-title`;
  return (
    <section
      aria-labelledby={id}
      aria-busy={busy || undefined}
      data-slot={busy ? `${slot}-loading` : slot}
      className={cn(LANDING_FRAME, footer ? "pb-0" : undefined)}
    >
      <header className="flex min-h-11 items-center justify-between gap-3">
        <h2 id={id} className="min-w-0 text-base leading-tight font-semibold">
          {title}
        </h2>
        {link && busy ? (
          // The skeleton draws the link's words in its place, not a second link with its slot.
          <span className="text-muted-foreground -mr-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 px-2 text-sm">
            {link.label}
            <ChevronRightIcon aria-hidden className="size-4" />
          </span>
        ) : link ? (
          <DrillLink
            href={link.href}
            data-slot={`${slot}-open`}
            className="text-muted-foreground focus-visible:ring-ring -mr-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-2 text-sm outline-none focus-visible:ring-2"
          >
            {link.label}
            <ChevronRightIcon aria-hidden className="size-4" />
          </DrillLink>
        ) : aside ? (
          <span className="flex shrink-0 items-center">{aside}</span>
        ) : null}
      </header>
      {sub ? (
        <div className="text-muted-foreground -mt-3 text-sm text-pretty" data-slot={`${slot}-sub`}>
          {sub}
        </div>
      ) : null}
      {children}
      {footer ? (
        <div className={cn("flex flex-col", footerFollows ? undefined : "mt-auto")}>{footer}</div>
      ) : null}
    </section>
  );
}

/**
 * A footer row: what it counts ("3 stuck over 3 days"), then, muted, the page it opens ("Where work
 * is stuck") and an arrow. On a phone the page's name sits under the words (the words keep the
 * line); from `sm` it sits beside the arrow. `quiet` draws the words muted (nothing to act on).
 */
export function LandingRow({
  href,
  slot,
  quiet = false,
  page,
  label,
  data,
  lines = 1,
  children,
}: {
  href: string;
  slot: string;
  quiet?: boolean;
  /** The page's name, muted, under the words on a phone and before the arrow from `sm`. */
  page: string;
  /** The link's whole name when its words are cut short on screen. */
  label?: string;
  /** Extra `data-*` attributes on the link (a row's state, for tests and styles). */
  data?: Readonly<Record<`data-${string}`, string>>;
  /** 2: words that may take a second line (two full names) keep its place where they may. */
  lines?: 1 | 2;
  children: ReactNode;
}) {
  return (
    <DrillLink
      href={href}
      data-slot={slot}
      aria-label={label}
      {...data}
      className={cn(
        ROW,
        "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
      )}
    >
      <span className={cn(ROW_LINES, lines === 2 && TWO_LINES)}>
        <span
          className={cn("min-w-0 break-words", quiet ? "text-muted-foreground" : "font-medium")}
        >
          {children}
        </span>
        <span className={ROW_PAGE} data-slot={`${slot}-page`}>
          {page}
        </span>
      </span>
      <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </DrillLink>
  );
}

/** The row's words over its page's name on a phone; side by side from `sm`. */
const ROW_LINES =
  "flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-3";
/**
 * A row whose words may wrap: its height is the wrapped one on a phone and on a small laptop's half
 * card, so it is the same before the words are there. One line stands in its middle.
 */
const TWO_LINES = "max-sm:min-h-14 max-sm:justify-center lg:max-xl:min-h-10";
const ROW_PAGE = "text-muted-foreground shrink-0 text-xs leading-4 sm:text-right";

/** A footer row while it reads: the row's height, its words' bar, the page's bar, the arrow. */
export function LandingRowSkeleton({
  width = "w-44",
  lines = 1,
}: {
  width?: string;
  lines?: 1 | 2;
}) {
  return (
    <div aria-hidden className={ROW}>
      <span className={cn(ROW_LINES, lines === 2 && TWO_LINES)}>
        <span className="flex h-5 min-w-0 items-center">
          <Skeleton className={cn("h-3.5 max-w-full", width)} />
        </span>
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-20" />
        </span>
      </span>
      <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" />
    </div>
  );
}

/**
 * A footer row's place kept for a row that ships later (the locked design's reserved slot): the
 * row's box exactly (divider, 48 px), empty, hidden from assistive tech, no link and no read. The
 * card's height is final now, and the later row fills the same box without a move.
 */
export function LandingRowReserved({ slot }: { slot: string }) {
  return <div aria-hidden className={ROW} data-slot={slot} />;
}

/**
 * A card's figure cell (Tasks, Team, Money; the locked design's pair): the figure on its own line,
 * then muted words ("On time · 50 of 56 · 84% by now in Nov"). The words wrap, never cut
 * (owner: no truncation without a way to read the rest), in a box two lines tall, so every cell
 * holds its height (v3.11, advisor's walk 8 Dec 2026).
 */
export function LandingCell({
  slot,
  figure,
  label,
  second,
  tone,
}: {
  slot: string;
  figure: ReactNode;
  /** The cell's words ("On time", "Revision loops"). */
  label: ReactNode;
  /** More words on the same line, after " · " ("50 of 56 · 84% by now in Nov"). */
  second?: ReactNode;
  /** "warn": the figure in amber (something to look at). */
  tone?: "warn" | undefined;
}) {
  return (
    <div className={CELL} data-slot={slot}>
      <strong
        className={cn(
          "block text-lg leading-7 font-semibold tabular-nums",
          tone === "warn" ? "text-attention" : undefined,
        )}
      >
        {figure}
      </strong>
      {/* v3.15 O3: lines break evenly, never leaving one word alone on the last line. */}
      <p className="text-muted-foreground min-h-8 text-xs leading-4 text-pretty break-words">
        {label}
        {second ? <> · {second}</> : null}
      </p>
    </div>
  );
}

/** A cell's box: 10 px above and below, the card's side padding; the second has its divider. */
const CELL = "flex min-w-0 flex-col px-4 py-2.5 sm:px-5 [&+&]:border-border [&+&]:border-l";

/** A cell while it reads: line 1's 28 px and the words' two-line 32 px. */
export function LandingCellSkeleton() {
  return (
    <div aria-hidden className={CELL}>
      <span className="flex h-7 items-center">
        <Skeleton className="h-4 w-16 max-w-full" />
      </span>
      <span className="flex h-8 items-start pt-0.5">
        <Skeleton className="h-3 w-28 max-w-full" />
      </span>
    </div>
  );
}

/**
 * The pair of cells (the locked design): full width under a divider, two halves with a divider
 * between them. From `md` up; a phone says the same in one quiet line (`LANDING_LINE`; owner 23 Dec
 * 2026, "the first page, on the phone").
 */
export const LANDING_CELLS =
  "border-border -mx-4 hidden min-w-0 grid-cols-2 border-t last:-mb-4 sm:-mx-5 md:grid";
/** The cells' figures on a phone, a `FactLine` in the card's text: one fact a line. */
export const LANDING_LINE = "flex-col gap-y-0 text-xs md:hidden";

/** The hero line: a big figure, then its words ("12 of 30 due this month done"). */
export function LandingHero({
  slot,
  figure,
  children,
}: {
  slot: string;
  figure: ReactNode;
  children: ReactNode;
}) {
  return (
    <p className="text-sm" data-slot={slot}>
      <strong className="text-xl leading-7 font-semibold tabular-nums">{figure}</strong>{" "}
      <span className="text-muted-foreground">{children}</span>
    </p>
  );
}

/** The hero while it reads: its 28 px line. */
export function LandingHeroSkeleton({ width = "w-52" }: { width?: string }) {
  return (
    <span aria-hidden className="flex h-7 items-center">
      <Skeleton className={cn("h-5 max-w-full", width)} />
    </span>
  );
}

/** A thin bar of one share (0–100) on the neutral track: neutral by default (never a status). */
export function LandingBar({
  share,
  slot,
  label,
  fill = "bg-neutral",
}: {
  share: number;
  slot: string;
  label?: string | undefined;
  fill?: string;
}) {
  const width = Math.min(100, Math.max(0, share));
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot={slot}
      className="bg-neutral-soft flex h-1.5 w-full overflow-hidden rounded-full"
    >
      {width > 0 ? <span className={cn("h-full", fill)} style={{ width: `${width}%` }} /> : null}
    </div>
  );
}

/** The bar while it reads. */
export function LandingBarSkeleton() {
  return <Skeleton aria-hidden className="h-1.5 w-full rounded-full" />;
}
