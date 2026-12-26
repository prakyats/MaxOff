import { backgroundGet } from "@/core/http/background-route";
import { readLeaving } from "@/modules/team";

/**
 * What a person has open, read once as the Owner's Deactivate window opens (`?member=<id>`). A
 * background call (ARCHITECTURE §4.4): counts only, never an amount.
 */
export const dynamic = "force-dynamic";

export const GET = backgroundGet((query) => readLeaving({ memberId: query.get("member") }));
