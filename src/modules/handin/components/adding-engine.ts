"use client";

import { SIGNED_OUT_STATUS } from "@/core/auth/signed-out";
import type { Result } from "@/core/errors/result";
import { postInBackground } from "@/core/http/background";
import { systemClock } from "@/core/time";
import { noteActionAnswer } from "@/core/ui/connection/app-updated";
import {
  createFileHasher,
  createUploadEngine,
  type OpenedSession,
  type SessionRefusal,
  type UploadEngine,
  type UploadItem,
  xhrSendChunk,
} from "@/core/upload";

import type { StartAnswer } from "../data/handin";

import { OTHER_PERSON } from "../domain/files";

import { type Adding, finished, publish, setId, setLeaving, setSend } from "./adding";
import { createHold, type HoldReason } from "./hold";

/** Each file's MD5 is read off the page's thread, once: a file sent again keeps the one it has. */
const hasher = createFileHasher();
const digests = new WeakMap<Blob, Promise<string | null>>();
function digestOf(file: Blob): Promise<string | null> {
  const digest = digests.get(file) ?? hasher(file);
  digests.set(file, digest);
  return digest;
}

/**
 * How long one call may take, as on the sender's page. A file's reports go one after the other, so one that
 * hangs would keep the last ("it's in") waiting, and the row at "Finishing…".
 */
const GIVE_UP_MS = 20_000;
const call = <T>(path: string, body: unknown) =>
  postInBackground<T>(path, body, { giveUpMs: GIVE_UP_MS });

/**
 * What MaxOff answered. No answer at all is thrown, so the engine asks again by itself, further and
 * further apart (a file whose end never arrives would stay "Uploading" there). So is a session that has
 * ended: the notice at the top says it (v7.5), and the files go on once the person is signed in again, from
 * another tab. And so is somebody else signed in here by now: the files wait for their own person, never
 * under the next one's name. A refusal is an answer.
 */
async function answered<T>(path: string, body: unknown): Promise<Result<T>> {
  const result = await call<T>(path, body);
  const signedOut = !result.ok && result.error.code === "UNAUTHENTICATED";
  if (result.ok || signedOut) noteActionAnswer(signedOut ? SIGNED_OUT_STATUS : 200);
  if (signedOut || (!result.ok && ["INTERNAL", OTHER_PERSON].includes(result.error.code)))
    throw new Error(`${path} got no answer`);
  return result;
}

/**
 * What sends the files of `adding.ts`, loaded after the page: the shared upload engine
 * (`core/upload`) told how a task's files are started, reported and finished. Each file goes straight
 * to Google; MaxOff's server opens its session and records what Google says.
 */
