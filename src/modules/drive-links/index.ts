/**
 * modules/drive-links: the copier (v5.5; WORKFLOWS §5D, DATA-MODEL §8c, ADR-0010 and ADR-0020). What is behind a Google
 * Drive link somebody pasted on a task is copied, on Google's side, into the task's folder of the studio Drive.
 * Pasting, starting and leaving out are `modules/handin`'s: a pasted link is one of the ways into a version.
 */
export { type CopierReport, driveCopyJob, lookNow } from "./actions/copier";
