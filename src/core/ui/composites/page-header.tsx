import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { BackLink, type BackOrigin } from "./back-link";
import { HeaderBell } from "./header-bell";
import { HomeMark } from "./home-mark";
import { HelpSheet } from "./help-sheet";

/**
 * The top of every page — and on a phone, **the app's title bar** (ARCHITECTURE §14.1, task 1.5).
 *
 * **Desktop** (`md` up): title, description and right-aligned actions, as before.
 *
 * **Phone**: **the one header bar** (L4: no brand bar above it), a 44px bar sticky at the top
 * edge holding the back chevron (or, on a top-level tab, the MaxOff mark that goes home by replace), the title,
 * the record's ⋯ menu and the notification bell. The
 * description does **not** render — an explanatory paragraph belongs in the empty state or
 * behind `help`, not in front of the first row of content — and `actions` moves to an extended
 * FAB above the bottom bar, because a primary action at the top of a scrolled page is out of
 * reach. `actions` is one element repositioned by CSS, not two copies, so a dialog trigger is
 * never mounted twice.
 */
export function PageHeader({
  title,
  description,
  /** A short explanation for a phone, where `description` is hidden. Opens a bottom sheet. */
  help,
  /**
   * The parent of a drill-down screen (Settings → a section, People → a person). Every
   * drill-down screen has one (ARCHITECTURE §14.2 k): `BackLink` goes back when the page beneath
   * is this parent, an ancestor of it or one of `from` (the other screens this one is drilled
   * into from, which the label then names), and otherwise to this parent with replace.
   * `labelWidth` is for a loading screen whose parent's name is not read yet (a project's
   * client): the desktop label is traced as a bar of that width instead of words.
   */
  back,
  actions,
  menu,
  status,
  history,
  primary,
  primaryOwnBar = false,
  titleLines = 2,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  help?: ReactNode;
  back?: { href: string; label: string; labelWidth?: string; from?: readonly BackOrigin[] };
  actions?: ReactNode;
  /**
   * A record's ⋯ menu (3.4: a person, a client). Unlike `actions` it stays in the title bar on
   * a phone, next to the bell: it holds occasional actions (Edit, Deactivate, Pause…), not the
   * screen's primary one.
   */
  menu?: ReactNode;
  /**
   * The detail header (FINAL 6, `DetailHeader`): the record's status chip right after the title.
   * Laptop only: the phone's 44 px bar has no room beside History, ⋯ and the bell, so a phone
   * keeps the state on the page's first-glance line under the bar.
   */
  status?: ReactNode;
  /** The record's History clock (`HistoryButton` / `HistorySheet`), just before ⋯. */
  history?: ReactNode;
  /**
   * The page's one primary action on a laptop, in the header's action area beside History (e.g.
   * Crew's Mark done, PP-crew-8). Laptop only: on a phone the same action is the sticky bottom
   * bar (`StickyActions`), which the caller draws.
   */
  primary?: ReactNode;
  /**
   * `primary` draws its own phone sticky bar (`StickyActions`, the task page's next step,
   * PP-crew-8): one element in both places, so its dialogs mount once. On a phone the header's
   * slot is `display: contents` and the bar is fixed at the foot; from `md` up it is the header's
   * action area.
   */
  primaryOwnBar?: boolean;
  /**
   * The phone bar's title lines: two (the default), or one with an ellipsis where the page's body
   * shows the full title (the task page, the design gate of 23 Oct: the truncation rule). A laptop
   * allows two, or the whole title with `"whole"` (one line on a phone; the task page, whose actions
   * left the title row: v5.0 layout, owner 18 Dec 2026).
   */
  titleLines?: 1 | 2 | "whole";
  className?: string;
}) {
  return (
    <>
      {back ? (
        <BackLink
          href={back.href}
          label={back.label}
          from={back.from}
          labelWidth={back.labelWidth}
          variant="text"
          // On a phone the chevron lives inside the title bar below; this is the desktop one.
          className="text-muted-foreground hover:text-foreground soft:mb-9 soft:self-start mb-4 hidden items-center gap-1 text-sm md:inline-flex"
        />
      ) : null}

      <div
        data-slot="page-header"
        className={cn(
          // Phone: the one full-bleed header bar, sticky at the top edge (below a notch, if any).
          // The background is opaque on purpose: `backdrop-filter` would make this a containing
          // block, and the `fixed` action below would then be positioned against the bar instead
          // of the viewport.
          "border-border bg-background sticky top-0 z-20 -mx-4 mb-4 flex min-h-11 items-center gap-1 border-b px-2 pt-[var(--app-safe-top)]",
          // Desktop: the title block it has always been.
          "soft:bg-transparent md:static md:mx-0 md:mb-6 md:min-h-0 md:items-start md:gap-3 md:border-0 md:px-0 md:pt-0",
          // Soft: the title sits beside the bell, so its own buttons stop short of it.
          !back && "soft:pr-(--app-top-controls-w)",
          className,
        )}
      >
        {back ? (
          <BackLink
            href={back.href}
            label={back.label}
            from={back.from}
            variant="icon"
            className="text-muted-foreground active:bg-muted -ml-1 flex size-11 shrink-0 items-center justify-center rounded-lg md:hidden"
          />
        ) : (
          <HomeMark />
        )}

        <div className="flex min-w-0 flex-1 items-center gap-0.5 md:block">
          <div className="flex min-w-0 items-center gap-3">
            <h1
              className={cn(
                "md:text-title min-w-0 text-base font-semibold tracking-tight break-words",
                titleLines === "whole"
                  ? "line-clamp-1 md:line-clamp-none"
                  : titleLines === 1
                    ? "line-clamp-1 md:line-clamp-2"
                    : "line-clamp-2",
              )}
            >
              {title}
            </h1>
            {status ? (
              <span data-slot="page-status" className="hidden shrink-0 md:inline-flex">
                {status}
              </span>
            ) : null}
          </div>
          {help ? <HelpSheet title={title}>{help}</HelpSheet> : null}
          {description ? (
            // Empty where only another role has a line (a client's header): no height then.
            <p className="text-muted-foreground mt-1 hidden text-sm md:block md:empty:hidden">
              {description}
            </p>
          ) : null}
        </div>

        {primary ? (
          <div
            data-slot="page-primary"
            className={cn(
              "shrink-0 items-center gap-2 md:order-last md:flex",
              primaryOwnBar ? "max-md:contents" : "hidden",
            )}
          >
            {primary}
          </div>
        ) : null}

        {menu || history ? (
          // Empty where only another role has a menu (a person's page): no box, no gap.
          <div
            data-slot="page-menu"
            className="flex shrink-0 items-center empty:hidden md:order-last"
          >
            {history}
            {menu}
          </div>
        ) : null}

        <HeaderBell />

        {actions ? (
          <div
            data-slot="page-actions"
            // One node, two positions: an extended FAB above the bottom bar on a phone, the
            // header's right-hand side on desktop. `globals.css` gives a page that has one
            // extra bottom padding, so the FAB never covers the last row.
            className={cn(
              "fixed right-4 bottom-[calc(var(--app-bottom-nav-h)+1rem+var(--app-safe-bottom)+var(--app-bands-h,0px))] z-30 flex items-center gap-2",
              "*:h-12 *:rounded-full *:px-5 *:shadow-lg",
              // `md:z-auto`: on a laptop it scrolls with the page, under the sticky top bar (a flex
              // item keeps its z-index even when static: at z-30 it painted over the bell and the
              // photo, owner's v6.0 walk, 20 Dec 2026).
              "md:*:rounded-button md:static md:z-auto md:shrink-0 md:flex-wrap md:*:h-(--button-h) md:*:px-(--button-px) md:*:shadow-none",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
    </>
  );
}

/**
 * **The detail header** (FINAL 6; V5b): back · title · status chip, then on the right the page's
 * one primary action (laptop), the History clock, then ⋯; the bell after them on a phone. Every
 * record page uses it (task, project, client, person). The phone's primary action is the sticky
 * bottom bar (`StickyActions`), drawn by the page.
 */
export function DetailHeader(
  props: Omit<Parameters<typeof PageHeader>[0], "actions"> & {
    back: NonNullable<Parameters<typeof PageHeader>[0]["back"]>;
  },
) {
  return <PageHeader {...props} />;
}
