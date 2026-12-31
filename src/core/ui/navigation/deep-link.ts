/**
 * The deep-link entry (ARCHITECTURE §14.2 h, task 5.2): a push tap, the bell or the history
 * screen (5A step 4) opens a record **with its parent list underneath**, so back goes to the
 * list, never out of the app. `/open?to=<path>` lays the parent entry down, then the detail.
 *
 * The parent of a path is the path one segment up (`/tasks/<id>` → `/tasks`, `/leave/attendance`
 * → `/leave`, `/settings/templates` → `/settings`); a top-level screen (`/approvals`,
 * `/notifications`) sits on the role's home. Extra work & expenses (`/leave/extra-work`,
 * `/leave/expenses`) sits on Me, where its row is (5B decision 3), not on Attendance & leave; a client's
 * project on the client, its contact on the client's About. Query strings and hashes stay with the target.
 */
export const OPEN_PATH = "/open";

/** A path this app may open: absolute, no scheme or host, never `/open` itself. */
export function isInAppPath(value: string): boolean {
  return (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/api/") &&
    value !== OPEN_PATH &&
    !value.startsWith(`${OPEN_PATH}?`) &&
    !/[\s\\]/.test(value) &&
    value.length <= 500
  );
}

/**
 * Approvals with every group in full. The Owner's folds a long group to its oldest three (22 Dec 2026)
 * when he opens the tab himself; whoever comes from an alert, the morning message, a report or Today's
 * "+n more" came for something on it, so nothing is behind "Show all n" (put back on 23 Dec 2026).
 */
export const APPROVALS_IN_FULL = "/approvals?all=all";

/**
 * Where a notification's own link opens: Approvals in full, at its tasks when the reminder says so
 * (`/approvals#tasks`) or at an ask to leave early (`#early-leave`: on top while it waits, on its day's line
 * in Attendance once that day is over), and every other link as it is.
 */
export function landingOf(path: string): string {
  return path.replace(/^\/approvals(?=$|#(?:tasks|early-leave)$)/, APPROVALS_IN_FULL);
}

/** Pages whose parent is not one segment up (5B decision 3). */
const PARENTS: Readonly<Record<string, string>> = {
  "/leave/extra-work": "/me",
  "/leave/expenses": "/me",
};

/**
 * Records whose "one segment up" is no screen to stand on. A client's projects are on its Work and its
 * contacts on its About (the calm Clients, 23 Dec 2026): `/clients/<id>/projects` only redirects now, and
 * a redirect laid under a deep link overtakes the record and leaves the person on the client. A month's
 * close is opened from Revenue. `deep-link.test.ts` holds every screen of the app to this.
 */
const RECORD_PARENTS: readonly (readonly [record: RegExp, parent: string])[] = [
  [/^(\/clients\/[^/]+)\/projects\/[^/]+$/, "$1"],
  [/^(\/clients\/[^/]+)\/contacts\/[^/]+$/, "$1/about"],
  [/^\/reports\/close\/[^/]+$/, "/reports/revenue"],
];

export function parentOf(path: string, home: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  const here = pathname.replace(/\/$/, "");
  const fixed = PARENTS[here];
  if (fixed) return fixed;
  const record = RECORD_PARENTS.find(([pattern]) => pattern.test(here));
  if (record) return here.replace(record[0], record[1]);
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length <= 1) return home;
  return `/${segments.slice(0, -1).join("/")}`;
}

/** The URL a notification's link opens through: `/open?to=/tasks/<id>`. */
export function openUrl(path: string): string {
  return `${OPEN_PATH}?to=${encodeURIComponent(path)}`;
}

/**
 * The URL a notification opens through when tapped in the bell's history: `/open?n=<id>`. The
 * entry marks that notification read and opens its own link (the row's, never the address's),
 * so one tap is one request, and the link works before the page has hydrated. A row holding a
 * run of notifications about one record (5B decision 10) adds `run=1`: the entry reads every
 * unread one about that record, as opening the record does.
 */
export function openNotificationUrl(id: string, run = false): string {
  return `${OPEN_PATH}?n=${encodeURIComponent(id)}${run ? "&run=1" : ""}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A notification id the entry may mark read: a uuid, nothing else. */
export function isNotificationId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
