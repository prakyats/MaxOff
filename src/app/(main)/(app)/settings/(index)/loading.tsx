import { ChevronRightIcon } from "lucide-react";

import { ghostText } from "@/core/lib/ghost-text";
import { GhostWords } from "@/core/ui/composites/ghost-words";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Badge } from "@/core/ui/primitives/badge";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import {
  GROUP_HEADING_CLASS,
  GROUP_LIST_CLASS,
  LINE_PENDING_CLASS,
  SECTION_LABEL_CLASS,
  SECTION_LINE_CLASS,
  SECTION_ROW_CLASS,
  SECTION_WORDS_CLASS,
  SETTINGS_LIST_CLASS,
  settingsDescription,
  settingsGroupsFor,
} from "../list";

/** A pulsing bar the size of the words, without them: this outline goes to every role (`ByRole`). */
function Unseen({ children }: { children: string }) {
  return (
    <span className="bg-muted inline-block max-w-full truncate rounded-md align-top text-transparent select-none motion-safe:animate-pulse">
      {ghostText(children)}
    </span>
  );
}

/** A row's second line, its words not known yet: the page's own bar while a line is on its way. */
function PendingLine() {
  return (
    <span className={SECTION_LINE_CLASS}>
      <span className={LINE_PENDING_CLASS} />
    </span>
  );
}

/**
 * Traces `page.tsx` row for row (ARCHITECTURE §14.1), from the classes the two share (`list.ts`):
 * the role's header line, then the role's groups (N3: the heading as long as its words, then
 * the bordered list), each row its name over one line beside the chevron or the "Coming soon" pill,
 * then Help (PP-settings-2), the last group of the same grid.
 */
export default function Loading() {
  return <ByRole outline={SettingsOutline} roles={["owner", "admin"]} />;
}

function SettingsOutline({ role }: { role: ShellRole }) {
  const description = settingsDescription(role);

  return (
    <>
      <PageHeader title="Settings" description={description} help={description} />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading Settings"
        data-slot="loading-settings"
      >
        <div aria-hidden className={SETTINGS_LIST_CLASS}>
          {settingsGroupsFor(role).map((group, index) => (
            // By place: a key goes along too, and this outline goes to every role.
            <section key={index}>
              <h2 className={GROUP_HEADING_CLASS}>
                <GhostWords>{group.label}</GhostWords>
              </h2>
              <ul className={GROUP_LIST_CLASS}>
                {group.sections.map((section, index) => (
                  <li key={index}>
                    {/* The row inside the list item, as the page's link is: the item's divider
                        sits above the 64px row, not inside it. */}
                    <div className={SECTION_ROW_CLASS}>
                      {/* The name is a bar as long as its words, at every width and text size. */}
                      <span className={SECTION_WORDS_CLASS}>
                        {section.ready ? (
                          <span className={SECTION_LABEL_CLASS}>
                            <Unseen>{section.label}</Unseen>
                          </span>
                        ) : (
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-name flex-[1_1_8rem]">
                              <Unseen>{section.label}</Unseen>
                            </span>
                            <Badge variant="outline" className="shrink-0 font-normal">
                              <Unseen>Coming soon</Unseen>
                            </Badge>
                          </span>
                        )}
                        <PendingLine />
                      </span>
                      {section.ready ? (
                        <ChevronRightIcon
                          className="text-muted-foreground size-4 shrink-0"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section>
            <h2 className={GROUP_HEADING_CLASS}>
              <GhostWords>Help</GhostWords>
            </h2>
            <ul className={GROUP_LIST_CLASS}>
              <li>
                <div className={SECTION_ROW_CLASS}>
                  <span className={SECTION_WORDS_CLASS}>
                    <span className={SECTION_LABEL_CLASS}>
                      <Unseen>How MaxOff works</Unseen>
                    </span>
                    <span className={SECTION_LINE_CLASS}>
                      <Unseen>Help and troubleshooting, for your role</Unseen>
                    </span>
                  </span>
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </div>
              </li>
            </ul>
          </section>
        </div>
        <span className="sr-only">Loading Settings</span>
      </div>
    </>
  );
}
