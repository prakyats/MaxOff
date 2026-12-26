"use client";

import Link from "next/link";
import { RotateCwIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useState } from "react";

import { describeBoundaryError } from "@/core/errors/boundary";
import { captureException } from "@/core/observability/client";
import {
  APP_UPDATED_TITLE,
  isNetworkError,
  isStaleDeployError,
  NETWORK_ERROR_SCREEN,
} from "@/core/ui/action/stale-deploy";
import { ErrorState, UNDER_THE_BELL } from "@/core/ui/composites/error-state";
import { LateScreen } from "@/core/ui/motion/late-screen";
import { pageFreshness } from "@/core/ui/navigation/history-freshness";
import { Button } from "@/core/ui/primitives/button";
import { rereadPage } from "@/core/upload/sending";

/**
 * Asks for the page again when `error` is one the router kept from an earlier visit (26 Dec 2026). It keeps a
 * page that ended in an error as long as any other (`staleTimes`, 30 s; behind Back for good), so after a short
 * outage the menu brought "This page couldn't load" back while MaxOff was fine again. Once per visit: the page's
 * new request makes it this visit's own. MaxOff is asked first (`rereadPage`): Next answers a read that fails by
 * loading the whole page. Without an answer the error stands, with its Try again.
 */
function useKeptErrorAskedAgain(error: Error, retry: () => void): boolean {
  const [asking, setAsking] = useState<Error | null>(null);
  // Before the first paint, and after the router has written the address: the old error never shows.
  useLayoutEffect(() => {
    const kept = pageFreshness(0).fromEarlierVisit(location.pathname + location.search);
    if (!kept || isStaleDeployError(error)) return;
    let left = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only right once this commit wrote it
    setAsking(error);
    // "moving": the move here is still ending.
    void rereadPage(() => !left && retry(), "moving").then((how) => {
      if (how !== "read" && !left) setAsking(null);
    });
    return () => {
      left = true;
    };
    // `retry` is the boundary's own, the same for as long as it stands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  return asking === error;
}

/** Error boundary inside the shell: the sidebar and top bar stay, only the page is replaced. */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  /** Re-requests the page from the server (Next 16.3): `reset()` only re-renders what failed. */
  retry: () => void;
}) {
  useEffect(() => {
    // Next does not forward errors caught by an explicit boundary to Sentry's global handlers,
    // so the boundary reports them itself (ARCHITECTURE §18.2).
    captureException(error);
    console.error(error);
  }, [error]);

  if (useKeptErrorAskedAgain(error, retry)) return <LateScreen />;

  // A tab older than the deployment (version skew): not a broken page, a reload. Same words as
  // the notice (`AppUpdatedNotice`); Reload keeps the address.
  if (isStaleDeployError(error)) {
    return (
      <ErrorState
        className={UNDER_THE_BELL}
        title={APP_UPDATED_TITLE}
        description="Reload to carry on with the new version."
        action={
          <Button variant="secondary" onClick={() => window.location.reload()}>
            <RotateCwIcon aria-hidden />
            Reload
          </Button>
        }
      />
    );
  }

  // The connection dropped while the screen was coming in says so (v7.0). A transient session
  // failure says "still signed in, try again" (2.6); the rest is generic.
  const copy = isNetworkError(error) ? NETWORK_ERROR_SCREEN : describeBoundaryError(error);
  return (
    <ErrorState
      className={UNDER_THE_BELL}
      title={copy.title}
      description={copy.description}
      action={
        <>
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
          <Button variant="secondary" asChild>
            <Link href="/">Go home</Link>
          </Button>
        </>
      }
    />
  );
}
