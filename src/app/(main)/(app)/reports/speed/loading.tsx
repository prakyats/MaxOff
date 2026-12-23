import { PageHeader } from "@/core/ui/composites/page-header";
import { AppSpeedSkeleton } from "@/modules/reports";

import { SPEED_DESCRIPTION } from "../copy";

/** App speed while it reads: its header, then the answer and the rows, traced. */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="App speed"
        description={SPEED_DESCRIPTION}
        help={SPEED_DESCRIPTION}
      />
      <AppSpeedSkeleton />
    </>
  );
}
