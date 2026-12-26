"use client";

import Link from "next/link";
import { RotateCwIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";

import { describeBoundaryError } from "@/core/errors/boundary";
import { captureException } from "@/core/observability/client";
import { systemClock } from "@/core/time/clock";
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

/** How long a question may take, and how long the page may take after a good answer, before the error is back. */
const WAIT_MS = 8_000;

/**
 * Whether the person's own row can be read, which the frame around every page stands on. The page is read again
 * together with the frame (Next has no other way past a kept page), so in an outage that goes on the menu would
 * go with it. `/api/deployment`, which `rereadPage` asks, reads no database and says yes even then.
 */
const frameCanBeRead = () =>
  fetch("/api/notifications/unread", {
    cache: "no-store",
    signal: AbortSignal.timeout(WAIT_MS),
  }).then(
    (answer) => answer.ok,
    () => false,
  );

/**
 * Asks for the page again when `error` is one the router kept from an earlier visit (26 Dec 2026). It keeps a
 * page that ended in an error as long as any other (`staleTimes`, 30 s; behind Back for good), so after a short
 * outage the menu brought "This page couldn't load" back while MaxOff was fine again. Once per visit: the attempt
 * is noted under the address it was judged by. MaxOff is asked first, for the frame (`frameCanBeRead`) and for
 * its version (`rereadPage`: Next answers a read that fails by loading the whole page). Without a good answer the
 * error stands, with its Try again; and it is back when the page takes too long, which still replaces it.
 */
function useKeptErrorAskedAgain(error: Error, retry: () => void): boolean {
  const [asking, setAsking] = useState<Error | null>(null);
  // Before the first paint, and after the router has written the address: the old error never shows.
  useLayoutEffect(() => {
    const address = location.pathname + location.search;
    const now = () => systemClock().getTime();
    const freshness = pageFreshness(now());
    if (!freshness.fromEarlierVisit(address) || isStaleDeployError(error)) return;
    let left = false;
    let timer = 0;
    const again = () => {
      if (left) return;
      freshness.emptied(now());
      freshness.fetched(address, now());
      retry();
    };
    const ask = async () => {
      if (!(await frameCanBeRead()) || left) return false;
      // "moving": the move here is still ending.
      return (await rereadPage(again, "moving")) === "read";
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only right once this commit wrote it
    setAsking(error);
    void ask().then((reading) => {
      if (left) return;
      timer = window.setTimeout(() => setAsking(null), reading ? WAIT_MS : 0);
    });
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
    // `retry` is the boundary's own, the same for as long as it stands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  return asking === error;
}

/**
 * The same page under another query (a day of the Calendar, then Calendar in the menu) has an answer of its own;
 * Next lets go of the error only when the path changes.
 */
function useLetGoWithTheQuery(reset: () => void): void {
  const query = useSearchParams().toString();
  const [first] = useState(query);
  useLayoutEffect(() => {
    if (query !== first) reset();
    // `reset` is the boundary's own, the same for as long as it stands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, first]);
}

/** Error boundary inside the shell: the sidebar and top bar stay, only the page is replaced. */
export default function AppError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  /** Re-requests the page from the server (Next 16.3): `reset()` only re-renders what failed. */
  retry: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    // Next does not forward errors caught by an explicit boundary to Sentry's global handlers,
    // so the boundary reports them itself (ARCHITECTURE §18.2).
    captureException(error);
    console.error(error);
  }, [error]);

  useLetGoWithTheQuery(reset);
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
