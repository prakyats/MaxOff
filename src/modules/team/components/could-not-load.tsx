import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";

/** A list the Deactivate window couldn't read: read again in place, so what is chosen stays. */
export function CouldNotLoad({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-slot="could-not-load">
      <ErrorText>Couldn&apos;t load {what}.</ErrorText>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
