import {
  BriefcaseIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  FlagIcon,
  MapPinIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { type ReactNode, Suspense } from "react";

import { ACTIVITY_LIMIT } from "@/core/activity";
import { CustomFieldsView } from "@/core/custom-fields/components/custom-fields-view";
import { displayName } from "@/core/lib/display-name";
import { nameShortener } from "@/core/lib/short-name";
import { startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { captureException } from "@/core/observability/capture";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { formatDateTime, formatIST, systemClock, todayIST } from "@/core/time";
import { TabTitle } from "@/core/ui/composites/tab-title";
import { HistorySheet } from "@/core/ui/composites/history-sheet";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { OnHoldBadge, StatusBadge, StatusDot } from "@/core/ui/composites/status-badge";
import {
  activeAssignees,
  type AnsweredStep,
  briefFolds,
  chatEvents,
  chatMessages,
  collapseTicks,
  describeTaskActivity,
  enlargedLine,
  earlierHandInLabel,
  firstUnreadId,
  getTaskTitle,
  HELD_WORK_NOTE,
  HISTORY_ARRIVAL,
  holdActions,
  holdLine,
  isOnHold,
  reopenAfterHandIn,
  isFinal,
  isLocked,
  lateReasonNow,
  lateReasonsByVersion,
  latestChangeRequest,
  listUnreadCounts,
  LinkedText,
  moreSteps,
  newestCommentAt,
  nextStep,
  notNotedLine,
  othersOn,
  pairName,
  PRIORITY_LABELS,
  relativeDeadline,
  remindAgainAt,
  remindAgainLabel,
  remindWho,
  resumeNeedsDeadline,
  reviewerName,
  routeLine,
  standingLine,
  stateLabel,
  taskActions,
  taskAfter,
  unreadCount,
  whenAndWhere,
  type PeopleIndex,
} from "@/modules/tasks";
import { TaskActivityList } from "@/modules/tasks/components/task-activity-list";
import { type BriefFold, TaskBriefText } from "@/modules/tasks/components/task-brief-text";
import { byFolderAndName, linkName, moveRedoneFiles, readHandin } from "@/modules/handin";
import { everyoneSent, readUploadCardForPage } from "@/modules/uploads";
import { TaskChat } from "@/modules/tasks/components/task-chat";
import { TaskHoldLine } from "@/modules/tasks/components/task-hold";
import { TaskMenu } from "@/modules/tasks/components/task-menu";
import { StagesNotTicked } from "@/modules/tasks/components/stages-left";
import { TaskNextStep } from "@/modules/tasks/components/task-next-step";
import { TaskRemind } from "@/modules/tasks/components/task-remind";
import { TaskSideDetails, TaskSideHead } from "@/modules/tasks/components/task-side";
import { TaskStages } from "@/modules/tasks/components/task-stages";
import {
  TaskPageFrame,
  TaskStatus,
  TaskTabs,
  TaskViewPanel,
  TaskViewProvider,
} from "@/modules/tasks/components/task-view";
import { RecordReadReceipt } from "@/modules/notifications-center";

import { loadTaskFormSetup } from "../task-form-setup";

import { loadNames, loadTask, TASK_BACK, UUID } from "./task";
import { UploadsDoneSummary } from "./uploads-done";
import { UploadsSlot } from "./uploads-slot";
import { redoChoice } from "./uploads-words";

/**
 * The tab names the task ("Test 4 · MaxOff") from its title alone (`getTaskTitle`, one column under
 * RLS): Next resolves metadata on a row's prefetch too, which must stay the loading boundary, never
 * the page's reads (P2 item 6). A task the reader may not see is "Task".
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return { title: (await getTaskTitle(id)) ?? "Task" };
}

/**
 * A task's page (4.4; Kickoff 4 decisions 26–32; PRODUCT §4.6, WORKFLOWS §3, ADR-0013), a
 * drill-down from Tasks, in its final layout (owner 22 Dec 2026, "Option B"): **the person's job
 * first, never more on it than today, and quiet**.
 *
 * - **The first line** says where and when: the state, a shoot's day, time and place, the deadline
 *   (red once it has passed) and, for the Crew, whose work it is.
 * - **The work** on the left: the files, the brief and the stages, each drawn for whoever reads it
 *   (the Crew's to work from, an Admin's to follow, the Owner's to check).
 * - **The right side** (from 50rem of content) never scrolls away: the viewer's one step
 *   (`TaskNextStep`), or one line on where the task stands and Remind, then **Details | Chat**,
 *   Chat first. Everything else is under ⋯, and every change in History.
 * - **One column and a phone** keep the views' bar (Work · Chat · Details, a view control: replaced,
 *   never history), the step at the foot of a phone, and Chat as its full-height view.
 *
 * RLS decides who sees it: anyone else gets the not-found screen. People are named by their first
 * name in passing (the chat, the small lines) and in full in Details and History; wherever a
 * freelancer's coordinator acted, both are named ("Ravi for Asha").
 */
export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  // The task's reads are keyed by the URL, so they start with the session check and are awaited
  // after it (ARCHITECTURE §19, `startEarly`). The names wait for the role and the task's reads (a
  // genuine dependency): the Owner and Admins read the whole directory, anyone else only the people
  // the task names (PROGRESS "4B mechanics" (1)).
  const reads = loadTask(id);
  startEarly(reads);
  const viewer = await requirePermission("tasks.work");
  const namesRead = loadNames(can(viewer.role, "team.view"), reads);
  startEarly(namesRead);
  // v4.5: the upload link, read beside the task (not after it) for anyone who may manage uploads;
  // the database answers only the Owner and the task's own Admins, so any other Admin gets none
  // (WORKFLOWS §5B.3).
  const uploadsRead = can(viewer.role, "uploads.manage") ? readUploadCardForPage(id) : null;
  if (uploadsRead) startEarly(uploadsRead);
  // v5.0: the task's files, read beside the task (keyed by the URL like the task's reads), so their
  // place does not wait one more round trip after the page's own reads.
  const handinRead = readHandin(id);
  startEarly(handinRead);
  const data = await reads;
  const { task } = data;
  if (!task) notFound();
  const directory = await namesRead;

  const names: Record<string, string> = Object.fromEntries(
    directory.map((member) => [member.id, displayName(member.fullName)]),
  );
  // Each person's photo comes with their name, in the same directory read (V5b-D).
  const faces: Record<string, AvatarPerson> = Object.fromEntries(
    directory.map((member) => [
      member.id,
      { id: member.id, name: displayName(member.fullName), avatarFileId: member.avatarFileId },
    ]),
  );
  // Somebody who has left is on the task until it is given to another person: Remind and what is still
  // waited for skip them, and the Owner and Admins read "left" behind the name while the task is open.
  const gone = new Set(
    directory.filter((member) => member.status === "deactivated").map((member) => member.id),
  );
  const open = task.state !== "completed" && task.state !== "cancelled";
  const left: ReadonlySet<string> = open && viewer.role !== "staff" ? gone : new Set<string>();
  const name = (memberId: string | null) => (memberId ? (names[memberId] ?? "Someone") : "Someone");
  // First names in passing (the chat, its head, the small lines); two people who share one keep an
  // initial.
  const shorten = nameShortener(Object.values(names));
  const shortNames: Record<string, string> = Object.fromEntries(
    Object.entries(names).map(([memberId, full]) => [memberId, shorten(full)]),
  );
  const shortName = (memberId: string) => shortNames[memberId] ?? "Someone";
  const shortOrYou = (memberId: string) => (memberId === viewer.id ? "you" : shortName(memberId));
  const people: PeopleIndex = Object.fromEntries(
    directory.map((member) => [
      member.id,
      {
        name: displayName(member.fullName),
        engagement: member.engagement,
        coordinatorId:
          data.coordinators[member.id] ??
          (data.ownFreelancers.includes(member.id) ? viewer.id : null),
      },
    ]),
  );
  const reader = { id: viewer.id, role: viewer.role, coordinates: data.ownFreelancers };
  const actions = taskActions(task, data.assignees, people, reader);
  const next = nextStep(actions);
  const more = moreSteps(actions, next);
  const deadline = relativeDeadline(task, systemClock());
  const when = whenAndWhere(task, systemClock());
  const active = activeAssignees(data.assignees).sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
  );
  const type = data.types.find((option) => option.id === task.taskTypeId) ?? null;
  // "Takes files" (v5.0; Settings, Task types) decides the Uploads place and Mark done's files line.
  const hasHandin = type?.hasHandin ?? true;
  const client = task.clientId
    ? (data.labels.find((label) => label.id === task.clientId) ?? null)
    : null;
  const definitions = data.definitions.filter(
    (definition) => definition.taskTypeId === null || definition.taskTypeId === task.taskTypeId,
  );
  const changeRequest =
    task.state === "changes_requested" ? latestChangeRequest(data.reviews) : null;
  const pair = (actorId: string | null, onBehalfOf: string | null) =>
    pairName(names, actorId, onBehalfOf);
  const admins = directory
    .filter(
      (member) =>
        member.role === "admin" && member.status === "active" && member.engagement === "permanent",
    )
    .map((member) => ({ id: member.id, name: displayName(member.fullName) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const doneFor = actions.done?.onBehalfOf ? name(actions.done.onBehalfOf) : null;
  const doneLabel = `${actions.done?.again ? "Mark done again" : "Mark done"}${doneFor ? ` for ${doneFor}` : ""}`;
  const commentFor = actions.commentFor.map((memberId) => ({ id: memberId, name: name(memberId) }));
  const selfOnTask = active.some((assignee) => assignee.memberId === viewer.id);
  // 6b.2: the Owner's own task (the route line) and Remind's hour, from what the page read.
  const ownerId = directory.find((member) => member.role === "owner")?.id ?? null;
  const remindAt = actions.remind ? remindAgainAt(data.activity, systemClock()) : null;
  // Whom Remind reaches (the others on the task), named on the button; unnamed, "everyone".
  const others = othersOn(active, reader).filter((assignee) => !gone.has(assignee.memberId));
  const remindNames = others.map((assignee) => shortNames[assignee.memberId]);
  const remindTo = remindWho(
    remindNames.every((one) => one !== undefined) ? (remindNames as string[]) : [],
  );

  // v1.9 W8: On hold stands for the state while held (the sample §1); Crew read it and the reason.
  const held = isOnHold(task);
  const finalApprover = can(viewer.role, "tasks.approve_final");
  const stateWords = held ? "On hold" : stateLabel(task, { finalApprover });
  const state = held ? <OnHoldBadge /> : <StatusBadge status={task.state} label={stateWords} />;
  // The steps that leave the task somewhere else: what the chip and the step's own place say the
  // moment the server has said yes, while the page is read again (`TaskViewProvider`'s `answered`).
  const answers: AnsweredStep[] = [
    ...(actions.done ? (["done"] as const) : []),
    ...(actions.review ? (["approved", "rejected"] as const) : []),
  ];
  const landed = answers.map((step) => ({
    step,
    task: taskAfter(task, data.assignees, people, step, {
      completes: actions.done?.completes ?? false,
      review: actions.review,
    }),
  }));
  const holds = holdActions(
    { id: viewer.id, role: viewer.role, canCreateTasks: can(viewer.role, "tasks.create") },
    task,
  );
  const resumeFacts = {
    taskId: task.id,
    title: task.title,
    dueAt: task.dueAt,
    dueLabel: formatDateTime(task.dueAt, "EEE d MMM"),
    needsDeadline: resumeNeedsDeadline(task, systemClock()),
  };
  // Whom a hold tells: the others on the task (WORKFLOWS §9 "Task put on hold").
  const told = remindNames.filter((one): one is string => one !== undefined);
  const holdTold =
    told.length === 0
      ? "Nobody else is on it to tell."
      : `${remindWho(told)} ${told.length === 1 ? "is" : "are"} told quietly.`;
  const hold = task.heldAt
    ? holdLine({
        since: formatIST(task.heldAt, "d MMM"),
        by: task.heldBy ? name(task.heldBy) : null,
        reason: task.holdReason,
      })
    : null;
  // One solid button a screen: the reader's step, or Resume; without either the end of the upload link
  // once everyone has sent, and else Send, with the chat beside the work.
  const free = next === null && !(hold !== null && holds.resume);
  const linkRead = uploadsRead ? await uploadsRead : null;
  const ending = linkRead?.kind === "card" && everyoneSent(linkRead.card);
  // Where the task stands, only while nothing waits for the viewer (their button says the rest); the
  // hold line says it for a held one, and a finished one says nothing.
  // The Crew aren't told who has left, so their line stays as it always read.
  const here =
    viewer.role === "staff"
      ? data.assignees
      : data.assignees.filter((assignee) => !gone.has(assignee.memberId));
  const leadLeft = !left.has(task.primaryOwnerId) ? null : actions.manage.edit ? "choose" : "say";
  const standing =
    next === null && hold === null ? standingLine(task, here, shortOrYou, leadLeft) : null;
  // v5.0 (owner 18 Dec 2026): the files are read with the page (their place awaits them too): the
  // reviewer ticks the latest version's files to redo, and files ticked in an earlier send-back whose
  // next version is now handed in move into "Earlier versions" after the response.
  const handinNow = hasHandin ? await handinRead : null;
  const latestHandedIn = handinNow?.versions.find((version) => version.handedIn) ?? null;
  const redoChoices =
    actions.review && latestHandedIn
      ? [
          ...latestHandedIn.files
            .filter((file) => file.handedIn && file.state === "done")
            .sort(byFolderAndName)
            .map(redoChoice),
          // v5.5: a pasted Drive link is one line, whatever is behind it; its folder moves whole.
          ...latestHandedIn.driveLinks
            .filter((link) => link.handedIn)
            .map((link) => ({ id: link.id, name: link.driveName ?? linkName(link), folder: null })),
        ]
      : [];
  if (
    handinNow?.versions.some((version) =>
      [...version.files, ...version.driveLinks].some(
        (one) => one.redoneIn !== null && !one.movedEarlier,
      ),
    )
  ) {
    after(() => moveRedoneFiles(task.id).catch(captureException));
  }
  // The one next step tops the right side on a laptop and is the sticky bar at a phone's foot: one
  // element, so its dialogs mount once.
  const stepBar = (
    <TaskNextStep
      taskId={task.id}
      dueAt={task.dueAt}
      // v5.5: with a pasted Drive link in it, late is when it was all there, never how long Google takes.
      judgedAt={handinNow?.judgedAt ?? null}
      next={next}
      done={actions.done}
      review={actions.review}
      names={names}
      approverName={task.approvingAdminId ? name(task.approvingAdminId) : null}
      primaryName={name(task.primaryOwnerId)}
      // On any type: someone may still be sending by a link from before "Takes files" went off.
      doneExtra={
        <>
          <StagesNotTicked
            taskId={task.id}
            left={data.stages.filter((stage) => !stage.doneAt).length}
          />
          <Suspense fallback={null}>
            <UploadsDoneSummary
              taskId={task.id}
              viewerId={viewer.id}
              onBehalfOf={actions.handin.onBehalfOf}
              read={handinRead}
            />
          </Suspense>
        </>
      }
      handin={hasHandin}
      redoChoices={redoChoices}
      waiting={next !== null && !isLocked(task.state) ? notNotedLine(others, shortName) : null}
      standsAfter={Object.fromEntries(
        landed.map((after) => [after.step, standingLine(after.task, here, shortOrYou, leadLeft)]),
      )}
    />
  );
  const remind =
    actions.remind && others.length > 0 ? (
      <TaskRemind
        taskId={task.id}
        againAt={remindAt}
        againLabel={remindAt ? remindAgainLabel(remindAt) : null}
        who={remindTo}
      />
    ) : null;

  // By their first names, the reader as "You" at the start of a line and "you" inside one.
  const written =
    (self: "You" | "you"): Pair =>
    (actorId, onBehalfOf) =>
      pairName({ ...shortNames, [viewer.id]: self }, actorId, onBehalfOf);
  const wrote = written("You");
  const lateReason = lateReasonNow(task, data.turns);
  // The task's one Uploads place (v5.5, `uploads-slot.tsx`), and under it what whoever handed those
  // files in wrote with them. The notes of the versions before are in the place's own panel.
  const handedInNow = hasHandin && isLocked(task.state) ? (data.submissions[0] ?? null) : null;
  const files = (
    <div key="files" className="flex min-w-0 flex-col gap-3 empty:hidden">
      <UploadsSlot
        task={task}
        viewer={viewer}
        read={handinRead}
        link={uploadsRead}
        hasHandin={hasHandin}
        people={people}
        assignees={active}
        crewOnTask={active.some(
          (assignee) =>
            directory.find((member) => member.id === assignee.memberId)?.role === "staff",
        )}
        handin={actions.handin}
        submissions={data.submissions}
        reviews={data.reviews}
        turns={data.turns}
        solid={free}
      />
      {handedInNow ? (
        <HandInNote
          who={wrote(handedInNow.submittedBy, handedInNow.onBehalfOf)}
          note={handedInNow.note}
          lateReason={lateReason}
        />
      ) : null}
    </div>
  );
  const work = workPanel({
    data,
    task,
    actions,
    pair,
    notes: hasHandin ? null : (
      <DoneNotes key="notes" data={data} task={task} written={written} lateReason={lateReason} />
    ),
    files,
    // Whoever works on the task, or for their freelancer on it, ticks its stages and reads the whole
    // brief, whatever state it is in. For anyone else the Owner's checklist is one row, an Admin's a
    // short one, and a long brief folds.
    look:
      viewer.role === "staff" || selfOnTask || actions.handin.onBehalfOf !== null
        ? "tick"
        : viewer.role === "owner"
          ? "fold"
          : "read",
  });
  const chat = await chatData({
    data,
    viewerId: viewer.id,
    names: shortNames,
    faces,
    active,
    hasHandin,
  });
  const activity = activityPanel({ data, names, viewerId: viewer.id });
  const details = detailsPanel({
    data,
    task,
    active,
    people,
    viewerId: viewer.id,
    name,
    pair,
    typeName: type?.name ?? null,
    clientName: client?.name ?? null,
    definitions,
    ownerId,
    left,
    faces,
  });

  return (
    <TaskViewProvider
      stateKey={[task.state, data.submissions.length, data.reviews.length].join("|")}
      solidTaken={free && ending}
      unread={chat.unread}
      newestAt={newestCommentAt(data.comments)}
    >
      <Suspense fallback={null}>
        <RecordReadReceipt entity="tasks" id={task.id} />
      </Suspense>
      {/* The tab names this task as the page lands, never a page seen earlier (Owner, 19 Dec). */}
      <TabTitle title={task.title} />
      {/* The two sides stand beside each other from 50rem (800 px) of content, a container query
          like Today's (DESIGN §Decisions): a 1280 laptop gets them, and 1100 with the sidebar open;
          a smaller window, half a screen or a tablet gets one column, read in the phone's order (the
          action box, then Uploads, Brief, Stages, then Details). Resizing only reflows: nothing is
          remounted. */}
      <TaskPageFrame>
        <div
          data-slot="task-page"
          className="flex min-w-0 flex-col gap-4 @min-[50rem]:flex-row @min-[50rem]:items-start @min-[50rem]:gap-8"
        >
          {/* The work's side; in one column its parts sit straight in the page, so the title bar
            and the views' bar stick for the whole page. */}
          <div className="contents @min-[50rem]:flex @min-[50rem]:min-w-0 @min-[50rem]:flex-1 @min-[50rem]:flex-col @min-[50rem]:gap-4">
            <DetailHeader
              back={TASK_BACK}
              title={task.title}
              // v5.0 layout (owner 18 Dec 2026): the title whole on a laptop, the state chip on the
              // line under it, and the role's action in the right column (a phone's sticky bar).
              titleLines="whole"
              menu={
                <>
                  {/* History, then ⋯: the one detail-header anatomy (v1.8 consistency sweep). */}
                  <HistorySheet arrival={HISTORY_ARRIVAL} description="Every change to this task">
                    {activity}
                  </HistorySheet>
                  <TaskMenu
                    task={task}
                    assignees={data.assignees}
                    clientName={client?.name ?? null}
                    setup={
                      actions.manage.edit
                        ? loadTaskFormSetup(viewer, undefined, active).catch(() => null)
                        : null
                    }
                    admins={admins}
                    manage={actions.manage}
                    changeApprover={actions.changeApprover}
                    addStage={actions.manage.stages && data.stages.length === 0}
                    more={more}
                    doneLabel={doneLabel}
                    hold={{ ...holds, told: holdTold, facts: resumeFacts }}
                  />
                </>
              }
              // Two header buttons (History and ⋯) beside the bell: at very large text the bell
              // wraps to a second row rather than pushing the bar past the screen's edge.
              className="mb-0 flex-wrap md:mb-0"
            />
            <section
              aria-label="Where the task stands"
              data-slot="task-summary"
              className="flex min-w-0 flex-col gap-2"
            >
              {/* A phone's bar keeps the title to one line with an ellipsis; the full title is here,
                wrapped (the truncation rule; the design gate, 23 Oct). Drawn from its data
                attribute, so the page's text and its accessible name hold the title once (the
                bar's heading). */}
              <p
                aria-hidden
                data-slot="task-title-full"
                data-title={task.title}
                className="text-lg leading-7 font-semibold tracking-tight break-words before:content-[attr(data-title)] md:hidden"
              />
              {/* The state as a chip, then where and when. On a laptop they share a line; a phone
                gives each its own (`max-md:contents`). Nothing shows without a value. */}
              <div
                data-slot="task-meta"
                className="max-md:contents md:flex md:min-w-0 md:flex-wrap md:items-center md:gap-x-3.5 md:gap-y-1"
              >
                <p
                  data-slot="task-glance"
                  className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                >
                  <TaskStatus
                    after={Object.fromEntries(
                      landed.map((after) => [
                        after.step,
                        <StatusBadge
                          key={after.step}
                          status={after.task.state}
                          label={stateLabel(after.task, { finalApprover })}
                        />,
                      ]),
                    )}
                  >
                    {state}
                  </TaskStatus>
                  {/* Only High and Urgent say so; Medium and Low show nothing (the Owner, 19 Dec
                      2026: a priority every task has is noise). */}
                  {task.priority === "high" || task.priority === "urgent" ? (
                    <span
                      data-slot="task-priority"
                      className="text-muted-foreground inline-flex items-center gap-1 text-xs"
                    >
                      <FlagIcon aria-hidden className="size-3.5 shrink-0" />
                      {PRIORITY_LABELS[task.priority]} priority
                    </span>
                  ) : null}
                </p>
                {/* A completed task looks finished: the day it was, no due date (v5.0 layout). */}
                {when.completedOn ? (
                  <p data-slot="task-completed-on" className="text-muted-foreground text-sm">
                    {when.completedOn}
                  </p>
                ) : null}
                {/* A shoot, visit or meeting says its day, time and place (owner 20 Dec 2026). */}
                {when.event ? (
                  <MetaLine slot="task-event" icon={<CalendarDaysIcon aria-hidden />}>
                    {when.event}
                  </MetaLine>
                ) : null}
                {when.place ? (
                  <MetaLine slot="task-place" icon={<MapPinIcon aria-hidden />} says="Place">
                    {when.place}
                  </MetaLine>
                ) : null}
                {when.deadline ? (
                  <MetaLine
                    slot="task-deadline"
                    icon={
                      when.deadline.overdue ? (
                        <CircleAlertIcon aria-hidden />
                      ) : (
                        <CalendarClockIcon aria-hidden />
                      )
                    }
                    overdue={when.deadline.overdue}
                  >
                    {when.deadline.text}
                  </MetaLine>
                ) : null}
                {/* The Crew see whose work it is without a tap; the Owner and Admins, in Details. */}
                {viewer.role === "staff" && client ? (
                  <MetaLine
                    slot="task-client"
                    icon={<BriefcaseIcon aria-hidden />}
                    says="Client"
                    quiet
                  >
                    {client.name}
                  </MetaLine>
                ) : null}
              </div>
              {hold ? (
                <TaskHoldLine
                  title={hold.title}
                  reason={
                    task.holdReason
                      ? { by: task.heldBy ? name(task.heldBy) : null, text: `"${task.holdReason}"` }
                      : null
                  }
                  // v2.0 X1 (the owner's walk): why the work waits shows to everyone who opens it.
                  note={HELD_WORK_NOTE}
                  facts={resumeFacts}
                  canResume={holds.resume}
                  solid={next === null}
                />
              ) : null}
              {/* A phone's line on where the task stands, and Remind under it; a laptop has both at
                the top of the right side. A step of the viewer's own is the bar at the foot, and
                says itself. */}
              {standing || remind ? (
                <div data-slot="task-next-box" className="max-md:contents md:hidden">
                  {standing ? (
                    <p data-slot="task-standing" className="text-sm break-words">
                      {standing}
                    </p>
                  ) : null}
                  {remind}
                </div>
              ) : null}
              {/* A type that takes files says why it came back in its Uploads place, on the version
                it is about; a type without one says it here. */}
              {changeRequest?.reason && !hasHandin ? (
                <div
                  data-slot="task-change-request"
                  className="bg-attention-soft flex flex-col gap-1 rounded-lg px-3 py-2 text-sm"
                >
                  <span className="text-attention text-xs font-medium">
                    {reviewerName(changeRequest, shortNames)} asked for changes
                  </span>
                  <LinkedText text={changeRequest.reason} />
                </div>
              ) : null}
              {task.state === "cancelled" && task.cancelledReason ? (
                <p
                  className="text-muted-foreground text-sm break-words"
                  data-slot="task-cancel-reason"
                >
                  Cancelled: {task.cancelledReason}
                </p>
              ) : null}
            </section>
            <TaskTabs
              quiet={isFinal(task.state)}
              context={{
                title: task.title,
                relative: deadline.relative,
                overdue: deadline.overdue,
              }}
            />
            <TaskViewPanel name="work" className="@max-[50rem]:order-2">
              {work}
            </TaskViewPanel>
          </div>
          {/* The right side (owner 22 Dec 2026): on a laptop it never scrolls away. The viewer's
            action, then the conversation to the foot of the screen, with Details taking turns with it
            in its head. In one column and on a phone its parts dissolve into the page: the step is a
            phone's sticky bar, and Chat and Details are the views' bar's. */}
          <div
            data-slot="task-side"
            className="soft:@min-[50rem]:mt-[calc(var(--app-top-bar-h)+0.25rem)] contents @min-[50rem]:sticky @min-[50rem]:top-[calc(var(--app-top-bar-h)+1.5rem)] @min-[50rem]:flex @min-[50rem]:h-[calc(100dvh-var(--app-top-bar-h)-3rem-var(--app-bands-h,0px))] @min-[50rem]:min-h-80 @min-[50rem]:w-[38%] @min-[50rem]:max-w-[26.25rem] @min-[50rem]:min-w-80 @min-[50rem]:shrink-0 @min-[50rem]:flex-col @min-[50rem]:gap-3 @min-[50rem]:self-start"
          >
            {/* Always in the page, because the step's windows live in it; gone from sight when it has
              nothing to say (a finished or held task, or a step that finished it a moment ago). */}
            <section
              aria-label="What is needed now"
              data-slot="task-now"
              className={cn(
                // A phone: its parts dissolve (the sticky bar). One column from md: the box tops the
                // work (order 1; the work, then Details, after it). Two sides: the right one's top.
                "md:border-border md:bg-action-box max-md:contents md:flex md:min-w-0 md:flex-wrap md:items-center md:justify-between md:gap-x-3 md:gap-y-2 md:rounded-lg md:border md:p-3 @max-[50rem]:order-1 @min-[50rem]:min-h-9 @min-[50rem]:shrink-0 @min-[50rem]:border-0 @min-[50rem]:bg-transparent @min-[50rem]:p-0",
                "md:has-[>[data-answered]:empty]:hidden",
                next === null && !standing && !remind && "md:hidden",
              )}
            >
              {standing ? (
                <p data-slot="task-standing" className="min-w-0 text-sm break-words max-md:hidden">
                  {standing}
                </p>
              ) : null}
              {stepBar}
              {remind ? <div className="ml-auto max-md:hidden">{remind}</div> : null}
            </section>
            <div
              data-slot="task-conversation"
              // As tall as the screen while there is a conversation; only its box to write in before
              // the first message, and only as tall as what Details says.
              className="@min-[50rem]:bg-card @min-[50rem]:border-border @min-[50rem]:shadow-raised @min-[50rem]:rounded-sheet contents @min-[50rem]:flex @min-[50rem]:min-h-0 @min-[50rem]:flex-1 @min-[50rem]:flex-col @min-[50rem]:overflow-hidden @min-[50rem]:border @min-[50rem]:has-[[data-bare=true]]:flex-initial @min-[50rem]:has-[[data-slot=task-panel-details][data-view=details]]:flex-initial"
            >
              <TaskSideHead empty={chat.messages.length === 0} quiet={isFinal(task.state)} />
              <TaskSideDetails>{details}</TaskSideDetails>
              <TaskChat
                taskId={task.id}
                taskTitle={task.title}
                messages={chat.messages}
                events={chat.events}
                more={data.earlierComments}
                firstUnread={chat.firstUnread}
                newestAt={newestCommentAt(data.comments)}
                people={chat.people}
                solidSend={free}
                forOptions={commentFor}
                defaultFor={selfOnTask ? null : (commentFor[0]?.id ?? null)}
                // The large chat's head (⤢, a laptop's): "Edit · chat with Asha", the state, and
                // when it is ("In progress · Overdue 4 days", "To do · Tomorrow · 10 am – 1 pm").
                enlargedLine={enlargedLine(
                  stateWords,
                  when.event && !deadline.overdue && !isFinal(task.state)
                    ? when.event
                    : deadline.relative,
                )}
              />
            </div>
          </div>
        </div>
      </TaskPageFrame>
    </TaskViewProvider>
  );
}

type TaskReads = Awaited<ReturnType<typeof loadTask>>;
type LoadedTask = NonNullable<TaskReads["task"]>;
type Pair = (actorId: string | null, onBehalfOf: string | null) => string;

/**
 * Work (decision 27), one order for every role and every state (v5.0 layout, owner 18 Dec 2026): the
 * files, the brief, the stages. Sections fold; they never move, and one with nothing in it isn't
 * there.
 */
function workPanel({
  data,
  task,
  actions,
  pair,
  notes,
  files,
  look,
}: {
  data: TaskReads;
  task: LoadedTask;
  actions: ReturnType<typeof taskActions>;
  pair: Pair;
  /** What was written at Mark done, where no Uploads place holds it (`DoneNotes`). */
  notes: ReactNode;
  /** The Uploads place and the note under it, or nothing. */
  files: ReactNode;
  /** Whose page it is (`TaskStages`): to work from, to follow or to check. */
  look: "tick" | "read" | "fold";
}): ReactNode {
  const locked = isLocked(task.state);
  // v1.9 W8: a held task's ticks wait for the resume (the hold line above says why).
  const held = isOnHold(task);
  const lockedNote = isFinal(task.state)
    ? task.state === "completed"
      ? "The task is complete."
      : "The task is cancelled."
    : held
      ? "On hold: the stages wait until the task is resumed."
      : locked
        ? "Locked while it's with the reviewers. Chat stays open."
        : actions.tick
          ? null
          : "The people on the task tick its stages.";

  const brief =
    task.description || task.purpose ? (
      <Section key="brief" title="Brief" slot="task-brief">
        {task.description ? (
          <TaskBriefText
            text={task.description}
            fold={look === "tick" ? null : briefFold(task.description)}
          />
        ) : null}
        {task.purpose ? (
          <dl className="text-sm">
            <Fact label="Purpose" stacked>
              <LinkedText text={task.purpose} />
            </Fact>
          </dl>
        ) : null}
      </Section>
    ) : null;

  const stages =
    data.stages.length > 0 || actions.manage.stages ? (
      <TaskStages
        key="stages"
        taskId={task.id}
        stages={data.stages.map((stage) => ({
          id: stage.id,
          name: stage.name,
          done: stage.doneAt !== null,
          doneLine: stage.doneAt
            ? `Ticked by ${pair(stage.doneBy, stage.onBehalfOf)}, ${formatDateTime(stage.doneAt)}`
            : null,
        }))}
        tick={actions.tick}
        canManage={actions.manage.stages}
        lockedNote={lockedNote}
        held={held}
        completed={task.state === "completed"}
        look={look}
      />
    ) : null;

  return [
    notes,
    files,
    brief,
    stages,
    // Said only when the empty files' place is all there is before it.
    <p
      key="empty"
      className="text-muted-foreground hidden text-sm [:first-child:empty+&]:block"
      data-slot="task-work-empty"
    >
      No brief or stages on this task.
    </p>,
  ];
}

/**
 * Whether a brief folds, by the widest line it can have: about 62 characters on a large phone and 120
 * on a large laptop. Narrower only has more to hide, so "Show all" always has something to show.
 */
function briefFold(text: string): BriefFold {
  return { phone: briefFolds(text, 62), laptop: briefFolds(text, 120) };
}

/**
 * What was written at Mark done on a type that takes no files (a meeting): with no Uploads place to
 * hold it, it leads the work while the task is with the reviewers or finished. Once the task is with
 * its people again, that is earlier work: one row to open, naming why it came back (B5).
 */
function DoneNotes({
  data,
  task,
  written,
  lateReason,
}: {
  data: TaskReads;
  task: LoadedTask;
  /** Whoever wrote a note, by their first name: "You", "Rohan", "You for Asha". */
  written: (self: "You" | "you") => Pair;
  /** Why the work now with the reviewers was late (`lateReasonNow`). */
  lateReason: string | null;
}) {
  const latest = data.submissions[0] ?? null;
  const reopened = reopenAfterHandIn(latest, data.turns);
  const stands = isLocked(task.state) && !reopened ? latest : null;
  const lateBy = lateReasonsByVersion(data.turns);
  const before = data.submissions.filter((submission) => submission !== stands);
  const said = before.some((one) => one.note !== null || lateBy[one.version] !== undefined);
  const earlier = reopened !== null || said ? before : [];
  return (
    <>
      {stands ? (
        <HandInNote
          who={written("You")(stands.submittedBy, stands.onBehalfOf)}
          note={stands.note}
          lateReason={lateReason}
        />
      ) : null}
      {earlier.length > 0 ? (
        <details data-slot="task-hand-in-earlier" className="group min-w-0">
          <summary className="text-muted-foreground focus-visible:ring-ring flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-sm break-words outline-none focus-visible:ring-2 md:min-h-(--button-h)">
            <ChevronRightIcon
              aria-hidden
              className="size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            <span className="min-w-0">
              {reopened ? earlierHandInLabel(reopened) : "Earlier notes"}
            </span>
          </summary>
          <ol className="flex min-w-0 flex-col gap-3 pt-1 pl-6" aria-label="Earlier notes">
            {earlier.map((submission) => (
              <li key={submission.id} className="flex min-w-0 flex-col gap-0.5 text-sm">
                <span className="text-muted-foreground text-xs break-words">
                  {submission.version > 1 ? `Version ${submission.version} · ` : ""}
                  Marked done by {written("you")(
                    submission.submittedBy,
                    submission.onBehalfOf,
                  )}, {formatDateTime(submission.at)}
                </span>
                {submission.note ? <LinkedText text={submission.note} /> : null}
                {lateBy[submission.version] ? (
                  <LinkedText
                    slot="task-late-reason"
                    lead={<span className="text-muted-foreground">Late: </span>}
                    text={lateBy[submission.version] ?? ""}
                  />
                ) : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </>
  );
}

/** The words that came with the work, and why it was late: "Rohan: Captions are burned in." */
function HandInNote({
  who,
  note,
  lateReason,
}: {
  who: string;
  note: string | null;
  lateReason: string | null;
}) {
  if (!note && !lateReason) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      {note ? (
        <LinkedText
          slot="task-hand-in-note"
          lead={<span className="text-muted-foreground">{who}: </span>}
          text={note}
        />
      ) : null}
      {lateReason ? (
        <LinkedText
          slot="task-late-reason"
          lead={<span className="text-muted-foreground">Late: </span>}
          text={lateReason}
        />
      ) : null}
    </div>
  );
}

/** One fact of the first line, its icon before it: a shoot's day, its place, the deadline, the client. */
function MetaLine({
  slot,
  icon,
  says,
  overdue,
  quiet = false,
  children,
}: {
  slot: string;
  icon: ReactNode;
  /** What the icon says, for a screen reader, where the words alone don't. */
  says?: string;
  /** The deadline's: red once it has passed. */
  overdue?: boolean;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      data-slot={slot}
      data-overdue={overdue}
      // The icon sits by the first line of a long one on a phone.
      className={cn(
        "flex min-w-0 items-start gap-1.5 text-sm md:items-center [&>svg]:size-4 [&>svg]:shrink-0 max-md:[&>svg]:mt-0.5",
        overdue ? "text-destructive font-medium" : "[&>svg]:text-muted-foreground",
        quiet && "text-muted-foreground",
      )}
    >
      {icon}
      <span className="min-w-0 break-words">
        {says ? <span className="sr-only">{says}: </span> : null}
        {children}
      </span>
    </p>
  );
}

/**
 * Chat's feed (decision 28; v1.8 V5b E): the latest page of messages and the task's small events,
 * worded for the reader ("You" for their own), the first unread one, the people on the task for
 * the panel's head, and the unread count. When every message held is unread and earlier ones
 * remain, the count is the database's own (`task_unread_counts`; 50+ unread, rare).
 */
async function chatData({
  data,
  viewerId,
  names,
  faces,
  active,
  hasHandin,
}: {
  data: TaskReads;
  viewerId: string;
  /** By their first names (`nameShortener`). */
  names: Record<string, string>;
  /** Each person's photo, from the same directory read as the names (V5b-D). */
  faces: Record<string, AvatarPerson>;
  active: { memberId: string; acknowledgedAt: string | null }[];
  hasHandin: boolean;
}) {
  const today = todayIST();
  const messages = chatMessages(data.comments, { viewerId, names, faces, today });
  const events = chatEvents(data.activity, { viewerId, names, today }, { hasHandin });
  const firstUnread = firstUnreadId(data.comments, data.lastRead, viewerId);
  let unread = unreadCount(data.comments, data.lastRead, viewerId);
  if (data.earlierComments && firstUnread !== null && firstUnread === data.comments[0]?.id) {
    unread = (await listUnreadCounts([data.task?.id ?? ""]))[data.task?.id ?? ""] ?? unread;
  }
  // The others first, then the reader: "Asha, You".
  const people = [...active]
    .sort((a, b) => Number(a.memberId === viewerId) - Number(b.memberId === viewerId))
    .map((assignee) => {
      const name = assignee.memberId === viewerId ? "You" : (names[assignee.memberId] ?? "Someone");
      return {
        id: assignee.memberId,
        name,
        face: faces[assignee.memberId] ?? { id: assignee.memberId, name, avatarFileId: null },
        noted: assignee.acknowledgedAt !== null,
        self: assignee.memberId === viewerId,
      };
    });
  return { messages, events, firstUnread, unread, people };
}

/** Activity (decision 29): every change as a sentence, ticks collapsed, the newest five first. */
function activityPanel({
  data,
  names,
  viewerId,
}: {
  data: TaskReads;
  names: Record<string, string>;
  viewerId: string;
}): ReactNode {
  const tickedStages = Object.fromEntries(
    data.stages.flatMap((stage) =>
      stage.doneAt ? [[Date.parse(stage.doneAt), stage.name] as const] : [],
    ),
  );
  const described = data.activity.flatMap((entry) => {
    const line = describeTaskActivity(entry, {
      names,
      types: Object.fromEntries(data.types.map((option) => [option.id, option.name])),
      clients: Object.fromEntries(data.labels.map((label) => [label.id, label.name])),
      tickedStages,
      viewerId,
    });
    return line ? [line] : [];
  });
  const lines = collapseTicks(described).map((line) => ({
    id: line.id,
    actor: line.actor,
    text: line.text,
    ...(line.note ? { note: line.note } : {}),
    at: line.at,
    atLabel: formatDateTime(line.at, "d MMM yyyy"),
  }));
  if (lines.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-slot="task-history-empty">
        No changes to show yet.
      </p>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <TaskActivityList lines={lines} />
      {/* The read stops at ACTIVITY_LIMIT entries; the note counts the changes they make. */}
      {data.activity.length >= ACTIVITY_LIMIT ? (
        <p className="text-muted-foreground text-xs" data-slot="task-history-limit">
          The latest {described.length} changes.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Details (decision 27): the people, each once, with a dot only on whoever hasn't noted the task,
 * then the client, the type, the approval route, who created it and the task's own fields.
 */
function detailsPanel({
  data,
  task,
  active,
  people,
  viewerId,
  name,
  pair,
  typeName,
  clientName,
  definitions,
  ownerId,
  faces,
  left,
}: {
  data: TaskReads;
  task: LoadedTask;
  active: readonly TaskReads["assignees"][number][];
  people: PeopleIndex;
  faces: Record<string, AvatarPerson>;
  /** Who has left, for whoever may read it. */
  left: ReadonlySet<string>;
  viewerId: string;
  name: (memberId: string | null) => string;
  pair: Pair;
  typeName: string | null;
  clientName: string | null;
  definitions: TaskReads["definitions"];
  ownerId: string | null;
}): ReactNode {
  // PP-task-3: People and About the task sit on one surface (no card in a card: the people are
  // divided rows inside it), the facts as aligned label and value pairs. On the right side the
  // surface is that side's own.
  return (
    <div
      data-slot="task-about-card"
      className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-4 rounded-lg border p-4 @min-[50rem]:rounded-none @min-[50rem]:border-0 @min-[50rem]:bg-transparent @min-[50rem]:shadow-none"
    >
      <Section title="People" slot="task-people">
        <ul className="divide-border -mx-1 divide-y">
          {active.map((assignee) => {
            const person = people[assignee.memberId];
            const freelancer = person?.engagement === "freelance";
            const noted = assignee.acknowledgedAt !== null;
            const notedBy =
              assignee.acknowledgedBy && assignee.acknowledgedBy !== assignee.memberId
                ? pair(assignee.acknowledgedBy, assignee.memberId)
                : null;
            return (
              <li
                key={assignee.memberId}
                data-slot="task-person"
                data-member={assignee.memberId}
                className="flex min-w-0 flex-col gap-0.5 px-1 py-2"
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium break-words">
                    <PersonAvatar
                      person={
                        faces[assignee.memberId] ?? {
                          id: assignee.memberId,
                          name: name(assignee.memberId),
                          avatarFileId: null,
                        }
                      }
                      size={20}
                    />
                    <span className="min-w-0">
                      {name(assignee.memberId)}
                      {assignee.memberId === viewerId ? " (you)" : ""}
                      {left.has(assignee.memberId) ? (
                        <span
                          className="text-muted-foreground font-normal"
                          data-slot="task-person-left"
                        >
                          {" "}
                          · left
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {noted || left.has(assignee.memberId) ? null : (
                    <StatusDot status="not_noted" tone="attention" label="Not noted" />
                  )}
                </div>
                <span className="text-muted-foreground pl-7 text-xs break-words">
                  {[
                    assignee.isPrimary ? "Primary owner" : null,
                    freelancer
                      ? person?.coordinatorId
                        ? `Freelancer · with ${person.coordinatorId === viewerId ? "you" : name(person.coordinatorId)}`
                        : "Freelancer"
                      : null,
                    noted && assignee.acknowledgedAt
                      ? `${notedBy ? `Noted by ${notedBy}` : "Noted"} ${formatDateTime(assignee.acknowledgedAt)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section title="About the task" slot="task-details">
        <dl
          data-slot="task-facts"
          className="grid min-w-0 grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm"
        >
          {clientName ? <Fact label="Client">{clientName}</Fact> : null}
          {typeName ? (
            <Fact label="Type">
              <span data-slot="task-type">{typeName}</span>
            </Fact>
          ) : null}
          <Fact label="Approval">
            <span data-slot="task-route">
              {routeLine(task, data.assignees, people, name, ownerId)}
            </span>
          </Fact>
          <Fact label="Created by">
            {name(task.createdBy)}, {formatDateTime(task.createdAt)}
          </Fact>
        </dl>
        <CustomFieldsView definitions={definitions} values={task.customFields} />
      </Section>
    </div>
  );
}

function Section({ title, slot, children }: { title: string; slot: string; children: ReactNode }) {
  const id = `${slot}-title`;
  return (
    <section aria-labelledby={id} data-slot={slot} className="flex min-w-0 flex-col gap-2">
      <h2 id={id} className="text-sm font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A label and its value. `stacked`: the label over its value (the brief's long texts); otherwise
 * a row of the parent `dl`'s two-column grid, so the labels and values line up (PP-task-3).
 */
function Fact({
  label,
  children,
  stacked = false,
}: {
  label: string;
  children: ReactNode;
  stacked?: boolean;
}) {
  if (!stacked) {
    return (
      <>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="min-w-0 break-words">{children}</dd>
      </>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
