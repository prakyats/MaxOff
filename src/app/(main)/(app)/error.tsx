"use client";

import Link from "next/link";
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

  // A tab older than the deployment (version skew): not a broken page, a reload. Same words as
  // the notice (`AppUpdatedNotice`); Reload keeps the address.
  if (isStaleDeployError(error)) {
    return (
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
    );
  }

  // The connection dropped while the screen was coming in says so (v7.0). A transient session
  // failure says "still signed in, try again" (2.6); the rest is generic.
  const copy = isNetworkError(error) ? NETWORK_ERROR_SCREEN : describeBoundaryError(error);
  return (
    <ErrorState
      title={copy.title}
      description={copy.description}
      action={
        <>
          <Button variant="secondary" onClick={() => asTheRouterDoes(retry)}>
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
