"use client";

import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { useState } from "react";
import { toast } from "sonner";

import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { AfterPage } from "@/core/ui/lazy/after-page";
import type {
  StayUntilSheet,
  StayUntilTarget,
} from "@/modules/attendance/components/stay-until-sheet";
import type { StayOn } from "@/modules/attendance";
import type { TeamMember } from "@/modules/team";
import { PersonMenu } from "@/modules/team/components/person-menu";

const loadSheet = () =>
  import("@/modules/attendance/components/stay-until-sheet").then(
    (module) => module.StayUntilSheet,
  );

/** The sheet, loaded after the page (ARCHITECTURE §19), as on Everyone today. */
function StaySheet(props: ComponentProps<typeof StayUntilSheet>) {
  return (
    <AfterPage
      load={loadSheet}
      props={props}
      wanted={props.target !== null}
      onLost={() => {
        props.onOpenChange(false);
        toast.error(NETWORK_ERROR_MESSAGE);
      }}
    />
  );
}

/** The person's ⋯ with **Stay until…** first (v7.2): the Owner's, for somebody with a working day. */
export function PersonMenuWithStay({
  member,
  viewerId,
  workEnd,
  set,
  tomorrow,
}: {
  member: TeamMember;
  viewerId: string;
  /** When their day ends (`HH:MM`); null: no Stay until for this person. */
  workEnd: string | null;
  /** The days already set, today's own included. */
  set: StayOn[];
  /** The day a new one starts on. */
  tomorrow: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PersonMenu
        member={member}
        viewerId={viewerId}
        onStayUntil={workEnd ? () => setOpen(true) : undefined}
      />
      {workEnd ? (
        <StaySheet
          target={
            open
              ? {
                  memberId: member.id,
                  name: member.fullName,
                  workEnd,
                  current: null,
                  ahead: { day: tomorrow, planId: null, set },
                }
              : null
          }
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}

/** One day they are asked to stay, worded on the server. */
export type StayLine = {
  id: string;
  /** "Thu 24 Dec". */
  day: string;
  /** "Stays until 8 pm", "Not used: day off". */
  words: string;
  workDate: string;
};

/** Under their today, a line for each day they are asked to stay: a tap changes it or takes it back. */
export function StayLines({
  memberId,
  name,
  workEnd,
  set,
  lines,
}: {
  memberId: string;
  name: string;
  workEnd: string;
  set: StayOn[];
  lines: StayLine[];
}) {
  const [target, setTarget] = useState<StayUntilTarget | null>(null);
  return (
    <>
      <ul data-slot="person-stay" className="-mt-3 mb-4 flex flex-col">
        {lines.map((line) => (
          <li key={line.id}>
            <button
              type="button"
              onClick={() =>
                setTarget({
                  memberId,
                  name,
                  workEnd,
                  current: null,
                  ahead: { day: line.workDate, planId: line.id, set },
                })
              }
              className="pressable-row focus-visible:ring-ring -mx-2 flex min-h-11 flex-wrap items-center gap-x-1 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 md:min-h-8"
            >
              <span className="text-muted-foreground">{line.day}:</span>
              <span className="inline-flex items-center gap-2">
                {line.words}
                <ChevronRightIcon aria-hidden className="text-faint size-4 shrink-0" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <StaySheet target={target} onOpenChange={(open) => (open ? null : setTarget(null))} />
    </>
  );
}
