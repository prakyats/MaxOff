"use client";

import { ChevronRightIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useId, useMemo, useState } from "react";

import { nameShortener } from "@/core/lib/short-name";
import { systemClock, todayIST } from "@/core/time";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { Label } from "@/core/ui/primitives/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";

import {
  busyLine,
  checksLine,
  lateBy,
  lateLine,
  type LeavingData,
  type LeavingPerson,
  type LeavingTask,
  NO_CHOICE,
  openTasks,
  peopleFor,
  personLabel,
  sharedLine,
  sharedSummary,
  takerOf,
  taskFacts,
  type TaskMove,
  taskMoves,
  todayLine,
  waitingRows,
} from "../domain/leaving";

import type { HandoverMove } from "./client-handover";
import { useKeptChoice } from "./kept-choices";

const QUIET = "text-muted-foreground text-xs";

function People({ people }: { people: readonly LeavingPerson[] }) {
  return people.map((person) => (
    <SelectItem key={person.id} value={person.id}>
      {personLabel(person)}
    </SelectItem>
  ));
}

/**
 * "Move Ravi's 7 open tasks to: [▾]" in the Owner's Deactivate window (owner 26 Dec 2026), the same
 * shape as the clients above it: one choice for all, or one per task. Reports the moves through
 * `onChange`: `null` while a task has nobody, so the red button waits.
 */
