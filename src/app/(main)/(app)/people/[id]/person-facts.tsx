import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { formatIST } from "@/core/time";
import { LineBar } from "@/core/ui/composites/plain-list";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { roleLabel, STATUS_LABELS, type TeamMember } from "@/modules/team";

/** Beside the photo on a laptop, a cell each; under it on a phone, two short ones to a line. */
const FACTS =
  "order-last grid min-w-0 flex-[1_0_100%] grid-cols-2 gap-x-4 gap-y-4 text-sm md:order-none md:flex-1 md:grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))]";
const FACT = "flex min-w-0 flex-col gap-0.5";
/** A phone gives a number or an address its whole width. */
const WHOLE = "max-md:col-span-2";

const NOT_ADDED = <span className="text-muted-foreground font-normal">Not added</span>;

function Fact({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn(FACT, className)}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

/**
 * Who someone is and how to reach them, each fact once (owner 23 Dec 2026): the header says the name, and on
 * a laptop the job title and a status that is not Active; on a phone those two stand here. "Job title" has its own cell only while
 * there is none to say.
 */
export function PersonFacts({ person }: { person: TeamMember }) {
  const since = person.joinedAt ?? person.invitedAt;
  return (
    <>
      {/* The shared photo at 64 px, its 512 px preview (V5b-D). */}
      <PersonAvatar
        person={{ id: person.id, name: person.fullName, avatarFileId: person.avatarFileId }}
        size={64}
        eager
      />
      <dl data-slot="person-facts" className={FACTS}>
        <Fact label="Phone" className={WHOLE}>
          {person.phone ? (
            <a
              href={`tel:${person.phone.replace(/\s+/g, "")}`}
              className="pressable-row inline-flex min-h-11 min-w-11 items-center underline underline-offset-4 md:min-h-0"
            >
              {person.phone}
            </a>
          ) : (
            NOT_ADDED
          )}
        </Fact>
        {person.email ? (
          <Fact label="Signs in as" className={WHOLE}>
            {/* Too long for its cell, it goes on at the @, never inside "gmail.com". */}
            {person.email.split("@")[0]}
            <wbr />
            {person.email.slice(person.email.indexOf("@"))}
          </Fact>
        ) : null}
        <Fact label="Role">
          {roleLabel(person)}
          {person.jobTitle ? <span className="md:hidden"> · {person.jobTitle}</span> : null}
        </Fact>
        {person.jobTitle ? null : <Fact label="Job title">{NOT_ADDED}</Fact>}
        {since ? (
          <Fact
            label={
              person.engagement === "freelance" ? "Added" : person.joinedAt ? "Joined" : "Invited"
            }
          >
            {formatIST(since, "d MMM yyyy")}
          </Fact>
        ) : null}
        {person.status === "active" ? null : (
          <Fact label="Status" className="md:hidden">
            <StatusBadge status={person.status} label={STATUS_LABELS[person.status]} />
          </Fact>
        )}
      </dl>
    </>
  );
}

/** The card's inside while the person loads: the photo, Edit for the Owner, and a cell a fact. */
export function PersonFactsSkeleton({ canEdit }: { canEdit: boolean }) {
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-4 md:flex-nowrap">
      <Skeleton className="size-16 shrink-0 rounded-full" />
      <div className={FACTS}>
        <FactBars className={WHOLE} tall />
        {canEdit ? <FactBars className={WHOLE} /> : null}
        <FactBars />
        {canEdit ? <FactBars /> : null}
      </div>
      {canEdit ? <Skeleton className="ms-auto h-11 w-20 shrink-0 rounded-lg md:h-9" /> : null}
    </div>
  );
}

function FactBars({ className, tall = false }: { className?: string; tall?: boolean }) {
  return (
    <div className={cn(FACT, className)}>
      <span className="flex h-4 items-center">
        <Skeleton className="h-3 w-14" />
      </span>
      {/* A phone's number is a 44 px target there. */}
      <LineBar width="w-28" {...(tall ? { className: "h-11 md:h-5" } : {})} />
    </div>
  );
}
