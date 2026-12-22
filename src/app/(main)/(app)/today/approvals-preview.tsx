"use client";

import dynamic from "next/dynamic";

import { keepsThePage } from "./lost-rows";

/**
 * The Owner's approvals preview on Today (6.2, Kickoff 6 decision 5): the Approvals groups' own
 * components (Approve with the 6-second Undo, Review and its sheet), drawn since the Today refresh
 * (owner 2026-10-09) as compact rows in Today's one list (`preview`), each **in its own chunk**
 * (the first-load budget, 6.0: nothing new on Today's first load). They render on the server.
 * **Each sits in its own Suspense boundary, placed by `owner-today.tsx`** (X5, 2026-11-11): one
 * per chunk keeps a late chunk's wait to its own rows (a tap elsewhere is the app's, never a
 * whole-document load, as `me-lazy.tsx` found), and its fallback, drawn on the server, traces the
 * group's own rows (`ApprovalRowSkeletons` with their own words as bars, `approval-words.tsx`): a
 * chunk that suspends the server render streams its rows a moment later, and they replace the
 * skeleton in place, so nothing moves
 * (`loading-screens:790`: the list was empty, then the rows pushed the card down).
 * **A chunk that does not load keeps the page** (22 Dec 2026, `keepsThePage`): its rows' place says
 * what is missing, with Try again, and never leaves an approval out without a word. `next/dynamic`
 * reads its `import()` where it is called, so each group names its file twice.
 */
export const PreviewDays = keepsThePage(
  dynamic(() =>
    import("@/modules/attendance/components/pending-days-group").then(
      (module) => module.PendingDaysGroup,
    ),
  ),
  () =>
    import("@/modules/attendance/components/pending-days-group").then(
      (module) => module.PendingDaysGroup,
    ),
);
export const PreviewLeave = keepsThePage(
  dynamic(() =>
    import("@/modules/leave/components/pending-leave-group").then(
      (module) => module.PendingLeaveGroup,
    ),
  ),
  () =>
    import("@/modules/leave/components/pending-leave-group").then(
      (module) => module.PendingLeaveGroup,
    ),
);
export const PreviewNotes = keepsThePage(
  dynamic(() =>
    import("@/modules/attendance/components/pending-notes-group").then(
      (module) => module.PendingNotesGroup,
    ),
  ),
  () =>
    import("@/modules/attendance/components/pending-notes-group").then(
      (module) => module.PendingNotesGroup,
    ),
);
export const PreviewClaims = keepsThePage(
  dynamic(() =>
    import("@/modules/expenses/components/pending-claims-group").then(
      (module) => module.PendingClaimsGroup,
    ),
  ),
  () =>
    import("@/modules/expenses/components/pending-claims-group").then(
      (module) => module.PendingClaimsGroup,
    ),
);
export const PreviewEarly = keepsThePage(
  dynamic(() =>
    import("@/modules/attendance/components/early-leave-group").then(
      (module) => module.EarlyLeavePreviewRows,
    ),
  ),
  () =>
    import("@/modules/attendance/components/early-leave-group").then(
      (module) => module.EarlyLeavePreviewRows,
    ),
);
export const PreviewTasks = keepsThePage(
  dynamic(() =>
    import("@/modules/tasks/components/task-approval-group").then(
      (module) => module.TaskApprovalGroup,
    ),
  ),
  () =>
    import("@/modules/tasks/components/task-approval-group").then(
      (module) => module.TaskApprovalGroup,
    ),
);
/** v3.2: the routine attendance days folded into one row with Approve all… (its own chunk). */
export const PreviewRoutineDays = keepsThePage(
  dynamic(() =>
    import("@/modules/attendance/components/routine-days-row").then(
      (module) => module.RoutineDaysRow,
    ),
  ),
  () =>
    import("@/modules/attendance/components/routine-days-row").then(
      (module) => module.RoutineDaysRow,
    ),
);
