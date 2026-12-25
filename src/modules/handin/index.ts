/**
 * modules/handin: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * v5.0 "Hand in work" (WORKFLOWS §5C, DATA-MODEL §8b, PROPOSED): the files the people on a task
 * add to the version the next Mark done hands in, each sent straight to the studio's Google
 * Drive (ADR-0010 amendment 2026-11-25). Client components are imported one file at a time
 * from `components/` (ADR-0011 amendment).
 */
export {
  cleanFileName,
  cleanRelativePath,
  openVersion,
  handinFolderPath,
  isRiskyName,
  versionFolderName,
} from "./domain/files";
export type {
  ReceivedByLink,
  UploadChoice,
  UploadChoices,
  UploadWay,
  WaitingFor,
} from "./domain/choices";
export {
  type DriveLink,
  type DriveLinkProblem,
  type DriveLinkState,
  keptLinks,
  type NotCopied,
} from "./domain/drive-links";
export type { ListedLink } from "./domain/drive-rows";
export { handedInShort } from "./domain/drive-details";
export { linkName } from "./domain/drive-rows";
export { standing } from "./domain/page-follows";
export type { FileState } from "./domain/summary";
export { leftOutNote } from "./domain/left-out";
export {
  formatSize,
  handedInSummary,
  NO_FILES,
  handInTag,
  markDoneBlock,
  versionSummary,
} from "./domain/summary";
export type { ListedFile } from "./domain/rows";
export { byFolderAndName } from "./domain/rows";
export { sameFileKey } from "./domain/files";
export {
  checkHandinInDrive,
  failHandinFile,
  finishHandinFile,
  leaveOutHandinFile,
  readHandinVersions,
  reportHandinProgress,
  startHandinFile,
} from "./actions/background";
export type { HandinFile, HandinRead, HandinVersion, LinkFiles, StartAnswer } from "./data/handin";
export { countHandinFiles, moveRedoneFiles, readHandin, runHandinDailyCheck } from "./data/handin";
export type { CleanupOutcome } from "./data/handin";
