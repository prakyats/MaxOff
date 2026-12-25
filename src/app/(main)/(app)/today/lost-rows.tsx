"use client";

import { type ComponentType, useCallback, useEffect, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ErrorText } from "@/core/ui/composites/error-text";
import {
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
} from "@/core/ui/composites/row-metrics";
import { reportLazyFailure } from "@/core/ui/lazy/lazy-failed";
import { LostPartBoundary } from "@/core/ui/lazy/lost-part-boundary";
import { Button } from "@/core/ui/primitives/button";

/** Every group on the page whose code is missing: one Try again asks for all of them. */
const lostGroups = new Set<() => void>();

/**
 * In the place of rows whose code did not load: what is missing, and Try again, which loads the code
 * and draws the rows here. Work that waits for someone is never left out without a word.
 */
export function LostRows<P extends object>({
  missing,
  load,
  props,
  card = false,
}: {
  /** "2 leave requests". */
  missing: string;
  load: () => Promise<ComponentType<P>>;
  props: P;
  /** The rows bring their own list, so this line has a card of its own meanwhile. */
  card?: boolean;
}) {
  const [Rows, setRows] = useState<ComponentType<P> | null>(null);
  const [loading, setLoading] = useState(false);
  const again = useCallback(() => {
    setLoading(true);
    load().then(
      (component) => setRows(() => component),
      (error: unknown) => {
        // Told again: a newer MaxOff may have come meanwhile (`AppUpdatedNotice` asks the server).
        reportLazyFailure(error);
        setLoading(false);
      },
    );
  }, [load]);
  useEffect(() => {
    if (Rows) return;
    lostGroups.add(again);
    return () => void lostGroups.delete(again);
  }, [Rows, again]);

  if (Rows) return <Rows {...props} />;
  const line = (
    <li
      data-slot="rows-lost"
      className={cn(
        "flex min-w-0 items-center gap-x-3 pr-4",
        APPROVAL_ROW_MIN_H,
        APPROVAL_ROW_WRAP,
      )}
    >
      <ErrorText slot="rows-lost-text" className={cn("py-2 pl-4", APPROVAL_ROW_WORDS)}>
        Couldn&apos;t load {missing}.
      </ErrorText>
      <Button
        type="button"
        variant="secondary"
        className={cn("h-11 md:h-(--button-h)", APPROVAL_ROW_BUTTON)}
        pending={loading}
        pendingLabel="Loading…"
        onClick={() => lostGroups.forEach((load) => load())}
      >
        Try again
      </Button>
    </li>
  );
  return card ? (
    <ul className="border-border bg-card shadow-raised overflow-hidden rounded-lg border">
      {line}
    </ul>
  ) : (
    line
  );
}

/**
 * `Rows` (a `next/dynamic` part the server draws) that keeps the page when its file does not load, on
 * a weak signal or after a deploy (22 Dec 2026): `LostRows` stands in its place, and everything else
 * on Today stays. `load` imports the same component again, and what it brought is **kept for the next
 * visit**: `next/dynamic` remembers its first failure for as long as the app is open, so without it
 * every return to Today said "Couldn't load" again.
 */
export function keepsThePage<P extends object>(
  Rows: ComponentType<P>,
  load: () => Promise<ComponentType<P>>,
  { card = false }: { card?: boolean } = {},
) {
  const kept: { Rows: ComponentType<P> } = { Rows };
  const again = async () => {
    // eslint-disable-next-line maxoff/answered-action -- a file, not a save; `LostRows` catches it and says so
    kept.Rows = await load();
    return kept.Rows;
  };
  return function KeptRows(props: P & { missing: string }) {
    return (
      <LostPartBoundary
        instead={<LostRows missing={props.missing} load={again} props={props} card={card} />}
      >
        <kept.Rows {...props} />
      </LostPartBoundary>
    );
  };
}
