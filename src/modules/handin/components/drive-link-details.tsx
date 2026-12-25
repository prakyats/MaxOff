"use client";

import { useState } from "react";
import { toast } from "sonner";

import { answered } from "@/core/ui/action/answered";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { DetailRow, RowTile } from "@/core/ui/composites/detail-row";
import { OpenElsewhere, WholeName } from "@/core/ui/composites/quiet-row";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import { shareOrCopy } from "@/core/ui/share-text";
import { toastResult } from "@/core/ui/toast";

import { driveLinkNotCopied } from "../actions/drive-links";
import {
  askTheSender,
  leftOutLinkNote,
  type LinkAct,
  linkFacts,
  type LinkHelp,
  linkHelp,
  linkNote,
  NOT_COPIED,
  notOpenWords,
} from "../domain/drive-details";
import type { DriveLink, NotCopied } from "../domain/drive-links";
import {
  linkName,
  type LinkWords,
  linkWords,
  type ListedLink,
  notCopied,
} from "../domain/drive-rows";
import { typeLabel } from "../domain/files";

import { copyHref, LeaveOutLink, LinkMark, linkTone } from "./drive-link-rows";
import type { DriveLinks } from "./use-drive-links";

const LINE = "border-border flex min-w-0 flex-col border-t first:border-t-0";
/** Under the name, in line with it. */
const UNDER = "pl-12";

/**
 * A task's pasted Google Drive links in the Uploads panel, one row each: how far, how much, whose it is, a bar
 * while it is copied, and, when it waits or stopped, why and what the viewer can do about it.
 */
export function DriveLinkDetails({
  links,
  owner,
  onCopy,
  onLeave,
}: {
  links: DriveLinks;
  owner: boolean;
  onCopy: (link: ListedLink) => void;
  onLeave: (link: ListedLink) => void;
}) {
  const viewer = { owner, connected: links.connected };
  return links.rows.map((link) => (
    <LinkDetail
      key={link.id}
      link={link}
      words={linkWords(link, viewer)}
      help={linkHelp(link, viewer)}
      busy={links.busy.has(link.id)}
      onCopy={() => onCopy(link)}
      onRetry={() => void links.retry(link.id)}
      onLeave={link.canLeaveOut ? () => onLeave(link) : null}
    />
  ));
}

const NOTHING_TO_DO: LinkHelp = { why: null, acts: [] };

/** The links of a version handed in before: as they are, nothing to do with them. */
export function EarlierLinks({ links }: { links: readonly ListedLink[] }) {
  return links.map((link) => (
    <LinkDetail
      key={link.id}
      link={link}
      words={{ ...linkWords(link, { owner: false, connected: true }), yours: false }}
      help={NOTHING_TO_DO}
    />
  ));
}

function LinkDetail({
  link,
  words,
  help,
  busy = false,
  onCopy,
  onRetry,
  onLeave = null,
}: {
  link: ListedLink;
  words: LinkWords;
  help: LinkHelp;
  busy?: boolean;
  onCopy?: () => void;
  onRetry?: () => void;
  onLeave?: (() => void) | null;
}) {
  const name = linkName(link);
  const copied = copyHref(link);
  const missed = notCopied(link);
  const done = words.status === "partly" || words.status === "in";
  return (
    <li className={LINE} data-slot="uploads-drive-link-details" data-state={words.status}>
      <DetailRow
        mark={
          <RowTile>
            {link.kind === "file" && link.state !== "private" ? (
              typeLabel(name)
            ) : (
              <LinkMark link={link} className="size-4" />
            )}
          </RowTile>
        }
        title={<WholeName name={name} />}
        line={linkFacts(link, words)}
        tone={linkTone(words)}
        note={marksOf(link)}
        bar={words.bar}
        action={
          <>
            {onLeave ? <LeaveOutLink name={name} disabled={busy} onClick={onLeave} /> : null}
            {done && copied ? (
              <OpenElsewhere href={copied} label={`Open ${name} in Drive`} className="-mr-3" />
            ) : link.url && (words.status === "partly" || help.acts.includes("ask")) ? (
              // To look at it oneself, or to fetch by hand what couldn't be copied.
              <OpenElsewhere
                href={link.url}
                label={`Open the pasted link: ${name}`}
                className="-mr-3"
              />
            ) : null}
          </>
        }
      />
      {help.why ? (
        <p
          // The line above has the colour, once.
          className={`${UNDER} text-muted-foreground pb-2 text-sm text-pretty`}
          data-slot="uploads-drive-why"
        >
          {help.why}
        </p>
      ) : null}
      {missed > 0 && done ? (
        <div className={`${UNDER} pb-2`}>
          <NotCopiedList link={link} />
        </div>
      ) : null}
      <LinkActs
        link={link}
        acts={help.acts}
        busy={busy}
        onCopy={onCopy}
        onRetry={onRetry}
        className={`${UNDER} pb-3`}
      />
    </li>
  );
}

const ACT_WORDS: Record<Exclude<LinkAct, "reconnect">, string> = {
  copy: "Copy the files",
  ask: "Ask the sender",
  check: "Check again",
  again: "Try again",
};

