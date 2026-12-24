import { type Page, type Request, type TestInfo } from "@playwright/test";

import { seedAppSpeed } from "./app-speed";
import { expect, test } from "./fixtures";

import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";
import { SIDEBAR_COOKIE } from "../src/core/ui/shell/sidebar-state";

import {
  animationsSettled,
  expectNoHorizontalScroll,
  expectSettled,
  holdNextRefresh,
  holdReads,
  hydrated,
  insertAs,
  memberIdOf,
  noFilesType,
  ownSession,
  removeClientFixture,
  removeRequestsTitled,
  removeTasksTitled,
  removeTemplatesNamed,
  revenueMonthsClient,
  rpcAs,
  serviceDelete,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  type SessionRole,
  STILL_LOADING,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * Loading screens, held on screen (ARCHITECTURE §14.1; 4C review M1). Each route's `loading.tsx`
 * is opened the way a phone meets it on a cold open, and **held there by its data**: the test
 * signs the page in with a session of its own (`ownSession`) and holds that session's reads of
 * one PostgREST path the page (never the `(app)` layout) needs, at the e2e server's Supabase proxy
 * (`holdReads`, `e2e/hold-proxy.ts`). The page cannot answer, so React streams the loading screen
 * and it stays up; nothing races, and no other test is held. While it is up:
 *
 * - **It fits at large system text** (phones, 375 and 430px; §14.2 i): nothing reaches past the
 *   edge at 100%, 130% and 200% (the phase 3 review and the 3c review each caught a skeleton
 *   doing so on CI, only when the check ran before the page streamed in).
 * - **It traces its screen** (every width, the desktop included): the tops of the points it must
 *   meet (the first heading, the first row, …) are read held, the hold is released, and the
 *   settled page's are read at the same points: each is within `TRACE_TOLERANCE`. A header line
 *   the skeleton leaves out (the description, 4C review S7) or a row of the wrong height moves
 *   them and fails here.
 *
 * A screen whose settled page needs data to show what its skeleton traces makes it first, per
 * test (a title prefix with the project, the role and the path), and removes it after.
 */

test.describe.configure({ mode: "parallel" });

/**
 * How far a traced point may sit from the page's: a pixel either way. Everything in a skeleton
 * is sized to the page's own boxes (a bar inside a line box of the text's height, rows at the
 * row's minimum height, the same paddings), so the two meet exactly but for sub-pixel rounding
 * of rem sizes and a hairline border; one line of text is 16 to 20px, so a move a person can see
 * is well past this.
 */
const TRACE_TOLERANCE = 1;

/**
 * A point the skeleton must meet: its selector while held, and the page's once settled.
 * `laptopOnly`: traced from 768 px only, for a box a phone draws after a list of any length (Month's
 * Expenses to pay, under By person on a phone: owner's phone walk, 10 Dec 2026); every box above it
 * is still traced on a phone. `phoneOnly`: a box a laptop doesn't have (the task page's views' bar,
 * which its right side stands in for).
 */
type Point = { held: string; settled: string; laptopOnly?: boolean; phoneOnly?: boolean };

type Fixture =
  | "staff task"
  | "suggestion"
  | "suggestion and task"
  | "template"
  | "task to check"
  | "task page"
  | "meeting page"
  | "notification"
  | "own pages"
  | "client work"
  | "client about"
  | "revenue"
  | "revenue months"
  | "saved day"
  | "app speed";

type LoadingScreen = {
  role: SessionRole;
  /**
   * The address; `:task` is the fixture's task (the task page's views), `:client` and `:project`
   * the client fixtures' client and its first project (X5+ M7).
   */
  path: string;
  /** The test's name when one path has two entries (its own skeleton held by its own read). */
  name?: string;
  /** An attribute of the route's loading screen, which marks it on screen. */
  marker: string;
  /** The PostgREST path of a read only the page makes, held until the checks are done. */
  hold: string;
  /** Where the skeleton meets the settled page (none: the page ends somewhere else). */
  trace: Readonly<Record<string, Point>>;
  fixture?: Fixture;
  /** What the settled page waits for before it is measured (a sheet that slides in). */
  settle?: (page: Page) => Promise<void>;
  /**
   * What must have arrived before the held skeleton is measured: a section above it that streams
   * in on its own read (not this entry's), so only this entry's skeleton is judged.
   */
  beforeMeasure?: (page: Page) => Promise<void>;
  /** A phone's width of its own, where the shared ones (375, 430) do not show the fault. */
  phoneWidth?: number;
};

/** A calm list's first row: on a laptop its columns' names stand over it, held and settled alike. */
const FIRST_PLAIN_ROW = '[data-slot="loading-plain-rows"] li:not([data-slot="plain-names"])';

/** The seeded Admin's id (`supabase/seed.sql`): their own page is the Owner's to read. */
const SEEDED_ADMIN = "10000000-0000-4000-8000-000000000002";

const ALERTS: Record<string, Point> = {
  // One row of controls (23 Dec 2026), then the first day heading and its rows, as this role has them.
  filter: {
    held: '[data-slot="alerts-filter"]',
    settled: '[data-slot="alerts-filter"]',
  },
  "first heading": {
    held: '[data-slot="loading-notifications"] > :first-child',
    settled: '[data-slot="notification-group"] > h2',
  },
  "first row": {
    held: '[data-slot="loading-notifications"] li',
    settled: '[data-slot="notification-group"] > ul > li',
  },
};

const TASKS_TEAM: Record<string, Point> = {
  "first heading": {
    held: '[data-slot="loading-tasks"] > section:first-child > :first-child',
    settled: '[data-slot="tasks-team"] > section:first-child > h2',
  },
  "first row": {
    held: '[data-slot="loading-tasks"] > section:first-child > :nth-child(2)',
    settled: '[data-slot="tasks-team"] > section:first-child > :nth-child(2)',
  },
};

/**
 * The Owner's Tasks (owner, 22 Dec 2026): Needs you's one-fact rows, and beside them on a laptop the
 * open tasks by day (on a phone they follow however many rows need the Owner, so are not traced).
 */
const TASKS_OWNER: Record<string, Point> = {
  "needs you heading": {
    held: '[data-slot="loading-needs-you"] > :first-child',
    settled: '[data-slot="tasks-needs-you"] > :first-child',
  },
  "needs you's first row": {
    held: '[data-slot="loading-needs-you"] li',
    settled: '[data-slot="tasks-needs-rows"] > li',
  },
  "open tasks heading": {
    held: '[data-slot="loading-open-tasks"] > :first-child',
    settled: '[data-slot="tasks-open"] > :first-child',
    laptopOnly: true,
  },
  "first day": {
    held: '[data-slot="loading-open-tasks"] li > :first-child',
    settled: '[data-slot="tasks-open-days"] > li > :first-child',
    laptopOnly: true,
  },
  "first open task": {
    held: '[data-slot="loading-open-tasks"] li > :nth-child(2) > :first-child',
    settled: '[data-slot="tasks-open-days"] [data-slot="task-row"]',
    laptopOnly: true,
  },
};

const ALL_TASKS: Record<string, Point> = {
  "search and filters": {
    held: '[data-slot="loading-toolbar"]',
    settled: '[data-slot="data-toolbar"]',
  },
  "first row": {
    held: '[data-slot="loading-all-tasks"] [data-slot="loading-row"]',
    settled: '[data-slot="data-card"], [data-slot="table-row"]:has(td)',
  },
};

const REQUESTS: Record<string, Point> = {
  "first heading": {
    held: '[data-slot="loading-task-requests"] > :first-child',
    settled: '[data-slot="task-requests"] > section:first-child > h2',
  },
  "first row": {
    held: '[data-slot="loading-task-requests"] li',
    settled: '[data-slot="task-request"]',
  },
};

/**
 * A task's page (Kickoff 4 decisions 26–32, 31; the final task page, owner 22 Dec 2026): the first
 * glance, a phone's views' bar, a laptop's right side (its step, the switch over the conversation
 * and the box to write in) and the view the address asks for. The Staff member's task is theirs to
 * note (the next step, a sticky bar on a phone), due in three days, so the glance is two lines on a
 * phone and one on a laptop.
 */
const TASK_GLANCE: Record<string, Point> = {
  glance: {
    held: '[data-slot="loading-task-glance"]',
    settled: '[data-slot="task-summary"]',
  },
};

const TASK_VIEWS: Record<string, Point> = {
  ...TASK_GLANCE,
  "views bar": {
    held: '[data-slot="loading-task-tabs"]',
    settled: '[data-slot="task-tabs-band"]',
    phoneOnly: true,
  },
  "the step": {
    held: '[data-slot="loading-task-now"]',
    settled: '[data-slot="task-now"]',
    laptopOnly: true,
  },
  "the conversation": {
    held: '[data-slot="loading-task-conversation"]',
    settled: '[data-slot="task-conversation"]',
    laptopOnly: true,
  },
};

/** At the foot of a laptop's right side, on a task people have written on. */
const TASK_WRITE: Point = {
  held: '[data-slot="loading-task-write"]',
  settled: '[data-slot="task-panel-chat"] [data-slot="task-chat-composer-row"]',
  laptopOnly: true,
};

const TASK_WORK: Record<string, Point> = {
  ...TASK_VIEWS,
  "first section": {
    held: '[data-slot="loading-task-files"]',
    settled: '[data-slot="task-panel-work"] [data-slot="uploads-place"]',
  },
  // v5.0 (walk 18 Dec, B4): the skeleton stops at the first block's head; the type and the
  // stages are not known before the task, so nothing below it is drawn to move. Nor is a chat (owner,
  // 24 Dec 2026): the box to write in stands where it does with no message yet, and is traced where
  // the address asks for the chat.
};

/**
 * A task that takes no files (owner's walk 18 Dec, B4): the skeleton draws only the first block's head,
 * and the Brief starts where it did; nothing above it moves (the glance, the views' bar).
 */
const TASK_MEETING: Record<string, Point> = {
  ...TASK_VIEWS,
  "first block": {
    held: '[data-slot="loading-task-files"]',
    settled: '[data-slot="task-brief"]',
  },
  // Nobody has written on it: the small chat, exactly as the outline draws it.
  "the box to write in": TASK_WRITE,
};

const ME: Record<string, Point> = {
  "profile card": {
    held: '[aria-label="Loading Me"] > [data-slot="card"]',
    settled: 'main [data-slot="card"]:has([data-slot="me-identity"])',
  },
  settings: { held: '[data-slot="loading-me-settings"]', settled: '[data-slot="me-settings"]' },
  help: { held: '[data-slot="loading-me-help"]', settled: '[data-slot="me-help"]' },
};

/** Whoever marks attendance: the rows of their own pages under the profile (5B decision 3). */
const ME_WITH_PAGES: Record<string, Point> = {
  ...ME,
  "own pages": {
    held: '[data-slot="loading-me-pages"]',
    settled: '[data-slot="me-pages"]',
  },
};

/**
 * The task page traces its Uploads place (v5.5) as the team meets it: the studio Drive connected, so
 * whoever works on the task has Upload files. With no Drive the place says so instead (a rarer
 * shape), and which one a run met depended on whether a Drive spec had run before it (CI run
 * 50238129179). Added only when there is none (as `guide-shots.ts`);
 * nothing is deleted under a spec running beside this one.
 */
async function studioDriveConnected(): Promise<void> {
  const drive = await serviceSelect<{ org_id: string }>("drive_account?select=org_id");
  if (drive.length > 0) return;
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await serviceInsert("drive_account", {
    org_id: org!.id,
    google_email: "studio-drive@example.com",
    google_sub: "loading-screens-account",
    refresh_token_encrypted: "v1.placeholder.placeholder",
    state: "connected",
    connected_by: await memberIdOf(USERS.owner.email),
    connected_at: new Date("2026-11-18T04:30:00Z").toISOString(),
  });
}

const LOADING_SCREENS: readonly LoadingScreen[] = [
  // Today (6.2, 6.3): the Owner's Needs you; an Admin's strip (2.3), then Needs you. Each held by a
  // read only its page makes (a dashboard read).
  {
    role: "owner",
    path: "/today",
    marker: 'data-slot="loading-today"',
    hold: "/rest/v1/rpc/deliverables_behind",
    // Since the Today refresh (owner 2026-10-09) "Needs you" comes first: the heading, then the
    // first compact approval row (every run has the Owner's approvals; with nothing waiting, V5b's
    // one quiet line takes the section's place). What follows comes after however many rows wait
    // (up to five, from every spec's Owner approvals), so its place is not traced here.
    trace: {
      "needs you heading": {
        held: '[data-slot="loading-today"] > section > :first-child',
        settled: '[data-slot="owner-today"] > :first-child > :first-child',
      },
      // The first row, whichever kind leads: v3.2's routine days folded into one row, a person's
      // folded attendance days (a member with several waiting), the single rows, or the Owner's
      // own task due today (owner amendment 1 Dec).
      "first approval row": {
        held: '[data-slot="loading-approval-rows"] li',
        settled:
          '[data-slot="today-approval-rows"] [data-slot="routine-days-row"], [data-slot="today-approval-rows"] [data-slot="approval-person-row"], [data-slot="today-approval-rows"] [data-slot="approval-row"], [data-slot="today-approval-rows"] [data-slot="today-my-task-row"], [data-slot="today-approvals-empty"]',
      },
    },
  },
  {
    role: "admin",
    path: "/today",
    marker: 'data-slot="loading-today"',
    hold: "/rest/v1/rpc/dashboard_unreachable",
    trace: {
      "attendance strip": {
        held: '[data-slot="attendance-strip-skeleton"]',
        settled: '[data-slot="attendance-strip"]',
      },
      // With nothing waiting, Needs you is one quiet line with no heading (V5b, FINAL 1), where
      // the heading would start. v3.16: while any of the Admin's clients' deliverables has no
      // date (other specs' fixtures run beside this one), "Date N deliverables" comes first, at the
      // same place: the main column's first block starts where the skeleton's does.
      "needs you heading": {
        held: '[data-slot="loading-today"] > section > :first-child',
        settled:
          '[data-slot="today-dates-card"], [data-slot="today-needs-you"] > :first-child, [data-slot="today-needs-you-empty"]',
      },
    },
  },
  // People: the first card on a phone, the table's head and first row from `md`.
  ...(["owner", "admin"] as const).map((role): LoadingScreen => ({
    role,
    path: "/people",
    marker: 'aria-label="Loading People"',
    hold: "/rest/v1/freelancer_coordinators",
    trace: {
      "first row": {
        held: '[aria-label="Loading People"] [data-slot="loading-row"]',
        settled: '[data-slot="data-card"], [data-slot="data-table"] tbody tr',
      },
    },
  })),
  // The full board under Today (6.2): a group's heading, its first person.
  {
    role: "owner",
    path: "/today/people",
    marker: 'data-slot="loading-today-people"',
    // v2.0 X3: the board's people and hours are one read (`attendance_board_today()`).
    hold: "/rest/v1/rpc/attendance_board_today",
    trace: {
      "first heading": {
        held: '[data-slot="loading-today-people"] [data-slot="loading-plain-group"] > div',
        settled: '[data-slot="people-board"] section > div',
      },
      "first person": {
        held: '[data-slot="loading-today-people"] li',
        // Whoever didn't end yesterday comes first, when anyone didn't.
        settled: '[data-slot="board-yesterday-row"], [data-slot="board-row"]',
      },
      // Its photo and its name stand in the middle of the row, so a row of another height or a photo of
      // another size shows here.
      "first person's photo": {
        held: '[data-slot="loading-today-people"] li > :first-child',
        settled: ':is([data-slot="board-yesterday-row"], [data-slot="board-row"]) > :first-child',
      },
      "first person's name": {
        held: '[data-slot="loading-today-people"] li > :nth-child(2)',
        settled: ':is([data-slot="board-yesterday-row"], [data-slot="board-row"]) > :nth-child(2)',
      },
    },
  },
  // A person's page (owner 23 Dec 2026), the seeded Admin's: the card under what waits (most have one line
  // there), their leave by its dates, and a line a day.
  {
    role: "owner",
    path: `/people/${SEEDED_ADMIN}`,
    marker: 'data-slot="loading-profile"',
    hold: "/rest/v1/rpc/person_waiting",
    trace: {
      "first thing under the tabs": {
        held: '[data-slot="loading-profile"] > :first-child',
        settled: '[data-slot="person-profile"] > :first-child',
      },
    },
  },
  {
    role: "owner",
    path: `/people/${SEEDED_ADMIN}/leave`,
    marker: 'data-slot="loading-comp-leave-card"',
    hold: "/rest/v1/rpc/member_leave_page",
    fixture: "own pages",
    trace: {
      "comp leave": {
        held: '[data-slot="loading-comp-leave-card"]',
        settled: 'main [data-slot="comp-leave-card"]',
      },
      "first group": {
        held: '[data-slot="loading-plain-group"]',
        settled: 'main [data-slot="leave-ahead"]',
      },
      "first request": { held: FIRST_PLAIN_ROW, settled: 'main [data-slot="leave-row"]' },
    },
  },
  {
    role: "owner",
    path: `/people/${SEEDED_ADMIN}/attendance`,
    marker: 'data-slot="loading-leave-pager"',
    hold: "/rest/v1/attendance_days",
    trace: {
      "month switcher": {
        held: '[data-slot="loading-leave-pager"]',
        settled: 'main [data-slot="leave-pager"]',
      },
      "first day": { held: FIRST_PLAIN_ROW, settled: 'main [data-slot="person-day"]' },
    },
  },
  // My Day (6.1): the strip, then the first section (the fixture's task is not noted yet).
  {
    role: "staff",
    path: "/my-day",
    marker: 'data-slot="loading-my-day"',
    // v2.0 X3: the week's holidays, events, own leave and freelancers are one read (`own_week()`).
    hold: "/rest/v1/rpc/own_week",
    fixture: "staff task",
    trace: {
      "attendance strip": {
        held: '[data-slot="attendance-strip-skeleton"]',
        settled: '[data-slot="attendance-strip"]',
      },
      "first heading": {
        held: '[data-slot="loading-my-day"] > section > :first-child',
        settled: '[data-slot="my-day"] > section:first-child > :first-child',
      },
      "first row": {
        held: '[data-slot="loading-my-day"] li',
        settled: '[data-slot="my-day"] [data-slot="task-row"]',
      },
    },
  },
  // v3.14 the Admin's Reports (locked page 13): the period control and the "Your clients" card,
  // held by the Admin's own board read.
  {
    role: "admin",
    path: "/reports",
    marker: 'data-slot="loading-admin-reports"',
    hold: "/rest/v1/rpc/report_my_client_board",
    trace: {
      "period control": {
        held: '[data-slot="report-period"]',
        settled: '[data-slot="report-period"]',
      },
      "your clients card": {
        held: '[data-slot="admin-my-clients-loading"]',
        settled: '[data-slot="admin-my-clients"]',
      },
    },
  },
  // v3.7: the Owner's Reports landing. Each card streams behind its own skeleton, held by the read
  // only that card makes: its footer's last row ends where the skeleton's does, and the cards and
  // "More reports" under it never move (every card has a fixed height).
  {
    role: "owner",
    path: "/reports",
    marker: 'data-slot="reports-brief-pending"',
    hold: "/rest/v1/rpc/report_client_board_v2",
    trace: {
      "the Work card's last row": {
        held: '[data-slot="reports-brief-pending"] [data-slot="landing-work-loading"] > :last-child > :last-child',
        settled: '[data-slot="work-unplanned"]',
      },
      "More reports": {
        held: '[data-slot="reports-landing"] + section h2',
        settled: '[data-slot="reports-landing"] + section h2',
      },
    },
  },
  {
    role: "owner",
    path: "/reports?tasks",
    marker: 'data-slot="landing-tasks-pending"',
    hold: "/rest/v1/rpc/report_tasks_month",
    trace: {
      "the Tasks card's row": {
        held: '[data-slot="landing-tasks-pending"] [data-slot="landing-tasks-loading"] > :last-child > :last-child',
        settled: '[data-slot="tasks-most-open"]',
      },
      "More reports": {
        held: '[data-slot="reports-landing"] + section h2',
        settled: '[data-slot="reports-landing"] + section h2',
      },
    },
  },
  {
    role: "owner",
    path: "/reports?team",
    marker: 'data-slot="landing-team-pending"',
    hold: "/rest/v1/rpc/month_summary_hours",
    trace: {
      "the Team card's row": {
        held: '[data-slot="landing-team-pending"] [data-slot="landing-team-loading"] > :last-child > :last-child',
        settled: '[data-slot="team-expenses"]',
      },
      "More reports": {
        held: '[data-slot="reports-landing"] + section h2',
        settled: '[data-slot="reports-landing"] + section h2',
      },
    },
  },
  // v3.5: the month close row, the Money card's footer (the box v3.7 kept for it), is always drawn
  // in one box, streamed behind its own skeleton (held by its one read, `month_close_line`): the
  // row and what follows the cards stay where they are, due or quiet.
  {
    role: "owner",
    path: "/reports",
    name: "/reports (the month close row)",
    marker: 'data-slot="report-month-close-pending"',
    hold: "/rest/v1/rpc/month_close_line",
    // The Work, Tasks and Team cards stream on their own reads (each traced by its own entry); the
    // row is measured once they are in.
    beforeMeasure: async (page) => {
      for (const card of ["landing-work", "landing-tasks", "landing-team"]) {
        await expect(page.locator(`[data-slot="${card}"]`)).toBeVisible();
      }
    },
    trace: {
      "the month close row": {
        held: '[data-slot="report-month-close-pending"]',
        settled: '[data-slot="report-month-close"]',
      },
      "More reports": {
        held: "#more-reports-title",
        settled: "#more-reports-title",
      },
    },
  },
  // v3.0: the Owner's reports. Each traces its period control and its first card, held by the
  // report function only that page calls.
  {
    role: "owner",
    path: "/reports/people",
    marker: 'data-slot="loading-people-report"',
    hold: "/rest/v1/rpc/report_people_v2",
    trace: {
      "period control": {
        held: '[data-slot="report-period"]',
        settled: '[data-slot="report-period"]',
      },
      // The employees' block heading: every seeded employee has one (a card, or the quiet line).
      // As drawn (advisor 3 Dec 2026): no wrapper heading, the blocks' own h2s head the section.
      "employees heading": {
        held: '[data-slot="loading-people-report"] h2',
        settled: '[data-slot="people-block"] h2',
      },
    },
  },
  {
    // Every number of a person: a skeleton of its own (`PendingNumbers`), and "Fewer numbers" beside Sort.
    role: "owner",
    path: "/reports/people?all=1",
    marker: 'data-slot="loading-people-report"',
    hold: "/rest/v1/rpc/report_people_v2",
    trace: {
      "the first person": {
        held: '[data-slot="loading-people-report"] [data-slot="person-row-skeleton"]',
        settled: '[data-slot="person-row"]',
      },
    },
  },
  {
    role: "owner",
    path: "/reports/stages",
    marker: 'data-slot="loading-stages-report"',
    // v3.3 Where work is stuck: one read; the first card (always Stuck now, with its rows or one
    // quiet line) sits where the skeleton's first card does.
    hold: "/rest/v1/rpc/report_work_stuck",
    trace: {
      "period control": {
        held: '[data-slot="report-period"]',
        settled: '[data-slot="report-period"]',
      },
      "first card": {
        held: '[data-slot="loading-stages-report"] [data-slot="stuck-card-skeleton"]',
        settled: '[data-slot="stages-report"] > :first-child',
      },
      // Stuck now's first line sits where the skeleton's one row does, both when nothing waits
      // (the quiet line, the card then exactly the skeleton's) and when something does (the
      // first row): the shared e2e database may hold either.
      "Stuck now's first line": {
        held: '[data-slot="loading-stages-report"] [data-slot="stuck-card-skeleton"] [data-slot="stuck-skeleton-row"]',
        settled:
          '[data-slot="stuck-now"] [data-slot="stuck-none"], [data-slot="stuck-now"] [data-slot="stuck-row"]',
      },
    },
  },
  // App speed (owner 23 Dec 2026): held by its one read. With no timings yet the page is one quiet
  // card, which takes the skeleton's place under the same header.
  {
    role: "owner",
    path: "/reports/speed",
    marker: 'data-slot="loading-app-speed"',
    hold: "/rest/v1/rpc/app_speed",
    fixture: "app speed",
    trace: {
      "the first screen": {
        held: '[data-slot="loading-app-speed"] li:first-child',
        settled: '[data-slot="speed-screens"] li:first-child',
      },
      "the third screen": {
        held: '[data-slot="loading-app-speed"] li:nth-child(3)',
        settled: '[data-slot="speed-screens"] li:nth-child(3)',
      },
    },
  },
  {
    role: "owner",
    path: "/reports/client-work",
    marker: 'data-slot="loading-client-work-report"',
    hold: "/rest/v1/rpc/report_client_board_v3",
    trace: {
      "period control": {
        held: '[data-slot="report-period"]',
        settled: '[data-slot="report-period"]',
      },
      // v3.9: By client's rows card (the column row on a laptop, then the client rows).
      "client rows": {
        held: '[data-slot="loading-client-work-report"] [data-slot="by-client-rows-skeleton"]',
        settled: '[data-slot="by-client-rows"], [data-slot="client-work-empty"]',
      },
    },
  },
  // v3.0 (owner 29 Nov 2026): By Admin opens on its own skeleton, the switches as the address asks.
  {
    role: "owner",
    path: "/reports/client-work?period=month&view=admin",
    marker: 'data-slot="loading-by-admin"',
    hold: "/rest/v1/rpc/report_client_board_v2",
    fixture: "client work",
    trace: {
      "team strip": {
        held: '[data-slot="loading-by-admin"] > div:nth-child(2) > p:first-child',
        settled: '[data-slot="team-strip"]',
      },
      // The jump list under the tiles and their compared line (locked drawing, page 3).
      "jump list": {
        held: '[data-slot="loading-admin-jump"]',
        settled: '[data-slot="admin-jump-list"]',
      },
      "view switch": {
        held: '[data-slot="client-work-view"]',
        settled: '[data-slot="client-work-view"]',
      },
      "period control": {
        held: '[data-slot="report-period"]',
        settled: '[data-slot="report-period"]',
      },
    },
  },
  // The calendar (6.4b, decision 25): it opens on the month (the phone's compact month, the
  // laptop's Month), so the skeleton traces the header row (the phone's arrows, month, Today and
  // Filters; the laptop's view control and pager), the month's last row of day boxes (so every row
  // above it has the page's height) and, on a phone, the handle under it; for a Crew member and
  // the Owner, held by the holidays read only this page makes.
  ...(["staff", "owner"] as const).map((role): LoadingScreen => ({
    role,
    path: "/calendar",
    marker: 'data-slot="loading-calendar"',
    hold: "/rest/v1/holidays",
    trace: {
      header: {
        held: '[data-slot="loading-calendar"] [data-slot="calendar-header"], [data-slot="loading-calendar"] [data-slot="calendar-controls"]',
        settled: '[data-slot="calendar-header"], [data-slot="calendar-controls"]',
      },
      "last week": {
        held: '[data-slot="loading-calendar"] [data-slot="calendar-month"] > div > ol:last-child',
        settled: '[data-slot="calendar-month"] > div > ol:last-child',
      },
      // The handle on a phone; from `md` up (no handle) the controls again.
      handle: {
        held: '[data-slot="loading-calendar"] [data-slot="calendar-handle"], [data-slot="loading-calendar"] [data-slot="calendar-controls"]',
        settled: '[data-slot="calendar-handle"], [data-slot="calendar-controls"]',
      },
    },
  })),
  // Reports → End of day (6.5): the list's first two rows (today, yesterday), held by the saved
  // rows' read;
  // a day's report: the date line, then the first section's heading (Attendance, or the quiet
  // line on a day with nothing), held by the live builder's call.
  // Reports → Exports (master export): the master card, its one read (export_state) held: the
  // action and the last export's line land where the trace drew them.
  {
    role: "owner",
    path: "/reports/exports",
    marker: 'data-slot="loading-everything-card"',
    hold: "/rest/v1/rpc/export_state",
    trace: {
      "the action": {
        held: '[data-slot="loading-everything-card"] > :nth-child(4)',
        settled: '[data-slot="everything-build"]',
      },
      "the last export's line": {
        held: '[data-slot="loading-everything-card"] > :nth-child(5)',
        settled: '[data-slot="everything-last"]',
      },
    },
  },
  {
    role: "owner",
    path: "/reports/end-of-day",
    marker: 'data-slot="loading-eod-list"',
    hold: "/rest/v1/eod_reports",
    // The pace card is drawn with its bars, which need a closed working day saved. The job that
    // saves them runs every five minutes, so on a database younger than that there was none.
    fixture: "saved day",
    trace: {
      "first row": {
        held: '[data-slot="loading-eod-list"] > li:nth-child(1)',
        settled: '[data-slot="eod-list"] > li:nth-child(1)',
      },
      // The second row's top is the first row's height: two lines, not one.
      "second row": {
        held: '[data-slot="loading-eod-list"] > li:nth-child(2)',
        settled: '[data-slot="eod-list"] > li:nth-child(2)',
      },
      // v3.13: the pace card and the month calendar (its first day, past the weekday row and blanks).
      "pace card": {
        held: '[data-slot="loading-eod-pace"]',
        settled: '[data-slot="eod-pace"]',
      },
      "the calendar": {
        held: '[data-slot="loading-eod-calendar"]',
        settled: '[data-slot="eod-calendar"]',
      },
    },
  },
  // Reports → Revenue (9.2, v2.1; v2.5 review M1): the month row, the category filter, the
  // month's figures, then the summary card's height (its "Mark all N billed" row, the usual
  // state: a line not billed yet) and the first section below it (its heading and first card:
  // "By client", or "Needs a look" when another spec's line needs one, which sits in the same
  // boxes), held by the page's one read (started only after its permission check). The fixture is
  // a priced retainer in "Extra work", shown alone through the filter; nothing in it is held,
  // advanced or closed (the On hold, Advances and Closed lines show only then: not drawn).
  {
    role: "owner",
    path: "/reports/revenue?category=additional_work",
    marker: 'data-slot="loading-revenue"',
    hold: "/rest/v1/rpc/revenue_month_read",
    fixture: "revenue",
    trace: {
      "month row": {
        held: '[data-slot="loading-revenue-month"]',
        settled: '[data-slot="revenue-month"]',
      },
      filter: {
        held: '[data-slot="loading-revenue-filter"]',
        settled: '[data-slot="revenue-filter"]',
      },
      "the month's figures": {
        held: '[data-slot="loading-revenue-summary"]',
        settled: '[data-slot="revenue-summary"]',
      },
      // The summary card's height: where the next box starts.
      "below the summary": {
        held: '[data-slot="loading-revenue-summary"] + *',
        settled: '[data-slot="revenue-summary"] + *',
      },
      "first section's heading": {
        held: '[data-slot="loading-revenue-summary"] + * > :first-child',
        settled: '[data-slot="revenue-summary"] + section > h2',
      },
      "first section's first card": {
        held: '[data-slot="loading-revenue-summary"] + * > :nth-child(2)',
        settled: '[data-slot="revenue-summary"] + section > :nth-child(2)',
      },
    },
  },
  // Revenue → a month's close screen (v3.5 U4): the month's line and its first section, held by
  // the page's one read (started only after its permission check). Last month, whatever its state:
  // every state starts with the same two boxes.
  {
    role: "owner",
    path: `/reports/close/${addISTDays(`${todayIST().slice(0, 8)}01`, -1).slice(0, 7)}`,
    marker: 'data-slot="loading-month-close"',
    hold: "/rest/v1/rpc/month_close_read",
    trace: {
      "month line": {
        held: '[data-slot="loading-month-close-month"]',
        settled: '[data-slot="month-close-month"]',
      },
      "first section": {
        held: '[data-slot="loading-month-close-section"]',
        settled: '[data-slot="month-close-section"]',
      },
    },
  },
  // v3.6: Revenue's last six months stream in at the page's end (the locked design), behind six rows
  // of their own, held by their one read: the heading, and the first and last rows.
  {
    role: "owner",
    path: "/reports/revenue",
    marker: 'data-slot="revenue-months-pending"',
    hold: "/rest/v1/rpc/revenue_months_summary",
    // Six months with revenue (v3.15 V1 folds ₹0 months), so the last row is a month's.
    fixture: "revenue months",
    trace: {
      "the months' heading": {
        held: '[data-slot="revenue-months-pending"] [data-slot="loading-revenue-months"] > :first-child',
        settled: '[data-slot="revenue-months"] > h2',
      },
      // v3.15 V1: the key's line under the heading, then the card.
      "the months' key": {
        held: '[data-slot="revenue-months-pending"] [data-slot="loading-revenue-months"] > :nth-child(2)',
        settled: '[data-slot="revenue-months-key"]',
      },
      "the first month": {
        held: '[data-slot="revenue-months-pending"] [data-slot="loading-revenue-months"] > :nth-child(3) > :first-child',
        settled: '[data-slot="revenue-month-row"]:first-child',
      },
      "the last month": {
        held: '[data-slot="revenue-months-pending"] [data-slot="loading-revenue-months"] > :nth-child(3) > :last-child',
        settled: '[data-slot="revenue-month-row"]:last-child',
      },
    },
  },
  // v3.6: the Month report opens on the team's month at a glance, then the rows; held by the
  // month's summary read (the whole page waits on it).
  {
    // The team card's quiet line: its unseen words wrapped earlier than the real ones at 412 px.
    role: "owner",
    path: "/reports/month",
    name: "/reports/month at 412 px",
    phoneWidth: 412,
    marker: 'data-slot="team-month-glance-loading"',
    hold: "/rest/v1/rpc/month_summary_v2",
    trace: {
      "the first person": {
        held: '[data-slot="loading-team-month-rows"] > :first-child',
        settled: '[data-slot="team-month-row"]:first-child',
      },
    },
  },
  {
    role: "owner",
    path: "/reports/month",
    marker: 'data-slot="team-month-glance-loading"',
    hold: "/rest/v1/rpc/month_summary_v2",
    trace: {
      "the team's month": {
        held: '[data-slot="team-month-glance-loading"]',
        settled: '[data-slot="team-month-glance"]',
      },
      // v3.12 (locked design): Expenses to pay beside it on a laptop, its people list a fixed four
      // rows; on a phone it follows By person and sizes to its content (owner, 10 Dec 2026).
      "expenses to pay": {
        held: '[data-slot="loading-month-expenses"]',
        settled: '[data-slot="month-expenses"]',
        laptopOnly: true,
      },
      "the first person": {
        held: '[data-slot="loading-team-month-rows"] > :first-child',
        settled: '[data-slot="team-month-row"]:first-child',
      },
      // The locked design (3 Dec, decluttered): each row's day strip, moved here from People
      // (under the name on a phone, its own column on a laptop).
      "the first person's strip": {
        held: '[data-slot="loading-team-month-rows"] > :first-child [data-slot="loading-team-month-strip"]',
        settled: '[data-slot="team-month-row"]:first-child [data-slot="team-month-strip"]',
      },
      "the second person": {
        held: '[data-slot="loading-team-month-rows"] > :nth-child(2)',
        settled: '[data-slot="team-month-row"]:nth-child(2)',
      },
    },
  },
  {
    role: "owner",
    path: `/reports/end-of-day/${todayIST()}`,
    marker: 'data-slot="loading-eod"',
    hold: "/rest/v1/rpc/eod_report_preview",
    trace: {
      "date line": {
        held: '[data-slot="loading-eod"] [data-slot="eod-date"]',
        settled: '[data-slot="eod-date"]',
      },
      // v3.1: the strip comes first (a quiet day has none: its line takes the place).
      "the strip": {
        held: '[data-slot="loading-eod-strip"]',
        settled: '[data-slot="eod-strip"], [data-slot="eod-quiet"]',
      },
    },
  },
  // Me: the freelancers the member coordinates are read only here (4C).
  {
    role: "owner",
    path: "/me",
    marker: 'aria-label="Loading Me"',
    hold: "/rest/v1/coordinated_freelancers",
    trace: ME,
  },
  {
    role: "admin",
    path: "/me",
    marker: 'aria-label="Loading Me"',
    hold: "/rest/v1/coordinated_freelancers",
    trace: ME_WITH_PAGES,
  },
  {
    role: "staff",
    path: "/me",
    marker: 'aria-label="Loading Me"',
    hold: "/rest/v1/coordinated_freelancers",
    trace: ME_WITH_PAGES,
  },
  // A task's page (4.4), held by its one read (v2.0 X3: `task_page()`): its skeleton streams
  // before the page decides; an unknown id ends on the
  // not-found screen, so there is nothing to trace, only the fit (the Owner's ⋯ placeholder, and
  // Staff's none).
  {
    role: "owner",
    path: "/tasks/00000000-0000-4000-8000-000000000000",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    trace: {},
  },
  {
    role: "staff",
    path: "/tasks/00000000-0000-4000-8000-000000000000",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    trace: {},
  },
  // The reworked task page (decisions 26–32): each view, held by the one read it waits for (v2.0
  // X3: `task_page()`, the task and its children), and traced; Chat is the inline view on a desktop and the full-height sheet on a phone.
  {
    role: "staff",
    path: "/tasks/:task",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    fixture: "task page",
    trace: TASK_WORK,
  },
  {
    role: "owner",
    path: "/tasks/:task",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    fixture: "task page",
    // The line on where the task stands names the Staff member and may take two lines on a phone.
    trace: TASK_GLANCE,
  },
  {
    role: "staff",
    path: "/tasks/:task",
    name: "/tasks/:task (takes no files)",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    fixture: "meeting page",
    trace: TASK_MEETING,
  },
  // No ?tab=activity entry since V5a: the task's history is the header's History sheet, opened
  // by a tap after the page has arrived (an old ?tab=activity lands on Work, traced above).
  {
    role: "staff",
    path: "/tasks/:task?tab=details",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    fixture: "task page",
    trace: {
      ...TASK_VIEWS,
      "first person": {
        held: '[data-slot="loading-task-person"]',
        settled: '[data-slot="task-person"]',
      },
    },
  },
  {
    role: "staff",
    path: "/tasks/:task?tab=chat",
    marker: 'aria-label="Loading the task"',
    hold: "/rest/v1/rpc/task_page",
    fixture: "task page",
    settle: async (page) => {
      await expect(
        page.locator('[data-slot="task-chat-sheet"], [data-slot="task-panel-chat"]').filter({
          visible: true,
        }),
      ).toBeVisible();
      await animationsSettled(page);
    },
    trace: {
      ...TASK_GLANCE,
      // v1.8 V5b E (deliberate): the feed's first row is its day line ("Today"), traced in a
      // phone's full-height view. The first message is no longer the point: the red "New" line sits
      // above it when something is unread (data, not layout). A laptop's right side is neutral:
      // whether anyone has written is not known yet.
      "first day line": {
        held: '[data-slot="loading-chat-day"]',
        settled: '[data-slot="task-chat-sheet"] [data-slot="chat-day"]',
        phoneOnly: true,
      },
      "the box to write in": TASK_WRITE,
    },
  },
  // The Tasks tab (4.5) per role: the Owner's and an Admin's "Needs you", Staff's first group
  // (their own task, not noted). An empty "Needs you" is one quiet line since PP-tasks-1, so the
  // Owner's and the Admin's runs give it something to decide: a Crew suggestion. The Owner's two
  // parts stand side by side only when there is an open task too.
  {
    role: "owner",
    path: "/tasks",
    marker: 'aria-label="Loading tasks"',
    hold: "/rest/v1/tasks",
    fixture: "suggestion and task",
    trace: TASKS_OWNER,
  },
  {
    role: "admin",
    path: "/tasks",
    marker: 'aria-label="Loading tasks"',
    hold: "/rest/v1/tasks",
    fixture: "suggestion",
    trace: TASKS_TEAM,
  },
  {
    role: "staff",
    path: "/tasks",
    marker: 'aria-label="Loading tasks"',
    hold: "/rest/v1/tasks",
    fixture: "staff task",
    trace: {
      "first heading": {
        held: '[data-slot="loading-tasks"] > section:first-child > :first-child',
        settled: '[data-slot="tasks-mine"] > section:first-child > h2',
      },
      "first row": {
        held: '[data-slot="loading-tasks"] > section:first-child > :nth-child(2)',
        settled: '[data-slot="tasks-mine"] > section:first-child > :nth-child(2)',
      },
    },
  },
  // The full list: its toolbar, then cards on a phone and the table from `md` up.
  {
    role: "owner",
    path: "/tasks/all",
    marker: 'data-slot="loading-all-tasks"',
    hold: "/rest/v1/tasks",
    fixture: "staff task",
    trace: ALL_TASKS,
  },
  {
    role: "staff",
    path: "/tasks/all",
    marker: 'data-slot="loading-all-tasks"',
    hold: "/rest/v1/tasks",
    fixture: "staff task",
    trace: ALL_TASKS,
  },
  // 4.6: Suggested tasks per role, Settings → Task types (the Owner's) and → Templates.
  {
    role: "owner",
    path: "/tasks/requests",
    marker: 'data-slot="loading-task-requests"',
    hold: "/rest/v1/task_requests",
    fixture: "suggestion",
    trace: REQUESTS,
  },
  {
    role: "admin",
    path: "/tasks/requests",
    marker: 'data-slot="loading-task-requests"',
    hold: "/rest/v1/task_requests",
    fixture: "suggestion",
    trace: REQUESTS,
  },
  {
    role: "staff",
    path: "/tasks/requests",
    marker: 'data-slot="loading-task-requests"',
    hold: "/rest/v1/task_requests",
    fixture: "suggestion",
    trace: REQUESTS,
  },
  {
    role: "owner",
    path: "/settings/task-types",
    marker: 'data-slot="loading-task-types"',
    hold: "/rest/v1/task_types",
    trace: {
      "first row": {
        held: '[data-slot="loading-task-types"] li',
        settled: '[data-slot="task-type"]',
      },
    },
  },
  {
    role: "owner",
    path: "/settings/templates",
    marker: 'data-slot="loading-templates"',
    // v2.0 X3: the five template lists are one read (`templates_library()`).
    hold: "/rest/v1/rpc/templates_library",
    fixture: "template",
    trace: {
      "first row": {
        // The one Templates page (6b.6 owner note): Stage presets come first (the seed has one).
        held: '[data-slot="loading-templates"] li',
        settled: '[data-slot="stage-preset"]',
      },
    },
  },
  {
    role: "admin",
    path: "/settings/templates",
    marker: 'data-slot="loading-templates"',
    // v2.0 X3: the five template lists are one read (`templates_library()`).
    hold: "/rest/v1/rpc/templates_library",
    fixture: "template",
    trace: {
      "first row": {
        // The one Templates page (6b.6 owner note): Stage presets come first (the seed has one).
        held: '[data-slot="loading-templates"] li',
        settled: '[data-slot="stage-preset"]',
      },
    },
  },
  // v4.0: Settings → Google Drive. The card is traced (its height follows the connection's
  // state, which drive-settings.spec.ts sets later in its own serial chain).
  {
    role: "owner",
    path: "/settings/drive",
    marker: 'data-slot="loading-drive"',
    hold: "/rest/v1/rpc/drive_status",
    trace: {
      "the card": {
        held: '[data-slot="loading-drive"]',
        settled: '[data-slot="drive-connection"]',
      },
    },
  },
  // Settings → Sign-in (v7.5): one card, held by the page's own read (the shell's is session_early).
  {
    role: "owner",
    path: "/settings/sign-in",
    marker: 'data-slot="loading-state"',
    hold: "/rest/v1/members",
    trace: {
      card: {
        held: '[data-slot="loading-state"] > :first-child',
        settled: '[data-slot="two-step"]',
      },
      button: {
        held: '[data-slot="loading-state"] div > [data-slot="skeleton"]:last-child',
        settled: '[data-slot="two-step-change"]',
      },
    },
  },
  // 5.4: Settings → Notifications. The Owner always has someone the seed cannot reach; an
  // Admin's list depends on other specs' tasks, so theirs is traced to the heading.
  {
    role: "owner",
    path: "/settings/notifications",
    marker: 'data-slot="loading-reachability"',
    hold: "/rest/v1/rpc/reachability_overview",
    trace: {
      "first heading": {
        held: '[data-slot="loading-reachability"] > div > :first-child',
        settled: '[data-slot="reachability"] > section:first-child > h2',
      },
      "first row": {
        held: '[data-slot="loading-reachability"] [data-slot="loading-row"]',
        settled: '[data-slot="reachability-row"]',
      },
    },
  },
  {
    role: "admin",
    path: "/settings/notifications",
    marker: 'data-slot="loading-reachability"',
    hold: "/rest/v1/rpc/reachability_overview",
    trace: {
      "first heading": {
        held: '[data-slot="loading-reachability"] > div > :first-child',
        settled: '[data-slot="reachability"] > section:first-child > h2',
      },
    },
  },
  // 5.1: Alerts, every role: the row of controls, the day heading, the rows.
  ...(["owner", "admin", "staff"] as const).map((role): LoadingScreen => ({
    role,
    path: "/notifications",
    marker: 'data-slot="loading-notifications"',
    hold: "/rest/v1/rpc/notifications_inbox_page",
    fixture: "notification",
    trace: ALERTS,
  })),
  // The client list and All deliverables (the calm Clients, owner 23 Dec 2026), for the Owner and an
  // Admin: the search with its filters, then the first row (All deliverables: under its heading). What
  // follows a list of any length is not traced.
  ...(["owner", "admin"] as const).flatMap((role): LoadingScreen[] => [
    {
      role,
      path: "/clients",
      marker: 'data-slot="loading-clients"',
      hold: "/rest/v1/rpc/client_work_counts",
      fixture: "client work",
      trace: {
        search: {
          held: '[data-slot="loading-clients"] [data-slot="loading-toolbar"]',
          settled: '[data-slot="data-toolbar"]',
        },
        "first client": {
          held: '[data-slot="loading-clients"] li',
          settled: '[data-slot="client-row"]',
        },
      },
    },
    {
      role,
      path: "/clients/items",
      marker: 'data-slot="loading-items"',
      hold: "/rest/v1/project_items",
      fixture: "client work",
      trace: {
        search: {
          held: '[data-slot="loading-items"] [data-slot="loading-toolbar"]',
          settled: '[data-slot="data-toolbar"]',
        },
        "first group": {
          held: '[data-slot="loading-items"] > div[aria-hidden] > :nth-child(2)',
          settled: '[data-slot="item-group"]',
        },
        "first deliverable": {
          held: '[data-slot="loading-items"] li',
          settled: '[data-slot="item-list-row"]',
        },
      },
    },
  ]),
  // X5+ M7: the v2.0 X3 folds' screens, each held at its one read. A client's Work (the calm Clients,
  // owner 23 Dec 2026), for the Owner and its Admin: the Owner's numbers card, the five deliverables
  // shown, the projects under them, then the contact and the last list (the Owner's ends with Revenue).
  ...(["owner", "admin"] as const).map((role): LoadingScreen => ({
    role,
    path: "/clients/:client",
    marker: 'data-slot="loading-client-work"',
    hold: "/rest/v1/rpc/client_overview",
    fixture: "client work",
    trace: {
      ...(role === "owner"
        ? {
            "the numbers": {
              held: '[data-slot="loading-client-numbers-card"]',
              settled: '[data-slot="client-deliverables"]',
            },
          }
        : {}),
      "first deliverable": {
        held: '[data-slot="loading-client-items"] li',
        settled: '[data-slot="client-deliverable"]',
      },
      projects: {
        held: '[data-slot="loading-client-projects"]',
        settled: '[data-slot="client-projects"]',
      },
      "first project": {
        held: '[data-slot="loading-client-projects"] li',
        settled: '[data-slot="client-project"]',
      },
      contact: {
        held: '[data-slot="loading-client-work"] > div > :nth-child(2) > :first-child li',
        settled: '[data-slot="contact-row"]',
      },
      "the last list's first line": {
        held: '[data-slot="loading-client-more"] > li:first-child',
        settled: '[data-slot="client-more"] > li:first-child',
      },
      "the last line": {
        held: '[data-slot="loading-client-more"] > li:last-child',
        settled: '[data-slot="client-more"] > li:last-child',
      },
    },
  })),
  // About: what is there to look up, each part with its Edit; the Owner's ends with his notes.
  ...(["owner", "admin"] as const).map((role): LoadingScreen => ({
    role,
    path: "/clients/:client/about",
    marker: 'data-slot="loading-client-about"',
    hold: "/rest/v1/rpc/client_overview",
    fixture: "client about",
    trace: {
      "first contact": {
        held: '[data-slot="loading-client-about"] > div > :first-child li',
        settled: '[data-slot="contact-row"]',
      },
      "what they asked for": {
        held: '[data-slot="loading-client-about"] > div > :first-child > :nth-child(2)',
        settled: '[data-slot="client-asked"]',
      },
      brand: {
        held: '[data-slot="loading-client-about"] > div > :nth-child(2) > :first-child',
        settled: '[data-slot="client-brand"]',
      },
      details: {
        held: '[data-slot="loading-client-about"] > div > :nth-child(2) > :nth-child(2)',
        settled: '[data-slot="client-details"]',
      },
      ...(role === "owner"
        ? {
            "your notes": {
              held: '[data-slot="loading-client-about"] > div > :nth-child(2) > :nth-child(3)',
              settled: '[data-slot="client-own-notes"]',
            },
          }
        : {}),
    },
  })),
  // A project's page, for both: the month tabs (or its one month), the heading, the first deliverable.
  ...(["owner", "admin"] as const).map((role): LoadingScreen => ({
    role,
    path: "/clients/:client/projects/:project",
    marker: 'data-slot="loading-project"',
    hold: "/rest/v1/rpc/project_page",
    fixture: "client work",
    trace: {
      "the month": {
        held: '[data-slot="loading-cycle-tabs"]',
        settled: '[data-slot="cycle-switcher"], [data-slot="cycle-single"]',
      },
      "the list's heading": {
        held: '[data-slot="loading-cycle-items"] > div',
        settled: 'section[aria-labelledby="cycle-items-title"] > div',
      },
      "first deliverable": {
        held: '[data-slot="loading-cycle-items"] li',
        settled: '[data-slot="item-row"]',
      },
    },
  })),
  // The Crew's leave (own comp leave in one read): the balance line, then the requests under it.
  {
    role: "staff",
    path: "/leave",
    marker: 'data-slot="loading-leave-balance"',
    hold: "/rest/v1/rpc/own_comp_leave",
    trace: {
      "balance strip": {
        held: '[data-slot="loading-leave-balance"]',
        settled: 'main [data-slot="leave-balance"]',
      },
      requests: {
        held: '[data-slot="loading-leave-balance"] + *',
        settled: 'main [data-slot="leave-balance"] + *',
      },
    },
  },
  // The calm Attendance and Claims (owner 23 Dec 2026), as an Admin who has a leave ahead, a note and a
  // claim: each list's name and its first row. The leave in its groups:
  {
    role: "admin",
    path: "/leave",
    marker: 'data-slot="loading-leave-balance"',
    hold: "/rest/v1/rpc/own_comp_leave",
    fixture: "own pages",
    trace: {
      "first group": {
        held: '[data-slot="loading-plain-group"]',
        settled: 'main [data-slot="leave-ahead"]',
      },
      "first request": {
        held: FIRST_PLAIN_ROW,
        settled: 'main [data-slot="leave-row"]',
      },
    },
  },
  // the month switcher, then a line a day (their day is started by `auth.setup.ts`):
  {
    role: "admin",
    path: "/leave/attendance",
    marker: 'data-slot="loading-leave-pager"',
    hold: "/rest/v1/rpc/working_day_rule",
    trace: {
      "month switcher": {
        held: '[data-slot="loading-leave-pager"]',
        settled: 'main [data-slot="leave-pager"]',
      },
      "first day": {
        held: FIRST_PLAIN_ROW,
        settled: 'main [data-slot="own-day"]',
      },
    },
  },
  // the comp leave line, the notes under their name and Add note:
  {
    role: "admin",
    path: "/leave/extra-work",
    marker: 'data-slot="loading-comp-leave-card"',
    hold: "/rest/v1/extra_work_notes",
    fixture: "own pages",
    trace: {
      "comp leave": {
        held: '[data-slot="loading-comp-leave-card"]',
        settled: 'main [data-slot="comp-leave-card"]',
      },
      "the notes' name": {
        held: '[data-slot="loading-plain-group"]',
        settled: 'main [data-slot="extra-work"]',
      },
      "first note": {
        held: FIRST_PLAIN_ROW,
        settled: 'main [data-slot="extra-work-note"]',
      },
    },
  },
  // and the claims by where they stand, Add expense beside the first group's name.
  {
    role: "admin",
    path: "/leave/expenses",
    marker: 'data-slot="loading-own-claims"',
    hold: "/rest/v1/expense_claims",
    fixture: "own pages",
    trace: {
      "first group": {
        held: '[data-slot="loading-plain-group"]',
        settled: "main section",
      },
      "first claim": {
        held: FIRST_PLAIN_ROW,
        settled: 'main [data-slot="expense-claim"]',
      },
    },
  },
  // An Admin's Approvals: the one group, the tasks they check (4.5).
  {
    role: "admin",
    path: "/approvals",
    marker: 'data-slot="loading-approvals"',
    hold: "/rest/v1/tasks",
    fixture: "task to check",
    trace: {
      "group heading": {
        held: '[data-slot="loading-approval-group"] > :first-child',
        settled: '[data-slot="approval-group"] > :first-child',
      },
      "first row": {
        held: '[data-slot="loading-approval-group"] li',
        settled: '[data-slot="approval-row"]',
      },
    },
  },
  // The Owner's (22 Dec 2026): its first group's heading and first one-line row, whichever kind leads
  // (what other specs left waiting, or the task made here).
  {
    role: "owner",
    path: "/approvals",
    marker: 'data-slot="loading-approvals"',
    hold: "/rest/v1/tasks",
    fixture: "task to check",
    trace: {
      "first heading": {
        held: '[data-slot="loading-approval-group"] > :first-child',
        settled: '[data-slot="approval-group"] > :first-child',
      },
      "first row": {
        held: '[data-slot="loading-approval-group"] li',
        settled: '[data-slot="approval-row"]',
      },
    },
  },
];

/** What a screen's own data is named by: two screens at one path (`name`) never share it. */
function prefixOf(info: TestInfo, screen: LoadingScreen, rail = false): string {
  return `Held ${info.project.name}${rail ? " rail" : ""} ${screen.role} ${screen.name ?? screen.path} `;
}

/**
 * A short, unique task title for a task page fixture ("Ta" + a hash of the prefix): the page's
 * title bar is traced, and a long title would wrap on a phone.
 */
function shortTag(prefix: string): string {
  let hash = 0;
  for (const char of prefix) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ` ${hash.toString(36)}`;
}

/** Makes what the settled page needs; resolves with its removal (and the task, if any). */
async function makeFixture(
  prefix: string,
  fixture: Fixture,
  role: SessionRole,
): Promise<{ remove: () => Promise<void>; task?: string; client?: string; project?: string }> {
  const { owner, admin, staff } = USERS;
  if (fixture === "notification") {
    const [member] = await serviceSelect<{ id: string; org_id: string }>(
      `members?email=eq.${encodeURIComponent(USERS[role].email)}&select=id,org_id`,
    );
    const row = await serviceInsert<{ id: string }>("notifications", {
      org_id: member?.org_id,
      recipient_id: member?.id,
      kind: "leave_decided",
      title: `${prefix}alert`,
      body: "Open your requests.",
      link: "/leave",
    });
    return { remove: () => serviceDelete(`notifications?id=eq.${row.id}`) };
  }
  if (fixture === "own pages") {
    // One row for that member on the screen at hand, decided already, so nothing of theirs waits for the
    // Owner on the screens other specs read.
    // (The Owner reads them on the Admin's page: he has none of his own.)
    const [id, ownerId] = await Promise.all([
      memberIdOf(USERS[role === "owner" ? "admin" : role].email),
      memberIdOf(owner.email),
    ]);
    const at = systemClock().toISOString();
    const decided = { member_id: id, decided_by: ownerId, decided_at: at };
    const make = async (table: string, row: Record<string, unknown>) => {
      const made = await serviceInsert<{ id: string }>(table, { ...row, ...decided });
      return { remove: () => serviceDelete(`${table}?id=eq.${made.id}`) };
    };
    if (prefix.includes("/leave/extra-work")) {
      // The widths run side by side as one person, and a day takes one note of a kind.
      const width = ["desktop", "mobile", "mobile-lg"].findIndex((name) =>
        prefix.includes(` ${name} `),
      );
      return make("extra_work_notes", {
        work_date: addISTDays(todayIST(), -width),
        kind: prefix.includes(" rail ") ? "day_off" : "overtime",
        note: `${prefix}note`,
        state: "reviewed",
        decision: "no_comp_leave",
      });
    }
    if (prefix.includes("/leave/expenses")) {
      const [category] = await serviceSelect<{ id: string }>(
        "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
      );
      return make("expense_claims", {
        expense_date: todayIST(),
        amount: 80,
        category_id: category?.id,
        note: `${prefix}claim`,
        state: "paid",
        paid_on: todayIST(),
        paid_by: ownerId,
        paid_at: at,
      });
    }
    return make("leave_requests", {
      type: "leave",
      start_date: addISTDays(todayIST(), 200),
      end_date: addISTDays(todayIST(), 200),
      state: "approved",
      source: "form",
    });
  }
  if (fixture === "app speed") {
    await seedAppSpeed();
    return { remove: () => Promise.resolve() };
  }
  if (fixture === "saved day") {
    // One closed working day, as the job writes it. Older than the seven days the job fills, and a
    // day no other spec writes (`eod-report.spec.ts` starts at 20 back), inside the card's reach.
    const date = addISTDays(todayIST(), -14);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const remove = () => serviceDelete(`eod_reports?report_date=eq.${date}`);
    await remove();
    await serviceInsert("eod_reports", {
      org_id: org?.id,
      report_date: date,
      data: {
        date,
        version: 2,
        day_off: { holiday: null, weekly_off: false },
        strip: { deliverables_done: 3, tasks_completed: 6, overdue_now: 2, wait_for_you: 1 },
      },
      generated_at: istInstant(addISTDays(date, 1), "05:00"),
    });
    return { remove };
  }
  if (fixture === "suggestion") {
    await rpcAs(staff.email, staff.password, "task_request_create", { title: `${prefix}reel` });
    return { remove: () => removeRequestsTitled(prefix) };
  }
  if (fixture === "suggestion and task") {
    const suggestion = await makeFixture(prefix, "suggestion", role);
    const task = await makeFixture(prefix, "staff task", role);
    return {
      remove: async () => {
        await suggestion.remove();
        await task.remove();
      },
      ...(task.task ? { task: task.task } : {}),
    };
  }
  if (fixture === "client about") {
    // The Admin's active client with everything About draws (the outline's two contacts, what they
    // asked for with a note, a brand of three colours, a font and a tone, two details, the Owner's
    // notes): short words, so each stays the line the outline draws.
    const tag = shortTag(prefix);
    const name = `Ca${tag}`;
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(admin.email),
      requirements: "Four reels a month.",
      notes: "Prefers mornings.",
      website: "https://example.com",
      city: "Udupi",
    });
    await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
    for (const person of ["Asha", "Ravi"]) {
      await serviceInsert("client_contacts", {
        client_id: client.id,
        name: `${person}${tag}`,
        phone: "+91 98450 00000",
      });
    }
    // Its row is made with the client.
    await serviceUpdate(`client_brand?client_id=eq.${client.id}`, {
      colors: [
        { name: "Ink", hex: "#111111" },
        { name: "Red", hex: "#E11D48" },
        { name: "Sand", hex: "#E7D8B1" },
      ],
      fonts: [{ family: "Inter", usage: "headings" }],
      tone_of_voice: "Warm and brief.",
    });
    const saved = await serviceRest("client_private?on_conflict=client_id", {
      method: "POST",
      headers: { "content-type": "application/json", prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ client_id: client.id, owner_notes: "Pays on time." }),
    });
    expect(saved.ok, "the Owner's note is seeded").toBe(true);
    return { remove: () => removeClientFixture(name), client: client.id };
  }
  if (fixture === "client work") {
    // The Admin's active client with a primary contact and two projects (Work's outline draws two),
    // with five deliverables between them (it draws five: `WORK_ROWS_SHOWN`). Short names, so each
    // row's lines stay one line at 375 px, as the skeleton traces them (the task page's title does
    // the same).
    const tag = shortTag(prefix);
    const name = `Cw${tag}`;
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(admin.email),
    });
    await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
    // What they do and a phone, as most clients' primary contact has (the outline draws a quiet
    // line under the name, and Call).
    await serviceInsert("client_contacts", {
      client_id: client.id,
      name: `Asha${tag}`,
      designation: "Marketing",
      phone: "+91 98450 00000",
      is_primary: true,
    });
    const projects: string[] = [];
    for (const label of ["a", "b"]) {
      projects.push(
        await rpcAs<string>(admin.email, admin.password, "project_create", {
          client_id: client.id,
          name: `Reels ${label}${tag}`,
          recurrence: "monthly",
          stages: ["Shoot", "Edit"],
          items: [1, 2, ...(label === "a" ? [3] : [])].map((n) => `Reel ${label}${n}${tag}`),
        }),
      );
    }
    // Dated, as the outline's rows are: a name and its day.
    await serviceUpdate(`project_items?project_id=in.(${projects.join(",")})`, {
      planned_date: todayIST(),
    });
    // Planned for today, so the Owner's reports count them (v3.0 By Admin, the client summary).
    for (const project of projects) {
      await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: todayIST() });
    }
    return {
      remove: () => removeClientFixture(name),
      client: client.id,
      ...(projects[0] ? { project: projects[0] } : {}),
    };
  }
  if (fixture === "revenue months") {
    const name = `Rm${shortTag(prefix)}`;
    await revenueMonthsClient(name);
    return { remove: () => removeClientFixture(name) };
  }
  if (fixture === "revenue") {
    // One priced retainer in "Extra work": its line is not billed yet, so the summary card
    // has its "Mark all" row, and no "Needs a look" of its own.
    const name = `Rv${shortTag(prefix)}`;
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(admin.email),
    });
    await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
    const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
      client_id: client.id,
      name: `Reels${shortTag(prefix)}`,
      recurrence: "monthly",
      stages: ["Edit"],
      items: ["Reel 1"],
    });
    await rpcAs(owner.email, owner.password, "billing_set_project", {
      project_id: project,
      amount: 30000,
      set_amount: true,
      category: "additional_work",
    });
    return { remove: () => removeClientFixture(name), client: client.id, project };
  }
  if (fixture === "template") {
    await insertAs(owner.email, owner.password, "task_templates", {
      name: `${prefix}template`,
      task_type_id: await taskTypeId("Normal"),
    });
    return { remove: () => removeTemplatesNamed(prefix) };
  }
  // A task whose type takes no files (owner's walk 18 Dec, B4): its Brief takes the skeleton's
  // first block, nothing above it moving.
  if (fixture === "meeting page") {
    const title = `${prefix.slice(0, 2)}${shortTag(prefix)}m`;
    const meeting = await rpcAs<string>(owner.email, owner.password, "task_create", {
      title,
      description: "Agenda: the reel's music.",
      task_type_id: await noFilesType(),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [await memberIdOf(staff.email)],
      primary_owner_id: await memberIdOf(staff.email),
      approving_admin_id: null,
    });
    return { remove: () => removeTasksTitled(title), task: meeting };
  }
  if (fixture === "task page") await studioDriveConnected();
  const staffId = await memberIdOf(staff.email);
  const id = await rpcAs<string>(owner.email, owner.password, "task_create", {
    // The task page traces its title bar: a title that fits one line on a phone.
    title: fixture === "task page" ? `${prefix.slice(0, 2)}${shortTag(prefix)}` : `${prefix}task`,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: fixture === "task to check" ? await memberIdOf(admin.email) : null,
    ...(fixture === "task page" ? { stages: ["Rough cut", "Colour grade"] } : {}),
  });
  // Handed in: it waits for the Admin's check; for the Owner's screen, checked: it waits for them.
  if (fixture === "task to check") {
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: id });
    if (role === "owner") {
      await rpcAs(admin.email, admin.password, "task_review", {
        task_id: id,
        decision: "approved",
      });
    }
  }
  // The task page's Chat: the Owner's comment and the Staff member's reply.
  if (fixture === "task page") {
    await insertAs(owner.email, owner.password, "task_comments", {
      task_id: id,
      body: "Please use the drone shots too.",
    });
    await insertAs(staff.email, staff.password, "task_comments", {
      task_id: id,
      body: "Will do.",
    });
  }
  return {
    remove: () =>
      removeTasksTitled(
        fixture === "task page" ? `${prefix.slice(0, 2)}${shortTag(prefix)}` : prefix,
      ),
    task: id,
  };
}

