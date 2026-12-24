import { UNDER_THE_BELL } from "@/core/ui/composites/error-state";
import { NotFound } from "@/core/ui/composites/not-found";

/** 404 inside the shell, so the navigation stays available. */
export default function AppNotFound() {
  return <NotFound className={UNDER_THE_BELL} />;
}
