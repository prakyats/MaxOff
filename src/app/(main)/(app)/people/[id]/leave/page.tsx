import type { Metadata } from "next";

import { displayName } from "@/core/lib/display-name";
import { redirect } from "next/navigation";

import { checkThenRead } from "@/core/lib/start-early";
import { todayIST } from "@/core/time";
import {
  getCompBalance,
  LEAVE_PAGE_SIZE,
  listCredits,
  listMemberLeave,
  readPersonWaiting,
} from "@/modules/leave";
import { CompLeaveOwnerLine } from "@/modules/leave/components/comp-leave-owner-line";
import { MemberLeaveList } from "@/modules/leave/components/member-leave-list";
import { PendingLeaveGroup } from "@/modules/leave/components/pending-leave-group";

import { LeavePager } from "../../../leave/leave-nav";

import { assertMemberId, loadHistoryPerson } from "../person";

/**
 * The tab names the person, then this view ("Asha Rao · Leave · MaxOff"), from
 * `loadHistoryPerson` (`loadPerson` and the session's member row).
 * Next resolves metadata on a prefetch too; the layout's header makes the same `cache()`d
 * `loadPerson` on it, so the title adds no read to a prefetch (P2 item 6).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const person = await loadHistoryPerson((await params).id);
  return { title: `${displayName(person.fullName)} · Leave` };
}

/**
 * One person's leave for the Owner (task 2.4; the calm page, owner 23 Dec 2026): what waits for him first,
 * with Approvals' own rows and panel; their comp leave in one line (3b.2: **Grant**, and **Revoke** where it
 * opens); then their leave by its dates, 20 at a time, in the rows they see on /leave. A real drill-down, so
 * back returns to where the person was opened (ARCHITECTURE §14.2 b). The header and tabs are the layout's.
 */
export default async function PersonLeavePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, { page: requested }] = await Promise.all([params, searchParams]);
  const page =
    typeof requested === "string" && /^[1-9]\d{0,4}$/.test(requested) ? Number(requested) : 1;
  const today = todayIST();
  // Keyed by the id in the URL: read together with the person (ARCHITECTURE §19); RLS decides
  // each read and `loadHistoryPerson` still decides the page.
  assertMemberId(id);
  const [person, [{ requests, total }, waiting, balance, credits]] = await checkThenRead(
    loadHistoryPerson(id),
    Promise.all([
      listMemberLeave(id, page),
      readPersonWaiting(id),
      getCompBalance(id),
      listCredits(id),
    ]),
  );
  const pages = Math.max(1, Math.ceil(total / LEAVE_PAGE_SIZE));
  const base = `/people/${person.id}/leave`;
  if (page > pages) redirect(base);

  return (
    <>
      {waiting.leave.length > 0 ? (
        <div className="mb-6">
          <PendingLeaveGroup
            requests={waiting.leave.map((request) => ({ ...request, memberName: person.fullName }))}
            waiting={{}}
            names={{}}
            today={today}
            onPage
          />
        </div>
      ) : null}
      <CompLeaveOwnerLine
        balance={balance}
        credits={credits}
        today={today}
        member={{ id: person.id, name: person.fullName }}
      />
      {pages > 1 ? (
        <LeavePager
          label={`Page ${page} of ${pages}`}
          previous={page > 1 ? (page === 2 ? base : `${base}?page=${page - 1}`) : null}
          next={page < pages ? `${base}?page=${page + 1}` : null}
          previousLabel="Previous page"
          nextLabel="Next page"
        />
      ) : null}
      {/* Every page starts anew: nothing opened or unfolded on another one. */}
      <MemberLeaveList
        key={page}
        requests={requests}
        today={today}
        name={person.fullName}
        compDays={balance.availableDays}
        waiting={waiting.leave.length > 0}
      />
    </>
  );
}
