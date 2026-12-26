import { can } from "@/core/permissions";
import { SectionCard, SectionHeadingSkeleton } from "@/core/ui/composites/page-section";
import { WorkRowsSkeleton } from "@/core/ui/composites/work-row";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { ABOUT_COLUMNS_CLASS } from "../../shape";

/** A line of words of the card's 14 px text, in its own 20 px line box. */
function Line({ width }: { width: string }) {
  return (
    <span className="flex h-5 items-center">
      <Skeleton className={`h-3.5 max-w-full ${width}`} />
    </span>
  );
}

/** A small label over its words (`LabelledText`). */
function Labelled({ label, width }: { label: string; width: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex h-4 items-center">
        <Skeleton className={`h-3 ${label}`} />
      </span>
      <Line width={width} />
    </span>
  );
}

/**
 * About a client (the calm Clients, owner 23 Dec 2026) traced under the painted header and tabs: the
 * contacts with Call under a heading with Add, what they asked for, the brand (the logo with its button,
 * three colours with their codes, the fonts and the tone under its label), two details side by side over
 * "Add details" and, for the Owner alone, their notes; each section's
 * Edit beside its heading (the page's own checks).
 */
export default function Loading() {
  return <ByRole outline={AboutOutline} roles={["owner", "admin"]} />;
}

function AboutOutline({ role }: { role: ShellRole }) {
  const ownNotes = can(role, "clients.private_notes");
  return (
    <div role="status" aria-busy="true" aria-label="Loading About" data-slot="loading-client-about">
      <div aria-hidden className={ABOUT_COLUMNS_CLASS}>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-16" button="w-16" level />
            <WorkRowsSkeleton rows={2} lead="photo" action="short" chevron={false} />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-32" button="w-16" level />
            <SectionCard className="flex flex-col gap-3">
              <Labelled label="w-20" width="w-72" />
              <Labelled label="w-10" width="w-52" />
            </SectionCard>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-12" button="w-16" level />
            <SectionCard className="flex flex-col gap-4">
              <span className="flex flex-wrap items-center gap-4">
                <span className="flex min-w-0 flex-wrap items-center gap-3">
                  <Skeleton className="size-16 shrink-0 rounded-xl" />
                  <Skeleton className="h-11 w-30 rounded-lg md:h-7" />
                </span>
                <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                  {[0, 1, 2].map((colour) => (
                    <span
                      key={colour}
                      className="flex min-h-11 max-w-full min-w-0 items-center gap-2 md:min-h-(--button-h)"
                    >
                      <Skeleton className="size-7 shrink-0 rounded-full" />
                      {/* Its name over its code. */}
                      <span className="flex h-8 w-13 flex-col justify-around">
                        <Skeleton className="h-3 w-7" />
                        <Skeleton className="h-3 w-full" />
                      </span>
                    </span>
                  ))}
                </span>
              </span>
              <Line width="w-40" />
              <Labelled label="w-20" width="w-64" />
            </SectionCard>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <SectionHeadingSkeleton width="w-12" button="w-16" level />
            <SectionCard>
              <span className="grid grid-cols-2 gap-x-4 gap-y-3">
                {[0, 1].map((cell) => (
                  <Labelled key={cell} label="w-14" width="w-24" />
                ))}
              </span>
              <span className="mt-2 -mb-1 flex min-h-11 items-center md:min-h-(--button-h)">
                <Skeleton className="h-3.5 w-44 max-w-full" />
              </span>
            </SectionCard>
          </div>
          {ownNotes ? (
            <div className="flex min-w-0 flex-col gap-2">
              <SectionHeadingSkeleton width="w-20" button="w-16" level />
              <SectionCard>
                <Line width="w-36" />
              </SectionCard>
            </div>
          ) : null}
        </div>
      </div>
      <span className="sr-only">Loading About</span>
    </div>
  );
}
