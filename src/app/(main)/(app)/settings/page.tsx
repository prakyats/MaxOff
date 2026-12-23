import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { requirePermission } from "@/core/permissions/server";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Badge } from "@/core/ui/primitives/badge";
import { readSettingsOverview } from "@/modules/settings";

import { LinesLost, linesFrom, SettingLine } from "./lines";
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
} from "./list";

export const metadata: Metadata = { title: "Settings" };

const ROW_LINK_CLASS = cn(
  SECTION_ROW_CLASS,
  "hover:bg-muted/50 active:bg-muted/60 focus-visible:ring-ring transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset",
);

/**
 * The Owner's control centre (PRODUCT §4.16). Admins see only the lists they may edit
 * (PERMISSIONS §1). A section that is not built yet stays a row marked "Coming soon", never a
 * link into an empty page (and never a task number: kickoff 3c amendment (3e)).
 *
 * N3 (v1.8 V4): the sections sit in groups, each row its name and one line, the same on a phone and a
 * laptop (DESIGN §6). **The line says what is set now** (owner 23 Dec 2026: "Sunday · next Fri 25 Dec,
 * Christmas"), amber when somebody must act; what a section holds is said on its own page. All of them
 * come from one read (`settings_overview()`), started with the permission check and **awaited by the
 * lines alone**: the names and their links never wait for it, nor fall with it. Help is the last group.
 * The row's link is named by the section alone; its line describes it.
 */
export default async function SettingsPage() {
  const overview = readSettingsOverview();
  startEarly(overview);
  const viewer = await requirePermission([
    "settings.manage",
    "lists.manage",
    "templates.manage",
    "drive.manage",
    "notifications.reachability",
  ]);
  const lines = linesFrom(overview, viewer.role);
  const groups = settingsGroupsFor(viewer.role);
  const description = settingsDescription(viewer.role);

  return (
    <>
      <PageHeader title="Settings" description={description} help={description} />

      <div data-slot="settings-list" className={SETTINGS_LIST_CLASS}>
        {groups.map((group) => (
          <section
            key={group.key}
            data-slot="settings-group"
            aria-labelledby={`settings-group-${group.key}`}
          >
            <h2 id={`settings-group-${group.key}`} className={GROUP_HEADING_CLASS}>
              {group.label}
            </h2>
            <ul className={GROUP_LIST_CLASS}>
              {group.sections.map((section) => (
                <li key={section.key} data-slot="settings-row" className="relative">
                  {section.ready ? (
                    // The whole row is the link (44px+ at every size), named by the section alone;
                    // its one line describes it.
                    <DrillLink
                      href={section.href}
                      data-slot="settings-section"
                      aria-label={section.label}
                      aria-describedby={`settings-line-${section.key}`}
                      className={ROW_LINK_CLASS}
                    >
                      <span className={SECTION_WORDS_CLASS}>
                        <span className={SECTION_LABEL_CLASS}>{section.label}</span>
                        <span
                          id={`settings-line-${section.key}`}
                          data-slot="settings-line"
                          className={SECTION_LINE_CLASS}
                        >
                          <Suspense fallback={<span aria-hidden className={LINE_PENDING_CLASS} />}>
                            <SettingLine lines={lines} section={section} />
                          </Suspense>
                        </span>
                      </span>
                      <ChevronRightIcon
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden
                      />
                    </DrillLink>
                  ) : (
                    <div className={SECTION_ROW_CLASS}>
                      <span className={SECTION_WORDS_CLASS}>
                        {/* The label keeps at least 8rem and the line wraps, so at large system
                            text "Coming soon" drops under the label instead of squeezing it. */}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-muted-foreground flex-[1_1_8rem] text-sm leading-5 font-medium">
                            {section.label}
                          </span>
                          <Badge
                            variant="outline"
                            className="text-muted-foreground shrink-0 font-normal"
                          >
                            Coming soon
                          </Badge>
                        </span>
                        <span className={SECTION_LINE_CLASS}>{section.description}</span>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}

        {/* Help (ROADMAP 6b.14; PP-settings-2: a group of its own), the last: the guide, for the
            role. On a laptop it takes the free place beside the lists (owner 23 Dec 2026). */}
        <section data-slot="settings-help-group" aria-labelledby="settings-group-help">
          <h2 id="settings-group-help" className={GROUP_HEADING_CLASS}>
            Help
          </h2>
          <ul data-slot="settings-help" className={GROUP_LIST_CLASS}>
            <li>
              <DrillLink
                href="/me/guide"
                data-slot="settings-guide-link"
                className={cn(ROW_LINK_CLASS, "group/guide")}
              >
                {/* Says what opens (unit U): the guide, step-by-step help for the reader's role. */}
                <span className={SECTION_WORDS_CLASS}>
                  <span className={SECTION_LABEL_CLASS}>How MaxOff works</span>
                  <span className={SECTION_LINE_CLASS}>
                    Help and troubleshooting, for your role
                  </span>
                </span>
                <ChevronRightIcon
                  className="text-muted-foreground group-hover/guide:text-foreground size-4 shrink-0"
                  aria-hidden
                />
              </DrillLink>
            </li>
          </ul>
        </section>
      </div>

      <Suspense fallback={null}>
        <LinesLost lines={lines} />
      </Suspense>
    </>
  );
}
