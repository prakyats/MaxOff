"use client";

import { Loader2Icon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import {
  PASTED_TEXT_MAX,
  type PastedLink,
  pastedLinkProblem,
  readPastedLink,
} from "@/core/drive/pasted-link";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ErrorText } from "@/core/ui/composites/error-text";
import { WholeName } from "@/core/ui/composites/quiet-row";
import { finePointer } from "@/core/ui/keyboard/pointer";
import { noteDismiss } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { Checkbox } from "@/core/ui/primitives/checkbox";
import { DialogFooter, DialogHeader, DialogTitle } from "@/core/ui/primitives/dialog";
import { Input } from "@/core/ui/primitives/input";
import { Label } from "@/core/ui/primitives/label";

import {
  cantCopyWords,
  foundWords,
  linkHelp,
  startedWords,
  startWords,
} from "../domain/drive-details";
import { linkName, linkWords, type ListedLink, notCopied } from "../domain/drive-rows";
import { typeLabel } from "../domain/files";

import { LinkActs, NotCopiedList } from "./drive-link-details";
import { LinkMark } from "./drive-link-rows";
import type { DriveLinks } from "./use-drive-links";

/** This many letters at once are no typing: a suggestion of the phone's keyboard, say. */
const PASTED_AT_ONCE = 10;
/** What a browser calls a paste and a drop (`InputEvent.inputType`). */
const PASTED = ["insertFromPaste", "insertFromDrop"];

/**
 * Paste a Drive link (v5.5, approved by the owner on 22 Dec 2026): the link is looked at as soon as it is in the
 * box and turns into what it is, the folder's or the file's name, how many files, how big. A folder asks for the
 * tick; a file needs none. One solid button, whose words say what it does. What is wrong with a link is said here,
 * under it, with what helps; ✕ takes it out for another.
 *
 * The link is in the task from the moment it is looked at, so closing this loses nothing: its row on the card
 * says that it isn't copied yet, and opens this again. Once its copy was asked for, ✕ here only makes room for
 * another link: leaving it out is its row's own ✕, which asks first.
 */
