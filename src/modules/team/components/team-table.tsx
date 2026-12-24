"use client";

import type { ColumnDef, Table } from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  MoreHorizontalIcon,
  PencilIcon,
  UsersIcon,
} from "lucide-react";
import { Fragment, type MouseEvent, useMemo } from "react";

import { cn } from "@/core/lib/utils";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { formatIST } from "@/core/time";
import { DataTable, type MobileCard } from "@/core/ui/composites/data-table";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { StatusBadge, StatusDot } from "@/core/ui/composites/status-badge";
import { requestEdit } from "@/core/ui/edit/edit-requests";
import { WhenShown } from "@/core/ui/lazy/when-shown";
import { Button } from "@/core/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";

import {
  freelancerLine,
  memberActions,
  memberEditKey,
  opensPersonPage,
  roleLabel,
  STATUS_LABELS,
  type TeamMember,
  withJobTitle,
} from "../domain/members";

import { useMemberDialogs } from "./use-member-dialogs";

/** A row of the list: the person, and a freelancer's coordinator's name (ADR-0013, 4C). */
type TeamRow = TeamMember & { coordinatorName: string | null };

/** The person's photo or initials, from the same row as their name (V5b-D). */
function faceOf(member: TeamMember): AvatarPerson {
  return { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId };
}

/** The Name column's id. */
const NAME = "fullName";

function sinceOf(member: TeamMember): string {
  return member.joinedAt ?? member.invitedAt ?? member.createdAt;
}

/** A freelancer was added, not invited or joined (ADR-0013: no login). */
function sinceWord(member: TeamMember): string {
  if (member.engagement === "freelance") return "Added";
  return member.joinedAt ? "Joined" : "Invited";
}

/** Edit on the person's page, unless the link is opening in another tab (3.4 review). */
function editOnArrival(event: MouseEvent, memberId: string): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
  requestEdit(memberEditKey(memberId));
}

/**
 * The Name cell's second line (PP-people-1): the job title and a freelancer's coordinator, or
 * nothing; never the role again (the Role column says it). In the order of joining, the day too
 * ("Video Editor · joined 5 Oct 2026").
 */
