"use client";

import dynamic from "next/dynamic";
import { type ComponentProps, Suspense } from "react";

/**
 * The welcome's walkthrough (5.5), in its own chunk (owner decision 2026-10-03, 7: all new client
 * code lazy on Me, nothing added to any other screen's first load). It still renders on the server,
 * so it is in the first paint and nothing moves.
 *
 * **In its own Suspense boundary.** `next/dynamic` with server rendering adds none, so a lazy part's
 * chunk would hold the hydration of everything up to the page's loading boundary: a tap on Me's
 * other rows before it arrived went to a page that was not live yet (a link loaded the whole
 * document, a button did nothing). The boundary keeps the wait to the part itself.
 */
const OnboardingStepsChunk = dynamic(() =>
  import("./onboarding-steps").then((module) => module.OnboardingSteps),
);

export function OnboardingSteps(props: ComponentProps<typeof OnboardingStepsChunk>) {
  return (
    <Suspense>
      <OnboardingStepsChunk {...props} />
    </Suspense>
  );
}