export function PasteStep({
  links,
  at,
  owner,
  onBack,
  onClose,
}: {
  links: DriveLinks;
  /** A link pasted before, to go on with. */
  at: string | null;
  owner: boolean;
  /** Null when there is no choice to go back to. */
  onBack: (() => void) | null;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  /** Changed by hand: a failure was about what stood there before, so its Retry goes with it. */
  const [edits, setEdits] = useState(0);
  const [id, setId] = useState(at);
  const [allIn, setAllIn] = useState(false);
  /** Why the link in the box won't do; `again`: MaxOff couldn't look just now, and may be asked once more. */
  const [problem, setProblem] = useState<{ words: string; again: boolean } | null>(null);
  const errorId = useId();
  const link = id === null ? null : (links.rows.find((one) => one.id === id) ?? null);
  /** False once this window is closed: an answer that comes later must not close the next one. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const looking = useAction(
    async (pasted: { text: string; id: string }) => {
      const answer = await links.paste(pasted);
      if ("problem" in answer) return setProblem({ words: answer.problem, again: answer.again });
      setId(answer.id);
      setText("");
      setAllIn(false);
    },
    { resetKey: edits },
  );
  const starting = useAction(async () => {
    if (!link) return;
    const said = startedWords(link, links.connected);
    if ((await links.start(link.id, said)) && here.current) onClose();
  });
  const removing = useAction(
    async () => {
      if (!link) return;
      const { done, started } = await links.leaveOut(link, true);
      if (done) setId(null);
      if (started) toast("Somebody has started copying this link, so it stays.");
    },
    { resetKey: id },
  );
  /** Nobody asked for its copy, or nothing will ever come of it. */
  const goes =
    link !== null &&
    (!link.started ||
      (link.state === "failed" && link.filesCopied === 0 && link.resumesAt === null));
  const makeRoom = () => (goes ? removing.run() : setId(null));

  function look(pasted: string) {
    const read = readPastedLink(pasted);
    if (!read.ok) return setProblem({ words: pastedLinkProblem(read.reason), again: false });
    setProblem(null);
    // As much of a long message as was read here for the link.
    looking.run({ text: pasted.slice(0, PASTED_TEXT_MAX), id: read.id });
  }

  /** Pasted: looked at (or refused) at once. Typed: only once it is sent, so half a link is never an error. */
  function change(next: string, how: string | undefined) {
    const atOnce =
      (how !== undefined && PASTED.includes(how)) || next.length - text.length >= PASTED_AT_ONCE;
    setText(next);
    setProblem(null);
    if (atOnce && next.trim() !== "") look(next);
    else setEdits((count) => count + 1);
  }

  const typed: PastedLink | null = text.trim() === "" ? null : readPastedLink(text);

  return (
    <form
      noValidate
      data-slot="uploads-paste"
      data-check={link ? linkWords(link, { owner, connected: links.connected }).status : undefined}
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (link) starting.run();
        else if (text.trim() !== "") look(text);
      }}
    >
      <DialogHeader>
        <DialogTitle>Paste a Drive link</DialogTitle>
      </DialogHeader>

      {link || looking.pending || (id !== null && links.awaited) ? (
        <Found
          link={link}
          links={links}
          owner={owner}
          goes={goes}
          removing={removing.pending}
          onRemove={makeRoom}
          allIn={allIn}
          onAllIn={setAllIn}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <Input
            autoFocus
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Drive link"
            data-slot="uploads-paste-field"
            aria-invalid={problem !== null || undefined}
            aria-describedby={problem !== null ? errorId : undefined}
            className="h-11 md:h-(--field-h)"
            placeholder="https://drive.google.com/…"
            value={text}
            onChange={(event) =>
              change(event.target.value, (event.nativeEvent as InputEvent).inputType)
            }
          />
          {problem ? <ErrorText id={errorId}>{problem.words}</ErrorText> : null}
        </div>
      )}

      <ActionStatus
        action={looking.pending || looking.failed ? looking : removing.failed ? removing : starting}
      />

      <DialogFooter className={onBack ? "max-md:grid max-md:grid-cols-[1fr_1.4fr]" : undefined}>
        {onBack ? (
          // As the upload link's step: back out of the step, its history entry with it (ARCHITECTURE §14.2 a).
          <Button
            type="button"
            variant="secondary"
            data-slot="uploads-back"
            onClick={(event) => {
              noteDismiss(event.nativeEvent);
              onBack();
            }}
          >
            Back
          </Button>
        ) : null}
        <MainButton
          first={at !== null}
          link={link}
          typed={typed?.ok === true && (problem === null || problem.again)}
          again={problem?.again === true}
          allIn={allIn}
          looking={looking.pending}
          starting={starting.pending}
          retrying={link !== null && links.busy.has(link.id)}
          removing={removing.pending}
          onRetry={() => link && void links.retry(link.id)}
          onAnother={makeRoom}
          onClose={onClose}
        />
      </DialogFooter>
    </form>
  );
}

/** The one solid button: what is left to do with the link, in its own words. */
function MainButton({
  first,
  link,
  typed,
  again,
  allIn,
  looking,
  starting,
  retrying,
  removing,
  onRetry,
  onAnother,
  onClose,
}: {
  /** The window opened at a link: its next step comes first for the keyboard, not the ✕ beside its name. */
  first: boolean;
  link: ListedLink | null;
  /** A whole Drive link is in the box, typed by hand. */
  typed: boolean;
  /** It was asked for, and MaxOff couldn't look at it just now. */
  again: boolean;
  allIn: boolean;
  looking: boolean;
  starting: boolean;
  retrying: boolean;
  removing: boolean;
  onRetry: () => void;
  onAnother: () => void;
  onClose: () => void;
}) {
  const next = startWords(link);
  if (next.does === "retry")
    return (
      <Button
        type="button"
        variant="primary"
        data-slot="uploads-drive-again"
        pending={retrying}
        pendingLabel="Trying again…"
        onClick={onRetry}
      >
        {next.words}
      </Button>
    );
  if (next.does === "another")
    return (
      <Button
        type="button"
        variant="primary"
        data-slot="uploads-paste-another"
        pending={removing}
        pendingLabel="One moment…"
        onClick={onAnother}
      >
        {next.words}
      </Button>
    );
  if (next.does === "close")
    return (
      // pending: none (it only closes the window, its history entry with it: ARCHITECTURE §14.2 a)
      <Button
        type="button"
        variant="primary"
        data-slot="uploads-paste-done"
        onClick={(event) => {
          noteDismiss(event.nativeEvent);
          onClose();
        }}
      >
        {next.words}
      </Button>
    );
  return (
    <Button
      type="submit"
      variant="primary"
      data-slot="uploads-start-copy"
      // A folder's tick has it: that comes before the button.
      autoFocus={first && !next.tick && finePointer()}
      disabled={link ? !link.canStart || next.wait === true || (next.tick && !allIn) : !typed}
      pending={starting || looking}
      pendingLabel={looking ? "Looking…" : "Starting…"}
    >
      {link || !typed ? next.words : again ? "Try again" : "Look at it"}
    </Button>
  );
}

