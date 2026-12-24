import { PageHeader } from "@/core/ui/composites/page-header";
import { PrivacyNotice } from "@/modules/privacy";

import { PRIVACY_HEADER } from "./header";

/**
 * Traces Me → Your information: the header, then the five closed lines with their own words drawn
 * unseen (each a bar that wraps where the page's will). No member data.
 */
export default function Loading() {
  return (
    <>
      <PageHeader {...PRIVACY_HEADER} />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading your information"
        data-slot="privacy-loading"
      >
        <PrivacyNotice unseen />
      </div>
    </>
  );
}
