// The Worker entry (task 3.3, ARCHITECTURE §11): OpenNext's handler for every request, plus the
// cron triggers (`wrangler.jsonc` → `triggers.crons`). A cron cannot run inside Postgres when
// the job needs the network (deleting objects in R2), so the schedule lives on the Worker and
// calls the app's own `/api/cron/<job>` route through the self-reference binding, with the
// shared secret the route checks. `wrangler deploy` bundles this file; `.open-next/worker.js`
// is what `pnpm build:worker` produced.
import openNext from "../.open-next/worker.js";
import { withEntryReport } from "../src/core/observability/entry-report.ts";
import { createEntry } from "./entry.js";

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "../.open-next/worker.js";

// An exception that escapes either handler (the 1101) is reported to Sentry once and rethrown,
// so Cloudflare answers as before (`core/observability/entry-report.ts`, issue #52).
export default withEntryReport(createEntry(openNext));
