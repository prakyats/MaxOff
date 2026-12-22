import { DriveApiError } from "./google";

/**
 * What Google's refusal to take a file means for whoever waits (WORKFLOWS §5B.6, §5C): the one place that
 * reads it, for upload links and hand-ins alike.
 *
 * Google documents no error for its **daily limit** (about 750 GB uploaded and copied). What it answers
 * in practice (rclone issue 3857, and rclone's own check since): 403, `userRateLimitExceeded`, and exactly
 * "User rate limit exceeded." The passing per-user limit has the same reason in other words: "User Rate
 * Limit Exceeded" (Google's own error guide), alone or with "Rate of requests for user exceed configured
 * project quota…" after it. Taken for the daily one, a burst of photos would pause a whole upload link for
 * 15 minutes and tell the Owner so.
 */
export type UploadRefusal =
  /** No more files for now: pause, and carry on by itself. */
  | "daily_limit"
  /** Passing: too many requests at once, or an outage. Ask again shortly. */
  | "busy"
  /** The account's storage is full. */
  | "full"
  /** Anything else. */
  | "other";

const PASSING = new Set(["rateLimitExceeded", "userRateLimitExceeded", "sharingRateLimitExceeded"]);
const FULL = new Set(["storageQuotaExceeded", "quotaExceeded", "teamDriveFileLimitExceeded"]);

export function uploadRefusal(error: DriveApiError): UploadRefusal {
  if (error instanceof DriveDailyLimitError || namesDailyLimit(error)) return "daily_limit";
  if (error.status === 429 || error.status >= 500) return "busy";
  if (error.reason ? PASSING.has(error.reason) : /rate ?limit ?exceeded/i.test(error.message)) {
    return "busy";
  }
  if (
    error.reason ? FULL.has(error.reason) : /storage.*quota|quota.*storage/i.test(error.message)
  ) {
    return "full";
  }
  return "other";
}

/** Google refused for its daily limit, and refused again when asked once more. */
export class DriveDailyLimitError extends DriveApiError {
  constructor(refusal: DriveApiError) {
    super(refusal.message, refusal.status, refusal.reason);
    this.name = "DriveDailyLimitError";
  }
}

/** A refusal that says so outright (words Google has used for it, kept from v4.5). */
function namesDailyLimit(error: DriveApiError): boolean {
  if (error.status !== 403) return false;
  if (error.reason === "uploadLimitExceeded" || error.reason === "dailyLimitExceeded") return true;
  return /\b(daily|upload) ?limit|dailyLimitExceeded|uploadLimitExceeded/i.test(error.message);
}

/** Google's exact words for the daily limit; its guide's capitals are the passing one. */
const DAILY_WORDS = "User rate limit exceeded.";

/** Those words might still answer a moment's burst: never believed the first time. */
function readsAsDailyLimit(error: unknown): error is DriveApiError {
  if (!(error instanceof DriveApiError)) return false;
  if (namesDailyLimit(error)) return true;
  if (error.status !== 403 || (error.reason && error.reason !== "userRateLimitExceeded"))
    return false;
  return error.message.trim() === DAILY_WORDS;
}

/** How long before a refusal that reads as the daily limit is asked again. */
const ASK_AGAIN_MS = 1000;

/** Opens one upload; a daily-limit refusal, confirmed by asking once more, becomes its own error. */
export async function openUnlessDailyLimit<T>(open: () => Promise<T>): Promise<T> {
  try {
    return await open();
  } catch (error) {
    if (!readsAsDailyLimit(error)) throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
  try {
    return await open();
  } catch (error) {
    throw readsAsDailyLimit(error) ? new DriveDailyLimitError(error) : error;
  }
}
