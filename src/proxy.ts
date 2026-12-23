import type { NextRequest } from "next/server";

import { updateSession } from "@/core/auth/session";

/**
 * Next 16 proxy (Node runtime; bundled by OpenNext as Node middleware). It only refreshes the
 * session cookies and redirects from the JWT alone; every real decision lives in `core/auth`
 * (ADR-0011 rule 3, ADR-0012). Static assets and the PWA files are excluded so `/offline`,
 * `sw.js` and the manifest never depend on a session.
 *
 * The two rules after the first bring every action here whatever its path (v7.5,
 * `core/auth/page-posts.ts`). OpenNext reads a rule's path only, so on the Worker the proxy runs for
 * every path that is no asset, and lets a request for a file go by.
 */
export default function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|icons/|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:png|svg|ico|webp|txt)$).*)",
    { source: "/:path*", has: [{ type: "header", key: "next-action" }] },
    {
      source: "/:path*",
      has: [{ type: "header", key: "content-type", value: "multipart/form-data.*" }],
    },
  ],
};
