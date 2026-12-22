"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

import { AfterPage } from "@/core/ui/lazy/after-page";
import { LostPartBoundary } from "@/core/ui/lazy/lost-part-boundary";

import type { PushSync as PushSyncPart } from "./push-sync";

/**
 * The push banner and the re-subscribe check, split out of the shared first load (phase 4
 * review A-L6: `/today` and `/my-day` sit at their first-load budget, and every signed-in screen
 * mounts these from the layout). The layout is above every error screen but the last one, so a
 * part of it whose request drops must not throw: either of these used to replace the whole
 * signed-in app with "MaxOff was updated" (22 Dec 2026).
 *
 * The banner still renders on the server, so its row is in the first paint and nothing moves; its
 * code (and the subscribe path) arrives in its own chunk, only for a member with no working device.
 */
const Banner = dynamic(() => import("./push-banner").then((module) => module.PushBanner));

export function PushBanner(props: ComponentProps<typeof Banner>) {
  return (
    <LostPartBoundary>
      <Banner {...props} />
    </LostPartBoundary>
  );
}

const loadPushSync = () => import("./push-sync").then((module) => module.PushSync);

/** The re-subscribe check draws nothing, so it loads after the page and nobody sees it fail. */
export function PushSync(props: ComponentProps<typeof PushSyncPart>) {
  return <AfterPage load={loadPushSync} props={props} />;
}
