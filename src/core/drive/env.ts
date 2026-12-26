/**
 * Google Drive configuration (v4.0, ADR-0010; two Google apps, ADR-0020). The values are read at
 * runtime (Worker secrets through `deploy.yml`; `.env.local` locally) and checked with zod. Without
 * the first three **Drive is not set up**: Settings says so, nothing calls Google, and the app never
 * crashes. The studio's own app is optional: missing or malformed, everything runs on the main one.
 * So is the API key (v5.5): without it nobody is offered to paste a Drive link.
 * Values are never printed or logged here.
 */
import { z } from "zod";

export const GOOGLE_OAUTH_CLIENT_ID = "GOOGLE_OAUTH_CLIENT_ID";
export const GOOGLE_OAUTH_CLIENT_SECRET = "GOOGLE_OAUTH_CLIENT_SECRET";
export const GOOGLE_PERSONAL_CLIENT_ID = "GOOGLE_PERSONAL_CLIENT_ID";
export const GOOGLE_PERSONAL_CLIENT_SECRET = "GOOGLE_PERSONAL_CLIENT_SECRET";
export const DRIVE_TOKEN_KEY = "DRIVE_TOKEN_KEY";
export const GOOGLE_DRIVE_API_KEY = "GOOGLE_DRIVE_API_KEY";

export type EnvSource = Readonly<Record<string, string | undefined>>;

/**
 * The Google apps a connection may have been issued by (`drive_account.oauth_app`): MaxOff's first
 * one, which reaches only the files it made, and the studio's own ("Personal"), for the whole Drive.
 */
export type DriveApp = "main" | "personal";
export type DriveClient = { clientId: string; clientSecret: string };

const CLIENT_ID_END = /\.apps\.googleusercontent\.com$/;
const clientId = (name: string) =>
  z.string().trim().regex(CLIENT_ID_END, `${name} must be a web client id`);
/** A client id here means the two were pasted into each other's box: both are named, not the id alone. */
const clientSecret = (name: string) =>
  z
    .string()
    .trim()
    .min(10, `${name} is too short`)
    .refine((value) => !CLIENT_ID_END.test(value), `${name} is a client id`);

const driveEnvSchema = z.object({
  [GOOGLE_OAUTH_CLIENT_ID]: clientId(GOOGLE_OAUTH_CLIENT_ID),
  [GOOGLE_OAUTH_CLIENT_SECRET]: clientSecret(GOOGLE_OAUTH_CLIENT_SECRET),
  // 32 random bytes, base64 (`openssl rand -base64 32`): the AES-256-GCM key for the tokens.
  [DRIVE_TOKEN_KEY]: z
    .string()
    .trim()
    .refine((value) => decodedLength(value) === 32, `${DRIVE_TOKEN_KEY} must be 32 bytes, base64`),
});

const personalAppSchema = z.object({
  [GOOGLE_PERSONAL_CLIENT_ID]: clientId(GOOGLE_PERSONAL_CLIENT_ID),
  [GOOGLE_PERSONAL_CLIENT_SECRET]: clientSecret(GOOGLE_PERSONAL_CLIENT_SECRET),
});

export type DriveEnv =
  | {
      mode: "on";
      tokenKey: string;
      /** The app each connection is renewed with; null: its settings aren't here. */
      apps: Record<DriveApp, DriveClient | null>;
      /** What a new sign-in uses: the studio's own app as soon as its settings are here. */
      connectWith: { app: DriveApp; client: DriveClient };
      /** The studio's own app is half set up: the names of the missing or faulty values, its API key's too. */
      personalFaults: string[];
      /** Looks at a pasted Drive link as a stranger would, with no account (v5.5); null: not set. */
      apiKey: string | null;
    }
  | { mode: "off"; reason: string };

export function readDriveEnv(env: EnvSource = process.env): DriveEnv {
  const raw = {
    [GOOGLE_OAUTH_CLIENT_ID]: env[GOOGLE_OAUTH_CLIENT_ID],
    [GOOGLE_OAUTH_CLIENT_SECRET]: env[GOOGLE_OAUTH_CLIENT_SECRET],
    [DRIVE_TOKEN_KEY]: env[DRIVE_TOKEN_KEY],
  };
  if (Object.values(raw).every((value) => value === undefined || value.trim() === "")) {
    return { mode: "off", reason: "Google Drive is not set up for this environment." };
  }
  const parsed = driveEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const names = faultyNames(parsed.error).join(", ");
    return { mode: "off", reason: `Google Drive settings are incomplete: ${names}.` };
  }
  const main: DriveClient = {
    clientId: parsed.data[GOOGLE_OAUTH_CLIENT_ID],
    clientSecret: parsed.data[GOOGLE_OAUTH_CLIENT_SECRET],
  };
  const personal = readPersonalApp(env);
  const pasting = readApiKey(env);
  return {
    mode: "on",
    tokenKey: parsed.data[DRIVE_TOKEN_KEY],
    apps: { main, personal: personal.client },
    connectWith: personal.client
      ? { app: "personal", client: personal.client }
      : { app: "main", client: main },
    // The key belongs to the studio's own app: said once that app is here, or when what is pasted is no key.
    personalFaults: [
      ...personal.faults,
      ...(pasting.wrong || (personal.client && !pasting.key) ? [GOOGLE_DRIVE_API_KEY] : []),
    ],
    apiKey: pasting.key,
  };
}

/** The key a pasted link is looked at with; a client id or a client secret in its box is none. */
function readApiKey(env: EnvSource): { key: string | null; wrong: boolean } {
  const key = env[GOOGLE_DRIVE_API_KEY]?.trim() ?? "";
  const right =
    /^[\w.-]{20,200}$/.test(key) && !CLIENT_ID_END.test(key) && !key.startsWith("GOCSPX-");
  return { key: right ? key : null, wrong: key !== "" && !right };
}

/** May people paste Drive links here: Drive is set up, and the key a link is looked at with is there. */
export function canPasteDriveLinks(env: EnvSource = process.env): boolean {
  const drive = readDriveEnv(env);
  return drive.mode === "on" && drive.apiKey !== null;
}

function readPersonalApp(env: EnvSource): { client: DriveClient | null; faults: string[] } {
  const raw = {
    [GOOGLE_PERSONAL_CLIENT_ID]: env[GOOGLE_PERSONAL_CLIENT_ID],
    [GOOGLE_PERSONAL_CLIENT_SECRET]: env[GOOGLE_PERSONAL_CLIENT_SECRET],
  };
  if (Object.values(raw).every((value) => value === undefined || value.trim() === "")) {
    return { client: null, faults: [] };
  }
  const parsed = personalAppSchema.safeParse(raw);
  if (!parsed.success) return { client: null, faults: faultyNames(parsed.error) };
  return {
    client: {
      clientId: parsed.data[GOOGLE_PERSONAL_CLIENT_ID],
      clientSecret: parsed.data[GOOGLE_PERSONAL_CLIENT_SECRET],
    },
    faults: [],
  };
}

/** The names of the faulty values only, never the values. */
function faultyNames(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((issue) => String(issue.path[0])))];
}

/** `drive_account.oauth_app` as this version knows it; null: an app of a newer release. */
export function driveApp(value: string | null | undefined): DriveApp | null {
  return value === "main" || value === "personal" ? value : null;
}

function decodedLength(base64: string): number {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return -1;
  return (base64.length / 4) * 3 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
}
