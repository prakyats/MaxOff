/** How long the question may take before it counts as no answer. */
export const FRAME_WAIT_MS = 8_000;

/**
 * Whether the person's own row can be read, which the frame around every page stands on. A page read again by
 * itself is read with its frame (Next has no other way), so with the database down the menu, and an open form with
 * what was typed in it, would go with it. `/api/deployment`, which `rereadPage` asks, reads no database and says
 * yes even then.
 */
export const frameCanBeRead = (): Promise<boolean> =>
  fetch("/api/notifications/unread", {
    cache: "no-store",
    signal: AbortSignal.timeout(FRAME_WAIT_MS),
  }).then(
    (answer) => answer.ok,
    () => false,
  );
