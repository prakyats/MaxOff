"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { UNDO_MS } from "@/core/ui/delayed-sends";
import { postKeepalive } from "@/core/ui/keepalive";
import { describeError } from "@/core/ui/toast";
import { useDelayedSends } from "@/core/ui/use-delayed-sends";

import type { ReadyProject } from "../domain/projects";

import { toastReadyToComplete } from "./ready-toast";

/** The route behind the delayed send: it outlives the page (a keepalive request). */
export const MARK_DONE_URL = "/api/client-work/mark-done";

export type UndoSendConfig = {
  url: string;
  /** The request body for one item. */
  body: (itemId: string) => unknown;
  /** The toast while Undo is offered: "Marked Reel 1 done". */
  said: (title: string) => string;
  /** What did not happen when the send failed on the network: "It was not marked done." */
  notDone: string;
  /** Undo after the send left: "Undo came too late: it was marked done." */
  tooLate: string;
  /** Keeps each item's toast apart: "item-done". */
  toastKey: string;
  /**
   * "Complete project" on the "All deliverables done" toast (a one-time project's last
   * deliverable marked done without completing it). Without it the toast opens the project.
   */
  onReady?: (project: ReadyProject) => void;
  /**
   * The server's list has the answer: it no longer shows this one as open. It is let go then, so one that is
   * reopened later in the same visit comes back whole, with its button.
   */
  settled: (itemId: string) => boolean;
};

export type UndoSends = {
  /** Items inside their Undo window or sent and waiting for the refreshed list: drawn faded. */
  held: ReadonlySet<string>;
  /** A failed send's message per item, under its row. */
  errors: Readonly<Record<string, string>>;
  start: (itemId: string, title: string) => void;
};

/**
 * **Instant, with the 6-second Undo** (WORKFLOWS §1 "Settled in 2.4"; the client-work rows'
 * Mark done, which approves since amendment D3, as Approvals' Approve): nothing is sent until the Undo toast has gone
 * (`useDelayedSends`), Undo drops it, and every send still waiting leaves at once when the app is
 * hidden, left or the list unmounts, so nothing is ever lost. A held row stays, faded, until the
 * server's refreshed list arrives; a failed send puts the row back with its message.
 */
export function useUndoSends(config: UndoSendConfig): UndoSends {
  const router = useRouter();
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  // The list that says so has been drawn: nothing on screen changes with it.
  const answered = [...held].filter(config.settled);
  if (answered.length > 0) {
    setHeld((current) => new Set([...current].filter((itemId) => !answered.includes(itemId))));
  }
  const latest = useRef({ router, config });
  useEffect(() => {
    latest.current = { router, config };
  });

  const release = (itemId: string) =>
    setHeld((current) => {
      const next = new Set(current);
      next.delete(itemId);
      return next;
    });
  const sends = useDelayedSends((itemId) => {
    const { config: now } = latest.current;
    toast.dismiss(`${now.toastKey}-${itemId}`);
    const failed = (message: string) => {
      setErrors((shown) => ({ ...shown, [itemId]: message }));
      release(itemId);
    };
    postKeepalive<{ ready?: ReadyProject | null } | null>(now.url, now.body(itemId)).then(
      (result) => {
        if (!result.ok) {
          const { title, description } = describeError(result.error);
          failed(description ?? title);
          return;
        }
        // The mark left a one-time project with nothing open: say so, with the way on.
        const ready = result.data?.ready;
        if (ready) {
          toastReadyToComplete(ready, () => {
            const { config: then, router: route } = latest.current;
            if (then.onReady) then.onReady(ready);
            else route.push(ready.href);
          });
        }
        latest.current.router.refresh();
      },
      () => failed(`${NETWORK_ERROR_MESSAGE} ${now.notDone}`),
    );
  });

  function start(itemId: string, title: string) {
    const { config: now } = latest.current;
    setErrors((current) => {
      const next = { ...current };
      delete next[itemId];
      return next;
    });
    setHeld((current) => new Set(current).add(itemId));
    sends.schedule(itemId);
    toast(now.said(title), {
      id: `${now.toastKey}-${itemId}`,
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (sends.undo(itemId)) {
            release(itemId);
          } else {
            toast("Already sent", { description: latest.current.config.tooLate });
          }
        },
      },
    });
  }

  return { held, errors, start };
}
