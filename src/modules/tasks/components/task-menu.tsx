"use client";

import { useState } from "react";

import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { AfterPage } from "@/core/ui/lazy/after-page";
import { menuStandInPress } from "@/core/ui/lazy/menu-stand-in";
import { reachedFor } from "@/core/ui/lazy/press-on-lift";
import { tapPart } from "@/core/ui/lazy/tap-part";
import { toastResult } from "@/core/ui/toast";

import { cancelTask, holdTask, reopenTask } from "../actions/tasks";
import type { MoreStep } from "../domain/page";
import type { TaskActions } from "../domain/task";
import type { AdminOption, Task, TaskAssignee } from "../domain/types";

import { DoneDialog } from "./task-done-part";
import type { TaskFormSetup } from "./task-form-dialog";
import { type ResumeFacts, useResumeTask } from "./task-hold";
import type { TaskMenuEntry, TaskMenuPick } from "./task-menu-dropdown";
import { TaskMenuTrigger } from "./task-menu-trigger";
import { useTaskView } from "./task-view";

/**
 * The dropdown itself (the Radix menu and its positioning) loads **after the page**
 * (ARCHITECTURE §19): until it arrives the same ⋯ button stands in, and a tap on it opens the menu
 * as soon as the code is there (`menuStandInPress`, the pattern of `ProjectMenu`).
 */
const loadDropdown = () => import("./task-menu-dropdown").then((module) => module.TaskMenuDropdown);

const TaskFormDialog = tapPart(() =>
  import("./task-form-dialog").then((module) => module.TaskFormDialog),
);

/** The approver sheet's code (a select) loads as ⋯ is reached or opens, not with the page (4B review S12). */
const ApproverDialog = tapPart(() =>
  import("./task-approver-dialog").then((module) => module.ApproverDialog),
);

/** Kept once opened, so a typed name survives a back. */
const AddStageDialog = tapPart(() =>
  import("./task-stage-dialog").then((module) => module.AddStageDialog),
);

const loadDayCheck = () => import("./day-check");

type Open = "edit" | "stage" | "approver" | "cancel" | "reopen" | "hold" | null;

/**
 * The task page's ⋯ (4.4; PERMISSIONS §3; Kickoff 4 decision 26: "everything else under ⋯"):
 * the viewer's other work beside the next step (Mark done while Start work is the step; the
 * Owner's "Decide it yourself" at a waiting Admin step), then Edit, **Add a stage** while the task
 * has none (the page shows no empty checklist, owner 22 Dec 2026), Change approver (the Owner),
 * Cancel and Reopen for the task's creator, its approving Admin and the Owner; **Put on hold…** and
 * **Resume…** for its creator and the Owner (v1.9 W8, the sample §1). Occasional actions,
 * one tap deeper than the next step (PRODUCT §2). A layer like every menu (§14.2 a); each item
 * hands off to its own dialog (the work's live beside the next step, `TaskNextStep`).
 */
