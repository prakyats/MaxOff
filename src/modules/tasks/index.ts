/**
 * modules/tasks: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * Staff tasks (PRODUCT §4.6, WORKFLOWS §3, DATA-MODEL §6): 4A built the schema and the transition
 * functions; 4B the create / edit dialog (4.3) and the task page (4.4); the lists and Approvals
 * are 4C's. A task carries a client *label* at most, never a link to client work (ADR-0005).
 *
 * Client components are not exported here: a route imports them one file at a time from
 * `components/` (ADR-0011 amendment, task 2.8), because a barrel is not tree-shaken per route.
 * `LinkedText` is a server component (no state, no handlers), so it is.
 */
export { LinkedText } from "./components/linked-text";
/** Server components (no state, no handlers): a list row and its block (4.5), the unread marker. */
export { UnreadMarker } from "./components/unread-marker";
export {
  TaskRow,
  TaskRowList,
  TaskRowsSkeleton,
  TaskSectionHeadingSkeleton,
} from "./components/task-row";
export {
  getTask,
  getTaskRead,
  readTaskPage,
  getTaskTitle,
  listUnreadCounts,
  listAssignees,
  listComments,
  listReviews,
  listStages,
  listSubmissions,
  listTaskActivity,
  listTaskTypes,
  taskTypesFrom,
  type TaskTypeRow,
  countOpenAssignments,
  countOpenTasksForClient,
  countTasks,
  listFinishedTaskRows,
  listOpenTaskRows,
  listOpenTaskRowsDueBetween,
  listOpenTaskRowsWithBriefs,
  listTaskBriefs,
  listTasksAtBothSteps,
  listTasksToDecide,
  type TaskToDecide,
} from "./data/tasks";
export { availability as listAvailability } from "./data/tasks";
/** The dashboards' task reads (6A): event tasks for My Day and Today, the work report's facts. */
export { listEventTasks, listKpiFacts, listOwnWeek } from "./data/dashboards";
export { TASK_BACK } from "./domain/back";
export { type EventTask, type KpiFacts } from "./domain/dashboards";
export { type AvailabilityDay, type LeaveMark } from "./domain/warnings";
export { countRequestsToDecide, listTaskRequests } from "./data/requests";
export { listTaskTemplates, taskTemplatesFrom, type TaskTemplateRow } from "./data/templates";
export { listTaskTypeSettings } from "./data/task-types";
export {
  DEFAULT_TASK_TYPE_COLOR,
  TASK_TYPE_COLORS,
  taskTypeColor,
  type TaskTypeColor,
  type TaskTypeSetting,
} from "./domain/task-types";
// v1.9 W7 / W8: On hold.
export {
  HELD_WORK_NOTE,
  HOLD_REASON_MAX,
  canHold,
  holdActions,
  holdLine,
  holdReasonProblem,
  isOnHold,
  mayHoldOrResume,
  onHoldLine,
  resumeDeadlineProblem,
  resumeNeedsDeadline,
  splitOnHold,
} from "./domain/hold";
export {
  badgeCount,
  byDeadline,
  forLabel,
  heldOpen,
  isOwnWork,
  managesTask,
  namedPerson,
  MY_GROUP_TITLES,
  MY_GROUPS,
  MY_LIST_GROUPS,
  myTaskGroups,
  needsYou,
  needsYouSummary,
  openByDeadline,
  ownPart,
  rowMeta,
  waitedLabel,
  type ListViewer,
  type MyGroup,
  type MyTaskItem,
  type NeedsYouItem,
  type NeedsYouReason,
  type NeedsYouSummary,
  type OwnPart,
  type TaskListEvent,
  type TaskListRow,
} from "./domain/lists";
export {
  dueBesideEvent,
  eventDayTime,
  eventOf,
  UPCOMING_EVENT_DAYS,
  upcomingEvents,
  upcomingEventsUntil,
  upcomingBesides,
  upcomingFromRows,
  upcomingIds,
  upcomingLine,
  upcomingPeople,
  upcomingWhen,
  type UpcomingEvent,
  withoutUpcoming,
} from "./domain/upcoming";
export { openByDay } from "./domain/by-day";
export {
  approvalFact,
  dueFact,
  needsYouFact,
  notNotedMeta,
  ownTaskFact,
  withPeople,
} from "./domain/today-rows";
export {
  ALL,
  FILTER_DEFAULT_LABELS,
  filterDefaultLabels,
  NO_CLIENT,
  STATE_FILTER_LABELS,
  STATE_FILTERS,
  type FilterableTask,
  type StateFilter,
} from "./domain/list-filters";
export { personOpenCounts } from "./domain/person-counts";
export {
  opensTask,
  REQUEST_STATE_LABELS,
  requestActions,
  requestByline,
  requestOutcome,
  splitRequests,
  type RequestActions,
  type RequestState,
  type RequestViewer,
  type TaskRequest,
} from "./domain/requests";
export {
  activeTemplates,
  applyTemplate,
  templateActions,
  type TaskTemplate,
  type TemplateActions,
} from "./domain/templates";
export {
  collapseTicks,
  describeTaskActivity,
  TICK_COLLAPSE_MS,
  type TaskActivityContext,
  type TaskHistoryLine,
} from "./domain/activity";
export {
  briefFolds,
  chatLabel,
  earlierHandInLabel,
  reopenAfterHandIn,
  sendBacksByVersion,
  type HandInReopen,
  HISTORY_ARRIVAL,
  moreSteps,
  newestCommentAt,
  nextStep,
  parseTaskView,
  relativeDeadline,
  shownView,
  TASK_VIEWS,
  unreadCount,
  unreadLabel,
  viewQuery,
  whenAndWhere,
  type MoreStep,
  type NextStep,
  type RelativeDeadline,
  type TaskView,
  type WhenAndWhere,
} from "./domain/page";
export {
  CHAT_PAGE,
  chatRows,
  firstUnreadId,
  mergeMessages,
  type ChatEvent,
  type ChatFace,
  type ChatMessage,
  type ChatRow,
} from "./domain/chat";
export { chatDayLabel, chatEvents, chatMessages, type ChatPeople } from "./domain/chat-feed";
export { enlargedLine } from "./domain/chat-space";
export { linkSegments, type TextSegment } from "./domain/links";
export {
  activeAssignees,
  actorPair,
  deadlineLabel,
  isFinal,
  isLocked,
  isOverdue,
  lateLabel,
  lateReasonNow,
  lateReasonsByVersion,
  latestChangeRequest,
  notNotedLine,
  othersOn,
  pairName,
  remindAgainAt,
  remindAgainLabel,
  remindWho,
  reviewerName,
  routeLine,
  standingLine,
  stateLabel,
  taskActions,
  taskAfter,
  type AnsweredStep,
  type TaskActions,
  type TaskViewer,
} from "./domain/task";
export {
  PRIORITY_LABELS,
  type AdminOption,
  type AssignablePerson,
  type ClientOption,
  type PeopleIndex,
  type Task,
  type TaskAssignee,
  type TaskComment,
  type TaskReview,
  type TaskStage,
  type TaskSubmission,
  type TaskType,
} from "./domain/types";
/** The Approvals screen's single approve, behind the delayed send's route (4.5). */
export { approveTask } from "./actions/approvals";
/** Background calls behind `/api/tasks/*` (ARCHITECTURE §4.4): plain server functions, not actions. */
export { markTaskRead, readAvailability, readEarlierComments } from "./actions/background";
