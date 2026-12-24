import { offersTwoStep } from "@/core/auth/second-step";
import { getCurrentMember } from "@/core/auth/server";
import { cn } from "@/core/lib/utils";
import { can } from "@/core/permissions";
import { PageLoading } from "@/core/ui/composites/loading-state";
import { Card } from "@/core/ui/primitives/card";
import { Separator } from "@/core/ui/primitives/separator";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { GUIDE_LINE, ME_DESCRIPTION } from "./copy";

/**
 * Traces `page.tsx` row for row (ARCHITECTURE §14.1): who you are (the 40 px photo, the name and the
 * role), Attendance and Claims for whoever marks attendance, Notifications / Two-step sign-in (the Owner
 * and Admins) / Theme, How MaxOff works / Your information / Reload app, the red outline "Sign out of
 * this device" and the version. "Your freelancers" is not drawn: few coordinate one, and the screen
 * cannot know who does before the page reads it. Same member check as `my-day/loading.tsx`.
 *
 * Every column beside something else is `min-w-0`, as the page's is (3c review, CI red on /me at
 * 200%): a flex or grid column with no minimum takes its widest bar as its own minimum.
 */
function Line({ width }: { width: string }) {
  return (
    <span className="flex h-5 min-w-0 items-center">
      <Skeleton className={`h-3.5 max-w-full ${width}`} />
    </span>
  );
}

/** One `SettingRow`: its name, and its value where it has one. */
function Row({ name, value }: { name: string; value?: string }) {
  return (
    <div className="soft:min-h-(--row-h) flex min-h-12 items-center gap-3 px-4">
      <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
        <Line width={name} />
        {value ? <Line width={value} /> : null}
      </span>
      <Skeleton className="size-4 shrink-0 rounded-sm" />
    </div>
  );
}

/** The guide's row: its line drops under its name where the page's does, so its own words set the width. */
function GuideRow() {
  return (
    <div className="soft:min-h-(--row-h) flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm">
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <Unseen className="text-name">How MaxOff works</Unseen>
        <Unseen className="text-(length:--fact-size) leading-(--fact-line)">{GUIDE_LINE}</Unseen>
      </span>
      <Skeleton className="size-4 shrink-0 rounded-sm" />
    </div>
  );
}

/** Words of the page as a bar of exactly their size. */
function Unseen({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cn("min-w-0 break-words", className)}>
      <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
        {children}
      </span>
    </span>
  );
}

export default async function Loading() {
  const member = await getCurrentMember();
  const ownPages = member !== null && can(member.role, "attendance.self");
  return (
    <PageLoading title="Me" description={ME_DESCRIPTION} shape="detail">
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading Me"
        data-slot="loading-state"
        className="flex flex-col gap-4"
      >
        <Card aria-hidden className="gap-0 py-0">
          <div className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Line width="w-32" />
              <Line width="w-16" />
            </div>
            <Skeleton className="size-4 shrink-0 rounded-sm" />
          </div>
        </Card>
        {ownPages ? (
          <Card aria-hidden className="gap-0 py-0" data-slot="loading-me-pages">
            <Row name="w-20" />
            <Separator />
            <Row name="w-14" />
          </Card>
        ) : null}
        <Card aria-hidden className="gap-0 py-0" data-slot="loading-me-settings">
          <Row name="w-24" value="w-6" />
          <Separator />
          {member !== null && offersTwoStep(member.role) ? (
            <>
              <Row name="w-28" value="w-6" />
              <Separator />
            </>
          ) : null}
          <Row name="w-12" value="w-9" />
        </Card>
        <Card aria-hidden className="gap-0 py-0" data-slot="loading-me-help">
          <GuideRow />
          <Separator />
          <Row name="w-28" />
          <Separator />
          <Row name="w-20" />
        </Card>
        <Skeleton aria-hidden className="h-11 w-full rounded-lg md:h-(--button-h) md:w-48" />
        <span aria-hidden className="flex h-4 items-center">
          <Skeleton className="h-3 w-24" />
        </span>
        <span className="sr-only">Loading Me</span>
      </div>
    </PageLoading>
  );
}
