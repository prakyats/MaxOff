import { backgroundPost } from "@/core/http/background-route";
import { countAppSpeed } from "@/modules/reports";

/**
 * How fast one phone's or laptop's screens opened, sent once as MaxOff is put away (`core/observability/app-speed.ts`;
 * the Owner's App speed page, ARCHITECTURE §18.4). A background call (ARCHITECTURE §4.4): the page has
 * gone and nobody reads the answer. The session only says it is one of the team; the times are kept
 * without a name.
 */
export const POST = backgroundPost(countAppSpeed);