export function TaskMenu({
  task,
  assignees,
  clientName,
  setup,
  admins,
  manage,
  changeApprover,
  addStage,
  more,
  doneLabel,
  hold,
}: {
  task: Task;
  assignees: TaskAssignee[];
  clientName: string | null;
  setup: Promise<TaskFormSetup | null> | null;
  admins: AdminOption[];
  manage: TaskActions["manage"];
  changeApprover: boolean;
  /** The task has no stages and the viewer may add them. */
  addStage: boolean;
  more: MoreStep[];
  /** "Mark done", "Mark done again", "Mark done for Asha". */
  doneLabel: string;
  /**
   * On hold (v1.9 W8): "Put on hold…" and "Resume…" for whoever may (`holdActions`), whom the
   * hold tells ("Asha is told quietly.") and what a resume needs.
   */
  hold: { hold: boolean; resume: boolean; told: string; facts: ResumeFacts };
}) {
  const [open, setOpen] = useState<Open>(null);
  const [stageLoaded, setStageLoaded] = useState(false);
  // The stand-in was tapped before the dropdown's code arrived: it opens as soon as it does.
  const [wanted, setWanted] = useState(false);
  const { setDialog } = useTaskView();
  const resume = useResumeTask(hold.facts);
  const managing =
    manage.edit || manage.cancel || manage.reopen || changeApprover || hold.hold || hold.resume;
  if (!managing && more.length === 0) return null;

  const entries: TaskMenuEntry[] = [
    ...(more.includes("done") ? [{ key: "done" as const, label: doneLabel }] : []),
    ...(more.includes("takeOver")
      ? [{ key: "takeOver" as const, label: "Decide it yourself" }]
      : []),
  ];
  const managed: TaskMenuEntry[] = [
    ...(manage.edit && setup ? [{ key: "edit" as const, label: "Edit task" }] : []),
    ...(addStage ? [{ key: "stage" as const, label: "Add a stage" }] : []),
    ...(changeApprover ? [{ key: "approver" as const, label: "Change approver" }] : []),
    ...(manage.reopen ? [{ key: "reopen" as const, label: "Reopen task" }] : []),
    ...(hold.hold
      ? [{ key: "hold" as const, label: "Put on hold…", action: "task-menu-hold" }]
      : []),
    ...(hold.resume
      ? [
          {
            key: "resume" as const,
            label: hold.facts.needsDeadline ? "Resume…" : "Resume",
            action: "task-menu-resume",
          },
        ]
      : []),
  ];
  // A line between the work and the managing (when both are there), and before Cancel.
  if (entries.length > 0 && managed[0]) managed[0] = { ...managed[0], separated: true };
  entries.push(...managed);
  if (manage.cancel) {
    entries.push({ key: "cancel", label: "Cancel task", separated: true, destructive: true });
  }
  const pick = (key: TaskMenuPick) => {
    if (key === "done" || key === "takeOver") setDialog(key);
    else if (key === "resume") resume.start();
    // The form is a lot to draw: the tap paints first (the menu goes), then the form, a frame and a task later. Not
    // in a transition: those under way are drawn together, so while the page is read again, or a stage is being
    // ticked, the form would wait for that answer with nothing on the screen (24 Dec 2026).
    else if (key === "edit")
      window.requestAnimationFrame(() => window.setTimeout(() => setOpen("edit"), 0));
    else {
      if (key === "stage") setStageLoaded(true);
      setOpen(key);
    }
  };

  // Every window a line leads to is made ready as ⋯ is reached or opens, or nothing is drawn for a moment after
  // the tap (the owner's walks, 23 and 24 Dec 2026): never with the page (ARCHITECTURE §19). What fails here is
  // asked for again by the tap.
  const editable = manage.edit && setup !== null;
  const windowsAhead = () => {
    if (editable) {
      TaskFormDialog.ahead();
      void loadDayCheck().catch(() => undefined);
    }
    if (addStage) AddStageDialog.ahead();
    if (changeApprover) ApproverDialog.ahead();
    if (more.includes("done")) DoneDialog.ahead();
  };
  // And, as it opens, who is free at this task's time, which Edit's people list says.
  const readyEdit = () => {
    if (!editable) return;
    void loadDayCheck().then(
      (dayCheck) => dayCheck.askAheadFor(task),
      () => undefined,
    );
  };

  return (
    <>
      <AfterPage
        load={loadDropdown}
        props={{
          title: task.title,
          entries,
          onPick: pick,
          onOpen: readyEdit,
          ahead: windowsAhead,
          defaultOpen: wanted,
        }}
        fallback={
          <TaskMenuTrigger
            aria-haspopup="menu"
            aria-expanded={false}
            data-state="closed"
            {...reachedFor(windowsAhead)}
            {...menuStandInPress(() => {
              readyEdit();
              setWanted(true);
            })}
          />
        }
      />

      {open === "edit" && setup ? (
        <TaskFormDialog
          setup={setup}
          mode={{ kind: "edit", task, assignees, clientName }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {stageLoaded ? (
        <AddStageDialog open={open === "stage"} onClose={() => setOpen(null)} taskId={task.id} />
      ) : null}
      {open === "approver" ? (
        <ApproverDialog
          taskId={task.id}
          current={task.approvingAdminId}
          admins={admins}
          onClose={() => setOpen(null)}
        />
      ) : null}
      <ReasonDialog
        open={open === "cancel"}
        onOpenChange={(next) => setOpen(next ? "cancel" : null)}
        title="Cancel this task?"
        description="It stops here and stays in the history and the reports. Everyone on it sees the reason."
        submitLabel="Cancel task"
        destructive
        cancelLabel="Keep it"
        onSubmit={async (reason) =>
          toastResult(await cancelTask({ taskId: task.id, reason }), { success: "Task cancelled" })
        }
      />
      <ReasonDialog
        open={open === "hold"}
        onOpenChange={(next) => setOpen(next ? "hold" : null)}
        title={`Put "${task.title}" on hold?`}
        description={`Reminders and the deadline pause until you resume it. ${hold.told}`}
        label="Why"
        placeholder="Say why it is paused. Everyone on the task sees this."
        submitLabel="Put on hold"
        pendingLabel="Putting on hold…"
        cancelLabel="Keep working"
        onSubmit={async (reason) =>
          toastResult(await holdTask({ taskId: task.id, reason }), { success: "Task put on hold" })
        }
      />
      <ReasonDialog
        open={open === "reopen"}
        onOpenChange={(next) => setOpen(next ? "reopen" : null)}
        title="Reopen this task?"
        description="It goes back to the people on it and through the same approval route again."
        submitLabel="Reopen task"
        onSubmit={async (reason) =>
          toastResult(await reopenTask({ taskId: task.id, reason }), { success: "Task reopened" })
        }
      />
    </>
  );
}
