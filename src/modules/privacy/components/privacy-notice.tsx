import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/core/ui/primitives/card";

import { PRIVACY_NOTICE_SECTIONS } from "../domain/notice";

/** Words drawn unseen, each line a bar: they wrap exactly as the page's own words do. */
const UNSEEN =
  "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse";

/**
 * The notice (v7.5, the owner's pick of 22 Dec 2026): five lines, each opening to the rest in place.
 * The browser's own disclosure, so it works before the app's script and adds no history. Server
 * rendered, no data. `unseen` draws the same closed rows as bars for `me/privacy/loading.tsx`.
 */
export function PrivacyNotice({ unseen = false }: { unseen?: boolean }) {
  const words = (text: string): ReactNode =>
    unseen ? <span className={UNSEEN}>{text}</span> : text;
  return (
    <Card
      data-slot={unseen ? "privacy-notice-loading" : "privacy-notice"}
      aria-hidden={unseen || undefined}
      inert={unseen || undefined}
      className="divide-border gap-0 divide-y py-0"
    >
      {PRIVACY_NOTICE_SECTIONS.map((section) => (
        <details key={section.heading} className="group">
          <summary className="pressable-row focus-visible:ring-ring flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 flex-1 flex-col text-sm">
              <span className="text-name">{words(section.heading)}</span>
              <span className="text-muted-foreground text-(length:--fact-size) leading-(--fact-line)">
                {words(section.short)}
              </span>
            </span>
            <ChevronDownIcon
              aria-hidden
              className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <ul className="text-muted-foreground list-disc space-y-1.5 px-4 pb-4 pl-9 text-sm">
            {section.full.map((line) => (
              <li key={line}>{words(line)}</li>
            ))}
          </ul>
        </details>
      ))}
    </Card>
  );
}
