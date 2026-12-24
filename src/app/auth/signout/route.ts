import { redirect } from "next/navigation";

import { endDeadSession } from "@/core/auth/server";

export const dynamic = "force-dynamic";

/** Ends a session that is over (`endDeadSession`); `requireMember()` and `/second-step` send people here. */
export async function GET() {
  redirect(await endDeadSession());
}
