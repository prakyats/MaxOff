import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { CARD_ROW_TITLE, CARD_ROW_TRAILING } from "@/core/ui/composites/row-metrics";
import { OnHoldBadge, StatusBadge } from "@/core/ui/composites/status-badge";
import { ProgressBar } from "@/core/ui/progress/segmented-meter";
import { meterLine, NO_DELIVERABLES_LINE, type ProjectSummary } from "@/modules/client-work";

/**
 * A client's projects as rows (7.3, 6b.11 (5)): the name, its repeat, the current cycle's meter in
 * miniature with its percent and progress line, the state; one tap opens the project. Shared by
 * the client's Projects tab and, since L6, the top of its Overview (the working ones).
 */
export function ProjectList({
  clientId,
  projects,
  label,
  below,
}: {
  clientId: string;
  projects: readonly ProjectSummary[];
  label: string;
  /** Under a project's row, inside its card (the Overview's next deliverable, owner 17 Dec 2026). */
  below?: (projectId: string) => ReactNode;
}) {
  if (projects.length === 0) return null;
  return (
    <ul
      aria-label={label}
      data-slot="project-list"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {projects.map((project) => (
        <li key={project.id}>
          <DrillLink
            href={`/clients/${clientId}/projects/${project.id}`}
            data-slot="project-row"
            className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
          >
            <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
              <span className="text-sm font-medium break-words">{project.name}</span>
              <span className="text-muted-foreground text-xs break-words">{project.meta}</span>
              {project.meter ? (
                // The cycle's meter in miniature (6b.11 (5)). PP-client-1: the bar, its figure and
                // the line under it are one measure, the stages, and say so ("50% of stages"; then
                // "6 of 12 stages · 1 of 3 deliverables done").
                <span className="mt-1 flex min-w-0 items-center gap-2" data-slot="project-meter">
                  <ProgressBar
                    counts={{
                      done: project.meter.done,
                      next: project.meter.next,
                      total: project.meter.units,
                    }}
                    label={`${project.meter.percent}% of stages: ${meterLine(project.meter)}`}
                    slot="project-meter-bar"
                    className="w-24 shrink-0 sm:w-32"
                  />
                  <span className="text-xs tabular-nums">
                    <span className="font-medium" data-slot="project-percent">
                      {project.meter.percent}%
                    </span>{" "}
                    <span className="text-muted-foreground">of stages</span>
                  </span>
                </span>
              ) : null}
              {(() => {
                const line = project.meter ? meterLine(project.meter) : project.progress;
                if (!line) return null;
                // The row under it is the next open deliverable in any cycle: with nothing in this
                // cycle, it is still open from another one, and the line says so instead of "No
                // deliverables in this cycle" above a deliverable (the Owner's audit, 19 Dec 2026).
                const words =
                  line === NO_DELIVERABLES_LINE && below?.(project.id)
                    ? "Nothing planned in this cycle yet · still open from another cycle:"
                    : line;
                return (
                  <span className="text-xs break-words" data-slot="project-progress">
                    {words}
                  </span>
                );
              })()}
            </span>
            <span className={cn("flex items-center gap-2", CARD_ROW_TRAILING)}>
              {project.held ? (
                // v2.0 X1: held reads On hold before anything else (ADR-0016; never Open).
                <OnHoldBadge />
              ) : project.readyToComplete ? (
                // PP-client-2: every deliverable done, the project still working (amber).
                <StatusBadge status="ready" tone="attention" label="Ready to complete" />
              ) : (
                <StatusBadge status={project.state} label={project.stateLabel} />
              )}
              <ChevronRightIcon className="text-muted-foreground size-4" aria-hidden />
            </span>
          </DrillLink>
          {below?.(project.id)}
        </li>
      ))}
    </ul>
  );
}
