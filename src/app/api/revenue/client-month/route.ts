import { backgroundGet } from "@/core/http/background-route";
import { readClientRevenue } from "@/modules/revenue";

/**
 * One client's revenue this IST month (`?client=<id>`), for the Owner's hidden line on that client
 * (v4.16, the calm Clients), read only when the Owner taps Show, never with the page. A background
 * read (ARCHITECTURE §4.4; `no-store`, and the service worker never keeps `/api/*`): 401 signed out;
 * the module checks `finance.view` (403 for the client's own Admin too, and for Crew), and the
 * function refuses anyone else again.
 */
export const dynamic = "force-dynamic";

export const GET = backgroundGet((query) => readClientRevenue({ client: query.get("client") }));
