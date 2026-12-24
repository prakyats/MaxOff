import { PageLoading } from "@/core/ui/composites/loading-state";
import { Card } from "@/core/ui/primitives/card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { FROM_ME } from "../back";
import { SETTINGS_HEADERS } from "../headers";

/** Traces `page.tsx`: one card, its name over its line, beside the button that turns it on or off. */
export default function Loading() {
  return (
    <PageLoading
      title="Sign-in"
      {...SETTINGS_HEADERS.signIn}
      shape="detail"
      back={{ href: "/settings", label: "Settings", from: FROM_ME }}
    >
      <div role="status" aria-busy="true" aria-label="Loading Sign-in" data-slot="loading-state">
        <Card aria-hidden className="gap-0 p-0">
          <div className="flex flex-wrap items-start justify-between gap-4 p-4">
            <div className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-36" />
              </span>
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-full max-w-lg" />
              </span>
            </div>
            <Skeleton className="h-11 w-20 rounded-lg md:h-(--button-h)" />
          </div>
        </Card>
        <span className="sr-only">Loading Sign-in</span>
      </div>
    </PageLoading>
  );
}
