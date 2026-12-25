/**
 * Settings → Google Drive, in words (v4.0). Pure: the page passes `drive_status()` and the
 * `?drive=` outcome; the screen and its tests read the same lines. No token ever reaches here
 * (`drive_status()` holds none).
 */
import { sizeWords } from "@/core/lib/size-words";

import { type DriveApp, driveApp, type DriveEnv } from "./env";

export { sizeWords };

export type DriveState = "connected" | "needs_reconnect" | "disconnected";

export type DriveStatus = {
  state: DriveState;
  email: string | null;
  connectedAt: string | null;
  totalBytes: number | null;
  usedBytes: number | null;
  checkedAt: string | null;
  lastError: string | null;
  /** The Google app that issued the connection (ADR-0020); null: never connected, or a newer one. */
  app: DriveApp | null;
  /** When Google ends the access by itself, if it said so at the sign-in. */
  endsAt: string | null;
};

const STATES: readonly DriveState[] = ["connected", "needs_reconnect", "disconnected"];

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function bytes(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** `drive_status()`'s jsonb, read defensively: anything unexpected is "not connected". */
export function toDriveStatus(raw: unknown): DriveStatus {
  const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const state = STATES.find((s) => s === row.state) ?? "disconnected";
  return {
    state,
    email: text(row.google_email),
    connectedAt: text(row.connected_at),
    totalBytes: bytes(row.quota_total_bytes),
    usedBytes: bytes(row.quota_used_bytes),
    checkedAt: text(row.quota_checked_at),
    lastError: text(row.last_error),
    app: driveApp(text(row.oauth_app)),
    endsAt: text(row.grant_ends_at),
  };
}

export type SpaceView = {
  /** Whole per cent used, 0 to 100, for the bar. */
  percent: number;
  /** "640 GB free of 2 TB" */
  line: string;
  /** 80 % and up: the line is a warning; 90 % and up: urgent. */
  level: "ok" | "warning" | "urgent";
};

export function spaceView(status: DriveStatus): SpaceView | null {
  if (status.totalBytes === null || status.usedBytes === null || status.totalBytes <= 0) {
    return null;
  }
  const ratio = Math.min(status.usedBytes / status.totalBytes, 1);
  const percent = Math.floor(ratio * 100);
  const free = Math.max(status.totalBytes - status.usedBytes, 0);
  return {
    percent,
    line: `${sizeWords(free)} free of ${sizeWords(status.totalBytes)}`,
    level: percent >= 90 ? "urgent" : percent >= 80 ? "warning" : "ok",
  };
}

/**
 * The line under the heading: what it means, in one sentence. The heading alone names the state (owner,
 * 26 Nov). `canReconnect`: whether the page has the button for it.
 */
export function stateLine(status: DriveStatus, canReconnect = true): string {
  switch (status.state) {
    case "connected":
      return "Files handed in on tasks and sent through upload links are saved in this Google account.";
    case "needs_reconnect":
      return `MaxOff can no longer reach this Google account.${canReconnect ? " Reconnect to carry on." : ""}`;
    case "disconnected":
      return "Connect the studio's Google account: files handed in on tasks and sent through upload links are saved in its Drive.";
  }
}

export type ConnectionView = {
  /** The one solid button, when there is something to do. */
  primary: "Connect Google Drive" | "Reconnect" | null;
  /** "Use another account" beside it: the first app's only, as the studio's own lets in just the account that made it. */
  another: boolean;
  /** Why to reconnect, although it works; or why it can't be done from here. */
  notice: string | null;
  /** What Google's own screen will ask, when it asks for the whole Drive. */
  consent: string | null;
  /** Through which app, once it is the studio's own. */
  through: string | null;
};

const CONSENT =
  "Google will ask to let MaxOff see, edit, create and delete all files in this Drive. Allow it: MaxOff needs this to copy files from Drive links. It never changes a file it didn't make.";

/**
 * What Settings offers for the connection, with the Google apps this environment has (ADR-0020). With
 * the main app alone it is what it always was. Once the studio's own app is set up, every sign-in goes
 * through it, so an account still on the main app is asked to reconnect once. `when` writes a time.
 */
export function connectionView(
  status: DriveStatus,
  env: DriveEnv & { mode: "on" },
  when: (iso: string) => string,
): ConnectionView {
  const own = env.connectWith.app === "personal";
  const { state } = status;
  const connected = state === "connected";
  if (state !== "disconnected" && status.app !== null && !env.apps[status.app]) {
    return {
      primary: null,
      another: false,
      notice: connected
        ? "The settings of the Google app this account is connected through are missing on this environment, so its access can't be renewed."
        : "The settings of the Google app this account was connected through are missing on this environment, so it can't be reconnected from here.",
      consent: null,
      through: null,
    };
  }
  const move = connected && own && status.app === "main";
  const ending = connected && status.endsAt !== null;
  const primary =
    state === "disconnected"
      ? "Connect Google Drive"
      : !connected || move || ending
        ? "Reconnect"
        : null;
  return {
    primary,
    another: connected && !own,
    notice: move
      ? "Reconnect once, with this same Google account: MaxOff now uses the studio's own Google app."
      : ending
        ? `Google ends this access on ${when(status.endsAt ?? "")}. Reconnect before then.`
        : null,
    consent: own && primary ? CONSENT : null,
    through: connected && status.app === "personal" ? "Through the studio's own Google app." : null,
  };
}

/** What the screen says after Google sends the Owner back (`?drive=`); null for anything else. */
export function outcomeLine(
  outcome: string | null | undefined,
  /** The account in use, and whether the sign-in goes through the studio's own Google app. */
  now: { email: string | null; own: boolean } = { email: null, own: false },
): { tone: "success" | "error"; text: string } | null {
  switch (outcome) {
    case "connected":
      return { tone: "success", text: "Google Drive is connected." };
    case "reconnected":
      return { tone: "success", text: "Google Drive is reconnected." };
    case "account_switched":
      return {
        tone: "success",
        text: "Now using the new Google account. Nothing was moved or deleted from the old one.",
      };
    case "another_account": {
      const say = `That was another Google account, so nothing has changed. Reconnect with ${now.email ?? "the one below"}`;
      return {
        tone: "error",
        text: now.own
          ? `${say}. If Google refuses it, the studio's Google app was made with a different account.`
          : `${say}, or disconnect first to use another one.`,
      };
    }
    case "folder_not_seen":
      return {
        tone: "error",
        text: "Nothing has changed, and files are saved as before. MaxOff's folder can't be seen through the studio's own Google app yet. Reconnect again in a few minutes.",
      };
    case "disconnected":
      return {
        tone: "success",
        text: "Google Drive is disconnected. Everything already in it stays there.",
      };
    case "cancelled":
      return { tone: "error", text: "Google Drive was not connected: the sign-in was cancelled." };
    case "expired":
      return {
        tone: "error",
        text: "That sign-in took too long or came from another tab. Tap Connect again.",
      };
    case "no_access":
      return {
        tone: "error",
        text: "Google did not give MaxOff access to Drive. Tap Connect again and allow access when Google asks.",
      };
    case "other_app":
      return {
        tone: "error",
        text: "This account was connected through the studio's own Google app, and that app's settings are missing on this environment. Put them back and reconnect, or use another account.",
      };
    case "failed":
      return { tone: "error", text: "Google Drive could not be connected. Try again in a minute." };
    case "off":
      return { tone: "error", text: "Google Drive is not set up for this environment yet." };
    default:
      return null;
  }
}
