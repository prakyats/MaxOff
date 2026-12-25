import { redirect } from "next/navigation";

import { ME_PATH } from "@/core/auth/second-step-paths";

/** Two-step sign-in's old address (v4.22.0): each has their own in Me since (ADR-0019, owner 24 Dec 2026). */
export default function OldSignInSettingsPage() {
  redirect(ME_PATH);
}
