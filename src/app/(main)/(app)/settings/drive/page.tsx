import { CloudOffIcon } from "lucide-react";
import type { Metadata } from "next";

import { DisconnectDriveButton } from "@/core/drive/components/disconnect-drive-button";
import { DriveStatusRefresh } from "@/core/drive/components/drive-status-refresh";
import { readDriveEnv } from "@/core/drive/env";
import { readDriveStatus } from "@/core/drive/read";
import { connectionView, outcomeLine, spaceView, stateLine } from "@/core/drive/status";
import { checkThenRead } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { requirePermission } from "@/core/permissions/server";
import { formatDateTime } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import { buttonVariants } from "@/core/ui/primitives/button-variants";

import { SETTINGS_HEADERS } from "../headers";

export const metadata: Metadata = { title: "Google Drive" };

const CONNECT_HREF = "/api/drive/connect";

const STATE_WORDS = {
  connected: "Connected",
  needs_reconnect: "Needs reconnecting",
  disconnected: "Not connected",
} as const;

/**
 * Settings → Google Drive (v4.0, ADR-0010, `drive.manage`: the Owner only). First glance: is
 * the studio's Drive connected, which account, and how much space is left; the one action that
 * matters now (Connect, Reconnect) is the screen's solid button. Use another account (the first
 * Google app's only) and Disconnect sit beside it. Without the Google settings on this environment, it says so and
 * offers nothing. Connect is a plain link: the Owner leaves for Google's own consent screen. Once
 * the studio's own Google app is set up here (ADR-0020), it asks for one reconnect and says what
 * Google will ask; until then nothing of it shows.
 */
export default async function DriveSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ drive?: string | string[] }>;
}) {
  // Read together with the permission check, not after it (ARCHITECTURE §19).
  const [, status] = await checkThenRead(requirePermission("drive.manage"), readDriveStatus());
  const params = await searchParams;
  const env = readDriveEnv();
  const view = env.mode === "on" ? connectionView(status, env, formatDateTime) : null;
  const outcome = outcomeLine(typeof params.drive === "string" ? params.drive : null, {
    email: status.email,
    own: env.mode === "on" && env.connectWith.app === "personal",
  });
  const space = spaceView(status);

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings" }}
        title="Google Drive"
        {...SETTINGS_HEADERS.drive}
      />
      <DriveStatusRefresh />
      <div data-slot="drive-settings" className="flex max-w-md flex-col gap-6">
        {outcome ? (
          <p
            role="status"
            data-slot="drive-outcome"
            className={cn(
              "rounded-lg px-4 py-3 text-sm",
              outcome.tone === "success" ? "bg-success-soft" : "bg-danger-soft",
            )}
          >
            {outcome.text}
          </p>
        ) : null}

        {!view && status.state === "disconnected" ? (
          <EmptyState
            icon={CloudOffIcon}
            title="Not set up yet"
            description="Google Drive needs its Google sign-in settings on this environment before it can be connected."
          />
        ) : (
          <section
            aria-labelledby="drive-account"
            data-slot="drive-connection"
            className="border-border flex flex-col gap-4 rounded-lg border p-4"
          >
            <div className="flex flex-col gap-1">
              <h2 id="drive-account" className="text-sm font-medium">
                {STATE_WORDS[status.state]}
              </h2>
              {status.email && status.state !== "disconnected" ? (
                <p className="text-sm break-all" data-slot="drive-email">
                  {status.email}
                </p>
              ) : null}
              <p className="text-muted-foreground text-sm">
                {stateLine(status, Boolean(view?.primary))}
              </p>
              {view?.through ? (
                <p className="text-muted-foreground text-sm" data-slot="drive-through">
                  {view.through}
                </p>
              ) : null}
            </div>

            {status.state === "connected" ? (
              <div className="flex flex-col gap-2" data-slot="drive-space">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">Space</span>
                  {space ? (
                    <span
                      className={cn(
                        "text-sm",
                        space.level === "urgent" && "text-destructive font-medium",
                        space.level === "warning" && "text-attention font-medium",
                      )}
                    >
                      {space.line}
                    </span>
                  ) : null}
                </div>
                <div
                  role="meter"
                  aria-label="Google Drive space used"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={space?.percent ?? 0}
                  aria-valuetext={
                    space ? `${space.percent}% used, ${space.line}` : "Not checked yet"
                  }
                  className="bg-muted h-2 overflow-hidden rounded-full"
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      space?.level === "urgent"
                        ? "bg-destructive-solid"
                        : space?.level === "warning"
                          ? "bg-attention"
                          : "bg-foreground",
                    )}
                    style={{ width: `${space?.percent ?? 0}%` }}
                  />
                </div>
                <p className="text-muted-foreground text-xs">
                  {status.checkedAt
                    ? `Checked ${formatDateTime(status.checkedAt)}. MaxOff checks every morning and tells you at 80% and 90% full.`
                    : "Shown after the first check. MaxOff checks every morning and tells you at 80% and 90% full."}
                </p>
              </div>
            ) : null}

            {view?.notice || view?.consent ? (
              <div
                className="bg-attention-soft flex flex-col gap-1 rounded-md px-3 py-2 text-sm"
                data-slot="drive-notice"
              >
                {view.notice ? <p>{view.notice}</p> : null}
                {view.consent ? <p>{view.consent}</p> : null}
              </div>
            ) : null}

            {view ? (
              <div className="flex flex-col gap-2 sm:flex-row" data-slot="drive-actions">
                {view.primary ? (
                  <a
                    href={CONNECT_HREF}
                    data-variant="primary"
                    data-size="default"
                    className={cn(buttonVariants({ variant: "primary" }), "w-full sm:w-auto")}
                  >
                    {view.primary}
                  </a>
                ) : null}
                {view.another ? (
                  <a
                    href={`${CONNECT_HREF}?account=another`}
                    data-variant="secondary"
                    data-size="default"
                    className={cn(buttonVariants({ variant: "secondary" }), "w-full sm:w-auto")}
                  >
                    Use another account
                  </a>
                ) : null}
                {status.state !== "disconnected" ? <DisconnectDriveButton /> : null}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                The Google sign-in settings are missing on this environment, so it cannot be
                reconnected from here.
              </p>
            )}
            {env.mode === "on" && env.personalFaults.length > 0 ? (
              <p className="text-muted-foreground text-xs" data-slot="drive-app-faults">
                The studio&apos;s own Google app isn&apos;t fully set up here. Missing or wrong:{" "}
                <span className="[overflow-wrap:anywhere]">{env.personalFaults.join(", ")}</span>.
              </p>
            ) : null}
          </section>
        )}
      </div>
    </>
  );
}