/**
 * The app's typeface is in, so text wraps as it will stay. Before it a line stands in the fallback
 * font, which is narrower or wider: a loading screen measured then had one line where the page had
 * two (`/today/people` at 430 px, 20 px off; found by the Tasks builder, 23 Dec 2026).
 */
async function typefaceIn(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Each point's top (document coordinates) on its first visible match, or null. */
async function topsOf(page: Page, selectors: Record<string, string>) {
  await typefaceIn(page);
  return page.evaluate((points) => {
    const tops: Record<string, number | null> = {};
    for (const [name, selector] of Object.entries(points)) {
      const element = [...document.querySelectorAll<HTMLElement>(selector)].find((candidate) => {
        const box = candidate.getBoundingClientRect();
        return box.height > 0 && candidate.checkVisibility();
      });
      tops[name] = element ? element.getBoundingClientRect().top + window.scrollY : null;
    }
    return tops;
  }, selectors);
}

function pick(
  trace: Readonly<Record<string, Point>>,
  side: "held" | "settled",
): Record<string, string> {
  return Object.fromEntries(Object.entries(trace).map(([name, point]) => [name, point[side]]));
}

/** The points traced at this width: a phone leaves out the `laptopOnly` ones, a laptop the other. */
function tracedAt(trace: Readonly<Record<string, Point>>, phone: boolean): Record<string, Point> {
  return Object.fromEntries(
    Object.entries(trace).filter(([, point]) => !(phone ? point.laptopOnly : point.phoneOnly)),
  );
}

/** Every traced point that moved past `TRACE_TOLERANCE` (or is missing on either side). */
function movesOf(
  trace: Readonly<Record<string, Point>>,
  skeleton: Record<string, number | null>,
  settled: Record<string, number | null>,
): string[] {
  return Object.keys(trace).flatMap((name) => {
    const from = skeleton[name];
    const to = settled[name];
    if (from === null || from === undefined) return [`${name}: not in the skeleton`];
    if (to === null || to === undefined) return [`${name}: not on the page`];
    return Math.abs(to - from) > TRACE_TOLERANCE
      ? [`${name}: ${from.toFixed(1)} → ${to.toFixed(1)}`]
      : [];
  });
}

for (const role of ["owner", "admin", "staff"] as const) {
  test.describe(`${role}: loading screens, held`, () => {
    test.use({ storageState: storageStateFor(role) });

    // The laptop sidebar's two widths (owner 20 Dec 2026): every skeleton traces its screen
    // beside the full sidebar and beside the icon-only rail (the device's cookie).
    for (const sidebar of ["full", "rail"] as const)
      for (const screen of LOADING_SCREENS.filter((entry) => entry.role === role)) {
        const title = `${screen.name ?? screen.path}${sidebar === "rail" ? " (sidebar rail)" : ""}`;
        test(`${title}: fits at large text and traces its screen`, async ({
          page,
          baseURL,
        }, info) => {
          const user = USERS[role];
          const phone = (page.viewportSize()?.width ?? 1280) < 768;
          test.skip(sidebar === "rail" && phone, "a phone has no sidebar");
          if (screen.phoneWidth) {
            test.skip(!phone, "a phone's width");
            const height = page.viewportSize()!.height;
            await page.setViewportSize({ width: screen.phoneWidth, height });
          }
          if (sidebar === "rail") {
            await page
              .context()
              .addCookies([
                { name: SIDEBAR_COOKIE, value: "rail", url: baseURL ?? "http://localhost" },
              ]);
          }
          const prefix = prefixOf(info, screen, sidebar === "rail");
          if (screen.path === "/today" && role === "admin") {
            // The strip reads the overtime note only while End day is its action: the seeded
            // Admin's day is started by `auth.setup.ts` and never ended by a spec.
            const [day] = await rpcAs<{ started_at: string | null; ended_at: string | null }[]>(
              user.email,
              user.password,
              "attendance_own_today",
              {},
            );
            expect(day?.started_at, "the seeded Admin's day is started (auth.setup)").toBeTruthy();
            expect(day?.ended_at, "and not ended").toBeNull();
          }
          const made = screen.fixture ? await makeFixture(prefix, screen.fixture, role) : null;
          const remove = made?.remove;
          const path = screen.path
            .replace(":task", made?.task ?? ":task")
            .replace(":client", made?.client ?? ":client")
            .replace(":project", made?.project ?? ":project");
          const session = await ownSession(page, user.email, user.password);
          const held = await holdReads(screen.hold, session);
          try {
            await page.goto(path, { waitUntil: "commit" });
            const loading = page.locator(`[${screen.marker}]`);
            await expect(loading).toBeVisible();
            await expect
              .poll(() => held.caught(), { message: `the page's ${screen.hold} read is held` })
              .toBe(true);
            // `expectSettled` knows it for a loading screen.
            await expect(page.locator(STILL_LOADING)).not.toHaveCount(0);
            await screen.beforeMeasure?.(page);
            const trace = tracedAt(screen.trace, phone);
            const skeleton = await topsOf(page, pick(trace, "held"));
            if (phone) {
              for (const scale of [100, 130, 200]) {
                await page.evaluate((percent) => {
                  document.documentElement.style.fontSize = `${percent}%`;
                }, scale);
                await expectNoHorizontalScroll(page);
              }
              await page.evaluate(() => {
                document.documentElement.style.fontSize = "";
              });
            }

            held.release();
            await expect(loading).toHaveCount(0);
            if (Object.keys(screen.trace).length === 0) return;
            await expectSettled(page);
            // What the page settles to, hydrated: a control may still take its final size then.
            await hydrated(page);
            await screen.settle?.(page);
            const settled = await topsOf(page, pick(trace, "settled"));
            expect(
              movesOf(trace, skeleton, settled),
              "nothing moves when the data arrives",
            ).toEqual([]);
          } finally {
            held.release();
            await remove?.();
          }
        });
      }
  });
}

/**
 * Screens that read nothing of their own (Settings: its sections are the role's and its header is
 * copy; the guide: the role's content): no read of the page can be held at the proxy, so the
 * loading screen is held at the navigation instead. The router has the screen's loading-boundary
 * prefetch, as it has from the shell's own prefetch, and the request for the page itself is held:
 * the loading screen is up, nothing races, and the same checks run as for every screen above (it
 * fits at large text on a phone, and every point it traces is within `TRACE_TOLERANCE` of the
 * settled page's).
 */
type HeldAtNavigation = {
  role: SessionRole;
  /**
   * Where the move starts: a screen under no other loading boundary of the path (the guide's is
   * reached from Me, whose own loading screen would otherwise stand in front of it).
   */
  from: string;
  path: string;
  marker: string;
  trace: Readonly<Record<string, Point>>;
};

/**
 * Settings: the first and the last section (each card's description wraps to the page's lines
 * from `md` up), the Help group under them, and its row's second line.
 */
const SETTINGS: Record<string, Point> = {
  "first section": {
    held: '[data-slot="loading-settings"] > div > section:first-child li:first-child',
    settled: '[data-slot="settings-list"] > section:first-child li:first-child',
  },
  "last section": {
    held: '[data-slot="loading-settings"] > div > section:nth-last-child(2) li:last-child',
    settled: '[data-slot="settings-list"] > section:nth-last-child(2) li:last-child',
  },
  // PP-settings-2: Help is a group of its own, the last, beside the lists on a laptop (owner 23 Dec 2026).
  "help and troubleshooting": {
    held: '[data-slot="loading-settings"] > div > section:last-child ul',
    settled: '[data-slot="settings-help"]',
  },
  "its second line": {
    held: '[data-slot="loading-settings"] > div > section:last-child li > div > span > :nth-child(2)',
    settled: '[data-slot="settings-guide-link"] > span > :nth-child(2)',
  },
};

/** The guide: the search under the role line, then the role's first and third sections. */
const GUIDE: Record<string, Point> = {
  search: {
    held: '[data-slot="guide-loading"] > :first-child',
    settled: '[data-slot="guide"] > :first-child',
  },
  "first section": {
    held: '[data-slot="guide-loading"] > :nth-child(2)',
    settled: '[data-slot="guide"] > section:nth-of-type(1)',
  },
  "third section": {
    held: '[data-slot="guide-loading"] > :nth-child(4)',
    settled: '[data-slot="guide"] > section:nth-of-type(3)',
  },
};

/** Me → Your information (v7.5): the five closed lines, their own words drawn unseen. */
const PRIVACY: Record<string, Point> = {
  "first line": {
    held: '[data-slot="privacy-notice-loading"] > details:nth-of-type(1)',
    settled: '[data-slot="privacy-notice"] > details:nth-of-type(1)',
  },
  "last line": {
    held: '[data-slot="privacy-notice-loading"] > details:last-of-type',
    settled: '[data-slot="privacy-notice"] > details:last-of-type',
  },
};

const HELD_AT_NAVIGATION: readonly HeldAtNavigation[] = [
  ...(["owner", "admin"] as const).map((role) => ({
    role,
    from: "/notifications",
    path: "/settings",
    marker: 'data-slot="loading-settings"',
    trace: SETTINGS,
  })),
  ...(["owner", "admin", "staff"] as const).map((role) => ({
    role,
    from: "/me",
    path: "/me/guide",
    marker: 'data-slot="guide-loading"',
    trace: GUIDE,
  })),
  ...(["owner", "admin", "staff"] as const).map((role) => ({
    role,
    from: "/me",
    path: "/me/privacy",
    marker: 'data-slot="privacy-loading"',
    trace: PRIVACY,
  })),
];

type RouterWindow = {
  next: { router: { prefetch: (href: string) => void; push: (href: string) => void } };
};

for (const role of ["owner", "admin", "staff"] as const) {
  test.describe(`${role}: loading screens, held at their navigation`, () => {
    test.use({ storageState: storageStateFor(role) });
    // No Realtime here (as `view-scroll.spec`'s view switch): a notification for the shared
    // member from another worker re-reads the screen in place (`live-updates.tsx`), and that
    // refresh empties the router's prefetches, so the push lands on the parent's loading screen
    // ("Loading Me"), not the one this traces (3 workers locally, X5 2026-11-11).
    test.beforeEach(async ({ page }) => {
      await page.routeWebSocket(/\/realtime\/v1\/websocket/, () => {});
    });

    for (const screen of HELD_AT_NAVIGATION.filter((entry) => entry.role === role)) {
      test(`${screen.path}: fits at large text and traces its screen`, async ({ page }) => {
        const phone = (page.viewportSize()?.width ?? 1280) < 768;
        // The screen's loading-boundary prefetch (not the route tree's), once the router is done
        // with it: a response's headers arrive before the router has read the skeleton, and the
        // router cancels the rest of the answer once it reaches the boundary (so it ends as
        // finished or as failed, either way read up to the skeleton).
        let prefetched = false;
        const done = (request: Request) => {
          const headers = request.headers();
          if (
            new URL(request.url()).pathname === screen.path &&
            headers["rsc"] === "1" &&
            headers["next-router-prefetch"] === "1" &&
            !headers["next-router-segment-prefetch"]
          )
            void request.response().then((response) => {
              if (response?.ok()) prefetched = true;
            });
        };
        page.on("requestfinished", done);
        page.on("requestfailed", done);
        const held = await holdNextRefresh(page, screen.path);
        try {
          await page.goto(screen.from);
          await expectSettled(page);
          await hydrated(page);
          await page.evaluate(
            (path) => (window as unknown as RouterWindow).next.router.prefetch(path),
            screen.path,
          );
          await expect
            .poll(() => prefetched, { message: `the router has ${screen.path}'s loading screen` })
            .toBe(true);
          await page.evaluate(
            (path) => (window as unknown as RouterWindow).next.router.push(path),
            screen.path,
          );
          const loading = page.locator(`[${screen.marker}]`);
          await expect(loading).toBeVisible();
          await held.held;
          // `expectSettled` knows it for a loading screen.
          await expect(page.locator(STILL_LOADING)).not.toHaveCount(0);
          const trace = tracedAt(screen.trace, phone);
          const skeleton = await topsOf(page, pick(trace, "held"));
          if (phone) {
            for (const scale of [100, 130, 200]) {
              await page.evaluate((percent) => {
                document.documentElement.style.fontSize = `${percent}%`;
              }, scale);
              await expectNoHorizontalScroll(page);
            }
            await page.evaluate(() => {
              document.documentElement.style.fontSize = "";
            });
          }

          held.release();
          await expect(loading).toHaveCount(0);
          await expectSettled(page);
          await hydrated(page);
          const settled = await topsOf(page, pick(screen.trace, "settled"));
          expect(
            movesOf(screen.trace, skeleton, settled),
            "nothing moves when the page arrives",
          ).toEqual([]);
        } finally {
          held.release();
        }
      });
    }
  });
}

/**
 * "This week" as the laptop's right column (major change 1, FINAL 8, PP-crew-7; owner 23 Oct,
 * #89 comment 6370526089): from an **896 px content width** (the owner asked for 1024 px; a 1280 px laptop’s content is about 960 px wide), so a 1280 px laptop shows it, at no
 * more than 30% of the width. Held at 1280 and 1440 px, the skeleton's column (`ThisWeekSkeleton`)
 * is where the page's is, on Today (the Owner) and My Day (Crew): the same left edge, width and top,
 * and its first day and first row at the page's. (My tasks' week says only what its list doesn't, so
 * its loading screen draws one quiet line: `tasks-calm.spec.ts`, owner 22 Dec 2026.) **On Today the column
 * starts with Team today** (v6.5), whose lines are as many as the people booked right now (22 Dec
 * 2026): its own heading and first line are traced where they are, This week by its gap under that
 * card, and its day and row from its own top. On a phone My tasks shows no column at all (as live); My
 * Day's and Today's sit under the rest (their own specs).
 */
const WEEK_COLUMN: Record<string, Point> = {
  column: { held: '[data-slot="day-week"]', settled: '[data-slot="day-week"]' },
  week: {
    held: '[data-slot="loading-this-week"]',
    settled: 'section:has(> [data-slot="week-blocks"])',
  },
  "first day": {
    held: '[data-slot="loading-this-week"] ul > li:first-child',
    settled: '[data-slot="week-blocks"] > ul > li:first-child',
  },
  "first row": {
    held: '[data-slot="loading-this-week"] ul > li:first-child > :nth-child(2)',
    settled: '[data-slot="week-blocks"] > ul > li:first-child [data-slot="week-row"]',
  },
};

/** Team today at the top of the Owner's column. */
const TEAM_CARD: Record<string, Point> = {
  "team today": {
    held: '[data-slot="loading-team-today"]',
    settled: 'section[data-slot="team-today"]',
  },
  "team today's first line": {
    held: '[data-slot="loading-team-today"] > :last-child > :first-child',
    settled: '[data-slot="team-today"] [data-slot="team-today-line"]',
  },
};

const WEEK_SCREENS = [
  {
    role: "owner",
    path: "/today",
    marker: 'data-slot="loading-today"',
    hold: "/rest/v1/rpc/deliverables_behind",
    underTeamToday: true,
  },
  {
    role: "staff",
    path: "/my-day",
    marker: 'data-slot="loading-my-day"',
    // v2.0 X3: the week's holidays, events, own leave and freelancers are one read (`own_week()`).
    hold: "/rest/v1/rpc/own_week",
  },
] as const;

/** Each point's box (document coordinates) on its first visible match, or null. */
async function boxesOf(page: Page, selectors: Record<string, string>) {
  await typefaceIn(page);
  return page.evaluate((points) => {
    type Box = { x: number; y: number; width: number; height: number };
    const boxes: Record<string, Box | null> = {};
    for (const [name, selector] of Object.entries(points)) {
      const element = [...document.querySelectorAll<HTMLElement>(selector)].find((candidate) => {
        const box = candidate.getBoundingClientRect();
        return box.height > 0 && candidate.checkVisibility();
      });
      const box = element?.getBoundingClientRect();
      boxes[name] = box
        ? { x: box.left, y: box.top + window.scrollY, width: box.width, height: box.height }
        : null;
    }
    return boxes;
  }, selectors);
}

for (const width of [1280, 1440] as const) {
  test.describe(`This week's column at ${width} px, held`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const screen of WEEK_SCREENS) {
      test.describe(screen.role, () => {
        test.use({ storageState: storageStateFor(screen.role) });

        test(`${screen.path}: the right column, at most 30%, traced by its skeleton`, async ({
          page,
        }, info) => {
          test.skip(info.project.name !== "desktop", "a laptop's column");
          const user = USERS[screen.role];
          // A deadline of the Crew member's in three days: a row in every reader's week.
          const prefix = `Week ${width} ${screen.role} ${screen.path} `;
          const made = await makeFixture(prefix, "staff task", screen.role);
          // Noted: My Day's week leaves out what its list says ("Not noted"; owner 22 Dec 2026).
          await rpcAs(USERS.staff.email, USERS.staff.password, "task_acknowledge", {
            task_id: made.task,
          });
          const session = await ownSession(page, user.email, user.password);
          const held = await holdReads(screen.hold, session);
          try {
            await page.goto(screen.path, { waitUntil: "commit" });
            const loading = page.locator(`[${screen.marker}]`);
            await expect(loading).toBeVisible();
            await expect.poll(() => held.caught()).toBe(true);
            const underTeam = "underTeamToday" in screen;
            const trace = underTeam ? { ...WEEK_COLUMN, ...TEAM_CARD } : WEEK_COLUMN;
            // Under Team today the week is measured from that card's end, its parts from its own top.
            const placed = async (side: "held" | "settled") => {
              const boxes = await boxesOf(page, pick(trace, side));
              const { week, "team today": team } = boxes;
              if (underTeam && week && team) {
                for (const name of ["first day", "first row"]) {
                  const box = boxes[name];
                  if (box) box.y -= week.y;
                }
                week.y -= team.y + team.height;
              }
              return boxes;
            };
            const skeleton = await placed("held");
            held.release();
            await expect(loading).toHaveCount(0);
            await expectSettled(page);
            await hydrated(page);
            await expect(page.locator('[data-slot="week-day"]').first()).toBeVisible();
            const settled = await placed("settled");
            const moves = Object.keys(trace).flatMap((name) => {
              const from = skeleton[name];
              const to = settled[name];
              if (!from) return [`${name}: not in the skeleton`];
              if (!to) return [`${name}: not on the page`];
              return (["x", "y", "width"] as const).flatMap((side) =>
                Math.abs(to[side] - from[side]) > TRACE_TOLERANCE
                  ? [`${name} ${side}: ${from[side].toFixed(1)} → ${to[side].toFixed(1)}`]
                  : [],
              );
            });
            expect(moves, "nothing moves when the data arrives").toEqual([]);

            // Beside the main column, at its top, and no wider than 30% of the content.
            const columns = await page.locator('[data-slot="day-columns"]').boundingBox();
            const main = await page
              .locator('[data-slot="day-columns"] > div > :first-child')
              .boundingBox();
            const week = await page.locator('[data-slot="day-week"]').boundingBox();
            expect(columns!.width, "a content width of 896 px or more").toBeGreaterThanOrEqual(896);
            expect(week!.x).toBeGreaterThanOrEqual(main!.x + main!.width);
            expect(Math.abs(week!.y - main!.y)).toBeLessThanOrEqual(TRACE_TOLERANCE);
            expect(week!.width).toBeLessThanOrEqual(columns!.width * 0.3 + TRACE_TOLERANCE);
            // Its days and rows: the fixture's deadline, by name, opening the task.
            const due = page
              .locator('[data-slot="day-week"] [data-slot="week-row"][data-kind="due"]')
              .filter({ hasText: `${prefix}task` });
            if ((await due.count()) > 0) {
              await expect(due.getByRole("link")).toHaveAttribute("href", `/tasks/${made.task}`);
            } else {
              // The week is past its cap with other specs' work: "See the week".
              await expect(page.locator('[data-slot="today-see-the-week"]')).toBeVisible();
            }
          } finally {
            held.release();
            await made.remove();
          }
        });
      });
    }
  });
}