export function startEngine(adding: Adding): UploadEngine {
  const { taskId, onBehalfOf, viewerId } = adding;

  /** MaxOff has it already: it takes no new place among the six. */
  const isKnown = (key: string) => (adding.files.get(key)?.id ?? null) !== null;
  const hold = createHold<UploadItem>({
    release: (items) => engine.add(items),
    known: isKnown,
    onChange: () => publish(adding),
  });
  adding.hold = hold;

  /** It can't start for now: this file waits with the others and starts again by itself. */
  function waits(item: UploadItem, why: HoldReason): SessionRefusal {
    const send = adding.files.get(item.key)?.send;
    // ✕ was tapped before this answer came: waiting, it would come back by itself.
    if (send?.state === "refused" && send.refused === "left_out") return { refused: "left_out" };
    hold.add(item.key, item, why);
    return { refused: "limit" };
  }

  /** The server has this file's end: the page reads it again (its checks are the server's). */
  function settle(already?: string) {
    for (const listener of adding.settled) listener(already);
  }

  /**
   * When each pick was first asked about: an answer that is lost, or late, is asked for once more. By the wall clock,
   * which goes on while a phone sleeps.
   */
  const firstAsked = new WeakMap<UploadItem, number>();

  const engine = createUploadEngine({
    hashFile: digestOf,
    // A chunk's progress is told as it leaves the device; a stalled one is given up and sent again.
    sendChunk: xhrSendChunk,
    // Mark done waits for what MaxOff knows is on its way.
    askAgain: true,
    openSession: async (item, context): Promise<OpenedSession | SessionRefusal> => {
      const file = adding.files.get(item.key);
      const before = firstAsked.get(item);
      const unheard = before !== undefined && !file?.id;
      // Nothing more could start a moment ago: this one waits too, without asking. Not one whose answer was lost: it has
      // a row at MaxOff that this page can't tell from another, and that may have been left out meanwhile.
      const why = hold.reason();
      if (why && !unheard && !(why === "six_at_once" && isKnown(item.key))) return waits(item, why);
      if (before === undefined) firstAsked.set(item, systemClock().getTime());
      const result = await answered<StartAnswer>("/api/handin/start", {
        viewerId,
        taskId,
        name: item.file.name,
        relativePath: item.relativePath,
        size: item.file.size,
        mimeType: item.file.type || null,
        onBehalfOf,
        ...(context?.sessionGone ? { sessionGone: true } : {}),
        // The file this carries on with: somebody may have left it out while it was sent, or waited.
        ...(file?.id ? { fileId: file.id } : {}),
        ...(unheard ? { askedMsAgo: Math.max(0, systemClock().getTime() - before) } : {}),
      });
      // Stopped and picked again since: this answers the pick before, and the new one asks for itself.
      if (adding.items.get(item.key) !== item) return { refused: "left_out" };
      if (!result.ok) return { refused: "stopped" };
      const answer = result.data;
      if (answer.kind === "open" || answer.kind === "wait") {
        if (adding.leftOut.has(item.key)) {
          // Left out while its session was opening (the owner's re-walk, 19 Dec 2026): the server
          // leaves it out too, so it never holds Mark done; nothing is sent.
          const { fileId } = answer;
          setLeaving(adding, fileId, true);
          void call("/api/handin/leave-out", {
            viewerId,
            fileId,
            onBehalfOf,
          }).then((left) => {
            // Not left out after all: its row comes back with the page's next read.
            if (!left.ok) setLeaving(adding, fileId, false);
            settle();
          });
          return { refused: "left_out" };
        }
        if (!setId(adding, item.key, answer.fileId)) return { refused: "left_out" };
        if (answer.kind === "wait") return waits(item, answer.reason);
        hold.accepted();
        return { sessionUrl: answer.sessionUrl, fileId: answer.fileId, resumed: answer.resumed };
      }
      if (answer.kind === "already_added") {
        settle(file?.name ?? item.file.name);
        return { refused: "already_sent" };
      }
      // Six on their way as MaxOff counts them: one left out a moment ago, or another device's.
      if (answer.refused === "limit") return waits(item, "six_at_once");
      if (answer.refused === "left_out") settle();
      return { refused: answer.refused };
    },
    report: async (event) => {
      if (event.kind === "progress") {
        // A lost one is made good by the next.
        await call("/api/handin/progress", {
          viewerId,
          fileId: event.fileId,
          bytes: event.sent,
        });
        return;
      }
      if (event.kind === "done") {
        const result = await answered<{ state: "done" | "failed" }>("/api/handin/finish", {
          viewerId,
          fileId: event.fileId,
          driveFileId: event.driveFileId,
          localMd5: event.localMd5,
        });
        finished(adding, event.fileId, result.ok ? result.data.state : "not_taken");
      } else {
        const unreadable = event.reason.startsWith("unreadable");
        await answered("/api/handin/fail", {
          viewerId,
          fileId: event.fileId,
          reason: unreadable ? "unreadable" : "gave_up",
        });
      }
      settle();
    },
    onChange: (key, state) => {
      // For the engine a held file is refused; for the person it waits, and starts by itself.
      if (state.state === "refused" && hold.has(key))
        return setSend(adding, key, { state: "waiting" });
      // Google has it all; it is in once MaxOff has said so (`finished`).
      setSend(adding, key, state.state === "done" ? { state: "finishing" } : state);
    },
  });
  return engine;
}
