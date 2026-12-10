import { backgroundPost } from "@/core/http/background-route";

import { recordEverything } from "../read";

/**
 * The master export's audit (advisor review 3 Dec 2026): one row per Copy for AI, Share to… or
 * Download .md (kind, mode, action, size, section names; never the text). Same-origin POST only;
 * 401 signed out; 403 without `reports.all`.
 */
export const dynamic = "force-dynamic";

export const POST = backgroundPost((body) => recordEverything(body));
