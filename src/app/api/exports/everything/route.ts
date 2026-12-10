import { backgroundPost } from "@/core/http/background-route";

import { readEverything } from "./read";

/**
 * "Everything, for your AI assistant" (master export): built on the Owner's tap, never with a
 * page. Same-origin POST only; 401 signed out; 403 without `reports.all`. `no-store`: the text is
 * never cached, and never stored server-side (ADR-0007 amendment 2026-12-03).
 */
export const dynamic = "force-dynamic";

export const POST = backgroundPost((body) => readEverything(body));
