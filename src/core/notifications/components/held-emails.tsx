import { ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { CARD_ROW_MIN_H, CARD_ROW_PADDING } from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";

import { heldEmailLines, type HeldEmails } from "../held-emails";

/**
 * Settings → Notifications, the Owner's: the emails the daily limit held back, a row a day (the Owner, 23 Dec
 * 2026: "Move it to Settings", off Today). The same card as the people above it: how many, over which limit
 * held them and what can be done, which nothing cuts short, since the page it opens doesn't repeat it. Amber
 * today, grey for yesterday. The row opens Thresholds, where the per-person limit is. Nothing when none were
 * held. Server-rendered.
 */
export function HeldEmailsList({ held }: { held: HeldEmails }) {
  const lines = heldEmailLines(held);
  if (lines.length === 0) return null;
  return (
    <ul
      aria-label="Emails held back"
      data-slot="held-emails"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {lines.map((line) => (
        <li key={line.day}>
          <DrillLink
            href="/settings/thresholds"
            data-slot="held-emails-row"
            data-day={line.day}
            className={cn(
              "hover:bg-muted/50 focus-visible:ring-ring flex items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-inset",
              CARD_ROW_MIN_H,
              CARD_ROW_PADDING,
            )}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-sm font-medium break-words">{line.title}</span>
              <StatusDot
                status={`held_${line.day}`}
                tone={line.day === "today" ? "attention" : "neutral"}
                label={line.reason}
              />
            </span>
            <ChevronRightIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
          </DrillLink>
        </li>
      ))}
    </ul>
  );
}
