"use client";

import { LogInIcon, RotateCwIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { isSignedOutOnlyPath } from "@/core/auth/paths";
import { SIGNED_OUT_DESCRIPTION, SIGNED_OUT_TITLE, signInFromHere } from "@/core/auth/signed-out";
import { systemClock } from "@/core/time/clock";

import {
  APP_UPDATED_DESCRIPTION,
  APP_UPDATED_TITLE,
  deploymentChanged,
  isLostChunkError,
  isStaleDeployError,
  serverRunsAnotherBuild,
} from "@/core/ui/action/stale-deploy";
import { LAZY_FAILED_EVENT } from "@/core/ui/lazy/lazy-failed";
import { Button } from "@/core/ui/primitives/button";

import { announceAppUpdated, useAppNotice } from "./app-updated";
import { lostParts } from "./lost-parts";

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
 * It turns on from four places: `useAction` when an action was not found on the server; this
 * component's own listeners for a stale error that reached the window (an action called outside
 * `useAction`); a part of the page whose code did not load, told by its loader
 * (`reportLazyFailure`) or by the window, once the server says it runs another build
 * (`lost-parts.ts`); and, when the tab comes back into view, a no-store `GET /api/deployment` whose
 * id differs from the page's `<html data-dpl-id>` (it does not fire yet, see below). Not a layer and
 * never a history entry (§14.2): back still does what it did. It sits above every layer and
 * takes taps through a modal's blocked page (`pointer-events-auto`), so Reload works even with
 * the Save confirmation still open over the form, and a tap on it closes no form under it
 * (`onLayerOutside`).
 *
 * **"You're signed out · Sign in"** (v7.5) is the same card for a tap whose session has ended
 * (`noteActionAnswer`, `core/auth/signed-out.ts`): the page and what was typed stay until the person
 * chooses, and Sign in comes back to this page. A link tapped instead opens the sign-in page, which
 * needs no notice.
 */
export function AppUpdatedNotice() {
  const notice = useAppNotice();
  const onSignInPage = isSignedOutOnlyPath(usePathname());

  useEffect(() => {
    const parts = lostParts({
      // This page's own build. Next takes `<html data-dpl-id>` off the page as it starts and keeps
      // the id here, so the check on return below, which reads the attribute, does not fire yet
      // (IDEAS, 22 Dec 2026).
      ask: () => serverRunsAnotherBuild(process.env.NEXT_DEPLOYMENT_ID),
      announce: announceAppUpdated,
      online: () => navigator.onLine,
      now: () => systemClock().getTime(),
    });
    const hear = (error: unknown) => {
      if (isLostChunkError(error)) parts.lost();
      else if (isStaleDeployError(error)) announceAppUpdated();
    };
    const onError = (event: ErrorEvent) => hear(event.error ?? { message: event.message });
    const onRejection = (event: PromiseRejectionEvent) => hear(event.reason);
    const onLazyFailed = (event: Event) => {
      const error = (event as CustomEvent<unknown>).detail;
      hear(error);
      // Its loader caught it, so nobody else hears it. A file that did not load is no news; a part
      // that broke as it loaded goes where any uncaught error goes (Sentry listens on the window).
      if (!isStaleDeployError(error)) reportError(error);
    };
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
    window.addEventListener("online", parts.backOnline);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener(LAZY_FAILED_EVENT, onLazyFailed);
      window.removeEventListener("online", parts.backOnline);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  const signedOut = notice === "signed-out";
  if (!notice || (signedOut && onSignInPage)) return null;
  return (
    <div
      role="status"
      data-slot={signedOut ? "signed-out-notice" : "app-updated"}
      className="bg-background text-foreground border-border pointer-events-auto fixed inset-x-4 top-[calc(var(--app-safe-top)+0.5rem)] z-[70] mx-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-2 shadow-lg"
    >
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{signedOut ? SIGNED_OUT_TITLE : APP_UPDATED_TITLE}</span>
        <span className="text-muted-foreground block">
          {signedOut ? SIGNED_OUT_DESCRIPTION : APP_UPDATED_DESCRIPTION}
        </span>
      </p>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        data-slot={signedOut ? "signed-out-sign-in" : "app-updated-reload"}
        onClick={() => (signedOut ? signInFromHere() : window.location.reload())}
      >
        {signedOut ? <LogInIcon aria-hidden /> : <RotateCwIcon aria-hidden />}
        {signedOut ? "Sign in" : "Reload"}
      </Button>
    </div>
  );
}
