import * as Sentry from "@sentry/nextjs";

import { browserBeforeSend } from "./offline-filter";
import { sentryOptions } from "./options";
import { startScreenSpeed } from "./screen-speed-sdk";

/**
 * The browser defaults that report no error (ARCHITECTURE §18.2: errors only). `BrowserSession`
 * ("release health") sent two requests to Sentry on **every tap that opened a screen**, each with
 * the member's id and the time: a log of who was using the app when, that nobody reads, sharing
 * a weak connection with the screen being opened (found 22 Dec 2026 while building the phone
 * speed, whose times must name no person).
 */
export const BROWSER_UNUSED_INTEGRATIONS: readonly string[] = ["BrowserSession"];

export function browserIntegrations<T extends { name: string }>(defaults: T[]): T[] {
  return defaults.filter(({ name }) => !BROWSER_UNUSED_INTEGRATIONS.includes(name));
}

/**
 * The browser SDK, loaded on demand by `client.ts` (task 2.8): once the page is idle, or at once
 * when an error arrives first. Nothing else imports `@sentry/nextjs` in the browser. A fetch that
 * failed offline is dropped before the scrubber (`offline-filter.ts`). The phone speed measure
 * starts with it (`screen-speed-sdk.ts`), so it costs the first load nothing either.
 */
export function initClientSdk() {
  const options = sentryOptions("client");
  Sentry.init({
    ...options,
    beforeSend: browserBeforeSend(options.beforeSend),
    integrations: browserIntegrations,
  });
  try {
    startScreenSpeed(Sentry, process.env.NEXT_PUBLIC_APP_VERSION ?? "local");
  } catch {
    // A browser that keeps none of these records sends no times; its error reports go on.
  }
  return Sentry;
}
