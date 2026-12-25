import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { breakableName, splitName } from "@/core/lib/name-parts";
import { cn } from "@/core/lib/utils";

/** What a quiet word on a row asks for: nothing (muted), the viewer's step, or something wrong. */
export type RowTone = "quiet" | "attention" | "danger";

export const ROW_TONES: Record<RowTone, string> = {
  quiet: "text-muted-foreground",
  attention: "text-attention font-medium",
  danger: "text-destructive font-medium",
};

/** The small mark a row starts with, in line with its name. */
const MARK = "text-muted-foreground grid size-5 shrink-0 place-items-center";
const FOCUS = "focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2";
/** The facts, and what can be done beside them: under them once large text leaves no room. */
export const ROW_BESIDE = "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-3";
export const ROW_FACTS = "flex min-w-[min(100%,7rem)] flex-1 flex-col";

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
            <span data-slot="row-state" className={cn("text-xs md:text-sm", ROW_TONES[tone])}>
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
          className="shrink-0 max-md:-mr-2.5 md:size-(--button-h)"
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
 * Two lines for whoever works on it: the name whole, its facts under it, and what can be done. With
 * `opens` the row itself opens what is behind it, as a `QuietRow` does, from under its own actions.
 */
export function WorkingRow({
  mark,
  name,
  line = null,
  tone = "quiet",
  action = null,
  opens = null,
  slot = "working-row",
  data,
}: {
  mark: ReactNode;
  name: ReactNode;
  line?: ReactNode;
  tone?: RowTone;
  action?: ReactNode;
  /**
   * The tap on the row, and what a screen reader calls it: the name and its facts. `arrow`: a › at its end
   * says so, where nothing can be done.
   */
  opens?: { label: string; onOpen: () => void; arrow?: boolean } | null;
  slot?: string;
  data?: { [key: `data-${string}`]: string | undefined };
}) {
  const under = opens ? "pointer-events-none relative" : null;
  return (
    <li
      {...data}
      data-slot={slot}
      className="relative flex min-w-0 items-center gap-3 py-2 pr-2 pl-4"
    >
      {opens ? (
        <button
          type="button"
          data-slot="row-open"
          aria-label={opens.label}
          onClick={opens.onOpen}
          className={cn("pressable-row absolute inset-y-0 right-2 left-4", FOCUS)}
        />
      ) : null}
      <span aria-hidden className={cn(MARK, "self-start", under)}>
        {mark}
      </span>
      <span className={cn(ROW_BESIDE, under)}>
        <span aria-hidden={opens ? true : undefined} className={cn(ROW_FACTS, "gap-0.5")}>
          <span className="text-sm font-medium [overflow-wrap:anywhere]">{name}</span>
          {line ? (
            <span
              data-slot="row-state"
              className={cn("text-xs [overflow-wrap:anywhere] tabular-nums", ROW_TONES[tone])}
            >
              {line}
            </span>
          ) : null}
        </span>
        {action ? (
          <span className="pointer-events-auto ml-auto flex shrink-0 items-center">{action}</span>
        ) : opens?.arrow ? (
          <span aria-hidden className="grid h-8 w-6 shrink-0 place-items-center md:w-8">
            <ChevronRightIcon className="text-faint size-4" />
          </span>
        ) : null}
      </span>
    </li>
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
