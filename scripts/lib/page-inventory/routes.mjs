// Page inventory: the pages each role opens, with one record of each state (`rows.mjs` made them).
// A `:key` is filled with that record's id; `routesOf` (openers.mjs) says when a page of the app is on
// nobody's list, and the walk adds every other kind of address it finds a link to.

/** @typedef {"owner" | "admin" | "staff"} Role */

export const ROLES = /** @type {const} */ (["owner", "admin", "staff"]);
export const WIDTHS = /** @type {const} */ ([1280, 375]);

const ALL = ROLES;
const LEADS = /** @type {const} */ (["owner", "admin"]);
const OWNER = /** @type {const} */ (["owner"]);
const OWN_DAY = /** @type {const} */ (["admin", "staff"]);

/** @type {readonly (readonly [string, readonly Role[]])[]} */
export const PAGES = [
  ["/today", LEADS],
  ["/my-day", ["staff"]],
  ["/today/people", LEADS],
  ["/approvals", LEADS],
  ["/tasks", ALL],
  ["/tasks/all", ALL],
  ["/tasks/requests", ALL],
  ["/tasks/:taskNew", ALL],
  ["/tasks/:taskStarted", ALL],
  ["/tasks/:taskLate", ALL],
  ["/tasks/:taskHandedIn", ALL],
  ["/tasks/:taskChecked", ALL],
  ["/tasks/:taskOwnerOnly", ["owner", "staff"]],
  ["/tasks/:taskSentBack", ALL],
  ["/tasks/:taskDone", ALL],
  ["/tasks/:taskCancelled", ALL],
  ["/tasks/:taskHeld", ALL],
  ["/tasks/:taskTwoPeople", ALL],
  ["/tasks/:taskShoot", ALL],
  ["/tasks/:adminNew", LEADS],
  ["/tasks/:taskFiles", ALL],
  ["/tasks/:taskFilesIn", ALL],
  ["/tasks/:taskFilesBack", ALL],
  ["/tasks/:taskLinkStopped", ALL],
  ["/tasks/:taskLook", ALL],
  ["/tasks/:taskFreelancer", ["owner", "staff"]],
  ["/calendar", ALL],
  ["/calendar?view=day", ALL],
  ["/calendar?view=week", ALL],
  ["/calendar?view=month", ALL],
  ["/clients", LEADS],
  ["/clients/:client", LEADS],
  ["/clients/:client/about", LEADS],
  ["/clients/:client/activity", LEADS],
  ["/clients/:client/contacts/:contact", LEADS],
  ["/clients/:clientQuiet", LEADS],
  ["/clients/:clientQuiet/about", LEADS],
  ["/clients/:clientDraft", LEADS],
  ["/clients/:clientPaused", LEADS],
  ["/clients/:clientClosed", LEADS],
  ["/clients/:clientOwn", ["owner"]],
  ["/clients/:clientOwn/about", ["owner"]],
  ["/clients/:clientLong", LEADS],
  ["/clients/:client/projects/:project", LEADS],
  ["/clients/:client/projects/:projectOnce", LEADS],
  ["/clients/:client/projects/:projectHeld", LEADS],
  ["/clients/:client/projects/:projectDone", LEADS],
  ["/clients/:client/projects/:projectCancelled", LEADS],
  ["/clients/:clientOwn/projects/:projectOwn", ["owner"]],
  ["/clients/items", LEADS],
  ["/clients/items/decide", LEADS],
  ["/people", LEADS],
  ["/people/:staff", LEADS],
  ["/people/:staff/attendance", LEADS],
  ["/people/:staff/leave", LEADS],
  ["/people/:staff/month", LEADS],
  ["/people/:admin", LEADS],
  ["/people/:freelancer", LEADS],
  ["/reports", LEADS],
  ["/reports/people", OWNER],
  ["/reports/stages", OWNER],
  ["/reports/client-work", OWNER],
  ["/reports/revenue", OWNER],
  ["/reports/revenue?month=:lastMonth", OWNER],
  ["/reports/close/:lastMonth", OWNER],
  ["/reports/month", OWNER],
  ["/reports/exports", OWNER],
  ["/reports/speed", OWNER],
  ["/reports/end-of-day", LEADS],
  ["/reports/end-of-day/:yesterday", LEADS],
  ["/leave", OWN_DAY],
  ["/leave/attendance", OWN_DAY],
  ["/leave/extra-work", OWN_DAY],
  ["/leave/expenses", OWN_DAY],
  ["/settings", LEADS],
  ["/settings/company", LEADS],
  ["/settings/days-off", LEADS],
  ["/settings/thresholds", LEADS],
  ["/settings/notifications", LEADS],
  ["/settings/expenses", LEADS],
  ["/settings/job-titles", LEADS],
  ["/settings/task-types", LEADS],
  ["/settings/stage-presets", LEADS],
  ["/settings/templates", LEADS],
  ["/settings/custom-fields", LEADS],
  ["/settings/drive", LEADS],
  ["/settings/sign-in", ["owner"]],
  ["/notifications", ALL],
  ["/me", ALL],
  ["/me/guide", ALL],
  ["/me/privacy", ALL],
];

/**
 * Pages with nothing of a role's own: signing in and its second step, the offline page, the client's
 * upload page, a refusal, and an old address that only leads to a page on the list.
 */
