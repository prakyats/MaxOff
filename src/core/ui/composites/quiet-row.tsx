import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { breakableName, splitName } from "@/core/lib/name-parts";
import { cn } from "@/core/lib/utils";
import { ProgressBar } from "@/core/ui/progress/segmented-meter";

/** What a quiet word on a row asks for: nothing (muted), the viewer's step, or something wrong. */
export type RowTone = "quiet" | "attention" | "danger";

const TONES: Record<RowTone, string> = {
  quiet: "text-muted-foreground",
  attention: "text-attention font-medium",
  danger: "text-destructive font-medium",
};

/** The small mark a row starts with, in line with its name. */
const MARK = "text-muted-foreground grid size-5 shrink-0 place-items-center";
const FOCUS = "focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2";
/** The facts, and what can be done beside them: under them once large text leaves no room. */
const BESIDE = "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-3";
const FACTS = "flex min-w-[min(100%,7rem)] flex-1 flex-col";

/**
 * One line of a **calm list** (v5.5, a task's Uploads; the owner, 22 Dec 2026: "a minimal app"): a
 * mark, a name, and a quiet word only while something is still to come. Everything else is one tap
 * in: the whole line opens it (`onOpen`), with › at its end. With `href` it ends in ↗ instead, a
 * target of its own, for what can be opened elsewhere.
 *
 * The lists of records keep `ListRow` (two lines, chips); this is for what sits inside one record.
 */
export function QuietRow({
  mark,
  name,
  label,
  state = null,
  tone = "quiet",
  onOpen,
  href = null,
  end = null,
  slot = "quiet-row",
}: {
  mark: ReactNode;
  name: ReactNode;
  /** The row's name for a screen reader; its state is added to it. */
  label: string;
  state?: string | null;
  tone?: RowTone;
  onOpen: () => void;
  href?: string | null;
  /** The row's own action in ›'s place ("Copy link"). */
  end?: ReactNode;
  slot?: string;
}) {
  return (
    <li
      data-slot={slot}
      // With large text the row's own action goes under it, and its word under the name.
      className={cn("flex min-w-0 items-center pl-4", end ? "flex-wrap gap-x-4 pr-4" : "pr-2")}
    >
      <button
        type="button"
        aria-label={state ? `${label}, ${state}` : label}
        onClick={onOpen}
        className={cn(
          "pressable-row flex min-h-11 flex-1 items-center gap-3 text-left md:min-h-10",
          end ? "min-w-[min(100%,12rem)]" : "min-w-0",
          FOCUS,
        )}
      >
        <span aria-hidden className={MARK}>
          {mark}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 py-1">
          <span className="@container flex min-w-[min(100%,5rem)] flex-1 text-sm">{name}</span>
          {state ? (
            <span data-slot="row-state" className={cn("text-xs md:text-sm", TONES[tone])}>
              {state}
            </span>
          ) : null}
        </span>
        {href || end ? null : (
          <span
            aria-hidden
            className="grid h-8 w-6 shrink-0 place-items-center max-md:-ml-1.5 md:w-8"
          >
            <ChevronRightIcon className="text-faint size-4" />
          </span>
        )}
      </button>
      {href ? (
        <OpenElsewhere
          href={href}
          label={`Open ${label} in Drive`}
          className="shrink-0 max-md:-mr-2.5 md:size-8"
        />
      ) : null}
      {end}
    </li>
  );
}

/** ↗: opens in a new tab, 44 px on a phone. */
export function OpenElsewhere({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      data-slot="open-elsewhere"
      className={cn(
        "pressable text-muted-foreground grid size-11 place-items-center",
        FOCUS,
        className,
      )}
    >
      <ExternalLinkIcon aria-hidden className="size-4" />
    </a>
  );
}

/**
 * Two lines for whoever works on it: the name whole, its facts under it, and what can be done. With `onOpen`
 * the name and its facts are a button to the rest of it, one tap in; what can be done stays beside it.
 */
