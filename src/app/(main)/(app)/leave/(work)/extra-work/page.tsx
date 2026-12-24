import { ClockIcon } from "lucide-react";
import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { withSessionUserId } from "@/core/auth/server";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { getNoteDays, listOwnNotes } from "@/modules/attendance";
import { AddNote, AddNoteButton } from "@/modules/attendance/components/add-note-button";
import { OwnNotesList } from "@/modules/attendance/components/own-notes-list";
import { getCompBalance, listCredits } from "@/modules/leave";
import { CompLeaveLine } from "@/modules/leave/components/comp-leave-line";

/** The Owner has no day: an old link opens the Owner's own screen (v7.5 G5). */
const OWNER_INSTEAD = { owner: "/approvals" } as const;

export const metadata: Metadata = { title: "Claims" };

/**
 * The member's extra work (PRODUCT §4.3a, 3b.2), the first view of Claims (5B; the layout holds the header
 * and the tabs): comp leave in one line that opens to each day granted (owner 23 Dec 2026), then the notes,
 * newest first, each with the Owner's answer, and **Add note** for overtime or a day off worked in the last
 * 7 days. Only whoever marks attendance opens it.
 */
export default async function ExtraWorkPage() {
  const today = todayIST();
  // Keyed by the session's id, so they start with the session read (ARCHITECTURE §19).
  const [, [balance, credits, notes, noteDays]] = await checkThenRead(
    requirePermission("attendance.self", OWNER_INSTEAD),
    Promise.all([
      withSessionUserId(getCompBalance),
      withSessionUserId(listCredits),
      withSessionUserId(listOwnNotes),
      getNoteDays(today),
    ]),
  );

  return (
    <AddNote days={noteDays}>
      <CompLeaveLine balance={balance} credits={credits} today={today} />
      {notes.length === 0 ? (
        // FINAL 7 (V5b): the empty list teaches and offers its one action inside it, with no
        // heading row of its own.
        <EmptyState
          icon={ClockIcon}
          title="No extra work noted yet"
          description="Worked late, or on a day off? Add a note and the Owner decides whether it earns comp leave."
          action={<AddNoteButton days={noteDays} variant="strong" place="empty" />}
        />
      ) : (
        <OwnNotesList
          notes={notes}
          today={today}
          action={<AddNoteButton days={noteDays} place="list" />}
        />
      )}
    </AddNote>
  );
}
