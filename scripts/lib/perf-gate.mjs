// The perf probe's route list and its speed gate (v1.8, advisor #89 comment 6349679713), kept
// apart from `scripts/perf-probe.mjs` so the rules are unit-tested (`tests/perf-gate.test.ts`)
// without a network. Pure: no I/O, no clock.
//
// The gate (owner, #89 comment 6332543899: "no route slower than staging (the live v1.7.1) by
// >10 % or 100 ms"; the advisor's reading, 2026-10-23, so a few ms of noise on a tiny route does
// not fail it; the 50 ms floor is for the owner to confirm), on the **warm** TTFB p50 (the
// kept-alive connection, the way a phone taps around):
//   1. a route's warm TTFB p50 above WARM_TTFB_P50_LIMIT_MS fails it;
//   2. when staging was probed too, a route slower than staging's by more than
//      SLOWER_THAN_STAGING_MS fails it, and so does one slower by more than
//      SLOWER_THAN_STAGING_PCT percent AND at least SLOWER_PCT_FLOOR_MS;
//      more than SLOWER_THAN_STAGING_PCT percent but under SLOWER_PCT_FLOOR_MS is a WARN: shown,
//      not failing;
//   3. a sample that answered with another status than the route's (a 500, a redirect to /login,
//      a timeout) fails it: a fast error page is not a fast route.
//
// **Option A (owner, 2026-11-11, "judge finished page too"; #89 6786739292):** v2.0's folds make a
// page's reads start with the shell's, so its first flush now carries the content instead of the
// loading skeleton: the first byte comes later by the page's render while the finished page comes
// sooner. So the gate judges two numbers: the **last byte** (`warmTotalP50`, the whole body, the
// content complete) against staging by rule 2; and the **TTFB** against the absolute cap alone
// (rule 1, WARM_TTFB_P50_LIMIT_MS: CLAUDE.md's 600 ms; v2.0's 450 was set back, advisor #89
// 6787140634 follow-up: from a US runner it measured the ocean to Mumbai, not MaxOff). A TTFB later
// than staging's is shown (WARN), never failing by itself. A route is slower only when it is slow
// in **two consecutive runs** (`twoRunVerdicts`); one slow run is re-probed.
// Routes in NOT_GATED (the warm-up ping, the static file the CDN serves and the Worker's bare 404:
// hosting, not MaxOff code; advisor 2026-10-23, owner to confirm) keep their timing out of the
// verdict: shown as INFO. Their status is still judged, so a 5xx, a redirect to /login or a
// timeout on them still fails.

/** A route whose warm TTFB p50 is above this, in ms, fails (CLAUDE.md's cap, from CI). */
export const WARM_TTFB_P50_LIMIT_MS = 600;
/** A route slower than staging's warm TTFB p50 by more than this percentage fails. */
export const SLOWER_THAN_STAGING_PCT = 10;
/** A route slower than staging's warm TTFB p50 by more than this many ms fails. */
export const SLOWER_THAN_STAGING_MS = 100;
/** The percentage rule fails a route only when it is also at least this many ms slower. */
export const SLOWER_PCT_FLOOR_MS = 50;
/** Shown in the table, left out of the verdict. */
export const NOT_GATED = new Set(["/api/warm", "static (no Worker)", "404 (Worker, no data)"]);

/** @typedef {"owner" | "admin" | "staff"} Role */
/** @typedef {"task" | "client" | "project" | "projectClient" | "person" | "endedMonth"} IdKey */
/** @typedef {Partial<Record<IdKey, string | null>>} Ids */
/**
 * @typedef {{
 *   name: string,
 *   path: string,
 *   roles: readonly Role[],
 *   needs?: readonly IdKey[],
 *   what?: string,
 *   landmark?: readonly string[],
 * }} MemberRoute
 */

const ALL = /** @type {const} */ (["owner", "admin", "staff"]);
const LEADS = /** @type {const} */ (["owner", "admin"]);

