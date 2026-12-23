import { notFound } from "next/navigation";

import { resolveAppOrigin } from "@/core/lib/app-url";
import { digestSamplePage } from "@/core/notifications/digest-content";
import {
  digestDiagnosticEnv,
  isDigestDiagnosticEnabled,
} from "@/core/notifications/digest-diagnostic";
import { readMorningPreview } from "@/core/notifications/digest-preview";
import { renderMorningEmail } from "@/core/notifications/morning-message-content";
import { observabilityEnv } from "@/core/observability/env";

// Evaluated per request, never at build time (see /diagnostics/sentry).
export const dynamic = "force-dynamic";

/**
 * v3.1: what the Owner's morning message holds now (`morning_message_preview()`, a read only), each
 * line with its screen. It goes out as a push only (owner, 23 Dec 2026): this page is the message as
 * an email, with the subject and text part above it. Local and staging builds only (production
 * 404s); the Owner only (anyone else 404s). Nothing is written or sent.
 */
export async function GET(request: Request): Promise<Response> {
  const appEnv = observabilityEnv().appEnv;
  if (!isDigestDiagnosticEnabled(digestDiagnosticEnv(appEnv))) notFound();
  const payload = await readMorningPreview();
  if (!payload) notFound();
  const url = new URL(request.url);
  const origin = resolveAppOrigin(
    process.env.NEXT_PUBLIC_APP_URL,
    url.host,
    url.protocol.replace(":", ""),
    appEnv,
  );
  return new Response(digestSamplePage(renderMorningEmail(payload, origin)), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