/** The pasted link as what it is, and under it what to know before it is copied. */
function Found({
  link,
  links,
  owner,
  goes,
  removing,
  onRemove,
  allIn,
  onAllIn,
}: {
  link: ListedLink | null;
  links: DriveLinks;
  owner: boolean;
  /** ✕ takes the link out of the task; false: only out of the box. */
  goes: boolean;
  removing: boolean;
  onRemove: () => void;
  allIn: boolean;
  onAllIn: (next: boolean) => void;
}) {
  const viewer = { owner, connected: links.connected };
  const words = link ? linkWords(link, viewer) : null;
  const found = foundWords(link, viewer);
  const name = link ? linkName(link) : null;
  const waits = link === null || words?.status === "looking";
  const missed = link ? notCopied(link) : 0;
  const { tick } = startWords(link);
  // Trying again and the tick have their own place here; the rest are said under the link.
  const acts = link
    ? linkHelp(link, viewer).acts.filter((act) => act === "ask" || act === "check")
    : [];
  return (
    <>
      <div
        role="status"
        data-slot="uploads-found"
        className="border-border flex min-h-16 min-w-0 items-center gap-3 rounded-lg border py-2.5 pr-2 pl-3"
      >
        <span
          aria-hidden
          className="bg-muted text-foreground grid size-10 shrink-0 place-items-center rounded-md text-xs font-semibold"
        >
          {waits ? (
            <Loader2Icon className="size-5 animate-spin motion-reduce:animate-none" />
          ) : link?.kind === "file" && link.state !== "private" ? (
            typeLabel(name ?? "")
          ) : (
            <LinkMark link={link!} className="size-5" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-medium [overflow-wrap:anywhere] md:text-sm">
            {found.title === null ? <WholeName name={name ?? ""} /> : found.title}
          </span>
          {found.line ? (
            <span className="text-muted-foreground text-sm tabular-nums md:text-xs">
              {found.line}
            </span>
          ) : null}
        </span>
        {link?.canLeaveOut ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={goes ? "Take this link out" : "Paste another link"}
            data-slot="uploads-clear-link"
            disabled={removing}
            className="text-muted-foreground size-11 shrink-0 md:size-(--button-h)"
            onClick={onRemove}
          >
            <XIcon aria-hidden />
          </Button>
        ) : null}
      </div>
      {found.more ? (
        <p className="text-sm text-pretty" data-slot="uploads-found-more">
          {found.more}
        </p>
      ) : null}
      {link && missed > 0 && words?.status === "not_started" ? (
        <NotCopiedList link={link} lead={cantCopyWords(link)} />
      ) : null}
      {link && acts.length > 0 ? (
        <LinkActs
          link={link}
          acts={acts}
          busy={links.busy.has(link.id)}
          onRetry={() => void links.retry(link.id)}
        />
      ) : null}
      {tick && link?.canStart ? (
        <Label
          data-slot="uploads-all-in"
          className="flex min-h-11 items-center gap-3 leading-5 font-normal md:min-h-(--button-h)"
        >
          <Checkbox checked={allIn} onCheckedChange={(next) => onAllIn(next === true)} />
          All files are in this folder
        </Label>
      ) : null}
    </>
  );
}