/**
 * The laptop calendar's toolbar on two rows (v1.8, owner #89): where one row does not fit, All ▾
 * and Filters wrap under Day · Week · Month, "‹ month ›" and Today, and the skeleton wraps the
 * same way (the same parts at the same widths, the month's name written under its bar). Held at
 * 900 and 960 px for the Owner (All ▾ beside Filters; 960 since the sidebar went from 240 to 184 px, 20 Dec
 * 2026: the content 1024 px gave, where one row no longer fits), each row, the pager, Filters and the
 * month's last row are where the page's are: the same left edge, top and width.
 */
const TOOLBAR_ROWS: Record<string, Point> = {
  "row 1": {
    held: '[data-slot="loading-calendar"] [data-slot="calendar-controls-main"]',
    settled: '[data-slot="calendar-controls-main"]',
  },
  "row 2": {
    held: '[data-slot="loading-calendar"] [data-slot="calendar-controls-side"]',
    settled: '[data-slot="calendar-controls-side"]',
  },
  pager: {
    held: '[data-slot="loading-calendar"] [data-slot="calendar-controls-main"] > :last-child',
    settled: '[data-slot="calendar-pager"]',
  },
  Filters: {
    held: '[data-slot="loading-calendar"] [data-slot="calendar-controls-side"] > :last-child',
    settled: '[data-slot="calendar-filters-button"]',
  },
  "last week": {
    held: '[data-slot="loading-calendar"] [data-slot="calendar-month"] > div > ol:last-child',
    settled: '[data-slot="calendar-month"] > div > ol:last-child',
  },
};