/** Role labels as people read them (`ROLE_LABELS`: Staff is shown as "Crew"). */
const ROLE_NAMES = { owner: "the Owner", admin: "an Admin", staff: "the Crew" };

/**
 * Every main signed-in route: each role's tabs and More items (`src/core/ui/shell/nav.ts`:
 * `NAV_BY_ROLE`, the bar, the More sheet, Me and the bell), then one record of each kind the
 * member can see. `roles` is who can open it; `tests/perf-gate.test.ts` proves the tabs match
 * the nav, so a new tab cannot slip out of the probe. `:key` is filled from the ids the probe
 * reads with the member's own session.
 * @type {readonly MemberRoute[]}
 */
export const MEMBER_ROUTES = [
  { name: "/today", path: "/today", roles: LEADS, landmark: ["day-columns"] },
  { name: "/my-day", path: "/my-day", roles: ["staff"], landmark: ["my-day"] },
  {
    name: "/approvals",
    path: "/approvals",
    roles: LEADS,
    landmark: ["approval-group", "empty-state"],
  },
  { name: "/tasks", path: "/tasks", roles: ALL, landmark: ["tasks-see-all"] },
  { name: "/calendar", path: "/calendar", roles: ALL, landmark: ["calendar-area"] },
  { name: "/clients", path: "/clients", roles: LEADS, landmark: ["client-items-link"] },
  { name: "/people", path: "/people", roles: LEADS, landmark: ["data-table"] },
  // v3.14: the Admin's Reports' landmark is "admin-reports"; "work-report" stays for a baseline
  // of the live release (until v3.14 is live).
  {
    name: "/reports",
    path: "/reports",
    roles: LEADS,
    landmark: ["reports-list", "admin-reports", "work-report"],
  },
  // v3.0: the Owner's reports (new: a baseline without them answers 404, so they are judged by
  // the caps alone until the release is live).
  {
    name: "/reports/people",
    path: "/reports/people",
    roles: ["owner"],
    landmark: ["people-report"],
  },
  {
    name: "/reports/stages",
    path: "/reports/stages",
    roles: ["owner"],
    landmark: ["stages-report"],
  },
  {
    name: "/reports/speed",
    path: "/reports/speed",
    roles: ["owner"],
    // The rows, or the quiet card of a copy nobody has opened on a phone yet.
    landmark: ["app-speed", "empty-state"],
  },
  {
    name: "/reports/client-work",
    path: "/reports/client-work",
    roles: ["owner"],
    landmark: ["client-work-report"],
  },
  // v2.1: the Owner's Revenue page (finance.view). A release older than v2.1 answers 404 for it, which
  // makes that baseline unusable, so the route is then judged on its own cap alone.
  {
    name: "/reports/revenue",
    path: "/reports/revenue",
    roles: ["owner"],
    landmark: ["revenue-summary", "revenue-error"],
  },
  // v3.5: last IST month on Revenue (an ended month: its header's close link and, once closed, the
  // saved figures) and its close screen. `:endedMonth` is `lastMonthIST()`, never a fixed month.
  // A release older than v3.5 answers 404 for the close screen, which makes that baseline
  // unusable, so the route is then judged on its own cap alone. A closed month needs a staging
  // write (a close), so it is measured locally instead (v3.5 U5). The close screen's landmark is
  // one of its states' own parts (open, nothing waiting, cannot close, closed), never the error.
  {
    name: "/reports/revenue (last month)",
    path: "/reports/revenue?month=:endedMonth",
    roles: ["owner"],
    needs: ["endedMonth"],
    what: "ended month",
    landmark: ["revenue-summary", "revenue-error"],
  },
  {
    name: "/reports/close (last month)",
    path: "/reports/close/:endedMonth",
    roles: ["owner"],
    needs: ["endedMonth"],
    what: "ended month",
    landmark: [
      "month-close-waiting",
      "month-close-nothing-waiting",
      "month-close-reason",
      "month-close-versions",
    ],
  },
  // 22 Dec 2026: last month on the three reports a close saves. An ended month first asks for its
  // saved report, then reads live when it was not closed: the longer of its two ways.
  {
    name: "/reports/month (last month)",
    path: "/reports/month?month=:endedMonth",
    roles: ["owner"],
    needs: ["endedMonth"],
    what: "ended month",
    landmark: ["team-month", "empty-state"],
  },
  {
    name: "/reports/people (last month)",
    path: "/reports/people?period=month&at=:endedMonth-01",
    roles: ["owner"],
    needs: ["endedMonth"],
    what: "ended month",
    landmark: ["people-report"],
  },
  {
    name: "/reports/client-work (last month)",
    path: "/reports/client-work?period=month&at=:endedMonth-01",
    roles: ["owner"],
    needs: ["endedMonth"],
    what: "ended month",
    landmark: ["client-work-report"],
  },
  // v3.6 (advisor 3 Dec 2026): the Owner's Month report, so a release that changes its reads (v3.6:
  // the day strips, the directory's photos) is measured head against base like every route.
  {
    name: "/reports/month",
    path: "/reports/month",
    roles: ["owner"],
    landmark: ["team-month", "empty-state"],
  },
  {
    // Master export: the page reads one row (export_state); the text is built only on a tap.
    name: "/reports/exports",
    path: "/reports/exports",
    roles: ["owner"],
    landmark: ["everything-card"],
  },
  { name: "/leave", path: "/leave", roles: ["admin", "staff"], landmark: ["leave-balance"] },
  {
    name: "/leave/attendance",
    path: "/leave/attendance",
    roles: ["admin", "staff"],
    landmark: ["leave-pager"],
  },
  {
    name: "/leave/extra-work",
    path: "/leave/extra-work",
    roles: ["admin", "staff"],
    landmark: ["comp-leave-card"],
  },
  {
    name: "/leave/expenses",
    path: "/leave/expenses",
    roles: ["admin", "staff"],
    landmark: ["add-expense"],
  },
  { name: "/settings", path: "/settings", roles: LEADS, landmark: ["settings-list"] },
  {
    name: "/settings/templates",
    path: "/settings/templates",
    roles: LEADS,
    landmark: ["template-search"],
  },
  { name: "/me", path: "/me", roles: ALL, landmark: ["me-devices"] },
  { name: "/notifications", path: "/notifications", roles: ALL, landmark: ["alerts-filter"] },
  {
    name: "a task",
    path: "/tasks/:task",
    roles: ALL,
    needs: ["task"],
    what: "task",
    landmark: ["task-facts"],
  },
  {
    name: "a client",
    path: "/clients/:client",
    roles: LEADS,
    needs: ["client"],
    what: "client",
    // v4.21: a client's Work is "client-work"; "client-overview" stays for a baseline from before it.
    landmark: ["client-work", "client-overview"],
  },
  {
    name: "a project",
    path: "/clients/:projectClient/projects/:project",
    roles: LEADS,
    needs: ["project", "projectClient"],
    what: "project",
    landmark: ["project-page"],
  },
  {
    name: "a person",
    path: "/people/:person",
    roles: LEADS,
    needs: ["person"],
    what: "person",
    landmark: ["person-profile"],
  },
  { name: "/diagnostics/timing", path: "/diagnostics/timing", roles: ALL },
];

