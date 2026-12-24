/**
 * The Owner's and an Admin's Alerts, a line an alert, and one person's alerts of one kind on one day on
 * **one** line ("Asha added 5 projects", owner 23 Dec 2026). Pure and small: the words come with each line
 * from the server (`calm-words.ts`), so the page that adds "Show older" can fold them together again.
 *
 * **A line only says what is known.** It counts things, not alerts: a task handed in twice is one task, and a
 * project's five new deliverables are five. While older ones of its day are still to come it says "11+".
 */

/** Who caused an alert, as the reader's directory names them; null for one of MaxOff's own. */
export type AlertActor = { id: string; name: string | null; avatarFileId: string | null } | null;

/** Where "Show older" carries on: the newest row of the last entry shown. */
export type AlertsCursor = { at: string; id: string };

/** An alert as those lists say it. */
export interface AlertLine {
  /** The newest alert's id: what the line opens (`/open?n=`) or reads. */
  id: string;
  createdAt: string;
  /** It has a record to open. */
  opens: boolean;
  /** How many alerts about one record it holds (1 for most). */
  runSize: number;
  unread: boolean;
  /** The reader still has to decide it: the hourglass. */
  waiting: boolean;
  actor: AlertActor;
  title: string;
  /** The one more thing worth reading here; the rest is one tap in. */
  detail: string | null;
  /** The run's size, when the title doesn't say it. */
  count: number | null;
  /** Its day, its person and its kind of alert; null when nobody caused it. */
  kin: string | null;
  /** An older alert of its kin comes after it, on this page or a later one. */
  more: boolean;
  /** How it reads among one person's others of that day; null when it always stands alone. */
  among: AmongOthers | null;
}

export interface AmongOthers {
  /** The same day, the same person, the same thing done, and the same answer where there is one. */
  key: string;
  /** What it is about: two alerts about one task tell of one task. */
  record: string;
  /** How many new things it brings, where one alert can bring several (a project's deliverables). */
  adds?: number;
  /** "Asha added {n} projects". */
  line: string;
  /** What the line says instead of the names of what is in it. */
  note?: string;
  /** What is true of all of them, before their names ("Approved by the Owner"). */
  each?: string;
  /** Its name in the line, where that says more than its own ("Menu photos (late)"). */
  listed?: string;
  /** Its own name and detail under that line, which already says who and what. */
  name: string;
  detail: string | null;
}

/** One entry of the list: an alert, or a person's alerts of one kind that day. */
export type AlertEntry =
  | { kind: "one"; id: string; createdAt: string; line: AlertLine }
  | {
      kind: "many";
      /** The day, the person and the thing done: it stays the same line when more of them load. */
      id: string;
      createdAt: string;
      title: string;
      detail: string | null;
      lines: AlertLine[];
    };

/** What one person's alerts tell of together: how many things, and each one's name once. */
function told(group: readonly AlertLine[]): { count: number; names: string[]; several: boolean } {
  const names = new Map<string, string>();
  let added = 0;
  for (const { among } of group) {
    if (!among) continue;
    if (!names.has(among.record)) names.set(among.record, among.listed ?? among.name);
    added += among.adds ?? 0;
  }
  return {
    count: added || names.size,
    names: [...names.values()],
    // Two alerts about one task are not "2 tasks", so they stay two lines; new things add up.
    several: added > 0 ? group.length > 1 : names.size > 1,
  };
}

/**
 * Lines (newest first) as the list draws them. A folded line stands where its newest alert does, and holds
 * that person's others of the day wherever they came; two things or more fold, one stays itself.
 */
export function alertEntries(lines: readonly AlertLine[]): AlertEntry[] {
  const together = new Map<string, AlertLine[]>();
  /** The oldest one shown of each kin: when even that one has more, some are still to come. */
  const oldest = new Map<string, AlertLine>();
  for (const line of lines) {
    if (line.kin) oldest.set(line.kin, line);
    if (!line.among) continue;
    const group = together.get(line.among.key);
    if (group) group.push(line);
    else together.set(line.among.key, [line]);
  }
  const entries: AlertEntry[] = [];
  for (const line of lines) {
    const { among } = line;
    const group = among ? (together.get(among.key) ?? []) : [];
    const { count, names, several } = told(group);
    if (!among || !several) {
      entries.push({ kind: "one", id: line.id, createdAt: line.createdAt, line });
    } else if (group[0] === line) {
      const toCome = line.kin ? (oldest.get(line.kin)?.more ?? false) : false;
      const named = toCome ? `${names.join(", ")}, …` : names.join(", ");
      entries.push({
        kind: "many",
        id: among.key,
        createdAt: line.createdAt,
        title: among.line.replace("{n}", toCome ? `${count}+` : String(count)),
        detail: among.note ?? (among.each ? `${among.each} · ${named}` : named),
        lines: group.map((one) =>
          one.among ? { ...one, title: one.among.name, detail: one.among.detail } : one,
        ),
      });
    }
  }
  return entries;
}
