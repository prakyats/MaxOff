import { StatusDot } from "@/core/ui/composites/status-badge";

import {
  clockTime,
  dayTimesLine,
  describeEvent,
  describeHistoryDay,
  type HistoryDay,
  shownEvents,
  type Viewpoint,
} from "../domain/history";

/**
 * What a day came to, then how: every event in order, with the reason that came with it. In the panel of the
 * member's own day (`OwnAttendanceDays`) and, in the Owner's words, of someone else's (`AttendanceHistory`).
 */
export function DayTimeline({
  day,
  viewpoint,
  today,
}: {
  day: HistoryDay;
  viewpoint: Viewpoint;
  /** The IST date: today's open day has no end yet, not a missing one. */
  today: string;
}) {
  const summary = describeHistoryDay(day, viewpoint);
  const events = shownEvents(day, viewpoint);
  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-3">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Attendance</dt>
          <dd className="text-right">
            <StatusDot status={summary.dotStatus} label={summary.status} className="text-sm" />
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Start · end</dt>
          <dd className="text-right">{dayTimesLine(day, today)}</dd>
        </div>
        {summary.flags.length > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Notes</dt>
            <dd className="text-right">{summary.flags.join(" · ")}</dd>
          </div>
        ) : null}
      </dl>
      {events.length > 0 ? (
        <ol data-slot="day-timeline" className="border-border flex flex-col gap-3 border-l pl-4">
          {events.map((event) => {
            const line = describeEvent(event, viewpoint);
            return (
              <li key={event.id} data-slot="day-event" className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-xs">{clockTime(event.at)}</span>
                <span>{line.text}</span>
                {line.note ? (
                  <span className="text-muted-foreground break-words">{line.note}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
