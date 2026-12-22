import * as Sentry from "@sentry/nextjs";

import { browserBeforeSend } from "./offline-filter";
import { sentryOptions } from "./options";
import { startScreenSpeed } from "./screen-speed-sdk";

/**
 * The browser SDK, loaded on demand by `client.ts` (task 2.8): once the page is idle, or at once
 * when an error arrives first. Nothing else imports `@sentry/nextjs` in the browser. A fetch that
 * failed offline is dropped before the scrubber (`offline-filter.ts`). The phone speed measure
 * starts with it (`screen-speed-sdk.ts`), so it costs the first load nothing either.
 */
export function initClientSdk() {
  const options = sentryOptions("client");
  Sentry.init({ ...options, beforeSend: browserBeforeSend(options.beforeSend) });
  try {
    startScreenSpeed(Sentry, process.env.NEXT_PUBLIC_APP_VERSION ?? "local");
  } catch {
    // A browser that keeps none of these records sends no times; its error reports go on.
  }
  return Sentry;
}
