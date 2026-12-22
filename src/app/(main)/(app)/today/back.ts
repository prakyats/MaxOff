import type { BackOrigin } from "@/core/ui/composites/back-link";

/**
 * Today, for a page it opens whose parent is another screen (§14.2 k; owner 22 Dec 2026: "their back
 * should return to Today"): the month's revenue and By Admin (Reports), the thresholds and who can't
 * be reached (Settings), the Admin's client deliverables (Clients). Back returns to Today and names
 * it; from anywhere else it goes to the page's own parent.
 */
export const FROM_TODAY: readonly BackOrigin[] = [{ path: "/today", label: "Today" }];
