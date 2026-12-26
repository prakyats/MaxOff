import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { ROW_BESIDE, ROW_FACTS, ROW_TONES, type RowTone } from "@/core/ui/composites/quiet-row";
import { ProgressBar } from "@/core/ui/progress/segmented-meter";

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

/**
 * One row of the details behind a calm list (`quiet-row.tsx`): the name in full, every fact, a bar while it moves.
 * A file of its own, because a panel loads after the page and its list with it.
 */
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
      <span className={ROW_BESIDE}>
        <span className={cn(ROW_FACTS, "gap-0.5")}>
          <span className="text-sm font-medium [overflow-wrap:anywhere]">{title}</span>
          <span className={cn("text-xs [overflow-wrap:anywhere] tabular-nums", ROW_TONES[tone])}>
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
