import { cn } from "@/core/lib/utils";
import { ProgressBar } from "@/core/ui/progress/segmented-meter";

/**
 * "4/15" beside a short bar (the calm Clients, owner 23 Dec 2026): how far a project or a deliverable
 * is, at the end of its row. The figures keep one width, so the bars of a list stand in one column.
 */
export function StageProgress({
  done,
  total,
  next = 0,
  what = "stages",
  className,
}: {
  done: number;
  total: number;
  next?: number;
  what?: "stages" | "deliverables";
  className?: string;
}) {
  if (total === 0) return null;
  return (
    <span
      data-slot="stage-progress"
      className={cn("flex shrink-0 items-center gap-2 text-xs tabular-nums", className)}
    >
      <ProgressBar
        counts={{ done, next, total }}
        label={`${done} of ${total} ${what} done`}
        slot="stage-progress-bar"
        className="w-10 shrink-0 md:w-16"
      />
      <span className="text-muted-foreground w-9 text-right" aria-hidden>
        {done}/{total}
      </span>
    </span>
  );
}
