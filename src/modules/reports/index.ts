/**
 * modules/reports: the public API (ARCHITECTURE §3.1). The Admin's work report (6.3, PRODUCT §4.13;
 * Kickoff 6 decision 11): the task KPIs over a period, split by engagement, computed live from the
 * tasks the Admin sees (RLS). Never money, attendance or leave (PERMISSIONS `reports.scoped`). The
 * Owner's end-of-day report (6.5) is below, then the Owner's reports (v3.0, 9.3).
 */
export {
  acknowledgementLag,
  clippedWords,
  countWords,
  CUSTOM_MAX_DAYS,
  OWNER_CUSTOM_MAX_DAYS,
  ENGAGEMENT_LABELS,
  ENGAGEMENTS,
  hoursWords,
  loadThisWeek,
  loadWords,
  median,
  monthOf,
  nextPeriod,
  overdueNow,
  parsePeriod,
  periodHref,
  clockWords,
  daysLeftIn,
  periodPhrase,
  periodShare,
  previousWords,
  periodClockCaption,
  comparedPeriod,
  comparedWords,
  workingShare,
  summaryPeriodLabel,
  periodLabel,
  previousPeriod,
  rework,
  reworkWords,
  turnaround,
  weekOf,
  type Engagement,
  type LoadRow,
  type OpenTask,
  type Period,
  type ReportFacts,
  type ReworkValue,
  type Split,
} from "./domain/work-report";
/**
 * v3.14 The Admin's Reports (locked page 13): the Admin's own clients, counted as the Owner's By
 * Admin card counts them (`report_my_client_board`, `report_my_admin_facts`), and the tasks the
 * Admin sees. Never money, attendance or leave.
 */
export {
  ackLagHours,
  clientsWords,
  handedInOnTime,
  higherIsBetterWords,
  LOAD_GROUPS,
  lowerIsBetterWords,
  tileNote,
  type MyAdminFacts,
  type MyClientRow,
  myRowKey,
  myStuck,
  oldestStuckClient,
  onTimeTrendWords,
  overdueByOwner,
  overdueNamesWords,
  percentWords,
  reworkShare,
  shortHours,
} from "./domain/admin-reports";
export { getMyAdminFacts, getMyClientSummary, listMyClientRows } from "./data/admin-reports";
export {
  DeliverablesSit,
  DeliverablesSitSkeleton,
  LoadThisWeek,
  LoadThisWeekSkeleton,
  MyClientsCard,
  MyClientsCardSkeleton,
  TaskTiles,
  TaskTilesSkeleton,
} from "./components/admin-reports";
/** The end-of-day report (6.5; PRODUCT §4.7, WORKFLOWS §8a): the Owner's, live and saved. */
export {
  firstEodDate,
  getEodReport,
  listEodDays,
  listEodReports,
  previewEodReport,
  type SavedEodReport,
} from "./data/eod";
/** v3.13 End of day: the month calendar and the pace card. */
export {
  eodBarHeight,
  eodScales,
  type EodScales,
  eodCalendar,
  eodPaceAverage,
  eodPaceNeeded,
  neededWords,
  paceNote,
  paceWindowWords,
  rateWords,
  workingDaysAfter,
  type EodBars,
  type EodCalendarCell,
  type EodPaceAverage,
  type EodSavedDay,
} from "./domain/eod-calendar";
export {
  cutoffWords,
  EOD_PAGE_SIZE,
  eodDateHeading,
  eodDayState,
  eodHref,
  eodListEntries,
  isQuietDay,
  liveNote,
  parseEodDate,
  parseEodReport,
  savedNote,
  type EodDayState,
  type EodListEntry,
  type EodReport,
} from "./domain/eod";
export { EodReportSkeleton, EodReportView } from "./components/eod-report";
/**
 * The Owner's reports (v3.0, 9.3; PRODUCT §4.13): People (with the delays), Stage durations and
 * Client work, counted by the database's `report_*` functions (`reports.all` only). Never money:
 * the client-work card's `revenue` slot is filled only by the page through `modules/revenue`.
 */
