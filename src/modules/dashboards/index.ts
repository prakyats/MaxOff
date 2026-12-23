/**
 * modules/dashboards: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * The day screens (6A, Kickoff 6 decisions 1–12, 22, 23; PRODUCT §4.7): Crew's My Day, the
 * Owner's Today and the Admin's. They compose other modules' reads (through their `index.ts`) and
 * add their own rules (`domain/`), the three risk reads the API cannot make (`data/signals.ts`,
 * migration `dashboards_today`) and their blocks, all server components (the first-load budget,
 * 6.0): nothing here hydrates, so the barrel exports no client component.
 */
export {
  countHeldEmails,
  listDeliverablesBehind,
  listLeaveDays,
  listNotNoted,
  listUnreachable,
} from "./data/signals";
export { clockWord, dateLine, dayContext, dayWord, inlineDay, nextDays } from "./domain/days";
export {
  byStart,
  MY_DAY_AHEAD_DAYS,
  MY_DAY_EMPTY,
  MY_DAY_GROUPS,
  moreThisWeekLine,
  myDayEvents,
  quietLine,
  upcomingLine,
  upcomingWithin,
  type DayEvent,
  type MyDayGroup,
  type QuietLeave,
} from "./domain/my-day";
export {
  ADMIN_NEEDS_YOU_EMPTY,
  adminScope,
  boardForGroup,
  clientCounts,
  openTaskWords,
  eventsStrip,
  heldEmailsLine,
  leaveRisks,
  leaveWindow,
  notNotedRisks,
  OWNER_APPROVALS_SHOWN,
  OWNER_NEEDS_YOU_EMPTY,
  OWNER_MY_TASKS_SHOWN,
  OWNER_TODAY_EMPTY,
  overdueRisks,
  ownerMyTasks,
  parsePeopleGroup,
  PEOPLE_GROUPS,
  RISKS_EMPTY,
  RISKS_SHOWN,
  riskWords,
  sortRisks,
  spanWords,
  STRIP_DAYS,
  todaysTasks,
  todaysTasksLine,
  type HeldEmails,
  type LeaveDay,
  type PeopleGroup,
  type Risk,
  type RiskTask,
} from "./domain/today";
export {
  reachedAt,
  waitingFor,
  WAITING_ATTENTION_HOURS,
  WAITING_DANGER_HOURS,
  type Waiting,
  type WaitingTone,
} from "./domain/waiting";
export {
  isStillToCome,
  leaveAfterToday,
  OWNER_WEEK_ROWS,
  SEE_THE_WEEK_HREF,
  WEEK_DAYS_SHOWN,
  WEEK_ROWS_SHOWN,
  ownLeaveDays,
  ownWeekDays,
  weekBlocks,
  withoutSaid,
  type WeekBlock,
  type WeekDay,
  type WeekRow,
} from "./domain/week";
export {
  ApprovalPersonRow,
  DashSection,
  FactRow,
  PhoneDateLine,
  DashSectionHeadingSkeleton,
  LinkRow,
  MoreRow,
  LinkRowsSkeleton,
  QuietText,
  QuietTextSkeleton,
  RowList,
} from "./components/blocks";
export {
  AttentionRows,
  CalendarHeaderLink,
  DayColumns,
  EventRows,
  RiskRows,
  ThisWeek,
  ThisWeekSkeleton,
  WeekBlocks,
} from "./components/day-blocks";
