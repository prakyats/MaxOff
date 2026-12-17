"use client";

import { RotateCwIcon } from "lucide-react";
import { useEffect } from "react";

import { captureException } from "@/core/observability/client";
import { Button } from "@/core/ui/primitives/button";

/**
 * The upload page's own error boundary (review 1, N8): the person sending files has no MaxOff
 * account, so no app links, only a reload. Files already received are safe in the studio's Drive.
 */
export default function UploadError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    captureException(error);
  }, [error]);
  return (
    <main
      className="bg-background text-foreground mx-auto flex min-h-dvh w-full max-w-2xl flex-col items-start justify-center gap-4 px-4 py-8"
      data-slot="upload-error"
    >
      <h1 className="text-xl font-semibold">Something went wrong on this page</h1>
      <p className="text-muted-foreground text-sm">
        Reload it to carry on. Files already received are safe with the studio.
      </p>
      <Button variant="secondary" onClick={() => window.location.reload()}>
        <RotateCwIcon aria-hidden />
        Reload
      </Button>
    </main>
  );
}