function nameLine(member: TeamRow, withDay: boolean): string | null {
  const parts = [
    member.jobTitle,
    member.coordinatorName ? `with ${member.coordinatorName}` : null,
    withDay
      ? `${sinceWord(member).toLowerCase()} ${formatIST(sinceOf(member), "d MMM yyyy")}`
      : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * An Admin's day for a person on People (v6.5 S3, approved 20 Dec 2026; calmer since 23 Dec 2026), worked out
 * by the page: Today in words ("2 – 4 pm · booked by you" with its type's colour, "Free all day", "On
 * leave · back Wed 23", "Half day") and Next booked ("Wed 23 · 11 am – 1 pm · booked by Owner"). Either may be
 * absent: "—" in the table, left out on a phone. `waiting`: they asked for leave today and the Owner has not
 * decided it. A person with none of these (a freelancer, owner 20 Dec 2026) has no entry.
 */
export type PeopleDay = {
  today: {
    text: string;
    kind: "booked" | "free" | "away";
    /** A booking's type colour, for its dot; null for anything else. */
    color: string | null;
    /** The type itself, on hover and to a screen reader. */
    typeName: string | null;
  } | null;
  next: { text: string; typeName: string | null } | null;
  waiting: boolean;
};

/** The colour of a Today line: free in green, away muted. */
const TODAY_TEXT: Record<NonNullable<PeopleDay["today"]>["kind"], string> = {
  booked: "text-foreground",
  free: "text-success",
  away: "text-muted-foreground",
};

/** A booking's words, its kind on hover and to a screen reader (owner 20 Dec 2026). */
function BookingWords({ text, typeName }: { text: string; typeName: string | null }) {
  return (
    <span className="min-w-0" title={typeName ?? undefined}>
      {typeName ? <span className="sr-only">{typeName} </span> : null}
      <KeepTogether text={text} />
    </span>
  );
}

/** A Today line, wrapping, led by a booking's type-colour dot. */
function TodayLine({ today }: { today: NonNullable<PeopleDay["today"]> }) {
  return (
    <span
      data-slot="people-today"
      data-kind={today.kind}
      className={cn("flex min-w-0 items-baseline gap-1.5 break-words", TODAY_TEXT[today.kind])}
    >
      {today.color ? (
        <span
          aria-hidden
          className="size-2 shrink-0 translate-y-[-1px] self-center rounded-full"
          style={{ backgroundColor: today.color }}
        />
      ) : null}
      <BookingWords text={today.text} typeName={today.typeName} />
    </span>
  );
}

/** The orders the list has beside its own, by the column that sorts them. */
const NAME_ORDER = "name";
const STATUS_ORDER = "status";
const JOINED_ORDER = "since";
const SORT_ONLY = [NAME_ORDER, STATUS_ORDER, JOINED_ORDER];

/**
 * The Name heading's words (owner 23 Dec 2026): the Status and Since columns are gone from the table, and
 * their orders stay as quiet words: "Name · Status · Joined". The one in use is plain, with its arrow; a
 * second tap turns it round. **Name** is the list's own order (the Owner, then who is active, by name); from
 * there it goes A to Z, then Z to A.
 */
function OrderWords({ table, joined }: { table: Table<TeamRow>; joined: boolean }) {
  const [sorted] = table.getState().sorting;
  const order = (id: string, label: string, firstDesc: boolean) => {
    const on = sorted?.id === id;
    return {
      id,
      label,
      on,
      desc: on && sorted.desc,
      next: [{ id, desc: on ? !sorted.desc : firstDesc }],
    };
  };
  const others = [
    order(STATUS_ORDER, "Status", false),
    // The newest first.
    ...(joined ? [order(JOINED_ORDER, "Joined", true)] : []),
  ];
  const byName = order(NAME_ORDER, "Name", false);
  const words = [
    {
      ...byName,
      on: byName.on || !sorted,
      // From another order (Role's own heading too), back to the list's own; past Z to A, too.
      next: sorted && (!byName.on || byName.desc) ? [] : byName.next,
      arrow: byName.on,
    },
    ...others.map((other) => ({ ...other, arrow: other.on })),
  ];
  return (
    <span data-slot="people-order" className="inline-flex flex-wrap items-center gap-x-1.5">
      {words.map(({ id, label, on, desc, next, arrow }, index) => (
        <Fragment key={id}>
          {index > 0 ? (
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
          ) : null}
          <button
            type="button"
            aria-pressed={on}
            aria-label={`Order by ${label.toLowerCase()}${arrow ? (desc ? ", descending" : ", ascending") : ""}`}
            onClick={() => table.setSorting(next)}
            className={cn(
              "pressable-row hover:text-foreground focus-visible:ring-ring -mx-1 inline-flex items-center gap-1 rounded px-1 outline-none focus-visible:ring-2",
              !on && "text-muted-foreground font-normal",
            )}
          >
            {label}
            {arrow ? (
              desc ? (
                <ArrowDownIcon className="size-3.5" aria-hidden />
              ) : (
                <ArrowUpIcon className="size-3.5" aria-hidden />
              )
            ) : null}
          </button>
        </Fragment>
      ))}
    </span>
  );
}

/** An empty table cell (owner rule 19 Dec 2026: "—" is fine, never "Nothing booked"). */
function EmptyCell() {
  return <span className="text-muted-foreground">—</span>;
}

/**
 * The team list (PERMISSIONS §2: Admins see no email). Every person opens their page
 * (`/people/[id]`, kickoff 3): the Profile for anyone with `team.view`, and for the Owner their
 * leave and attendance too. The Owner's own row lives on /me, so it opens the sheet instead.
 * Row actions appear only for `team.manage`; the transition functions and RLS decide for real.
 * **Edit** opens the person's page in edit mode (the edit pattern, 3.4), not a dialog.
 */
export function TeamTable({
  members,
  viewer,
  coordinators,
  days = null,
}: {
  /**
   * v6.5 S3: an Admin's Today and Next booked per active person (null: no columns, the Owner's
   * list, unchanged).
   */
  days?: Readonly<Record<string, PeopleDay>> | null;
  members: TeamMember[];
  viewer: { id: string; canManage: boolean };
  /** A freelancer's current coordinator's name, by the freelancer's id (ADR-0013, 4C). */
  coordinators: Readonly<Record<string, string>>;
}) {
  // The coordinator's name travels in the row, not the columns: the columns stay the same object
  // across refreshes, so an open row menu is not remounted (and closed) when the list refreshes.
  const rows = useMemo<TeamRow[]>(
    () =>
      members.map((member) => ({
        ...member,
        coordinatorName:
          member.engagement === "freelance" ? (coordinators[member.id] ?? null) : null,
      })),
    [members, coordinators],
  );
  const {
    changeEmail,
    changeCoordinator,
    deactivate,
    inviteAsEmployee,
    issueLink,
    reactivate,
    ahead,
    dialogs,
  } = useMemberDialogs();

  const columns = useMemo<ColumnDef<TeamRow>[]>(() => {
    const base: ColumnDef<TeamRow>[] = [
      {
        id: NAME,
        accessorFn: (member) => member.fullName,
        // Its words sort, not the heading as a whole: a button each, never inside the table's own.
        enableSorting: false,
        header: ({ table }) => <OrderWords table={table} joined={viewer.canManage} />,
        ...(days ? {} : { size: 360 }),
        cell: ({ row, table }) => {
          const line = nameLine(row.original, table.getState().sorting[0]?.id === JOINED_ORDER);
          return (
            // PP-people-2: the name carries the weight; the line under it is muted. The person's
            // photo leads the row (V5b-D). The name and its line wrap (`whitespace-normal`): the
            // cells are `nowrap`, so a long name, a coordinator's line and the status chip's dot
            // made the laptop table wider than its card, which clips it, and the row's ⋯ sat past
            // the card's edge, out of reach (CI run 39889591399, team.spec).
            <div className="flex min-w-0 items-center gap-3 whitespace-normal">
              <PersonAvatar person={faceOf(row.original)} size={40} />
              <div className="min-w-0">
                {opensPersonPage(viewer, row.original) ? (
                  <DrillLink
                    href={`/people/${row.original.id}`}
                    className="block font-semibold break-words underline-offset-4 hover:underline"
                  >
                    {row.original.fullName}
                    {days?.[row.original.id]?.waiting ? <LeaveWaiting /> : null}
                  </DrillLink>
                ) : (
                  <p className="font-semibold break-words">{row.original.fullName}</p>
                )}
                {line ? <p className="text-muted-foreground text-xs break-words">{line}</p> : null}
              </div>
              {/* Only what is not ordinary: invited, or deactivated (owner 23 Dec 2026). */}
              {row.original.status === "active" ? null : (
                <StatusBadge
                  status={row.original.status}
                  label={STATUS_LABELS[row.original.status]}
                />
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "role",
        header: "Role",
        accessorFn: (member) => roleLabel(member),
        cell: ({ row }) => roleLabel(row.original),
        size: 110,
      },
      { id: NAME_ORDER, accessorFn: (member) => member.fullName },
      {
        id: STATUS_ORDER,
        accessorFn: (member) => STATUS_LABELS[member.status],
      },
      { id: JOINED_ORDER, accessorFn: sinceOf },
    ];
    if (days) {
      // The cells wrap (`whitespace-normal`): a long booking line never widens the table past its
      // card (the Name column's note), and is never cut.
      base.push(
        {
          id: "today",
          header: "Today",
          accessorFn: (member) => days[member.id]?.today?.text ?? "",
          cell: ({ row }) => {
            const today = days[row.original.id]?.today;
            return (
              <div className="whitespace-normal" data-slot="people-today-cell">
                {today ? <TodayLine today={today} /> : <EmptyCell />}
              </div>
            );
          },
          size: 270,
        },
        {
          id: "next-booked",
          header: "Next booked",
          accessorFn: (member) => days[member.id]?.next?.text ?? "",
          cell: ({ row }) => {
            const next = days[row.original.id]?.next;
            return (
              <div className="break-words whitespace-normal" data-slot="people-next-cell">
                {next ? (
                  <span data-slot="people-next">
                    <BookingWords {...next} />
                  </span>
                ) : (
                  <EmptyCell />
                )}
              </div>
            );
          },
          size: 320,
        },
      );
    }
    if (viewer.canManage) {
      base.push(
        {
          accessorKey: "email",
          header: "Email",
          cell: ({ row }) => (
            <span className="text-muted-foreground">
              {row.original.email ?? (row.original.engagement === "freelance" ? "No login" : "")}
            </span>
          ),
        },
        {
          id: "actions",
          header: () => <span className="sr-only">Actions</span>,
          enableSorting: false,
          size: 48,
          cell: ({ row }) => {
            const member = row.original;
            const actions = memberActions(viewer, member);
            if (!Object.values(actions).some(Boolean)) return null;
            return (
              <DropdownMenu ahead={() => ahead(actions)}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for ${member.fullName}`}
                  >
                    <MoreHorizontalIcon aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" title={member.fullName}>
                  {actions.edit ? (
                    <DropdownMenuItem asChild>
                      {/* The menu's entry is backed out first, then the page is pushed (§14.2 a). */}
                      <OverlayLink
                        href={`/people/${member.id}`}
                        onClick={(event) => editOnArrival(event, member.id)}
                      >
                        Edit
                      </OverlayLink>
                    </DropdownMenuItem>
                  ) : null}
                  {actions.changeEmail ? (
                    <DropdownMenuItem onSelect={() => changeEmail(member)}>
                      Change sign-in email
                    </DropdownMenuItem>
                  ) : null}
                  {actions.changeCoordinator ? (
                    <DropdownMenuItem onSelect={() => changeCoordinator(member)}>
                      Change coordinator
                    </DropdownMenuItem>
                  ) : null}
                  {actions.inviteAsEmployee ? (
                    <DropdownMenuItem onSelect={() => inviteAsEmployee(member)}>
                      Invite as employee
                    </DropdownMenuItem>
                  ) : null}
                  {actions.copyInviteLink ? (
                    <DropdownMenuItem onSelect={() => issueLink(member)}>
                      Copy invite link
                    </DropdownMenuItem>
                  ) : null}
                  {actions.reactivate ? (
                    <DropdownMenuItem onSelect={() => reactivate(member)}>
                      Reactivate
                    </DropdownMenuItem>
                  ) : null}
                  {actions.revokeInvite || actions.deactivate ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => deactivate(member)}>
                        {actions.revokeInvite ? "Revoke invite" : "Deactivate"}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          },
        },
      );
    }
    return base;
    // The handlers only close over stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer.id, viewer.canManage, days]);

  /**
   * The phone shape (ARCHITECTURE §14.1). A card shows who someone is and where they stand, and
   * opens their page (kickoff 3); the email, the date and every action live in the sheet behind
   * ⋯. The Owner's own card has no person page (/me is theirs), so it opens the sheet. An Admin has
   * nothing to do there and nothing more to read, so their cards only open the person.
   */
  const dayOf = (member: TeamRow) => (member.status === "active" ? days?.[member.id] : undefined);
  const mobile: MobileCard<TeamRow> = {
    title: (member) => (
      <>
        {member.fullName}
        {dayOf(member)?.waiting ? <LeaveWaiting /> : null}
      </>
    ),
    leading: (member) => <PersonAvatar person={faceOf(member)} size={40} />,
    href: (member) => (opensPersonPage(viewer, member) ? `/people/${member.id}` : null),
    moreLabel: (member) => `More for ${member.fullName}`,
    subtitle: (member) => {
      const who = withJobTitle(
        member.engagement === "freelance"
          ? freelancerLine(member.coordinatorName)
          : roleLabel(member),
        member.jobTitle,
      );
      // v6.5 S3: an Admin's card says the day under the role line, Today (text-sm) then "Next:
      // …", each wrapping (never cut; the card's own line is `truncate`); an empty one is left out, and
      // who is free says so at the right.
      const day = dayOf(member);
      if (!day) return who;
      return (
        <>
          <span className="block truncate">{who}</span>
          {day.today && day.today.kind !== "free" ? (
            <span className="mt-0.5 block text-sm whitespace-normal">
              <TodayLine today={day.today} />
            </span>
          ) : null}
          {day.next ? (
            <span className="block break-words whitespace-normal" data-slot="people-next">
              Next: <BookingWords {...day.next} />
            </span>
          ) : null}
        </>
      );
    },
    // Only what is not ordinary (owner 23 Dec 2026); on an Admin's card, who is free.
    trailing: (member) => {
      if (member.status !== "active")
        return <StatusDot status={member.status} label={STATUS_LABELS[member.status]} />;
      const today = dayOf(member)?.today;
      return today?.kind === "free" ? (
        <span data-slot="people-today" data-kind="free" className="text-success text-sm">
          {today.text}
        </span>
      ) : null;
    },
    ...(viewer.canManage ? { detail, actions } : {}),
  };

  // The sheet behind ⋯ (the Owner's): the rest of what is known, and every action.
  function detail(member: TeamRow) {
    return (
      <dl className="flex flex-col gap-3">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Role</dt>
          <dd className="text-right font-medium">{roleLabel(member)}</dd>
        </div>
        {member.engagement === "freelance" ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Coordinator</dt>
            <dd className="text-right">{member.coordinatorName ?? "Not added"}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Job title</dt>
          <dd className="text-right">{member.jobTitle ?? "Not added"}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Status</dt>
          <dd className="text-right">
            <StatusBadge status={member.status} label={STATUS_LABELS[member.status]} />
          </dd>
        </div>
        {member.email ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground shrink-0">Email</dt>
            <dd className="min-w-0 text-right break-all">{member.email}</dd>
          </div>
        ) : null}
        {member.phone ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Phone</dt>
            <dd className="text-right">{member.phone}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{sinceWord(member)}</dt>
          <dd className="text-right">{formatIST(sinceOf(member), "d MMM yyyy")}</dd>
        </div>
        {memberActions(viewer, member).edit ? (
          // In the sheet body, not its actions: those close the sheet by state, and the link
          // backs the sheet's entry out itself before opening the person (§14.2 a, b).
          <div className="pt-1">
            <Button variant="secondary" className="w-full" asChild>
              <OverlayLink
                href={`/people/${member.id}`}
                onClick={(event) => editOnArrival(event, member.id)}
              >
                <PencilIcon aria-hidden />
                Edit
              </OverlayLink>
            </Button>
          </div>
        ) : null}
      </dl>
    );
  }

  function actions(member: TeamRow) {
    const actions = memberActions(viewer, member);
    const any =
      actions.changeEmail ||
      actions.changeCoordinator ||
      actions.inviteAsEmployee ||
      actions.copyInviteLink ||
      actions.reactivate ||
      actions.revokeInvite ||
      actions.deactivate;
    if (!any) return null;
    return (
      <>
        <WhenShown run={() => ahead(actions)} />
        {actions.changeEmail ? (
          <Button variant="secondary" onClick={() => changeEmail(member)}>
            Change sign-in email
          </Button>
        ) : null}
        {actions.changeCoordinator ? (
          <Button variant="secondary" onClick={() => changeCoordinator(member)}>
            Change coordinator
          </Button>
        ) : null}
        {actions.inviteAsEmployee ? (
          <Button variant="secondary" onClick={() => inviteAsEmployee(member)}>
            Invite as employee
          </Button>
        ) : null}
        {actions.copyInviteLink ? (
          <Button variant="secondary" onClick={() => issueLink(member)}>
            Copy invite link
          </Button>
        ) : null}
        {actions.reactivate ? (
          <Button variant="secondary" onClick={() => reactivate(member)}>
            Reactivate
          </Button>
        ) : null}
        {actions.revokeInvite || actions.deactivate ? (
          // Destructive last, with the others between it and the thumb (§14.1).
          <Button variant="destructive" onClick={() => deactivate(member)}>
            {actions.revokeInvite ? "Revoke invite" : "Deactivate"}
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        getRowId={(member) => member.id}
        pageSize={0}
        caption="The team"
        mobile={mobile}
        // Everybody is in the list, nobody behind "Show more".
        mobilePageSize={Infinity}
        sortOnly={SORT_ONLY}
        emptyState={
          <EmptyState
            icon={UsersIcon}
            title="Nobody here yet"
            description="Add the first person and they appear here."
          />
        }
      />
      {dialogs}
    </>
  );
}
