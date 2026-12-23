import type { ItemView } from "../domain/views";

import { PlannedWords } from "./planned-words";

/**
 * A Client work row's words on Today: the deliverable, its client and when (owner 22 Dec 2026).
 * Server-safe: the row (`TodayClientWork`) and the loading row that stands in for it draw the same.
 */
export function TodayItemWords({
  view,
  where,
}: {
  view: Pick<ItemView, "title" | "planned">;
  where: string;
}) {
  return (
    <>
      <span className="text-sm font-medium break-words">{view.title}</span>
      <span className="text-muted-foreground text-xs break-words">
        {where}
        {view.planned ? (
          <>
            {" · "}
            <span data-slot="today-item-planned">
              <PlannedWords planned={view.planned} />
            </span>
          </>
        ) : null}
      </span>
    </>
  );
}