/** IST is UTC+5:30, with no daylight saving. */
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/**
 * The IST month before the one `now` falls in, as `YYYY-MM` (the Revenue page's `?month=` and the
 * close screen's slug): the last month that has ended in IST. `now` is an instant; the business
 * month is read in IST, never in the runner's zone (invariant 8).
 * @param {Date} now
 * @returns {string}
 */
export function lastMonthIST(now) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const index = ist.getUTCFullYear() * 12 + ist.getUTCMonth() - 1;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/**
 * The member routes for one role: the ones to probe with their real path, and the ones skipped
 * with the reason the table prints.
 * @param {Role} role
 * @param {Ids} ids
 * @returns {{ name: string, path?: string, skip?: string }[]}
 */
export function planMemberRoutes(role, ids) {
  return MEMBER_ROUTES.map((route) => {
    if (!route.roles.includes(role)) {
      return { name: route.name, skip: `${ROLE_NAMES[role]} can't open it` };
    }
    const missing = (route.needs ?? []).filter((key) => !ids[key]);
    if (missing.length > 0) {
      return { name: route.name, skip: `no ${route.what ?? "record"} this member can see` };
    }
    const path = route.path.replace(/:([A-Za-z]+)/g, (_, key) =>
      String(ids[/** @type {IdKey} */ (key)]),
    );
    return { name: route.name, path, ...(route.landmark ? { landmark: route.landmark } : {}) };
  });
}

