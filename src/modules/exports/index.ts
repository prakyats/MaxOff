/**
 * Exports (master export, advisor-approved plan 3 Dec 2026): "Everything, for your AI assistant",
 * the Owner's business as one Markdown text. The route assembles each section from the screens' own
 * reads; this module words them (`buildEverything`) and records the export (`recordExport`).
 */
export { getExportState, recordExport } from "./data/exports";
export { EVERYTHING_COPY, EVERYTHING_MODES, INCLUDES_BY_MODE } from "./domain/copy";
export {
  ACTIVITY_CAP,
  ageWords,
  buildEverything,
  byUrgency,
  CHANGES_DAYS,
  defaultMode,
  exportFileName,
  SECTIONS,
  sizeWords,
  TASK_CAP,
} from "./domain/everything";
export type {
  ChangeLine,
  ClientLine,
  EventLine,
  EverythingInput,
  ExportAction,
  ExpenseLine,
  ExportMode,
  RevenueFacts,
  SectionName,
  StuckLine,
  TaskLine,
  TeamLine,
  TodayFacts,
  WaitingItem,
  WaitingKind,
} from "./domain/everything";