/** What can be done about a link, as buttons: the same ones in the panel and where it was pasted. */
export function LinkActs({
  link,
  acts,
  busy,
  onCopy,
  onRetry,
  className,
}: {
  link: DriveLink;
  acts: readonly LinkAct[];
  busy: boolean;
  onCopy?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  className?: string;
}) {
  if (acts.length === 0) return null;
  return (
    <div
      className={`flex min-w-0 flex-wrap gap-2 ${className ?? ""}`}
      data-slot="uploads-drive-acts"
    >
      {acts.map((act) =>
        act === "reconnect" ? (
          <OverlayLink
            key={act}
            href="/settings/drive"
            data-slot="uploads-drive-reconnect"
            className="text-foreground inline-flex min-h-11 items-center rounded-sm text-sm font-medium underline underline-offset-4 md:min-h-(--button-h)"
          >
            Reconnect
          </OverlayLink>
        ) : (
          <Button
            key={act}
            type="button"
            variant="secondary"
            className="h-11 md:h-(--button-h)"
            data-slot={`uploads-drive-${act}`}
            aria-label={`${ACT_WORDS[act]}: ${linkName(link)}`}
            pending={busy && (act === "check" || act === "again")}
            pendingLabel={act === "check" ? "Looking…" : "Trying again…"}
            onClick={act === "copy" ? onCopy : act === "ask" ? () => void askSender(link) : onRetry}
          >
            {ACT_WORDS[act]}
          </Button>
        ),
      )}
    </div>
  );
}

/** The phone's own share sheet with the words and the link; on a laptop they are copied, ready to send. */
async function askSender(link: DriveLink): Promise<void> {
  if (!link.url) return;
  const done = await shareOrCopy(askTheSender(link, link.url));
  if (done === "copied") toast.success("Message copied. Send it to whoever shared the link.");
  if (done === "failed") toast.error("Couldn't copy the message. Ask them yourself for now.");
}

/**
 * What of a link can't be, or wasn't, copied: how many, and one tap for which and why. Closed ones are only
 * counted: MaxOff is never told their names. `lead` says how many, where the row above doesn't.
 */
export function NotCopiedList({ link, lead = null }: { link: DriveLink; lead?: string | null }) {
  const [items, setItems] = useState<NotCopied[] | "loading" | "failed" | null>(null);
  const mayAsk = link.filesRefused > 0 && link.canListNotCopied;
  async function load() {
    setItems("loading");
    const read = await answered(() => driveLinkNotCopied({ linkId: link.id }));
    setItems(read.ok ? read.data : "failed");
    toastResult(read);
  }
  const listed = Array.isArray(items) ? items : null;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      {lead || (mayAsk && !listed) ? (
        <p className="flex min-w-0 flex-wrap items-center gap-x-2">
          {lead}
          {mayAsk && !listed ? (
            <button
              type="button"
              data-slot="uploads-see-not-copied"
              aria-label={items === null ? `See which: ${linkName(link)}` : undefined}
              disabled={items === "loading"}
              onClick={() => void load()}
              className="pressable text-muted-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 md:min-h-(--button-h)"
            >
              {items === "loading" ? "Loading…" : items === "failed" ? "Try again" : "See which"}
            </button>
          ) : null}
        </p>
      ) : null}
      {listed ? (
        <ul
          className="flex max-h-56 min-w-0 flex-col gap-2 overflow-y-auto py-1"
          aria-label="Not copied"
          data-slot="uploads-not-copied"
        >
          {listed.map((item, index) => (
            <li key={index} className="flex min-w-0 flex-col">
              <span className="[overflow-wrap:anywhere]">
                <WholeName name={item.name} />
              </span>
              <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                {[NOT_COPIED[item.reason], item.path].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
          {link.filesRefused > listed.length ? (
            <li className="text-muted-foreground text-xs">
              {`and ${(link.filesRefused - listed.length).toLocaleString("en-IN")} more`}
            </li>
          ) : null}
        </ul>
      ) : null}
      {link.notOpen > 0 ? (
        <p className="text-muted-foreground">{notOpenWords(link.notOpen, link.filesRefused > 0)}</p>
      ) : null}
    </div>
  );
}

/** What a reviewer should know about it, only when there is something. */
function marksOf(link: DriveLink) {
  const redo =
    link.redoneIn !== null ? `Redone in v${link.redoneIn}` : link.redo ? "To redo" : null;
  const note = linkNote(link);
  if (!redo && !note) return null;
  return (
    <>
      {note}
      {redo ? (
        <span className="mt-0.5 flex flex-wrap gap-1">
          <StatusBadge
            status="redo"
            tone={link.redoneIn === null ? "info" : "neutral"}
            label={redo}
          />
        </span>
      ) : null}
    </>
  );
}

/** The links left out of a version (`rows`; without it, of the one in view), with Put back until it is marked done. */
export function LeftOutLinks({
  links,
  rows = links.leftOut,
}: {
  links: DriveLinks;
  rows?: readonly ListedLink[];
}) {
  return rows.map((link) => {
    const name = linkName(link);
    const busy = links.busy.has(link.id);
    return (
      <li key={link.id} className={LINE} data-slot="uploads-left-out-link">
        <DetailRow
          mark={
            <RowTile>
              <LinkMark link={link} className="size-4" />
            </RowTile>
          }
          title={<WholeName name={name} />}
          line={linkFacts(link, linkWords(link, { owner: false, connected: links.connected }))}
          note={leftOutLinkNote(link)}
          action={
            link.canRetry ? (
              <Button
                variant="secondary"
                className="h-11 md:h-(--button-h)"
                data-slot="uploads-finish-link-cleanup"
                aria-label={`Try again: ${name}`}
                pending={busy}
                pendingLabel="Trying again…"
                onClick={() => void links.retry(link.id)}
              >
                Try again
              </Button>
            ) : link.canPutBack ? (
              <Button
                variant="secondary"
                className="h-11 md:h-(--button-h)"
                data-slot="uploads-put-back-link"
                aria-label={`Put back ${name}`}
                pending={busy}
                pendingLabel="Putting back…"
                onClick={() => void links.putBack(link.id, name)}
              >
                Put back
              </Button>
            ) : null
          }
        />
      </li>
    );
  });
}