export const NOT_LISTED =
  /^\/($|login|second-step|forgot-password|set-password|auth|offline|upload|forbidden|open|\[\.\.\.|clients\/\[\w+\]\/(brand|projects)$)/;

/**
 * The pages the permanent test keeps an eye on (`e2e/z-nothing-lost.spec.ts`): every address once for
 * every role that opens it, and of a task, a client and a project the states whose buttons differ most.
 */
const NOT_KEPT = new Set([
  "/reports/end-of-day/:yesterday",
  "/tasks/:taskNew",
  "/tasks/:taskLate",
  "/tasks/:taskChecked",
  "/tasks/:taskOwnerOnly",
  "/tasks/:taskSentBack",
  "/tasks/:taskCancelled",
  "/tasks/:taskHeld",
  "/tasks/:taskTwoPeople",
  "/tasks/:adminNew",
  "/tasks/:taskFilesIn",
  "/tasks/:taskLinkStopped",
  "/tasks/:taskLook",
  "/calendar?view=day",
  "/calendar?view=week",
  "/clients/:clientQuiet",
  "/clients/:clientQuiet/about",
  "/clients/:clientDraft",
  "/clients/:clientPaused",
  "/clients/:clientClosed",
  "/clients/:clientLong",
  "/clients/:client/projects/:projectOnce",
  "/clients/:client/projects/:projectHeld",
  "/clients/:client/projects/:projectCancelled",
  "/people/:admin",
  "/reports/revenue?month=:lastMonth",
]);
/**
 * A page that opens on this month says little on the 1st: the permanent test opens last month, which
 * is always whole, or the last seven weeks, so its lists are the same on every day.
 */
const LAST_MONTH = "?month=:lastMonth";
const SEVEN_WEEKS = "?from=:weeksAgo&to=:today";
const WHOLE = /** @type {Readonly<Record<string, string>>} */ ({
  "/people/:staff/attendance": LAST_MONTH,
  "/people/:staff/month": LAST_MONTH,
  "/leave/attendance": LAST_MONTH,
  "/reports/month": LAST_MONTH,
  "/reports/end-of-day": LAST_MONTH,
  "/reports/revenue": LAST_MONTH,
  "/reports": SEVEN_WEEKS,
  "/reports/people": SEVEN_WEEKS,
  "/reports/stages": SEVEN_WEEKS,
  "/reports/client-work": SEVEN_WEEKS,
});
/** @type {typeof PAGES} */
export const KEPT = [
  ...PAGES.filter(([page]) => !NOT_KEPT.has(page)).map(
    ([page, roles]) => /** @type {const} */ ([`${page}${WHOLE[page] ?? ""}`, roles]),
  ),
  // Today's report counts at any hour; yesterday's is saved by a job the test has no part in.
  ["/reports/end-of-day/:today", LEADS],
];

/** What these say follows this month's own days: nothing is stuck yet on the 1st, nothing is left on the 31st. */
const BY_THE_MONTH = [
  "/calendar",
  "/clients/:client",
  "/clients/:clientOwn",
  "/people/:staff",
  "/reports",
  "/reports/stages",
  "/reports/client-work",
  "/reports/end-of-day",
  "/reports/revenue",
  "/reports/close/:lastMonth",
];
/**
 * These as well, and from seven days before the next month: it may be started then (`cycle_start_next`), and the
 * page asks what to carry over to it.
 */
const BY_THE_NEXT_MONTH = [
  "/clients/:client/projects/:project",
  "/clients/:clientOwn/projects/:projectOwn",
];
/** What these say follows the working day: at half past midnight nothing can be two hours late. */
const BY_THE_DAY = [
  "/today",
  "/today/people",
  "/my-day",
  "/approvals",
  "/tasks",
  "/tasks/all",
  "/calendar",
  "/people",
  "/reports/people",
  "/reports/month",
  "/reports/end-of-day",
  "/reports/end-of-day/:today",
];

/**
 * The pages the permanent test only tells about now, and does not judge: in the first and last five days
 * of a month (a project's in its last seven), and from nine in the evening to six in the morning (India). Every other page is judged always.
 * @param {string} day "2026-12-24"
 * @param {number} hour 0 to 23
 * @returns {(page: string) => boolean}
 */
export function inMotion(day, hour) {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pages = new Set([
    ...(date <= 5 || date > days - 5 ? BY_THE_MONTH : []),
    ...(date <= 5 || date > days - 7 ? BY_THE_NEXT_MONTH : []),
    ...(hour >= 21 || hour < 6 ? BY_THE_DAY : []),
  ]);
  return (page) => pages.has(page.split(/[ ?]/)[0] ?? "");
}

/**
 * @param {Role} role
 * @param {Record<string, string>} ids
 * @param {typeof PAGES} [pages]
 * @returns {{ path: string, page: string }[]}
 */
export function pagesFor(role, ids, pages = PAGES) {
  return pages
    .filter(([, roles]) => roles.includes(role))
    .map(([page]) => ({
      page,
      path: page.replace(/:([A-Za-z]+)/g, (_, key) => {
        const id = ids[key];
        if (!id) throw new Error(`page inventory: ${page} needs ${key}, which no row was made for`);
        return id;
      }),
    }));
}
