"use client";

import { RotateCwIcon } from "lucide-react";
import { useEffect } from "react";

import { systemClock } from "@/core/time/clock";

import {
  APP_UPDATED_DESCRIPTION,
  APP_UPDATED_TITLE,
  deploymentChanged,
  isStaleDeployError,
} from "@/core/ui/action/stale-deploy";
import { LAZY_FAILED_EVENT } from "@/core/ui/lazy/lazy-failed";
import { Button } from "@/core/ui/primitives/button";

import { announceAppUpdated, announceIfStale, useAppUpdated } from "./app-updated";

/** The deployment check on return runs at most this often: a glance away costs nothing. */
export const DEPLOYMENT_CHECK_MIN_INTERVAL_MS = 60_000;

/**
 * "MaxOff was updated · Reload" (version skew, owner walk 8 Dec 2026). A tab opened before a
 * deploy keeps the old client; Next reloads a navigation by itself when the deployment changed,
 * but a server action or a lazy chunk from that tab fails instead. This notice is the calm
 * answer: a card at the top, out of the way of the form and its sticky Save, with one neutral
 * Reload (ADR-0015) that reloads the same address. It never reloads by itself, so whatever
 * someone is typing stays until they choose, and it never re-sends anything.
 *
 * It turns on from three places: `useAction` when an action was not found on the server; this
 * component's own listeners for a stale error that reached the window (a chunk load, an action
 * called outside `useAction`, or a lazy part's caught import told through `reportLazyFailure`);
 * and, when the tab comes back into view, a no-store `GET /api/deployment` whose id differs from
 * the page's `<html data-dpl-id>`. Not a layer and
 * never a history entry (§14.2): back still does what it did. It sits above every layer and
 * takes taps through a modal's blocked page (`pointer-events-auto`), so Reload works even with
 * the Save confirmation still open over the form.
 */
export function AppUpdatedNotice() {
  const updated = useAppUpdated();

  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isStaleDeployError(event.error ?? { message: event.message })) announceAppUpdated();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleDeployError(event.reason)) announceAppUpdated();
    };
    const onLazyFailed = (event: Event) => announceIfStale((event as CustomEvent<unknown>).detail);
    let lastCheck = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = systemClock().getTime();
      if (now - lastCheck < DEPLOYMENT_CHECK_MIN_INTERVAL_MS) return;
      lastCheck = now;
      try {
        const response = await fetch("/api/deployment", { cache: "no-store" });
        if (!response.ok) return;
        const { id } = (await response.json()) as { id?: string | null };
        if (deploymentChanged(document.documentElement.dataset.dplId, id)) announceAppUpdated();
      } catch {
        // Offline or a dropped answer: the next return asks again.
      }
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener(LAZY_FAILED_EVENT, onLazyFailed);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener(LAZY_FAILED_EVENT, onLazyFailed);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  if (!updated) return null;
  return (
    <div
      role="status"
      data-slot="app-updated"
      className="bg-background text-foreground border-border pointer-events-auto fixed inset-x-4 top-[calc(var(--app-safe-top)+0.5rem)] z-[70] mx-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-2 shadow-lg"
    >
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{APP_UPDATED_TITLE}</span>
        <span className="text-muted-foreground block">{APP_UPDATED_DESCRIPTION}</span>
      </p>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        data-slot="app-updated-reload"
        onClick={() => window.location.reload()}
      >
        <RotateCwIcon aria-hidden />
        Reload
      </Button>
    </div>
  );
}