/**
 * `--also "/people/:person/leave,/people/:person/attendance"` (v2.0.1, observation): extra
 * signed-in paths for one run, outside the gate's route list, with the same `:id` placeholders.
 * A placeholder this member has no record for is a skipped row; a path must start with "/".
 * @param {string | null | undefined} list comma-separated paths
 * @param {Ids} ids
 * @returns {{ name: string, path?: string, skip?: string }[]}
 */
export function planExtraRoutes(list, ids) {
  if (!list) return [];
  return list
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      if (!entry.startsWith("/"))
        throw new Error(`--also takes paths that start with "/": ${entry}`);
      const missing = [...entry.matchAll(/:([A-Za-z]+)/g)]
        .map((match) => match[1])
        .filter((key) => !ids[/** @type {IdKey} */ (key)]);
      if (missing.length > 0) return { name: entry, skip: `no ${missing[0]} this member can see` };
      const path = entry.replace(/:([A-Za-z]+)/g, (_, key) =>
        String(ids[/** @type {IdKey} */ (key)]),
      );
      return { name: entry, path };
    });
}

/**
 * Whether a page's HTML is the page at all (advisor 2026-11-26: v2.0.1's Owner /today answered
 * with its error screen on staging, and the probe read it as **faster**; timing alone is not a
 * pass). A problem when the body holds the error screen (`data-slot="error-state"`, the shell's
 * `error.tsx`), when React streamed a boundary as failed (`data-dgst`, `$RX(`; Next's own
 * redirect and client-only digests aside), or when none of the route's `landmark` slots is there: a part of the
 * settled page its loading screen never draws (`MEMBER_ROUTES`). Null when the page is there.
 * @param {string} html the whole decompressed body
 * @param {readonly string[]} [landmark]
 * @returns {string | null}
 */
/**
 * Digests React writes on healthy pages: Next's own redirect, and the marker of a part that only
 * renders in the browser (`next/dynamic` with `ssr: false`, e.g. the push band). A 404 inside a
 * page (`NEXT_HTTP_ERROR_FALLBACK`) and any error's hash still fail.
 */
const BENIGN_DIGEST = /^(NEXT_REDIRECT|BAILOUT_TO_CLIENT_SIDE_RENDERING$)/;

