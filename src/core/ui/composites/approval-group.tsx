"use client";

import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import { type BulkOutcome, bulkSummary } from "@/core/errors/bulk";
import type { Result } from "@/core/errors/result";
import { cn } from "@/core/lib/utils";
import { UNDO_MS } from "@/core/ui/delayed-sends";
import {
  NETWORK_ERROR_CREATE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
} from "@/core/ui/action/network-error";
import { markLive } from "@/core/ui/navigation/attributes";
import { rereadByItself } from "@/core/ui/navigation/own-reread";
import { Button } from "@/core/ui/primitives/button";
import { describeError } from "@/core/ui/toast";
import { useDelayedSends } from "@/core/ui/use-delayed-sends";

import { approveHoldKey, reviewHoldKey } from "./approval-hold";
import { ConfirmDialog } from "./confirm-dialog";
import { type AvatarPerson, PersonAvatar } from "./person-avatar";
import {
  APPROVAL_LIST,
  APPROVAL_LIST_ACTION,
  APPROVAL_LIST_HEADING,
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
  APPROVAL_SHOW_ALL,
  CARD_ROW_TRAILING,
  LIST_ROW_MIN_H,
} from "./row-metrics";
import { RowIntent } from "./row-intent";
import { type ApprovalWaiting, CompactLine, WaitingWords } from "./compact-line";
import { StatusBadge } from "./status-badge";

/** The Owner's Approvals shows a long group's oldest three, then "Show all n" (owner 22 Dec 2026). */
const LIST_ROWS = 3;

/**
 * The groups he opened in full, for as long as MaxOff stays open: Back returns to the list as he left it,
 * with the row he came from in view (settled 22 Dec 2026, "Back returns to the same place"; put back on
 * 23 Dec). Module state, as each tab's own scroll (`tab-scroll.ts`): only a tap here fills it, and a
 * reload folds the groups again.
 */
const opened = new Set<string>();

/** One row waiting for a decision: what it is, whose, and where it stands. */
export type ApprovalRow = {
  id: string;
  title: string;
  /** Whose it is, where the row itself doesn't say (their own page): told with it on another screen. */
  whose?: string;
  /**
   * The second line. In the Owner's rows (`list`, `rows`) the row's one fact, what and when ("Absent ·
   * Thu 8 Oct"): short by design.
   */
  subtitle: string;
  /** The Owner's rows: what the person wrote with it, in full, on a quiet second line. */
  note?: string | undefined;
  /** An Admin's row (`group`): where it stands, a dot's status key and its word. */
  chip?: { status: string; label: string };
  /** The Undo toast's text, e.g. "Approved Asha's present". */
  approvedLabel: string;
  /** The row's own id on the page, for a link that lands on it (`/approvals#early-leave`). */
  anchor?: string | undefined;
  /** A marker beside the status, e.g. a task's unread comments (Kickoff 4 decision 28). */
  marker?: ReactNode;
  /**
   * The person the row is about (attendance, leave, extra work, expenses; a task's hand-in, #89):
   * their photo leads the row, or sits before the name in a compact row (20 px, V5b-D). Read with
   * the name or from the directory the page already holds, never per row.
   */
  avatar?: AvatarPerson | undefined;
  /**
   * How long it has waited for the decision ("Waiting 4 days") and its colour: muted, amber from a
   * day, red from three (the Owner's Today rows, `layout="rows"`; the words carry the meaning).
   */
  waiting?: ApprovalWaiting | undefined;
  /**
   * The Owner's rows: a button in Approve's place, for the decision that comes first ("Clear Late",
   * v7.2). Its caller draws it, with `APPROVAL_ROW_BUTTON`; approving is then in the panel.
   */
  first?: ReactNode;
  /** Why that first decision could not be taken, where the row says why an Approve was not. */
  firstError?: string | undefined;
};

export { type ApprovalWaiting, CompactLine, WaitingWords } from "./compact-line";

