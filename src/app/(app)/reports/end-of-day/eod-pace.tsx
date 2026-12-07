import { cn } from "@/core/lib/utils";
import {
  type EodPaceAverage,
  neededWords,
  paceNote,
  paceWindowWords,
  rateWords,
} from "@/modules/reports";

import { EOD_BAR_COLOURS } from "./eod-key";
import { EOD_PACE_BARS_CLASS, EOD_PACE_CLASS } from "./list-row";

/**
 * v3.13 the pace card (locked design, page 9; 3 Dec correction): "are we finishing more a day than
 * we need to?" Deliverables done a day over the last 14 closed working days, against not done ÷
 * working days left after today (IST, today not counted), then a bar per day. Counts only.
 */
export function EodPace({
  average,
  notDone,
  daysLeft,
  needed,
  month,
}: {
  average: EodPaceAverage;
  notDone: number;
  daysLeft: number;
  needed: number | null;
  /** "December". */
  month: string;
}) {
  const scale = Math.max(1, ...average.days.map((day) => day.done));
  return (
    <section data-slot="eod-pace" aria-labelledby="eod-pace-title" className={EOD_PACE_CLASS}>
      <h2 id="eod-pace-title" className="text-muted-foreground text-xs">
        Deliverables done a day · {paceWindowWords(average.days)}
      </h2>
      {average.perDay === null ? (
        <p data-slot="eod-pace-quiet" className="text-muted-foreground mt-1 text-sm">
          No closed working day saved yet · {neededWords(needed, notDone, month)}
        </p>
      ) : (
        <>
          <p className="mt-1 text-2xl leading-8 font-semibold tabular-nums">
            {rateWords(average.perDay)}{" "}
            <span className="text-muted-foreground text-sm font-normal" data-slot="eod-pace-needed">
              a day · {neededWords(needed, notDone, month)}
            </span>
          </p>
          <div
            role="img"
            aria-label={`${average.total} done in ${average.days.length} days`}
            className={EOD_PACE_BARS_CLASS}
          >
            {average.days.map((day) => (
              <span
                key={day.date}
                className={cn(
                  "flex-1 rounded-t-sm",
                  day.done > 0 ? EOD_BAR_COLOURS.done : "bg-muted",
                )}
                style={{
                  height:
                    day.done > 0 ? `${Math.max(Math.round((day.done / scale) * 100), 8)}%` : "4%",
                }}
              />
            ))}
          </div>
          <p data-slot="eod-pace-note" className="text-muted-foreground mt-2 text-xs">
            {paceNote(average, notDone, daysLeft)}
          </p>
        </>
      )}
    </section>
  );
}