export function pageProblem(html, landmark = []) {
  if (html.includes('data-slot="error-state"')) return "the error screen";
  const digests = [
    ...html.matchAll(/data-dgst="([^"]*)"/g),
    ...html.matchAll(/\$RX\("[^"]*","([^"]*)"/g),
  ].map((match) => match[1] ?? "");
  if (/\$RX\("[^"]*"\)/.test(html) || digests.some((digest) => !BENIGN_DIGEST.test(digest))) {
    return "a part of the page failed (React error boundary)";
  }
  if (landmark.length > 0 && !landmark.some((slot) => html.includes(`data-slot="${slot}"`))) {
    return `no ${landmark.map((slot) => `[data-slot="${slot}"]`).join(" or ")}`;
  }
  return null;
}

/**
 * The median the probe has always printed: the middle sample, the upper one of an even count.
 * @param {readonly number[]} values
 */
export function median(values) {
  return values.length === 0
    ? 0
    : ([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0);
}

/**
 * How much slower `candidate` is than `baseline`: "fail" past SLOWER_THAN_STAGING_MS, or past
 * SLOWER_THAN_STAGING_PCT percent with at least SLOWER_PCT_FLOOR_MS; "warn" past the percentage
 * under the floor; otherwise "ok".
 * @param {number} candidate
 * @param {number} baseline
 * @returns {"ok" | "warn" | "fail"}
 */
export function slowerThanStaging(candidate, baseline) {
  const delta = candidate - baseline;
  if (delta > SLOWER_THAN_STAGING_MS) return "fail";
  if (delta > (baseline * SLOWER_THAN_STAGING_PCT) / 100) {
    return delta >= SLOWER_PCT_FLOOR_MS ? "fail" : "warn";
  }
  return "ok";
}

/**
 * @typedef {{
 *   name: string,
 *   skip?: string,
 *   statusOk?: boolean,
 *   statuses?: string,
 *   contentOk?: boolean,
 *   content?: string,
 *   warmP50?: number,
 *   warmTotalP50?: number,
 * }} RouteSummary
 */
/**
 * @typedef {{
 *   name: string,
 *   verdict: "PASS" | "WARN" | "FAIL" | "SKIP" | "INFO",
 *   reasons: string[],
 *   warmP50?: number,
 *   baselineP50?: number,
 *   totalP50?: number,
 *   baselineTotalP50?: number,
 *   skip?: string,
 * }} Judgement
 */

/**
 * One route's verdict.
 * @param {RouteSummary} route
 * @param {RouteSummary | undefined} [baseline] staging's row for the same route, when probed
 * @returns {Judgement}
 */
export function judgeRoute(route, baseline) {
  if (route.skip !== undefined) {
    return { name: route.name, verdict: "SKIP", reasons: [], skip: route.skip };
  }
  const warm = route.warmP50 ?? 0;
  /** @type {string[]} */
  const reasons = [];
  /** @type {string[]} */
  const warnings = [];
  if (route.statusOk === false) reasons.push(`status ${route.statuses ?? "?"}`);
  // Not the page (the error screen, a failed part, no landmark): never a pass, whatever the time.
  if (route.contentOk === false) reasons.push(`page: ${route.content ?? "not the page"}`);
  if (warm > WARM_TTFB_P50_LIMIT_MS) {
    reasons.push(`warm p50 ${Math.round(warm)} > ${WARM_TTFB_P50_LIMIT_MS} ms`);
  }
  const usable =
    baseline !== undefined &&
    baseline.skip === undefined &&
    baseline.statusOk !== false &&
    baseline.contentOk !== false;
  const compared = usable ? baseline.warmP50 : undefined;
  const total = route.warmTotalP50;
  const comparedTotal = usable ? baseline.warmTotalP50 : undefined;
  const by = (/** @type {number} */ a, /** @type {number} */ b) =>
    `+${Math.round(a - b)} ms (+${b > 0 ? Math.round(((a - b) / b) * 100) : Infinity} %)`;
  // The TTFB against staging: shown, never failing by itself (option A).
  if (compared !== undefined && slowerThanStaging(warm, compared) !== "ok") {
    warnings.push(`TTFB ${by(warm, compared)} vs staging`);
  }
  // The last byte against staging: rule 2.
  const slower =
    total !== undefined && comparedTotal !== undefined
      ? slowerThanStaging(total, comparedTotal)
      : "ok";
  if (total !== undefined && comparedTotal !== undefined && slower !== "ok") {
    (slower === "fail" ? reasons : warnings).push(
      `last byte ${by(total, comparedTotal)} vs staging`,
    );
  }
  const timingOnly = NOT_GATED.has(route.name);
  if (timingOnly) {
    // Only the status counts: the timing reasons move to the shown, unjudged ones.
    const kept = (/** @type {string} */ r) => r.startsWith("status ") || r.startsWith("page: ");
    const status = reasons.filter(kept);
    warnings.unshift(...reasons.filter((r) => !kept(r)));
    reasons.length = 0;
    reasons.push(...status);
  }
  const verdict = timingOnly
    ? reasons.length > 0
      ? "FAIL"
      : "INFO"
    : reasons.length > 0
      ? "FAIL"
      : warnings.length > 0
        ? "WARN"
        : "PASS";
  return {
    name: route.name,
    verdict,
    reasons: verdict === "WARN" || verdict === "INFO" ? [...reasons, ...warnings] : reasons,
    warmP50: warm,
    ...(compared !== undefined ? { baselineP50: compared } : {}),
    ...(total !== undefined ? { totalP50: total } : {}),
    ...(comparedTotal !== undefined ? { baselineTotalP50: comparedTotal } : {}),
  };
}

/**
 * The two-run rule (owner, confirmed 2026-10-29): a route counts as slower only when it fails in
 * **two consecutive runs**; a route that fails in one of them is re-probed (`RECHECK`), never
 * waived and never failed on one run. Without a previous run, a failure stands as `RECHECK`.
 * @param {readonly Judgement[]} current
 * @param {readonly Judgement[] | null} previous the run just before, judged the same way
 * @returns {{ name: string, verdict: "PASS" | "FAIL" | "RECHECK" | "SKIP" }[]}
 */
export function twoRunVerdicts(current, previous) {
  const before = new Map((previous ?? []).map((j) => [j.name, j.verdict]));
  return current.map((j) => {
    if (j.verdict === "SKIP") return { name: j.name, verdict: "SKIP" };
    if (j.verdict !== "FAIL") return { name: j.name, verdict: "PASS" };
    return { name: j.name, verdict: before.get(j.name) === "FAIL" ? "FAIL" : "RECHECK" };
  });
}

/**
 * Every route's verdict, matched to staging's by name when a baseline is given.
 * @param {readonly RouteSummary[]} routes
 * @param {readonly RouteSummary[] | null} [baseline]
 * @returns {Judgement[]}
 */
export function judgeRun(routes, baseline) {
  const byName = new Map((baseline ?? []).map((row) => [row.name, row]));
  return routes.map((route) => judgeRoute(route, byName.get(route.name)));
}

/**
 * The one line under the table: the gate's verdict and what failed it.
 * @param {readonly Judgement[]} judgements
 * @param {{ compared: boolean }} options
 */
export function summaryLine(judgements, { compared }) {
  const failed = judgements.filter((j) => j.verdict === "FAIL");
  const warned = judgements.filter((j) => j.verdict === "WARN");
  const probed = judgements.filter((j) => j.verdict !== "SKIP").length;
  const skipped = judgements.length - probed;
  const rule = `warm TTFB p50 ≤ ${WARM_TTFB_P50_LIMIT_MS} ms${
    compared
      ? `, and the last byte (the finished page) not slower than staging by > ${SLOWER_THAN_STAGING_MS} ms, or by > ${SLOWER_THAN_STAGING_PCT} % and ≥ ${SLOWER_PCT_FLOOR_MS} ms; a later TTFB under the cap only warns`
      : "; no staging compare in this run"
  }`;
  const warns =
    warned.length > 0
      ? ` WARN (shown, not failing): ${warned
          .map((j) => `${j.name} (${j.reasons.join("; ")})`)
          .join(", ")}.`
      : "";
  const tail = `${skipped > 0 ? `, ${skipped} skipped` : ""} (${rule}).`;
  if (failed.length === 0) {
    return `**Speed gate: PASS**: no probed route fails, of ${probed}${tail}${warns}`;
  }
  return `**Speed gate: FAIL**: ${failed.length} of ${probed} probed routes fail${tail} Failing: ${failed
    .map((j) => `${j.name} (${j.reasons.join("; ")})`)
    .join(", ")}.${warns}`;
}
