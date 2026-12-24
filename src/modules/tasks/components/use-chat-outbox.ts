"use client";

import { useEffect, useId, useState } from "react";

import { isSignedOutError } from "@/core/auth/signed-out";
import { isStaleDeployError } from "@/core/ui/action/stale-deploy";
import { ok } from "@/core/errors/result";
import { type ActionState, useAction } from "@/core/ui/action/use-action";
import { noteUnsent } from "@/core/ui/edit/typed-words";

import { addTaskComment } from "../actions/tasks";
import { type ChatMessage, type Outgoing, stillOutgoing } from "../domain/chat";

export type ChatOutbox = {
  /** One's own messages on their way, oldest first: drawn at the feed's foot. */
  outgoing: readonly Outgoing[];
  send: (body: string, onBehalfOf: string | null) => void;
  /** What the last send was refused for, or null. */
  refused: string | null;
  forgetRefusal: () => void;
  /** The send's state for the button and the line under it; Retry sends what has not arrived. */
  action: ActionState;
};

/**
 * One's own chat messages on their way (v5.0: shown in the feed the moment they are sent; v7.0: on a
 * weak signal). **In order, each once, none lost:** a message whose answer never came keeps its
 * place and its key, so Retry, or sending the next one, asks for it again first, and one that had
 * landed is not posted twice. Held by the chat, not its composer, so closing the phone's chat sheet
 * forgets nothing. The same when MaxOff answered that it doesn't know (`INTERNAL`: the database took too
 * long). A message that was **not sent** goes back into the box with those behind it
 * (`onRefused`): refused (the task is not theirs any more), or tapped while signed out or in a tab from
 * before an update, where the notice at the top says why.
 *
 * A new message is shown before the send runs: a state update inside the action's transition would
 * wait for the send to finish (the owner's walk, 18 Dec 2026).
 */
export function useChatOutbox(
  taskId: string,
  messages: readonly ChatMessage[],
  onRefused: (words: string) => void,
): ChatOutbox {
  const [sent, setSent] = useState<readonly Outgoing[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const outgoing = stillOutgoing(sent, messages);
  const unsaved = outgoing.filter((mine) => mine.savedId === null);
  // Kept by this page alone: MaxOff never loads it anew by itself while there are any.
  const id = useId();
  const waiting = unsaved.length > 0;
  useEffect(() => {
    noteUnsent(id, waiting);
    return () => noteUnsent(id, false);
  }, [id, waiting]);
  const has = (list: readonly Outgoing[], key: string) => list.some((mine) => mine.key === key);

  const action = useAction(
    async (...asked: Outgoing[]) => {
      // Retry asks for all of them again: those saved since are left out.
      const queue = asked.filter(({ key }) => has(unsaved, key) || !has(sent, key));
      for (const [at, { key, body, onBehalfOf }] of queue.entries()) {
        const giveBack = () => {
          const back = queue.slice(at);
          setSent((current) => current.filter((mine) => !has(back, mine.key)));
          onRefused(back.map((mine) => mine.body).join("\n"));
        };
        const result = await addTaskComment({
          taskId,
          body,
          onBehalfOf,
          requestKey: key,
        }).catch((error: unknown) => {
          if (isSignedOutError(error) || isStaleDeployError(error)) giveBack();
          throw error;
        });
        // No refusal (the database was given up on, or the line to it dropped): it may be there. It keeps
        // its place and its key, as after a lost connection, or its words in the box would be a second one.
        if (!result.ok && result.error.code === "INTERNAL") return result;
        if (!result.ok) {
          giveBack();
          setRefused(result.error.fieldErrors?.body?.[0] ?? result.error.message);
          return;
        }
        const savedId = result.data.id;
        setSent((current) =>
          current.map((mine) => (mine.key === key ? { ...mine, savedId } : mine)),
        );
      }
      return ok(null);
    },
    { creates: true, keyed: true },
  );

  return {
    outgoing,
    refused,
    forgetRefusal: () => setRefused(null),
    send: (body, onBehalfOf) => {
      if (action.pending) return;
      setRefused(null);
      // The same words typed again after a lost answer are that message, not a second one.
      if (unsaved.some((mine) => mine.body === body && mine.onBehalfOf === onBehalfOf)) {
        action.run(...unsaved);
        return;
      }
      const mine: Outgoing = {
        key: crypto.randomUUID(),
        body,
        onBehalfOf,
        afterMs: messages.at(-1)?.atMs ?? 0,
        savedId: null,
      };
      // Those whose saved message is in the feed are done with.
      setSent((current) => [...stillOutgoing(current, messages), mine]);
      action.run(...unsaved, mine);
    },
    // A lost answer whose message has come with the page since: nothing is left to retry.
    action: { ...action, failed: action.unanswered && !action.pending && unsaved.length > 0 },
  };
}
