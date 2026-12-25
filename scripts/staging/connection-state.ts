import { formatDateTime } from "@/core/time";

/** What the check may say of the connection it found: how it stands and since when, never an address or Google's words. */
export type FoundAccount = { state: string; last_error: string | null; updated_at: string };

const WORDS: Readonly<Record<string, string>> = {
  needs_reconnect: "needs reconnecting",
  disconnected: "is disconnected",
};

function cause({ state, last_error }: FoundAccount): string {
  if (state !== "needs_reconnect") return "";
  // The app's own line for a changed key (`core/drive/server.ts`); anything else came from Google.
  return last_error?.startsWith("MaxOff's Drive key changed")
    ? " MaxOff's key for the stored access has changed."
    : " Google refused to renew it.";
}

/** Why there is nothing to work with, or null when exactly one account is connected. */
export function notConnected(status: number, rows: readonly FoundAccount[] | null): string | null {
  if (status !== 200 || rows === null)
    return `Staging's database didn't say how Google Drive is connected (${status}).`;
  const connected = rows.filter((row) => row.state === "connected").length;
  if (connected === 1) return null;
  if (connected > 1) return "Staging has more than one connected Google Drive.";
  const [row] = rows;
  if (!row) return "Staging's Google Drive was never connected.";
  return `Staging's Google Drive ${WORDS[row.state] ?? "isn't connected"}, since ${formatDateTime(row.updated_at)}.${cause(row)}`;
}
