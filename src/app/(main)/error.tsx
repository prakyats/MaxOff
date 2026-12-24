"use client";

import { RotateCwIcon } from "lucide-react";
import { useEffect } from "react";

import { describeBoundaryError } from "@/core/errors/boundary";
import { captureException } from "@/core/observability/client";
import {
  APP_UPDATED_TITLE,
  isNetworkError,
  isStaleDeployError,
  NETWORK_ERROR_SCREEN,
} from "@/core/ui/action/stale-deploy";
import { ErrorState } from "@/core/ui/composites/error-state";
import { asTheRouterDoes } from "@/core/ui/navigation/router-refresh";
import { Button } from "@/core/ui/primitives/button";

/**
 * "Go home" is a new load, not a move of the app: when the signed-in layout itself failed, a move keeps that
 * failed layout, and the person stayed on this screen at Today's address (24 Dec 2026).
 */
const HOME = "/";

/** Error boundary for routes outside the shell. `(app)/error.tsx` handles the signed-in area. */
export default function RootError({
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

  // A tab older than the deployment (version skew): not a broken page, a reload. Same words as
  // the notice (`AppUpdatedNotice`); Reload keeps the address.
  if (isStaleDeployError(error)) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg items-center p-6">
        <ErrorState
          title={APP_UPDATED_TITLE}
          description="Reload to carry on with the new version."
          action={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              <RotateCwIcon aria-hidden />
              Reload
            </Button>
          }
        />
      </main>
    );
  }

  // The signed-in layout's own errors land here too (a boundary covers its children, not
  // itself): a transient session failure says "still signed in, try again" (2.6).
  const { kind, title, description } = describeBoundaryError(error);
  // The connection dropped while the app was coming in: said as such (v7.0).
  const copy = isNetworkError(error)
    ? NETWORK_ERROR_SCREEN
    : { ...(kind === "session-unavailable" ? { title } : {}), description };
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-center p-6">
      <ErrorState
        className="w-full"
        {...copy}
        action={
          <>
            <Button variant="secondary" onClick={() => asTheRouterDoes(retry)}>
              Try again
            </Button>
            <Button variant="secondary" asChild>
              <a href={HOME}>Go home</a>
            </Button>
          </>
        }
      />
    </main>
  );
}
