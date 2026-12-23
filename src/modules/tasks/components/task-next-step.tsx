"use client";

import { CheckIcon, PlayIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { StickyActions } from "@/core/ui/composites/sticky-actions";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";
import { isKeyboardOpen } from "@/core/ui/viewport/keyboard";
import { useKeyboard } from "@/core/ui/viewport/use-keyboard";

import { acknowledgeTask, reviewTask, setTaskApprover, startTask } from "../actions/tasks";
import { type NextStep, tickedOf } from "../domain/page";
import type { ActingFor, AnsweredStep } from "../domain/task";

import { type RedoChoice, TaskRedoFiles } from "./task-redo-files";
import { useTaskView } from "./task-view";

/**
 * The Done sheet's code loads on its first open, not with the page (4B review S12); once loaded
 * it stays mounted, so a note typed before a back is still there on the next open.
 */
const DoneDialog = dynamic(() => import("./task-done-dialog").then((module) => module.DoneDialog), {
  ssr: false,
});

/**
 * 44px at least, and a long name ("Mark done for Asha Kumar") wraps instead of overflowing. The
 * pending label shares the label's grid cell (`Button`), so it wraps the same way and the button
 * keeps its size when it switches.
 */
const ACTION = "h-auto min-h-11 py-2 text-center whitespace-normal md:min-h-9 md:py-1.5";

/** A step taken at the tap waits this long at most for the page with the next one. */
const TAKEN_MS = 10_000;

const NO_FILES: readonly RedoChoice[] = [];

/**
 * The task's next step (Kickoff 4 decision 26): **only the one step the viewer takes now**, in
 * the order the work goes (Task Noted → Start work → Mark done, one at a time; Approve or Request
 * changes for the step's reviewer); everything else is under ⋯. On a phone it is a sticky bar at
 * the bottom (a layer of its own for the colour rule), hidden while the keyboard is open
 * (decision 32); on a laptop it tops the right side and never scrolls away (the final task page,
 * owner 22 Dec 2026). The colour rule: one solid button, no second. Task Noted and Start work
 * commit at the tap ("Noting…", "Starting…", disabled offline, Retry after a lost reply: the
 * transition functions refuse a second note or start); Mark done and Approve, green, open a sheet
 * or a confirmation, and Request changes beside Approve is a quiet outline.
 *
 * **Once the server has said yes nothing here is live any more** (the owner's walk, 18 Dec 2026:
 * the old status and its buttons stayed 3 to 5 seconds while the page was read again). Approve,
 * Request changes and Mark done give way to where the task went (`answer`); Task Noted and Start
 * work keep their spinner until the page with the next step is in.
 *
 * It also holds the step dialogs the ⋯ opens (Mark done while Start is the step, and the Owner's
 * "Decide it yourself"), so each exists once and a typed note survives.
 */
export function TaskNextStep({
  taskId,
  dueAt,
  judgedAt = null,
  next,
  done,
  review,
  names,
  approverName,
  primaryName,
  doneExtra,
  handin = false,
  redoChoices = NO_FILES,
  waiting = null,
  standsAfter = {},
}: {
  taskId: string;
  dueAt: string;
  /** v5.5: when the version was all there, with a pasted Drive link in it; null: judged at the tap. */
  judgedAt?: string | null;
  next: NextStep | null;
  /** The viewer's Mark done, whether it is the step or waits under ⋯. */
  done: (ActingFor & { again: boolean; completes: boolean }) | null;
  /** The review step the viewer decides, for the confirmation's words. */
  review: "admin" | "owner" | null;
  names: Record<string, string>;
  approverName: string | null;
  primaryName: string;
  /** What the Mark done sheet shows above the note (the files that go with it), from the page. */
  doneExtra?: ReactNode;
  /**
   * v5.0 (the sample §6): the task's type takes files, so Request changes asks which ones: to tick
   * (`redoChoices`) or, with none in Drive yet, to name in the reason.
   */
  handin?: boolean;
  /**
   * v5.0 (owner 18 Dec 2026): the latest handed-in version's files in Drive, for the reviewer to
   * tick the ones to redo in Request changes.
   */
  redoChoices?: readonly RedoChoice[];
  /** Who else hasn't noted the task ("Sneha hasn't noted it"), beside the viewer's own step. */
  waiting?: string | null;
  /**
   * Where the task stands once a step has been answered ("Back with Rohan"), said in the step's
   * place until the refreshed page is in; null when there is nothing to say (it is complete).
   */
  standsAfter?: Partial<Record<AnsweredStep, string | null>>;
}) {
  const { dialog, setDialog, answered, answer } = useTaskView();
  const [redo, setRedo] = useState<Set<string>>(() => new Set());
  // What the reviewer decides. Their window keeps its words and its files while it closes over the
  // refreshed page, which has nothing left to decide.
  const [deciding, setDeciding] = useState({ review, redoChoices });
  if (review !== null && (deciding.review !== review || deciding.redoChoices !== redoChoices)) {
    setDeciding({ review, redoChoices });
  }
  // So does Mark done's, with its note: a hold or a cancel that comes in while it is open leaves it to
  // the reader to close, and the server says why it can't go now.
  const [doing, setDoing] = useState(done);
  if (done !== null && doing !== done) setDoing(done);
  const keyboard = isKeyboardOpen(useKeyboard());
  const [doneLoaded, setDoneLoaded] = useState(false);
  const action = useAction(async (work: () => Promise<unknown>) => {
    await work();
  });
  // The step just taken at the tap: this one stays busy until the page brings the next.
  const step = next && "acting" in next ? `${next.kind}|${next.acting.onBehalfOf ?? ""}` : null;
  const [taken, setTaken] = useState<string | null>(null);
  useEffect(() => {
    if (taken === null) return;
    const timer = window.setTimeout(() => setTaken(null), TAKEN_MS);
    return () => window.clearTimeout(timer);
  }, [taken]);
  const pending = action.pending || (step !== null && taken === step);
  if (dialog === "done" && !doneLoaded) setDoneLoaded(true);

  const forName = (acting: ActingFor) =>
    acting.onBehalfOf ? (names[acting.onBehalfOf] ?? "them") : null;

  function commit(work: () => Promise<boolean>) {
    if (pending) return;
    action.run(async () => {
      if (await work()) setTaken(step);
    });
  }

  let buttons: ReactNode = null;
  if (next?.kind === "note") {
    const who = forName(next.acting);
    const onBehalfOf = next.acting.onBehalfOf;
    buttons = (
      <Button
        variant="primary"
        className={ACTION}
        pending={pending}
        pendingLabel={who ? `Noting for ${who}…` : "Noting…"}
        onClick={() =>
          commit(async () =>
            toastResult(await acknowledgeTask({ taskId, onBehalfOf }), {
              success: who ? `Noted for ${who}` : "Noted",
            }),
          )
        }
      >
        <CheckIcon aria-hidden />
        {who ? `Noted for ${who}` : "Task Noted"}
      </Button>
    );
  } else if (next?.kind === "start") {
    const who = forName(next.acting);
    const onBehalfOf = next.acting.onBehalfOf;
    buttons = (
      <Button
        variant="primary"
        className={ACTION}
        pending={pending}
        pendingLabel={who ? `Starting for ${who}…` : "Starting…"}
        onClick={() =>
          commit(async () =>
            toastResult(await startTask({ taskId, onBehalfOf }), {
              success: who ? `Started for ${who}` : "Started",
            }),
          )
        }
      >
        <PlayIcon aria-hidden />
        {who ? `Start work for ${who}` : "Start work"}
      </Button>
    );
  } else if (next?.kind === "done") {
    const who = forName(next.acting);
    buttons = (
      // pending: none (it opens the Done sheet, whose Mark done commits)
      <Button variant="approve" opens className={ACTION} onClick={() => setDialog("done")}>
        {next.again ? "Mark done again" : "Mark done"}
        {who ? ` for ${who}` : ""}
      </Button>
    );
  } else if (next?.kind === "review") {
    buttons = (
      <>
        <Button
          variant="secondary"
          className={ACTION}
          onClick={() => {
            setRedo(new Set());
            setDialog("reject");
          }}
        >
          Request changes
        </Button>
        {/* pending: none (it opens the confirmation, whose Approve task commits) */}
        <Button variant="approve" opens className={ACTION} onClick={() => setDialog("approve")}>
          Approve
        </Button>
      </>
    );
  }

  return (
    <>
      {answered ? (
        // Answered: its buttons are gone at once, and the line says where the task went.
        <p
          data-slot="task-standing"
          data-answered={answered}
          className={cn(
            "text-sm break-words max-md:hidden",
            standsAfter[answered] ? null : "hidden",
          )}
        >
          {standsAfter[answered]}
        </p>
      ) : buttons ? (
        <StickyActions keyboardOpen={keyboard} className="md:w-full md:justify-start">
          <div data-slot="task-next-step" className="flex min-w-0 flex-col gap-2 md:w-full">
            {/* Side by side everywhere (the final task page, owner 22 Dec 2026). On a laptop a lone
                step keeps Approve's place and size, the right half of the row. */}
            <div className="flex gap-2 *:flex-1 md:items-center md:justify-end md:[&>:only-child]:max-w-[calc(50%-0.25rem)]">
              {waiting ? (
                <p
                  data-slot="task-waiting"
                  className="text-muted-foreground hidden min-w-0 items-center gap-1.5 text-xs md:flex"
                >
                  <span aria-hidden className="bg-attention size-1.5 shrink-0 rounded-full" />
                  <span className="min-w-0 break-words">{waiting}</span>
                </p>
              ) : null}
              {buttons}
            </div>
            <ActionStatus action={action} />
          </div>
        </StickyActions>
      ) : null}

      {doing && doneLoaded ? (
        <DoneDialog
          open={dialog === "done"}
          onOpenChange={(open) => setDialog(open ? "done" : null)}
          taskId={taskId}
          dueAt={dueAt}
          judgedAt={judgedAt}
          onBehalfOf={doing.onBehalfOf}
          forName={forName(doing)}
          completes={doing.completes}
          onDone={() => answer("done")}
          extra={doneExtra}
          handin={handin}
        />
      ) : null}

      <ConfirmDialog
        open={dialog === "approve"}
        onOpenChange={(open) => setDialog(open ? "approve" : null)}
        title="Approve this task?"
        description={
          deciding.review === "admin"
            ? "It goes to the Owner for the final approval."
            : "This is the final approval: the task is complete."
        }
        confirmLabel="Approve task"
        approve
        onConfirm={async () => {
          const ok = toastResult(await reviewTask({ taskId, decision: "approved" }), {
            success: review === "admin" ? "Approved: it goes to the Owner" : "Task complete",
          });
          if (ok) answer("approved");
          return ok;
        }}
      />
      <ReasonDialog
        open={dialog === "reject"}
        onOpenChange={(open) => setDialog(open ? "reject" : null)}
        title="Request changes"
        description={
          handin
            ? `${primaryName} sees this reason and marks it done again once it's fixed. New files go into the next version.`
            : `${primaryName} sees this reason and marks it done again once it's fixed.`
        }
        label="What needs to change?"
        placeholder={
          handin && deciding.redoChoices.length > 0
            ? "Say what to fix."
            : handin
              ? "Name the files that need changes, and say what to fix."
              : "Say what to fix."
        }
        submitLabel="Request changes"
        onSubmit={async (reason) => {
          const ok = toastResult(
            await reviewTask({
              taskId,
              decision: "rejected",
              reason,
              ...(handin && redoChoices.length > 0
                ? { redoFileIds: tickedOf(redoChoices, redo) }
                : {}),
            }),
            { success: "Changes requested" },
          );
          if (ok) answer("rejected");
          return ok;
        }}
      >
        {handin ? (
          <TaskRedoFiles files={deciding.redoChoices} ticked={redo} onTickedChange={setRedo} />
        ) : null}
      </ReasonDialog>
      <ConfirmDialog
        destructive
        open={dialog === "takeOver"}
        onOpenChange={(open) => setDialog(open ? "takeOver" : null)}
        title="Decide it yourself?"
        description={`${approverName ?? "The approving Admin"} has not checked it yet. Removing them as approver sends the task straight to you, and the history records it.`}
        confirmLabel={`Remove ${approverName ?? "the approver"} as approver`}
        onConfirm={async () =>
          toastResult(await setTaskApprover({ taskId, approvingAdminId: null }), {
            success: "It's yours to decide",
          })
        }
      />
    </>
  );
}
