/**
 * The rules of the live bell (task 5.1, ARCHITECTURE §10), kept pure so they are tested alone.
 * A Realtime event about the member's notifications re-reads the screen in place
 * (`router.refresh()`): the bell, the Alerts badge and the history list come from the server, and
 * the event's row is never shown (RLS stays the source of truth).
 */

/** Events that land together (Mark all read, a transition telling several) refresh once. */
export const LIVE_REFRESH_DELAY_MS = 400;

/** A refresh that had to wait (see `liveRefreshWaits`) tries again this much later. */
export const LIVE_REFRESH_RETRY_MS = 2_000;

/** How long after the access token expires the page asks the server for a new one. */
export const TOKEN_GRACE_MS = 5_000;

/** While the token in hand has expired, the page asks again this often until a new one comes. */
export const TOKEN_RETRY_MS = 30_000;

/**
 * After the member's own read (sent or answered), the read receipts it causes come back as UPDATE
 * events: for this long they only confirm the bell's count, never re-read the screen (owner
 * decision 2026-10-01: a read never refreshes the page). A new notification (an INSERT) always
 * re-reads it, and so does a read from another device outside the window.
 */
export const OWN_READ_QUIET_MS = 3_000;

/**
 * Whether a refresh waits for now, as refresh on return does: never while an approval is inside
 * its Undo window or an editor holds unsaved changes, and not in the middle of a navigation (the
 * deep-link entry's two steps): the router would queue it behind the move and re-read a screen
 * that is about to go.
 */
export function liveRefreshWaits(state: {
  sendWaiting: boolean;
  editing: boolean;
  navigating: boolean;
}): boolean {
  return state.sendWaiting || state.editing || state.navigating;
}

/**
 * The first join's catch-up (found 2026-10-02, 5B): a notification written between the server's
 * count (the page's render) and the channel's first join sends no event, so the bell would keep
 * the old count until the next navigation. On the first join the page asks for the count once
 * (nothing revalidated); when it differs from the newest count the device had, the screen is
 * re-read too (a list may hold the new row), unless one of this device's own reads still waits
 * for its count (that difference is the read, which never re-reads the screen).
 */
export function catchUpRefreshes(
  before: { count: number } | null,
  after: { count: number },
  ownReadsWaiting: boolean,
): boolean {
  return before !== null && before.count !== after.count && !ownReadsWaiting;
}

/**
 * When to ask for a fresh token (ms after the token arrived): just after it expires, when the
 * proxy refreshes the session on the request, so the layout hands over the new one. Measured
 * from the token's remaining lifetime **by the server's clock** (`expiresIn`), so a phone whose
 * clock runs fast or slow asks at the right moment. A token that arrived already spent (the
 * proxy could not renew it just then) is asked about again after `TOKEN_RETRY_MS`, never in a
 * tight loop. Null: no expiry known.
 */
export function tokenRefreshIn(expiresInSeconds: number | null): number | null {
  if (expiresInSeconds === null) return null;
  if (expiresInSeconds <= 0) return TOKEN_RETRY_MS;
  return expiresInSeconds * 1000 + TOKEN_GRACE_MS;
}

/**
 * The screens that re-read when work or attendance changes (6A, Kickoff 6 decision 8; ARCHITECTURE
 * §10): the Owner's and the Admin's Today and Crew's My Day, and since kickoff 7 decision 24
 * Approvals (its Client items group, 7.4). Every other screen keeps refresh on return. Exact
 * paths: the full board under Today (`/today/people`) is not one of them.
 */
export const LIVE_DASHBOARD_ROUTES: readonly string[] = ["/today", "/my-day", "/approvals"];

/**
 * The tables those screens listen to: exactly what the publication added for them (pgTAP 46),
 * `project_items` since 7B (kickoff 7 decision 24: RLS hands Crew none, an Admin their clients').
 */
export const LIVE_DASHBOARD_TABLES = [
  "tasks",
  "task_assignees",
  "attendance_days",
  "leave_requests",
  "project_items",
] as const;

/** Whether the screen at `pathname` listens to the dashboard tables. */
export function liveDashboard(pathname: string | null): boolean {
  return pathname !== null && LIVE_DASHBOARD_ROUTES.includes(pathname);
}

/**
 * Whether a screen re-read scheduled for a new notification is already answered by a move (2 Dec
 * 2026, `dashboards.spec:261`): a **tap's forward move** that began after the event was heard
 * fetches its screen from the server after the change, so re-reading it again is a second fetch
 * of a screen the person has only just opened. A back or forward (`history`) may restore its
 * screen from the router's cache, and a move the router began on its own (a redirect) is not the
 * person's: both keep the re-read. Only the screen re-read is dropped; the bell's count is still
 * read (`readUnreadCount`).
 *
 * Realtime can deliver an INSERT late: under load it reads the WAL behind, so a notification
 * written before the page loaded (already in its count) can arrive seconds after the channel
 * joined, just as the person leaves the screen.
 */
export function liveRefreshAnswered(
  heardAt: number,
  move: { kind: "tap" | "router" | "history"; startedAt: number } | null,
): boolean {
  return move !== null && move.kind === "tap" && move.startedAt >= heardAt;
}

/** The last move `NavProgress` began, from `html[data-last-move]` ("tap 1733120000000"). */
export function lastMoveFrom(
  value: string | undefined,
): { kind: "tap" | "router" | "history"; startedAt: number } | null {
  const [kind, at] = (value ?? "").split(" ");
  const startedAt = Number(at);
  if ((kind !== "tap" && kind !== "router" && kind !== "history") || !Number.isFinite(startedAt))
    return null;
  return { kind, startedAt };
}
