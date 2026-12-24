import type { BackOrigin } from "@/core/ui/composites/back-link";

/**
 * Settings → Notifications, for Thresholds, which its emails held back open (§14.2 k): back returns there and
 * names it; from anywhere else it goes to Settings.
 */
export const FROM_NOTIFICATIONS: readonly BackOrigin[] = [
  { path: "/settings/notifications", label: "Notifications" },
];

/** Settings → Sign-in, which the Owner's "Two-step sign-in" in Me opens too: back returns to Me from there. */
export const FROM_ME: readonly BackOrigin[] = [{ path: "/me", label: "Me" }];
