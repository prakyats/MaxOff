/**
 * `GET /api/deployment`: the deployment id this server was built with (Next's `deploymentId`,
 * `core/lib/deployment-id.ts`). A tab compares it with its own `<html data-dpl-id>` when it comes
 * back into view, so a tab opened before a deploy says "MaxOff was updated" before its next Save
 * fails (`core/ui/connection/app-updated-notice.tsx`). No database, no session data, never cached;
 * public like every `/api/*` route (the id is in every page's HTML already).
 */
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(
    { id: process.env.NEXT_DEPLOYMENT_ID || null },
    { headers: { "cache-control": "no-store" } },
  );
}
