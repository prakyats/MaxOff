import { HourglassIcon } from "lucide-react";

/**
 * A leave request still waiting, beside the person's first name: the month's **amber hourglass**
 * (owner, 22 Dec 2026, on every screen), never the word row after row. The words are said to a screen
 * reader, shown on hover, and on the request itself. No state, no handlers: the server draws it.
 */
export function LeaveWaiting() {
  return (
    <span
      title="Leave requested"
      data-slot="leave-waiting"
      className="text-attention ml-1.5 inline-flex align-[-1px]"
    >
      <HourglassIcon aria-hidden className="size-3" />
      <span className="sr-only"> Leave requested</span>
    </span>
  );
}