export {
  getClientBoard,
  getClientSummary,
  getLandingWork,
  type LandingWork,
  getTasksMonth,
  listPeopleDays,
  listPeopleTasks,
  listAdminFacts,
  listClientWork,
  listClientBoard,
  listClientRows,
  listDelays,
  listStageDurations,
  listWorkStuck,
  listWorkWaiting,
} from "./data/owner-reports";
/** Where work is stuck (v3.3; replaces Stage durations): one read, `report_work_stuck`. */
export {
  ageBuckets,
  AGE_LABELS,
  barShare,
  otherWords,
  stageStuck,
  stuckByAdmin,
  type StuckByAdmin,
  tomorrowWords,
  type WaitingStage,
  projectRows,
  projectWords,
  quickWords,
  shortDays,
  sortStuck,
  splitSteps,
  STUCK_LIMIT,
  stuckCount,
  stepWords,
  STUCK_AMBER_DAYS,
  STUCK_RED_DAYS,
  stuckHref,
  stuckTone,
  stuckWhere,
  waitingWords,
  type ProjectRow,
  type StepSplit,
  type StuckItem,
  type StuckTone,
} from "./domain/stuck";
export { ByClientRows, ByClientSkeleton } from "./components/by-client";
export { StageFolds, StageFoldsSkeleton, StuckCardSkeleton, StuckNow } from "./components/stuck";
export {
  type AdminFacts,
  boardBar,
  boardByAdmin,
  type BoardClient,
  type BoardFacts,
  type BoardGroup,
  byNeed,
  type ClientRow,
  type ClientSummary,
  isNothingPlanned,
  nothingPlannedCount,
  projectKindWords,
  type ProjectPart,
  type ProjectRecurrence,
  rowKey,
  sentBackWords,
  stuckHereWords,
  summaryExtras,
  isSettled,
  onTimeWords,
  openCount,
  outsideWords,
  overdueAll,
  paceStatus,
  percentOf,
  sumBoard,
  countTrend,
  pointsTrend,
  type Trend,
  clientLines,
  clientTotals,
  daysWords,
  delayPatterns,
  stageReport,
  stageWords,
  type ClientWorkFacts,
  type DelayFact,
  type DelayGroup,
  type FactLine,
  type StageFact,
  type StageProject,
} from "./domain/owner-reports";
export {
  AdminWorkSkeleton,
  CARD_GRID_CLASS,
  ClientDeliverablesSkeleton,
  ClientWorkCard,
  ClientWorkCardSkeleton,
  ReportHeading,
  ReportHeadingSkeleton,
  StageCardSkeleton,
  StageOverall,
  StageProjectCard,
} from "./components/owner-reports";
export { PeriodControls } from "./components/period-controls";
export {
  CLIENT_WORK_CONTROLS,
  clientWorkQuery,
  clientWorkView,
  type ClientWorkView,
  ClientWorkViewSwitch,
} from "./components/client-work-view";
export { AdminCard, AdminJumpList, TeamStrip } from "./components/by-admin";
export { TeamStripSkeleton } from "./components/team-strip-skeleton";
/** The Reports landing (v3.7): the Work and Tasks cards (Team and Money are their modules'). */
export { WorkCard, WorkCardSkeleton } from "./components/brief";
export { TasksCard, TasksCardSkeleton } from "./components/tasks-card";
export {
  briefStuckWords,
  clockCaption,
  daysLeftWords,
  unplannedWords,
  workingDaysLeftWords,
} from "./domain/brief";
/** The Month report's day strips (v3.6, `report_people_days_v2`: one row per person). */
export { calendarDays, daysFrom, stripLabel, stripsOf, stripTally } from "./domain/people-days";
/** A closed month's Tasks by person and Client work, from the rows it saved (owner 22 Dec 2026). */
export { savedClientWork, savedPeople } from "./domain/report-rows";
/** Tasks by person (v3.11, `report_people_v2`): one row per person, each task once. */
export {
  blockTotals,
  parsePeopleSort,
  peopleBlocks,
  type PeopleBlock,
  type PeopleSort,
  PEOPLE_SORTS,
  PEOPLE_SORT_LABELS,
  peopleQuery,
  type PersonTasks,
  sortPeople,
  subtotal,
  type Subtotal,
  wantsAllNumbers,
} from "./domain/tasks-by-person";
export {
  AllNumbersLink,
  PEOPLE_ASIDE,
  PeopleBlockSkeleton,
  PeopleBlockView,
  PeopleSortControl,
  type PersonLook,
  SubtotalLine,
} from "./components/tasks-by-person";
/** Tasks by person's "Late and overdue tasks" (v3.11, as drawn; `report_task_delays`). */
export { LateTasks, LateTasksSkeleton } from "./components/late-tasks";
export {
  chartBars,
  daysPast,
  freelancersApartWords,
  isOverdue,
  lateCharts,
  lateCounts,
  lateForRows,
  lateHeadingWords,
  lateRowWords,
  type LateSplit,
  sortLate,
  splitLate,
} from "./domain/late-tasks";
/** App speed (owner 23 Dec 2026): the Owner's page, and a phone's times, counted without a name. */
export { countAppSpeed } from "./actions/background";
export { AppSpeedReport, AppSpeedSkeleton } from "./components/app-speed";
export { getAppSpeed } from "./data/app-speed";