export function WorkingRow({
  mark,
  name,
  line = null,
  tone = "quiet",
  action = null,
  slot = "working-row",
  data,
  onOpen,
  label,
}: {
  mark: ReactNode;
  name: ReactNode;
  line?: ReactNode;
  tone?: RowTone;
  action?: ReactNode;
  slot?: string;
  data?: { [key: `data-${string}`]: string | undefined };
  onOpen?: () => void;
  /** The button's name for a screen reader, with `onOpen`. */
  label?: string;
}) {
  const facts = (
    <>
      <span className="text-sm font-medium [overflow-wrap:anywhere]">{name}</span>
      {line ? (
        <span
          data-slot="row-state"
          className={cn("text-xs [overflow-wrap:anywhere] tabular-nums", TONES[tone])}
        >
          {line}
        </span>
      ) : null}
    </>
  );
  return (
    <li {...data} data-slot={slot} className="flex min-w-0 items-center gap-3 py-2 pr-2 pl-4">
      <span aria-hidden className={cn(MARK, "self-start")}>
        {mark}
      </span>
      <span className={BESIDE}>
        {onOpen ? (
          <button
            type="button"
            aria-label={label}
            onClick={onOpen}
            // The whole height of the row is the target, and the row is no taller for it.
            className={cn(FACTS, "pressable-row -my-2 gap-0.5 py-2 text-left", FOCUS)}
          >
            {facts}
          </button>
        ) : (
          <span className={cn(FACTS, "gap-0.5")}>{facts}</span>
        )}
        {action ? (
          <span className="ml-auto flex shrink-0 items-center">{action}</span>
        ) : onOpen ? (
          <span aria-hidden className="grid h-8 w-6 shrink-0 place-items-center md:w-8">
            <ChevronRightIcon className="text-faint size-4" />
          </span>
        ) : null}
      </span>
    </li>
  );
}

/** The 36 px square a detail row starts with: a file's ending, or how it came. */
export function RowTile({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold"
    >
      {children}
    </span>
  );
}

/** One row of the details behind a calm list: the name in full, every fact, a bar while it moves. */
export function DetailRow({
  mark,
  title,
  line,
  tone = "quiet",
  note = null,
  bar = null,
  action = null,
  className,
}: {
  mark: ReactNode;
  title: ReactNode;
  line: ReactNode;
  tone?: RowTone;
  note?: ReactNode;
  bar?: { done: number; total: number } | null;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2", className)}>
      {mark}
      <span className={BESIDE}>
        <span className={cn(FACTS, "gap-0.5")}>
          <span className="text-sm font-medium [overflow-wrap:anywhere]">{title}</span>
          <span className={cn("text-xs [overflow-wrap:anywhere] tabular-nums", TONES[tone])}>
            {line}
          </span>
          {note ? (
            <span className="text-muted-foreground text-xs text-pretty" data-slot="row-note">
              {note}
            </span>
          ) : null}
          {bar ? (
            <ProgressBar
              counts={{ done: bar.done, next: 0, total: Math.max(bar.total, 1) }}
              label={null}
              className="mt-1"
            />
          ) : null}
        </span>
        {action ? <span className="-my-2 ml-auto flex shrink-0 items-center">{action}</span> : null}
      </span>
    </span>
  );
}

/**
 * A file's name on one line, cut in the middle; the whole of it in the title and read aloud. Where not
 * even its end would fit (large text on a phone) it is whole, on as many lines as it takes.
 */
export function CutName({ name }: { name: string }) {
  const parts = splitName(name);
  if (!parts) return <span className="truncate font-medium">{name}</span>;
  return (
    <span className="flex min-w-0 font-medium" title={name}>
      <span aria-hidden className="min-w-0 truncate @max-[7rem]:hidden">
        {parts.head}
      </span>
      <span aria-hidden className="shrink-0 whitespace-pre @max-[7rem]:hidden">
        {parts.tail}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere] @min-[7rem]:sr-only">
        <WholeName name={name} />
      </span>
    </span>
  );
}

/** A file's name whole, where nothing opens it further: it wraps between its own words. */
export function WholeName({ name }: { name: string }) {
  return (
    <>
      {breakableName(name).map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? <wbr /> : null}
          {part}
        </Fragment>
      ))}
    </>
  );
}
