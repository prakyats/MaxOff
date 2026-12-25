import { AlertTriangleIcon, BellRingIcon } from "lucide-react";
import type { Metadata } from "next";

import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { HeldEmailsList } from "@/core/notifications/components/held-emails";
import { ReachabilityList } from "@/core/notifications/components/reachability-list";
import { operationalWarning } from "@/core/notifications/env";
import { readHeldEmails } from "@/core/notifications/held-emails-store";
import { readReachability } from "@/core/notifications/reachability-store";
import { captureException } from "@/core/observability/capture";
import { requirePermission } from "@/core/permissions/server";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FoldCard } from "@/core/ui/composites/fold-card";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TryAgain } from "@/core/ui/composites/try-again";

import { FROM_TODAY } from "../../today/back";
import { SETTINGS_HEADERS } from "../headers";

export const metadata: Metadata = { title: "Notifications" };

/**
 * Settings → Notifications (task 5.4; WORKFLOWS §9a "Reachability", PERMISSIONS
 * `notifications.reachability`). First glance: the people MaxOff can't reach by push and why, each once
 * (owner 23 Dec 2026). The Owner sees them with the device and the last delivery that worked; then the emails
 * the daily limit held back today and yesterday with the limit that held them; then any server setting push or
 * email is missing (names only); and everyone who can be reached as one line that opens in place. An Admin sees
 * the people on their open tasks who can't be reached, status and reason only (the database decides both).
 * Nobody ever sees an endpoint.
 */
export default async function NotificationsSettingsPage() {
  // Read together with the permission check, not after it (ARCHITECTURE §19). The held emails are the
  // Owner's: an Admin's call is answered with none, not refused, and dropped, never awaited.
  const heldRead = readHeldEmails();
  startEarly(heldRead);
  const [viewer, rows] = await checkThenRead(
    requirePermission("notifications.reachability"),
    readReachability(),
  );
  const owner = viewer.role === "owner";
  const unreachable = rows.filter((row) => row.state !== "ok");
  const reachable = rows.filter((row) => row.state === "ok");
  // Its failure stays in its own place: who can't be reached is the page.
  const held = owner
    ? await heldRead.catch((error: unknown) => {
        captureException(error);
        return "lost" as const;
      })
    : null;
  // Read at runtime on the server, never sent as values: only the names reach the page.
  const warning = owner ? operationalWarning() : null;

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings", from: FROM_TODAY }}
        title="Notifications"
        {...SETTINGS_HEADERS.notifications}
      />
      <div data-slot="reachability" className="flex max-w-2xl flex-col gap-6">
        <section aria-labelledby="unreachable" className="flex flex-col gap-3">
          <h2 id="unreachable" className="text-group font-medium">
            Can&rsquo;t be reached
          </h2>
          {unreachable.length > 0 ? (
            <ReachabilityList rows={unreachable} detailed={owner} label="Can't be reached" />
          ) : (
            <EmptyState
              icon={BellRingIcon}
              title={
                owner ? "Everyone can be reached." : "Everyone on your open tasks can be reached."
              }
              description="Their notifications arrive on at least one device."
            />
          )}
        </section>

        {held === "lost" ? (
          <div data-slot="held-emails-lost" className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ErrorText slot="held-emails-lost-text">
              Couldn&rsquo;t load the emails held back.
            </ErrorText>
            <TryAgain slot="held-emails-retry" />
          </div>
        ) : held ? (
          <HeldEmailsList held={held} />
        ) : null}

        {warning ? (
          <section
            data-slot="operational-warning"
            role="status"
            className="border-attention/40 bg-attention-soft text-attention flex gap-3 rounded-lg border p-4"
          >
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="flex min-w-0 flex-col gap-1 text-sm">
              <p className="font-medium">Notifications are not fully set up on the server</p>
              {warning.missing.length > 0 ? (
                <p className="break-words">Not set: {warning.missing.join(", ")}.</p>
              ) : null}
              {warning.invalid.length > 0 ? (
                <p className="break-words">Set but not valid: {warning.invalid.join(", ")}.</p>
              ) : null}
              <p className="text-foreground">
                Until they are set in the hosting settings, push or email can&rsquo;t go out.
              </p>
            </div>
          </section>
        ) : null}

        {owner && reachable.length > 0 ? (
          <FoldCard name="Can be reached" count={reachable.length} slot="fold-reachable">
            <ReachabilityList rows={reachable} detailed label="Can be reached" framed={false} />
          </FoldCard>
        ) : null}
      </div>
    </>
  );
}
