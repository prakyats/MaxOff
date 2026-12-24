import { OwnNotesListSkeleton } from "@/modules/attendance";
import { CompLeaveLineSkeleton } from "@/modules/leave";

/** The Extra work view under the layout's header and tabs (which stay painted): the comp leave line, then
 * the notes under their name and Add note. */
export default function Loading() {
  return (
    <>
      <CompLeaveLineSkeleton />
      <OwnNotesListSkeleton />
    </>
  );
}
