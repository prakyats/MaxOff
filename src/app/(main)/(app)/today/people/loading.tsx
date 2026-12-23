import { PageHeader } from "@/core/ui/composites/page-header";
import { PeopleBoardSkeleton } from "@/modules/attendance";

import { EVERYONE_HEADER } from "./header";

/** Everyone today as it renders (6.2), traced (ARCHITECTURE §14.1): its header, then `PeopleBoard`'s rows. */
export default function Loading() {
  return (
    <>
      <PageHeader {...EVERYONE_HEADER} />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading everyone today"
        data-slot="loading-today-people"
      >
        <PeopleBoardSkeleton />
        <span className="sr-only">Loading everyone today</span>
      </div>
    </>
  );
}