/**
 * One group of the Approvals screen (PRODUCT "Approvals", WORKFLOWS §1 "Settled in 2.4"), in the three
 * places something waits for a decision:
 *
 * - **`layout="list"`, the Owner's Approvals** (owner 22 Dec 2026, the calm rows): the heading with its
 *   count, then **one line a row**, a name and its one fact (`CompactLine`). A tap on the line opens the
 *   review, where the rest is; the one outlined button is **Approve**. A group whose decisions all need
 *   thought (Extra work, Expenses) passes no `approve`, and its rows end in ›. More than four rows show
 *   the oldest three, then **Show all n**, in place, and stay open while MaxOff does (`opened`). "Approve
 *   all…" is a quiet button beside the heading: nothing on the page is solid, the one solid Approve is
 *   in the panel.
 * - **`layout="rows"`, the Owner's Today** (owner 2026-10-09, walked 23 Dec 2026): the same line as `<li>`s
 *   for a list the caller draws, so every group's rows share one list with no headings, each with **one**
 *   outlined button: Approve, or Review where the decision needs the panel. No Approve all.
 * - **`layout="group"`, an Admin's Approvals**: every detail in the row and two actions, **Review** and
 *   **Approve** ("admins are supposed to approve only the tasks", owner 22 Dec 2026). The heading's
 *   **Approve all n** is the screen's one solid button (C2, ADR-0015); a single waiting row carries it.
 *
 * In all three:
 * - A single Approve fades the row in place and shows a 6-second Undo: the send is delayed
 *   (`DelayedSends`), and flushed at once when the page is hidden, left or unmounted. A send
 *   that fails puts the row back with its message.
 * - Approve all confirms with the count, sends **only the ids on screen when it asked** (one that
 *   arrives behind the question waits), has no Undo, and leaves every row that failed in place with its
 *   own message.
 * - **A tap made before the group's chunk has come is kept** (v7.1, ARCHITECTURE §14.2 l): the row's line and
 *   Review open the item; Approve approves it, once and with its Undo, and only if the row still says
 *   what it said (`approval-hold.ts`). Approve all, and every other decision, is never kept.
 *
 * Rows stay where they are until the server's refreshed list arrives, so nothing reshuffles
 * under the thumb; the waiting count is announced politely.
 */
