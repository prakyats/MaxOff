"use client";

import { useId } from "react";

import { cn } from "@/core/lib/utils";
import { addISTDays, formatIST, type ISODate, istDayStart, istMonthEnd } from "@/core/time";

/** The two last days comp leave may have (v5.1.0): this month's last day and next month's. */
export function compLastDays(today: ISODate): [ISODate, ISODate] {
  const end = istMonthEnd(today);
  return [end, istMonthEnd(addISTDays(end, 1))];
}

/**
 * "Use by  ◉ 31 Dec  ○ 31 Jan" (the owner, 30 Dec 2026): the last day of the comp leave being granted, side by side.
 * The dates are the ones the window opened with, and the chosen one is sent as a date: a window left open over
 * midnight on a month's last day never grants another day than it shows.
 */
export function UseByChoice({
  dates,
  value,
  onChange,
}: {
  dates: readonly ISODate[];
  value: ISODate;
  onChange: (next: ISODate) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2" data-slot="use-by">
      <legend className="mb-1 text-sm font-medium">Use by</legend>
      <div className="grid grid-cols-2 gap-2">
        {dates.map((date) => (
          <label
            key={date}
            data-slot="use-by-option"
            data-date={date}
            className={cn(
              "border-border bg-card flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2",
              "has-[:checked]:border-strong has-[:checked]:bg-strong/5 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-3",
            )}
          >
            <input
              type="radio"
              name={name}
              value={date}
              checked={value === date}
              onChange={() => onChange(date)}
              className="accent-strong size-5 shrink-0"
            />
            <span className="font-medium">{formatIST(istDayStart(date), "d MMM")}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
