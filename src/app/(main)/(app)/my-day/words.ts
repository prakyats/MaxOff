import {
  forLabel,
  lateLabel,
  type MyTaskItem,
  PRIORITY_LABELS,
  type TaskListRow,
  withPeople,
} from "@/modules/tasks";

/** A row's second marker, as the Tasks tab draws it: "3 h late" (PP-tasks-2), else Urgent or High. */
export function rowFlag(
  row: TaskListRow,
  now: Date,
): { label: string; tone: "danger" | "attention" } | null {
  const late = lateLabel(row, now);
  if (late) return { label: late, tone: "danger" };
  if (row.priority === "urgent" || row.priority === "high") {
    return {
      label: PRIORITY_LABELS[row.priority],
      tone: row.priority === "urgent" ? "danger" : "attention",
    };
  }
  return null;
}

/**
 * A row's third line: whose work it is when it is not only the viewer's (ADR-0013: "For Asha", "You, and
 * for Asha"; under "Not noted", whose note is missing), who is with them on their own task, and what to
 * hand in. Everyone on it is named once: nobody the first part names is said again, and a freelancer it
 * leaves out (one who has noted it) is among the others. `peopleSaid`: the line says who is with them.
 * `everyone` (Tasks' Upcoming): a shoot that is only their freelancer's says who else is on it too; whoever
 * marks it done is on the line above.
 */
export function rowNote(
  { row, part }: MyTaskItem,
  {
    notNoted,
    everyone = false,
    viewerId,
    nameOf,
    withName,
    brief,
  }: {
    /** The row stands under "Not noted". */
    notNoted: boolean;
    everyone?: boolean;
    viewerId: string;
    nameOf: (memberId: string) => string;
    /** A name on the "With …" line; null for someone the viewer's directory does not have. */
    withName: (memberId: string) => string | null;
    brief: string | null | undefined;
  },
): { note: string | null; peopleSaid: boolean } {
  const named = notNoted ? part.notNoted : [...(part.self ? [viewerId] : []), ...part.forIds];
  const forWhom = forNote(named, viewerId, nameOf);
  const alreadySaid = [part.self ? viewerId : row.primaryOwnerId, ...(forWhom ? named : [])];
  const withWhom = part.self || everyone ? withPeople(row, new Set(alreadySaid), withName) : null;
  const said = [forWhom, withWhom, brief].filter(Boolean);
  return {
    note: said.length > 0 ? said.join(" · ") : null,
    peopleSaid: part.self && withWhom !== null,
  };
}

/** "For Asha", or "You, and for Asha" when the viewer is among them; null when nobody else is. */
export function forNote(
  ids: readonly string[],
  viewerId: string,
  nameOf: (memberId: string) => string,
): string | null {
  const others = ids.filter((id) => id !== viewerId);
  if (others.length === 0) return null;
  const forWho = forLabel(others, nameOf);
  return ids.includes(viewerId)
    ? `You, and ${forWho}`
    : `${forWho.charAt(0).toUpperCase()}${forWho.slice(1)}`;
}
