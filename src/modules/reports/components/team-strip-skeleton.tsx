import { FactLineSkeleton } from "@/core/ui/composites/fact-line";

import { GhostWords, teamLine } from "./glance";

/**
 * `TeamStrip` while it loads (both views): its four facts and the line under them. `prior` names the
 * period before as the page will ("Nov", "the week of 7 Dec"), so the line keeps the page's height. A
 * loading screen, which gets no search params, draws `PendingTeamStrip` in its place.
 */
export function TeamStripSkeleton({ prior }: { prior: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5" aria-hidden>
      <FactLineSkeleton
        className={teamLine(prior)}
        words={[
          `19 not done, 8 more than ${prior}`,
          "5 overdue, +2 from before",
          `27% done, 48 pts worse than ${prior}`,
          "100% on time, 7 of 7 done · same",
        ]}
      />
      <p className="truncate text-xs">
        <GhostWords
          text="Compared with the same point in November (working day 16)."
          className="block w-fit max-w-full truncate"
        />
      </p>
    </div>
  );
}
