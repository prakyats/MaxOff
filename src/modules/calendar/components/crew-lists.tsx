import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";

import {
  bookedLines,
  type CrewDay,
  type CrewLeaveKind,
  EVERYONE_AVAILABLE,
  everyoneAvailable,
  hasCrew,
  wholeTime,
} from "../domain/crew";

/**
 * The Crew on a day, for the Owner and Admins, in the laptop's Day, the phone's day and the pop-up a day
 * opens (the calm Calendar, owner 22 and 23 Dec 2026; PERMISSIONS §2 "Availability of others"), by first name, each group
 * only when it has someone:
 * - **Booked**: who booked whom, with the time, a plain line a booking in time order ("Ravi K · 11 am –
 *   1 pm · by Asha"; someone booked twice has two), never a task type, a title or a client;
 * - **On leave**: who is away, then who has asked, with the amber hourglass (`LeaveWaiting`), which
 *   also marks someone away who has asked for more ("Arjun · Half day" and the other half waiting);
 * - **Free**.
 * "Everyone is available" stands alone, and only when nobody is booked, away or waiting. Plain
 * markup, no state.
 */

const LEAVE_KIND: Record<CrewLeaveKind, string | null> = {
  full: null,
  half: "Half day",
  comp: "Comp leave",
};

const GROUP = "flex min-w-0 flex-col gap-1.5";
const TERM = "text-muted-foreground";

export function CrewLists({
  crew,
  nameOf,
  dayOff = null,
  dayOffSaidAbove = false,
  counted = false,
}: {
  crew: CrewDay;
  /** First names (`crewNames`). */
  nameOf: (name: string) => string;
  /** The day is off for everyone ("Weekly off", or the holiday): said instead of "Everyone is available". */
  dayOff?: string | null;
  /** The day's chips already say the day off: it is not said twice (owner's recheck, 20 Dec). */
  dayOffSaidAbove?: boolean;
  /** "Booked · 6": the pop-up says how many. */
  counted?: boolean;
}) {
  if (!hasCrew(crew)) return null;
  if (everyoneAvailable(crew)) {
    if (dayOff && dayOffSaidAbove) return null;
    return (
      <p data-slot="calendar-everyone-available" className="text-muted-foreground text-sm">
        {dayOff ?? EVERYONE_AVAILABLE}
      </p>
    );
  }
  return (
    <dl data-slot="calendar-away-free" className="flex flex-col gap-4 text-sm">
      {crew.busy.length > 0 ? (
        <div className={GROUP}>
          <dt className={TERM}>Booked{counted ? ` · ${crew.busy.length}` : ""}</dt>
          <dd data-slot="calendar-bookings" className="@container min-w-0">
            {/* Three columns as wide as their words; a long time gives way first, at its dash, and
                a name never breaks. With no room for three (very large text) a line's words wrap. */}
            <ul className="flex flex-col gap-y-1.5 @min-[17rem]:grid @min-[17rem]:grid-cols-[max-content_minmax(min-content,max-content)_minmax(max-content,1fr)] @min-[17rem]:gap-x-3.5">
              {bookedLines(crew, nameOf).map((line) => (
                <li
                  key={line.key}
                  data-slot="calendar-booking"
                  data-member={line.memberId}
                  className="flex flex-wrap items-baseline gap-x-2 @min-[17rem]:col-span-3 @min-[17rem]:grid @min-[17rem]:grid-cols-subgrid @min-[17rem]:gap-x-3.5"
                >
                  <span className="whitespace-nowrap">{line.who}</span>
                  <span className="tabular-nums">{wholeTime(line.when)}</span>
                  <span className="whitespace-nowrap">{line.by ? `by ${line.by}` : null}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {crew.onLeave.length + crew.requested.length > 0 ? (
        <div className={GROUP}>
          <dt className={TERM}>On leave</dt>
          <dd data-slot="calendar-on-leave" className="min-w-0">
            <ul className="flex flex-wrap gap-x-5 gap-y-1">
              {crew.onLeave.map((person) => (
                <li key={person.memberId} className="min-w-0 break-words">
                  {nameOf(person.name)}
                  {LEAVE_KIND[person.kind] ? (
                    <span className="text-muted-foreground"> · {LEAVE_KIND[person.kind]}</span>
                  ) : null}
                  {person.waiting ? <LeaveWaiting /> : null}
                </li>
              ))}
              {crew.requested.map((person) => (
                <li
                  key={person.memberId}
                  data-slot="calendar-leave-requested"
                  className="min-w-0 break-words"
                >
                  <Asked name={nameOf(person.name)} />
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {crew.free.length > 0 ? (
        <div className={GROUP}>
          <dt className={TERM}>Free</dt>
          <dd data-slot="calendar-free" className="min-w-0 break-words">
            {crew.free
              .map((person) => nameOf(person.name))
              // The reader first.
              .sort((a, b) => Number(b === "You") - Number(a === "You"))
              .join(", ")}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** A name with the hourglass beside its last word: a name wider than the whole list breaks, the sign never alone. */
function Asked({ name }: { name: string }) {
  const at = name.lastIndexOf(" ") + 1;
  return (
    <>
      {name.slice(0, at)}
      <span className="whitespace-nowrap">
        {name.slice(at)}
        <LeaveWaiting />
      </span>
    </>
  );
}
