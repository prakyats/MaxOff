import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * Every route in the shell has its own `loading.tsx` with the shape of its own content
 * (ARCHITECTURE §14.1, a Definition of Done item since task 1.5).
 *
 * This is the check, rather than a reviewer remembering: a new screen added without one would
 * silently fall back to the shell's neutral placeholder, and a screen that passes the wrong
 * shape is exactly the bug this rule exists to stop.
 */
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const appDir = path.join(root, "src/app/(main)/(app)");

/**
 * Routes with no server data to wait for; a loading state would never paint. The old Stage presets
 * path only redirects to the one Templates page (6b.6 owner note).
 */
const NO_DATA = new Set([
  "forbidden",
  "settings/stage-presets",
  // The old Sign-in screen: a redirect to Me (two-step sign-in is each person's own, 24 Dec 2026).
  "settings/sign-in",
  // The old client Activity tab: a redirect to the client with its History sheet open (V5a).
  "clients/[id]/activity",
  // The old Projects and Brand tabs: redirects to Work and About (the calm Clients, 23 Dec 2026).
  "clients/[id]/projects",
  "clients/[id]/brand",
]);

function routesWithPages(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const child = path.join(dir, entry.name);
    const route = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (existsSync(path.join(child, "page.tsx"))) found.push(route);
    found.push(...routesWithPages(child, route));
  }
  return found;
}

const routes = routesWithPages(appDir).filter((route) => !NO_DATA.has(route));

/**
 * A route's loading screen as written: its `loading.tsx`, plus the module skeleton it draws when
 * it hands the drawing to one (`@/modules/<module>/components/<file>`, e.g. a task's page since
 * #143, whose skeleton a tap also draws), so every check below reads the real markup.
 */
function loadingSource(route: string): string {
  const own = readFileSync(path.join(appDir, route, "loading.tsx"), "utf8");
  const drawn = [...own.matchAll(/from "@\/modules\/([\w-]+)\/components\/([\w-]+)"/g)].map(
    ([, module, file]) =>
      readFileSync(path.join(root, "src/modules", module!, "components", `${file}.tsx`), "utf8"),
  );
  return [own, ...drawn].join("\n");
}

