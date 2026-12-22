"use client";

import { type ComponentType, useEffect, useState } from "react";

import { inTurn } from "@/core/ui/lazy/idle-queue";

import type { LiveUpdatesProps } from "./live-updates";

/**
 * The live bell, loaded right after the page rather than with it (ARCHITECTURE §19): it draws
 * nothing, and the Realtime client is not small, so it stays out of every screen's first-load
 * JavaScript (`pnpm budget`). Held in state, not through `next/dynamic`, as `PullToRefreshLazy`
 * explains (a Suspense boundary in the shell stopped the view transitions).
 *
 * **Last in its turn** (`idle-queue.ts`), never straight from the effect: evaluating the client is
 * one long task, and it landed under a phone's first tap. Nothing is missed while it waits: the
 * first join catches up on whatever came between the server's count and the join
 * (`catchUpRefreshes`).
 */
export function LiveUpdatesLazy(props: LiveUpdatesProps) {
  const [Live, setLive] = useState<ComponentType<LiveUpdatesProps> | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      import("./live-updates").then((module) => {
        if (!cancelled) setLive(() => module.LiveUpdates);
      });
    const stop = inTurn(load, { rank: 2 });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);
  return Live ? <Live {...props} /> : null;
}
