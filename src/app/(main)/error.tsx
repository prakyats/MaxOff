"use client";

import Link from "next/link";
import { RotateCwIcon } from "lucide-react";
import { useEffect } from "react";

import { describeBoundaryError } from "@/core/errors/boundary";
import { captureException } from "@/core/observability/client";
import { APP_UPDATED_TITLE, isStaleDeployError } from "@/core/ui/action/stale-deploy";
import { ErrorState } from "@/core/ui/composites/error-state";
import { Button } from "@/core/ui/primitives/button";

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
  const copy = describeBoundaryError(error);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-center p-6">
      <ErrorState
        className="w-full"
        {...(copy.kind === "session-unavailable" ? { title: copy.title } : {})}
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
    </main>
  );
}