for (const width of [900, 960] as const) {
  test.describe(`The calendar's toolbar on two rows at ${width} px, held`, () => {
    test.use({ viewport: { width, height: 900 }, storageState: storageStateFor("owner") });

    test("owner: /calendar's two rows, traced by its skeleton", async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "a laptop's toolbar");
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      const held = await holdReads("/rest/v1/holidays", session);
      try {
        await page.goto("/calendar", { waitUntil: "commit" });
        const loading = page.locator('[data-slot="loading-calendar"]');
        await expect(loading).toBeVisible();
        await expect.poll(() => held.caught()).toBe(true);
        const skeleton = await boxesOf(page, pick(TOOLBAR_ROWS, "held"));
        held.release();
        await expect(loading).toHaveCount(0);
        await expectSettled(page);
        await hydrated(page);
        await expect(page.locator('[data-slot="calendar-show-menu"]:visible')).toBeVisible();
        const settled = await boxesOf(page, pick(TOOLBAR_ROWS, "settled"));
        const moves = Object.keys(TOOLBAR_ROWS).flatMap((name) => {
          const from = skeleton[name];
          const to = settled[name];
          if (!from) return [`${name}: not in the skeleton`];
          if (!to) return [`${name}: not on the page`];
          return (["x", "y", "width"] as const).flatMap((side) =>
            Math.abs(to[side] - from[side]) > TRACE_TOLERANCE
              ? [`${name} ${side}: ${from[side].toFixed(1)} → ${to[side].toFixed(1)}`]
              : [],
          );
        });
        expect(moves, "nothing moves when the data arrives").toEqual([]);
        // Two rows indeed: All ▾ and Filters under the pager.
        const rowOne = settled["row 1"];
        const rowTwo = settled["row 2"];
        expect(rowTwo!.y, "All ▾ and Filters on the second row").toBeGreaterThan(rowOne!.y + 20);
      } finally {
        held.release();
      }
    });
  });
}

test.describe("staff: My tasks on a phone has no This week", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("the list alone, as live", async ({ page }, info) => {
    test.skip(info.project.name === "desktop", "a phone's layout");
    const prefix = `Week phone ${info.project.name} `;
    const made = await makeFixture(prefix, "staff task", "staff");
    try {
      await page.goto("/tasks");
      await hydrated(page);
      await expect(
        page.locator('[data-slot="tasks-mine"] [data-slot="task-row"]').first(),
      ).toBeVisible();
      await expect(page.locator('[data-slot="day-week"]')).toBeHidden();
      await expect(page.locator('[data-slot="week-row"]:visible')).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    } finally {
      await made.remove();
    }
  });
});
