/**
 * modules/client-work: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * Projects, stages, item lists, cycles and items of a client (PRODUCT §4.5, WORKFLOWS §5): 7A built
 * the tables, transition functions and jobs; 7B (7.3, 7.4) this server surface and the screens.
 * Never an amount (ADR-0007).
 *
 * Client components are not exported here: a route imports them one file at a time from
 * `components/` (ADR-0011 amendment).
 */
export {
  ITEM_RULES,
  ITEM_FILTER_LABELS,
  ITEM_FILTERS,
  activeStages,
  carriedFromLabel,
  currentCycle,
  cycleEnded,
  dueThisWeek,
  groupByAdmin,
  isOverdue,
  itemCount,
  matchesFilter,
  parseItemFilter,
  plannedLine,
  NO_DELIVERABLES_LINE,
  progressLine,
  progressOf,
  shortDate,
  sortCycles,
  sortItemRows,
  sortItems,
  stageChoices,
  stagesByItem,
  weekEnd,
  type AdminGroup,
  type ItemFilter,
  type Progress,
} from "./domain/items";
export {
  completeWords,
  cycleMeter,
  itemMeter,
  meterLine,
  meterPace,
  needsYouPills,
  type CycleMeter,
  type MeterItem,
  type NeedsYouPill,
} from "./domain/progress";
export {
  clientDueOf,
  clientProgressLine,
  clientWorkLine,
  dueByClient,
  progressByClient,
  projectSummaries,
  isLastOpenOfOneTime,
  readyProjects,
  readyToComplete,
  type CompletableProject,
  type ReadyProject,
  type ClientDue,
  type CurrentCycleStates,
  type ProjectSummary,
} from "./domain/projects";
export {
  alsoAddCopy,
  cycleLabel,
  itemListPeriods,
  type ItemListPeriods,
  nextStartable,
  periodNext,
  periodStart,
} from "./domain/periods";
export {
  cycleProgressWords,
  onTime,
  onTimeWords,
  sitLongest,
  sitWords,
  type SitRow,
} from "./domain/kpis";
export {
  itemRowView,
  itemView,
  orderDeliverables,
  rowAction,
  type ItemRowView,
  type ItemStageView,
  type ItemView,
  type ItemViewContext,
  type LastChange,
} from "./domain/views";
export {
  CLOSE_KINDS,
  closeKindLabel,
  closeKindWords,
  isCloseKind,
  type CloseKind,
} from "./domain/close-kinds";
// v1.9 W7 / W8: On hold.
export {
  PROJECT_HOLD_REASON_MAX,
  RESUME_DECISIONS,
  isProjectOnHold,
  needsNewDate,
  onHoldDeliverablesLine,
  resumeItemsPayload,
  resumeProblems,
  splitHeldItems,
  type ResumeDecision,
  type ResumeEntry,
  type ResumeProblem,
  type ResumeRow,
} from "./domain/hold";
export { cycleExtras, extrasCycles, extrasQuestion, type ExtraCandidate } from "./domain/extras";
export { renamePreview, shiftDays, shiftWords, type RenamePreview } from "./domain/bulk";
export { scheduleDay, scheduleText, type ScheduleItem } from "./domain/schedule";
export {
  ACTIVITY_KINDS,
  describeProjectActivity,
  INTERNAL_KEYS,
  lastChangeOf,
  type ActivityKind,
  type ActivityPage,
  type ActivityLine as ProjectActivityLine,
} from "./domain/activity";
export {
  ITEM_STATE_LABELS,
  ITEM_STATUS,
  PROJECT_STATE_LABELS,
  RECURRENCE_LABELS,
  RECURRENCES,
  type Blueprint,
  type CarryDecision,
  type ClientWorkSummary,
  type Cycle,
  type Item,
  type ItemRow,
  type ItemStage,
  type ItemState,
  type Project,
  type ProjectState,
  type Recurrence,
  type Review,
  type Stage,
} from "./domain/types";
export {
  getProject,
  getProjectTitle,
  listBlueprints,
  listClientProjects,
  listClientWorkSummaries,
  listCurrentCycles,
  listCurrentCycleMeters,
  listCycles,
  listCyclesById,
  listItems,
  listItemsById,
  listItemStages,
  listLastChanges,
  listOnHold,
  listProjectsActivity,
  listResumeRows,
  listReviews,
  listSendBacks,
  listStages,
  listStagesOf,
  type CurrentCycle,
  type CurrentCycleMeter,
} from "./data/projects";
export {
  countItemsToDecide,
  countOverdueItems,
  listClientOpenItems,
  listItemRows,
  listPlannedItems,
  listSentBack,
  type ItemQuery,
} from "./data/items";
export {
  addBlueprint,
  addBlueprintToCycle,
  addStage,
  addStageGroup,
  archiveBlueprint,
  archiveStage,
  archiveStageGroup,
  cancelProject,
  completeProject,
  createGroupedProject,
  createProject,
  reopenProject,
  startNextCycle,
  updateBlueprint,
  updateProject,
  updateStage,
  updateStageGroup,
} from "./actions/projects";
export {
  addItem,
  addItemStage,
  addItemStageGroup,
  archiveItemStage,
  archiveItemStageGroup,
  cancelItem,
  carryDecide,
  markDoneAndCompleteProject,
  markItemDone,
  markItemsDone,
  type MarkDoneOutcome,
  reopenItem,
  setCloseKind,
  tickItemStage,
  tickStages,
  updateItem,
  updateItemStage,
  updateItemStageGroup,
} from "./actions/items";
export {
  addGroupsToItems,
  addRevisionRound,
  keepExtras,
  planItems,
  renameItems,
  setDates,
  shiftItems,
} from "./actions/bulk";
export {
  clientUndated,
  dateCardTitle,
  deliverablesWords,
  needDateTitle,
  needsDate,
  nextUpByProject,
  picksByDate,
  saveDatesLabel,
  undatedByClient,
  waitingWords,
  type ClientOpenItem,
  type UndatedClient,
  type UndatedDeliverable,
} from "./domain/dates";
export { listMyUndated } from "./data/dates";
export {
  ACTIVITY_PAGE,
  readDeliverableTemplateOptions,
  readProjectActivity,
} from "./actions/background";
/** The project page's deliverable columns (6b.11 (6)), for its skeleton to trace. */
export { DELIVERABLE_COLUMNS, PROGRESS_GRID } from "./components/deliverable-columns";
export { TodayItemWords } from "./components/today-item-words";
export { readProjectPage } from "./data/project-page";
