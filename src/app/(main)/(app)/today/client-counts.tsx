import { Fragment } from "react";

import { WaitingWords } from "@/core/ui/composites/compact-line";
import { openTaskWords } from "@/modules/dashboards";

/**
 * A client's line under its name on the Admin's Today: what is late first, then its open tasks and the
 * deliverables done in its running months ("1 overdue · 3 open tasks · Deliverables 4/6 done"). Both counts
 * are the summary the owner asked for (17 Dec 2026). On a narrow phone or at large text a count moves to the
 * next line whole, and a "·" stays with the words before it.
 */
export function ClientCounts({
  overdue,
  open,
  done,
}: {
  overdue: number;
  open: number;
  /** "Deliverables 4/6 done" (`clientProgressLine`); null when the client has none now. */
  done: string | null;
}) {
  const parts = [
    overdue > 0 ? <WaitingWords waiting={{ label: `${overdue} overdue`, tone: "danger" }} /> : null,
    openTaskWords(open),
    done,
  ].filter((part) => part !== null);
  return (
    <span data-slot="today-client-counts">
      {parts.map((part, at) => (
        <Fragment key={at}>
          {at > 0 ? " " : null}
          <span
            className={at === 0 && overdue > 0 ? "inline-block whitespace-nowrap" : "inline-block"}
          >
            {part}
            {at < parts.length - 1 ? "\u00a0·" : null}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
