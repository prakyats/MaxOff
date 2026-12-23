// What `scripts/staging-counts.mjs` counts on STAGING since a day: members, upload links and what came by them, and
// the Google Drive connection. Counts and MaxOff's own code words only, asked for as counts (`head`), so
// no name, address or id is even read. Tested in `tests/staging-counts.test.ts`.

/** The history rows counted by their action: who changed the team, the links or the connection. */
export const HISTORY = ["members", "upload_links", "drive_account"];

/** `2026-12-19` → that day's first instant in India. */
export function sinceInstant(day) {
  const instant = `${day}T00:00:00+05:30`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(instant))) {
    throw new Error("The day must be a date, YYYY-MM-DD.");
  }
  return instant;
}

/** Every count, read with the service client. */
export async function stagingCounts(service, day) {
  const since = sinceInstant(day);
  const count = async (table, where = (query) => query) => {
    const { count: rows, error } = await where(
      service.from(table).select("*", { count: "exact", head: true }),
    );
    if (error || rows === null) throw new Error(`${table} could not be counted`);
    return rows;
  };
  const history = {};
  for (const entity of HISTORY) {
    history[entity] = {};
    for (let from = 0; ; from += 1000) {
      const { data, error } = await service
        .from("activity_log")
        .select("action")
        .eq("entity", entity)
        .gte("at", since)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error("the history could not be counted");
      for (const { action } of data) {
        history[entity][action] = (history[entity][action] ?? 0) + 1;
      }
      if (data.length < 1000) break;
    }
  }
  return {
    day,
    members: {
      all: await count("members"),
      active: await count("members", (q) => q.eq("status", "active")),
      added: await count("members", (q) => q.gte("created_at", since)),
      changed: await count("members", (q) => q.lt("created_at", since).gte("updated_at", since)),
    },
    links: {
      open: await count("upload_links", (q) => q.is("stopped_at", null)),
      openMade: await count("upload_links", (q) =>
        q.is("stopped_at", null).gte("created_at", since),
      ),
      made: await count("upload_links", (q) => q.gte("created_at", since)),
      // In Drive, or removed there since.
      received: await count("upload_files", (q) => q.in("state", ["done", "missing_in_drive"])),
    },
    drive: {
      connected: await count("drive_account", (q) => q.eq("state", "connected")),
      connectedSince: await count("drive_account", (q) => q.gte("connected_at", since)),
    },
    history,
  };
}

/** The table the job prints: numbers beside fixed words. */
export function countsTable({ day, members, links, drive, history }) {
  const rows = [
    ["Members", members.all],
    ["Members, active", members.active],
    [`Members added since ${day}`, members.added],
    [`Members changed since ${day}`, members.changed],
    ["Upload links open now", links.open],
    [`Upload links open now, made since ${day}`, links.openMade],
    [`Upload links made since ${day}`, links.made],
    ["Files received by upload links", links.received],
    ["Google Drive connected", drive.connected > 0 ? "yes" : "no"],
    [`Google Drive connected again since ${day}`, drive.connectedSince > 0 ? "yes" : "no"],
    ...HISTORY.map((entity) => [
      `History since ${day}: ${entity}`,
      Object.entries(history[entity])
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([action, rows]) => `${action} ${rows}`)
        .join(", ") || "none",
    ]),
  ];
  return ["| Staging | Count |", "|---|---|", ...rows.map(([k, v]) => `| ${k} | ${v} |`), ""].join(
    "\n",
  );
}
