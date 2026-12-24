import type { Metadata } from "next";

import { TwoStepSwitch } from "@/core/auth/components/two-step-switch";
import { withSessionUserId } from "@/core/auth/server";
import { readOwnTwoStep } from "@/core/auth/sign-in-status";
import { checkThenRead } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { PageHeader } from "@/core/ui/composites/page-header";

import { FROM_ME } from "../back";
import { SETTINGS_HEADERS } from "../headers";

export const metadata: Metadata = { title: "Sign-in" };

/** Settings → Sign-in (v7.5, ADR-0019): two-step sign-in's one switch, the Owner's. */
export default async function SignInSettingsPage() {
  // Read together with the permission check, not after it (ARCHITECTURE §19).
  const [, twoStep] = await checkThenRead(
    requirePermission("settings.manage"),
    withSessionUserId(readOwnTwoStep),
  );

  return (
    <>
      <PageHeader
        back={{ href: "/settings", label: "Settings", from: FROM_ME }}
        title="Sign-in"
        {...SETTINGS_HEADERS.signIn}
      />
      <TwoStepSwitch on={twoStep?.on === true} />
    </>
  );
}
