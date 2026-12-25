import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * What stands for a screen of which nothing has come yet, not even its outline. Every page has its own
 * (`loading.tsx`), so this is for a moment on a weak signal only. It draws no rows: guessing another
 * screen's shape is what made Tasks show a People list once. `loading-state`: the progress bar goes on, and
 * offers Retry, for as long as it stands (`nav-progress.tsx`).
 *
 * It stands at once, as `(app)/loading.tsx` did. Keeping the page left there for up to 0.8 s instead was built
 * and taken out again (25 Dec 2026, IDEAS): the address and the page on the glass then differ, for Back above all.
 */
export function LateScreen() {
  return (
    <div
      role="status"
      aria-busy="true"
      data-slot="loading-state"
      data-late=""
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-11 w-40" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
