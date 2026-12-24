import type { BackOrigin } from "@/core/ui/composites/back-link";

import { FROM_TODAY } from "../../today/back";

/**
 * All deliverables' other origins (§14.2 k; the calm Clients, owner 23 Dec 2026): Today, and a client,
 * whose "All 7 open" and Stuck open it narrowed to that client. Back returns to the one it was opened
 * from; from anywhere else it goes to Clients. Shared with its loading screen, so the control never
 * changes when the page arrives.
 */
export const ITEMS_ORIGINS: readonly BackOrigin[] = [
  ...FROM_TODAY,
  { path: "/clients/*", label: "Client" },
];