export function TaskHandover({
  member,
  data,
  clients,
  keep,
  onChange,
}: {
  member: { id: string; fullName: string };
  data: LeavingData;
  /** Who takes each client: offered first for that client's tasks, never chosen by itself. */
  clients: readonly HandoverMove[] | null;
  keep: string;
  onChange: (moves: TaskMove[] | null) => void;
}) {
  const [choice, setChoice] = useKeptChoice(keep, "tasks", NO_CHOICE);
  const allId = useId();
  // One clock for the window: what was late as it opened.
  const [now] = useState(() => systemClock().getTime());
  const moves = useMemo(() => taskMoves(data, choice), [data, choice]);
  useEffect(() => onChange(moves), [moves, onChange]);

  if (data.tasks.length === 0) return null;
  const { all, each, picks } = choice;
  // Somebody chosen before who can't take them any more reads as not chosen.
  const offered = (id: string) => (data.people.some((person) => person.id === id) ? id : "");
  const count = openTasks(data.tasks.length);
  const needsOne = data.tasks.some((task) => task.others.length === 0);
  const late = lateLine(data.tasks, now);
  const shared = each ? null : sharedSummary(data);
  const busy = each
    ? []
    : data.tasks.flatMap((task) => {
        const line = busyLine(data, task, takerOf(data, task, choice));
        return line ? [{ task, line }] : [];
      });

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3" data-slot="task-handover">
      <div className="flex flex-col gap-1.5">
        {needsOne ? (
          <>
            <Label htmlFor={allId}>
              Move {member.fullName}&apos;s {count} to
            </Label>
            <Select
              value={offered(all)}
              onValueChange={(next) => setChoice({ ...choice, all: next })}
            >
              <SelectTrigger id={allId} className="w-full">
                <SelectValue
                  placeholder={
                    data.tasks.length === 1 ? "Choose who takes it" : "Choose who takes them"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <People people={data.people} />
              </SelectContent>
            </Select>
          </>
        ) : (
          <p className="text-sm font-medium">
            {member.fullName}&apos;s {count}
          </p>
        )}
        {late ? <p className={QUIET}>{late}</p> : null}
        {shared ? <p className={QUIET}>{shared}</p> : null}
        {busy.map(({ task, line }) => (
          <p key={task.id} className="text-attention text-xs" data-slot="task-busy">
            {task.title}: {line}
          </p>
        ))}
      </div>
      {data.tasks.length > 1 || !needsOne ? (
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          onClick={() => setChoice({ ...choice, each: !each })}
          aria-expanded={each}
        >
          {each ? "One choice for all" : "Choose per task"}
        </Button>
      ) : null}
      {each ? (
        <ul className="flex flex-col gap-4" data-slot="task-handover-list">
          {data.tasks.map((task) => (
            <TaskRow
              key={task.id}
              id={`${allId}-${task.id}`}
              task={task}
              data={data}
              now={now}
              taker={takerOf(data, task, choice)}
              people={peopleFor(
                data,
                task,
                clients?.find((move) => move.clientId === task.clientId)?.adminId,
              )}
              onPick={(next) => setChoice({ ...choice, picks: { ...picks, [task.id]: next } })}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function TaskRow({
  id,
  task,
  data,
  now,
  taker,
  people,
  onPick,
}: {
  id: string;
  task: LeavingTask;
  data: LeavingData;
  now: number;
  taker: string;
  people: readonly LeavingPerson[];
  onPick: (memberId: string) => void;
}) {
  const late = lateBy(task, now);
  const shared = sharedLine(data, task, taker);
  const busy = busyLine(data, task, taker);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <Label htmlFor={id} className="min-w-0 break-words">
          {task.title}
        </Label>
        <p id={`${id}-facts`} className={QUIET}>
          {taskFacts(task, todayIST())}
          {late ? <span className="text-destructive"> · {late}</span> : null}
        </p>
        {task.handedIn ? <p className={QUIET}>Handed in, waiting for its check</p> : null}
      </div>
      <Select value={taker} onValueChange={onPick}>
        <SelectTrigger id={id} className="w-full" aria-describedby={`${id}-facts`}>
          <SelectValue placeholder="Choose who takes this task" />
        </SelectTrigger>
        <SelectContent>
          <People people={people} />
        </SelectContent>
      </Select>
      {shared ? <p className={QUIET}>{shared}</p> : null}
      {busy ? (
        <p className="text-attention text-xs" data-slot="task-busy">
          {busy}
        </p>
      ) : null}
    </li>
  );
}

/**
 * What comes to the Owner, what still waits for them (each line opens where it is decided) and what
 * deactivating now does to today's day. Information only: none of it holds the red button.
 */
export function StillWaiting({
  member,
  data,
  busy,
  onOpen,
}: {
  member: { id: string; fullName: string };
  data: LeavingData;
  /** The deactivation is on its way: no line leaves the window meanwhile. */
  busy: boolean;
  /** A line was tapped: the window closes and its choices are kept. */
  onOpen: () => void;
}) {
  const first = nameShortener([member.fullName, ...data.people.map((person) => person.name)])(
    member.fullName,
  );
  const checks = checksLine(first, data.checks);
  const rows = waitingRows(data, member.id, todayIST());
  const today = todayLine(first, data, todayIST());
  const headingId = useId();
  const router = useRouter();
  const pathname = usePathname();
  const person = `/people/${member.id}`;

  function open(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (busy) {
      event.preventDefault();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    onOpen();
    // Another tab of the page this window stands on takes its place in history, as the tabs do (§14.2 d).
    if (
      href.startsWith(`${person}/`) &&
      (pathname === person || pathname.startsWith(`${person}/`))
    ) {
      event.preventDefault();
      closeOverlaysThen(() => router.replace(href));
    }
  }

  return (
    <>
      {checks ? <p className="text-sm">{checks}</p> : null}
      {rows.length > 0 ? (
        <section
          className="flex flex-col gap-1.5"
          data-slot="still-waiting"
          aria-labelledby={headingId}
        >
          <h3 id={headingId} className="text-sm font-medium">
            Still waiting for you
          </h3>
          <ul className="divide-border divide-y rounded-md border">
            {rows.map((row, index) => (
              <li key={`${index} ${row.title}`}>
                <OverlayLink
                  href={row.href}
                  onClick={(event) => open(event, row.href)}
                  aria-disabled={busy || undefined}
                  className="focus-visible:ring-ring flex min-h-11 items-center gap-3 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset md:min-h-10"
                >
                  <span className="min-w-0 flex-1">{row.title}</span>
                  <span className="text-muted-foreground text-right">{row.fact}</span>
                  <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
                </OverlayLink>
              </li>
            ))}
          </ul>
          <p className={QUIET}>You can still do these after {first} has left.</p>
        </section>
      ) : null}
      {today ? (
        <p className="text-muted-foreground text-sm" data-slot="leaving-today">
          {today}
        </p>
      ) : null}
    </>
  );
}
