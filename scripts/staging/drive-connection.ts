/**
 * Staging's Google Drive connection for the `drive-copy-check` job: read, renewed, and only given out for the Drive it
 * may work in (`check-account.ts`). And what the check made there, kept for the job's last step in the runner's own
 * folder, which goes with the machine; never printed.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { driveApp, type DriveApp, readDriveEnv } from "@/core/drive/env";
import { about, refreshAccess } from "@/core/drive/google";
import { decryptToken } from "@/core/drive/token-crypto";
import { systemClock } from "@/core/time";

import { refusedDrive } from "./check-account";
import { type Made, Said } from "./check-clean-up";
import { type FoundAccount, notConnected } from "./connection-state";

/** Staging's Supabase project, the one this may read (or a rehearsal on this machine). */
const STAGING_PROJECT_REF = "jcejebyjaqwcumyzrhge";

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Said(`${name} is not set`);
  return value;
}

/** One line for the run's summary: what was found, never an id, a name or an address. */
export function tell(line: string): void {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `- ${line}\n`);
  process.stdout.write(`${line}\n`);
}

/** Compared, never shown: a failed `expect` prints both sides. */
export function sure(holds: boolean, otherwise: string): void {
  if (!holds) throw new Said(otherwise);
}

const madeFile = () => join(process.env.RUNNER_TEMP ?? tmpdir(), "drive-copy-check.json");
export const remember = (made: Made) => writeFileSync(madeFile(), JSON.stringify(made));
export const recall = (): Made | null =>
  existsSync(madeFile()) ? (JSON.parse(readFileSync(madeFile(), "utf8")) as Made) : null;

export type Connection = {
  token: string;
  /** The MaxOff folder. */
  root: string;
  app: DriveApp;
  apiKey: string | null;
  scopes: readonly string[];
  connectedAt: string;
};

export async function connect(): Promise<Connection> {
  const url = new URL(env("SUPABASE_URL"));
  const here = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  sure(here || url.hostname === `${STAGING_PROJECT_REF}.supabase.co`, "Staging only.");

  const key = env("SUPABASE_SECRET_KEY");
  const answer = await fetch(
    `${url.origin}/rest/v1/drive_account?select=state,last_error,updated_at,refresh_token_encrypted,root_folder_id,oauth_app,connected_at`,
    { headers: { apikey: key, authorization: `Bearer ${key}` } },
  );
  const rows = answer.ok
    ? ((await answer.json()) as (FoundAccount & {
        refresh_token_encrypted: string;
        root_folder_id: string;
        oauth_app: string;
        connected_at: string;
      })[])
    : null;
  const why = notConnected(answer.status, rows);
  if (why !== null) throw new Said(why);
  const account = rows!.find((row) => row.state === "connected")!;
  // Without it Google would put the check's folder at the top of that Drive.
  sure(/^[\w-]{10,}$/.test(account.root_folder_id), "The connection has no MaxOff folder.");

  const settings = readDriveEnv();
  if (settings.mode === "off") throw new Said(settings.reason);
  const app = driveApp(account.oauth_app);
  const client = app && settings.apps[app];
  if (!client) throw new Said("The settings of the app that made this connection aren't here.");
  const grant = await refreshAccess(
    fetch,
    {
      refreshToken: await decryptToken(account.refresh_token_encrypted, settings.tokenKey),
      client,
    },
    systemClock(),
  );
  // Asked before anything is made there: the studio's own account connected on staging by mistake stops here.
  const refused = refusedDrive(
    await about(fetch, grant.accessToken),
    process.env.DRIVE_CHECK_ACCOUNT,
  );
  if (refused !== null) throw new Said(refused);
  return {
    token: grant.accessToken,
    root: account.root_folder_id,
    app,
    apiKey: settings.apiKey,
    scopes: grant.scopes,
    connectedAt: account.connected_at,
  };
}
