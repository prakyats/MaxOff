import { backgroundPost } from "@/core/http/background-route";
import { leaveOutHandinFile } from "@/modules/handin";

/**
 * v5.5: a file left out before MaxOff had answered for it: the upload engine says so when the answer
 * comes. A background call (ARCHITECTURE §4.4) it sends on its own; refused from another origin.
 */
export const dynamic = "force-dynamic";

export const POST = backgroundPost((body) => leaveOutHandinFile(body));
