import { formatIST, istDayStart } from "@/core/time";
import { LineBar } from "@/core/ui/composites/plain-list";

import { type CompBalance, compBalanceWords, daysLabel } from "../domain/credits";

/** One line on a laptop; on a phone always one under the other, so the list below never moves. */
const STRIP =
  "text-muted-foreground mb-6 flex flex-col gap-y-1 text-sm md:flex-row md:flex-wrap md:gap-x-6";

/**
 * The balance that leads Attendance (PP-crew-1, V5b; one quiet line since the calm Attendance, owner 23 Dec
 * 2026): the Crew's first question is "how much leave do I have?". Two facts, always both: the leave taken
 * so far this month, and the comp leave there is to take with its use-by date ("None" without any). A server
 * component; the page reads both (its own loader, never the shared layout).
 */
export function LeaveBalanceStrip({
  takenDays,
  comp,
  today,
}: {
  takenDays: number;
  comp: CompBalance;
  today: string;
}) {
  return (
    <dl data-slot="leave-balance" className={STRIP}>
      <Fact
        slot="leave-taken"
        label={`Taken in ${formatIST(istDayStart(today), "MMMM")}, to today`}
      >
        {daysLabel(takenDays)}
      </Fact>
      {/* With none, where it comes from. */}
      <Fact
        slot="comp-leave-balance"
        label="Comp leave"
        hint={comp.availableDays > 0 ? undefined : "granted for extra work"}
      >
        {compBalanceWords(comp)}
      </Fact>
    </dl>
  );
}

function Fact({
  slot,
  label,
  hint,
  children,
}: {
  slot: string;
  label: string;
  /** After it, quietly. */
  hint?: string | undefined;
  children: string;
}) {
  return (
    <div data-slot={slot} className="flex min-w-0 flex-wrap gap-x-1">
      <dt>{label}:</dt>
      <dd className="tabular-nums">
        <span className="text-foreground">{children}</span>
        {hint ? ` · ${hint}` : null}
      </dd>
    </div>
  );
}

/** The strip's loading state, a tracing of it: two facts on one line, or under each other on a phone. */
export function LeaveBalanceStripSkeleton() {
  return (
    <div aria-hidden data-slot="loading-leave-balance" className={STRIP}>
      <LineBar width="w-60" />
      <LineBar width="w-54" />
    </div>
  );
}
