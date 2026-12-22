/**
 * A lazy part's import failed and was caught (its fallback stays on screen). Told to the window
 * rather than to the update notice directly, so a loader pulls in nothing (the public `/upload`
 * page has no notice and must not carry its code): `AppUpdatedNotice` listens, asks the server
 * which build it runs, and only when that is a newer one shows "MaxOff was updated · Reload"
 * (fix-startup-crash, 20 Dec 2026). Never reloads by itself (owner, 8 Dec 2026).
 */
export const LAZY_FAILED_EVENT = "maxoff:lazy-failed";

export function reportLazyFailure(error: unknown): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LAZY_FAILED_EVENT, { detail: error }));
}