export function ApprovalGroup<T>({
  id,
  heading,
  noun,
  rows,
  approve,
  approveAll,
  onApproved,
  onReview,
  layout,
  kind = "",
  byPerson = true,
  approveHandle,
  onIntent,
  headerAction,
  heldOutside,
  onHeld,
}: {
  /** Stable id for tests and the heading's `aria-labelledby`. */
  id: string;
  heading: string;
  /** "day" / "days", "request" / "requests": for "Approve all 7 days?". */
  noun: { one: string; other: string };
  rows: readonly ApprovalRow[];
  /**
   * Sends one approval. It may run while the page is being hidden or left, so it should outlive
   * the page (`postKeepalive`); a rejection (the network) is that row's error like any other.
   * Absent: the group is review-only (no Approve, no Approve all).
   */
  approve?: (id: string) => Promise<Result<T>>;
  /** Absent (or undefined: the Owner's Today preview, 6.2): no Approve all. */
  approveAll?: ((ids: string[]) => Promise<Result<BulkOutcome>>) | undefined;
  /** Runs when a single approval has been recorded (e.g. to show kept dates). */
  onApproved?: (id: string, data: T) => void;
  onReview: (id: string) => void;
  /** The Owner's Approvals, the Owner's Today (only the rows, for the caller's list), an Admin's. */
  layout: "list" | "rows" | "group";
  /** The rows' kind label in `layout="rows"`, with no heading over them: "Leave", "Expense". */
  kind?: string;
  /** The Owner's rows are titled by a person's name (false for tasks, titled by the work). */
  byPerson?: boolean;
  /**
   * Filled with "approve this row" while the group is on screen, so a Review sheet's Approve
   * (B4) takes the row's own path: the same send, delayed with its 6-second Undo.
   */
  approveHandle?: { current: ((id: string) => void) | null };
  /**
   * A row is about to be opened (the mouse rests on it, a press, or focus enters it; `RowIntent`): the
   * group's Review reads its context now, so the panel opens complete (PP-approvals-2).
   */
  onIntent?: (id: string) => void;
  /**
   * In place of "Approve all…": the group's own batch control (Approvals → Attendance, v4.7.2:
   * "Approve 5 on time…", the Owner's Today rule). It decides itself when it shows.
   */
  headerAction?: ReactNode;
  /** Rows a batch outside the group holds (approved, waiting out its Undo): shown faded. */
  heldOutside?: ReadonlySet<string> | undefined;
  /** The rows approved here, one at a time: a batch outside the group leaves them out. */
  onHeld?: (ids: ReadonlySet<string>) => void;
}) {
  // Faded rows: waiting to be sent, or sent and waiting for the refreshed list.
  const [heldHere, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const held: ReadonlySet<string> = heldOutside?.size
    ? new Set([...heldHere, ...heldOutside])
    : heldHere;
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  // Approve all's question, for the rows that stood there when it was asked.
  const [asking, setAsking] = useState<{ open: boolean; ids: string[] }>({ open: false, ids: [] });
  // `list`: a long group opens folded, unless he opened it before (`opened`) or the link that led here
  // names it (`?all=attendance`, from Today's "3 days proposed absent") or them all (`APPROVALS_IN_FULL`:
  // every way in but the tab itself). One shown in full stays so while the screen is open: a request that
  // arrives meanwhile never folds rows away under the thumb. The address is only read here, never
  // written: one changed by hand is unsafe beside a live refresh (docs/IDEAS.md, 23 Dec 2026, "Back can
  // stay on…").
  const named = useSearchParams().get("all");
  const short = rows.length <= LIST_ROWS + 1;
  const [unfolded, setUnfolded] = useState(
    short || named === id || named === "all" || opened.has(id),
  );
  if (short && !unfolded) setUnfolded(true);
  const unfold = () => {
    opened.add(id);
    setUnfolded(true);
  };
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();

  // The latest callbacks, for sends that fire after a re-render or while unmounting.
  const latest = useRef({ approve, onApproved, onHeld, onIntent, router, rows });
  useEffect(() => {
    latest.current = { approve, onApproved, onHeld, onIntent, router, rows };
  });
  // Left with an approval on its way: its row can't say any more how that ended.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  const [intent] = useState(() => new RowIntent((rowId) => latest.current.onIntent?.(rowId)));
  useEffect(() => () => intent.leave(), [intent]);
  useEffect(() => latest.current.onHeld?.(heldHere), [heldHere]);

  // The waiting sends live for as long as the group is on screen, and none is ever lost.
  const sends = useDelayedSends((rowId) => {
    // Sent: Undo can no longer take it back, so its toast goes (a hidden page pauses the
    // toast's own timer, and it would otherwise offer an Undo that does nothing).
    toast.dismiss(toastId(rowId));
    const failed = (message: string, noAnswer = false) => {
      setErrors((errors) => ({ ...errors, [rowId]: message }));
      setHeld((held) => without(held, rowId));
      if (left.current) {
        // All the row said: one person can have a day and a request waiting at once.
        const row = latest.current.rows.find((each) => each.id === rowId);
        const which = row && [row.whose, row.title, row.subtitle].filter(Boolean).join(" · ");
        // No row stands here to say it by itself once it has been read again: not that it wasn't approved.
        const said = noAnswer ? NETWORK_ERROR_CREATE_MESSAGE : message;
        if (which) toast.error(which, { description: said });
        else toast.error(said);
      }
      // It may have been approved all the same, or decided by somebody else: what is on screen and the counts
      // are read again, on whatever page the person is.
      if (left.current || noAnswer) {
        rereadByItself(() => latest.current.router.refresh(), {
          overForms: true,
          everywhere: true,
          afterFailure: true,
        });
      }
    };
    latest.current.approve?.(rowId).then(
      (result) => {
        if (!result.ok) {
          const { title, description } = describeError(result.error);
          failed(description ?? title);
          return;
        }
        latest.current.onApproved?.(rowId, result.data);
        latest.current.router.refresh();
      },
      // The network, or a page that went away mid-request: never a silent approval.
      () => failed(`${NETWORK_ERROR_MESSAGE} It was not approved.`, true),
    );
  });

  const waiting = rows.filter((row) => !held.has(row.id));

  useEffect(() => {
    if (!approveHandle) return;
    approveHandle.current = (rowId) => {
      const row = rows.find((candidate) => candidate.id === rowId);
      if (row && approve && !held.has(rowId)) approveOne(row);
    };
    return () => {
      approveHandle.current = null;
    };
  });

  function approveOne(row: ApprovalRow) {
    setErrors((current) => omit(current, row.id));
    setHeld((current) => new Set(current).add(row.id));
    sends.schedule(row.id);
    toast(row.approvedLabel, {
      id: toastId(row.id),
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (sends.undo(row.id)) {
            setHeld((current) => without(current, row.id));
          } else {
            toast("Already sent", { description: "Undo came too late: it was approved." });
          }
        },
      },
    });
  }

  async function approveEveryone(): Promise<boolean> {
    if (!approveAll) return true;
    const ids = asking.ids.filter((rowId) => waiting.some((row) => row.id === rowId));
    if (ids.length === 0) return true;
    const result = await approveAll(ids);
    if (!result.ok) {
      const { title, description } = describeError(result.error);
      toast.error(title, description ? { description } : undefined);
      return true;
    }
    const outcome = result.data;
    setHeld((current) => new Set([...current, ...outcome.done]));
    setErrors((current) => {
      const next = { ...current };
      for (const id of outcome.done) delete next[id];
      for (const failure of outcome.failed) next[failure.id] = failure.message;
      return next;
    });
    const summary = bulkSummary(outcome, "approved");
    const extra = outcome.note ? { description: outcome.note } : undefined;
    if (outcome.failed.length > 0) toast.warning(summary, extra);
    else toast.success(summary, extra);
    return true;
  }

  if (rows.length === 0) return null;
  const compactRow = (row: ApprovalRow) => (
    <CompactRow
      key={row.id}
      row={row}
      group={id}
      // Under its own heading a row never repeats the kind.
      kind={layout === "rows" ? kind : ""}
      byPerson={byPerson}
      held={held.has(row.id)}
      error={errors[row.id] ?? row.firstError}
      onReview={() => onReview(row.id)}
      onApprove={approve ? () => approveOne(row) : null}
      review={layout === "rows" && !approve}
      intent={onIntent ? intentHandlers(intent, row.id) : undefined}
    />
  );
  if (layout === "rows") return <>{rows.map(compactRow)}</>;

  const headingId = `approvals-${id}-heading`;
  const count = waiting.length;
  // Never one row alone behind "Show all n".
  const folds = !unfolded;

  /** The rest of the rows, in place; the first of them takes the focus its button leaves. */
  function showAll() {
    flushSync(unfold);
    listRef.current
      ?.querySelectorAll<HTMLButtonElement>('[data-slot="approval-row-open"]')
      [LIST_ROWS]?.focus({ preventScroll: true });
  }

  const ask = () => setAsking({ open: true, ids: waiting.map((row) => row.id) });
  const asked = asking.ids.length;
  const confirm = (
    <ConfirmDialog
      open={asking.open}
      onOpenChange={(open) => setAsking((current) => ({ ...current, open }))}
      title={`Approve all ${asked} ${asked === 1 ? noun.one : noun.other}?`}
      description="Each is approved as it was sent. There is no undo for approving all at once."
      confirmLabel={`Approve ${asked}`}
      approve
      onConfirm={approveEveryone}
    />
  );

  if (layout === "list") {
    return (
      <section aria-labelledby={headingId} data-slot="approval-group" data-group={id}>
        <ApprovalListHeading id={headingId} heading={heading} count={count}>
          {count > 1 && approve && approveAll ? (
            <Button
              variant="ghost"
              size="sm"
              commits
              opens
              className={APPROVAL_LIST_ACTION}
              onClick={() => {
                // What is approved is on screen, and so is any row that could not be.
                unfold();
                ask();
              }}
            >
              Approve all…
            </Button>
          ) : (
            // Its own rule for when it shows (it may hold rows of its own while its Undo runs).
            headerAction
          )}
        </ApprovalListHeading>
        <ul ref={listRef} className={APPROVAL_LIST}>
          {(folds ? rows.slice(0, LIST_ROWS) : rows).map(compactRow)}
          {folds ? (
            <li>
              <button
                type="button"
                data-slot="approval-show-all"
                onClick={showAll}
                className={cn(
                  "pressable-row focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  APPROVAL_SHOW_ALL,
                )}
              >
                Show all {rows.length}
                <ChevronDownIcon aria-hidden className="text-faint size-4 shrink-0" />
              </button>
            </li>
          ) : null}
        </ul>
        {confirm}
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} data-slot="approval-group" data-group={id}>
      {/* Wraps under large system text: "Approve all" drops under the heading (§14.2 i). */}
      <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="text-muted-foreground text-sm font-medium">
          {heading}{" "}
          <span className="tabular-nums" aria-live="polite" data-slot="approval-count">
            {count}
          </span>
          <span className="sr-only"> waiting</span>
        </h2>
        {count > 1 && approve && approveAll ? (
          <Button
            variant="approve"
            size="sm"
            commits
            opens
            className={CARD_ROW_TRAILING}
            onClick={ask}
          >
            Approve all {count}
          </Button>
        ) : (
          (headerAction ?? null)
        )}
      </div>
      <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
        {rows.map((row) => {
          const isHeld = held.has(row.id);
          const error = errors[row.id];
          return (
            <li
              key={row.id}
              data-slot="approval-row"
              data-state={isHeld ? "approved" : "waiting"}
              {...(onIntent ? intentHandlers(intent, row.id) : undefined)}
              className={cn(
                "flex flex-col gap-2 px-4 py-3 transition-opacity duration-300 md:flex-row md:items-center md:gap-4",
                LIST_ROW_MIN_H,
                isHeld && "opacity-50",
              )}
            >
              {/* The one row anatomy (FINAL 5): the person's photo (V5b-D), the title with its
                  chat count, the muted meta line and how long it has waited; on the right the
                  state as a chip, then the row's two actions. */}
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {row.avatar ? <PersonAvatar person={row.avatar} size={20} /> : null}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span data-slot="approval-title" className="min-w-0 truncate font-medium">
                      {row.title}
                    </span>
                    {row.marker}
                  </div>
                  <span
                    data-slot="approval-detail"
                    className="text-muted-foreground truncate text-sm"
                  >
                    {row.subtitle}
                  </span>
                  {/* The same context as Today's compact row and the Review panel (B4, V3). */}
                  {row.waiting && !isHeld ? <WaitingWords waiting={row.waiting} /> : null}
                  {error ? (
                    <span
                      data-slot="approval-error"
                      role="status"
                      className="text-destructive text-sm"
                    >
                      {error}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 *:flex-1 md:*:flex-none">
                {row.chip ? (
                  <StatusBadge
                    status={isHeld ? "approved" : row.chip.status}
                    label={isHeld ? "Approved" : row.chip.label}
                    className="max-w-full flex-none! self-center"
                  />
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  data-hold-tap={reviewHoldKey(id, row.id)}
                  ref={markLive}
                  onClick={() => onReview(row.id)}
                  disabled={isHeld}
                >
                  Review
                </Button>
                {approve ? (
                  // PP-approvals-1: the one waiting row carries its solid Forest Approve; with two
                  // or more, "Approve all n" above is the solid one (one solid per layer).
                  <Button
                    type="button"
                    variant={count === 1 && rows.length === 1 ? "approve" : "secondary"}
                    commits
                    data-hold-tap={approveHoldKey(id, row)}
                    ref={markLive}
                    onClick={() => approveOne(row)}
                    disabled={isHeld}
                  >
                    Approve
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {confirm}
    </section>
  );
}

/**
 * A group's heading on the Owner's Approvals: "Attendance · 14" and its quiet batch button. Under
 * large system text the button drops below the heading (§14.2 i).
 */
export function ApprovalListHeading({
  id,
  heading,
  count,
  children,
}: {
  id: string;
  heading: string;
  count: number;
  /** "Approve all…", when the group has one. */
  children?: ReactNode;
}) {
  return (
    <div className={APPROVAL_LIST_HEADING}>
      <h2 id={id} className="text-sm font-medium">
        {heading}
        <span aria-hidden className="text-muted-foreground font-normal">
          {" · "}
        </span>
        <span
          className="text-muted-foreground font-normal tabular-nums"
          aria-live="polite"
          data-slot="approval-count"
        >
          {count}
        </span>
        <span className="sr-only"> waiting</span>
      </h2>
      {children}
    </div>
  );
}

/**
 * One waiting item as the Owner's row (`list`, `rows`): the row itself opens the review; the one button
 * beside it approves (with Undo). When the decision needs the review, a row of Approvals has no button
 * and ends in ›, and Today's has the same outline saying Review. The words are `CompactLine`'s: the name
 * or title, its one fact ("Absent · Thu 8 Oct"), and from a day how long it has waited ("Waiting 1 day"
 * amber, red from three). The button is the neutral outline in every row (§14.1: no solid button
 * repeated down a list). At the default text size the row is `APPROVAL_ROW_MIN_H` tall, so the loading
 * screen traces it (`ApprovalRowsSkeleton`).
 */
function CompactRow({
  row,
  group,
  kind,
  byPerson,
  held,
  error,
  onReview,
  onApprove,
  review,
  intent,
}: {
  row: ApprovalRow;
  group: string;
  kind: string;
  byPerson: boolean;
  held: boolean;
  error: string | undefined;
  onReview: () => void;
  onApprove: (() => void) | null;
  /** With no Approve: a Review button (Today) instead of ›. */
  review: boolean;
  intent: ReturnType<typeof intentHandlers> | undefined;
}) {
  const waiting = held ? { label: "Approved", tone: "muted" as const } : row.waiting;
  const onlyOpens = !onApprove && !review;
  return (
    <li
      id={row.anchor}
      data-slot="approval-row"
      data-group={group}
      data-member={row.avatar?.id}
      data-state={held ? "approved" : "waiting"}
      {...intent}
      className={cn(
        "flex min-w-0 items-center gap-x-3 transition-opacity duration-300",
        row.anchor && "scroll-mt-20",
        !onlyOpens && "pr-4",
        APPROVAL_ROW_MIN_H,
        APPROVAL_ROW_WRAP,
        held && "opacity-50",
      )}
    >
      <button
        type="button"
        onClick={onReview}
        disabled={held}
        data-hold-tap={`open:${group}:${row.id}`}
        ref={markLive}
        data-slot="approval-row-open"
        className={cn(
          "pressable-row focus-visible:ring-ring flex items-center gap-2 self-stretch py-2 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
          APPROVAL_ROW_WORDS,
          onlyOpens && "pr-4",
        )}
      >
        <CompactLine
          kind={kind}
          avatar={row.avatar}
          title={row.title}
          marker={held && row.first ? undefined : row.marker}
          detail={row.subtitle}
          note={row.note}
          error={error}
          waiting={waiting}
          person={byPerson}
        />
        {onlyOpens ? <ChevronRightIcon aria-hidden className="text-faint size-4 shrink-0" /> : null}
      </button>
      {row.first && !held ? (
        row.first
      ) : onApprove ? (
        <Button
          type="button"
          variant="secondary"
          commits
          data-hold-tap={approveHoldKey(group, row)}
          ref={markLive}
          onClick={onApprove}
          disabled={held}
          data-slot="approval-approve"
          className={APPROVAL_ROW_BUTTON}
        >
          Approve
        </Button>
      ) : review ? (
        <Button
          type="button"
          variant="secondary"
          data-hold-tap={reviewHoldKey(group, row.id)}
          ref={markLive}
          onClick={onReview}
          disabled={held}
          className={APPROVAL_ROW_BUTTON}
        >
          Review
        </Button>
      ) : null}
    </li>
  );
}

const toastId = (rowId: string) => `approve-${rowId}`;

/** A row's "about to open" signals: the mouse resting on it, a press, focus entering. */
function intentHandlers(intent: RowIntent, rowId: string) {
  const now = () => intent.now(rowId);
  return {
    onPointerEnter: () => intent.enter(rowId),
    onPointerLeave: () => intent.leave(),
    onPointerDown: now,
    onFocus: now,
  };
}

function without(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  next.delete(id);
  return next;
}

function omit(record: Readonly<Record<string, string>>, id: string): Record<string, string> {
  const next = { ...record };
  delete next[id];
  return next;
}
