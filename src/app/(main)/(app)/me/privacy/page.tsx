import type { Metadata } from "next";

import { requireMember } from "@/core/auth/server";
import { PageHeader } from "@/core/ui/composites/page-header";
import { PrivacyNotice } from "@/modules/privacy";

import { PRIVACY_HEADER } from "./header";

export const metadata: Metadata = { title: "Your information" };

/** Me → Your information (v7.5; docs/PRIVACY.md): the staff privacy notice, the same for every role. */
export default async function PrivacyPage() {
  await requireMember();
  return (
    <>
      <PageHeader {...PRIVACY_HEADER} />
      <PrivacyNotice />
    </>
  );
}