describe("loading.tsx coverage", () => {
  it("finds the app routes at all (guards against a silently empty sweep)", () => {
    expect(routes.length).toBeGreaterThanOrEqual(13);
    expect(routes).toContain("tasks/(list)");
    expect(routes).toContain("settings/company");
  });

  it.each(routes)("%s has its own loading.tsx", (route) => {
    expect(existsSync(path.join(appDir, route, "loading.tsx"))).toBe(true);
  });

  it.each(routes)("%s renders its title bar while loading", (route) => {
    // Without a header you cannot tell which screen you are on mid-load. A route whose own
    // layout draws the header (and awaits nothing) keeps it painted while the page loads: a
    // `PageHeader`, or the record pages' `DetailHeader` (a `PageHeader`), which a person's
    // layout draws at once so its back control is never swapped (fix-stable-back).
    const source = loadingSource(route);
    const layouts = route
      .split("/")
      .map((_, i, parts) => path.join(appDir, ...parts.slice(0, i + 1), "layout.tsx"))
      .filter((file) => existsSync(file))
      .map((file) => readFileSync(file, "utf8"));
    expect(
      /PageLoading|PageHeader/.test(source) ||
        layouts.some((l) => /<(PageHeader|DetailHeader)\b/.test(l)),
    ).toBe(true);
  });

  it("says the same line under Today's title while it loads (the date, no greeting: 22 Dec 2026)", () => {
    const header = (file: string) =>
      readFileSync(path.join(appDir, "today", file), "utf8").match(/<PageHeader [^>]*\/>/)?.[0];
    expect(header("loading.tsx")).toBeTruthy();
    expect(header("owner-today.tsx")).toBe(header("loading.tsx"));
    expect(header("admin-today.tsx")).toBe(header("loading.tsx"));
  });

  it("gives each route the shape its real content has", () => {
    const sourceOf = (route: string) => loadingSource(route);
    const shapeOf = (route: string) => sourceOf(route).match(/shape="(\w+)"/)?.[1];
    // The stand-in routes (3c review, owner decision) are gone since 6.4 built the Calendar, the
    // last one: no route shows the stand-in copy or its skeleton (`StandInSkeleton`) any more.
    const standIn = "StandInSkeleton";
    // 6.1 My Day: the strip first (ROADMAP 6.1), then a section of `TaskRow`s.
    expect(sourceOf("my-day")).toContain("TodayAttendanceStripSkeleton");
    expect(sourceOf("my-day")).toContain("TaskRowsSkeleton");
    // The Crew's rows carry a third line: who is with them and what to hand in (22 Dec 2026).
    expect(sourceOf("my-day")).toMatch(/<TaskRowsSkeleton [^>]*notes=\{2\}/);
    expect(sourceOf("my-day")).not.toContain(standIn);
    // 6.2 / 6.3 Today, the calm rows (owner 22 Dec 2026): the Owner's approvals, the attendance and
    // revenue lines, Team today and the week's agenda; an Admin's strip, Needs you and Client work.
    // The full board moved to its own drill-down (`today/people`), traced there.
    expect(sourceOf("today")).toContain("TodayAttendanceRowSkeleton");
    expect(sourceOf("today")).toContain("TodayRevenueLineSkeleton");
    expect(sourceOf("today")).toContain("TeamTodaySkeleton");
    expect(sourceOf("today")).toContain('<ThisWeekSkeleton variant="agenda" />');
    expect(sourceOf("today")).toContain("ClientWorkRowsSkeleton");
    expect(sourceOf("today")).toContain("ApprovalRowsSkeleton");
    expect(sourceOf("today")).toContain("TodayAttendanceStripSkeleton");
    expect(sourceOf("today")).not.toContain(standIn);
    expect(sourceOf("today/people")).toContain("loading-today-people");
    // The board's own rows, in the two columns they stand in (the calm board, 23 Dec 2026).
    expect(sourceOf("today/people")).toContain("PeopleBoardSkeleton");
    // Tasks sits in a `(list)` group since 4B, so its skeleton never wraps a task's page; since
    // 4.5 it traces the real lists: `TaskRow`s under their section headings, per role.
    expect(sourceOf("tasks/(list)")).toContain("TaskRowsSkeleton");
    expect(sourceOf("tasks/(list)")).not.toContain(standIn);
    // The full list (4.5): the toolbar over cards on a phone and the table from `md` up.
    expect(sourceOf("tasks/all")).toContain("loading-toolbar");
    // A task's page (4.4) traces its first card and sections, not a generic detail.
    expect(sourceOf("tasks/[id]")).toContain("loading-task");
    // The calendar (6.4b, Kickoff 6 decision 25): it opens on the month (the phone's compact
    // month, the laptop's Month), so its loading screen traces the month grid with today's month's
    // rows under the header row (the phone's arrows, month name, Today and Filters; the laptop's
    // Day · Week · Month and pager), then the phone's handle (`CalendarSkeleton`). The week strip
    // and the rows of 6.4 (`loading-day-strip`) are gone with the view they traced.
    expect(sourceOf("calendar")).toContain("loading-calendar");
    expect(sourceOf("calendar")).toContain("CalendarSkeleton");
    expect(sourceOf("calendar")).toContain("monthGrid(todayIST())");
    expect(sourceOf("calendar")).not.toContain("loading-day-strip");
    expect(sourceOf("calendar")).not.toContain(standIn);
    for (const route of routes) {
      expect(sourceOf(route), `${route}: no stand-in skeleton is left`).not.toContain(standIn);
    }
    // Alerts (5.1; 23 Dec 2026): its one row of controls, then the rows as this role has them: a line an
    // alert for the Owner and Admins, the whole text for the Crew.
    expect(sourceOf("notifications")).toContain("AlertsBarSkeleton");
    expect(sourceOf("notifications")).toMatch(/<AlertsSkeleton calm=\{[^}]*"team\.view"[^}]*\}/);
    expect(sourceOf("notifications")).not.toContain(standIn);
    expect(shapeOf("notifications"), "its own skeleton, not a generic shape").toBeUndefined();
    // Reports (v3.7 landing): each card's own skeleton in the page's own grid, then More reports
    // traced in the page's row geometry (`list-row.tsx`: a label over the description's wrapped
    // lines), not a one-line shape; the Admin's work report (6.3): the period control and the KPI
    // cards.
    expect(shapeOf("reports"), "reports traces its own rows, not a shape").toBeUndefined();
    expect(sourceOf("reports")).toContain("REPORT_ROW_CLASS");
    expect(sourceOf("reports")).toContain("MORE_REPORTS");
    expect(sourceOf("reports")).toContain("LANDING_GRID_CLASS");
    for (const card of [
      "WorkCardSkeleton",
      "TasksCardSkeleton",
      "TeamCardSkeleton",
      "MoneyCardSkeleton",
    ]) {
      expect(sourceOf("reports")).toContain(card);
    }
    // v3.14 the Admin's Reports: its four cards' own skeletons in the page's two columns.
    for (const card of [
      "MyClientsCardSkeleton",
      "DeliverablesSitSkeleton",
      "TaskTilesSkeleton",
      "LoadThisWeekSkeleton",
      "ADMIN_GRID_CLASS",
    ]) {
      expect(sourceOf("reports")).toContain(card);
    }
    expect(sourceOf("reports")).not.toContain(standIn);
    // Reports → Revenue (9.2): the month row, the filter, the three figures and a client's card,
    // in the page's own boxes; no word of the month (the screen is drawn before the role check).
    expect(sourceOf("reports/revenue")).toContain("RevenueSkeleton");
    expect(shapeOf("reports/revenue"), "its own skeleton, not a generic shape").toBeUndefined();
    // Revenue → a month's close screen (v3.5 U4): the month's line and a section of two-line rows
    // with the action's bar, in the screen's own boxes; no word of the month's state.
    expect(sourceOf("reports/close/[month]")).toContain("MonthCloseSkeleton");
    expect(
      shapeOf("reports/close/[month]"),
      "its own skeleton, not a generic shape",
    ).toBeUndefined();
    // Approvals is a grouped list (2.4: the groups are traced by ApprovalGroupSkeleton); since 4.5
    // an Admin's is too (the tasks they check), so no branch shows the stand-in.
    expect(sourceOf("approvals")).toContain("ApprovalGroupSkeleton");
    expect(sourceOf("approvals")).not.toContain(standIn);
    // Reports → End of day (6.5): the list traces its own two-line rows in the page's geometry
    // (`list-row.ts`), and a day's report its date, note and first section.
    expect(sourceOf("reports/end-of-day")).toContain("EOD_ROW_CLASS");
    expect(sourceOf("reports/end-of-day/[date]")).toContain("EodReportSkeleton");
    for (const route of ["today", "my-day", "calendar", "reports/end-of-day"]) {
      expect(shapeOf(route), `${route} traces its own screen, not a shape`).toBeUndefined();
    }
    // The team's month traces its own rows (3b review), under the month switcher; since v3.6's
    // declutter they are drawn by `TeamMonthListSkeleton` (its `loading-team-month` slot, traced
    // point by point in loading-screens.spec), beside the team card's own skeleton.
    const teamMonth = sourceOf("reports/month");
    expect(teamMonth).toContain("TeamMonthListSkeleton");
    expect(teamMonth).toContain("TeamMonthGlanceSkeleton");
    expect(teamMonth).toContain("loading-leave-pager");
    // The list sits in a route group so its skeleton never wraps a person (2.9).
    expect(shapeOf("people/(list)")).toBe("cards");
    // The calm Clients (owner 23 Dec 2026): each screen in its own rows, the Owner's a name and one
    // fact, an Admin's the working row, under the toolbar the list has.
    for (const route of ["clients/(list)", "clients/items", "clients/[id]/(tabs)"]) {
      expect(sourceOf(route), route).toContain("FactRowsSkeleton");
      expect(sourceOf(route), route).toContain("WorkRowsSkeleton");
    }
    expect(sourceOf("clients/(list)")).toContain("ListToolbarSkeleton");
    expect(sourceOf("clients/items")).toContain(
      '<ListToolbarSkeleton filters={owner ? 4 : 3} shape="grid" />',
    );
    // A client's two views: the page's own columns (`shape.ts`), so neither can drift.
    expect(sourceOf("clients/[id]/(tabs)")).toContain("WORK_COLUMNS_CLASS");
    expect(sourceOf("clients/[id]/(tabs)")).toContain("WORK_ROWS_SHOWN");
    expect(sourceOf("clients/[id]/(tabs)/about")).toContain("ABOUT_COLUMNS_CLASS");
    // Settings traces its own sections and Help block from the classes the page uses (`list.ts`).
    expect(shapeOf("settings"), "settings traces its own rows, not a shape").toBeUndefined();
    expect(sourceOf("settings")).toContain("settingsGroupsFor");
    expect(sourceOf("settings")).toContain("SECTION_ROW_CLASS");
    // PP-settings-2: Help is a group of its own, the grid's last; each line is one bar until it is read.
    expect(sourceOf("settings")).toContain("How MaxOff works");
    expect(sourceOf("settings")).toContain("LINE_PENDING_CLASS");
    expect(sourceOf("settings")).not.toContain(standIn);
    expect(shapeOf("me")).toBe("detail");
    // The guide (6b.14): topic rows on the card-row geometry, under the search box.
    // Each topic row on the card-row geometry (`row-metrics`), drawn with its own words unseen.
    expect(shapeOf("me/guide"), "the guide traces its own rows, not a shape").toBeUndefined();
    expect(sourceOf("me/guide")).toContain("CARD_ROW_MIN_H");
    expect(sourceOf("me/guide")).toContain("guideFor");
    // /leave's layout keeps the header and tabs painted; each view traces its own calm rows (owner
    // 23 Dec 2026): the leave ahead and past, a month's days under the month switcher, the comp leave
    // line over the extra work, the claims by where they stand.
    const OWN_LISTS = {
      "leave/(leave)": ["OwnLeaveListSkeleton"],
      "leave/(leave)/attendance": ["loading-leave-pager", "OwnAttendanceDaysSkeleton"],
      "leave/(work)/extra-work": ["CompLeaveLineSkeleton", "OwnNotesListSkeleton"],
      "leave/(work)/expenses": ["OwnClaimsListSkeleton"],
    };
    for (const [route, drawn] of Object.entries(OWN_LISTS)) {
      for (const part of drawn) expect(sourceOf(route), route).toContain(part);
      expect(shapeOf(route), `${route} traces its own rows, not a shape`).toBeUndefined();
    }
    // A person's page (3.4): the Profile traces its card; their leave and attendance (2.4) are the
    // member's own rows, under a painted header and tabs (23 Dec 2026).
    expect(sourceOf("people/[id]")).toContain("loading-profile");
    expect(sourceOf("people/[id]/leave")).toContain("OwnLeaveListSkeleton");
    expect(sourceOf("people/[id]/attendance")).toContain("OwnAttendanceDaysSkeleton");
    // A person's month (3b.4; v3.12): the pager and the month card with its calendar.
    expect(sourceOf("people/[id]/month")).toContain("PersonMonthGlanceSkeleton");
    expect(sourceOf("people/[id]/attendance")).toContain("loading-leave-pager");
  });

  it("never lets a route fall back to the avatar list that caused this rule", () => {
    for (const route of routes) {
      const source = loadingSource(route);
      expect(source, route).not.toContain("size-8 shrink-0 rounded-full");
    }
  });
});
